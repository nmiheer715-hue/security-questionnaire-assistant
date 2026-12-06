// Security Questionnaire Assistant: browser app. Vanilla JS, no build step.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LABELS = { yes: 'Yes', no: 'No', partial: 'Partially', needs_input: 'Needs your input' };
const TOPICS = [
  'SOC 2 or ISO 27001 status', 'Penetration testing', 'Encryption at rest', 'Encryption in transit', 'MFA for staff',
  'MFA for customer users', 'Single sign-on (SSO)', 'Backups', 'Backup restore testing', 'Incident response plan',
  'Past security incidents', 'Data location', 'Subprocessors', 'Payment card data', 'Access reviews', 'Offboarding',
  'Background checks', 'Security training', 'Logging and retention', 'Log monitoring and alerts',
  'Vulnerability scanning', 'Written security policies', 'GDPR DPA', 'Data deletion', 'Contractor access',
  'Cyber insurance', 'Business continuity / disaster recovery', 'Laptop encryption', 'Password manager',
  'Security owner', 'Web application firewall', 'Bug bounty / disclosure',
];

const state = { facts: { company: '', facts: [] }, factsDirty: false, upload: null, answers: {}, startedAt: null, filter: 'all' };

// ---------- Helpers ----------
// A random workspace ID kept in this browser. On the hosted demo it keeps each visitor's data separate.
const WORKSPACE = (() => {
  try {
    let id = localStorage.getItem('sqa-workspace');
    if (!id) { id = crypto.randomUUID(); localStorage.setItem('sqa-workspace', id); }
    return id;
  } catch { return crypto.randomUUID(); }
})();
async function api(method, url, body) {
  const headers = { 'X-Workspace': WORKSPACE };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
function toast(msg, isError = false) {
  const d = document.createElement('div');
  d.textContent = msg;
  if (isError) d.className = 'error';
  $('#toast').appendChild(d);
  setTimeout(() => d.remove(), isError ? 9000 : 4000);
}
async function busy(btn, label, fn) {
  const old = btn.textContent;
  btn.disabled = true; btn.textContent = label; btn.classList.add('spinner');
  try { return await fn(); } catch (e) { toast(e.message, true); } finally { btn.disabled = false; btn.textContent = old; btn.classList.remove('spinner'); }
}
function showStep(name) {
  document.querySelectorAll('.steps button').forEach((b) => b.classList.toggle('active', b.dataset.step === name));
  document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.id !== name; });
  if (name === 'promises') loadPromises();
  if (name === 'review') renderReview();
}
const toBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]);
  r.onerror = () => reject(new Error('Could not read the file.'));
  r.readAsDataURL(file);
});
const factById = (id) => state.facts.facts.find((f) => f.id === id);

