import { json, safeUsername, getUser } from '../_shared.js';

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const username = (url.searchParams.get('username') || '').trim();
  if (!safeUsername(username)) return json({ valid: false, available: false });
  const taken = !!(await getUser(env, username));
  return json({ valid: true, available: !taken });
}
