import * as d3 from 'd3';

interface Person {
    id: number;
    parentid: number | null;
    name: string;
    data: Record<string, unknown> | null;
}
type PersonNode = d3.HierarchyPointNode<Person>;

// `text` is where names start; the generation number sits to their left.
const CARD = { width: 232, height: 52, text: 40 };
const GAP = { x: 24, y: 32 };
const MARGIN = 24;

// Trees too wide for their panel are drawn as an indented outline with branches that open and close.
const OUTLINE = { indent: 24, gap: 10, margin: 12, toggle: 46 };
// How many people an outline may show before the rest start out closed.
const OUTLINE_START = 25;

// Friendlier names for known keys in a person's `data`; others are derived from the key.
const LABELS: Record<string, string> = {
    name_meaning: 'Name meaning',
    discriminator: 'Known as',
    age_when_father: 'Age when he became a father',
    age_when_died: 'Age at death',
};

const panels = document.getElementById('panels');
const status = document.getElementById('tree-status');

interface View {
    title: string;
    nodes: PersonNode[];
    chartWidth: number;
    outline: boolean;
    /** Ids of people whose children are showing. Only used by the outline. */
    open: Set<number>;
}

// What each panel is showing. A missing entry means nothing is drawn there.
const views = new WeakMap<Element, View>();
// The selection is shared, so a person can be found in every panel at once.
let selected: Person | null = null;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// Someone named in the page's address, to select once a genealogy they are in has loaded.
let wanted: number | null = null;

const layout = d3.tree<Person>().nodeSize([CARD.width + GAP.x, CARD.height + GAP.y]);
const stratify = d3.stratify<Person>()
    .id((d) => String(d.id))
    .parentId((d) => (d.parentid === null ? null : String(d.parentid)));

const labelFor = (key: string) =>
    LABELS[key] ?? (key.charAt(0).toUpperCase() + key.slice(1)).replaceAll('_', ' ');

/** Cuts text short to fit its card. Measured, because letters differ in width. */
function fit(this: SVGTextElement, width: number) {
    let letters = [...this.textContent!];
    let length = this.getComputedTextLength();
    while (length > width && letters.length > 1) {
        // Jump close to the right length, then take off a letter at a time.
        letters = letters.slice(0, Math.min(letters.length - 1, Math.ceil(letters.length * width / length)));
        this.textContent = `${letters.join('').trimEnd()}…`;
        length = this.getComputedTextLength();
    }
}

const people = (count: number) => `${count} ${count === 1 ? 'person' : 'people'}`;

/** How a value from a person's `data` is written out. */
const format = (value: unknown): string =>
    Array.isArray(value) ? value.map(format).join(', ')
    : typeof value === 'boolean' ? (value ? 'Yes' : 'No')
    : typeof value === 'object' && value !== null ? JSON.stringify(value)
    : String(value);

function announce(message: string) {
    if (status) status.textContent = message;
}

export function preselect(id: number | null) {
    wanted = id;
}

/** Keeps the address in step with the page, so it can be bookmarked or shared. */
export function saveAddress() {
    const ids = [...panels!.querySelectorAll<HTMLSelectElement>('.genealogy-select')]
        .map((picker) => picker.value).filter(Boolean);
    const person = selected?.id ?? wanted;
    const query = `?g=${ids.join(',')}${person === null ? '' : `&person=${person}`}`;
    history.replaceState(history.state, '', query);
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
        p.className = 'muted';
        p.textContent = text;
        details.replaceChildren(p);
    };

    if (!views.has(panel)) return details.replaceChildren();
    if (!selected) return hint('Select a person to see their details.');
    if (!node) return hint(`${selected.name} (the person you selected) isn't matched to anyone here.`);

    const heading = document.createElement('h2');
    heading.textContent = node.data.name;
    heading.tabIndex = -1; // takes focus after following a link to a relative

    const list = document.createElement('dl');
    const addRow = (label: string, ...content: (string | Node)[]) => {
        const row = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = label;
        dd.append(...content);
        row.append(dt, dd);
        list.append(row);
    };
    const relative = (person: PersonNode) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'relative-btn';
        button.textContent = person.data.name;
        button.addEventListener('click', () => {
            select(person.data, panel, true, true);
            details.querySelector('h2')?.focus();
        });
        return button;
    };
    addRow('Generation', String(node.depth + 1));
    if (node.parent) addRow('Parent', relative(node.parent));
    if (node.children) addRow(node.children.length === 1 ? 'Child' : 'Children', ...node.children.map(relative));
    for (const [key, value] of Object.entries(node.data.data ?? {})) {
        if (value !== null && value !== '') addRow(labelFor(key), format(value));
    }
    details.replaceChildren(heading, list);
}

