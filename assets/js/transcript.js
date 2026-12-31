import { esc, tint } from './util.js';
import { icon } from './icons.js';
import { resolveCode } from './store.js';

// ---- rendering ---------------------------------------------------------------

function highlightTurn(text, segs, state) {
  if (!segs.length) return esc(text);
  const cuts = new Set([0, text.length]);
  segs.forEach((s) => { cuts.add(s.start); cuts.add(s.end); });
  const pts = [...cuts].sort((a, b) => a - b);
  let out = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const piece = esc(text.slice(a, b));
    const cover = segs.filter((s) => s.start <= a && s.end >= b);
    if (!cover.length) { out += piece; continue; }
    const inner = [...cover].sort((x, y) => (x.end - x.start) - (y.end - y.start))[0];
    const colours = [];
    cover.forEach((s) => s.codeIds.forEach((id) => {
      const c = resolveCode(id, state);
      if (c && !colours.includes(c.color)) colours.push(c.color);
    }));
    const main = inner.codeIds.map((id) => resolveCode(id, state)).find(Boolean);
    const flagged = cover.some((s) => s.flag);
    const bars = colours.slice(0, 4).map((c, k) => `inset 0 -${2 * (k + 1)}px 0 ${c}`).join(',');
    const bg = main ? tint(main.color, 22) : 'transparent';
    out += `<mark class="hl${flagged ? ' is-flagged' : ''}${!main ? ' is-bare' : ''}" data-segs="${cover.map((s) => s.id).join(' ')}" style="background-color:${bg};${bars ? `box-shadow:${bars}` : ''}">${piece}</mark>`;
  }
  return out;
}

/**
 * opts: {
 *   script, state, segments (for this script),
 *   only: [turnIndex],            // show just these turns
 *   codeable: bool,               // participant turns are selectable for coding
 *   margin: (turnIndex) => html,  // right-hand margin content per turn
 *   numberAction: bool,           // paragraph numbers are buttons (jottings)
 *   extra: (turnIndex) => html,   // block below a turn (e.g. jotting editor)
 * }
 */
export function renderTranscript(opts) {
  const { script, state, segments = [], codeable = false, margin, only = null, numberAction = false, extra } = opts;
  const rows = script.turns.map((turn, i) => {
    if (only && !only.includes(i)) return '';
    const isP = turn.s === 'P';
    const who = script.speakers[turn.s] || turn.s;
    const segs = isP ? segments.filter((s) => s.turn === i) : [];
    const n = i + 1;
    const num = numberAction
      ? `<button class="turn-num is-action" data-jot="${i}" aria-label="Add a jotting to paragraph ${n}">${n}</button>`
      : `<span class="turn-num" aria-hidden="true">${n}</span>`;
    return `
      <div class="turn ${isP ? 'is-p' : 'is-i'}" data-turn-row="${i}">
        ${num}
        <div class="turn-body">
          <div class="turn-who">${esc(who)}</div>
          <p class="turn-text${codeable && isP ? ' is-codeable' : ''}" data-turn="${i}">${highlightTurn(turn.t, segs, state)}</p>
          ${extra ? extra(i) : ''}
        </div>
        <div class="turn-margin">${margin ? margin(i) : ''}</div>
      </div>`;
  }).join('');
  return `<div class="transcript" data-script="${esc(script.id)}">${rows}</div>`;
}

// ---- selection -> offsets ----------------------------------------------------------

function offsetWithin(el, node, offset) {
  const r = document.createRange();
  r.selectNodeContents(el);
  r.setEnd(node, offset);
  return r.toString().length;
}

export function readSelection(root) {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  const startEl = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest('.turn-text');
  const endEl = (range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement)?.closest('.turn-text');
  if (!startEl || !root.contains(startEl)) return null;
  if (startEl !== endEl) return { error: 'Select within a single answer. To code a longer stretch, code each answer separately.' };
  if (!startEl.classList.contains('is-codeable')) return { error: 'Code the participant’s words. Interviewer questions are context.' };
  const text = startEl.textContent;
  let start = offsetWithin(startEl, range.startContainer, range.startOffset);
  let end = offsetWithin(startEl, range.endContainer, range.endOffset);
  // Snap outwards to whole words, then trim spaces.
  while (start > 0 && /\w/.test(text[start - 1]) && /\w/.test(text[start])) start--;
  while (end < text.length && /\w/.test(text[end]) && /\w/.test(text[end - 1])) end++;
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  if (end - start < 2) return null;
  return { turn: Number(startEl.dataset.turn), start, end, text: text.slice(start, end), rect: range.getBoundingClientRect() };
}

// ---- code picker popover -------------------------------------------------------------

let pop = null;
let popCleanup = null;

export function closePicker() {
  if (popCleanup) popCleanup();
  popCleanup = null;
  if (pop) pop.remove();
  pop = null;
}

/**
 * Show a code picker anchored to rect.
 * codes: active codes. onPick(codeId) / onCreate(label) / onFlag()
 */
