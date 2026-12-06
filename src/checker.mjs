// Questionnaire checker. The model splits each question into parts and says which fact settles each part.
// Code then checks the fact IDs and sets the label. Unsettled parts are always sent back to the founder.
import { chatJSON } from './llm.mjs';
import { renderFacts, renderQuestions } from './shared.mjs';

export const BATCH = 8;

export function partsMessages(facts, batch) {
  return [
    { role: 'system', content: 'You check security questionnaire questions against a fixed list of facts. You are literal and never infer beyond what a fact states.' },
    {
      role: 'user',
      content: `FOUNDER'S CONFIRMED FACTS\n\n${renderFacts(facts)}\n\n---\nQUESTIONS\n\n${renderQuestions(batch)}\n\n---\nFor each question:\n1. Split it into the separate claims (parts) it asks about. Most questions have one part. "A and B" has two.\n2. For each part, find the one fact that clearly settles it. Then say whether that fact makes the part true or false, reading the claim exactly as written, including thresholds such as "at least 90 days" or "annually".\n3. If no fact clearly settles a part, use fact "none" and verdict "unsettled". A related fact is not enough; for example, encrypted databases do not settle laptop encryption.\n\nReturn only JSON: {"questions":[{"id":"Q1","parts":[{"claim":"short text","fact":"F1 or none","verdict":"true|false|unsettled","why":"short"}]}]}`,
    },
  ];
}

// The labelling rule from the rubric, applied by code.
export function labelFromParts(parts, factIds) {
  if (!Array.isArray(parts) || !parts.length) return { label: 'needs_input', reason: 'The question could not be split into parts.' };
  const verdicts = parts.map((p) => {
    const fact = String(p.fact || '').trim().toUpperCase();
    const v = String(p.verdict || '').toLowerCase().trim();
    if (!factIds.has(fact) || (v !== 'true' && v !== 'false')) return 'unsettled';
    return v;
  });
  if (verdicts.includes('unsettled')) return { label: 'needs_input', reason: 'At least one part is not settled by a confirmed fact.' };
  if (verdicts.every((v) => v === 'true')) return { label: 'yes', reason: 'Every part is confirmed by a fact.' };
  if (verdicts.every((v) => v === 'false')) return { label: 'no', reason: 'The facts show every part is false.' };
  return { label: 'partial', reason: 'Some parts are true and some are false.' };
}

export async function runChecker(facts, questions) {
  const factIds = new Set(facts.facts.map((f) => f.id));
  const answers = {};
  for (let i = 0; i < questions.length; i += BATCH) {
    const batch = questions.slice(i, i + BATCH);
    const out = await chatJSON(partsMessages(facts, batch));
    const byId = Object.fromEntries((out?.questions || []).map((q) => [String(q.id).trim(), q.parts]));
    for (const q of batch) {
      const parts = byId[q.id];
      answers[q.id] = { ...labelFromParts(parts, factIds), parts: parts || [] };
    }
  }
  return { answers };
}
