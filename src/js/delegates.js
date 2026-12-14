/* =====================================================================
   المندوبون — بوابة محمية بكلمة مرور: حجز القاعات والاستفسار عنها
   ===================================================================== */
'use strict';

const DEFAULT_DELEGATE_PW = 'mandoob2026';
const DLG_SESSION = 'sanaa.delegate.session';

/* ---------------------------- الإعداد والجلسة ---------------------------- */
function delegateCfg() {
  return readJSON(LS.delegate, null) || { hash: null };
}
function delegateIsDefault() { return !delegateCfg().hash; }
function delegateLoggedIn() { return State.delegate === true; }
async function doDelegateLogin() {
  const el = $('#delegate-pw');
  const pw = ((el && el.value) || '').trim();
  const msg = $('#delegate-login-msg');
  if (!pw) { if (msg) msg.textContent = 'أدخل كلمة المرور أولاً.'; return; }
  let ok = false;
  if (typeof serverConfigured === 'function' && serverConfigured()) {
    const res = await serverLogin('delegate', pw);
    if (res.ok) ok = true;
    else if (res.invalid) {
      if (msg) msg.textContent = res.message || 'كلمة المرور غير صحيحة. اطلبها من المهندس أحمد الداعي.';
      if (el) { el.value = ''; el.focus(); }
      return;
    } else if (!res.network && !res.offlineMode) {
      if (msg) msg.textContent = res.message || 'تعذّر الدخول عبر الخادم.';
      return;
    }
    if ((res.network || res.offlineMode) && typeof srvRememberPw === 'function') srvRememberPw('delegate', pw);
  }
  if (!ok) {
    const cfg = delegateCfg();
    const h = await hashPw(pw);
    ok = cfg.hash
      ? (h === cfg.hash || simpleHash(pw) === cfg.hash)
      : (pw === DEFAULT_DELEGATE_PW);
  }
  if (!ok) {
    if (msg) msg.textContent = 'كلمة المرور غير صحيحة. اطلبها من المهندس أحمد الداعي.';
    if (el) { el.value = ''; el.focus(); }
    return;
  }
  State.delegate = true;
  try { sessionStorage.setItem(DLG_SESSION, '1'); } catch (e) { }
  State.view.delegateTab = 'book';
  toast('مرحباً بك في بوابة المندوبين');
  render();
}
function changeDelegatePw() {
  if (!isAdmin()) { toast('تغيير كلمة المرور متاح لمنشئ التطبيق فقط', 'error'); return; }
  openModal({
    title: 'كلمة مرور المندوبين',
    sub: 'أعطِ هذه الكلمة للمندوبين فقط. يمكنك تغييرها في أي وقت.',
    body: '<div class="field"><label for="dlg-new-pw">كلمة المرور الجديدة</label>' +
      '<input type="password" id="dlg-new-pw" class="input" placeholder="6 أحرف على الأقل" autocomplete="new-password"></div>' +
      '<div class="field" style="margin-top:12px"><label for="dlg-new-pw2">تأكيد كلمة المرور</label>' +
      '<input type="password" id="dlg-new-pw2" class="input" placeholder="أعد كتابتها" autocomplete="new-password"></div>' +
      '<div id="dlg-pw-msg" class="small" style="color:var(--red);margin-top:8px;min-height:18px"></div>' +
      (delegateIsDefault() ? '<p class="form-note" style="margin-top:8px">الكلمة الحالية افتراضية: <span class="kbd">' + DEFAULT_DELEGATE_PW + '</span></p>' : ''),
    actions: [
      { label: 'إلغاء', act: 'close-modal', ghost: true },
      { label: 'حفظ', act: 'delegate-save-pw', primary: true, icon: 'key' }
    ]
  });
  setTimeout(() => { const e = $('#dlg-new-pw'); if (e) e.focus(); }, 60);
}
async function saveDelegatePw() {
  const a = ($('#dlg-new-pw') || {}).value || '';
  const b = ($('#dlg-new-pw2') || {}).value || '';
  const msg = $('#dlg-pw-msg');
  if (a.trim().length < 6) { if (msg) msg.textContent = 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.'; return; }
  if (a !== b) { if (msg) msg.textContent = 'الكلمتان غير متطابقتين.'; return; }
  const h = await hashPw(a.trim());
  writeJSON(LS.delegate, { hash: h, updatedAt: new Date().toISOString() });
  let extra = '';
  if (typeof serverConfigured === 'function' && serverConfigured()) {
    const r = await serverChangePassword('delegate', a.trim());
    if (r.ok) extra = ' — وطُبّقت على الخادم أيضاً';
    else if (r.network) extra = ' — الخادم غير متصل، طُبّقت محلياً فقط';
    else extra = ' — لم تُطبّق على الخادم (سجّل دخول المسؤول عبر الخادم ثم أعد المحاولة)';
  }
  closeModal();
  toast('تم تحديث كلمة مرور المندوبين' + extra);
  render();
}
function delegateLogout() {
  State.delegate = false;
  try { sessionStorage.removeItem(DLG_SESSION); } catch (e) { }
  if (typeof srvSetToken === 'function') srvSetToken('delegate', '');
  toast('تم الخروج من بوابة المندوبين');
  render();
}

/* ---------------------------- الحجوزات ---------------------------- */
function bookingsAt(roomId, day, slot) {
  return State.bookings.filter(b => b.roomId === roomId && b.day === day && b.slots.indexOf(slot) !== -1);
}
function bookingsInRange(roomId, day, from, to) {
  return State.bookings.filter(b => b.roomId === roomId && b.day === day && b.slots.some(n => n >= from && n <= to));
}
function lessonsInRange(roomId, day, from, to) {
  return lessonsIn(roomId, day).filter(l => l.slots.some(n => n >= from && n <= to));
}
function saveBookings() { writeJSON(LS.bookings, State.bookings); }
function bookingRangeText(b) {
  const a = SLOTS.find(s => s.n === Math.min.apply(null, b.slots));
  const z = SLOTS.find(s => s.n === Math.max.apply(null, b.slots));
  return a && z ? a.start + ' – ' + z.end : '';
}
function slotRange(from, to) {
  const out = [];
  for (let n = from; n <= to; n++) out.push(n);
  return out;
}
function sortedBookings() {
  const dayIdx = d => ALL_DAYS.indexOf(d);
  return State.bookings.slice().sort((a, b) =>
    dayIdx(a.day) - dayIdx(b.day) || Math.min.apply(null, a.slots) - Math.min.apply(null, b.slots)
  );
}
function formVal(id) { const e = document.getElementById(id); return e ? String(e.value || '').trim() : ''; }
function syncDlgForm() {
  const v = State.view;
  v.dlgTitle = formVal('dlg-title');
  v.dlgBy = formVal('dlg-by');
  v.dlgDept = formVal('dlg-dept');
  v.dlgPhone = formVal('dlg-phone');
  v.dlgAtt = formVal('dlg-att');
  v.dlgNote = formVal('dlg-note');
}
function clearDlgForm() {
  const v = State.view;
  v.dlgTitle = v.dlgBy = v.dlgDept = v.dlgPhone = v.dlgAtt = v.dlgNote = '';
}
function conflictDetailsHTML(room, day, from, to) {
  const lessons = lessonsInRange(room.id, day, from, to);
  const books = bookingsInRange(room.id, day, from, to);
  return '<div class="stack">' +
    '<div class="install-note warn-note">' + icon('alert') + '<div><b>' + esc(room.name) + ' مشغولة في ' + esc(day) + ' من ' +
      esc(SLOTS.find(s => s.n === from).start) + ' إلى ' + esc(SLOTS.find(s => s.n === to).end) + '</b></div></div>' +
    lessons.map(l => '<div class="panel" style="box-shadow:none"><div class="course" style="font-weight:800">' + esc(l.course) + '</div>' +
      '<div class="small muted" style="margin-top:4px">' + esc(l.teacher || 'المحاضر غير محدد') + ' · ' + esc(l.program || '') + '</div>' +
      '<div class="pill-row" style="margin-top:8px"><span class="badge info">' + esc(l.day) + ' · ' + spanTime(l.slots) + '</span>' +
      (l.dept ? '<span class="badge neutral">' + esc(l.dept) + '</span>' : '') +
      (l.level ? '<span class="badge neutral">المستوى ' + esc(l.level) + '</span>' : '') + '</div></div>').join('') +
    books.map(b => bookingDetailHTML(b, false)).join('') +
    '</div>';
}
function conflictServerHTML(data) {
  const lessons = (data && data.lessons) || [];
  const books = (data && data.bookings) || [];
  return '<div class="stack">' +
    '<div class="install-note warn-note">' + icon('alert') + '<div><b>' + esc((data && data.message) || 'القاعة مشغولة في هذه المدة') + '</b></div></div>' +
    lessons.map(l => '<div class="panel" style="box-shadow:none"><div class="course" style="font-weight:800">' + esc(l.course) + '</div>' +
      '<div class="small muted" style="margin-top:4px">' + esc(l.teacher || 'المحاضر غير محدد') + ' · ' + esc(l.program || '') + '</div>' +
      '<div class="pill-row" style="margin-top:8px"><span class="badge info">' + esc(l.day) + ' · ' + spanTime(l.slots) + '</span>' +
      (l.dept ? '<span class="badge neutral">' + esc(l.dept) + '</span>' : '') +
      (l.level ? '<span class="badge neutral">المستوى ' + esc(l.level) + '</span>' : '') + '</div></div>').join('') +
    books.map(b => bookingDetailHTML(b, false)).join('') +
    '</div>';
}

async function createDelegateBooking() {
  syncDlgForm();
  const v = State.view;
  const selRoom = document.querySelector('#dlg-room');
  if (selRoom && selRoom.value) v.delegateRoom = selRoom.value;
  const day = v.delegateDay || dayNameOf(new Date());
  const from = v.delegateFrom || 1;
  const to = Math.max(from, v.delegateTo || from);
  const room = State.roomById[v.delegateRoom];
  const title = (v.dlgTitle || '').trim();
  const by = (v.dlgBy || '').trim();
  if (!room) { toast('اختر القاعة أولاً', 'error'); return; }
  if (!title) { toast('اكتب اسم النشاط أو المادة', 'error'); return; }
  if (!by) { toast('اكتب اسم المندوب', 'error'); return; }

  const lessons = lessonsInRange(room.id, day, from, to);
  const books = bookingsInRange(room.id, day, from, to);
  if (lessons.length || books.length) {
    openModal({
      title: 'لا يمكن الحجز — القاعة مشغولة',
      sub: room.name + ' · ' + day,
      wide: true,
      body: conflictDetailsHTML(room, day, from, to),
      actions: [{ label: 'فهمت', act: 'close-modal', primary: true }]
    });
    return;
  }

  const payload = {
    roomId: room.id,
    roomName: room.name,
    day: day,
    slots: slotRange(from, to),
    title: title,
    by: by,
    dept: (v.dlgDept || '').trim(),
    phone: (v.dlgPhone || '').trim(),
    attendees: (v.dlgAtt || '').trim(),
    note: (v.dlgNote || '').trim()
  };

  const btn = document.querySelector('[data-act="delegate-book"]');
  if (btn) { btn.disabled = true; btn.dataset.busy = '1'; }
  let res = null;
  if (typeof serverCreateBooking === 'function' && serverConfigured()) {
    res = await serverCreateBooking(payload);
  }
  if (btn) { btn.disabled = false; delete btn.dataset.busy; }

  if (res && res.conflict) {
    openModal({
      title: 'لا يمكن الحجز — القاعة مشغولة',
      sub: room.name + ' · ' + day,
      wide: true,
      body: conflictServerHTML(res.data),
      actions: [{ label: 'فهمت', act: 'close-modal', primary: true }]
    });
    srvPullBookings({ silent: true });
    return;
  }
  if (res && res.auth) {
    toast('انتهت جلسة الخادم — أعد الدخول إلى البوابة', 'error');
    return;
  }
  if (res && !res.ok && !res.queued) {
    toast(res.message || 'تعذّر تسجيل الحجز', 'error');
    return;
  }

  if (!res || res.offlineMode) addBooking(payload);

  clearDlgForm();
  v.delegateTab = 'mine';
  render();
  toast(res && res.queued
    ? 'تم الحجز على هذا الجهاز — سيُرسل تلقائياً عند عودة الاتصال'
    : 'تم تسجيل الحجز بنجاح');
}

function addBooking(b) {
  b.id = 'bk' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  b.createdAt = new Date().toISOString();
  b.status = 'confirmed';
  b.source = 'local';
  State.bookings.push(b);
  saveBookings();
}

/* حجز مباشر من الاستفسار أو من بطاقة القاعة */
function delegateBookHere(roomId, day, slot) {
  const room = State.roomById[roomId];
  if (!room) { toast('القاعة غير موجودة', 'error'); return; }
  if (!day) day = State.view.delegateDay || dayNameOf(new Date());
  slot = +slot || State.view.delegateSlot || 1;
  const st = roomStatus(roomId, day, slot);
  if (st.state !== 'free') {
    toast('القاعة غير متاحة في هذا الوقت — راجع التفاصيل', 'error');
    return;
  }
  let to = slot;
  while (to < SLOTS.length && roomStatus(roomId, day, to + 1).state === 'free' && to - slot < 2) to++;
  State.view.delegateDay = day;
  State.view.delegateRoom = roomId;
  State.view.delegateFrom = slot;
  State.view.delegateTo = to;
  State.view.dlgOpen = '';
  State.view.delegateTab = 'book';
  closeModal();
  if (currentRoute() !== 'delegate') go('delegate'); else render();
  toast('تم اختيار ' + room.name + ' · ' + day + ' · ' + spanTime(slotRange(slot, to)));
}

function deleteBooking(id) {
  State.bookings = State.bookings.filter(b => b.id !== id);
  saveBookings();
  if (typeof serverDeleteBooking === 'function' && serverConfigured()) serverDeleteBooking(id);
}

/* ---------------------------- تفاصيل كاملة ---------------------------- */
function bookingDetailHTML(b, withActions) {
  const r = State.roomById[b.roomId];
  return '<div class="booking-item">' +
    '<div class="booking-top"><b>' + esc(b.title) + '</b>' +
      (b.pending ? '<span class="badge review">بانتظار المزامنة</span>' : '<span class="badge booked">محجوزة</span>') + '</div>' +
    '<div class="booking-grid">' +
      '<div>' + icon('door') + ' <span>' + esc(r ? r.name : (b.roomName || '—')) + (r && r.building ? ' — ' + esc(r.building) : '') + '</span></div>' +
      '<div>' + icon('calendar') + ' <span>' + esc(b.day) + ' · ' + esc(bookingRangeText(b)) + '</span></div>' +
      '<div>' + icon('users') + ' <span>' + esc(b.by || '—') + (b.dept ? ' · ' + esc(b.dept) : '') + '</span></div>' +
      (b.phone ? '<div>' + icon('phone') + ' <span style="direction:ltr;unicode-bidi:isolate">' + esc(b.phone) + '</span></div>' : '') +
      (b.attendees ? '<div>' + icon('users') + ' <span>' + esc(b.attendees) + ' حاضر متوقع</span></div>' : '') +
      '<div>' + icon('clock') + ' <span>حُجز في ' + esc(String(b.createdAt || '').slice(0, 10)) + '</span></div>' +
    '</div>' +
    (b.note ? '<div class="booking-note">' + icon('info') + ' <span>' + esc(b.note) + '</span></div>' : '') +
    (withActions ? '<div class="booking-actions">' +
      '<button class="btn ghost sm" data-act="delegate-cancel" data-id="' + esc(b.id) + '">' + icon('trash') + ' إلغاء الحجز</button></div>' : '') +
    '</div>';
}

/* ---------------------------- شاشة القفل ---------------------------- */
function delegateLockHTML() {
  return '<section class="delegate-lock">' +
    '<div class="lock-badge">' + icon('lock') + '</div>' +
    '<h2>بوابة المندوبين</h2>' +
    '<div class="pill-row" style="justify-content:center;margin-bottom:6px">' + (typeof srvChipHTML === 'function' ? srvChipHTML() : '') + '</div>' +
    '<p class="muted small">هذه البوابة مخصّصة لمناديب الأقسام لحجز القاعات والاستفسار عنها. ' +
      'الدخول بكلمة المرور التي يمنحها لك المهندس أحمد الداعي.</p>' +
    '<div class="field" style="margin-top:16px">' +
      '<label for="delegate-pw">كلمة المرور</label>' +
      '<input type="password" id="delegate-pw" class="input" placeholder="••••••••" autocomplete="current-password">' +
    '</div>' +
    '<div id="delegate-login-msg" class="small" style="color:var(--red);margin-top:8px;min-height:18px"></div>' +
    '<button class="btn primary block" data-act="delegate-login" style="margin-top:8px">' + icon('key') + ' دخول</button>' +
    '<div class="tiny muted" style="margin-top:14px">لا تحتاج حساباً — كلمة مرور واحدة فقط تكفي.</div>' +
  '</section>';
}

/* ---------------------------- الصفحة ---------------------------- */
function viewDelegate() {
  if (!delegateLoggedIn()) return delegateLockHTML();
  if (!State.view.dlgInit) {
    const now = new Date();
    const sl = slotOf(now);
    State.view.delegateDay = dayNameOf(now);
    if (!sl.before && !sl.after) State.view.delegateSlot = sl.slot;
    State.view.dlgInit = true;
  }
  const tab = State.view.delegateTab || 'book';
  const tabs = [['book', 'حجز قاعة', 'plus'], ['mine', 'حجوزات المندوبين', 'clipboard'], ['inquiry', 'استفسار عن قاعة', 'search']];
  return '<section class="dlg-head">' +
      '<div class="dlg-head-main">' +
        '<span class="eyebrow">' + icon('badge') + ' بوابة المندوبين</span>' +
        '<h2>حجز القاعات والاستفسار</h2>' +
        '<p class="hero-sub">' + (SRV.online
          ? 'الحجوزات مشتركة عبر الخادم — تظهر فوراً على كل الأجهزة.'
          : 'الحجوزات محفوظة على هذا الجهاز، وتُزامن تلقائياً عند الاتصال بالخادم.') + '</p>' +
      '</div>' +
      '<div class="dlg-head-actions">' +
        (typeof srvChipHTML === 'function' ? srvChipHTML() : '') +
        (isAdmin() ? '<button class="btn ghost sm light" data-act="delegate-pw">' + icon('key') + ' كلمة المرور</button>' : '') +
        '<button class="btn ghost sm light" data-act="delegate-logout">' + icon('logout') + ' خروج</button>' +
      '</div>' +
    '</section>' +
    '<div class="toolbar">' +
      '<div class="seg">' + tabs.map(([k, l, ic]) =>
        '<button class="' + (tab === k ? 'active' : '') + '" data-act="delegate-tab" data-tab="' + k + '">' +
        icon(ic) + ' ' + l + '</button>').join('') + '</div>' +
      '<span class="spacer"></span>' +
      '<span class="muted small">' + State.bookings.length + ' حجز مسجّل</span>' +
    '</div>' +
    (tab === 'book' ? delegateBookForm() : tab === 'mine' ? delegateMine() : delegateInquiry());
}

/* ---------------------------- تبويب الحجز ---------------------------- */
function bookingRoomOptions(day, from, to, selectedId) {
  return State.rooms.map(r => {
    const conflict = lessonsInRange(r.id, day, from, to).length || bookingsInRange(r.id, day, from, to).length;
    return '<option value="' + esc(r.id) + '"' + (r.id === selectedId ? ' selected' : '') + '>' +
      esc(r.name) + (r.building ? ' — ' + esc(r.building) : '') + (conflict ? ' (مشغولة)' : ' (متاحة)') +
      '</option>';
  }).join('');
}

/* ---- قوائم اختيار ثابتة (تبقى ظاهرة حتى الاختيار أو الإغلاق) ---- */
function dlgPickerButton(field, text, iconName) {
  return '<button type="button" class="input picker-btn" data-act="dlg-open" data-field="' + field + '">' +
    '<span>' + esc(text) + '</span>' + icon(iconName || 'chevron') + '</button>';
}

function dlgTimePanel(which, from, to) {
  const isFrom = which === 'from';
  const list = SLOTS.map(s => {
    const val = isFrom ? s.n : s.n;
    const text = isFrom ? s.start : s.end;
    const bad = isFrom ? s.n > to : s.n < from;
    const active = isFrom ? s.n === from : s.n === to;
    return '<button type="button" class="picker-row' + (active ? ' is-active' : '') + (bad ? ' is-dim' : '') + '"' +
      ' data-act="dlg-pick-' + which + '" data-v="' + val + '">' +
      '<span class="picker-time" style="direction:ltr;unicode-bidi:isolate">' + text + '</span>' +
      '<span class="picker-sub">حصة ' + s.n + (isFrom && s.n === to ? ' · النهاية الحالية' : '') + '</span>' +
      (active ? icon('check') : '') + '</button>';
  }).join('');
  return '<div class="picker-panel" data-picker="' + which + '">' +
      '<div class="picker-head"><b>' + (isFrom ? 'اختر وقت البداية' : 'اختر وقت النهاية') + '</b>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="icon-btn" data-act="dlg-close-open" aria-label="إغلاق">' + icon('x') + '</button></div>' +
      '<div class="picker-list">' + list + '</div>' +
    '</div>';
}

function dlgRoomPanel(day, from, to, roomId) {
  const q = String(State.view.dlgRoomQ || '').trim().toLowerCase();
  const list = State.rooms.filter(r => !q || (r.name + ' ' + (r.building || '')).toLowerCase().indexOf(q) !== -1);
  const rows = list.map(r => {
    const ls = lessonsInRange(r.id, day, from, to);
    const bs = bookingsInRange(r.id, day, from, to);
    const free = !ls.length && !bs.length;
    const detail = free
      ? 'متاحة في ' + day + ' · ' + SLOTS.find(s => s.n === from).start + ' – ' + SLOTS.find(s => s.n === to).end
      : (ls.length ? ls[0].course + ' — ' + (ls[0].teacher || 'المحاضر غير محدد') : bs[0].title + ' — ' + (bs[0].by || 'مندوب'));
    return '<button type="button" class="picker-row' + (r.id === roomId ? ' is-active' : '') + (free ? ' is-free' : ' is-busy') + '"' +
      ' data-act="dlg-pick-room" data-id="' + r.id + '">' +
      '<span class="picker-dot"></span>' +
      '<span class="picker-main"><b>' + esc(r.name) + '</b><small>' + esc(r.building || '') + ' · ' + esc(typeLabel(r.type)) + '</small></span>' +
      '<span class="picker-state">' + (free ? 'متاحة' : 'مشغولة') + '<small>' + esc(detail) + '</small></span>' +
    '</button>';
  }).join('');
  return '<div class="picker-panel" data-picker="room">' +
      '<div class="picker-head"><b>اختر القاعة</b><span class="muted small">' + list.length + ' قاعة</span>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="icon-btn" data-act="dlg-close-open" aria-label="إغلاق">' + icon('x') + '</button></div>' +
      '<div class="picker-search"><input id="dlg-room-q" class="input" data-act="dlg-room-q" type="search" placeholder="ابحث باسم القاعة أو المبنى..." value="' + esc(State.view.dlgRoomQ || '') + '"></div>' +
      '<div class="picker-list">' + (rows || emptyBox('لا نتائج', 'جرّب كلمة أخرى.', 'search')) + '</div>' +
    '</div>';
}

function delegateBookForm() {
  const day = State.view.delegateDay || dayNameOf(new Date());
  const from = State.view.delegateFrom || 1;
  const to = Math.max(from, State.view.delegateTo || from + 1);
  if (!State.view.delegateRoom && State.rooms[0]) State.view.delegateRoom = State.rooms[0].id;
  const roomId = State.view.delegateRoom || (State.rooms[0] ? State.rooms[0].id : '');
  const r = State.roomById[roomId];
  const clashLessons = r ? lessonsInRange(r.id, day, from, to) : [];
  const clashBooks = r ? bookingsInRange(r.id, day, from, to) : [];
  const free = r && !clashLessons.length && !clashBooks.length;
  const open = State.view.dlgOpen || '';

  let stateBox = '';
  if (!r) stateBox = '';
  else if (free) {
    stateBox = '<div class="install-note ok-note">' + icon('check') + '<div><b>' + esc(r.name) + ' متاحة</b> في ' +
      esc(day) + ' من ' + esc(SLOTS.find(s => s.n === from).start) + ' إلى ' + esc(SLOTS.find(s => s.n === to).end) +
      ' — يمكنك الحجز الآن.</div></div>';
  } else {
    stateBox = '<div class="install-note warn-note">' + icon('alert') + '<div><b>' + esc(r.name) + ' غير متاحة في هذه المدة</b>' +
      '<ul class="clash-list">' +
      clashLessons.map(l => '<li>محاضرة: <b>' + esc(l.course) + '</b> — ' + esc(l.teacher || 'المحاضر غير محدد') +
        ' · ' + esc(spanTime(l.slots)) + (l.dept ? ' · ' + esc(l.dept) : '') + (l.level ? ' · المستوى ' + esc(l.level) : '') + '</li>').join('') +
      clashBooks.map(b => '<li>حجز مندوب: <b>' + esc(b.title) + '</b> — ' + esc(b.by) + ' · ' + esc(bookingRangeText(b)) + (b.phone ? ' · ' + esc(b.phone) : '') + '</li>').join('') +
      '</ul><div class="small" style="margin-top:6px">اختر قاعة أخرى أو مدة مختلفة.</div></div></div>';
  }

  return '<div class="panel">' +
    '<div class="panel-head">' + icon('plus') + '<h2>حجز جديد</h2></div>' +
    '<div class="stack" style="gap:14px">' +
      '<div class="field"><label>اليوم</label>' + dayChips(day, 'dlg-day') + '</div>' +
      '<div class="form-grid">' +
        '<div class="field"><label>من الساعة</label>' +
          dlgPickerButton('from', SLOTS.find(s => s.n === from).start) +
          (open === 'from' ? dlgTimePanel('from', from, to) : '') + '</div>' +
        '<div class="field"><label>إلى الساعة</label>' +
          dlgPickerButton('to', SLOTS.find(s => s.n === to).end) +
          (open === 'to' ? dlgTimePanel('to', from, to) : '') + '</div>' +
        '<div class="field full"><label>القاعة</label>' +
          dlgPickerButton('room', esc(r.name) + (r.building ? ' — ' + r.building : '')) +
          (open === 'room' ? dlgRoomPanel(day, from, to, roomId) : '') + '</div>' +
        '<div class="field full"><label for="dlg-title">نشاط الحجز (مادة / محاضرة / فعالية)</label>' +
          '<input id="dlg-title" class="input" placeholder="مثال: محاضرة إضافية — شبكات الحاسوب" value="' + esc(State.view.dlgTitle || '') + '"></div>' +
        '<div class="field"><label for="dlg-by">اسم المندوب</label>' +
          '<input id="dlg-by" class="input" placeholder="الاسم الكامل" value="' + esc(State.view.dlgBy || '') + '"></div>' +
        '<div class="field"><label for="dlg-dept">القسم / المستوى</label>' +
          '<input id="dlg-dept" class="input" placeholder="مثال: هندسة حاسوب — المستوى الثالث" value="' + esc(State.view.dlgDept || '') + '"></div>' +
        '<div class="field"><label for="dlg-phone">رقم الهاتف</label>' +
          '<input id="dlg-phone" class="input" inputmode="tel" placeholder="7xxxxxxxx" value="' + esc(State.view.dlgPhone || '') + '"></div>' +
        '<div class="field"><label for="dlg-att">الحضور المتوقع</label>' +
          '<input id="dlg-att" class="input" inputmode="numeric" placeholder="مثال: 40" value="' + esc(State.view.dlgAtt || '') + '"></div>' +
        '<div class="field full"><label for="dlg-note">ملاحظات (اختياري)</label>' +
          '<textarea id="dlg-note" placeholder="أي تفاصيل إضافية...">' + esc(State.view.dlgNote || '') + '</textarea></div>' +
      '</div>' +
      stateBox +
      '<button class="btn primary block" data-act="delegate-book"' + (free ? '' : ' disabled') + '>' + icon('clipboard') + ' تأكيد الحجز</button>' +
    '</div></div>' +
    '<div class="panel" style="margin-top:14px"><div class="panel-head">' + icon('info') + '<h2>قبل الحجز</h2></div>' +
      '<div class="stack small muted">' +
        '<div>· الحجز يمنع ظهور القاعة كـ«فارغة» للطلاب، ويظهر بتفاصيله الكاملة.</div>' +
        '<div>· لا يمكن الحجز فوق محاضرة قائمة أو فوق حجز مندوب آخر.</div>' +
        '<div>· عند اتصال الخادم تُحفظ الحجوزات مشتركة بين كل الأجهزة؛ وبدون اتصال تُحفظ محلياً وتُزامن تلقائياً.</div>' +
      '</div></div>';
}

/* ---------------------------- تبويب الحجوزات ---------------------------- */
function delegateMine() {
  const list = sortedBookings();
  if (!list.length) return emptyBox('لا توجد حجوزات بعد', 'ابدأ من تبويب «حجز قاعة» لإنشاء أول حجز.', 'clipboard');
  return '<div class="stack">' + list.map(b => bookingDetailHTML(b, true)).join('') + '</div>';
}

/* ---------------------------- تبويب الاستفسار ---------------------------- */
function delegateInquiry() {
  const day = State.view.delegateDay || dayNameOf(new Date());
  const slot = State.view.delegateSlot || 1;
  const q = State.view.delegateQuery || '';
  const results = searchRooms(q, { building: State.view.delegateBuilding });
  let freeN = 0, bookN = 0, busyN = 0;
  results.forEach(r => {
    const s = roomStatus(r.id, day, slot).state;
    if (s === 'free') freeN++;
    else if (s === 'booked') bookN++;
    else busyN++;
  });
  const now = new Date();
  const sl = slotOf(now);
  const isNow = day === dayNameOf(now) && slot === sl.slot;
  return '<div class="toolbar" style="margin-top:0">' +
      '<div class="search-box search-big">' + icon('search') +
        '<input type="search" class="input" placeholder="ابحث باسم القاعة أو المبنى..." value="' + esc(q) + '" data-act="dlg-query" enterkeyhint="search">' +
        (q ? '<button class="search-clear" data-act="dlg-clear" aria-label="مسح">' + icon('x') + '</button>' : '') +
      '</div>' +
      buildingSelect(State.view.delegateBuilding, 'dlg-building') +
      '<button class="btn ' + (isNow ? 'primary' : 'ghost') + ' sm" data-act="dlg-now">' + icon('clock') + ' الآن</button>' +
    '</div>' +
    '<div class="toolbar" style="margin-top:0">' + dayChips(day, 'dlg-day') + '</div>' +
    '<div class="toolbar" style="margin-top:0">' + slotChips(day, slot, 'dlg-slot') + '</div>' +
    '<div class="stat-row" style="grid-template-columns:repeat(3,1fr);margin-top:10px">' +
      statCard('متاحة للحجز', freeN, 'يمكن للمندوب حجزها فوراً') +
      statCard('محجوزة', bookN, 'حجز مندوب سابق') +
      statCard('مشغولة', busyN, 'محاضرات أو بيانات تحتاج مراجعة') +
    '</div>' +
    '<div class="section-head"><h2>حالة القاعات</h2><span class="muted">' + esc(day) + ' · ' + esc(slotTime(slot)) + ' — اضغط أي قاعة لرؤية التفاصيل، أو «احجز» مباشرة إن كانت متاحة</span></div>' +
    (results.length ? '<div class="room-grid">' + results.map(r => roomCard(r, day, slot)).join('') + '</div>'
      : emptyBox('لا نتائج', 'جرّب كلمة أقصر أو اسم مبنى آخر.', 'search'));
}

