// Printable portfolio and audit trail, rendered from any workbook state
// (the student's own, or one the tutor opens).
import * as store from './store.js';
import { esc, fmtTime } from './util.js';
import { SCRIPT_IDS, patternSupport, patternCodes, segsForCodes, kindsOfPattern } from './analysis.js';

const code = (s) => (id) => store.resolveCode(id, s);
const where = (scripts, g) => `${esc(scripts[g.scriptId]?.participant || g.scriptId)}, para ${g.turn + 1}`;
const pre = (t) => `<p class="pre">${esc(t)}</p>`;
const none = (t = 'Not done yet.') => `<p class="muted">${t}</p>`;

function memoBlock(s, scripts, id, title) {
  const m = s.memos[id];
  return `<section><h2>${title}</h2>
    ${m?.body?.trim() ? pre(m.body) + (m.linkedSegmentIds?.length ? `<h3>Linked evidence</h3><ul>${m.linkedSegmentIds.map((x) => s.segments.find((g) => g.id === x)).filter(Boolean).map((g) => `<li>“${esc(g.text)}” (${where(scripts, g)})</li>`).join('')}</ul>` : '') : none('Not written yet.')}
  </section>`;
}

export function auditHTML(s, scripts, content) {
  const T = Object.fromEntries([...content.tactics.testing, ...content.tactics.generating].map((t) => [t.id, t.title]));
  const memoDates = Object.entries(s.memos).filter(([, m]) => m.body?.trim()).map(([id, m]) => ({ at: m.at, detail: `Memo ${id.replace('memo-', '')} written or updated (${(m.body.match(/\S+/g) || []).length} words)`, reason: '' }));
  const events = [...s.codebook.log, ...memoDates].sort((a, b) => (a.at || '').localeCompare(b.at || ''));
  return `
    <section><h2>Timeline of analytic decisions</h2>
      ${events.length ? `<table class="table"><thead><tr><th>When</th><th>Decision</th><th>Reason</th></tr></thead><tbody>
        ${events.map((l) => `<tr><td class="nowrap">${fmtTime(l.at)}</td><td>${esc(l.detail)}</td><td>${esc(l.reason || '')}</td></tr>`).join('')}</tbody></table>` : none('No decisions recorded yet.')}
    </section>
    <section><h2>Coding coverage</h2>
      <table class="table"><thead><tr><th>Script</th><th class="num">Segments</th><th class="num">Codes used</th><th class="num">Flagged “doesn’t fit”</th></tr></thead><tbody>
      ${SCRIPT_IDS.map((sid) => { const g = s.segments.filter((x) => x.scriptId === sid); return `<tr><td>${esc(scripts[sid]?.title || sid)}</td><td class="num">${g.length}</td><td class="num">${new Set(g.flatMap((x) => x.codeIds.map((id) => code(s)(id)?.id)).filter(Boolean)).size}</td><td class="num">${g.filter((x) => x.flag).length}</td></tr>`; }).join('')}
      </tbody></table>
    </section>
    <section><h2>Categories</h2>
      ${s.categories.length ? `<ul>${s.categories.map((k) => `<li><strong>${esc(k.name || 'Untitled')}</strong>: ${k.codeIds.map((id) => store.codeById(id, s)?.label).filter(Boolean).map(esc).join(', ') || '<span class="muted">empty</span>'}${k.note ? ` <span class="muted">(${esc(k.note)})</span>` : ''}</li>`).join('')}</ul>${s.straysNote ? `<p class="small">Unsorted: ${esc(s.straysNote)}</p>` : ''}` : none()}
    </section>
    <section><h2>Pattern codes</h2>
      ${s.patterns.filter((p) => p.name).length ? `<table class="table"><thead><tr><th>Pattern code</th><th>Kind</th><th>Codes</th><th>Support (A–E)</th></tr></thead><tbody>
        ${s.patterns.filter((p) => p.name).map((p) => { const sup = patternSupport(s, p); return `<tr><td><strong>${esc(p.name)}</strong>${p.description ? `<div class="small">${esc(p.description)}</div>` : ''}</td><td>${esc(kindsOfPattern.find((k) => k.id === p.kind)?.label || '')}</td><td>${patternCodes(s, p).map((id) => esc(store.codeById(id, s)?.label || '')).join(', ')}</td><td class="nowrap">${SCRIPT_IDS.map((x) => `${x} ${sup[x].length}`).join(' · ')}</td></tr>`; }).join('')}</tbody></table>` : none()}
    </section>
    <section><h2>Assertions and testing</h2>
      ${s.assertions.filter((a) => a.text.trim()).length ? s.assertions.filter((a) => a.text.trim()).map((a, i) => `
        <div class="pf-q">
          <h3>${i + 1}. ${esc(a.kind)}: ${esc(a.text)}</h3>
          <p class="small">Evidence: ${a.evidenceIds.length} segment(s) from ${new Set(a.evidenceIds.map((id) => s.segments.find((g) => g.id === id)?.scriptId).filter(Boolean)).size} teacher(s).
          ${a.test?.decision ? `<br>After Script E: <strong>${esc(a.test.decision)}</strong>${a.test.tactics?.length ? ` using ${a.test.tactics.map((t) => esc(T[t] || t)).join(', ')}` : ''}.${a.test.reason ? ` Reason: ${esc(a.test.reason)}` : ''}` : '<br><span class="muted">Not yet tested against Script E.</span>'}
          ${a.test?.decision === 'Revised' && a.test.revised ? `<br>Revised to: <em>${esc(a.test.revised)}</em>` : ''}</p>
        </div>`).join('') : none()}
    </section>
    <section><h2>Quality standards</h2>
      ${content.tactics.quality.map((q) => { const v = s.quality[q.id] || {}; return `<div class="pf-q"><h3>${esc(q.title)}: ${esc(v.rating || 'not rated')}</h3>${v.evidence ? `<p>${esc(v.evidence)}</p>` : ''}</div>`; }).join('')}
    </section>`;
}

