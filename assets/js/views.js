import * as store from './store.js';
import { esc, $, $$, fmtTime, words, getJSON } from './util.js';
import { icon } from './icons.js';
import { getContent, getScript, notice } from './app.js';
import { coding, compare } from './coding-views.js';
import { codebookView, reviseView } from './codebook-views.js';
import { renderTranscript } from './transcript.js';

const phaseLabel = (p) => getContent().steps.phases[p] || p;
const isDone = (id) => !!store.getState().progress[id]?.done;

// ===== Join ==========================================================================

function join(root) {
  root.classList.add('view-join');
  root.innerHTML = `
    <section class="join">
      <div class="join-intro">
        <p class="join-course">EDUC6530 · Qualitative data analysis</p>
        <h1>Coding Workbook</h1>
        <p class="lede">Work through a small interview study step by step: read, jot, code, compare, revise and memo. Your work is kept as you go.</p>
      </div>
      <form class="join-form" novalidate>
        <div class="field">
          <label for="cc">Class code</label>
          <input id="cc" class="input" name="cc" autocomplete="off" autocapitalize="characters" spellcheck="false" required placeholder="Given out in class">
        </div>
        <div class="field">
          <label for="nm">Your name</label>
          <input id="nm" class="input" name="nm" autocomplete="name" required placeholder="As your tutor knows you">
        </div>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn btn-primary btn-lg" type="submit">Open my workbook ${icon('arrowRight')}</button>
        <p class="join-note">Your work is saved in this browser on this device. Use the same computer and browser each time, and enter the same class code and name to carry on. To keep a copy, use <strong>Print</strong> to save a PDF.</p>
      </form>
    </section>`;
  const form = $('form', root);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const cc = form.cc.value.trim(), nm = form.nm.value.trim();
    const err = $('.form-error', root);
    if (!cc || !nm) {
      err.textContent = !cc ? 'Enter the class code your tutor gave you.' : 'Enter your name so your tutor can find your work.';
      err.hidden = false;
      (!cc ? form.cc : form.nm).focus();
      return;
    }
    const { resumed } = store.signIn(cc, nm, getContent().codebook.codes);
    location.hash = '#/';
    if (resumed) notice(`Welcome back, ${esc(nm)}. Your saved work has been opened.`);
  });
  form.cc.focus();
}

// ===== Dashboard ======================================================================

function dashboard(root) {
  const s = store.getState();
  const { steps } = getContent();
  const all = getContent().allSteps;
  const done = all.filter((st) => isDone(st.id)).length;
  const next = all.find((st) => !isDone(st.id));
  const resumeId = s.lastStep && all.some((x) => x.id === s.lastStep) ? s.lastStep : next?.id;
  const resumeStep = all.find((x) => x.id === resumeId);

  const stepRow = (st) => `
    <li>
      <a class="step-row${isDone(st.id) ? ' is-done' : ''}" href="#/step/${st.id}">
        <span class="step-status" aria-label="${isDone(st.id) ? 'Done' : 'Not done'}">${isDone(st.id) ? icon('check') : ''}</span>
        <span class="step-id">${st.id === '0' ? '0' : st.id}</span>
        <span class="step-title">${esc(st.title)}</span>
        <span class="phase phase-${st.phase}">${esc(phaseLabel(st.phase))}</span>
        <span class="step-min">${st.minutes} min</span>
      </a>
    </li>`;

  root.innerHTML = `
    <div class="dash">
      <header class="dash-head">
        <div>
          <h1>${esc(s.identity.name)}’s workbook</h1>
          <p class="muted">Class ${esc(s.identity.classCode)} · ${done} of ${all.length} steps done</p>
        </div>
        ${resumeStep ? `<a class="btn btn-primary btn-lg" href="#/step/${resumeStep.id}">${s.lastStep ? 'Resume' : 'Start'}: ${esc(resumeStep.id === '0' ? '' : resumeStep.id + ' ')}${esc(resumeStep.title)} ${icon('arrowRight')}</a>` : ''}
      </header>

      <div class="dash-grid">
        <div class="parts">
          ${steps.parts.map((p) => `
            <section class="part${p.locked ? ' is-locked' : ''}">
              <div class="part-head">
                <h2><span class="part-num">Part ${p.id}</span> ${esc(p.title)}</h2>
                <p>${esc(p.summary)}</p>
              </div>
              ${p.locked
                ? `<p class="part-locked">${icon('lock')} Opens before Session 2</p>`
                : `<ol class="step-list">${p.steps.map(stepRow).join('')}</ol>`}
            </section>`).join('')}
        </div>

        <aside class="dash-side">
          <section class="side-block">
            <h2>Your work</h2>
            <p>Saved automatically in this browser, last at ${fmtTime(s.updatedAt)}. Nothing is sent anywhere yet.</p>
            <p>Your work stays on this computer, so come back to the same computer and browser. Clearing browser data or using a private window will lose it.</p>
            <p>To keep a copy or hand it in, print it or save it as a PDF.</p>
            <div class="btn-col">
              <a class="btn" href="#/print">${icon('printer')} Print or save as PDF</a>
            </div>
          </section>
          <section class="side-block">
            <h2>So far</h2>
            <dl class="tally">
              <div><dt>Jottings</dt><dd>${s.jottings.length}</dd></div>
              <div><dt>Coded segments</dt><dd>${s.segments.length}</dd></div>
              <div><dt>Codes in use</dt><dd>${new Set(s.segments.flatMap((x) => x.codeIds.map((id) => store.resolveCode(id)?.id))).size}</dd></div>
              <div><dt>Codebook changes</dt><dd>${s.codebook.log.length}</dd></div>
            </dl>
          </section>
        </aside>
      </div>
    </div>`;
}

