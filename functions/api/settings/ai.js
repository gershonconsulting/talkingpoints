import { currentUser, json } from '../../_lib.js';
import { aiEnvironment, saveOpenAI } from '../../_ai_config.js';
import { chatBody, hasOpenAI, openaiModels } from '../../_openai.js';

const reply = (body, status = 200) => json(body, status, { 'cache-control': 'no-store' });

export async function onRequestGet({ env, request }) {
  const user = await currentUser(env, request);
  if (!user) return reply({ error: 'signed_out' }, 401);
  const own = await aiEnvironment(env, user.id);
  return reply({ configured: hasOpenAI(own), model: openaiModels(own)[0], fallback: 'Cloudflare Workers AI' });
}

export async function onRequestPost({ env, request }) {
  const user = await currentUser(env, request);
  if (!user) return reply({ error: 'signed_out' }, 401);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== 'object') return reply({ error: 'Invalid request.' }, 400);
  const own = await aiEnvironment(env, user.id);
  const key = typeof b.key === 'string' && b.key.trim() ? b.key.trim() : own.OPENAI_API_KEY;
  const model = String(b.model || openaiModels(own)[0]).trim();
  if (!key || key.length > 1024 || !/^[a-zA-Z0-9._:-]{1,120}$/.test(model)) return reply({ error: 'Enter your OpenAI API key and a valid model name.' }, 400);
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(chatBody(model, '', 'Reply with OK.', { json: false, maxTokens: 32 })),
      signal: AbortSignal.timeout(30000),
    });
    const data = await res.json();
    if (!res.ok || !data?.choices?.[0]?.message?.content) return reply({ error: 'OpenAI could not answer with your key and model. Check model access, billing and usage limits.' }, 400);
  } catch { return reply({ error: 'OpenAI could not be reached. Try again.' }, 502); }
  await saveOpenAI(env, user.id, key, model);
  return reply({ ok: true, model });
}

export async function onRequestDelete({ env, request }) {
  const user = await currentUser(env, request);
  if (!user) return reply({ error: 'signed_out' }, 401);
  await env.DB.prepare('DELETE FROM member_ai_settings WHERE member_id = ?').bind(user.id).run();
  return reply({ ok: true });
}
