import * as store from './store.js';
import { esc, $, $$, fmtTime, download, pickFile, getJSON } from './util.js';
import { icon } from './icons.js';
import { views } from './views.js';

const content = {};
export const getContent = () => content;

async function loadContent() {
  const [study, steps, codebook, quickcheck] = await Promise.all([
    getJSON('content/study.json'),
    getJSON('content/steps.json'),
    getJSON('content/codebook.json'),
    getJSON('content/quickcheck.json'),
  ]);
  Object.assign(content, { study, steps, codebook, quickcheck });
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
      <span class="save-state" id="saveState" role="status" aria-live="polite">Saved ${fmtTime(s.updatedAt)}</span>
      <button class="btn btn-quiet" data-act="export" title="Download your workbook as a file">${icon('download')}<span>Save file</span></button>
      <button class="btn btn-quiet" data-act="import" title="Open a workbook file">${icon('upload')}<span>Load file</span></button>
      <a class="btn btn-quiet" href="#/print" title="Print or save as PDF">${icon('printer')}<span>Print</span></a>
      <button class="btn btn-quiet btn-icon" data-act="signout" title="Sign out on this device" aria-label="Sign out">${icon('logout')}</button>
    </div>`;
}

const brand = () => `<span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span class="brand-name">Coding Workbook</span>`;

export function exportFile() {
  const s = store.getState();
  store.flush();
  const safe = (x) => x.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
  download(`workbook-${safe(s.identity.classCode)}-${safe(s.identity.name)}.json`, store.exportJSON());
  notice('Workbook file downloaded. Keep it somewhere safe, or load it on another device.');
}

export async function importFile() {
  const f = await pickFile();
  if (!f) return;
  let data;
  try { data = store.parseImport(f.text); }
  catch (e) { notice(e.message || 'That file could not be read.', 'error'); return; }
  const cur = store.getState();
  const go = () => { store.replaceWith(data); notice(`Loaded the workbook of ${data.identity.name} (${data.identity.classCode}).`); route(); };
  if (!cur) return go();
  const same = cur.identity.classCode === data.identity.classCode && cur.identity.name.toLowerCase() === data.identity.name.toLowerCase();
  notice(
    same
      ? `Replace the work open now with the copy in “${esc(f.name)}” (saved ${fmtTime(data.updatedAt)})?`
      : `“${esc(f.name)}” belongs to ${esc(data.identity.name)} (${esc(data.identity.classCode)}). Open it instead of your own workbook? Yours stays saved in this browser. To compare with a partner, use step 2.3 instead.`,
    'confirm',
    { label: 'Replace', run: go }
  );
}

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
  if (act === 'export') exportFile();
  if (act === 'import') importFile();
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

store.subscribe(() => {
  const el = $('#saveState');
  if (el) el.textContent = 'Saved ' + fmtTime(new Date().toISOString());
});

window.addEventListener('hashchange', route);
window.addEventListener('beforeunload', () => store.flush());

(async function start() {
  try {
    await loadContent();
  } catch (e) {
    $('#view').innerHTML = `<div class="empty"><h1>The workbook could not load</h1><p>${esc(e.message)}</p><p>If you opened the file directly from your computer, it needs to be served from a web address (for example GitHub Pages).</p></div>`;
    return;
  }
  store.resume();
  route();
})();
