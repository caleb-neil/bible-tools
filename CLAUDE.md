# CLAUDE.md

Personal website of Bible study aids. The main feature so far is the **Genealogy Project**: an interactive D3 viewer of biblical genealogies, backed by PostgreSQL.

## Stack

- **Astro 5** in SSR mode (`output: 'server'`) with the `@astrojs/node` standalone adapter
- **Tailwind CSS 3 + daisyUI 4** (custom `light`/`dark` themes in `tailwind.config.mjs`; the visitor's system setting picks one)
- **D3 v7** for tree rendering (client-side TypeScript)
- **PostgreSQL** via the `postgres` (porsager) client
- **Python** (pandas + psycopg2) for importing data from Excel (local only, not in git)

## Commands

```
npm run dev       # astro dev server (http://localhost:4321)
npm run build     # build to dist/ (standalone Node server)
npm run preview   # preview the build
```

There are no tests, linter, or formatter set up.

## Layout

```
src/
  layouts/MainLayout.astro        # <html> shell; imports Header + global.css; takes `title` (required) and `description` props
  components/Header.astro         # site header and nav (marks the current page)
  components/GenealogyPanel.astro # one viewer panel: picker, tree, details
  components/LineagePreview.astro # static drawing on the home page
  lib/db.js                       # shared `sql` tagged-template client from DATABASE_URL
  pages/
    index.astro                   # landing hero
    about/index.astro             # about page
    projects/index.astro          # project cards (links to genealogy)
    projects/genealogy/index.astro  # genealogy viewer page (server-queries `sources` for the dropdown)
    api/genealogy/[id].js         # GET → JSON rows for one source's tree
  scripts/
    genealogy.ts                  # D3 rendering: fetch /api/genealogy/:id, stratify, draw tree, selection + details
    add_genealogy.ts              # adds/removes panels for side-by-side comparison
  styles/global.css               # shared styles: nav, cards, genealogy panels, D3 nodes/links
database/                         # GITIGNORED — local data import tooling
  genealogy.xlsx                  # source data
  input.py                        # Excel → Postgres importer
```

## Environment

`.env` (gitignored) holds `DATABASE_URL` (used by Astro through `import.meta.env`) and the `PG*` variables (`PGHOST`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, `PGSSLMODE`, `PGCHANNELBINDING`) used by `database/input.py`. Never commit or print it.

## Database schema (inferred; no migration files exist)

- `sources(id, name)` — one row per genealogy (e.g. a specific passage/list)
- `people(id, name, data jsonb)` — `data` holds arbitrary attributes; `data->>'discriminator'` tells apart people with the same name
- `lineage_entries(source_id, parent_id, child_id, sort_order)` — parent→child edges per source, unique on `(source_id, parent_id, child_id)`

The schema lives only in the database. If you change it, update this section.

## Data flow

1. **Import**: run `python database/input.py` from the repo root. For each sheet in `genealogy.xlsx`, each row needs the `Source`, `Parent` and `Child` columns. `ParentNote`/`ChildNote` are optional discriminators. Columns prefixed `p_`/`c_` become keys in the parent's/child's `data` JSON (prefix stripped). People are upserted by name + discriminator, and new keys are merged into their existing `data`. `sort_order` is the row index. Each row is committed on its own.
2. **API**: `GET /api/genealogy/[id]` returns a flat list: the root (a parent who is never a child in that source, `sort_order = -1`) plus each child row with its `parentid`.
3. **Render**: `genealogy.ts` loads every panel in `#panels` on page load and again on `change` of its select (delegated, so added panels work too). It stratifies the rows, lays them out top-down with `d3.tree().nodeSize`, and sizes the SVG to the content. Selecting a person (click, Enter or arrow keys) shows their `data` in the panel's details area, and highlights and scrolls to the same person `id` in every other panel.

## Gotchas

- Postgres lowercases unquoted aliases, so `parentId` in the SQL comes back as **`parentid`**, and the client's `stratify().parentId` reads `d.parentid`. Keep these in sync (or quote the alias in SQL and update the TS).
- Pass values to SQL only through `postgres` tagged-template interpolation (`${value}`). Never build query strings by concatenation.
- Inside D3 nodes, `d.data` is the API row, so values from the `data` JSON live at `d.data.data.*`. Labels for known keys are in `LABELS` in `genealogy.ts`; other keys are humanized automatically.
- Panels are self-contained: scripts find elements by class within the closest `.tree-panel`, not by id or index. New panels are cloned from `<template id="panel-template">`.
- Client scripts are pulled in with relative `<script src="../../../scripts/*.ts">` tags, which Astro bundles. D3 is imported as an npm module, not from a CDN.
- `README.md` and the `description` field in `package.json` are UTF-16 encoded (they display as garbled text). Rewrite them as UTF-8 if you edit them.