// ===== Step shell =====================================================================

function stepShell(root, st, bodyHTML) {
  const p = st.part;
  const all = getContent().allSteps;
  const i = all.findIndex((x) => x.id === st.id);
  const prev = all[i - 1], next = all[i + 1];
  root.innerHTML = `
    <div class="step">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Dashboard</a><span aria-hidden="true">/</span><span>Part ${p.id}: ${esc(p.title)}</span></nav>
      ${p.steps.length > 1 ? `<ol class="strip" aria-label="Steps in this part">${p.steps.map((x) => `
        <li><a href="#/step/${x.id}" class="${x.id === st.id ? 'is-current' : ''}${isDone(x.id) ? ' is-done' : ''}" ${x.id === st.id ? 'aria-current="step"' : ''}>
          <span class="strip-id">${isDone(x.id) ? icon('check') : x.id}</span><span class="strip-title">${esc(x.title)}</span></a></li>`).join('')}</ol>` : ''}
      <header class="step-head">
        <h1>${st.id === '0' ? '' : `<span class="step-num">${st.id}</span> `}${esc(st.title)}</h1>
        <div class="step-meta">
          <span class="phase phase-${st.phase}">${esc(phaseLabel(st.phase))}</span>
          <span>${icon('clock')} About ${st.minutes} min</span>
          ${st.reading ? `<span class="reading">${icon('book')} ${esc(st.reading)}</span>` : ''}
        </div>
        <div class="instructions">${st.instructions.map((t) => `<p>${esc(t)}</p>`).join('')}</div>
      </header>
      <div class="step-body">${bodyHTML}</div>
      <footer class="step-foot">
        ${prev ? `<a class="btn btn-quiet" href="#/step/${prev.id}">${icon('arrowLeft')} ${esc(prev.id === '0' ? 'Study brief' : prev.id + ' ' + prev.title)}</a>` : '<span></span>'}
        <button class="btn done-toggle${isDone(st.id) ? ' is-done' : ''}" data-done aria-pressed="${isDone(st.id)}">${icon('check')} <span>${isDone(st.id) ? 'Done' : 'Mark as done'}</span></button>
        ${next ? `<a class="btn btn-quiet" href="#/step/${next.id}">${esc(next.id + ' ' + next.title)} ${icon('arrowRight')}</a>` : '<a class="btn btn-quiet" href="#/">Dashboard</a>'}
      </footer>
    </div>`;
  $('[data-done]', root).onclick = (e) => {
    const b = e.currentTarget;
    const v = !isDone(st.id);
    store.markDone(st.id, v);
    b.classList.toggle('is-done', v);
    b.setAttribute('aria-pressed', v);
    b.querySelector('span').textContent = v ? 'Done' : 'Mark as done';
    const chip = $(`.strip a[href="#/step/${st.id}"]`, root);
    if (chip) { chip.classList.toggle('is-done', v); chip.querySelector('.strip-id').innerHTML = v ? icon('check') : st.id; }
  };
  return $('.step-body', root);
}

