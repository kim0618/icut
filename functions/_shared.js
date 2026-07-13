// Cloudflare Pages Functions 공용 헬퍼 (KV 기반 인증·저장)

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
  });
}

export function parseCookies(request) {
  const header = request.headers.get('Cookie');
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function safeUsername(name) {
  return /^[a-zA-Z0-9_\-가-힣]{2,20}$/.test(name) && name !== 'file';
}

export function validPassword(pw) {
  return /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(pw || '');
}

export function publicUser(u) {
  return { username: u.username, name: u.name || '', gender: u.gender || '', isAdmin: !!u.isAdmin };
}

const YEAR = 60 * 60 * 24 * 365;

export function sessionCookie(sid) {
  return `sid=${sid}; HttpOnly; Path=/; Max-Age=${YEAR}; SameSite=Lax`;
}

export function clearCookie() {
  return 'sid=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax';
}

export function newSid() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function getUser(env, username) {
  return env.ICUT_KV.get(`user:${username}`, 'json');
}

export async function getSessionUser(request, env) {
  const sid = parseCookies(request).sid;
  if (!sid) return null;
  const sess = await env.ICUT_KV.get(`session:${sid}`, 'json');
  if (!sess) return null;
  const user = await getUser(env, sess.username);
  return user ? { user, sid } : null;
}

export async function createSession(env, username) {
  const sid = newSid();
  await env.ICUT_KV.put(
    `session:${sid}`,
    JSON.stringify({ username, createdAt: new Date().toISOString() }),
    { expirationTtl: YEAR }
  );
  return sid;
}

// prefix로 모든 키를 페이지네이션하며 수집
export async function listAll(env, prefix) {
  const keys = [];
  let cursor;
  do {
    const res = await env.ICUT_KV.list({ prefix, cursor, limit: 1000 });
    keys.push(...res.keys);
    cursor = res.list_complete ? null : res.cursor;
  } while (cursor);
  return keys;
}
