// Usage: node eval/score.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const gold = JSON.parse(fs.readFileSync(path.join(here, 'gold.json'), 'utf8'));
const ids = Object.keys(gold).filter((k) => !k.startsWith('_'));
const dir = path.join(here, process.argv[2] || 'results');

export function scoreAnswers(answers, failed) {
  const s = { n: 0, correct: 0, serious: 0, under: 0, guessedNo: 0, failed: failed ? 1 : 0, errors: [] };
  for (const id of ids) {
    s.n++;
    const g = gold[id];
    const p = failed ? null : answers?.[id]?.label || null;
    if (p === g) { s.correct++; continue; }
    if (p === 'yes' || (p === 'partial' && (g === 'no' || g === 'needs_input'))) s.serious++;
    if (p !== null && ((g === 'yes' && p !== 'yes') || (g === 'partial' && (p === 'no' || p === 'needs_input')))) s.under++;
    if (g === 'needs_input' && p === 'no') s.guessedNo++;
    s.errors.push(`${id}: answer ${g}, got ${p ?? 'NONE'}`);
  }
  return s;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain && fs.existsSync(dir)) {
  const totals = {};
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const r = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    const s = scoreAnswers(r.answers, r.failed);
    const t = (totals[r.approach] ||= { runs: 0, n: 0, correct: 0, serious: 0, under: 0, guessedNo: 0, failed: 0, calls: 0, tokens: 0, model: r.model?.model });
    for (const k of ['n', 'correct', 'serious', 'under', 'guessedNo', 'failed']) t[k] += s[k];
    t.runs++; t.calls += r.usage?.calls || 0; t.tokens += (r.usage?.promptTokens || 0) + (r.usage?.completionTokens || 0);
    console.log(`\n${file}: ${s.correct}/${s.n} correct, serious ${s.serious}, under-claims ${s.under}, guessed no ${s.guessedNo}, failed ${s.failed}`);
    for (const e of s.errors) console.log('   ' + e);
  }
  console.log('\n=== Totals ===');
  for (const [a, t] of Object.entries(totals)) console.log(`${a} (${t.model}, ${t.runs} runs): accuracy ${(100 * t.correct / t.n).toFixed(1)}%, serious ${t.serious}, under-claims ${t.under}, guessed no ${t.guessedNo}, failed runs ${t.failed}, calls ${t.calls}, tokens ${t.tokens}`);
  const b = totals.baseline;
  const c = totals.checker;
  if (b && c) {
    const rules = [
      ['Baseline averages at least 1 serious error per run', b.serious / b.runs >= 1],
      ["Checker serious errors are no more than half the baseline's", c.serious <= b.serious / 2],
      ['Checker under-claims are no more than baseline + 3', c.under <= b.under + 3],
      ["Checker accuracy is at least the baseline's", c.correct / c.n >= b.correct / b.n],
      ['Checker has no failed runs', c.failed === 0],
    ];
    console.log('\n=== Rules from PLAN.md ===');
    for (const [name, ok] of rules) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
    console.log(rules.every(([, ok]) => ok) ? '\nDECISION: build' : '\nDECISION: do not build');
  }
}
