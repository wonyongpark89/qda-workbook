// Printable portfolio, rendered from any workbook state
// (the student's own, or one the tutor opens).
import * as store from './store.js';
import { esc, fmtTime } from './util.js';
import { SCRIPT_IDS, patternSupport, patternCodes, segsForCodes } from './analysis.js';

const code = (s) => (id) => store.resolveCode(id, s);
const pre = (t) => `<p class="pre">${esc(t)}</p>`;
const none = (t = 'Not done yet.') => `<p class="muted">${t}</p>`;

// Record of decisions: codebook changes, themes and claim checks, in order.
export function auditHTML(s, scripts, content) {
  const events = [...s.codebook.log].sort((a, b) => (a.at || '').localeCompare(b.at || ''));
  return `
    <section><h2>Record of decisions</h2>
      ${events.length ? `<table class="table"><thead><tr><th>When</th><th>Decision</th><th>Reason</th></tr></thead><tbody>
        ${events.map((l) => `<tr><td class="nowrap">${fmtTime(l.at)}</td><td>${esc(l.detail)}</td><td>${esc(l.reason || '')}</td></tr>`).join('')}</tbody></table>` : none('No decisions recorded yet.')}
    </section>`;
}

export function portfolioHTML(s, scripts, content, { displayName } = {}) {
  const { study } = content;
  const T = Object.fromEntries(content.tactics.testing.map((t) => [t.id, t.title]));
  const c = code(s);
  const segsFor = (sid) => s.segments.filter((g) => g.scriptId === sid).sort((a, b) => a.turn - b.turn || a.start - b.start);
  const uses = (cid) => segsForCodes(s, [cid]).length;
  const name = displayName ?? s.identity.name;
  const pats = s.patterns.filter((p) => p.name);
  const claims = s.assertions.filter((a) => a.text.trim());
  const cmp = s.compare['1'] || {};
  const notes = (cmp.rows || []).filter((r) => r.para && [r.partnerCodes, r.noticed, r.why, r.change].some((x) => x?.trim()));
  const anyUse = store.activeCodes(s).some((k) => k.whenUse);

  return `
    <article class="portfolio">
      <header class="pf-head">
        <h1>Coding Workbook</h1>
        <p>${esc(name)} · Class ${esc(s.identity.classCode)} · ${fmtTime(new Date().toISOString())}</p>
        <p class="muted">${esc(study.title)}</p>
        <ol class="muted small">${study.researchQuestions.map((q) => `<li>${esc(q)}</li>`).join('')}</ol>
      </header>

      <section><h2>Codebook</h2>
        <table class="table pf-codebook"><thead><tr><th>Code</th><th>What it means</th>${anyUse ? '<th>Use when</th>' : ''}<th>When not to use it</th><th>Uses</th></tr></thead>
        <tbody>${store.activeCodes(s).map((k) => `<tr><td><span class="chip chip-sm" style="--c:${k.color}">${esc(k.label)}</span><div class="small muted">${k.type && k.type !== 'Other' ? esc(k.type) : ''}</div></td><td>${esc(k.definition || '')}</td>${anyUse ? `<td>${esc(k.whenUse || '')}</td>` : ''}<td>${esc(k.whenNot || '')}</td><td>${uses(k.id)}</td></tr>`).join('')}</tbody></table>
      </section>

      <section><h2>1.3 Comparison${cmp.partnerName ? ` with ${esc(cmp.partnerName)}` : ''}</h2>
        ${notes.length ? `<table class="table"><thead><tr><th>Para</th><th>My codes</th><th>What my partner noticed</th><th>What I’ll do</th></tr></thead><tbody>
          ${notes.map((r) => {
            const mine = [...new Set(s.segments.filter((g) => g.scriptId === '1' && g.turn === Number(r.para) - 1).flatMap((g) => g.codeIds.map(c)).filter(Boolean).map((k) => k.label))].join(', ');
            return `<tr><td>${esc(r.para)}</td><td>${esc(mine)}</td><td>${esc([r.partnerCodes, r.noticed || r.why].filter(Boolean).join(': '))}</td><td>${esc(r.change)}</td></tr>`;
          }).join('')}</tbody></table>` : ''}
        ${cmp.notes ? pre(cmp.notes) : ''}
        ${!notes.length && !cmp.notes ? none() : ''}
      </section>

      <section><h2>2.1 Themes</h2>
        ${pats.length ? `<table class="table"><thead><tr><th>Theme</th><th>Codes</th><th>Passages per transcript</th></tr></thead><tbody>
          ${pats.map((p) => { const sup = patternSupport(s, p); return `<tr><td><strong>${esc(p.name)}</strong>${p.description ? `<div class="small">${esc(p.description)}</div>` : ''}</td><td>${patternCodes(s, p).map((id) => esc(store.codeById(id, s)?.label || '')).join(', ')}</td><td class="nowrap">${SCRIPT_IDS.map((x) => `${esc(scripts[x]?.participant || x)} ${sup[x].length}`).join(' · ')}</td></tr>`; }).join('')}</tbody></table>` : none()}
      </section>

      ${pats.length ? `<section><h2>2.2 Comparing the two students</h2>
        <table class="table"><thead><tr><th>Student</th>${pats.map((p) => `<th>${esc(p.name)}</th>`).join('')}</tr></thead><tbody>
        ${study.participants.map((pp) => `<tr><td>${esc(pp.name)}</td>${pats.map((p) => `<td class="num">${segsForCodes(s, patternCodes(s, p), pp.script).length}</td>`).join('')}</tr>`).join('')}
        </tbody></table>${s.notes?.matrix ? pre(s.notes.matrix) : ''}</section>` : ''}

      <section><h2>2.3–2.4 Claims and checks</h2>
        ${claims.length ? claims.map((a, i) => `
          <div class="pf-q">
            <h3>${i + 1}. ${esc(a.text)}</h3>
            <p class="small">Evidence: ${a.evidenceIds.length} passage(s) from ${new Set(a.evidenceIds.map((id) => s.segments.find((g) => g.id === id)?.scriptId).filter(Boolean)).size} of ${SCRIPT_IDS.length} students.
            ${a.test?.decision ? `<br>After checking: <strong>${esc({ Kept: 'kept', Revised: 'changed', Dropped: 'dropped' }[a.test.decision] || a.test.decision)}</strong>${a.test.tactics?.length ? ` (${a.test.tactics.map((t) => esc(T[t] || t)).join('; ')})` : ''}.${a.test.reason ? ` Reason: ${esc(a.test.reason)}` : ''}` : '<br><span class="muted">Not checked yet.</span>'}
            ${a.test?.decision === 'Revised' && a.test.revised ? `<br>New version: <strong>${esc(a.test.revised)}</strong>` : ''}</p>
          </div>`).join('') : none()}
      </section>

      ${auditHTML(s, scripts, content)}

      ${SCRIPT_IDS.map((sid) => segsFor(sid).length ? `
        <section><h2>Coded passages: ${esc(scripts[sid].title)}</h2>
          <table class="table"><thead><tr><th>Para</th><th>Passage</th><th>Codes</th></tr></thead><tbody>
            ${segsFor(sid).map((g) => `<tr><td>${g.turn + 1}</td><td>“${esc(g.text)}”</td><td>${g.codeIds.map(c).filter(Boolean).map((k) => esc(k.label)).join(', ')}${g.flag ? ' (doesn’t fit)' : ''}</td></tr>`).join('')}
          </tbody></table>
        </section>` : '').join('')}
    </article>`;
}
