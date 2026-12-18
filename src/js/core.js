/* =====================================================================
   القاعات الذكية — النواة: البيانات، الأدوات، حساب حالة القاعات
   ===================================================================== */
'use strict';

const APP_VERSION = '1.4.0';
const DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
const ALL_DAYS = DAYS.concat(['الجمعة']);
const TYPE_LABEL = { hall: 'قاعة', lecture: 'مدرج', lab: 'معمل', drawing: 'مرسم', workshop: 'ورشة', location: 'موقع' };
const TYPE_ICON = { hall: 'door', lecture: 'presentation', lab: 'flask', drawing: 'pencil', workshop: 'wrench', location: 'pin' };
const LS = {
  data: 'sanaa.rooms.data.v1',
  overrides: 'sanaa.rooms.overrides.v1',
  favs: 'sanaa.rooms.favs.v1',
  settings: 'sanaa.rooms.settings.v1',
  admin: 'sanaa.rooms.admin.v1',
  reports: 'sanaa.rooms.reports.v1',
  bookings: 'sanaa.rooms.bookings.v1',
  delegate: 'sanaa.rooms.delegate.v1'
};

/* ---------------------------- icons ---------------------------- */
const ICONS = {
  logo: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/><path d="M9 10h.01"/><path d="M15 10h.01"/>',
  home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M9 22V12h6v10"/>',
  search: '<circle cx="11" cy="11" r="7.5"/><path d="m21 21-4.3-4.3"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  star: '<path d="m12 2.6 2.9 6 6.6 1-4.8 4.5 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.6l6.6-1Z"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 16v-4"/><path d="M12 16V7"/><path d="M17 16v-6"/>',
  settings: '<path d="M4 21v-6"/><path d="M4 11V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-4"/><path d="M20 13V3"/><circle cx="4" cy="13" r="2"/><circle cx="12" cy="10" r="2"/><circle cx="20" cy="15" r="2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/>',
  door: '<path d="M18 20V6a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v14"/><path d="M2 20h20"/><path d="M14 12v.01"/>',
  doorOpen: '<path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.6v16.3"/><path d="M13 4.6 8 6v15"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9"/><path d="M16 3.1a4 4 0 0 1 0 7.8"/>',
  flask: '<path d="M9 2h6"/><path d="M10 2v6.5L4.6 18a2 2 0 0 0 1.7 3h11.4a2 2 0 0 0 1.7-3L14 8.5V2"/><path d="M7 15h10"/>',
  presentation: '<path d="M2 4h20"/><path d="M4 4v11a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V4"/><path d="m7 21 5-5 5 5"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
  building: '<path d="M6 22V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v18"/><path d="M2 22h20"/><path d="M10 6h1"/><path d="M13 6h1"/><path d="M10 10h1"/><path d="M13 10h1"/><path d="M10 14h1"/><path d="M13 14h1"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  wrench: '<path d="M14.7 6.3a4 4 0 0 0 5.3 5.3l2.7 2.7a1 1 0 0 1 0 1.4l-2 2a1 1 0 0 1-1.4 0l-2.7-2.7a4 4 0 0 1-5.3-5.3"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8Z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  alert: '<path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-5"/><path d="M12 8h.01"/>',
  menu: '<path d="M3 6h18"/><path d="M3 12h18"/><path d="M3 18h18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.9 4.9 1.4 1.4"/><path d="m17.7 17.7 1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m4.9 19.1 1.4-1.4"/><path d="m17.7 6.3 1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  clockFast: '<path d="M12 6v6l4 2"/><circle cx="12" cy="12" r="9"/><path d="M2 4h4"/>',
  layers: '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  flag: '<path d="M4 22V4h11l-1 4h6l-2 5 2 5H10l-1-4H4"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/>',
  badge: '<rect x="2" y="4" width="20" height="16" rx="2.5"/><circle cx="8.5" cy="10.5" r="2.4"/><path d="M4.6 17.4c.8-1.7 2.2-2.6 3.9-2.6s3.1.9 3.9 2.6"/><path d="M14.5 9.5h4.5"/><path d="M14.5 13h4.5"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .8 2.9a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.5c.9.4 1.9.7 2.9.8a2 2 0 0 1 1.7 2Z"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3"/><path d="m17 5 3 3"/><path d="m14 8 3 3"/>',
  clipboard: '<rect x="8" y="2" width="8" height="4" rx="1.2"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6"/><path d="M9 16h4"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4"/><path d="m15.4 6.5-6.8 4"/>'
};

