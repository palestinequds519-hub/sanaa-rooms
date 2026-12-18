/* =====================================================================
   الإشعارات المشتركة — زر الجرس، لوحة الإشعارات، والمزامنة المباشرة
   كل حجز أو إلغاء يُسجَّل على الخادم ويصل لكل الأجهزة (SSE + مزامنة دورية).
   ===================================================================== */
'use strict';

const NOTIF_SEEN_KEY = 'sanaa.rooms.notif.seen.v1';
const NOTIF_POLL_MS = 8000;

const NT = {
  items: [],
  seen: (() => { const v = readJSON(NOTIF_SEEN_KEY, null); return v == null ? null : (Number(v) || 0); })(),
  panelSeen: 0,
  open: false,
  loading: false,
  ready: false,
  offline: false,
  live: false,
  lastMax: 0,
  lastSync: null,
  es: null,
  esBase: '',
  timer: null,
  listeners: false
};

/* ---------------------------- أدوات ---------------------------- */
function ntBase() {
  try {
    if (typeof serverBase === 'function') {
      const b = serverBase();
      if (b) return b;
    }
  } catch (e) { }
  if (location.protocol === 'http:' || location.protocol === 'https:') return location.origin;
  try { if (typeof srvMetaUrl === 'function') return srvMetaUrl(); } catch (e) { }
  return '';
}

