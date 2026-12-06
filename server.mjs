// Security Questionnaire Assistant: web server.
// Local: `npm start`, then open http://127.0.0.1:3000
// Hosted demo: set PUBLIC_DEMO=1 and HOST=0.0.0.0. Each visitor then gets a separate workspace and a daily drafting limit.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getFacts, saveFacts, confirmedFacts, getPromises, addPromise, workspaceDir } from './src/store.mjs';
import { draftAnswers } from './src/engine.mjs';
import { parseUpload, questionsFrom, exportFile } from './src/sheets.mjs';
import { modelInfo } from './src/llm.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DEMO = process.env.PUBLIC_DEMO === '1';
const DRAFTS_PER_DAY = Number(process.env.DRAFTS_PER_DAY || 15); // per visitor IP, hosted demo only
const MAX_QUESTIONS = PUBLIC_DEMO ? 120 : 500;

const app = express();
app.set('trust proxy', 1); // hosting platforms put a proxy in front; needed for the per-visitor limit
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
  next();
});
app.use(express.json({ limit: '15mb' }));
app.use(express.static(path.join(root, 'public')));

// On the hosted demo every request must name its workspace; locally there is one shared folder.
function dirFor(req) {
  if (!PUBLIC_DEMO) return workspaceDir(null);
  const id = req.get('x-workspace');
  if (!id) throw Object.assign(new Error('Missing workspace ID. Please reload the page.'), { status: 400 });
  return workspaceDir(id);
}

// A simple in-memory daily limit, so one visitor cannot use up the free AI allowance.
const draftCounts = new Map();
function checkDraftLimit(req) {
  if (!PUBLIC_DEMO) return;
  const day = new Date().toISOString().slice(0, 10);
  const key = `${day}|${req.ip}`;
  const n = draftCounts.get(key) || 0;
  if (n >= DRAFTS_PER_DAY) throw Object.assign(new Error(`This demo allows ${DRAFTS_PER_DAY} drafts per visitor per day. Please try again tomorrow.`), { status: 429 });
  draftCounts.set(key, n + 1);
  for (const k of draftCounts.keys()) if (!k.startsWith(day)) draftCounts.delete(k);
}

const wrap = (fn) => async (req, res) => {
  try { res.json(await fn(req)); } catch (e) {
    console.error(e.message);
    let msg = String(e.message).replace(/gsk_[A-Za-z0-9]+/g, '[key]');
    const wait = msg.match(/retry in (\d+) min/);
    if (/quota reached/.test(msg)) msg = `The free AI usage limit has been reached. Please try again${wait ? ` in about ${wait[1]} minutes` : ' later'}. Nothing was lost; your facts are saved.`;
    else if (/kept failing/.test(msg)) msg = 'The AI service is busy right now. Please try again in a minute.';
    else if (/Model API error/.test(msg)) msg = 'The AI service returned an error. Please try again.';
    res.status(e.status || 400).json({ error: msg });
  }
};
const fileBuffer = (data) => {
  const b = Buffer.from(String(data || ''), 'base64');
  if (!b.length) throw new Error('The file is empty.');
  return b;
};

app.get('/api/status', wrap(async () => ({ ...modelInfo(), keySet: Boolean(process.env.LLM_API_KEY), publicDemo: PUBLIC_DEMO, draftsPerDay: PUBLIC_DEMO ? DRAFTS_PER_DAY : null })));

app.get('/api/facts', wrap(async (req) => getFacts(dirFor(req))));
app.put('/api/facts', wrap(async (req) => saveFacts(req.body || {}, dirFor(req))));

// Demo data: made-up facts and a made-up questionnaire. Demo facts load unconfirmed, so the founder must review them.
app.post('/api/demo/facts', wrap(async (req) => {
  const demo = JSON.parse(fs.readFileSync(path.join(root, 'eval', 'facts.json'), 'utf8'));
  return saveFacts({ company: 'Tallyhub (demo)', facts: demo.facts.map((f) => ({ text: f.text, confirmed: false, source: 'demo' })) }, dirFor(req));
}));
app.get('/api/demo/questionnaire', wrap(async () => ({
  name: 'Demo customer security questionnaire.csv',
  data: fs.readFileSync(path.join(root, 'samples', 'demo-questionnaire.csv')).toString('base64'),
})));

app.post('/api/parse', wrap(async (req) => {
  const { name, data } = req.body || {};
  const parsed = await parseUpload(String(name || ''), fileBuffer(data));
  return { ...parsed, questions: questionsFrom(parsed.rows, parsed.layout) };
}));

app.post('/api/draft', wrap(async (req) => {
  const dir = dirFor(req);
  const questions = (req.body?.questions || []).map((q) => ({ id: String(q.id).slice(0, 20), text: String(q.text).slice(0, 1000) }));
  if (!questions.length) throw new Error('There are no questions to draft.');
  if (questions.length > MAX_QUESTIONS) throw new Error(`Please draft at most ${MAX_QUESTIONS} questions at a time.`);
  checkDraftLimit(req);
  return draftAnswers(confirmedFacts(dir), questions);
}));

app.post('/api/export', wrap(async (req) => {
  const dir = dirFor(req);
  const { name, data, kind, layout, answers, customer, items, minutesSpent } = req.body || {};
  if (!['csv', 'xlsx'].includes(kind)) throw new Error('Unknown file type.');
  const out = await exportFile(kind, String(name).slice(0, 200), fileBuffer(data), layout, answers || {});
  const promise = addPromise({ customer, questionnaire: name, items, minutesSpent }, dir);
  return { name: out.name, type: out.type, data: out.buffer.toString('base64'), promise };
}));

app.get('/api/promises', wrap(async (req) => getPromises(dirFor(req))));

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
app.listen(port, host, () => {
  const m = modelInfo();
  console.log(`Security Questionnaire Assistant running at http://${host}:${port}${PUBLIC_DEMO ? ' (public demo mode)' : ''}`);
  console.log(`Model: ${m.model}${m.backupModel ? ` | backup: ${m.backupModel}` : ''} | key ${process.env.LLM_API_KEY ? 'set' : 'NOT set'}`);
});
