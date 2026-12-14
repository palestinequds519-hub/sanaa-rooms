/* =====================================================================
   خادم التطبيق — مزامنة الحجوزات والتعديلات بين كل الأجهزة
   يعمل تلقائياً إن كان التطبيق مفتوحاً من الخادم، أو بعنوان محدد.
   وبدون خادم: يبقى كل شيء يعمل محلياً كما كان.
   ===================================================================== */
'use strict';

const SRV_TOKENS = { delegate: 'sanaa.server.token.delegate', admin: 'sanaa.server.token.admin' };
const SRV_QUEUE = 'sanaa.server.queue.v1';
const SRV_TIMEOUT = 9000;
const SRV_HUB = 'https://ntfy.sh/sanaa-rooms-hub-9d4k7m2x';
const SRV_HUB_KEY = 'sanaa.server.base.v2';

const SRV = {
  online: false,
  checked: false,
  lastError: '',
  lastSync: '',
  busy: false,
  timer: null,
  listeners: false
};
let srvLastResolve = 0;

/* ---------------------------- العنوان ---------------------------- */
function srvNormalize(v) {
  let s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  return s.replace(/\/+$/, '');
}
function srvSavedUrl() {
  return (State.settings && State.settings.serverUrl) || '';
}
function srvMetaUrl() {
  const m = document.querySelector('meta[name="sanaa-server"]');
  return m ? srvNormalize(m.content) : '';
}
function srvCachedBase() {
  try { return srvNormalize(readJSON(SRV_HUB_KEY, '') || ''); } catch (e) { return ''; }
}
function serverBase() {
  const saved = srvNormalize(srvSavedUrl());
  if (saved) return saved;
  if (location.protocol === 'http:' || location.protocol === 'https:') return ''; // نفس أصل الصفحة (الخادم يقدّم /api)
  return srvCachedBase() || srvMetaUrl();
}
function serverConfigured() {
  return !!serverBase() || location.protocol === 'http:' || location.protocol === 'https:';
}
function srvDisplayUrl() {
  const b = serverBase();
  if (b) return b;
  if (location.protocol === 'http:' || location.protocol === 'https:') return location.origin;
  return '';
}

/* ---------------------------- جلسة الخادم ----------------------------
   تُحفظ الجلسة محلياً على الجهاز مع فحص تاريخ الانتهاء، حتى يبقى المندوب
   متصلاً بعد إغلاق التطبيق أو إعادة تشغيل الجهاز دون إعادة كلمة المرور. */
function srvStores() {
  const out = [];
  try { if (window.localStorage) out.push(window.localStorage); } catch (e) { }
  try { if (window.sessionStorage) out.push(window.sessionStorage); } catch (e) { }
  return out;
}
function srvTokenValid(t) {
  try {
    const part = String(t).split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    const pad = part + '='.repeat((4 - part.length % 4) % 4);
    const p = JSON.parse(atob(pad));
    return !p.exp || Number(p.exp) > Date.now();
  } catch (e) { return false; }
}
function srvToken(role) {
  const key = SRV_TOKENS[role] || '';
  if (!key) return '';
  let t = '';
  for (const st of srvStores()) {
    try { t = st.getItem(key) || ''; } catch (e) { }
    if (t) break;
  }
  if (!t) return '';
  if (!srvTokenValid(t)) { srvSetToken(role, ''); return ''; }
  return t;
}
function srvSetToken(role, token) {
  const key = SRV_TOKENS[role] || '';
  if (!key) return;
  for (const st of srvStores()) {
    try { token ? st.setItem(key, token) : st.removeItem(key); } catch (e) { }
  }
}
function srvClearTokens() {
  srvSetToken('delegate', '');
  srvSetToken('admin', '');
}

/* كلمة مرور محفوظة في الذاكرة فقط (لا تُخزَّن على القرص) لإعادة الدخول تلقائياً
   إن كان الخادم متوقفاً لحظة تسجيل الدخول */
const SRV_MEM_PW = { delegate: '', admin: '' };
function srvRememberPw(role, pw) { SRV_MEM_PW[role] = pw || ''; }
async function srvEnsureToken(role) {
  if (srvToken(role)) return true;
  const pw = SRV_MEM_PW[role];
  if (!pw || !serverConfigured()) return false;
  const r = await serverLogin(role, pw);
  return !!r.ok;
}