function step(root, id) {
  const st = getContent().allSteps.find((x) => x.id === id);
  if (!st) { root.innerHTML = `<div class="empty"><h1>That step doesn’t exist</h1><p><a class="btn" href="#/">Back to the dashboard</a></p></div>`; return; }
  store.update((s) => { s.lastStep = id; }, { silent: true });
  root.classList.add(`kind-${st.kind}`);
  const body = stepShell(root, st, '<div class="loading" aria-busy="true"><span></span><span></span><span></span></div>');
  const kinds = { brief, quickcheck, jottings, codebook: codebookView, coding, compare, revise: reviseView, memo };
  return kinds[st.kind](body, st);
}

// ===== Part 0: brief ===================================================================

function brief(body) {
  const { study } = getContent();
  const all = getContent().allSteps;
  const nodes = study.model.nodes;
  body.innerHTML = `
    <section class="brief">
      <div class="rq">
        <h2>Research question</h2>
        <p class="rq-text">${esc(study.researchQuestion)}</p>
        <ul class="subq">${study.subQuestions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>
      </div>
      <div class="brief-design">
        <h2>The study</h2>
        <p>${esc(study.design)}</p>
        <p class="callout">${esc(study.note)}</p>
      </div>

      <div class="brief-people">
        <h2>The five teachers</h2>
        <table class="table people">
          <thead><tr><th scope="col">Script</th><th scope="col">Teacher</th><th scope="col">Subject</th><th scope="col">Experience</th><th scope="col">Role</th><th scope="col">School</th></tr></thead>
          <tbody>${study.participants.map((p) => `
            <tr><td><span class="script-tag">${p.script}</span></td><th scope="row">${esc(p.name)}</th><td>${esc(p.subject)}</td><td>${esc(p.experience)}</td><td>${esc(p.role)}</td><td>${esc(p.school)}</td></tr>`).join('')}
          </tbody>
        </table>
        <p class="muted small">You will meet Helen and Marcus in Session 1. Aisha and Peter come between sessions, and Sofia in Session 2.</p>
      </div>

      <div class="model-wrap">
        <h2>How the analysis works</h2>
        <p class="muted">${esc(study.model.caption)}. Select a part of the model.</p>
        <div class="model">
          <svg class="model-lines" viewBox="0 0 600 300" preserveAspectRatio="none" aria-hidden="true">
            <defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>
            <line x1="190" y1="70" x2="410" y2="70" marker-start="url(#ah)" marker-end="url(#ah)"/>
            <line x1="110" y1="105" x2="110" y2="195" marker-start="url(#ah)" marker-end="url(#ah)"/>
            <line x1="490" y1="105" x2="490" y2="195" marker-start="url(#ah)" marker-end="url(#ah)"/>
            <line x1="190" y1="230" x2="410" y2="230" marker-start="url(#ah)" marker-end="url(#ah)"/>
            <line x1="185" y1="200" x2="415" y2="100" marker-start="url(#ah)" marker-end="url(#ah)"/>
          </svg>
          ${['collection', 'display', 'condensation', 'conclusions'].map((id) => {
            const n = nodes.find((x) => x.id === id);
            return `<button class="model-node node-${id}" data-node="${id}" aria-expanded="false">${esc(n.label)}</button>`;
          }).join('')}
        </div>
        <div class="model-detail" aria-live="polite"><p class="muted">Nothing selected.</p></div>
      </div>
    </section>`;

  const detail = $('.model-detail', body);
  $$('.model-node', body).forEach((b) => b.addEventListener('click', () => {
    const n = nodes.find((x) => x.id === b.dataset.node);
    $$('.model-node', body).forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-expanded', x === b); });
    const links = n.steps.map((sid) => all.find((x) => x.id === sid)).filter(Boolean);
    detail.innerHTML = `<h3>${esc(n.label)}</h3><p>${esc(n.summary)}</p>
      ${links.length ? `<p class="model-steps">Where you do this: ${links.map((x) => `<a href="#/step/${x.id}">${x.id === '0' ? 'Study brief' : x.id + ' ' + esc(x.title)}</a>`).join('')}</p>` : ''}`;
  }));
}

