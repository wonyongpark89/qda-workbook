// 1.4 Build your codebook. Two pages: tidy the list, then define one code at a time.
import * as store from './store.js';
import { esc, $, $$, autosize } from './util.js';
import { icon } from './icons.js';
import * as ops from './ops.js';
import { allScripts, segsForCodes } from './analysis.js';

const code = (c) => `<span class="mcode" style="--c:${c.color}">${esc(c.label)}</span>`;

/* One code at a time, with the list beside it to go back to any of them. Used in 1.4 and at the end of 1.5.
 * onStatus(defined, total) sets the guide line and returns the label of the skip link, or '' to hide it. */
export function defineCodes({ body, shell, scripts, codes, at, back, onStatus }) {
  let i = Math.max(codes.findIndex((c) => c.id === at), 0);
  // A new element each time, so its listeners go when the page changes.
  body.innerHTML = '<div></div>';
  const host = body.firstElementChild;
  const live = (id) => store.codeById(id);
  const quote = (g) => `<li>“${esc(g.text)}” <span class="muted small">${esc(scripts[g.scriptId]?.participant || '')}</span></li>`;

  const list = () => `<h2>Your codes</h2><ul class="side-list">${codes.map((c, k) => `
    <li><button data-go="${k}" class="side-code${k === i ? ' is-current' : ''}" ${k === i ? 'aria-current="true"' : ''}>${code(c)}${live(c.id).definition?.trim() ? `${icon('check')}<span class="sr-only">defined</span>` : ''}</button></li>`).join('')}</ul>`;
  const drawList = () => { $('.coder-side', host).innerHTML = list(); };

  function status() {
    const skip = onStatus(codes.filter((c) => live(c.id).definition?.trim()).length, codes.length);
    const last = i === codes.length - 1;
    shell.nav({
      ...(last ? {} : { label: 'Next code', next: () => show(i + 1) }),
      back: () => { if (i) show(i - 1); else back(); },
      skip: last ? '' : skip,
    });
  }
  function draw() {
    const c = live(codes[i].id);
    const segs = segsForCodes(store.getState(), [c.id]);
    host.innerHTML = `
      <div class="coder">
        <section class="panel define" data-code="${c.id}">
          <p class="define-n">Code ${i + 1} of ${codes.length}</p>
          <h2>${code(c)}</h2>
          ${segs.length ? `<ul class="quotes">${segs.slice(0, 2).map(quote).join('')}</ul>
            ${segs.length > 2 ? `<details class="more-quotes"><summary>Show ${segs.length - 2} more</summary><ul class="quotes">${segs.slice(2).map(quote).join('')}</ul></details>` : ''}`
            : '<p class="muted small">Not used yet</p>'}
          <div class="field"><label for="r-def">What does it mean?</label><textarea id="r-def" class="input" rows="2" data-f="definition">${esc(c.definition || '')}</textarea></div>
          <div class="field"><label for="r-not">When would you not use it?</label><textarea id="r-not" class="input" rows="2" data-f="whenNot">${esc(c.whenNot || '')}</textarea></div>
        </section>
        <aside class="coder-side">${list()}</aside>
      </div>`;
    $$('textarea', host).forEach(autosize);
    status();
  }
  function show(k) { i = k; draw(); window.scrollTo(0, 0); }
  draw();

  host.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (b) { show(Number(b.dataset.go)); $('#r-def', host).focus({ preventScroll: true }); }
  });
  // Save each keystroke, but log one change per edit.
  let before = '';
  host.addEventListener('focusin', (e) => { if (e.target.dataset.f) before = e.target.value; });
  host.addEventListener('input', (e) => {
    const f = e.target.dataset.f;
    if (!f) return;
    autosize(e.target);
    const had = !!live(codes[i].id).definition?.trim();
    store.update((s) => { store.codeById(codes[i].id, s)[f] = e.target.value; }, { silent: true });
    if (had !== !!live(codes[i].id).definition?.trim()) drawList();
    status();
  });
  host.addEventListener('change', (e) => {
    if (e.target.dataset.f !== 'definition' || e.target.value === before) return;
    const c = live(e.target.closest('[data-code]').dataset.code);
    store.update((s) => store.logChange(s, 'edit', c.id, `${c.label}: ${before ? 'definition revised' : 'defined'}`, ''));
    before = e.target.value;
  });
}

