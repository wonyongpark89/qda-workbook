// Parts 3 to 5: categories, pattern codes, pattern map, assertions, matrix,
// tactics, testing with Script E, quality, summary and audit trail.
import * as store from './store.js';
import { esc, $, $$, words, fmtTime } from './util.js';
import { icon } from './icons.js';
import { getContent } from './app.js';
import { coding } from './coding-views.js';
import { allScripts, participants, patternSupport, patternCodes, kindsOfPattern, segsForCodes, isScriptCoded, SCRIPT_IDS } from './analysis.js';
import { auditHTML } from './portfolio.js';

const chip = (c, extra = '') => `<span class="chip chip-sm" style="--c:${c.color}" ${extra}>${esc(c.label)}</span>`;
const S = () => store.getState();
const autosize = (el) => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; };
const sizeAll = (root) => $$('textarea', root).forEach(autosize);
const trunc = (t, n = 140) => (t.length > n ? t.slice(0, n) + '…' : t);
const emptyBox = (html) => `<div class="empty-box">${html}</div>`;

// ===== 3.4 Categories =============================================================

function categories(body) {
  let dragId = null;

  function draw() {
    const s = S();
    const active = store.activeCodes(s);
    const activeIds = new Set(active.map((c) => c.id));
    s.categories.forEach((k) => { k.codeIds = k.codeIds.filter((id) => activeIds.has(id)); });
    const placed = new Set(s.categories.flatMap((k) => k.codeIds));
    const tray = active.filter((c) => !placed.has(c.id));
    const opts = (cid, cur) => `<select class="input input-sm move" data-move="${cid}" aria-label="Move code">
        <option value="">Move to…</option>
        ${cur ? '<option value="__tray">Unsorted</option>' : ''}
        ${s.categories.filter((k) => k.id !== cur).map((k) => `<option value="${k.id}">${esc(k.name || 'Untitled category')}</option>`).join('')}
      </select>`;
    const codeTile = (c, cur) => `
      <li class="tile" draggable="true" data-code="${c.id}">
        <span class="swatch" style="background:${c.color}"></span>
        <span class="tile-label">${esc(c.label)}</span>
        <span class="tile-n">${segsForCodes(s, [c.id]).length}</span>
        ${opts(c.id, cur)}
      </li>`;

    body.innerHTML = `
      <div class="board">
        <section class="tray drop" data-drop="__tray" aria-label="Unsorted codes">
          <h2>Unsorted <span class="muted">${tray.length}</span></h2>
          <ul class="tiles">${tray.map((c) => codeTile(c, null)).join('') || '<li class="muted small">All codes are in a category.</li>'}</ul>
          <label class="small" for="strays">Codes left here, and why</label>
          <textarea id="strays" class="input input-sm" rows="2" placeholder="e.g. FORMAT cuts across every category">${esc(s.straysNote || '')}</textarea>
        </section>
        <div class="cats">
          ${s.categories.map((k) => `
            <section class="cat drop" data-drop="${k.id}">
              <div class="cat-head">
                <label class="sr-only" for="cn-${k.id}">Category name</label>
                <input id="cn-${k.id}" class="input cat-name" data-catname="${k.id}" value="${esc(k.name)}" placeholder="Name this category">
                <button class="btn-icon" data-delcat="${k.id}" aria-label="Delete category">${icon('trash')}</button>
              </div>
              <ul class="tiles">${k.codeIds.map((id) => store.codeById(id, s)).filter(Boolean).map((c) => codeTile(c, k.id)).join('') || '<li class="drop-hint">Drag codes here</li>'}</ul>
              <label class="sr-only" for="cno-${k.id}">What these codes share</label>
              <textarea id="cno-${k.id}" class="input input-sm" rows="1" data-catnote="${k.id}" placeholder="What these codes have in common">${esc(k.note || '')}</textarea>
            </section>`).join('')}
          <button class="cat cat-add" data-addcat>${icon('plus')} Add a category</button>
        </div>
      </div>`;
    sizeAll(body);
  }

  const move = (codeId, to) => {
    store.update((s) => {
      s.categories.forEach((k) => { k.codeIds = k.codeIds.filter((x) => x !== codeId); });
      if (to && to !== '__tray') s.categories.find((k) => k.id === to)?.codeIds.push(codeId);
    });
    draw();
  };

  draw();
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-addcat')) {
      const id = store.uid('cat');
      store.update((s) => { s.categories.push({ id, name: '', codeIds: [], note: '' }); store.logChange(s, 'category', id, 'Added a category', ''); });
      draw();
      $(`[data-catname="${id}"]`, body)?.focus();
    }
    if (b.dataset.delcat) {
      store.update((s) => {
        const k = s.categories.find((x) => x.id === b.dataset.delcat);
        s.categories = s.categories.filter((x) => x !== k);
        store.logChange(s, 'category', k.id, `Removed category ${k.name || '(untitled)'}`, '');
      });
      draw();
    }
  });
  body.addEventListener('change', (e) => {
    if (e.target.dataset.move !== undefined && e.target.value) move(e.target.dataset.move, e.target.value);
    if (e.target.dataset.catname) {
      const id = e.target.dataset.catname, v = e.target.value.trim();
      store.update((s) => { const k = s.categories.find((x) => x.id === id); if (k && k.name !== v) { store.logChange(s, 'category', id, `Category named ${v || '(untitled)'}`, ''); k.name = v; } });
    }
  });
  body.addEventListener('input', (e) => {
    if (e.target.tagName === 'TEXTAREA') autosize(e.target);
    if (e.target.id === 'strays') store.update((s) => { s.straysNote = e.target.value; }, { silent: true });
    if (e.target.dataset.catnote) store.update((s) => { const k = s.categories.find((x) => x.id === e.target.dataset.catnote); if (k) k.note = e.target.value; }, { silent: true });
  });
  body.addEventListener('dragstart', (e) => {
    const t = e.target.closest('[data-code]');
    if (!t) return;
    dragId = t.dataset.code;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
    t.classList.add('is-dragging');
  });
  body.addEventListener('dragend', () => { dragId = null; $$('.is-over', body).forEach((x) => x.classList.remove('is-over')); });
  body.addEventListener('dragover', (e) => {
    const d = e.target.closest('[data-drop]');
    if (!d || !dragId) return;
    e.preventDefault();
    $$('.is-over', body).forEach((x) => x !== d && x.classList.remove('is-over'));
    d.classList.add('is-over');
  });
  body.addEventListener('drop', (e) => {
    const d = e.target.closest('[data-drop]');
    if (!d || !dragId) return;
    e.preventDefault();
    move(dragId, d.dataset.drop);
  });
}

