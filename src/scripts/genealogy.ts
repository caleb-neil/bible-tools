import * as d3 from 'd3';

interface Person {
    id: number;
    parentid: number | null;
    name: string;
    data: Record<string, unknown> | null;
}
type PersonNode = d3.HierarchyPointNode<Person>;

const CARD = { width: 210, height: 52 };
const GAP = { x: 24, y: 32 };
const MARGIN = 24;

// Friendlier names for known keys in a person's `data`; others are derived from the key.
const LABELS: Record<string, string> = {
    name_meaning: 'Name meaning',
    discriminator: 'Known as',
    age_when_father: 'Age when he became a father',
    age_when_died: 'Age at death',
};

const panels = document.getElementById('panels');
const status = document.getElementById('tree-status');

// Nodes drawn in each panel. A missing entry means nothing is drawn there.
const drawn = new WeakMap<Element, PersonNode[]>();
// The selection is shared, so a person can be found in every panel at once.
let selected: Person | null = null;

const layout = d3.tree<Person>().nodeSize([CARD.width + GAP.x, CARD.height + GAP.y]);
const stratify = d3.stratify<Person>()
    .id((d) => String(d.id))
    .parentId((d) => (d.parentid === null ? null : String(d.parentid)));

const labelFor = (key: string) =>
    LABELS[key] ?? (key.charAt(0).toUpperCase() + key.slice(1)).replaceAll('_', ' ');

const shorten = (text: string, max: number) =>
    text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

function announce(message: string) {
    if (status) status.textContent = message;
}

function showMessage(panel: Element, text: string, retry = false) {
    const message = panel.querySelector<HTMLElement>('.tree-message')!;
    message.hidden = false;
    message.textContent = text;
    if (retry) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-outline btn-sm retry-btn';
        button.textContent = 'Try again';
        message.append(button);
    }
}

function scrollToNode(panel: Element, node: PersonNode, behavior: ScrollBehavior) {
    const box = panel.querySelector<HTMLElement>('.tree-scroll-box')!;
    const el = panel.querySelector(`.node[data-id="${node.data.id}"]`);
    if (!el) return;
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    // Scroll only this box, so the page itself doesn't jump.
    box.scrollTo({
        left: box.scrollLeft + a.left - b.left - (b.width - a.width) / 2,
        top: box.scrollTop + a.top - b.top - (b.height - a.height) / 2,
        behavior,
    });
}

function showDetails(panel: Element, node: PersonNode | undefined) {
    const details = panel.querySelector<HTMLElement>('.tree-details')!;
    const hint = (text: string) => {
        const p = document.createElement('p');
        p.textContent = text;
        details.replaceChildren(p);
    };

    if (!drawn.has(panel)) return details.replaceChildren();
    if (!selected) return hint('Select a person to see their details.');
    if (!node) return hint(`${selected.name} (the person you selected) isn't matched to anyone here.`);

    const heading = document.createElement('h2');
    heading.textContent = node.data.name;

    const list = document.createElement('dl');
    const rows: [string, unknown][] = [
        ['Generation', node.depth + 1],
        ...Object.entries(node.data.data ?? {}).map(([k, v]): [string, unknown] => [labelFor(k), v]),
    ];
    for (const [label, value] of rows) {
        if (value === null || value === '') continue;
        const row = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = label;
        dd.textContent = String(value);
        row.append(dt, dd);
        list.append(row);
    }
    details.replaceChildren(heading, list);
}

function updatePanel(panel: Element, behavior: ScrollBehavior, scroll = true) {
    const nodes = drawn.get(panel);
    const match = nodes?.find((n) => n.data.id === selected?.id);
    const tabStop = match ?? nodes?.[0];

    panel.querySelectorAll('.node').forEach((el) => {
        const id = el.getAttribute('data-id');
        el.setAttribute('aria-pressed', String(id === String(match?.data.id)));
        // One tab stop per tree; arrow keys move between people.
        el.setAttribute('tabindex', id === String(tabStop?.data.id) ? '0' : '-1');
    });
    showDetails(panel, match);
    if (match && scroll) scrollToNode(panel, match, behavior);
}

function select(person: Person, from: Element, scrollFrom: boolean) {
    selected = person;
    const behavior: ScrollBehavior =
        matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    panels?.querySelectorAll('.tree-panel').forEach((panel) => {
        updatePanel(panel, behavior, panel !== from || scrollFrom);
    });
}

function nextNode(node: PersonNode, key: string, nodes: PersonNode[]): PersonNode | null | undefined {
    const siblings = node.parent?.children ?? [];
    switch (key) {
        case 'ArrowUp': return node.parent;
        case 'ArrowDown': return node.children?.[0];
        case 'ArrowLeft': return siblings[siblings.indexOf(node) - 1];
        case 'ArrowRight': return siblings[siblings.indexOf(node) + 1];
        case 'Home': return nodes[0];
        case 'End': return nodes[nodes.length - 1];
    }
}