function icon(name, cls) {
  const p = ICONS[name] || ICONS.info;
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"' + (cls ? ' class="' + cls + '"' : '') + ' aria-hidden="true">' + p + '</svg>';
}

/* ---------------------------- utils ---------------------------- */
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const uniq = a => Array.from(new Set(a));
const groupBy = (arr, key) => arr.reduce((m, x) => { (m[key(x)] = m[key(x)] || []).push(x); return m; }, {});
const norm = s => String(s || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase();

function readJSON(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
}
function writeJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
}
function toast(msg, kind) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.className = 'toast show' + (kind === 'error' ? ' error' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.className = 'toast' + (kind === 'error' ? ' error' : ''); }, 2600);
}

/* ---------------------------- time ---------------------------- */
const SLOTS = (window.SANAA_DATA && window.SANAA_DATA.meta.slots) || [];
const DAY_SLOT_FIRST = 8 * 60;

function slotOf(date) {
  const mins = date.getHours() * 60 + date.getMinutes();
  const idx = Math.floor((mins - DAY_SLOT_FIRST) / 60) + 1;
  return { slot: clamp(idx, 1, SLOTS.length || 10), index: idx, before: mins < DAY_SLOT_FIRST, after: mins >= DAY_SLOT_FIRST + (SLOTS.length || 10) * 60 };
}
function dayNameOf(date) {
  const map = { 6: 'السبت', 0: 'الأحد', 1: 'الاثنين', 2: 'الثلاثاء', 3: 'الأربعاء', 4: 'الخميس', 5: 'الجمعة' };
  return map[date.getDay()];
}
function arabicDate(date) {
  try {
    return date.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch (e) { return date.toLocaleDateString(); }
}
function slotTime(n) {
  const s = SLOTS.find(x => x.n === n);
  return s ? s.start + ' – ' + s.end : '';
}
function spanTime(slots) {
  if (!slots || !slots.length) return '';
  const a = SLOTS.find(x => x.n === Math.min.apply(null, slots));
  const b = SLOTS.find(x => x.n === Math.max.apply(null, slots));
  return a && b ? a.start + ' – ' + b.end : '';
}
function spanCount(slots) { return slots && slots.length ? Math.max.apply(null, slots) - Math.min.apply(null, slots) + 1 : 0; }

/* ---------------------------- state ---------------------------- */
const State = {
  data: { meta: {}, rooms: [], lessons: [] },
  rooms: [],
  roomById: {},
  lessonsByRoomDay: {},
  favs: new Set(readJSON(LS.favs, []) || []),
  settings: Object.assign({ theme: 'auto', mode: 'now', hideEmpty: false, typeFilter: 'all', density: 'comfortable', serverUrl: '' }, readJSON(LS.settings, {}) || {}),
  reports: readJSON(LS.reports, []) || [],
  bookings: readJSON(LS.bookings, []) || [],
  view: { day: null, slot: null, query: '', type: 'all', dept: 'all', level: 'all', building: 'all', timetableRoom: '', timetableMode: 'room', delegateTab: 'book', delegateDay: null, delegateFrom: 1, delegateTo: 2, delegateRoom: '', delegateSlot: 1, delegateQuery: '', delegateBuilding: 'all' },
  admin: false,
  delegate: false
};

function saveSettings() { writeJSON(LS.settings, State.settings); }

function applyOverrides(base) {
  const ov = readJSON(LS.overrides, null);
  const data = { meta: Object.assign({}, base.meta), rooms: base.rooms.slice(), lessons: base.lessons.slice() };
  if (!ov) return data;
  if (ov.rooms) {
    data.rooms = data.rooms.map(r => (ov.rooms[r.id] ? Object.assign({}, r, ov.rooms[r.id]) : r));
  }
  if (ov.lessons) {
    data.lessons = data.lessons.map(l => (ov.lessons[l.id] ? Object.assign({}, l, ov.lessons[l.id]) : l));
  }
  if (Array.isArray(ov.removedRooms) && ov.removedRooms.length) {
    data.rooms = data.rooms.filter(r => ov.removedRooms.indexOf(r.id) === -1);
    data.lessons = data.lessons.filter(l => ov.removedRooms.indexOf(l.roomId) === -1);
  }
  if (Array.isArray(ov.removedLessons) && ov.removedLessons.length) {
    data.lessons = data.lessons.filter(l => ov.removedLessons.indexOf(l.id) === -1);
  }
  if (Array.isArray(ov.extraRooms) && ov.extraRooms.length) data.rooms = data.rooms.concat(ov.extraRooms);
  if (Array.isArray(ov.extraLessons) && ov.extraLessons.length) data.lessons = data.lessons.concat(ov.extraLessons);
  if (ov.meta) Object.assign(data.meta, ov.meta);
  return data;
}

function rebuildIndexes() {
  const byName = {};
  State.rooms = State.data.rooms.map(r => {
    byName[r.name] = r;
    return Object.assign({}, r);
  });
  State.roomById = {};
  State.rooms.forEach(r => { State.roomById[r.id] = r; });
  State.lessonsByRoomDay = {};
  State.data.lessons.forEach(l => {
    if (!l.roomId) {
      const r = byName[l.roomName];
      if (r) l.roomId = r.id;
    }
    if (!l.roomId) return;
    const k = l.roomId + '|' + l.day;
    (State.lessonsByRoomDay[k] = State.lessonsByRoomDay[k] || []).push(l);
  });
  Object.keys(State.lessonsByRoomDay).forEach(k => {
    State.lessonsByRoomDay[k].sort((a, b) => Math.min.apply(null, a.slots) - Math.min.apply(null, b.slots));
  });
  // per-room aggregates
  State.rooms.forEach(r => {
    const mine = State.data.lessons.filter(l => l.roomId === r.id);
    r.lessonCount = mine.length;
    r.flagged = mine.filter(needsReview).length;
    r.levelSet = uniq(mine.map(l => l.level).filter(Boolean));
    r.deptSet = uniq(mine.map(l => l.dept).filter(Boolean));
    r.courseCount = uniq(mine.map(l => l.course)).length;
    /* نص بحث مُطبَّع مسبقاً: الاسم + المبنى + الأقسام + المستويات + المواد */
    r._courses = uniq(mine.map(l => l.course).filter(Boolean)).join(' ');
    r._normName = norm(r.name);
    r._normText = norm([r.name, r.building, r.typeLabel || typeLabel(r.type), r.deptSet.join(' '), r.levelSet.join(' '), r._courses].join(' '));
  });
  State.favs = new Set(Array.from(State.favs).filter(id => State.roomById[id]));
}

function loadData() {
  const base = window.SANAA_DATA;
  if (!base || !base.rooms) throw new Error('لم يتم تحميل بيانات الجدول');
  State.data = applyOverrides(base);
  rebuildIndexes();
}

/* ---------------------------- queries ---------------------------- */
function needsReview(l) { return l.status === 'review' || l.confidence === 'review'; }
function mediumConfidence(l) { return l.confidence === 'medium'; }

/* بحث فوري مرتّب: أدق تطابق أولاً (اسم → مبنى/قسم → مادة) */
function searchRooms(q, opts) {
  const o = opts || {};
  const nq = norm(q);
  const terms = nq ? nq.split(' ').filter(Boolean) : [];
  const out = [];
  for (const r of State.rooms) {
    if (r.hidden) continue;
    if (o.type && o.type !== 'all' && r.type !== o.type) continue;
    if (o.building && o.building !== 'all' && r.building !== o.building) continue;
    let score = 0;
    if (!terms.length) score = 1;
    else {
      const all = r._normText || norm(r.name);
      if (!terms.every(t => all.indexOf(t) !== -1)) continue;
      const nn = r._normName || norm(r.name);
      if (nn === nq) score = 120;
      else if (nn.indexOf(nq) === 0) score = 95;
      else if (nn.indexOf(nq) !== -1) score = 80;
      else if (terms.every(t => nn.indexOf(t) !== -1)) score = 70;
      else if (norm(r.building || '').indexOf(nq) !== -1) score = 45;
      else score = 25;
    }
    out.push({ r, score });
  }
  out.sort((a, b) => b.score - a.score || a.r.name.localeCompare(b.r.name, 'ar'));
  return out.map(x => x.r);
}

function lessonsIn(roomId, day) {  return State.lessonsByRoomDay[roomId + '|' + day] || [];
}
function lessonsAt(roomId, day, slot) {
  return lessonsIn(roomId, day).filter(l => l.slots.indexOf(slot) !== -1);
}
function roomStatus(roomId, day, slot) {
  if (!slot) return { state: 'free', lessons: [], bookings: [], until: '', nextFree: 0 };
  const here = lessonsAt(roomId, day, slot);
  const bks = typeof bookingsAt === 'function' ? bookingsAt(roomId, day, slot) : [];
  if (!here.length) {
    if (bks.length) {
      const end = Math.max.apply(null, bks.flatMap(b => b.slots));
      const endSlot = SLOTS.find(s => s.n === end);
      return { state: 'booked', lessons: [], bookings: bks, until: endSlot ? endSlot.end : '', nextFree: nextFreeSlot(roomId, day, slot), conflict: false };
    }
    return { state: 'free', lessons: [], bookings: [], until: '' };
  }
  const review = here.some(needsReview);
  const end = Math.max.apply(null, here.flatMap(l => l.slots));
  const endSlot = SLOTS.find(s => s.n === end);
  return {
    state: review ? 'review' : 'busy',
    lessons: here,
    bookings: bks,
    conflict: bks.length > 0,
    until: endSlot ? endSlot.end : '',
    nextFree: nextFreeSlot(roomId, day, slot)
  };
}
function nextFreeSlot(roomId, day, slot) {
  for (let n = slot + 1; n <= SLOTS.length; n++) {
    if (!lessonsAt(roomId, day, n).length && !(typeof bookingsAt === 'function' && bookingsAt(roomId, day, n).length)) return n;
  }
  return 0;
}
function freeRooms(day, slot, opts) {
  const o = opts || {};
  const q = o.query ? norm(o.query) : '';
  return State.rooms.filter(r => {
    if (r.hidden) return false;
    if (o.type && o.type !== 'all' && r.type !== o.type) return false;
    if (o.dept && o.dept !== 'all' && r.deptSet.indexOf(o.dept) === -1) return false;
    if (o.level && o.level !== 'all' && r.levelSet.indexOf(o.level) === -1) return false;
    if (o.building && o.building !== 'all' && r.building !== o.building) return false;
    if (q && (r._normText || norm(r.name + ' ' + r.building)).indexOf(q) === -1) return false;
    if (typeof bookingsAt === 'function' && bookingsAt(r.id, day, slot).length) return false;
    return lessonsAt(r.id, day, slot).length === 0;
  });
}
function busyRooms(day, slot, opts) {
  const o = opts || {};
  return State.rooms.filter(r => {
    if (r.hidden) return false;
    if (o.type && o.type !== 'all' && r.type !== o.type) return false;
    if (typeof bookingsAt === 'function' && bookingsAt(r.id, day, slot).length) return true;
    return lessonsAt(r.id, day, slot).length > 0;
  });
}
function dayLoad(day) {
  let busy = 0;
  State.rooms.forEach(r => SLOTS.forEach(s => { if (lessonsAt(r.id, day, s.n).length) busy++; }));
  return busy;
}

/* ---------------------------- favorites ---------------------------- */
function isFav(id) { return State.favs.has(id); }
function toggleFav(id) {
  if (State.favs.has(id)) State.favs.delete(id); else State.favs.add(id);
  writeJSON(LS.favs, Array.from(State.favs));
}

/* ---------------------------- boot ---------------------------- */
function bootData() {
  const cached = readJSON(LS.data, null);
  const remote = window.SANAA_DATA || null;
  const useRemote = remote && (!cached || String(remote.meta.generatedAt) >= String(cached.meta.generatedAt || ''));
  window.SANAA_DATA = useRemote ? remote : (cached || remote);
  writeJSON(LS.data, window.SANAA_DATA);
  loadData();
}

