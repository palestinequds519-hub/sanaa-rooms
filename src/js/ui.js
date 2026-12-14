/* =====================================================================
   مكوّنات الواجهة المشتركة
   ===================================================================== */
'use strict';

function pill(state, label) {
  const cls = state === 'busy' ? 'busy' : state === 'review' ? 'review' : state === 'booked' ? 'booked' : state === 'info' ? 'info' : state === 'neutral' ? 'neutral' : '';
  return '<span class="badge ' + cls + '">' + esc(label) + '</span>';
}
function confidenceBadge(level) {
  if (level === 'high') return '';
  if (level === 'medium') return '<span class="badge review" title="اسم القاعة غير صريح في الجدول">دقة متوسطة</span>';
  return '<span class="badge review" title="بيانات تحتاج مراجعة من إدارة الكلية">تحتاج مراجعة</span>';
}
function typeLabel(t) { return TYPE_LABEL[t] || 'قاعة'; }

function miniBar(roomId, day, activeSlot) {
  let out = '<div class="mini-bar" aria-hidden="true">';
  SLOTS.forEach(s => {
    const busy = lessonsAt(roomId, day, s.n).length > 0;
    const cls = s.n === activeSlot ? 'now' : busy ? 'on' : '';
    out += '<i class="' + cls + '"></i>';
  });
  return out + '</div>';
}

function roomCard(r, day, slot, opts) {
  const o = opts || {};
  const st = roomStatus(r.id, day, slot);
  const fav = isFav(r.id);
  let body = '';
  let until = '';
  if (st.state === 'booked') {
    const b = st.bookings[0];
    body = '<div class="course">' + esc(b.title) + '</div>' +
      '<div class="row">' + icon('badge') + '<span>' + esc(b.by || 'مندوب') + (b.dept ? ' · ' + esc(b.dept) : '') + '</span></div>' +
      '<div class="row">' + icon('clock') + '<span>' + esc(bookingRangeText(b)) + '</span></div>' +
      (b.phone ? '<div class="row">' + icon('phone') + '<span style="direction:ltr;unicode-bidi:isolate">' + esc(b.phone) + '</span></div>' : '');
    until = st.until ? 'محجوزة حتى ' + st.until : '';
  } else if (st.state === 'free') {
    body = '<div class="row">' + icon('check') + '<span>متاحة ' + (slot ? 'في ' + esc(day) + ' — ' + esc(slotTime(slot).split(' – ')[0]) : 'الآن — خارج أوقات الدوام') + '</span></div>' +
      '<div class="row">' + icon('building') + '<span>' + esc(r.building || 'المبنى غير محدد') + ' · ' + typeLabel(r.type) + '</span></div>';
    until = st.nextFree ? 'متاحة حتى نهاية المدة' : 'متاحة بقية اليوم';
  } else {
    const l = st.lessons[0];
    body = '<div class="course">' + esc(l.course) + '</div>' +
      '<div class="row">' + icon('users') + '<span>' + esc(l.teacher || 'المحاضر غير محدد') + '</span></div>' +
      '<div class="row">' + icon('book') + '<span>' + esc(l.program) + '</span></div>' +
      (st.lessons.length > 1 ? '<div class="row">' + icon('alert') + '<span>يوجد ' + st.lessons.length + ' محاضرات متزامنة — راجع الجدول</span></div>' : '');
    until = st.until ? 'تنتهي ' + st.until : '';
  }
  const label = st.state === 'free' ? 'فارغة' : st.state === 'booked' ? 'محجوزة (مندوب)' : st.state === 'review' ? 'مشغولة (بيانات تحتاج مراجعة)' : 'مشغولة';
  const showMeta = o.showMeta !== false;
  return '<article class="room-card ' + (st.state === 'free' ? 'is-free' : st.state === 'booked' ? 'is-booked' : st.state === 'review' ? 'is-review' : 'is-busy') + '" data-act="room" data-id="' + r.id + '" tabindex="0" role="button" aria-label="' + esc(r.name) + ' — ' + esc(label) + '">' +
    '<div class="room-head">' +
      '<div class="room-icon">' + icon(TYPE_ICON[r.type] || 'door') + '</div>' +
      '<div><h3>' + esc(r.name) + '</h3>' +
        '<div class="room-meta">' + esc(typeLabel(r.type)) + (showMeta && r.building ? ' · ' + esc(r.building) : '') + '</div></div>' +
      '<button class="fav-btn ' + (fav ? 'on' : '') + '" data-act="fav" data-id="' + r.id + '" aria-label="المفضلة" title="إضافة إلى المفضلة">' + icon('star') + '</button>' +
    '</div>' +
    '<div class="status-row">' + pill(st.state === 'free' ? 'free' : st.state, label) +
      confidenceBadge(r.confidence) +
      (until ? '<span class="until">' + esc(until) + '</span>' : '') + '</div>' +
    '<div class="room-body">' + body + '</div>' +
    '<div class="room-foot">' + miniBar(r.id, day, slot) +
      (State.delegate && st.state === 'free' && slot
        ? '<button class="btn primary sm" data-act="dlg-quick-book" data-id="' + r.id + '" data-day="' + esc(day) + '" data-slot="' + slot + '">' + icon('clipboard') + ' احجز</button>'
        : '<span class="room-count">' + r.lessonCount + ' محاضرة/أسبوع</span>') +
      (State.delegate && st.state === 'free' && slot ? '<span class="room-count">' + r.lessonCount + ' محاضرة</span>' : '') +
    '</div>' +
  '</article>';
}

