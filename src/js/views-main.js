/* =====================================================================
   الشاشات الرئيسية: الآن، البحث، وقت محدد، تاريخ، جميع القاعات
   ===================================================================== */
'use strict';

function activeDay() { return State.view.day || dayNameOf(new Date()); }
function activeSlot() {
  if (State.view.slot) return State.view.slot;
  const s = slotOf(new Date());
  return s.after ? 0 : s.slot;
}
function isLive() { return !State.view.day && !State.view.slot; }

function timeStatusNote(day, slot) {
  const now = new Date();
  const info = slotOf(now);
  if (day === 'الجمعة') return { kind: 'warn', text: 'يوم الجمعة عطلة — لا توجد محاضرات. اختر يوماً آخر من الشرائط أعلاه.' };
  if (isLive() && info.before) return { kind: 'info', text: 'لم يبدأ الدوام بعد (يبدأ 08:00). المعروض هو أول مدة دراسية.' };
  if (isLive() && info.after) return { kind: 'info', text: 'انتهى الدوام الدراسي اليوم (ينتهي 18:00). كل القاعات متاحة.' };
  return null;
}

/* ------------------------------- الآن ------------------------------- */
function viewNow() {
  const day = activeDay();
  const slot = activeSlot();
  const free = freeRooms(day, slot, State.view);
  const busy = busyRooms(day, slot, { type: State.view.type });
  const review = busy.filter(r => lessonsAt(r.id, day, slot).some(needsReview));
  const note = timeStatusNote(day, slot);
  const now = new Date();
  const s = SLOTS.find(x => x.n === slot);

  return '' +
  '<section class="hero">' +
    '<div>' +
      '<span class="eyebrow">' + icon('clock') + ' ' + esc(day) + ' · ' + esc(arabicDate(now)) + '</span>' +
      '<h2>' + (isLive() ? 'القاعات الفارغة الآن' : 'القاعات الفارغة') + '</h2>' +
      '<p class="hero-sub">' + (isLive() ? (slot ? 'المدة الحالية ' + esc(s ? s.start + ' – ' + s.end : '') : 'انتهى الدوام الدراسي — كل القاعات متاحة') + ' — تُحدّث تلقائياً كل دقيقة' : esc(day) + ' · ' + esc(s ? s.start + ' – ' + s.end : '')) + '</p>' +
      '<p class="hero-credit">' + icon('pencil') + ' إعداد وتطوير: <b>المهندس أحمد الداعي</b></p>' +
      '<div class="toolbar" style="margin-bottom:0">' +
        (isLive() ? '' : '<button class="btn sm" data-act="go-now" style="background:rgba(255,255,255,.16);color:#fff">' + icon('refresh') + ' الآن</button>') +
      '</div>' +
    '</div>' +
    '<div class="hero-stats">' +
      '<div class="hero-stat free"><b>' + free.length + '</b><span>قاعة فارغة</span></div>' +
      '<div class="hero-stat busy"><b>' + busy.length + '</b><span>قاعة مشغولة</span></div>' +
      '<div class="hero-stat review"><b>' + review.length + '</b><span>تحتاج مراجعة</span></div>' +
    '</div>' +
  '</section>' +
  (note ? '<div class="install-note ' + (note.kind === 'warn' ? 'warn-note' : '') + '" style="margin-top:14px">' + icon('info') + '<div>' + esc(note.text) + '</div></div>' : '') +
  '<div class="toolbar">' + dayChips(day) + '</div>' +
  '<div class="toolbar" style="margin-top:0">' + slotChips(day, slot) + '</div>' +
  '<div class="toolbar">' + typeChips(State.view.type) +
    '<span class="spacer"></span>' + buildingSelect(State.view.building) +
    '<div class="search-box" style="max-width:260px">' + icon('search') +
      '<input type="search" class="input" placeholder="ابحث باسم القاعة..." value="' + esc(State.view.query) + '" data-act="filter-query" aria-label="بحث">' +
    '</div>' +
  '</div>' +
  '<div class="section-head"><h2>الفارغة الآن</h2><span class="muted">' + free.length + ' قاعة</span><span class="spacer"></span>' +
    '<button class="btn ghost sm" data-act="toggle-busy">' + icon('filter') + ' إظهار المشغولة</button></div>' +
  (free.length ? '<div class="room-grid">' + free.map(r => roomCard(r, day, slot)).join('') + '</div>'
    : emptyBox('لا توجد قاعات فارغة مطابقة', 'جرّب تغيير المدة الزمنية أو نوع القاعة أو إزالة الفلاتر.', 'door')) +
  '<div id="busy-section" class="hidden">' +
    '<div class="section-head"><h2>المشغولة الآن</h2><span class="muted">' + busy.length + ' قاعة</span></div>' +
    (busy.length ? '<div class="room-grid">' + busy.map(r => roomCard(r, day, slot)).join('') + '</div>' : emptyBox('كل القاعات فارغة في هذه المدة', '', 'check')) +
  '</div>';
}

