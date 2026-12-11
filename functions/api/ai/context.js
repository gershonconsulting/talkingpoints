import { aiClient, aiReply } from '../../_ai_access.js';
import { getTemplate } from '../../_template.js';

export async function onRequestGet({ env, request }) {
  const client = await aiClient(env, request);
  if (!client) return aiReply({ error: 'Invalid or expired API key.' }, 401);
  const tpl = await getTemplate(env, client.id);
  return aiReply({ client, company: tpl.company || '', icp: tpl.icp || '' });
}

export const onRequest = (context) => context.request.method === 'GET' ? onRequestGet(context) : aiReply({ error: 'This API is read-only.' }, 405);
