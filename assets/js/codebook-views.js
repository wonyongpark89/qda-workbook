import * as store from './store.js';
import { esc, $, $$, fmtTime } from './util.js';
import { icon } from './icons.js';
import { getContent, getScript } from './app.js';
import * as ops from './ops.js';
import { autosize } from './views.js';

const KIND_NOTES = {
  'Descriptive': 'Summarises the topic of a passage in a word or short phrase.',
  'In vivo': 'Uses the participant’s own words, in quotation marks.',
  'Process': 'An -ing word for action or change over time.',
  'Emotion': 'Feelings recalled or experienced by the participant.',
};

const kindOptions = (sel) => ops.KINDS.map((k) => `<option ${k === sel ? 'selected' : ''}>${k}</option>`).join('');

function logList(s) {
  if (!s.codebook.log.length) return '<p class="muted small">No changes yet. Every addition, edit, merge or retirement appears here with your reason.</p>';
  return `<ol class="log">${[...s.codebook.log].reverse().map((l) => `
    <li><span class="log-when">${fmtTime(l.at)}</span><span class="log-what">${esc(l.detail)}</span>${l.reason ? `<span class="log-why">${esc(l.reason)}</span>` : ''}</li>`).join('')}</ol>`;
}

// ===== 2.1 Meet the codebook ==================================================================

export function codebookView(body) {
  let editing = null;

  function draw() {
    const s = store.getState();
    const codes = store.activeCodes(s);
    body.innerHTML = `
      <p class="lede-sm">${esc(getContent().codebook.intro)}</p>
      <div class="table-scroll">
      <table class="table codebook">
        <thead><tr><th scope="col">Code</th><th scope="col">Kind</th><th scope="col">Definition</th><th scope="col" class="num">Uses</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
        <tbody>
          ${codes.map((c) => editing === c.id ? `
            <tr class="is-editing"><td colspan="5">
              <form class="code-form" data-edit="${c.id}">
                <div class="grid-3">
                  <div class="field"><label for="el">Code</label><input id="el" class="input" name="label" value="${esc(c.label)}" required></div>
                  <div class="field"><label for="ek">Kind</label><select id="ek" class="input" name="type">${kindOptions(c.type)}</select></div>
                  <div class="field"><label for="er">Why change it? <span class="muted">(optional)</span></label><input id="er" class="input" name="reason"></div>
                </div>
                <div class="field"><label for="ed">Definition</label><textarea id="ed" class="input" name="definition" rows="2">${esc(c.definition || '')}</textarea></div>
                <div class="row"><button class="btn btn-primary btn-sm">Save</button><button type="button" class="btn btn-quiet btn-sm" data-cancel>Cancel</button></div>
              </form>
            </td></tr>` : `
            <tr>
              <th scope="row"><span class="chip" style="--c:${c.color}">${esc(c.label)}</span>${c.origin === 'student' ? '<div class="small muted">Added by you</div>' : ''}</th>
              <td class="nowrap">${esc(c.type || '')}</td>
              <td>${esc(c.definition || '')}${!c.definition ? '<span class="muted">No definition yet</span>' : ''}</td>
              <td class="num">${ops.usage(c.id, s)}</td>
              <td class="nowrap"><button class="btn btn-quiet btn-sm" data-editc="${c.id}" aria-label="Edit ${esc(c.label)}">${icon('pencil')} Edit</button></td>
            </tr>`).join('')}
        </tbody>
      </table>
      </div>

      <div class="cb-lower">
        <form class="code-form add-form">
          <h2>Add a code</h2>
          <div class="grid-2">
            <div class="field"><label for="al">Code</label><input id="al" class="input" name="label" placeholder="SHORT LABEL" required autocomplete="off"></div>
            <div class="field"><label for="ak">Kind</label><select id="ak" class="input" name="type">${kindOptions('Descriptive')}</select></div>
          </div>
          <div class="field"><label for="ad">Definition</label><textarea id="ad" class="input" name="definition" rows="2" placeholder="What this code captures"></textarea></div>
          <div class="field"><label for="ar">Why add it?</label><input id="ar" class="input" name="reason" placeholder="e.g. Helen talks about this and nothing covers it"></div>
          <p class="form-error" role="alert" hidden></p>
          <button class="btn btn-primary">${icon('plus')} Add code</button>
        </form>
        <div class="kinds">
          <h2>Kinds of code in the starter list</h2>
          <dl>${Object.entries(KIND_NOTES).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
          <h2>Change log</h2>
          ${logList(s)}
        </div>
      </div>`;
    $$('textarea', body).forEach(autosize);
  }
  draw();

  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.editc) { editing = b.dataset.editc; draw(); $('#el', body)?.focus(); }
    if (b.hasAttribute('data-cancel')) { editing = null; draw(); }
  });
  body.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const data = Object.fromEntries(new FormData(f));
    if (f.dataset.edit) {
      const clash = ops.findByLabel(data.label);
      if (clash && clash.id !== f.dataset.edit) { f.label.setCustomValidity('Another code already has this name.'); f.reportValidity(); f.label.setCustomValidity(''); return; }
      ops.editCode(f.dataset.edit, data, data.reason);
      editing = null;
      draw();
      return;
    }
    const err = $('.form-error', f);
    if (!data.label.trim()) { err.textContent = 'Give the code a short name.'; err.hidden = false; f.label.focus(); return; }
    if (ops.findByLabel(data.label)) { err.textContent = `${data.label.toUpperCase()} is already in your codebook.`; err.hidden = false; return; }
    ops.createCode(data);
    draw();
    $('#al', body)?.focus();
  });
}

