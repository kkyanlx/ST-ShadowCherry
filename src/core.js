
/*  ✦ Shadow Cherry · shared pieces: settings, language, small helpers  */

const MODULE = 'shadowCherry';
const DEFAULTS = Object.freeze({
    home: true,
    closeButton: true,
    dropCap: true,         // big first letter in the character's messages
    typing: true,          // "is typing": cameo and stars under the last message
    tags: true,            // a row of the characters' tags under the search box
    hint: null,            // text in the empty message box; null = ours, '' = nothing
    filter: 'recent',      // sort order of the "all" view: recent · frequent · name
});

const ctx = () => SillyTavern.getContext();

/* ── settings ─────────────────────────────────────────── */
// one settings object for the whole session: fill in missing keys in place
function getSettings() {
    const all = ctx().extensionSettings;
    const s = (all[MODULE] ||= {});
    for (const [key, value] of Object.entries(DEFAULTS)) {
        if (!(key in s)) s[key] = value;
    }
    if (!Array.isArray(s.pinned)) s.pinned = [];
    if (!Array.isArray(s.archived)) s.archived = [];
    if (!s.favChats || typeof s.favChats !== 'object') s.favChats = {};
    if (s.hint === 'шепни в туман…') s.hint = null;   // the old Russian default: follow the current one
    return s;
}
const save = () => ctx().saveSettingsDebounced();

