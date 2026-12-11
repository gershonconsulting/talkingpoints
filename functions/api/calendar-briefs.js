import { currentUser, json } from '../_lib.js';
import { renderBrief } from '../_render.js';
import { getTemplate, applyTemplate } from '../_template.js';
import { forViewer } from '../_audience.js';

export async function onRequestGet({ request, env }) {
  const user = await currentUser(env, request);
  if (!user) return json({ error: 'signed_out' }, 401);
  const id = new URL(request.url).searchParams.get('id');
  if (id) {
    const row = await env.DB.prepare("SELECT * FROM calendar_briefs WHERE id = ? AND client_id = ? AND status = 'ready'").bind(Number(id), user.client_id).first();
    if (!row) return json({ error: 'not_found' }, 404);
    const data = applyTemplate(JSON.parse(row.data), await getTemplate(env, user.client_id));
    return json({ html: renderBrief(forViewer(data, user)) });
  }
  const rows = (await env.DB.prepare(`SELECT id, event, starts_at, status FROM calendar_briefs
    WHERE client_id = ? AND julianday(starts_at) > julianday('now', '-2 hours') ORDER BY starts_at LIMIT 100`).bind(user.client_id).all()).results || [];
  return json({ meetings: rows.map(({ event, ...row }) => ({ ...row, title: JSON.parse(event).summary || 'Meeting' })) });
}
