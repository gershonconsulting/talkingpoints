import { encryptText, decryptText } from './_lib.js';
import { hasOpenAI } from './_openai.js';

// Deployment secrets take precedence. Saved credentials are decrypted only on the server.
export async function aiEnvironment(env) {
  if (!env.DB) return env;
  const rows = (await env.DB.prepare("SELECT name, value FROM app_secrets WHERE name IN ('OPENAI_KEY_ENC', 'OPENAI_MODEL')").all()).results || [];
  const saved = Object.fromEntries(rows.map((r) => [r.name, r.value]));
  return { ...env,
    OPENAI_API_KEY: hasOpenAI(env) ? env.OPENAI_API_KEY : await decryptText(env, saved.OPENAI_KEY_ENC),
    OPENAI_MODEL: String(env.OPENAI_MODEL || saved.OPENAI_MODEL || '').trim(),
  };
}

export async function saveOpenAI(env, key, model) {
  const encrypted = await encryptText(env, key);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO app_secrets (name, value) VALUES ('OPENAI_KEY_ENC', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value").bind(encrypted),
    env.DB.prepare("INSERT INTO app_secrets (name, value) VALUES ('OPENAI_MODEL', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value").bind(model),
  ]);
}