/* ---------------------------- طلب API ---------------------------- */
async function srvFetch(path, opts) {
  try {
    return await srvFetchOnce(path, opts);
  } catch (e) {
    if (e && e.name === 'AbortError') throw e;
    srvLastResolve = 0; // اسمح بمحاولة استعادة العنوان فوراً
    await new Promise(r => setTimeout(r, 700));
    return await srvFetchOnce(path, opts);
  }
}
async function srvFetchOnce(path, opts) {
  const o = opts || {};
  const base = serverBase();
  if (!base && location.protocol === 'file:') throw new Error('no-server');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), SRV_TIMEOUT);
  const headers = { Accept: 'application/json' };
  if (o.body) headers['Content-Type'] = 'application/json';
  const role = o.role || '';
  if (role) {
    const t = srvToken(role);
    if (t) headers.Authorization = 'Bearer ' + t;
  }
  try {
    const res = await fetch(base + path, {
      method: o.method || 'GET',
      headers,
      body: o.body ? JSON.stringify(o.body) : undefined,
      signal: ctl.signal,
      cache: 'no-store',
      mode: 'cors'
    });
    let data = {};
    try { data = await res.json(); } catch (e) { }
    return { status: res.status, ok: res.ok, data };
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------------------- العنوان الثابت (Hub) ----------------------------
   إن تعذّر الوصول إلى العنوان المحفوظ (تغيّر نفق Cloudflare مثلاً) يُقرأ العنوان
   الجديد من قناة ثابتة، ثم يُحفظ محلياً — فتعود المزامنة دون أي تدخل. */
async function srvHealthAt(base) {
  if (!base && location.protocol === 'file:') return null;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch(base + '/api/health', { cache: 'no-store', signal: ctl.signal, mode: 'cors' });
    if (!r.ok) return null;
    const d = await r.json();
    return d && d.ok && d.app === 'sanaa-rooms' ? d : null;
  } catch (e) { return null; } finally { clearTimeout(t); }
}
async function srvHubLookup() {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(SRV_HUB + '/json?poll=1&since=48h', { cache: 'no-store', signal: ctl.signal });
    if (!r.ok) return '';
    const lines = (await r.text()).split('\n').filter(Boolean);
    const seen = {};
    let tries = 0;
    /* الأحدث أولاً، ونتحقق من كل عنوان قبل اعتماده — لا نثق برسالة واحدة فقط */
    for (let i = lines.length - 1; i >= 0 && tries < 4; i--) {
      let u = '';
      try {
        const ev = JSON.parse(lines[i]);
        u = srvNormalize(String(ev.message || '').split('|')[0]);
      } catch (e) { continue; }
      if (!/^https?:\/\//i.test(u) || seen[u]) continue;
      seen[u] = 1;
      tries++;
      if (await srvHealthAt(u)) return u;
    }
  } catch (e) { } finally { clearTimeout(t); }
  return '';
}
let srvResolving = null;
async function srvResolveBase() {
  if (srvResolving) return srvResolving;
  srvResolving = (async () => {
    const tried = {};
    const accept = (u) => {
      writeJSON(SRV_HUB_KEY, u);
      /* على نسخ سطح المكتب: ثبّت العنوان الجديد كإعداد حتى تستخدمه بقية الطلبات */
      if (location.protocol === 'file:' && State.settings && State.settings.serverUrl !== u) {
        State.settings.serverUrl = u;
        try { saveSettings(); } catch (e) { }
      }
      return u;
    };
    for (const u of [srvMetaUrl(), srvCachedBase()].filter(Boolean)) {
      if (tried[u]) continue;
      tried[u] = 1;
      if (await srvHealthAt(u)) return accept(u);
    }
    const hub = await srvHubLookup();
    if (hub && !tried[hub] && (await srvHealthAt(hub))) return accept(hub);
    return '';
  })();
  try { return await srvResolving; } finally { srvResolving = null; }
}

