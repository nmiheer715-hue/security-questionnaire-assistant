// Usage: node eval/run.mjs --approach baseline|checker --runs 3
process.env.LLM_DISABLE_FALLBACK = '1'; // evaluations must use exactly the configured model
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBaseline } from '../src/baseline.mjs';
import { runChecker } from '../src/checker.mjs';
import { usage, modelInfo } from '../src/llm.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const approach = arg('approach');
const runs = Number(arg('runs', '1'));
if (!['baseline', 'checker'].includes(approach)) throw new Error('--approach must be baseline or checker');

const facts = JSON.parse(fs.readFileSync(path.join(here, 'facts.json'), 'utf8'));
const questions = JSON.parse(fs.readFileSync(path.join(here, 'questions.json'), 'utf8')).questions;
const rubric = fs.readFileSync(path.join(here, 'rubric.md'), 'utf8');
fs.mkdirSync(path.join(here, 'results'), { recursive: true });

const start = Number(arg('start', '1')); // continue after a stopped run without repeating finished runs
for (let k = start; k <= runs; k++) {
  const before = { ...usage };
  const out = { approach, run: k, model: modelInfo(), startedAt: new Date().toISOString() };
  try {
    Object.assign(out, approach === 'baseline' ? await runBaseline(facts, questions, rubric) : await runChecker(facts, questions));
  } catch (e) {
    if (/Set LLM_|Model API error 4(01|03|04)|quota reached|kept failing/.test(e.message)) throw e;
    out.failed = true;
    out.error = e.message;
  }
  out.usage = { calls: usage.calls - before.calls, promptTokens: usage.promptTokens - before.promptTokens, completionTokens: usage.completionTokens - before.completionTokens };
  fs.writeFileSync(path.join(here, 'results', `${approach}_run${k}.json`), JSON.stringify(out, null, 2));
  console.log(`${approach} run ${k}: ${out.failed ? 'FAILED ' + out.error : Object.keys(out.answers).length + ' answers'}`);
}
console.log('Total usage:', usage);
