import { encryptText, decryptText } from './_lib.js';
// Only trusted request handlers supply AI_MEMBER_ID from currentUser(). Never use a shared key.
// Scheduled work has no member and therefore uses the included Workers AI.
export async function aiEnvironment(env, memberId = env.AI_MEMBER_ID) {
  const scoped = { ...env, OPENAI_API_KEY: '', OPENAI_MODEL: '' };
  if (!Number.isSafeInteger(memberId) || memberId < 1 || !env.DB) return scoped;
  const saved = await env.DB.prepare('SELECT key_enc, model FROM member_ai_settings WHERE member_id = ?').bind(memberId).first();
  return { ...scoped, OPENAI_API_KEY: await decryptText(env, saved?.key_enc), OPENAI_MODEL: saved?.model || '' };
}

export async function saveOpenAI(env, memberId, key, model) {
  const encrypted = await encryptText(env, key);
  await env.DB.prepare(`INSERT INTO member_ai_settings (member_id, key_enc, model) VALUES (?, ?, ?)
    ON CONFLICT(member_id) DO UPDATE SET key_enc = excluded.key_enc, model = excluded.model`).bind(memberId, encrypted, model).run();
}
