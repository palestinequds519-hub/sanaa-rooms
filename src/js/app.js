/* =====================================================================
   الهيكل، التنقل، الأحداث، والتشغيل
   ===================================================================== */
'use strict';

const ROUTES = {
  now: { title: 'القاعات الفارغة الآن', sub: 'حالة كل القاعات في هذه اللحظة', ic: 'doorOpen' },
  search: { title: 'ابحث عن قاعة', sub: 'ابحث بالاسم أو المبنى أو القسم', ic: 'search' },
  find: { title: 'البحث بوقت محدد', sub: 'اختر اليوم والمدة لمعرفة القاعات الفارغة', ic: 'clockFast' },
  date: { title: 'البحث بيوم وتاريخ', sub: 'حدّد التاريخ لمعرفة الجدول', ic: 'calendar' },
  rooms: { title: 'جميع القاعات', sub: 'قائمة كاملة بالمدرجات والقاعات والمعامل', ic: 'grid' },
  timetable: { title: 'جدول المحاضرات', sub: 'الجدول الأسبوعي الكامل', ic: 'book' },
  delegate: { title: 'المندوبون', sub: 'حجز القاعات والاستفسار عنها', ic: 'badge' },
  favorites: { title: 'المفضلة', sub: 'قاعاتك المتابعة', ic: 'star' },
  stats: { title: 'الإحصائيات', sub: 'نظرة عامة على استخدام القاعات', ic: 'chart' },
  settings: { title: 'الإعدادات', sub: 'المظهر والبيانات', ic: 'settings' },
  admin: { title: 'لوحة الإدارة', sub: 'تعديل القاعات والجداول', ic: 'shield', hidden: true }
};

const NAV_MAIN = [['now', 'القاعات الفارغة'], ['search', 'ابحث عن قاعة'], ['find', 'بحث بوقت'], ['date', 'بحث بتاريخ']];
const NAV_DATA = [['rooms', 'جميع القاعات'], ['timetable', 'جدول المحاضرات'], ['delegate', 'بوابة المندوبين'], ['favorites', 'المفضلة'], ['stats', 'الإحصائيات']];
const BOTTOM_NAV = [['now', 'الفارغة', 'doorOpen'], ['search', 'بحث', 'search'], ['timetable', 'الجدول', 'book'], ['delegate', 'المندوبون', 'badge'], ['settings', 'المزيد', 'menu']];