/** People whose name contains the search text; names that start with it come first. */
function findMatches(panel: Element, view: View): PersonNode[] {
    const text = panel.querySelector<HTMLInputElement>('.find-input')!.value.trim().toLowerCase();
    if (!text) return [];
    const at = (n: PersonNode) => n.data.name.toLowerCase().indexOf(text);
    const found = view.nodes.filter((n) => at(n) >= 0);
    return [...found.filter((n) => at(n) === 0), ...found.filter((n) => at(n) > 0)];
}

function showFindCount(panel: Element, view: View | undefined) {
    const matches = view ? findMatches(panel, view) : [];
    const searching = !!view && panel.querySelector<HTMLInputElement>('.find-input')!.value.trim() !== '';
    const current = matches.findIndex((n) => n.data.id === selected?.id) + 1;
    const text = !searching ? ''
        : matches.length === 0 ? 'No one by that name here'
        : current ? `${current} of ${matches.length}` : `${matches.length} found`;
    const count = panel.querySelector('.find-count')!;
    if (count.textContent !== text) count.textContent = text;
    panel.querySelector<HTMLElement>('.find-next')!.hidden = matches.length < 2;
}

const isVisible = (view: View, node: PersonNode) =>
    !view.outline || node.ancestors().slice(1).every((a) => view.open.has(a.data.id));

function updatePanel(panel: Element, behavior: ScrollBehavior, scroll = true) {
    const view = views.get(panel);
    const match = view?.nodes.find((n) => n.data.id === selected?.id);
    // If the selected person is in a closed branch, use their closest visible ancestor.
    const tabStop = match?.ancestors().find((n) => isVisible(view!, n)) ?? view?.nodes[0];
    const line = new Set(match?.ancestors().map((n) => n.data.id));

    d3.select(panel).selectAll<SVGGElement, PersonNode>('.node')
        .attr('aria-pressed', (d) => String(d === match))
        // One tab stop per tree; arrow keys move between people.
        .attr('tabindex', (d) => (d === tabStop ? 0 : -1))
        .classed('on-line', (d) => line.has(d.data.id));
    d3.select(panel).selectAll<SVGPathElement, d3.HierarchyPointLink<Person>>('.link')
        .classed('on-line', (d) => line.has(d.target.data.id))
        .filter((d) => line.has(d.target.data.id))
        .raise();

    showDetails(panel, match);
    showFindCount(panel, view);
    if (match && scroll) scrollToNode(panel, match, behavior);
}

/** Opens every branch leading to the selected person. Returns whether anything changed. */
function reveal(view: View): boolean {
    const match = view.nodes.find((n) => n.data.id === selected?.id);
    if (!match || isVisible(view, match)) return false;
    match.ancestors().slice(1).forEach((a) => view.open.add(a.data.id));
    return true;
}

/** `glide` scrolls smoothly. Leave it off for the keyboard and typing, which should keep up with the fingers. */
function select(person: Person, from: Element, scrollFrom: boolean, glide = false) {
    selected = person;
    wanted = null;
    saveAddress();
    const behavior: ScrollBehavior =
        glide && !reducedMotion.matches ? 'smooth' : 'instant';
    panels?.querySelectorAll('.tree-panel').forEach((panel) => {
        const view = views.get(panel);
        if (view && reveal(view)) render(panel, view);
        updatePanel(panel, behavior, panel !== from || scrollFrom);
    });
}