// ===== 3.5 Pattern codes =========================================================

const newPattern = () => ({ id: store.uid('pat'), name: '', kind: 'theme', description: '', codeIds: [] });

function patterns(body) {
  if (!S().patterns.length) store.update((s) => { s.patterns.push(newPattern()); }, { silent: true });

  function draw() {
    const s = S();
    const active = store.activeCodes(s);
    const groups = s.categories.filter((k) => k.codeIds.length).map((k) => ({ name: k.name || 'Untitled category', codes: k.codeIds.map((id) => store.codeById(id, s)).filter((c) => c && c.status === 'active') }));
    const grouped = new Set(groups.flatMap((g) => g.codes.map((c) => c.id)));
    const rest = active.filter((c) => !grouped.has(c.id));
    if (rest.length) groups.push({ name: groups.length ? 'Not in a category' : 'Your codes', codes: rest });

    body.innerHTML = `
      <div class="pat-guide">
        <p class="small muted">Four kinds of pattern code (Miles et al.): <strong>category or theme</strong>, <strong>cause or explanation</strong>, <strong>relationship among people</strong>, <strong>theoretical construct</strong>.</p>
      </div>
      <ol class="pat-list">
        ${s.patterns.map((p, n) => {
          const sup = patternSupport(s, p, ['A', 'B', 'C', 'D']);
          const teachers = Object.values(sup).filter((x) => x.length).length;
          const pc = new Set(patternCodes(s, p));
          return `
          <li class="pat" data-pat="${p.id}">
            <div class="pat-top">
              <span class="pat-n">P${n + 1}</span>
              <div class="field grow"><label for="pn-${p.id}">Pattern code</label><input id="pn-${p.id}" class="input pat-name" data-pf="name" value="${esc(p.name)}" placeholder="e.g. FEEDBACK AS PERFORMANCE FOR OTHERS"></div>
              <div class="field"><label for="pk-${p.id}">Kind</label><select id="pk-${p.id}" class="input" data-pf="kind">${kindsOfPattern.map((k) => `<option value="${k.id}" ${p.kind === k.id ? 'selected' : ''}>${k.label}</option>`).join('')}</select></div>
              <button class="btn-icon pat-del" data-delpat="${p.id}" aria-label="Delete pattern code">${icon('trash')}</button>
            </div>
            <div class="field"><label for="pd-${p.id}">What does it claim?</label><textarea id="pd-${p.id}" class="input" rows="2" data-pf="description" placeholder="One or two sentences">${esc(p.description)}</textarea></div>
            <fieldset class="field"><legend>Codes that belong to it <span class="muted">(${pc.size} selected · support in ${teachers} of 4 teachers)</span></legend>
              ${groups.map((g) => `<div class="pick-group"><span class="pick-group-name small muted">${esc(g.name)}</span>
                <div class="pick-chips">${g.codes.map((c) => `<button type="button" class="pick${pc.has(c.id) ? ' is-on' : ''}" style="--c:${c.color}" data-toggle="${c.id}" aria-pressed="${pc.has(c.id)}">${pc.has(c.id) ? icon('check') : ''}${esc(c.label)}</button>`).join('')}</div></div>`).join('')}
            </fieldset>
          </li>`;
        }).join('')}
      </ol>
      <button class="btn" data-addpat>${icon('plus')} Add a pattern code</button>`;
    sizeAll(body);
  }
  draw();

  const pid = (el) => el.closest('[data-pat]')?.dataset.pat;
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-addpat')) { store.update((s) => { s.patterns.push(newPattern()); }); draw(); $$('.pat-name', body).at(-1)?.focus(); }
    if (b.dataset.delpat) {
      store.update((s) => { const p = s.patterns.find((x) => x.id === b.dataset.delpat); s.patterns = s.patterns.filter((x) => x !== p); if (p.name) store.logChange(s, 'pattern', p.id, `Removed pattern code ${p.name}`, ''); s.assertions.forEach((a) => { a.patternIds = a.patternIds.filter((x) => x !== p.id); }); });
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
      store.update((s) => { const p = s.patterns.find((x) => x.id === pid(e.target)); if (p.name !== v) { store.logChange(s, 'pattern', p.id, p.name ? `Pattern code ${p.name} renamed to ${v}` : `Drafted pattern code ${v}`, ''); p.name = v; } });
    }
    if (f === 'kind') store.update((s) => { s.patterns.find((x) => x.id === pid(e.target)).kind = e.target.value; });
  });
}