export async function reviseView(body, st, shell) {
  const scripts = await allScripts();
  let page = 'tidy';
  let open = null;    // code being changed on the tidy page
  let acting = '';    // '' | 'rename' | 'merge' | 'split' | 'retire'
  let adding = false;
  let at = null;      // code to define first

  const byUse = () => store.activeCodes().map((c) => ({ c, n: ops.usage(c.id) })).sort((a, b) => b.n - a.n).map(({ c }) => c);
  const passages = (id) => segsForCodes(store.getState(), [id]);

  // ---- page 1: tidy ----

  function changeForm(c, segs) {
    const others = byUse().filter((x) => x.id !== c.id);
    const reason = '<div class="field"><label for="r-why">Why?</label><input id="r-why" class="input" data-why autocomplete="off" placeholder="A few words"></div>';
    const forms = {
      rename: `<div class="field"><label for="r-label">New name</label><input id="r-label" class="input" value="${esc(c.label)}" autocomplete="off"></div>`,
      merge: `<div class="field"><label for="r-into">Merge ${esc(c.label)} into</label><select id="r-into" class="input">${others.map((o) => `<option value="${o.id}">${esc(o.label)}</option>`).join('')}</select></div>${reason}`,
      split: `<div class="field"><label for="r-split">Name of the new code</label><input id="r-split" class="input" autocomplete="off"></div>
        <fieldset class="field"><legend>Which passages belong to it?</legend>
          <ul class="ex-list">${segs.map((g) => `<li><label class="choice"><input type="checkbox" value="${g.id}" data-splitseg><span>“${esc(g.text)}”</span></label></li>`).join('')}</ul></fieldset>${reason}`,
      retire: reason,
    };
    const names = { rename: 'Rename', merge: 'Merge', split: 'Split', retire: 'Remove' };
    if (!acting) {
      return `<div class="tidy-acts">${Object.keys(names).filter((k) => (k !== 'split' || segs.length > 1) && (k !== 'merge' || others.length))
        .map((k) => `<button class="btn btn-sm" data-act="${k}">${names[k]}</button>`).join('')}</div>`;
    }
    return `<form class="tidy-form" data-form="${acting}">${forms[acting]}
      <p class="form-error" role="alert" hidden></p>
      <div class="row"><button class="btn">${names[acting]}</button><button type="button" class="btn btn-quiet" data-cancel>Cancel</button></div></form>`;
  }

  function drawTidy() {
    const codes = byUse();
    const gone = store.getState().codebook.codes.filter((c) => c.status !== 'active');
    body.innerHTML = `
      ${codes.length || gone.length ? '' : '<div class="empty-box"><p><strong>You haven’t made any codes yet.</strong> Start with <a href="#/step/1.1">First codes</a>, or add codes from your group here.</p></div>'}
      <ul class="tidy" ${codes.length ? '' : 'hidden'}>
        ${codes.map((c) => {
          const segs = passages(c.id);
          const isOpen = open === c.id;
          return `
          <li class="tidy-row" data-code="${c.id}">
            ${code(c)}
            ${segs.length ? `<ul class="quotes">${segs.slice(0, 2).map((g) => `<li>“${esc(g.text)}”</li>`).join('')}${segs.length > 2 ? `<li class="muted small">and ${segs.length - 2} more</li>` : ''}</ul>` : '<p class="muted small">Not used yet</p>'}
            <button class="btn btn-quiet btn-sm" data-open="${c.id}" aria-expanded="${isOpen}" aria-label="${isOpen ? 'Close' : 'Change'} ${esc(c.label)}">${isOpen ? 'Close' : 'Change'}</button>
            ${isOpen ? `<div class="tidy-change">${changeForm(c, segs)}</div>` : ''}
          </li>`;
        }).join('')}
      </ul>
      ${adding ? `<form class="tidy-add" data-form="add"><label class="sr-only" for="rqa">New code</label><input id="rqa" class="input" placeholder="Short label" autocomplete="off"><button class="btn">Add</button>
          <p class="form-error" role="alert" hidden></p></form>`
        : `<button class="btn btn-quiet tidy-new" data-new>${icon('plus')} Add a code</button>`}
      ${gone.length ? `<details class="tidy-gone"><summary>Merged and removed codes (${gone.length})</summary>
        <ul>${gone.map((c) => `<li>${code(c)} <span class="small muted">${c.status === 'merged' ? `merged into ${esc(store.codeById(c.mergedInto)?.label || '?')}` : 'removed'}</span>
          <button class="btn btn-quiet btn-sm" data-restore="${c.id}">Restore</button></li>`).join('')}</ul></details>` : ''}`;
    shell.guide({ page: 1 });
    shell.nav(codes.length ? { label: 'Done tidying', next: () => { at = (codes.find((c) => !c.definition) || codes[0]).id; go('define'); } } : {});
  }

  // ---- page 2: define ----

  function drawDefine() {
    defineCodes({
      body, shell, scripts, codes: byUse(), at, back: () => go('tidy'),
      onStatus(defined, total) {
        // With fewer than three codes, defining all of them is enough.
        const n = defined === total ? Math.max(total, 3) : defined;
        shell.guide({ page: 2, defined: n });
        return n >= 3 ? 'Finish the rest later' : '';
      },
    });
  }

  function draw() {
    if (page === 'define') drawDefine(); else drawTidy();
  }
  function go(p) { page = p; open = null; acting = ''; adding = false; draw(); window.scrollTo(0, 0); }
  draw();

  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.open) { open = open === b.dataset.open ? null : b.dataset.open; acting = ''; draw(); $(`[data-code="${b.dataset.open}"] [data-open]`, body)?.focus(); }
    if (b.dataset.act) { acting = b.dataset.act; draw(); $('.tidy-form input, .tidy-form select', body)?.focus(); }
    if (b.hasAttribute('data-cancel')) { acting = ''; draw(); $(`[data-code="${open}"] [data-open]`, body)?.focus(); }
    if (b.hasAttribute('data-new')) { adding = true; draw(); $('#rqa', body).focus(); }
    if (b.dataset.restore) { ops.restoreCode(b.dataset.restore); draw(); }
  });

  body.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const fail = (msg) => { const p = $('.form-error', f); p.textContent = msg; p.hidden = false; };
    const taken = (v) => { const x = ops.findByLabel(v); return x && x.id !== open ? `You already have a code called ${v.toUpperCase()}.` : ''; };
    const why = $('[data-why]', f)?.value.trim();
    const kind = f.dataset.form;
    if (kind === 'add') {
      const v = $('#rqa', f).value.trim();
      if (!v || taken(v)) return fail(taken(v) || 'Type a name for the code.');
      ops.createCode({ label: v, reason: 'Added while building the codebook' });
      adding = false;
      return draw();
    }
    if (kind === 'rename') {
      const v = $('#r-label', f).value.trim();
      if (!v || taken(v)) return fail(taken(v) || 'Type a name for the code.');
      ops.editCode(open, { label: v });
    } else if (kind === 'split') {
      const v = $('#r-split', f).value.trim();
      const all = $$('[data-splitseg]', f), picked = all.filter((x) => x.checked).map((x) => x.value);
      const msg = !v ? 'Name the new code.' : ops.findByLabel(v) ? `You already have a code called ${v.toUpperCase()}.`
        : !picked.length ? 'Tick at least one passage for the new code.' : picked.length === all.length ? 'Leave at least one passage with the original code.' : !why ? 'Say why, in a few words.' : '';
      if (msg) return fail(msg);
      ops.splitCode(open, v, picked, why);
    } else {
      if (!why) return fail('Say why, in a few words.');
      if (kind === 'merge') ops.mergeCode(open, $('#r-into', f).value, why); else ops.retireCode(open, why);
    }
    open = null; acting = '';
    draw();
  });
}
