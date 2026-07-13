import { json, publicUser, getSessionUser } from '../_shared.js';

export async function onRequestGet({ request, env }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return json({ error: '로그인이 필요합니다.' }, 401);
  return json({ user: publicUser(auth.user) });
}
