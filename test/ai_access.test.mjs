import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { sign } from '../functions/_lib.js';
import { aiEnvironment, saveOpenAI } from '../functions/_ai_config.js';
import * as tokens from '../functions/api/settings/ai-tokens.js';
import * as provider from '../functions/api/settings/ai.js';
import * as briefs from '../functions/api/ai/briefs.js';
import * as context from '../functions/api/ai/context.js';
import { aiJson } from '../functions/_engine.js';
import { buildQuickBrief } from '../functions/_quick.js';

async function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  db.exec(`CREATE TABLE app_secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO clients (id, slug, name) VALUES (1, 'one', 'Client One'), (2, 'two', 'Client Two');
    INSERT INTO members (id, client_id, email) VALUES (1, 1, 'olivier@attia.com'), (2, 1, 'client@example.com'), (3, 2, 'other@example.com');
    INSERT INTO sessions (id, member_id, expires_at) VALUES ('owner', 1, datetime('now', '+1 day')), ('member', 2, datetime('now', '+1 day')), ('other', 3, datetime('now', '+1 day'));
    INSERT INTO client_templates (client_id, company, icp, disabled) VALUES (1, 'Our company', 'Our ICP', 'industry');`);
  const DB = { prepare(sql) {
    const statement = db.prepare(sql);
    const wrapper = (args) => ({ bind: (...a) => wrapper(a), first: async () => statement.get(...args) || null,
      all: async () => ({ results: statement.all(...args) }), run: async () => statement.run(...args) });
    return wrapper([]);
  } };
  const env = { DB, SESSION_SECRET: 'test-only-session-key' };
  const cookies = Object.fromEntries(await Promise.all(['owner', 'member', 'other'].map(async (s) => [s, `tp_session=${await sign(env.SESSION_SECRET, s)}`])));
  function call(module, method = 'GET', body, auth = 'member', query = '') {
    const headers = { 'content-type': 'application/json' };
    if (cookies[auth]) headers.cookie = cookies[auth]; else if (auth) headers.authorization = `Bearer ${auth}`;
    const request = new Request(`https://talkingpoints.gershon.ai/api/test${query}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return module[`onRequest${method[0] + method.slice(1).toLowerCase()}`]({ env, request });
  }
  async function issue(auth = 'member', extra = {}) {
    const r = await call(tokens, 'POST', { name: 'Analysis tool', ...extra }, auth);
    assert.equal(r.status, 201); return r.json();
  }
  return { db, env, call, issue };
}

test('each signed-in person can manage personal AI settings without manager privileges', async () => {
  const { call } = await setup();
  for (const module of [tokens, provider]) {
    for (const auth of ['owner', 'member', 'other']) assert.equal((await call(module, 'GET', undefined, auth)).status, 200);
    for (const auth of ['', 'invalid-token']) for (const method of ['GET', 'POST', 'DELETE']) assert.equal((await call(module, method, method === 'GET' ? undefined : {}, auth)).status, 401);
  }
});

test('credentials are encrypted and isolated between teammates, including disconnect', async () => {
  const { db, env, call } = await setup();
  await saveOpenAI(env, 1, 'sk-owner-private', 'gpt-5'); await saveOpenAI(env, 2, 'sk-member-private', 'gpt-4.1');
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM member_ai_settings').all()).includes('sk-'));
  assert.equal((await aiEnvironment(env, 1)).OPENAI_API_KEY, 'sk-owner-private');
  assert.equal((await aiEnvironment(env, 2)).OPENAI_API_KEY, 'sk-member-private');
  assert.equal((await aiEnvironment(env, 3)).OPENAI_API_KEY, '');
  const member = await (await call(provider)).text(); assert.ok(!member.includes('sk-')); assert.equal(JSON.parse(member).model, 'gpt-4.1');
  await call(provider, 'DELETE', { member_id: 1 });
  assert.equal((await aiEnvironment(env, 2)).OPENAI_API_KEY, ''); assert.equal((await aiEnvironment(env, 1)).OPENAI_API_KEY, 'sk-owner-private');
});

test('scheduled work ignores collective credentials and never charges a person', async () => {
  const { db, env } = await setup();
  await saveOpenAI(env, 2, 'sk-personal', 'gpt-4.1'); env.OPENAI_API_KEY = 'sk-collective'; env.OPENAI_MODEL = 'collective-model';
  db.prepare('INSERT INTO app_secrets VALUES (?, ?)').run('OPENAI_KEY_ENC', 'legacy-collective');
  assert.equal((await aiEnvironment(env)).OPENAI_API_KEY, ''); assert.equal((await aiEnvironment(env, 2)).OPENAI_API_KEY, 'sk-personal');
  let calls = 0; env.AI = { run: async () => ({ response: '{"company":"Acme"}' }) };
  const scheduled = await aiJson(env, 'system', 'prompt', async () => { calls++; throw new Error('must not charge'); });
  assert.equal(calls, 0); assert.match(scheduled.model, /^@cf\//);
  const own = await aiJson({ ...env, AI_MEMBER_ID: 2 }, 'system', 'prompt', async e => { assert.equal(e.OPENAI_API_KEY, 'sk-personal'); return { text: '{"company":"Acme"}', model: 'openai/gpt-4.1' }; });
  assert.equal(own.model, 'openai/gpt-4.1');
  env.DB = { prepare() { throw new Error('DB unavailable'); } }; env.AI_MEMBER_ID = 2;
  assert.match((await aiJson(env, 's', 'p', async () => { calls++; throw new Error('must not charge'); })).model, /^@cf\//); assert.equal(calls, 0);
});

test('quick analysis charges only the requester’s personal key', async () => {
  const { env } = await setup(); await saveOpenAI(env, 1, 'sk-other', 'gpt-5'); await saveOpenAI(env, 2, 'sk-requester', 'gpt-4.1');
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async (_url, init) => { assert.equal(init.headers.authorization, 'Bearer sk-requester'); return new Response(JSON.stringify({ choices: [{ message: { content: '{"company_name":"Acme","company":"A company"}' } }] })); };
    const data = await buildQuickBrief({ ...env, AI_MEMBER_ID: 2 }, { target: { domain: 'acme.com' }, site: { ok: true, name: 'Acme', text: 'A company', pages: [], social: [] }, clientName: 'One', company: '', icp: '', team: [] });
    assert.match(data.footer, /openai\/gpt-4\.1/);
  } finally { globalThis.fetch = previous; }
});

test('validation stores only the signed-in person, ignoring supplied member IDs', async () => {
  const { env, call } = await setup(); const previous = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'private upstream detail' } }), { status: 401 });
    assert.equal((await call(provider, 'POST', { key: 'sk-refused', model: 'gpt-4.1' })).status, 400); assert.equal((await aiEnvironment(env, 2)).OPENAI_API_KEY, '');
    globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }));
    assert.equal((await call(provider, 'POST', { key: 'sk-accepted', model: 'gpt-4.1', member_id: 1 })).status, 200);
    assert.equal((await aiEnvironment(env, 2)).OPENAI_API_KEY, 'sk-accepted'); assert.equal((await aiEnvironment(env, 1)).OPENAI_API_KEY, '');
  } finally { globalThis.fetch = previous; }
});

test('external access keys are personal and cannot be listed or revoked by teammates', async () => {
  const { db, call, issue } = await setup(); const key = await issue('member', { member_id: 1, client_id: 2 });
  const row = db.prepare('SELECT * FROM member_ai_access_tokens').get(); assert.equal(row.member_id, 2); assert.equal(row.client_id, 1); assert.equal(row.token_hash.length, 64);
  assert.ok(!(await (await call(tokens)).text()).includes(key.token));
  assert.deepEqual((await (await call(tokens, 'GET', undefined, 'owner')).json()).tokens, []);
  await call(tokens, 'DELETE', { id: key.id }, 'owner');
  const r = await call(context, 'GET', undefined, key.token, '?client_id=2'); assert.equal(r.status, 200); assert.equal((await r.json()).client.id, 1);
  await call(tokens, 'DELETE', { id: key.id }); assert.equal((await call(context, 'GET', undefined, key.token)).status, 401);
});

test('expired, tampered and removed-membership keys cannot read data', async () => {
  const { db, call, issue } = await setup(); const key = await issue();
  const bad = key.token.slice(0, -1) + (key.token.endsWith('0') ? '1' : '0');
  for (const auth of ['', 'owner', 'member', bad, 'ingest-token']) assert.equal((await call(briefs, 'GET', undefined, auth)).status, 401);
  db.prepare('UPDATE member_ai_access_tokens SET expires_at = ?').run('2020-01-01T00:00:00Z'); assert.equal((await call(briefs, 'GET', undefined, key.token)).status, 401);
  const current = await issue(); db.prepare('UPDATE members SET client_id = 2 WHERE id = 2').run(); assert.equal((await call(briefs, 'GET', undefined, current.token)).status, 401);
});

test('brief export remains paginated, client scoped and stripped of internal sections', async () => {
  const { db, call, issue } = await setup();
  const insert = db.prepare('INSERT INTO briefs (id, client_id, box_key, status, data) VALUES (?, ?, ?, ?, ?)');
  const data = JSON.stringify({ company: 'Acme', attention: ['secret'], mirror: { text: 'private' }, internal: 'secret', internal_notes: 'secret', crm_flags: ['secret'], streak_flags: ['secret'], industry: ['disabled'] });
  insert.run(1, 1, 'a', 'ready', data); insert.run(2, 2, 'b', 'ready', data); insert.run(3, 1, 'c', 'draft', data); insert.run(4, 1, 'd', 'ready', data);
  const { token } = await issue(); const page = await (await call(briefs, 'GET', undefined, token, '?limit=1&client_id=2')).json();
  assert.deepEqual(page.briefs.map(b => b.id), [1]); assert.equal(page.next_after, 1);
  for (const key of ['attention', 'mirror', 'internal', 'internal_notes', 'crm_flags', 'streak_flags', 'industry']) assert.ok(!(key in page.briefs[0].data));
  const next = await (await call(briefs, 'GET', undefined, token, '?limit=1&after=1')).json(); assert.deepEqual(next.briefs.map(b => b.id), [4]); assert.equal(next.next_after, null);
  for (const query of ['?after=-1', '?after=NaN', '?limit=0', '?limit=101', '?limit=1.5']) assert.equal((await call(briefs, 'GET', undefined, token, query)).status, 400);
});

test('export permits GET only and token lifetimes are validated', async () => {
  const { env, call, issue } = await setup(); const { token } = await issue();
  for (const module of [briefs, context]) {
    assert.equal((await module.onRequest({ env, request: new Request('https://example.com', { headers: { authorization: `Bearer ${token}` } }) })).status, 200);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) assert.equal((await module.onRequest({ env, request: new Request('https://example.com', { method }) })).status, 405);
  }
  for (const days of [0, 366, 1.5]) assert.equal((await call(tokens, 'POST', { name: 'Tool', days })).status, 400);
});
