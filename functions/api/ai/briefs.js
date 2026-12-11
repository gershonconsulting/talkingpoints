import { aiClient, aiReply } from '../../_ai_access.js';
import { forViewer } from '../../_audience.js';
import { getTemplate, applyTemplate } from '../../_template.js';

// Read-only, client-scoped export. Never accepts the ingest token or browser session as credentials.
export async function onRequestGet({ env, request }) {
  const client = await aiClient(env, request);
  if (!client) return aiReply({ error: 'Invalid or expired API key.' }, 401);
  const q = new URL(request.url).searchParams;
  const after = Number(q.get('after') || 0), limit = Number(q.get('limit') || 20);
  if (!Number.isSafeInteger(after) || after < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) return aiReply({ error: 'after must be a nonnegative integer; limit must be 1 to 100.' }, 400);
  const rows = (await env.DB.prepare(`SELECT id, box_key, company, lead_name, lead_role, stage, data, created_at, updated_at
    FROM briefs WHERE client_id = ? AND status = 'ready' AND id > ? ORDER BY id LIMIT ?`)
    .bind(client.id, after, limit + 1).all()).results || [];
  const tpl = await getTemplate(env, client.id);
  const briefs = rows.slice(0, limit).map(({ data, ...row }) => ({ ...row, data: forViewer(applyTemplate(JSON.parse(data), tpl), { is_admin: 0 }) }));
  return aiReply({ client, briefs, next_after: rows.length > limit ? briefs.at(-1).id : null });
}

export const onRequest = (context) => context.request.method === 'GET' ? onRequestGet(context) : aiReply({ error: 'This API is read-only.' }, 405);
