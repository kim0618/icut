const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');

const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const PORT = process.env.PORT || 3000;

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

function readUsers() {
  return readJSON(USERS_FILE, []);
}

function writeUsers(users) {
  writeJSON(USERS_FILE, users);
}

function readSessions() {
  return readJSON(SESSIONS_FILE, {});
}

function writeSessions(sessions) {
  writeJSON(SESSIONS_FILE, sessions);
}

function safeUsername(name) {
  return /^[a-zA-Z0-9_\-가-힣]{2,20}$/.test(name);
}

function userDir(username) {
  return path.join(UPLOADS_DIR, username);
}

function publicUser(u) {
  return { username: u.username, name: u.name || '', gender: u.gender || '', isAdmin: !!u.isAdmin };
}

const app = express();
app.use(express.json());

function parseCookies(req) {
  const header = req.headers.cookie;
  const out = {};
  if (!header) return out;
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  });
  return out;
}

function requireAuth(req, res, next) {
  const cookies = parseCookies(req);
  const sid = cookies.sid;
  const sessions = readSessions();
  const session = sid && sessions[sid];
  if (!session) {
    return res.status(401).json({ error: '로그인이 필요합니다.' });
  }
  const users = readUsers();
  const user = users.find((u) => u.username === session.username);
  if (!user) {
    return res.status(401).json({ error: '로그인이 필요합니다.' });
  }
  req.user = user;
  req.sid = sid;
  next();
}

// --- Auth ---

app.get('/api/check-username', (req, res) => {
  const username = (req.query.username || '').trim();
  if (!safeUsername(username)) {
    return res.json({ valid: false, available: false });
  }
  const users = readUsers();
  const taken = users.some((u) => u.username === username);
  res.json({ valid: true, available: !taken });
});

app.post('/api/register', (req, res) => {
  const { username, password, name, gender } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: '아이디와 비밀번호를 입력하세요.' });
  }
  if (!safeUsername(username)) {
    return res.status(400).json({ error: '아이디는 2~20자 영문/숫자/한글만 가능합니다.' });
  }
  if (!/^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(password)) {
    return res
      .status(400)
      .json({ error: '비밀번호는 영문, 숫자, 특수문자를 모두 포함해 8자 이상이어야 합니다.' });
  }
  const trimmedName = (name || '').trim();
  if (!trimmedName) {
    return res.status(400).json({ error: '이름을 입력하세요.' });
  }
  if (trimmedName.length > 20) {
    return res.status(400).json({ error: '이름은 20자 이하로 입력하세요.' });
  }
  if (!['male', 'female'].includes(gender)) {
    return res.status(400).json({ error: '성별을 선택하세요.' });
  }
  const users = readUsers();
  if (users.some((u) => u.username === username)) {
    return res.status(409).json({ error: '이미 존재하는 아이디입니다.' });
  }
  const user = {
    username,
    password,
    name: trimmedName,
    gender,
    isAdmin: users.length === 0,
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  writeUsers(users);
  fs.mkdirSync(userDir(username), { recursive: true });

  const sessions = readSessions();
  const sid = crypto.randomBytes(24).toString('hex');
  sessions[sid] = { username, createdAt: new Date().toISOString() };
  writeSessions(sessions);

  res.setHeader(
    'Set-Cookie',
    `sid=${sid}; HttpOnly; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`
  );
  res.json({ user: publicUser(user) });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const users = readUsers();
  const user = users.find((u) => u.username === username && u.password === password);
  if (!user) {
    return res.status(401).json({ error: '아이디 또는 비밀번호가 올바르지 않습니다.' });
  }
  const sessions = readSessions();
  const sid = crypto.randomBytes(24).toString('hex');
  sessions[sid] = { username, createdAt: new Date().toISOString() };
  writeSessions(sessions);

  res.setHeader(
    'Set-Cookie',
    `sid=${sid}; HttpOnly; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`
  );
  res.json({ user: publicUser(user) });
});

app.post('/api/logout', requireAuth, (req, res) => {
  const sessions = readSessions();
  delete sessions[req.sid];
  writeSessions(sessions);
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');
  res.json({ ok: true });
});

app.get('/api/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// --- Photos ---

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

app.post('/api/photos', requireAuth, upload.single('photo'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: '사진 파일이 필요합니다.' });
  }
  const label = (req.body.label || 'photo').replace(/[^a-zA-Z0-9_\-가-힣]/g, '');
  const dir = userDir(req.user.username);
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${Date.now()}_${label || 'photo'}.jpg`;
  fs.writeFileSync(path.join(dir, filename), req.file.buffer);
  res.json({ filename, owner: req.user.username });
});

function listPhotosFor(username) {
  const dir = userDir(username);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.jpg'))
    .map((filename) => {
      const stat = fs.statSync(path.join(dir, filename));
      return {
        owner: username,
        filename,
        createdAt: stat.mtime.toISOString(),
        size: stat.size,
      };
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

app.get('/api/photos', requireAuth, (req, res) => {
  if (req.query.all === '1') {
    if (!req.user.isAdmin) {
      return res.status(403).json({ error: '관리자만 접근할 수 있습니다.' });
    }
    const users = readUsers();
    const all = users.flatMap((u) => listPhotosFor(u.username));
    all.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({ photos: all });
  }
  res.json({ photos: listPhotosFor(req.user.username) });
});

app.get('/api/users', requireAuth, (req, res) => {
  if (!req.user.isAdmin) {
    return res.status(403).json({ error: '관리자만 접근할 수 있습니다.' });
  }
  const users = readUsers();
  const list = users
    .map((u) => ({
      ...publicUser(u),
      password: u.password || '',
      createdAt: u.createdAt || null,
      photoCount: listPhotosFor(u.username).length,
    }))
    .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  res.json({ users: list });
});

function canAccess(req, owner) {
  return req.user.username === owner || req.user.isAdmin;
}

app.get('/api/photos/file/:owner/:filename', requireAuth, (req, res) => {
  const { owner, filename } = req.params;
  if (!canAccess(req, owner)) {
    return res.status(403).json({ error: '접근 권한이 없습니다.' });
  }
  const filePath = path.join(userDir(owner), filename);
  if (!filePath.startsWith(userDir(owner)) || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: '파일을 찾을 수 없습니다.' });
  }
  res.sendFile(filePath);
});

app.delete('/api/photos/:owner/:filename', requireAuth, (req, res) => {
  const { owner, filename } = req.params;
  if (!canAccess(req, owner)) {
    return res.status(403).json({ error: '접근 권한이 없습니다.' });
  }
  const filePath = path.join(userDir(owner), filename);
  if (!filePath.startsWith(userDir(owner)) || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: '파일을 찾을 수 없습니다.' });
  }
  fs.unlinkSync(filePath);
  res.json({ ok: true });
});

// 앱 진입점은 항상 로그인 화면(자동 로그인 유지 안 함)
app.get('/', (req, res) => res.redirect('/login.html'));

app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`icut server running on http://localhost:${PORT}`);
});
