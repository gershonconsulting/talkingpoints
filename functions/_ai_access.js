import { json } from './_lib.js';

export const aiReply = (body, status = 200) => json(body, status, {
  'cache-control': 'no-store',
  ...(status === 401 ? { 'www-authenticate': 'Bearer' } : {}),
  ...(status === 405 ? { allow: 'GET' } : {}),
});

export async function tokenHash(token) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function aiClient(env, request) {
  const token = /^Bearer (tpai_[a-f0-9]{32}\.[a-f0-9]{64})$/i.exec(request.headers.get('authorization') || '')?.[1];
  if (!token) return null;
  const id = token.slice(5, token.indexOf('.'));
  const row = await env.DB.prepare(`SELECT t.token_hash, t.expires_at, c.id, c.slug, c.name
    FROM member_ai_access_tokens t JOIN clients c ON c.id = t.client_id
    JOIN members m ON m.id = t.member_id AND m.client_id = t.client_id WHERE t.id = ?`).bind(id).first();
  if (!row || !(Date.parse(row.expires_at) > Date.now())) return null;
  const hash = await tokenHash(token);
  if (hash.length !== row.token_hash.length) return null;
  let diff = 0;
  for (let i = 0; i < hash.length; i++) diff |= hash.charCodeAt(i) ^ row.token_hash.charCodeAt(i);
  return diff ? null : { id: row.id, slug: row.slug, name: row.name };
}
