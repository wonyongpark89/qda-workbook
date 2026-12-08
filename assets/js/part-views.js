// Session 2: themes, comparing the two students, claims, and checking a claim.
import * as store from './store.js';
import { esc, $, $$ } from './util.js';
import { icon } from './icons.js';
import { getContent } from './app.js';
import { allScripts, participants, patternSupport, patternCodes, segsForCodes, SCRIPT_IDS } from './analysis.js';

const chip = (c, extra = '') => `<span class="chip chip-sm" style="--c:${c.color}" ${extra}>${esc(c.label)}</span>`;
const S = () => store.getState();
const autosize = (el) => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; };
const sizeAll = (root) => $$('textarea', root).forEach(autosize);
const trunc = (t, n = 140) => (t.length > n ? t.slice(0, n) + '…' : t);
const emptyBox = (html) => `<div class="empty-box">${html}</div>`;

// ===== 2.1 Themes =========================================================

const newPattern = () => ({ id: store.uid('pat'), name: '', kind: 'theme', description: '', codeIds: [] });

function patterns(body) {
  if (!S().patterns.length) store.update((s) => { s.patterns.push(newPattern()); }, { silent: true });

  function draw() {
    const s = S();
    const active = store.activeCodes(s);
    const groups = [{ name: 'Your codes', codes: active }];

    body.innerHTML = `
      <ol class="pat-list">
        ${s.patterns.map((p, n) => {
          const sup = patternSupport(s, p);
          const people = Object.values(sup).filter((x) => x.length).length;
          const pc = new Set(patternCodes(s, p));
          return `
          <li class="pat" data-pat="${p.id}">
            <div class="pat-top">
              <span class="pat-n">${n + 1}</span>
              <div class="field grow"><label for="pn-${p.id}">Theme name</label><input id="pn-${p.id}" class="input pat-name" data-pf="name" value="${esc(p.name)}" placeholder="e.g. THE SEMINAR MOVES FASTER THAN I CAN PREPARE"></div>
              <button class="btn-icon pat-del" data-delpat="${p.id}" aria-label="Delete theme">${icon('trash')}</button>
            </div>
            <div class="field"><label for="pd-${p.id}">What is this theme about?</label><textarea id="pd-${p.id}" class="input" rows="2" data-pf="description" placeholder="One sentence">${esc(p.description)}</textarea></div>
            <fieldset class="field"><legend>Codes that belong to it <span class="muted">(${pc.size} chosen · found in ${people} of ${SCRIPT_IDS.length} transcripts)</span></legend>
              ${groups.map((g) => `<div class="pick-group">
                <div class="pick-chips">${g.codes.map((c) => `<button type="button" class="pick${pc.has(c.id) ? ' is-on' : ''}" style="--c:${c.color}" data-toggle="${c.id}" aria-pressed="${pc.has(c.id)}">${pc.has(c.id) ? icon('check') : ''}${esc(c.label)}</button>`).join('')}</div></div>`).join('')}
            </fieldset>
          </li>`;
        }).join('')}
      </ol>
      <button class="btn" data-addpat>${icon('plus')} Add a theme</button>`;
    sizeAll(body);
  }
  draw();

  const pid = (el) => el.closest('[data-pat]')?.dataset.pat;
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-addpat')) { store.update((s) => { s.patterns.push(newPattern()); }); draw(); $$('.pat-name', body).at(-1)?.focus(); }
    if (b.dataset.delpat) {
      store.update((s) => { const p = s.patterns.find((x) => x.id === b.dataset.delpat); s.patterns = s.patterns.filter((x) => x !== p); if (p.name) store.logChange(s, 'pattern', p.id, `Removed theme ${p.name}`, ''); s.assertions.forEach((a) => { a.patternIds = a.patternIds.filter((x) => x !== p.id); }); });
      draw();
    }
    if (b.dataset.toggle) {
      const id = pid(b);
      store.update((s) => {
        const p = s.patterns.find((x) => x.id === id);
        const cur = new Set(patternCodes(s, p));
        if (cur.has(b.dataset.toggle)) cur.delete(b.dataset.toggle); else cur.add(b.dataset.toggle);
        p.codeIds = [...cur];
      });
      draw();
      $(`[data-pat="${id}"] [data-toggle="${b.dataset.toggle}"]`, body)?.focus();
    }
  });
  body.addEventListener('input', (e) => {
    const f = e.target.dataset.pf;
    if (!f) return;
    if (e.target.tagName === 'TEXTAREA') autosize(e.target);
    if (f === 'description') store.update((s) => { s.patterns.find((x) => x.id === pid(e.target)).description = e.target.value; }, { silent: true });
  });
  body.addEventListener('change', (e) => {
    const f = e.target.dataset.pf;
    if (f === 'name') {
      const v = e.target.value.trim().toUpperCase();
      e.target.value = v;
      store.update((s) => { const p = s.patterns.find((x) => x.id === pid(e.target)); if (p.name !== v) { store.logChange(s, 'pattern', p.id, p.name ? `Theme ${p.name} renamed to ${v}` : `Named theme ${v}`, ''); p.name = v; } });
    }
  });
}

