"""Turns genealogy.xlsx into data.sql, which Docker loads each time the database starts.

    pip install openpyxl
    python database/build_sql.py
    docker compose up -d --force-recreate

No database is needed to run this. If the spreadsheet has a problem, it is
reported and data.sql is left as it was.
"""
import json
import sys
from pathlib import Path

from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
EXCEL = HERE / "genealogy.xlsx"
OUTPUT = HERE / "data.sql"

sources = {}  # name -> id
people = {}   # (name, discriminator) -> {"id", "data"}
links = {}    # (source_id, parent_id, child_id) -> sort_order
problems = []


def clean(value):
    """Empty cells become None; text is trimmed; 130.0 becomes 130."""
    if isinstance(value, str):
        return value.strip() or None
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def get_person(name, discriminator, data):
    """Finds or adds the person with this name + discriminator, merging in new data."""
    name = str(name)
    person = people.setdefault((name, discriminator), {"id": len(people) + 1, "data": {}})
    person["data"].update({k: v for k, v in data.items() if v is not None})
    if discriminator:
        person["data"]["discriminator"] = discriminator
    return person["id"]


def read_sheet(sheet):
    rows = sheet.iter_rows(values_only=True)
    header = [str(h).strip() if h is not None else "" for h in next(rows, [])]
    missing = {"Source", "Parent", "Child"} - set(header)
    if missing:
        problems.append(f"{sheet.title}: missing column(s) {', '.join(sorted(missing))}")
        return

    for index, values in enumerate(rows):
        row = {h: clean(v) for h, v in zip(header, values) if h}
        required = [row["Source"], row["Parent"], row["Child"]]
        if not any(required):
            continue
        if not all(required):
            problems.append(f"{sheet.title} row {index + 2}: Source, Parent and Child are all required")
            continue

        def person(column, note, prefix):
            discriminator = row.get(note)
            data = {k[len(prefix):]: v for k, v in row.items() if k.startswith(prefix)}
            return get_person(row[column], str(discriminator) if discriminator else None, data)

        source_id = sources.setdefault(str(row["Source"]), len(sources) + 1)
        parent_id = person("Parent", "ParentNote", "p_")
        child_id = person("Child", "ChildNote", "c_")
        links[source_id, parent_id, child_id] = index


def check_trees():
    """The viewer can only draw a source that forms one tree."""
    label = {p["id"]: f"{name} ({note})" if note else name for (name, note), p in people.items()}
    for source, source_id in sources.items():
        parent_of, children = {}, {}
        for sid, parent, child in links:
            if sid != source_id:
                continue
            if child in parent_of:
                problems.append(f"{source}: {label[child]} has two parents, "
                                f"{label[parent_of[child]]} and {label[parent]}")
            parent_of[child] = parent
            children.setdefault(parent, []).append(child)

        roots = [p for p in children if p not in parent_of]
        if len(roots) != 1:
            names = ", ".join(label[r] for r in roots) or "none"
            problems.append(f"{source}: needs exactly one person without a parent, found: {names}")
            continue
        reached, queue = set(), roots[:]
        while queue:
            person = queue.pop()
            if person not in reached:
                reached.add(person)
                queue.extend(children.get(person, []))
        lost = (set(parent_of) | set(children)) - reached
        if lost:
            problems.append(f"{source}: these people form a loop: {', '.join(label[p] for p in lost)}")


def quote(text):
    return "'" + text.replace("'", "''") + "'"


def insert(table, columns, rows):
    body = ",\n".join(f"    ({', '.join(row)})" for row in rows)
    return (f"INSERT INTO public.{table} ({columns}) VALUES\n{body};\n"
            f"SELECT setval('public.{table}_id_seq', {len(rows)});\n")


def main():
    workbook = load_workbook(EXCEL, read_only=True, data_only=True)
    for sheet in workbook.worksheets:
        read_sheet(sheet)
    check_trees()
    if not links:
        problems.append("No genealogies found")
    if problems:
        sys.exit("data.sql was not changed. Fix these in the spreadsheet:\n  - " + "\n  - ".join(problems))

    parts = [
        "-- Generated from genealogy.xlsx by build_sql.py. Edit the spreadsheet, not this file.\n",
        insert("sources", "id, name", [(str(i), quote(name)) for name, i in sources.items()]),
        insert("people", "id, name, data", [
            (str(p["id"]), quote(name), quote(json.dumps(p["data"], ensure_ascii=False)))
            for (name, _), p in people.items()
        ]),
        insert("lineage_entries", "id, source_id, parent_id, child_id, sort_order", [
            tuple(map(str, (i, *link, order))) for i, (link, order) in enumerate(links.items(), 1)
        ]),
    ]
    OUTPUT.write_text("\n".join(parts), encoding="utf-8", newline="\n")
    print(f"Wrote {OUTPUT.name}: {len(sources)} sources, {len(people)} people, {len(links)} links")


if __name__ == "__main__":
    main()