// ---------- Step 1: facts ----------
function renderFacts() {
  $('#company').value = state.facts.company || '';
  const list = $('#factList');
  if (!state.facts.facts.length) {
    list.innerHTML = '<p class="muted">No facts yet. Add your first fact, or load the demo facts to try the app.</p>';
  } else {
    list.innerHTML = state.facts.facts.map((f, i) => `
      <div class="fact ${f.confirmed ? 'confirmed' : 'unconfirmed'}" data-i="${i}">
        <div class="id">${esc(f.id || 'new')}</div>
        <div>
          <textarea data-k="text" rows="2" aria-label="Fact ${esc(f.id || 'new')}" placeholder="${esc(f.topic ? `${f.topic}: write what is true, including what you don't do` : 'Write one fact')}">${esc(f.text)}</textarea>
          <div class="meta">${f.topic ? esc(f.topic) + ' · ' : ''}${f.source === 'answer' ? 'added while answering a questionnaire' : f.source === 'demo' ? 'demo fact' : 'added by you'}</div>
        </div>
        <label class="check"><input type="checkbox" data-k="confirmed" ${f.confirmed ? 'checked' : ''}> Confirmed</label>
        <button class="ghost" data-k="remove" aria-label="Remove fact">Remove</button>
      </div>`).join('');
  }
  const confirmed = state.facts.facts.filter((f) => f.confirmed && f.text.trim()).length;
  $('#factsState').textContent = `${confirmed} of ${state.facts.facts.length} confirmed${state.factsDirty ? ' · unsaved changes' : ''}`;
  $('#topicList').innerHTML = TOPICS.map((t) => `<button class="chip" data-topic="${esc(t)}">+ ${esc(t)}</button>`).join('');
}
function markDirty() {
  state.factsDirty = true;
  const confirmed = state.facts.facts.filter((f) => f.confirmed && f.text.trim()).length;
  $('#factsState').textContent = `${confirmed} of ${state.facts.facts.length} confirmed · unsaved changes`;
}
$('#factList').addEventListener('input', (e) => {
  const row = e.target.closest('.fact');
  if (!row) return;
  const f = state.facts.facts[Number(row.dataset.i)];
  if (e.target.dataset.k === 'text') f.text = e.target.value;
  if (e.target.dataset.k === 'confirmed') { f.confirmed = e.target.checked; row.className = `fact ${f.confirmed ? 'confirmed' : 'unconfirmed'}`; }
  markDirty();
});
$('#factList').addEventListener('click', (e) => {
  if (e.target.dataset.k !== 'remove') return;
  state.facts.facts.splice(Number(e.target.closest('.fact').dataset.i), 1);
  markDirty(); renderFacts(); markDirty();
});
$('#company').addEventListener('input', (e) => { state.facts.company = e.target.value; markDirty(); });
$('#addFact').onclick = () => { state.facts.facts.push({ text: '', confirmed: false }); markDirty(); renderFacts(); markDirty(); $('#factList .fact:last-child textarea')?.focus(); };
$('#topicList').addEventListener('click', (e) => {
  const t = e.target.dataset.topic;
  if (!t) return;
  state.facts.facts.push({ topic: t, text: '', confirmed: false });
  markDirty(); renderFacts(); markDirty();
  $('#factList .fact:last-child textarea')?.focus();
});
async function saveFacts() {
  state.facts = await api('PUT', '/api/facts', state.facts);
  state.factsDirty = false;
  renderFacts();
}
$('#saveFacts').onclick = (e) => busy(e.target, 'Saving', async () => { await saveFacts(); toast('Facts saved.'); });
$('#demoFacts').onclick = (e) => {
  if (state.facts.facts.length && !confirm('This replaces your current facts with the demo facts. Continue?')) return;
  busy(e.target, 'Loading', async () => {
    state.facts = await api('POST', '/api/demo/facts');
    state.factsDirty = false; renderFacts();
    toast('Demo facts loaded. They are unconfirmed: read and tick each one you accept.');
  });
};

// ---------- Step 2: questionnaire ----------
function colName(i) { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function questionsFrom(rows, layout) {
  const out = [];
  rows.forEach((r, i) => {
    if (i <= layout.headerRow) return;
    const text = String(r[layout.questionCol] || '').trim();
    if (text.length >= 8) out.push({ id: `R${i + 1}`, row: i, text });
  });
  return out;
}
function renderLayout() {
  const u = state.upload;
  const width = Math.max(...u.rows.map((r) => r.length), 1);
  const header = (c) => (u.layout.headerRow >= 0 ? String(u.rows[u.layout.headerRow][c] || '') : '');
  const colOpt = (c) => `<option value="${c}">${colName(c)}${header(c) ? ' — ' + esc(header(c).slice(0, 40)) : ''}</option>`;
  $('#qCol').innerHTML = Array.from({ length: width }, (_, c) => colOpt(c)).join('');
  $('#qCol').value = u.layout.questionCol;
  $('#hRow').innerHTML = '<option value="-1">No header row</option>' + u.rows.slice(0, 15).map((r, i) => `<option value="${i}">Row ${i + 1}</option>`).join('');
  $('#hRow').value = u.layout.headerRow;
  $('#aCol').innerHTML = `<option value="-1">A new "Answer" column</option>` + Array.from({ length: width }, (_, c) => colOpt(c)).join('');
  $('#aCol').value = u.layout.answerCol;
  u.questions = questionsFrom(u.rows, u.layout);
  const shown = u.rows.slice(0, 12);
  $('#preview').innerHTML = shown.map((r, i) => `<tr class="${i === u.layout.headerRow ? 'hrow' : ''}">${Array.from({ length: width }, (_, c) => `<td class="${c === u.layout.questionCol ? 'qcol' : ''}">${esc(String(r[c] || '').slice(0, 120))}</td>`).join('')}</tr>`).join('');
  const confirmed = state.facts.facts.filter((f) => f.confirmed).length;
  $('#draftInfo').textContent = `${u.questions.length} questions found in column ${colName(u.layout.questionCol)}. Drafting uses your ${confirmed} confirmed facts and about ${Math.ceil(u.questions.length / 15)} AI call(s).`;
  $('#layout').hidden = false;
}
['#qCol', '#hRow', '#aCol'].forEach((s) => $(s).addEventListener('change', () => {
  const u = state.upload;
  u.layout = { questionCol: Number($('#qCol').value), headerRow: Number($('#hRow').value), answerCol: Number($('#aCol').value) };
  renderLayout();
}));
async function loadQuestionnaire(name, data) {
  const parsed = await api('POST', '/api/parse', { name, data });
  state.upload = { name, data, ...parsed };
  state.answers = {};
  state.startedAt = Date.now();
  $('#fileName').textContent = name;
  renderLayout();
}
$('#file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  if (f.size > 10 * 1024 * 1024) return toast('That file is over 10 MB.', true);
  try { await loadQuestionnaire(f.name, await toBase64(f)); } catch (err) { toast(err.message, true); }
  e.target.value = '';
});
$('#demoQ').onclick = (e) => busy(e.target, 'Loading', async () => {
  const d = await api('GET', '/api/demo/questionnaire');
  if (!$('#customer').value) $('#customer').value = 'Northwind Retail (demo)';
  await loadQuestionnaire(d.name, d.data);
});
$('#draft').onclick = (e) => {
  if (state.factsDirty) return toast('Save your facts first (step 1).', true);
  if (!state.facts.facts.some((f) => f.confirmed)) return toast('Confirm at least one fact in step 1 first.', true);
  if (!$('#customer').value.trim()) return toast('Enter the customer name. It is used for your promise record.', true);
  const qs = state.upload?.questions || [];
  if (!qs.length) return toast('No questions found. Check the question column.', true);
  busy(e.target, 'Drafting', async () => {
    const out = await api('POST', '/api/draft', { questions: qs.map((q) => ({ id: q.id, text: q.text })) });
    state.answers = Object.fromEntries(qs.map((q) => [q.id, { ...out.answers[q.id], approved: false }]));
    const backupUsed = state.status?.backupModel && (out.usage.models || []).includes(state.status.backupModel);
    toast(`Drafted ${qs.length} answers with ${out.usage.calls} AI call(s) and ${out.usage.tokens.toLocaleString()} tokens${backupUsed ? `, partly using the backup model (${state.status.backupModel})` : ''}.`);
    showStep('review');
  });
};

// ---------- Step 3: review ----------
function renderReview() {
  const qs = state.upload?.questions || [];
  if (!qs.length || !Object.keys(state.answers).length) {
    $('#summary').innerHTML = ''; $('#cards').innerHTML = '<p class="muted">Draft answers in step 2 first.</p>';
    return;
  }
  const counts = { yes: 0, no: 0, partial: 0, needs_input: 0 };
  let approved = 0;
  for (const q of qs) { const a = state.answers[q.id]; counts[a.label] = (counts[a.label] || 0) + 1; if (a.approved) approved++; }
  $('#summary').innerHTML = Object.entries(counts).map(([k, v]) => `<span class="pill ${k}">${LABELS[k]}: ${v}</span>`).join('') + `<span class="pill done">Approved: ${approved} of ${qs.length}</span>`;
  const shown = qs.filter((q) => {
    const a = state.answers[q.id];
    return state.filter === 'all' || (state.filter === 'needs' && a.label === 'needs_input') || (state.filter === 'open' && !a.approved);
  });
  $('#cards').innerHTML = shown.map((q) => card(q, state.answers[q.id])).join('') || '<p class="muted">Nothing to show for this filter.</p>';
}
function card(q, a) {
  const cites = (a.factIds || []).map((id) => { const f = factById(id); return `<div><b>${esc(id)}</b> ${f ? esc(f.text) : '<span class="flag">This fact no longer exists.</span>'}</div>`; }).join('');
  const unsupported = a.label !== 'needs_input' && !(a.factIds || []).length;
  if (a.label === 'needs_input') {
    return `<div class="card needs_input" data-id="${esc(q.id)}">
      <div class="q">${esc(q.text)}</div>
      <p class="note">${esc(a.note || 'Your confirmed facts don\'t answer this, so the AI didn\'t guess.')}</p>
      <div class="grid">
        <label class="field small">Your answer <select data-k="flabel"><option value="">Choose</option><option value="yes">Yes</option><option value="no">No</option><option value="partial">Partially</option></select></label>
        <label class="field" style="max-width:none">Details for the customer (also saved as a fact) <textarea data-k="ftext" rows="2" placeholder="e.g. We do not currently hold cyber liability insurance."></textarea></label>
      </div>
      <div class="cardfoot">
        <label class="check"><input type="checkbox" data-k="fsave" checked> Save as a confirmed fact for future questionnaires</label>
        <button class="primary" data-k="fuse">Use my answer</button>
      </div>
    </div>`;
  }
  return `<div class="card ${a.approved ? 'approved' : ''}" data-id="${esc(q.id)}">
    <div class="q">${esc(q.text)}</div>
    <div class="grid">
      <label class="field small">Answer <select data-k="label">${['yes', 'no', 'partial'].map((l) => `<option value="${l}" ${a.label === l ? 'selected' : ''}>${LABELS[l]}</option>`).join('')}</select></label>
      <label class="field" style="max-width:none">Text for the customer <textarea data-k="answer" rows="2">${esc(a.answer)}</textarea></label>
    </div>
    ${cites ? `<div class="cites"><b>Based on your facts:</b>${cites}</div>` : ''}
    ${unsupported ? '<p class="warn">No confirmed fact supports this answer. Check it carefully before approving.</p>' : ''}
    ${a.note ? `<p class="note">${esc(a.note)}</p>` : ''}
    <div class="cardfoot"><span></span><label class="check"><input type="checkbox" data-k="approved" ${a.approved ? 'checked' : ''}> Approved</label></div>
  </div>`;
}
$('#filter').addEventListener('change', (e) => { state.filter = e.target.value; renderReview(); });
$('#cards').addEventListener('change', (e) => {
  const c = e.target.closest('.card'); if (!c) return;
  const a = state.answers[c.dataset.id];
  if (e.target.dataset.k === 'label') { a.label = e.target.value; a.approved = false; renderReview(); }
  if (e.target.dataset.k === 'approved') { a.approved = e.target.checked; renderReview(); }
});
$('#cards').addEventListener('input', (e) => {
  const c = e.target.closest('.card'); if (!c) return;
  if (e.target.dataset.k === 'answer') { const a = state.answers[c.dataset.id]; a.answer = e.target.value; }
});
$('#cards').addEventListener('click', (e) => {
  if (e.target.dataset.k !== 'fuse') return;
  const c = e.target.closest('.card');
  const q = state.upload.questions.find((x) => x.id === c.dataset.id);
  const label = c.querySelector('[data-k="flabel"]').value;
  const text = c.querySelector('[data-k="ftext"]').value.trim();
  const saveAsFact = c.querySelector('[data-k="fsave"]').checked;
  if (!label) return toast('Choose Yes, No or Partially.', true);
  if (!text) return toast('Write the details. They are what the customer sees.', true);
  busy(e.target, 'Saving', async () => {
    let factIds = [];
    if (saveAsFact) {
      if (state.factsDirty) await saveFacts();
      state.facts.facts.push({ topic: q.text.slice(0, 80), text, confirmed: true, source: 'answer' });
      await saveFacts();
      const f = [...state.facts.facts].reverse().find((x) => x.text === text);
      if (f) factIds = [f.id];
    }
    state.answers[q.id] = { label, answer: text, factIds, note: saveAsFact ? '' : 'Answered by you, not saved as a fact.', approved: true };
    renderReview();
  });
});
$('#approveCited').onclick = () => {
  let n = 0;
  for (const a of Object.values(state.answers)) if (a.label !== 'needs_input' && (a.factIds || []).length && !a.approved) { a.approved = true; n++; }
  renderReview();
  toast(n ? `Approved ${n} answers that cite your facts. Scroll through them to check the wording.` : 'Nothing new to approve.');
};
$('#export').onclick = (e) => {
  const u = state.upload;
  if (!u) return toast('Load a questionnaire first.', true);
  const qs = u.questions.filter((q) => state.answers[q.id]?.approved && state.answers[q.id].label !== 'needs_input');
  if (!qs.length) return toast('Approve at least one answer first.', true);
  const open = u.questions.length - qs.length;
  if (open && !confirm(`${open} question(s) are not approved and will be left blank. Export anyway?`)) return;
  busy(e.target, 'Exporting', async () => {
    const answers = Object.fromEntries(qs.map((q) => [q.row, { label: state.answers[q.id].label, answer: state.answers[q.id].answer }]));
    const items = qs.map((q) => ({ questionId: q.id, question: q.text, label: state.answers[q.id].label, answer: state.answers[q.id].answer, factIds: state.answers[q.id].factIds }));
    const minutesSpent = state.startedAt ? Math.round((Date.now() - state.startedAt) / 6000) / 10 : null;
    const out = await api('POST', '/api/export', { name: u.name, data: u.data, kind: u.kind, layout: u.layout, answers, customer: $('#customer').value.trim(), items, minutesSpent });
    const bytes = Uint8Array.from(atob(out.data), (ch) => ch.charCodeAt(0));
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([bytes], { type: out.type }));
    link.download = out.name; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    toast(`Exported "${out.name}" in ${minutesSpent} minutes. Saved to your promise record.`);
    showStep('promises');
  });
};

// ---------- Step 4: promises ----------
async function loadPromises() {
  try {
    const list = await api('GET', '/api/promises');
    if (!list.length) { $('#promiseList').innerHTML = '<p class="muted">Nothing exported yet.</p>'; return; }
    $('#promiseList').innerHTML = list.slice().reverse().map((p) => {
      const flagged = p.items.filter((it) => it.changedFacts.length);
      return `<div class="promise">
        <div class="row gap wrap"><strong>${esc(p.customer)}</strong><span class="muted">${esc(p.questionnaire)} · ${new Date(p.exportedAt).toLocaleString()}${p.minutesSpent ? ` · ${p.minutesSpent} min` : ''}</span>
        ${flagged.length ? `<span class="pill needs_input">${flagged.length} answer(s) to review</span>` : '<span class="pill yes">Up to date</span>'}</div>
        <details ${flagged.length ? 'open' : ''}><summary>${p.items.length} answers given</summary><ul>
          ${p.items.map((it) => `<li><span class="pill ${esc(it.label)}">${LABELS[it.label] || esc(it.label)}</span> ${esc(it.question)}<br><span class="muted">${esc(it.answer)}</span>
            ${it.changedFacts.length ? `<br><span class="flag">Fact ${it.changedFacts.map(esc).join(', ')} has changed or been unconfirmed since this was sent. Check whether this customer needs an update.</span>` : ''}</li>`).join('')}
        </ul></details></div>`;
    }).join('');
  } catch (e) { toast(e.message, true); }
}

// ---------- Start ----------
document.querySelectorAll('.steps button').forEach((b) => { b.onclick = () => showStep(b.dataset.step); });
window.addEventListener('beforeunload', (e) => { if (state.factsDirty || Object.keys(state.answers).length) { e.preventDefault(); e.returnValue = ''; } });
(async () => {
  try {
    const s = await api('GET', '/api/status');
    state.status = s;
    $('#model').textContent = s.keySet ? `Model: ${s.model}` : 'No model key set';
    if (s.publicDemo) {
      $('#demoBanner').hidden = false;
      $('#demoBanner').textContent = `Public demo: please use made-up data only. Your facts are kept only in this browser's workspace and are deleted when the demo server restarts. Limit: ${s.draftsPerDay} drafts per day.`;
    }
    $('#model').className = `badge ${s.keySet ? 'ok' : 'bad'}`;
  } catch { $('#model').textContent = 'Server not reachable'; $('#model').className = 'badge bad'; }
  try { state.facts = await api('GET', '/api/facts'); } catch (e) { toast(e.message, true); }
  renderFacts();
})();