// ===== 2.3 Claims =============================================================

const newAssertion = () => ({ id: store.uid('as'), text: '', kind: 'Claim', patternIds: [], evidenceIds: [], test: { tactics: [], decision: '', reason: '', revised: '' } });

async function assertions(body) {
  const scripts = await allScripts();
  if (!S().assertions.length) store.update((s) => { s.assertions.push(newAssertion()); }, { silent: true });
  let picking = null;
  let q = '';

  const segLabel = (g) => `${esc(scripts[g.scriptId]?.participant || g.scriptId)}, para ${g.turn + 1}`;

  function draw() {
    const s = S();
    body.innerHTML = `
      <ol class="as-list">
        ${s.assertions.map((a, n) => {
          const ev = a.evidenceIds.map((id) => s.segments.find((g) => g.id === id)).filter(Boolean);
          const people = new Set(ev.map((g) => g.scriptId)).size;
          return `
          <li class="as" data-as="${a.id}">
            <div class="as-top">
              <span class="pat-n">${n + 1}</span>
              <div class="field grow">
                <label for="at-${a.id}">Claim</label>
                <textarea id="at-${a.id}" class="input as-text" rows="2" data-af="text" placeholder="e.g. Both students stay quiet because the discussion moves faster than they can prepare in English.">${esc(a.text)}</textarea>
              </div>
              <button class="btn-icon pat-del" data-delas="${a.id}" aria-label="Delete">${icon('trash')}</button>
            </div>
            ${s.patterns.filter((p) => p.name).length ? `<div class="as-pats"><span class="small muted">Draws on</span> ${s.patterns.filter((p) => p.name).map((p) => `<button type="button" class="pick pick-plain${a.patternIds.includes(p.id) ? ' is-on' : ''}" data-pat="${p.id}" aria-pressed="${a.patternIds.includes(p.id)}">${a.patternIds.includes(p.id) ? icon('check') : ''}${esc(p.name)}</button>`).join('')}</div>` : ''}
            <div class="as-ev">
              <div class="as-ev-head"><h3>Evidence <span class="muted small">${ev.length} passage${ev.length === 1 ? '' : 's'} from ${people} of ${SCRIPT_IDS.length} students</span></h3>
                <button class="btn btn-sm" data-pick="${a.id}" aria-expanded="${picking === a.id}">${picking === a.id ? 'Done' : `${icon('link')} Add evidence`}</button></div>
              ${ev.length ? `<ul class="ev-list">${ev.map((g) => `<li><span class="ev-q">“${esc(trunc(g.text, 220))}”</span> <span class="muted small">${segLabel(g)}</span> <button class="btn-icon" data-unev="${g.id}" aria-label="Remove evidence">${icon('x')}</button></li>`).join('')}</ul>` : '<p class="muted small">No evidence attached yet.</p>'}
              ${picking === a.id ? `
                <div class="ev-picker">
                  <label class="sr-only" for="evq">Search segments</label>
                  <input id="evq" class="input input-sm" placeholder="Search text, code or student" value="${esc(q)}">
                  <ul class="seg-picks">${s.segments.filter((g) => {
                    if (!q) return true;
                    const t = q.toLowerCase();
                    return g.text.toLowerCase().includes(t) || (scripts[g.scriptId]?.participant || '').toLowerCase().includes(t)
                      || g.codeIds.some((id) => (store.resolveCode(id, s)?.label || '').toLowerCase().includes(t));
                  }).sort((x, y) => x.scriptId.localeCompare(y.scriptId) || x.turn - y.turn).map((g) => `
                    <li class="seg-pick"><label><input type="checkbox" data-ev="${g.id}" ${a.evidenceIds.includes(g.id) ? 'checked' : ''}>
                      <span class="seg-pick-body"><span class="seg-quote">“${esc(trunc(g.text))}”</span>
                      <span class="seg-meta">${segLabel(g)} ${g.codeIds.map((id) => store.resolveCode(id, s)).filter(Boolean).map((c) => chip(c)).join('')}</span></span></label></li>`).join('') || '<li class="muted small">No segments match.</li>'}</ul>
                </div>` : ''}
            </div>
          </li>`;
        }).join('')}
      </ol>
      <button class="btn" data-addas>${icon('plus')} Add a claim</button>`;
    sizeAll(body);
  }
  draw();

  const aid = (el) => el.closest('[data-as]')?.dataset.as;
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const id = aid(b);
    if (b.hasAttribute('data-addas')) { store.update((s) => { s.assertions.push(newAssertion()); }); draw(); $$('.as-text', body).at(-1)?.focus(); return; }
    if (b.dataset.delas) { store.update((s) => { s.assertions = s.assertions.filter((x) => x.id !== b.dataset.delas); }); draw(); return; }
    if (b.dataset.pick) { picking = picking === b.dataset.pick ? null : b.dataset.pick; q = ''; draw(); $('#evq', body)?.focus(); return; }
    if (b.dataset.unev) { store.update((s) => { const a = s.assertions.find((x) => x.id === id); a.evidenceIds = a.evidenceIds.filter((x) => x !== b.dataset.unev); }); draw(); return; }
    if (b.dataset.pat) { store.update((s) => { const a = s.assertions.find((x) => x.id === id); const k = a.patternIds.indexOf(b.dataset.pat); k < 0 ? a.patternIds.push(b.dataset.pat) : a.patternIds.splice(k, 1); }); draw(); }
  });
  body.addEventListener('input', (e) => {
    if (e.target.tagName === 'TEXTAREA') autosize(e.target);
    if (e.target.dataset.af === 'text') store.update((s) => { s.assertions.find((x) => x.id === aid(e.target)).text = e.target.value; }, { silent: true });
    if (e.target.id === 'evq') {
      q = e.target.value;
      const pos = e.target.selectionStart;
      draw();
      const el = $('#evq', body); el.focus(); el.setSelectionRange(pos, pos);
    }
  });
  body.addEventListener('change', (e) => {
    if (e.target.dataset.ev) {
      store.update((s) => { const a = s.assertions.find((x) => x.id === aid(e.target)); const k = a.evidenceIds.indexOf(e.target.dataset.ev); if (e.target.checked && k < 0) a.evidenceIds.push(e.target.dataset.ev); if (!e.target.checked && k >= 0) a.evidenceIds.splice(k, 1); }, { silent: true });
      const scrollY = $('.seg-picks', body)?.scrollTop;
      draw();
      const sp = $('.seg-picks', body); if (sp) sp.scrollTop = scrollY;
    }
  });
}

