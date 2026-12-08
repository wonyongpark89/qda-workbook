// Derived views of a workbook: pattern support and the cross-case matrix.
import * as store from './store.js';
import { getScript, getContent } from './app.js';

export const SCRIPT_IDS = ['A', 'B', 'C', 'D', 'E'];

export async function allScripts() {
  return Object.fromEntries(await Promise.all(SCRIPT_IDS.map(async (id) => [id, await getScript(id)])));
}

export const participants = () => getContent().study.participants;

// Segments whose (resolved) codes include any of codeIds.
export function segsForCodes(s, codeIds, scriptId = null) {
  const set = new Set(codeIds);
  return s.segments.filter((g) => (!scriptId || g.scriptId === scriptId)
    && g.codeIds.some((id) => set.has(store.resolveCode(id, s)?.id)));
}

// Active code ids for a pattern (codes later merged are followed).
export function patternCodes(s, p) {
  return [...new Set(p.codeIds.map((id) => store.resolveCode(id, s)).filter((c) => c && c.status === 'active').map((c) => c.id))];
}

export function patternSupport(s, p, scriptIds = SCRIPT_IDS) {
  const codes = patternCodes(s, p);
  return Object.fromEntries(scriptIds.map((sid) => [sid, segsForCodes(s, codes, sid)]));
}

export const kindsOfPattern = [
  { id: 'theme', label: 'Category or theme' },
  { id: 'cause', label: 'Cause or explanation' },
  { id: 'relationship', label: 'Relationship among people' },
  { id: 'construct', label: 'Theoretical construct' },
];

export const isScriptCoded = (s, sid) => s.segments.some((g) => g.scriptId === sid);
