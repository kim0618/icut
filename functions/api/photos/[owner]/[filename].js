import { json, getSessionUser } from '../../../_shared.js';

// DELETE /api/photos/:owner/:filename
export async function onRequestDelete({ request, env, params }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return json({ error: '로그인이 필요합니다.' }, 401);
  const owner = decodeURIComponent(params.owner);
  const filename = decodeURIComponent(params.filename);
  if (auth.user.username !== owner && !auth.user.isAdmin) {
    return json({ error: '접근 권한이 없습니다.' }, 403);
  }
  const key = `photo:${owner}:${filename}`;
  if ((await env.ICUT_KV.get(key)) === null) return json({ error: '파일을 찾을 수 없습니다.' }, 404);
  await env.ICUT_KV.delete(key);
  return json({ ok: true });
}
