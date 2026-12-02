/*  ✦ Shadow Cherry · avatars zoomed by another extension (AvatarAdjuster) and its gear button  */

import { themeOn } from './core.js';

/* ── avatars zoomed by another extension ─────────────────── */
// AvatarAdjuster and the like resize the picture to the avatar box, zoom and move it,
// and clip the box with an inline overflow: hidden. The theme draws the avatar's frame
// on that same box, so whatever of the frame sits outside it vanished, and the picture's
// own rounding travelled with the zoom. While an avatar is handled like that, its frame
// is drawn by a separate layer next to it, and the box itself does the clipping.
const liftWatch = typeof ResizeObserver === 'function'
    ? new ResizeObserver((list) => list.forEach((e) => {
        const av = e.target.classList.contains('avatar') ? e.target : e.target.querySelector(':scope > .avatar.sc-av-lifted');
        if (av) queueLift(av);
    }))
    : null;
const liftQueue = new Map();             // avatar -> 1: input styles changed, 2: size/position changed
const liftInputs = new WeakMap();        // ignore our own --sc-av-* style mutations
const liftAfter = new Map();             // one shared timer for the end of slide-in animations
let liftFrame = 0, liftTimer = null;

function queueLift(av, sync = false) {
    if (!av) return;
    liftQueue.set(av, (liftQueue.get(av) || 0) | (sync ? 1 : 2));
    if (!liftFrame) liftFrame = requestAnimationFrame(flushLifts);
}
function flushLifts() {
    liftFrame = 0;
    const jobs = [...liftQueue];
    liftQueue.clear();
    const place = [];
    for (const [av, flags] of jobs) {
        if (!av.isConnected) { releaseLift(av); continue; }
        const changed = flags & 1 ? syncLift(av) : false;
        if (changed || (flags & 2)) place.push(av);
    }
    placeFrames(place);
}
function settleLift(av) {
    liftAfter.set(av, Date.now() + 700);
    if (liftTimer === null) liftTimer = setTimeout(settleLifts, 700);
}
function settleLifts() {
    liftTimer = null;
    const now = Date.now();
    let next = Infinity;
    for (const [av, at] of liftAfter) {
        if (at <= now) { liftAfter.delete(av); queueLift(av); }
        else next = Math.min(next, at);
    }
    if (liftAfter.size) liftTimer = setTimeout(settleLifts, Math.max(1, next - now));
}
function frameStyle(el, name, value) {
    if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}
