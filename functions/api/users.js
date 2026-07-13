import { json, publicUser, getSessionUser, listAll } from '../_shared.js';

// GET /api/users  (관리자 전용) - 아이디·비번·성별·가입일·사진수
export async function onRequestGet({ request, env }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return json({ error: '로그인이 필요합니다.' }, 401);
  if (!auth.user.isAdmin) return json({ error: '관리자만 접근할 수 있습니다.' }, 403);

  const userKeys = await listAll(env, 'user:');
  const photoKeys = await listAll(env, 'photo:');
  const countByOwner = {};
  for (const k of photoKeys) {
    const rest = k.name.slice('photo:'.length);
    const owner = rest.slice(0, rest.indexOf(':'));
    countByOwner[owner] = (countByOwner[owner] || 0) + 1;
  }

  const users = [];
  for (const k of userKeys) {
    const u = await env.ICUT_KV.get(k.name, 'json');
    if (!u) continue;
    users.push({
      ...publicUser(u),
      password: u.password || '',
      createdAt: u.createdAt || null,
      photoCount: countByOwner[u.username] || 0,
    });
  }
  users.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  return json({ users });
}
