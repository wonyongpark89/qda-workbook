import * as store from './store.js';
import { esc, $, $$, fmtTime } from './util.js';
import { icon } from './icons.js';
import * as ops from './ops.js';
import { allScripts } from './analysis.js';
import { autosize } from './views.js';

const KIND_NOTES = {
  'Descriptive': 'Names the topic of a passage in a word or short phrase.',
  'In vivo': 'Uses the participant’s own words, in quotation marks.',
  'Process': 'Something people do, often an -ing word (REHEARSING).',
  'Emotion': 'A feeling the person describes.',
};

const kindOptions = (sel) => ops.KINDS.map((k) => `<option ${k === sel ? 'selected' : ''}>${k}</option>`).join('');

function logList(s) {
  if (!s.codebook.log.length) return '<p class="muted small">No changes yet. Every code you add, edit, merge, split or remove appears here with your reason.</p>';
  return `<ol class="log">${[...s.codebook.log].reverse().map((l) => `
    <li><span class="log-when">${fmtTime(l.at)}</span><span class="log-what">${esc(l.detail)}</span>${l.reason ? `<span class="log-why">${esc(l.reason)}</span>` : ''}</li>`).join('')}</ol>`;
}

// ===== 1.4 Build your codebook ==================================================================

export async function reviseView(body) {
  const scripts = await allScripts();
  let open = null;
  let acting = '';   // action chosen for the open code: '' | 'retire' | 'split' | 'merge:<id>'

  function draw() {
    const s = store.getState();
    const codes = store.activeCodes(s).map((c) => ({ c, n: ops.usage(c.id, s) })).sort((a, b) => b.n - a.n);
    const gone = s.codebook.codes.filter((c) => c.status !== 'active');
    const filled = (c) => [c.definition, c.whenUse, c.whenNot, c.exampleSegmentId].filter(Boolean).length;

    if (!codes.length && !gone.length) {
      body.innerHTML = `<div class="empty-box"><p><strong>You haven’t made any codes yet.</strong> Start with <a href="#/step/1.1">1.1 First codes</a>. Everything you make there appears here.</p></div>`;
      return;
    }
    const isSplit = acting === 'split';
    body.innerHTML = `
      <div class="revise">
        <p class="rev-count">${codes.length} code${codes.length === 1 ? '' : 's'}, ${codes.filter(({ c }) => c.definition).length} with a definition. Open a code to work on it.</p>
        <ul class="rev-list">
          ${codes.map(({ c, n }) => {
            const isOpen = open === c.id;
            const segs = s.segments.filter((g) => g.codeIds.some((id) => store.resolveCode(id, s)?.id === c.id));
            const others = store.activeCodes(s).filter((x) => x.id !== c.id);
            return `
            <li class="rev${isOpen ? ' is-open' : ''}" data-code="${c.id}">
              <button class="rev-head" data-open="${c.id}" aria-expanded="${isOpen}">
                <span class="chip" style="--c:${c.color}">${esc(c.label)}</span>
                <span class="rev-n">${n} passage${n === 1 ? '' : 's'}</span>
                <span class="rev-fill" aria-label="${filled(c)} of 4 parts written">${[0, 1, 2, 3].map((k) => `<i class="${k < filled(c) ? 'on' : ''}"></i>`).join('')}</span>
                <span class="rev-def${c.definition ? '' : ' muted'}">${esc(c.definition || 'No definition yet')}</span>
              </button>
              ${isOpen ? `
              <div class="rev-body">
                <div class="grid-2">
                  <div class="field"><label for="r-label">Code</label><input id="r-label" class="input" data-f="label" value="${esc(c.label)}"></div>
                  <div class="field"><label for="r-kind">Kind <span class="muted">(optional)</span></label><select id="r-kind" class="input" data-f="type">${kindOptions(c.type)}</select><p class="hint" data-kindnote>${esc(KIND_NOTES[c.type] || '')}</p></div>
                </div>
                <div class="field"><label for="r-def">Definition</label><textarea id="r-def" class="input" data-f="definition" rows="2" placeholder="What this code means, in one sentence">${esc(c.definition || '')}</textarea></div>
                <div class="grid-2">
                  <div class="field"><label for="r-use">Use when</label><textarea id="r-use" class="input" data-f="whenUse" rows="2" placeholder="The passage is about…">${esc(c.whenUse || '')}</textarea></div>
                  <div class="field"><label for="r-not">Don’t use when</label><textarea id="r-not" class="input" data-f="whenNot" rows="2" placeholder="Use … instead if…">${esc(c.whenNot || '')}</textarea></div>
                </div>
                <fieldset class="field">
                  <legend>Example from your coding</legend>
                  ${segs.length ? `<ul class="ex-list">${segs.map((g) => `
                    <li><label class="choice"><input type="radio" name="ex-${c.id}" value="${g.id}" ${c.exampleSegmentId === g.id ? 'checked' : ''} data-example="${c.id}">
                      <span>“${esc(g.text.length > 200 ? g.text.slice(0, 200) + '…' : g.text)}” <span class="muted small">${esc(scripts[g.scriptId]?.participant || g.scriptId)}, para ${g.turn + 1}</span></span></label></li>`).join('')}</ul>`
                    : '<p class="muted small">You haven’t used this code yet. If you don’t need it, remove it.</p>'}
                </fieldset>
                ${isSplit ? `
                <fieldset class="field split">
                  <legend>Split ${esc(c.label)} into two</legend>
                  <label for="r-split">Name of the new code</label>
                  <input id="r-split" class="input" data-splitname autocomplete="off" placeholder="SHORT LABEL">
                  <p class="hint">Tick the passages that belong to the new code. The rest stay with ${esc(c.label)}.</p>
                  <ul class="ex-list">${segs.map((g) => `<li><label class="choice"><input type="checkbox" value="${g.id}" data-splitseg><span>“${esc(g.text)}”</span></label></li>`).join('')}</ul>
                  <p class="form-error" role="alert" hidden></p>
                </fieldset>` : ''}
                <div class="rev-actions">
                  <label class="sr-only" for="r-act">Change to this code</label>
                  <select id="r-act" class="input input-sm" data-act-sel>
                    <option value="">Merge, split or remove</option>
                    ${segs.length > 1 ? `<option value="split" ${isSplit ? 'selected' : ''}>Split into two codes</option>` : ''}
                    <option value="retire" ${acting === 'retire' ? 'selected' : ''}>Remove this code</option>
                    ${others.map((o) => `<option value="merge:${o.id}" ${acting === 'merge:' + o.id ? 'selected' : ''}>Merge into ${esc(o.label)}</option>`).join('')}
                  </select>
                  <label class="sr-only" for="r-why">Reason</label>
                  <input id="r-why" class="input input-sm" data-why placeholder="Reason (required)">
                  <button class="btn btn-sm" data-apply="${c.id}" disabled>Apply</button>
                </div>
              </div>` : ''}
            </li>`;
          }).join('')}
        </ul>

        ${gone.length ? `
        <section class="rev-gone">
          <h2>Removed and merged</h2>
          <ul>${gone.map((c) => `<li><span class="chip chip-muted" style="--c:${c.color}">${esc(c.label)}</span>
            <span class="small muted">${c.status === 'merged' ? `merged into ${esc(store.codeById(c.mergedInto, s)?.label || '?')}` : 'removed'}</span>
            <button class="btn btn-quiet btn-sm" data-restore="${c.id}">${icon('restore')} Restore</button></li>`).join('')}</ul>
        </section>` : ''}

        <form class="quick-add rev-add">
          <label for="rqa">Add a code</label>
          <div class="row"><input id="rqa" class="input" placeholder="For example, one you borrowed from your partner" autocomplete="off"><button class="btn">${icon('plus')} Add</button></div>
          <p class="form-error" role="alert" hidden></p>
        </form>

        <section class="rev-log">
          <h2>Change log</h2>
          ${logList(s)}
        </section>
      </div>`;
    $$('textarea', body).forEach(autosize);
  }
  draw();

  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.open) { open = open === b.dataset.open ? null : b.dataset.open; acting = ''; draw(); $(`[data-code="${b.dataset.open}"] .rev-head`, body)?.focus(); }
    if (b.dataset.restore) { ops.restoreCode(b.dataset.restore); draw(); }
    if (b.dataset.apply) {
      const row = b.closest('.rev');
      const act = $('[data-act-sel]', row).value, why = $('[data-why]', row).value.trim();
      if (!act || !why) return;
      if (act === 'split') {
        const err = $('.split .form-error', row);
        const label = $('[data-splitname]', row).value.trim();
        const picked = $$('[data-splitseg]:checked', row).map((x) => x.value);
        const msg = !label ? 'Name the new code.'
          : ops.findByLabel(label) ? `${label.toUpperCase()} is already in your codebook.`
          : !picked.length ? 'Tick at least one passage for the new code.'
          : picked.length === $$('[data-splitseg]', row).length ? 'Leave at least one passage with the original code.' : '';
        if (msg) { err.textContent = msg; err.hidden = false; return; }
        ops.splitCode(b.dataset.apply, label, picked, why);
      } else if (act === 'retire') ops.retireCode(b.dataset.apply, why);
      else ops.mergeCode(b.dataset.apply, act.split(':')[1], why);
      open = null; acting = '';
      draw();
    }
  });
  body.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!e.target.classList.contains('rev-add')) return;
    const v = $('#rqa', body).value.trim();
    if (!v) return;
    const err = $('.rev-add .form-error', body);
    if (ops.findByLabel(v)) { err.textContent = `${v.toUpperCase()} is already in your codebook.`; err.hidden = false; return; }
    open = ops.createCode({ label: v, reason: 'Added while building the codebook' });
    acting = '';
    draw();
    $(`[data-code="${open}"] #r-def`, body)?.focus();
  });
  const syncApply = (row) => { const btn = $('[data-apply]', row); btn.disabled = !($('[data-act-sel]', row).value && $('[data-why]', row).value.trim()); };
  body.addEventListener('input', (e) => {
    const row = e.target.closest('.rev');
    if (!row) return;
    if (e.target.matches('[data-why]')) return syncApply(row);
    const f = e.target.dataset.f;
    if (!f || f === 'label' || f === 'type' || f === 'definition') { if (e.target.tagName === 'TEXTAREA') autosize(e.target); return; }
    autosize(e.target);
    store.update((s) => { const c = store.codeById(row.dataset.code, s); c[f] = e.target.value; }, { silent: true });
  });
  // label / kind / definition are logged changes: commit on change (blur), not on every keystroke
  body.addEventListener('change', (e) => {
    let row = e.target.closest('.rev');
    if (!row) return;
    if (e.target.matches('[data-act-sel]')) {
      const why = $('[data-why]', row).value;
      if ((acting === 'split') !== (e.target.value === 'split')) {
        acting = e.target.value;
        draw();
        row = $(`[data-code="${open}"]`, body);
        $('[data-why]', row).value = why;
        (acting === 'split' ? $('[data-splitname]', row) : $('[data-act-sel]', row)).focus();
      } else acting = e.target.value;
      return syncApply(row);
    }
    if (e.target.dataset.example) { ops.editCode(e.target.dataset.example, { exampleSegmentId: e.target.value }); return; }
    const f = e.target.dataset.f;
    if (f === 'label') {
      const clash = ops.findByLabel(e.target.value);
      if (clash && clash.id !== row.dataset.code) { e.target.value = store.codeById(row.dataset.code).label; return; }
      ops.editCode(row.dataset.code, { label: e.target.value }); draw();
    }
    if (f === 'type') $('[data-kindnote]', row).textContent = KIND_NOTES[e.target.value] || '';
    if (f === 'type' || f === 'definition') ops.editCode(row.dataset.code, { [f]: e.target.value });
  });
}
