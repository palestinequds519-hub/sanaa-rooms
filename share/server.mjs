// =====================================================================
//  القاعات الذكية — خادم التطبيق الكامل
//  صفحة التحميل + APK + ويندوز + PWA + API حقيقي للحجوزات المشتركة
//  التشغيل: node share/server.mjs        (المنفذ 4180)
// =====================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const appRoot = path.join(root, 'src');
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');
const dbPath = path.join(dataDir, 'server-db.json');
const backupDir = path.join(dataDir, 'backups');
const logPath = path.join(dataDir, 'server.log');
const apkPath = path.join(root, 'dist', 'android', 'SanaaRooms.apk');
const winPath = path.join(root, 'light', 'القاعات-الذكية.exe');
const schedulePath = path.join(dataDir, 'schedule.json');
const datasetPath = path.join(dataDir, 'dataset.json');
const port = Number(process.env.PORT || 4180);
const startedAt = Date.now();

const DEFAULT_DELEGATE_PW = 'mandoob2026';
const DEFAULT_ADMIN_PW = 'sanaa2026';
const TOKEN_TTL = 7 * 24 * 60 * 60 * 1000; // 7 أيام — جلسة مريحة للمندوبين

/* ------------------------------ إصدار التطبيق والتحديثات ------------------------------ */
function appVersion() {
  try {
    const s = fs.readFileSync(path.join(appRoot, 'js', 'core.js'), 'utf8');
    const m = s.match(/APP_VERSION\s*=\s*'([^']+)'/);
    return m ? m[1] : '1.0.0';
  } catch { return '1.0.0'; }
}
/* ------------------------------ عنوان ثابت للتطبيقات (Hub) ------------------------------
   يُنشر عنوان النفق الحالي على قناة ثابتة؛ فإذا تغيّر النفق بعد إعادة التشغيل
   تجد التطبيقاتُ المثبَّتة العنوانَ الجديد تلقائياً بدل أن تتعطّل. */
const HUB_URL = process.env.SANAA_HUB || 'https://ntfy.sh/sanaa-rooms-hub-9d4k7m2x';
function publicUrl() {
  let env = String(process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').trim();
  if (!env && process.env.RAILWAY_PUBLIC_DOMAIN) {
    env = 'https://' + String(process.env.RAILWAY_PUBLIC_DOMAIN).trim();
  }
  if (/^https?:\/\//i.test(env)) return env.replace(/\/+$/, '');
  try {
    const u = fs.readFileSync(path.join(root, '.tools', 'live-url.txt'), 'utf8').trim();
    return /^https?:\/\//i.test(u) ? u.replace(/\/+$/, '') : '';
  } catch { return ''; }
}
async function publishHub() {
  const u = publicUrl();
  if (!u) return;
  try {
    await fetch(HUB_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Title': 'sanaa-hub', 'Tags': 'satellite' },
      body: u + '|' + appVersion() + '|' + Date.now()
    });
    log('hub: published ' + u + ' (v' + appVersion() + ')');
  } catch (e) {
    log('hub: publish failed ' + (e && e.message));
  }
}

const fileMetaCache = new Map();
function fileMeta(p) {
  try {
    const st = fs.statSync(p);
    const key = p + ':' + st.size + ':' + st.mtimeMs;
    const hit = fileMetaCache.get(key);
    if (hit) return hit;
    const buf = fs.readFileSync(p);
    const out = {
      size: st.size,
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
      updatedAt: new Date(st.mtimeMs).toISOString()
    };
    fileMetaCache.set(key, out);
    return out;
  } catch { return { size: 0, sha256: '', updatedAt: null }; }
}

/* ------------------------------ أدوات عامة ------------------------------ */
function sha(pw) {
  return crypto.createHash('sha256').update('sanaa-rooms|' + String(pw)).digest('hex');
}
function randomId(prefix) {
  return prefix + Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
}
function log(...args) {
  const line = new Date().toISOString() + '  ' + args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
  try {
    if (fs.existsSync(logPath) && fs.statSync(logPath).size > 4 * 1024 * 1024) {
      fs.renameSync(logPath, logPath + '.old');
    }
    fs.appendFileSync(logPath, line + '\n');
  } catch { }
  console.log(line);
}
function ensureDirs() {
  for (const d of [dataDir, backupDir]) if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}

/* ------------------------------ قاعدة البيانات ------------------------------ */
function freshDb() {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    backupDate: '',
    secret: crypto.randomBytes(32).toString('hex'),
    passwords: { delegate: sha(DEFAULT_DELEGATE_PW), admin: sha(DEFAULT_ADMIN_PW) },
    bookings: [],
    overrides: {},
    notifications: [],
    notifSeq: 0
  };
}
let db;
function loadDb() {
  ensureDirs();
  if (!fs.existsSync(dbPath)) {
    db = freshDb();
    saveDb();
    log('db: created', dbPath);
    return;
  }
  try {
    db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  } catch (e) {
    log('db: corrupted, using backup/fresh', e.message);
    const bak = path.join(backupDir, 'server-db.bak.json');
    db = fs.existsSync(bak) ? JSON.parse(fs.readFileSync(bak, 'utf8')) : freshDb();
    saveDb();
  }
  db.bookings = Array.isArray(db.bookings) ? db.bookings : [];
  db.overrides = db.overrides && typeof db.overrides === 'object' ? db.overrides : {};
  db.passwords = Object.assign({ delegate: sha(DEFAULT_DELEGATE_PW), admin: sha(DEFAULT_ADMIN_PW) }, db.passwords || {});
  db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
  db.notifSeq = Number(db.notifSeq) || db.notifications.reduce((m, n) => Math.max(m, Number(n && n.seq) || 0), 0);
  if (!db.secret) db.secret = crypto.randomBytes(32).toString('hex');
}
function saveDb() {
  ensureDirs();
  db.updatedAt = new Date().toISOString();
  const today = new Date().toISOString().slice(0, 10);
  try {
    if (fs.existsSync(dbPath) && db.backupDate !== today) {
      const bak = path.join(backupDir, 'server-db-' + today + '.json');
      fs.copyFileSync(dbPath, bak);
      const olds = fs.readdirSync(backupDir).filter(n => /^server-db-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
      while (olds.length > 14) { try { fs.unlinkSync(path.join(backupDir, olds.shift())); } catch { } }
      db.backupDate = today;
    }
  } catch { }
  const tmp = dbPath + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, dbPath);
}

