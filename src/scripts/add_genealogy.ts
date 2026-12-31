// Adds and removes genealogy panels for side-by-side comparison.
const panels = document.getElementById('panels');
const addButton = document.getElementById('add-btn');
const template = document.getElementById('panel-template') as HTMLTemplateElement | null;

addButton?.addEventListener('click', () => {
    const panel = template?.content.querySelector('.tree-panel')?.cloneNode(true) as HTMLElement | undefined;
    if (!panel || !panels) return;
    panels.append(panel);
    panel.querySelector('select')?.focus();
});

panels?.addEventListener('click', (e) => {
    const button = (e.target as Element).closest('.remove-btn');
    if (!button) return;
    button.closest('.tree-panel')?.remove();
    addButton?.focus();
});
