/*  ✦ Shadow Cherry · the drop cap: which messages get one, and in which font  */

import { getSettings } from './core.js';

// the drop cap is drawn by style.css; this switches it on and off
function applyDropCap() {
    document.body.classList.toggle('sc-dropcap', !!getSettings().dropCap);
    if (getSettings().dropCap) markAllCaps();
}

// The cap is sized from its own font's letter heights. Italiana has Latin letters only,
// so a Russian (or any other) first letter would be drawn by the next font in line while
// still being measured by Italiana, and it slips a line down. Messages that start with
// such a letter are marked, and style.css gives their cap a font that has the letter.
const LATIN_LETTER = /[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/;
// A dash is not "punctuation before the letter" for ::first-letter, so a reply that
// opens with "— Привет" would get a giant dash, and «…» a giant quote with the letter.
// Messages that do not start with a letter or digit are marked "none": no cap at all.
function markCap(mes) {
    const p = mes.querySelector(':scope .mes_text > p:not(:empty)');
    let first = '';
    if (p) {
        const text = document.createTreeWalker(p, 4); // SHOW_TEXT; stop at the first visible character
        let node;
        while ((node = text.nextNode())) {
            const match = /\S/u.exec(node.nodeValue || '');
            if (match) { first = match[0]; break; }
        }
    }
    const state = !first ? '' : !/[\p{L}\p{N}]/u.test(first) ? 'none' : LATIN_LETTER.test(first) ? '' : 'alt';
    if (state) { if (mes.dataset.scCap !== state) mes.dataset.scCap = state; }
    else if (mes.dataset.scCap) delete mes.dataset.scCap;
}

function markAllCaps() {
    document.querySelectorAll('#chat .mes').forEach(markCap);
}
// messages appear, stream in, get edited and swiped: recheck only the ones that changed
const capQueue = new Set();
let capFrame = 0;
function onChatText(records) {
    if (!getSettings().dropCap) return;
    for (const r of records) {
        const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        const mes = el?.closest?.('.mes_text')?.closest('.mes');
        if (mes) capQueue.add(mes);
        else for (const n of r.addedNodes) if (n.nodeType === 1) {
            if (n.matches('.mes_text')) { const m = n.closest('.mes'); if (m) capQueue.add(m); }
            else (n.matches('.mes') ? [n] : n.querySelectorAll('.mes')).forEach((m) => capQueue.add(m));
        }
    }
    if (capQueue.size && !capFrame) capFrame = requestAnimationFrame(() => {
        capFrame = 0;
        if (getSettings().dropCap) capQueue.forEach((m) => { if (m.isConnected) markCap(m); });
        capQueue.clear();
    });
}

export {
    applyDropCap,
    onChatText,
};
