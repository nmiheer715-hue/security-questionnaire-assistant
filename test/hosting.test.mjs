// Tests the backup model switch with a fake API, and workspace separation. No real model is called.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sqa-host-'));
process.env.LLM_BASE_URL = 'https://fake.example/v1';
process.env.LLM_MODEL = 'main-model';
process.env.LLM_API_KEY = 'test-key';
process.env.LLM_FALLBACK_MODEL = 'backup-model';
delete process.env.LLM_DISABLE_FALLBACK;

const { chat, usage, modelInfo } = await import('../src/llm.mjs');
const store = await import('../src/store.mjs');

const calls = [];
let mainMode = 'quota';
globalThis.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body);
  calls.push(body.model);
  if (body.model === 'main-model' && mainMode === 'quota') {
    return new Response('{"error":{"message":"Rate limit reached on tokens per day (TPD). Please try again in 7m12s."}}', { status: 429 });
  }
  if (body.model === 'main-model' && mainMode === 'bad') return new Response('{"error":"bad request"}', { status: 400 });
  return new Response(JSON.stringify({ choices: [{ message: { content: `{"from":"${body.model}"}` }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), { status: 200 });
};

assert.equal(modelInfo().backupModel, 'backup-model');

// The main model hits its daily limit, so the backup answers.
let out = await chat([{ role: 'user', content: 'hi' }]);
assert.equal(JSON.parse(out).from, 'backup-model');
assert.deepEqual(calls, ['main-model', 'backup-model']);

// The main model is now paused, so the next call goes straight to the backup without wasting a request.
calls.length = 0;
out = await chat([{ role: 'user', content: 'hi again' }]);
assert.equal(JSON.parse(out).from, 'backup-model');
assert.deepEqual(calls, ['backup-model']);
assert.equal(usage.byModel['backup-model'], 2);

// Other errors, such as a bad request, are not hidden by switching models.
process.env.LLM_MODEL = 'main-model-2';
const fetchBefore = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body);
  calls.push(body.model);
  return new Response('{"error":"bad request"}', { status: 400 });
};
await assert.rejects(chat([{ role: 'user', content: 'x' }], { json: false }), /Model API error 400/);
globalThis.fetch = fetchBefore;

// Evaluations can turn the backup off.
process.env.LLM_DISABLE_FALLBACK = '1';
process.env.LLM_MODEL = 'main-model-3';
mainMode = 'quota';
globalThis.fetch = async () => new Response('{"error":{"message":"tokens per day (TPD) limit. try again in 9m"}}', { status: 429 });
await assert.rejects(chat([{ role: 'user', content: 'x' }]), /quota reached/);
delete process.env.LLM_DISABLE_FALLBACK;

// Workspaces: strict IDs and separate data.
assert.throws(() => store.workspaceDir('../../etc'), /Invalid workspace/);
assert.throws(() => store.workspaceDir('not-a-uuid'), /Invalid workspace/);
const a = store.workspaceDir('3f2b8c1e-9d4a-4b7e-8f21-0a1b2c3d4e5f');
const b = store.workspaceDir('7c9e6679-7425-40de-944b-e07fc1f90ae7');
store.saveFacts({ company: 'A', facts: [{ text: 'Fact for A', confirmed: true }] }, a);
store.saveFacts({ company: 'B', facts: [{ text: 'Fact for B', confirmed: true }] }, b);
assert.equal(store.getFacts(a).facts[0].text, 'Fact for A');
assert.equal(store.getFacts(b).facts[0].text, 'Fact for B');
assert.ok(a.startsWith(path.join(process.env.DATA_DIR, 'workspaces')));

fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log('All hosting tests passed.');
