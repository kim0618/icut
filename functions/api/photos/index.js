import { json, getSessionUser, listAll } from '../../_shared.js';

// GET /api/photos  (본인 사진, ?all=1 이면 관리자 전체)
export async function onRequestGet({ request, env }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return json({ error: '로그인이 필요합니다.' }, 401);
  const url = new URL(request.url);

  const toItem = (k) => {
    // key: photo:<owner>:<filename>
    const rest = k.name.slice('photo:'.length);
    const sep = rest.indexOf(':');
    const owner = rest.slice(0, sep);
    const filename = rest.slice(sep + 1);
    const meta = k.metadata || {};
    return { owner, filename, createdAt: meta.createdAt || null, size: meta.size || 0 };
  };

  if (url.searchParams.get('all') === '1') {
    if (!auth.user.isAdmin) return json({ error: '관리자만 접근할 수 있습니다.' }, 403);
    const keys = await listAll(env, 'photo:');
    const photos = keys.map(toItem).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return json({ photos });
  }

  const keys = await listAll(env, `photo:${auth.user.username}:`);
  const photos = keys.map(toItem).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  return json({ photos });
}

// POST /api/photos  (multipart 업로드 → KV에 바이트 저장)
export async function onRequestPost({ request, env }) {
  const auth = await getSessionUser(request, env);
  if (!auth) return json({ error: '로그인이 필요합니다.' }, 401);

  const form = await request.formData();
  const file = form.get('photo');
  if (!file || typeof file === 'string') return json({ error: '사진 파일이 필요합니다.' }, 400);

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > 8 * 1024 * 1024) return json({ error: '파일이 너무 큽니다.' }, 400);

  const label = (form.get('label') || 'photo').toString().replace(/[^a-zA-Z0-9_\-가-힣]/g, '') || 'photo';
  const filename = `${Date.now()}_${label}.jpg`;
  const key = `photo:${auth.user.username}:${filename}`;
  await env.ICUT_KV.put(key, bytes, {
    metadata: { createdAt: new Date().toISOString(), size: bytes.length },
  });
  return json({ filename, owner: auth.user.username });
}