// ===== 4.1 Pattern map ============================================================

async function patternmap(body) {
  const scripts = await allScripts();
  const ids = () => SCRIPT_IDS.filter((sid) => sid !== 'E' || isScriptCoded(S(), 'E'));
  let open = null;

  function draw() {
    const s = S();
    const pats = s.patterns.filter((p) => p.name || p.codeIds.length);
    if (!pats.length) { body.innerHTML = emptyBox(`<p><strong>No pattern codes yet.</strong> Draft two or three in <a href="#/step/3.5">3.5 Draft pattern codes</a> first.</p>`); return; }
    const sid = ids();
    const sup = pats.map((p) => patternSupport(s, p, sid));
    const max = Math.max(1, ...sup.flatMap((x) => Object.values(x).map((a) => a.length)));
    body.innerHTML = `
      <div class="table-scroll">
      <table class="table pmap">
        <thead><tr><th scope="col">Pattern code</th>${sid.map((x) => `<th scope="col" class="pm-col">${esc(scripts[x].participant)}<span class="muted"> ${x}</span></th>`).join('')}<th scope="col" class="num">Teachers</th></tr></thead>
        <tbody>
          ${pats.map((p, i) => {
            const t = Object.values(sup[i]).filter((a) => a.length).length;
            return `
            <tr class="pm-row${open === p.id ? ' is-open' : ''}">
              <th scope="row">
                <button class="pm-toggle" data-open="${p.id}" aria-expanded="${open === p.id}">
                  <span class="pm-name">${esc(p.name || 'Untitled pattern')}</span>
                  <span class="pm-kind small muted">${esc(kindsOfPattern.find((k) => k.id === p.kind)?.label || '')} · ${patternCodes(s, p).length} codes</span>
                </button>
              </th>
              ${sid.map((x) => { const n = sup[i][x].length; return `<td class="pm-cell"><span class="bar"><i style="width:${(n / max) * 100}%"></i></span><span class="pm-num">${n}</span></td>`; }).join('')}
              <td class="num strong">${t} of ${sid.length}</td>
            </tr>
            ${open === p.id ? `<tr class="pm-detail"><td colspan="${sid.length + 2}">
              <div class="grid-2">
                <div class="field"><label for="pmn">Name</label><input id="pmn" class="input" data-pf="name" data-pid="${p.id}" value="${esc(p.name)}"></div>
                <div class="field"><label for="pmd">What it claims</label><textarea id="pmd" class="input" rows="2" data-pf="description" data-pid="${p.id}">${esc(p.description)}</textarea></div>
              </div>
              <div class="pm-quotes">${sid.map((x) => `<div><h3>${esc(scripts[x].participant)}</h3>${sup[i][x].length ? `<ul>${sup[i][x].slice(0, 4).map((g) => `<li>“${esc(trunc(g.text))}” <span class="muted small">para ${g.turn + 1}</span></li>`).join('')}${sup[i][x].length > 4 ? `<li class="muted small">and ${sup[i][x].length - 4} more</li>` : ''}</ul>` : '<p class="muted small">No support</p>'}</div>`).join('')}</div>
              <p class="small"><a href="#/step/3.5">Change which codes belong to it</a></p>
            </td></tr>` : ''}`;
          }).join('')}
        </tbody>
      </table>
      </div>
      <p class="small muted">Bars count coded segments that carry any of the pattern’s codes. Select a pattern to see the evidence and refine it.</p>
      <section class="note-block">
        <h2><label for="pmnote">What did your group notice?</label></h2>
        <textarea id="pmnote" class="input" rows="3" placeholder="Which patterns rest on one or two teachers? Which run across all of them?">${esc(s.notes.patternmap || '')}</textarea>
      </section>`;
    sizeAll(body);
  }
  draw();
  body.addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) { open = open === b.dataset.open ? null : b.dataset.open; draw(); } });
  body.addEventListener('input', (e) => {
    if (e.target.tagName === 'TEXTAREA') autosize(e.target);
    if (e.target.id === 'pmnote') store.update((s) => { s.notes.patternmap = e.target.value; }, { silent: true });
    if (e.target.dataset.pf === 'description') store.update((s) => { s.patterns.find((p) => p.id === e.target.dataset.pid).description = e.target.value; }, { silent: true });
  });
  body.addEventListener('change', (e) => {
    if (e.target.dataset.pf !== 'name') return;
    const v = e.target.value.trim().toUpperCase();
    store.update((s) => { const p = s.patterns.find((x) => x.id === e.target.dataset.pid); if (p.name !== v) { store.logChange(s, 'pattern', p.id, `Pattern code ${p.name || '(untitled)'} renamed to ${v} on the pattern map`, ''); p.name = v; } });
    draw();
  });
}