/* ---------------------------- التحديثات ---------------------------- */
function srvVerNum(v) {
  return String(v || '0').split('.').map(n => parseInt(n, 10) || 0)
    .reduce((a, b) => a * 1000 + b, 0);
}
function srvCheckUpdate(h) {
  if (!h || !h.appVersion) return;
  const cur = typeof APP_VERSION !== 'undefined' ? APP_VERSION : '0';
  if (srvVerNum(h.appVersion) <= srvVerNum(cur)) return;
  srvShowUpdate(h.appVersion);
}
async function srvApplyWebUpdate() {
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map(r => r.update().catch(() => { })));
  } catch (e) { }
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map(k => caches.delete(k)));
  } catch (e) { }
  location.reload();
}
function srvShowUpdate(newVer) {
  try { if (sessionStorage.getItem('srv.update.hide.' + newVer)) return; } catch (e) { }
  if (document.getElementById('srv-update')) return;
  const isWeb = location.protocol === 'http:' || location.protocol === 'https:';
  const wrap = document.createElement('div');
  wrap.id = 'srv-update';
  wrap.className = 'srv-update no-print';
  wrap.innerHTML =
    '<div class="srv-update-txt">' + icon('download') +
      '<div><b>يتوفر تحديث جديد</b><span>' +
        (isWeb ? 'نسخة أحدث (' + esc(newVer) + ') — اضغط تحديث لتحميلها الآن.'
               : 'نسخة أحدث (' + esc(newVer) + ') — اضغط تحديث لفتح صفحة التنزيل وتثبيتها.') +
      '</span></div></div>' +
    '<div class="srv-update-acts">' +
      '<button type="button" class="btn sm primary" id="srv-update-now">' + icon('refresh') + ' تحديث</button>' +
      '<button type="button" class="btn sm ghost" id="srv-update-later">لاحقاً</button>' +
    '</div>';
  document.body.appendChild(wrap);
  const later = document.getElementById('srv-update-later');
  if (later) later.addEventListener('click', () => {
    try { sessionStorage.setItem('srv.update.hide.' + newVer, '1'); } catch (e) { }
    wrap.remove();
  });
  const now = document.getElementById('srv-update-now');
  if (now) now.addEventListener('click', () => {
    if (isWeb) { srvApplyWebUpdate(); return; }
    const b = serverBase() || srvMetaUrl();
    if (!b) { toast('لا يوجد عنوان محدث — افتح صفحة التنزيل من الرابط المرسل', 'error'); return; }
    const url = b + '/?from=app&v=' + Date.now();
    try {
      if (window.SanaaApp && typeof window.SanaaApp.openExternal === 'function') {
        window.SanaaApp.openExternal(url);
        return;
      }
    } catch (e) { }
    location.href = url;
  });
}

/* ---------------------------- الحالة والواجهة ---------------------------- */
function srvChipHTML() {
  if (!serverConfigured()) return '<span class="badge neutral" data-srv-chip>محلي فقط</span>';
  if (!SRV.checked) return '<span class="badge neutral" data-srv-chip>فحص الخادم…</span>';
  if (SRV.online) return '<span class="badge" data-srv-chip>متصل — الحجوزات مشتركة</span>';
  return '<span class="badge review" data-srv-chip>غير متصل — حفظ محلي</span>';
}
function updateServerChip() {
  let cls = 'badge neutral';
  let text = 'محلي فقط';
  if (serverConfigured()) {
    if (!SRV.checked) { cls = 'badge neutral'; text = 'فحص الخادم…'; }
    else if (SRV.online) { cls = 'badge'; text = 'متصل — الحجوزات مشتركة'; }
    else { cls = 'badge review'; text = 'غير متصل — حفظ محلي'; }
  }
  $$('[data-srv-chip]').forEach(el => {
    el.className = cls;
    el.textContent = text;
    el.setAttribute('data-srv-chip', '');
  });
  $$('[data-srv-line]').forEach(el => { el.innerHTML = srvStatusLine(); });
}
function srvTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function srvStatusLine() {
  if (!serverConfigured()) {
    return 'لم يُضبط خادم — الحجوزات تُحفظ على هذا الجهاز فقط. أدخل عنوان الخادم لتفعيل المشاركة.';
  }
  if (SRV.online) {
    const q = srvQueue().length;
    return 'متصل بالخادم · ' + State.bookings.length + ' حجز مشترك · آخر مزامنة ' + srvTime(SRV.lastSync) +
      (q ? ' · <b>' + q + '</b> عملية بانتظار الإرسال' : '');
  }
  return 'تعذّر الوصول إلى الخادم' + (SRV.lastError ? ' (' + esc(SRV.lastError) + ')' : '') +
    '. الحجوزات الجديدة تُحفظ محلياً وتُرسل تلقائياً عند عودة الاتصال.';
}
function srvRefreshUI() {
  if (State.view && State.view.dlgOpen) return;
  const a = document.activeElement;
  const typing = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  if (!typing && !document.querySelector('.modal-backdrop')) render();
}

