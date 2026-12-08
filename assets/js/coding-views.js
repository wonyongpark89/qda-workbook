import * as store from './store.js';
import { esc, $, $$, norm, getJSON, pickFile } from './util.js';
import { icon } from './icons.js';
import { getScript, notice } from './app.js';
import { renderTranscript, readSelection, openPicker, closePicker } from './transcript.js';
import * as ops from './ops.js';

const chip = (c, extra = '') => `<span class="chip" style="--c:${c.color}" ${extra}>${esc(c.label)}</span>`;

// ===== 2.2 / 2.5 Coding ====================================================================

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
        <div class="tabs" role="tablist">
          <button role="tab" data-tab="segments">Segments</button>
          <button role="tab" data-tab="codes">Codebook</button>
        </div>
        <div class="side-body"></div>
      </aside>
    </div>`;

  const segs = () => store.getState().segments.filter((g) => g.scriptId === script.id);
  const hint = (msg, kind = '') => {
    const h = $('.coder-hint', body);
    h.textContent = msg || 'Select some of the participant’s words to code them.';
    h.className = 'coder-hint' + (kind ? ' is-' + kind : '');
  };

  function drawText() {
    const s = store.getState();
    const list = segs();
    const used = new Set(list.flatMap((g) => g.codeIds.map((id) => store.resolveCode(id)?.id)).filter(Boolean));
    $('.count', body).textContent = `${list.length} segment${list.length === 1 ? '' : 's'} · ${used.size} code${used.size === 1 ? '' : 's'} used`;
    $('.coder-transcript', body).innerHTML = renderTranscript({
      script, state: s, segments: list, codeable: true,
      margin: (i) => {
        const here = list.filter((g) => g.turn === i);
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
    if (tab === 'segments') {
      const all = segs().sort((a, b) => a.turn - b.turn || a.start - b.start);
      const list = filter === '__flag' ? all.filter((g) => g.flag)
        : filter ? all.filter((g) => g.codeIds.some((id) => store.resolveCode(id)?.id === filter)) : all;
      const opts = store.activeCodes(s).filter((c) => ops.usage(c.id, s, script.id));
      side.innerHTML = `
        <div class="side-filter">
          <label for="segfilter" class="small muted">Show</label>
          <select id="segfilter" class="input input-sm">
            <option value="">All segments (${all.length})</option>
            ${opts.map((c) => `<option value="${c.id}" ${filter === c.id ? 'selected' : ''}>${esc(c.label)} (${ops.usage(c.id, s, script.id)})</option>`).join('')}
            ${all.some((g) => g.flag) ? `<option value="__flag" ${filter === '__flag' ? 'selected' : ''}>Flagged “doesn’t fit” (${all.filter((g) => g.flag).length})</option>` : ''}
          </select>
        </div>
        ${list.length ? `<ol class="seg-list">${list.map(segRow).join('')}</ol>`
          : `<div class="empty-side">
              <p><strong>No segments yet.</strong></p>
              <p>Select a phrase or sentence in ${esc(script.participant)}’s answers. A list of codes appears; pick one, or type a new name.</p>
              <p class="small muted">Tip: you can type to filter the list and press Enter to apply.</p>
            </div>`}`;
    } else {
      const codes = store.activeCodes(s);
      side.innerHTML = `
        <ul class="code-list">
          ${codes.map((c) => `
            <li>
              <button class="code-item" data-filter="${c.id}" title="Show segments coded ${esc(c.label)}">
                <span class="swatch" style="background:${c.color}"></span>
                <span class="code-item-label">${esc(c.label)}</span>
                <span class="code-item-n">${ops.usage(c.id, s, script.id)}</span>
              </button>
              <p class="code-item-def">${esc(c.definition || 'No definition yet.')}</p>
            </li>`).join('')}
        </ul>
        <form class="quick-add">
          <label for="qa" class="small">New code</label>
          <div class="row"><input id="qa" class="input input-sm" placeholder="e.g. AUTOMATED FEEDBACK" autocomplete="off"><button class="btn btn-sm">${icon('plus')} Add</button></div>
        </form>
        <p class="small muted">To rename, merge or retire codes, use <a href="#/step/2.4">2.4 Revise the codebook</a>.</p>`;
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
      onPick: (cid) => { const id = ops.applyCode(script.id, sel, cid); window.getSelection().removeAllRanges(); selectSegs([id], 'none'); hint('Coded. Select more text to keep going.'); },
      onCreate: (label) => {
        const cid = ops.createCode({ label, type: 'Other', reason: `Created while coding ${script.title}` });
        const id = ops.applyCode(script.id, sel, cid);
        window.getSelection().removeAllRanges();
        selectSegs([id], 'none');
        hint(`New code ${label.toUpperCase()} added to your codebook. Give it a definition in 2.4.`, 'ok');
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
        title: 'Add a code to this segment',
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

// ===== 2.3 Compare ===========================================================================

export async function compare(body, st) {
  const script = await getScript(st.script);
  const sid = script.id;

  function loadPartner(data, sourceName) {
    if (data.identity.studentId === store.getState().identity.studentId) {
      notice('That is your own workbook file. Load your partner’s file instead.', 'error');
      return;
    }
    store.update((s) => {
      s.compare[sid] = {
        ...(s.compare[sid] || {}),
        partnerName: data.identity.name,
        source: sourceName,
        partner: {
          codes: data.codebook.codes.map(({ id, label, color, status, mergedInto }) => ({ id, label, color, status, mergedInto })),
          segments: data.segments.filter((g) => g.scriptId === sid),
        },
      };
    });
    draw();
  }

  function draw() {
    const s = store.getState();
    const cmp = s.compare[sid];
    const notes = cmp?.notes || '';
    if (!cmp?.partner) {
      body.innerHTML = `
        <div class="compare-empty">
          <div>
            <h2>Load your partner’s file</h2>
            <p>Ask your partner to choose <strong>Save file</strong> at the top of the page and send you the file (email, Teams or a USB stick all work). Then load it here. Their work is copied into your workbook for comparison only.</p>
            <div class="row">
              <button class="btn btn-primary" data-partner>${icon('upload')} Load partner’s file</button>
              <button class="btn" data-sample>Use a sample partner</button>
            </div>
            <p class="small muted">No partner today? The sample is one possible coding of Script A, made by your tutor.</p>
          </div>
        </div>
        ${notesBlock(notes)}`;
      return;
    }
    const pState = { codebook: { codes: cmp.partner.codes } };
    const resolveP = (id) => store.resolveCode(id, pState);
    const mine = s.segments.filter((g) => g.scriptId === sid);
    const theirs = cmp.partner.segments;

    // code label -> { mineTurns:Set, theirTurns:Set, colour }
    const map = new Map();
    const add = (g, side, resolver) => g.codeIds.map(resolver).filter(Boolean).forEach((c) => {
      const k = norm(c.label);
      if (!map.has(k)) map.set(k, { label: c.label, color: c.color, mine: new Set(), theirs: new Set(), nMine: 0, nTheirs: 0 });
      const e = map.get(k);
      e[side].add(g.turn);
      side === 'mine' ? e.nMine++ : e.nTheirs++;
      if (side === 'mine') e.color = c.color;
    });
    mine.forEach((g) => add(g, 'mine', (id) => store.resolveCode(id)));
    theirs.forEach((g) => add(g, 'theirs', resolveP));
    const rows = [...map.values()].map((e) => {
      const both = [...e.mine].filter((t) => e.theirs.has(t)).length;
      return { ...e, both, onlyMine: e.mine.size - both, onlyTheirs: e.theirs.size - both };
    }).sort((a, b) => (b.both + b.onlyMine + b.onlyTheirs) - (a.both + a.onlyMine + a.onlyTheirs));
    const agree = rows.reduce((n, r) => n + r.both, 0);
    const total = rows.reduce((n, r) => n + r.both + r.onlyMine + r.onlyTheirs, 0);

    body.innerHTML = `
      <div class="compare">
        <div class="compare-top">
          <p class="compare-summary">You and <strong>${esc(cmp.partnerName)}</strong> applied the same code to the same paragraph <strong>${agree}</strong> time${agree === 1 ? '' : 's'}, out of <strong>${total}</strong> code–paragraph pairs between you.</p>
          <p class="small muted">A rough guide for discussion, not a reliability score. Codes are matched by name.</p>
          <button class="btn btn-quiet btn-sm" data-clear>${icon('x')} Remove ${esc(cmp.partnerName)}’s file</button>
        </div>
        <div class="table-scroll">
        <table class="table cmp-table">
          <thead><tr><th scope="col">Code</th><th scope="col" class="num">Your segments</th><th scope="col" class="num">${esc(cmp.partnerName)}’s</th><th scope="col" class="num">Same paragraph</th><th scope="col" class="num">Only you</th><th scope="col" class="num">Only ${esc(cmp.partnerName)}</th></tr></thead>
          <tbody>${rows.map((r) => `<tr><th scope="row"><span class="chip chip-sm" style="--c:${r.color}">${esc(r.label)}</span></th><td class="num">${r.nMine}</td><td class="num">${r.nTheirs}</td><td class="num strong">${r.both}</td><td class="num">${r.onlyMine}</td><td class="num">${r.onlyTheirs}</td></tr>`).join('')
            || `<tr><td colspan="6" class="muted">Neither of you has coded ${esc(script.participant)} yet.</td></tr>`}</tbody>
        </table>
        </div>

        <div class="cmp-legend small">
          <span><span class="mcode is-both" style="--c:#555">CODE</span> both of you</span>
          <span><span class="mcode is-mine" style="--c:#555">CODE</span> only you</span>
          <span><span class="mcode is-theirs" style="--c:#555">CODE</span> only ${esc(cmp.partnerName)}</span>
          <span class="seg-toggle" role="group" aria-label="Highlights in the text">
            Highlights: <button class="btn btn-sm is-on" data-hl="mine" aria-pressed="true">Yours</button><button class="btn btn-sm" data-hl="theirs" aria-pressed="false">${esc(cmp.partnerName)}’s</button>
          </span>
        </div>

        <div class="cmp-text"></div>
        ${notesBlock(notes)}
      </div>`;

    const drawText = (who) => {
      const state = who === 'mine' ? s : pState;
      $('.cmp-text', body).innerHTML = renderTranscript({
        script, state, segments: who === 'mine' ? mine : theirs,
        margin: (i) => {
          if (script.turns[i].s !== 'P') return '';
          return rows.map((r) => {
            const m = r.mine.has(i), t = r.theirs.has(i);
            if (!m && !t) return '';
            const cls = m && t ? 'is-both' : m ? 'is-mine' : 'is-theirs';
            const lbl = m && t ? 'both' : m ? 'you' : cmp.partnerName;
            return `<span class="mcode ${cls}" style="--c:${r.color}" title="${esc(lbl)}">${m && t ? icon('check') : ''}${esc(r.label)}</span>`;
          }).join('');
        },
      });
    };
    drawText('mine');
    $$('[data-hl]', body).forEach((b) => b.onclick = () => {
      $$('[data-hl]', body).forEach((x) => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on); });
      drawText(b.dataset.hl);
    });
  }

  function notesBlock(notes) {
    return `
      <section class="cmp-notes">
        <h2><label for="cmpnotes">What did you decide?</label></h2>
        <p class="hint">For two or three disagreements: was it a different reading of the data, or a code that needs a sharper definition? What will you change in 2.4?</p>
        <textarea id="cmpnotes" class="input" rows="6">${esc(notes)}</textarea>
      </section>`;
  }

  draw();

  body.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.hasAttribute('data-partner')) {
      const f = await pickFile();
      if (!f) return;
      try { loadPartner(store.parseImport(f.text), f.name); }
      catch (err) { notice(esc(err.message || 'That file could not be read.'), 'error'); }
    }
    if (t.hasAttribute('data-sample')) {
      try { loadPartner(store.parseImport(JSON.stringify(await getJSON('content/samples/partner-A.json'))), 'sample'); }
      catch (err) { notice('The sample could not be loaded.', 'error'); }
    }
    if (t.hasAttribute('data-clear')) {
      store.update((s) => { delete s.compare[sid].partner; delete s.compare[sid].partnerName; });
      draw();
    }
  });
  body.addEventListener('input', (e) => {
    if (e.target.id !== 'cmpnotes') return;
    store.update((s) => { s.compare[sid] = { ...(s.compare[sid] || {}), notes: e.target.value }; }, { silent: true });
  });
}
