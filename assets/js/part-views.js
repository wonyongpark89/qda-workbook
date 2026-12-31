// Session 2: themes, comparing the two students, claims, and checking a claim.
import * as store from './store.js';
import { esc, $, $$, autosize } from './util.js';
import { icon } from './icons.js';
import { getContent } from './app.js';
import { allScripts, participants, patternCodes, segsForCodes } from './analysis.js';
import { renderTranscript } from './transcript.js';

const S = () => store.getState();
const code = (c) => `<span class="mcode" style="--c:${c.color}">${esc(c.label)}</span>`;
const flagged = `<span class="mcode mcode-flag">${icon('flag')} doesn’t fit</span>`;
const emptyBox = (html) => `<div class="empty-box">${html}</div>`;
const sizeAll = (root) => $$('textarea', root).forEach(autosize);

// The list beside the page: what the student has made so far, and a way to start another.
const sideList = (title, items, current, addLabel, blank) => `
  <h2>${title}</h2>
  <ul class="side-list">${items.map((x) => `<li><button data-show="${x.id}" class="${x.id === current ? 'is-current' : ''}" ${x.id === current ? 'aria-current="true"' : ''}>${esc(x.text) || `<span class="muted">${blank}</span>`}</button></li>`).join('')}</ul>
  <button class="btn btn-sm" data-add>${icon('plus')} ${addLabel}</button>`;

// ===== 2.1 Themes =========================================================

const newPattern = () => ({ id: store.uid('pat'), name: '', kind: 'theme', description: '', codeIds: [] });

function patterns(body, st, shell) {
  if (!store.activeCodes().length) { body.innerHTML = emptyBox('<p><strong>Themes are built from your codes.</strong> Make some in <a href="#/step/1.2">Code Transcript 1</a>, or add your group’s codes in <a href="#/step/1.4">Build your codebook</a>.</p>'); return; }
  if (!S().patterns.length) store.update((s) => { s.patterns.push(newPattern()); }, { silent: true });
  let at = (S().patterns.find((p) => !p.name) || S().patterns[0]).id;
  const theme = (s = S()) => s.patterns.find((p) => p.id === at);

  // Open until the student has named a theme of their own, then out of the way.
  const example = () => `<details class="theme-eg" ${S().patterns.some((p) => p.name) ? '' : 'open'}><summary>${esc(st.example.title)}</summary>
    <p>${esc(st.example.intro)}</p><p class="eg-codes">${st.example.codes.map((x) => `<span>${esc(x)}</span>`).join('')}</p>
    <dl>${st.example.themes.map((t) => `<dt>${esc(t.label)}: <strong>${esc(t.name)}</strong></dt><dd>${esc(t.why)}</dd>`).join('')}</dl></details>`;
  function drawSide() {
    $('.coder-side', body).innerHTML = sideList('Your themes', S().patterns.map((p) => ({ id: p.id, text: p.name })), at, 'New theme', 'Not named yet') + example();
  }
  function showName(name) {
    $('.side-list .is-current', body).innerHTML = esc(name) || '<span class="muted">Not named yet</span>';
  }
  function guide() {
    const p = theme();
    const n = S().patterns.filter((x) => x.name && patternCodes(S(), x).length).length;
    shell.guide({ codes: patternCodes(S(), p).length, name: p.name ? 1 : 0, about: p.description.trim() ? 1 : 0, themes: n, n });
  }
  function draw() {
    const p = theme();
    const on = new Set(patternCodes(S(), p));
    body.innerHTML = `
      <div class="coder">
        <section class="panel">
          <fieldset class="field"><legend>Codes that belong together</legend>
            <div class="pick-chips">${store.activeCodes().map((c) => `<button type="button" class="pick${on.has(c.id) ? ' is-on' : ''}" style="--c:${c.color}" data-toggle="${c.id}" aria-pressed="${on.has(c.id)}">${on.has(c.id) ? icon('check') : ''}${esc(c.label)}</button>`).join('')}</div>
          </fieldset>
          ${on.size || p.name || p.description ? `
          <div class="field"><label for="pn">Theme name</label><input id="pn" class="input pat-name" value="${esc(p.name)}" autocomplete="off"></div>
          <div class="field"><label for="pd">What is it about?</label><textarea id="pd" class="input" rows="2" placeholder="One sentence">${esc(p.description)}</textarea></div>` : ''}
          ${S().patterns.length > 1 ? '<button class="btn btn-quiet btn-sm btn-danger panel-del" data-del>Delete this theme</button>' : ''}
        </section>
        <aside class="coder-side"></aside>
      </div>`;
    sizeAll(body);
    drawSide();
    guide();
  }
  draw();

  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.show) { at = b.dataset.show; draw(); }
    if (b.hasAttribute('data-add')) {
      const blank = S().patterns.find((p) => !p.name && !p.codeIds.length);
      if (blank) at = blank.id; else { const p = newPattern(); store.update((s) => { s.patterns.push(p); }); at = p.id; }
      draw();
      $('.pick', body)?.focus();
    }
    if (b.hasAttribute('data-del')) {
      const p = theme();
      store.update((s) => {
        s.patterns = s.patterns.filter((x) => x.id !== p.id);
        if (p.name) store.logChange(s, 'pattern', p.id, `Removed theme ${p.name}`, '');
        s.assertions.forEach((a) => { a.patternIds = a.patternIds.filter((x) => x !== p.id); });
      });
      at = S().patterns[0].id;
      draw();
    }
    if (b.dataset.toggle) {
      store.update((s) => {
        const p = theme(s);
        const cur = new Set(patternCodes(s, p));
        if (!cur.delete(b.dataset.toggle)) cur.add(b.dataset.toggle);
        p.codeIds = [...cur];
      });
      draw();
      $(`[data-toggle="${b.dataset.toggle}"]`, body)?.focus();
    }
  });
  body.addEventListener('input', (e) => {
    // The list shows the name as it is typed; it is saved when the student leaves the box.
    if (e.target.id === 'pn') { showName(e.target.value.trim().toUpperCase()); return; }
    if (e.target.id !== 'pd') return;
    autosize(e.target);
    store.update((s) => { theme(s).description = e.target.value; }, { silent: true });
    guide();
  });
  body.addEventListener('change', (e) => {
    if (e.target.id !== 'pn') return;
    const v = e.target.value.trim().toUpperCase();
    e.target.value = v;
    if (v === theme().name) return;
    store.update((s) => { const p = theme(s); store.logChange(s, 'pattern', p.id, p.name ? `Theme ${p.name} renamed to ${v}` : `Named theme ${v}`, ''); p.name = v; });
    guide();
  });
}