/* ---------------------------- الفحص والمزامنة ---------------------------- */
async function serverPing() {
  if (!serverConfigured()) { SRV.checked = true; SRV.online = false; updateServerChip(); return null; }
  let data = await srvHealthAt(serverBase());
  /* عند أي انقطاع (تغيّر النفق أو انقطاع الشبكة) نبحث عن العنوان الجديد
     عبر قناة الـHub — حتى لو كان هناك عنوان قديم محفوظ في الإعدادات. */
  if (!data && Date.now() - srvLastResolve > 15000) {
    srvLastResolve = Date.now();
    const found = await srvResolveBase();
    if (found) data = await srvHealthAt(found);
  }
  if (data) {
    SRV.online = true;
    SRV.checked = true;
    SRV.lastError = '';
    updateServerChip();
    srvCheckUpdate(data);
    return data;
  }
  SRV.online = false;
  SRV.checked = true;
  SRV.lastError = 'لا اتصال';
  updateServerChip();
  return null;
}

async function srvPullBookings(opts) {
  if (!serverConfigured()) return false;
  const o = opts || {};
  try {
    const r = await srvFetch('/api/bookings');
    if (r.status !== 200 || !r.data || !r.data.ok) throw new Error((r.data && r.data.error) || 'bad-response');
    const incoming = Array.isArray(r.data.bookings) ? r.data.bookings : [];
    const before = State.bookings.map(b => b.id + (b.pending ? '*' : '')).sort().join(',');
    const serverIds = {};
    incoming.forEach(b => { serverIds[b.id] = 1; });
    const pendingLocal = State.bookings.filter(b => b.pending && !serverIds[b.id]);
    /* قبل أول ترحيل: لا نمحو الحجوزات المحلية القديمة */
    const oldLocal = srvMigrated() ? [] : State.bookings.filter(b => !b.pending && b.source !== 'server' && !serverIds[b.id]);
    State.bookings = incoming.concat(oldLocal).concat(pendingLocal);
    saveBookings();
    SRV.online = true;
    SRV.checked = true;
    SRV.lastError = '';
    SRV.lastSync = new Date().toISOString();
    const after = State.bookings.map(b => b.id + (b.pending ? '*' : '')).sort().join(',');
    if (before !== after && !o.silent) srvRefreshUI();
    updateServerChip();
    return true;
  } catch (e) {
    SRV.online = false;
    SRV.checked = true;
    SRV.lastError = e && e.name === 'AbortError' ? 'انتهت المهلة' : 'لا اتصال';
    updateServerChip();
    return false;
  }
}

async function srvPullOverrides() {
  if (!serverConfigured()) return;
  try {
    const r = await srvFetch('/api/overrides');
    if (r.status !== 200 || !r.data || !r.data.ok) return;
    const remote = r.data.overrides || {};
    if (!remote || !remote.updatedAt) return;
    const local = readJSON(LS.overrides, null) || {};
    const rt = Date.parse(remote.updatedAt) || 0;
    const lt = Date.parse(local.updatedAt) || 0;
    if (rt > lt) {
      writeJSON(LS.overrides, remote);
      loadData();
      if (typeof isAdmin === 'function' && isAdmin()) { /* المسؤول يرى تعديلاته */ }
      srvRefreshUI();
    }
  } catch (e) { }
}