function currentRoute() {
  const h = (location.hash || '#/now').replace(/^#\/?/, '').split('?')[0];
  return ROUTES[h] ? h : 'now';
}
function go(route) {
  if (currentRoute() === route) { render(); }
  else location.hash = '#/' + route;
  closeDrawer();
}

/* ------------------------------ shell ------------------------------ */
function brandHTML() {
  return '<div class="brand"><div class="brand-mark">' + icon('logo') + '</div>' +
    '<div><div class="brand-name">القاعات الذكية</div><div class="brand-sub">كلية الهندسة · جامعة صنعاء</div></div></div>';
}
function navHTML(active, bottom) {
  const link = (r, label) => '<a class="nav-link ' + (active === r ? 'active' : '') + '" href="#/' + r + '" data-route="' + r + '">' +
    icon(ROUTES[r].ic) + '<span>' + label + '</span>' +
    (r === 'now' ? '<span class="nav-badge">' + freeRooms(activeDay(), activeSlot(), State.view).length + '</span>' : '') + '</a>';
  if (bottom) {
    return BOTTOM_NAV.map(([r, label, ic]) => '<a href="#/' + r + '" class="' + (active === r || (r === 'settings' && active === 'admin') ? 'active' : '') + '">' + icon(ic) + '<span>' + label + '</span></a>').join('');
  }
  return brandHTML() +
    '<div class="nav-section">الاستخدام السريع</div>' + NAV_MAIN.map(([r, l]) => link(r, l)).join('') +
    '<div class="nav-section">استكشف</div>' + NAV_DATA.map(([r, l]) => link(r, l)).join('') +
    '<div class="nav-section">النظام</div>' + link('settings', 'الإعدادات') +
    (State.admin ? link('admin', 'لوحة الإدارة') : '') +
    '<div class="sidebar-foot">' +
      '<div class="small"><span class="dot"></span><b>البيانات محدّثة</b></div>' +
      '<div class="tiny muted" style="margin-top:3px">' + esc(State.data.meta.semester || '') + '</div>' +
      '<div class="tiny muted">' + State.rooms.length + ' قاعة · ' + State.data.lessons.length + ' محاضرة</div>' +
      '<div class="sidebar-credit">إعداد: المهندس أحمد الداعي</div>' +
    '</div>';
}

function renderShell() {
  const active = currentRoute();
  const sb = $('#sidebar');
  if (sb) sb.innerHTML = navHTML(active, false);
  const bn = $('#bottomnav');
  if (bn) bn.innerHTML = navHTML(active, true);
}

function openDrawer() {
  const root = $('#drawer-root');
  if (!root) return;
  root.innerHTML = '<div class="drawer-backdrop" data-act="close-drawer"></div><div class="drawer" role="dialog" aria-label="القائمة">' + navHTML(currentRoute(), false) + '</div>';
}
function closeDrawer() {
  const root = $('#drawer-root');
  if (root) root.innerHTML = '';
}

/* ------------------------------ render ------------------------------ */
let lastRoute = null;
function render() {
  const route = currentRoute();
  const meta = ROUTES[route];
  const title = $('#page-title'), sub = $('#page-sub'), view = $('#view');
  if (title) title.textContent = meta.title;
  if (sub) sub.textContent = meta.sub;
  renderShell();
  if (!view) return;
  /* الحفاظ على مؤشر الكتابة أثناء البحث الفوري */
  const a = document.activeElement;
  const typing = a && a.dataset && ['filter-query', 'set-tt-query', 'admin-room-query', 'admin-lesson-query', 'dlg-query', 'dlg-room-q'].indexOf(a.dataset.act) !== -1
    ? { act: a.dataset.act, start: a.selectionStart, end: a.selectionEnd } : null;
  let html = '';
  try {
    switch (route) {
      case 'now': html = viewNow(); break;
      case 'search': html = viewSearch(); break;
      case 'find': html = viewFind(); break;
      case 'date': html = viewDate(); break;
      case 'rooms': html = viewRooms(); break;
      case 'timetable': html = viewTimetable(); break;
      case 'delegate': html = viewDelegate(); break;
      case 'favorites': html = viewFavorites(); break;
      case 'stats': html = viewStats(); break;
      case 'settings': html = viewSettings(); break;
      case 'admin': html = viewAdmin(); break;
      default: html = viewNow();
    }
  } catch (err) {
    console.error(err);
    html = '<div class="empty">' + icon('alert') + '<h3>حدث خطأ في العرض</h3><p class="small">' + esc(err.message) + '</p></div>';
  }
  view.innerHTML = html;
  if (route === 'delegate' && State.view.dlgOpen) {
    const p = view.querySelector('.picker-panel');
    if (p && p.scrollIntoView) { try { p.scrollIntoView({ block: 'nearest' }); } catch (e) { } }
  }
  if (typing) {
    const el = view.querySelector('[data-act="' + typing.act + '"]');
    if (el) {
      el.focus({ preventScroll: true });
      try { el.setSelectionRange(typing.start, typing.end); } catch (e) { }
    }
  }
  if (lastRoute !== route) { window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' }); lastRoute = route; }
}

/* ------------------------------ theme ------------------------------ */
function applyTheme() {
  const mode = State.settings.theme || 'auto';
  let effective = mode;
  if (mode === 'auto') {
    effective = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', effective);
  const btn = $('#theme-btn');
  if (btn) btn.innerHTML = icon(effective === 'dark' ? 'sun' : 'moon');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', effective === 'dark' ? '#0e1512' : '#1f6f54');
}

/* ------------------------------ clock ------------------------------ */
function tickClock() {
  const el = $('#live-clock');
  if (!el) return;
  const now = new Date();
  const info = slotOf(now);
  const t = pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
  const s = SLOTS.find(x => x.n === info.slot);
  el.innerHTML = t + '<span>' + esc(dayNameOf(now)) + ' · ' + (info.before ? 'قبل الدوام' : info.after ? 'بعد الدوام' : (s ? s.start + '–' + s.end : '')) + '</span>';
}

/* ------------------------------ events ------------------------------ */
const ACTIONS = {
  nav(id, el) { go(el.dataset.route); },
  'open-drawer'() { openDrawer(); },
  'close-drawer'() { closeDrawer(); },
  'toggle-theme'() {
    const current = document.documentElement.getAttribute('data-theme');
    State.settings.theme = current === 'dark' ? 'light' : 'dark';
    saveSettings(); applyTheme();
  },
  'set-theme'(id, el) { State.settings.theme = el.dataset.themeOpt; saveSettings(); applyTheme(); render(); },
  'go-now'() { State.view.day = null; State.view.slot = null; render(); },
  'set-day'(id, el) { State.view.day = el.dataset.day; State.view.slot = null; render(); },
  'set-slot'(id, el) { State.view.slot = Number(el.dataset.slot); if (!State.view.day) State.view.day = dayNameOf(new Date()); render(); },
  'set-type'(id, el) { State.view.type = el.dataset.type; render(); },
  'set-building'(id, el) { State.view.building = el.value; render(); },
  'set-dept'(id, el) { State.view.dept = el.value; render(); },
  'toggle-busy'() { const s = $('#busy-section'); if (s) { s.classList.toggle('hidden'); if (!s.classList.contains('hidden')) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
  room(id) {
    if (currentRoute() === 'delegate') {
      openRoomModal(id, State.view.delegateDay || dayNameOf(new Date()), State.view.delegateSlot || 1);
    } else {
      openRoomModal(id, activeDay(), activeSlot());
    }
  },
  lesson(id) { openLessonModal(id); },
  'cell-more'(id, el) { openCellModal(el.dataset.day, Number(el.dataset.slot)); },
  'tt-room'(id, el) { State.view.timetableRoom = el.dataset.id; State.view.timetableDept = 'all'; render(); },
  'tt-dept'(id, el) { State.view.timetableDept = el.dataset.dept; State.view.timetableRoom = ''; render(); },
  'tt-clear'() { State.view.timetableRoom = ''; State.view.timetableDept = 'all'; State.view.timetableLevel = 'all'; State.view.timetableQuery = ''; render(); },
  fav(id, el) {
    toggleFav(id);
    if (el) el.classList.toggle('on');
    renderShell();
    if (currentRoute() === 'favorites') render();
    else {
      // update star state in-place where possible
      $$('[data-act="fav"][data-id="' + id + '"]').forEach(b => b.classList.toggle('on', isFav(id)));
    }
  },
  'fav-close'(id) { toggleFav(id); closeModal(); render(); toast(isFav(id) ? 'أُضيفت إلى المفضلة' : 'أُزيلت من المفضلة'); },
  'close-modal'() { closeModal(); },
  'modal-backdrop'(id, el) { if (el === el.parentElement) { } },
  'set-find-day'(id, el) { State.view.findDay = el.value; render(); },
  'set-find-slot'(id, el) { State.view.findSlot = Number(el.value); render(); },
  'set-date'(id, el) { State.view.dateISO = el.value; render(); },
  'set-date-slot'(id, el) { State.view.dateSlot = Number(el.value); render(); },
  'set-tt-room'(id, el) { State.view.timetableRoom = el.value; render(); },
  'set-tt-dept'(id, el) { State.view.timetableDept = el.value; render(); },
  'set-tt-level'(id, el) { State.view.timetableLevel = el.value; render(); },
  'set-tt-query'(id, el) { State.view.timetableQuery = el.value; debouncedRender(); },
  'filter-query'(id, el) { State.view.query = el.value; debouncedRender(); },
  'clear-query'() {
    State.view.query = '';
    render();
    const i = document.querySelector('[data-act="filter-query"]');
    if (i) i.focus();
  },
  'search-enter'() {
    const first = document.querySelector('#view .room-card');
    if (first) first.click();
  },
  'export-data'() { downloadJSON('sanaa-rooms-' + new Date().toISOString().slice(0, 10) + '.json', exportDataset()); toast('تم تصدير نسخة من البيانات'); },
  'import-data'() { if (!requireAdmin()) return; pickJSONFile(importFile); },
  'reset-overrides'() {
    confirmModal('إلغاء التعديلات المحلية', 'سيتم حذف كل تعديلات لوحة الإدارة والرجوع إلى البيانات الأصلية المستخرجة من الجدول.', 'do-reset-overrides', '', true);
  },
  'do-reset-overrides'() {
    localStorage.removeItem(LS.overrides);
    loadData(); closeModal(); render(); toast('تم الرجوع إلى البيانات الأصلية');
  },
  'admin-login'() { openAdminLogin(); },
  'admin-do-login'() { doAdminLogin(); },
  'admin-logout'() { adminLogout(); },
  'admin-tab'(id, el) { State.view.adminTab = el.dataset.tab; render(); },
  'admin-room-query'(id, el) { State.view.adminQuery = el.value; debouncedRender(); },
  'admin-lesson-query'(id, el) { State.view.adminLq = el.value; debouncedRender(); },
  'admin-add-room'() { openRoomEditor(null); },
  'admin-edit-room'(id) { openRoomEditor(id); },
  'admin-save-room'(id) { doSaveRoom(id); },
  'admin-del-room'(id) { if (!requireAdmin()) return; const r = State.roomById[id]; confirmModal('حذف القاعة', 'سيتم حذف «' + (r ? r.name : '') + '» وكل محاضراتها من هذا الجهاز. يمكنك التراجع بإلغاء التعديلات.', 'do-del-room', id, true); },
  'do-del-room'(id) { deleteRoom(id); closeModal(); render(); toast('تم حذف القاعة'); },
  'admin-add-lesson'() { openLessonEditor(null); },
  'admin-edit-lesson'(id) { openLessonEditor(id); },
  'admin-save-lesson'(id) { doSaveLesson(id); },
  'admin-del-lesson'(id) { confirmModal('حذف المحاضرة', 'سيتم حذف هذه المحاضرة من الجدول المحلي.', 'do-del-lesson', id, true); },
  'do-del-lesson'(id) { deleteLesson(id); closeModal(); render(); toast('تم حذف المحاضرة'); },
  'admin-export'() { if (!requireAdmin()) return; downloadJSON('sanaa-rooms-full.json', exportDataset()); toast('تم تصدير البيانات الكاملة'); },
  'admin-copy'() { if (!requireAdmin()) return; copyText(exportDataset()); },
  'admin-import'() { if (!requireAdmin()) return; openImportModal(); },
  'imp-pick'() { const f = document.getElementById('imp-file'); if (f) f.click(); },
  'imp-parse'() { impParsePaste(); },
  'imp-confirm'() { impApply(); },
  'imp-close'() { closeModal(); },
  'imp-template'() { impTemplate(); },
  'admin-change-pw'() { changePassword(); },

  /* ---------- خادم التطبيق ---------- */
  'server-save'() { serverSaveUrl(); },
  'server-test'() { serverTestConnection(); },
  'server-sync'() { serverSyncNow(); },

  /* ---------- الإشعارات ---------- */
  'notif-toggle'() { if (typeof notifToggle === 'function') notifToggle(); },
  'close-notifs'() { if (typeof notifClose === 'function') notifClose(); },
  'notif-refresh'() { if (typeof notifRefresh === 'function') notifRefresh(); },
  'notif-mark-read'() { if (typeof notifMarkAllRead === 'function') notifMarkAllRead(); },
  'notif-enable'() { if (typeof notifEnableSystem === 'function') notifEnableSystem(); },

  /* ---------- بوابة المندوبين ---------- */
  'delegate-login'() { doDelegateLogin(); },
  'delegate-logout'() { delegateLogout(); },
  'delegate-tab'(id, el) { State.view.delegateTab = el.dataset.tab; render(); },
  'dlg-day'(id, el) { syncDlgForm(); State.view.delegateDay = el.dataset.day; State.view.dlgOpen = ''; render(); },
  'dlg-from'(id, el) { syncDlgForm(); State.view.delegateFrom = +el.value || 1; if (State.view.delegateTo < State.view.delegateFrom) State.view.delegateTo = State.view.delegateFrom; render(); },
  'dlg-to'(id, el) { syncDlgForm(); State.view.delegateTo = +el.value || 1; if (State.view.delegateFrom > State.view.delegateTo) State.view.delegateFrom = State.view.delegateTo; render(); },
  'dlg-room'(id, el) { syncDlgForm(); State.view.delegateRoom = el.value; render(); },
  'dlg-open'(id, el) {
    const f = el.dataset.field || '';
    State.view.dlgOpen = State.view.dlgOpen === f ? '' : f;
    if (f === 'room') State.view.dlgRoomQ = '';
    render();
  },
  'dlg-close-open'() { State.view.dlgOpen = ''; render(); },
  'dlg-pick-from'(id, el) {
    const v = +el.dataset.v || 1;
    State.view.delegateFrom = v;
    if (State.view.delegateTo < v) State.view.delegateTo = v;
    State.view.dlgOpen = '';
    render();
  },
  'dlg-pick-to'(id, el) {
    const v = +el.dataset.v || 1;
    State.view.delegateTo = v;
    if (State.view.delegateFrom > v) State.view.delegateFrom = v;
    State.view.dlgOpen = '';
    render();
  },
  'dlg-pick-room'(id) {
    State.view.delegateRoom = id;
    State.view.dlgOpen = '';
    render();
  },
  'dlg-room-q'(id, el) { State.view.dlgRoomQ = el.value; debouncedRender(); },
  'dlg-quick-book'(id, el) { delegateBookHere(el.dataset.id, el.dataset.day, +el.dataset.slot); },
  'dlg-book-here'(id) {
    const p = String(id || '').split('|');
    if (p.length === 3) delegateBookHere(p[0], p[1], +p[2]);
  },
  'dlg-now'() {
    const now = new Date();
    const sl = slotOf(now);
    State.view.delegateDay = dayNameOf(now);
    State.view.delegateSlot = sl.before ? 1 : sl.after ? SLOTS.length : sl.slot;
    render();
  },
  'dlg-slot'(id, el) { State.view.delegateSlot = +el.dataset.slot || 1; render(); },
  'dlg-query'(id, el) { State.view.delegateQuery = el.value; debouncedRender(); },
  'dlg-clear'() { State.view.delegateQuery = ''; render(); const i = document.querySelector('[data-act="dlg-query"]'); if (i) i.focus(); },
  'dlg-building'(id, el) { State.view.delegateBuilding = el.value; render(); },
  'delegate-book'() { createDelegateBooking(); },
  'delegate-cancel'(id) { confirmModal('إلغاء الحجز', 'هل تريد إلغاء هذا الحجز؟ سيظهر الوقت كفارغ في التطبيق.', 'delegate-do-cancel', id, true); },
  'delegate-do-cancel'(id) { deleteBooking(id); closeModal(); toast('تم إلغاء الحجز'); render(); },
  'delegate-pw'() { changeDelegatePw(); },
  'delegate-save-pw'() { saveDelegatePw(); }
};

let renderTimer = null;
function debouncedRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(render, 90);
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  /* القوائم المنسدلة: لا تُغلق عند أول ضغطة — ننتظر اختيار المستخدم */
  if (el.tagName === 'SELECT' || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return;
  const act = el.dataset.act;
  if (act === 'modal-backdrop') { if (e.target === el) closeModal(); return; }
  if (act === 'admin-file') return;
  const fn = ACTIONS[act];
  if (!fn) return;
  e.preventDefault();
  e.stopPropagation();
  fn(el.dataset.id || '', el);
});

document.addEventListener('change', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (['set-building', 'set-dept', 'set-find-day', 'set-find-slot', 'set-date', 'set-date-slot', 'set-tt-room', 'set-tt-dept', 'set-tt-level', 'dlg-from', 'dlg-to', 'dlg-room', 'dlg-building', 'admin-file', 'imp-file'].indexOf(act) === -1) return;
  if (act === 'admin-file') { if (el.files && el.files[0]) importFile(el.files[0]); el.value = ''; return; }
  if (act === 'imp-file') { if (el.files && el.files[0]) impLoadFile(el.files[0]); el.value = ''; return; }
  const fn = ACTIONS[act];
  if (fn) { e.preventDefault(); fn(el.dataset.id || '', el); }
});

document.addEventListener('input', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (['filter-query', 'set-tt-query', 'admin-room-query', 'admin-lesson-query', 'dlg-query', 'dlg-room-q'].indexOf(act) === -1) return;
  const fn = ACTIONS[act];
  if (fn) fn(el.dataset.id || '', el);
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (typeof NT !== 'undefined' && NT.open && typeof notifClose === 'function') { notifClose(); return; } closeModal(); closeDrawer(); }
  if (e.key === 'Enter' && e.target.id === 'admin-pw') { e.preventDefault(); doAdminLogin(); }
  if (e.key === 'Enter' && e.target.id === 'delegate-pw') { e.preventDefault(); doDelegateLogin(); }
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.act === 'filter-query') {
    e.preventDefault();
    const first = document.querySelector('#view .room-card');
    if (first) first.click();
    return;
  }
  const inField = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT');
  if (!inField && (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))) {
    e.preventDefault();
    go('search');
    setTimeout(() => { const i = document.querySelector('[data-act="filter-query"]'); if (i) i.focus(); }, 30);
  }
  if (e.key === 'Enter' && e.target.getAttribute && e.target.getAttribute('role') === 'button' && e.target.dataset.act === 'room') {
    e.preventDefault();
    if (currentRoute() === 'delegate') openRoomModal(e.target.dataset.id, State.view.delegateDay || dayNameOf(new Date()), State.view.delegateSlot || 1);
    else openRoomModal(e.target.dataset.id, activeDay(), activeSlot());
  }
});