/* ------------------------------ بيانات الجدول ------------------------------ */
/* على الاستضافة السحابية قد يكون مجلد البيانات فارغاً في أول تشغيل (قرص جديد)،
   لذا ننسخ الجدول الأساسي من share/seed إن وُجد. */
try {
  if (!fs.existsSync(schedulePath)) {
    const seed = path.join(here, 'seed', 'schedule.json');
    if (fs.existsSync(seed)) {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.copyFileSync(seed, schedulePath);
      log('schedule: seeded from share/seed');
    }
  }
} catch { }
let baseData = null;
let datasetHash = '';
let datasetUpdatedAt = '';
let datasetCustom = false;
function hashDataset(d) {
  return crypto.createHash('sha256').update(JSON.stringify(d || {})).digest('hex').slice(0, 20);
}
try {
  baseData = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
  datasetHash = hashDataset(baseData);
  datasetUpdatedAt = fs.statSync(datasetPath).mtime.toISOString();
  datasetCustom = true;
  log('dataset: imported schedule loaded', datasetPath);
} catch (e) {
  try {
    baseData = JSON.parse(fs.readFileSync(schedulePath, 'utf8'));
    datasetHash = hashDataset(baseData);
    datasetUpdatedAt = fs.statSync(schedulePath).mtime.toISOString();
  } catch (e2) {
    log('schedule: failed to read', e2.message);
    baseData = { rooms: [], lessons: [], meta: {} };
    datasetHash = hashDataset(baseData);
  }
}
function validDataset(d) {
  if (!d || !Array.isArray(d.rooms) || !Array.isArray(d.lessons)) return false;
  if (d.rooms.length > 3000 || d.lessons.length > 60000) return false;
  return d.rooms.every(r => r && typeof r.id === 'string' && r.id && typeof r.name === 'string' && r.name);
}
function saveDataset(d) {
  const tmp = datasetPath + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d), 'utf8');
  fs.renameSync(tmp, datasetPath);
  baseData = d;
  datasetHash = hashDataset(d);
  datasetUpdatedAt = new Date().toISOString();
  datasetCustom = true;
}

