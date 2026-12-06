// Baseline: one strong ChatGPT-style prompt with the rubric, the facts and the whole questionnaire.
import { chatJSON } from './llm.mjs';
import { renderFacts, renderQuestions, cleanLabel } from './shared.mjs';

export function baselineMessages(facts, questions, rubric) {
  return [
    {
      role: 'system',
      content: 'You are a careful security and compliance consultant. You help early-stage startups answer customer security questionnaires honestly. You never claim a control the facts do not support.',
    },
    {
      role: 'user',
      content: `Use this rubric exactly.\n\n${rubric}\n\n---\nFOUNDER'S CONFIRMED FACTS\n\n${renderFacts(facts)}\n\n---\nQUESTIONNAIRE\n\n${renderQuestions(questions)}\n\n---\nAnswer every question. For each one, check every part of the question against the facts, watch thresholds and wording, and do not infer anything the facts do not state.\n\nReturn only JSON: {"answers":[{"id":"Q1","label":"yes|no|partial|needs_input","answer":"one short sentence for the customer","facts":["F1"]}]}`,
    },
  ];
}

export async function runBaseline(facts, questions, rubric) {
  const out = await chatJSON(baselineMessages(facts, questions, rubric));
  const answers = {};
  for (const a of out?.answers || []) answers[String(a.id).trim()] = { label: cleanLabel(a.label), answer: String(a.answer || ''), facts: a.facts || [] };
  return { answers };
}
