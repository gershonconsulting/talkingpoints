// v1.18.0: the hourly job calls /api/cron/run in short steps (plan / leads / meetings / send / reports).
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/cron/run.js';

const env = (clients) => ({
  INGEST_TOKEN: 't',
  DB: { prepare: () => ({ all: async () => ({ results: clients }), bind() { return this; }, first: async () => null, run: async () => ({}) }) },
});
const req = (q) => new Request(`https://x/api/cron/run?${q}`, { method: 'POST', headers: { authorization: 'Bearer t' } });

test('step=plan lists client slugs only', async () => {
  const res = await onRequestPost({ request: req('step=plan'), env: env([{ id: 1, slug: 'a' }, { id: 2, slug: 'b' }]) });
  assert.deepEqual((await res.json()).clients, ['a', 'b']);
});

test('client= limits the run to one client; meetings step skips leads and sends', async () => {
  const res = await onRequestPost({ request: req('client=b&step=meetings'), env: env([{ id: 1, slug: 'a' }, { id: 2, slug: 'b' }]) });
  const out = await res.json();
  assert.equal(out.report.length, 1);
  assert.equal(out.report[0].client, 'b');
  assert.equal(out.friday_report, null);
});

test('wrong token is refused', async () => {
  const r = new Request('https://x/api/cron/run?step=plan', { method: 'POST', headers: { authorization: 'Bearer nope' } });
  assert.equal((await onRequestPost({ request: r, env: env([]) })).status, 403);
});