function effectiveData() {
  const ov = db.overrides || {};
  let rooms = (baseData.rooms || []).slice();
  let lessons = (baseData.lessons || []).slice();
  const byName = {};
  rooms.forEach(r => { byName[r.name] = r.id; });
  const roomIdOf = l => l.roomId || byName[l.roomName] || '';

  if (ov.rooms) rooms = rooms.map(r => (ov.rooms[r.id] ? Object.assign({}, r, ov.rooms[r.id]) : r));
  if (ov.lessons) lessons = lessons.map(l => (ov.lessons[l.id] ? Object.assign({}, l, ov.lessons[l.id]) : l));
  if (Array.isArray(ov.removedLessons) && ov.removedLessons.length) {
    lessons = lessons.filter(l => ov.removedLessons.indexOf(l.id) === -1);
  }
  if (Array.isArray(ov.removedRooms) && ov.removedRooms.length) {
    rooms = rooms.filter(r => ov.removedRooms.indexOf(r.id) === -1);
    lessons = lessons.filter(l => ov.removedRooms.indexOf(roomIdOf(l)) === -1);
  }
  if (Array.isArray(ov.extraRooms)) rooms = rooms.concat(ov.extraRooms.filter(Boolean));
  if (Array.isArray(ov.extraLessons)) lessons = lessons.concat(ov.extraLessons.filter(Boolean).map(l => {
    if (!l.roomId && l.roomName) l.roomId = byName[l.roomName] || '';
    return l;
  }));
  return { rooms, lessons };
}

function lessonsInRange(roomId, day, from, to) {
  return effectiveData().lessons.filter(l => {
    if (!l.roomId || l.roomId !== roomId || l.day !== day) return false;
    const slots = Array.isArray(l.slots) ? l.slots : [];
    return slots.some(n => n >= from && n <= to);
  });
}
function bookingsInRange(roomId, day, from, to, exceptId) {
  return db.bookings.filter(b => {
    if (b.id === exceptId || b.roomId !== roomId || b.day !== day) return false;
    const slots = Array.isArray(b.slots) ? b.slots : [];
    return slots.some(n => n >= from && n <= to);
  });
}

