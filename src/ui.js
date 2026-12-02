/*  ✦ Shadow Cherry · the message box hint, the close-chat cross, theme detection, fonts  */

import { ctx, getSettings, T, st, toast, themeOn } from './core.js';
import { captureCurrentSnip } from './home.js';

/* ── message box hint ─────────────────────────────────── */
// SillyTavern writes "Type a message, or /? for help" into the empty box whenever
// the API connects, taking it from the box's connected_text attribute; the hint
// replaces that text. "Not connected to API!" stays, it is a real warning.
let hintShown = null;
function applyHint() {
    const box = document.getElementById('send_textarea');
    if (!box) return;
    if (box.dataset.scOrig === undefined) box.dataset.scOrig = box.getAttribute('connected_text') || '';
    const s = getSettings();
    const text = typeof s.hint === 'string' ? s.hint : T.hint;
    box.setAttribute('connected_text', text);
    if (box.placeholder === box.dataset.scOrig || box.placeholder === hintShown) box.placeholder = text;
    hintShown = text;
}

/* ── close-chat cross on the top bar ──────────────────── */
// Sits before the first top-bar button and shows only while a chat is open.
// It is not a .drawer-toggle, so SillyTavern's drawer logic leaves it alone.
function closeButton() {
    let btn = document.getElementById('sc-close-chat');
    if (!btn) {
        const holder = document.getElementById('top-settings-holder');
        if (!holder) return null;
        btn = document.createElement('div');
        btn.id = 'sc-close-chat';
        btn.className = 'drawer';
        btn.innerHTML = `<div class="drawer-header"><div class="drawer-icon closedIcon interactable" role="button" tabindex="0" title="${T.close}" aria-label="${T.close}"></div></div>`;
        holder.prepend(btn);
        const icon = btn.querySelector('.drawer-icon');
        let closing = false;
        const run = async () => {
            if (closing) return;
            closing = true;
            try {
                captureCurrentSnip();
                const m = await st();
                if (m?.closeCurrentChat) await m.closeCurrentChat();
                else await ctx().executeSlashCommandsWithOptions?.('/closechat');
            } catch (e) {
                console.error('[Shadow Cherry] close chat failed', e);
                toast('error', T.failed);
            } finally { closing = false; }
        };
        icon.addEventListener('click', run);
        icon.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); run(); } });
    }
    return btn;
}
function updateCloseButton() {
    const s = getSettings();
    const btn = closeButton();
    if (!btn) return;
    const hidden = !s.closeButton || ctx().getCurrentChatId() === undefined;
    if (btn.hidden !== hidden) btn.hidden = hidden;
}

/* ── is the Shadow Cherry preset active? ─────────────── */
// The preset defines --sc-bone on :root. Moonlit applies it after start-up and the
// user can switch presets at any time, so this is re-checked when <head> changes.
// While it is active, <body> has .sc-theme: the rules that reshape avatars and other
// extensions' buttons apply only then, never under someone else's preset.
function syncThemeNote() {
    const note = document.getElementById('sc-theme-note');
    if (note) note.hidden = themeOn();
}
let themeFrame = 0;
function checkTheme() {
    themeFrame = 0;
    const on = !!getComputedStyle(document.documentElement).getPropertyValue('--sc-bone').trim();
    if (on !== themeOn()) document.body.classList.toggle('sc-theme', on);
    syncThemeNote();
}
function watchTheme() {
    checkTheme();
    new MutationObserver(() => { if (!themeFrame) themeFrame = requestAnimationFrame(checkTheme); })
        .observe(document.head, { childList: true, subtree: true, characterData: true });
}

// The preset imports every font it uses. Without it (another theme), load just what
// the home, the tarot card and the drop cap need. Decided a moment after start-up,
// because Moonlit may apply the preset after this extension has started.
function loadFonts() {
    const run = () => {
        if (themeOn() || document.getElementById('sc-fonts')) return;
        const link = document.createElement('link');
        link.id = 'sc-fonts'; link.rel = 'stylesheet'; link.media = 'print';
        link.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500&family=Italiana&family=Spectral:ital@0;1&family=Special+Elite&family=PT+Mono&display=swap';
        link.onload = () => { link.media = 'all'; };
        document.head.appendChild(link);
    };
    setTimeout(run, 2000);
}

export {
    applyHint,
    updateCloseButton,
    watchTheme,
    syncThemeNote,
    loadFonts,
};
