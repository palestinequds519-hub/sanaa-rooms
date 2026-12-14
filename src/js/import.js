/* =====================================================================
   استيراد الجدول والقاعات — لوحة المسؤول
   يدعم: Excel (.xlsx) · CSV/TSV · JSON · Word (.docx) · HTML · لصق مباشر
   يعمل كاملاً داخل الجهاز (بدون إنترنت)، ويُنشر على الخادم عند توفره.
   ===================================================================== */
'use strict';

const IMP_MAX_BYTES = 15 * 1024 * 1024;
const IMP_STATE = { data: null, summary: null, fileName: '', skipped: [] };

/* ---------------------------- أدوات عامة ---------------------------- */
function impDigits(s) {
  return String(s == null ? '' : s)
    .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0));
}
function impClean(s) {
  return impDigits(String(s == null ? '' : s))
    .replace(/\u00A0/g, ' ')
    .replace(/\u200f|\u200e/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}
function impUniq(a) { return Array.from(new Set(a)); }

const IMP_DAY_MAP = {
  'السبت': 'السبت', 'سبت': 'السبت', 'sat': 'السبت', 'saturday': 'السبت',
  'الاحد': 'الأحد', 'احد': 'الأحد', 'sun': 'الأحد', 'sunday': 'الأحد',
  'الاثنين': 'الاثنين', 'اثنين': 'الاثنين', 'mon': 'الاثنين', 'monday': 'الاثنين',
  'الثلاثاء': 'الثلاثاء', 'ثلاثاء': 'الثلاثاء', 'tue': 'الثلاثاء', 'tues': 'الثلاثاء', 'tuesday': 'الثلاثاء',
  'الاربعاء': 'الأربعاء', 'اربعاء': 'الأربعاء', 'wed': 'الأربعاء', 'wednesday': 'الأربعاء',
  'الخميس': 'الخميس', 'خميس': 'الخميس', 'thu': 'الخميس', 'thur': 'الخميس', 'thursday': 'الخميس',
  'الجمعه': 'الجمعة', 'جمعه': 'الجمعة', 'fri': 'الجمعة', 'friday': 'الجمعة'
};
function impDay(v) {
  const n = norm(String(v || '').replace(/^يوم\s+/, '').replace(/[^\u0621-\u064Aa-z]/g, ''));
  return IMP_DAY_MAP[n] || '';
}

function impToMin(v) {
  if (v == null || v === '') return NaN;
  if (typeof v === 'number') {
    if (v > 0 && v < 1) return Math.round(v * 1440);
    if (v >= 0 && v <= 24) return Math.round(v * 60);
    if (v >= 100 && v <= 2400) return Math.floor(v / 100) * 60 + (v % 100);
    return NaN;
  }
  let s = impDigits(v).trim();
  if (!s) return NaN;
  if (/^\d+\.\d+$/.test(s)) {
    const f = parseFloat(s);
    if (f > 0 && f < 1) return Math.round(f * 1440);
  }
  let m = s.match(/(\d{1,2})\s*[:.٫]\s*(\d{1,2})/);
  if (m) {
    let h = +m[1], mi = +m[2];
    if (/م\s*$|pm/i.test(s) && h < 12) h += 12;
    if (h >= 0 && h < 24 && mi >= 0 && mi < 60) return h * 60 + mi;
  }
  m = s.match(/(\d{1,2})/);
  if (m) {
    let h = +m[1];
    if (/م\s*$|pm/i.test(s) && h < 12) h += 12;
    if (h >= 0 && h <= 24) return h * 60;
  }
  return NaN;
}
function impSlotsFromRange(from, to) {
  let a = from, b = to;
  if (isNaN(a) && isNaN(b)) return [];
  if (isNaN(a)) a = b - 60;
  if (isNaN(b)) b = a + 60;
  if (b <= a) b = a + 60;
  const out = [];
  SLOTS.forEach(s => {
    const x = impToMin(s.start), y = impToMin(s.end);
    if (x < b && y > a) out.push(s.n);
  });
  return out;
}
function impSlotsFromValue(v) {
  if (Array.isArray(v)) {
    return impUniq(v.map(Number).filter(n => n >= 1 && n <= SLOTS.length)).sort((a, b) => a - b);
  }
  const s = impClean(v);
  if (!s) return [];
  const slotWord = s.match(/(?:الحصة|حصة|الحصص|period|slot)\s*[#:]?\s*(\d{1,2})/i);
  if (slotWord) {
    const n = +slotWord[1];
    if (n >= 1 && n <= SLOTS.length) return [n];
  }
  if (/^[\d\s,،+]+$/.test(s)) {
    const nums = impUniq((s.match(/\d{1,2}/g) || []).map(Number).filter(n => n >= 1 && n <= SLOTS.length));
    if (nums.length) return nums.sort((a, b) => a - b);
  }
  const range = s.split(/\s*(?:-|–|—|~|إلى|الى|to)\s*/i).filter(Boolean);
  if (range.length >= 2) {
    const a = impToMin(range[0]), b = impToMin(range[range.length - 1]);
    const slots = impSlotsFromRange(a, b);
    if (slots.length) return slots;
  }
  const one = impToMin(s);
  if (!isNaN(one)) return impSlotsFromRange(one, one + 60);
  return [];
}

/* ---------------------------- أنواع القاعات ---------------------------- */
function impGuessType(name) {
  const n = norm(name);
  if (n.indexOf('معمل') !== -1 || n.indexOf('مختبر') !== -1) return 'lab';
  if (n.indexOf('ورشه') !== -1) return 'workshop';
  if (n.indexOf('مدرج') !== -1) return 'lecture';
  if (n.indexOf('مرسم') !== -1) return 'drawing';
  return 'hall';
}
function impGuessBuilding(name) {
  const m = String(name || '').match(/(مبنى\s+[^\n\-–—]+)/);
  if (m) return m[1].trim();
  return '';
}
function impRoomKey(name) {
  return norm(String(name || ''))
    .replace(/[\\/|()\[\]{}.,:;،؛]/g, ' ')
    .replace(/\b(قاعة|القاعة|مدرج|معمل|ورشة|مرسم|قاعه)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* ---------------------------- JSON ---------------------------- */
function impNormalizeRoom(r, i) {
  const name = impClean(r && (r.name || r.roomName || r.title));
  const type = ['hall', 'lecture', 'lab', 'drawing', 'workshop', 'location'].indexOf(r && r.type) !== -1
    ? r.type : impGuessType(name);
  return {
    id: String((r && r.id) || ('r' + String(i + 1).padStart(3, '0'))),
    name: name,
    type: type,
    typeLabel: (r && r.typeLabel) || TYPE_LABEL[type] || 'قاعة',
    building: impClean((r && r.building) || impGuessBuilding(name)),
    confidence: (r && r.confidence) || 'high',
    note: (r && r.note) || '',
    lessonCount: Number(r && r.lessonCount) || 0,
    issueCount: Number(r && r.issueCount) || 0
  };
}
function impNormalizeLesson(l, i) {
  const slots = impSlotsFromValue(l.slots != null ? l.slots : (l.time != null ? l.time : ''));
  const day = impDay(l.day);
  return {
    id: String(l.id || ('l' + Date.now().toString(36) + i)),
    day: day || impClean(l.day),
    slots: slots,
    course: impClean(l.course || l.title || l.name || l.subject),
    teacher: impClean(l.teacher || l.instructor || l.doctor || l.mohadher),
    roomId: impClean(l.roomId),
    roomName: impClean(l.roomName || l.room || l.hall),
    program: impClean(l.program || l.programName),
    level: impClean(l.level),
    dept: impClean(l.dept || l.department),
    sourcePage: l.sourcePage || null,
    confidence: l.confidence || 'high',
    status: l.status || 'ok',
    flags: Array.isArray(l.flags) ? l.flags.slice() : []
  };
}
function impParseJSON(text, name) {
  let o = JSON.parse(text);
  if (o && o.dataset) o = o.dataset;
  if (o && o.data && Array.isArray(o.data.lessons)) o = o.data;
  let rooms = [], lessons = [], meta = null;
  if (Array.isArray(o)) {
    lessons = o;
  } else if (o && Array.isArray(o.lessons)) {
    lessons = o.lessons;
    rooms = Array.isArray(o.rooms) ? o.rooms : [];
    meta = o.meta || null;
  } else {
    throw new Error('ملف JSON لا يحتوي قائمة محاضرات (lessons)');
  }
  const nr = rooms.map(impNormalizeRoom).filter(r => r.name);
  const nl = lessons.map(impNormalizeLesson).filter(l => l.course || l.roomName);
  if (!nl.length) throw new Error('لم أجد أي محاضرة صالحة في ملف JSON');
  return { rooms: nr, lessons: nl, meta: meta, full: nr.length > 0, skipped: [], sourceName: name };
}

/* ---------------------------- CSV / TSV ---------------------------- */
function impParseDelimitedText(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  const sample = text.split(/\r?\n/).slice(0, 8).join('\n');
  let best = ',', bestN = -1;
  [['\t', 80], [',', 1], [';', 1], ['|', 1]].forEach(([d, w]) => {
    const n = (sample.split(d).length - 1) * w;
    if (n > bestN) { bestN = n; best = d; }
  });
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === best) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(impClean));
}

/* ---------------------------- HTML ---------------------------- */
function impParseHTML(text) {
  const doc = new DOMParser().parseFromString(String(text || ''), 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));
  if (!tables.length) throw new Error('لم أجد جدولاً في ملف HTML');
  const rows = [];
  tables.forEach(t => {
    Array.from(t.querySelectorAll('tr')).forEach(tr => {
      const cells = Array.from(tr.querySelectorAll('th,td')).map(td => impClean(td.innerText || td.textContent));
      if (cells.length) rows.push(cells);
    });
  });
  return rows;
}

/* ---------------------------- فك ZIP (xlsx / docx) ---------------------------- */
async function impUnzip(buf) {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  let eocd = -1;
  const stop = Math.max(0, u8.length - 65558);
  for (let i = u8.length - 22; i >= stop; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('الملف ليس حزمة ZIP صالحة (تأكد أنه xlsx أو docx)');
  const count = dv.getUint16(eocd + 10, true);
  const cdOff = dv.getUint32(eocd + 16, true);
  const entries = [];
  let p = cdOff;
  for (let i = 0; i < count; i++) {
    if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const compSize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localOff = dv.getUint32(p + 42, true);
    const name = new TextDecoder('utf-8').decode(u8.subarray(p + 46, p + 46 + nameLen));
    entries.push({ name: name, method: method, compSize: compSize, localOff: localOff });
    p += 46 + nameLen + extraLen + commentLen;
  }
  const decoder = new TextDecoder('utf-8');
  const out = {};
  for (const ent of entries) {
    if (!/\.(xml|rels)$/i.test(ent.name)) continue;
    const lnameLen = dv.getUint16(ent.localOff + 26, true);
    const lextraLen = dv.getUint16(ent.localOff + 28, true);
    const start = ent.localOff + 30 + lnameLen + lextraLen;
    const comp = u8.subarray(start, start + ent.compSize);
    let raw = comp;
    if (ent.method === 8) {
      if (typeof DecompressionStream !== 'function') {
        throw new Error('هذا الجهاز لا يدعم قراءة ملفات Excel — صدّر الجدول كـ CSV');
      }
      const ds = new DecompressionStream('deflate-raw');
      const stream = new Blob([comp]).stream().pipeThrough(ds);
      raw = new Uint8Array(await new Response(stream).arrayBuffer());
    } else if (ent.method !== 0) {
      continue;
    }
    out[ent.name] = decoder.decode(raw);
  }
  return out;
}

function impXmlUnescape(s) {
  return String(s || '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n))
    .replace(/_x000D_/g, '\n')
    .replace(/_x000A_/g, '\n');
}
function impXmlTexts(xml) {
  const out = [];
  const re = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let m;
  while ((m = re.exec(xml))) out.push(impXmlUnescape(m[1]));
  return out.join('');
}
function impColIndex(ref) {
  const m = String(ref || '').match(/^([A-Z]+)/i);
  if (!m) return -1;
  let n = 0;
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

async function impParseXlsx(buf, name) {
  const files = await impUnzip(buf);
  const sharedXml = files['xl/sharedStrings.xml'] || '';
  const shared = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let sm;
  while ((sm = siRe.exec(sharedXml))) shared.push(impXmlTexts(sm[1]));

  const relsXml = files['xl/_rels/workbook.xml.rels'] || '';
  const rels = {};
  const relRe = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g;
  let rm;
  while ((rm = relRe.exec(relsXml))) rels[rm[1]] = rm[2];

  const sheets = [];
  const wbXml = files['xl/workbook.xml'] || '';
  const shRe = /<sheet\b[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g;
  let shm;
  while ((shm = shRe.exec(wbXml))) sheets.push({ name: impXmlUnescape(shm[1]), target: rels[shm[2]] || '' });
  if (!sheets.length) {
    Object.keys(files).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort().forEach((k, i) => sheets.push({ name: 'ورقة ' + (i + 1), target: k }));
  }

  const allRows = [];
  for (const sheet of sheets) {
    let target = String(sheet.target || '').replace(/^\//, '');
    if (!target) target = 'worksheets/sheet' + (allRows.length + 1) + '.xml';
    if (!/^xl\//.test(target)) target = 'xl/' + target;
    const xml = files[target];
    if (!xml) continue;
    const rows = [];
    const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rw;
    while ((rw = rowRe.exec(xml))) {
      const row = [];
      const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
      let cm;
      while ((cm = cellRe.exec(rw[1]))) {
        const attrs = cm[1], inner = cm[2];
        const ref = (attrs.match(/\br="([^"]+)"/) || [])[1] || '';
        const type = (attrs.match(/\bt="([^"]+)"/) || [])[1] || '';
        const idx = impColIndex(ref);
        let val = '';
        if (type === 'inlineStr') val = impXmlTexts(inner);
        else {
          const vm = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
          val = vm ? impXmlUnescape(vm[1]) : '';
          if (type === 's') val = shared[+val] || '';
        }
        if (idx >= 0) row[idx] = impClean(val);
      }
      if (row.some(c => c)) rows.push(row);
    }
    rows.sheetName = sheet.name;
    allRows.push({ name: sheet.name, rows: rows });
  }
  if (!allRows.length) throw new Error('لم أجد أوراقاً قابلة للقراءة داخل ملف Excel');
  return allRows;
}

/* ---------------------------- DOCX ---------------------------- */
async function impParseDocx(buf) {
  const files = await impUnzip(buf);
  const xml = files['word/document.xml'];
  if (!xml) throw new Error('ملف Word لا يحتوي مستنداً قابلاً للقراءة');
  const tables = [];
  const tblRe = /<w:tbl\b[^>]*>([\s\S]*?)<\/w:tbl>/g;
  let tm;
  while ((tm = tblRe.exec(xml))) {
    const rows = [];
    const trRe = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
    let trm;
    while ((trm = trRe.exec(tm[1]))) {
      const cells = [];
      const tcRe = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
      let tcm;
      while ((tcm = tcRe.exec(trm[1]))) {
        const parts = [];
        const tRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
        let ttm;
        while ((ttm = tRe.exec(tcm[1]))) parts.push(impXmlUnescape(ttm[1]));
        cells.push(impClean(parts.join(' ')));
      }
      if (cells.length) rows.push(cells);
    }
    if (rows.length) tables.push(rows);
  }
  if (!tables.length) throw new Error('لم أجد جداول داخل ملف Word — أرسل الجدول كجدول أو استخدم Excel');
  return tables;
}

/* ---------------------------- التعرف على الأعمدة ---------------------------- */
function impHeaderField(v) {
  const n = norm(v).replace(/[^\u0621-\u064A0-9a-z]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!n) return '';
  const exact = {
    'يوم': 'day', 'اليوم': 'day', 'day': 'day',
    'وقت': 'time', 'الوقت': 'time', 'الساعه': 'time', 'الحصه': 'time', 'حصة': 'time',
    'الفتره': 'time', 'time': 'time', 'slot': 'time', 'period': 'time',
    'من': 'from', 'بدايه': 'from', 'بداية': 'from', 'start': 'from', 'from': 'from',
    'الى': 'to', 'إلى': 'to', 'الي': 'to', 'نهايه': 'to', 'نهاية': 'to', 'end': 'to', 'to': 'to',
    'ماده': 'course', 'الماده': 'course', 'اسم الماده': 'course', 'المحاضره': 'course',
    'النشاط': 'course', 'course': 'course', 'subject': 'course', 'lesson': 'course',
    'محاضر': 'teacher', 'المحاضر': 'teacher', 'استاذ': 'teacher', 'الاستاذ': 'teacher',
    'دكتور': 'teacher', 'المدرس': 'teacher', 'teacher': 'teacher', 'instructor': 'teacher', 'doctor': 'teacher',
    'قاعه': 'room', 'القاعه': 'room', 'المكان': 'room', 'room': 'room', 'hall': 'room', 'location': 'room',
    'مبنى': 'building', 'المبنى': 'building', 'building': 'building',
    'قسم': 'dept', 'القسم': 'dept', 'تخصص': 'dept', 'department': 'dept', 'dept': 'dept',
    'مستوى': 'level', 'المستوى': 'level', 'level': 'level', 'سنه': 'level', 'year': 'level',
    'برنامج': 'program', 'البرنامج': 'program', 'program': 'program',
    'حصص': 'slots', 'الحصص': 'slots', 'slots': 'slots',
    'نوع': 'type', 'النوع': 'type', 'type': 'type'
  };
  if (exact[n]) return exact[n];
  const rules = [
    ['course', 'course'], ['subject', 'course'], ['teacher', 'teacher'],
    ['instructor', 'teacher'], ['المحاضر', 'teacher'], ['اسم الماده', 'course'],
    ['القاعه', 'room'], ['المبنى', 'building'], ['البرنامج', 'program'],
    ['المستوى', 'level'], ['القسم', 'dept'], ['وقت', 'time'], ['اليوم', 'day'],
    ['الماده', 'course'], ['المحاضره', 'course'], ['الفتره', 'time'], ['الحصه', 'time']
  ];
  for (const [k, f] of rules) if (k && n.indexOf(k) !== -1) return f;
  return '';
}
function impDetectColumns(rows) {
  let best = { score: 0, idx: -1, map: {} };
  for (let i = 0; i < Math.min(rows.length, 8); i++) {
    const map = {};
    let score = 0;
    rows[i].forEach((c, j) => {
      const f = impHeaderField(c);
      if (f && map[f] == null) { map[f] = j; score++; }
    });
    if (score > best.score) best = { score: score, idx: i, map: map };
  }
  if (best.score >= 2) return best;
  return { score: 0, idx: -1, map: impGuessColumns(rows) };
}
function impGuessColumns(rows) {
  const roomNames = {};
  State.rooms.forEach(r => { roomNames[impRoomKey(r.name)] = 1; });
  const cols = [];
  const n = Math.min(rows.length, 60);
  let width = 0;
  for (let i = 0; i < n; i++) width = Math.max(width, rows[i].length);
  for (let j = 0; j < width; j++) {
    let day = 0, time = 0, room = 0, teacher = 0, level = 0, dept = 0, len = 0, cnt = 0;
    for (let i = 0; i < n; i++) {
      const v = rows[i][j];
      if (!v) continue;
      cnt++; len += v.length;
      if (impDay(v)) day++;
      if (/(\d{1,2}\s*[:.]\s*\d{1,2})|(\d{1,2}\s*(?:-|–|—|إلى|الى)\s*\d{1,2})|(الحصة\s*\d)/.test(v)) time++;
      if (roomNames[impRoomKey(v)] || /(قاعة|قاعه|مدرج|معمل|ورشة|ورشه|مرسم|مبنى)/.test(v)) room++;
      if (/^(د|م|أ|ا)\.?\s|دكتور|أستاذ|استاذ|مهندس/.test(v)) teacher++;
      if (/(الأول|الاول|الثاني|الثالث|الرابع|الخامس|مستوى|المستوى)/.test(v)) level++;
      if (/(مدني|معماري|حاسوب|كهرباء|ميكانيكا|صناعي|اتصالات|هندسة)/.test(v)) dept++;
    }
    if (!cnt) continue;
    cols.push({ j: j, day: day / cnt, time: time / cnt, room: room / cnt, teacher: teacher / cnt, level: level / cnt, dept: dept / cnt, avg: len / cnt });
  }
  const used = {};
  const map = {};
  const pick = (field, scoreKey, min) => {
    let best = null;
    cols.forEach(c => {
      if (used[c.j] || map[field] != null) return;
      if (best == null || c[scoreKey] > best[scoreKey]) best = c;
    });
    if (best && best[scoreKey] >= min) { map[field] = best.j; used[best.j] = 1; }
  };
  pick('day', 'day', 0.45);
  pick('time', 'time', 0.4);
  pick('room', 'room', 0.25);
  pick('teacher', 'teacher', 0.25);
  pick('level', 'level', 0.3);
  pick('dept', 'dept', 0.3);
  let courseCol = null;
  cols.forEach(c => {
    if (used[c.j]) return;
    if (!courseCol || c.avg > courseCol.avg) courseCol = c;
  });
  if (courseCol && courseCol.avg >= 3) map.course = courseCol.j;
  return map;
}

/* ---------------------------- صفوف → محاضرات ---------------------------- */
function impIsGrid(rows) {
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    let days = 0;
    rows[i].forEach(c => { if (impDay(c)) days++; });
    if (days >= 2) return i;
  }
  return -1;
}
function impCellParts(cell) {
  const parts = { course: '', teacher: '', roomName: '', program: '' };
  const lines = impClean(cell).split(/\n|•/).map(x => impClean(x)).filter(Boolean);
  if (!lines.length) return parts;
  const rest = [];
  lines.forEach(line => {
    if (!parts.roomName && (/(قاعة|قاعه|مدرج|معمل|ورشة|ورشه|مرسم|مبنى)/.test(line) || State.roomById && Object.keys(State.roomById).some(id => impRoomKey(State.roomById[id].name) === impRoomKey(line)))) {
      parts.roomName = line;
    } else if (!parts.teacher && /^(د|م|أ|ا)\.?\s|دكتور|أستاذ|استاذ|مهندس/.test(line)) {
      parts.teacher = line;
    } else rest.push(line);
  });
  if (!parts.roomName) {
    const m = cell.match(/(?:^|[-–—|])\s*(قاعة[^\n\-–—]+|قاعه[^\n\-–—]+|مدرج[^\n\-–—]+|معمل[^\n\-–—]+|ورشة[^\n\-–—]+|مرسم[^\n\-–—]+)\s*$/);
    if (m) parts.roomName = impClean(m[1]);
  }
  parts.course = rest[0] || '';
  parts.program = rest.slice(1).join(' · ');
  return parts;
}
function impParseGrid(rows, opts) {
  const hIdx = impIsGrid(rows);
  if (hIdx < 0) return null;
  const dayCols = [];
  rows[hIdx].forEach((c, j) => { const d = impDay(c); if (d) dayCols.push({ day: d, j: j }); });
  const lessons = [], skipped = [];
  for (let i = hIdx + 1; i < rows.length; i++) {
    const first = impClean(rows[i][0]);
    let slots = impSlotsFromValue(first);
    if (!slots.length) continue;
    dayCols.forEach(dc => {
      const cell = impClean(rows[i][dc.j]);
      if (!cell) return;
      const p = impCellParts(cell);
      const roomName = p.roomName || opts.room || '';
      if (!p.course && !roomName) return;
      if (!p.course) { skipped.push({ row: i + 1, reason: 'خلية بدون اسم مادة' }); return; }
      if (!roomName) { skipped.push({ row: i + 1, reason: 'قاعة غير معروفة (سمّ الورقة باسم القاعة)' }); return; }
      lessons.push({
        day: dc.day, slots: slots, course: p.course, teacher: p.teacher,
        roomName: roomName, building: opts.building || '', program: p.program,
        status: 'review', confidence: 'review', flags: ['استيراد تقريبي من شبكة']
      });
    });
  }
  if (!lessons.length) return null;
  return { lessons: lessons, skipped: skipped, grid: true, sheet: opts.room || '' };
}
function impRowsToLessons(rows, opts) {
  opts = opts || {};
  if (!rows || !rows.length) throw new Error('الملف فارغ');
  const grid = impParseGrid(rows, opts);
  if (grid) return grid;
  const det = impDetectColumns(rows);
  const map = det.map;
  if (map.day == null || (map.time == null && map.slots == null && map.from == null && map.to == null)) {
    throw new Error('لم أتعرف على الأعمدة. أضف صف عناوين مثل: اليوم | من | إلى | المادة | المحاضر | القاعة');
  }
  const lessons = [], skipped = [];
  const start = det.idx >= 0 ? det.idx + 1 : 0;
  for (let i = start; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !row.some(c => c)) continue;
    const get = f => map[f] != null ? impClean(row[map[f]]) : '';
    if (impHeaderField(get('day')) === 'day' || impHeaderField(get('course')) === 'course') continue;
    const day = impDay(get('day')) || impDay(opts.day);
    let slots = impSlotsFromValue(get('slots'));
    if (!slots.length) {
      if (get('from') || get('to')) slots = impSlotsFromRange(impToMin(get('from')), impToMin(get('to')));
      else slots = impSlotsFromValue(get('time'));
    }
    const course = get('course') || impClean(row[0]);
    const roomName = get('room') || opts.room || '';
    if (!course && !roomName) continue;
    if (!course) { skipped.push({ row: i + 1, reason: 'بدون اسم مادة' }); continue; }
    if (!roomName) { skipped.push({ row: i + 1, reason: 'بدون قاعة' }); continue; }
    if (!day) { skipped.push({ row: i + 1, reason: 'اليوم غير معروف' }); continue; }
    if (!slots.length) { skipped.push({ row: i + 1, reason: 'الوقت غير معروف' }); continue; }
    lessons.push({
      day: day, slots: slots, course: course, teacher: get('teacher'),
      roomName: roomName, building: get('building') || opts.building || '',
      dept: get('dept'), level: get('level'), program: get('program'),
      confidence: 'high', status: 'ok', flags: []
    });
  }
  if (!lessons.length) {
    throw new Error('لم أستخرج أي محاضرة صالحة. تحقق من صف العناوين وتنسيق الوقت (08:00 – 10:00).');
  }
  return { lessons: lessons, skipped: skipped, map: map, headerRow: det.idx + 1, grid: false };
}

/* ---------------------------- قراءة الملف ---------------------------- */
function impDecode(buf) {
  let t = new TextDecoder('utf-8').decode(buf).replace(/^\uFEFF/, '');
  if ((t.match(/\uFFFD/g) || []).length > 3) {
    try { t = new TextDecoder('windows-1256').decode(buf); } catch (e) { }
  }
  return t;
}
async function impLoadFile(file) {
  if (!file) return;
  if (file.size > IMP_MAX_BYTES) { toast('الملف كبير جداً (الحد 15 ميجابايت)', 'error'); return; }
  const name = file.name || '';
  const ext = (name.split('.').pop() || '').toLowerCase();
  toast('جارٍ قراءة الملف…');
  try {
    const buf = await file.arrayBuffer();
    let result = null;
    if (ext === 'xlsx' || ext === 'xlsm') {
      const sheets = await impParseXlsx(buf, name);
      result = impFromSheets(sheets, name);
    } else if (ext === 'docx') {
      const tables = await impParseDocx(buf);
      result = impFromSheets(tables.map((rows, i) => ({ name: 'جدول ' + (i + 1), rows: rows })), name);
    } else if (ext === 'xls') {
      const head = new Uint8Array(buf.slice(0, 8));
      if (head[0] === 0xD0 && head[1] === 0xCF) {
        throw new Error('ملف Excel قديم (xls). افتحه في Excel واحفظه بصيغة xlsx أو CSV ثم أعد المحاولة.');
      }
      result = impFromSheets([{ name: name, rows: impParseDelimitedText(impDecode(buf)) }], name);
    } else {
      const text = impDecode(buf);
      if (ext === 'json' || /^\s*[\[{]/.test(text)) result = impParseJSON(text, name);
      else if (ext === 'html' || ext === 'htm' || /<table/i.test(text)) result = impFromSheets([{ name: name, rows: impParseHTML(text) }], name);
      else result = impFromSheets([{ name: name, rows: impParseDelimitedText(text) }], name);
    }
    impAnalyze(result, name);
  } catch (e) {
    toast((e && e.message) || 'تعذّر قراءة الملف', 'error');
    impShowError((e && e.message) || 'تعذّر قراءة الملف');
  }
}
function impFromSheets(sheets, name) {
  let lessons = [], skipped = [], meta = null, map = null, grid = false;
  sheets.forEach(sheet => {
    const rows = Array.isArray(sheet) ? sheet : sheet.rows;
    const sname = Array.isArray(sheet) ? '' : (sheet.name || '');
    const isRoomSheet = sname && /(قاعة|قاعه|مدرج|معمل|ورشة|ورشه|مرسم)/.test(sname);
    try {
      const r = impRowsToLessons(rows, { room: isRoomSheet ? sname : '', building: isRoomSheet ? impGuessBuilding(sname) : '' });
      lessons = lessons.concat(r.lessons);
      skipped = skipped.concat(r.skipped || []);
      if (r.map) map = r.map;
      if (r.grid) grid = true;
    } catch (e) {
      if (sheets.length === 1) throw e;
      skipped.push({ row: 0, reason: 'ورقة «' + sname + '»: ' + e.message });
    }
  });
  if (!lessons.length) throw new Error('لم أستخرج أي محاضرة. تأكد من وجود صف عناوين وأعمدة اليوم/الوقت/المادة/القاعة.');
  return { rooms: [], lessons: lessons, meta: meta, full: false, skipped: skipped, sourceName: name, map: map, grid: grid };
}

/* ---------------------------- التحليل والدمج ---------------------------- */
function impMode() {
  const el = document.querySelector('input[name="impmode"]:checked');
  return el && el.value === 'merge' ? 'merge' : 'replace';
}
function impAnalyze(raw, name) {
  const mode = impMode();
  const cur = State.data;
  let rooms = [];
  const newRooms = [];
  const byId = {}, byKey = {};
  const existingKeys = {};
  cur.rooms.forEach(r => { existingKeys[impRoomKey(r.name)] = 1; });
  let nextRoom = 1;
  cur.rooms.forEach(r => {
    const m = String(r.id || '').match(/^r(\d+)$/);
    if (m) nextRoom = Math.max(nextRoom, +m[1] + 1);
  });
  (raw.rooms || []).forEach(r => {
    const m = String(r.id || '').match(/^r(\d+)$/);
    if (m) nextRoom = Math.max(nextRoom, +m[1] + 1);
  });

  function addRoom(r, isImported) {
    if (!r || !r.name) return null;
    const key = impRoomKey(r.name);
    if (byKey[key]) {
      if (isImported) {
        byKey[key].building = byKey[key].building || r.building;
        byKey[key].type = r.type || byKey[key].type;
        byKey[key].typeLabel = TYPE_LABEL[byKey[key].type] || byKey[key].typeLabel;
      }
      return byKey[key];
    }
    let id = String(r.id || '').trim();
    if (!id || byId[id]) id = 'r' + String(nextRoom++).padStart(3, '0');
    const type = r.type || impGuessType(r.name);
    const room = {
      id: id, name: impClean(r.name), type: type, typeLabel: TYPE_LABEL[type] || r.typeLabel || 'قاعة',
      building: impClean(r.building || impGuessBuilding(r.name)), confidence: r.confidence || 'high',
      note: r.note || '', lessonCount: 0, issueCount: 0
    };
    rooms.push(room); byId[room.id] = room; byKey[key] = room;
    if (!existingKeys[key]) newRooms.push(room);
    return room;
  }

  if (mode === 'merge' || !raw.full) {
    cur.rooms.forEach(r => addRoom(Object.assign({}, r), false));
  }
  (raw.rooms || []).forEach(r => addRoom(r, true));

  const lessons = [];
  const skipped = (raw.skipped || []).slice();
  raw.lessons.forEach((l, i) => {
    const course = impClean(l.course);
    const day = impDay(l.day);
    let room = l.roomId && byId[l.roomId] ? byId[l.roomId] : null;
    if (!room && l.roomName) room = addRoom({ name: l.roomName, building: l.building, type: l.type }, false);
    if (!course) { skipped.push({ row: i + 1, reason: 'بدون اسم مادة' }); return; }
    if (!room) { skipped.push({ row: i + 1, reason: 'بدون قاعة معروفة' }); return; }
    if (!day) { skipped.push({ row: i + 1, reason: 'اليوم غير معروف: ' + (l.day || '—') }); return; }
    const slots = impSlotsFromValue(l.slots);
    if (!slots.length) { skipped.push({ row: i + 1, reason: 'الوقت غير معروف' }); return; }
    lessons.push({
      id: l.id || ('l' + Date.now().toString(36) + i),
      day: day, slots: slots, course: course, teacher: impClean(l.teacher),
      roomName: room.name, roomId: room.id,
      program: impClean(l.program), level: impClean(l.level), dept: impClean(l.dept),
      sourcePage: l.sourcePage || null,
      confidence: l.confidence || 'high', status: l.status || 'ok',
      flags: Array.isArray(l.flags) ? l.flags.slice() : []
    });
  });

  const base = mode === 'merge' ? cur.lessons.slice() : [];
  const seen = {};
  const combined = [];
  base.concat(lessons).forEach(l => {
    const key = [l.id, l.day, (l.slots || []).join(','), l.roomId, norm(l.course), norm(l.teacher)].join('|');
    if (seen[key]) return;
    seen[key] = 1;
    combined.push(l);
  });

  /* كشف التعارضات: نفس القاعة + اليوم + الحصة */
  const occupied = {};
  const conflicts = {};
  combined.forEach(l => {
    (l.slots || []).forEach(n => {
      const k = l.roomId + '|' + l.day + '|' + n;
      if (occupied[k] && occupied[k] !== l) {
        [occupied[k], l].forEach(x => {
          x.status = 'review';
          x.confidence = 'review';
          x.flags = Array.isArray(x.flags) ? x.flags : [];
          if (x.flags.indexOf('تعارض') === -1) x.flags.push('تعارض');
          conflicts[x.id] = 1;
        });
      } else occupied[k] = l;
    });
  });

  rooms.forEach(r => { r.lessonCount = 0; r.issueCount = 0; });
  combined.forEach(l => {
    const r = byId[l.roomId];
    if (!r) return;
    r.lessonCount++;
    if (needsReview(l)) r.issueCount++;
  });

  const meta = Object.assign({}, (raw.full && raw.meta) ? raw.meta : cur.meta, {
    generatedAt: new Date().toISOString(),
    source: 'استيراد إداري — ' + (name || 'ملف'),
    roomCount: rooms.length,
    lessonCount: combined.length,
    conflictCount: Object.keys(conflicts).length
  });
  meta.app = meta.app || 'صنعاء الهندسية — القاعات الذكية';
  meta.semester = meta.semester || cur.meta.semester || '';
  meta.days = Array.isArray(meta.days) && meta.days.length ? meta.days : DAYS.slice();
  meta.slots = Array.isArray(meta.slots) && meta.slots.length ? meta.slots : SLOTS.map(s => ({ n: s.n, start: s.start, end: s.end }));

  const data = { meta: meta, rooms: rooms, lessons: combined };
  IMP_STATE.data = data;
  IMP_STATE.fileName = name;
  IMP_STATE.skipped = skipped;
  IMP_STATE.summary = {
    lessons: combined.length,
    rooms: rooms.length,
    newRooms: newRooms.length,
    conflicts: Object.keys(conflicts).length,
    skipped: skipped.length,
    mode: mode
  };
  impRenderPreview(combined, newRooms, skipped, conflicts, raw);
}

/* ---------------------------- المعاينة ---------------------------- */
function impPreviewHTML() {
  const d = IMP_STATE.data, s = IMP_STATE.summary;
  if (!d || !s) return '';
  const rows = d.lessons.slice(0, 8).map(l => {
    const r = d.rooms.find(x => x.id === l.roomId);
    return '<tr><td>' + esc(l.course) + '</td><td>' + esc(l.day) + '</td><td style="direction:ltr;unicode-bidi:isolate">' +
      esc(spanTime(l.slots)) + '</td><td>' + esc(r ? r.name : l.roomName) + '</td><td>' + esc(l.teacher || '—') + '</td></tr>';
  }).join('');
  const skip = IMP_STATE.skipped.slice(0, 8).map(x =>
    '<li>' + (x.row ? 'سطر ' + x.row + ': ' : '') + esc(x.reason) + '</li>').join('');
  return '<div class="imp-result">' +
    '<div class="imp-stats">' +
      '<span class="imp-stat ok"><b>' + s.lessons + '</b> محاضرة</span>' +
      '<span class="imp-stat"><b>' + s.rooms + '</b> قاعة</span>' +
      '<span class="imp-stat ' + (s.newRooms ? 'info' : '') + '"><b>' + s.newRooms + '</b> قاعة جديدة</span>' +
      '<span class="imp-stat ' + (s.conflicts ? 'warn' : 'ok') + '"><b>' + s.conflicts + '</b> تعارض</span>' +
      '<span class="imp-stat ' + (s.skipped ? 'warn' : '') + '"><b>' + s.skipped + '</b> متجاهل</span>' +
    '</div>' +
    (s.mode === 'replace' ? '<div class="install-note warn-note">' + icon('alert') + '<div>وضع <b>الاستبدال</b>: سيُستبدل جدول المحاضرات الحالي بالكامل. القاعات الحالية ستبقى وتُضاف الجديدة.</div></div>'
                          : '<div class="install-note ok-note">' + icon('check') + '<div>وضع <b>الدمج</b>: ستُضاف المحاضرات الجديدة إلى الجدول الحالي مع تجاهل التكرار.</div></div>') +
    '<div class="table-wrap"><table class="tbl"><thead><tr><th>المادة</th><th>اليوم</th><th>الوقت</th><th>القاعة</th><th>المحاضر</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="5" class="muted">لا توجد محاضرات صالحة</td></tr>') + '</tbody></table></div>' +
    (skip ? '<details class="imp-skips"><summary>أسطر لم تُستورد (' + IMP_STATE.skipped.length + ')</summary><ul>' + skip + '</ul></details>' : '') +
    '<div class="imp-confirm-row">' +
      '<button class="btn primary" data-act="imp-confirm">' + icon('check') + ' تطبيق الاستيراد</button>' +
      '<button class="btn ghost" data-act="imp-close">إلغاء</button>' +
    '</div></div>';
}
function impRenderPreview() {
  const box = document.getElementById('imp-preview');
  if (box) box.innerHTML = impPreviewHTML();
}
function impShowError(msg) {
  const box = document.getElementById('imp-preview');
  if (box) box.innerHTML = '<div class="install-note warn-note">' + icon('alert') + '<div>' + esc(msg) + '</div></div>';
}

/* ---------------------------- واجهة الاستيراد ---------------------------- */
function impModalBody() {
  return '<div class="imp">' +
    '<div class="imp-drop" id="imp-drop">' +
      '<div class="imp-drop-ico">' + icon('upload') + '</div>' +
      '<b>اسحب الملف هنا أو اضغط للاختيار</b>' +
      '<span>Excel (xlsx) · CSV · TSV · JSON · Word (docx) · HTML</span>' +
      '<button class="btn primary sm" data-act="imp-pick">' + icon('upload') + ' اختيار ملف</button>' +
      '<input type="file" id="imp-file" data-act="imp-file" accept=".json,.csv,.tsv,.txt,.xlsx,.xlsm,.docx,.html,.htm,.xls" hidden>' +
    '</div>' +
    '<div class="imp-or"><span>أو الصق الجدول من Excel مباشرة (Ctrl+V)</span></div>' +
    '<textarea id="imp-text" class="input" rows="4" placeholder="الصق هنا… أول سطر يجب أن يحتوي العناوين: اليوم، من، إلى، المادة، المحاضر، القاعة"></textarea>' +
    '<div class="imp-opts">' +
      '<label class="imp-radio"><input type="radio" name="impmode" value="replace" checked> <span>استبدال الجدول الحالي</span></label>' +
      '<label class="imp-radio"><input type="radio" name="impmode" value="merge"> <span>دمج وإضافة للموجود</span></label>' +
      '<span class="spacer"></span>' +
      '<button class="btn ghost sm" data-act="imp-template">' + icon('download') + ' نموذج CSV</button>' +
    '</div>' +
    '<div class="imp-actions">' +
      '<button class="btn primary" data-act="imp-parse">' + icon('search') + ' تحليل ومعاينة</button>' +
      '<button class="btn ghost" data-act="imp-close">إغلاق</button>' +
    '</div>' +
    '<div class="imp-hint">' + icon('info') + ' العناوين المقبولة: اليوم/day · من/إلى · الوقت · المادة · المحاضر · القاعة. الأوقات مثل 08:00 – 10:00 أو «الحصة 3».</div>' +
    '<div id="imp-preview"></div>' +
  '</div>';
}
function openImportModal() {
  if (typeof requireAdmin === 'function' && !requireAdmin()) return;
  IMP_STATE.data = null; IMP_STATE.summary = null; IMP_STATE.skipped = [];
  openModal({
    title: 'استيراد الجدول والقاعات',
    sub: 'Excel · CSV · JSON · Word · HTML · لصق مباشر — مع معاينة قبل التطبيق',
    wide: true,
    body: impModalBody(),
    actions: []
  });
  const drop = document.getElementById('imp-drop');
  if (drop) {
    drop.addEventListener('click', e => {
      if (e.target.closest('[data-act]')) return;
      const inp = document.getElementById('imp-file');
      if (inp) inp.click();
    });
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('is-over'); }));
    drop.addEventListener('drop', e => {
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) impLoadFile(f);
    });
  }
}
async function impParsePaste() {
  const ta = document.getElementById('imp-text');
  const text = ta ? ta.value.trim() : '';
  if (!text) { toast('الصق الجدول أو اختر ملفاً أولاً', 'error'); return; }
  try {
    if (/^\s*[\[{]/.test(text)) impAnalyze(impParseJSON(text, 'لصق مباشر'), 'لصق مباشر');
    else if (/<table/i.test(text)) impAnalyze(impFromSheets([{ name: 'HTML', rows: impParseHTML(text) }], 'لصق مباشر'), 'لصق مباشر');
    else impAnalyze(impFromSheets([{ name: 'لصق', rows: impParseDelimitedText(text) }], 'لصق مباشر'), 'لصق مباشر');
  } catch (e) {
    toast((e && e.message) || 'تعذّر تحليل النص', 'error');
    impShowError((e && e.message) || 'تعذّر تحليل النص');
  }
}
async function impApply() {
  const d = IMP_STATE.data;
  if (!d) { toast('حلّل الملف أولاً', 'error'); return; }
  window.SANAA_DATA = d;
  writeJSON(LS.data, d);
  try { localStorage.removeItem(LS.overrides); } catch (e) { }
  loadData();
  closeModal();
  render();
  const s = IMP_STATE.summary || {};
  toast('تم استيراد ' + d.lessons.length + ' محاضرة و ' + d.rooms.length + ' قاعة' +
    (s.conflicts ? ' — ' + s.conflicts + ' تعارض بحاجة مراجعة' : ''));
  if (typeof serverPutDataset === 'function' && typeof serverConfigured === 'function' && serverConfigured()) {
    const r = await serverPutDataset(d);
    if (r && r.ok) toast('تم نشر الجدول على الخادم — سيصل لكل الأجهزة تلقائياً');
    else if (r && r.auth) toast('حُفظ محلياً — سجّل دخول المسؤول على الخادم لنشره للجميع', 'error');
    else if (r && r.offline) { /* محلي فقط */ }
    else toast('حُفظ محلياً — تعذّر النشر على الخادم', 'error');
  }
  IMP_STATE.data = null; IMP_STATE.summary = null;
}
function impTemplate() {
  const head = ['اليوم', 'من', 'إلى', 'المادة', 'المحاضر', 'القاعة', 'المبنى', 'القسم', 'المستوى', 'البرنامج'];
  const sample = ['السبت', '08:00', '10:00', 'مقاومة مواد - ت', 'د. مثال', 'قاعة 105', 'مبنى القاعات', 'مدني', 'ثاني', 'مستوى ثاني مدني'];
  const csv = '\uFEFF' + head.join(',') + '\n' + sample.join(',') + '\n';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'نموذج-استيراد-الجدول.csv';
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
}