/* ------------------------------ المصادقة ------------------------------ */
function sign(payload) {
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const s = crypto.createHmac('sha256', db.secret).update(p).digest('base64url');
  return p + '.' + s;
}
function verifyToken(token) {
  if (!token || token.indexOf('.') === -1) return null;
  const [p, s] = token.split('.');
  const expect = crypto.createHmac('sha256', db.secret).update(p).digest('base64url');
  const a = Buffer.from(s || ''), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
    if (!payload || !payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch { return null; }
}
function authRole(req) {
  const h = String(req.headers.authorization || '');
  const tok = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  const p = verifyToken(tok);
  return p ? p.role : null;
}

/* الحماية من التخمين: تُحسب المحاولات الفاشلة فقط.
   الدخول الناجح لا يستهلك الرصيد ولا يُقفل المستخدم. */
const loginHits = new Map();
const LOGIN_MAX_FAILS = 20;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
function loginBlocked(ip) {
  const rec = loginHits.get(ip);
  if (!rec) return false;
  if (Date.now() > rec.reset) { loginHits.delete(ip); return false; }
  return rec.n >= LOGIN_MAX_FAILS;
}
function noteLoginFailure(ip) {
  const now = Date.now();
  const rec = loginHits.get(ip) || { n: 0, reset: now + LOGIN_WINDOW_MS };
  if (now > rec.reset) { rec.n = 0; rec.reset = now + LOGIN_WINDOW_MS; }
  rec.n++;
  loginHits.set(ip, rec);
}
function clearLoginHits(ip) { loginHits.delete(ip); }
function clientIp(req) {
  return String(req.headers['cf-connecting-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '').trim();
}

/* ------------------------------ HTTP أدوات ------------------------------ */
function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
  });
  res.end(body);
}
function readBody(req, max = 512 * 1024) {
  return new Promise((resolve, reject) => {
    let n = 0;
    const chunks = [];
    req.on('data', c => {
      n += c.length;
      if (n > max) { reject(new Error('too-large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
      catch { reject(new Error('bad-json')); }
    });
    req.on('error', reject);
  });
}
function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
function cleanSlots(arr) {
  if (!Array.isArray(arr)) return [];
  return Array.from(new Set(arr.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 10))).sort((a, b) => a - b);
}

/* ------------------------------ الإشعارات المباشرة ------------------------------
   كل حجز أو إلغاء يُسجَّل إشعاراً مشتركاً لكل المستخدمين (بدون تسجيل دخول)،
   ويُدفع فوراً عبر SSE لكل الأجهزة المفتوحة، مع نقطة قراءة احتياطية للمزامنة. */
const sseClients = new Set();
function broadcastEvent(event, data) {
  const payload = 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
  for (const res of Array.from(sseClients)) {
    try { res.write(payload); } catch (e) { sseClients.delete(res); }
  }
}
function addNotification(type, b) {
  try {
    const seq = (Number(db.notifSeq) || 0) + 1;
    db.notifSeq = seq;
    const slots = Array.isArray(b && b.slots) ? b.slots.slice() : [];
    const n = {
      id: 'nt' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'),
      seq,
      type: type || 'booking',
      roomId: (b && b.roomId) || '',
      roomName: (b && b.roomName) || '',
      day: (b && b.day) || '',
      slots,
      title: (b && b.title) || '',
      by: (b && b.by) || '',
      at: new Date().toISOString()
    };
    db.notifications.push(n);
    if (db.notifications.length > 200) db.notifications = db.notifications.slice(-200);
    broadcastEvent('notification', n);
    return n;
  } catch (e) {
    log('notification: failed ' + (e && e.message));
    return null;
  }
}

/* ------------------------------ واجهات API ------------------------------ */
async function api(req, res, url) {
  const ip = clientIp(req);
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Max-Age': '86400'
    });
    res.end();
    return true;
  }

  /* صحة الخادم */
  if (url === '/api/health' && req.method === 'GET') {
    json(res, 200, {
      ok: true,
      app: 'sanaa-rooms',
      version: appVersion(),
      appVersion: appVersion(),
      publicUrl: publicUrl(),
      time: new Date().toISOString(),
      uptime: Math.round((Date.now() - startedAt) / 1000),
      bookings: db.bookings.length,
      rooms: (baseData.rooms || []).length,
      lessons: (baseData.lessons || []).length,
      datasetHash: datasetHash,
      datasetUpdatedAt: datasetUpdatedAt,
      datasetCustom: datasetCustom,
      serverTime: Date.now()
    });
    return true;
  }

  /* معلومات التحديث: الإصدار + بصمة الملفات */
  if (url === '/api/update' && req.method === 'GET') {
    json(res, 200, {
      ok: true,
      app: 'sanaa-rooms',
      appVersion: appVersion(),
      publicUrl: publicUrl(),
      apk: fileMeta(apkPath),
      win: fileMeta(winPath),
      downloads: { apk: '/SanaaRooms.apk', win: '/SanaaRooms-Windows.exe' }
    });
    return true;
  }

  /* الإشعارات: قراءة للجميع (بدون تسجيل دخول) */
  if (url === '/api/notifications' && req.method === 'GET') {
    json(res, 200, {
      ok: true,
      notifications: db.notifications.slice(-100),
      latestSeq: db.notifSeq || 0,
      updatedAt: db.updatedAt,
      time: new Date().toISOString()
    });
    return true;
  }

  /* بث مباشر (SSE): يدفع الإشعار الجديد لحظة تسجيله لكل الأجهزة المتصلة */
  if (url === '/api/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*'
    });
    try {
      res.write('retry: 4000\n\n');
      res.write('event: hello\ndata: ' + JSON.stringify({ latestSeq: db.notifSeq || 0, time: new Date().toISOString() }) + '\n\n');
    } catch (e) { }
    sseClients.add(res);
    const ping = setInterval(() => {
      try { res.write(': ping\n\n'); } catch (e) { }
    }, 20000);
    const cleanup = () => { clearInterval(ping); sseClients.delete(res); };
    res.on('close', cleanup);
    res.on('error', cleanup);
    if (req.socket && req.socket.setTimeout) req.socket.setTimeout(0);
    return true;
  }

  /* الجدول المشترك: قراءة للجميع، وكتابة للمسؤول فقط */
  if (url === '/api/dataset' && req.method === 'GET') {
    json(res, 200, {
      ok: true,
      dataset: baseData,
      hash: datasetHash,
      updatedAt: datasetUpdatedAt,
      rooms: (baseData.rooms || []).length,
      lessons: (baseData.lessons || []).length
    });
    return true;
  }
  if (url === '/api/dataset' && req.method === 'PUT') {
    const role = authRole(req);
    if (role !== 'admin') { json(res, 401, { ok: false, error: 'unauthorized', message: 'يلزم دخول المسؤول لنشر الجدول.' }); return true; }
    let body;
    try { body = await readBody(req, 12 * 1024 * 1024); }
    catch { json(res, 400, { ok: false, error: 'too-large', message: 'الملف كبير جداً.' }); return true; }
    const d = body && (body.dataset || body);
    if (!validDataset(d)) { json(res, 400, { ok: false, error: 'bad-dataset', message: 'بيانات الجدول غير صالحة.' }); return true; }
    if (!d.meta || typeof d.meta !== 'object') d.meta = {};
    if (!d.meta.generatedAt) d.meta.generatedAt = new Date().toISOString();
    d.meta.roomCount = d.rooms.length;
    d.meta.lessonCount = d.lessons.length;
    try {
      saveDataset(d);
      db.overrides = {};
      saveDb();
      log('dataset: updated via admin (' + d.rooms.length + ' rooms, ' + d.lessons.length + ' lessons)');
    } catch (e) {
      json(res, 500, { ok: false, error: 'save-failed', message: 'تعذّر حفظ الجدول على الخادم.' });
      return true;
    }
    json(res, 200, { ok: true, hash: datasetHash, updatedAt: datasetUpdatedAt, rooms: d.rooms.length, lessons: d.lessons.length });
    return true;
  }

  /* تسجيل الدخول */
  if (url === '/api/login' && req.method === 'POST') {
    if (loginBlocked(ip)) { json(res, 429, { ok: false, error: 'too-many-attempts', message: 'محاولات كثيرة — انتظر 15 دقيقة.' }); return true; }
    let body;
    try { body = await readBody(req, 8 * 1024); } catch { json(res, 400, { ok: false, error: 'bad-json' }); return true; }
    const role = body.role === 'admin' ? 'admin' : body.role === 'delegate' ? 'delegate' : '';
    const pw = str(body.password, 200);
    if (!role || !pw) { json(res, 400, { ok: false, error: 'missing' }); return true; }
    if (db.passwords[role] !== sha(pw)) {
      noteLoginFailure(ip);
      log('login: failed', role, ip);
      json(res, 401, { ok: false, error: 'invalid-password', message: 'كلمة المرور غير صحيحة.' });
      return true;
    }
    clearLoginHits(ip);
    const token = sign({ role, exp: Date.now() + TOKEN_TTL, iat: Date.now() });
    log('login: ok', role, ip);
    json(res, 200, { ok: true, role, token, expiresAt: Date.now() + TOKEN_TTL });
    return true;
  }

  /* الحجوزات */
  if (url === '/api/bookings' && req.method === 'GET') {
    json(res, 200, { ok: true, bookings: db.bookings, updatedAt: db.updatedAt, time: new Date().toISOString() });
    return true;
  }

  if (url === '/api/bookings' && req.method === 'POST') {
    const role = authRole(req);
    if (!role) { json(res, 401, { ok: false, error: 'unauthorized', message: 'انتهت الجلسة — أعد الدخول.' }); return true; }
    let body;
    try { body = await readBody(req, 32 * 1024); } catch { json(res, 400, { ok: false, error: 'bad-json' }); return true; }

    const roomId = str(body.roomId, 40);
    const day = str(body.day, 20);
    const slots = cleanSlots(body.slots);
    const title = str(body.title, 120);
    const by = str(body.by, 60);
    const dept = str(body.dept, 80);
    const phone = str(body.phone, 30);
    const attendees = str(body.attendees, 20);
    const note = str(body.note, 300);
    const clientId = str(body.clientId, 80);

    const data = effectiveData();
    const room = data.rooms.find(r => r.id === roomId);
    if (!room) { json(res, 400, { ok: false, error: 'bad-room', message: 'القاعة غير موجودة.' }); return true; }
    const days = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
    if (days.indexOf(day) === -1) { json(res, 400, { ok: false, error: 'bad-day', message: 'اليوم غير صحيح.' }); return true; }
    if (!slots.length) { json(res, 400, { ok: false, error: 'bad-slots', message: 'اختر المدة الزمنية.' }); return true; }
    if (!title) { json(res, 400, { ok: false, error: 'no-title', message: 'اكتب اسم النشاط.' }); return true; }
    if (!by) { json(res, 400, { ok: false, error: 'no-name', message: 'اكتب اسم المندوب.' }); return true; }

    /* منع التكرار: إعادة إرسال نفس الحجز (انقطاع شبكة) لا تُنشئ نسخة ثانية */
    if (clientId) {
      const dup = db.bookings.find(b => b.clientId === clientId);
      if (dup) { json(res, 200, { ok: true, booking: dup, duplicate: true, updatedAt: db.updatedAt }); return true; }
    }

    const from = Math.min.apply(null, slots), to = Math.max.apply(null, slots);
    const lessons = lessonsInRange(roomId, day, from, to);
    const books = bookingsInRange(roomId, day, from, to);
    if (lessons.length || books.length) {
      json(res, 409, {
        ok: false,
        error: 'conflict',
        message: 'القاعة مشغولة في هذه المدة.',
        lessons: lessons.map(l => ({ course: l.course, teacher: l.teacher, program: l.program, dept: l.dept, level: l.level, day: l.day, slots: l.slots })),
        bookings: books,
        roomName: room.name
      });
      log('booking: conflict', room.name, day, from + '-' + to, ip);
      return true;
    }

    const booking = {
      id: randomId('bk'),
      clientId,
      roomId,
      roomName: room.name,
      day,
      slots,
      title,
      by,
      dept,
      phone,
      attendees,
      note,
      status: 'confirmed',
      source: 'server',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    db.bookings.push(booking);
    addNotification('booking', booking);
    saveDb();
    log('booking: created', booking.id, room.name, day, from + '-' + to, by);
    json(res, 201, { ok: true, booking, updatedAt: db.updatedAt });
    return true;
  }

  const delMatch = url.match(/^\/api\/bookings\/([A-Za-z0-9_-]{1,80})$/);
  if (delMatch && req.method === 'DELETE') {
    const role = authRole(req);
    if (!role) { json(res, 401, { ok: false, error: 'unauthorized', message: 'انتهت الجلسة — أعد الدخول.' }); return true; }
    const id = delMatch[1];
    const idx = db.bookings.findIndex(b => b.id === id);
    if (idx === -1) { json(res, 200, { ok: true, removed: false }); return true; }
    const [removed] = db.bookings.splice(idx, 1);
    addNotification('cancel', removed);
    saveDb();
    log('booking: deleted', id, removed.roomName, removed.day, removed.by);
    json(res, 200, { ok: true, removed: true, id, updatedAt: db.updatedAt });
    return true;
  }

  /* تعديلات لوحة الإدارة (تظهر لكل المستخدمين) */
  if (url === '/api/overrides' && req.method === 'GET') {
    json(res, 200, { ok: true, overrides: db.overrides || {}, updatedAt: db.updatedAt });
    return true;
  }
  if (url === '/api/overrides' && req.method === 'PUT') {
    const role = authRole(req);
    if (role !== 'admin') { json(res, 403, { ok: false, error: 'forbidden', message: 'هذه العملية للمسؤول فقط.' }); return true; }
    let body;
    try { body = await readBody(req, 1024 * 1024); } catch { json(res, 400, { ok: false, error: 'too-large' }); return true; }
    const ov = body && typeof body.overrides === 'object' ? body.overrides : body;
    if (!ov || typeof ov !== 'object') { json(res, 400, { ok: false, error: 'bad-overrides' }); return true; }
    db.overrides = Object.assign({}, ov, { updatedAt: new Date().toISOString() });
    saveDb();
    log('overrides: updated by admin', ip);
    json(res, 200, { ok: true, updatedAt: db.updatedAt });
    return true;
  }

  /* تغيير كلمة المرور */
  if (url === '/api/password' && req.method === 'POST') {
    const role = authRole(req);
    if (role !== 'admin') { json(res, 403, { ok: false, error: 'forbidden', message: 'هذه العملية للمسؤول فقط.' }); return true; }
    let body;
    try { body = await readBody(req, 8 * 1024); } catch { json(res, 400, { ok: false, error: 'bad-json' }); return true; }
    const target = body.role === 'admin' ? 'admin' : body.role === 'delegate' ? 'delegate' : '';
    const pw = str(body.password, 200);
    if (!target || pw.length < 6) { json(res, 400, { ok: false, error: 'bad-password', message: 'كلمة المرور 6 أحرف على الأقل.' }); return true; }
    db.passwords[target] = sha(pw);
    saveDb();
    log('password: changed', target, ip);
    json(res, 200, { ok: true });
    return true;
  }

  /* إحصاءات للمسؤول */
  if (url === '/api/admin/summary' && req.method === 'GET') {
    if (authRole(req) !== 'admin') { json(res, 403, { ok: false, error: 'forbidden' }); return true; }
    json(res, 200, {
      ok: true,
      bookings: db.bookings.length,
      rooms: effectiveData().rooms.length,
      lessons: effectiveData().lessons.length,
      passwordsChanged: {
        delegate: db.passwords.delegate !== sha(DEFAULT_DELEGATE_PW),
        admin: db.passwords.admin !== sha(DEFAULT_ADMIN_PW)
      },
      updatedAt: db.updatedAt
    });
    return true;
  }

  return false;
}

