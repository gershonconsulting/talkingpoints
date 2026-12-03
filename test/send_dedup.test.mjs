// node --test test/send_dedup.test.mjs
// 2026-12-02: the same brief must not reach the same recipients twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emailBrief, briefIdempotencyKey, alreadySentRecently } from '../functions/_brief.js';

test('idempotency key: stable per lead + recipient set (order/case-insensitive) + day', () => {
  const d = new Date('2026-12-01T11:47:00Z');
  const a = briefIdempotencyKey('box1', ['B@x.com', 'a@x.com'], d);
  assert.equal(a, briefIdempotencyKey('box1', ['a@x.com', 'b@x.com'], new Date('2026-12-01T23:59:00Z')));
  assert.notEqual(a, briefIdempotencyKey('box1', ['a@x.com'], d));
  assert.notEqual(a, briefIdempotencyKey('box2', ['a@x.com', 'b@x.com'], d));
  assert.notEqual(a, briefIdempotencyKey('box1', ['a@x.com', 'b@x.com'], new Date('2026-12-02T00:01:00Z')));
  assert.ok(a.length <= 256);
});

function fakeEnv(rows) {
  const log = [];
  const env = {
    EMAIL_ENABLED: 'true', RESEND_API_KEY: 'k',
    DB: { prepare: (sql) => ({ bind: (...a) => ({
      all: async () => ({ results: /FROM send_log/.test(sql) ? rows : [] }),
      first: async () => (/FROM recipients|recipients/.test(sql) ? null : null),
      run: async () => { log.push(sql); return {}; },
    }) }) },
  };
  return { env, log };
}

test('ledger: same lead + same recipients within 24h is a duplicate; other recipients are not', async () => {
  const { env } = fakeEnv([{ to_list: 'olivier@gershonconsulting.com' }]);
  assert.equal(await alreadySentRecently(env, 'b', ['Olivier@gershonconsulting.com']), true);
  assert.equal(await alreadySentRecently(env, 'b', ['other@gershonconsulting.com']), false);
  assert.equal(await alreadySentRecently(fakeEnv([]).env, 'b', ['olivier@gershonconsulting.com']), false);
  assert.equal(await alreadySentRecently({ DB: null }, 'b', ['a@b.c']), false); // ledger errors never block
});

test('Resend request carries the Idempotency-Key header', async () => {
  const { sendEmail } = await import('../functions/_lib.js');
  const calls = []; const orig = globalThis.fetch;
  globalThis.fetch = async (u, i) => { calls.push(i.headers); return { ok: true, json: async () => ({ id: 'x' }) }; };
  try {
    await sendEmail({ RESEND_API_KEY: 'k' }, { to: ['a@gershonconsulting.com'], subject: 's', html: 'h', text: 't', idempotencyKey: briefIdempotencyKey('b', ['a@gershonconsulting.com']) });
  } finally { globalThis.fetch = orig; }
  assert.match(calls[0]['idempotency-key'], /^brief-b-/);
});
