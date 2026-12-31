// Tutor page (#/tutor): class progress, pooled coding, one student's work for
// projecting, pooled codebook, class matrix, and part locks.
import * as store from './store.js';
import { esc, $, $$, fmtTime, norm } from './util.js';
import { icon } from './icons.js';
import { getContent, notice } from './app.js';
import { allScripts, SCRIPT_IDS } from './analysis.js';
import { renderTranscript } from './transcript.js';
import { portfolioHTML } from './portfolio.js';

const SESSION_KEY = 'qdaw:tutor';

export async function tutorView(root) {
  const content = getContent();
  const scripts = await allScripts();
  const allSteps = content.allSteps;
  let auth = null; // { classCode, pass }
  try { auth = JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch {}
  let data = null; // { workbooks, locks }
  let tab = 'progress', anon = false, scriptSel = '1', who = null, big = false;

  const nameOf = (i) => (anon ? `Student ${i + 1}` : data.workbooks[i].name);

  function login(msg) {
    root.innerHTML = `
      <section class="tutor-login">
        <h1>Tutor view</h1>
        <p class="lede-sm">${store.REMOTE ? 'See your class’s workbooks, show work in class and open parts of the workbook.' : 'No server is connected, so this shows only the workbooks saved in this browser. Useful for trying things out.'}</p>
        <form class="join-form" novalidate>
          <div class="field"><label for="tc">Class code</label><input id="tc" class="input" name="tc" value="${esc(auth?.classCode || '')}" autocomplete="off" required></div>
          ${store.REMOTE ? `<div class="field"><label for="tp">Tutor password</label><input id="tp" class="input" name="tp" type="password" autocomplete="current-password" required></div>` : ''}
          <p class="form-error" role="alert" ${msg ? '' : 'hidden'}>${esc(msg || '')}</p>
          <button class="btn btn-primary btn-lg">Open class ${icon('arrowRight')}</button>
        </form>
      </section>`;
    const f = $('form', root);
    f.tc.focus();
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      auth = { classCode: f.tc.value.trim(), pass: f.tp?.value || '' };
      await load();
    });
  }

  async function load() {
    try {
      const r = await store.tutor.list(auth.classCode, auth.pass);
      if (r.status !== 'ok') { sessionStorage.removeItem(SESSION_KEY); return login(r.status === 'bad_pass' ? 'That class code and password don’t match.' : 'Could not open that class.'); }
      data = { workbooks: r.workbooks, locks: r.locks || {} };
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(auth));
      draw();
    } catch { login('The server can’t be reached. Check your connection.'); }
  }

  // ---- tabs -----------------------------------------------------------------------
  const letIn = (w) => store.isLetThrough(data.locks, w.data);

  // Change the class's locks, then redraw; msg is shown once saved.
  async function editLocks(edit, msg, fail) {
    try {
      const r = await store.tutor.editLocks(auth.classCode, auth.pass, edit);
      if (r.status === 'ok') { data.locks = r.locks; draw(); if (msg) notice(msg); } else notice(fail, 'error');
    } catch { notice('The server can’t be reached.', 'error'); }
  }

  function progressTab() {
    const W = data.workbooks;
    if (!W.length) return `<div class="empty-box"><p><strong>No workbooks yet.</strong> Students appear here after they sign in with class code ${esc(store.normClass(auth.classCode))}.</p></div>`;
    return `
      <div class="table-scroll"><table class="table prog">
        <thead><tr><th scope="col">Student</th>${allSteps.map((s) => `<th scope="col" class="prog-step" title="${esc(s.title)}">${s.id}</th>`).join('')}<th scope="col" class="num">Passages</th><th scope="col">Last active</th>${store.REMOTE ? '<th scope="col"><span class="sr-only">Let through</span></th><th scope="col"><span class="sr-only">PIN</span></th>' : ''}</tr></thead>
        <tbody>${W.map((w, i) => `
          <tr><th scope="row"><button class="linklike" data-who="${i}">${esc(nameOf(i))}</button></th>
            ${allSteps.map((s) => `<td class="prog-cell">${w.data.progress[s.id]?.done ? `<span class="tick" aria-label="done">${icon('check')}</span>` : (w.data.lastStep === s.id ? '<span class="here" title="Last opened">•</span>' : '')}</td>`).join('')}
            <td class="num">${w.data.segments.length}</td>
            <td class="nowrap small">${fmtTime(w.updated_at || w.data.updatedAt)}</td>
            ${store.REMOTE ? `<td class="nowrap prog-act"><button class="btn ${letIn(w) ? '' : 'btn-quiet '}btn-sm" data-let="${i}" aria-pressed="${letIn(w)}" aria-label="${letIn(w) ? 'Stop letting' : 'Let'} ${esc(nameOf(i))} through">${letIn(w) ? `${icon('check')} Let through` : 'Let through'}</button></td><td class="nowrap prog-act"><button class="btn btn-quiet btn-sm" data-pin="${i}">Reset PIN</button></td>` : ''}
          </tr>`).join('')}
        </tbody></table></div>
      <p class="small muted">${W.length} student${W.length === 1 ? '' : 's'}. A tick means the student completed the step, which opens the next one; a dot marks the step they last opened.</p>
      ${store.REMOTE ? '<p class="small muted">Use “Let through” for a student who missed a session. They can open the steps in any order, in the parts you have opened. Press it again to undo it.</p>' : ''}`;
  }

  function overlayTab() {
    const W = data.workbooks;
    const script = scripts[scriptSel];
    const coders = W.filter((w) => w.data.segments.some((g) => g.scriptId === scriptSel)).length;
    // per turn: label -> Set(student index)
    const per = script.turns.map(() => new Map());
    const flags = script.turns.map(() => new Set());
    W.forEach((w, i) => w.data.segments.filter((g) => g.scriptId === scriptSel).forEach((g) => {
      g.codeIds.forEach((id) => {
        const c = store.resolveCode(id, w.data);
        if (!c) return;
        const k = norm(c.label);
        if (!per[g.turn].has(k)) per[g.turn].set(k, { label: c.label, color: c.color, who: new Set() });
        per[g.turn].get(k).who.add(i);
      });
      if (g.flag) flags[g.turn].add(i);
    }));
    return `
      <div class="mx-controls">
        <label class="small">Transcript <select class="input input-sm" data-script>${SCRIPT_IDS.map((s) => `<option value="${s}" ${s === scriptSel ? 'selected' : ''}>${esc(scripts[s].title)}</option>`).join('')}</select></label>
        <span class="small muted">${coders} of ${W.length} students have coded this transcript. Students name their own codes: a number shows where several chose the same name.</span>
      </div>
      ${renderTranscript({
        script, state: { codebook: { codes: [] } }, segments: [],
        margin: (t) => {
          if (script.turns[t].s !== 'P') return '';
          const rows = [...per[t].values()].sort((a, b) => b.who.size - a.who.size);
          const one = (r) => `<span class="mcode" style="--c:${r.color}">${esc(r.label)}${r.who.size > 1 ? ` <b class="mc-n">${r.who.size}</b>` : ''}</span>`;
          return rows.slice(0, 10).map(one).join('')
            + (rows.length > 10 ? `<details class="mc-more"><summary>${rows.length - 10} more</summary><div>${rows.slice(10).map(one).join('')}</div></details>` : '')
            + (flags[t].size ? `<span class="mcode mcode-flag">${icon('flag')} doesn’t fit <b class="mc-n">${flags[t].size}</b></span>` : '');
        },
      })}`;
  }

  function studentTab() {
    const W = data.workbooks;
    if (!W.length) return progressTab();
    if (who == null || !W[who]) who = 0;
    return `
      <div class="mx-controls no-print">
        <label class="small">Student <select class="input input-sm" data-whosel>${W.map((w, i) => `<option value="${i}" ${i === who ? 'selected' : ''}>${esc(nameOf(i))}</option>`).join('')}</select></label>
        <button class="btn btn-sm${big ? ' is-on' : ''}" data-big aria-pressed="${big}">Projector size</button>
      </div>
      <div class="${big ? 'projector' : ''}">${portfolioHTML(W[who].data, scripts, content, { displayName: nameOf(who) })}</div>`;
  }

  function codebookTab() {
    const W = data.workbooks;
    const map = new Map();
    W.forEach((w, i) => {
      store.activeCodes(w.data).forEach((c) => {
        const k = norm(c.label);
        if (!map.has(k)) map.set(k, { label: c.label, color: c.color, have: new Set(), used: new Set(), segs: 0, defs: [] });
        const e = map.get(k);
        e.have.add(i);
        const n = w.data.segments.filter((g) => g.codeIds.some((id) => store.resolveCode(id, w.data)?.id === c.id)).length;
        if (n) e.used.add(i);
        e.segs += n;
        if (c.definition && !e.defs.some((d) => d.text === c.definition)) e.defs.push({ text: c.definition, by: i });
      });
    });
    const rows = [...map.values()].sort((a, b) => b.used.size - a.used.size || b.segs - a.segs);
    const merges = W.flatMap((w, i) => w.data.codebook.log.filter((l) => ['merge', 'retire', 'split'].includes(l.action) && l.reason).map((l) => ({ ...l, i })));
    return `
      <div class="table-scroll"><table class="table">
        <thead><tr><th scope="col">Code</th><th scope="col" class="num">Students using it</th><th scope="col" class="num">Passages</th><th scope="col">Definitions</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          <th scope="row"><span class="chip chip-sm" style="--c:${r.color}">${esc(r.label)}</span><div class="small muted">In ${r.have.size} codebook${r.have.size === 1 ? '' : 's'}</div></th>
          <td class="num strong">${r.used.size}</td><td class="num">${r.segs}</td>
          <td class="small">${r.defs.slice(0, 3).map((d) => `<p>${esc(d.text)} <span class="muted">(${esc(nameOf(d.by))})</span></p>`).join('')}${r.defs.length > 3 ? `<p class="muted">+${r.defs.length - 3} more</p>` : ''}</td></tr>`).join('')}</tbody>
      </table></div>
      ${merges.length ? `<h2 class="tutor-h2">Codebook changes with reasons</h2><ul class="log">${merges.slice(-40).reverse().map((l) => `<li><span class="log-when">${esc(nameOf(l.i))}</span><span class="log-what">${esc(l.detail)}</span><span class="log-why">${esc(l.reason)}</span></li>`).join('')}</ul>` : ''}`;
  }

  function matrixTab() {
    const W = data.workbooks;
    const P = content.study.participants;
    const map = new Map();
    W.forEach((w, i) => w.data.segments.forEach((g) => g.codeIds.forEach((id) => {
      const c = store.resolveCode(id, w.data);
      if (!c) return;
      const k = norm(c.label);
      if (!map.has(k)) map.set(k, { label: c.label, color: c.color, cells: {} });
      (map.get(k).cells[g.scriptId] ||= new Set()).add(i);
    })));
    const cols = [...map.values()].map((c) => ({ ...c, total: Object.values(c.cells).reduce((n, s) => n + s.size, 0) })).sort((a, b) => b.total - a.total).slice(0, 12);
    const max = Math.max(1, ...cols.flatMap((c) => Object.values(c.cells).map((s) => s.size)));
    const pats = W.flatMap((w, i) => w.data.patterns.filter((p) => p.name).map((p) => ({ name: p.name, desc: p.description, i })));
    const pmap = new Map();
    pats.forEach((p) => { const k = norm(p.name); if (!pmap.has(k)) pmap.set(k, { name: p.name, who: [], descs: [] }); const e = pmap.get(k); e.who.push(p.i); if (p.desc) e.descs.push(p.desc); });
    return `
      <p class="small muted">How many students applied each code to each transcript. Students name their own codes, so only codes with the same name are counted together. The twelve most-used are shown.</p>
      <div class="table-scroll"><table class="table mx">
        <thead><tr><th scope="col">Student</th>${cols.map((c) => `<th scope="col"><span class="chip chip-sm" style="--c:${c.color}">${esc(c.label)}</span></th>`).join('')}</tr></thead>
        <tbody>${P.map((p) => `<tr><th scope="row"><span class="script-tag sm">${p.script}</span> ${esc(p.name)}<div class="small muted">${esc(p.time)}</div></th>
          ${cols.map((c) => { const n = c.cells[p.script]?.size || 0; return `<td class="mx-count" style="--t:${n / max}"><span>${n || '·'}</span></td>`; }).join('')}</tr>`).join('')}</tbody>
      </table></div>
      <h2 class="tutor-h2">Students’ themes</h2>
      ${pmap.size ? `<ul class="pat-pool">${[...pmap.values()].sort((a, b) => b.who.length - a.who.length).map((p) => `<li><strong>${esc(p.name)}</strong> <span class="muted small">${p.who.length > 1 ? `${p.who.length} students` : esc(nameOf(p.who[0]))}</span>${p.descs[0] ? `<div class="small">${esc(p.descs[0])}</div>` : ''}</li>`).join('')}</ul>` : '<p class="muted">No themes yet.</p>'}`;
  }

  function locksTab() {
    const L = data.locks || {};
    return `
      <p class="lede-sm">${store.REMOTE ? 'Choose which parts students can open. Inside an open part, each step opens when the student completes the one before it. Changes apply the next time each student opens their dashboard.' : 'Part locks need the server. Without it, every part is open.'}</p>
      <ul class="locks">${content.steps.parts.map((p) => `
        <li><label class="lock-row">
          <input type="checkbox" data-lock="${p.id}" ${L[p.id] ? '' : 'checked'} ${store.REMOTE ? '' : 'disabled'}>
          <span><strong>Part ${p.id}: ${esc(p.title)}</strong><span class="small muted"> ${esc(p.summary)}</span></span>
          <span class="lock-state">${L[p.id] ? `${icon('lock')} Locked` : 'Open'}</span>
        </label></li>`).join('')}</ul>`;
  }

  const TABS = [
    ['progress', 'Progress', progressTab],
    ['overlay', 'Codes by transcript', overlayTab],
    ['student', 'One student', studentTab],
    ['codebook', 'Pooled codebook', codebookTab],
    ['matrix', 'Class matrix', matrixTab],
    ['locks', 'Part access', locksTab],
  ];

  function draw() {
    const t = TABS.find((x) => x[0] === tab);
    root.innerHTML = `
      <header class="tutor-head no-print">
        <div><h1>Class ${esc(store.normClass(auth.classCode))}</h1><p class="muted small">${data.workbooks.length} workbook${data.workbooks.length === 1 ? '' : 's'}${store.REMOTE ? '' : ' in this browser'}</p></div>
        <div class="row">
          <label class="anon"><input type="checkbox" data-anon ${anon ? 'checked' : ''}> Hide names</label>
          <button class="btn btn-sm" data-refresh>${icon('restore')} Refresh</button>
          <button class="btn btn-quiet btn-sm" data-tlogout>${icon('logout')} Leave</button>
        </div>
      </header>
      <nav class="no-print" aria-label="Tutor sections"><ol class="strip">${TABS.map(([id, label]) => `<li><a href="#/tutor" data-tab="${id}" class="${id === tab ? 'is-current' : ''}" ${id === tab ? 'aria-current="page"' : ''}><span class="strip-title${id === tab ? ' hi' : ''}">${label}</span></a></li>`).join('')}</ol></nav>
      <div class="tutor-body">${t[2]()}</div>`;
  }

  root.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-tab]');
    if (a) { e.preventDefault(); tab = a.dataset.tab; draw(); return; }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-refresh')) { await load(); notice('Class refreshed'); }
    if (b.hasAttribute('data-tlogout')) { sessionStorage.removeItem(SESSION_KEY); auth = null; data = null; location.hash = '#/'; }
    if (b.dataset.who != null && b.dataset.who !== undefined) { who = Number(b.dataset.who); tab = 'student'; draw(); }
    if (b.hasAttribute('data-big')) { big = !big; draw(); }
    if (b.dataset.let) {
      const w = data.workbooks[Number(b.dataset.let)], id = w.data.identity.studentId, on = !letIn(w), name = esc(nameOf(Number(b.dataset.let)));
      b.disabled = true;
      await editLocks((l) => { l[store.LET] = { ...l[store.LET] }; if (on) l[store.LET][id] = true; else delete l[store.LET][id]; },
        on ? `${name} can now open the steps in any order. Ask them to reload the page.` : `${name} now takes the steps in order again.`, 'That could not be saved. Try again.');
      b.disabled = false;
    }
    if (b.dataset.pin) {
      const w = data.workbooks[Number(b.dataset.pin)];
      const cell = b.parentElement;
      cell.innerHTML = `<form class="row pin-form"><label class="sr-only" for="np">New PIN for ${esc(w.name)}</label><input id="np" class="input input-sm" inputmode="numeric" minlength="4" placeholder="New PIN" style="width:7rem"><button class="btn btn-sm btn-primary">Set</button></form>`;
      const f = $('form', cell); f.np.focus();
      f.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const r = await store.tutor.resetPin(auth.classCode, auth.pass, w.name, f.np.value.trim()).catch(() => ({ status: 'network' }));
        notice(r.status === 'ok' ? `PIN reset for ${esc(w.name)}. Tell them the new PIN.` : 'The PIN could not be reset (it needs at least 4 digits).', r.status === 'ok' ? 'info' : 'error');
        draw();
      });
    }
  });
  root.addEventListener('change', async (e) => {
    if (e.target.hasAttribute('data-anon')) { anon = e.target.checked; draw(); }
    if (e.target.hasAttribute('data-script')) { scriptSel = e.target.value; draw(); }
    if (e.target.hasAttribute('data-whosel')) { who = Number(e.target.value); draw(); }
    if (e.target.dataset.lock) {
      const { checked, dataset } = e.target;
      await editLocks((l) => { if (checked) delete l[dataset.lock]; else l[dataset.lock] = true; }, '', 'Could not change part access.');
    }
  });

  if (auth && (auth.pass || !store.REMOTE)) await load(); else login();
}
