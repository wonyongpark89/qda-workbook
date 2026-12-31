// Codebook and segment operations. Every codebook change is logged with a reason.
import * as store from './store.js';
import { getContent } from './app.js';
import { norm } from './util.js';

export const KINDS = ['Descriptive', 'In vivo', 'Process', 'Emotion', 'Values', 'Evaluation', 'Other'];

function nextColour(s) {
  const pal = getContent().codebook.palette;
  const used = new Set(s.codebook.codes.filter((c) => c.status === 'active').map((c) => c.color));
  return pal.find((c) => !used.has(c)) || pal[s.codebook.codes.length % pal.length];
}

export function findByLabel(label, s = store.getState()) {
  return s.codebook.codes.find((c) => c.status === 'active' && norm(c.label) === norm(label));
}

export function createCode({ label, type = 'Other', definition = '', reason = '' }) {
  label = label.trim().toUpperCase();
  const existing = findByLabel(label);
  if (existing) return existing.id;
  const id = store.uid('code');
  store.update((s) => {
    s.codebook.codes.push({
      id, label, type, definition, color: nextColour(s), origin: 'student', status: 'active',
      mergedInto: null, whenUse: '', whenNot: '', exampleSegmentId: null, createdAt: store.now(),
    });
    store.logChange(s, 'add', id, `Added ${label}`, reason);
  });
  return id;
}

export function editCode(id, patch, reason = '') {
  store.update((s) => {
    const c = store.codeById(id, s);
    if (!c) return;
    const changes = [];
    if (patch.label != null && patch.label.trim() && patch.label.trim().toUpperCase() !== c.label) {
      changes.push(`Renamed ${c.label} to ${patch.label.trim().toUpperCase()}`);
      c.label = patch.label.trim().toUpperCase();
    }
    if (patch.type != null && patch.type !== c.type) { changes.push(`${c.label}: kind set to ${patch.type}`); c.type = patch.type; }
    if (patch.definition != null && patch.definition !== c.definition) { changes.push(`${c.label}: definition revised`); c.definition = patch.definition; }
    ['whenUse', 'whenNot', 'exampleSegmentId'].forEach((k) => { if (patch[k] !== undefined) c[k] = patch[k]; });
    changes.forEach((d) => store.logChange(s, 'edit', id, d, reason));
  });
}

export function mergeCode(fromId, intoId, reason) {
  store.update((s) => {
    const a = store.codeById(fromId, s), b = store.codeById(intoId, s);
    if (!a || !b || a === b) return;
    a.status = 'merged';
    a.mergedInto = b.id;
    s.segments.forEach((g) => {
      if (g.codeIds.includes(a.id)) g.codeIds = [...new Set(g.codeIds.map((x) => (x === a.id ? b.id : x)))];
    });
    store.logChange(s, 'merge', fromId, `Merged ${a.label} into ${b.label}`, reason);
  });
}

export function retireCode(id, reason) {
  store.update((s) => {
    const c = store.codeById(id, s);
    if (!c) return;
    c.status = 'retired';
    store.logChange(s, 'retire', id, `Removed ${c.label}`, reason);
  });
}

// Move some passages from a code to a new one.
export function splitCode(id, label, segIds, reason) {
  label = label.trim().toUpperCase();
  const from = store.codeById(id);
  if (!from || !label || findByLabel(label)) return null;
  const newId = createCode({ label, type: from.type, reason: `Split from ${from.label}` });
  store.update((s) => {
    s.segments.filter((g) => segIds.includes(g.id)).forEach((g) => {
      g.codeIds = [...new Set(g.codeIds.map((x) => (store.resolveCode(x, s)?.id === id ? newId : x)))];
    });
    const a = store.codeById(id, s);
    if (segIds.includes(a.exampleSegmentId)) a.exampleSegmentId = null;
    store.logChange(s, 'split', id, `Split ${a.label}: ${segIds.length} passage${segIds.length === 1 ? '' : 's'} moved to ${label}`, reason);
  });
  return newId;
}

