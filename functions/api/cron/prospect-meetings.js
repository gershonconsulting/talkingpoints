import { json } from '../../_lib.js';
import { prospectMeetings, PROSPECT_CLIENT } from '../../_prospect_meetings.js';

// POST /api/cron/prospect-meetings  (Authorization: Bearer <INGEST_TOKEN>, or the GitHub OIDC token via
// _middleware.js) — v1.21.0, called by the hourly .github/workflows/cron.yml. Talking points for
// tomorrow's red (closing) / Basil (opening) prospect calls on Olivier's calendar, emailed to him only (functions/_prospect_meetings.js).
// One talking point per call; answers more:true while others wait.
export async function onRequestPost({ request, env }) {
  if (!env.INGEST_TOKEN || request.headers.get('authorization') !== `Bearer ${env.INGEST_TOKEN}`) return json({ error: 'forbidden' }, 403);
  const client = await env.DB.prepare('SELECT * FROM clients WHERE slug = ?').bind(PROSPECT_CLIENT).first();
  if (!client) return json({ ok: false, error: `client ${PROSPECT_CLIENT} not found` }, 404);
  const r = { client: client.slug, meetings_prepared: 0, emails_sent: 0, more: false, notes: [] };
  try { await prospectMeetings(env, client, r); } catch (e) { r.notes.push(`prospect meetings: ${e.message || e}`); }
  return json({ ok: true, at: new Date().toISOString(), more: r.more, report: [r] });
}