// ===== 2.2 Compare the two students ========================================================

function matrix(body, st, shell) {
  const s = S();
  const pats = s.patterns.filter((p) => p.name);
  if (!pats.length) { body.innerHTML = emptyBox('<p><strong>This table is built from your themes.</strong> Name at least one in <a href="#/step/2.1">Group codes into themes</a>.</p>'); return; }
  const quotes = (segs) => segs.map((g) => `<p>“${esc(g.text)}”</p>`).join('');
  const cell = (segs) => `<td class="mx-quote">${segs.length ? `<p class="mx-n">${segs.length} passage${segs.length === 1 ? '' : 's'}</p>${quotes(segs.slice(0, 2))}
    ${segs.length > 2 ? `<details><summary>Show ${segs.length - 2} more</summary>${quotes(segs.slice(2))}</details>` : ''}` : '<p class="mx-n">Nothing coded</p>'}</td>`;
  const guide = () => shell.guide({ odd: S().segments.some((g) => g.flag) ? 1 : 0, note: S().notes.matrix?.trim() ? 1 : 0 });

  // Passages set aside in 1.5 come back here, so the themes are read against them.
  const names = Object.fromEntries(participants().map((p) => [String(p.script), p.name]));
  const odd = s.segments.filter((g) => g.flag).sort((x, y) => x.scriptId.localeCompare(y.scriptId) || x.turn - y.turn || x.start - y.start);

  body.innerHTML = `
    <div class="${odd.length ? 'coder' : ''}">
    <div class="table-scroll mx-box" tabindex="0" role="region" aria-label="Students and themes">
      <table class="table mx">
        <thead><tr><th scope="col"><span class="sr-only">Student</span></th>${pats.map((p) => `<th scope="col">${esc(p.name)}</th>`).join('')}</tr></thead>
        <tbody>${participants().map((p) => `<tr><th scope="row">${esc(p.name)}</th>${pats.map((pt) => cell(segsForCodes(s, patternCodes(s, pt), p.script))).join('')}</tr>`).join('')}</tbody>
      </table>
    </div>
    ${odd.length ? `<aside class="coder-side odd"><h2>${icon('flag')} You marked “Doesn’t fit”</h2>
      <ul class="quotes">${odd.map((g) => `<li>“${esc(g.text)}” <span class="muted small">${esc(names[g.scriptId] || '')}</span></li>`).join('')}</ul></aside>` : ''}
    </div>
    <div class="field note-block"><label for="mxnote">What does the table show that you couldn’t see one transcript at a time?</label>
      <textarea id="mxnote" class="input" rows="3">${esc(s.notes.matrix || '')}</textarea></div>`;
  sizeAll(body);
  guide();
  body.addEventListener('input', (e) => {
    if (e.target.id !== 'mxnote') return;
    autosize(e.target);
    store.update((x) => { x.notes.matrix = e.target.value; }, { silent: true });
    guide();
  });
}