window.addEventListener('hashchange', () => { closeDrawer(); closeModal(); render(); });
window.addEventListener('online', () => {
  const b = $('#offline-bar'); if (b) b.hidden = true;
  if (typeof serverPing === 'function') serverPing().then(h => { if (h) { srvPullBookings({ silent: true }); srvFlushQueue(); } });
});
window.addEventListener('offline', () => { const b = $('#offline-bar'); if (b) b.hidden = false; });

if (window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  if (mq.addEventListener) mq.addEventListener('change', () => { if (State.settings.theme === 'auto') applyTheme(); });
}

/* ------------------------------ init ------------------------------ */
function pickJSONFile(cb) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'application/json,.json';
  inp.style.display = 'none';
  inp.addEventListener('change', () => { if (inp.files && inp.files[0]) cb(inp.files[0]); inp.remove(); });
  document.body.appendChild(inp);
  inp.click();
}

function init() {
  bootData();
  try { if (sessionStorage.getItem('sanaa.admin.session') === '1') State.admin = true; } catch (e) { }
  try { if (sessionStorage.getItem(DLG_SESSION) === '1') State.delegate = true; } catch (e) { }
  applyTheme();
  render();
  tickClock();
  setInterval(tickClock, 1000);
  setInterval(() => { if (currentRoute() === 'now' && isLive()) render(); }, 60000);
  if (!navigator.onLine) { const b = $('#offline-bar'); if (b) b.hidden = false; }
  if (typeof initServer === 'function') initServer();
  if (typeof initNotifications === 'function') initNotifications();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