function setOpen(panel: Element, view: View, node: PersonNode, open: boolean, glide = false) {
    const before = glide && !reducedMotion.matches ? cardTops(panel) : null;
    if (open) view.open.add(node.data.id);
    else view.open.delete(node.data.id);
    render(panel, view);
    updatePanel(panel, 'instant', false);
    if (before) glideFrom(panel, before);
}

const cardTops = (panel: Element) => new Map(
    [...panel.querySelectorAll('.tree-svg .node')].map((card) =>
        [card.getAttribute('data-id'), card.getBoundingClientRect().top]));

/** After a branch opens or closes, moves the cards below it from where they were, and fades in the new ones. */
function glideFrom(panel: Element, before: Map<string | null, number>) {
    const timing = { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };
    const cards = [...panel.querySelectorAll<SVGGElement>('.tree-svg .node')];
    const tops = cards.map((card) => card.getBoundingClientRect().top);
    cards.forEach((card, i) => {
        const old = before.get(card.getAttribute('data-id'));
        if (old === undefined) card.animate({ opacity: [0, 1] }, timing);
        else if (old !== tops[i]) {
            // Added to the card's own position, which is set by its transform attribute.
            card.animate({ transform: [`translateY(${old - tops[i]}px)`, 'translateY(0)'] }, { ...timing, composite: 'add' });
        }
    });
    panel.querySelector('.tree-links')?.animate({ opacity: [0, 1] }, timing);
}

function onKey(event: KeyboardEvent, panel: Element, view: View, node: PersonNode) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { key } = event;
    if (key === 'Enter' || key === ' ') {
        event.preventDefault();
        select(node.data, panel, false);
        return;
    }

    let next: PersonNode | null | undefined;
    if (view.outline) {
        const rows = view.nodes.filter((n) => isVisible(view, n));
        const row = rows.indexOf(node);
        const isOpen = view.open.has(node.data.id);
        if (node.children && ((key === 'ArrowRight' && !isOpen) || (key === 'ArrowLeft' && isOpen))) {
            event.preventDefault();
            setOpen(panel, view, node, !isOpen);
            return;
        }
        switch (key) {
            case 'ArrowUp': next = rows[row - 1]; break;
            case 'ArrowDown': next = rows[row + 1]; break;
            case 'ArrowLeft': next = node.parent; break;
            case 'ArrowRight': next = node.children?.[0]; break;
            case 'Home': next = rows[0]; break;
            case 'End': next = rows[rows.length - 1]; break;
        }
    } else {
        const siblings = node.parent?.children ?? [node];
        switch (key) {
            case 'ArrowUp': next = node.parent; break;
            case 'ArrowDown': next = node.children?.[0]; break;
            case 'ArrowLeft': next = siblings[siblings.indexOf(node) - 1]; break;
            case 'ArrowRight': next = siblings[siblings.indexOf(node) + 1]; break;
            case 'Home': next = view.nodes[0]; break;
            case 'End': next = d3.greatest(view.nodes, (n) => n.depth); break;
        }
    }
    if (!next) return;
    event.preventDefault();
    select(next.data, panel, true);
    focusNode(panel, next.data.id);
}

function focusNode(panel: Element, id: number | string) {
    panel.querySelector<SVGGElement>(`.node[data-id="${id}"]`)?.focus({ preventScroll: true });
}

/** Outline depth. An only child sits directly below its parent, so long single lines don't drift right. */
const indentOf = (node: PersonNode) =>
    node.ancestors().filter((n) => (n.parent?.children?.length ?? 0) > 1).length;

/** Works out who is showing, the centre of each card, and the size of the drawing. */
function place(view: View) {
    const at = new Map<PersonNode, { x: number; y: number }>();
    if (view.outline) {
        const { indent, gap, margin } = OUTLINE;
        const shown = view.nodes.filter((n) => isVisible(view, n));
        shown.forEach((n, row) => at.set(n, {
            x: margin + indentOf(n) * indent + CARD.width / 2,
            y: margin + row * (CARD.height + gap) + CARD.height / 2,
        }));
        return {
            at,
            // Measured from the whole tree, so it doesn't shift as branches open and close.
            width: d3.max(view.nodes, indentOf)! * indent + CARD.width + margin * 2,
            height: shown.length * (CARD.height + gap) - gap + margin * 2,
        };
    }
    const minX = d3.min(view.nodes, (n) => n.x)!;
    view.nodes.forEach((n) => at.set(n, {
        x: n.x - minX + MARGIN + CARD.width / 2,
        y: n.y + MARGIN + CARD.height / 2,
    }));
    return {
        at,
        width: view.chartWidth,
        height: d3.max(view.nodes, (n) => n.y)! + CARD.height + MARGIN * 2,
    };
}

