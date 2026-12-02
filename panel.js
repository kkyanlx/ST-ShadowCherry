/*  ✦ Shadow Cherry · the settings panel in the extensions drawer  */

import { getSettings, save, T, esc } from './core.js';
import { view, render, mount } from './home.js';
import { hideTyping } from './typing.js';
import { applyHint, updateCloseButton, syncThemeNote } from './ui.js';
import { applyDropCap } from './dropcap.js';

/* ── settings panel ───────────────────────────────────── */
function buildPanel() {
    const host = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    if (!host || document.getElementById('sc-settings')) return;
    host.insertAdjacentHTML('beforeend', `
        <div id="sc-settings" class="sc-settings">
            <div class="inline-drawer">
                <div class="inline-drawer-toggle inline-drawer-header">
                    <b><span class="sc-star">✦</span> Shadow Cherry</b>
                    <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
                </div>
                <div class="inline-drawer-content">
                    <label class="checkbox_label" for="sc-home-on">
                        <input id="sc-home-on" type="checkbox">
                        <span>${T.panelHome}</span>
                    </label>
                    <label class="checkbox_label" for="sc-close-on">
                        <input id="sc-close-on" type="checkbox">
                        <span>${T.panelClose}</span>
                    </label>
                    <label class="checkbox_label" for="sc-dropcap-on">
                        <input id="sc-dropcap-on" type="checkbox">
                        <span>${T.panelDropCap}</span>
                    </label>
                    <label class="checkbox_label" for="sc-typing-on">
                        <input id="sc-typing-on" type="checkbox">
                        <span>${T.panelTyping}</span>
                    </label>
                    <label class="checkbox_label" for="sc-tags-on">
                        <input id="sc-tags-on" type="checkbox">
                        <span>${T.panelTags}</span>
                    </label>
                    <label class="sc-field" for="sc-hint">
                        <span>${T.panelHint}</span>
                        <span class="sc-field-row">
                            <input id="sc-hint" class="text_pole" type="text" placeholder="${T.hintEmpty}" autocomplete="off">
                            <button type="button" id="sc-hint-reset" class="menu_button">${esc(T.hintReset)}</button>
                        </span>
                    </label>
                    <p id="sc-theme-note" class="sc-note" hidden>${esc(T.themeMissing)}</p>
                </div>
            </div>
        </div>`);
    const s = getSettings();
    const box = document.getElementById('sc-home-on');
    box.checked = !!s.home;
    box.addEventListener('change', () => { s.home = box.checked; save(); mount(); });
    const closeBox = document.getElementById('sc-close-on');
    closeBox.checked = !!s.closeButton;
    closeBox.addEventListener('change', () => { s.closeButton = closeBox.checked; save(); updateCloseButton(); });
    const capBox = document.getElementById('sc-dropcap-on');
    capBox.checked = !!s.dropCap;
    capBox.addEventListener('change', () => { s.dropCap = capBox.checked; save(); applyDropCap(); });
    const typingBox = document.getElementById('sc-typing-on');
    typingBox.checked = !!s.typing;
    typingBox.addEventListener('change', () => { s.typing = typingBox.checked; save(); if (!s.typing) hideTyping(); });
    const tagsBox = document.getElementById('sc-tags-on');
    tagsBox.checked = !!s.tags;
    tagsBox.addEventListener('change', () => { s.tags = tagsBox.checked; save(); if (!s.tags) view.tags = []; render(); });
    const hintBox = document.getElementById('sc-hint');
    hintBox.value = typeof s.hint === 'string' ? s.hint : T.hint;
    hintBox.addEventListener('input', () => { s.hint = hintBox.value; save(); applyHint(); });
    document.getElementById('sc-hint-reset').addEventListener('click', () => {
        s.hint = null; hintBox.value = T.hint; save(); applyHint();
    });
    syncThemeNote();
}

export {
    buildPanel,
};