/* ── language ─────────────────────────────────────────── */
const RU = (() => {
    try {
        const loc = ctx().getCurrentLocale?.() || localStorage.getItem('language') || '';
        return String(loc).toLowerCase().startsWith('ru');
    } catch { return false; }
})();
// 1 чат · 2 чата · 5 чатов
function ruPlural(n, one, few, many) {
    const a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b === 1) return one;
    return b >= 2 && b <= 4 ? few : many;
}
const T = RU ? {
    retry: 'Повторить', listError: 'Не удалось загрузить список чатов.', readError: 'Не удалось прочитать чат.',
    continue: 'продолжить', search: 'поиск персонажей…', archive: 'архив', back: '‹ назад',
    recent: 'недавние', frequent: 'частые', name: 'а–я', seeAll: 'все →', found: 'нашлось',
    chatFrom: (d) => `чат от ${d}`,
    pinned: '✦ закреплённые', all: 'все', fresh: 'новые', archived: 'архив',
    empty: 'Пока здесь пусто. Добавьте персонажа, и он появится на полке.',
    noMatch: 'Никого не нашлось.', noArchive: 'В архиве пусто.', noChatsYet: 'без чатов',
    today: 'сегодня', yesterday: 'вчера', justNow: 'только что', minAgo: (n) => `${n} мин назад`, hAgo: (n) => `${n} ч назад`,
    moon: ['новолуние', 'растущий серп', 'первая четверть', 'растущая луна', 'полнолуние', 'убывающая луна', 'последняя четверть', 'убывающий серп'],
    mes: 'сообщ.', chats: (n) => `${n} ${ruPlural(n, 'чат', 'чата', 'чатов')}`, newChat: '+ новый чат', pin: '✦ закрепить', unpin: '✦ открепить', toArchive: 'в архив', fromArchive: 'из архива',
    last: '✦ последний', rename: 'переименовать', fav: '✦ избранное', unfav: '✦ убрать', download: 'скачать', del: 'удалить',
    more: 'ещё', loading: 'загружаю чаты…', noChats: 'У этого персонажа пока нет чатов.',
    renamePrompt: 'Новое название чата', deleteConfirm: 'Удалить этот чат? Вернуть его не получится.',
    renamed: 'Чат переименован.', deleted: 'Чат удалён.', failed: 'Не получилось. Подробности в консоли.',
    close: 'Закрыть чат', panelClose: 'Крестик «закрыть чат» на верхней панели',
    panelHome: 'Своя главная (полка)', panelDropCap: 'Буквица в сообщениях персонажа',
    panelTyping: 'Камея «пишет…» под последним сообщением', typing: (n) => `${n} пишет…`,
    panelHint: 'Подсказка в поле ввода', hint: '<3', hintEmpty: 'пусто — без подсказки', hintReset: 'вернуть <3',
    tagged: 'по тегам', clearTags: 'сбросить ×', tagsLabel: 'теги', panelTags: 'Теги персонажей на полке',
    themeMissing: 'Пресет Shadow Cherry не найден: импортируйте его в Moonlit Echoes (файл в папке preset репозитория).',
    tagsPrev: 'Прокрутить теги влево', tagsNext: 'Прокрутить теги вправо',
    chatSearch: 'найти в чатах…', searching: 'ищу…', noHits: 'Ничего не нашлось.', moreChats: 'ещё чаты',
    hitsMore: (n) => `и ещё ${n}`, inTitle: 'совпадение в названии или в скрытом тексте',
    draw: 'вытянуть карту', openChat: 'открыть чат', startChat: 'начать чат', drawAgain: 'ещё карту', closeT: 'закрыть',
    arcana: [
        ['Шут', 'шаг в неизвестность, чистый лист'], ['Маг', 'всё, что нужно, уже в руках'],
        ['Верховная Жрица', 'тайна, интуиция, недосказанное'], ['Императрица', 'нежность, забота, изобилие'],
        ['Император', 'порядок, власть, твёрдая рука'], ['Иерофант', 'традиции, правила, клятвы'],
        ['Влюблённые', 'выбор сердцем'], ['Колесница', 'напор, движение, победа'],
        ['Сила', 'мягкость сильнее ярости'], ['Отшельник', 'тишина, одиночество, свой свет'],
        ['Колесо Фортуны', 'судьба делает поворот'], ['Справедливость', 'правда и её последствия'],
        ['Повешенный', 'пауза, взгляд под другим углом'], ['Смерть', 'одно кончается, другое начинается'],
        ['Умеренность', 'равновесие, медленное сближение'], ['Дьявол', 'искушение, одержимость, запретное'],
        ['Башня', 'внезапный перелом'], ['Звезда', 'надежда, исцеление'],
        ['Луна', 'иллюзии и страхи, всё не то, чем кажется'], ['Солнце', 'радость, тепло, ясность'],
        ['Суд', 'пробуждение, второй шанс'], ['Мир', 'круг замкнулся'],
    ],
} : {
    retry: 'Retry', listError: 'Could not load the chat list.', readError: 'Could not read this chat.',
    continue: 'continue', search: 'search characters…', archive: 'archive', back: '‹ back',
    recent: 'recent', frequent: 'frequent', name: 'a–z', seeAll: 'all →', found: 'found',
    chatFrom: (d) => `chat from ${d}`,
    pinned: '✦ pinned', all: 'all', fresh: 'new', archived: 'archive',
    empty: 'Nothing here yet. Add a character and it will show up on the shelf.',
    noMatch: 'No one found.', noArchive: 'The archive is empty.', noChatsYet: 'no chats',
    today: 'today', yesterday: 'yesterday', justNow: 'just now', minAgo: (n) => `${n} min ago`, hAgo: (n) => `${n} h ago`,
    moon: ['new moon', 'waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'last quarter', 'waning crescent'],
    mes: 'mes', chats: (n) => `${n} ${n === 1 ? 'chat' : 'chats'}`, newChat: '+ new chat', pin: '✦ pin', unpin: '✦ unpin', toArchive: 'archive', fromArchive: 'unarchive',
    last: '✦ last', rename: 'rename', fav: '✦ favourite', unfav: '✦ unfavourite', download: 'download', del: 'delete',
    more: 'more', loading: 'loading chats…', noChats: 'This character has no chats yet.',
    renamePrompt: 'New chat name', deleteConfirm: 'Delete this chat? This cannot be undone.',
    renamed: 'Chat renamed.', deleted: 'Chat deleted.', failed: 'That did not work. See the console for details.',
    close: 'Close chat', panelClose: '“Close chat” cross on the top bar',
    panelHome: 'Custom home (shelf)', panelDropCap: 'Drop cap in the character’s messages',
    panelTyping: '“Is typing” cameo under the last message', typing: (n) => `${n} is typing…`,
    panelHint: 'Message box hint', hint: '<3', hintEmpty: 'empty means no hint', hintReset: 'back to <3',
    tagged: 'by tags', clearTags: 'clear ×', tagsLabel: 'tags', panelTags: 'Character tags on the shelf',
    themeMissing: 'The Shadow Cherry preset is not active: import it into Moonlit Echoes (the file is in the repository’s preset folder).',
    tagsPrev: 'Scroll tags left', tagsNext: 'Scroll tags right',
    chatSearch: 'search in chats…', searching: 'searching…', noHits: 'Nothing found.', moreChats: 'more chats',
    hitsMore: (n) => `and ${n} more`, inTitle: 'matched in the name or in hidden text',
    draw: 'draw a card', openChat: 'open chat', startChat: 'start a chat', drawAgain: 'draw again', closeT: 'close',
    arcana: [
        ['The Fool', 'a leap into the unknown, a clean slate'], ['The Magician', 'everything you need is already here'],
        ['The High Priestess', 'secrets, intuition, things left unsaid'], ['The Empress', 'tenderness, care, abundance'],
        ['The Emperor', 'order, power, a firm hand'], ['The Hierophant', 'tradition, rules, vows'],
        ['The Lovers', 'a choice made by the heart'], ['The Chariot', 'drive, momentum, victory'],
        ['Strength', 'gentleness stronger than rage'], ['The Hermit', 'silence, solitude, an inner light'],
        ['Wheel of Fortune', 'fate takes a turn'], ['Justice', 'truth and its consequences'],
        ['The Hanged Man', 'a pause, a new angle'], ['Death', 'one thing ends, another begins'],
        ['Temperance', 'balance, a slow coming together'], ['The Devil', 'temptation, obsession, the forbidden'],
        ['The Tower', 'sudden upheaval'], ['The Star', 'hope, healing'],
        ['The Moon', 'illusions and fears, nothing is what it seems'], ['The Sun', 'joy, warmth, clarity'],
        ['Judgement', 'awakening, a second chance'], ['The World', 'the circle closes'],
    ],
};
const NUMERALS = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'];

/* ── helpers ──────────────────────────────────────────── */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stripExt = (name) => String(name || '').replace(/\.jsonl$/i, '');

// SillyTavern names new chats "Name - 2026-10-21@01h24m59s123ms" (older versions: "2023-6-5 @14h 32m 10s 123ms");
// show those as a date instead
const AUTO_NAME = /^.* - (\d{4})-(\d{1,2})-(\d{1,2}) ?@(\d{1,2})h ?(\d{1,2})m ?(\d{1,2})s(?: ?\d+ms)?$/;
function chatTitle(file) {
    const name = stripExt(file);
    const m = name.match(AUTO_NAME);
    if (!m) return { text: name, auto: false };
    const two = (x) => x.padStart(2, '0');
    return { text: T.chatFrom(`${two(m[3])}.${two(m[2])}.${m[1].slice(2)}, ${two(m[4])}:${two(m[5])}`), auto: true };
}

function toMoment(value) {
    try {
        const m = ctx().timestampToMoment(value);
        return m && m.isValid && m.isValid() ? m : null;
    } catch { return null; }
}
function dayLabel(m) {
    if (!m) return '';
    const now = window.moment ? window.moment() : null;
    if (now && m.isSame(now, 'day')) return T.today;
    if (now && m.isSame(now.clone().subtract(1, 'day'), 'day')) return T.yesterday;
    return now && !m.isSame(now, 'year') ? m.format('DD.MM.YY') : m.format('DD.MM');
}
const isToday = (m) => !!m && window.moment && m.isSame(window.moment(), 'day');
// "12 min ago" for the last day, then the same label as under the cameos
function agoLabel(m) {
    if (!m) return '';
    const min = Math.floor((Date.now() - m.valueOf()) / 6e4);
    if (min < 1) return T.justNow;
    if (min < 60) return T.minAgo(min);
    if (min < 1440) return T.hAgo(Math.floor(min / 60));
    return dayLabel(m);
}

// Mean lunar phase from the length of the synodic month. It can be half a day
// off the real sky, which is plenty for a glyph and a name.
const SYNODIC = 29.530588853;
function moonHtml() {
    const age = ((((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5) % SYNODIC) + SYNODIC) % SYNODIC;
    const f = age / SYNODIC;                    // 0 new · .5 full
    const quarter = [0, 1, 2, 3, 4].find((q) => Math.abs(age - q * SYNODIC / 4) <= 1.2);
    const name = T.moon[quarter !== undefined ? (quarter % 4) * 2 : Math.floor(f * 4) * 2 + 1];
    const a = Math.cos(2 * Math.PI * f);        // 1 new · -1 full
    const waxing = f < 0.5;
    // lit side: half of the limb, then the terminator back up as a squeezed arc
    const lit = `M7 2A5 5 0 0 ${waxing ? 1 : 0} 7 12A${(Math.abs(a) * 5).toFixed(2)} 5 0 0 ${(a > 0) === waxing ? 0 : 1} 7 2Z`;
    return `<span class="sc-moon" title="${esc(`${name} · ${Math.round((1 - a) * 50)}%`)}"><svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.5"/><path d="${lit}"/></svg>${esc(name)}</span>`;
}

// SillyTavern's own helpers that the context does not expose. Loaded lazily;
// if a future version renames one, that single action degrades instead of the whole home.
let stModule;
async function st() {
    if (stModule !== undefined) return stModule;
    // this file is in <extension>/src/, so one level deeper than index.js
    try { stModule = await import('../../../../../script.js'); }
    catch (e) { console.warn('[Shadow Cherry] script.js helpers unavailable', e); stModule = null; }
    return stModule;
}
function toast(kind, text) {
    try { window.toastr?.[kind]?.(text); } catch { /* no toasts */ }
}

function characterIndex(avatar) {
    return ctx().characters.findIndex((c) => c.avatar === avatar);
}
function characterBy(avatar) {
    return ctx().characters.find((c) => c.avatar === avatar);
}
const hasChats = (c) => Number(c?.date_last_chat) > 0;
function chattedCharacters() {
    return ctx().characters.filter((c) => c && hasChats(c));
}

// a character's picture in an oval frame; the initial if there is none
function cameo(c, cls = '') {
    const hasImg = c.avatar && c.avatar !== 'none';
    const src = hasImg ? ctx().getThumbnailUrl('avatar', c.avatar) : '';
    const initial = esc((c.name || '?').trim().charAt(0).toUpperCase());
    return `<span class="sc-cameo ${cls}" data-ini="${initial}">${hasImg ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">` : `<span class="sc-ini">${initial}</span>`}</span>`;
}

// <body>.sc-theme: the Shadow Cherry preset is active (see ui.js)
const themeOn = () => document.body.classList.contains('sc-theme');

export {
    ctx,
    getSettings,
    save,
    RU,
    T,
    NUMERALS,
    esc,
    stripExt,
    chatTitle,
    toMoment,
    dayLabel,
    isToday,
    agoLabel,
    moonHtml,
    st,
    toast,
    characterIndex,
    characterBy,
    hasChats,
    chattedCharacters,
    cameo,
    themeOn,
};