// ===== 4.2 Assertions =============================================================

const newAssertion = () => ({ id: store.uid('as'), text: '', kind: 'Assertion', patternIds: [], evidenceIds: [], test: { tactics: [], decision: '', reason: '', revised: '' } });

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
          const teachers = new Set(ev.map((g) => g.scriptId)).size;
          return `
          <li class="as" data-as="${a.id}">
            <div class="as-top">
              <span class="pat-n">${n + 1}</span>
              <div class="field grow">
                <label for="at-${a.id}">${a.kind}</label>
                <textarea id="at-${a.id}" class="input as-text" rows="2" data-af="text" placeholder="${a.kind === 'Proposition' ? 'If… then… / Because…, teachers…' : 'e.g. Teachers write feedback for two audiences: the student and the school.'}">${esc(a.text)}</textarea>
              </div>
              <div class="field"><label for="ak-${a.id}">Kind</label><select id="ak-${a.id}" class="input" data-af="kind">${['Assertion', 'Proposition'].map((k) => `<option ${a.kind === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
              <button class="btn-icon pat-del" data-delas="${a.id}" aria-label="Delete">${icon('trash')}</button>
            </div>
            ${s.patterns.filter((p) => p.name).length ? `<div class="as-pats"><span class="small muted">Draws on</span> ${s.patterns.filter((p) => p.name).map((p) => `<button type="button" class="pick pick-plain${a.patternIds.includes(p.id) ? ' is-on' : ''}" data-pat="${p.id}" aria-pressed="${a.patternIds.includes(p.id)}">${a.patternIds.includes(p.id) ? icon('check') : ''}${esc(p.name)}</button>`).join('')}</div>` : ''}
            <div class="as-ev">
              <div class="as-ev-head"><h3>Evidence <span class="muted small">${ev.length} segment${ev.length === 1 ? '' : 's'} from ${teachers} teacher${teachers === 1 ? '' : 's'}</span></h3>
                <button class="btn btn-sm" data-pick="${a.id}" aria-expanded="${picking === a.id}">${picking === a.id ? 'Done' : `${icon('link')} Add evidence`}</button></div>
              ${ev.length ? `<ul class="ev-list">${ev.map((g) => `<li><span class="ev-q">“${esc(trunc(g.text, 220))}”</span> <span class="muted small">${segLabel(g)}</span> <button class="btn-icon" data-unev="${g.id}" aria-label="Remove evidence">${icon('x')}</button></li>`).join('')}</ul>` : '<p class="muted small">No evidence attached yet.</p>'}
              ${picking === a.id ? `
                <div class="ev-picker">
                  <label class="sr-only" for="evq">Search segments</label>
                  <input id="evq" class="input input-sm" placeholder="Search text, code or teacher" value="${esc(q)}">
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
      <button class="btn" data-addas>${icon('plus')} Add an assertion</button>`;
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
    if (e.target.dataset.af === 'kind') { store.update((s) => { s.assertions.find((x) => x.id === aid(e.target)).kind = e.target.value; }); draw(); }
    if (e.target.dataset.ev) {
      store.update((s) => { const a = s.assertions.find((x) => x.id === aid(e.target)); const k = a.evidenceIds.indexOf(e.target.dataset.ev); if (e.target.checked && k < 0) a.evidenceIds.push(e.target.dataset.ev); if (!e.target.checked && k >= 0) a.evidenceIds.splice(k, 1); }, { silent: true });
      const scrollY = $('.seg-picks', body)?.scrollTop;
      draw();
      const sp = $('.seg-picks', body); if (sp) sp.scrollTop = scrollY;
    }
  });
}

