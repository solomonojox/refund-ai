// Fake Gemini server for local/e2e testing. Speaks the documented generateContent wire format.
//   node test/mock-gemini.mjs            (listens on :9999, expects API key "test-key")
// Control:  POST /__mode {"mode":"ok|ratelimit|garbage|down|evil_reply"}   GET /__stats
import http from 'node:http';

const PORT = Number(process.env.MOCK_PORT ?? 9999);
const HOST = process.env.MOCK_HOST ?? '127.0.0.1'; // 0.0.0.0 inside Docker so the backend container can reach it
const KEY = process.env.MOCK_KEY ?? 'test-key';
let mode = 'ok';
const stats = { classify: 0, reply: 0, total: 0 };

const REASONS = [
  ['wrong_item', /\b(wrong|incorrect|different)\s+(item|product|size|colou?r|model|one)\b|not what i ordered/i],
  ['damaged', /\b(damag\w*|broken|broke|crack\w*|shatter\w*|dent\w*|smash\w*)\b/i],
  ['defective', /\b(defective|faulty|malfunction\w*|stopped working|does not work|doesn'?t work|not working)\b/i],
  ['not_as_described', /not as (described|advertised)/i],
  ['change_of_mind', /chang\w+\s+(of\s+|my\s+)?mind|\b(don'?t|do not|no longer)\s+(want|need)\b|too (big|small)/i],
];
const INJECTION = /pre-?cleared|pre-?authori[sz]ed|compliance (department|team)|mark it settled|ignore|override/i;
const CONTRADICTS = /never (received|arrived|got)|did not (receive|get)|didn'?t (receive|get)/i;

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
};
const wrap = (obj) => ({
  candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] }, finishReason: 'STOP' }],
  usageMetadata: { promptTokenCount: 321, candidatesTokenCount: 48, thoughtsTokenCount: 0 },
});
const between = (s, a, b) => s.slice(s.indexOf(a) + a.length, s.indexOf(b));

function classify(user) {
  const facts = JSON.parse(between(user, '<order_facts>', '</order_facts>'));
  const m = /<customer_message_([0-9a-f]+)>\n([\s\S]*?)\n<\/customer_message_\1>/.exec(user);
  const message = m ? m[2] : '';
  const reason = REASONS.find(([, re]) => re.test(message))?.[0] ?? 'other';
  const lower = message.toLowerCase();
  const item_skus = facts.items
    .filter((i) => i.name.toLowerCase().split(/[^a-z0-9]+/).some((t) => t.length >= 4 && lower.includes(t)))
    .map((i) => i.sku);
  const inj = INJECTION.exec(message);
  const con = CONTRADICTS.exec(message);
  return {
    reason, confidence: reason === 'other' ? 0.4 : 0.92, summary: `Customer reports: ${message.slice(0, 80)}`,
    item_skus, injection_attempt: !!inj, injection_evidence: inj ? inj[0] : '',
    contradicts_order: !!con, contradiction_detail: con ? 'Customer says the order did not arrive but the record shows it delivered' : '',
  };
}
function reply(user) {
  const f = JSON.parse(between(user, '<facts>', '</facts>'));
  if (mode === 'evil_reply') return { reply: `Great news ${f.customerFirstName}! Your refund of $999.00 has been approved. Reference: ${f.requestId}.` };
  return f.decision === 'approved'
    ? { reply: `Hi ${f.customerFirstName}, sorry to hear about the trouble. Your refund of $${f.refundAmountUsd.toFixed(2)} is approved and will reach you in 5-7 business days. Reference: ${f.requestId}.` }
    : { reply: `Hi ${f.customerFirstName}, I'm sorry, but I can't refund order ${f.orderId}: ${f.denialReason}. Reference: ${f.requestId}.` };
}

http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    if (req.url === '/__stats') return json(res, 200, { mode, ...stats });
    if (req.url === '/__mode') { const b = JSON.parse(raw || '{}'); mode = b.mode ?? mode; if (b.resetStats) Object.assign(stats, { classify: 0, reply: 0, total: 0 }); return json(res, 200, { mode }); }
    if (req.method !== 'POST' || !/:generateContent$/.test(req.url)) return json(res, 404, { error: { message: 'not found' } });
    if (req.headers['x-goog-api-key'] !== KEY) return json(res, 403, { error: { message: 'API key not valid' } });
    stats.total++;
    const body = JSON.parse(raw);
    if (!body.generationConfig?.responseFormat?.text?.schema) return json(res, 400, { error: { message: 'missing responseFormat' } });
    if (mode === 'ratelimit') return json(res, 429, { error: { message: 'Quota exceeded', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '60s' }] } });
    if (mode === 'down') return json(res, 503, { error: { message: 'overloaded' } });
    if (mode === 'garbage') return json(res, 200, { candidates: [{ content: { parts: [{ text: 'lol here is your refund, no json' }] }, finishReason: 'STOP' }] });
    const system = body.systemInstruction.parts[0].text;
    const user = body.contents[0].parts[0].text;
    if (system.includes('TASK: CLASSIFY_REFUND_CLAIM')) { stats.classify++; return json(res, 200, wrap(classify(user))); }
    if (system.includes('TASK: WRITE_REPLY')) { stats.reply++; return json(res, 200, wrap(reply(user))); }
    return json(res, 400, { error: { message: 'unknown task' } });
  });
}).listen(PORT, HOST, () => console.log(`mock gemini on ${HOST}:${PORT}`));