/* ---------------------------- الجدول المشترك ---------------------------- */
const SRV_DATASET_KEY = 'sanaa.server.dataset.v1';
function srvDatasetHash() {
  try { return readJSON(SRV_DATASET_KEY, '') || ''; } catch (e) { return ''; }
}
async function srvPullDataset(h) {
  if (!h || !h.datasetCustom || !h.datasetHash) return false;
  if (h.datasetHash === srvDatasetHash()) return false;
  if (State.admin && document.querySelector('.modal-backdrop')) return false;
  try {
    const r = await srvFetch('/api/dataset');
    if (!r.ok || !r.data || !r.data.dataset) return false;
    const d = r.data.dataset;
    if (!Array.isArray(d.rooms) || !Array.isArray(d.lessons)) return false;
    window.SANAA_DATA = d;
    writeJSON(LS.data, d);
    try { localStorage.removeItem(LS.overrides); } catch (e) { }
    loadData();
    writeJSON(SRV_DATASET_KEY, r.data.hash || h.datasetHash);
    srvRefreshUI();
    toast('تم تحديث جدول القاعات من الخادم');
    return true;
  } catch (e) { return false; }
}
async function serverPutDataset(d) {
  if (!serverConfigured()) return { ok: false, offline: true };
  if (!(await srvEnsureToken('admin'))) return { ok: false, auth: true };
  try {
    const r = await srvFetch('/api/dataset', { method: 'PUT', body: { dataset: d }, role: 'admin' });
    if (r.ok && r.data && r.data.ok) {
      writeJSON(SRV_DATASET_KEY, r.data.hash || '');
      SRV.lastSync = new Date().toISOString();
      return { ok: true, hash: r.data.hash };
    }
    if (r.status === 401) return { ok: false, auth: true };
    return { ok: false, status: r.status, message: (r.data && r.data.message) || '' };
  } catch (e) {
    return { ok: false, offline: true };
  }
}

/* ---------------------------- ترحيل الحجوزات المحلية (مرة واحدة) ---------------------------- */
const SRV_MIGRATED = 'sanaa.server.migrated.v1';
function srvMigrated() { return readJSON(SRV_MIGRATED, false) === true; }
async function srvMigrateLocal() {
  if (srvMigrated() || !srvToken('delegate')) return;
  const locals = State.bookings.filter(b => !b.pending && b.source !== 'server');
  let failed = false;
  for (const b of locals) {
    try {
      const r = await srvFetch('/api/bookings', { method: 'POST', body: b, role: 'delegate' });
      if (r.status === 201 && r.data && r.data.ok) {
        State.bookings = State.bookings.filter(x => x.id !== b.id);
        State.bookings.push(r.data.booking);
        saveBookings();
      } else if (r.status === 409) {
        State.bookings = State.bookings.filter(x => x.id !== b.id);
        saveBookings();
      } else if (r.status === 401) { failed = true; break; }
    } catch (e) { failed = true; break; }
  }
  if (!failed) writeJSON(SRV_MIGRATED, true);
}