function render(panel: Element, view: View) {
    const { outline } = view;
    const { at, width, height } = place(view);
    const shown = [...at.keys()];
    const focusedId = document.activeElement?.closest('.node')?.getAttribute('data-id');
    const hadFocus = panel.contains(document.activeElement);

    const svg = d3.select(panel).select<SVGSVGElement>('.tree-svg');
    svg.selectAll('*').remove();
    svg.attr('hidden', null)
        .classed('outline-tree', outline)
        .attr('aria-label', outline
            ? `${view.title}. Use the up and down arrow keys to move between people, and right and left to open and close a branch.`
            : `${view.title}. Use the arrow keys to move between generations.`)
        .attr('width', width)
        .attr('height', height);

    svg.append('g').attr('class', 'tree-links').selectAll('.link')
        .data(shown.filter((n) => n.parent).map((n) => ({ source: n.parent!, target: n })))
        .join('path')
        .attr('class', 'link')
        .attr('d', ({ source, target }) => {
            const a = at.get(source)!;
            const b = at.get(target)!;
            const y1 = a.y + CARD.height / 2;
            const y2 = b.y - CARD.height / 2;
            if (outline) {
                const rail = a.x - CARD.width / 2 + OUTLINE.indent / 2;
                return a.x === b.x ? `M${rail},${y1}V${y2}` : `M${rail},${y1}V${b.y}H${b.x - CARD.width / 2}`;
            }
            return `M${a.x},${y1}V${(y1 + y2) / 2}H${b.x}V${y2}`;
        });

    const isOpen = (d: PersonNode) => view.open.has(d.data.id);
    const childCount = (d: PersonNode) => `${d.children!.length} ${d.children!.length === 1 ? 'child' : 'children'}`;

    const node = svg.append('g').selectAll<SVGGElement, PersonNode>('.node')
        .data(shown)
        .join('g')
        .attr('class', 'node')
        .attr('role', 'button')
        .attr('tabindex', -1) // focusable straight away; updatePanel picks the tab stop
        .attr('data-id', (d) => d.data.id)
        .attr('aria-label', (d) => `${d.data.name}, generation ${d.depth + 1}`
            + (outline && d.children ? `, ${childCount(d)}` : ''))
        .attr('aria-expanded', (d) => (outline && d.children ? String(isOpen(d)) : null))
        .attr('transform', (d) => `translate(${at.get(d)!.x}, ${at.get(d)!.y})`)
        .on('click', (_event, d) => {
            if (outline && d.children && !isOpen(d)) setOpen(panel, view, d, true, true);
            select(d.data, panel, false, true);
        })
        .on('keydown', (event: KeyboardEvent, d) => onKey(event, panel, view, d));

    const meaning = (d: PersonNode) => String(d.data.data?.name_meaning ?? '');
    // Long names and meanings are cut short on the card, so give them in full on hover.
    node.append('title').text((d) => (meaning(d) ? `${d.data.name}: ${meaning(d)}` : d.data.name));
    node.append('rect')
        .attr('x', -CARD.width / 2)
        .attr('y', -CARD.height / 2)
        .attr('width', CARD.width)
        .attr('height', CARD.height)
        .attr('rx', 5);

    const textX = CARD.text - CARD.width / 2;
    node.append('text')
        .attr('class', 'node-generation')
        .attr('x', textX - 10)
        .attr('y', (d) => (meaning(d) ? -3 : 6))
        .text((d) => d.depth + 1);
    node.append('text')
        .attr('class', 'node-name')
        .attr('x', textX)
        .attr('y', (d) => (meaning(d) ? -3 : 6))
        .text((d) => d.data.name);
    node.filter((d) => meaning(d) !== '')
        .append('text')
        .attr('class', 'node-meaning')
        .attr('x', textX)
        .attr('y', 15)
        .text(meaning);
    node.each(function (d) {
        const width = CARD.width - CARD.text - (outline && d.children ? OUTLINE.toggle + 4 : 12);
        this.querySelectorAll<SVGTextElement>('.node-name, .node-meaning').forEach((text) => fit.call(text, width));
    });

    if (outline) {
        // A pointer shortcut only: the same action is on the arrow keys, and the card says if it's open.
        const toggle = node.filter((d) => !!d.children)
            .append('g')
            .attr('class', 'node-toggle')
            .attr('aria-hidden', 'true')
            .attr('transform', `translate(${CARD.width / 2 - OUTLINE.toggle}, 0)`)
            .on('click', (event: MouseEvent, d) => {
                event.stopPropagation();
                setOpen(panel, view, d, !isOpen(d), true);
            });
        toggle.append('title').text((d) => `${isOpen(d) ? 'Hide' : 'Show'} ${childCount(d)}`);
        toggle.append('rect')
            .attr('x', 2)
            .attr('y', 2 - CARD.height / 2)
            .attr('width', OUTLINE.toggle - 4)
            .attr('height', CARD.height - 4)
            .attr('rx', 6);
        toggle.append('text').attr('x', 15).attr('y', 5).text((d) => d.children!.length);
        toggle.append('path')
            .attr('d', (d) => (isOpen(d) ? 'M28,-2l4,4l4,-4' : 'M30,-4l4,4l-4,4'));
    }

    panel.querySelector<HTMLElement>('.tree-branch-btns')!.hidden = !outline;
    panel.querySelector('.tree-count')!.textContent = shown.length === view.nodes.length
        ? people(shown.length)
        : `Showing ${shown.length} of ${people(view.nodes.length)}`;

    // Redrawing replaces the focused card, so hand focus to its replacement.
    if (hadFocus && focusedId) focusNode(panel, focusedId);
}