/* --------------------------- وقت محدد --------------------------- */
function viewFind() {
  const day = State.view.findDay || 'السبت';
  const slot = State.view.findSlot || 1;
  const free = freeRooms(day, slot, State.view);
  const busy = busyRooms(day, slot, { type: State.view.type });
  return '' +
  '<div class="panel">' +
    '<div class="panel-head">' + icon('clockFast') + '<h2>ابحث عن قاعة في وقت محدد</h2></div>' +
    '<div class="form-grid">' +
      '<div class="field"><label>اليوم</label><select class="input" data-act="set-find-day">' +
        DAYS.map(d => '<option' + (d === day ? ' selected' : '') + '>' + d + '</option>').join('') + '</select></div>' +
      '<div class="field"><label>المدة الزمنية</label><select class="input" data-act="set-find-slot">' +
        SLOTS.map(s => '<option value="' + s.n + '"' + (s.n === slot ? ' selected' : '') + '>' + s.n + ' — ' + s.start + ' إلى ' + s.end + '</option>').join('') + '</select></div>' +
    '</div>' +
    '<div class="toolbar" style="margin-bottom:0">' + typeChips(State.view.type, false) + '<span class="spacer"></span>' + buildingSelect(State.view.building) + '</div>' +
  '</div>' +
  '<div class="section-head"><h2>النتيجة</h2><span class="muted">' + esc(day) + ' · ' + esc(slotTime(slot)) + ' — ' + free.length + ' فارغة من ' + State.rooms.length + ' قاعة</span></div>' +
  (free.length ? '<div class="room-grid">' + free.map(r => roomCard(r, day, slot)).join('') + '</div>' : emptyBox('لا قاعات فارغة في هذا الوقت', 'جميع القاعات مشغولة أو لا تطابق الفلاتر.', 'door')) +
  (busy.length ? '<div class="section-head"><h2>مشغولة في نفس الوقت</h2><span class="muted">' + busy.length + '</span></div><div class="room-grid">' + busy.map(r => roomCard(r, day, slot)).join('') + '</div>' : '');
}

/* --------------------------- يوم وتاريخ --------------------------- */
function viewDate() {
  const iso = State.view.dateISO || new Date().toISOString().slice(0, 10);
  const d = new Date(iso + 'T09:00:00');
  const day = dayNameOf(d);
  const slot = State.view.dateSlot || 1;
  const isFriday = day === 'الجمعة';
  const free = isFriday ? [] : freeRooms(day, slot, State.view);
  const busy = isFriday ? [] : busyRooms(day, slot, { type: State.view.type });
  return '' +
  '<div class="panel">' +
    '<div class="panel-head">' + icon('calendar') + '<h2>ابحث بيوم وتاريخ</h2></div>' +
    '<div class="form-grid">' +
      '<div class="field"><label>التاريخ</label><input type="date" class="input" value="' + iso + '" data-act="set-date"></div>' +
      '<div class="field"><label>المدة الزمنية</label><select class="input" data-act="set-date-slot">' +
        SLOTS.map(s => '<option value="' + s.n + '"' + (s.n === slot ? ' selected' : '') + '>' + s.n + ' — ' + s.start + ' إلى ' + s.end + '</option>').join('') + '</select></div>' +
    '</div>' +
    '<div class="install-note" style="margin-top:14px">' + icon('calendar') +
      '<div><b>' + esc(day) + '</b> · ' + esc(arabicDate(d)) + (isFriday ? ' — يوم عطلة، لا توجد محاضرات.' : ' — ' + free.length + ' قاعة فارغة في ' + esc(slotTime(slot)) + '.') + '</div></div>' +
  '</div>' +
  (isFriday ? emptyBox('عطلة أسبوعية', 'لا توجد محاضرات يوم الجمعة. اختر تاريخاً آخر.', 'calendar') :
    (free.length ? '<div class="section-head"><h2>القاعات الفارغة</h2><span class="muted">' + esc(day) + ' · ' + esc(slotTime(slot)) + '</span></div><div class="room-grid">' + free.map(r => roomCard(r, day, slot)).join('') + '</div>' : emptyBox('لا قاعات فارغة في هذا التاريخ', 'كل القاعات مشغولة في هذه المدة.', 'door'))) +
  (!isFriday && busy.length ? '<div class="section-head"><h2>مشغولة</h2><span class="muted">' + busy.length + '</span></div><div class="room-grid">' + busy.map(r => roomCard(r, day, slot)).join('') + '</div>' : '');
}

