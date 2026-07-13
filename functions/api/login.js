import { json, publicUser, sessionCookie, createSession, getUser } from '../_shared.js';

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const { username, password } = body;
  const user = await getUser(env, username);
  if (!user || user.password !== password) {
    return json({ error: '아이디 또는 비밀번호가 올바르지 않습니다.' }, 401);
  }
  const sid = await createSession(env, username);
  return json({ user: publicUser(user) }, 200, { 'Set-Cookie': sessionCookie(sid) });
}