function liftStyleInput(av, img) {
    // Position and transforms can change without triggering ResizeObserver.
    // Only our clipping variables are excluded from the input signature.
    const style = Array.from(av.style).filter((name) => name !== '--sc-av-clip')
        .map((name) => [name, av.style.getPropertyValue(name), av.style.getPropertyPriority(name)]);
    return JSON.stringify([style, img?.style.cssText || '']);
}
// Put the layer exactly over the avatar as it is seen on screen. Measured from the
// screen rather than from offsetLeft, so it holds whatever the chat style does to
// the avatar's box (moved, transformed, zoomed, a wrapper with display: contents).
// Read all avatars, prepare all layers, then measure them together. Alternating
// reads and writes per style record forced layout hundreds of times on long chats.
function placeFrames(avatars) {
    const boxes = [];
    const hidden = [];
    for (const av of avatars) {
        const layer = liftInputs.get(av)?.layer;
        if (!layer?.isConnected || layer.parentElement !== av.parentElement || !av.classList.contains('sc-av-lifted')) continue;
        const width = av.offsetWidth || 1, height = av.offsetHeight || 1;
        const rect = av.getBoundingClientRect();
        if (!rect.width || !rect.height || getComputedStyle(av).visibility === 'hidden') {
            hidden.push({ layer, av });
            continue;
        }
        boxes.push({ av, layer, width, height, rect, clip: pictureClip(av) });
    }
    for (const { layer, av } of hidden) {
        frameStyle(layer, 'visibility', 'hidden');
        const slot = gearSlots.get(av.closest('.mes'));
        if (slot && !slot.hidden) slot.hidden = true;
    }
    for (const { av, layer, width, height, clip } of boxes) {
        const slot = gearSlots.get(av.closest('.mes'));
        if (slot?.hidden) slot.hidden = false;
        layer.style.removeProperty('visibility');
        if (clip) frameStyle(av, '--sc-av-clip', clip);
        frameStyle(layer, 'transform', 'none');  // style.css scales the non-Ripple reticle
        frameStyle(layer, 'left', '0px');
        frameStyle(layer, 'top', '0px');
        frameStyle(layer, 'width', `${width}px`);
        frameStyle(layer, 'height', `${height}px`);
    }
    const measured = boxes.map((box) => ({ ...box, origin: box.layer.getBoundingClientRect() }));
    for (const { layer, width, rect: a, origin: o } of measured) {
        layer.style.removeProperty('transform');
        if (!o.width) continue;
        const k = o.width / width;              // page zoom inside this message, if any
        frameStyle(layer, 'left', `${(a.left - o.left) / k}px`);
        frameStyle(layer, 'top', `${(a.top - o.top) / k}px`);
        frameStyle(layer, 'width', `${a.width / k}px`);
        frameStyle(layer, 'height', `${a.height / k}px`);
    }
}
// The window the picture is seen through: the picture's own place and rounding in the
// box, measured before any zoom (offsets ignore transforms). The picture can be smaller
// than the box, so clipping the whole box would leave square corners showing.
function pictureClip(av) {
    const img = av.querySelector(':scope > img');
    if (!img || !img.offsetWidth) return;
    const inBox = img.offsetParent === av;
    const l = (inBox ? img.offsetLeft : img.offsetLeft - av.offsetLeft) + av.clientLeft;
    const t = (inBox ? img.offsetTop : img.offsetTop - av.offsetTop) + av.clientTop;
    const r = Math.max(0, av.offsetWidth - l - img.offsetWidth);
    const b = Math.max(0, av.offsetHeight - t - img.offsetHeight);
    return `inset(${t}px ${r}px ${b}px ${l}px round 50%)`;
}
// Older engines without scoped CSS anchors use viewport geometry. Only messages
// near the visible part of the chat take part in a scroll or resize pass.
let editGearFallback;
function initEditGearFallback(chat) {
    if (window.CSS?.supports('(anchor-scope: --sc-portrait) and (left: anchor(--sc-portrait left))')) return;
    const entries = new Map();
    const visible = new Set();
    let pending = 0;

    function place() {
        pending = 0;
        const positions = [];
        for (const mes of visible) {
            const { avatar, button } = entries.get(mes);
            const parent = button.offsetParent;
            if (!parent) continue;
            const slot = gearSlots.get(mes);
            if (!slot) continue;
            const box = slot.getBoundingClientRect();
            const origin = parent.getBoundingClientRect();
            const sx = origin.width / parent.offsetWidth;
            const sy = origin.height / parent.offsetHeight;
            const shown = box.width && box.height && avatar.offsetWidth && sx > 0 && sy > 0 &&
                getComputedStyle(avatar).visibility === 'visible';
            positions.push([button,
                shown ? (box.left - origin.left) / sx - parent.clientLeft + parent.scrollLeft : -10000,
                shown ? (box.top - origin.top) / sy - parent.clientTop + parent.scrollTop : -10000]);
        }
        for (const [button, x, y] of positions) {
            frameStyle(button, '--sc-gear-x', x + 'px');
            frameStyle(button, '--sc-gear-y', y + 'px');
        }
    }
    function schedule() {
        if (visible.size && !pending) pending = requestAnimationFrame(place);
    }
    const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    const viewport = typeof IntersectionObserver === 'function' ? new IntersectionObserver((batch) => {
        for (const { target, isIntersecting } of batch) {
            if (isIntersecting && entries.has(target)) visible.add(target);
            else visible.delete(target);
        }
        schedule();
    }, { root: chat, rootMargin: '64px' }) : null;

    function sync(mes, button, avatar) {
        const old = entries.get(mes);
        if (old && old.button === button && old.avatar === avatar) return;
        if (old) {
            viewport?.unobserve(mes);
            sizes?.unobserve(mes);
            sizes?.unobserve(old.avatar);
            old.button.classList.remove('sc-gear-measured');
            old.button.style.removeProperty('--sc-gear-x');
            old.button.style.removeProperty('--sc-gear-y');
            entries.delete(mes);
            visible.delete(mes);
        }
        if (!avatar) return;
        entries.set(mes, { button, avatar });
        button.classList.add('sc-gear-measured');
        sizes?.observe(mes);
        sizes?.observe(avatar);
        if (viewport) viewport.observe(mes);
        else visible.add(mes);
        schedule();
    }
    chat.addEventListener('scroll', schedule, { passive: true });
    chat.addEventListener('transitionend', schedule);
    chat.addEventListener('animationend', schedule);
    window.addEventListener('resize', schedule, { passive: true });
    editGearFallback = { sync, schedule };
}
// AvatarAdjuster 2.4 captures the avatar node in its pointerup handler. If a
// renderer replaces only that node, let AA's own insertion pass build a fresh
// button. Keeping the original direct child everywhere else preserves its API.
const gearPortraits = new WeakMap();
const gearSlots = new WeakMap();
function placeGearSlot(mes, avatar) {
    let slot = gearSlots.get(mes);
    if (!avatar) {
        slot?.remove();
        gearSlots.delete(mes);
        return;
    }
    const host = avatar.parentElement;
    const styles = document.body.classList;
    let previous = avatar;
    if (styles.contains('ripplestyle')) {
        previous = host.querySelector('.tokenCounterDisplay') || host.querySelector('.mes_timer') || host.querySelector('.mesIDDisplay') || avatar;
    }
    // Whisper and Hush keep the persona's avatar row unmirrored, so the slot
    // follows the avatar there too, as in every other non-Ripple style.
    if (!slot) {
        slot = document.createElement('span');
        slot.className = 'sc-gear-slot';
        slot.setAttribute('aria-hidden', 'true');
        gearSlots.set(mes, slot);
    }
    if (previous.nextElementSibling !== slot) previous.after(slot);
}
function syncMessageGear(mes) {
    const button = mes.isConnected && mes.querySelector(':scope > .aa-edit-btn');
    const avatar = button && themeOn() && mes.querySelector(':scope > .mesAvatarWrapper > .avatar');
    placeGearSlot(mes, avatar);
    if (avatar) {
        const previous = gearPortraits.get(button);
        if (previous && previous !== avatar) {
            button.remove();
            editGearFallback?.sync(mes, null, null);
            return;
        }
        gearPortraits.set(button, avatar);
    }
    editGearFallback?.sync(mes, button, avatar);
}
function placeAllFrames() {
    document.querySelectorAll('#chat .mes .avatar.sc-av-lifted').forEach((av) => queueLift(av));
}
function releaseLift(av, host = liftInputs.get(av)?.host || av.parentElement) {
    liftQueue.delete(av);
    liftAfter.delete(av);
    if (!liftAfter.size && liftTimer !== null) { clearTimeout(liftTimer); liftTimer = null; }
    const layer = liftInputs.get(av)?.layer
        || (av.classList.contains('sc-av-lifted') ? host?.querySelector(':scope > .sc-av-frame') : null);
    layer?.remove();
    const shared = host?.querySelector(':scope > .sc-av-frame');
    if (!shared) host?.classList.remove('sc-av-host');
    av.classList.remove('sc-av-lifted');
    av.style.removeProperty('--sc-av-clip');
    liftWatch?.unobserve(av);
    if (host && !shared) liftWatch?.unobserve(host);
    liftInputs.delete(av);
}
// AvatarAdjuster sets no class or attribute of its own: it writes inline styles on
// every avatar it knows, even one left at its defaults (width/height 100%,
// object-fit: cover, object-position 50% 50%). A real adjustment shows as an inline
// overflow: hidden on the box (zoom or rotation), a transform on the picture
// (zoom, rotation, shift) or a moved object-position (shift at 100% zoom).
// Outside Ripple a default-only picture looks exactly as style.css draws it, so no
// layer is needed. Ripple still needs one: AA's inline width beats the preset's
// 78.95% picture window, and the layer's grid restores it.
function adjustedByOther(av, img) {
    if (av.style.getPropertyValue('overflow') === 'hidden') return true;
    if (img.style.getPropertyValue('transform')) return true;
    const position = img.style.getPropertyValue('object-position').trim();
    if (position && position !== '50% 50%' && position !== 'center center' && position !== 'center') return true;
    return !!img.style.getPropertyValue('width') && document.body.classList.contains('ripplestyle');
}
function syncLift(av) {
    const host = av.parentElement;
    if (!host) return false;
    const img = av.querySelector(':scope > img');
    const input = liftStyleInput(av, img);
    const prev = liftInputs.get(av);
    if (prev && (prev.host !== host || prev.img !== img)) releaseLift(av, prev.host);
    let layer = prev?.host === host && prev.img === img && prev.layer?.parentElement === host ? prev.layer : null;
    const active = !!img && themeOn() && adjustedByOther(av, img);
    if (prev?.host === host && prev.img === img && prev.input === input
        && (active ? layer && av.classList.contains('sc-av-lifted') : !layer && !av.classList.contains('sc-av-lifted'))) return false;
    // zoomed (the box is clipped) or just reframed (the picture is resized to the box)
    if (active) {
        if (!layer) {
            host.classList.add('sc-av-host');
            layer = document.createElement('i');
            layer.className = 'sc-av-frame';
            layer.setAttribute('aria-hidden', 'true');
            av.after(layer);
            if (!av.dataset.scLiftEv) {           // a chat style may slide the avatar with a transition
                av.dataset.scLiftEv = '1';
                av.addEventListener('transitionend', () => queueLift(av));
                av.addEventListener('animationend', () => queueLift(av));
            }
            liftWatch?.observe(av);
            liftWatch?.observe(host);
        }
        if (!av.classList.contains('sc-av-lifted')) av.classList.add('sc-av-lifted');
        liftInputs.set(av, { host, img, input, layer });
        settleLift(av);
        return true;
    } else if (layer || av.classList.contains('sc-av-lifted')) {
        releaseLift(av);
    }
    liftInputs.set(av, { host, img, input, layer: null });
    return false;
}
function avatarsWithin(node) {
    if (node.nodeType !== 1) return [];
    return node.matches('.avatar') ? [node] : node.querySelectorAll('.avatar');
}
function onAvatarStyle(records) {
    const gearMessages = new Set();
    for (const r of records) {
        if (r.type === 'attributes') {
            const t = r.target;
            if (t.classList?.contains('avatar')) queueLift(t, true);
            else if (t.tagName === 'IMG' && t.parentElement?.classList.contains('avatar')) queueLift(t.parentElement, true);
            if (editGearFallback && (t.classList.contains('avatar') || t.classList.contains('mesAvatarWrapper'))) editGearFallback.schedule();
        } else {
            // Streaming rewrites the text of a message on every token; avatars never live in it.
            if (r.target.closest('.mes_text')) continue;
            if (r.target.classList.contains('mes') &&
                [...r.addedNodes, ...r.removedNodes].some((n) => n.nodeType === 1 &&
                    (n.classList.contains('aa-edit-btn') || n.classList.contains('mesAvatarWrapper')))) {
                gearMessages.add(r.target);
            }
            if (r.target.classList.contains('mesAvatarWrapper') &&
                [...r.addedNodes, ...r.removedNodes].some((n) => n.nodeType === 1 && n.matches('.avatar, .mesIDDisplay, .mes_timer, .tokenCounterDisplay'))) {
                gearMessages.add(r.target.closest('.mes'));
            }
            for (const n of r.removedNodes) for (const av of avatarsWithin(n)) {
                if (editGearFallback) gearMessages.add(av.closest('.mes'));
                if (!av.isConnected && liftInputs.has(av)) releaseLift(av);
            }
            // Another renderer may remove just the frame while retaining the avatar.
            if ([...r.removedNodes].some((n) => n.nodeType === 1 && n.classList?.contains('sc-av-frame'))) {
                const av = r.target.querySelector?.(':scope > .avatar.sc-av-lifted');
                if (av?.isConnected) queueLift(av, true);
            }
            for (const n of r.addedNodes) for (const av of avatarsWithin(n)) {
                queueLift(av, true);
                if (av.parentElement?.classList.contains('mesAvatarWrapper')) gearMessages.add(av.closest('.mes'));
            }
            // An image can be replaced without replacing its avatar container.
            if (r.target.classList?.contains('avatar')) queueLift(r.target, true);
        }
    }
    for (const mes of gearMessages) if (mes) syncMessageGear(mes);
}
function onAvatarLoad(e) {
    const av = e.target.tagName === 'IMG' ? e.target.parentElement : null;
    if (av?.classList.contains('avatar')) queueLift(av);
}

