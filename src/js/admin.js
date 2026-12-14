/* =====================================================================
   لوحة الإدارة — محمية بكلمة مرور، تعديلات محلية مع تصدير/استيراد
   ===================================================================== */
'use strict';

const DEFAULT_ADMIN_PW = 'sanaa2026';

function simpleHash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return 'h' + (h >>> 0).toString(36) + '.' + s.length;
}
async function hashPw(pw) {
  try {
    if (window.crypto && crypto.subtle && window.TextEncoder) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sanaa-rooms|' + pw));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) { /* fall back */ }
  return simpleHash(pw);
}
function adminConfig() {
  return readJSON(LS.admin, null) || { user: 'admin', hash: simpleHash(DEFAULT_ADMIN_PW), isDefault: true };
}
function isAdmin() { return State.admin === true; }
function requireAdmin() {
  if (isAdmin()) return true;
  toast('تحتاج تسجيل دخول المسؤول', 'error');
  openAdminLogin();
  return false;
}
function openAdminLogin() {
  openModal({
    title: 'دخول المسؤول',
    sub: 'هذه اللوحة مخصصة لمنشئ التطبيق أو من ينوب عنه فقط',
    body: '<div class="field"><label for="admin-pw">كلمة المرور</label>' +
      '<input type="password" id="admin-pw" class="input" placeholder="••••••••" autocomplete="current-password"></div>' +
      '<p class="form-note" style="margin-top:10px">كلمة المرور الافتراضية: <span class="kbd">sanaa2026</span> — غيّرها فوراً من تبويب «البيانات».</p>' +
      '<div id="admin-login-msg" class="small" style="color:var(--red);margin-top:8px"></div>',
    actions: [
      { label: 'إلغاء', act: 'close-modal', ghost: true },
      { label: 'دخول', act: 'admin-do-login', primary: true, icon: 'lock' }
    ]
  });
  setTimeout(() => { const el = $('#admin-pw'); if (el) el.focus(); }, 60);
}
async function doAdminLogin() {
  const pw = ($('#admin-pw') || {}).value || '';
  const msg = $('#admin-login-msg');
  let ok = false;
  if (typeof serverConfigured === 'function' && serverConfigured()) {
    const res = await serverLogin('admin', pw);
    if (res.ok) ok = true;
    else if (res.invalid) {
      if (msg) msg.textContent = res.message || 'كلمة المرور غير صحيحة. حاول مرة أخرى.';
      return;
    } else if (!res.network && !res.offlineMode) {
      if (msg) msg.textContent = res.message || 'تعذّر الدخول عبر الخادم.';
      return;
    }
    if ((res.network || res.offlineMode) && typeof srvRememberPw === 'function') srvRememberPw('admin', pw);
  }
  if (!ok) {
    const cfg = adminConfig();
    const h = await hashPw(pw);
    ok = h === cfg.hash || simpleHash(pw) === cfg.hash;
  }
  if (!ok) {
    if (msg) msg.textContent = 'كلمة المرور غير صحيحة. حاول مرة أخرى.';
    return;
  }
  State.admin = true;
  try { sessionStorage.setItem('sanaa.admin.session', '1'); } catch (e) { }
  closeModal();
  toast('مرحباً بك في لوحة الإدارة');
  render();
}
function adminLogout() {
  State.admin = false;
  try { sessionStorage.removeItem('sanaa.admin.session'); } catch (e) { }
  if (typeof srvSetToken === 'function') srvSetToken('admin', '');
  toast('تم تسجيل الخروج');
  if (location.hash.indexOf('admin') !== -1) go('settings'); else render();
}

/* --------------------------- overrides --------------------------- */
function getOverrides() {
  return readJSON(LS.overrides, {}) || {};
}
function saveOverrides(ov) {
  ov.updatedAt = new Date().toISOString();
  writeJSON(LS.overrides, ov);
  loadData();
  if (typeof serverPushOverrides === 'function' && typeof serverConfigured === 'function' && serverConfigured()) {
    serverPushOverrides(ov);
  }
}
function patchRoom(id, patch) {
  const ov = getOverrides();
  ov.rooms = ov.rooms || {};
  ov.rooms[id] = Object.assign({}, ov.rooms[id] || {}, patch);
  saveOverrides(ov);
}
function patchLesson(id, patch) {
  const ov = getOverrides();
  ov.lessons = ov.lessons || {};
  ov.lessons[id] = Object.assign({}, ov.lessons[id] || {}, patch);
  saveOverrides(ov);
}
function addRoom(room) {
  const ov = getOverrides();
  ov.extraRooms = ov.extraRooms || [];
  ov.extraRooms.push(room);
  saveOverrides(ov);
}
function deleteRoom(id) {
  const ov = getOverrides();
  ov.removedRooms = ov.removedRooms || [];
  if (ov.extraRooms) ov.extraRooms = ov.extraRooms.filter(r => r.id !== id);
  if (ov.removedRooms.indexOf(id) === -1) ov.removedRooms.push(id);
  saveOverrides(ov);
}
function addLesson(l) {
  const ov = getOverrides();
  ov.extraLessons = ov.extraLessons || [];
  ov.extraLessons.push(l);
  saveOverrides(ov);
}
function deleteLesson(id) {
  const ov = getOverrides();
  ov.removedLessons = ov.removedLessons || [];
  if (ov.extraLessons) ov.extraLessons = ov.extraLessons.filter(l => l.id !== id);
  if (ov.removedLessons.indexOf(id) === -1) ov.removedLessons.push(id);
  saveOverrides(ov);
}

/* --------------------------- room form --------------------------- */
function roomForm(r) {
  const isNew = !r;
  r = r || { id: '', name: '', type: 'hall', building: '', confidence: 'high', note: '', hidden: false };
  const types = Object.keys(TYPE_LABEL);
  return '<div class="form-grid">' +
    '<div class="field full"><label for="rf-name">اسم القاعة</label><input id="rf-name" class="input" value="' + esc(r.name) + '" placeholder="مثال: قاعة 105"></div>' +
    '<div class="field"><label for="rf-type">النوع</label><select id="rf-type" class="input">' +
      types.map(t => '<option value="' + t + '"' + (t === r.type ? ' selected' : '') + '>' + TYPE_LABEL[t] + '</option>').join('') + '</select></div>' +
    '<div class="field"><label for="rf-building">المبنى</label><input id="rf-building" class="input" value="' + esc(r.building || '') + '" placeholder="مبنى الكلية"></div>' +
    '<div class="field"><label for="rf-confidence">دقة البيانات</label><select id="rf-confidence" class="input">' +
      [['high', 'مؤكدة'], ['medium', 'متوسطة'], ['review', 'تحتاج مراجعة']].map(([v, l]) => '<option value="' + v + '"' + (v === r.confidence ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
    '<div class="field"><label for="rf-note">ملاحظة</label><input id="rf-note" class="input" value="' + esc(r.note || '') + '"></div>' +
    '<div class="field full"><label class="row" style="display:flex;gap:8px;align-items:center;font-weight:700"><input type="checkbox" id="rf-hidden"' + (r.hidden ? ' checked' : '') + '> إخفاء القاعة من الواجهة</label></div>' +
    '</div>' +
    (isNew ? '' : '<p class="form-note" style="margin-top:10px">المعرّف: <span class="kbd">' + esc(r.id) + '</span> · ' + r.lessonCount + ' محاضرة مرتبطة بها.</p>');
}
function openRoomEditor(id) {
  if (!requireAdmin()) return;
  const r = id ? State.roomById[id] : null;
  openModal({
    title: r ? 'تعديل القاعة' : 'إضافة قاعة',
    sub: r ? r.name : 'ستُضاف القاعة إلى هذا الجهاز وتُصدَّر مع البيانات',
    body: roomForm(r),
    actions: [
      { label: 'إلغاء', act: 'close-modal', ghost: true },
      { label: r ? 'حفظ التعديلات' : 'إضافة', act: 'admin-save-room', id: id || '', primary: true, icon: 'check' }
    ]
  });
}
function doSaveRoom(id) {
  if (!requireAdmin()) return;
  const name = ($('#rf-name') || {}).value || '';
  if (!name.trim()) { toast('اسم القاعة مطلوب', 'error'); return; }
  const data = {
    name: name.trim(),
    type: ($('#rf-type') || {}).value || 'hall',
    building: ($('#rf-building') || {}).value || '',
    confidence: ($('#rf-confidence') || {}).value || 'high',
    note: ($('#rf-note') || {}).value || '',
    hidden: !!($('#rf-hidden') || {}).checked
  };
  if (id) patchRoom(id, data);
  else {
    const nid = 'x' + Date.now().toString(36);
    addRoom(Object.assign({
      id: nid, name: data.name, type: data.type, typeLabel: TYPE_LABEL[data.type],
      building: data.building, confidence: data.confidence, note: data.note, hidden: data.hidden, lessonCount: 0
    }, {}));
  }
  closeModal();
  toast(id ? 'تم تحديث القاعة' : 'تمت إضافة القاعة');
  render();
}

/* -------------------------- lesson form -------------------------- */
function lessonForm(l) {
  const isNew = !l;
  l = l || { id: '', course: '', teacher: '', program: '', day: 'السبت', slots: [1], roomId: '' };
  return '<div class="form-grid">' +
    '<div class="field full"><label for="lf-course">المادة</label><input id="lf-course" class="input" value="' + esc(l.course) + '"></div>' +
    '<div class="field"><label for="lf-teacher">المحاضر</label><input id="lf-teacher" class="input" value="' + esc(l.teacher) + '"></div>' +
    '<div class="field"><label for="lf-program">الشعبة / البرنامج</label><input id="lf-program" class="input" value="' + esc(l.program) + '"></div>' +
    '<div class="field"><label for="lf-day">اليوم</label><select id="lf-day" class="input">' +
      DAYS.map(d => '<option' + (d === l.day ? ' selected' : '') + '>' + d + '</option>').join('') + '</select></div>' +
    '<div class="field"><label for="lf-room">القاعة</label><select id="lf-room" class="input">' +
      '<option value="">— بدون قاعة —</option>' +
      State.rooms.slice().sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(r => '<option value="' + r.id + '"' + (r.id === l.roomId ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') + '</select></div>' +
    '<div class="field full"><label>المدد الزمنية</label><div class="pill-row" id="lf-slots">' +
      SLOTS.map(s => '<label class="chip" style="cursor:pointer"><input type="checkbox" value="' + s.n + '"' + (l.slots.indexOf(s.n) !== -1 ? ' checked' : '') + ' style="margin-inline-end:5px"> ' + s.start + '</label>').join('') +
    '</div></div></div>' +
    (isNew ? '' : '<p class="form-note" style="margin-top:10px">المعرّف: <span class="kbd">' + esc(l.id) + '</span> · المصدر: صفحة ' + l.sourcePage + '</p>');
}
function openLessonEditor(id) {
  if (!requireAdmin()) return;
  const l = id ? State.data.lessons.find(x => x.id === id) : null;
  openModal({
    title: l ? 'تعديل محاضرة' : 'إضافة محاضرة',
    sub: l ? l.course : 'أضف محاضرة جديدة إلى الجدول',
    body: lessonForm(l),
    wide: true,
    actions: [
      { label: 'إلغاء', act: 'close-modal', ghost: true },
      { label: l ? 'حفظ' : 'إضافة', act: 'admin-save-lesson', id: id || '', primary: true, icon: 'check' }
    ]
  });
}
function doSaveLesson(id) {
  if (!requireAdmin()) return;
  const course = (($('#lf-course') || {}).value || '').trim();
  const slots = $$('#lf-slots input:checked').map(x => Number(x.value)).sort((a, b) => a - b);
  if (!course) { toast('اسم المادة مطلوب', 'error'); return; }
  if (!slots.length) { toast('اختر مدة زمنية واحدة على الأقل', 'error'); return; }
  const roomId = ($('#lf-room') || {}).value || '';
  const room = State.roomById[roomId];
  const base = {
    course,
    teacher: (($('#lf-teacher') || {}).value || '').trim(),
    program: (($('#lf-program') || {}).value || '').trim(),
    day: (($('#lf-day') || {}).value) || 'السبت',
    slots,
    roomId: roomId || '',
    roomName: room ? room.name : '',
    status: room ? 'ok' : 'review',
    confidence: room ? (room.confidence || 'high') : 'review',
    flags: room ? [] : ['القاعة غير محددة في الجدول'],
    sourcePage: 0
  };
  if (id) patchLesson(id, base);
  else addLesson(Object.assign({ id: 'n' + Date.now().toString(36), level: '', dept: '' }, base));
  closeModal();
  toast(id ? 'تم تحديث المحاضرة' : 'تمت إضافة المحاضرة');
  render();
}

/* ----------------------------- admin view ----------------------------- */
function viewAdmin() {
  if (!isAdmin()) {
    return '<div class="panel" style="max-width:640px;margin:30px auto;text-align:center">' +
      '<div style="width:60px;height:60px;border-radius:18px;background:var(--brand-soft);color:var(--brand);display:grid;place-items:center;margin:6px auto 14px">' + icon('lock') + '</div>' +
      '<h2>لوحة الإدارة محمية</h2>' +
      '<p class="small muted" style="margin-top:6px">أدخل كلمة مرور المسؤول للتمكن من تعديل القاعات والجداول. المستخدمون العاديون لا يرون هذه الصفحة في القائمة.</p>' +
      '<div style="margin-top:18px"><button class="btn primary" data-act="admin-login">' + icon('lock') + ' تسجيل الدخول</button></div></div>';
  }
  const tab = State.view.adminTab || 'rooms';
  const ov = getOverrides();
  const editedCount = Object.keys(ov.rooms || {}).length;
  const editedLessons = Object.keys(ov.lessons || {}).length;
  const addedLessons = (ov.extraLessons || []).length;
  const addedRooms = (ov.extraRooms || []).length;
  const head = '<div class="toolbar" style="margin-top:0">' +
    '<div class="seg">' +
      [['rooms', 'القاعات'], ['lessons', 'المحاضرات'], ['data', 'النشر والبيانات']].map(([k, l]) =>
        '<button class="' + (tab === k ? 'active' : '') + '" data-act="admin-tab" data-tab="' + k + '">' + l + '</button>').join('') +
    '</div><span class="spacer"></span>' +
    '<span class="badge neutral">تعديلات محلية: ' + (editedCount + editedLessons + addedLessons + addedRooms) + '</span>' +
    '<button class="btn ghost sm" data-act="admin-logout">' + icon('lock') + ' خروج</button></div>';

  if (tab === 'rooms') {
    return head +
      '<div class="panel"><div class="panel-head">' + icon('door') + '<h2>إدارة القاعات</h2><span class="spacer"></span>' +
        '<button class="btn primary sm" data-act="admin-add-room">' + icon('plus') + ' إضافة قاعة</button></div>' +
        '<div class="toolbar" style="margin-top:0"><div class="search-box" style="max-width:320px">' + icon('search') +
          '<input class="input" type="search" placeholder="ابحث عن قاعة..." data-act="admin-room-query" value="' + esc(State.view.adminQuery || '') + '"></div></div>' +
        '<div class="table-wrap"><table class="tbl"><thead><tr><th>الاسم</th><th>النوع</th><th>المبنى</th><th>محاضرات</th><th>الدقة</th><th></th></tr></thead><tbody>' +
        State.rooms.filter(r => !State.view.adminQuery || norm(r.name).indexOf(norm(State.view.adminQuery)) !== -1)
          .sort((a, b) => a.name.localeCompare(b.name, 'ar'))
          .map(r => '<tr><td><b>' + esc(r.name) + '</b>' + (ov.rooms && ov.rooms[r.id] ? ' <span class="badge info">معدّلة</span>' : '') + '</td>' +
            '<td>' + esc(typeLabel(r.type)) + '</td><td class="muted">' + esc(r.building || '—') + '</td><td>' + r.lessonCount + '</td>' +
            '<td>' + (r.confidence === 'high' ? '<span class="badge neutral">مؤكدة</span>' : r.confidence === 'medium' ? '<span class="badge info">متوسطة</span>' : '<span class="badge review">مراجعة</span>') + '</td>' +
            '<td class="cell-actions"><button class="icon-btn sm" data-act="admin-edit-room" data-id="' + r.id + '" title="تعديل">' + icon('edit') + '</button>' +
            '<button class="icon-btn sm danger" data-act="admin-del-room" data-id="' + r.id + '" title="حذف">' + icon('trash') + '</button></td></tr>').join('') +
        '</tbody></table></div></div>';
  }
  if (tab === 'lessons') {
    const q = State.view.adminLq || '';
    const rows = State.data.lessons.filter(l => !q || norm([l.course, l.teacher, l.roomName, l.program].join(' ')).indexOf(norm(q)) !== -1).slice(0, 400);
    return head +
      '<div class="panel"><div class="panel-head">' + icon('book') + '<h2>إدارة المحاضرات</h2><span class="spacer"></span>' +
        '<button class="btn primary sm" data-act="admin-add-lesson">' + icon('plus') + ' إضافة محاضرة</button></div>' +
        '<div class="toolbar" style="margin-top:0"><div class="search-box" style="max-width:340px">' + icon('search') +
          '<input class="input" type="search" placeholder="مادة، محاضر، قاعة..." data-act="admin-lesson-query" value="' + esc(q) + '"></div>' +
          '<span class="muted small">' + rows.length + ' من ' + State.data.lessons.length + (State.data.lessons.length > 400 ? ' (اعرض أقل بالبحث)' : '') + '</span></div>' +
        '<div class="table-wrap"><table class="tbl"><thead><tr><th>المادة</th><th>القاعة</th><th>اليوم</th><th>الوقت</th><th>المحاضر</th><th></th></tr></thead><tbody>' +
        rows.map(l => '<tr><td>' + esc(l.course) + '<div class="tiny muted">' + esc(l.program) + '</div></td><td>' + esc(l.roomName || '—') + '</td><td>' + esc(l.day) + '</td>' +
          '<td style="direction:ltr;unicode-bidi:isolate">' + spanTime(l.slots) + '</td><td class="small">' + esc(l.teacher || '—') + '</td>' +
          '<td class="cell-actions"><button class="icon-btn sm" data-act="admin-edit-lesson" data-id="' + l.id + '">' + icon('edit') + '</button>' +
          '<button class="icon-btn sm danger" data-act="admin-del-lesson" data-id="' + l.id + '">' + icon('trash') + '</button></td></tr>').join('') +
        '</tbody></table></div></div>';
  }
  const cfg = adminConfig();
  return head +
    '<div class="grid-2">' +
      '<div class="panel"><div class="panel-head">' + icon('upload') + '<h2>نشر التحديثات</h2></div>' +
        '<p class="small muted">استورد الجدول الجديد من أي صيغة (Excel / CSV / JSON / Word / HTML) أو الصق الجدول مباشرة. ستظهر معاينة كاملة قبل التطبيق، ثم يُنشر تلقائياً على كل الأجهزة عند اتصال الخادم.</p>' +
        '<div class="pill-row" style="margin-top:12px">' +
          '<button class="btn primary sm" data-act="admin-import">' + icon('upload') + ' استيراد الجدول (أي صيغة)</button>' +
          '<button class="btn ghost sm" data-act="admin-export">' + icon('download') + ' تصدير البيانات</button>' +
          '<button class="btn ghost sm" data-act="admin-copy">' + icon('share') + ' نسخ JSON</button>' +
        '</div>' +
        '<p class="form-note" style="margin-top:12px">آخر تعديل محلي: ' + esc(String(getOverrides().updatedAt || 'لا يوجد').slice(0, 19).replace('T', ' ')) + '</p>' +
      '</div>' +
      '<div class="panel"><div class="panel-head">' + icon('shield') + '<h2>كلمة مرور المسؤول</h2></div>' +
        (cfg.isDefault ? '<div class="install-note warn-note" style="margin-bottom:12px">' + icon('alert') + '<div>أنت تستخدم كلمة المرور الافتراضية. غيّرها الآن.</div></div>' : '') +
        '<div class="field"><label for="pw-old">كلمة المرور الحالية</label><input id="pw-old" type="password" class="input"></div>' +
        '<div class="field" style="margin-top:10px"><label for="pw-new">كلمة المرور الجديدة</label><input id="pw-new" type="password" class="input"></div>' +
        '<button class="btn primary sm" style="margin-top:12px" data-act="admin-change-pw">' + icon('check') + ' تحديث كلمة المرور</button>' +
      '</div>' +
    '</div>' +
    '<div class="panel" style="margin-top:14px"><div class="panel-head">' + icon('alert') + '<h2>صلاحيات وأمان</h2></div>' +
      '<p class="small muted">حماية اللوحة في هذا الإصدار تعمل داخل الجهاز (تجزئة SHA-256 لكلمة المرور). عند ربط التطبيق بقاعدة بيانات Supabase يُنفَّذ التحقق الحقيقي عبر سياسات RLS: القراءة للجميع، والكتابة فقط للمشرفين الموجودين في جدول <span class="kbd">admins</span>. راجع ملف <span class="kbd">supabase/schema.sql</span> المرفق.</p>' +
    '</div>';
}

function exportDataset() {
  const payload = { meta: State.data.meta, rooms: State.data.rooms, lessons: State.data.lessons };
  return JSON.stringify(payload, null, 1);
}
function downloadJSON(name, text) {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('تم النسخ إلى الحافظة'); }
  catch (e) {
    const ta = document.createElement('textarea');
    ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('تم النسخ'); } catch (x) { toast('تعذر النسخ', 'error'); }
    ta.remove();
  }
}
async function changePassword() {
  if (!requireAdmin()) return;
  const oldPw = ($('#pw-old') || {}).value || '';
  const newPw = ($('#pw-new') || {}).value || '';
  if (newPw.length < 6) { toast('كلمة المرور يجب أن تكون 6 أحرف على الأقل', 'error'); return; }
  let verified = false;
  if (typeof serverConfigured === 'function' && serverConfigured()) {
    const r = await serverLogin('admin', oldPw);
    if (r.ok) verified = true;
    else if (r.invalid) { toast('كلمة المرور الحالية غير صحيحة', 'error'); return; }
  }
  if (!verified) {
    const cfg = adminConfig();
    const h = await hashPw(oldPw);
    verified = h === cfg.hash || simpleHash(oldPw) === cfg.hash;
  }
  if (!verified) { toast('كلمة المرور الحالية غير صحيحة', 'error'); return; }
  const cfg = adminConfig();
  writeJSON(LS.admin, { user: cfg.user || 'admin', hash: await hashPw(newPw), isDefault: false, updatedAt: new Date().toISOString() });
  if (typeof serverConfigured === 'function' && serverConfigured()) {
    const sr = await serverChangePassword('admin', newPw);
    if (sr.ok) toast('تم تحديث كلمة المرور محلياً وعلى الخادم');
    else if (sr.network) toast('تم التحديث محلياً — الخادم غير متصل');
    else toast('تم التحديث محلياً فقط — تعذّر تحديث الخادم', 'error');
  } else {
    toast('تم تحديث كلمة المرور');
  }
  render();
}
function importFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      if (!data || !Array.isArray(data.rooms) || !Array.isArray(data.lessons)) throw new Error('bad');
      writeJSON(LS.data, data);
      localStorage.removeItem(LS.overrides);
      loadData();
      toast('تم استيراد ' + data.lessons.length + ' محاضرة و ' + data.rooms.length + ' قاعة');
      render();
    } catch (e) { toast('الملف غير صالح — يجب أن يكون JSON من هذا التطبيق', 'error'); }
  };
  reader.readAsText(file, 'utf-8');
}