function emptyBox(title, sub, ic) {
  return '<div class="empty">' + icon(ic || 'search') + '<h3>' + esc(title) + '</h3><p class="small">' + esc(sub || '') + '</p></div>';
}

function dayChips(active, actName) {
  return '<div class="chips" role="tablist">' + ALL_DAYS.map(d =>
    '<button class="chip ' + (d === active ? 'active' : '') + '" data-act="' + (actName || 'set-day') + '" data-day="' + d + '" role="tab" aria-selected="' + (d === active) + '">' + d + '</button>'
  ).join('') + '</div>';
}

function slotChips(day, active, actName) {
  return '<div class="chips">' + SLOTS.map(s => {
    const busy = busyRooms(day, s.n, { type: State.view.type }).length;
    return '<button class="chip ' + (s.n === active ? 'active' : '') + '" data-act="' + (actName || 'set-slot') + '" data-slot="' + s.n + '">' +
      '<span style="direction:ltr;unicode-bidi:isolate">' + s.start + '</span>' +
      '<span class="num">' + busy + ' مشغولة</span></button>';
  }).join('') + '</div>';
}

function typeChips(active, includeAll) {
  const counts = {};
  State.rooms.forEach(r => { counts[r.type] = (counts[r.type] || 0) + 1; });
  const list = [['all', 'الكل', State.rooms.length]].concat(Object.keys(TYPE_LABEL).filter(t => counts[t]).map(t => [t, TYPE_LABEL[t], counts[t]]));
  return '<div class="chips">' + list.filter(x => includeAll || x[0] !== 'all').map(([k, label, n]) =>
    '<button class="chip ' + (k === active ? 'active' : '') + '" data-act="set-type" data-type="' + k + '">' + label + ' <span class="num">' + n + '</span></button>'
  ).join('') + '</div>';
}

function buildingSelect(value, actName) {
  const list = uniq(State.rooms.map(r => r.building).filter(Boolean)).sort();
  return '<select class="sort-select" data-act="' + (actName || 'set-building') + '">' +
    '<option value="all">كل المباني</option>' +
    list.map(b => '<option value="' + esc(b) + '"' + (b === value ? ' selected' : '') + '>' + esc(b) + '</option>').join('') +
    '</select>';
}

function deptSelect(value, actName) {
  const list = uniq(State.data.lessons.map(l => l.dept).filter(Boolean)).sort();
  return '<select class="sort-select" data-act="' + (actName || 'set-dept') + '">' +
    '<option value="all">كل الأقسام</option>' +
    list.map(b => '<option value="' + esc(b) + '"' + (b === value ? ' selected' : '') + '>' + esc(b) + '</option>').join('') +
    '</select>';
}

