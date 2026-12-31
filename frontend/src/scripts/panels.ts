// Starts the genealogy page: loads the list of genealogies, then adds and removes panels.
import { load, preselect, saveAddress } from './genealogy';

interface Source {
    id: number;
    name: string;
}

const panels = document.getElementById('panels')!;
const notice = document.getElementById('panels-notice')!;
const addButton = document.getElementById('add-btn') as HTMLButtonElement;
const template = document.getElementById('panel-template') as HTMLTemplateElement;

function addPanel(): HTMLSelectElement {
    const panel = template.content.querySelector('.tree-panel')!.cloneNode(true) as HTMLElement;
    panels.append(panel);
    return panel.querySelector('select')!;
}

function showNotice(text: string) {
    const message = document.createElement('p');
    message.textContent = text;
    notice.replaceChildren(message);
}

async function start(retrying = false) {
    showNotice('Loading genealogies…');
    let sources: Source[];
    try {
        const response = await fetch('/api/sources');
        if (!response.ok) throw new Error(`Request failed: ${response.status}`);
        sources = await response.json();
    } catch (error) {
        console.error(error);
        showNotice("The genealogies couldn't be loaded.");
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-outline btn-sm mt-4';
        button.textContent = 'Try again';
        button.addEventListener('click', () => start(true));
        notice.append(button);
        // The button that was pressed is gone, so move focus to its replacement.
        if (retrying) button.focus();
        return;
    }
    if (sources.length === 0) {
        showNotice('No genealogies have been added yet.');
        return;
    }

    // Every panel is copied from the template, so the options only need adding once.
    template.content.querySelector('select')!
        .append(...sources.map(({ id, name }) => new Option(name, String(id))));
    notice.hidden = true;
    addButton.disabled = false;

    // An address like ?g=2,5&person=11 opens those genealogies with that person selected.
    const params = new URLSearchParams(location.search);
    const asked = (params.get('g') ?? '').split(',')
        .filter((id) => sources.some((source) => String(source.id) === id));
    preselect(Number(params.get('person')) || null);

    // Add every panel before loading any, because loading updates the address from the panels.
    const pickers = (asked.length > 0 ? asked : [String(sources[0].id)]).map((id) => {
        const picker = addPanel();
        picker.value = id;
        return picker;
    });
    if (retrying) pickers[0].focus();
    pickers.forEach((picker) => load(picker.closest('.tree-panel')!));
}

addButton.addEventListener('click', () => addPanel().focus());

panels.addEventListener('click', (e) => {
    const button = (e.target as Element).closest('.remove-btn');
    if (!button) return;
    button.closest('.tree-panel')?.remove();
    saveAddress();
    addButton.focus();
});

start();