// ===== 4.3 Cross-case matrix ========================================================

async function matrix(body) {
  const scripts = await allScripts();
  let mode = 'counts', group = 'none';

  function draw() {
    const s = S();
    const pats = s.patterns.filter((p) => p.name);
    if (!pats.length) { body.innerHTML = emptyBox(`<p><strong>The matrix is built from your pattern codes.</strong> Name at least one in <a href="#/step/3.5">3.5 Draft pattern codes</a>.</p>`); return; }
    const people = participants().filter((p) => p.script !== 'E' || isScriptCoded(s, 'E'));
    const cells = people.map((p) => pats.map((pt) => segsForCodes(s, patternCodes(s, pt), p.script)));
    const max = Math.max(1, ...cells.flat().map((c) => c.length));
    const groups = group === 'none' ? [{ name: null, rows: people.map((p, i) => i) }]
      : [...new Set(people.map((p) => p[group]))].map((g) => ({ name: g, rows: people.map((p, i) => (p[group] === g ? i : -1)).filter((i) => i >= 0) }));
    const cell = (segs) => mode === 'counts'
      ? `<td class="mx-count" style="--t:${segs.length / max}"><span>${segs.length || '·'}</span></td>`
      : `<td class="mx-quote">${segs.length ? segs.slice(0, 2).map((g) => `<p>“${esc(trunc(g.text, 90))}” <span class="muted">${g.turn + 1}</span></p>`).join('') + (segs.length > 2 ? `<p class="muted small">+${segs.length - 2} more</p>` : '') : '<span class="muted">·</span>'}</td>`;

    body.innerHTML = `
      <div class="mx-controls">
        <div class="seg-toggle" role="group" aria-label="Cell contents">Cells:
          <button class="btn btn-sm${mode === 'counts' ? ' is-on' : ''}" data-mode="counts" aria-pressed="${mode === 'counts'}">Counts</button><button class="btn btn-sm${mode === 'quotes' ? ' is-on' : ''}" data-mode="quotes" aria-pressed="${mode === 'quotes'}">Quotes</button>
        </div>
        <label class="small">Group teachers by
          <select class="input input-sm" data-group>
            <option value="none" ${group === 'none' ? 'selected' : ''}>No grouping</option>
            <option value="phase" ${group === 'phase' ? 'selected' : ''}>Career stage</option>
            <option value="subject" ${group === 'subject' ? 'selected' : ''}>Subject</option>
          </select></label>
      </div>
      <div class="table-scroll">
      <table class="table mx">
        <thead><tr><th scope="col">Teacher</th>${pats.map((p) => `<th scope="col">${esc(p.name)}</th>`).join('')}</tr></thead>
        <tbody>
          ${groups.map((g) => `${g.name ? `<tr class="mx-group"><th colspan="${pats.length + 1}">${esc(g.name)}</th></tr>` : ''}
            ${g.rows.map((i) => `<tr><th scope="row"><span class="script-tag sm">${people[i].script}</span> ${esc(people[i].name)}<div class="small muted">${esc(people[i].subject)}, ${esc(people[i].experience)}</div></th>${cells[i].map(cell).join('')}</tr>`).join('')}`).join('')}
        </tbody>
      </table>
      </div>
      <p class="small muted">Built from your own coding: each cell holds the segments from that teacher that carry any of the pattern’s codes.${isScriptCoded(s, 'E') ? '' : ' Sofia (E) joins once you have coded her script in 4.5.'}</p>
      <section class="note-block">
        <h2><label for="mxnote">One thing the matrix shows that you couldn’t see script by script</label></h2>
        <textarea id="mxnote" class="input" rows="3">${esc(s.notes.matrix || '')}</textarea>
      </section>`;
    sizeAll(body);
  }
  draw();
  body.addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) { mode = b.dataset.mode; draw(); } });
  body.addEventListener('change', (e) => { if (e.target.hasAttribute('data-group')) { group = e.target.value; draw(); } });
  body.addEventListener('input', (e) => { if (e.target.id === 'mxnote') { autosize(e.target); store.update((s) => { s.notes.matrix = e.target.value; }, { silent: true }); } });
}