function ntMaxSeq() {
  let m = 0;
  NT.items.forEach(n => { const s = Number(n && n.seq) || 0; if (s > m) m = s; });
  return m;
}
function ntUnread() {
  if (NT.seen == null) return 0;
  return NT.items.filter(n => (Number(n && n.seq) || 0) > (Number(NT.seen) || 0)).length;
}
function ntCount(n, one, two, few, many) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return n + ' ' + few;
  return n + ' ' + many;
}
function ntAgo(at) {
  const t = Date.parse(at);
  if (!t || isNaN(t)) return '';
  const m = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (m < 1) return 'الآن';
  if (m < 60) return 'قبل ' + ntCount(m, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة');
  const h = Math.floor(m / 60);
  if (h < 24) return 'قبل ' + ntCount(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
  const d = Math.floor(h / 24);
  if (d < 7) return 'قبل ' + ntCount(d, 'يوم', 'يومين', 'أيام', 'يوماً');
  return arabicDate(new Date(t));
}
function ntText(n) {
  if (!n) return '';
  const rng = spanTime(n.slots || []);
  return (n.type === 'cancel' ? 'أُلغي حجز ' : 'حجز جديد: ') +
    (n.roomName || 'قاعة') +
    (n.day ? ' — ' + n.day : '') +
    (rng ? ' · ' + rng : '');
}

/* ---------------------------- شارة غير المقروء ---------------------------- */
function ntUpdateBadge() {
  const badge = $('#notif-badge');
  const btn = $('#notif-btn');
  const n = ntUnread();
  if (badge) {
    if (n > 0) {
      badge.textContent = n > 99 ? '99+' : String(n);
      badge.hidden = false;
    } else {
      badge.textContent = '';
      badge.hidden = true;
    }
  }
  if (btn) {
    btn.classList.toggle('has-unread', n > 0);
    btn.classList.toggle('active', !!NT.open);
    btn.setAttribute('aria-label', n > 0 ? 'الإشعارات — ' + n + ' غير مقروءة' : 'الإشعارات');
    btn.setAttribute('aria-expanded', NT.open ? 'true' : 'false');
  }
  try {
    if (navigator.setAppBadge) {
      if (n > 0) { const p = navigator.setAppBadge(n); if (p && p.catch) p.catch(() => { }); }
      else if (navigator.clearAppBadge) { const p = navigator.clearAppBadge(); if (p && p.catch) p.catch(() => { }); }
    }
  } catch (e) { }
}

/* ---------------------------- إشعارات النظام (اختياري) ---------------------------- */
function ntCanSystem() {
  return typeof Notification !== 'undefined' && /^https?:$/.test(location.protocol) && !!window.isSecureContext;
}
function ntSystemShow(n) {
  if (!ntCanSystem() || Notification.permission !== 'granted' || !n) return;
  try {
    const title = (n.type === 'cancel' ? 'إلغاء حجز — القاعات الذكية' : 'حجز جديد — القاعات الذكية');
    const body = ntText(n) + (n.title ? '\n' + n.title : '') + (n.by ? ' · بواسطة ' + n.by : '');
    const opts = { body, icon: 'assets/icon-192.png', badge: 'assets/icon-96.png', tag: n.id, dir: 'rtl', lang: 'ar' };
    const viaSw = navigator.serviceWorker && navigator.serviceWorker.ready;
    if (viaSw) {
      navigator.serviceWorker.ready
        .then(reg => { try { reg.showNotification(title, opts); } catch (e) { } })
        .catch(() => { try { new Notification(title, opts); } catch (e) { } });
    } else {
      new Notification(title, opts);
    }
  } catch (e) { }
}

/* ---------------------------- الإعلان عن الجديد ---------------------------- */
function ntAnnounce(list) {
  if (!list || !list.length) return;
  const sorted = list.slice().sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
  const newest = sorted[sorted.length - 1];
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    sorted.forEach(n => ntSystemShow(n));
    return;
  }
  if (NT.open) return; // ظاهر مباشرة في اللوحة
  if (sorted.length === 1) toast('🔔 ' + ntText(newest));
  else toast('🔔 ' + sorted.length + ' إشعارات جديدة');
  const badge = $('#notif-badge');
  if (badge && !badge.hidden) {
    badge.classList.remove('pulse');
    void badge.offsetWidth;
    badge.classList.add('pulse');
  }
}
function ntMarkSeen() {
  const m = ntMaxSeq();
  if (NT.seen == null || m > (Number(NT.seen) || 0)) {
    NT.seen = m;
    writeJSON(NOTIF_SEEN_KEY, NT.seen);
  }
  ntUpdateBadge();
}

/* ---------------------------- اللوحة ---------------------------- */
function ntRenderPanel() {
  const root = $('#notif-root');
  if (!root) return;
  if (!NT.open) { root.innerHTML = ''; return; }
  const seenMark = NT.open ? NT.panelSeen : NT.seen;
  const unread = ntUnread();
  const list = NT.items.length ? NT.items.map(n => {
    const isUnread = (Number(n && n.seq) || 0) > (Number(seenMark) || 0);
    const cancel = n.type === 'cancel';
    const rng = spanTime(n.slots || []);
    const detail = [(n.day || ''), rng].filter(Boolean).join(' · ');
    const line2 = [];
    if (n.title) line2.push(esc(n.title));
    if (n.by) line2.push('بواسطة ' + esc(n.by));
    return '<div class="notif-item' + (isUnread ? ' unread' : '') + (cancel ? ' cancel' : '') + '">' +
      '<div class="notif-ic">' + icon(cancel ? 'x' : 'calendar') + '</div>' +
      '<div class="notif-main">' +
        '<div class="notif-title">' + (cancel ? 'إلغاء حجز' : 'حجز جديد') + (n.roomName ? ' — ' + esc(n.roomName) : '') + '</div>' +
        (detail ? '<div class="notif-text"><b>' + esc(detail) + '</b></div>' : '') +
        (line2.length ? '<div class="notif-text">' + line2.join(' · ') + '</div>' : '') +
        '<div class="notif-meta">' + esc(ntAgo(n.at)) + '</div>' +
      '</div>' +
    '</div>';
  }).join('') : '<div class="notif-empty"><div class="notif-ic">' + icon('bell') + '</div>' +
      '<b>لا توجد إشعارات بعد</b><span>عند حجز أي قاعة ستظهر هنا فوراً على جميع الأجهزة.</span></div>';
  const showEnable = ntCanSystem() && Notification.permission !== 'granted';
  const lastTxt = NT.lastSync
    ? pad(NT.lastSync.getHours()) + ':' + pad(NT.lastSync.getMinutes()) + ':' + pad(NT.lastSync.getSeconds())
    : '—';
  root.innerHTML =
    '<div class="notif-backdrop" data-act="close-notifs"></div>' +
    '<aside class="notif-panel" role="dialog" aria-label="الإشعارات">' +
      '<div class="notif-head">' +
        '<div><h2>الإشعارات</h2>' +
          '<div class="notif-status' + (NT.offline ? ' off' : '') + '" id="notif-status"><i></i><span>' +
            (NT.offline ? 'تعذّر الاتصال — إعادة المحاولة تلقائياً' : (NT.live ? 'مزامنة مباشرة مع الخادم' : 'مزامنة تلقائية مع الخادم')) +
          '</span></div>' +
        '</div>' +
        '<button type="button" class="icon-btn sm" data-act="notif-refresh" aria-label="تحديث الإشعارات" title="تحديث">' + icon('refresh') + '</button>' +
        '<button type="button" class="icon-btn sm" data-act="close-notifs" aria-label="إغلاق">' + icon('x') + '</button>' +
      '</div>' +
      '<div class="notif-list" id="notif-list">' + list + '</div>' +
      '<div class="notif-foot">' +
        (unread > 0 ? '<button type="button" class="btn sm primary" data-act="notif-mark-read">' + icon('check') + ' تحديد الكل كمقروء</button>' : '') +
        (showEnable ? '<button type="button" class="btn sm ghost" data-act="notif-enable">' + icon('bell') + ' تفعيل إشعارات النظام</button>' : '') +
        '<span class="spacer"></span>' +
        '<span class="tiny muted">آخر تحديث: ' + lastTxt + '</span>' +
      '</div>' +
    '</aside>';
}

function ntUpdateStatus() {
  const el = $('#notif-status');
  if (!el) return;
  el.classList.toggle('off', !!NT.offline);
  const sp = el.querySelector('span');
  if (sp) {
    sp.textContent = NT.offline
      ? 'تعذّر الاتصال — إعادة المحاولة تلقائياً'
      : (NT.live ? 'مزامنة مباشرة مع الخادم' : 'مزامنة تلقائية مع الخادم');
  }
}

/* ---------------------------- فتح / إغلاق ---------------------------- */
function notifOpen() {
  if (NT.open) return;
  NT.open = true;
  NT.panelSeen = Number(NT.seen) || 0;
  ntMarkSeen();
  ntRenderPanel();
  ntUpdateBadge();
  notifPoll(false);
  ntConnectSSE();
}
function notifClose() {
  if (!NT.open) return;
  NT.open = false;
  NT.panelSeen = Number(NT.seen) || 0;
  const root = $('#notif-root');
  if (root) root.innerHTML = '';
  ntUpdateBadge();
}
function notifToggle() {
  if (NT.open) notifClose(); else notifOpen();
}
function notifMarkAllRead() {
  ntMarkSeen();
  NT.panelSeen = Number(NT.seen) || 0;
  ntRenderPanel();
  ntUpdateBadge();
}
async function notifEnableSystem() {
  if (!ntCanSystem()) { toast('هذا الجهاز لا يدعم إشعارات النظام', 'error'); return; }
  try {
    const p = await Notification.requestPermission();
    if (p === 'granted') {
      toast('تم تفعيل إشعارات النظام ✓');
      ntRenderPanel();
    } else {
      toast('لم يتم السماح بإشعارات النظام', 'error');
    }
  } catch (e) {
    toast('تعذّر تفعيل إشعارات النظام', 'error');
  }
}
function notifRefresh() {
  notifPoll(true);
}

/* ---------------------------- استقبال إشعار ---------------------------- */
function ntOnEvent(n) {
  if (!n || !n.id) return;
  if (NT.items.some(x => x.id === n.id)) return;
  if (NT.seen == null) NT.seen = Math.max(0, (Number(n.seq) || 1) - 1);
  NT.items.push(n);
  NT.items.sort((a, b) => (Number(b.seq) || 0) - (Number(a.seq) || 0));
  if (NT.items.length > 100) NT.items.length = 100;
  NT.lastMax = Math.max(NT.lastMax, Number(n.seq) || 0);
  NT.ready = true;
  NT.offline = false;
  NT.lastSync = new Date();
  if (NT.open) {
    ntMarkSeen();
    ntRenderPanel();
    ntUpdateBadge();
  } else {
    ntUpdateBadge();
    ntAnnounce([n]);
  }
}

/* ---------------------------- المزامنة ---------------------------- */
async function notifPoll(manual) {
  if (NT.loading) return;
  if (typeof serverConfigured === 'function' && !serverConfigured()) {
    NT.offline = true;
    ntUpdateStatus();
    if (manual) toast('لم يُضبط خادم المزامنة بعد', 'error');
    return;
  }
  NT.loading = true;
  try {
    let r;
    if (typeof srvFetch === 'function') {
      r = await srvFetch('/api/notifications', { method: 'GET' });
    } else {
      const res = await fetch((ntBase() || '') + '/api/notifications', { cache: 'no-store' });
      let data = {};
      try { data = await res.json(); } catch (e) { }
      r = { status: res.status, ok: res.ok, data };
    }
    if (!r || r.status !== 200 || !r.data || !r.data.ok) throw new Error('bad-response');
    const incoming = Array.isArray(r.data.notifications) ? r.data.notifications : [];
    const prevMax = NT.lastMax;
    const wasReady = NT.ready;
    const seenIds = {};
    NT.items.forEach(n => { seenIds[n.id] = true; });
    const fresh = [];
    incoming.forEach(n => {
      if (!n || !n.id || seenIds[n.id]) return;
      seenIds[n.id] = true;
      NT.items.push(n);
      if ((Number(n.seq) || 0) > prevMax) fresh.push(n);
    });
    NT.items.sort((a, b) => (Number(b.seq) || 0) - (Number(a.seq) || 0));
    if (NT.items.length > 100) NT.items.length = 100;
    NT.lastMax = Math.max(prevMax, ntMaxSeq());
    if (NT.seen == null) { NT.seen = NT.lastMax; writeJSON(NOTIF_SEEN_KEY, NT.seen); }
    NT.ready = true;
    NT.offline = false;
    NT.lastSync = new Date();
    if (NT.open) {
      ntMarkSeen();
      ntRenderPanel();
      ntUpdateBadge();
    } else {
      ntUpdateBadge();
    }
    if (wasReady && fresh.length) ntAnnounce(fresh);
    if (manual && !fresh.length) toast('الإشعارات محدّثة ✓');
    ntUpdateStatus();
  } catch (e) {
    NT.offline = true;
    ntUpdateStatus();
    if (manual) toast('تعذّر تحديث الإشعارات — تحقق من الاتصال', 'error');
  } finally {
    NT.loading = false;
  }
}

function ntConnectSSE() {
  if (!('EventSource' in window)) return;
  const base = ntBase();
  if (!base) return;
  if (NT.es && NT.esBase === base && NT.es.readyState !== 2) return;
  if (NT.es) { try { NT.es.close(); } catch (e) { } NT.es = null; }
  NT.esBase = base;
  try {
    const es = new EventSource(base + '/api/events');
    NT.es = es;
    es.onopen = () => { NT.live = true; NT.offline = false; ntUpdateStatus(); };
    es.onerror = () => { NT.live = false; ntUpdateStatus(); };
    es.addEventListener('hello', () => { NT.live = true; NT.offline = false; ntUpdateStatus(); });
    es.addEventListener('notification', ev => {
      try { ntOnEvent(JSON.parse(ev.data)); } catch (e) { }
    });
  } catch (e) { NT.live = false; }
}

/* ---------------------------- التشغيل ---------------------------- */
function initNotifications() {
  ntUpdateBadge();
  ntConnectSSE();
  setTimeout(() => { notifPoll(false); }, 700);
  if (NT.timer) clearInterval(NT.timer);
  NT.timer = setInterval(() => {
    if (document.visibilityState === 'visible') notifPoll(false);
  }, NOTIF_POLL_MS);
  if (!NT.listeners) {
    NT.listeners = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { ntConnectSSE(); notifPoll(false); }
    });
    window.addEventListener('online', () => { NT.offline = false; ntConnectSSE(); notifPoll(false); });
    window.addEventListener('offline', () => { NT.offline = true; NT.live = false; ntUpdateStatus(); });
  }
}
