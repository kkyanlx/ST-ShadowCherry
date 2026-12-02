/*  ✦ Shadow Cherry · while a reply is on its way: the moth and the "is typing" cameo  */

import { ctx, getSettings, T, cameo } from './core.js';
import { homeEl } from './home.js';

/* ── the moth waits with you ──────────────────────────── */
// From the moment a message is sent until the first word of the reply arrives
// (the thinking included), the stop button is a moth that slowly flaps its wings.
// The flag lives on <body>; the drawing is in style.css.
function waiting(on) {
    if (on) document.body.dataset.scWait = '1';
    else delete document.body.dataset.scWait;
}

/* ── "is typing" ───────────────────────────────────────── */
// Under the last message, from "sent" until the reply appears: the character's
// cameo breathing light and a bubble with three twinkling stars. It goes away
// when the reply's message shows up (its thinking included) or its first word
// arrives, and when the generation ends or stops.
let typingEl = null;

function typingCharacter(opts) {
    const { characters, characterId } = ctx();
    // a group sends each member's turn with force_chid; a one-on-one chat is the open character
    const forced = opts?.force_chid;
    const id = forced !== undefined && forced !== null && forced !== '' && Number.isInteger(Number(forced)) ? Number(forced) : Number(characterId);
    return characters?.[id] || null;
}

function showTyping(opts) {
    hideTyping();
    if (!getSettings().typing) return;
    const chatEl = document.getElementById('chat');
    const c = typingCharacter(opts);
    if (!chatEl || !c || homeEl?.isConnected) return;
    const atBottom = chatEl.scrollHeight - chatEl.scrollTop - chatEl.clientHeight < 120;
    typingEl = document.createElement('div');
    typingEl.id = 'sc-typing';
    typingEl.setAttribute('role', 'status');
    typingEl.setAttribute('aria-label', T.typing(c.name));
    typingEl.innerHTML = `${cameo(c, 'sc-typing-cameo')}
        <span class="sc-typing-stars" aria-hidden="true"><span>✦</span><span>✧</span><span>✦</span></span>`;
    chatEl.appendChild(typingEl);
    if (atBottom) requestAnimationFrame(() => { chatEl.scrollTop = chatEl.scrollHeight; });
}

function hideTyping() {
    typingEl?.remove();
    typingEl = null;
}

// keeps the indicator last while the chat grows, and drops it once the reply's message is there
function onChatGrow(records) {
    if (!typingEl?.isConnected) return;
    const added = records.flatMap((r) => [...r.addedNodes]).filter((n) => n instanceof HTMLElement && n.classList.contains('mes'));
    if (!added.length) return;
    if (added.some((n) => n.getAttribute('is_user') === 'false' && n.getAttribute('is_system') !== 'true')) { hideTyping(); return; }
    typingEl.parentElement.appendChild(typingEl);
}

/* ── one reply being waited for ───────────────────────── */
// The moth and the "is typing" cameo start when SillyTavern announces a generation
// and stop on its events. But it can still call the generation off without an event
// (no API connection, server unreachable, a backend that cannot stream), so two
// more things end the wait: <body data-generating> going away, and that flag not
// having appeared a few seconds after the announcement.
const START_GRACE = 8000;
const LATE_START = 60000;
let turn = null;          // { opts, typing, at } until the reply begins to arrive or the turn is called off
let turnTimer = null;
const isGenerating = () => document.body.dataset.generating === 'true';

function turnBegan(type, opts) {
    if (ctx().onlineStatus === 'no_connection') return;      // nothing will be generated
    turn = { opts, typing: type !== 'impersonate', at: Date.now() };   // impersonation writes your own message
    waiting(true);
    if (turn.typing) showTyping(opts);
    clearTimeout(turnTimer);
    turnTimer = setTimeout(() => { if (!isGenerating()) { waiting(false); hideTyping(); } }, START_GRACE);
}

function turnOver() {
    turn = null;
    clearTimeout(turnTimer);
    waiting(false);
    hideTyping();
}

function onGeneratingFlag() {
    if (!isGenerating()) { turnOver(); return; }
    // a slow server: the generation started after the grace period had ended the wait
    if (!turn || document.body.dataset.scWait) return;
    if (Date.now() - turn.at > LATE_START) { turn = null; return; }      // too late to be the same turn
    waiting(true);
    if (turn.typing) showTyping(turn.opts);
}

export {
    hideTyping,
    onChatGrow,
    turnBegan,
    turnOver,
    onGeneratingFlag,
};
