/* =====================================================================
   الشاشات: الجدول، المفضلة، الإحصائيات، الإعدادات
   ===================================================================== */
'use strict';

/* --------------------------- جدول المحاضرات --------------------------- */
function filteredLessonsForTimetable() {
  const v = State.view;
  return State.data.lessons.filter(l => {
    if (v.timetableRoom && l.roomId !== v.timetableRoom) return false;
    if (v.timetableDept && v.timetableDept !== 'all' && l.dept !== v.timetableDept) return false;
    if (v.timetableLevel && v.timetableLevel !== 'all' && l.level !== v.timetableLevel) return false;
    if (v.timetableQuery) {
      const hay = norm([l.course, l.teacher, l.roomName, l.program].join(' '));
      if (hay.indexOf(norm(v.timetableQuery)) === -1) return false;
    }
    return true;
  });
}

function viewTimetable() {
  const v = State.view;
  const hasFilter = !!v.timetableRoom || (v.timetableDept && v.timetableDept !== 'all') || (v.timetableLevel && v.timetableLevel !== 'all') || !!v.timetableQuery;
  const lessons = hasFilter ? filteredLessonsForTimetable() : [];
  const map = {};
  lessons.forEach(l => l.slots.forEach(sn => {
    const k = l.day + '|' + sn;
    (map[k] = map[k] || []).push(l);
  }));
  const nowD = dayNameOf(new Date());
  const nowS = slotOf(new Date()).slot;
  const roomOpts = State.rooms.slice().sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  const depts = uniq(State.data.lessons.map(l => l.dept).filter(Boolean)).sort();
  const bar = '<div class="toolbar" style="margin-top:0">' +
    '<select class="sort-select" data-act="set-tt-room">' +
      '<option value="">كل القاعات (' + State.rooms.length + ')</option>' +
      roomOpts.map(r => '<option value="' + r.id + '"' + (v.timetableRoom === r.id ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') +
    '</select>' +
    deptSelect(v.timetableDept || 'all', 'set-tt-dept') +
    '<select class="sort-select" data-act="set-tt-level">' +
      ['all'].concat(['أول', 'ثاني', 'ثالث', 'رابع', 'خامس']).map(x => '<option value="' + x + '"' + ((v.timetableLevel || 'all') === x ? ' selected' : '') + '>' + (x === 'all' ? 'كل المستويات' : 'المستوى ' + x) + '</option>').join('') +
    '</select>' +
    '<div class="search-box" style="min-width:170px">' + icon('search') +
      '<input type="search" class="input" placeholder="مادة أو محاضر..." value="' + esc(v.timetableQuery || '') + '" data-act="set-tt-query">' +
    '</div>' +
    (hasFilter ? '<span class="spacer"></span><span class="muted small">' + lessons.length + ' محاضرة</span>' +
      '<button class="btn ghost sm" data-act="tt-clear">' + icon('x') + ' إفراغ الفلتر</button>' : '') +
  '</div>';

  if (!hasFilter) {
    return bar +
      '<div class="panel" style="text-align:center;padding:34px 20px">' +
        '<div style="width:56px;height:56px;border-radius:16px;background:var(--brand-soft);color:var(--brand);display:grid;place-items:center;margin:0 auto 12px">' + icon('book') + '</div>' +
        '<h2>اعرض جدول قاعة أو قسم</h2>' +
        '<p class="small muted" style="margin-top:6px">الجدول الكامل يحتوي ' + State.data.lessons.length + ' محاضرة أسبوعياً، لذلك اختر قاعة أو قسماً لتراه بوضوح.</p>' +
        '<div class="pill-row" style="justify-content:center;margin-top:18px">' +
          depts.map(d => '<button class="chip" data-act="tt-dept" data-dept="' + esc(d) + '">' + esc(d) + '</button>').join('') +
        '</div>' +
        '<div class="pill-row" style="justify-content:center;margin-top:10px">' +
          State.rooms.slice().sort((a, b) => b.lessonCount - a.lessonCount).slice(0, 8).map(r =>
            '<button class="chip" data-act="tt-room" data-id="' + r.id + '">' + esc(r.name) + ' <span class="num">' + r.lessonCount + '</span></button>').join('') +
        '</div>' +
      '</div>';
  }

  return bar +
  '<div class="week-wrap"><div class="week-grid">' +
    '<div class="wg-cell wg-head">الوقت</div>' +
    DAYS.map(d => '<div class="wg-cell wg-head" style="' + (d === nowD ? 'background:var(--brand-soft);color:var(--brand)' : '') + '">' + d + '</div>').join('') +
    SLOTS.map(s => {
      let row = '<div class="wg-cell wg-time ' + (s.n === nowS && nowD ? 'now' : '') + '"><b>' + s.start + '</b><span>' + s.end + '</span></div>';
      DAYS.forEach(d => {
        const items = map[d + '|' + s.n] || [];
        const isNow = d === nowD && s.n === nowS;
        const shown = items.slice(0, 2);
        row += '<div class="wg-cell ' + (isNow ? 'now' : '') + '">' +
          (items.length ? shown.map(l => {
            const cont = Math.min.apply(null, l.slots) !== s.n;
            return '<span class="lesson-chip ' + (l.status === 'review' ? 'review' : '') + ' ' + (cont ? 'cont' : '') + '" title="' + esc(l.course + ' — ' + l.teacher) + '" data-act="lesson" data-id="' + l.id + '">' +
              esc(l.course) + '<span>' + esc(l.roomName || 'بدون قاعة') + ' · ' + esc(l.teacher || '') + '</span></span>';
          }).join('') : '<div class="cell-empty">—</div>') +
          (items.length > 2 ? '<button class="more-chip" data-act="cell-more" data-day="' + d + '" data-slot="' + s.n + '">+' + (items.length - 2) + ' أخرى</button>' : '') +
        '</div>';
      });
      return row;
    }).join('') +
  '</div></div>' +
  '<div class="small muted" style="margin-top:10px">' + icon('info', 'inline') + ' الشرائح الباهتة تعني استمرار نفس المحاضرة في المدة التالية. اضغط على أي محاضرة أو «+ أخرى» لمعرفة التفاصيل.</div>';
}

/* ------------------------------ المفضلة ------------------------------ */
function viewFavorites() {
  const list = State.rooms.filter(r => isFav(r.id));
  const nowD = dayNameOf(new Date());
  const nowS = slotOf(new Date()).slot;
  if (!list.length) {
    return '<div class="empty" style="padding:60px 20px">' + icon('star') +
      '<h3>لا توجد قاعات في المفضلة</h3><p class="small">اضغط على النجمة في أي قاعة لتظهر هنا مباشرة، وتتابع حالتها كل يوم.</p>' +
      '<div style="margin-top:16px"><button class="btn primary" data-act="nav" data-route="now">' + icon('doorOpen') + ' استعرض القاعات الفارغة</button></div></div>';
  }
  return '<div class="section-head" style="margin-top:0"><h2>المفضلة</h2><span class="muted">' + list.length + ' قاعة</span></div>' +
    '<div class="room-grid">' + list.map(r => roomCard(r, nowD, nowS)).join('') + '</div>';
}

/* ----------------------------- الإحصائيات ----------------------------- */
function viewStats() {
  const rooms = State.rooms;
  const lessons = State.data.lessons;
  const perSlot = SLOTS.map(s => {
    const busy = rooms.filter(r => lessonsAt(r.id, 'السبت', s.n).length).length;
    return { n: s.n, start: s.start, free: rooms.length - busy, busy: busy };
  });
  const maxBusy = Math.max.apply(null, perSlot.map(x => x.busy).concat([1]));
  const busiest = rooms.slice().sort((a, b) => b.lessonCount - a.lessonCount).slice(0, 8);
  const maxLessons = busiest.length ? busiest[0].lessonCount : 1;
  const typeCount = {};
  rooms.forEach(r => { typeCount[r.type] = (typeCount[r.type] || 0) + 1; });
  const flagCount = lessons.filter(needsReview).length;
  const totalSeat = rooms.length * SLOTS.length * DAYS.length;
  const used = lessons.reduce((n, l) => n + l.slots.length, 0);
  const utilization = Math.round(used / totalSeat * 100);
  const depts = uniq(lessons.map(l => l.dept).filter(Boolean)).map(d => ({ d, n: lessons.filter(l => l.dept === d).length })).sort((a, b) => b.n - a.n);
  const maxDept = depts.length ? depts[0].n : 1;
  return '' +
  '<div class="stat-grid">' +
    statCard('القاعات', rooms.length, typeLabel('hall') + '، ' + typeLabel('lab') + '، ' + typeLabel('lecture') + ' وغيرها') +
    statCard('المحاضرات الأسبوعية', lessons.length, 'موزعة على ' + DAYS.length + ' أيام') +
    statCard('نسبة إشغال القاعات', utilization + '%', used + ' مدة مستخدمة من ' + totalSeat) +
    statCard('جودة البيانات', Math.round((lessons.length - flagCount) / lessons.length * 100) + '%', flagCount + ' سجل يحتاج مراجعة') +
  '</div>' +
  '<div class="grid-2" style="margin-top:14px">' +
    '<div class="panel"><div class="panel-head">' + icon('clock') + '<h2>القاعات الفارغة حسب المدة</h2></div>' +
      perSlot.map(x => '<div class="bar-row"><span>' + x.start + '</span><div class="bar-track"><div class="bar-fill" style="width:' + Math.round((x.busy / maxBusy) * 100) + '%"></div></div><span class="n">' + x.busy + '</span></div>').join('') +
      '<div class="small muted" style="margin-top:10px">الشريط = عدد القاعات المشغولة (متوسط أيام الأسبوع).</div></div>' +
    '<div class="panel"><div class="panel-head">' + icon('layers') + '<h2>أنواع القاعات</h2></div>' +
      '<div class="donut-wrap"><div class="donut" style="--p1:' + Math.round((typeCount.hall || 0) / rooms.length * 100) + '%;--p2:' + Math.round(((typeCount.hall || 0) + (typeCount.lab || 0)) / rooms.length * 100) + '%"></div>' +
      '<div class="legend">' + Object.keys(TYPE_LABEL).filter(t => typeCount[t]).map(t => '<div><i style="background:' + (t === 'hall' ? 'var(--brand)' : t === 'lab' ? 'var(--blue)' : t === 'lecture' ? 'var(--amber)' : 'var(--line-strong)') + '"></i>' + typeLabel(t) + ' <b>' + typeCount[t] + '</b></div>').join('') + '</div></div></div>' +
  '</div>' +
  '<div class="grid-2" style="margin-top:14px">' +
    '<div class="panel"><div class="panel-head">' + icon('chart') + '<h2>أكثر القاعات استخداماً</h2></div>' +
      busiest.map(r => '<div class="bar-row" data-act="room" data-id="' + r.id + '" style="cursor:pointer"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(r.name) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + Math.round(r.lessonCount / maxLessons * 100) + '%"></div></div><span class="n">' + r.lessonCount + '</span></div>').join('') + '</div>' +
    '<div class="panel"><div class="panel-head">' + icon('users') + '<h2>المحاضرات حسب القسم</h2></div>' +
      depts.map(x => '<div class="bar-row"><span>' + esc(x.d) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + Math.round(x.n / maxDept * 100) + '%"></div></div><span class="n">' + x.n + '</span></div>').join('') + '</div>' +
  '</div>' +
  '<div class="panel" style="margin-top:14px"><div class="panel-head">' + icon('alert') + '<h2>بيانات تحتاج مراجعة</h2><span class="spacer"></span><span class="badge review">' + flagCount + '</span></div>' +
    '<p class="small muted">هذه السجلات إما أن قاعتها غير مذكورة في الجدول، أو أن اسم القاعة عام (معمل 1، 2، 3) أو يوجد تعارض محتمل. يرجى مراجعة إدارة الكلية لتأكيدها.</p>' +
    '<div class="table-wrap" style="margin-top:12px"><table class="tbl"><thead><tr><th>المادة</th><th>القاعة</th><th>اليوم</th><th>الوقت</th><th>الملاحظة</th></tr></thead><tbody>' +
    lessons.filter(needsReview).slice(0, 40).map(l =>
      '<tr><td>' + esc(l.course) + '</td><td>' + esc(l.roomName || 'غير محددة') + '</td><td>' + esc(l.day) + '</td><td style="direction:ltr;unicode-bidi:isolate">' + spanTime(l.slots) + '</td><td class="muted">' + esc((l.flags || []).join(' · ') || 'اسم قاعة غير مؤكد') + '</td></tr>'
    ).join('') + '</tbody></table></div></div>';
}

/* ------------------------------ الإعدادات ------------------------------ */
function viewSettings() {
  const m = State.data.meta;
  const theme = State.settings.theme;
  const ovCount = (function () { const ov = readJSON(LS.overrides, null); if (!ov) return 0; return Object.keys(ov.rooms || {}).length + Object.keys(ov.lessons || {}).length + (ov.extraLessons || []).length + (ov.extraRooms || []).length + (ov.removedLessons || []).length; })();
  return '' +
  '<div class="grid-2">' +
    '<div class="panel"><div class="panel-head">' + icon('sun') + '<h2>المظهر</h2></div>' +
      '<div class="seg" role="group" aria-label="المظهر">' +
        ['auto', 'light', 'dark'].map(t => '<button class="' + (theme === t ? 'active' : '') + '" data-act="set-theme" data-theme-opt="' + t + '">' + (t === 'auto' ? 'تلقائي' : t === 'light' ? 'فاتح' : 'داكن') + '</button>').join('') +
      '</div>' +
      '<p class="small muted" style="margin-top:12px">يتبع مظهر جهازك تلقائياً إن اخترت «تلقائي».</p></div>' +
    '<div class="panel"><div class="panel-head">' + icon('info') + '<h2>عن التطبيق</h2></div>' +
      '<div class="small" style="display:flex;flex-direction:column;gap:7px">' +
        '<div><span class="muted">الفصل:</span> <b>' + esc(m.semester || '—') + '</b></div>' +
        '<div><span class="muted">المصدر:</span> ' + esc(m.source || '—') + '</div>' +
        '<div><span class="muted">آخر تحديث للبيانات:</span> ' + esc(String(m.generatedAt || '').slice(0, 10)) + '</div>' +
        '<div><span class="muted">الإصدار:</span> ' + APP_VERSION + '</div>' +
        '<div><span class="muted">إعداد وتطوير:</span> <b>المهندس أحمد الداعي</b></div>' +
        '<div><span class="muted">عدد القاعات:</span> ' + State.rooms.length + ' · <span class="muted">المحاضرات:</span> ' + State.data.lessons.length + '</div>' +
      '</div></div>' +
  '</div>' +
  '<div class="panel" style="margin-top:14px"><div class="panel-head">' + icon('shield') + '<h2>البيانات والنسخ الاحتياطي</h2></div>' +
    '<div class="pill-row" style="margin-bottom:12px">' +
      '<button class="btn ghost sm" data-act="export-data">' + icon('download') + ' تصدير نسخة (JSON)</button>' +
      '<button class="btn ghost sm" data-act="import-data">' + icon('upload') + ' استيراد نسخة</button>' +
      '<button class="btn ghost sm" data-act="reset-overrides"' + (ovCount ? '' : ' disabled') + '>' + icon('refresh') + ' إلغاء تعديلاتي (' + ovCount + ')</button>' +
    '</div>' +
    '<p class="small muted">تُحفظ تعديلات لوحة الإدارة والنسخة المستوردة في هذا الجهاز فقط. لمشاركة تحديث مع كل المستخدمين، صدّر الملف وارفعه إلى قاعدة البيانات أو أرسله للمسؤول.</p></div>' +
  '<div class="panel" style="margin-top:14px"><div class="panel-head">' + icon('shield') + '<h2>خادم التطبيق — الحجوزات المشتركة</h2><span class="spacer"></span>' +
    (typeof srvChipHTML === 'function' ? srvChipHTML() : '') + '</div>' +
    '<p class="small muted">عند تشغيل الخادم تُحفظ الحجوزات مركزياً وتظهر على كل الأجهزة فوراً، وتُطبَّق تعديلات لوحة الإدارة على الجميع. وبدون خادم يعمل التطبيق محلياً كالمعتاد دون أي تعطّل.</p>' +
    '<div class="field" style="margin-top:10px"><label for="srv-url">عنوان الخادم (اختياري — اتركه فارغاً لاستخدام نفس الصفحة)</label>' +
      '<input id="srv-url" class="input" dir="ltr" placeholder="' + esc(srvDisplayUrl() || 'https://your-server.com') + '" value="' + esc(srvSavedUrl()) + '"></div>' +
    '<div class="pill-row" style="margin-top:10px">' +
      '<button class="btn primary sm" data-act="server-save">' + icon('check') + ' حفظ وربط</button>' +
      '<button class="btn ghost sm" data-act="server-test">' + icon('refresh') + ' اختبار الاتصال</button>' +
      '<button class="btn ghost sm" data-act="server-sync">' + icon('download') + ' مزامنة الآن</button>' +
    '</div>' +
    '<div class="small muted" style="margin-top:10px" data-srv-line>' + (typeof srvStatusLine === 'function' ? srvStatusLine() : '') + '</div>' +
    '<div class="tiny muted" style="margin-top:6px;direction:ltr;text-align:left;font-family:Consolas,monospace">' + esc(srvDisplayUrl() || '—') + '</div>' +
  '</div>' +
  '<div class="panel" style="margin-top:14px"><div class="panel-head">' + icon('badge') + '<h2>بوابة المندوبين</h2><span class="spacer"></span>' +
    (State.delegate ? '<span class="badge booked">مفتوحة</span>' : '<span class="badge neutral">مقفلة</span>') + '</div>' +
    '<p class="small muted">قسم خاص بمناديب الأقسام لحجز القاعات والاستفسار عنها، ومشاهدة التفاصيل الكاملة لأي حجز. الدخول بكلمة مرور يمنحها منشئ التطبيق' +
      (delegateIsDefault() ? ' — الافتراضية <span class="kbd">' + DEFAULT_DELEGATE_PW + '</span>' : '') + '.</p>' +
    '<div class="pill-row" style="margin-top:12px">' +
      '<button class="btn primary sm" data-act="nav" data-route="delegate">' + icon(State.delegate ? 'badge' : 'key') + ' ' + (State.delegate ? 'فتح بوابة المندوبين' : 'الدخول إلى بوابة المندوبين') + '</button>' +
      (isAdmin() ? '<button class="btn ghost sm" data-act="delegate-pw">' + icon('key') + ' تغيير كلمة مرور المندوبين</button>' : '') +
    '</div>' +
    '<div class="small muted" style="margin-top:10px">' + State.bookings.length + ' حجز مسجّل' + (SRV.online ? ' — مشترك عبر الخادم' : ' على هذا الجهاز') + '.</div></div>' +
  '<div class="panel" style="margin-top:14px"><div class="panel-head">' + icon('shield') + '<h2>لوحة الإدارة</h2><span class="spacer"></span>' +
    (State.admin ? '<span class="badge">مفعّلة</span>' : '<span class="badge neutral">مقفلة</span>') + '</div>' +
    '<p class="small muted">تعديل القاعات والجداول متاح للمسؤول فقط بعد إدخال كلمة المرور. جميع التعديلات تُسجَّل ولا تؤثر على بقية المستخدمين حتى تنشرها.</p>' +
    '<div class="pill-row" style="margin-top:12px">' +
      (State.admin ? '<button class="btn primary sm" data-act="nav" data-route="admin">' + icon('settings') + ' فتح لوحة الإدارة</button><button class="btn ghost sm" data-act="admin-logout">' + icon('lock') + ' خروج</button>'
        : '<button class="btn primary sm" data-act="admin-login">' + icon('lock') + ' دخول المسؤول</button>') +
    '</div></div>' +
  '<p class="small muted" style="margin-top:16px;text-align:center">صُنع لخدمة طلبة كلية الهندسة — جامعة صنعاء · البيانات مستخرجة من الجدول الرسمي للفصل الثاني 2026/2027.</p>';
}