/* ---------------------------- قائمة الانتظار ---------------------------- */
function srvQueue() {
  const q = readJSON(SRV_QUEUE, []);
  return Array.isArray(q) ? q : [];
}
function srvQueueSave(q) { writeJSON(SRV_QUEUE, Array.isArray(q) ? q : []); }
function srvQueuePush(item) {
  const q = srvQueue();
  q.push(Object.assign({ at: new Date().toISOString() }, item));
  srvQueueSave(q);
  updateServerChip();
}
function srvNewClientId() {
  return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function srvSaveLocalPending(p) {
  const local = Object.assign({}, p, {
    id: 'local' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    clientId: p.clientId || srvNewClientId(),
    createdAt: new Date().toISOString(),
    status: 'confirmed',
    source: 'local',
    pending: true
  });
  State.bookings.push(local);
  saveBookings();
  srvQueuePush({ op: 'create', booking: local });
  SRV.online = false;
  SRV.lastError = 'لا اتصال';
  updateServerChip();
  return local;
}

async function srvFlushQueue() {
  if (!serverConfigured()) return;
  if (!(await srvEnsureToken('delegate'))) return;
  const q = srvQueue();
  if (!q.length) return;
  const keep = [];
  let offline = false;
  for (const item of q) {
    if (offline) { keep.push(item); continue; }
    try {
      if (item.op === 'create' && item.booking) {
        const r = await srvFetch('/api/bookings', { method: 'POST', body: item.booking, role: 'delegate' });
        if (r.status === 401) { offline = true; keep.push(item); continue; }
        if ((r.status === 201 || r.status === 200) && r.data && r.data.ok && r.data.booking) {
          const srvB = r.data.booking;
          State.bookings = State.bookings.filter(b =>
            b.id !== item.booking.id &&
            b.id !== srvB.id &&
            (!b.clientId || b.clientId !== item.booking.clientId));
          State.bookings.push(srvB);
          saveBookings();
          SRV.lastSync = new Date().toISOString();
        } else if (r.status === 409) {
          State.bookings = State.bookings.filter(b =>
            b.id !== item.booking.id &&
            (!b.clientId || b.clientId !== item.booking.clientId));
          saveBookings();
          toast('تعارض: حجز محلي أُلغي لأن القاعة حُجزت من جهاز آخر', 'error');
        } else if (r.status >= 500 || r.status === 0) {
          keep.push(item);
        }
        /* 400 = بيانات غير صالحة: يُسقط العنصر */
      } else if (item.op === 'delete' && item.id) {
        const r = await srvFetch('/api/bookings/' + encodeURIComponent(item.id), { method: 'DELETE', role: 'delegate' });
        if (r.status === 401) { offline = true; keep.push(item); }
        else if (r.status >= 500) keep.push(item);
      }
    } catch (e) {
      offline = true;
      keep.push(item);
    }
  }
  srvQueueSave(keep);
  updateServerChip();
  if (!keep.length) srvRefreshUI();
}

/* ---------------------------- الحجز والإلغاء ---------------------------- */
async function serverCreateBooking(payload) {
  const p = Object.assign({}, payload);
  if (!p.clientId) p.clientId = srvNewClientId();
  if (!serverConfigured()) return { ok: false, offlineMode: true, payload: p };
  try {
    const r = await srvFetch('/api/bookings', { method: 'POST', body: p, role: 'delegate' });
    if ((r.status === 201 || r.status === 200) && r.data && r.data.ok && r.data.booking) {
      const srvB = r.data.booking;
      State.bookings = State.bookings.filter(b =>
        b.id !== srvB.id && (!b.clientId || b.clientId !== srvB.clientId));
      State.bookings.push(srvB);
      saveBookings();
      SRV.online = true;
      SRV.checked = true;
      SRV.lastError = '';
      SRV.lastSync = new Date().toISOString();
      updateServerChip();
      return { ok: true, booking: srvB };
    }
    if (r.status === 409) return { ok: false, conflict: true, data: r.data };
    if (r.status === 401) return { ok: false, auth: true, message: (r.data && r.data.message) || 'انتهت الجلسة' };
    if (r.status === 429) return { ok: false, message: (r.data && r.data.message) || 'محاولات كثيرة' };
    if (r.status >= 500) {
      const local = srvSaveLocalPending(p);
      return { ok: true, queued: true, booking: local };
    }
    return { ok: false, message: (r.data && r.data.message) || 'تعذّر تسجيل الحجز على الخادم' };
  } catch (e) {
    const local = srvSaveLocalPending(p);
    return { ok: true, queued: true, booking: local };
  }
}

function serverDeleteBooking(id) {
  if (!serverConfigured()) return;
  const b = State.bookings.find(x => x.id === id);
  if (b && b.pending) {
    srvQueueSave(srvQueue().filter(op => !(op.op === 'create' && op.booking && op.booking.id === id)));
    return;
  }
  srvFetch('/api/bookings/' + encodeURIComponent(id), { method: 'DELETE', role: 'delegate' })
    .then(r => {
      if (r.status === 401 || r.status >= 500) srvQueuePush({ op: 'delete', id });
    })
    .catch(() => srvQueuePush({ op: 'delete', id }));
}

/* ---------------------------- الدخول وكلمات المرور ---------------------------- */
async function serverLogin(role, password) {
  if (!serverConfigured()) return { ok: false, offlineMode: true };
  try {
    const r = await srvFetch('/api/login', { method: 'POST', body: { role, password } });
    if (r.status === 200 && r.data && r.data.ok) {
      srvSetToken(role, r.data.token);
      SRV.online = true;
      SRV.checked = true;
      SRV.lastSync = new Date().toISOString();
      updateServerChip();
      if (role === 'delegate') {
        srvMigrateLocal().then(() => srvPullBookings({ silent: true })).then(() => srvFlushQueue());
      }
      return { ok: true };
    }
    if (r.status === 401) return { ok: false, invalid: true, message: (r.data && r.data.message) || 'كلمة المرور غير صحيحة.' };
    if (r.status === 429) return { ok: false, invalid: true, message: (r.data && r.data.message) || 'محاولات كثيرة — انتظر قليلاً.' };
    return { ok: false, error: true, message: (r.data && r.data.message) || 'خطأ في الخادم' };
  } catch (e) {
    return { ok: false, network: true };
  }
}
async function serverChangePassword(role, password) {
  if (!serverConfigured()) return { ok: false, offlineMode: true };
  try {
    const r = await srvFetch('/api/password', { method: 'POST', body: { role, password }, role: 'admin' });
    if (r.ok && r.data && r.data.ok) return { ok: true };
    return { ok: false, status: r.status, message: (r.data && r.data.message) || '' };
  } catch (e) { return { ok: false, network: true }; }
}
async function serverPushOverrides(ov) {
  if (!serverConfigured()) return false;
  if (!(await srvEnsureToken('admin'))) return false;
  try {
    const r = await srvFetch('/api/overrides', { method: 'PUT', body: { overrides: ov }, role: 'admin' });
    if (r.ok) { SRV.lastSync = new Date().toISOString(); return true; }
  } catch (e) { }
  return false;
}

/* ---------------------------- الإقلاع والتحديث الدوري ---------------------------- */
async function initServer() {
  if (!serverConfigured()) { updateServerChip(); return; }
  const health = await serverPing();
  if (health) {
    await srvPullDataset(health);
    await srvMigrateLocal();
    await srvPullBookings({ silent: true });
    await srvPullOverrides();
    await srvFlushQueue();
  }
  srvStartAuto();
}

function srvStartAuto() {
  if (SRV.timer) return;
  SRV.timer = setInterval(async () => {
    if (document.visibilityState !== 'visible') return;
    if (SRV.busy) return;
    SRV.busy = true;
    try {
      const h = await serverPing();
      if (h) {
        await srvPullDataset(h);
        await srvPullBookings({ silent: false });
        await srvPullOverrides();
        await srvFlushQueue();
      }
    } finally { SRV.busy = false; }
  }, 15000);

  if (!SRV.listeners) {
    SRV.listeners = true;
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible') return;
      const h = await serverPing();
      if (h) { await srvPullDataset(h); await srvPullBookings({ silent: true }); await srvPullOverrides(); await srvFlushQueue(); }
    });
    window.addEventListener('online', async () => {
      srvLastResolve = 0;
      const h = await serverPing();
      if (h) { await srvPullDataset(h); await srvPullBookings({ silent: true }); await srvPullOverrides(); await srvFlushQueue(); }
    });
  }
}