// Watches the chat for avatars and AvatarAdjuster buttons, and the chat style for changes.
function initAvatars(chatEl) {
    initEditGearFallback(chatEl);
    chatEl.querySelectorAll('.mes > .aa-edit-btn').forEach((button) => syncMessageGear(button.parentElement));
    new MutationObserver(onAvatarStyle).observe(chatEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    chatEl.querySelectorAll('.mes .avatar').forEach((av) => queueLift(av, true));
    // A style can mirror a message without resizing its avatar or wrapper.
    // sc-theme: the layers and the gear slot exist only while the preset is active.
    const layoutClasses = /^(?:sc-theme|flatchat|bubblechat|documentstyle|echostyle|whisperstyle|hushstyle|ripplestyle|tidestyle|big-avatars|hideChatAvatars|no-timer|no-tokenCount|no-mesIDDisplay)$/;
    const layoutKey = () => Array.from(document.body.classList).filter((name) => layoutClasses.test(name)).sort().join(' ');
    let layout = layoutKey();
    new MutationObserver(() => {
        const next = layoutKey();
        if (next === layout) return;
        layout = next;
        chatEl.querySelectorAll('.mes > .aa-edit-btn').forEach((button) => syncMessageGear(button.parentElement));
        // whether an avatar needs its layer depends on Ripple and on the preset (see syncLift)
        chatEl.querySelectorAll('.mes .avatar').forEach((av) => queueLift(av, true));
        placeAllFrames();
        editGearFallback?.schedule();
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('resize', placeAllFrames, { passive: true });
    chatEl.addEventListener('load', onAvatarLoad, true);
}

export {
    initAvatars,
};
