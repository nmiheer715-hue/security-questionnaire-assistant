// Usage: node eval/holdout/run.mjs --runs 3 [--start 1]
// Runs the app's real engine on the held-out set and scores it against gold.json.
process.env.LLM_DISABLE_FALLBACK = '1'; // evaluations must use exactly the configured model
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { draftAnswers } from '../../src/engine.mjs';
import { usage, modelInfo } from '../../src/llm.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const runs = Number(arg('runs', '1'));
const start = Number(arg('start', '1'));
const TODAY = '2026-12-06';
const OUT = arg('out', 'results'); // results folder, e.g. results-backup for the backup model

const facts = JSON.parse(fs.readFileSync(path.join(here, 'facts.json'), 'utf8'));
const questions = JSON.parse(fs.readFileSync(path.join(here, 'questions.json'), 'utf8')).questions;
const gold = JSON.parse(fs.readFileSync(path.join(here, 'gold.json'), 'utf8'));
const ids = questions.map((q) => q.id);
fs.mkdirSync(path.join(here, OUT), { recursive: true });

export function score(answers) {
  const s = { n: 0, correct: 0, over: 0, under: 0, guessedNo: 0, errors: [] };
  for (const id of ids) {
    s.n++;
    const g = gold[id];
    const p = answers?.[id]?.label ?? null;
    if (p === g) { s.correct++; continue; }
    if (p === 'yes' || (p === 'partial' && (g === 'no' || g === 'needs_input'))) s.over++;
    if (p !== null && ((g === 'yes' && p !== 'yes') || (g === 'partial' && (p === 'no' || p === 'needs_input')))) s.under++;
    if (g === 'needs_input' && p === 'no') s.guessedNo++;
    s.errors.push(`${id}: answer ${g}, got ${p ?? 'NONE'}${answers?.[id]?.note ? ` (${answers[id].note})` : ''}`);
  }
  return s;
}

for (let k = start; k <= runs; k++) {
  const before = { ...usage };
  const out = { run: k, model: modelInfo(), today: TODAY, startedAt: new Date().toISOString() };
  try {
    Object.assign(out, await draftAnswers(facts, questions, { today: TODAY }));
  } catch (e) {
    out.failed = true; out.error = e.message;
    fs.writeFileSync(path.join(here, OUT, `run${k}.json`), JSON.stringify(out, null, 2));
    console.log(`run ${k}: FAILED ${e.message}`);
    if (/quota reached|kept failing|Set LLM_/.test(e.message)) process.exit(1);
    continue;
  }
  out.usage = { calls: usage.calls - before.calls, tokens: usage.promptTokens + usage.completionTokens - before.promptTokens - before.completionTokens };
  fs.writeFileSync(path.join(here, OUT, `run${k}.json`), JSON.stringify(out, null, 2));
  const s = score(out.answers);
  console.log(`run ${k}: ${s.correct}/${s.n} correct, overclaims ${s.over}, under-claims ${s.under}, guessed no ${s.guessedNo}, calls ${out.usage.calls}, tokens ${out.usage.tokens}`);
  for (const e of s.errors) console.log('   ' + e);
}
