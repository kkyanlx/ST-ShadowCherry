/*  ✦ Shadow Cherry · draw a card: a random character as one of the major arcana  */

import { ctx, getSettings, T, NUMERALS, esc, characterBy, hasChats } from './core.js';
import { openCharacterChatFile, newChat } from './home.js';

/* ── draw a card ──────────────────────────────────────── */
// A random character, face down first, then turned over as one of the major arcana.
// The arcana is chance too: it is a mood for the evening, not a reading.
const TAROT_BACK = `<svg viewBox="0 0 100 160" aria-hidden="true">
    <rect x="4" y="4" width="92" height="152" rx="5"/><rect x="9" y="9" width="82" height="142" rx="2.5" stroke-width=".6"/>
    <circle cx="50" cy="80" r="23"/><circle cx="50" cy="80" r="29" stroke-width=".5" stroke-dasharray="1 3"/>
    <path d="M55 64A16 16 0 1 0 55 96A20 20 0 0 1 55 64Z" class="f"/>
    <path d="M50 30L51.2 37.8L59 39L51.2 40.2L50 48L48.8 40.2L41 39L48.8 37.8Z" class="f"/>
    <path d="M50 112L51.2 119.8L59 121L51.2 122.2L50 130L48.8 122.2L41 121L48.8 119.8Z" class="f"/>
    <path d="M50 14V22M50 138V146M14 80H22M78 80H86" stroke-width=".7"/>
    <path d="M15 15L21 15M15 15L15 21M85 15L79 15M85 15L85 21M15 145L21 145M15 145L15 139M85 145L79 145M85 145L85 139" stroke-width=".7"/>
</svg>`;
let tarotEl = null, tarotLast = null, tarotPick = null, tarotFocus = null;
let tarotDealTimer = null;
let cleanupTarotViewport = () => {};

// A phone's visible area can shrink or move independently of the layout
// viewport (browser bars, keyboard, zoom). Keep the overlay inside that area.
function watchTarotViewport(el) {
    const viewport = window.visualViewport;
    const update = () => {
        el.style.setProperty('--sc-t-viewport-height', `${viewport?.height || window.innerHeight}px`);
        el.style.setProperty('--sc-t-viewport-width', `${viewport?.width || window.innerWidth}px`);
        el.style.setProperty('--sc-t-viewport-top', `${viewport?.offsetTop || 0}px`);
        el.style.setProperty('--sc-t-viewport-left', `${viewport?.offsetLeft || 0}px`);
    };
    update();
    window.addEventListener('resize', update, { passive: true });
    viewport?.addEventListener('resize', update, { passive: true });
    viewport?.addEventListener('scroll', update, { passive: true });
    return () => {
        window.removeEventListener('resize', update);
        viewport?.removeEventListener('resize', update);
        viewport?.removeEventListener('scroll', update);
    };
}

function tarotPool() {
    const s = getSettings();
    const all = ctx().characters.filter((c) => c && !s.archived.includes(c.avatar));
    return all.length > 1 ? all.filter((c) => c.avatar !== tarotLast) : all;
}

function tarotFront(c, n) {
    const [arc] = T.arcana[n];
    const full = c.avatar && c.avatar !== 'none' ? `/characters/${encodeURIComponent(c.avatar)}` : '';
    const thumb = full ? ctx().getThumbnailUrl('avatar', c.avatar) : '';
    return `<span class="sc-t-num">${NUMERALS[n]}</span>
        <span class="sc-t-win">${full ? `<img src="${esc(thumb || full)}" data-full="${thumb ? esc(full) : ''}" decoding="async" alt="">` : `<span class="sc-ini">${esc((c.name || '?').trim().charAt(0).toUpperCase())}</span>`}</span>
        <span class="sc-t-name">${esc(c.name)}</span>
        <span class="sc-t-arc">${esc(arc)}</span>`;
}

