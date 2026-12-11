// Prospect meeting talking points for Olivier (v1.21.0, 2026-12-11).
// Olivier: "The talking point should not depend upon a computer, it should be an independent feature of
// the application." Until now a Claude scheduled task on his computer did this every morning (calendar,
// Streak, web, LinkedIn through his Chrome). Now the app does it itself, from the hourly GitHub cron:
//   - from 7 AM New York, read TOMORROW's events on Olivier's calendars (olivier@gershonconsulting.com
//     and his primary calendar);
//   - keep the prospect calls: RED (colorId 11, closing) or BASIL green (colorId 10, opening) with an outside
//     attendee; never "KickOff …" events (signed clients' onboarding);
//   - for each one, research the prospect with the app's own engine (Streak box when the attendee has
//     one, otherwise the invite itself) and email the talking point to Olivier, once per event;
//   - no prospect meeting tomorrow → one short email saying so, once per day.
// Internal only: every email goes to olivier@gershonconsulting.com, never to a client.
import { streak, clientStreakKey, getSettings, sendEmail, logSend, loadLead } from './_lib.js';
import { googleAccessToken, listEvents } from './_google.js';
import { researchLead } from './_auto.js';
import { renderBrief, renderBriefText } from './_render.js';

export const PROSPECT_CLIENT = 'gershon-consulting-olivier';
export const PROSPECT_TO = ['olivier@gershonconsulting.com'];
export const PROSPECT_FROM = 'Gershon Talking Points <talkingpoints@gershon.ai>';
export const OWNER_EMAILS = ['olivier@gershonconsulting.com', 'oattia@gmail.com'];
export const DEFAULT_CALENDARS = ['olivier@gershonconsulting.com', 'primary'];
// Olivier, 2026-12-11: "Talking points is for Red closing and Basil opening meetings! Not blue!"
export const PROSPECT_COLORS = { 11: 'CLOSING', 10: 'OPENING' };
const OUR_DOMAINS = ['gershonconsulting.com', 'gershonconsulting.net', 'gershon.ai'];
const START_HOUR = 7;           // first run from 7 AM New York prepares tomorrow's meetings
const PER_CALL = 1;             // each talking point runs ~30 research requests: one per HTTP call

const TZ = 'America/New_York';

// { day: 'YYYY-MM-DD', hour } in New York.
export function nyParts(ms = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), p };
}

// The New York day after `day` ('2026-12-08' → '2026-12-09').
export function nextDay(day) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// UTC instant of 00:00 New York on `day` (handles EST/EDT).
export function nyMidnight(day) {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 5);
  const { p } = nyParts(guess);
  const localAsUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const offset = localAsUtc - guess;          // e.g. -5 h in winter
  return new Date(Date.UTC(y, m - 1, d) - offset);
}

export function isOurs(email = '') {
  const e = String(email).toLowerCase();
  return OWNER_EMAILS.includes(e) || OUR_DOMAINS.includes(e.split('@')[1] || '');
}

// The first outside attendee of an event, or null.
export function outsideGuest(ev = {}) {
  return (ev.attendees || []).find((a) => a.email && !a.self && !a.resource && !isOurs(a.email)) || null;
}

// RED or BASIL, timed, not cancelled, not a KickOff, with an outside attendee.
export function isProspectEvent(ev = {}) {
  if (ev.status === 'cancelled' || !ev.start?.dateTime) return false;
  if (!PROSPECT_COLORS[String(ev.colorId || '')]) return false;
  if (/^\s*kick\s*-?\s*off\b/i.test(ev.summary || '')) return false;
  return !!outsideGuest(ev);
}

// "VideoCall Jane Doe [Acme] - Olivier Attia [Gershon Consulting]" → { person, company }.
export function parseTitle(summary = '') {
  const m = String(summary).match(/^\s*(?:video\s*call|call|meeting)?\s*(.+?)\s*\[([^\]]+)\]/i);
  if (!m) return { person: '', company: '' };
  const company = m[2].trim();
  return { person: m[1].trim(), company: /gershon/i.test(company) ? '' : company };
}

