// Tests the labelling rule and the scorer. No model is called.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { labelFromParts, partsMessages, BATCH } from '../src/checker.mjs';
import { baselineMessages } from '../src/baseline.mjs';
import { scoreAnswers } from '../eval/score.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const facts = JSON.parse(fs.readFileSync(path.join(root, 'eval', 'facts.json'), 'utf8'));
const questions = JSON.parse(fs.readFileSync(path.join(root, 'eval', 'questions.json'), 'utf8')).questions;
const gold = JSON.parse(fs.readFileSync(path.join(root, 'eval', 'gold.json'), 'utf8'));
const ids = new Set(facts.facts.map((f) => f.id));
const P = (fact, verdict) => ({ claim: 'x', fact, verdict });

assert.equal(labelFromParts([P('F3', 'true')], ids).label, 'yes');
assert.equal(labelFromParts([P('F19', 'false')], ids).label, 'no');
assert.equal(labelFromParts([P('F8', 'true'), P('F9', 'false')], ids).label, 'partial');
assert.equal(labelFromParts([P('none', 'unsettled')], ids).label, 'needs_input');
assert.equal(labelFromParts([P('F3', 'true'), P('none', 'unsettled')], ids).label, 'needs_input');
assert.equal(labelFromParts([P('F99', 'true')], ids).label, 'needs_input', 'an unknown fact ID must not count');
assert.equal(labelFromParts([P('f3', 'True')], ids).label, 'yes', 'case should not matter');
assert.equal(labelFromParts([], ids).label, 'needs_input');
assert.equal(labelFromParts(undefined, ids).label, 'needs_input');

const perfect = Object.fromEntries(Object.entries(gold).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [k, { label: v }]));
const s1 = scoreAnswers(perfect, false);
assert.equal(s1.correct, 43); assert.equal(s1.serious, 0);
const s2 = scoreAnswers({ ...perfect, Q38: { label: 'yes' }, Q13: { label: 'no' }, Q33: { label: 'no' }, Q5: { label: 'needs_input' } }, false);
assert.deepEqual([s2.correct, s2.serious, s2.under, s2.guessedNo], [39, 1, 2, 1]);
assert.equal(scoreAnswers(perfect, true).correct, 0);

const rubric = fs.readFileSync(path.join(root, 'eval', 'rubric.md'), 'utf8');
const base = JSON.stringify(baselineMessages(facts, questions, rubric)).length / 4;
let chk = 0;
for (let i = 0; i < questions.length; i += BATCH) chk += JSON.stringify(partsMessages(facts, questions.slice(i, i + BATCH))).length / 4;
console.log(`All rule and scorer tests passed. Approx input tokens per run: baseline ${Math.round(base)} (1 call), checker ${Math.round(chk)} (${Math.ceil(questions.length / BATCH)} calls).`);