export function portfolioHTML(s, scripts, content, { displayName } = {}) {
  const { quickcheck: qc, study } = content;
  const c = code(s);
  const segsFor = (sid) => s.segments.filter((g) => g.scriptId === sid).sort((a, b) => a.turn - b.turn || a.start - b.start);
  const uses = (cid) => segsForCodes(s, [cid]).length;
  const name = displayName ?? s.identity.name;
  const pats = s.patterns.filter((p) => p.name);
  const gen = content.tactics.generating.filter((t) => s.tactics[t.id]?.on);

  return `
    <article class="portfolio">
      <header class="pf-head">
        <h1>Coding Workbook</h1>
        <p>${esc(name)} · Class ${esc(s.identity.classCode)} · ${fmtTime(new Date().toISOString())}</p>
        <p class="muted">${esc(study.title)}. RQ: ${esc(study.researchQuestion)}</p>
      </header>

      ${s.summary?.body?.trim() ? `<section><h2>5.1 Analytic summary</h2>${pre(s.summary.body)}</section>` : ''}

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
          : none('No jottings.')}
      </section>

      <section><h2>Codebook</h2>
        <table class="table pf-codebook"><thead><tr><th>Code</th><th>Definition</th><th>Use when</th><th>Don’t use when</th><th>Uses</th></tr></thead>
        <tbody>${store.activeCodes(s).map((k) => `<tr><td><span class="chip chip-sm" style="--c:${k.color}">${esc(k.label)}</span><div class="small muted">${esc(k.type || '')}${k.origin === 'student' ? ' · own code' : ''}</div></td><td>${esc(k.definition || '')}</td><td>${esc(k.whenUse || '')}</td><td>${esc(k.whenNot || '')}</td><td>${uses(k.id)}</td></tr>`).join('')}</tbody></table>
      </section>

      <section><h2>2.3 Comparison${s.compare.A?.partnerName ? ` with ${esc(s.compare.A.partnerName)}` : ''}</h2>
        ${(s.compare.A?.rows || []).filter((r) => r.para).length ? `<table class="table"><thead><tr><th>Para</th><th>My codes</th><th>Partner’s codes</th><th>Agreement</th><th>Why</th><th>Change</th></tr></thead><tbody>
          ${s.compare.A.rows.filter((r) => r.para).map((r) => {
            const mine = [...new Set(s.segments.filter((g) => g.scriptId === 'A' && g.turn === Number(r.para) - 1).flatMap((g) => g.codeIds.map(c)).filter(Boolean).map((k) => k.label))].join(', ');
            return `<tr><td>${esc(r.para)}</td><td>${esc(mine)}</td><td>${esc(r.partnerCodes)}</td><td>${esc(r.agreement)}</td><td>${esc(r.why)}</td><td>${esc(r.change)}</td></tr>`;
          }).join('')}</tbody></table>` : ''}
        ${s.compare.A?.notes ? pre(s.compare.A.notes) : ''}
        ${!(s.compare.A?.rows || []).some((r) => r.para) && !s.compare.A?.notes ? none() : ''}
      </section>

      ${memoBlock(s, scripts, 'memo-1', '2.6 Memo 1')}
      ${memoBlock(s, scripts, 'memo-2', '3.3 Memo 2')}

      ${pats.length ? `<section><h2>4.3 Cross-case matrix</h2>
        <table class="table"><thead><tr><th>Teacher</th>${pats.map((p) => `<th>${esc(p.name)}</th>`).join('')}</tr></thead><tbody>
        ${content.study.participants.map((pp) => `<tr><td>${esc(pp.name)} (${pp.script})</td>${pats.map((p) => `<td class="num">${segsForCodes(s, patternCodes(s, p), pp.script).length}</td>`).join('')}</tr>`).join('')}
        </tbody></table>${s.notes?.matrix ? pre(s.notes.matrix) : ''}</section>` : ''}

      ${gen.length ? `<section><h2>4.4 Tactics for generating meaning</h2>${gen.map((t) => `<div class="pf-q"><h3>${esc(t.title)}</h3><p>${esc(s.tactics[t.id].note || '')}</p></div>`).join('')}</section>` : ''}

      ${auditHTML(s, scripts, content)}

      ${SCRIPT_IDS.map((sid) => segsFor(sid).length ? `
        <section><h2>Coded segments: ${esc(scripts[sid].title)}</h2>
          <table class="table"><thead><tr><th>Para</th><th>Segment</th><th>Codes</th></tr></thead><tbody>
            ${segsFor(sid).map((g) => `<tr><td>${g.turn + 1}</td><td>“${esc(g.text)}”</td><td>${g.codeIds.map(c).filter(Boolean).map((k) => esc(k.label)).join(', ')}${g.flag ? ' <em>(doesn’t fit)</em>' : ''}</td></tr>`).join('')}
          </tbody></table>
        </section>` : '').join('')}
    </article>`;
}
