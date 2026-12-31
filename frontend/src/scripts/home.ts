// The home page: the year slider on the lifespans, and a link to each genealogy.
const chart = document.querySelector<HTMLElement>('.lifespan-chart')!;
const slider = document.querySelector<HTMLInputElement>('#year')!;
const lives = [...chart.querySelectorAll<HTMLElement>('li')].map((bar) => {
    const from = Number(bar.style.getPropertyValue('--from'));
    return { bar, from, to: from + Number(bar.style.getPropertyValue('--years')) };
});

function showYear() {
    const year = Number(slider.value);
    let alive = 0;
    for (const { bar, from, to } of lives) {
        const living = from <= year && year < to;
        bar.classList.toggle('alive', living);
        if (living) alive++;
    }
    chart.style.setProperty('--year', String(year));
    const answer = `${alive} of these ${lives.length}`;
    document.getElementById('year-number')!.textContent = String(year);
    document.getElementById('year-answer')!.textContent = answer;
    slider.setAttribute('aria-valuetext', `Year ${year}, ${answer} alive`);
}
slider.addEventListener('input', showYear);
showYear();

const box = document.getElementById('passages')!;

async function start() {
    const response = await fetch('/api/sources');
    if (!response.ok) throw new Error(`Request failed: ${response.status}`);
    const sources: { id: number; name: string }[] = await response.json();
    if (sources.length === 0) return;

    const list = document.createElement('ul');
    list.className = 'passages';
    for (const { id, name } of sources) {
        // "Genesis 5 (Adam to Noah)" is shown as a passage and what it covers.
        const [, passage, about] = name.match(/^(.+?)\s*\((.+)\)$/) ?? [null, name, ''];
        const link = document.createElement('a');
        link.href = `/projects/genealogy?g=${id}`;
        const title = document.createElement('span');
        title.className = 'passage-name';
        title.textContent = passage;
        link.append(title, ' ', about);
        const item = document.createElement('li');
        item.append(link);
        list.append(item);
    }
    box.replaceChildren(list);
}

// If this fails, the page keeps its plain link to the genealogies.
start().catch(console.error);
