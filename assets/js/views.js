import * as store from './store.js';
import { esc, $, $$, fmtTime } from './util.js';
import { icon } from './icons.js';
import { getContent, notice, route } from './app.js';
import { coding, compare } from './coding-views.js';
import { reviseView } from './codebook-views.js';
import { partViews } from './part-views.js';
import { portfolioHTML } from './portfolio.js';
import { allScripts } from './analysis.js';
import { tutorView } from './tutor.js';

const phaseLabel = (p) => getContent().steps.phases[p] || p;
const isDone = (id) => !!store.getState().progress[id]?.done;
export const isLocked = (partId) => !!store.getLocks()[partId];
// A step opens once the one before it is complete, in a part the tutor has opened.
// The tutor can let a student through, who then takes the steps in any order.
const isOpen = ({ id }) => {
  const all = getContent().allSteps;
  const i = all.findIndex((x) => x.id === id);
  const st = all[i], prev = all[i - 1];
  if (isLocked(st.part.id)) return false;
  return !prev || isDone(prev.id) || isDone(st.id) || store.isLetThrough();
};
const stepName = (st) => (st.id === '0' ? '' : `${st.id} `) + st.title;

// ===== Join ==========================================================================

function join(root) {
  root.classList.add('view-join');
  root.innerHTML = `
    <section class="join">
      <div class="join-intro">
        <p class="join-course">EDUC6530 · Qualitative data analysis</p>
        <h1>Read two interviews and make sense of what people say</h1>
        <p class="lede">You label the parts that matter, group your labels into themes, and check what you think you found.</p>
        <figure class="sheet" aria-label="The start of Mina’s interview, with one phrase highlighted and an empty space for its code">
          <p class="sheet-who">Interviewer</p>
          <p class="sheet-q">Can you tell me what it is like for you when you have to speak in English in seminars?</p>
          <p class="sheet-who">Mina</p>
          <div class="sheet-row">
            <p class="sheet-a">Honestly, it is <mark class="hi">the most stressful part of my week</mark>. Before the seminar I read everything, I make notes, I even write down questions.</p>
            <span class="sheet-code">Your code</span>
          </div>
        </figure>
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
        ${store.REMOTE ? `<div class="field">
          <label for="pin">PIN</label>
          <input id="pin" class="input" name="pin" type="password" inputmode="numeric" autocomplete="current-password" minlength="4" maxlength="12" required placeholder="At least 4 digits">
          <p class="hint" style="margin:0">First time? Choose a PIN now and remember it. You’ll need it to open your workbook on any computer.</p>
        </div>` : ''}
        <p class="form-error" role="alert" hidden></p>
        <button class="btn btn-primary btn-lg" type="submit">Open my workbook ${icon('arrowRight')}</button>
        <p class="join-note">${store.REMOTE
          ? 'Your work is saved to the course server as you go, so you can carry on from any computer with the same class code, name and PIN. Your tutor can see your work.'
          : 'Your work is saved in this browser on this device. Use the same computer and browser each time, and enter the same class code and name to carry on. To keep a copy, use <strong>Print</strong> to save a PDF.'}</p>
      </form>
    </section>
    <p class="tutor-link"><a href="#/tutor">Tutor view</a></p>`;
  const form = $('form', root);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cc = form.cc.value.trim(), nm = form.nm.value.trim(), pin = form.pin?.value.trim() || '';
    const err = $('.form-error', root);
    const fail = (msg, el) => { err.textContent = msg; err.hidden = false; el?.focus(); };
    if (!cc) return fail('Enter the class code your tutor gave you.', form.cc);
    if (!nm) return fail('Enter your name so your tutor can find your work.', form.nm);
    if (store.REMOTE && pin.length < 4) return fail('Enter a PIN of at least 4 digits.', form.pin);
    const btn = $('button[type=submit]', form);
    btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    err.hidden = true;
    try {
      const { resumed } = await store.signIn(cc, nm, pin);
      location.hash = '#/';
      if (resumed) notice('Your saved work is open.');
    } catch (ex) {
      const msgs = {
        bad_pin: 'That PIN doesn’t match the one set for this name. Check your name is spelled the same as before, or ask your tutor to reset your PIN.',
        no_class: 'That class code isn’t recognised. Check it with your tutor.',
        pin_required: 'Enter a PIN of at least 4 digits.',
        network: 'The course server can’t be reached. Check your internet connection and try again.',
      };
      fail(msgs[ex.code] || 'Something went wrong. Try again.', ex.code === 'bad_pin' ? form.pin : ex.code === 'no_class' ? form.cc : null);
    } finally { btn.disabled = false; btn.removeAttribute('aria-busy'); }
  });
  form.cc.focus();
}

