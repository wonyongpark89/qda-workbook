import * as store from './store.js';
import { esc, $, fmtTime, getJSON } from './util.js';
import { icon } from './icons.js';
import { views } from './views.js';

const content = {};
export const getContent = () => content;

async function loadContent() {
  const [study, steps, codebook, quickcheck, tactics] = await Promise.all([
    getJSON('content/study.json'),
    getJSON('content/steps.json'),
    getJSON('content/codebook.json'),
    getJSON('content/quickcheck.json'),
    getJSON('content/tactics.json'),
  ]);
  Object.assign(content, { study, steps, codebook, quickcheck, tactics });
  content.allSteps = steps.parts.flatMap((p) => p.steps.map((s) => ({ ...s, part: p })));
}

export const getScript = (id) => getJSON(`content/scripts/${id}.json`);

// ---- top bar ---------------------------------------------------------------------

function renderTopbar() {
  const s = store.getState();
  const bar = $('#topbar');
  if (!s) { bar.innerHTML = `<a class="brand" href="#/">${brand()}</a>`; return; }
  bar.innerHTML = `
    <a class="brand" href="#/" aria-label="Workbook home">${brand()}</a>
    <div class="topbar-right">
      <span class="who" title="Signed in on this device">${esc(s.identity.name)} <span class="who-code">${esc(s.identity.classCode)}</span></span>
      <span class="save-state" id="saveState" role="status" aria-live="polite">${statusText(store.syncStatus)}</span>
      <a class="btn btn-quiet" href="#/print" title="Print or save as PDF">${icon('printer')}<span>Print</span></a>
      <button class="btn btn-quiet btn-icon" data-act="signout" title="Switch person (your work stays saved in this browser)" aria-label="Switch person">${icon('logout')}</button>
    </div>`;
}

export function statusText(st) {
  if (!store.REMOTE) return 'Saved in this browser';
  switch (st.kind) {
    case 'saving': return 'Saving…';
    case 'saved': return 'Saved ' + fmtTime(st.at);
    case 'offline': return 'Offline: saved in this browser, will retry';
    case 'error': return st.message || 'Not saved to the server';
    default: return 'Saved';
  }
}

const brand = () => `<span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span class="brand-name">Coding Workbook</span>`;

// Inline notice bar under the top bar (no modal dialogs).
export function notice(html, kind = 'info', action) {
  const el = $('#notice');
  el.className = `notice is-${kind}`;
  el.innerHTML = `<div class="notice-inner"><p>${html}</p>
    ${action ? `<button class="btn btn-primary btn-sm" data-n="go">${esc(action.label)}</button>` : ''}
    <button class="btn btn-quiet btn-sm" data-n="close">${action ? 'Cancel' : 'Dismiss'}</button></div>`;
  el.hidden = false;
  el.querySelector('[data-n="close"]').onclick = () => { el.hidden = true; };
  if (action) el.querySelector('[data-n="go"]').onclick = () => { el.hidden = true; action.run(); };
  if (kind === 'info') { clearTimeout(el._t); el._t = setTimeout(() => { el.hidden = true; }, 6000); }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'signout') {
    store.signOut();
    location.hash = '#/join';
  }
});

// ---- router -----------------------------------------------------------------------

let cleanup = null;

export function route() {
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  const hash = location.hash.replace(/^#\/?/, '');
  const [name, arg] = hash.split('/');
  const s = store.getState();
  const root = $('#view');
  renderTopbar();

  if (name === 'tutor') {
    root.innerHTML = ''; root.className = 'view view-tutor';
    $('#topbar').innerHTML = `<a class="brand" href="#/">${brand()}</a><div class="topbar-right"><span class="who">Tutor</span></div>`;
    const r = views.tutor(root);
    if (r instanceof Promise) r.then((c) => { cleanup = c; }).catch(showError); else cleanup = r;
    return;
  }
  if (!s && name !== 'join') { location.replace('#/join'); return; }
  if (s && name === 'join') { location.replace('#/'); return; }

  let view = views.dashboard;
  let param = null;
  if (name === 'join') view = views.join;
  else if (name === 'step' && arg) { view = views.step; param = decodeURIComponent(arg); }
  else if (name === 'print') view = views.print;

  root.innerHTML = '';
  root.className = 'view';
  window.scrollTo(0, 0);
  const r = view(root, param);
  cleanup = r instanceof Promise ? null : r;
  if (r instanceof Promise) r.then((c) => { cleanup = c; }).catch(showError);
  const h1 = root.querySelector('h1');
  if (h1) { h1.setAttribute('tabindex', '-1'); }
}

function showError(e) {
  console.error(e);
  $('#view').innerHTML = `<div class="empty"><h1>Something went wrong</h1><p>${esc(e.message || String(e))}</p><p><a class="btn" href="#/">Back to the dashboard</a></p></div>`;
}

store.onStatus((st) => {
  const el = $('#saveState');
  if (el) { el.textContent = statusText(st); el.dataset.kind = st.kind; }
  if (st.kind === 'error') notice(esc(st.message || 'Your work could not be saved to the server.'), 'error');
});
window.addEventListener('online', () => store.flush());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.flush(); });

window.addEventListener('hashchange', route);
window.addEventListener('beforeunload', () => store.flush());

(async function start() {
  try {
    await loadContent();
  } catch (e) {
    $('#view').innerHTML = `<div class="empty"><h1>The workbook could not load</h1><p>${esc(e.message)}</p><p>If you opened the file directly from your computer, it needs to be served from a web address (for example GitHub Pages).</p></div>`;
    return;
  }
  await store.resume();
  route();
})();
