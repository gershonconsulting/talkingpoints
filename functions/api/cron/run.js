import { json, streak, clientStreakKey, getSettings, rowToBrief, scheduledOnly, scheduledBoxes } from '../../_lib.js';
import { emailBrief, samePipeline, recipients, REVIEW_TO } from '../../_brief.js';
import { sendEmail, logSend } from '../../_lib.js';
import { renderBrief, renderBriefText } from '../../_render.js';
import { planBriefEmail, briefSubject, withStatusFooter } from '../../_audience.js';
import { getTemplate, applyTemplate } from '../../_template.js';
import { googleAccessToken, listEvents } from '../../_google.js';
import { fridayRun, sameDayStart, sameDayCutoff, sameDayEligible } from '../../_weekly.js';
import { buildAutoBrief, briefQuality } from '../../_auto.js';
import { maybeSendFridayReport } from '../../_friday_report.js';
import { maybeSendMondayReport } from '../../_monday_report.js';
import { prospectMeetings, PROSPECT_CLIENT } from '../../_prospect_meetings.js';

// POST /api/cron/run  (Authorization: Bearer <INGEST_TOKEN>) — called every hour by
// .github/workflows/cron.yml. For every client:
//   1. New leads — EVERY run: each new Streak lead (since the same-day start; first run: last 24h) without a talking point gets one
//      built by Cloudflare AI in the brief format (functions/_auto.js).
//   2. Meetings: every calendar meeting with an outside attendee starting within the next
//      `lead_hours` (default 48h) gets its talking points prepared and emailed once.
//   3. Same day (every run from 4 pm New York time, Mon-Thu; Fridays from 7 am; never Sat/Sun): every researched new lead
//      not sent yet gets its talking point emailed — never twice for the same lead (functions/_weekly.js); then a report of the
//      number sent per client goes to report@gershonconsulting.com (functions/_friday_report.js).
export async function onRequestPost({ request, env }) {
  if (!env.INGEST_TOKEN || request.headers.get('authorization') !== `Bearer ${env.INGEST_TOKEN}`) return json({ error: 'forbidden' }, 403);
  // v1.18.0 (2026-12-02): one big request for every client timed out after ~2 min (GitHub job "App not
  // reachable" on Dec 1-2) once each talking point ran ~30 research requests, so nothing was built or sent
  // after the first slow client. The hourly job now makes many short calls (.github/workflows/cron.yml):
  //   ?step=plan                         → the client slugs
  //   ?client=<slug>&step=leads&budget=1 → builds at most `budget` talking points, answers more:true if leads wait
  //   ?client=<slug>&step=meetings | step=send
  //   ?step=reports                      → Friday / Monday reports + Olivier's prospect meetings (v1.21.0)
  // No parameters = the old all-in-one run (kept for manual use).
  const url = new URL(request.url);
  const step = url.searchParams.get('step') || 'all';
  const only = url.searchParams.get('client') || '';
  const budget = Math.max(1, Math.min(8, Number(url.searchParams.get('budget')) || AUTO_PER_RUN));
  let clients = (await env.DB.prepare('SELECT * FROM clients ORDER BY id').all()).results;
  if (step === 'plan') return json({ ok: true, clients: clients.map((c) => c.slug) });
  if (only) clients = clients.filter((c) => c.slug === only);
  const report = [];
  env.__autoBudget = budget;
  if (step !== 'reports') {
    for (const c of clients) {
      const r = { client: c.slug, new_leads: 0, meetings_prepared: 0, emails_sent: 0, more: false, notes: [] };
      if (step === 'all' || step === 'leads') { try { await newLeads(env, c, r); } catch (e) { r.notes.push(`leads: ${e.message}`); } }
      if (step === 'all' || step === 'meetings') { try { await meetings(env, c, r); } catch (e) { r.notes.push(`calendar: ${e.message}`); } }
      if (step === 'all' || step === 'send') { try { await fridayRun(env, c, r); } catch (e) { r.notes.push(`friday: ${e.message}`); } }
      report.push(r);
    }
  }
  let friday_report = null, monday_report = null, prospect_meetings = null;
  if (step === 'all' || step === 'reports') {
    // 4. Once the Friday run is done: one email to report@gershonconsulting.com with the number of
    //    talking points sent per client (functions/_friday_report.js).
    try { friday_report = await maybeSendFridayReport(env, report); } catch (e) { friday_report = { error: e.message || String(e) }; }
    // 5. Mondays from 8 AM NY: talking points generated per client last week, each with its grade.
    try { monday_report = await maybeSendMondayReport(env); } catch (e) { monday_report = { error: e.message || String(e) }; }
  }
  if (step === 'reports') {
    // v1.21.0 (Olivier, 2026-12-11: "should not depend upon a computer"): tomorrow's red/Basil prospect calls
    // on Olivier's calendar → talking points emailed to him only. Rides on the hourly reports call, after the reports: one
    // talking point per hour from 7 AM New York (functions/_prospect_meetings.js, also POST /api/cron/prospect-meetings).
    try {
      const c = clients.find((x) => x.slug === PROSPECT_CLIENT);
      if (c) { prospect_meetings = { client: c.slug, meetings_prepared: 0, emails_sent: 0, more: false, notes: [] }; await prospectMeetings(env, c, prospect_meetings); }
    } catch (e) { prospect_meetings = { error: e.message || String(e) }; }
  }
  return json({ ok: true, at: new Date().toISOString(), step, more: report.some((r) => r.more), report, friday_report, monday_report, prospect_meetings });
}