// ===== 4.4 Tactics for generating meaning ============================================

function tactics(body) {
  const list = getContent().tactics.generating;
  function draw() {
    const s = S();
    const n = list.filter((t) => s.tactics[t.id]?.on).length;
    body.innerHTML = `
      <p class="count-line" aria-live="polite"><strong>${n}</strong> of 3 chosen${n > 3 ? ' (more is fine)' : ''}</p>
      <ol class="tactic-list">
        ${list.map((t, i) => { const on = !!s.tactics[t.id]?.on; return `
          <li class="tactic${on ? ' is-on' : ''}">
            <label class="tactic-head"><input type="checkbox" data-tac="${t.id}" ${on ? 'checked' : ''}>
              <span class="tactic-n">${i + 1}</span><span><strong>${esc(t.title)}</strong><span class="tactic-desc">${esc(t.desc)}</span></span></label>
            ${on ? `<label class="sr-only" for="tn-${t.id}">What it showed</label><textarea id="tn-${t.id}" class="input" rows="2" data-tnote="${t.id}" placeholder="What did it show? Name the codes, teachers or cells.">${esc(s.tactics[t.id]?.note || '')}</textarea>` : ''}
          </li>`; }).join('')}
      </ol>`;
    sizeAll(body);
  }
  draw();
  body.addEventListener('change', (e) => {
    const id = e.target.dataset.tac;
    if (!id) return;
    store.update((s) => { s.tactics[id] = { ...(s.tactics[id] || {}), on: e.target.checked }; });
    draw();
    if (e.target.checked) $(`[data-tnote="${id}"]`, body)?.focus();
  });
  body.addEventListener('input', (e) => {
    const id = e.target.dataset.tnote;
    if (!id) return;
    autosize(e.target);
    store.update((s) => { s.tactics[id].note = e.target.value; }, { silent: true });
  });
}

// ===== 4.5 Testing with Script E =====================================================