// ===== 2.3 Claims =============================================================

// A passage's codes, and whether it was marked as not fitting or has no code at all.
const status = (g, s) => {
  const codes = g.codeIds.map((id) => store.resolveCode(id, s)).filter(Boolean).map(code).join('');
  return codes + (g.flag ? flagged : '') || '<span class="no-code">No code</span>';
};

const newAssertion = () => ({ id: store.uid('as'), text: '', kind: 'Claim', patternIds: [], evidenceIds: [], test: { tactics: [], decision: '', reason: '', revised: '' } });

async function assertions(body, st, shell) {
  const scripts = await allScripts();
  if (!S().assertions.length) store.update((s) => { s.assertions.push(newAssertion()); }, { silent: true });
  let at = S().assertions[0].id;
  const claim = (s = S()) => s.assertions.find((a) => a.id === at);

  // Showing the evidence without a redraw keeps the cursor in the claim.
  function sync() {
    const a = claim();
    $('.evidence', body).hidden = !a.text.trim() && !a.evidenceIds.length;
    $('.coder-side', body).innerHTML = sideList('Your claims', S().assertions.map((x) => ({ id: x.id, text: x.text })), at, 'New claim', 'Not written yet');
    const support = (x) => x.evidenceIds.filter((id) => S().segments.some((g) => g.id === id)).length;
    shell.guide({ claim: a.text.trim() ? 1 : 0, evidence: support(a), ready: S().assertions.filter((x) => x.text.trim() && support(x)).length });
  }
  function draw() {
    const s = S(), a = claim();
    const list = (sid) => s.segments.filter((g) => g.scriptId === sid).sort((x, y) => x.turn - y.turn || x.start - y.start);
    body.innerHTML = `
      <div class="coder">
        <section class="panel">
          <div class="field"><label for="at">Your claim</label><textarea id="at" class="input as-text" rows="2" placeholder="One sentence">${esc(a.text)}</textarea></div>
          <div class="evidence" hidden>
            ${Object.keys(scripts).filter((sid) => list(sid).length).map((sid) => `
              <fieldset class="field"><legend>What ${esc(scripts[sid].participant)} said</legend>
                <ul class="ex-list">${list(sid).map((g) => `
                  <li><label class="choice"><input type="checkbox" data-ev="${g.id}" ${a.evidenceIds.includes(g.id) ? 'checked' : ''}>
                    <span>“${esc(g.text)}” <span class="ev-codes">${status(g, s)}</span></span></label></li>`).join('')}</ul>
              </fieldset>`).join('') || '<p class="muted">You haven’t coded any passages yet.</p>'}
          </div>
          ${s.assertions.length > 1 ? '<button class="btn btn-quiet btn-sm btn-danger panel-del" data-del>Delete this claim</button>' : ''}
        </section>
        <aside class="coder-side"></aside>
      </div>`;
    sizeAll(body);
    sync();
  }
  draw();

  body.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.show) { at = b.dataset.show; draw(); }
    if (b.hasAttribute('data-add')) {
      const blank = S().assertions.find((a) => !a.text.trim());
      if (blank) at = blank.id; else { const a = newAssertion(); store.update((s) => { s.assertions.push(a); }); at = a.id; }
      draw();
      $('#at', body).focus();
    }
    if (b.hasAttribute('data-del')) { store.update((s) => { s.assertions = s.assertions.filter((x) => x.id !== at); }); at = S().assertions[0].id; draw(); }
  });
  body.addEventListener('input', (e) => {
    if (e.target.id !== 'at') return;
    autosize(e.target);
    store.update((s) => { claim(s).text = e.target.value; }, { silent: true });
    sync();
  });
  body.addEventListener('change', (e) => {
    const id = e.target.dataset.ev;
    if (!id) return;
    store.update((s) => { const a = claim(s); a.evidenceIds = a.evidenceIds.filter((x) => x !== id); if (e.target.checked) a.evidenceIds.push(id); }, { silent: true });
    sync();
  });
}

// ===== 2.4 Check your claim =====================================================

