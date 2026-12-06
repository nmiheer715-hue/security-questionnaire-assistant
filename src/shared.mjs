export const LABELS = ['yes', 'no', 'partial', 'needs_input'];

export function renderFacts(facts) {
  return [facts.company, facts.note, '', ...facts.facts.map((f) => `${f.id}: ${f.text}`)].join('\n');
}

export function renderQuestions(qs) {
  return qs.map((q) => `${q.id}: ${q.text}`).join('\n');
}

export function cleanLabel(s) {
  const x = String(s || '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  if (x === 'needs_input' || x === 'need_input' || x === 'unknown') return 'needs_input';
  return LABELS.includes(x) ? x : '';
}
