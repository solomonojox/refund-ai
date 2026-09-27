import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { GeminiProvider } from './gemini.provider';
import { LlmError } from './llm.types';

type Reply = { status: number; body?: unknown; raw?: string; headers?: Record<string, string> } | 'hang';
interface Call { url: string; headers: http.IncomingHttpHeaders; body: any }

let server: http.Server;
let base = '';
let calls: Call[] = [];
let script: (n: number, call: Call) => Reply = () => ({ status: 200, body: ok({ a: 1 }) });

const ok = (obj: unknown, extra: Record<string, unknown> = {}) => ({
  candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] }, finishReason: 'STOP', ...extra }],
  usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 2 },
});

before(async () => {
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const call: Call = { url: req.url ?? '', headers: req.headers, body: raw ? JSON.parse(raw) : null };
      calls.push(call);
      const r = script(calls.length, call);
      if (r === 'hang') return; // never answer
      res.writeHead(r.status, { 'content-type': 'application/json', ...(r.headers ?? {}) });
      res.end(r.raw ?? JSON.stringify(r.body ?? {}));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as any).port}/v1beta`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

const make = (o: Partial<ConstructorParameters<typeof GeminiProvider>[0]> = {}, sleeps: number[] = []) =>
  new GeminiProvider({ apiKey: 'sk-test-KEY', model: 'm-test', baseUrl: base, timeoutMs: 400, maxRetries: 2, sleep: async (ms) => void sleeps.push(ms), ...o });
const reset = (s?: typeof script) => {
  calls = [];
  script = s ?? (() => ({ status: 200, body: ok({ a: 1 }) }));
};
const req = { system: 'SYS', user: 'USR', schema: { type: 'object', properties: { a: { type: 'integer' } } } };
const rejects = (p: Promise<unknown>, kind: string) =>
  assert.rejects(p, (e: any) => e instanceof LlmError && e.kind === kind, `expected LlmError(${kind})`);

test('sends the documented request shape and keeps the key in a header only', async () => {
  reset();
  const r = await make().generateJson(req);
  const c = calls[0];
  assert.equal(c.url, '/v1beta/models/m-test:generateContent');
  assert.equal(c.headers['x-goog-api-key'], 'sk-test-KEY');
  assert.ok(!c.url.includes('sk-test-KEY'), 'key must not appear in the URL');
  assert.equal(c.body.systemInstruction.parts[0].text, 'SYS');
  assert.deepEqual(c.body.contents, [{ role: 'user', parts: [{ text: 'USR' }] }]);
  assert.equal(c.body.generationConfig.temperature, 0);
  assert.deepEqual(c.body.generationConfig.responseFormat, { text: { mimeType: 'application/json', schema: req.schema } });
  assert.deepEqual(r.json, { a: 1 });
  assert.deepEqual(r.usage, { input: 10, output: 5, thoughts: 2 });
  assert.equal(r.model, 'm-test');
});

test('thinkingLevel is only sent when configured', async () => {
  reset();
  await make().generateJson(req);
  assert.equal(calls[0].body.generationConfig.thinkingConfig, undefined);
  reset();
  await make({ thinkingLevel: 'low' }).generateJson(req);
  assert.deepEqual(calls[0].body.generationConfig.thinkingConfig, { thinkingLevel: 'low' });
});

test('429 with a short retryDelay is waited out and retried', async () => {
  reset((n) => (n === 1 ? { status: 429, body: { error: { message: 'quota', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '2s' }] } } } : { status: 200, body: ok({ a: 2 }) }));
  const sleeps: number[] = [];
  const r = await make({}, sleeps).generateJson(req);
  assert.deepEqual(r.json, { a: 2 });
  assert.equal(r.attempts, 2);
  assert.deepEqual(sleeps, [2000]);
});

test('429 with a long retryDelay fails fast (no waiting) so the caller can fall back', async () => {
  reset(() => ({ status: 429, body: { error: { message: 'quota', details: [{ retryDelay: '45s' }] } } }));
  const sleeps: number[] = [];
  await rejects(make({}, sleeps).generateJson(req), 'rate_limit');
  assert.equal(calls.length, 1);
  assert.equal(sleeps.length, 0);
});

test('Retry-After header is honoured', async () => {
  reset((n) => (n === 1 ? { status: 429, body: {}, headers: { 'retry-after': '3' } } : { status: 200, body: ok({ a: 3 }) }));
  const sleeps: number[] = [];
  await make({}, sleeps).generateJson(req);
  assert.deepEqual(sleeps, [3000]);
});

test('gives up after maxRetries and reports rate_limit', async () => {
  reset(() => ({ status: 429, body: { error: { message: 'quota', details: [{ retryDelay: '1s' }] } } }));
  await rejects(make().generateJson(req), 'rate_limit');
  assert.equal(calls.length, 3); // 1 + 2 retries
});

test('5xx is retried', async () => {
  reset((n) => (n < 3 ? { status: 503, body: { error: { message: 'overloaded' } } } : { status: 200, body: ok({ a: 5 }) }));
  const r = await make().generateJson(req);
  assert.deepEqual(r.json, { a: 5 });
  assert.equal(r.attempts, 3);
});

test('400 (bad key) is not retried and the error never contains the key', async () => {
  reset(() => ({ status: 400, body: { error: { message: 'API key not valid. Please pass a valid API key.' } } }));
  await assert.rejects(make().generateJson(req), (e: any) => {
    assert.equal(e.kind, 'http');
    assert.equal(e.status, 400);
    assert.ok(!e.message.includes('sk-test-KEY'));
    return true;
  });
  assert.equal(calls.length, 1);
});

test('API revision mismatch: retries once with the legacy structured-output fields and remembers it', async () => {
  reset((_n, c) =>
    c.body.generationConfig.responseFormat
      ? { status: 400, body: { error: { message: 'Invalid JSON payload received. Unknown name "responseFormat" at generation_config' } } }
      : { status: 200, body: ok({ a: 9 }) },
  );
  const p = make();
  const r = await p.generateJson(req);
  assert.deepEqual(r.json, { a: 9 });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(calls[1].body.generationConfig.responseSchema, req.schema);
  assert.equal(calls[1].body.generationConfig.responseFormat, undefined);
  await p.generateJson(req); // next call goes straight to the working shape
  assert.equal(calls.length, 3);
  assert.equal(calls[2].body.generationConfig.responseMimeType, 'application/json');
});

test('a hung connection times out', async () => {
  reset(() => 'hang');
  await rejects(make({ timeoutMs: 150 }).generateJson(req), 'timeout');
});

test('blocked prompt / blocked candidate / truncated output are classified', async () => {
  reset(() => ({ status: 200, body: { promptFeedback: { blockReason: 'SAFETY' } } }));
  await rejects(make().generateJson(req), 'blocked');
  reset(() => ({ status: 200, body: ok({ a: 1 }, { finishReason: 'SAFETY' }) }));
  await rejects(make().generateJson(req), 'blocked');
  reset(() => ({ status: 200, body: ok({ a: 1 }, { finishReason: 'MAX_TOKENS' }) }));
  await rejects(make().generateJson(req), 'bad_output');
  reset(() => ({ status: 200, body: { candidates: [] } }));
  await rejects(make().generateJson(req), 'bad_output');
});

test('tolerates fenced JSON, JSON inside prose, and ignores thinking parts', async () => {
  const text = (t: string, extra: object[] = []) => ({ status: 200, body: { candidates: [{ content: { parts: [...extra, { text: t }] }, finishReason: 'STOP' }] } });
  reset(() => text('```json\n{"a": 7}\n```'));
  assert.deepEqual((await make().generateJson(req)).json, { a: 7 });
  reset(() => text('Sure! Here you go: {"a": 8} hope that helps'));
  assert.deepEqual((await make().generateJson(req)).json, { a: 8 });
  reset(() => text('{"a": 6}', [{ text: 'internal reasoning...', thought: true }]));
  assert.deepEqual((await make().generateJson(req)).json, { a: 6 });
  reset(() => text('definitely not json'));
  await rejects(make().generateJson(req), 'bad_output');
});

test('circuit breaker opens after repeated infrastructure failures, then recovers', async () => {
  reset(() => ({ status: 500, body: { error: { message: 'boom' } } }));
  const p = make({ maxRetries: 0, breakerThreshold: 2, breakerCooldownMs: 250 });
  await rejects(p.generateJson(req), 'http');
  await rejects(p.generateJson(req), 'http');
  assert.equal(p.status().circuitOpen, true);
  const before = calls.length;
  await rejects(p.generateJson(req), 'circuit_open');
  assert.equal(calls.length, before, 'no request while the breaker is open');
  await new Promise((r) => setTimeout(r, 300));
  reset();
  assert.deepEqual((await p.generateJson(req)).json, { a: 1 });
  assert.equal(p.status().circuitOpen, false);
});

test('bad model output does NOT trip the breaker (it is not an outage)', async () => {
  reset(() => ({ status: 200, body: { candidates: [{ content: { parts: [{ text: 'garbage' }] }, finishReason: 'STOP' }] } }));
  const p = make({ breakerThreshold: 2 });
  for (let i = 0; i < 4; i++) await rejects(p.generateJson(req), 'bad_output');
  assert.equal(p.status().circuitOpen, false);
});