// Cloudflare AI talking points built per hourly run (all clients together); the rest wait for the next hour.
const AUTO_PER_RUN = 3;   // v1.16.0: each talking point now runs ~30 research requests

// New York calendar day and hour, e.g. { day: '2026-10-29', hour: 7 }.
function nyNow(ms = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

// Every hourly run (2026-11-19, same-day talking points): new Streak leads get their talking point
// built by Cloudflare AI right away (functions/_auto.js), so the same-day run sends it that afternoon.
async function newLeads(env, client, r) {
  const key = await clientStreakKey(env, client.id);
  if (!key || !client.pipeline_key) { r.notes.push('Streak not connected'); return; }
  const tpl = await env.DB.prepare('SELECT icp FROM client_templates WHERE client_id = ?').bind(client.id).first();
  if (!String(tpl?.icp || '').trim()) { r.notes.push('new leads: ICP missing — no talking point built'); return; }
  // No backlog (safety default, functions/_weekly.js): only leads since the same-day start — the first
  // run looks back FIRST_RUN_LOOKBACK_HOURS (24h), never the whole NEW_LEAD_DAYS window.
  const cutoff = sameDayCutoff(await sameDayStart(env));
  const scheduled = scheduledOnly(client);
  let fresh;
  if (scheduled) {
    // Gershon's own pipelines: talking points only once a call is scheduled (stage "Scheduled").
    fresh = (await scheduledBoxes(key, client.pipeline_key)).boxes;
  } else {
    const boxes = await streak(key, `/v1/pipelines/${client.pipeline_key}/boxes?sortBy=creationTimestamp&limit=25`);
    fresh = Array.isArray(boxes) ? boxes : [];
  }
  fresh = fresh.filter((b) => sameDayEligible(b, cutoff, { scheduled }));
  for (const b of fresh) {
    const boxKey = b.boxKey || b.key;
    const sent = await env.DB.prepare("SELECT 1 FROM send_log WHERE box_key = ? AND status = 'sent'").bind(boxKey).first();
    if (sent) continue;
    const has = rowToBrief(await env.DB.prepare("SELECT * FROM briefs WHERE box_key = ? AND status = 'ready'").bind(boxKey).first());
    if (has && !needsRebuild(has)) continue;
    if (env.__autoBudget <= 0) { r.more = true; r.notes.push(`talking point next call: ${b.name || boxKey}`); continue; }
    env.__autoBudget--;
    try {
      const b2 = await buildAutoBrief(env, client, boxKey);
      if (has && b2?.data) {
        await markRebuilt(env, boxKey, b2.data);
        try { await sendForReview(env, client, { ...b2, data: { ...b2.data, auto_rebuilt: true } }); }
        catch (e) { r.notes.push(`review email failed: ${b.name || boxKey}: ${e.message || e}`); }
      }
      r.new_leads++;
    }
    catch (e) { r.notes.push(`talking point failed: ${b.name || boxKey}: ${e.message || e}`); }
  }
}

async function meetings(env, client, r) {
  const s = await getSettings(env, client.id);
  if (!s?.google_refresh_enc) { r.notes.push('calendar not connected'); return; }
  const token = await googleAccessToken(env, s);
  if (!token) { r.notes.push('calendar access expired, reconnect in Settings'); return; }

  const now = new Date();
  const until = new Date(now.getTime() + (s.lead_hours || 48) * 3600 * 1000);
  const events = await listEvents(token, s.calendar_id, new Date(now.getTime() + 3600 * 1000), until);

  // People who are "us": the client's own members, their email domains and the calendar owner.
  const members = (await env.DB.prepare('SELECT email FROM members WHERE client_id = ?').bind(client.id).all()).results.map((m) => m.email.toLowerCase());
  const ownDomains = new Set([
    ...String(client.email_domains || '').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean),
    (s.google_email || '').split('@')[1],
    'gershonconsulting.com',
  ].filter(Boolean));
  const isOutside = (a) => a.email && !a.self && !a.resource && !members.includes(a.email.toLowerCase()) && !ownDomains.has(a.email.split('@')[1].toLowerCase());

  const key = await clientStreakKey(env, client.id);
  for (const ev of events) {
    if (ev.status === 'cancelled' || !ev.start?.dateTime) continue;
    const guest = (ev.attendees || []).find(isOutside);
    if (!guest || guest.responseStatus === 'declined') continue;

    const seen = await env.DB.prepare('SELECT * FROM meetings WHERE client_id = ? AND event_id = ?').bind(client.id, ev.id).first();
    if (seen?.sent_at) continue;

    const when = new Date(ev.start.dateTime);
    const whenText = when.toLocaleString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: ev.start.timeZone || 'America/New_York', timeZoneName: 'short' });
    const header = {
      when: whenText,
      location: ev.hangoutLink ? `Google Meet · ${ev.hangoutLink.replace('https://', '')}` : ev.location || '',
      chips: [{ label: 'MEETING', tone: 'brand' }],
      source_line: ev.summary ? `Calendar: _${ev.summary}_` : '',
    };

    // Find the lead in Streak by the attendee's email; otherwise brief from the invite itself.
    let boxKey = seen?.box_key || '';
    if (!boxKey && key) {
      try {
        const found = await streak(key, `/v1/search?query=${encodeURIComponent(guest.email)}`);
        const boxes = found?.results?.boxes || [];
        // Only a box in THIS client's pipeline — never another client's lead (2026-10-30).
        boxKey = (boxes.find((b) => samePipeline(b.pipelineKey, client.pipeline_key)) || {}).boxKey || '';
      } catch { /* not found */ }
    }

    let brief;
    if (boxKey) {
      // Only a researched brief is ever sent before a meeting — no quick drafts (2026-10-30).
      brief = rowToBrief(await env.DB.prepare("SELECT * FROM briefs WHERE box_key = ? AND status = 'ready'").bind(boxKey).first());
      if (!brief) { r.notes.push(`research needed before meeting: ${guest.email}`); continue; }
      if (awaitingReview(brief)) { r.notes.push(`waiting for Olivier's review: ${guest.email}`); continue; }
      brief.data.header = { ...brief.data.header, ...header };
    } else {
      r.notes.push(`${guest.email} is not in Streak — no talking points sent`); continue;
    }

    await env.DB.prepare(
      `INSERT INTO meetings (client_id, event_id, box_key, title, attendee, starts_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(client_id, event_id) DO UPDATE SET box_key = excluded.box_key, title = excluded.title, starts_at = excluded.starts_at`
    ).bind(client.id, ev.id, boxKey, ev.summary || '', guest.email, when.toISOString()).run();
    r.meetings_prepared++;

    const sent = await emailBrief(env, client, brief, {
      force: true,
      subjectDate: when.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    });
    if (sent) {
      r.emails_sent++;
      await env.DB.prepare("UPDATE meetings SET sent_at = datetime('now') WHERE client_id = ? AND event_id = ?").bind(client.id, ev.id).run();
    }
  }
}