/* ---------------------------- إجراءات الواجهة ---------------------------- */
async function serverSaveUrl() {
  const input = $('#srv-url');
  const raw = input ? input.value : '';
  State.settings.serverUrl = raw.trim();
  saveSettings();
  SRV.checked = false;
  toast('تم حفظ عنوان الخادم — جارٍ الفحص');
  const h = await serverPing();
  if (h) {
    await srvPullBookings({ silent: true });
    await srvPullOverrides();
    toast('الخادم متصل — الحجوزات مشتركة الآن');
  } else {
    toast('لم يتم الوصول للخادم — تحقق من تشغيله أو العنوان', 'error');
  }
  render();
}

async function serverTestConnection() {
  const input = $('#srv-url');
  const raw = input ? input.value : srvSavedUrl();
  let base = srvNormalize(raw);
  if (!base && (location.protocol === 'http:' || location.protocol === 'https:')) base = location.origin;
  if (!base) base = srvMetaUrl();
  if (!base) { toast('أدخل عنوان الخادم أولاً', 'error'); return; }
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), SRV_TIMEOUT);
    const r = await fetch(base + '/api/health', { cache: 'no-store', signal: ctl.signal });
    clearTimeout(t);
    const d = await r.json();
    if (r.ok && d.ok) {
      toast('تم الاتصال ✓ — ' + d.bookings + ' حجز مشترك · الإصدار ' + d.version);
    } else {
      toast('الخادم ردّ بخطأ: ' + (d.error || r.status), 'error');
    }
  } catch (e) {
    toast('لا يمكن الوصول إلى ' + base + ' — تأكد أن الخادم يعمل', 'error');
  }
}

async function serverSyncNow() {
  toast('جارٍ المزامنة…');
  const h = await serverPing();
  if (!h) { toast('الخادم غير متصل', 'error'); return; }
  const ok = await srvPullBookings({ silent: false });
  await srvFlushQueue();
  if (ok) { toast('تمت المزامنة — ' + State.bookings.length + ' حجز'); render(); }
  else toast('تعذّرت المزامنة', 'error');
}
