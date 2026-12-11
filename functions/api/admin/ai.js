import { currentUser, isOwner, json } from '../../_lib.js';
import { aiEnvironment, saveOpenAI } from '../../_ai_config.js';
import { chatBody, hasOpenAI, openaiModels } from '../../_openai.js';

const reply = (body, status = 200) => json(body, status, { 'cache-control': 'no-store' });
const owner = async ({ env, request }) => isOwner(await currentUser(env, request));

export async function onRequestGet(context) {
  if (!await owner(context)) return reply({ error: 'Not found' }, 404);
  const env = await aiEnvironment(context.env);
  return reply({ configured: hasOpenAI(env), model: openaiModels(env)[0], from_secret: hasOpenAI(context.env), model_from_secret: !!context.env.OPENAI_MODEL, fallback: 'Cloudflare Workers AI' });
}

export async function onRequestPost(context) {
  if (!await owner(context)) return reply({ error: 'Not found' }, 404);
  const { request, env } = context;
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== 'object') return reply({ error: 'Invalid request.' }, 400);
  const effective = await aiEnvironment(env);
  const key = typeof b.key === 'string' && b.key.trim() ? b.key.trim() : effective.OPENAI_API_KEY;
  const model = String(env.OPENAI_MODEL || b.model || openaiModels(effective)[0]).trim();
  if (!key || key.length > 1024 || !/^[a-zA-Z0-9._:-]{1,120}$/.test(model)) return reply({ error: 'Enter an OpenAI API key and a valid model name.' }, 400);
  if (hasOpenAI(env) && typeof b.key === 'string' && b.key.trim()) return reply({ error: 'The deployment secret controls this key. Change it in Cloudflare settings.' }, 409);
  // A small real generation verifies the selected model, rather than silently validating a fallback.
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(chatBody(model, '', 'Reply with OK.', { json: false, maxTokens: 32 })),
      signal: AbortSignal.timeout(30000),
    });
    const data = await res.json();
    if (!res.ok || !data?.choices?.[0]?.message?.content) return reply({ error: 'OpenAI could not answer with this key and model. Check model access, billing and usage limits.' }, 400);
  } catch { return reply({ error: 'OpenAI could not be reached. Try again.' }, 502); }
  if (!hasOpenAI(env)) await saveOpenAI(env, key, model);
  else await env.DB.prepare("INSERT INTO app_secrets (name, value) VALUES ('OPENAI_MODEL', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value").bind(model).run();
  return reply({ ok: true, model });
}

export async function onRequestDelete(context) {
  if (!await owner(context)) return reply({ error: 'Not found' }, 404);
  if (hasOpenAI(context.env)) return reply({ error: 'Remove the OpenAI deployment secret in Cloudflare settings to disconnect.' }, 409);
  await context.env.DB.prepare("DELETE FROM app_secrets WHERE name IN ('OPENAI_KEY_ENC', 'OPENAI_MODEL')").run();
  return reply({ ok: true });
}