function draw(panel: Element, people: Person[], title: string) {
    const root = layout(stratify(people));
    const nodes = root.descendants();

    const [minX, maxX] = d3.extent(nodes, (d) => d.x) as [number, number];
    const maxY = d3.max(nodes, (d) => d.y)!;
    const width = maxX - minX + CARD.width + MARGIN * 2;
    const height = maxY + CARD.height + MARGIN * 2;

    const svg = d3.select(panel).select<SVGSVGElement>('.tree-svg')
        .attr('hidden', null)
        .attr('aria-label', `${title}. Use the arrow keys to move between generations.`)
        .attr('width', width)
        .attr('height', height);

    const g = svg.append('g')
        .attr('transform', `translate(${MARGIN + CARD.width / 2 - minX}, ${MARGIN + CARD.height / 2})`);

    g.selectAll('.link')
        .data(root.links())
        .join('path')
        .attr('class', 'link')
        .attr('d', ({ source, target }) => {
            const y1 = source.y + CARD.height / 2;
            const y2 = target.y - CARD.height / 2;
            const mid = (y1 + y2) / 2;
            return `M${source.x},${y1}C${source.x},${mid} ${target.x},${mid} ${target.x},${y2}`;
        });

    const node = g.selectAll<SVGGElement, PersonNode>('.node')
        .data(nodes)
        .join('g')
        .attr('class', 'node')
        .attr('role', 'button')
        .attr('data-id', (d) => d.data.id)
        .attr('aria-label', (d) => `${d.data.name}, generation ${d.depth + 1}`)
        .attr('transform', (d) => `translate(${d.x}, ${d.y})`)
        .on('click', (_event, d) => select(d.data, panel, false))
        .on('keydown', (event: KeyboardEvent, d) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                select(d.data, panel, false);
                return;
            }
            const next = nextNode(d, event.key, nodes);
            if (!next) return;
            event.preventDefault();
            select(next.data, panel, true);
            panel.querySelector<SVGGElement>(`.node[data-id="${next.data.id}"]`)?.focus({ preventScroll: true });
        });

    node.append('rect')
        .attr('x', -CARD.width / 2)
        .attr('y', -CARD.height / 2)
        .attr('width', CARD.width)
        .attr('height', CARD.height)
        .attr('rx', 8);

    const meaning = (d: PersonNode) => String(d.data.data?.name_meaning ?? '');
    node.append('text')
        .attr('class', 'node-name')
        .attr('y', (d) => (meaning(d) ? -3 : 6))
        .text((d) => shorten(d.data.name, 22));
    node.filter((d) => meaning(d) !== '')
        .append('text')
        .attr('class', 'node-meaning')
        .attr('y', 15)
        .text((d) => shorten(meaning(d), 30));

    drawn.set(panel, nodes);
    scrollToNode(panel, root, 'instant');
}

async function load(panel: Element) {
    const picker = panel.querySelector<HTMLSelectElement>('.genealogy-select')!;
    const id = picker.value;
    if (!id) return;
    const title = picker.selectedOptions[0].text;

    drawn.delete(panel);
    const svg = panel.querySelector('.tree-svg')!;
    svg.replaceChildren();
    svg.setAttribute('hidden', '');
    updatePanel(panel, 'instant');
    panel.setAttribute('aria-label', title);
    showMessage(panel, 'Loading genealogy…');

    try {
        const response = await fetch(`/api/genealogy/${id}`);
        if (!response.ok) throw new Error(`Request failed: ${response.status}`);
        const people: Person[] = await response.json();
        // Another genealogy was picked, or the panel removed, while this one loaded.
        if (picker.value !== id || !panel.isConnected) return;

        if (people.length === 0) {
            showMessage(panel, 'This genealogy has no people in it yet.');
            announce(`${title} is empty.`);
            return;
        }
        panel.querySelector<HTMLElement>('.tree-message')!.hidden = true;
        svg.replaceChildren();
        draw(panel, people, title);
        updatePanel(panel, 'instant');
        announce(`${title} loaded. ${people.length} people.`);
    } catch (error) {
        console.error(error);
        if (picker.value !== id) return;
        svg.setAttribute('hidden', '');
        showMessage(panel, "This genealogy couldn't be loaded.", true);
        announce(`${title} couldn't be loaded.`);
    }
}

panels?.addEventListener('change', (e) => {
    const target = e.target as Element;
    if (target.matches('.genealogy-select')) load(target.closest('.tree-panel')!);
});
panels?.addEventListener('click', (e) => {
    const button = (e.target as Element).closest('.retry-btn');
    if (button) load(button.closest('.tree-panel')!);
});
panels?.querySelectorAll('.tree-panel').forEach(load);
