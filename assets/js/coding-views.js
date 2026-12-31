import * as store from './store.js';
import { esc, $, $$, getJSON } from './util.js';
import { icon } from './icons.js';
import { getScript, notice } from './app.js';
import { renderTranscript, readSelection, openPicker, openPassageMenu, closePicker } from './transcript.js';
import * as ops from './ops.js';

const chip = (c, extra = '') => `<span class="chip" style="--c:${c.color}" ${extra}>${esc(c.label)}</span>`;

// ===== 1.1 / 1.2 / 1.5 Coding ================================================================
// The transcript is the page. st.turns limits it to part of the interview (1.1 uses the first
// answer only), st.guide is the one line of instruction that changes as the student works, and
// st.newFrom is the first turn whose passages count as work done in this step.

export async function coding(body, st) {
  const script = await getScript(st.script);
  const questions = !!st.turns && !!st.prompts;   // 1.1 shows the questions, later steps the codes

  body.innerHTML = `
    <div class="coder${questions ? ' has-questions' : ''}">
      <div class="coder-transcript"></div>
      <aside class="coder-side">${questions
        ? `<h2>Ask yourself</h2><ul class="ask">${st.prompts.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>`
        : '<h2>Your codes</h2><div class="side-body"></div>'}</aside>
    </div>`;

  const guideEl = $('.guide-text');
  const textEl = $('.coder-transcript', body);
  const segs = () => store.getState().segments.filter((g) => g.scriptId === script.id && (!st.turns || st.turns.includes(g.turn)));
  const codesOf = (g) => [...new Map(g.codeIds.map((id) => store.resolveCode(id)).filter(Boolean).map((c) => [c.id, c])).values()];

  function setGuide(text, warn = false) {
    if (guideEl.textContent !== text) guideEl.textContent = text;
    guideEl.classList.toggle('is-warn', warn);
    guideEl.classList.toggle('hi', !warn);
  }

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
    const line = st.guide.filter((g) => used >= (g.codes || 0) && passages >= (g.passages || 0)).pop();
    setGuide(line.text.replace('{n}', used));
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
    if (sel.error) { setGuide(sel.error, true); return; }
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

export async function compare(body, st) {
  const script = await getScript(st.script);
  const sid = script.id;
  const newRow = () => ({ id: store.uid('row'), para: '', partnerCodes: '', noticed: '', change: '' });

  const cmp = () => store.getState().compare[sid] || {};
  const ensure = (s) => {
    s.compare[sid] = s.compare[sid] || {};
    const c = s.compare[sid];
    if (!c.rows) c.rows = [newRow(), newRow(), newRow()];
    return c;
  };
  if (!cmp().rows) store.update((s) => { ensure(s); }, { silent: true });

  const codesAt = (segments, turn, resolver) =>
    [...new Map(segments.filter((g) => g.scriptId === sid && g.turn === turn).sort((x, y) => x.start - y.start)
      .flatMap((g) => g.codeIds.map(resolver)).filter(Boolean).map((c) => [c.id, c])).values()];
  const myChips = (para) => {
    if (!para) return '<span class="muted small">Pick a paragraph</span>';
    const mine = codesAt(store.getState().segments, Number(para) - 1, (id) => store.resolveCode(id));
    return mine.length ? mine.map((c) => chip(c)).join(' ') : '<span class="muted small">Nothing coded here</span>';
  };
  const pTurns = script.turns.map((t, i) => (t.s === 'P' ? i + 1 : null)).filter(Boolean);

  function rowHTML(r, k) {
    return `
      <tr data-row="${r.id}">
        <td>
          <label class="sr-only" for="para-${r.id}">Paragraph for row ${k + 1}</label>
          <select id="para-${r.id}" class="input input-sm" data-f="para">
            <option value="">Pick</option>
            ${pTurns.map((n) => `<option ${String(n) === String(r.para) ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
        </td>
        <td class="my-codes">${myChips(r.para)}</td>
        <td><label class="sr-only" for="pc-${r.id}">Partner’s codes</label><textarea id="pc-${r.id}" class="input input-sm" rows="1" data-f="partnerCodes" placeholder="Copy from their screen">${esc(r.partnerCodes)}</textarea></td>
        <td><label class="sr-only" for="no-${r.id}">What they noticed that you didn’t</label><textarea id="no-${r.id}" class="input input-sm" rows="1" data-f="noticed" placeholder="They saw that…">${esc(r.noticed ?? r.why ?? '')}</textarea></td>
        <td><label class="sr-only" for="ch-${r.id}">What you’ll do about it</label><textarea id="ch-${r.id}" class="input input-sm" rows="1" data-f="change" placeholder="Add a code, rename one, or keep mine">${esc(r.change)}</textarea></td>
        <td><button class="btn-icon" data-delrow="${r.id}" aria-label="Remove row">${icon('x')}</button></td>
      </tr>`;
  }

  function draw() {
    const c = cmp();
    body.innerHTML = `
      <section class="cmp-partner">
        <div class="cmp-head">
          <h2>What did your partner notice that you didn’t?</h2>
          <div class="row"><label class="small" for="pname">Partner’s name</label>
          <input id="pname" class="input input-sm pname" value="${esc(c.partnerName || '')}" placeholder="Optional"></div>
        </div>
        <div class="table-scroll">
          <table class="table cmp-rows">
            <thead><tr><th scope="col">Paragraph</th><th scope="col">Your codes</th><th scope="col">Partner’s codes</th><th scope="col">What they noticed</th><th scope="col">What you’ll do about it</th><th scope="col"><span class="sr-only">Remove</span></th></tr></thead>
            <tbody>${c.rows.map(rowHTML).join('')}</tbody>
          </table>
        </div>
        <button class="btn btn-sm cmp-add" data-addrow>${icon('plus')} Add a row</button>
      </section>

      <section class="cmp-sample">
        <div class="cmp-head">
          <div>
            <h2>Sample coding</h2>
            <p class="hint">One way someone else coded Mina’s interview. It is not an answer key. Look at it after you have coded for yourself.</p>
          </div>
          <button class="btn${c.sampleOn ? ' is-on' : ''}" data-sample aria-pressed="${!!c.sampleOn}">${c.sampleOn ? 'Hide the sample' : 'Show the sample'}</button>
        </div>
        <div class="cmp-sample-body"></div>
      </section>

      <section class="cmp-notes">
        <h2><label for="cmpnotes">What will you take into your codebook?</label></h2>
        <p class="hint">Was there something in the interview that neither of you coded?</p>
        <textarea id="cmpnotes" class="input" rows="4">${esc(c.notes || '')}</textarea>
      </section>`;
    $$('textarea', body).forEach(autosizeLocal);
    if (c.sampleOn) drawSample();
  }

  async function drawSample() {
    const host = $('.cmp-sample-body', body);
    const data = await getJSON('content/samples/partner-1.json');
    const s = store.getState();
    const pState = { codebook: { codes: data.codebook.codes } };
    const mine = s.segments.filter((g) => g.scriptId === sid);
    const theirs = data.segments.filter((g) => g.scriptId === sid);

    host.innerHTML = `
      <div class="seg-toggle" role="group" aria-label="Highlights in the text"><span class="small muted">Highlights</span>
        <button class="btn btn-sm" data-hl="mine" aria-pressed="false">Yours</button><button class="btn btn-sm is-on" data-hl="theirs" aria-pressed="true">Sample</button>
      </div>
      <div class="cmp-text"></div>`;

    const group = (name, codes) => `<div class="mgroup"><span class="mgroup-name">${name}</span>${codes.length
      ? codes.map((c) => `<span class="mcode" style="--c:${c.color}">${esc(c.label)}</span>`).join('') : '<span class="muted small">None</span>'}</div>`;
    const drawText = (whose) => {
      $('.cmp-text', host).innerHTML = renderTranscript({
        script, state: whose === 'mine' ? s : pState, segments: whose === 'mine' ? mine : theirs,
        margin: (i) => script.turns[i].s !== 'P' ? ''
          : group('You', codesAt(mine, i, (id) => store.resolveCode(id, s))) + group('Sample', codesAt(theirs, i, (id) => store.resolveCode(id, pState))),
      });
    };
    drawText('theirs');
    $$('[data-hl]', host).forEach((b) => b.onclick = () => {
      $$('[data-hl]', host).forEach((x) => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on); });
      drawText(b.dataset.hl);
    });
  }

  draw();

  const rowOf = (s, el) => ensure(s).rows.find((r) => r.id === el.closest('[data-row]')?.dataset.row);
  body.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.hasAttribute('data-addrow')) {
      store.update((s) => { ensure(s).rows.push(newRow()); });
      draw();
      $('.cmp-rows tbody tr:last-child select', body)?.focus();
    }
    if (t.dataset.delrow) { store.update((s) => { const c = ensure(s); c.rows = c.rows.filter((r) => r.id !== t.dataset.delrow); }); draw(); }
    if (t.hasAttribute('data-sample')) { store.update((s) => { const c = ensure(s); c.sampleOn = !c.sampleOn; }); draw(); }
  });
  body.addEventListener('input', (e) => {
    const f = e.target.dataset.f;
    if (e.target.tagName === 'TEXTAREA') autosizeLocal(e.target);
    if (e.target.id === 'cmpnotes') store.update((s) => { ensure(s).notes = e.target.value; }, { silent: true });
    else if (e.target.id === 'pname') store.update((s) => { ensure(s).partnerName = e.target.value; }, { silent: true });
    else if (f && f !== 'para') store.update((s) => { const r = rowOf(s, e.target); if (r) r[f] = e.target.value; }, { silent: true });
  });
  body.addEventListener('change', (e) => {
    if (e.target.dataset.f !== 'para') return;
    store.update((s) => { const r = rowOf(s, e.target); if (r) r.para = e.target.value; });
    $('.my-codes', e.target.closest('tr')).innerHTML = myChips(e.target.value);
  });
}

function autosizeLocal(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; }