async function testing(body, st) {
  const ready = () => S().assertions.some((a) => a.text.trim());
  if (!ready()) {
    body.innerHTML = emptyBox(`<p><strong>Script E opens once you have written an assertion.</strong> Write at least one in <a href="#/step/4.2">4.2 Assertions and propositions</a>, then come back.</p>`);
    return;
  }
  const T = getContent().tactics.testing;
  let tab = 'code';
  let cleanupCoding = null;

  body.innerHTML = `
    <div class="tabs tabs-page" role="tablist">
      <button role="tab" data-ttab="code">1 · Code Script E</button>
      <button role="tab" data-ttab="test">2 · Test your assertions</button>
    </div>
    <div class="ttab-body"></div>`;
  const host = $('.ttab-body', body);

  async function show() {
    $$('[data-ttab]', body).forEach((b) => { const on = b.dataset.ttab === tab; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', on); });
    if (cleanupCoding) { cleanupCoding(); cleanupCoding = null; }
    if (tab === 'code') { host.innerHTML = ''; const box = document.createElement('div'); host.append(box); cleanupCoding = await coding(box, st); return; }
    drawTest();
  }

  function drawTest() {
    const s = S();
    const eSegs = s.segments.filter((g) => g.scriptId === 'E').length;
    host.innerHTML = `
      ${eSegs ? '' : `<p class="callout small">You haven’t coded Script E yet. You can still test your assertions, but read Sofia’s interview first.</p>`}
      <ol class="test-list">
        ${s.assertions.filter((a) => a.text.trim()).map((a, n) => {
          const t = a.test || {};
          return `
          <li class="test" data-as="${a.id}">
            <p class="test-claim"><span class="pat-n">${n + 1}</span> ${esc(a.text)}</p>
            <fieldset class="field"><legend>Testing tactics you used</legend>
              <div class="pick-chips">${T.map((x) => `<button type="button" class="pick pick-plain${(t.tactics || []).includes(x.id) ? ' is-on' : ''}" data-tt="${x.id}" title="${esc(x.desc)}" aria-pressed="${(t.tactics || []).includes(x.id)}">${(t.tactics || []).includes(x.id) ? icon('check') : ''}${esc(x.title)}</button>`).join('')}</div>
            </fieldset>
            <fieldset class="field decision"><legend>Decision</legend>
              ${['Kept', 'Revised', 'Dropped'].map((d) => `<label class="dec dec-${d.toLowerCase()}"><input type="radio" name="dec-${a.id}" value="${d}" ${t.decision === d ? 'checked' : ''} data-dec>${d}</label>`).join('')}
            </fieldset>
            <div class="field"><label for="tr-${a.id}">Reason</label><textarea id="tr-${a.id}" class="input" rows="2" data-tf="reason" placeholder="What in Sofia’s account, or elsewhere, led you here?">${esc(t.reason || '')}</textarea></div>
            ${t.decision === 'Revised' ? `<div class="field"><label for="tv-${a.id}">Revised assertion</label><textarea id="tv-${a.id}" class="input" rows="2" data-tf="revised">${esc(t.revised || a.text)}</textarea></div>` : ''}
          </li>`;
        }).join('')}
      </ol>`;
    sizeAll(host);
  }

  await show();
  const aid = (el) => el.closest('[data-as]')?.dataset.as;
  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ttab && b.dataset.ttab !== tab) { tab = b.dataset.ttab; show(); return; }
    if (b.dataset.tt) {
      store.update((s) => { const a = s.assertions.find((x) => x.id === aid(b)); a.test ||= {}; a.test.tactics ||= []; const k = a.test.tactics.indexOf(b.dataset.tt); k < 0 ? a.test.tactics.push(b.dataset.tt) : a.test.tactics.splice(k, 1); });
      drawTest();
    }
  });
  body.addEventListener('change', (e) => {
    if (!e.target.hasAttribute('data-dec')) return;
    store.update((s) => {
      const a = s.assertions.find((x) => x.id === aid(e.target));
      a.test ||= {};
      a.test.decision = e.target.value;
      if (e.target.value === 'Revised' && !a.test.revised) a.test.revised = a.text;
      store.logChange(s, 'assertion', a.id, `Assertion ${e.target.value.toLowerCase()} after testing with Script E: “${trunc(a.text, 80)}”`, a.test.reason || '');
    });
    drawTest();
  });
  body.addEventListener('input', (e) => {
    const f = e.target.dataset.tf;
    if (!f) return;
    autosize(e.target);
    store.update((s) => { const a = s.assertions.find((x) => x.id === aid(e.target)); a.test ||= {}; a.test[f] = e.target.value; }, { silent: true });
  });
  return () => { if (cleanupCoding) cleanupCoding(); };
}

// ===== 4.6 Quality standards ==========================================================

const RATINGS = ['Not yet', 'Partly', 'Mostly', 'Strongly'];