// ===== 2.2 Compare the two students ========================================================

async function matrix(body) {
  const scripts = await allScripts();
  let mode = 'counts';

  function draw() {
    const s = S();
    const pats = s.patterns.filter((p) => p.name);
    if (!pats.length) { body.innerHTML = emptyBox(`<p><strong>This table is built from your themes.</strong> Name at least one in <a href="#/step/2.1">2.1 Group codes into themes</a>.</p>`); return; }
    const people = participants();
    const cells = people.map((p) => pats.map((pt) => segsForCodes(s, patternCodes(s, pt), p.script)));
    const max = Math.max(1, ...cells.flat().map((c) => c.length));
    const cell = (segs) => mode === 'counts'
      ? `<td class="mx-count" style="--t:${segs.length / max}"><span>${segs.length || '·'}</span></td>`
      : `<td class="mx-quote">${segs.length ? segs.slice(0, 2).map((g) => `<p>“${esc(trunc(g.text, 90))}” <span class="muted">${g.turn + 1}</span></p>`).join('') + (segs.length > 2 ? `<p class="muted small">+${segs.length - 2} more</p>` : '') : '<span class="muted">·</span>'}</td>`;

    body.innerHTML = `
      <div class="mx-controls">
        <div class="seg-toggle" role="group" aria-label="Cell contents">Cells:
          <button class="btn btn-sm${mode === 'counts' ? ' is-on' : ''}" data-mode="counts" aria-pressed="${mode === 'counts'}">Counts</button><button class="btn btn-sm${mode === 'quotes' ? ' is-on' : ''}" data-mode="quotes" aria-pressed="${mode === 'quotes'}">Quotes</button>
        </div>
      </div>
      <div class="table-scroll">
      <table class="table mx">
        <thead><tr><th scope="col">Student</th>${pats.map((p) => `<th scope="col">${esc(p.name)}</th>`).join('')}</tr></thead>
        <tbody>
          ${people.map((p, i) => `<tr><th scope="row"><span class="script-tag sm">${p.script}</span> ${esc(p.name)}<div class="small muted">${esc(p.time)}</div></th>${cells[i].map(cell).join('')}</tr>`).join('')}
        </tbody>
      </table>
      </div>
      <p class="small muted">Built from your own coding: each cell holds that student’s passages that carry any of the theme’s codes.</p>
      <section class="note-block">
        <h2><label for="mxnote">One thing the table shows that you couldn’t see one transcript at a time</label></h2>
        <textarea id="mxnote" class="input" rows="3">${esc(s.notes.matrix || '')}</textarea>
      </section>`;
    sizeAll(body);
  }
  draw();
  body.addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) { mode = b.dataset.mode; draw(); } });
  body.addEventListener('input', (e) => { if (e.target.id === 'mxnote') { autosize(e.target); store.update((s) => { s.notes.matrix = e.target.value; }, { silent: true }); } });
}

