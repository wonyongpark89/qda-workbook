import * as store from './store.js';
import { esc, $, $$, getJSON } from './util.js';
import { icon } from './icons.js';
import { getScript, notice } from './app.js';
import { renderTranscript, readSelection, openPicker, closePicker } from './transcript.js';
import * as ops from './ops.js';

const chip = (c, extra = '') => `<span class="chip" style="--c:${c.color}" ${extra}>${esc(c.label)}</span>`;

// ===== 1.1 / 1.2 / 1.5 Coding ==
// st.turns limits the step to part of the transcript (1.1 uses the first answer only).==================================================================

export async function coding(body, st) {
  const script = await getScript(st.script);
  let filter = '';          // code id to filter the segment list
  let tab = 'segments';
  let selected = [];        // segment ids highlighted in the side panel

  body.innerHTML = `
    <div class="coder">
      <div class="coder-text">
        <div class="reader-head">
          <div><h2>${esc(script.title)}</h2><p class="muted small">${esc(script.meta)}</p></div>
          <p class="count" aria-live="polite"></p>
        </div>
        <p class="coder-hint" role="status"></p>
        <div class="coder-transcript"></div>
      </div>
      <aside class="coder-side" aria-label="Coding panel">
        ${st.prompts ? `<details class="ask" ${st.turns ? 'open' : ''}>
          <summary>${st.prompts.length === 3 ? 'Three questions' : 'Questions'} to ask</summary>
          <ul>${st.prompts.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>
        </details>` : ''}
        <div class="tabs" role="tablist">
          <button role="tab" data-tab="segments">Passages</button>
          <button role="tab" data-tab="codes">Your codes</button>
        </div>
        <div class="side-body"></div>
      </aside>
    </div>`;

  const segs = () => store.getState().segments.filter((g) => g.scriptId === script.id && (!st.turns || st.turns.includes(g.turn)));
  const hint = (msg, kind = '') => {
    const h = $('.coder-hint', body);
    h.textContent = msg || 'Select some of the participant’s words to code them.';
    h.className = 'coder-hint' + (kind ? ' is-' + kind : '');
  };

  function drawText() {
    const s = store.getState();
    const list = segs();
    const used = new Set(list.flatMap((g) => g.codeIds.map((id) => store.resolveCode(id)?.id)).filter(Boolean));
    $('.count', body).textContent = `${list.length} passage${list.length === 1 ? '' : 's'}, ${used.size} code${used.size === 1 ? '' : 's'}`
      + (st.aim ? ` (aim for about ${st.aim[0]} to ${st.aim[1]})` : '');
    $('.coder-transcript', body).innerHTML = renderTranscript({
      script, state: s, segments: list, codeable: true, only: st.turns,
      margin: (i) => {
        const here = list.filter((g) => g.turn === i).sort((x, y) => x.start - y.start);
        const codes = [...new Map(here.flatMap((g) => g.codeIds.map((id) => store.resolveCode(id))).filter(Boolean).map((c) => [c.id, c])).values()];
        const flag = here.some((g) => g.flag);
        return codes.map((c) => `<span class="mcode" style="--c:${c.color}">${esc(c.label)}</span>`).join('')
          + (flag ? `<span class="mcode mcode-flag">${icon('flag')} doesn’t fit</span>` : '');
      },
    });
    selected.forEach((id) => $$(`mark[data-segs~="${id}"]`, body).forEach((m) => m.classList.add('is-selected')));
  }

  function segRow(g) {
    const codes = g.codeIds.map((id) => store.resolveCode(id)).filter(Boolean);
    return `
      <li class="seg${selected.includes(g.id) ? ' is-selected' : ''}" data-seg="${g.id}">
        <button class="seg-jump" data-jump="${g.id}" aria-label="Show in transcript, paragraph ${g.turn + 1}">
          <span class="seg-para">${g.turn + 1}</span>
          <span class="seg-quote">${esc(g.text.length > 180 ? g.text.slice(0, 180) + '…' : g.text)}</span>
        </button>
        <div class="seg-codes">
          ${codes.map((c) => `<span class="chip chip-x" style="--c:${c.color}">${esc(c.label)}<button data-uncode="${g.id}|${c.id}" aria-label="Remove ${esc(c.label)}">${icon('x')}</button></span>`).join('')}
          ${g.flag ? `<span class="chip chip-flag chip-x">${icon('flag')} doesn’t fit<button data-flag="${g.id}" aria-label="Remove flag">${icon('x')}</button></span>` : ''}
        </div>
        <div class="seg-actions">
          <button class="btn btn-quiet btn-sm" data-addcode="${g.id}">${icon('plus')} Code</button>
          ${st.allowFlag && !g.flag ? `<button class="btn btn-quiet btn-sm" data-flag="${g.id}">${icon('flag')} Doesn’t fit</button>` : ''}
          <button class="btn btn-quiet btn-sm btn-danger" data-del="${g.id}">${icon('trash')} Delete</button>
        </div>
      </li>`;
  }

  function drawSide() {
    $$('.tabs [data-tab]', body).forEach((b) => { const on = b.dataset.tab === tab; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', on); });
    const side = $('.side-body', body);
    const s = store.getState();
    const codes = store.activeCodes(s);
    if (tab === 'segments') {
      const all = segs().sort((a, b) => a.turn - b.turn || a.start - b.start);
      const list = filter === '__flag' ? all.filter((g) => g.flag)
        : filter ? all.filter((g) => g.codeIds.some((id) => store.resolveCode(id)?.id === filter)) : all;
      const opts = store.activeCodes(s).filter((c) => ops.usage(c.id, s, script.id));
      side.innerHTML = `
        <div class="side-filter">
          <label for="segfilter" class="small muted">Show</label>
          <select id="segfilter" class="input input-sm">
            <option value="">All passages (${all.length})</option>
            ${opts.map((c) => `<option value="${c.id}" ${filter === c.id ? 'selected' : ''}>${esc(c.label)} (${ops.usage(c.id, s, script.id)})</option>`).join('')}
            ${all.some((g) => g.flag) ? `<option value="__flag" ${filter === '__flag' ? 'selected' : ''}>Flagged “doesn’t fit” (${all.filter((g) => g.flag).length})</option>` : ''}
          </select>
        </div>
        ${list.length ? `<ol class="seg-list">${list.map(segRow).join('')}</ol>`
          : `<div class="empty-side">
              <p><strong>No passages yet</strong></p>
              <p>Select a phrase or sentence in ${esc(script.participant)}’s answers. ${codes.length ? 'Then pick one of your codes, or type a new one.' : 'Then type a short label for them. That is your first code.'}</p>
            </div>`}`;
    } else {
      side.innerHTML = `
        ${codes.length ? '' : '<div class="empty-side"><p><strong>No codes yet</strong></p><p>Each code you make is listed here, so you can use it again.</p></div>'}
        <ul class="code-list">
          ${codes.map((c) => `
            <li>
              <button class="code-item" data-filter="${c.id}" title="Show passages coded ${esc(c.label)}">
                <span class="swatch" style="background:${c.color}"></span>
                <span class="code-item-label">${esc(c.label)}</span>
                <span class="code-item-n">${ops.usage(c.id, s, script.id)}</span>
              </button>
              <p class="code-item-def">${esc(c.definition || '')}</p>
            </li>`).join('')}
        </ul>
        <form class="quick-add">
          <label for="qa" class="small">New code</label>
          <div class="row"><input id="qa" class="input input-sm" placeholder="Short label" autocomplete="off"><button class="btn btn-sm">${icon('plus')} Add</button></div>
        </form>
        <p class="small muted">You rename, merge and define codes in <a href="#/step/1.4">1.4 Build your codebook</a>.</p>`;
    }
  }

  const redraw = () => { drawText(); drawSide(); };
  redraw();
  hint();

  function selectSegs(ids, scroll = 'side') {
    selected = ids;
    if (tab !== 'segments') { tab = 'segments'; }
    if (filter && !ids.every((id) => segs().find((g) => g.id === id)?.codeIds.some((c) => store.resolveCode(c)?.id === filter))) filter = '';
    redraw();
    if (scroll === 'side') $(`[data-seg="${ids[0]}"]`, body)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (scroll === 'text') {
      const m = $(`mark[data-segs~="${ids[0]}"]`, body);
      m?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  function pickerFor(sel, rect) {
    const s = store.getState();
    openPicker({
      rect, codes: store.activeCodes(s), allowFlag: st.allowFlag,
      title: `Code: “${sel.text.length > 48 ? sel.text.slice(0, 48) + '…' : sel.text}”`,
      onPick: (cid) => { const id = ops.applyCode(script.id, sel, cid); window.getSelection().removeAllRanges(); selectSegs([id], 'none'); hint('Coded. Select more words to keep going.'); },
      onCreate: (label) => {
        const cid = ops.createCode({ label, type: 'Other', reason: `Created while coding ${script.title}` });
        const id = ops.applyCode(script.id, sel, cid);
        window.getSelection().removeAllRanges();
        selectSegs([id], 'none');
        const n = store.activeCodes().length;
        hint(st.aim && n > st.aim[1]
          ? `You now have ${n} codes. Before you make another, check whether one you have already fits.`
          : `${label.toUpperCase()} is now one of your codes. Use it again wherever it fits.`, st.aim && n > st.aim[1] ? 'warn' : 'ok');
      },
      onFlag: () => { const id = ops.flagSelection(script.id, sel); window.getSelection().removeAllRanges(); selectSegs([id], 'none'); },
    });
  }

  const tryOpen = () => {
    const sel = readSelection($('.coder-transcript', body));
    if (!sel) return;
    if (sel.error) { hint(sel.error, 'warn'); return; }
    hint();
    pickerFor(sel, sel.rect);
  };

  const textEl = $('.coder-transcript', body);
  textEl.addEventListener('mouseup', () => setTimeout(tryOpen, 0));
  textEl.addEventListener('keyup', (e) => { if (e.shiftKey && e.key.startsWith('Arrow')) return; if (e.key === 'Shift') tryOpen(); });
  textEl.addEventListener('click', (e) => {
    const m = e.target.closest('mark.hl');
    if (!m || !window.getSelection().isCollapsed) return;
    selectSegs(m.dataset.segs.split(' '), 'side');
  });

  body.addEventListener('click', (e) => {
    const t = e.target.closest('button, [data-filter]');
    if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; drawSide(); return; }
    if (t.dataset.jump) { selectSegs([t.dataset.jump], 'text'); return; }
    if (t.dataset.uncode) { const [g, c] = t.dataset.uncode.split('|'); ops.removeCodeFromSeg(g, c); redraw(); return; }
    if (t.dataset.flag) { ops.toggleFlag(t.dataset.flag); redraw(); return; }
    if (t.dataset.del) { ops.deleteSeg(t.dataset.del); selected = selected.filter((x) => x !== t.dataset.del); redraw(); return; }
    if (t.dataset.filter) { filter = t.dataset.filter; tab = 'segments'; drawSide(); return; }
    if (t.dataset.addcode) {
      const g = segs().find((x) => x.id === t.dataset.addcode);
      const s = store.getState();
      openPicker({
        rect: t.getBoundingClientRect(), codes: store.activeCodes(s), exclude: g.codeIds.map((id) => store.resolveCode(id)?.id),
        title: 'Add a code to this passage',
        onPick: (cid) => { ops.addCodeToSeg(g.id, cid); redraw(); },
        onCreate: (label) => { const cid = ops.createCode({ label, reason: `Created while coding ${script.title}` }); ops.addCodeToSeg(g.id, cid); redraw(); },
      });
    }
  });
  body.addEventListener('change', (e) => { if (e.target.id === 'segfilter') { filter = e.target.value; drawSide(); } });
  body.addEventListener('submit', (e) => {
    if (!e.target.classList.contains('quick-add')) return;
    e.preventDefault();
    const v = $('#qa', body).value.trim();
    if (!v) return;
    if (ops.findByLabel(v)) { hint(`${v.toUpperCase()} is already in your codebook.`, 'warn'); return; }
    ops.createCode({ label: v, reason: `Created while coding ${script.title}` });
    drawSide();
    $('#qa', body)?.focus();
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