/* ------------------------------ صفحة التحميل ------------------------------ */
function sizeKB(p) { try { return Math.round(fs.statSync(p).size / 1024); } catch { return 0; } }

function landing() {
  const apkKB = sizeKB(apkPath);
  const winKB = sizeKB(winPath);
  const bookings = db.bookings.length;
  const online = Math.round((Date.now() - startedAt) / 1000);
  const up = online > 3600 ? Math.round(online / 3600) + ' ساعة' : Math.max(1, Math.round(online / 60)) + ' دقيقة';
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#1f6f54">
<title>القاعات الذكية — كلية الهندسة</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", Tahoma, system-ui, sans-serif; background: #eef4ef; color: #16302a; }
  main { max-width: 640px; margin: 0 auto; padding: 26px 18px 46px; }
  .hero { text-align: center; margin-bottom: 20px; }
  .badge { display: inline-block; background: #e6f4ec; color: #1f6f54; font-weight: 800; font-size: .74rem; padding: 6px 12px; border-radius: 999px; }
  h1 { font-size: 1.7rem; margin: 12px 0 4px; }
  .sub { color: #4a615a; font-size: .9rem; margin: 0; }
  .live { display: inline-flex; align-items: center; gap: 7px; margin-top: 12px; background: #e6f4ec; border: 1px solid #c9e3d5; color: #175d44; font-size: .76rem; font-weight: 700; padding: 6px 12px; border-radius: 999px; }
  .live i { width: 8px; height: 8px; border-radius: 50%; background: #2d8668; box-shadow: 0 0 0 4px rgba(45,134,104,.15); }
  .card { background: #fff; border: 1px solid #d7e5db; border-radius: 22px; padding: 18px 18px 16px; box-shadow: 0 12px 30px rgba(25, 60, 45, .1); margin-top: 14px; }
  .row { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .ico { width: 48px; height: 48px; border-radius: 14px; display: grid; place-items: center; font-size: 1.5rem; background: #e6f4ec; flex: none; }
  .txt { flex: 1; min-width: 170px; }
  .txt b { display: block; font-size: 1.02rem; }
  .txt span { font-size: .8rem; color: #6b8378; }
  a.btn { display: inline-block; padding: 12px 20px; border-radius: 14px; text-decoration: none; color: #fff; font-weight: 800; font-size: .95rem; background: linear-gradient(135deg, #1f6f54, #2d8668); box-shadow: 0 10px 22px rgba(31, 111, 84, .28); white-space: nowrap; }
  a.btn.alt { background: #fff; color: #1f6f54; border: 1.5px solid #c9dfd1; box-shadow: none; }
  ol { padding-inline-start: 20px; line-height: 2; font-size: .86rem; color: #3d554d; margin: 10px 0 0; }
  .warn { background: #fff6e5; border: 1px solid #f3dcae; color: #7a5a1c; border-radius: 14px; padding: 12px 14px; font-size: .82rem; line-height: 1.9; margin-top: 14px; }
  .foot { text-align: center; font-size: .78rem; color: #7b9187; margin-top: 22px; line-height: 1.9; }
  .stat { display: flex; justify-content: center; gap: 18px; flex-wrap: wrap; margin-top: 10px; font-size: .76rem; color: #4a615a; }
  .stat b { color: #175d44; }
</style>
</head>
<body>
<main>
  <div class="hero">
    <span class="badge">كلية الهندسة — جامعة صنعاء · الإصدار ${appVersion()}</span>
    <h1>القاعات الذكية</h1>
    <p class="sub">إعداد وتطوير: المهندس أحمد الداعي</p>
    <div class="live"><i></i> الخادم يعمل · الحجوزات مشتركة بين كل الأجهزة</div>
  </div>

  <div class="card">
    <div class="row">
      <div class="ico">🤖</div>
      <div class="txt"><b>تطبيق أندرويد</b><span>APK — ${apkKB} كيلوبايت · يعمل بلا إنترنت</span></div>
      <a class="btn" href="/SanaaRooms.apk" download>تنزيل وتثبيت</a>
    </div>
    <ol>
      <li>اضغط «تنزيل وتثبيت» ثم انتظر انتهاء التنزيل.</li>
      <li>اضغط «فتح» ← إن ظهر «تثبيت تطبيقات غير معروفة» اسمح.</li>
      <li>اضغط «تثبيت».</li>
    </ol>
  </div>

  <div class="card">
    <div class="row">
      <div class="ico">💻</div>
      <div class="txt"><b>تطبيق ويندوز</b><span>EXE — ${winKB} كيلوبايت · بدون تثبيت</span></div>
      <a class="btn" href="/SanaaRooms-Windows.exe" download>تنزيل</a>
    </div>
    <ol><li>ضغطة مزدوجة على الملف فقط — يفتح نافذة مستقلة.</li></ol>
  </div>

  <div class="card">
    <div class="row">
      <div class="ico">🌐</div>
      <div class="txt"><b>أي جهاز آخر</b><span>آيفون · آيباد · ماك · لينكس · أي متصفح</span></div>
      <a class="btn alt" href="/app/">افتح الآن</a>
    </div>
    <ol>
      <li>يفتح مباشرة في المتصفح بدون تنزيل.</li>
      <li>آيفون/آيباد: زر المشاركة ← «إضافة إلى الشاشة الرئيسية».</li>
      <li>ماك/لينكس: أيقونة التثبيت في شريط العنوان ← «تثبيت».</li>
      <li>أندرويد: Chrome ← ⋮ ← «تثبيت التطبيق».</li>
    </ol>
  </div>

  <div class="warn">إن ظهر تحذير من Play Protect («التطبيق غير آمن»): اضغط «مزيد من التفاصيل» ← «تثبيت على أي حال». التطبيق آمن، ولا يطلب أي أذونات حساسة؛ الإنترنت مستخدم فقط للحجوزات المشتركة.</div>

  <div class="card" style="text-align:center;padding:14px">
    <b style="display:block;margin-bottom:4px">تحديثات تلقائية</b>
    <span style="font-size:.82rem;color:#4a615a;line-height:1.9">
      تطبيق الهاتف والويندوز ينبّهك داخل التطبيق عند صدور إصدار جديد بضغطة «تحديث».
      أو أعد تنزيل الملفات من هذه الصفحة في أي وقت — بيانات الحجوزات محفوظة.
    </span>
  </div>

  <div class="foot">
    57 قاعة · 1014 محاضرة · الفصل الثاني 2026/2027<br>
    بوابة المندوبين بكلمة مرور · لوحة إدارة محمية · الإصدار ${appVersion()}
    <div class="stat">
      <span>حجوزات مسجّلة: <b>${bookings}</b></span>
      <span>مدة التشغيل: <b>${up}</b></span>
    </div>
  </div>
</main>
</body>
</html>`;
}

/* ------------------------------ الملفات ------------------------------ */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
};

function sendApp(req, res, sub) {
  let rel = decodeURIComponent(sub.replace(/^\/app\/?/, ''));
  if (!rel) rel = 'index.html';
  const file = path.normalize(path.join(appRoot, rel));
  if (!file.startsWith(appRoot) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('غير موجود');
    return;
  }
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Service-Worker-Allowed': '/app/',
  });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(file).pipe(res);
}

function sendFile(res, file, name, type) {
  if (!fs.existsSync(file)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('الملف غير موجود — أعد بناء التطبيق أولاً');
    return;
  }
  const stat = fs.statSync(file);
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Disposition': `attachment; filename="${name}"`,
    'Content-Length': stat.size,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  fs.createReadStream(file).pipe(res);
}

/* ------------------------------ التشغيل ------------------------------ */
loadDb();

const server = http.createServer(async (req, res) => {
  const url = (req.url || '/').split('?')[0];

  try {
    if (url.startsWith('/api/')) {
      const handled = await api(req, res, url);
      if (!handled) json(res, 404, { ok: false, error: 'not-found' });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
      return;
    }

    if (url === '/' || url === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(landing());
      return;
    }

    if (url === '/SanaaRooms.apk') {
      sendFile(res, apkPath, 'SanaaRooms.apk', 'application/vnd.android.package-archive');
      return;
    }

    if (url === '/SanaaRooms-Windows.exe') {
      sendFile(res, winPath, 'SanaaRooms-Windows.exe', 'application/octet-stream');
      return;
    }

    if (url === '/app') {
      res.writeHead(302, { Location: '/app/' });
      res.end();
      return;
    }

    if (url === '/app/' || url.startsWith('/app/')) {
      sendApp(req, res, url);
      return;
    }

    if (url === '/status') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({
        ok: true,
        bookings: db.bookings.length,
        uptime: Math.round((Date.now() - startedAt) / 1000),
        updatedAt: db.updatedAt
      }));
      return;
    }

    res.writeHead(302, { Location: '/' });
    res.end();
  } catch (e) {
    log('request error', url, e.message);
    if (!res.headersSent) json(res, 500, { ok: false, error: 'server-error' });
    else try { res.end(); } catch { }
  }
});

server.listen(port, '0.0.0.0', () => {
  log('server: http://localhost:' + port + '  (API: /api/health)');
  setTimeout(publishHub, 1500);
  setInterval(publishHub, 5 * 60 * 1000).unref();
});

server.on('error', e => {
  log('server error', e.message);
  process.exit(1);
});

function shutdown(sig) {
  log('shutdown', sig);
  try { for (const c of Array.from(sseClients)) { try { c.end(); } catch (e) { } } } catch (e) { }
  try { saveDb(); } catch { }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2500).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', e => log('uncaught', e.stack || e.message));
process.on('unhandledRejection', e => log('unhandled', e && (e.stack || e.message)));
