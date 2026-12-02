import {
    ctx, getSettings, save, T, esc, stripExt, chatTitle, toMoment, dayLabel, isToday, agoLabel, moonHtml,
    st, toast, characterIndex, characterBy, hasChats, chattedCharacters, cameo,
} from './core.js';
import { openTarot } from './tarot.js';

/*  ✦ Shadow Cherry · the home: rows of cameos, a character's page, search in chats  */

/* ── state ────────────────────────────────────────────── */
// mode: 'shelf' (rows) · 'all' (everyone, as a grid) · 'page' (one character's chats)
const view = { mode: 'shelf', prev: 'shelf', avatar: null, query: '', tags: [], archive: false, openMenu: null, chats: null, chatQuery: '', found: null };
const ROW_MAX = 12;       // cameos per sideways row; "frequent" and "all" appear once there are more
const lastSnips = new Map(); // avatar -> last line of their latest chat
const chatCounts = new Map();   // avatar -> number of chats (lazy, cached)
const pendingCounts = new Set(); // avatars whose count is being fetched right now
const snipChats = new Map();
const snipRequests = new Map();

function invalidateSnip(avatar) {
    lastSnips.delete(avatar);
    snipChats.delete(avatar);
    snipRequests.get(avatar)?.abort();
    snipRequests.delete(avatar);
}
function captureCurrentSnip() {
    const context = ctx();
    if (context.getCurrentChatId() === undefined) return;
    const c = context.characters?.[context.characterId];
    if (!c || !Array.isArray(context.chat)) return;
    const file = stripExt(context.getCurrentChatId());
    // Do not associate a welcome/temporary chat with a character's saved chat.
    if (file !== stripExt(c.chat)) return;
    let last;
    for (let i = context.chat.length - 1; i >= 0; i--) {
        if (typeof context.chat[i]?.mes === 'string' && !context.chat[i].is_system) { last = context.chat[i]; break; }
    }
    invalidateSnip(c.avatar);
    lastSnips.set(c.avatar, cleanSnip(last?.mes, 120));
    snipChats.set(c.avatar, file);
}

/* ── tags ─────────────────────────────────────────────── */
// SillyTavern keeps the tags in a list and, for each character's avatar, the ids of its tags
function tagBook() {
    const { tags, tagMap } = ctx();
    const byId = new Map((Array.isArray(tags) ? tags : []).filter((t) => t && t.id !== undefined && t.name).map((t) => [String(t.id), t]));
    const of = (c) => [...new Set((tagMap?.[c?.avatar] || []).map(String))].filter((id) => byId.has(id));
    return { byId, of };
}
const tagsOn = () => !!getSettings().tags;

// the tags present on the characters in view, the most used first
function tagRowHtml(list) {
    if (!tagsOn()) return '';
    const book = tagBook();
    const count = new Map();
    for (const c of list) for (const id of book.of(c)) count.set(id, (count.get(id) || 0) + 1);
    for (const id of view.tags) if (!count.has(id) && book.byId.has(id)) count.set(id, 0);
    if (!count.size) return '';
    const ids = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || String(book.byId.get(a).name).localeCompare(String(book.byId.get(b).name)));
    return `<div class="sc-tags">
        <button type="button" class="sc-tag-arrow" data-act="tags-prev" aria-label="${T.tagsPrev}" title="${T.tagsPrev}" aria-controls="sc-shelf-tags" disabled><svg viewBox="0 0 12 14" aria-hidden="true"><path d="M8 2L3 7l5 5"/></svg></button>
        <div id="sc-shelf-tags" class="sc-tagrow" role="group" aria-label="${T.tagsLabel}">${ids.map((id) => `<button type="button" data-tag="${esc(id)}" aria-pressed="${view.tags.includes(id)}">${esc(book.byId.get(id).name)}<span class="sc-tag-n">${count.get(id)}</span></button>`).join('')}</div>
        <button type="button" class="sc-tag-arrow" data-act="tags-next" aria-label="${T.tagsNext}" title="${T.tagsNext}" aria-controls="sc-shelf-tags" disabled><svg viewBox="0 0 12 14" aria-hidden="true"><path d="M3 2l5 5-5 5"/></svg></button>
    </div>`;
}

// Keep the touch scroller native. Desktop arrows and vertical mouse-wheel
// scrolling share it; at either end, the wheel can scroll the page again.
let cleanupTagScroller = () => {};
function setupTagScroller() {
    cleanupTagScroller();
    cleanupTagScroller = () => {};
    const wrap = homeEl?.querySelector('.sc-tags');
    const row = wrap?.querySelector('.sc-tagrow');
    if (!row) return;
    const prev = wrap.querySelector('[data-act="tags-prev"]');
    const next = wrap.querySelector('[data-act="tags-next"]');
    const update = () => {
        if (!row.isConnected) return;
        // Measure against the full wrapper so the arrows disappear as soon as
        // the tags fit without them, including after a window resize.
        wrap.dataset.overflow = String(row.scrollWidth > wrap.clientWidth + 1);
        const max = row.scrollWidth - row.clientWidth;
        prev.disabled = row.scrollLeft <= 1;
        next.disabled = row.scrollLeft >= max - 1;
        wrap.dataset.canPrev = String(!prev.disabled);
        wrap.dataset.canNext = String(!next.disabled);
    };
    const onWheel = (e) => {
        // Preserve pinch-to-zoom, Shift+wheel and native horizontal trackpad input.
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? row.clientWidth : 1;
        const delta = e.deltaY * scale;
        const max = row.scrollWidth - row.clientWidth;
        if (!e.cancelable || (delta > 0 ? row.scrollLeft >= max - 1 : row.scrollLeft <= 1)) return;
        e.preventDefault();
        row.scrollLeft += delta;
    };
    row.addEventListener('scroll', update, { passive: true });
    row.addEventListener('wheel', onWheel, { passive: false });
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
    observer?.observe(wrap);
    observer?.observe(row);
    window.addEventListener('resize', update);
    document.fonts?.addEventListener('loadingdone', update);
    update();
    document.fonts?.ready.then(update);
    cleanupTagScroller = () => {
        observer?.disconnect();
        row.removeEventListener('scroll', update);
        row.removeEventListener('wheel', onWheel);
        window.removeEventListener('resize', update);
        document.fonts?.removeEventListener('loadingdone', update);
    };
}

