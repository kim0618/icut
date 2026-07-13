import { getSessionUser } from '../../../../_shared.js';

// GET /api/photos/file/:owner/:filename  → 이미지 바이트
export async function onRequestGet({ request, env, params }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return new Response('로그인이 필요합니다.', { status: 401 });
  const owner = decodeURIComponent(params.owner);
  const filename = decodeURIComponent(params.filename);
  if (auth.user.username !== owner && !auth.user.isAdmin) {
    return new Response('접근 권한이 없습니다.', { status: 403 });
  }
  const data = await env.ICUT_KV.get(`photo:${owner}:${filename}`, 'arrayBuffer');
  if (!data) return new Response('파일을 찾을 수 없습니다.', { status: 404 });
  return new Response(data, {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000' },
  });
}
