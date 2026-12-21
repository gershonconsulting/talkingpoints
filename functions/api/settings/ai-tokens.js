import { currentUser, randomToken } from '../../_lib.js';
import { aiReply, tokenHash } from '../../_ai_access.js';

export async function onRequestGet({ env, request }) {
  const user = await currentUser(env, request);
  if (!user) return aiReply({ error: 'signed_out' }, 401);
  const tokens = (await env.DB.prepare(`SELECT id, name, created_at, expires_at FROM member_ai_access_tokens
    WHERE member_id = ? AND client_id = ? ORDER BY created_at DESC`).bind(user.id, user.client_id).all()).results || [];
  return aiReply({ tokens, client: { id: user.client_id, name: user.client_name } });
}

export async function onRequestPost({ env, request }) {
  const user = await currentUser(env, request);
  if (!user) return aiReply({ error: 'signed_out' }, 401);
  const b = await request.json().catch(() => null);
  const name = typeof b?.name === 'string' ? b.name.trim() : '';
  const days = b?.days ?? 90;
  if (!name || name.length > 80 || !Number.isInteger(days) || days < 1 || days > 365) return aiReply({ error: 'Enter a name (up to 80 characters) and expiry from 1 to 365 days.' }, 400);
  const id = randomToken(16), token = `tpai_${id}.${randomToken(32)}`;
  const created = new Date().toISOString(), expires = new Date(Date.now() + days * 86400000).toISOString();
  await env.DB.prepare('INSERT INTO member_ai_access_tokens (id, member_id, client_id, name, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, user.client_id, name, await tokenHash(token), created, expires).run();
  return aiReply({ id, token, expires_at: expires }, 201);
}

export async function onRequestDelete({ env, request }) {
  const user = await currentUser(env, request);
  if (!user) return aiReply({ error: 'signed_out' }, 401);
  const b = await request.json().catch(() => null);
  if (!/^[a-f0-9]{32}$/.test(b?.id || '')) return aiReply({ error: 'Invalid key ID.' }, 400);
  await env.DB.prepare('DELETE FROM member_ai_access_tokens WHERE id = ? AND member_id = ? AND client_id = ?').bind(b.id, user.id, user.client_id).run();
  return aiReply({ ok: true });
}
