import { json, safeUsername, validPassword, publicUser, sessionCookie, createSession, getUser, listAll } from '../_shared.js';

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const { username, password, name, gender } = body;

  if (!username || !password) return json({ error: '아이디와 비밀번호를 입력하세요.' }, 400);
  if (!safeUsername(username)) return json({ error: '아이디는 2~20자 영문/숫자/한글만 가능합니다.' }, 400);
  if (!validPassword(password))
    return json({ error: '비밀번호는 영문, 숫자, 특수문자를 모두 포함해 8자 이상이어야 합니다.' }, 400);
  const trimmedName = (name || '').trim();
  if (!trimmedName) return json({ error: '이름을 입력하세요.' }, 400);
  if (trimmedName.length > 20) return json({ error: '이름은 20자 이하로 입력하세요.' }, 400);
  if (!['male', 'female'].includes(gender)) return json({ error: '성별을 선택하세요.' }, 400);

  if (await getUser(env, username)) return json({ error: '이미 존재하는 아이디입니다.' }, 409);

  const existing = await listAll(env, 'user:');
  const user = {
    username,
    password,
    name: trimmedName,
    gender,
    isAdmin: existing.length === 0, // 첫 가입자가 관리자
    createdAt: new Date().toISOString(),
  };
  await env.ICUT_KV.put(`user:${username}`, JSON.stringify(user));

  const sid = await createSession(env, username);
  return json({ user: publicUser(user) }, 200, { 'Set-Cookie': sessionCookie(sid) });
}