function statCard(k, v, sub) {
  return '<div class="stat-card"><div class="k">' + esc(k) + '</div><div class="v">' + v + '</div>' + (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>';
}

/* ---------------- lesson / cell modals ---------------- */
function openLessonModal(id) {
  const l = State.data.lessons.find(x => x.id === id);
  if (!l) return;
  const room = l.roomId ? State.roomById[l.roomId] : null;
  const body = '<div class="panel" style="box-shadow:none;padding:16px">' +
    '<div style="font-weight:800;font-size:1.02rem">' + esc(l.course) + '</div>' +
    '<div class="small muted" style="margin-top:4px">' + esc(l.program) + '</div>' +
    '<div class="pill-row" style="margin-top:10px">' +
      '<span class="badge info">' + esc(l.day) + ' · ' + spanTime(l.slots) + '</span>' +
      '<span class="badge neutral">' + esc(l.roomName || 'بدون قاعة') + '</span>' +
      (l.level ? '<span class="badge neutral">المستوى ' + esc(l.level) + '</span>' : '') +
      (l.dept ? '<span class="badge neutral">' + esc(l.dept) + '</span>' : '') +
    '</div>' +
    '<div class="small" style="margin-top:12px">' + icon('users', 'inline') + ' ' + esc(l.teacher || 'المحاضر غير محدد') + '</div>' +
    (l.status === 'review' ? '<div class="install-note warn-note" style="margin-top:12px">' + icon('alert') + '<div>' + esc((l.flags || []).join(' · ') || 'بيانات هذه المحاضرة تحتاج مراجعة') + '</div></div>' : '') +
    (room ? '<div class="small muted" style="margin-top:12px">' + esc(room.building || '') + ' · ' + typeLabel(room.type) + '</div>' : '') +
  '</div>';
  openModal({
    title: 'تفاصيل المحاضرة',
    sub: l.day + ' — ' + spanTime(l.slots),
    body,
    actions: [
      { label: 'إغلاق', act: 'close-modal', ghost: true },
      room ? { label: 'عرض القاعة', act: 'room', id: room.id, primary: true, icon: 'door' } : { label: 'لا توجد قاعة', act: 'close-modal', primary: true }
    ]
  });
}

function openCellModal(day, slot) {
  const items = (typeof filteredLessonsForTimetable === 'function' ? filteredLessonsForTimetable() : []).filter(l => l.day === day && l.slots.indexOf(slot) !== -1);
  const body = items.length ? items.map(l =>
    '<div class="panel" style="box-shadow:none;margin-bottom:8px;padding:14px">' +
      '<div style="font-weight:800">' + esc(l.course) + '</div>' +
      '<div class="small muted">' + esc(l.roomName || 'بدون قاعة') + ' · ' + esc(l.teacher || '') + ' · ' + esc(l.program) + '</div>' +
      (l.status === 'review' ? '<span class="badge review" style="margin-top:8px">تحتاج مراجعة</span>' : '') +
    '</div>').join('') : '<p class="small muted">لا محاضرات في هذه المدة.</p>';
  openModal({
    title: 'محاضرات ' + day,
    sub: spanTime([slot]),
    body,
    wide: items.length > 5,
    actions: [{ label: 'إغلاق', act: 'close-modal', primary: true }]
  });
}

function openRoomModal(roomId, day, slot) {
  const r = State.roomById[roomId];
  if (!r) return;
  const st = roomStatus(roomId, day, slot);
  const week = DAYS.map(d => {
    const ls = lessonsIn(roomId, d);
    if (!ls.length) return '<tr><td>' + d + '</td><td class="muted" colspan="3">لا محاضرات</td></tr>';
    return ls.map(l => '<tr><td>' + esc(d) + '</td><td style="direction:ltr;unicode-bidi:isolate">' + spanTime(l.slots) + '</td><td>' + esc(l.course) + '</td><td>' + esc(l.teacher) + '</td></tr>').join('');
  }).join('');
  const body = '' +
    '<div class="status-row" style="margin-bottom:14px">' +
      pill(st.state, st.state === 'free' ? 'فارغة الآن' : st.state === 'booked' ? 'محجوزة الآن (مندوب)' : 'مشغولة الآن') + confidenceBadge(r.confidence) +
      (st.state !== 'free' && st.until ? '<span class="until">تنتهي ' + esc(st.until) + '</span>' : '') +
    '</div>' +
    (st.conflict ? '<div class="install-note warn-note" style="margin-bottom:10px">' + icon('alert') + '<div><b>تعارض:</b> يوجد حجز مندوب في وقت محاضرة قائمة. راجع التفاصيل أدناه.</div></div>' : '') +
    (st.state === 'free'
      ? '<div class="install-note ok-note">' + icon('doorOpen') + '<div>القاعة متاحة في ' + esc(day) + (slot ? ' من ' + esc(slotTime(slot).split(' – ')[0]) + (st.nextFree ? ' وحتى نهاية المدة.' : ' وحتى نهاية اليوم الدراسي.') : ' — خارج أوقات الدوام.') + '</div></div>'
      : st.state === 'booked'
        ? '<div class="install-note" style="margin-bottom:4px">' + icon('badge') + '<div>محجوزة من أحد مناديب الأقسام — التفاصيل الكاملة في بطاقة الحجز أدناه.</div></div>'
        : st.lessons.map(l => '<div class="panel" style="box-shadow:none;margin-top:10px"><div class="course" style="font-weight:800">' + esc(l.course) + '</div>' +
          '<div class="small muted" style="margin-top:4px">' + esc(l.teacher || 'المحاضر غير محدد') + ' · ' + esc(l.program) + '</div>' +
          '<div class="pill-row" style="margin-top:8px"><span class="badge info">' + esc(l.day) + ' · ' + spanTime(l.slots) + '</span>' +
          (l.level ? '<span class="badge neutral">المستوى ' + esc(l.level) + '</span>' : '') +
          (l.dept ? '<span class="badge neutral">' + esc(l.dept) + '</span>' : '') +
          (l.status === 'review' ? '<span class="badge review">تحتاج مراجعة</span>' : '') + '</div>' +
          (l.flags && l.flags.length ? '<div class="small" style="color:var(--amber);margin-top:8px">' + icon('alert', 'inline') + ' ' + esc(l.flags.join(' · ')) + '</div>' : '') +
        '</div>').join('')) +
    (st.bookings && st.bookings.length ? '<div class="section-head" style="margin-top:10px"><h2>حجوزات المندوبين</h2><span class="spacer"></span><span class="muted small">' + st.bookings.length + ' حجز</span></div>' + st.bookings.map(b => bookingDetailHTML(b, false)).join('') : '') +
    '<div class="section-head"><h2>الجدول الأسبوعي</h2><span class="spacer"></span><span class="muted small">' + r.lessonCount + ' محاضرة</span></div>' +
    '<div class="table-wrap"><table class="tbl"><thead><tr><th>اليوم</th><th>الوقت</th><th>المادة</th><th>المحاضر</th></tr></thead><tbody>' + week + '</tbody></table></div>' +
    '<div class="small muted" style="margin-top:12px">' + esc(r.building || '') + ' — البيانات مستخرجة من جدول الكلية الرسمي' + (r.note ? ' · ' + esc(r.note) : '') + '</div>';
  const acts = [];
  if (State.delegate && st.state === 'free' && slot) {
    acts.push({ label: 'احجز هذه القاعة الآن', act: 'dlg-book-here', id: r.id + '|' + day + '|' + slot, primary: true, icon: 'clipboard' });
    acts.push({ label: isFav(r.id) ? 'إزالة من المفضلة' : 'المفضلة', act: 'fav-close', id: r.id, ghost: true, icon: 'star' });
    acts.push({ label: 'إغلاق', act: 'close-modal', ghost: true });
  } else {
    acts.push({ label: isFav(r.id) ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة', act: 'fav-close', id: r.id, ghost: true, icon: 'star' });
    acts.push({ label: 'إغلاق', act: 'close-modal', primary: true });
  }
  openModal({
    title: r.name,
    sub: typeLabel(r.type) + (r.building ? ' · ' + r.building : ''),
    body,
    wide: true,
    actions: acts
  });
}