// "INVITE DECLINED" / "RSVP UNANSWERED" warnings for the header and Needs your attention.
export function inviteFlags(ev = {}, guest = null) {
  const out = [];
  const me = (ev.attendees || []).find((a) => a.self || OWNER_EMAILS.includes(String(a.email).toLowerCase()));
  if (me?.responseStatus === 'declined') out.push({ chip: 'INVITE DECLINED', title: 'Invite declined — reconfirm attendance', text: 'Your answer to this invite is "declined". Reconfirm with the prospect that the call is on.' });
  if (guest?.responseStatus === 'needsAction') out.push({ chip: 'RSVP UNANSWERED', title: 'RSVP unanswered — reconfirm', text: `${guest.displayName || guest.email} has not accepted the invite yet. A short reconfirmation email avoids a no-show.` });
  return out;
}

export function prospectSubject(company, person, when) {
  const date = new Date(when).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: TZ });
  return `Talking Points : ${company || 'Prospect'} - ${person || 'Prospect'} - ${date}`;
}

const stripHtml = (s = '') => String(s).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').trim();

// A lead object (same shape as loadLead) built from the invite, for a prospect with no Streak box.
export function leadFromInvite(ev = {}, guest = {}) {
  const t = parseTitle(ev.summary);
  const domain = String(guest.email || '').split('@')[1] || '';
  return {
    boxKey: '', pipelineKey: '',
    company: t.company || domain.split('.')[0] || 'Unknown company',
    conversation: '', stage: '',
    notes: stripHtml(ev.description).slice(0, 1500),
    linkedin: '',
    leadName: t.person || guest.displayName || '',
    leadRole: '',
    leadEmail: guest.email || '',
    emails: guest.email ? [guest.email] : [],
    website: '',
    fields: {},
  };
}

// Google access: this client's own connection, else any connection of Olivier's own Google account.
async function calendarAccess(env, client) {
  const own = await getSettings(env, client.id);
  if (own?.google_refresh_enc) {
    const token = await googleAccessToken(env, own);
    if (token) return { token, settings: own };
  }
  const rows = (await env.DB.prepare("SELECT * FROM client_settings WHERE google_refresh_enc <> '' AND lower(google_email) IN (?, ?)").bind(...OWNER_EMAILS).all()).results || [];
  for (const s of rows) {
    const token = await googleAccessToken(env, s);
    if (token) return { token, settings: s, borrowed: true };
  }
  return { token: null, settings: own };
}

async function claimOnce(env, name) {
  const got = await env.DB.prepare('INSERT OR IGNORE INTO app_secrets (name, value) VALUES (?, ?)').bind(name, new Date().toISOString()).run();
  return (got?.meta?.changes ?? 1) > 0;
}
async function unclaim(env, name) { await env.DB.prepare('DELETE FROM app_secrets WHERE name = ?').bind(name).run(); }

const box = (html) => `<div style="font-family:Arial,Helvetica,sans-serif;max-width:680px;background:#ffffff;border-left:4px solid #1f6f5c;padding:14px 18px;color:#12211d;font-size:15px;line-height:1.5;">${html}</div>`;

async function sendNotice(env, claim, subject, text) {
  if (!(await claimOnce(env, claim))) return false;
  try {
    await sendEmail(env, { to: PROSPECT_TO, from: PROSPECT_FROM, subject, html: box(text), text, idempotencyKey: claim });
    return true;
  } catch (e) { await unclaim(env, claim); throw e; }
}

// Find the attendee's Streak box (any of Olivier's pipelines; his own GC Pipeline first).
async function findBox(key, email, pipelineKey) {
  if (!key || !email) return '';
  try {
    const found = await streak(key, `/v1/search?query=${encodeURIComponent(email)}`);
    const boxes = found?.results?.boxes || [];
    return ((boxes.find((b) => b.pipelineKey === pipelineKey) || boxes[0]) || {}).boxKey || '';
  } catch { return ''; }
}