// ===== 2.4 Revise the codebook ==================================================================

export async function reviseView(body) {
  const scripts = Object.fromEntries(await Promise.all(['A', 'B'].map(async (id) => [id, await getScript(id)])));
  let open = null;

  function draw() {
    const s = store.getState();
    const codes = store.activeCodes(s).map((c) => ({ c, n: ops.usage(c.id, s) })).sort((a, b) => b.n - a.n);
    const gone = s.codebook.codes.filter((c) => c.status !== 'active');
    const filled = (c) => [c.definition, c.whenUse, c.whenNot, c.exampleSegmentId].filter(Boolean).length;

    body.innerHTML = `
      <div class="revise">
        <ul class="rev-list">
          ${codes.map(({ c, n }) => {
            const isOpen = open === c.id;
            const segs = s.segments.filter((g) => g.codeIds.some((id) => store.resolveCode(id, s)?.id === c.id));
            const others = store.activeCodes(s).filter((x) => x.id !== c.id);
            return `
            <li class="rev${isOpen ? ' is-open' : ''}" data-code="${c.id}">
              <button class="rev-head" data-open="${c.id}" aria-expanded="${isOpen}">
                <span class="chip" style="--c:${c.color}">${esc(c.label)}</span>
                <span class="rev-n">${n} use${n === 1 ? '' : 's'}</span>
                <span class="rev-fill" aria-label="${filled(c)} of 4 parts written">${[0, 1, 2, 3].map((k) => `<i class="${k < filled(c) ? 'on' : ''}"></i>`).join('')}</span>
                <span class="rev-def">${esc(c.definition || '')}</span>
              </button>
              ${isOpen ? `
              <div class="rev-body">
                <div class="grid-2">
                  <div class="field"><label for="r-label">Code</label><input id="r-label" class="input" data-f="label" value="${esc(c.label)}"></div>
                  <div class="field"><label for="r-kind">Kind</label><select id="r-kind" class="input" data-f="type">${kindOptions(c.type)}</select></div>
                </div>
                <div class="field"><label for="r-def">Definition</label><textarea id="r-def" class="input" data-f="definition" rows="2">${esc(c.definition || '')}</textarea></div>
                <div class="grid-2">
                  <div class="field"><label for="r-use">Use when</label><textarea id="r-use" class="input" data-f="whenUse" rows="2" placeholder="The passage is about…">${esc(c.whenUse || '')}</textarea></div>
                  <div class="field"><label for="r-not">Don’t use when</label><textarea id="r-not" class="input" data-f="whenNot" rows="2" placeholder="Use … instead if…">${esc(c.whenNot || '')}</textarea></div>
                </div>
                <fieldset class="field">
                  <legend>Example from your coding</legend>
                  ${segs.length ? `<ul class="ex-list">${segs.map((g) => `
                    <li><label class="choice"><input type="radio" name="ex-${c.id}" value="${g.id}" ${c.exampleSegmentId === g.id ? 'checked' : ''} data-example="${c.id}">
                      <span>“${esc(g.text.length > 200 ? g.text.slice(0, 200) + '…' : g.text)}” <span class="muted small">${esc(scripts[g.scriptId]?.participant || g.scriptId)}, para ${g.turn + 1}</span></span></label></li>`).join('')}</ul>`
                    : '<p class="muted small">You haven’t used this code yet. If you don’t need it, consider retiring it.</p>'}
                </fieldset>
                <div class="rev-actions">
                  <label class="sr-only" for="r-act">Change to this code</label>
                  <select id="r-act" class="input input-sm" data-act-sel>
                    <option value="">Merge or retire…</option>
                    <option value="retire">Retire this code</option>
                    ${others.map((o) => `<option value="merge:${o.id}">Merge into ${esc(o.label)}</option>`).join('')}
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
          <h2>Retired and merged</h2>
          <ul>${gone.map((c) => `<li><span class="chip chip-muted" style="--c:${c.color}">${esc(c.label)}</span>
            <span class="small muted">${c.status === 'merged' ? `merged into ${esc(store.codeById(c.mergedInto, s)?.label || '?')}` : 'retired'}</span>
            <button class="btn btn-quiet btn-sm" data-restore="${c.id}">${icon('restore')} Restore</button></li>`).join('')}</ul>
        </section>` : ''}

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
    if (b.dataset.open) { open = open === b.dataset.open ? null : b.dataset.open; draw(); $(`[data-code="${b.dataset.open}"] .rev-head`, body)?.focus(); }
    if (b.dataset.restore) { ops.restoreCode(b.dataset.restore); draw(); }
    if (b.dataset.apply) {
      const row = b.closest('.rev');
      const act = $('[data-act-sel]', row).value, why = $('[data-why]', row).value.trim();
      if (!act || !why) return;
      if (act === 'retire') ops.retireCode(b.dataset.apply, why);
      else ops.mergeCode(b.dataset.apply, act.split(':')[1], why);
      open = null;
      draw();
    }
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
    const row = e.target.closest('.rev');
    if (!row) return;
    if (e.target.matches('[data-act-sel]')) return syncApply(row);
    if (e.target.dataset.example) { ops.editCode(e.target.dataset.example, { exampleSegmentId: e.target.value }); return; }
    const f = e.target.dataset.f;
    if (f === 'label') {
      const clash = ops.findByLabel(e.target.value);
      if (clash && clash.id !== row.dataset.code) { e.target.value = store.codeById(row.dataset.code).label; return; }
      ops.editCode(row.dataset.code, { label: e.target.value }); draw();
    }
    if (f === 'type' || f === 'definition') ops.editCode(row.dataset.code, { [f]: e.target.value });
  });
}
