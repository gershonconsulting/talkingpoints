// v1.21.0: tomorrow's red/Basil prospect calls → talking points emailed to Olivier by the app itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isProspectEvent, parseTitle, inviteFlags, nyMidnight, nextDay, prospectSubject, leadFromInvite,
  prospectMeetings, outsideGuest, decodeFields, PROSPECT_CLIENT,
} from '../functions/_prospect_meetings.js';
import { onRequestPost } from '../functions/api/cron/prospect-meetings.js';

const ev = (over = {}) => ({
  id: 'e1', status: 'confirmed', colorId: '11',
  summary: 'VideoCall Jane Doe [Acme Robotics] - Olivier Attia [Gershon Consulting]',
  start: { dateTime: '2026-12-09T10:00:00-05:00' },
  attendees: [
    { email: 'olivier@gershonconsulting.com', self: true, responseStatus: 'accepted' },
    { email: 'jane@acme-robotics.fr', displayName: 'Jane Doe', responseStatus: 'accepted' },
  ],
  ...over,
});

test('red (closing) and Basil (opening) calls with an outside attendee are prospect meetings', () => {
  assert.equal(isProspectEvent(ev()), true);
  assert.equal(isProspectEvent(ev({ colorId: '10' })), true);
});

test('other colours, KickOffs, all-day, cancelled and internal-only events are not', () => {
  for (const c of ['1', '7', '8', '5', '3', undefined]) assert.equal(isProspectEvent(ev({ colorId: c })), false, `colour ${c}`);
  assert.equal(isProspectEvent(ev({ summary: 'KickOff Jane [Acme]' })), false);
  assert.equal(isProspectEvent(ev({ summary: 'Kick-off Jane [Acme]' })), false);
  assert.equal(isProspectEvent(ev({ start: { date: '2026-12-09' } })), false);
  assert.equal(isProspectEvent(ev({ status: 'cancelled' })), false);
  assert.equal(isProspectEvent(ev({ attendees: [{ email: 'olivier@gershonconsulting.com', self: true }, { email: 'nicolette.jones@gershonconsulting.com' }, { email: 'oattia@gmail.com' }] })), false);
});

test('YouCanBook.me title gives person and company', () => {
  assert.deepEqual(parseTitle('VideoCall Jane Doe [Acme Robotics] - Olivier Attia [Gershon Consulting]'), { person: 'Jane Doe', company: 'Acme Robotics' });
  assert.deepEqual(parseTitle('Lunch with Bob'), { person: '', company: '' });
});

test('declined by Olivier and unanswered by the prospect are flagged', () => {
  const e = ev({ attendees: [{ email: 'olivier@gershonconsulting.com', self: true, responseStatus: 'declined' }, { email: 'jane@acme.fr', responseStatus: 'needsAction' }] });
  const chips = inviteFlags(e, outsideGuest(e)).map((f) => f.chip);
  assert.deepEqual(chips, ['INVITE DECLINED', 'RSVP UNANSWERED']);
  assert.deepEqual(inviteFlags(ev(), outsideGuest(ev())), []);
});

test('New York day boundaries across EST and EDT', () => {
  assert.equal(nyMidnight('2026-12-09').toISOString(), '2026-12-09T05:00:00.000Z');
  assert.equal(nyMidnight('2026-07-01').toISOString(), '2026-07-01T04:00:00.000Z');
  assert.equal(nextDay('2026-12-31'), '2027-01-01');
});

test('subject follows "Talking Points : Company - Person - Date"', () => {
  assert.equal(prospectSubject('Acme', 'Jane Doe', '2026-12-09T15:00:00Z'), 'Talking Points : Acme - Jane Doe - December 9, 2026');
});

test('a prospect with no Streak box is briefed from the invite', () => {
  const l = leadFromInvite(ev({ description: 'Topic: <b>US launch</b>' }), outsideGuest(ev()));
  assert.equal(l.company, 'Acme Robotics');
  assert.equal(l.leadName, 'Jane Doe');
  assert.equal(l.leadEmail, 'jane@acme-robotics.fr');
  assert.match(l.notes, /US launch/);
});

// D1 stub: no calendar connected anywhere, claims always succeed.
const db = () => {
  const runs = [];
  return {
    runs,
    prepare: (sql) => ({ bind(...a) { this.a = a; return this; }, first: async () => null, all: async () => ({ results: [] }), run: async function () { runs.push([sql, this.a]); return { meta: { changes: 1 } }; } }),
  };
};

test('before 7 AM New York nothing happens', async () => {
  const r = { notes: [], emails_sent: 0 };
  await prospectMeetings({ DB: db() }, { id: 9, slug: PROSPECT_CLIENT }, r, { now: Date.parse('2026-12-08T10:00:00Z') }); // 5 AM NY
  assert.match(r.notes[0], /before 7 AM/);
});

test('calendar not connected: Olivier gets one notice, nothing else', async () => {
  const sent = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push({ url: String(url), body: JSON.parse(init.body) }); return new Response('{"id":"x"}', { status: 200 }); };
  try {
    const r = { notes: [], emails_sent: 0 };
    await prospectMeetings({ DB: db(), RESEND_API_KEY: 'k' }, { id: 9, slug: PROSPECT_CLIENT }, r, { now: Date.parse('2026-12-08T14:00:00Z') });
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].body.to, ['olivier@gershonconsulting.com']);
    assert.match(sent[0].body.subject, /calendar not connected/);
  } finally { globalThis.fetch = orig; }
});

test('cron endpoint: refuses a wrong token, runs only Olivier\'s client', async () => {
  const bad = new Request('https://x/api/cron/prospect-meetings', { method: 'POST', headers: { authorization: 'Bearer nope' } });
  assert.equal((await onRequestPost({ request: bad, env: { INGEST_TOKEN: 't', DB: db() } })).status, 403);
  let asked;
  const env = { INGEST_TOKEN: 't', DB: { prepare: (sql) => ({ bind(...a) { asked = a; return this; }, first: async () => null }) } };
  const res = await onRequestPost({ request: new Request('https://x/api/cron/prospect-meetings', { method: 'POST', headers: { authorization: 'Bearer t' } }), env });
  assert.deepEqual(asked, [PROSPECT_CLIENT]);
  assert.equal(res.status, 404);
});

test('Streak Priority is decoded to its name', () => {
  const pipeline = { fields: [{ key: '1016', name: 'Priority', dropdownSettings: { items: [{ key: '9002', name: '1. High' }] } }, { key: '1', name: 'Notes2' }] };
  assert.deepEqual(decodeFields({ fields: { 1016: '9002', 1: 'x' } }, pipeline), { Priority: '1. High', Notes2: 'x' });
});
