// Workbook state and persistence.
//
// All student work lives in one JSON document (see emptyState). It is always
// cached in localStorage. When Supabase is configured (config.js) it is also
// saved to the server through two database functions that check the
// student's PIN; if the server can't be reached, work stays in the browser and
// is sent when the connection returns.

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const SCHEMA_VERSION = 3;
const PREFIX = 'qdaw:v1:';
const CURRENT = 'qdaw:current';

export const REMOTE = !!(SUPABASE_URL && SUPABASE_KEY);

export const uid = (p = 'x') =>
  p + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
export const now = () => new Date().toISOString();

export const normClass = (c) => c.trim().toUpperCase();
export const normName = (n) => n.trim().toLowerCase().replace(/\s+/g, ' ');
const keyFor = (classCode, name) => PREFIX + normClass(classCode) + ':' + normName(name);

export function emptyState(classCode, name) {
  return ensureShape({
    schema: SCHEMA_VERSION,
    identity: { studentId: uid('stu'), classCode: normClass(classCode), name: name.trim(), joinedAt: now() },
    lastStep: null,
    progress: {},
    answers: {},
    jottings: [],
    codebook: { codes: [], log: [] }, // students make every code themselves
    segments: [],
    compare: {},
    memos: {},
    updatedAt: now(),
  });
}

// Fill in anything an older saved workbook is missing.
export function ensureShape(s) {
  s.schema = SCHEMA_VERSION;
  s.progress ||= {}; s.answers ||= {}; s.jottings ||= []; s.segments ||= []; s.compare ||= {}; s.memos ||= {};
  s.categories ||= [];      // { id, name, codeIds[], note }
  s.straysNote ??= '';
  s.patterns ||= [];        // { id, name, kind, description, codeIds[], history[] }
  s.assertions ||= [];      // { id, text, kind, patternIds[], evidenceIds[], test: { tactics[], decision, reason, revised }, original }
  s.tactics ||= {};         // tacticId -> { on: bool, note }
  s.quality ||= {};         // standardId -> { rating, evidence }
  s.summary ||= { body: '', at: null };
  s.notes ||= {};           // free notes: patternmap, matrix
  dropUntouchedStarters(s);
  return s;
}

// Workbooks made before 30 December 2026 began with six starter codes. Remove the
// ones the student never used or changed; keep any that are part of their work.
function dropUntouchedStarters(s) {
  const touched = new Set([
    ...s.segments.flatMap((g) => g.codeIds),
    ...s.patterns.flatMap((p) => p.codeIds),
    ...s.categories.flatMap((c) => c.codeIds),
    ...s.codebook.codes.map((c) => c.mergedInto),
    ...s.codebook.log.map((l) => l.codeId),
  ]);
  s.codebook.codes = s.codebook.codes.filter((c) => c.origin !== 'starter' || touched.has(c.id) || c.whenUse || c.whenNot);
}

// ---- server (Supabase RPC over fetch) -------------------------------------------

async function rpc(fn, args) {
  const headers = { 'Content-Type': 'application/json', apikey: SUPABASE_KEY };
  if (SUPABASE_KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + SUPABASE_KEY; // legacy anon key
  const r = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers, body: JSON.stringify(args),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    const err = new Error(`Server error ${r.status}`);
    err.detail = t; err.httpStatus = r.status;
    throw err;
  }
  return r.json();
}
export const server = { rpc };

// ---- local cache -------------------------------------------------------------------
const local = {
  load(c, n) { try { return JSON.parse(localStorage.getItem(keyFor(c, n))); } catch { return null; } },
  save(s) { try { localStorage.setItem(keyFor(s.identity.classCode, s.identity.name), JSON.stringify(s)); } catch {} },
  setCurrent(c, n, pin) { try { localStorage.setItem(CURRENT, JSON.stringify({ classCode: c, name: n, pin })); } catch {} },
  current() { try { return JSON.parse(localStorage.getItem(CURRENT)); } catch { return null; } },
  forget() { try { localStorage.removeItem(CURRENT); } catch {} },
  all(classCode) {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k.startsWith(PREFIX + normClass(classCode) + ':')) continue;
      try { out.push(JSON.parse(localStorage.getItem(k))); } catch {}
    }
    return out;
  },
};
export const localAll = local.all;

// ---- store -------------------------------------------------------------------------
const listeners = new Set();
const statusListeners = new Set();
let state = null;
let pin = null;
let locks = {};
let saveTimer = null, retryTimer = null;
let dirty = false;
export let syncStatus = { kind: 'idle', at: null }; // idle | saving | saved | offline | error

const setStatus = (kind, extra = {}) => { syncStatus = { kind, at: now(), ...extra }; statusListeners.forEach((f) => f(syncStatus)); };
export const onStatus = (fn) => (statusListeners.add(fn), () => statusListeners.delete(fn));

export const getState = () => state;
export const getLocks = () => locks;
// Students the tutor has let through can open steps in any order. They are kept beside the part
// locks by the workbook's random id, because everyone in the class can read the locks.
export const LET = 'letThrough';
export const isLetThrough = (l = locks, s = state) => !!l[LET]?.[s?.identity.studentId];
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));

async function pushNow() {
  if (!state) return;
  local.save(state);
  if (!REMOTE) { dirty = false; setStatus('saved'); return; }
  setStatus('saving');
  try {
    const res = await rpc('wb_save', { p_class: state.identity.classCode, p_name: state.identity.name, p_pin: pin, p_data: state });
    if (res.status === 'ok') { dirty = false; setStatus('saved'); }
    else if (res.status === 'bad_pin') setStatus('error', { message: 'The server refused your PIN. Switch person and sign in again.' });
    else if (res.status === 'too_big') setStatus('error', { message: 'Your workbook is too large to save to the server.' });
    else setStatus('error', { message: 'The server could not save (' + res.status + ').' });
  } catch {
    setStatus('offline');
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { if (dirty) pushNow(); }, 15000);
  }
}

