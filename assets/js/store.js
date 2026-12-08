// Workbook state and persistence.
//
// All student work lives in one JSON document (see emptyState). Today it is
// saved to localStorage; later a remote adapter (e.g. Supabase) can implement
// the same three methods (load, save, list) keyed by classCode + name.

export const SCHEMA_VERSION = 1;
const PREFIX = 'qdaw:v1:';
const CURRENT = 'qdaw:current';

export const uid = (p = 'x') =>
  p + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

export const now = () => new Date().toISOString();

const keyFor = (classCode, name) =>
  PREFIX + classCode.trim().toUpperCase() + ':' + name.trim().toLowerCase().replace(/\s+/g, ' ');

export function emptyState(classCode, name, starterCodes) {
  return {
    schema: SCHEMA_VERSION,
    identity: {
      studentId: uid('stu'),
      classCode: classCode.trim().toUpperCase(),
      name: name.trim(),
      joinedAt: now(),
    },
    lastStep: null,
    progress: {},          // stepId -> { done: bool, at }
    answers: {},           // quick-check answers: qid -> { value, at }
    jottings: [],          // { id, scriptId, turn, text, at }
    codebook: {
      codes: starterCodes.map((c) => ({
        ...c,
        origin: 'starter',
        status: 'active',  // active | retired | merged
        mergedInto: null,
        whenUse: '',
        whenNot: '',
        exampleSegmentId: null,
      })),
      log: [],             // { id, at, action, codeId, detail, reason }
    },
    segments: [],          // { id, scriptId, start, end, text, codeIds[], flag, at }
    compare: {},           // scriptId -> { partnerName, notes }
    memos: {},             // memoId -> { body, linkedSegmentIds[], at }
    updatedAt: now(),
  };
}

// ---- adapter: localStorage -------------------------------------------------
export const localAdapter = {
  load(classCode, name) {
    const raw = localStorage.getItem(keyFor(classCode, name));
    return raw ? JSON.parse(raw) : null;
  },
  save(state) {
    state.updatedAt = now();
    localStorage.setItem(keyFor(state.identity.classCode, state.identity.name), JSON.stringify(state));
    localStorage.setItem(CURRENT, JSON.stringify({ classCode: state.identity.classCode, name: state.identity.name }));
  },
  current() {
    try { return JSON.parse(localStorage.getItem(CURRENT)); } catch { return null; }
  },
  forget() { localStorage.removeItem(CURRENT); },
};

// ---- store -----------------------------------------------------------------
const listeners = new Set();
let state = null;
let saveTimer = null;
let adapter = localAdapter;

export const getState = () => state;
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));

export function setState(next) {
  state = next;
  adapter.save(state);
}

// Mutate through this so every change is saved and listeners notified.
export function update(mutator, { silent = false } = {}) {
  mutator(state);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => adapter.save(state), 150);
  if (!silent) listeners.forEach((fn) => fn(state));
}

export function flush() {
  clearTimeout(saveTimer);
  if (state) adapter.save(state);
}

export function signIn(classCode, name, starterCodes) {
  const existing = adapter.load(classCode, name);
  state = existing || emptyState(classCode, name, starterCodes);
  adapter.save(state);
  return { state, resumed: !!existing };
}

export function resume() {
  const cur = adapter.current();
  if (!cur) return null;
  state = adapter.load(cur.classCode, cur.name);
  return state;
}

export function signOut() {
  flush();
  adapter.forget();
  state = null;
}

// ---- import / export -------------------------------------------------------
export function exportJSON(s = state) {
  return JSON.stringify({ kind: 'qda-workbook', exportedAt: now(), ...s }, null, 2);
}

export function parseImport(text) {
  const data = JSON.parse(text);
  if (data.kind !== 'qda-workbook' || !data.identity || !data.codebook) {
    throw new Error('This file is not a workbook export.');
  }
  if (data.schema > SCHEMA_VERSION) {
    throw new Error('This file was made by a newer version of the workbook. Reload the page and try again.');
  }
  delete data.kind;
  delete data.exportedAt;
  return data;
}

// Replace the current workbook with an imported one (same person on another device).
export function replaceWith(imported) {
  state = imported;
  adapter.save(state);
  listeners.forEach((fn) => fn(state));
}

// ---- domain helpers ----------------------------------------------------------
export function logChange(s, action, codeId, detail, reason) {
  s.codebook.log.push({ id: uid('log'), at: now(), action, codeId, detail, reason: reason || '' });
}

export const activeCodes = (s = state) => s.codebook.codes.filter((c) => c.status === 'active');
export const codeById = (id, s = state) => s.codebook.codes.find((c) => c.id === id);

// Follow merges so segments coded with a merged code show the surviving one.
export function resolveCode(id, s = state) {
  let c = codeById(id, s);
  let guard = 0;
  while (c && c.status === 'merged' && c.mergedInto && guard++ < 20) c = codeById(c.mergedInto, s);
  return c;
}

export function markDone(stepId, done = true) {
  update((s) => { s.progress[stepId] = { done, at: now() }; });
}