/** Opens whole generations, from the top, while the outline stays short enough to take in. */
function startingBranches(nodes: PersonNode[]): Set<number> {
    const perGeneration = d3.rollup(nodes, (v) => v.length, (n) => n.depth);
    let total = 1;
    let depth = 0;
    while (perGeneration.has(depth + 1) && (depth === 0 || total + perGeneration.get(depth + 1)! <= OUTLINE_START)) {
        total += perGeneration.get(depth + 1)!;
        depth++;
    }
    return new Set(nodes.filter((n) => n.depth < depth).map((n) => n.data.id));
}

const needsOutline = (panel: Element, chartWidth: number) =>
    chartWidth > CARD.width + MARGIN * 2
    && chartWidth > panel.querySelector<HTMLElement>('.tree-scroll-box')!.offsetWidth;

function draw(panel: Element, rows: Person[], title: string) {
    const root = layout(stratify(rows));
    // Parents before their children, one branch at a time: the order the outline lists them in.
    const nodes: PersonNode[] = [];
    root.eachBefore((n) => { nodes.push(n); });
    const [minX, maxX] = d3.extent(nodes, (n) => n.x) as [number, number];
    const chartWidth = maxX - minX + CARD.width + MARGIN * 2;

    const view: View = {
        title,
        nodes,
        chartWidth,
        outline: needsOutline(panel, chartWidth),
        open: startingBranches(nodes),
    };
    const person = wanted === null ? undefined : nodes.find((n) => n.data.id === wanted);
    if (person) {
        selected = person.data;
        wanted = null;
        // Panels that loaded first don't know about the selection yet.
        panels?.querySelectorAll('.tree-panel').forEach((other) => {
            if (other !== panel && views.has(other)) updatePanel(other, 'instant');
        });
    }
    reveal(view);
    render(panel, view);
    views.set(panel, view);
    panel.querySelector<HTMLInputElement>('.find-input')!.disabled = false;
    scrollToNode(panel, root, 'instant');
}