// 2026-11-30: an unsent AI talking point built by an older engine that fails today's quality check
// (e.g. Kawartha Dairy for Altavia, held on Nov 25) is rebuilt ONCE with the current engine, so the
// same-day run can send it. Never twice: the rebuilt brief carries data.auto_rebuilt.
export function needsRebuild(brief) {
  const d = brief?.data || {};
  return !!d.auto && !d.auto_rebuilt && !briefQuality(d).ok;
}

async function markRebuilt(env, boxKey, data) {
  await env.DB.prepare("UPDATE briefs SET data = ? WHERE box_key = ?").bind(JSON.stringify({ ...data, auto_rebuilt: true }), boxKey).run();
}

// 2026-11-30 (Olivier: "Send it to me for review"): a rebuilt talking point goes to Olivier first —
// exactly what the client team would receive (client version), marked "For review — not sent to the
// client". It is NOT sent to the client until data.review_ok is set (Olivier's OK).
export function awaitingReview(brief) {
  const d = brief?.data || {};
  return !!d.auto_rebuilt && !d.review_ok;
}

async function sendForReview(env, clientRow, brief) {
  const done = await env.DB.prepare("SELECT 1 FROM send_log WHERE box_key = ? AND status = 'review'").bind(brief.box_key).first();
  if (done) return false;
  const team = await recipients(env, clientRow.id).catch(() => []);
  const plan = planBriefEmail(team.length ? team : REVIEW_TO, applyTemplate(brief.data, await getTemplate(env, clientRow.id)));
  const q = briefQuality(brief.data);
  const data = {
    ...plan.data,
    header: {
      ...(plan.data?.header || {}),
      alert: {
        title: 'For your review — NOT sent to the client.',
        text: `Rebuilt with the current engine. Would go to: ${team.join(', ') || 'no recipient set'}.${q.ok ? '' : ` Still missing: ${q.missing.join(', ')}.`}`,
      },
    },
  };
  const date = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
  const who = { client_id: clientRow.id, box_key: brief.box_key, company: brief.company, lead_name: brief.lead_name, sent_by: 'review (rebuilt)', to: REVIEW_TO };
  const reviewData = withStatusFooter(data, 'For review, not sent to client');
  await sendEmail(env, {
    to: REVIEW_TO,
    from: 'GC Talking Points <talkingpoints@gershon.ai>',
    subject: briefSubject(clientRow.name, brief.company, brief.lead_name, date, {}),
    html: renderBrief(reviewData),
    text: renderBriefText(reviewData),
    idempotencyKey: `review-${brief.box_key}`,
  });
  await logSend(env, { ...who, status: 'review' });
  return true;
}