function scrollTags(direction) {
    const row = homeEl?.querySelector('.sc-tags .sc-tagrow');
    if (!row) return;
    row.scrollBy({
        left: direction * row.clientWidth * .75,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
}

/* ── markup pieces ────────────────────────────────────── */
// under a cameo: day of the last chat and how many chats there are
function metaText(c) {
    if (!hasChats(c)) return T.noChatsYet;
    const count = chatCounts.get(c.avatar);
    return [dayLabel(toMoment(Number(c.date_last_chat))), count > 0 ? count : null].filter((x) => x !== null && x !== '').join(' · ');
}

function shelfItem(c, s, big = false) {
    const m = hasChats(c) ? toMoment(Number(c.date_last_chat)) : null;
    return `<button type="button" class="sc-sh ${big ? 'sc-big' : ''}" data-avatar="${esc(c.avatar)}" title="${esc(c.name)}">
        <span class="sc-wrapc">${cameo(c)}${s.pinned.includes(c.avatar) ? '<span class="sc-pin">✦</span>' : ''}${isToday(m) ? '<span class="sc-fresh"></span>' : ''}</span>
        <span class="sc-nm">${esc(c.name)}</span>
        <span class="sc-meta" data-meta-for="${esc(c.avatar)}">${esc(metaText(c))}</span>
    </button>`;
}

function sortList(list, filter) {
    const byDate = (a, b) => Number(b.date_last_chat) - Number(a.date_last_chat);
    if (filter === 'frequent') return [...list].sort((a, b) => Number(b.chat_size || 0) - Number(a.chat_size || 0) || byDate(a, b));
    if (filter === 'name') return [...list].sort((a, b) => String(a.name).localeCompare(String(b.name)) || byDate(a, b));
    return [...list].sort(byDate);
}
// search and archive list everyone: those with chats first, the rest by name
const chattedFirst = (list) => [...sortList(list.filter(hasChats), 'recent'), ...sortList(list.filter((c) => !hasChats(c)), 'name')];

function continueHtml(hidden) {
    const last = lastCharacter();
    if (!last) return '';
    const title = chatTitle(last.chat);
    const snip = snipChats.get(last.avatar) === stripExt(last.chat) ? lastSnips.get(last.avatar) : '';
    const line = [title.auto ? '' : title.text, snip].filter(Boolean).join(' · ');
    const ago = agoLabel(toMoment(Number(last.date_last_chat)));
    return `
        <button type="button" class="sc-cont sc-hud" data-continue="${esc(last.avatar)}"${hidden ? ' hidden' : ''}>
            ${cameo(last, 'sc-cameo-cont')}
            <span class="sc-cont-t">
                <b>${T.continue}${ago ? ` · ${esc(ago)}` : ''}</b>
                <span class="sc-nm">${esc(last.name)}</span>
                <span class="sc-cont-line">${esc(line)}</span>
            </span>
            <span class="sc-go" aria-hidden="true">›</span>
        </button>`;
}

function headHtml() {
    return `<div class="sc-head"><span class="sc-logo">Shadow Cherry</span><span class="sc-side"><span class="sc-jp">影色のさくらんぼ</span>${moonHtml()}</span></div>`;
}

// a small tarot card with a star, for the "draw a card" button
const CARD_ICON = '<svg viewBox="0 0 16 20" aria-hidden="true"><rect x="2.5" y="1.5" width="11" height="17" rx="1.2"/><rect x="4.5" y="3.5" width="7" height="13" rx=".4" stroke-width=".7"/><path d="M8 6.6Q8.3 9.7 11 10Q8.3 10.3 8 13.4Q7.7 10.3 5 10Q7.7 9.7 8 6.6Z" fill="currentColor" stroke="none"/></svg>';

function toolsHtml() {
    return `<div class="sc-tools">
            <label class="sc-search"><span aria-hidden="true">⌕</span><input type="search" id="sc-q" placeholder="${T.search}" value="${esc(view.query)}" autocomplete="off"></label>
            <button type="button" class="sc-btn ${view.archive ? 'sc-on' : ''}" data-act="archive-view">${view.archive ? T.back : T.archive}</button>
            <button type="button" class="sc-btn sc-draw" data-act="draw" title="${T.draw}" aria-label="${T.draw}">${CARD_ICON}</button>
        </div>`;
}

const rowHtml = (label, list, s, { big = false, all = false } = {}) => !list.length ? '' : `
    <div class="sc-sec"><span>${label}</span>${all ? `<button type="button" class="sc-link" data-act="all">${T.seeAll}</button>` : ''}</div>
    <div class="sc-strip">${list.map((c) => shelfItem(c, s, big)).join('')}</div>`;

const gridHtml = (list, s) => `<div class="sc-shelf">${list.map((c) => shelfItem(c, s)).join('')}</div>`;

const emptyHtml = (text) => `<p class="sc-empty">${text}</p>`;

// everything under the search box
function shelfBody() {
    const s = getSettings();
    const q = view.query.trim().toLowerCase();
    const book = tagBook();
    if (!tagsOn()) view.tags = [];
    view.tags = view.tags.filter((id) => book.byId.has(id));
    const sel = view.tags;
    // the name, or one of the character's tags, holds what was typed; and every chosen tag is there
    const matches = (c) => {
        const ids = book.of(c);
        if (!sel.every((id) => ids.includes(id))) return false;
        if (!q) return true;
        return String(c.name).toLowerCase().includes(q)
            || (tagsOn() && ids.some((id) => String(book.byId.get(id).name).toLowerCase().includes(q)));
    };
    const everyone = ctx().characters.filter(Boolean);
    const shown = everyone.filter((c) => !s.archived.includes(c.avatar));

    if (view.archive) {
        const list = chattedFirst(everyone.filter((c) => s.archived.includes(c.avatar) && matches(c)));
        return list.length
            ? `<div class="sc-sec"><span>${T.archived} · ${list.length}</span></div>${gridHtml(list, s)}`
            : emptyHtml(q || sel.length ? T.noMatch : T.noArchive);
    }
    if (q || sel.length) {
        const list = chattedFirst(shown.filter(matches));
        const label = sel.length ? T.tagged : T.found;
        const reset = sel.length ? `<button type="button" class="sc-link" data-act="clear-tags">${T.clearTags}</button>` : '';
        return list.length
            ? `<div class="sc-sec"><span>${label} · ${list.length}</span>${reset}</div>${gridHtml(list, s)}`
            : `<div class="sc-sec"><span>${label} · 0</span>${reset}</div>${emptyHtml(T.noMatch)}`;
    }
    if (!shown.length) return emptyHtml(T.empty);

    const isPinned = (c) => s.pinned.includes(c.avatar);
    const active = shown.filter(hasChats);
    // characters nobody has opened yet, newest card first
    const fresh = shown.filter((c) => !hasChats(c) && !isPinned(c))
        .sort((a, b) => Number(b.date_added || 0) - Number(a.date_added || 0));
    // "frequent" and "all" only once there are more characters than one row holds;
    // before that they would repeat the row above
    const many = active.length > ROW_MAX;
    return rowHtml(T.pinned, sortList(shown.filter(isPinned), 'recent'), s, { big: true })
        + rowHtml(T.recent, sortList(active.filter((c) => !isPinned(c)), 'recent').slice(0, ROW_MAX), s)
        + (many ? rowHtml(T.frequent, sortList(active, 'frequent').slice(0, ROW_MAX), s) : '')
        + (many ? rowHtml(`${T.all} · ${active.length}`, sortList(active, 'name').slice(0, ROW_MAX), s, { all: true }) : '')
        + rowHtml(T.fresh, fresh.slice(0, ROW_MAX), s);
}

let bodyDrawn = '';       // last html of the rows, to skip redraws that change nothing
const narrowed = () => view.archive || !!view.query.trim() || view.tags.length > 0;
function shelfHtml() {
    bodyDrawn = shelfBody();
    const s = getSettings();
    const pool = ctx().characters.filter((c) => c && s.archived.includes(c.avatar) === view.archive);
    return headHtml() + continueHtml(narrowed()) + toolsHtml() + tagRowHtml(pool) + `<div class="sc-body">${bodyDrawn}</div>`;
}

function allHtml() {
    const s = getSettings();
    const sort = ['recent', 'frequent', 'name'].includes(s.filter) ? s.filter : 'recent';
    const list = sortList(chattedCharacters().filter((c) => !s.archived.includes(c.avatar)), sort);
    return `
        <button type="button" class="sc-back" data-act="back">${T.back}</button>
        <div class="sc-sec"><span>${T.all} · ${list.length}</span></div>
        <div class="sc-chips" role="group">
            ${['recent', 'frequent', 'name'].map((f) => `<button type="button" data-filter="${f}" aria-pressed="${sort === f}">${T[f]}</button>`).join('')}
        </div>
        ${gridHtml(list, s)}`;
}

function lastCharacter() {
    const s = getSettings();
    return sortList(chattedCharacters().filter((c) => !s.archived.includes(c.avatar)), 'recent')[0];
}

// the continue bar shows a line from the last chat; fetched once per character
async function loadLastSnip() {
    const c = lastCharacter();
    if (!c) return;
    const file = stripExt(c.chat);
    if (snipChats.has(c.avatar) && snipChats.get(c.avatar) !== file) invalidateSnip(c.avatar);
    if (!file || lastSnips.has(c.avatar) || snipRequests.has(c.avatar)) return;
    const controller = new AbortController();
    snipRequests.set(c.avatar, controller);
    snipChats.set(c.avatar, file);
    try {
        const list = await fetchChats(c.avatar, { signal: controller.signal });
        if (controller.signal.aborted || stripExt(c.chat) !== file) return;
        chatCounts.set(c.avatar, list.length);
        const want = `${file}.jsonl`;
        const chat = list.find((x) => x.file_name === want);
        if (!chat) return;
        lastSnips.set(c.avatar, cleanSnip(chat.mes, 120));
        const bar = homeEl?.querySelector('.sc-cont');
        const line = bar?.dataset.continue === c.avatar ? bar.querySelector('.sc-cont-line') : null;
        const title = chatTitle(c.chat);
        if (line && view.mode === 'shelf') line.textContent = [title.auto ? '' : title.text, lastSnips.get(c.avatar)].filter(Boolean).join(' · ');
    } catch {
        // The bar still works without a preview; a later visit can retry.
    }
    finally { if (snipRequests.get(c.avatar) === controller) snipRequests.delete(c.avatar); }
}

// A preview line out of a message. Status panels, thoughts and code are not the
// story, so blocks like <details>…</details>, <info>…</info> or ```…``` go whole;
// tags that only format text (<b>, <i>, <span>…) keep what is inside them.
const FORMATTING = 'b|i|em|strong|u|s|del|span|font|q|a|mark|small|sub|sup|p';
const BLOCKS = new RegExp(`<(?!(?:${FORMATTING})\\b)([a-z][\\w-]*)\\b[^>]*>[\\s\\S]*?</\\1\\s*>`, 'gi');
function cleanSnip(text, max = 180) {
    const raw = String(text || '');
    if (raw === '[The chat is empty]') return '';     // SillyTavern's placeholder for an empty file
    const tidy = (t) => t
        .replace(/<[^>]*>/g, ' ')            // leftover tags
        .replace(/[*_~`]+/g, '')             // markdown emphasis
        .replace(/\s+/g, ' ').trim();
    const story = raw
        .replace(/<!--[\s\S]*?-->/g, ' ')    // hidden comments (other extensions keep data there)
        .replace(/```[\s\S]*?(?:```|$)/g, ' ')
        .replace(BLOCKS, ' ');
    return (tidy(story) || tidy(raw)).slice(0, max);
}

function chatRow(c, chat, i, isLast) {
    const s = getSettings();
    const title = chatTitle(chat.file_name);
    const fav = (s.favChats[c.avatar] || []).includes(chat.file_name);
    const m = toMoment(chat.last_mes);
    const meta = [m ? `${dayLabel(m)} · ${m.format('HH:mm')}` : '', chat.chat_items ? `${chat.chat_items} ${T.mes}` : ''].filter(Boolean).join(' · ');
    const snip = cleanSnip(chat.mes);
    const open = view.openMenu === i;
    return `<div class="sc-crow ${isLast ? 'sc-last' : ''}" data-file="${esc(chat.file_name)}">
        <button type="button" class="sc-crow-main" data-act="open-chat">
            <span class="sc-crow-t">${fav ? '<span class="sc-star">✦</span>' : ''}<span class="${title.auto ? 'sc-auto' : ''}">${esc(title.text)}</span>${isLast ? `<span class="sc-tag">${T.last}</span>` : ''}</span>
            ${meta ? `<span class="sc-meta">${esc(meta)}</span>` : ''}
            ${snip ? `<span class="sc-snip">${esc(snip)}</span>` : ''}
        </button>
        <button type="button" class="sc-more" data-act="menu" data-i="${i}" aria-expanded="${open}" aria-label="${T.more}">⋯</button>
        ${open ? `<div class="sc-acts">
            <button type="button" data-act="rename">${T.rename}</button>
            <button type="button" data-act="fav">${fav ? T.unfav : T.fav}</button>
            <button type="button" data-act="download">${T.download}</button>
            <button type="button" class="sc-del" data-act="delete">${T.del}</button>
        </div>` : ''}
    </div>`;
}

function retryHtml(message, action) {
    return emptyHtml(message) + `<button type="button" class="sc-btn" data-act="${action}">${T.retry}</button>`;
}
function chatListHtml(c) {
    if (view.listError) return retryHtml(T.listError, 'retry-list');
    const s = getSettings();
    if (!view.chats) return emptyHtml(T.loading);
    if (!view.chats.length) return emptyHtml(T.noChats);
    const lastFile = view.chats[0].file_name;
    const favs = s.favChats[c.avatar] || [];
    const ordered = [...view.chats].sort((a, b) => Number(favs.includes(b.file_name)) - Number(favs.includes(a.file_name)));
    return ordered.map((chat) => chatRow(c, chat, view.chats.indexOf(chat), chat.file_name === lastFile)).join('');
}

// under the search box on a character's page: the list, or what the search found
function chatsBody(c) {
    return chatQueryActive() ? foundHtml(c) : chatListHtml(c);
}

function pageTagsHtml(c) {
    if (!tagsOn()) return '';
    const book = tagBook();
    const ids = book.of(c);
    return ids.length ? `<div class="sc-tagrow sc-ptags">${ids.map((id) => `<button type="button" data-tag="${esc(id)}" data-go="1">${esc(book.byId.get(id).name)}</button>`).join('')}</div>` : '';
}

function pageHtml() {
    const s = getSettings();
    const c = characterBy(view.avatar);
    const pinned = s.pinned.includes(c.avatar), archived = s.archived.includes(c.avatar);
    let stat = '';
    if (view.chats?.length) {
        const total = view.chats.reduce((sum, x) => sum + (Number(x.chat_items) || 0), 0);
        stat = `${T.chats(view.chats.length)}${total ? ` · ${total} ${T.mes}` : ''}`;
    }
    const search = view.chats?.length ? `<label class="sc-search sc-csearch"><span aria-hidden="true">⌕</span><input type="search" id="sc-cq" placeholder="${T.chatSearch}" value="${esc(view.chatQuery)}" autocomplete="off" enterkeyhint="search"></label>` : '';
    return `
        <button type="button" class="sc-back" data-act="back">${T.back}</button>
        <div class="sc-dh">${cameo(c, 'sc-cameo-sm')}<span class="sc-nm">${esc(c.name)}</span>
            <button type="button" class="sc-btn sc-fill" data-act="new-chat"${Array.isArray(view.chats) ? '' : ' disabled'}>${T.newChat}</button></div>
        ${pageTagsHtml(c)}
        <div class="sc-dh-tools">
            <button type="button" class="sc-btn ${pinned ? 'sc-on' : ''}" data-act="pin">${pinned ? T.unpin : T.pin}</button>
            <button type="button" class="sc-btn ${archived ? 'sc-on' : ''}" data-act="archive">${archived ? T.fromArchive : T.toArchive}</button>
            ${stat ? `<span class="sc-meta sc-stat">${esc(stat)}</span>` : ''}
        </div>
        ${search}
        <div class="sc-chats">${chatsBody(c)}</div>`;
}

/* ── search inside a character's chats ────────────────── */
// The server says which chats match; the lines themselves are found here, in the
// chats it named, a few chats at a time and newest first.
const FOUND_STEP = 6;     // chats shown, and read, per "more chats"
const HITS_SHOWN = 3;     // lines shown per chat
const queryParts = (q) => q.toLowerCase().split(/\s+/).filter(Boolean);
const chatQueryActive = () => view.chatQuery.trim().length >= 2;
let searchSeq = 0;
let searchTimer = null;
let searchRequest = null;
let pageRequest = null;

function stopChatSearch() {
    searchSeq++;
    clearTimeout(searchTimer); searchTimer = null;
    searchRequest?.abort(); searchRequest = null;
}
function stopPageWork() {
    stopChatSearch();
    pageRequest?.abort(); pageRequest = null;
}

// the message as a reader sees it: no tags, no markdown marks
const plainText = (t) => String(t || '').replace(/<[^>]*>/g, ' ').replace(/[*_~`]+/g, '').replace(/\s+/g, ' ').trim();

// a window of text around the first match, with every match marked
function markedSnippet(text, parts) {
    const lower = text.toLowerCase();
    const first = Math.max(0, Math.min(...parts.map((p) => lower.indexOf(p)).filter((i) => i > -1)));
    const firstLen = (parts.find((p) => lower.indexOf(p) === first) || '').length;
    let from = Math.max(0, first - 50), to = Math.min(text.length, first + 120);
    if (from > 0) { const sp = text.indexOf(' ', from); if (sp > -1 && sp < first) from = sp + 1; }
    if (to < text.length) { const sp = text.lastIndexOf(' ', to); if (sp > first + firstLen) to = sp; }
    const slice = text.slice(from, to), low = slice.toLowerCase();
    const ranges = [];
    for (const part of parts) {
        for (let i = low.indexOf(part); i > -1; i = low.indexOf(part, i + part.length)) ranges.push([i, i + part.length]);
    }
    ranges.sort((x, y) => x[0] - y[0]);
    let html = '', at = 0;
    for (const [x, y] of ranges) {
        if (y <= at) continue;
        const start = Math.max(x, at);
        html += esc(slice.slice(at, start)) + `<mark>${esc(slice.slice(start, y))}</mark>`;
        at = y;
    }
    html += esc(slice.slice(at));
    return `${from > 0 ? '…' : ''}${html}${to < text.length ? '…' : ''}`;
}

// The messages of one chat that hold the most of the words, newest first. The
// server matches a chat when its words are anywhere in it, so a single message
// may hold only some of them; then the closest ones are shown.
function findLines(data, parts) {
    const start = data[0] && !('mes' in data[0]) ? 1 : 0;      // the first line of a chat file is its header
    let best = 1, lines = [];
    for (let i = data.length - 1; i >= start; i--) {
        const msg = data[i];
        const text = plainText(msg?.mes);
        const low = text.toLowerCase();
        const n = parts.filter((p) => low.includes(p)).length;
        if (!n || n < best) continue;
        if (n > best) { best = n; lines = []; }
        lines.push({ id: i - start, name: msg.name, date: msg.send_date, text });
    }
    return lines;
}

function foundHtml(c) {
    const f = view.found;
    if (!f || f.query !== view.chatQuery.trim()) return emptyHtml(T.searching);
    if (f.error) return retryHtml(T.failed, 'retry-search');
    if (!f.files.length) return emptyHtml(T.noHits);
    const parts = queryParts(f.query);
    const groups = f.files.slice(0, f.shown).map((chat) => {
        const title = chatTitle(chat.file_name);
        const m = toMoment(chat.last_mes);
        const meta = [m ? dayLabel(m) : '', chat.message_count ? `${chat.message_count} ${T.mes}` : ''].filter(Boolean).join(' · ');
        const lines = f.lines.get(chat.file_name);
        let body;
        if (lines === null) body = retryHtml(T.readError, 'retry-lines');
        else if (!lines) body = `<span class="sc-meta sc-hit-wait">${T.searching}</span>`;
        else if (!lines.length) body = `<span class="sc-meta sc-hit-wait">${T.inTitle}</span>`;
        else {
            body = lines.slice(0, HITS_SHOWN).map((line) => {
                const day = dayLabel(toMoment(line.date));
                return `<button type="button" class="sc-hit" data-act="jump" data-mes="${line.id}">
                    <span class="sc-meta">${esc([line.name, day].filter(Boolean).join(' · '))}</span>
                    <span class="sc-hit-t">${markedSnippet(line.text, parts)}</span>
                </button>`;
            }).join('') + (lines.length > HITS_SHOWN ? `<span class="sc-meta sc-hit-more">${T.hitsMore(lines.length - HITS_SHOWN)}</span>` : '');
        }
        return `<div class="sc-crow sc-hitgroup" data-file="${esc(chat.file_name)}">
            <button type="button" class="sc-crow-main" data-act="open-chat">
                <span class="sc-crow-t"><span class="${title.auto ? 'sc-auto' : ''}">${esc(title.text)}</span></span>
                ${meta ? `<span class="sc-meta">${esc(meta)}</span>` : ''}
            </button>
            ${body}
        </div>`;
    }).join('');
    const more = f.files.length > f.shown ? `<button type="button" class="sc-btn sc-more-found" data-act="more-found">${T.moreChats} · ${f.files.length - f.shown}</button>` : '';
    return `<div class="sc-sec"><span>${T.found} · ${f.files.length}</span></div>${groups}${more}`;
}

// redraw only the results, so the search box keeps its focus and keyboard
function drawChats() {
    const box = homeEl?.isConnected && view.mode === 'page' ? homeEl.querySelector('.sc-chats') : null;
    const c = characterBy(view.avatar);
    if (box && c) box.innerHTML = chatsBody(c);
}

async function runChatSearch() {
    const avatar = view.avatar, query = view.chatQuery.trim();
    stopChatSearch();
    const seq = searchSeq;
    if (query.length < 2) { view.found = null; drawChats(); return; }
    if (!homeEl?.isConnected || view.mode !== 'page' || !characterBy(avatar)) return;
    const controller = new AbortController();
    searchRequest = controller;
    try {
        const res = await fetch('/api/chats/search', {
            method: 'POST', headers: ctx().getRequestHeaders(),
            body: JSON.stringify({ query, avatar_url: avatar }),
            signal: controller.signal,
        });
        const data = await res.json();
        if (controller.signal.aborted || seq !== searchSeq) return;
        if (!res.ok || !Array.isArray(data)) throw new Error(data?.error || 'search failed');
        const time = (x) => toMoment(x.last_mes)?.valueOf() ?? 0;
        const files = data.filter((x) => x && x.file_name)
            .map((x) => ({ ...x, file_name: `${stripExt(x.file_name)}.jsonl` }))
            .sort((a, b) => time(b) - time(a));
        view.found = { query, files, lines: new Map(), shown: FOUND_STEP, error: false };
    } catch (e) {
        if (controller.signal.aborted || seq !== searchSeq) return;
        console.error('[Shadow Cherry] chat search failed', e);
        view.found = { query, files: [], lines: new Map(), shown: 0, error: true };
    }
    drawChats();
    loadLines(seq);
}

// read the chats on screen whose lines are not known yet, two at a time
async function loadLines(seq) {
    const f = view.found, c = characterBy(view.avatar);
    const controller = searchRequest;
    const live = () => seq === searchSeq && !controller?.signal.aborted
        && !!controller && homeEl?.isConnected && view.mode === 'page' && view.avatar === c?.avatar && view.found === f;
    if (!f || !c || f.loading || !live()) return;
    const parts = queryParts(f.query);
    f.loading = true;
    try {
        while (live()) {
            // Re-read shown after each batch: repeated "more" clicks share one loader.
            const want = f.files.slice(0, f.shown).filter((x) => !f.lines.has(x.file_name)).slice(0, 2);
            if (!want.length) break;
            await Promise.all(want.map(async (chat) => {
                let lines = null;
                try {
                    const res = await fetch('/api/chats/get', {
                        method: 'POST', headers: ctx().getRequestHeaders(),
                        body: JSON.stringify({ ch_name: c.name, file_name: stripExt(chat.file_name), avatar_url: c.avatar }),
                        signal: controller.signal,
                    });
                    const data = await res.json();
                    if (!res.ok || !Array.isArray(data)) throw new Error('could not read chat');
                    lines = findLines(data, parts);
                } catch (e) { if (!controller.signal.aborted) console.warn('[Shadow Cherry] could not read a chat', e); }
                if (live()) f.lines.set(chat.file_name, lines);
            }));
            if (!live()) return;
            drawChats();
        }
    } finally { f.loading = false; }
}

// open the chat and scroll to the message
async function jumpTo(avatar, file, mesId) {
    if (!await openCharacterChatFile(avatar, file)) return;
    const want = stripExt(file);
    for (let i = 0; i < 30 && isSelectedCharacter(avatar) && ctx().getCurrentChatId() !== want; i++) await new Promise((r) => setTimeout(r, 100));
    if (ctx().getCurrentChatId() !== want) return;
    await new Promise((r) => setTimeout(r, 250));     // let the messages render
    if (!isSelectedCharacter(avatar) || ctx().getCurrentChatId() !== want) return;
    try { await ctx().executeSlashCommandsWithOptions(`/chat-jump ${Number(mesId)}`, { showOutput: false }); }
    catch (e) { console.warn('[Shadow Cherry] chat-jump failed', e); }
}

/* ── render & mount ───────────────────────────────────── */
let homeEl = null;
let homeShown = false;
let homeWorkFrame = 0, homeWorkIdle = null, homeWorkTimer = null, homeWorkEpoch = 0;
let countWatch = null;
const countQueue = new Set();
const countJobs = new Map();
const COUNT_CONCURRENCY = 2;

function stopHomeWork({ abort = false } = {}) {
    homeWorkEpoch++;
    if (homeWorkFrame) cancelAnimationFrame(homeWorkFrame);
    if (homeWorkIdle !== null) window.cancelIdleCallback?.(homeWorkIdle);
    if (homeWorkTimer !== null) clearTimeout(homeWorkTimer);
    homeWorkFrame = 0; homeWorkIdle = null; homeWorkTimer = null;
    countWatch?.disconnect(); countWatch = null;
    for (const avatar of countQueue) if (!countJobs.has(avatar)) pendingCounts.delete(avatar);
    countQueue.clear();
    if (abort) {
        for (const job of countJobs.values()) job.abort();
        for (const avatar of snipRequests.keys()) invalidateSnip(avatar);
    }
}
// Let the home paint before measuring tags, reading chat previews or counting
// chats. These details must not compete with a character switch on a phone.
function scheduleHomeWork() {
    stopHomeWork();
    const el = homeEl, epoch = homeWorkEpoch;
    const live = () => epoch === homeWorkEpoch && el === homeEl && el?.isConnected;
    if (!live()) return;
    homeWorkFrame = requestAnimationFrame(() => {
        if (!live()) return;
        homeWorkFrame = requestAnimationFrame(() => {
            homeWorkFrame = 0;
            const run = () => {
                homeWorkIdle = null; homeWorkTimer = null;
                if (!live()) return;
                setupTagScroller();
                if (view.mode !== 'page') loadCounts();
                if (view.mode === 'shelf' && !narrowed()) loadLastSnip();
            };
            if (!live()) return;
            if (typeof window.requestIdleCallback === 'function') homeWorkIdle = window.requestIdleCallback(run, { timeout: 1200 });
            else homeWorkTimer = setTimeout(run, 50);
        });
    });
}

const FOOT = '<div class="sc-foot" aria-hidden="true">✦</div>';

function render() {
    if (!homeEl || !homeEl.isConnected) return;
    stopHomeWork({ abort: view.mode === 'page' });
    cleanupTagScroller();
    if (view.mode === 'page' && !characterBy(view.avatar)) view.mode = 'shelf';
    if (view.mode !== 'page') stopPageWork();
    homeEl.dataset.mode = view.mode;
    homeEl.innerHTML = (view.mode === 'page' ? pageHtml() : view.mode === 'all' ? allHtml() : shelfHtml()) + FOOT;
    scheduleHomeWork();
}

// Typing in the search box redraws only the rows under it. The input itself is
// never replaced, so the phone keyboard keeps its state (autocorrect, dictation).
function renderBody({ onlyIfChanged = false } = {}) {
    const body = homeEl?.isConnected && view.mode === 'shelf' ? homeEl.querySelector('.sc-body') : null;
    if (!body) return;
    const html = shelfBody();
    if (onlyIfChanged && html === bodyDrawn) return;
    bodyDrawn = html;
    body.innerHTML = html;
    const cont = homeEl.querySelector('.sc-cont');
    if (cont) cont.hidden = narrowed();
    scheduleHomeWork();
}

// One queue for every view, not four new requests on each redraw. Intersection
// observers also respect the horizontal row's clipping, unlike a DOM query.
function queueCount(avatar) {
    if (chatCounts.has(avatar) || (pendingCounts.has(avatar) && !countJobs.get(avatar)?.signal.aborted) || !hasChats(characterBy(avatar))) return;
    countQueue.add(avatar); pendingCounts.add(avatar);
    pumpCounts();
}
function pumpCounts() {
    if (!homeEl?.isConnected || view.mode === 'page') return;
    while (countJobs.size < COUNT_CONCURRENCY && countQueue.size) {
        let avatar;
        for (const candidate of countQueue) if (!countJobs.has(candidate)) { avatar = candidate; break; }
        if (avatar === undefined) break;
        countQueue.delete(avatar);
        if (chatCounts.has(avatar)) { pendingCounts.delete(avatar); continue; }
        const controller = new AbortController();
        pendingCounts.add(avatar);
        countJobs.set(avatar, controller);
        void (async () => {
            try {
                const data = await fetchChats(avatar, { simple: true, signal: controller.signal });
                if (!controller.signal.aborted) {
                    chatCounts.set(avatar, data.length);
                    const c = characterBy(avatar);
                    if (c && homeEl?.isConnected) homeEl.querySelectorAll(`[data-meta-for="${CSS.escape(avatar)}"]`).forEach((metaEl) => { metaEl.textContent = metaText(c); });
                }
            } catch { /* retry on a later visit, rather than caching an error as zero */ }
            finally {
                countJobs.delete(avatar); pendingCounts.delete(avatar);
                pumpCounts();
            }
        })();
    }
}
function loadCounts() {
    countWatch?.disconnect(); countWatch = null;
    if (!homeEl?.isConnected) return;
    const el = homeEl;
    const nodes = [...el.querySelectorAll('[data-meta-for]')];
    if (typeof IntersectionObserver !== 'function') {
        for (const node of nodes) queueCount(node.dataset.metaFor);
        return;
    }
    const observer = new IntersectionObserver((entries) => {
        if (el !== homeEl || !el.isConnected || view.mode === 'page') return;
        for (const entry of entries) if (entry.isIntersecting && entry.target.isConnected && el.contains(entry.target)) {
            observer.unobserve(entry.target);
            queueCount(entry.target.dataset.metaFor);
        }
    }, { root: document.getElementById('chat'), rootMargin: '80px' });
    countWatch = observer;
    nodes.forEach((node) => observer.observe(node));
}

// a character's chats, newest first
async function fetchChats(avatar, { signal, simple = false } = {}) {
    const res = await fetch('/api/characters/chats', {
        method: 'POST', headers: ctx().getRequestHeaders(),
        body: JSON.stringify({ avatar_url: avatar, simple }),
        signal,
    });
    const data = await res.json();
    if (!res.ok || !Array.isArray(data)) throw new Error('could not load chats');
    if (simple) {
        if (!data.every((chat) => typeof chat?.file_name === 'string' && chat.file_name)) throw new Error('invalid chat file list');
        return data;
    }
    const list = data.filter((x) => x && x.file_name);
    const time = (x) => toMoment(x.last_mes)?.valueOf() ?? 0;
    return list.sort((a, b) => time(b) - time(a));
}

// Reads the list again without the "loading" flash; null if it could not be read.
// The caller draws.
async function reloadChats(avatar) {
    try {
        const list = await fetchChats(avatar);
        chatCounts.set(avatar, list.length);
        if (view.mode === 'page' && view.avatar === avatar) view.chats = list;
        return list;
    } catch (e) {
        console.error('[Shadow Cherry] could not load chats', e);
        return null;
    }
}

async function loadChats(avatar) {
    stopPageWork();
    const controller = new AbortController();
    pageRequest = controller;
    view.chats = null; view.listError = false;
    view.chatQuery = ''; view.found = null;
    render();
    const live = () => pageRequest === controller && !controller.signal.aborted
        && homeEl?.isConnected && view.mode === 'page' && view.avatar === avatar;
    try {
        const list = await fetchChats(avatar, { signal: controller.signal });
        if (!live()) return;
        chatCounts.set(avatar, list.length);
        view.chats = list;
    } catch (e) {
        if (!live()) return;
        console.error('[Shadow Cherry] could not load chats', e);
        view.listError = true;
    } finally {
        if (live()) render();
        if (pageRequest === controller) pageRequest = null;
    }
}

function isWelcomeShowing(chatEl) {
    return !!chatEl.querySelector(':scope > .welcomePanel') && ctx().getCurrentChatId() === undefined;
}

function mount() {
    const chatEl = document.getElementById('chat');
    if (!chatEl) return;
    const s = getSettings();
    const want = s.home && isWelcomeShowing(chatEl);
    if (!want) {
        stopPageWork();
        stopHomeWork({ abort: true });
        cleanupTagScroller();
        if (homeEl?.isConnected) homeEl.remove();
        return;
    }
    if (homeEl?.isConnected && homeEl.parentElement === chatEl) return;
    homeEl = document.createElement('div');
    homeEl.id = 'sc-home';
    chatEl.prepend(homeEl);
    Object.assign(view, { mode: 'shelf', prev: 'shelf', avatar: null, query: '', tags: [], archive: false, openMenu: null, chats: null, listError: false, chatQuery: '', found: null });
    // Animate the first visit only; returning from a chat should be immediate.
    const el = homeEl;
    if (!homeShown && !document.body.classList.contains('no_animation')
        && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        el.classList.add('sc-enter');
        setTimeout(() => el.classList.remove('sc-enter'), 900);
    }
    homeShown = true;
    render();
    chatEl.scrollTop = 0;
}

/* ── actions ──────────────────────────────────────────── */
function isSelectedCharacter(avatar) {
    const context = ctx();
    return !context.groupId && context.characters[context.characterId]?.avatar === avatar;
}

async function openCharacterChatFile(avatar, file) {
    const id = characterIndex(avatar);
    if (id < 0) return;
    try {
        await ctx().selectCharacterById(id);
        const m = await st();
        if (!isSelectedCharacter(avatar)) return false;
        try { m?.setActiveCharacter?.(avatar); save(); } catch { /* optional */ }
        const name = stripExt(file);
        if (name && ctx().getCurrentChatId() !== name) await ctx().openCharacterChat(name);
        return isSelectedCharacter(avatar);
    } catch (e) {
        console.error('[Shadow Cherry] open chat failed', e);
        toast('error', T.failed);
    }
}

async function newChat(avatar) {
    const id = characterIndex(avatar);
    if (id < 0) return;
    // opening a character without chats already starts the first one
    const first = view.avatar === avatar && Array.isArray(view.chats) ? !view.chats.length : !hasChats(characterBy(avatar));
    try {
        await ctx().selectCharacterById(id);
        if (first) return;
        const m = await st();
        if (!isSelectedCharacter(avatar)) return;
        if (m?.doNewChat) await m.doNewChat({ deleteCurrentChat: false });
        else document.getElementById('option_start_new_chat')?.click();
    } catch (e) {
        console.error('[Shadow Cherry] new chat failed', e);
        toast('error', T.failed);
    }
}

// favourites are remembered by file name, so they follow renames and go with deleted chats
function moveFav(avatar, from, to) {
    const favs = getSettings().favChats[avatar];
    const i = favs ? favs.indexOf(from) : -1;
    if (i < 0) return;
    favs[i] = to;
    save();
}
function dropFav(avatar, file) {
    const s = getSettings(), favs = s.favChats[avatar];
    const i = favs ? favs.indexOf(file) : -1;
    if (i < 0) return;
    favs.splice(i, 1);
    if (!favs.length) delete s.favChats[avatar];
    save();
}

// CHAT_DELETED gives only the name. Confirm the file is gone for each matching favourite.
async function verifyDeletedFavourite(file) {
    for (const [avatar, favourites] of Object.entries(getSettings().favChats)) {
        if (!Array.isArray(favourites) || !favourites.includes(file)) continue;
        try {
            const files = await fetchChats(avatar, { simple: true });
            if (!files.some((chat) => chat.file_name === file)) dropFav(avatar, file);
        } catch { /* Keep the favourite if Tavern cannot confirm deletion. */ }
    }
}

let renaming = false;     // our own rename is in progress: skip the CHAT_RENAMED echo
async function renameChat(avatar, file) {
    if (!characterBy(avatar)) return;
    const before = new Set((view.chats || []).map((x) => x.file_name));
    const oldName = stripExt(file);
    // the popup is inside the try as well: these run from a click without an await,
    // so a failure there would otherwise end as a silent unhandled rejection
    try {
        const { callGenericPopup, POPUP_TYPE } = ctx();
        const typed = await callGenericPopup(`<h3>${esc(T.renamePrompt)}</h3>`, POPUP_TYPE.INPUT, oldName);
        const newName = typeof typed === 'string' ? typed.trim() : '';
        if (!newName || newName === oldName) return;
        const m = await st();
        const id = characterIndex(avatar);
        if (id < 0) return;
        if (!m?.renameGroupOrCharacterChat) throw new Error('renameGroupOrCharacterChat missing');
        const wasCurrent = characterBy(avatar)?.chat === oldName;
        renaming = true;
        try { await m.renameGroupOrCharacterChat({ characterId: String(id), oldFileName: oldName, newFileName: newName, loader: false }); }
        finally { renaming = false; }
        // SillyTavern reports its own failures and may tidy the name, so read the result back
        const list = await reloadChats(avatar);
        if (list && !list.some((x) => x.file_name === file)) {
            const renamed = list.find((x) => !before.has(x.file_name))?.file_name || `${newName}.jsonl`;
            // "continue" opens the character's current chat: keep it pointing at this file
            const currentId = characterIndex(avatar);
            if (wasCurrent && currentId >= 0 && ctx().characters[currentId].chat === oldName) {
                try { await m.updateRemoteChatName?.(currentId, stripExt(renamed)); } catch { /* optional */ }
            }
            moveFav(avatar, file, renamed);
            toast('success', T.renamed);
        }
        render();
    } catch (e) {
        console.error('[Shadow Cherry] rename failed', e);
        toast('error', T.failed);
    }
}

async function deleteChat(avatar, file) {
    if (!characterBy(avatar)) return;
    try {
        const { callGenericPopup, POPUP_TYPE } = ctx();
        const ok = await callGenericPopup(esc(T.deleteConfirm), POPUP_TYPE.CONFIRM);
        if (!ok) return;
        const m = await st();
        const id = characterIndex(avatar);
        if (id < 0) return;
        if (!m?.deleteCharacterChatByName) throw new Error('deleteCharacterChatByName missing');
        await m.deleteCharacterChatByName(String(id), stripExt(file));
        // it only logs when the server refuses, so check that the file is really gone
        const list = await reloadChats(avatar);
        if (!list) throw new Error('could not confirm deletion');
        if (list.some((x) => x.file_name === file)) throw new Error('the chat is still there');
        dropFav(avatar, file);
        invalidateSnip(avatar);
        toast('success', T.deleted);
        view.openMenu = null;
        render();
    } catch (e) {
        console.error('[Shadow Cherry] delete failed', e);
        toast('error', T.failed);
        render();
    }
}

async function downloadChat(avatar, file) {
    try {
        const res = await fetch('/api/chats/export', {
            method: 'POST', headers: ctx().getRequestHeaders(),
            body: JSON.stringify({ is_group: false, avatar_url: avatar, file, exportfilename: file, format: 'jsonl' }),
        });
        const data = await res.json();
        if (!res.ok || typeof data.result !== 'string') throw new Error(data?.message || 'export failed');
        const url = URL.createObjectURL(new Blob([data.result], { type: 'application/jsonl' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: file });
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
        console.error('[Shadow Cherry] download failed', e);
        toast('error', T.failed);
    }
}

function toggleIn(list, value) {
    const i = list.indexOf(value);
    if (i >= 0) list.splice(i, 1); else list.push(value);
}

function onClick(e) {
    if (!homeEl || !homeEl.contains(e.target)) return;
    const s = getSettings();

    const sh = e.target.closest('.sc-sh');
    if (sh) {
        view.prev = view.mode === 'all' ? 'all' : 'shelf';
        view.mode = 'page'; view.avatar = sh.dataset.avatar; view.openMenu = null;
        document.getElementById('chat').scrollTop = 0;
        loadChats(view.avatar);
        return;
    }
    const cont = e.target.closest('[data-continue]');
    if (cont) { const c = characterBy(cont.dataset.continue); if (c) openCharacterChatFile(c.avatar, c.chat); return; }

    const tagEl = e.target.closest('[data-tag]');
    if (tagEl) { pickTag(tagEl.dataset.tag, !!tagEl.dataset.go); return; }

    const chip = e.target.closest('[data-filter]');
    if (chip) { s.filter = chip.dataset.filter; save(); render(); return; }

    const actEl = e.target.closest('[data-act]');
    if (!actEl) {
        if (view.openMenu !== null && !e.target.closest('.sc-acts')) { view.openMenu = null; render(); }
        return;
    }
    const act = actEl.dataset.act;
    const row = actEl.closest('.sc-crow');
    const file = row?.dataset.file;
    const avatar = view.avatar;

    switch (act) {
        case 'tags-prev': scrollTags(-1); break;
        case 'tags-next': scrollTags(1); break;
        case 'archive-view': view.archive = !view.archive; view.query = ''; view.tags = []; render(); break;
        case 'clear-tags': view.tags = []; syncTagRow(); renderBody(); break;
        case 'all': view.mode = 'all'; render(); document.getElementById('chat').scrollTop = 0; break;
        case 'back': view.mode = view.mode === 'page' ? view.prev : 'shelf'; view.prev = 'shelf'; view.avatar = null; view.openMenu = null; view.chats = null; view.chatQuery = ''; view.found = null; searchSeq++; render(); document.getElementById('chat').scrollTop = 0; break;
        case 'retry-list': loadChats(avatar); break;
        case 'retry-search': runChatSearch(); break;
        case 'retry-lines':
            if (view.found?.lines.get(file) === null) {
                view.found.lines.delete(file);
                drawChats();
                loadLines(searchSeq);
            }
            break;
        case 'new-chat': newChat(avatar); break;
        case 'pin': toggleIn(s.pinned, avatar); save(); render(); break;
        case 'archive': toggleIn(s.archived, avatar); save(); render(); break;
        case 'open-chat': openCharacterChatFile(avatar, file); break;
        case 'menu': { const i = Number(actEl.dataset.i); view.openMenu = view.openMenu === i ? null : i; render(); break; }
        case 'rename': view.openMenu = null; render(); renameChat(avatar, file); break;
        case 'fav': { const list = (s.favChats[avatar] ||= []); toggleIn(list, file); if (!list.length) delete s.favChats[avatar]; save(); view.openMenu = null; render(); break; }
        case 'download': view.openMenu = null; render(); downloadChat(avatar, file); break;
        case 'delete': view.openMenu = null; render(); deleteChat(avatar, file); break;
        case 'jump': jumpTo(avatar, file, actEl.dataset.mes); break;
        case 'more-found': if (view.found) { view.found.shown += FOUND_STEP; drawChats(); loadLines(searchSeq); } break;
        case 'draw': openTarot(); break;
    }
}

// a tag on the shelf narrows it (several tags: characters with all of them);
// a tag on a character's page goes back to the shelf showing that one tag
function pickTag(id, go) {
    if (go) {
        view.mode = 'shelf'; view.prev = 'shelf'; view.avatar = null; view.openMenu = null; view.chats = null;
        view.chatQuery = ''; view.found = null; searchSeq++;
        view.archive = false; view.query = ''; view.tags = [id];
        render();
        document.getElementById('chat').scrollTop = 0;
        return;
    }
    const i = view.tags.indexOf(id);
    if (i >= 0) view.tags.splice(i, 1); else view.tags.push(id);
    syncTagRow();
    renderBody();
}
// the row stays in place (and keeps where it was scrolled to); only the pressed state changes
function syncTagRow() {
    homeEl?.querySelectorAll('.sc-tagrow:not(.sc-ptags) [data-tag]').forEach((b) => b.setAttribute('aria-pressed', String(view.tags.includes(b.dataset.tag))));
}

function onInput(e) {
    if (e.target?.id === 'sc-q') {
        view.query = e.target.value;
        renderBody();
    } else if (e.target?.id === 'sc-cq') {
        stopChatSearch();
        view.chatQuery = e.target.value;
        view.openMenu = null;
        // the list comes back at once when the box is cleared; a search waits for a pause in typing
        view.found = null; drawChats();
        if (chatQueryActive()) searchTimer = setTimeout(runChatSearch, 400);
    }
}

// a picture that does not load gives way to the character's initial
function onImageError(e) {
    const frame = e.target instanceof HTMLImageElement ? e.target.closest('#sc-home .sc-cameo, #sc-typing .sc-cameo') : null;
    if (!frame) return;
    e.target.remove();
    frame.insertAdjacentHTML('beforeend', `<span class="sc-ini">${esc(frame.dataset.ini)}</span>`);
}

/* ── pins, archive and favourites follow the character ── */
function moveCharacter(from, to) {
    if (!from || !to || from === to) return;
    const s = getSettings();
    for (const list of [s.pinned, s.archived]) {
        const i = list.indexOf(from);
        if (i >= 0) list[i] = to;
    }
    if (s.favChats[from]) { s.favChats[to] = s.favChats[from]; delete s.favChats[from]; }
    chatCounts.delete(from); invalidateSnip(from);
    save();
}
function dropCharacter(avatar) {
    if (!avatar) return;
    const s = getSettings();
    for (const list of [s.pinned, s.archived]) {
        const i = list.indexOf(avatar);
        if (i >= 0) list.splice(i, 1);
    }
    delete s.favChats[avatar];
    chatCounts.delete(avatar); invalidateSnip(avatar);
    save();
}

export {
    view,
    homeEl,
    renaming,
    chatCounts,
    snipChats,
    render,
    renderBody,
    mount,
    onClick,
    onInput,
    onImageError,
    captureCurrentSnip,
    invalidateSnip,
    openCharacterChatFile,
    newChat,
    moveFav,
    verifyDeletedFavourite,
    moveCharacter,
    dropCharacter,
};