// Adding a panel or resizing the window can change which drawing fits.
const resizes = new ResizeObserver((entries) => {
    for (const { target } of entries) {
        const panel = target.closest('.tree-panel');
        const view = panel && views.get(panel);
        if (!view || !panel.isConnected) continue;
        const outline = needsOutline(panel, view.chartWidth);
        if (outline === view.outline) continue;
        view.outline = outline;
        reveal(view);
        render(panel, view);
        scrollToNode(panel, view.nodes[0], 'instant');
        updatePanel(panel, 'instant');
    }
});

/** Text is measured to fit the cards, so its fonts are needed first. Without them, the fallbacks are measured. */
const cardFonts = () => Promise.race([
    Promise.allSettled([
        document.fonts.load('600 20px "Crimson Pro Variable"'),
        document.fonts.load('13px "Atkinson Hyperlegible Next Variable"'),
    ]),
    new Promise((done) => setTimeout(done, 2000)),
]);

/** Draws the genealogy chosen in this panel's picker. */
export async function load(panel: Element) {
    const picker = panel.querySelector<HTMLSelectElement>('.genealogy-select')!;
    const id = picker.value;
    if (!id) return;
    saveAddress();
    const title = picker.selectedOptions[0].text;

    resizes.observe(panel.querySelector('.tree-scroll-box')!);
    views.delete(panel);
    // Emptied rather than hidden, so nothing moves when the genealogy arrives.
    panel.querySelector('.tree-count')!.textContent = '';
    panel.querySelector<HTMLElement>('.tree-branch-btns')!.hidden = true;
    const finder = panel.querySelector<HTMLInputElement>('.find-input')!;
    finder.value = '';
    finder.disabled = true;
    const svg = panel.querySelector('.tree-svg')!;
    svg.replaceChildren();
    svg.setAttribute('hidden', '');
    updatePanel(panel, 'instant');
    panel.setAttribute('aria-label', title);
    showMessage(panel, 'Loading genealogy…');

    try {
        const [response] = await Promise.all([fetch(`/api/genealogy/${id}`), cardFonts()]);
        if (!response.ok) throw new Error(`Request failed: ${response.status}`);
        const rows: Person[] = await response.json();
        // Another genealogy was picked, or the panel removed, while this one loaded.
        if (picker.value !== id || !panel.isConnected) return;

        if (rows.length === 0) {
            showMessage(panel, 'This genealogy has no people in it yet.');
            announce(`${title} is empty.`);
            return;
        }
        panel.querySelector<HTMLElement>('.tree-message')!.hidden = true;
        draw(panel, rows, title);
        updatePanel(panel, 'instant');
        announce(`${title} loaded. ${people(rows.length)}.`);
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
    const target = e.target as Element;
    const panel = target.closest('.tree-panel');
    if (!panel) return;
    if (target.closest('.retry-btn')) load(panel);

    const view = views.get(panel);
    const openAll = target.closest('.open-all-btn');
    if (!view || !(openAll || target.closest('.close-all-btn'))) return;
    view.open = new Set((openAll ? view.nodes : view.nodes.slice(0, 1)).map((n) => n.data.id));
    render(panel, view);
    updatePanel(panel, 'instant', !!openAll);
    announce(panel.querySelector('.tree-count')!.textContent!);
});

/** Selects a match for the search text: the first one, or the one after the current selection. */
function find(panel: Element, next: boolean) {
    const view = views.get(panel);
    if (!view) return;
    const matches = findMatches(panel, view);
    if (matches.length === 0) return showFindCount(panel, view);
    const current = matches.findIndex((n) => n.data.id === selected?.id);
    // While typing, stay on the current person for as long as they still match.
    const match = next ? matches[(current + 1) % matches.length] : matches[Math.max(current, 0)];
    select(match.data, panel, true);
}

panels?.addEventListener('input', (e) => {
    const target = e.target as Element;
    if (target.matches('.find-input')) find(target.closest('.tree-panel')!, false);
});
panels?.addEventListener('submit', (e) => {
    e.preventDefault();
    find((e.target as Element).closest('.tree-panel')!, true);
});
