import * as store from './store.js';
import { esc, $, $$, getJSON, autosize } from './util.js';
import { icon } from './icons.js';
import { getScript, notice } from './app.js';
import { renderTranscript, readSelection, openPicker, openPassageMenu, closePicker } from './transcript.js';
import * as ops from './ops.js';
import { allScripts } from './analysis.js';
import { defineCodes } from './codebook-views.js';


// ===== 1.1 / 1.2 / 1.5 Coding ================================================================
// The transcript is the page. st.turns limits it to part of the interview (1.1 uses the first
// answer only), st.guide is the one line of instruction that changes as the student works, and
// st.newFrom is the first turn whose passages count as work done in this step.

export async function coding(body, st, shell) {
  const script = await getScript(st.script);
  const scripts = st.defineNew ? await allScripts() : null;
  const questions = !!st.turns && !!st.prompts;   // 1.1 shows the questions, later steps the codes

  body.innerHTML = `
    <div class="coder${questions ? ' has-questions' : ''}">
      <div class="coder-transcript"></div>
      <aside class="coder-side">${questions
        ? `<h2>Ask yourself</h2><ul class="ask">${st.prompts.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>`
        : '<h2>Your codes</h2><div class="side-body"></div>'}</aside>
    </div>`;

  const textEl = $('.coder-transcript', body);
  const segs = () => store.getState().segments.filter((g) => g.scriptId === script.id && (!st.turns || st.turns.includes(g.turn)));
  const codesOf = (g) => [...new Map(g.codeIds.map((id) => store.resolveCode(id)).filter(Boolean).map((c) => [c.id, c])).values()];

  function draw() {
    const list = segs();
    textEl.innerHTML = renderTranscript({
      script, state: store.getState(), segments: list, codeable: true, only: st.turns,
      margin: (i) => list.filter((g) => g.turn === i).sort((x, y) => x.start - y.start).map((g) => {
        const btn = (inner, style = '', cls = '') => `<button class="mcode mcode-btn${cls}" ${style} data-seg="${g.id}" aria-haspopup="dialog">${inner}</button>`;
        const codes = codesOf(g);
        return codes.map((c) => btn(esc(c.label), `style="--c:${c.color}"`)).join('')
          + (g.flag ? btn(`${icon('flag')} doesn’t fit`, '', ' mcode-flag') : '')
          + (!codes.length && !g.flag ? btn('No code') : '');
      }).join(''),
    });

    const codes = store.activeCodes();
    const side = $('.side-body', body);
    if (side) {
      side.innerHTML = codes.length
        ? `<ul class="code-list">${codes.map((c) => `
            <li><span class="mcode" style="--c:${c.color}">${esc(c.label)}</span>${c.definition ? `<p class="code-def">${esc(c.definition)}</p>` : ''}</li>`).join('')}</ul>`
        : '<p class="muted small">Codes you make are listed here.</p>';
    }

    const used = new Set(list.flatMap((g) => codesOf(g).map((c) => c.id))).size;
    const passages = list.filter((g) => g.turn >= (st.newFrom || 0)).length;
    shell.guide({ codes: used, passages, n: used });
    shell.nav(newCodes().length ? { label: 'Done coding', gate: true, next: () => define(passages) } : {});
  }

  // Codes made while coding this interview that nobody has said the meaning of yet.
  function newCodes() {
    if (!st.defineNew) return [];
    return store.activeCodes().filter((c) => !c.definition?.trim() && ops.usage(c.id, undefined, script.id) && ops.usage(c.id) === ops.usage(c.id, undefined, script.id));
  }
  function define(passages) {
    closePicker();
    defineCodes({
      body, shell, scripts, codes: newCodes(), back: () => { coding(body, st, shell); window.scrollTo(0, 0); },
      onStatus() { shell.guide({ page: 2, passages }); return 'Finish later'; },
    });
    window.scrollTo(0, 0);
  }
  draw();

  const mark = (id) => $$(`mark[data-segs~="${id}"]`, body).forEach((m) => m.classList.add('is-selected'));
  const newCode = (label) => ops.createCode({ label, reason: `Created while coding ${script.title}` });
  const done = () => { window.getSelection().removeAllRanges(); draw(); };

  function codeSelection(sel) {
    openPicker({
      rect: sel.rect, codes: store.activeCodes(), allowFlag: st.allowFlag, title: `“${sel.text}”`,
      onPick: (cid) => { ops.applyCode(script.id, sel, cid); done(); },
      onCreate: (label) => { ops.applyCode(script.id, sel, newCode(label)); done(); },
      onFlag: () => { ops.flagSelection(script.id, sel); done(); },
    });
  }

  function openPassage(segId, rect) {
    const g = segs().find((x) => x.id === segId);
    if (!g) return;
    $$('mark.is-selected', body).forEach((m) => m.classList.remove('is-selected'));
    mark(g.id);
    const codes = codesOf(g);
    const pick = (title, exclude, apply) => openPicker({
      rect, codes: store.activeCodes(), title, exclude,
      onPick: (cid) => { apply(cid); done(); },
      onCreate: (label) => { apply(newCode(label)); done(); },
    });
    const on = {
      change: (id) => pick(`Change ${store.codeById(id).label} to`, codes.map((c) => c.id), (cid) => { ops.changeCodeOnSeg(g.id, id, cid); ops.dropIfUnused(id); }),
      remove: (id) => { ops.removeCodeFromSeg(g.id, id); ops.dropIfUnused(id); done(); },
      add: () => pick('Add a code to this passage', codes.map((c) => c.id), (cid) => ops.addCodeToSeg(g.id, cid)),
      del: () => { ops.deleteSeg(g.id); done(); },
    };
    if (st.allowFlag || g.flag) on.flag = () => { ops.toggleFlag(g.id); done(); };
    openPassageMenu({ rect, text: g.text, codes, flagged: g.flag, on, onEscape: () => $(`[data-seg="${g.id}"]`, body)?.focus() });
  }

  const trySelection = () => {
    const sel = readSelection(textEl);
    if (!sel) return;
    if (sel.error) { shell.say(sel.error, true); return; }
    draw();
    codeSelection(sel);
  };
  textEl.addEventListener('mouseup', () => setTimeout(trySelection, 0));
  textEl.addEventListener('keyup', (e) => { if (e.key === 'Shift') trySelection(); });
  textEl.addEventListener('click', (e) => {
    const code = e.target.closest('.mcode-btn');
    if (code) { openPassage(code.dataset.seg, code.getBoundingClientRect()); return; }
    const m = e.target.closest('mark.hl');
    if (!m || !window.getSelection().isCollapsed) return;
    // Where passages overlap, open the shortest one.
    const ids = m.dataset.segs.split(' ');
    const g = segs().filter((x) => ids.includes(x.id)).sort((x, y) => (x.end - x.start) - (y.end - y.start))[0];
    if (g) openPassage(g.id, m.getBoundingClientRect());
  });

  return () => closePicker();
}

// ===== 1.3 Compare ===========================================================================
// The student's own coding stays on the page, and what a partner noticed is written under the answer it is about.

export async function compare(body, st, shell) {
  const script = await getScript(st.script);
  const sid = script.id;
  const sample = await getJSON('content/samples/partner-1.json');
  let showSample = false;

  const rows = (s = store.getState()) => s.compare[sid]?.rows || [];
  const written = (r) => [r.partnerCodes, r.noticed, r.change].some((x) => x?.trim());
  const row = (s, id) => rows(s).find((r) => r.id === id);

  const chips = (segments, turn, state) => [...new Map(segments.filter((g) => g.scriptId === sid && g.turn === turn).sort((x, y) => x.start - y.start)
    .flatMap((g) => g.codeIds.map((id) => store.resolveCode(id, state))).filter(Boolean).map((c) => [c.id, c])).values()]
    .map((c) => `<span class="mcode" style="--c:${c.color}">${esc(c.label)}</span>`).join('');
  const group = (name, html) => `<div class="mgroup"><span class="mgroup-name">${name}</span>${html || '<span class="muted small">None</span>'}</div>`;

  const noteHTML = (r) => `
    <div class="cmp-note" data-row="${r.id}">
      <div class="field"><label for="no-${r.id}">What did your partner notice here?</label><textarea id="no-${r.id}" class="input" rows="1" data-f="noticed">${esc(r.noticed || r.why || '')}</textarea></div>
      <div class="field"><label for="ch-${r.id}">What will you do about it?</label><textarea id="ch-${r.id}" class="input" rows="1" data-f="change" placeholder="Add a code, rename one, or keep yours">${esc(r.change || '')}</textarea></div>
      <button class="btn btn-quiet btn-sm btn-danger" data-delrow="${r.id}">Delete note</button>
    </div>`;

  const guide = () => { const n = rows().filter((r) => r.para && written(r)).length; shell.guide({ notes: n, n }); };

  function draw() {
    const s = store.getState();
    const theirs = { codebook: sample.codebook };
    body.innerHTML = `
      <div class="coder">
        <div>${renderTranscript({
          script, state: showSample ? theirs : s, segments: (showSample ? sample : s).segments.filter((g) => g.scriptId === sid),
          margin: (i) => (script.turns[i].s !== 'P' ? '' : showSample
            ? group('You', chips(s.segments, i, s)) + group('Sample', chips(sample.segments, i, theirs)) : chips(s.segments, i, s)),
          extra: (i) => {
            if (script.turns[i].s !== 'P') return '';
            const here = rows(s).filter((r) => Number(r.para) === i + 1);
            return here.map(noteHTML).join('') || `<button class="btn btn-quiet btn-sm cmp-add" data-addnote="${i + 1}">${icon('plus')} Add a note</button>`;
          },
        })}</div>
        <aside class="coder-side"><h2>No partner today?</h2>
          <p class="small">Compare with how someone else coded it. It isn’t an answer key.</p>
          <button class="btn btn-sm" data-sample>${showSample ? 'Back to your coding' : 'Show their coding'}</button></aside>
      </div>`;
    $$('textarea', body).forEach(autosize);
    guide();
  }
  draw();

  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.addnote) {
      const r = { id: store.uid('row'), para: b.dataset.addnote, partnerCodes: '', noticed: '', change: '' };
      store.update((s) => { s.compare[sid] ||= {}; (s.compare[sid].rows ||= []).push(r); });
      draw();
      $(`#no-${r.id}`, body).focus();
    }
    if (b.dataset.delrow) { store.update((s) => { s.compare[sid].rows = rows(s).filter((r) => r.id !== b.dataset.delrow); }); draw(); }
    if (b.hasAttribute('data-sample')) { showSample = !showSample; draw(); $('[data-sample]', body).focus(); }
  });
  body.addEventListener('input', (e) => {
    const f = e.target.dataset.f;
    if (!f) return;
    autosize(e.target);
    store.update((s) => { row(s, e.target.closest('[data-row]').dataset.row)[f] = e.target.value; }, { silent: true });
    guide();
  });
}
