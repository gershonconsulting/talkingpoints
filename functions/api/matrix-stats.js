// POST /api/matrix-stats — read-only feed for the weekly platform status report
// (task project edge function client-platform-matrix). Same contract as Social/NexaShare/Pulse:
//   request  {"secret":"…","people":[{"key","company","emails":[…]}]}
//   auth     SHA-256 hex of secret must equal MATRIX_SECRET_SHA256 (only the hash lives here)
//   response {"ok":true,"platform":"talkingpoints","results":[{"key","ok","warn","level","note",…}]}
// Grading: functions/_matrix.js.
import { matchClients, gradeTalkingPoints } from '../_matrix.js';

const MATRIX_SECRET_SHA256 = '7031a38bde30c34db677585e85f696f51d78cc417e40d38572d20ebeb1c77569';
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function sha256Hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false }, 401); }
  const secret = typeof body?.secret === 'string' ? body.secret : '';
  if (!secret || (await sha256Hex(secret)) !== MATRIX_SECRET_SHA256) return json({ ok: false }, 401);
  try {
    const people = Array.isArray(body.people) ? body.people : [];
    const db = env.DB;
    const [clients, members, stats] = await Promise.all([
      db.prepare('SELECT id, name FROM clients').all(),
      db.prepare('SELECT client_id, email, login_email, is_admin FROM members').all(),
      db.prepare(`SELECT c.id,
          (SELECT COUNT(*) FROM send_log s WHERE s.client_id = c.id AND s.status = 'sent' AND s.created_at >= datetime('now','-30 days')) AS sent30,
          (SELECT COUNT(*) FROM briefs b WHERE b.client_id = c.id AND b.created_at >= datetime('now','-30 days')) AS built30,
          (SELECT MAX(created_at) FROM send_log s WHERE s.client_id = c.id AND s.status = 'sent') AS last_sent
        FROM clients c`).all(),
    ]);
    const byId = new Map((stats.results || []).map((r) => [r.id, r]));
    const results = people.map((p) => {
      const ids = matchClients(p, clients.results || [], members.results || []);
      const sum = { sent30: 0, built30: 0, lastSent: null };
      for (const id of ids) {
        const r = byId.get(id) || {};
        sum.sent30 += Number(r.sent30) || 0;
        sum.built30 += Number(r.built30) || 0;
        if (r.last_sent && (!sum.lastSent || r.last_sent > sum.lastSent)) sum.lastSent = r.last_sent;
      }
      const g = gradeTalkingPoints(ids.length > 0, sum);
      return { key: String(p?.key ?? ''), ...g, clients: ids.length, sent30: sum.sent30, built30: sum.built30, last_sent_at: sum.lastSent };
    });
    return json({ ok: true, platform: 'talkingpoints', results });
  } catch {
    return json({ ok: false }, 500);
  }
}
