/*  ✦  Shadow Cherry  ✦
    影色のさくらんぼ · fog, ash & porcelain rose
    a SillyTavern extension by ewwn1h

    Replaces the welcome screen with rows of character cameos that scroll
    sideways (pinned, recent, frequent, everyone, new) and adds a "close chat"
    cross to the top bar. Tap a cameo to see that character's chats and search
    inside them; draw a tarot card to pick someone at random. While a reply is
    on its way, the moth on the stop button flaps its wings and the character's
    cameo glows under the last message with three twinkling stars.
    The theme itself lives in the Moonlit Echoes preset.
*/

import { ctx, getSettings } from './src/core.js';
import {
    homeEl, renaming, chatCounts, snipChats, render, renderBody, mount, onClick, onInput, onImageError,
    captureCurrentSnip, invalidateSnip, moveFav, verifyDeletedFavourite, moveCharacter, dropCharacter,
} from './src/home.js';
import { closeTarot } from './src/tarot.js';
import { onChatGrow, turnBegan, turnOver, onGeneratingFlag } from './src/typing.js';
import { applyHint, updateCloseButton, watchTheme, loadFonts } from './src/ui.js';
import { buildPanel } from './src/panel.js';
import { applyDropCap, onChatText } from './src/dropcap.js';
import { initAvatars } from './src/avatars.js';

function init() {
    getSettings();
    watchTheme();
    buildPanel();
    applyDropCap();
    applyHint();

    const chatEl = document.getElementById('chat');
    if (chatEl) {
        new MutationObserver((records) => { updateCloseButton(); mount(); onChatGrow(records); }).observe(chatEl, { childList: true });
        new MutationObserver(onChatText).observe(chatEl, { childList: true, subtree: true, characterData: true });
        initAvatars(chatEl);
        chatEl.addEventListener('click', onClick);
        chatEl.addEventListener('input', onInput);
        chatEl.addEventListener('error', onImageError, true);
    }
    const { eventSource, eventTypes: E } = ctx();
    const on = (type, fn) => { if (type) eventSource?.on?.(type, fn); };     // older versions lack some events
    const redraw = () => { if (homeEl?.isConnected) render(); else mount(); };
    // the character whose chat is open: its count is what changes while the home is away
    const current = () => ctx().characters?.[ctx().characterId]?.avatar;

    on(E.CHAT_CHANGED, () => { turnOver(); closeTarot(); captureCurrentSnip(); chatCounts.delete(current()); updateCloseButton(); mount(); });
    for (const type of [E.MESSAGE_SENT, E.MESSAGE_RECEIVED, E.MESSAGE_EDITED, E.MESSAGE_UPDATED, E.MESSAGE_SWIPED, E.MESSAGE_DELETED]) on(type, captureCurrentSnip);
    // the moth and the cameo: from "sent" to the first word of the reply; quiet background generations do not count
    on(E.GENERATION_AFTER_COMMANDS, (type, opts, dryRun) => { if (!dryRun && type !== 'quiet') turnBegan(type, opts); });
    on(E.STREAM_TOKEN_RECEIVED, (text) => { if (String(text ?? '').trim()) turnOver(); });
    for (const type of [E.MESSAGE_RECEIVED, E.GENERATION_ENDED, E.GENERATION_STOPPED]) on(type, turnOver);
    new MutationObserver(onGeneratingFlag).observe(document.body, { attributes: true, attributeFilter: ['data-generating'] });
    on(E.CHAT_DELETED, (name) => {
        const a = current();
        void verifyDeletedFavourite(`${name}.jsonl`);
        if (a) chatCounts.delete(a);
        for (const [avatar, file] of snipChats) if (file === name) invalidateSnip(avatar);
        redraw();
    });
    on(E.CHAT_RENAMED, (d) => { if (!renaming && d?.avatarId && !d.groupId) moveFav(d.avatarId, d.oldFileName, d.newFileName); });
    on(E.CHARACTER_EDITED, redraw);
    on(E.CHARACTER_RENAMED, moveCharacter);
    on(E.CHARACTER_DELETED, (d) => { dropCharacter(d?.character?.avatar); redraw(); });
    // the character list was read again (a new card, an import): show it without touching the search box
    on(E.CHARACTER_PAGE_LOADED, () => renderBody({ onlyIfChanged: true }));
    mount();
    updateCloseButton();
    loadFonts();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