function dealTarot() {
    const pool = tarotPool();
    if (!pool.length || !tarotEl) return;
    const c = pool[Math.floor(Math.random() * pool.length)];
    const n = Math.floor(Math.random() * T.arcana.length);
    tarotPick = c.avatar; tarotLast = c.avatar;
    tarotEl.querySelector('.sc-t-front').innerHTML = tarotFront(c, n);
    const img = tarotEl.querySelector('.sc-t-win img');
    // SillyTavern's small thumbnail first (the card is at most ~230px wide, so the
    // full-size upload is wasted bytes), then the full picture, then the initial
    img?.addEventListener('error', () => {
        if (img.dataset.full) { img.src = img.dataset.full; img.dataset.full = ''; return; }
        img.insertAdjacentHTML('afterend', `<span class="sc-ini">${esc((c.name || '?').trim().charAt(0).toUpperCase())}</span>`);
        img.remove();
    });
    tarotEl.querySelector('.sc-t-read').innerHTML = `<b>${esc(T.arcana[n][0])}</b> — ${esc(T.arcana[n][1])}`;
    tarotEl.querySelector('[data-t="open"]').textContent = hasChats(c) ? T.openChat : T.startChat;
}

function flipTarot(up) {
    tarotEl?.classList.toggle('sc-t-up', up);
}

function openTarot() {
    if (tarotEl) return;
    if (!tarotPool().length) return;
    tarotFocus = document.activeElement;
    tarotEl = document.createElement('div');
    tarotEl.id = 'sc-tarot';
    tarotEl.setAttribute('role', 'dialog');
    tarotEl.setAttribute('aria-modal', 'true');
    tarotEl.setAttribute('aria-label', T.draw);
    tarotEl.innerHTML = `
        <div class="sc-t-stage">
            <div class="sc-t-card">
                <div class="sc-t-face sc-t-back">${TAROT_BACK}</div>
                <div class="sc-t-face sc-t-front"></div>
            </div>
        </div>
        <p class="sc-t-read" aria-live="polite"></p>
        <div class="sc-t-acts">
            <button type="button" class="sc-btn sc-fill" data-t="open"></button>
            <button type="button" class="sc-btn" data-t="again">${T.drawAgain}</button>
            <button type="button" class="sc-btn sc-t-x" data-t="close" aria-label="${T.closeT}">✕</button>
        </div>`;
    document.body.appendChild(tarotEl);
    cleanupTarotViewport = watchTarotViewport(tarotEl);
    dealTarot();
    const el = tarotEl;
    requestAnimationFrame(() => { if (tarotEl === el) el.classList.add('sc-t-in'); });
    tarotDealTimer = setTimeout(() => {
        tarotDealTimer = null;
        if (tarotEl !== el) return;
        flipTarot(true); el.querySelector('[data-t="open"]')?.focus({ preventScroll: true });
    }, 650);

    tarotEl.addEventListener('click', (e) => {
        if (tarotEl !== el) return; // the fading-out dialog no longer owns actions
        const b = e.target.closest('[data-t]');
        if (!b) { if (e.target === tarotEl) closeTarot(); return; }
        if (b.dataset.t === 'close') closeTarot();
        else if (b.dataset.t === 'again') {
            if (!tarotEl.classList.contains('sc-t-up')) return;
            flipTarot(false);
            tarotDealTimer = setTimeout(() => {
                tarotDealTimer = null;
                if (tarotEl !== el) return;
                dealTarot(); flipTarot(true);
            }, 520);
        } else if (b.dataset.t === 'open') {
            const c = characterBy(tarotPick);
            closeTarot();
            if (!c) return;
            if (hasChats(c)) openCharacterChatFile(c.avatar, c.chat);
            else newChat(c.avatar);
        }
    });
    tarotEl.addEventListener('keydown', (e) => {
        if (tarotEl !== el) return;
        if (e.key === 'Escape') { e.preventDefault(); closeTarot(); }
        if (e.key === 'Tab') {      // keep the keyboard inside the dialog
            const items = [...tarotEl.querySelectorAll('button')];
            const i = items.indexOf(document.activeElement);
            const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i + 1) % items.length;
            e.preventDefault(); items[next].focus();
        }
    });
}

function closeTarot() {
    const el = tarotEl;
    if (!el) return;
    clearTimeout(tarotDealTimer); tarotDealTimer = null;
    cleanupTarotViewport();
    cleanupTarotViewport = () => {};
    tarotEl = null;
    el.classList.remove('sc-t-in');
    setTimeout(() => el.remove(), 300);
    try { tarotFocus?.focus?.({ preventScroll: true }); } catch { /* the button may be gone */ }
}

export {
    openTarot,
    closeTarot,
};
