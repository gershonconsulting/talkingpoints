import { currentUser, isOwner, randomToken } from '../../_lib.js';
import { aiReply, tokenHash } from '../../_ai_access.js';

const owner = async ({ env, request }) => isOwner(await currentUser(env, request));

export async function onRequestGet(context) {
  if (!await owner(context)) return aiReply({ error: 'Not found' }, 404);
  const tokens = (await context.env.DB.prepare(`SELECT t.id, t.client_id, t.name, t.created_at, t.expires_at, c.name AS client_name
    FROM ai_access_tokens t JOIN clients c ON c.id = t.client_id ORDER BY t.created_at DESC`).all()).results || [];
  const clients = (await context.env.DB.prepare('SELECT id, name FROM clients ORDER BY name').all()).results || [];
  return aiReply({ tokens, clients });
}

export async function onRequestPost(context) {
  if (!await owner(context)) return aiReply({ error: 'Not found' }, 404);
  const b = await context.request.json().catch(() => null);
  const name = typeof b?.name === 'string' ? b.name.trim() : '';
  const days = b?.days ?? 90;
  if (!name || name.length > 80 || !Number.isSafeInteger(b?.client_id) || !Number.isInteger(days) || days < 1 || days > 365) return aiReply({ error: 'Choose a client, a name (up to 80 characters), and expiry from 1 to 365 days.' }, 400);
  const client = await context.env.DB.prepare('SELECT id FROM clients WHERE id = ?').bind(b.client_id).first();
  if (!client) return aiReply({ error: 'Client not found.' }, 404);
  const id = randomToken(16);
  const token = `tpai_${id}.${randomToken(32)}`;
  const created = new Date().toISOString();
  const expires = new Date(Date.now() + days * 86400000).toISOString();
  await context.env.DB.prepare('INSERT INTO ai_access_tokens (id, client_id, name, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, client.id, name, await tokenHash(token), created, expires).run();
  return aiReply({ id, token, expires_at: expires }, 201);
}

export async function onRequestDelete(context) {
  if (!await owner(context)) return aiReply({ error: 'Not found' }, 404);
  const b = await context.request.json().catch(() => null);
  if (!/^[a-f0-9]{32}$/.test(b?.id || '')) return aiReply({ error: 'Invalid key ID.' }, 400);
  await context.env.DB.prepare('DELETE FROM ai_access_tokens WHERE id = ?').bind(b.id).run();
  return aiReply({ ok: true });
}