export function openPicker({ rect, codes, title, allowFlag, onPick, onCreate, onFlag, exclude = [] }) {
  closePicker();
  pop = document.createElement('div');
  pop.className = 'picker';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Apply a code');
  pop.innerHTML = `
    <div class="picker-head">${esc(title || 'Apply a code')}</div>
    <input class="picker-input" type="text" placeholder="${codes.length ? 'Find a code or type a new one' : 'Type a short label'}" aria-label="Find or create a code" autocomplete="off" spellcheck="false">
    <ul class="picker-list" role="listbox"></ul>
    ${allowFlag ? `<button class="picker-flag" type="button">${icon('flag')} Doesn’t fit</button>` : ''}`;
  document.body.appendChild(pop);

  const input = pop.querySelector('.picker-input');
  const list = pop.querySelector('.picker-list');
  let active = 0;
  let items = [];

  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const avail = codes.filter((c) => !exclude.includes(c.id));
    items = avail.filter((c) => !q || c.label.toLowerCase().includes(q) || (c.definition || '').toLowerCase().includes(q))
      .map((c) => ({ kind: 'code', code: c }));
    const exact = codes.some((c) => c.label.toLowerCase().replace(/[“”"]/g, '') === q.replace(/[“”"]/g, ''));
    if (q && !exact) items.push({ kind: 'new', label: input.value.trim() });
    active = Math.min(active, Math.max(items.length - 1, 0));
    list.innerHTML = items.map((it, k) => it.kind === 'code'
      ? `<li role="option" class="picker-item${k === active ? ' is-active' : ''}" data-k="${k}" aria-selected="${k === active}">
           <span class="swatch" style="background:${it.code.color}"></span>
           <span class="picker-label">${esc(it.code.label)}</span>
           <span class="picker-def">${esc(it.code.definition || '')}</span></li>`
      : `<li role="option" class="picker-item is-new${k === active ? ' is-active' : ''}" data-k="${k}" aria-selected="${k === active}">
           ${icon('plus')}<span class="picker-label">Create “${esc(it.label.toUpperCase())}”</span></li>`).join('')
      || `<li class="picker-empty">What is going on in these words? Type a short label and press Enter to make it a code.</li>`;
  };

  const choose = (k) => {
    const it = items[k];
    if (!it) return;
    closePicker();
    if (it.kind === 'code') onPick(it.code.id); else onCreate(it.label);
  };

  input.addEventListener('input', () => { active = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { active = Math.min(active + 1, items.length - 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { active = Math.max(active - 1, 0); draw(); e.preventDefault(); }
    else if (e.key === 'Enter') { choose(active); e.preventDefault(); }
    else if (e.key === 'Escape') { closePicker(); }
  });
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => {
    const li = e.target.closest('[data-k]');
    if (li) choose(Number(li.dataset.k));
  });
  pop.querySelector('.picker-flag')?.addEventListener('click', () => { closePicker(); onFlag(); });

  draw();

  place(rect);
  input.focus({ preventScroll: true });
}

// Put the open popover below rect, inside the viewport, and close it on an outside click or scroll.
function place(rect) {
  const margin = 8;
  const w = pop.offsetWidth, h = pop.offsetHeight;
  const left = Math.max(Math.min(rect.left, window.innerWidth - w - margin), margin);
  let top = rect.bottom + 8;
  if (top + h > window.innerHeight - margin) top = rect.top - h - 8;
  top = Math.max(Math.min(top, window.innerHeight - h - margin), margin);
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';

  const outside = (e) => { if (pop && !pop.contains(e.target)) closePicker(); };
  const onScroll = () => closePicker();
  setTimeout(() => document.addEventListener('mousedown', outside), 0);
  window.addEventListener('scroll', onScroll, { passive: true, once: true });
  popCleanup = () => { document.removeEventListener('mousedown', outside); window.removeEventListener('scroll', onScroll); };
}

/**
 * What a student can do to a passage they have coded.
 * codes: its codes. on: { change(id), remove(id), add(), flag(), del() }; leave flag out to hide it.
 */
export function openPassageMenu({ rect, text, codes, flagged, on, onEscape }) {
  closePicker();
  pop = document.createElement('div');
  pop.className = 'picker passage-menu';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Change the codes on this passage');
  pop.innerHTML = `
    <div class="picker-head">“${esc(text)}”</div>
    ${codes.map((c) => `
      <div class="pm-row"><span class="mcode" style="--c:${c.color}">${esc(c.label)}</span>
        <button class="btn btn-quiet btn-sm" data-act="change" data-id="${c.id}" aria-label="Change ${esc(c.label)}">Change</button>
        <button class="btn btn-quiet btn-sm btn-danger" data-act="remove" data-id="${c.id}" aria-label="Remove ${esc(c.label)}">Remove</button></div>`).join('')}
    ${flagged ? `<div class="pm-row"><span class="mcode mcode-flag">${icon('flag')} doesn’t fit</span>
        <button class="btn btn-quiet btn-sm btn-danger" data-act="flag" aria-label="Remove “doesn’t fit”">Remove</button></div>` : ''}
    <button class="picker-flag" data-act="add">${icon('plus')} ${codes.length ? 'Add another code' : 'Add a code'}</button>
    ${on.flag && !flagged ? `<button class="picker-flag" data-act="flag">${icon('flag')} Doesn’t fit</button>` : ''}
    ${!codes.length && !flagged ? `<button class="picker-flag" data-act="del">${icon('trash')} Remove highlight</button>` : ''}`;
  document.body.appendChild(pop);
  pop.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    closePicker();
    on[b.dataset.act](b.dataset.id);
  });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePicker(); onEscape?.(); } });
  place(rect);
  pop.querySelector('button').focus({ preventScroll: true });
}