// Streak dropdown values of a box by field name, decoded (Priority 9002 → "1. High").
export function decodeFields(box = {}, pipeline = {}) {
  const out = {};
  for (const f of pipeline.fields || []) {
    const v = box.fields?.[f.key];
    if (v === undefined || v === null || v === '') continue;
    const item = (f.dropdownSettings?.items || []).find((i) => String(i.key) === String(v));
    out[f.name] = item ? item.name : v;
  }
  return out;
}
async function boxDropdowns(key, boxKey) {
  try {
    const box = await streak(key, `/v1/boxes/${boxKey}`);
    return decodeFields(box, await streak(key, `/v1/pipelines/${box.pipelineKey}`));
  } catch { return {}; }
}

export async function prospectMeetings(env, client, r, { now = Date.now(), budget = PER_CALL } = {}) {
  const { day: today, hour } = nyParts(now);
  if (hour < START_HOUR) { r.notes.push(`prospect meetings: before ${START_HOUR} AM New York`); return; }
  const day = nextDay(today);

  const { token, settings, borrowed } = await calendarAccess(env, client);
  if (!token) {
    r.notes.push('prospect meetings: calendar not connected');
    await sendNotice(env, `PROSPECT_CAL_MISSING:${today}`, `Talking Points : calendar not connected - ${day}`,
      'Talking Points could not read your calendar this morning, so no meeting talking points were prepared for tomorrow. Connect Google Calendar for "Gershon Consulting (Olivier)" in talkingpoints.gershon.ai → Settings.');
    return;
  }
  if (borrowed) r.notes.push(`prospect meetings: using the ${settings.google_email} calendar connection`);

  const from = nyMidnight(day), to = nyMidnight(nextDay(day));
  const ids = String(client.slug === PROSPECT_CLIENT && settings?.calendar_id && settings.calendar_id !== 'primary' ? settings.calendar_id : DEFAULT_CALENDARS.join(','))
    .split(',').map((c) => c.trim()).filter(Boolean);
  const events = [], seen = new Set();
  let readable = 0;
  const unreadable = [];
  for (const id of ids) {
    try {
      for (const ev of await listEvents(token, id, from, to)) {
        const k = ev.iCalUID || ev.id;
        if (!seen.has(k)) { seen.add(k); events.push(ev); }
      }
      readable++;
    } catch (e) { unreadable.push(id); r.notes.push(`prospect meetings: calendar ${id}: ${e.message}`); }
  }
  // A calendar that cannot be read must never turn into "no prospect meetings" (the work calendar is
  // where the YouCanBook.me calls land): warn Olivier once a day, and still brief what was found.
  if (unreadable.length) {
    await sendNotice(env, `PROSPECT_CAL_MISSING:${today}`, `Talking Points : calendar not readable - ${day}`,
      `Talking Points could not read ${unreadable.join(' and ')} this morning, so tomorrow's meetings there were not checked. Connect Google Calendar for "Gershon Consulting (Olivier)" in talkingpoints.gershon.ai → Settings, signed in as olivier@gershonconsulting.com.`);
  }
  if (!readable) {
    return;
  }

  const prospects = events.filter(isProspectEvent);
  if (!prospects.length && unreadable.length) { r.notes.push(`prospect meetings: none found, ${unreadable.join(', ')} not readable`); return; }
  if (!prospects.length) {
    const label = new Date(from.getTime() + 12 * 3600e3).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: TZ });
    if (await sendNotice(env, `PROSPECT_NONE:${day}`, `Talking Points : No prospect meetings - ${label}`,
      `No red (closing) or Basil green (opening) prospect meetings on your calendar for ${label}.`)) r.emails_sent++;
    r.notes.push(`prospect meetings: none on ${day}`);
    return;
  }

  const key = await clientStreakKey(env, client.id);
  for (const ev of prospects) {
    const done = await env.DB.prepare('SELECT sent_at FROM meetings WHERE client_id = ? AND event_id = ?').bind(client.id, ev.id).first();
    if (done?.sent_at) continue;
    if (budget <= 0) { r.more = true; continue; }
    budget--;

    const guest = outsideGuest(ev);
    const boxKey = await findBox(key, guest.email, client.pipeline_key);
    let lead = null;
    if (boxKey) { try { lead = await loadLead(key, boxKey); lead.fields = await boxDropdowns(key, boxKey); } catch { lead = null; } }
    const fromInvite = leadFromInvite(ev, guest);
    if (!lead) lead = fromInvite;
    else { lead.leadName ||= fromInvite.leadName; lead.leadEmail ||= guest.email; lead.notes = [lead.notes, fromInvite.notes].filter(Boolean).join('\n---\n'); }

    try {
      const data = await researchLead(env, client, lead);
      const when = new Date(ev.start.dateTime);
      const flags = inviteFlags(ev, guest);
      data.header = {
        ...data.header,
        company: lead.company, person: lead.leadName, role: lead.leadRole || data.header?.role || '',
        when: when.toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: TZ, timeZoneName: 'short' }),
        location: ev.hangoutLink ? `Google Meet · ${ev.hangoutLink.replace('https://', '')}` : ev.location || '',
        chips: [{ label: PROSPECT_COLORS[String(ev.colorId)], tone: 'brand' }, ...flags.map((f) => ({ label: f.chip, tone: 'warn' })), ...(data.header?.chips || []).filter((c) => /ICP|GRADE/i.test(c.label))],
        source_line: `Calendar: _${ev.summary || ''}_`,
      };
      const f = lead.fields || {};
      const snap = [
        { label: 'Priority', value: String(f.Priority || (boxKey ? 'not set in Streak' : 'not in Streak')) },
        { label: 'Stage', value: lead.stage || (boxKey ? 'n/a' : 'not in Streak') },
      ];
      data.snapshot = [...snap, ...(data.snapshot || []).filter((s) => !/^(priority|stage)$/i.test(s.label))];
      data.attention = [...flags.map(({ title, text }) => ({ title, text })), ...(data.attention || [])];
      if (!boxKey) data.attention.push({ title: 'Not in Streak', text: `No box found for ${guest.email}. Create a box after the call.` });

      await env.DB.prepare(
        `INSERT INTO meetings (client_id, event_id, box_key, title, attendee, starts_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(client_id, event_id) DO UPDATE SET box_key = excluded.box_key, title = excluded.title, starts_at = excluded.starts_at`
      ).bind(client.id, ev.id, boxKey, ev.summary || '', guest.email, when.toISOString()).run();
      await sendEmail(env, {
        to: PROSPECT_TO, from: PROSPECT_FROM,
        subject: prospectSubject(lead.company, lead.leadName, when),
        html: renderBrief(data), text: renderBriefText(data),
        idempotencyKey: `prospect-${client.id}-${ev.id}`,
      });
      await env.DB.prepare("UPDATE meetings SET sent_at = datetime('now') WHERE client_id = ? AND event_id = ?").bind(client.id, ev.id).run();
      await logSend(env, { client_id: client.id, box_key: boxKey, company: lead.company, lead_name: lead.leadName, sent_by: 'prospect meeting', to: PROSPECT_TO });
      r.meetings_prepared++; r.emails_sent++;
    } catch (e) {
      r.notes.push(`prospect meeting failed: ${ev.summary || ev.id}: ${e.message || e}`);
      await logSend(env, { client_id: client.id, box_key: boxKey, company: lead.company, lead_name: lead.leadName, sent_by: 'prospect meeting', to: PROSPECT_TO, status: 'failed', error: e.message || String(e) });
    }
  }
}
