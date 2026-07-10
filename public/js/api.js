const api = {
  async me() {
    const res = await fetch('/api/me');
    if (!res.ok) return null;
    const data = await res.json();
    return data.user;
  },
  async register(username, password, name, gender) {
    return api._post('/api/register', { username, password, name, gender });
  },
  async checkUsername(username) {
    const res = await fetch(`/api/check-username?username=${encodeURIComponent(username)}`);
    return res.json();
  },
  async login(username, password) {
    return api._post('/api/login', { username, password });
  },
  async logout() {
    await fetch('/api/logout', { method: 'POST' });
  },
  async listPhotos(all) {
    const res = await fetch(`/api/photos${all ? '?all=1' : ''}`);
    if (!res.ok) throw new Error((await res.json()).error || '불러오기 실패');
    return (await res.json()).photos;
  },
  async deletePhoto(owner, filename) {
    const res = await fetch(`/api/photos/${owner}/${filename}`, { method: 'DELETE' });
    if (!res.ok) throw new Error((await res.json()).error || '삭제 실패');
  },
  async listUsers() {
    const res = await fetch('/api/users');
    if (!res.ok) throw new Error((await res.json()).error || '회원 목록 실패');
    return (await res.json()).users;
  },
  photoUrl(owner, filename) {
    return `/api/photos/file/${owner}/${filename}`;
  },
  async _post(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '요청 실패');
    return data.user;
  },
};

async function requireLogin() {
  const user = await api.me();
  if (!user) {
    window.location.href = '/login.html';
    return null;
  }
  return user;
}

// 폰에 이미지 저장. 아이폰 사파리는 <a download>로 카메라롤 저장이 안 되므로
// Web Share(공유시트 → 사진 저장)를 우선 쓰고, 안 되는 브라우저(구형 안드로이드·데스크톱)는
// 다운로드로 폴백한다. 반환값: 'shared' | 'cancelled' | 'downloaded'
async function saveOrShareBlob(blob, filename) {
  try {
    const file = new File([blob], filename, { type: blob.type || 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        // 공유 실패 시 다운로드로 폴백
      }
    }
  } catch (_) {
    // File 생성 실패 등 → 다운로드로 폴백
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'downloaded';
}
