import { getSettings, clientStreakKey, streak, loadLead } from './_lib.js';
import { samePipeline } from './_brief.js';
import { googleAccessToken, listEvents } from './_google.js';
import { leadFromInvite, nyParts, PROSPECT_COLORS } from './_prospect_meetings.js';
import { researchLead } from './_auto.js';

export function meetingGuest(event, client, settings, members = []) {
  const own = new Set(members.map((m) => m.email.toLowerCase()));
  own.add(String(settings.google_email || '').toLowerCase());
  const domains = new Set(String(client.email_domains || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean));
  domains.add('gershonconsulting.com');
  return (event.attendees || []).find((a) => a.email && !a.self && !a.resource && a.responseStatus !== 'declined' &&
    !own.has(a.email.toLowerCase()) && !domains.has(a.email.toLowerCase().split('@')[1]));
}

export function eligibleMeeting(event) {
  return !!event.id && event.status !== 'cancelled' && !!event.start?.dateTime &&
    !!PROSPECT_COLORS[String(event.colorId)] && !/^\s*kick\s*-?\s*off\b/i.test(event.summary || '');
}

async function meetingLead(env, client, event, guest) {
  const invite = leadFromInvite(event, guest);
  if (!client.pipeline_key) return invite;
  try {
    const key = await clientStreakKey(env, client.id);
    if (!key) return invite;
    const found = await streak(key, `/v1/search?query=${encodeURIComponent(guest.email)}`);
    const box = (found?.results?.boxes || []).find((b) => samePipeline(b.pipelineKey, client.pipeline_key));
    if (!box?.boxKey) return invite;
    const lead = await loadLead(key, box.boxKey);
    if (!samePipeline(lead.pipelineKey, client.pipeline_key)) return invite;
    return { ...lead, leadName: lead.leadName || invite.leadName, leadEmail: lead.leadEmail || guest.email,
      notes: [lead.notes, invite.notes].filter(Boolean).join('\n---\n') };
  } catch { return invite; }
}

// The existing server workflow can call this repeatedly. Google is scanned once per New York day;
// pending research is drained in short calls without requiring an open browser or a user's computer.
export async function syncCalendar(env, client, report, { now = Date.now(), research = researchLead } = {}) {
  const settings = await getSettings(env, client.id);
  if (!settings?.google_refresh_enc) { report.notes.push('calendar not connected'); return; }
  const day = nyParts(now).day;
  const calendar = settings.calendar_id || 'primary';
  await env.DB.prepare('INSERT OR IGNORE INTO calendar_sync (client_id) VALUES (?)').bind(client.id).run();
  const claimed = await env.DB.prepare('UPDATE calendar_sync SET lease_until = ? WHERE client_id = ? AND checked_day <> ? AND lease_until <= ?')
    .bind(now + 600000, client.id, day, now).run();
  if (claimed.meta.changes) {
    try {
      const token = await googleAccessToken(env, settings);
      if (!token) throw new Error('Google access expired. Reconnect Google in Settings.');
      const events = await listEvents(token, calendar, new Date(now), new Date(now + 90 * 86400000));
      const members = (await env.DB.prepare('SELECT email FROM members WHERE client_id = ?').bind(client.id).all()).results || [];
      // Write all discovered events before marking the day complete. Failed scans are retried.
      await env.DB.prepare("UPDATE calendar_briefs SET status = 'cancelled' WHERE client_id = ? AND calendar_id = ? AND status = 'pending'")
        .bind(client.id, calendar).run();
      for (const event of events) {
        if (!eligibleMeeting(event) || !meetingGuest(event, client, settings, members)) continue;
        await env.DB.prepare(`INSERT INTO calendar_briefs (client_id, calendar_id, event_id, event, starts_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(client_id, calendar_id, event_id) DO UPDATE SET event = excluded.event, starts_at = excluded.starts_at,
          status = CASE WHEN calendar_briefs.status = 'ready' THEN 'ready' ELSE 'pending' END`)
          .bind(client.id, calendar, event.id, JSON.stringify(event), event.start.dateTime).run();
      }
      await env.DB.prepare("UPDATE calendar_sync SET checked_day = ?, checked_at = ?, lease_until = 0, error = '' WHERE client_id = ?")
        .bind(day, new Date(now).toISOString(), client.id).run();
    } catch (e) {
      await env.DB.prepare('UPDATE calendar_sync SET lease_until = 0, error = ? WHERE client_id = ?').bind(e.message, client.id).run();
      report.notes.push(`calendar: ${e.message}`);
      return;
    }
  }
  const rows = (await env.DB.prepare(`SELECT * FROM calendar_briefs WHERE client_id = ? AND calendar_id = ?
    AND status = 'pending' AND lease_until <= ? AND julianday(starts_at) > julianday(?)
    ORDER BY CASE WHEN error = '' THEN 0 ELSE 1 END, julianday(starts_at) LIMIT 2`)
    .bind(client.id, calendar, now, new Date(now).toISOString()).all()).results || [];
  report.more = rows.length > 1;
  const row = rows[0];
  if (!row) return;
  const lock = await env.DB.prepare("UPDATE calendar_briefs SET lease_until = ? WHERE id = ? AND status = 'pending' AND lease_until <= ?")
    .bind(now + 600000, row.id, now).run();
  if (!lock.meta.changes) return;
  try {
    const event = JSON.parse(row.event);
    const members = (await env.DB.prepare('SELECT email FROM members WHERE client_id = ?').bind(client.id).all()).results || [];
    const guest = meetingGuest(event, client, settings, members);
    if (!guest) throw new Error('No outside attendee for this meeting.');
    const lead = await meetingLead(env, client, event, guest);
    const data = await research(env, client, lead);
    data.header = { ...data.header,
      when: new Date(event.start.dateTime).toLocaleString('en-US', { timeZone: event.start.timeZone || 'America/New_York', timeZoneName: 'short' }),
      location: event.hangoutLink || event.location || '',
      chips: [{ label: PROSPECT_COLORS[String(event.colorId)], tone: 'brand' }, ...(data.header?.chips || [])],
      source_line: `Calendar: _${event.summary || ''}_`,
    };
    await env.DB.prepare("UPDATE calendar_briefs SET data = ?, status = 'ready', error = '', lease_until = 0 WHERE id = ?")
      .bind(JSON.stringify(data), row.id).run();
    report.meetings_prepared++;
  } catch (e) {
    await env.DB.prepare('UPDATE calendar_briefs SET error = ?, lease_until = 0 WHERE id = ?').bind(e.message, row.id).run();
    report.notes.push(`meeting research: ${e.message}`);
    report.more = false; // retry on the next workflow run, not in a tight loop
  }
}
