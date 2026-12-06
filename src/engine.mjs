// Drafts answers with the single prompt tested in eval/RESULTS.md (0 overclaims in 3 runs).
// Code then applies a safety check: an answer without a confirmed fact is sent back to the founder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBaseline } from './baseline.mjs';
import { usage } from './llm.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUBRIC = fs.readFileSync(path.join(root, 'eval', 'rubric.md'), 'utf8');
// Small batches stop the model's reply being cut off, which happened with 40 questions in one call.
// The evaluation used one batch of 43, so smaller batches are a change from what was tested.
export const BATCH_SIZE = 15;

export function guard(question, draft, factIds) {
  if (!draft || !draft.label) {
    return { label: 'needs_input', answer: '', factIds: [], note: 'The model gave no answer for this question.' };
  }
  const cited = (draft.facts || []).map((f) => String(f).trim().toUpperCase()).filter((id) => factIds.has(id));
  if (draft.label !== 'needs_input' && cited.length === 0) {
    return { label: 'needs_input', answer: '', factIds: [], note: `The model said "${draft.label}" but cited no confirmed fact, so the founder must answer this.` };
  }
  return { label: draft.label, answer: draft.label === 'needs_input' ? '' : draft.answer, factIds: draft.label === 'needs_input' ? [] : cited, note: '' };
}

export async function draftAnswers(inputFacts, questions, { today = new Date().toISOString().slice(0, 10) } = {}) {
  if (!inputFacts.facts.length) throw new Error('Confirm at least one fact before drafting answers.');
  // Questions like "in the last 12 months" need today's date.
  const facts = { ...inputFacts, note: `${inputFacts.note || ''} Today's date is ${today}.`.trim() };
  const factIds = new Set(facts.facts.map((f) => f.id));
  const before = { ...usage };
  const answers = {};
  for (let i = 0; i < questions.length; i += BATCH_SIZE) {
    const batch = questions.slice(i, i + BATCH_SIZE);
    const out = await runBaseline(facts, batch, RUBRIC);
    // Re-ask once for any question the model skipped.
    const skipped = batch.filter((q) => !out.answers[q.id]?.label);
    if (skipped.length) {
      const again = await runBaseline(facts, skipped, RUBRIC);
      for (const q of skipped) out.answers[q.id] = again.answers[q.id];
    }
    for (const q of batch) answers[q.id] = guard(q, out.answers[q.id], factIds);
  }
  const models = Object.entries(usage.byModel || {})
    .map(([m, n]) => [m, n - ((before.byModel || {})[m] || 0)])
    .filter(([, n]) => n > 0)
    .map(([m]) => m);
  return {
    answers,
    usage: { calls: usage.calls - before.calls, tokens: usage.promptTokens - before.promptTokens + usage.completionTokens - before.completionTokens, models },
  };
}
