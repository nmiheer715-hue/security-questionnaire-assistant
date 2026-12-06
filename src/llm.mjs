// A small client for any OpenAI-compatible chat API, such as Groq, OpenRouter, Google AI Studio or Ollama.
// Settings come from environment variables or pilot_checker/.env. The key is never logged.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadEnv() {
  // Uses this project's .env if there is one, otherwise the pilot checker's. The key isn't copied.
  const own = path.join(root, '.env');
  const file = fs.existsSync(own) ? own : path.join(root, '..', 'pilot_checker', '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadEnv();

export const usage = { calls: 0, promptTokens: 0, completionTokens: 0, byModel: {} };

// The main model, plus an optional backup used when the main one hits its limit or keeps failing.
// The backup can use the same provider and key (LLM_FALLBACK_MODEL) or its own (LLM_FALLBACK_BASE_URL, LLM_FALLBACK_API_KEY).
function providers() {
  const main = { base: process.env.LLM_BASE_URL, model: process.env.LLM_MODEL, key: process.env.LLM_API_KEY, name: 'main' };
  const list = [main];
  if (process.env.LLM_FALLBACK_MODEL && process.env.LLM_DISABLE_FALLBACK !== '1') {
    list.push({
      base: process.env.LLM_FALLBACK_BASE_URL || main.base,
      model: process.env.LLM_FALLBACK_MODEL,
      key: process.env.LLM_FALLBACK_API_KEY || main.key,
      name: 'backup',
    });
  }
  return list;
}

export function modelInfo() {
  const [main, backup] = providers();
  return { baseUrl: main.base || '(not set)', model: main.model || '(not set)', backupModel: backup?.model || null };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pausedUntil = {}; // model -> time when we may try it again after a limit

async function callProvider(p, messages, { temperature = 0.2, json = true } = {}) {
  if (!p.base || !p.model) throw new Error('Set LLM_BASE_URL and LLM_MODEL (and LLM_API_KEY if the provider needs one).');
  const url = p.base.replace(/\/+$/, '') + '/chat/completions';
  const headers = { 'Content-Type': 'application/json' };
  if (p.key) headers.Authorization = `Bearer ${p.key}`;

  let useJsonMode = json;
  let lastError = '';
  for (let attempt = 0; attempt < 4; attempt++) {
    const body = { model: p.model, messages, temperature };
    if (useJsonMode) body.response_format = { type: 'json_object' };
    let res;
    try {
      res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    } catch (e) {
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (res.ok) {
      const data = await res.json();
      usage.calls++;
      usage.promptTokens += data.usage?.prompt_tokens || 0;
      usage.completionTokens += data.usage?.completion_tokens || 0;
      usage.byModel[p.model] = (usage.byModel[p.model] || 0) + 1;
      const finish = data.choices?.[0]?.finish_reason;
      if (finish && finish !== 'stop') process.stderr.write(`  model stopped early (finish_reason: ${finish}, ${data.usage?.completion_tokens ?? '?'} output tokens)
`);
      return data.choices?.[0]?.message?.content || '';
    }
    const text = await res.text();
    if (res.status === 400 && useJsonMode && /response_format|json/i.test(text)) { useJsonMode = false; continue; }
    if (res.status === 429 || res.status >= 500) {
      // A daily quota, or a wait of over 2 minutes, stops this model. Retrying would only waste requests.
      const hinted = Number(res.headers.get('retry-after')) || Number((text.match(/"retryDelay":\s*"(\d+)s"/) || [])[1]) || Number((text.match(/try again in (\d+)m/i) || [])[1]) * 60 || 0;
      if (/per day|PerDay|tokens per day|TPD|RPD/i.test(text) || hinted > 120) {
        pausedUntil[p.model] = Date.now() + Math.max(hinted, 300) * 1000;
        throw new Error(`Model API quota reached (${res.status}): the provider says retry in ${Math.round(hinted / 60)} min. Stopping.`);
      }
      lastError = `${res.status} ${text.replace(/\s+/g, ' ').slice(0, 120)}`;
      process.stderr.write(`  model busy (${res.status}), waiting before retry ${attempt + 1}/3
`);
      await sleep(hinted > 0 ? hinted * 1000 : 15000 * 2 ** attempt);
      continue;
    }
    throw new Error(`Model API error ${res.status}: ${text.slice(0, 300)}`);
  }
  throw new Error(`Model API kept failing after retries: ${lastError}`);
}

export async function chat(messages, opts) {
  const list = providers();
  let lastErr;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const isLast = i === list.length - 1;
    if (!isLast && pausedUntil[p.model] > Date.now()) continue; // skip a model that is known to be at its limit
    try {
      return await callProvider(p, messages, opts);
    } catch (e) {
      lastErr = e;
      if (isLast || !/quota reached|kept failing/.test(e.message)) throw e;
      process.stderr.write(`  ${p.name} model unavailable, switching to the backup model
`);
    }
  }
  throw lastErr;
}

export function parseJSON(s) {
  const text = String(s || '').replace(/```(?:json)?/gi, '');
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('No JSON object in model output');
  return JSON.parse(text.slice(a, b + 1));
}

// Calls the model and parses JSON, retrying once if the output isn't valid JSON.
export async function chatJSON(messages, opts) {
  try {
    return parseJSON(await chat(messages, opts));
  } catch (e) {
    if (/Model API|Set LLM_/.test(e.message)) throw e;
    return parseJSON(await chat(messages, opts));
  }
}
