import { json, clearCookie, getSessionUser } from '../_shared.js';

export async function onRequestPost({ request, env }) {
  const auth = await getSessionUser(request, env);
  if (auth) await env.ICUT_KV.delete(`session:${auth.sid}`);
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
}
