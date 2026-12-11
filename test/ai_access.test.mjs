import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { sign } from '../functions/_lib.js';
import { aiEnvironment, saveOpenAI } from '../functions/_ai_config.js';
import { aiClient } from '../functions/_ai_access.js';
import * as tokens from '../functions/api/admin/ai-tokens.js';
import * as provider from '../functions/api/admin/ai.js';
import * as briefs from '../functions/api/ai/briefs.js';
import * as context from '../functions/api/ai/context.js';
import { aiJson } from '../functions/_engine.js';

async function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  db.exec(`CREATE TABLE app_secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO clients (id, slug, name) VALUES (1, 'one', 'Client One'), (2, 'two', 'Client Two');
    INSERT INTO members (id, client_id, email) VALUES (1, 1, 'olivier@attia.com'), (2, 1, 'client@example.com');
    INSERT INTO sessions (id, member_id, expires_at) VALUES ('owner', 1, datetime('now', '+1 day')), ('member', 2, datetime('now', '+1 day'));
    INSERT INTO client_templates (client_id, company, icp, disabled) VALUES (1, 'Our company', 'Our ICP', 'industry');`);
  const DB = {
    prepare(sql) {
      const statement = db.prepare(sql);
      const wrapper = (args) => ({
        bind: (...a) => wrapper(a),
        first: async () => statement.get(...args) || null,
        all: async () => ({ results: statement.all(...args) }),
        run: async () => statement.run(...args),
      });
      return wrapper([]);
    },
    batch: async (statements) => {
      db.exec('BEGIN');
      try { const results = await Promise.all(statements.map((s) => s.run())); db.exec('COMMIT'); return results; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
  const env = { DB, SESSION_SECRET: 'test-only-session-key' };
  const cookies = Object.fromEntries(await Promise.all(['owner', 'member'].map(async (s) => [s, `tp_session=${await sign(env.SESSION_SECRET, s)}`])));
  function call(module, method = 'GET', body, auth = 'owner', query = '') {
    const headers = { 'content-type': 'application/json' };
    if (cookies[auth]) headers.cookie = cookies[auth];
    else if (auth) headers.authorization = `Bearer ${auth}`;
    const request = new Request(`https://talkingpoints.gershon.ai/api/test${query}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return module[`onRequest${method[0] + method.slice(1).toLowerCase()}`]({ env, request });
  }
  async function issue(client_id = 1) {
    const r = await call(tokens, 'POST', { client_id, name: 'Analysis tool' });
    assert.equal(r.status, 201);
    return r.json();
  }
  return { db, env, call, issue };
}

test('only the owner can manage provider settings or external keys', async () => {
  const { call } = await setup();
  for (const module of [tokens, provider]) {
    for (const auth of ['', 'member', 'invalid-token']) {
      for (const method of ['GET', 'POST', 'DELETE']) assert.equal((await call(module, method, method === 'GET' ? undefined : {}, auth)).status, 404);
    }
  }
});

test('issued key is hashed, scoped, shown only at creation and revocable', async () => {
  const { db, call, issue } = await setup();
  const key = await issue();
  const stored = db.prepare('SELECT * FROM ai_access_tokens').get();
  assert.notEqual(stored.token_hash, key.token);
  assert.equal(stored.token_hash.length, 64);
  assert.equal(stored.client_id, 1);
  const listing = await call(tokens);
  const serialized = JSON.stringify(await listing.json());
  assert.ok(!serialized.includes(key.token));
  assert.ok(!serialized.includes(stored.token_hash));
  const r = await call(context, 'GET', undefined, key.token, '?client_id=2');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { client: { id: 1, slug: 'one', name: 'Client One' }, company: 'Our company', icp: 'Our ICP' });
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal((await call(tokens, 'DELETE', { id: key.id })).status, 200);
  assert.equal((await call(context, 'GET', undefined, key.token)).status, 401);
});

test('missing, session-only, tampered and expired credentials cannot read data', async () => {
  const { db, call, issue } = await setup();
  const key = await issue();
  const tampered = key.token.slice(0, -1) + (key.token.endsWith('0') ? '1' : '0');
  for (const auth of ['', 'owner', 'member', tampered, 'ingest-token']) {
    for (const module of [briefs, context]) assert.equal((await call(module, 'GET', undefined, auth)).status, 401);
  }
  db.prepare('UPDATE ai_access_tokens SET expires_at = ?').run('2020-01-01T00:00:00Z');
  assert.equal((await call(briefs, 'GET', undefined, key.token)).status, 401);
});

test('ready briefs paginate within one client and strip internal and disabled sections', async () => {
  const { db, call, issue } = await setup();
  const insert = db.prepare('INSERT INTO briefs (id, client_id, box_key, status, data) VALUES (?, ?, ?, ?, ?)');
  const data = JSON.stringify({ header: { company: 'Acme' }, company: { text: 'Public company' }, attention: ['secret'], mirror: { text: 'private quotes' }, internal: 'secret', internal_notes: 'secret', crm_flags: ['secret'], streak_flags: ['secret'], industry: ['disabled'] });
  insert.run(1, 1, 'a', 'ready', data);
  insert.run(2, 2, 'b', 'ready', JSON.stringify({ company: 'OTHER CLIENT' }));
  insert.run(3, 1, 'c', 'draft', data);
  insert.run(4, 1, 'd', 'ready', data);
  const { token } = await issue();
  const page = await (await call(briefs, 'GET', undefined, token, '?limit=1&client_id=2')).json();
  assert.deepEqual(page.briefs.map((b) => b.id), [1]);
  assert.equal(page.next_after, 1);
  for (const key of ['attention', 'mirror', 'internal', 'internal_notes', 'crm_flags', 'streak_flags', 'industry']) assert.ok(!(key in page.briefs[0].data));
  const next = await (await call(briefs, 'GET', undefined, token, '?limit=1&after=1')).json();
  assert.deepEqual(next.briefs.map((b) => b.id), [4]);
  assert.equal(next.next_after, null);
  for (const query of ['?after=-1', '?after=NaN', '?limit=0', '?limit=101', '?limit=1.5']) assert.equal((await call(briefs, 'GET', undefined, token, query)).status, 400);
});

test('external API dispatch permits GET only', async () => {
  const { env, issue } = await setup();
  const { token } = await issue();
  for (const module of [briefs, context]) {
    assert.equal((await module.onRequest({ env, request: new Request('https://example.com', { headers: { authorization: `Bearer ${token}` } }) })).status, 200);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) assert.equal((await module.onRequest({ env, request: new Request('https://example.com', { method }) })).status, 405);
  }
});

test('token creation rejects nonexistent clients, invalid expiry and invalid labels', async () => {
  const { call } = await setup();
  assert.equal((await call(tokens, 'POST', { client_id: 999, name: 'Tool' })).status, 404);
  for (const b of [{ client_id: 1, name: '' }, { client_id: '1', name: 'Tool' }, { client_id: 1, name: 'Tool', days: 0 }, { client_id: 1, name: 'Tool', days: 366 }]) assert.equal((await call(tokens, 'POST', b)).status, 400);
});

test('saved OpenAI credentials are encrypted, loaded for generation, and overridden by deployment secrets', async () => {
  const { db, env, call } = await setup();
  await saveOpenAI(env, 'sk-test-private', 'gpt-4.1');
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM app_secrets').all()).includes('sk-test-private'));
  const loaded = await aiEnvironment(env);
  assert.equal(loaded.OPENAI_API_KEY, 'sk-test-private');
  assert.equal(loaded.OPENAI_MODEL, 'gpt-4.1');
  const override = await aiEnvironment({ ...env, OPENAI_API_KEY: 'sk-deployment', OPENAI_MODEL: 'custom-model' });
  assert.equal(override.OPENAI_API_KEY, 'sk-deployment');
  assert.equal(override.OPENAI_MODEL, 'custom-model');
  const result = await aiJson(env, 'system', 'prompt', async (e) => {
    assert.equal(e.OPENAI_API_KEY, 'sk-test-private');
    return { text: '{"company":"Acme"}', model: 'openai/gpt-4.1' };
  });
  assert.equal(result.model, 'openai/gpt-4.1');
  const status = await (await call(provider)).text();
  assert.ok(!status.includes('sk-test-private'));
  assert.equal(JSON.parse(status).configured, true);
  assert.equal((await call(provider, 'DELETE')).status, 200);
  assert.equal((await aiEnvironment(env)).OPENAI_API_KEY, '');
});

test('provider test validates the requested model and never saves a refused key', async () => {
  const { env, call } = await setup();
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async (_url, init) => {
      assert.equal(JSON.parse(init.body).model, 'gpt-4.1');
      return new Response(JSON.stringify({ error: { message: 'sensitive upstream detail' } }), { status: 401 });
    };
    const refused = await call(provider, 'POST', { key: 'sk-refused', model: 'gpt-4.1' });
    assert.equal(refused.status, 400);
    assert.ok(!(await refused.text()).includes('sensitive upstream detail'));
    assert.equal((await aiEnvironment(env)).OPENAI_API_KEY, '');
    globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }));
    assert.equal((await call(provider, 'POST', { key: 'sk-accepted', model: 'gpt-4.1' })).status, 200);
    assert.equal((await aiEnvironment(env)).OPENAI_API_KEY, 'sk-accepted');
    env.OPENAI_API_KEY = 'sk-deployment';
    assert.equal((await call(provider, 'POST', { key: 'sk-replacement' })).status, 409);
    assert.equal((await call(provider, 'DELETE')).status, 409);
  } finally { globalThis.fetch = previous; }
});

test('OpenAPI describes authenticated read operations only', () => {
  const spec = JSON.parse(readFileSync(new URL('../public/ai-openapi.json', import.meta.url), 'utf8'));
  assert.equal(spec.components.securitySchemes.bearerAuth.scheme, 'bearer');
  assert.deepEqual(spec.security, [{ bearerAuth: [] }]);
  for (const path of Object.values(spec.paths)) assert.deepEqual(Object.keys(path), ['get']);
});