/* ---------------------------- ابحث عن قاعة ---------------------------- */
function viewSearch() {
  const q = State.view.query;
  const nowD = dayNameOf(new Date());
  const nowS = slotOf(new Date()).slot;
  const results = searchRooms(q, { type: State.view.type, building: State.view.building });
  const sorted = results.slice().sort((a, b) => {
    const fa = lessonsAt(a.id, nowD, nowS).length ? 1 : 0;
    const fb = lessonsAt(b.id, nowD, nowS).length ? 1 : 0;
    return fa - fb;
  });
  return '' +
  '<div class="toolbar" style="margin-top:0">' +
    '<div class="search-box search-big">' + icon('search') +
      '<input type="search" class="input" placeholder="اكتب اسم القاعة، المبنى، القسم، أو المادة..." value="' + esc(q) + '" data-act="filter-query" autofocus aria-label="ابحث عن قاعة" enterkeyhint="search" autocapitalize="off" spellcheck="false">' +
      (q ? '<button class="search-clear" data-act="clear-query" aria-label="مسح البحث">' + icon('x') + '</button>' : '') +
    '</div>' +
    buildingSelect(State.view.building) +
  '</div>' +
  '<div class="toolbar" style="margin-top:0">' + typeChips(State.view.type, false) + '</div>' +
  '<div class="section-head"><h2>' + (q ? 'نتائج البحث' : 'كل القاعات') + '</h2>' +
    '<span class="muted">' + sorted.length + ' قاعة — الحالة الآن (' + esc(nowD) + ' ' + esc(slotTime(nowS)) + ')</span></div>' +
  (sorted.length ? '<div class="room-grid">' + sorted.map(r => roomCard(r, nowD, nowS)).join('') + '</div>'
    : emptyBox('لا نتائج', 'لم نجد قاعة أو مادة بهذا الاسم. جرّب كلمة أقصر أو تحقق من الإملاء.', 'search'));
}

/* --------------------------- جميع القاعات --------------------------- */
function viewRooms() {
  const nowD = dayNameOf(new Date());
  const nowS = slotOf(new Date()).slot;
  const rows = State.rooms.filter(r => State.view.type === 'all' || r.type === State.view.type)
    .filter(r => State.view.building === 'all' || r.building === State.view.building)
    .slice().sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  return '' +
  '<div class="toolbar" style="margin-top:0">' + typeChips(State.view.type) + '<span class="spacer"></span>' + buildingSelect(State.view.building) + '</div>' +
  '<div class="stat-grid" style="margin-bottom:14px">' +
    statCard('إجمالي القاعات', State.rooms.length, 'مدرجات وقاعات ومعامل ومراسم') +
    statCard('محاضرات الجدول', State.data.lessons.length, 'لكل الأقسام والمستويات') +
    statCard('تحتاج مراجعة', State.data.lessons.filter(needsReview).length, 'سجلات غير مؤكدة') +
    statCard('تعارضات محتملة', (State.data.meta.conflictCount || 0), 'محاضرة متزامنة في نفس القاعة') +
  '</div>' +
  '<div class="table-wrap rooms-table"><table class="tbl"><thead><tr><th>القاعة</th><th>النوع</th><th>المبنى</th><th>المحاضرات</th><th>الحالة الآن</th><th>الدقة</th><th></th></tr></thead><tbody>' +
  rows.map(r => {
    const st = roomStatus(r.id, nowD, nowS);
    return '<tr data-act="room" data-id="' + r.id + '" style="cursor:pointer">' +
      '<td><b>' + esc(r.name) + '</b>' + (isFav(r.id) ? ' <span style="color:#d99a23">' + icon('star', 'inline') + '</span>' : '') + '</td>' +
      '<td>' + esc(typeLabel(r.type)) + '</td>' +
      '<td class="muted">' + esc(r.building || '—') + '</td>' +
      '<td>' + r.lessonCount + '</td>' +
      '<td>' + pill(st.state === 'free' ? 'free' : st.state, st.state === 'free' ? 'فارغة' : 'مشغولة') + '</td>' +
      '<td>' + (r.confidence === 'high' ? '<span class="badge neutral">مؤكدة</span>' : r.confidence === 'medium' ? '<span class="badge info">متوسطة</span>' : '<span class="badge review">مراجعة</span>') + '</td>' +
      '<td class="cell-actions"><button class="icon-btn sm" data-act="fav" data-id="' + r.id + '" aria-label="مفضلة">' + icon('star') + '</button></td>' +
    '</tr>';
  }).join('') +
  '</tbody></table></div>' +
  '<div class="room-list rooms-cards">' + rows.map(r => {
    const st = roomStatus(r.id, nowD, nowS);
    return '<button class="room-row" data-act="room" data-id="' + r.id + '">' +
      '<span class="ri ' + (st.state === 'free' ? '' : st.state) + '">' + icon(TYPE_ICON[r.type] || 'door') + '</span>' +
      '<span class="rt"><b>' + esc(r.name) + '</b><span class="tiny muted">' + esc(typeLabel(r.type)) + ' · ' + esc(r.building || '—') + ' · ' + r.lessonCount + ' محاضرة</span></span>' +
      pill(st.state === 'free' ? 'free' : st.state, st.state === 'free' ? 'فارغة' : 'مشغولة') +
    '</button>';
  }).join('') + '</div>';
}