// ===== 2.4 Check your claim =====================================================

function testing(body) {
  if (!S().assertions.some((a) => a.text.trim())) {
    body.innerHTML = emptyBox(`<p><strong>Write a claim first.</strong> Write at least one in <a href="#/step/2.3">2.3 Write a claim</a>, then come back to check it.</p>`);
    return;
  }
  const T = getContent().tactics.testing;

  function draw() {
    const s = S();
    body.innerHTML = `
      <ol class="tactic-list checks">
        ${T.map((x, i) => `<li class="tactic"><div class="tactic-head"><span class="tactic-n">${i + 1}</span><span><strong>${esc(x.title)}</strong><span class="tactic-desc">${esc(x.desc)}</span></span></div></li>`).join('')}
      </ol>
      <ol class="test-list">
        ${s.assertions.filter((a) => a.text.trim()).map((a, n) => {
          const t = a.test || {};
          return `
          <li class="test" data-as="${a.id}">
            <p class="test-claim"><span class="pat-n">${n + 1}</span> ${esc(a.text)}</p>
            <fieldset class="field"><legend>Checks you used</legend>
              <div class="pick-chips">${T.map((x) => `<button type="button" class="pick pick-plain${(t.tactics || []).includes(x.id) ? ' is-on' : ''}" data-tt="${x.id}" aria-pressed="${(t.tactics || []).includes(x.id)}">${(t.tactics || []).includes(x.id) ? icon('check') : ''}${esc(x.title)}</button>`).join('')}</div>
            </fieldset>
            <fieldset class="field decision"><legend>Decision</legend>
              ${['Kept', 'Revised', 'Dropped'].map((d) => `<label class="dec dec-${d.toLowerCase()}"><input type="radio" name="dec-${a.id}" value="${d}" ${t.decision === d ? 'checked' : ''} data-dec>${{ Kept: 'Keep it', Revised: 'Change it', Dropped: 'Drop it' }[d]}</label>`).join('')}
            </fieldset>
            <div class="field"><label for="tr-${a.id}">Reason</label><textarea id="tr-${a.id}" class="input" rows="2" data-tf="reason" placeholder="What did you find in the transcripts that led you here?">${esc(t.reason || '')}</textarea></div>
            ${t.decision === 'Revised' ? `<div class="field"><label for="tv-${a.id}">New version of the claim</label><textarea id="tv-${a.id}" class="input" rows="2" data-tf="revised">${esc(t.revised || a.text)}</textarea></div>` : ''}
          </li>`;
        }).join('')}
      </ol>`;
    sizeAll(body);
  }

  draw();
  const aid = (el) => el.closest('[data-as]')?.dataset.as;
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tt]');
    if (!b) return;
    store.update((s) => { const a = s.assertions.find((x) => x.id === aid(b)); a.test ||= {}; a.test.tactics ||= []; const k = a.test.tactics.indexOf(b.dataset.tt); k < 0 ? a.test.tactics.push(b.dataset.tt) : a.test.tactics.splice(k, 1); });
    draw();
  });
  body.addEventListener('change', (e) => {
    if (!e.target.hasAttribute('data-dec')) return;
    store.update((s) => {
      const a = s.assertions.find((x) => x.id === aid(e.target));
      a.test ||= {};
      a.test.decision = e.target.value;
      if (e.target.value === 'Revised' && !a.test.revised) a.test.revised = a.text;
      store.logChange(s, 'assertion', a.id, `Claim ${{ Kept: 'kept', Revised: 'changed', Dropped: 'dropped' }[e.target.value]} after checking: “${trunc(a.text, 80)}”`, a.test.reason || '');
    });
    draw();
  });
  body.addEventListener('input', (e) => {
    const f = e.target.dataset.tf;
    if (!f) return;
    autosize(e.target);
    store.update((s) => { const a = s.assertions.find((x) => x.id === aid(e.target)); a.test ||= {}; a.test[f] = e.target.value; }, { silent: true });
  });
}

export const partViews = { patterns, matrix, assertions, testing };