function quality(body) {
  const Q = getContent().tactics.quality;
  function draw() {
    const s = S();
    body.innerHTML = `<ol class="q-list">${Q.map((q, i) => { const v = s.quality[q.id] || {}; return `
      <li class="q" data-q="${q.id}">
        <h2><span class="qc-n">${i + 1}</span>${esc(q.title)}</h2>
        <p class="hint">${esc(q.question)}</p>
        <div class="rating" role="radiogroup" aria-label="Rating for ${esc(q.title)}">
          ${RATINGS.map((r, k) => `<label class="rate${v.rating === r ? ' is-on' : ''}"><input type="radio" name="r-${q.id}" value="${r}" ${v.rating === r ? 'checked' : ''}><span class="rate-dots">${RATINGS.map((_, j) => `<i class="${j <= k ? 'on' : ''}"></i>`).join('')}</span>${r}</label>`).join('')}
        </div>
        <label class="sr-only" for="qe-${q.id}">Evidence</label>
        <textarea id="qe-${q.id}" class="input" rows="2" data-qe="${q.id}" placeholder="Point to evidence in your workbook: a memo, the change log, a revised assertion…">${esc(v.evidence || '')}</textarea>
      </li>`; }).join('')}</ol>`;
    sizeAll(body);
  }
  draw();
  body.addEventListener('change', (e) => {
    const q = e.target.closest('[data-q]')?.dataset.q;
    if (!q || e.target.type !== 'radio') return;
    store.update((s) => { s.quality[q] = { ...(s.quality[q] || {}), rating: e.target.value }; });
    $$(`[data-q="${q}"] .rate`, body).forEach((l) => l.classList.toggle('is-on', l.querySelector('input').checked));
  });
  body.addEventListener('input', (e) => {
    const q = e.target.dataset.qe;
    if (!q) return;
    autosize(e.target);
    store.update((s) => { s.quality[q] = { ...(s.quality[q] || {}), evidence: e.target.value }; }, { silent: true });
  });
}

// ===== 5.1 Analytic summary ===========================================================

function summary(body) {
  const s = S();
  const n = words(s.summary.body);
  const ass = s.assertions.filter((a) => a.text.trim());
  body.innerHTML = `
    <div class="memo">
      <div class="memo-main">
        <label class="sr-only" for="sum">Analytic summary</label>
        <textarea id="sum" class="input memo-text" placeholder="Lead with your strongest assertion…">${esc(s.summary.body)}</textarea>
        <p class="wc small muted" aria-live="polite"><span class="wc-n">${n}</span> words · aim for 500 to 800</p>
      </div>
      <aside class="memo-side ref">
        <h2>For reference</h2>
        <h3>Your assertions</h3>
        ${ass.length ? `<ol class="ref-list">${ass.map((a) => `<li>${esc(a.test?.decision === 'Revised' && a.test.revised ? a.test.revised : a.text)}${a.test?.decision ? ` <span class="dec-tag dec-${a.test.decision.toLowerCase()}">${a.test.decision}</span>` : ''}</li>`).join('')}</ol>` : '<p class="muted small">None yet.</p>'}
        <h3>Your pattern codes</h3>
        ${s.patterns.filter((p) => p.name).length ? `<ul class="ref-list">${s.patterns.filter((p) => p.name).map((p) => `<li><strong>${esc(p.name)}</strong>${p.description ? `: ${esc(p.description)}` : ''}</li>`).join('')}</ul>` : '<p class="muted small">None yet.</p>'}
        ${s.notes.matrix ? `<h3>From the matrix</h3><p class="small">${esc(s.notes.matrix)}</p>` : ''}
        <p class="small"><a href="#/step/4.3">Open the matrix</a> · <a href="#/step/5.2">Audit trail</a></p>
      </aside>
    </div>`;
  const ta = $('#sum', body);
  ta.addEventListener('input', () => {
    const w = words(ta.value);
    const el = $('.wc-n', body); el.textContent = w;
    store.update((st) => { st.summary = { body: ta.value, at: store.now() }; }, { silent: true });
  });
}

// ===== 5.2 Audit trail =================================================================

async function audit(body) {
  const scripts = await allScripts();
  body.innerHTML = `
    <div class="row" style="margin-bottom:1.25rem"><a class="btn btn-primary" href="#/print">${icon('printer')} Print the whole workbook</a></div>
    <div class="audit">${auditHTML(S(), scripts, getContent())}</div>`;
}

export const partViews = { categories, patterns, patternmap, assertions, matrix, tactics, testing, quality, summary, audit };