// ===== 1.1 Quick check ================================================================

function quickcheck(body) {
  const { quickcheck: qc } = getContent();
  const s = store.getState();
  const ans = (id) => s.answers[id]?.value;
  body.innerHTML = `<ol class="qc">${qc.questions.map((q, i) => `
    <li class="qc-item" data-q="${q.id}">
      <h2 class="qc-prompt" id="p-${q.id}"><span class="qc-n">${i + 1}</span>${esc(q.prompt)}</h2>
      ${q.type === 'text' ? `
        <p class="hint" id="h-${q.id}">${esc(q.hint)}</p>
        <textarea class="input" rows="3" aria-labelledby="p-${q.id}" aria-describedby="h-${q.id}" data-text="${q.id}">${esc(ans(q.id) || '')}</textarea>`
      : `
        <fieldset class="choices" aria-labelledby="p-${q.id}">
          ${q.options.map((o, k) => `<label class="choice"><input type="radio" name="${q.id}" value="${k}" ${ans(q.id) === k ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}
        </fieldset>
        <div class="explain" ${ans(q.id) == null ? 'hidden' : ''}></div>`}
    </li>`).join('')}</ol>`;

  const showExplain = (q, v) => {
    const el = $(`[data-q="${q.id}"] .explain`, body);
    el.hidden = false;
    el.className = 'explain ' + (v === q.answer ? 'is-match' : 'is-other');
    el.innerHTML = `<strong>${v === q.answer ? 'That’s the authors’ framing.' : 'The authors frame it differently.'}</strong> ${esc(q.explain)}`;
  };
  qc.questions.filter((q) => q.type === 'choice' && ans(q.id) != null).forEach((q) => showExplain(q, ans(q.id)));

  body.addEventListener('input', (e) => {
    const id = e.target.dataset.text;
    if (id) store.update((st) => { st.answers[id] = { value: e.target.value, at: store.now() }; });
  });
  body.addEventListener('change', (e) => {
    if (e.target.type !== 'radio') return;
    const q = qc.questions.find((x) => x.id === e.target.name);
    const v = Number(e.target.value);
    store.update((st) => { st.answers[q.id] = { value: v, at: store.now() }; });
    showExplain(q, v);
  });
}

// ===== 1.2 Jottings ===================================================================

async function jottings(body, st) {
  const script = await getScript(st.script);
  const draw = (focusId) => {
    const s = store.getState();
    const mine = s.jottings.filter((j) => j.scriptId === script.id);
    body.innerHTML = `
      <div class="reader">
        <div class="reader-head">
          <div>
            <h2>${esc(script.title)}</h2>
            <p class="muted small">${esc(script.meta)}</p>
          </div>
          <p class="count" aria-live="polite">${mine.length} jotting${mine.length === 1 ? '' : 's'}</p>
        </div>
        ${renderTranscriptLocal(script, s, {
          numberAction: true,
          margin: (i) => mine.filter((j) => j.turn === i).map((j) => `
            <div class="jot">
              <textarea class="jot-text" data-jot-id="${j.id}" rows="2" aria-label="Jotting on paragraph ${i + 1}" placeholder="Hunch, question, reaction…">${esc(j.text)}</textarea>
              <button class="btn-icon jot-del" data-jot-del="${j.id}" aria-label="Delete jotting">${icon('x')}</button>
            </div>`).join(''),
        })}
      </div>`;
    $$('.jot-text', body).forEach(autosize);
    if (focusId) $(`[data-jot-id="${focusId}"]`, body)?.focus();
  };
  draw();
  body.addEventListener('click', (e) => {
    const add = e.target.closest('[data-jot]');
    if (add) {
      const id = store.uid('jot');
      store.update((s) => { s.jottings.push({ id, scriptId: script.id, turn: Number(add.dataset.jot), text: '', at: store.now() }); });
      draw(id);
      return;
    }
    const del = e.target.closest('[data-jot-del]');
    if (del) { store.update((s) => { s.jottings = s.jottings.filter((j) => j.id !== del.dataset.jotDel); }); draw(); }
  });
  body.addEventListener('input', (e) => {
    const id = e.target.dataset.jotId;
    if (!id) return;
    autosize(e.target);
    store.update((s) => { const j = s.jottings.find((x) => x.id === id); if (j) { j.text = e.target.value; j.at = store.now(); } }, { silent: true });
  });
  body.addEventListener('focusout', (e) => {
    const id = e.target.dataset?.jotId;
    if (id && !e.target.value.trim()) {
      setTimeout(() => {
        if (document.activeElement?.closest?.('[data-jot-del]')) return;
        store.update((s) => { s.jottings = s.jottings.filter((j) => j.id !== id || j.text.trim()); });
        draw();
      }, 120);
    }
  });
}

const renderTranscriptLocal = (script, state, o) => renderTranscript({ script, state, ...o });

export function autosize(el) {
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 2 + 'px';
}

// ===== 2.6 Memo =========================================================================

async function memo(body, st) {
  const scripts = Object.fromEntries(await Promise.all(['A', 'B'].map(async (id) => [id, await getScript(id)])));
  const s0 = store.getState();
  if (!s0.memos[st.memoId]) store.update((s) => { s.memos[st.memoId] = { body: '', linkedSegmentIds: [], at: store.now() }; }, { silent: true });

  const segLine = (seg, linked) => {
    const codes = seg.codeIds.map((id) => store.resolveCode(id)).filter(Boolean);
    return `<li class="seg-pick">
      <label><input type="checkbox" data-link="${seg.id}" ${linked ? 'checked' : ''}>
        <span class="seg-pick-body">
          <span class="seg-quote">“${esc(seg.text.length > 140 ? seg.text.slice(0, 140) + '…' : seg.text)}”</span>
          <span class="seg-meta">${esc(scripts[seg.scriptId]?.participant || seg.scriptId)}, para ${seg.turn + 1}
            ${codes.map((c) => `<span class="chip chip-sm" style="--c:${c.color}">${esc(c.label)}</span>`).join('')}
            ${seg.flag ? `<span class="chip chip-sm chip-flag">${icon('flag')} doesn’t fit</span>` : ''}</span>
        </span></label></li>`;
  };

  const drawLinks = () => {
    const s = store.getState();
    const m = s.memos[st.memoId];
    const q = ($('#segq', body)?.value || '').toLowerCase();
    const list = s.segments.filter((g) => !q || g.text.toLowerCase().includes(q)
      || g.codeIds.some((id) => (store.resolveCode(id)?.label || '').toLowerCase().includes(q)));
    $('.linked-count', body).textContent = `${m.linkedSegmentIds.length} linked`;
    $('.seg-picks', body).innerHTML = list.length
      ? list.map((g) => segLine(g, m.linkedSegmentIds.includes(g.id))).join('')
      : `<li class="muted small">${s.segments.length ? 'No segments match.' : 'Code some of Script A or B first, then link segments here.'}</li>`;
  };

  const m = store.getState().memos[st.memoId];
  body.innerHTML = `
    <div class="memo">
      <div class="memo-main">
        <div class="prompts" aria-label="Prompts">
          <p class="small muted">Prompts. Select one to add it to your memo.</p>
          ${st.prompts.map((p) => `<button class="prompt" type="button" data-prompt="${esc(p)}">${icon('plus')} ${esc(p)}</button>`).join('')}
        </div>
        <label class="sr-only" for="memo-body">Memo</label>
        <textarea id="memo-body" class="input memo-text" placeholder="Start with what you noticed…">${esc(m.body)}</textarea>
        <p class="wc small muted" aria-live="polite">${words(m.body)} words</p>
      </div>
      <aside class="memo-side">
        <div class="memo-side-head"><h2>Evidence</h2><span class="linked-count small muted"></span></div>
        <label class="sr-only" for="segq">Search your coded segments</label>
        <input id="segq" class="input input-sm" placeholder="Search segments or codes">
        <ul class="seg-picks"></ul>
      </aside>
    </div>`;
  drawLinks();
  const ta = $('#memo-body', body);
  ta.addEventListener('input', () => {
    $('.wc', body).textContent = `${words(ta.value)} words`;
    store.update((s) => { s.memos[st.memoId].body = ta.value; s.memos[st.memoId].at = store.now(); }, { silent: true });
  });
  $('#segq', body).addEventListener('input', drawLinks);
  body.addEventListener('click', (e) => {
    const p = e.target.closest('[data-prompt]');
    if (!p) return;
    const add = (ta.value.trim() ? '\n\n' : '') + p.dataset.prompt + '\n';
    ta.value = ta.value.replace(/\s+$/, '') + add;
    ta.dispatchEvent(new Event('input'));
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  });
  body.addEventListener('change', (e) => {
    const id = e.target.dataset.link;
    if (!id) return;
    store.update((s) => {
      const L = s.memos[st.memoId].linkedSegmentIds;
      const k = L.indexOf(id);
      if (e.target.checked && k < 0) L.push(id);
      if (!e.target.checked && k >= 0) L.splice(k, 1);
    }, { silent: true });
    $('.linked-count', body).textContent = `${store.getState().memos[st.memoId].linkedSegmentIds.length} linked`;
  });
}

// ===== Print / portfolio =================================================================

async function print(root) {
  root.classList.add('view-print');
  const s = store.getState();
  const { quickcheck: qc, study } = getContent();
  const scripts = Object.fromEntries(await Promise.all(['A', 'B'].map(async (id) => [id, await getScript(id)])));
  const code = (id) => store.resolveCode(id);
  const segsFor = (sid) => s.segments.filter((g) => g.scriptId === sid).sort((a, b) => a.turn - b.turn || a.start - b.start);
  const memo1 = s.memos['memo-1'];
  const codesUsed = (cid) => s.segments.filter((g) => g.codeIds.some((id) => code(id)?.id === cid)).length;

  root.innerHTML = `
    <div class="print-bar no-print">
      <a class="btn btn-quiet" href="#/">${icon('arrowLeft')} Dashboard</a>
      <button class="btn btn-primary" onclick="window.print()">${icon('printer')} Print or save as PDF</button>
    </div>
    <article class="portfolio">
      <header class="pf-head">
        <h1>Coding Workbook</h1>
        <p>${esc(s.identity.name)} · Class ${esc(s.identity.classCode)} · Printed ${fmtTime(new Date().toISOString())}</p>
        <p class="muted">${esc(study.title)}. RQ: ${esc(study.researchQuestion)}</p>
      </header>

      <section><h2>1.1 Quick check</h2>
        ${qc.questions.map((q, i) => {
          const a = s.answers[q.id]?.value;
          const txt = q.type === 'choice' ? (a != null ? q.options[a] : '') : a;
          return `<div class="pf-q"><h3>${i + 1}. ${esc(q.prompt)}</h3><p>${txt ? esc(txt) : '<span class="muted">No answer</span>'}</p></div>`;
        }).join('')}
      </section>

      <section><h2>1.2 Jottings on Script A</h2>
        ${s.jottings.filter((j) => j.text.trim()).length
          ? `<table class="table"><thead><tr><th>Para</th><th>Jotting</th></tr></thead><tbody>${s.jottings.filter((j) => j.text.trim()).sort((a, b) => a.turn - b.turn).map((j) => `<tr><td>${j.turn + 1}</td><td>${esc(j.text)}</td></tr>`).join('')}</tbody></table>`
          : '<p class="muted">No jottings.</p>'}
      </section>

      <section><h2>Codebook</h2>
        <table class="table pf-codebook"><thead><tr><th>Code</th><th>Definition</th><th>Use when</th><th>Don’t use when</th><th>Uses</th></tr></thead>
        <tbody>${store.activeCodes(s).map((c) => `<tr><td><span class="chip chip-sm" style="--c:${c.color}">${esc(c.label)}</span><div class="small muted">${esc(c.type || '')}${c.origin === 'student' ? ' · added by me' : ''}</div></td><td>${esc(c.definition || '')}</td><td>${esc(c.whenUse || '')}</td><td>${esc(c.whenNot || '')}</td><td>${codesUsed(c.id)}</td></tr>`).join('')}</tbody></table>
      </section>

      ${['A', 'B'].map((sid) => `
        <section><h2>Coded segments: ${esc(scripts[sid].title)}</h2>
          ${segsFor(sid).length ? `<table class="table"><thead><tr><th>Para</th><th>Segment</th><th>Codes</th></tr></thead><tbody>
            ${segsFor(sid).map((g) => `<tr><td>${g.turn + 1}</td><td>“${esc(g.text)}”</td><td>${g.codeIds.map(code).filter(Boolean).map((c) => esc(c.label)).join(', ')}${g.flag ? ' <em>(doesn’t fit)</em>' : ''}</td></tr>`).join('')}
          </tbody></table>` : '<p class="muted">Not coded yet.</p>'}
        </section>`).join('')}

      <section><h2>2.3 Comparison${s.compare.A?.partnerName ? ` with ${esc(s.compare.A.partnerName)}` : ''}</h2>
        ${(s.compare.A?.rows || []).filter((r) => r.para).length ? `<table class="table"><thead><tr><th>Para</th><th>My codes</th><th>Partner’s codes</th><th>Agreement</th><th>Why</th><th>Change</th></tr></thead><tbody>
          ${s.compare.A.rows.filter((r) => r.para).map((r) => {
            const mine = [...new Set(s.segments.filter((g) => g.scriptId === 'A' && g.turn === Number(r.para) - 1).flatMap((g) => g.codeIds.map(code)).filter(Boolean).map((c) => c.label))].join(', ');
            return `<tr><td>${esc(r.para)}</td><td>${esc(mine)}</td><td>${esc(r.partnerCodes)}</td><td>${esc(r.agreement)}</td><td>${esc(r.why)}</td><td>${esc(r.change)}</td></tr>`;
          }).join('')}</tbody></table>` : ''}
        ${s.compare.A?.notes ? `<p class="pre">${esc(s.compare.A.notes)}</p>` : ''}
        ${!(s.compare.A?.rows || []).some((r) => r.para) && !s.compare.A?.notes ? '<p class="muted">Not done yet.</p>' : ''}
      </section>

      <section><h2>2.6 Memo 1</h2>
        ${memo1?.body?.trim() ? `<p class="pre">${esc(memo1.body)}</p>
          ${memo1.linkedSegmentIds.length ? `<h3>Linked evidence</h3><ul>${memo1.linkedSegmentIds.map((id) => s.segments.find((g) => g.id === id)).filter(Boolean).map((g) => `<li>“${esc(g.text)}” (${esc(scripts[g.scriptId]?.participant || g.scriptId)}, para ${g.turn + 1})</li>`).join('')}</ul>` : ''}`
          : '<p class="muted">Not written yet.</p>'}
      </section>

      <section><h2>Codebook change log</h2>
        ${s.codebook.log.length ? `<table class="table"><thead><tr><th>When</th><th>Change</th><th>Reason</th></tr></thead><tbody>
          ${s.codebook.log.map((l) => `<tr><td>${fmtTime(l.at)}</td><td>${esc(l.detail)}</td><td>${esc(l.reason || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No changes yet.</p>'}
      </section>
    </article>`;
}

export const views = { join, dashboard, step, print };
