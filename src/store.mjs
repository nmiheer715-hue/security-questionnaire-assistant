// Stores facts and promises in local JSON files. Nothing leaves the server except the model call.
// Each function takes the workspace folder. On a hosted demo, every visitor has their own folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR || path.join(root, 'data');

// A workspace ID from the browser becomes a folder name, so only a strict UUID format is accepted.
export function workspaceDir(id) {
  if (!id) return DATA_DIR;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw Object.assign(new Error('Invalid workspace ID.'), { status: 400 });
  return path.join(DATA_DIR, 'workspaces', id.toLowerCase());
}

function file(dir, name) {
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, name);
}
function read(dir, name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch { return fallback; }
}
function write(dir, name, value) {
  const f = file(dir, name);
  fs.writeFileSync(f + '.tmp', JSON.stringify(value, null, 2));
  fs.renameSync(f + '.tmp', f);
}

// ---------- Facts ----------
// A fact is { id, topic, text, confirmed, updatedAt, textChangedAt, source }.
// Only confirmed facts are used to draft answers.
export function getFacts(dir = DATA_DIR) {
  return read(dir, 'facts.json', { company: '', facts: [] });
}

export const MAX_FACTS = 300;

export function saveFacts(input, dir = DATA_DIR) {
  const old = getFacts(dir);
  const byId = new Map(old.facts.map((f) => [f.id, f]));
  // The counter only goes up, so a deleted fact's ID is never given to a new fact.
  let next = Math.max(Number(old.lastId) || 0, old.facts.reduce((m, f) => Math.max(m, Number(String(f.id).slice(1)) || 0), 0));
  const now = new Date().toISOString();
  const facts = [];
  for (const f of (input.facts || []).slice(0, MAX_FACTS)) {
    const text = String(f.text || '').trim().slice(0, 2000);
    if (!text) continue;
    const prev = f.id && byId.get(f.id);
    const id = prev ? prev.id : `F${++next}`;
    const changed = !prev || prev.text !== text || Boolean(prev.confirmed) !== Boolean(f.confirmed);
    facts.push({
      id,
      topic: String(f.topic || '').trim().slice(0, 200),
      text,
      confirmed: Boolean(f.confirmed),
      source: ['founder', 'answer', 'demo'].includes(f.source) ? f.source : prev?.source || 'founder',
      updatedAt: changed ? now : prev.updatedAt,
      // Records when the wording changed, so promises based on the old wording can be flagged.
      textChangedAt: !prev || prev.text !== text ? now : prev.textChangedAt || prev.updatedAt,
    });
  }
  const saved = { company: String(input.company ?? old.company ?? '').trim().slice(0, 200), lastId: next, facts };
  write(dir, 'facts.json', saved);
  return saved;
}

export function confirmedFacts(dir = DATA_DIR) {
  const all = getFacts(dir);
  return { company: all.company, note: "These are the founder's confirmed facts. Anything not listed is unknown.", facts: all.facts.filter((f) => f.confirmed) };
}

// ---------- Promises ----------
// Each exported questionnaire records what was promised to that customer.
export function getPromises(dir = DATA_DIR) {
  const records = read(dir, 'promises.json', []);
  const facts = new Map(getFacts(dir).facts.map((f) => [f.id, f]));
  return records.map((r) => ({
    ...r,
    items: r.items.map((it) => {
      const changed = (it.factIds || []).filter((id) => {
        const f = facts.get(id);
        return !f || !f.confirmed || (f.textChangedAt && f.textChangedAt > r.exportedAt);
      });
      return { ...it, changedFacts: changed };
    }),
  }));
}

export function addPromise(record, dir = DATA_DIR) {
  const records = read(dir, 'promises.json', []);
  const saved = {
    id: `P${records.length + 1}`,
    customer: String(record.customer || 'Unnamed customer').slice(0, 200),
    questionnaire: String(record.questionnaire || '').slice(0, 200),
    exportedAt: new Date().toISOString(),
    minutesSpent: Number(record.minutesSpent) || null,
    items: (record.items || []).slice(0, 1000).map((it) => ({
      questionId: String(it.questionId || '').slice(0, 50),
      question: String(it.question || '').slice(0, 1000),
      label: String(it.label || '').slice(0, 20),
      answer: String(it.answer || '').slice(0, 2000),
      factIds: Array.isArray(it.factIds) ? it.factIds.map(String).slice(0, 20) : [],
    })),
  };
  records.push(saved);
  write(dir, 'promises.json', records);
  return saved;
}