// ===== Dashboard ======================================================================

function dashboard(root) {
  if (store.REMOTE && !root.dataset.refreshed) {
    const before = JSON.stringify(store.getLocks());
    store.refreshLocks().then((l) => { if (JSON.stringify(l) !== before && location.hash.replace(/^#\/?/, '') === '') { root.dataset.refreshed = '1'; dashboard(root); } });
  }
  const s = store.getState();
  const { steps } = getContent();
  const all = getContent().allSteps.filter((x) => !isLocked(x.part.id));
  const done = all.filter((st) => isDone(st.id)).length;
  const next = all.find((st) => !isDone(st.id) && isOpen(st));
  const last = all.find((x) => x.id === s.lastStep && isOpen(x));
  const resumeId = (last && !isDone(last.id) ? last : next || last)?.id;
  const resumeStep = all.find((x) => x.id === resumeId);

  const stepRow = (st) => (!isOpen(st) ? `
    <li>
      <div class="step-row is-shut">
        <span class="step-status" role="img" aria-label="Opens when you complete the step before it">${icon('lock')}</span>
        <span class="step-id">${st.id}</span>
        <span class="step-title">${esc(st.title)}</span>
        <span class="step-min">${st.minutes} min</span>
      </div>
    </li>` : `
    <li>
      <a class="step-row${isDone(st.id) ? ' is-done' : ''}${st.id === resumeId ? ' is-here' : ''}" href="#/step/${st.id}">
        <span class="step-status" role="img" aria-label="${isDone(st.id) ? 'Done' : 'Not done'}">${isDone(st.id) ? icon('check') : ''}</span>
        <span class="step-id">${st.id === '0' ? '' : st.id}</span>
        <span class="step-title"><span${st.id === resumeId ? ' class="hi"' : ''}>${esc(st.title)}</span></span>
        <span class="step-min">${st.minutes} min</span>
      </a>
    </li>`);

  const codes = store.activeCodes(s);

  root.innerHTML = `
    <div class="dash">
      <header class="dash-head">
        <div>
          <h1>${esc(s.identity.name)}’s workbook</h1>
          <p class="muted">Class ${esc(s.identity.classCode)}, ${done} of ${all.length} steps done</p>
        </div>
        ${resumeStep ? `<a class="btn btn-primary btn-lg" href="#/step/${resumeStep.id}">${s.lastStep ? 'Resume' : 'Start'}: ${esc(resumeStep.id === '0' ? '' : resumeStep.id + ' ')}${esc(resumeStep.title)} ${icon('arrowRight')}</a>` : ''}
      </header>

      <div class="dash-grid">
        <div class="parts">
          ${steps.parts.map((p) => `
            <section class="part${isLocked(p.id) ? ' is-locked' : ''}">
              <div class="part-head">
                <h2>${p.id === '0' ? '' : `Part ${p.id}: `}${esc(p.title)}</h2>
                <p>${esc(p.summary)}</p>
              </div>
              ${isLocked(p.id)
                ? `<p class="part-locked">${icon('lock')} Your tutor will open this part when it’s time</p>`
                : `<ol class="step-list">${p.steps.map(stepRow).join('')}</ol>`}
            </section>`).join('')}
        </div>

        <aside class="dash-side">
          <section class="side-block my-codebook">
            <h2>Your codes</h2>
            ${codes.length
              ? `<ul class="mine">${codes.map((c) => `<li><span class="mcode" style="--c:${c.color}">${esc(c.label)}</span></li>`).join('')}</ul>
                 <p class="muted small">${codes.length} code${codes.length === 1 ? '' : 's'} on ${s.segments.length} passage${s.segments.length === 1 ? '' : 's'}</p>`
              : '<p class="muted">None yet. You make your first ones in <a href="#/step/1.1">1.1 First codes</a>, and they collect here.</p>'}
          </section>
          <section class="side-block">
            <h2>Saving your work</h2>
            ${store.REMOTE
              ? `<p>Your work saves as you go. Open it on any computer with your class code, name and PIN.</p>
                 <p>Your tutor can see your workbook and may show parts of it in class, without your name if you prefer.</p>`
              : `<p>Your work saves in this browser only, last at ${fmtTime(s.updatedAt)}. Come back to the same computer and browser. Clearing browser data or using a private window will lose it.</p>`}
            <a class="btn" href="#/print">${icon('printer')} Print or save as PDF</a>
          </section>
        </aside>
      </div>
    </div>`;
}

// ===== Step shell =====================================================================

// One task, one place to work, one next button. Everything else waits behind a link.
function focusShell(root, st, bodyHTML) {
  const all = getContent().allSteps;
  const i = all.findIndex((x) => x.id === st.id);
  const prev = all[i - 1], next = all[i + 1];
  const steps = st.part.steps;
  const person = getContent().study.participants.find((x) => String(x.script) === String(st.script));
  const goesOn = next && !isLocked(next.part.id);
  const label = goesOn ? (isDone(st.id) ? 'Next step' : 'Done, next step') : (isDone(st.id) ? 'Back to the dashboard' : 'Done');
  const after = goesOn ? `#/step/${next.id}` : '#/';
  const labelHTML = (text, arrow) => `${text}${arrow ? ` ${icon('arrowRight')}` : ''}`;
  root.innerHTML = `
    <div class="step is-focus">
      <header class="focus-head">
        <div><p class="focus-count">${steps.length > 1 ? `Step ${steps.findIndex((x) => x.id === st.id) + 1} of ${steps.length}` : esc(phaseLabel(st.phase))}</p><h1>${esc(st.title)}</h1></div>
        <details class="tip"><summary>About</summary><div class="tip-body">
          ${person ? `<p>${esc(person.name)}: first language ${esc(person.firstLanguage)}, ${esc(person.programme)}, ${esc(person.time)}.</p>` : ''}
          <p>This step takes about ${st.minutes} minutes.</p>
          ${st.reading ? `<p>Reading: ${esc(st.reading)}</p>` : ''}
        </div></details>
      </header>
      <div class="guide">
        <p class="guide-line" role="status"><span class="guide-text hi">${esc(st.guide[0].text)}</span></p>
        <details class="tip"><summary>Need help?</summary><div class="tip-body">
          ${st.instructions.map((t) => `<p>${esc(t)}</p>`).join('')}
          ${st.prompts && !st.turns ? `<p>Stuck? Ask yourself:</p><ul>${st.prompts.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>` : ''}
        </div></details>
      </div>
      <div class="step-body">${bodyHTML}</div>
      <footer class="step-foot">
        ${prev ? `<a class="btn btn-quiet" data-back href="#/step/${prev.id}">${icon('arrowLeft')} Back</a>` : '<span></span>'}
        <a class="foot-skip" data-skip href="${after}" hidden></a>
        <a class="btn btn-primary btn-lg" data-next href="${after}">${labelHTML(label, goesOn)}</a>
      </footer>
    </div>`;

  // A step with several pages takes over the two footer links until its last page.
  let own = {};
  const nextLink = $('[data-next]', root), backLink = $('[data-back]', root), skipLink = $('[data-skip]', root);
  // The first thing in st.needs that the student has not done yet, or nothing once the step is complete.
  let counts = {};
  const missing = () => (isDone(st.id) ? null : (st.needs || []).find((x) => Object.entries(x).some(([k, v]) => k !== 'text' && (counts[k] || 0) < v)));
  const gated = () => !own.next || own.gate;
  const showReady = () => nextLink.classList.toggle('is-waiting', gated() && !!missing());
  const finish = (e) => {
    const m = missing();
    if (m) { e.preventDefault(); shell.say(m.text, true); } else if (!isDone(st.id)) store.markDone(st.id, true);
  };
  nextLink.addEventListener('click', (e) => {
    if (!own.next) return finish(e);
    e.preventDefault();
    const m = own.gate && missing();
    if (m) shell.say(m.text, true); else own.next();
  });
  skipLink.addEventListener('click', finish);
  backLink?.addEventListener('click', (e) => { if (own.back) { e.preventDefault(); own.back(); } });
  const tips = [...root.querySelectorAll('.tip')];
  root.querySelector('.step').addEventListener('click', (e) => tips.forEach((d) => { if (!d.contains(e.target)) d.open = false; }));
  tips.forEach((d) => d.addEventListener('keydown', (e) => { if (e.key === 'Escape') { d.open = false; d.querySelector('summary').focus(); } }));
  const line = $('.guide-text', root);
  const shell = {
    say(text, warn = false) {
      if (line.textContent !== text) line.textContent = text;
      line.classList.toggle('is-warn', warn);
      line.classList.toggle('hi', !warn);
    },
    // Shows the last line in st.guide whose numbers have all been reached.
    guide(now) {
      counts = now;
      showReady();
      const g = st.guide.filter((x) => Object.entries(x).every(([k, v]) => k === 'text' || (counts[k] || 0) >= v)).pop();
      if (g) shell.say(g.text.replace('{n}', counts.n));
    },
    nav(o) {
      own = o;
      nextLink.innerHTML = o.next ? labelHTML(o.label, true) : labelHTML(label, goesOn);
      showReady();
      skipLink.hidden = !o.skip;
      skipLink.textContent = o.skip || '';
    },
  };
  showReady();
  return { body: $('.step-body', root), shell };
}

// The tutor may have opened a closed step since this student's page loaded.
function waitForTutor(st) {
  if (!store.REMOTE) return;
  const was = isLocked(st.part.id);
  store.refreshLocks().then(() => { if ((isOpen(st) || isLocked(st.part.id) !== was) && location.hash === `#/step/${st.id}`) route(); });
}

function step(root, id) {
  const st = getContent().allSteps.find((x) => x.id === id);
  if (!st) { root.innerHTML = `<div class="empty"><h1>That step doesn’t exist</h1><p><a class="btn" href="#/">Back to the dashboard</a></p></div>`; return; }
  if (isLocked(st.part.id)) { waitForTutor(st); root.innerHTML = `<div class="empty"><h1>Part ${st.part.id} isn’t open yet</h1><p>Your tutor will open it when it’s time.</p><p><a class="btn" href="#/">Back to the dashboard</a></p></div>`; return; }
  if (!isOpen(st)) {
    waitForTutor(st);
    const todo = getContent().allSteps.find((x) => !isDone(x.id) && isOpen(x));
    root.innerHTML = `<div class="empty"><h1>${esc(st.title)} isn’t open yet</h1><p>Each step opens when you complete the one before it. ${todo ? `Your next step is “${esc(stepName(todo))}”.` : ''}</p><p><a class="btn btn-primary" href="#/${todo ? `step/${todo.id}` : ''}">${todo ? "Go to your next step" : 'Back to the dashboard'}</a></p></div>`;
    return;
  }
  store.update((s) => { s.lastStep = id; }, { silent: true });
  root.classList.add(`kind-${st.kind}`);
  const { body, shell } = focusShell(root, st, '<div class="loading" aria-busy="true"><span></span><span></span><span></span></div>');
  const kinds = { brief, coding, compare, revise: reviseView, ...partViews };
  return kinds[st.kind](body, st, shell);
}

// ===== Part 0: brief ===================================================================

function brief(body) {
  const { study } = getContent();
  const all = getContent().allSteps;
  const nodes = study.model.nodes;
  body.innerHTML = `
    <section class="brief">
      <div class="rq">
        <h2>Research questions</h2>
        <ol class="rq-list">${study.researchQuestions.map((q, i) => `<li><span class="rq-n">RQ${i + 1}</span> <span class="rq-text">${esc(q)}</span></li>`).join('')}</ol>
      </div>
      <div class="brief-design">
        <h2>The study</h2>
        <p>${esc(study.design)}</p>
        <p class="callout">${esc(study.note)}</p>
      </div>

      <div class="brief-people">
        <h2>The two students</h2>
        <table class="table people">
          <thead><tr><th scope="col">Transcript</th><th scope="col">Student</th><th scope="col">First language</th><th scope="col">Programme</th><th scope="col">Time in the UK</th></tr></thead>
          <tbody>${study.participants.map((p) => `
            <tr><td><span class="script-tag">${p.script}</span></td><th scope="row">${esc(p.name)}</th><td>${esc(p.firstLanguage)}</td><td>${esc(p.programme)}</td><td>${esc(p.time)}</td></tr>`).join('')}
          </tbody>
        </table>
        <p class="muted small">You code both transcripts in Session 1, and use them to build and check a claim in Session 2.</p>
      </div>

      <div class="model-wrap">
        <h2>How the analysis works</h2>
        <p class="muted">${esc(study.model.caption)}. Click a part of the diagram.</p>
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
      ${links.length ? `<p class="model-steps">Where you do this: ${links.map((x) => (isOpen(x) ? `<a href="#/step/${x.id}">${esc(stepName(x))}</a>` : `<span>${esc(stepName(x))}</span>`)).join('')}</p>` : ''}`;
  }));
}


// ===== Print / portfolio =================================================================

async function print(root) {
  root.classList.add('view-print');
  const scripts = await allScripts();
  root.innerHTML = `
    <div class="print-bar no-print">
      <a class="btn btn-quiet" href="#/">${icon('arrowLeft')} Dashboard</a>
      <button class="btn btn-primary" data-print>${icon('printer')} Print or save as PDF</button>
    </div>
    ${portfolioHTML(store.getState(), scripts, getContent())}`;
  $('[data-print]', root).onclick = () => window.print();
}

export const views = { join, dashboard, step, print, tutor: tutorView };