// Mutate through this so every change is saved and listeners notified.
export function update(mutator, { silent = false } = {}) {
  mutator(state);
  state.updatedAt = now();
  dirty = true;
  local.save(state);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(pushNow, REMOTE ? 1200 : 150);
  if (!silent) listeners.forEach((fn) => fn(state));
}

export function flush() {
  clearTimeout(saveTimer);
  if (state && dirty) pushNow();
}

/**
 * Sign in. Returns { resumed } or throws Error with .code:
 * 'bad_pin' | 'no_class' | 'pin_required' | 'network'
 */
export async function signIn(classCode, name, pinIn) {
  const c = normClass(classCode);
  if (!REMOTE) {
    const existing = local.load(c, name);
    state = ensureShape(existing || emptyState(c, name));
    pin = null; locks = {};
    local.save(state);
    local.setCurrent(c, name, null);
    return { resumed: !!existing };
  }
  if (!pinIn || pinIn.length < 4) throw Object.assign(new Error('pin'), { code: 'pin_required' });
  let res;
  try { res = await rpc('wb_open', { p_class: c, p_name: name, p_pin: pinIn }); }
  catch { throw Object.assign(new Error('network'), { code: 'network' }); }
  if (res.status === 'no_class' || res.status === 'bad_pin') throw Object.assign(new Error(res.status), { code: res.status });
  pin = pinIn;
  locks = res.locks || {};
  const cached = local.load(c, name);
  let resumed = false;
  if (res.status === 'ok') {
    state = ensureShape(res.data);
    resumed = true;
    // Offline edits made in this browser that never reached the server win.
    if (cached && cached.identity?.studentId === state.identity.studentId && cached.updatedAt > state.updatedAt) {
      state = ensureShape(cached);
      dirty = true;
    }
  } else {
    state = (cached && ensureShape(cached)) || emptyState(c, name);
    resumed = !!cached;
    dirty = true;
  }
  local.save(state);
  local.setCurrent(c, name, pin);
  if (dirty) await pushNow(); else setStatus('saved');
  return { resumed };
}

// Reopen the last workbook on page load (uses the cached copy at once, then refreshes from the server).
export async function resume() {
  const cur = local.current();
  if (!cur) return null;
  const cached = local.load(cur.classCode, cur.name);
  if (!cached) return null;
  state = ensureShape(cached);
  pin = cur.pin;
  if (REMOTE && pin) {
    try {
      const res = await rpc('wb_open', { p_class: cur.classCode, p_name: cur.name, p_pin: pin });
      if (res.status === 'ok') {
        locks = res.locks || {};
        if (res.data.updatedAt > state.updatedAt) { state = ensureShape(res.data); local.save(state); }
        else if (res.data.updatedAt < state.updatedAt) { dirty = true; pushNow(); }
        setStatus(dirty ? 'saving' : 'saved');
      } else if (res.status === 'bad_pin' || res.status === 'no_class') {
        local.forget(); state = null; return null;
      } else if (res.status === 'new') { locks = res.locks || {}; dirty = true; pushNow(); }
    } catch { setStatus('offline'); }
  }
  return state;
}

export async function refreshLocks() {
  if (!REMOTE || !state) return locks;
  try { const r = await rpc('class_locks', { p_class: state.identity.classCode }); if (r && r.status === 'ok') locks = r.locks || {}; } catch {}
  return locks;
}

export function signOut() {
  flush();
  local.forget();
  state = null; pin = null; locks = {};
}

// ---- tutor -----------------------------------------------------------------------------
export const tutor = {
  async list(classCode, pass) {
    if (!REMOTE) return { status: 'ok', locks: {}, workbooks: local.all(classCode).map((d) => ({ name: d.identity.name, data: ensureShape(d), updated_at: d.updatedAt })) };
    const r = await rpc('tutor_list', { p_class: normClass(classCode), p_pass: pass });
    if (r.status === 'ok') r.workbooks = (r.workbooks || []).map((w) => ({ ...w, data: ensureShape(w.data) }));
    return r;
  },
  // Changes the class's current locks, not the copy this page loaded earlier.
  async editLocks(classCode, pass, edit) {
    const cur = await rpc('class_locks', { p_class: normClass(classCode) });
    if (cur.status !== 'ok') return cur;
    const l = cur.locks || {};
    edit(l);
    const r = await tutor.setLocks(classCode, pass, l);
    return { ...r, locks: l };
  },
  setLocks: (classCode, pass, l) => rpc('tutor_set_locks', { p_class: normClass(classCode), p_pass: pass, p_locks: l }),
  resetPin: (classCode, pass, name, newPin) => rpc('tutor_reset_pin', { p_class: normClass(classCode), p_pass: pass, p_name: name, p_new_pin: newPin }),
};

// ---- domain helpers ----------------------------------------------------------------------
export function logChange(s, action, codeId, detail, reason) {
  s.codebook.log.push({ id: uid('log'), at: now(), action, codeId, detail, reason: reason || '' });
}
export const activeCodes = (s = state) => s.codebook.codes.filter((c) => c.status === 'active');
export const codeById = (id, s = state) => s.codebook.codes.find((c) => c.id === id);
export function resolveCode(id, s = state) {
  let c = codeById(id, s);
  let guard = 0;
  while (c && c.status === 'merged' && c.mergedInto && guard++ < 20) c = codeById(c.mergedInto, s);
  return c?.status === 'retired' ? undefined : c; // removed codes stop showing on passages until restored
}
export function markDone(stepId, done = true) {
  update((s) => { s.progress[stepId] = { done, at: now() }; });
}
