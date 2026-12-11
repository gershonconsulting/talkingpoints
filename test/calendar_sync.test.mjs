import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { syncCalendar, eligibleMeeting } from '../functions/_calendar_sync.js';
import { encryptText, sign } from '../functions/_lib.js';
import { onRequestGet as callback } from '../functions/api/google/callback.js';
import { onRequestGet as getBrief } from '../functions/api/calendar-briefs.js';

const now = Date.parse('2026-12-11T14:00:00Z');
const event = (id, colorId = '10') => ({ id, colorId, summary: 'Call Jane [Acme]', start: { dateTime: '2026-12-20T15:00:00Z' }, attendees: [{ email: 'jane@acme.com' }] });
async function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  db.exec("INSERT INTO clients (id, slug, name) VALUES (1, 'test', 'Test'); INSERT INTO members (id, client_id, email, can_manage) VALUES (1, 1, 'manager@test.com', 1)");
  const env = { SESSION_SECRET: 'test-secret', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', DB: {
    prepare(sql) { let args = []; return { bind(...values) { args = values; return this; },
      async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
      async first() { return db.prepare(sql).get(...args) || null; },
      async all() { return { results: db.prepare(sql).all(...args) }; } }; },
  } };
  db.prepare('INSERT INTO client_settings (client_id, google_refresh_enc, google_email) VALUES (1, ?, ?)').run(await encryptText(env, 'refresh'), 'manager@test.com');
  return { db, env, client: { id: 1, slug: 'test', name: 'Test' } };
}
const report = () => ({ notes: [], meetings_prepared: 0, more: false });

test('daily scan paginates, creates without Streak, drains backlog and never duplicates', async () => {
  const { db, env, client } = await setup();
  const original = globalThis.fetch;
  let scans = 0, builds = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes('/token')) return Response.json({ access_token: 'access' });
    scans++;
    const page = new URL(url).searchParams.get('pageToken');
    return Response.json(page ? { items: [event('red', '11'), event('blue', '9')] } : { items: [event('green')], nextPageToken: 'second' });
  };
  const research = async () => { builds++; return { header: { company: 'Acme' } }; };
  try {
    const first = report();
    await syncCalendar(env, client, first, { now, research });
    assert.equal(first.meetings_prepared, 1);
    assert.equal(first.more, true);
    await syncCalendar(env, client, report(), { now, research });
    await syncCalendar(env, client, report(), { now, research });
    assert.equal(scans, 2); // two pages, one discovery
    assert.equal(builds, 2);
    await syncCalendar(env, client, report(), { now: now + 86400000, research });
    assert.equal(scans, 4);
    assert.equal(builds, 2);
    assert.equal(db.prepare("SELECT count(*) AS n FROM calendar_briefs WHERE status = 'ready'").get().n, 2);
  } finally { globalThis.fetch = original; db.close(); }
});

test('failed Calendar access leaves the day retryable', async () => {
  const { db, env, client } = await setup();
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response('', { status: 401 });
  try {
    await syncCalendar(env, client, report(), { now });
    const state = db.prepare('SELECT * FROM calendar_sync').get();
    assert.equal(state.checked_day, '');
    assert.equal(state.lease_until, 0);
    assert.match(state.error, /Reconnect/);
  } finally { globalThis.fetch = original; db.close(); }
});

test('failed research retries saved queue without re-reading Google', async () => {
  const { db, env, client } = await setup();
  const original = globalThis.fetch;
  let scans = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes('/token')) return Response.json({ access_token: 'access' });
    scans++; return Response.json({ items: [event('green')] });
  };
  try {
    await syncCalendar(env, client, report(), { now, research: async () => { throw new Error('temporary failure'); } });
    assert.equal(db.prepare('SELECT status FROM calendar_briefs').get().status, 'pending');
    await syncCalendar(env, client, report(), { now, research: async () => ({ header: {} }) });
    assert.equal(db.prepare('SELECT status FROM calendar_briefs').get().status, 'ready');
    assert.equal(scans, 1);
  } finally { globalThis.fetch = original; db.close(); }
});

test('filters cancelled, all-day, kickoff and other-colour meetings', () => {
  assert.equal(eligibleMeeting(event('ok')), true);
  for (const change of [{ status: 'cancelled' }, { colorId: '9' }, { summary: 'Kick-off Acme' }, { start: { date: '2026-12-20' } }]) {
    assert.equal(eligibleMeeting({ ...event('no'), ...change }), false);
  }
});

test('OAuth callback rejects missing state and a changed client or permission before exchanging tokens', async () => {
  const { db, env } = await setup();
  const sid = await sign(env.SESSION_SECRET, 'session');
  db.prepare('INSERT INTO sessions VALUES (?, 1, ?)').run('session', '2099-01-01');
  for (const [query, cookie, expected] of [['', '', 'expired'], ['?state=abc', 'tp_gstate=1:2:abc', 'expired']]) {
    const res = await callback({ env, request: new Request(`https://example.com/api/google/callback${query}`, { headers: { cookie: `tp_session=${sid}; ${cookie}` } }) });
    assert.match(res.headers.get('location'), new RegExp(expected));
  }
  db.exec('UPDATE members SET can_manage = 0');
  const res = await callback({ env, request: new Request('https://example.com/api/google/callback?state=abc', { headers: { cookie: `tp_session=${sid}; tp_gstate=1:1:abc` } }) });
  assert.match(res.headers.get('location'), /forbidden/);
  db.close();
});

test('another running scan cannot claim the same day', async () => {
  const { db, env, client } = await setup();
  db.prepare('INSERT INTO calendar_sync (client_id, lease_until) VALUES (1, ?)').run(now + 600000);
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Google must not be queried'); };
  try {
    const r = report();
    await syncCalendar(env, client, r, { now });
    assert.deepEqual(r.notes, []);
    assert.equal(db.prepare('SELECT count(*) AS n FROM calendar_briefs').get().n, 0);
  } finally { globalThis.fetch = original; db.close(); }
});

test('meeting briefs require login and cannot be opened from another campaign', async () => {
  const { db, env } = await setup();
  db.exec("INSERT INTO clients (id, slug, name) VALUES (2, 'other', 'Other')");
  db.prepare("INSERT INTO calendar_briefs (client_id, calendar_id, event_id, event, starts_at, status) VALUES (2, 'primary', 'other', '{}', '2026-12-20', 'ready')").run();
  const unsigned = await getBrief({ env, request: new Request('https://example.com/api/calendar-briefs?id=1') });
  assert.equal(unsigned.status, 401);
  db.prepare('INSERT INTO sessions VALUES (?, 1, ?)').run('session', '2099-01-01');
  const signed = await getBrief({ env, request: new Request('https://example.com/api/calendar-briefs?id=1', { headers: { cookie: `tp_session=${await sign(env.SESSION_SECRET, 'session')}` } }) });
  assert.equal(signed.status, 404);
  db.close();
});

test('disconnect prevents calendar access and queue processing', async () => {
  const { db, env, client } = await setup();
  db.exec("UPDATE client_settings SET google_refresh_enc = ''");
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('must not fetch'); };
  try {
    const r = report();
    await syncCalendar(env, client, r, { now });
    assert.deepEqual(r.notes, ['calendar not connected']);
    assert.equal(r.meetings_prepared, 0);
  } finally { globalThis.fetch = original; db.close(); }
});