export function restoreCode(id) {
  store.update((s) => {
    const c = store.codeById(id, s);
    if (!c) return;
    const wasMerged = c.status === 'merged';
    c.status = 'active';
    c.mergedInto = null;
    store.logChange(s, 'restore', id, `Restored ${c.label}${wasMerged ? ' (passages merged earlier keep the other code)' : ''}`, '');
  });
}

// ---- segments -------------------------------------------------------------------

export function applyCode(scriptId, sel, codeId) {
  let segId;
  store.update((s) => {
    let g = s.segments.find((x) => x.scriptId === scriptId && x.turn === sel.turn && x.start === sel.start && x.end === sel.end);
    if (!g) {
      g = { id: store.uid('seg'), scriptId, turn: sel.turn, start: sel.start, end: sel.end, text: sel.text, codeIds: [], flag: false, at: store.now() };
      s.segments.push(g);
    }
    if (codeId && !g.codeIds.includes(codeId)) g.codeIds.push(codeId);
    segId = g.id;
  });
  return segId;
}

export function flagSelection(scriptId, sel) {
  const id = applyCode(scriptId, sel, null);
  store.update((s) => { const g = s.segments.find((x) => x.id === id); if (g) g.flag = true; });
  return id;
}

export function addCodeToSeg(segId, codeId) {
  store.update((s) => { const g = s.segments.find((x) => x.id === segId); if (g && !g.codeIds.includes(codeId)) g.codeIds.push(codeId); });
}

export function removeCodeFromSeg(segId, codeId) {
  store.update((s) => {
    const g = s.segments.find((x) => x.id === segId);
    if (!g) return;
    g.codeIds = g.codeIds.filter((x) => x !== codeId);
    if (!g.codeIds.length && !g.flag) s.segments = s.segments.filter((x) => x !== g);
  });
}

// Swap one code for another on a single passage.
export function changeCodeOnSeg(segId, fromId, toId) {
  store.update((s) => {
    const g = s.segments.find((x) => x.id === segId);
    if (g) g.codeIds = [...new Set(g.codeIds.map((x) => (x === fromId ? toId : x)))];
  });
}

// A code whose last passage has gone, and that nobody has worked on, was a slip: forget it.
export function dropIfUnused(id) {
  const s0 = store.getState();
  const c = store.codeById(id, s0);
  if (!c || c.origin !== 'student' || c.status !== 'active' || c.definition || c.whenUse || c.whenNot) return;
  if (usage(id, s0) || s0.codebook.codes.some((x) => x.mergedInto === id) || JSON.stringify(s0.patterns || []).includes(id)) return;
  store.update((s) => {
    s.codebook.codes = s.codebook.codes.filter((x) => x.id !== id);
    s.codebook.log = s.codebook.log.filter((e) => e.codeId !== id);
  });
}

export function toggleFlag(segId) {
  store.update((s) => {
    const g = s.segments.find((x) => x.id === segId);
    if (!g) return;
    g.flag = !g.flag;
    if (!g.codeIds.length && !g.flag) s.segments = s.segments.filter((x) => x !== g);
  });
}

export function deleteSeg(segId) {
  store.update((s) => {
    s.segments = s.segments.filter((x) => x.id !== segId);
    s.codebook.codes.forEach((c) => { if (c.exampleSegmentId === segId) c.exampleSegmentId = null; });
    Object.values(s.memos).forEach((m) => { m.linkedSegmentIds = m.linkedSegmentIds.filter((x) => x !== segId); });
  });
}

export function usage(codeId, s = store.getState(), scriptId = null) {
  return s.segments.filter((g) => (!scriptId || g.scriptId === scriptId) && g.codeIds.some((id) => store.resolveCode(id, s)?.id === codeId)).length;
}