async function testing(body, st, shell) {
  const scripts = await allScripts();
  const ids = S().assertions.filter((a) => a.text.trim()).map((a) => a.id);
  if (!ids.length) { body.innerHTML = emptyBox('<p><strong>Write a claim first.</strong> You do that in <a href="#/step/2.3">Write a claim</a>, then come back to check it.</p>'); return; }
  const checks = getContent().tactics.testing;
  const said = { Kept: 'Keep it', Revised: 'Change it', Dropped: 'Drop it' };
  let i = 0;
  const claim = (s = S()) => { const a = s.assertions.find((x) => x.id === ids[i]); a.test ||= {}; a.test.tactics ||= []; return a; };

  function guide() {
    const t = claim().test;
    shell.guide({ checks: t.tactics.length, decided: t.decision ? 1 : 0, reason: t.reason?.trim() ? 1 : 0 });
  }
  function draw() {
    const a = claim(), t = a.test;
    body.innerHTML = `
      <div class="coder">
        <section class="panel">
          ${ids.length > 1 ? `<p class="define-n">Claim ${i + 1} of ${ids.length}</p>` : ''}
          <p class="test-claim">${esc(a.text)}</p>
          <fieldset class="field"><legend>Checks you have done</legend>
            <ul class="check-list">${checks.map((x) => `<li><label class="choice"><input type="checkbox" data-tt="${x.id}" ${t.tactics.includes(x.id) ? 'checked' : ''}>
              <span><strong>${esc(x.title)}</strong><span class="check-desc">${esc(x.desc)}</span></span></label></li>`).join('')}</ul>
          </fieldset>
          ${t.tactics.length > 1 || t.decision ? `
          <fieldset class="field"><legend>Your decision</legend><div class="decision">
            ${Object.entries(said).map(([d, label]) => `<label class="dec"><input type="radio" name="dec" value="${d}" ${t.decision === d ? 'checked' : ''}>${label}</label>`).join('')}</div>
          </fieldset>` : ''}
          ${t.decision === 'Revised' ? `<div class="field"><label for="tv">New version of the claim</label><textarea id="tv" class="input as-text" rows="2" data-tf="revised">${esc(t.revised || a.text)}</textarea></div>` : ''}
          ${t.decision ? `<div class="field"><label for="tr">What did you find that led you here?</label><textarea id="tr" class="input" rows="2" data-tf="reason">${esc(t.reason || '')}</textarea></div>` : ''}
        </section>
        <aside class="coder-side"><h2>Go back to the interviews</h2>
          <ul class="side-list">${Object.keys(scripts).map((sid) => `<li><button data-read="${sid}">${esc(scripts[sid].participant)}’s interview</button></li>`).join('')}</ul></aside>
      </div>
      <dialog class="reader" aria-label="Interview"></dialog>`;
    sizeAll(body);
    guide();
    shell.nav({
      ...(i < ids.length - 1 ? { label: 'Next claim', gate: true, next: () => show(i + 1) } : {}),
      ...(i ? { back: () => show(i - 1) } : {}),
    });
  }
  const show = (n) => { i = n; draw(); window.scrollTo(0, 0); };
  draw();

  body.addEventListener('click', (e) => {
    const dlg = $('.reader', body);
    const b = e.target.closest('button');
    if (e.target === dlg || b?.hasAttribute('data-close')) { dlg.close(); return; }
    if (!b?.dataset.read) return;
    const script = scripts[b.dataset.read];
    const segments = S().segments.filter((g) => g.scriptId === script.id);
    dlg.innerHTML = `<div class="reader-top"><p>${esc(claim().text)}</p><button class="btn btn-sm" data-close>Close</button></div>${renderTranscript({
      script, state: S(), segments,
      margin: (k) => [...new Map(segments.filter((g) => g.turn === k).flatMap((g) => g.codeIds.map((id) => store.resolveCode(id))).filter(Boolean).map((c) => [c.id, c])).values()].map(code).join('')
        + (segments.some((g) => g.turn === k && g.flag) ? flagged : ''),
    })}`;
    dlg.showModal();
    dlg.scrollTop = 0;
  });
  body.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.tt) {
      store.update((s) => { const t = claim(s).test; t.tactics = t.tactics.filter((x) => x !== el.dataset.tt); if (el.checked) t.tactics.push(el.dataset.tt); });
      draw();
      $(`[data-tt="${el.dataset.tt}"]`, body).focus();
    }
    if (el.name === 'dec') {
      store.update((s) => {
        const a = claim(s);
        a.test.decision = el.value;
        if (el.value === 'Revised' && !a.test.revised) a.test.revised = a.text;
        store.logChange(s, 'assertion', a.id, `Claim ${{ Kept: 'kept', Revised: 'changed', Dropped: 'dropped' }[el.value]} after checking: “${a.text.length > 80 ? a.text.slice(0, 80) + '…' : a.text}”`, a.test.reason || '');
      });
      draw();
      $(`[name=dec][value=${el.value}]`, body).focus();
    }
  });
  body.addEventListener('input', (e) => {
    const f = e.target.dataset.tf;
    if (!f) return;
    autosize(e.target);
    store.update((s) => { claim(s).test[f] = e.target.value; }, { silent: true });
    guide();
  });
}

export const partViews = { patterns, matrix, assertions, testing };
