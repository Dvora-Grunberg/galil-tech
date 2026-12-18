// Account service for the course. Set up a private, independent test spreadsheet
// and Apps Script project first. See docs/teacher-auth-migration.md.
// SHARED_SECRET is visible to clients and grants no access to personal records.
// Run setupAuth() once. Keep TOKEN_SECRET in Script Properties only. Do not
// import credentials or student data into a development instance.
const SHEET_NAME = 'students';
const FIELDS = [
  'track', 'school_id', 'class_id', 'group_name', 'student_name', 'code',
  'ls1', 'ls2', 'ls3', 'ls4', 'ls5', 'ls6', 'ls7', 'ls8', 'ls9', 'ls10',
  'ls11', 'ls12', 'ls13', 'ls14', 'ls15', 'ls16', 'ls17',
  'ls55', // שיעור 5.5 (17.11.2026) - אותה לוגיקת max כמו שאר ls*
  'leaves_spent', 'passport1', 'achievements', 'unlocked_through', 'last_updated',
  'name_by_teacher',
  // מתי מכשיר התלמיד/ה עצמו/ה סנכרן לאחרונה. last_updated משתנה גם בפעולות מדריך/ה (פתיחה,
  // שינוי שם) - לכן "פעיל/ה היום" בדשבורד נקבע לפי last_seen בלבד.
  'last_seen',
  // '1' = המדריך/ה הסיר/ה את התלמיד/ה מהכיתה (remove_student). השורה נשארת בגיליון (אפשר לבטל),
  // רק לא מוצגת בלוח הבקרה. מכשיר התלמיד/ה לא משנה את השדה הזה.
  'removed', 'registration_key',
];
const KEY_FIELDS = ['track', 'school_id', 'class_id', 'code']; // מזהה ייחודי לשורה (upsert)

// לוח מנהיגות בין-קבוצתי (שלב 9ה) — גיליון נפרד, כי זו רשומה לפי קבוצת-פרויקט ולא לפי תלמיד.
const GROUPS_SHEET_NAME = 'groups';
const GROUPS_FIELDS = ['school_id', 'class_id', 'group_name', 'leaves', 'last_updated'];
const GROUPS_KEY_FIELDS = ['school_id', 'class_id', 'group_name'];

// גלריית אבטיפוסים בין-בית-ספרית (שלב 9ו) — קישור לתמונה חיצונית בלבד (Drive/Photos), לא קובץ
// מאוחסן באתר עצמו (GitHub Pages סטטי, אין אחסון תמונות אמיתי).
const GALLERY_SHEET_NAME = 'gallery';
const GALLERY_FIELDS = ['id', 'school_id', 'class_id', 'group_name', 'title', 'image_url', 'description', 'votes', 'submitted_at'];

// מורה+כיתה (בקשת המשתמש, אחרי שלב 10) — קוד נפרד לכל צירוף מורה+כיתה (מורה שמלמד/ת
// כמה כיתות מקבל/ת כמה קודים, אחד לכל כיתה) - כדי לצפות בהערות האישיות שלו/ה לשיעור
// ובקצב ההתקדמות של הכיתה הספציפית הזו. notes_json = בלוק JSON אחד {"1":"...", "5":"..."}
// (כמו passport1 אצל תלמידים) - לא 17 עמודות נפרדות.
const TEACHERS_SHEET_NAME = 'teachers';
const TEACHERS_FIELDS = ['school_id', 'class_id', 'teacher_name', 'code', 'notes_json', 'last_updated', 'teacher_id'];
const TEACHERS_KEY_FIELDS = ['school_id', 'class_id', 'code'];

// פתיחת שיעור לכיתה שלמה ע"י המדריך/ה (teacher-dashboard.html) - שורה אחת לכל school+class.
// תלמיד/ה שמצטרף/ת לכיתה אחרי הפתיחה מקבל/ת את הערך הזה ב-pullMine (max עם הערך האישי).
const CLASS_UNLOCKS_SHEET_NAME = 'class_unlocks';
// side_quests = שיעורי ביניים שנפתחו לכיתה, מופרדים בפסיק (כרגע רק "55" = שיעור 5.5). לא נסגר לעולם.
// closed_from = "תקרה" שהמדריך/ה סגר/ה (class_lock): שיעור N ומעלה נעולים לכל הכיתה, גם אם
// unlocked_through של תלמיד/ה גבוה יותר. unlocked_through עצמו לא יורד (לוגיקת ה-max נשמרת) -
// התקרה רק מסתירה. פתיחה לכיתה עד M ≥ N מזיזה אותה ל-M+1 (פתיחה עד 17 מבטלת).
const CLASS_UNLOCKS_FIELDS = ['school_id', 'class_id', 'unlocked_through', 'last_updated', 'side_quests', 'closed_from'];
const CLASS_UNLOCKS_KEY_FIELDS = ['school_id', 'class_id'];

// שם תצוגה לכיתה שהמדריך/ה בחר/ה (ניהול כיתה). class_id עצמו לא משתנה לעולם - הוא חלק
// מהמפתח של שורות התלמידים; display_name רק מחליף את מה שמוצג.
const CLASS_META_SHEET_NAME = 'class_meta';
const CLASS_META_FIELDS = ['school_id', 'class_id', 'display_name', 'last_updated'];
const CLASS_META_KEY_FIELDS = ['school_id', 'class_id'];

// הצד-לקוח בודק את הרשימה הזו (type=features) לפני ששולח פעולת מדריך/ה -
// כדי שפריסה ישנה (שלא מכירה את הסוגים האלה) לא תיפול ל-upsert של תלמיד ותיצור שורת זבל.
const FEATURES = ['accounts_v2', 'class_unlock', 'student_unlock', 'rename_student', 'set_group_name', 'class_meta',
  'teacher_auth', 'teacher_overview', 'last_seen', 'gallery_delete', 'class_side_unlock',
  'class_lock', 'add_student', 'remove_student'];

// ── אימות מדריכים (חוק יסוד 4) ─────────────────────────────────────────────
// שורה לכל סיסמה. אין שם משתמש - הכניסה בסיסמה בלבד (כמו קודם), לכן סיסמאות חייבות להיות
// ייחודיות (applyPendingPasswords בודק). role: teacher | coordinator (הכול) | general (סיסמת
// המורה הכללית - רק פתיחת שיעור ממחשב של תלמיד/ה). classes_json: [{"school":"<school_id>",
// "class":"<class_id>" או "*"}]. new_password = עמודת הקלדה לרכז/ת; מוצפנת ונמחקת ב-applyPendingPasswords.
const AUTH_SHEET_NAME = 'teacher_auth';
const AUTH_FIELDS = ['teacher_id', 'name', 'role', 'classes_json', 'active', 'salt', 'pw_hash', 'new_password', 'last_login'];
const TOKEN_TTL_MS = 12 * 3600 * 1000;               // כניסה רגילה
const TOKEN_TTL_REMEMBER_MS = 14 * 24 * 3600 * 1000; // "זכור במחשב הזה"
const HASH_ROUNDS = 100;

function _props() { return PropertiesService.getScriptProperties(); }
function _sharedSecret() { return _props().getProperty('SHARED_SECRET'); }
function _authSheet() { return _getSheet(AUTH_SHEET_NAME, AUTH_FIELDS); }
function _isActive(r) { return !/^(0|false|no|לא)$/i.test(String(r.active).trim()); }

function _hash(salt, pw) {
  let h = salt + '|' + pw;
  for (let i = 0; i < HASH_ROUNDS; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h, Utilities.Charset.UTF_8));
  }
  return h;
}

function _tokenSecret(create) {
  let s = _props().getProperty('TOKEN_SECRET');
  if (!s && create) {
    s = Utilities.getUuid() + Utilities.getUuid();
    _props().setProperty('TOKEN_SECRET', s);
  }
  return s;
}
function _sign(payload, secret) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret)).replace(/=+$/, '');
}

function _publicTeacher(r) {
  let classes = [];
  try { classes = JSON.parse(r.classes_json || '[]'); } catch (e) {}
  if (!Array.isArray(classes) && classes !== '*') classes = []; // "*" = כל הכיתות (רכז/ת)
  return { id: String(r.teacher_id), name: String(r.name || ''), role: String(r.role || 'teacher'), classes: classes };
}

// token = teacher_id.exp.hv.sig (hv = תחילת ה-hash של הסיסמה - החלפת סיסמה מבטלת כניסות קודמות)
function _makeToken(r, ttl) {
  const exp = Date.now() + ttl;
  const payload = [r.teacher_id, exp, String(r.pw_hash).slice(0, 10)].join('.');
  return { token: payload + '.' + _sign(payload, _tokenSecret(true)), exp: exp };
}

function _teacherFromToken(token) {
  if (!token) return { error: 'auth_required' };
  const parts = String(token).split('.');
  if (parts.length !== 4) return { error: 'auth_invalid' };
  const secret = _tokenSecret(false);
  if (!secret || _sign(parts.slice(0, 3).join('.'), secret) !== parts[3]) return { error: 'auth_invalid' };
  if (Number(parts[1]) < Date.now()) return { error: 'auth_expired' };
  const matches = _rowsAsObjects(_authSheet()).filter(r => String(r.teacher_id) === parts[0]);
  const row = matches.length === 1 && parts[0] ? matches[0] : null;
  // שורה שבוטלה או סיסמה שהוחלפה = כאילו פג תוקף (הלקוח מבקש כניסה מחדש)
  if (!row || !_isActive(row) || String(row.pw_hash).slice(0, 10) !== parts[2]) return { error: 'auth_expired' };
  return { teacher: _publicTeacher(row) };
}

function _canAccess(t, school, classId) {
  if (t.role === 'coordinator') return true;
  if (t.role !== 'teacher') return false;
  return Array.isArray(t.classes) && t.classes.some((c) => String(c.school) === String(school) &&
    (String(c.class) === '*' || String(c.class) === String(classId)));
}

// בדיקת הרשאה לפעולת מדריך/ה. מחזיר null = מותר, אחרת אובייקט שגיאה להחזרה ללקוח.
// opts: coordinatorOnly | allowGeneral (סיסמה כללית מותרת, בכל כיתה).
function _guard(req, school, classId, opts) {
  opts = opts || {};
  if (!req.teacher_token) return { ok: false, error: 'auth_required' };
  const r = _teacherFromToken(req.teacher_token);
  if (r.error) return { ok: false, error: r.error };
  const t = r.teacher;
  if (opts.coordinatorOnly) return t.role === 'coordinator' ? null : { ok: false, error: 'forbidden' };
  if (t.role === 'general') return opts.allowGeneral ? null : { ok: false, error: 'forbidden' };
  return _canAccess(t, school, classId) ? null : { ok: false, error: 'forbidden' };
}

function _login(body) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('login_fails') || 0);
  if (fails >= 50) return { ok: false, error: 'too_many_attempts' };
  const pw = String(body.password || '');
  const sh = _authSheet();
  const rows = _rowsAsObjects(sh);
  const i = pw ? rows.findIndex((r) => r.pw_hash && _isActive(r) && _hash(String(r.salt), pw) === String(r.pw_hash)) : -1;
  if (i === -1) {
    cache.put('login_fails', String(fails + 1), 600);
    Utilities.sleep(300);
    return { ok: false, error: 'bad_password' };
  }
  const row = rows[i];
  if (!_text(row.teacher_id) || String(row.teacher_id).includes('.') ||
      rows.some((r,j) => j!==i && String(r.teacher_id)===String(row.teacher_id))) {
    return {ok:false,error:'bad_password'};
  }
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  if (headers.indexOf('last_login') !== -1) sh.getRange(i + 2, headers.indexOf('last_login') + 1).setValue(new Date().toISOString());
  const tk = _makeToken(row, body.remember ? TOKEN_TTL_REMEMBER_MS : TOKEN_TTL_MS);
  return { ok: true, token: tk.token, exp: tk.exp, teacher: _publicTeacher(row) };
}

// ── הפעלה ידנית מעורך ה-Apps Script / מתפריט הגיליון (לא נגיש מהאתר) ─────────
function onOpen() {
  SpreadsheetApp.getUi().createMenu('🔐 גדלים למחר')
    .addItem('החלת סיסמאות חדשות (עמודת new_password)', 'applyPendingPasswords')
    .addToUi();
}

// מצפין כל סיסמה שהוקלדה בעמודת new_password ומוחק אותה מהגיליון. מסרב לסיסמה קצרה
// מ-6 תווים או כזו שכבר בשימוש אצל שורה אחרת (הכניסה היא בסיסמה בלבד).
function applyPendingPasswords() {
  const sh = _authSheet();
  const data = sh.getDataRange().getValues();
  const h = data[0].map(String);
  const c = (name) => h.indexOf(name);
  const report = [];
  for (let i = 1; i < data.length; i++) {
    const pw = String(data[i][c('new_password')] || '').trim();
    if (!pw) continue;
    const id = data[i][c('teacher_id')];
    if (pw.length < 6) { report.push(id + ': קצרה מדי - לא הוחלה'); continue; }
    const taken = data.some((r, j) => j > 0 && j !== i && r[c('pw_hash')] && _hash(String(r[c('salt')]), pw) === String(r[c('pw_hash')]));
    if (taken) { report.push(id + ': כבר בשימוש אצל שורה אחרת - לא הוחלה'); continue; }
    const salt = Utilities.getUuid();
    const hash = _hash(salt, pw);
    sh.getRange(i + 1, c('salt') + 1).setValue(salt);
    sh.getRange(i + 1, c('pw_hash') + 1).setValue(hash);
    sh.getRange(i + 1, c('new_password') + 1).setValue('');
    data[i][c('salt')] = salt; data[i][c('pw_hash')] = hash;
    report.push(id + ': עודכנה');
  }
  const msg = report.length ? report.join('\n') : 'אין סיסמאות חדשות להחלה.';
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); }
}

// Provision teachers in the private sheet. Never seed passwords from public source.
function setupAuth() {
  if (!_props().getProperty('SHARED_SECRET')) throw new Error('Set SHARED_SECRET in Script Properties');
  _tokenSecret(true);
  _authSheet();
  applyPendingPasswords();
}

function _day(v) {
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? '' : Utilities.formatDate(d, 'Asia/Jerusalem', 'yyyy-MM-dd');
}

// מחזיר גיליון לפי שם, יוצר אותו אם חסר, ומוסיף לשורת הכותרות עמודות שנוספו לקוד אחרי
// שהגיליון נוצר (למשל unlocked_through). בלי זה, גיליון ותיק לא שומר את השדה החדש בכלל,
// ו-_raiseStudentsUnlock נכשל על עמודה -1 - כך פתיחת שיעור לכיתה החזירה שגיאה.
function _getSheet(name, fields) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(fields);
    return sh;
  }
  const lastCol = sh.getLastColumn();
  const headers = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  const missing = fields.filter((f) => headers.indexOf(f) === -1);
  if (missing.length) sh.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
  return sh;
}

// שורת הכותרות בפועל בגיליון (הסדר יכול להיות שונה מ-FIELDS אם עמודות נוספו בהמשך)
function _headersOf(sh) { return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String); }

function _sheet() { return _getSheet(SHEET_NAME, FIELDS); }
function _groupsSheet() { return _getSheet(GROUPS_SHEET_NAME, GROUPS_FIELDS); }
function _gallerySheet() { return _getSheet(GALLERY_SHEET_NAME, GALLERY_FIELDS); }
function _teachersSheet() { return _getSheet(TEACHERS_SHEET_NAME, TEACHERS_FIELDS); }
function _classUnlocksSheet() { return _getSheet(CLASS_UNLOCKS_SHEET_NAME, CLASS_UNLOCKS_FIELDS); }
function _classMetaSheet() { return _getSheet(CLASS_META_SHEET_NAME, CLASS_META_FIELDS); }

// מעדכן שדות בשורות תלמידים לפי school+class+קוד (codes = רשימת קודים). לא נוגע במפתח.
// מחזיר כמה שורות עודכנו.
function _setStudentFields(school, classId, codes, values) {
  const sh = _sheet();
  const data = sh.getDataRange().getValues();
  const headers = data[0];
  const col = (h) => headers.indexOf(h);
  const tsCol = col('last_updated');
  const want = codes.map(String);
  let changed = 0;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][col('school_id')]) !== String(school) || String(data[i][col('class_id')]) !== String(classId)) continue;
    if (want.indexOf(String(data[i][col('code')])) === -1) continue;
    Object.keys(values).forEach((h) => { if (col(h) !== -1) sh.getRange(i + 1, col(h) + 1).setValue(values[h]); });
    if (tsCol !== -1) sh.getRange(i + 1, tsCol + 1).setValue(new Date().toISOString());
    changed++;
  }
  return changed;
}

// שורת הכיתה בגיליון class_unlocks: n = פתוח עד (0 = כלום), side = שיעורי ביניים ("55"),
// closed = שיעור ראשון שסגור לכיתה (0 = אין סגירה).
function _classUnlockInfo(school, classId) {
  const row = _rowsAsObjects(_classUnlocksSheet()).find((r) =>
    String(r.school_id) === String(school) && String(r.class_id) === String(classId));
  return {
    n: row ? Number(row.unlocked_through) || 0 : 0,
    side: row ? String(row.side_quests || '') : '',
    closed: row ? Number(row.closed_from) || 0 : 0,
  };
}

// מה שהתלמיד/ה מקבל/ת בפועל: max(אישי, כיתתי), ואם המדריך/ה סגר/ה - לא מעבר לתקרה.
function _effectiveUnlock(own, info) {
  const v = Math.max(Number(own) || 0, info.n);
  return info.closed ? Math.min(v, info.closed - 1) : v;
}

// מעלה unlocked_through לכל שורות התלמידים שמתאימות ל-match(row) ל-max(הקיים, n).
// לעולם לא מוריד. מחזיר כמה שורות עודכנו בפועל.
function _raiseStudentsUnlock(match, n) {
  const sh = _sheet();
  const data = sh.getDataRange().getValues();
  const headers = data[0];
  const col = headers.indexOf('unlocked_through');
  if (col === -1) return 0;
  const tsCol = headers.indexOf('last_updated');
  let changed = 0;
  for (let i = 1; i < data.length; i++) {
    const o = {};
    headers.forEach((h, j) => (o[h] = data[i][j]));
    if (!match(o)) continue;
    const current = Number(data[i][col]) || 0;
    if (n > current) {
      sh.getRange(i + 1, col + 1).setValue(n);
      if (tsCol !== -1) sh.getRange(i + 1, tsCol + 1).setValue(new Date().toISOString());
      changed++;
    }
  }
  return changed;
}

// שולף את הגובה הגבוה ביותר (ס"מ) שנמצא בתוך JSON של passport1 - סורק את כל המקומות
// שבהם לומדות שונות שומרות מדידת גובה (lesson4.height, measurements[].height,
// growthData[].height) ומחזיר את המקסימום. מחזיר 0 אם אין שום נתון גובה.
function _maxHeightFromPassport(passportJson) {
  let max = 0;
  try {
    const p = JSON.parse(passportJson || '{}');
    const consider = (v) => { const n = Number(v); if (!isNaN(n) && n > max) max = n; };
    if (p.lesson4) consider(p.lesson4.height);
    if (Array.isArray(p.measurements)) p.measurements.forEach((m) => consider(m && m.height));
    if (Array.isArray(p.growthData)) p.growthData.forEach((m) => consider(m && m.height));
  } catch (e) {}
  return max;
}

function _rowsAsObjects(sh) {
  const data = sh.getDataRange().getValues();
  const headers = data[0];
  return data.slice(1).map((r) => {
    const o = {};
    headers.forEach((h, i) => (o[h] = r[i]));
    return o;
  });
}

function _json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Student access is checked inside the script lock. A browser never receives
// the other people who happen to have the same four-digit code.
function _text(v) { return String(v == null ? '' : v).normalize('NFC').trim().replace(/\s+/g, ' '); }
function _name(v) { return _text(v).toLowerCase(); }
function _field(v) { return typeof v === 'string' && !!_text(v) && v.length <= 120 && !/^[=+\-@]/.test(_text(v)); }
function _accountKey(r) { return JSON.stringify(KEY_FIELDS.map(k => String(r[k] || ''))); }
function _mac(scope, value) { return _sign(JSON.stringify([scope, value]), _tokenSecret(true)); }
function _accountToken(r, exp) { return _mac('student', [_accountKey(r), String(exp)]); }
function _studentFor(b) {
  const exp = Number(b.exp);
  if (!Number.isSafeInteger(exp) || exp <= Date.now() || b.student_token !== _accountToken(b, exp)) return null;
  const matches = _rowsAsObjects(_sheet()).filter(r => _accountKey(r) === _accountKey(b));
  return matches.length === 1 && String(matches[0].removed)!=='1' ? matches[0] : null;
}
function _revision(r) {
  return _mac('progress', [String(r.passport1 || '{}'), String(r.achievements || '{}')]);
}
function _studentView(r) {
  const row = {};
  FIELDS.forEach(k => { if (k!=='registration_key') row[k] = r[k]; });
  return row;
}
function _studentResult(r, login) {
  const info = _classUnlockInfo(r.school_id, r.class_id);
  const row = _studentView(r);
  row.unlocked_through = _effectiveUnlock(r.unlocked_through, info);
  // Keep the class position separate from a student's personal access.
  row.class_unlocked_through = _effectiveUnlock(0, info);
  row.class_side_quests = info.side;
  row.class_closed_from = info.closed;
  const result = {ok:true, row, revision:_revision(row)};
  if (login) {
    result.exp = Date.now() + TOKEN_TTL_MS;
    result.student_token = _accountToken(row, result.exp);
  }
  return result;
}
function _studentEntry(b) {
  const sh = _sheet();
  const first = _text(b.first), last = _text(b.last);
  const bad = {ok:false, error:'invalid_login'};
  if (!_field(first)) return bad;
  const rows = _rowsAsObjects(sh);
  if (b.type === 'student_register') {
    if (!_field(last) || !_field(b.school_id) || !_field(b.class_id) ||
        !['middle','elementary'].includes(b.track) || !/^[a-f0-9]{32}$/.test(b.request_id)) return bad;
    // Same submission retried after a lost response must not create a second student.
    const request = _mac('registration', [b.request_id, first, last, b.school_id, b.class_id, b.track]);
    const previous = rows.find(r => r.registration_key === request);
    if (previous) return String(previous.removed) === '1' ? bad : _studentResult(previous,true);
    const used = new Set(rows.filter(r => String(r.school_id) === b.school_id &&
      String(r.class_id) === b.class_id).map(r => String(r.code)));
    let code = '';
    for (let i = 0; i < 128 && !code; i++) {
      const value = String(1000 + parseInt(Utilities.getUuid().slice(0,8),16) % 9000);
      if (!used.has(value)) code = value;
    }
    if (!code) return {ok:false,error:'no_free_code'};
    const now = new Date().toISOString();
    const row = {track:b.track, school_id:b.school_id, class_id:b.class_id, code,
      student_name:first+' '+last, registration_key:request, last_seen:now, last_updated:now,
      unlocked_through:1, passport1:'{}', achievements:'{}'};
    sh.appendRow(_headersOf(sh).map(k => row[k] === undefined ? '' : row[k]));
    return _studentResult(row,true);
  }
  if (!/^[0-9]{4}$/.test(String(b.code))) return bad;
  const cache = CacheService.getScriptCache();
  const bucket = 'student-auth-' + _mac('failures',_name(first));
  const failures = Number(cache.get(bucket) || 0);
  if (failures >= 12) return {ok:false,error:'too_many_attempts'};
  const candidates = rows.filter(r => {
    const saved = _name(r.student_name);
    return String(r.removed) !== '1' && String(r.code) === String(b.code) &&
      (saved === _name(first) || saved.startsWith(_name(first)+' ')) &&
      (!b.school_id || String(r.school_id) === b.school_id) &&
      (!b.class_id || String(r.class_id) === b.class_id);
  });
  if (!candidates.length) { cache.put(bucket,String(failures+1),300); return bad; }
  if (candidates.length > 1) return {ok:false,error:b.class_id ? 'ask_teacher' : 'choose_class'};
  const r = candidates[0];
  if (rows.some(x => x!==r && _accountKey(x)===_accountKey(r))) return {ok:false,error:'ask_teacher'};
  const at = rows.indexOf(r)+2, headers = _headersOf(sh);
  function update(k,v) { sh.getRange(at,headers.indexOf(k)+1).setValue(v); r[k]=v; }
  if (!_text(r.student_name).includes(' ') && String(r.name_by_teacher) !== '1') {
    if (!_field(last)) return {ok:false,error:'complete_name'};
    update('student_name',_text(r.student_name)+' '+last);
  }
  update('last_seen',new Date().toISOString());
  cache.remove(bucket);
  return _studentResult(r,true);
}

// Per-account gallery ballots. Only counts and public content leave the script.
function _ballots() { return _getSheet('gallery_votes',['item','voter']); }
function _galleryPublic() {
  return _rowsAsObjects(_gallerySheet()).map(r => ({
    id:String(r.id), title:String(r.title || ''), description:String(r.description || ''),
    image_url:/^https:\/\//i.test(String(r.image_url)) ? r.image_url : '', votes:Number(r.votes)||0
  })).sort((a,b) => b.votes-a.votes);
}
function _heightBoard() {
  const best = new Map(), rows = [];
  for (const r of _rowsAsObjects(_sheet())) {
    const height = _maxHeightFromPassport(r.passport1);
    if (!(height > 0) || String(r.removed) === '1') continue;
    const school = String(r.school_id);
    best.set(school, Math.max(best.get(school)||0, height));
    rows.push({height, alias:'שתיל ' + _mac('plant',_accountKey(r)).slice(0,5)});
  }
  const schools = Array.from(best, ([school,height]) => ({
    alias:'בית ספר ' + _mac('school',school).slice(0,4), height
  })).sort((a,b) => b.height-a.height);
  return {ok:true, rows:rows.sort((a,b) => b.height-a.height).slice(0,50), schools};
}

function _privateNotes(b) {
  const auth = _teacherFromToken(b.teacher_token);
  if (auth.error) return {ok:false,error:auth.error};
  const t = auth.teacher;
  const denied = {ok:false,error:'forbidden'};
  if (!['teacher','coordinator'].includes(t.role)) return denied;
  if (b.type === 'guide_note') {
    if (!/^(?:el_|elb_)?t\d{1,2}(?:_5b?)?notes$/.test(b.guide)) return denied;
    const fields = ['teacher_id','guide','note'];
    const sh = _getSheet('guide_notes',fields);
    const key = {teacher_id:t.id,guide:b.guide};
    const r = _rowsAsObjects(sh).find(x => String(x.teacher_id)===t.id && x.guide===b.guide);
    if (b.note === undefined) return {ok:true,note:r ? JSON.parse(r.note || '""') : ''};
    if (typeof b.note !== 'string' || b.note.length > 10000) return {ok:false,error:'note_length'};
    const note = JSON.stringify(b.note);
    _upsert(sh,fields,['teacher_id','guide'],key,headers => headers.map(k => k==='note'?note:key[k]));
    return {ok:true};
  }
  if (!_field(b.school_id) || !_field(b.class_id) || !_canAccess(t,b.school_id,b.class_id)) return denied;
  const sh = _teachersSheet();
  const rows = _rowsAsObjects(sh).filter(r => String(r.school_id)===b.school_id && String(r.class_id)===b.class_id);
  if (b.type === 'teacher_create') {
    let code = '';
    for (let i=0; i<128 && !code; i++) {
      const n = String(1000 + parseInt(Utilities.getUuid().slice(0,8),16)%9000);
      if (!rows.some(r => String(r.code)===n)) code=n;
    }
    if (!code) return {ok:false,error:'no_free_code'};
    const r = {teacher_id:t.id,teacher_name:t.name,school_id:b.school_id,class_id:b.class_id,code,notes_json:'{}',last_updated:new Date().toISOString()};
    sh.appendRow(_headersOf(sh).map(k => r[k] === undefined ? '' : r[k]));
    return {ok:true,code,notes_json:'{}'};
  }
  // Never let a name supplied by the browser claim an unowned notebook.
  // A coordinator can bind a legacy row to a verified teacher_id in the sheet.
  const matches = rows.filter(x => String(x.code)===String(b.code));
  const r = matches.length===1 ? matches[0] : null;
  if (!r || !/^\d{4}$/.test(String(b.code)) || !r.teacher_id || String(r.teacher_id)!==t.id) return denied;
  if (b.type === 'teacher_save') {
    const data=JSON.parse(b.notes_json);
    if (!data || Array.isArray(data) || typeof data!=='object' || String(b.notes_json).length>48000) return denied;
    r.notes_json=JSON.stringify(data);
    r.last_updated=new Date().toISOString();

    _upsert(sh,TEACHERS_FIELDS,TEACHERS_KEY_FIELDS,r,headers=>headers.map(k=>r[k]));
  }
  return {ok:true,code:String(r.code),notes_json:r.notes_json||'{}'};
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!['features','class_meta','heights','gallery'].includes(p.type)) return _json({ok:false,error:'auth_required'});
  return _read(p);
}
function _read(p) {
  // Public client identifier only. Each private action also checks a signed token.
  if (!p.token || p.token !== _sharedSecret()) {
    return _json({ ok: false, error: 'unauthorized' });
  }

  if (p.type === 'features') {
    return _json({ ok: true, features: FEATURES });
  }

  if (p.type === 'class_meta') {
    let rows = _rowsAsObjects(_classMetaSheet()).map(r=>({
      school_id:r.school_id, class_id:r.class_id, display_name:r.display_name
    }));
    if (p.school) rows = rows.filter((r) => String(r.school_id) === p.school);
    return _json({ ok: true, rows: rows });
  }

  // כל תלמידי כיתה אחת - למדריך/ה של הכיתה בלבד (teacher_token, _guard).  מחזיר גם את הפתיחה הכיתתית ושם התצוגה - הדשבורד לא צריך dump מלא.
  if (p.type === 'class_progress') {
    if (!p.school || !p.class) return _json({ ok: false, error: 'school and class parameters required' });
    const denied = _guard(p, p.school, p.class);
    if (denied) return _json(denied);
    const info = _classUnlockInfo(p.school, p.class);
    const rows = _rowsAsObjects(_sheet()).filter((r) =>
      String(r.school_id) === p.school && String(r.class_id) === p.class && String(r.removed) !== '1')
      .map((r) => Object.assign(_studentView(r), { unlocked_through: _effectiveUnlock(r.unlocked_through, info) }));
    const meta = _rowsAsObjects(_classMetaSheet()).find((r) =>
      String(r.school_id) === p.school && String(r.class_id) === p.class);
    return _json({ ok: true, rows: rows, class_unlocked_through: info.n, display_name: (meta && meta.display_name) || '',
      class_side_quests: info.side, class_closed_from: info.closed });
  }

  // מסך הכרטיסים בדשבורד: סיכום לכל כיתה בקריאה אחת. דורש כניסה (endpoint חדש - אין לקוח
  // ישן שתלוי בו). classes = JSON [{school, class}] מהלקוח; השרת מסנן למה שמותר למדריך/ה.
  if (p.type === 'teacher_overview') {
    const r = _teacherFromToken(p.teacher_token);
    if (r.error) return _json({ ok: false, error: r.error });
    if (r.teacher.role === 'general') return _json({ ok: false, error: 'forbidden' });
    let want = [];
    try { want = JSON.parse(p.classes || '[]'); } catch (e) {}
    want = (Array.isArray(want) ? want : []).filter((c) => c && _canAccess(r.teacher, c.school, c.class));
    const students = _rowsAsObjects(_sheet());
    const unlocks = _rowsAsObjects(_classUnlocksSheet());
    const metas = _rowsAsObjects(_classMetaSheet());
    const today = _day(new Date());
    const same = (c) => (x) => String(x.school_id) === String(c.school) && String(x.class_id) === String(c.class);
    const out = want.map((c) => {
      const rows = students.filter(same(c)).filter((s) => String(s.removed) !== '1');
      const cu = unlocks.find(same(c));
      const meta = metas.find(same(c));
      const n = cu ? Number(cu.unlocked_through) || 0 : 0;
      const lessonsWithLeaves = (s) => { let k = 0; for (let i = 1; i <= 17; i++) if (Number(s['ls' + i]) > 0) k++; return k; };
      return {
        school: c.school, class: c.class, display_name: (meta && meta.display_name) || '',
        students: rows.length,
        class_unlocked_through: n,
        active_today: rows.filter((s) => s.last_seen && _day(s.last_seen) === today).length,
        // כמה תלמידים כבר אספו עלים בשיעור הפתוח האחרון (lsN > 0 = התחיל/ה, לא בהכרח סיים/ה)
        earned_current: n ? rows.filter((s) => Number(s['ls' + n]) > 0).length : 0,
        avg_lessons: rows.length ? Math.round(rows.reduce((a, s) => a + lessonsWithLeaves(s), 0) / rows.length * 10) / 10 : 0,
      };
    });
    return _json({ ok: true, classes: out });
  }

  if (p.type === 'heights') return _json(_heightBoard());
  if (p.type === 'gallery') return _json({ok:true, rows:_galleryPublic()});

  // dump מלא של כל התלמידים בכל בתי הספר/המסלולים - לרכז/ת המגמה בלבד (teacher_token עם
  // role=coordinator).
  if (p.type === 'admin_students') {
    const denied = _guard(p, '', '', { coordinatorOnly: true });
    if (denied) return _json(denied);
    return _json({ ok: true, rows: _rowsAsObjects(_sheet()).map(_studentView), groups: _rowsAsObjects(_groupsSheet()), teachers: _rowsAsObjects(_teachersSheet()).map(r => ({school_id:r.school_id,class_id:r.class_id,teacher_name:r.teacher_name})), class_unlocks: _rowsAsObjects(_classUnlocksSheet()), class_meta: _rowsAsObjects(_classMetaSheet()) });
  }

  // Personal rows are only returned by an authenticated POST.
  return _json({ok:false,error:'auth_required'});
}

function _upsert(sh, fields, keyFields, body, buildRow) {
  const data = sh.getDataRange().getValues();
  const headers = data[0];
  const keyIdx = keyFields.map((k) => headers.indexOf(k));

  let sheetRow = -1; // 1-based שורת גיליון, לא אינדקס מערך
  let existing = null;
  for (let i = 1; i < data.length; i++) {
    const match = keyIdx.every((colIdx, j) => String(data[i][colIdx]) === String(body[keyFields[j]] || ''));
    if (match) { sheetRow = i + 1; existing = data[i]; break; }
  }

  const rowValues = buildRow(headers, existing);
  if (sheetRow === -1) {
    sh.appendRow(rowValues);
  } else {
    sh.getRange(sheetRow, 1, 1, headers.length).setValues([rowValues]);
  }
  return rowValues;
}

function doPost(e) {
  // נעילה: שני doPost שמגיעים כמעט בו-זמנית (למשל שני תלמידים באותה קבוצה לוחצים "הוסף"
  // יחד) יכולים לקרוא את הגיליון לפני ששניהם כתבו - בלי נעילה זה יוצר שתי שורות נפרדות
  // באותו מפתח במקום שורה אחת מעודכנת (נצפה בפועל בבדיקה, שלב 9ה). הנעילה מבטיחה שרק
  // doPost אחד בכל רגע נתון קורא+כותב לגיליון.
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const body = JSON.parse(e.postData.contents);
    if (!body.token || body.token !== _sharedSecret()) {
      return _json({ ok: false, error: 'bad token' });
    }

    // כניסת מדריך/ה: סיסמה → token זמני (POST בלבד, כדי שהסיסמה לא תופיע ב-URL)
    if (body.type === 'login') return _json(_login(body));

    if (body.type === 'student_login' || body.type === 'student_register') return _json(_studentEntry(body));
    if (['guide_note','teacher_create','teacher_open','teacher_save'].includes(body.type)) return _json(_privateNotes(body));
    if (body.type === 'teacher_read' && ['class_progress','teacher_overview','admin_students'].includes(body.action)) {
      return _read(Object.assign({},body,{type:body.action}));
    }

    let student = null;
    if (['student_read','student_save','groups','group','gallery_submit','gallery_vote','gallery_list'].includes(body.type)) {
      student = _studentFor(body);
      if (!student) return _json({ok:false,error:'student_auth'});
    }
    if (body.type === 'student_read') return _json(_studentResult(student,false));
    if (body.type === 'groups') {
      const rows = _rowsAsObjects(_groupsSheet()).filter(r => String(r.school_id)===String(student.school_id) &&
        String(r.class_id)===String(student.class_id)).map(r=>({group_name:r.group_name,leaves:r.leaves}));
      return _json({ok:true,rows});
    }
    if (body.type === 'gallery_submit') {
      if (!_field(body.title) || !/^https:\/\//i.test(body.image_url) || String(body.description||'').length>300 ||
          /^[=+@-]/.test(_text(body.description))) return _json({ok:false,error:'invalid_entry'});
      const id = 'g' + Utilities.getUuid();
      _gallerySheet().appendRow([id,'','','',_text(body.title),body.image_url,body.description||'',0,new Date().toISOString()]);
      return _json({ok:true,id});
    }
    if (body.type === 'gallery_list' || body.type === 'gallery_vote') {
      const voter = _mac('vote',_accountKey(student));
      const voted = new Set(_rowsAsObjects(_ballots()).filter(v=>v.voter===voter).map(v=>String(v.item)));
      if (body.type==='gallery_list') return _json({ok:true,rows:_galleryPublic().map(r=>Object.assign(r,{voted:voted.has(r.id)}))});
      if (voted.has(String(body.id))) return _json({ok:true,already:true});
      const sh = _gallerySheet();
      const data = sh.getDataRange().getValues();
      const idCol = GALLERY_FIELDS.indexOf('id');
      const votesCol = GALLERY_FIELDS.indexOf('votes');
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][idCol]) === String(body.id)) {
          _ballots().appendRow([String(body.id),voter]);
          const newVotes = (Number(data[i][votesCol]) || 0) + 1;
          sh.getRange(i + 1, votesCol + 1).setValue(newVotes);
          return _json({ ok: true, votes: newVotes });
        }
      }
      return _json({ ok: false, error: 'gallery id not found' });
    }

    // מחיקת פריט גלריה - למנהל/ת המגמה בלבד (admin-dashboard.html), כדי לאפשר הסרת תוכן
    // בעייתי שהגיע דרך טופס ההגשה הציבורי (endpoint פתוח בריפו ציבורי, ראה הערת doGet).
    if (body.type === 'gallery_delete') {
      const denied = _guard(body, '', '', { coordinatorOnly: true });
      if (denied) return _json(denied);
      const sh = _gallerySheet();
      const data = sh.getDataRange().getValues();
      const idCol = GALLERY_FIELDS.indexOf('id');
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][idCol]) === String(body.id)) {
          sh.deleteRow(i + 1);
          return _json({ ok: true });
        }
      }
      return _json({ ok: false, error: 'gallery id not found' });
    }

    // מדריך/ה פותח/ת שיעור לכל הכיתה (teacher-dashboard.html): שומר ערך כיתתי (לתלמידים
    // שיצטרפו בהמשך) ומעלה את כל שורות התלמידים הקיימות באותו school+class. לעולם לא מוריד.
    if (body.type === 'class_unlock') {
      const n = Math.min(17, Number(body.unlocked_through) || 0);
      if (!body.school_id || !body.class_id || n < 1) return _json({ ok: false, error: 'school_id, class_id, unlocked_through required' });
      const denied = _guard(body, body.school_id, body.class_id);
      if (denied) return _json(denied);
      const rowValues = _upsert(_classUnlocksSheet(), CLASS_UNLOCKS_FIELDS, CLASS_UNLOCKS_KEY_FIELDS, body, (headers, existing) => headers.map((h, i) => {
        if (h === 'last_updated') return new Date().toISOString();
        if (h === 'unlocked_through') return Math.max(n, existing ? Number(existing[i]) || 0 : 0);
        // כיתה שנסגרה ונפתחת שוב עד n: התקרה זזה ל-n+1 (ולא נעלמת) - אחרת שיעור שנפתח בטעות
        // היה חוזר, כי unlocked_through של התלמידים לא ירד. פתיחה עד 17 מבטלת אותה.
        if (h === 'closed_from') { const cf = existing ? Number(existing[i]) || 0 : 0; return !cf || n < cf ? cf || '' : (n < 17 ? n + 1 : ''); }
        if (h === 'school_id' || h === 'class_id') return body[h];
        return existing ? existing[i] : ''; // side_quests וכל שדה אחר - נשמר
      }));
      const updated = _raiseStudentsUnlock((r) =>
        String(r.school_id) === String(body.school_id) && String(r.class_id) === String(body.class_id), n);
      const get = (h) => rowValues[_headersOf(_classUnlocksSheet()).indexOf(h)];
      return _json({ ok: true, unlocked_through: get('unlocked_through'), closed_from: Number(get('closed_from')) || 0, students_updated: updated });
    }

    // סגירת שיעור לכיתה (נפתח בטעות שיעור מתקדם): שיעור N ומעלה נעולים לכל הכיתה. לא מוריד
    // unlocked_through של אף תלמיד/ה ולא נוגע בעלים - רק תקרה (closed_from) שהלקוח והשרת מכבדים.
    if (body.type === 'class_lock') {
      const n = Number(body.closed_from) || 0;
      if (!body.school_id || !body.class_id || n < 2 || n > 17) return _json({ ok: false, error: 'school_id, class_id, closed_from (2-17) required' });
      const denied = _guard(body, body.school_id, body.class_id);
      if (denied) return _json(denied);
      _upsert(_classUnlocksSheet(), CLASS_UNLOCKS_FIELDS, CLASS_UNLOCKS_KEY_FIELDS, body, (headers, existing) => headers.map((h, i) => {
        if (h === 'last_updated') return new Date().toISOString();
        if (h === 'closed_from') return n;
        // הערך הכיתתי יורד לשיעור שלפני הסגירה (שורת הכיתה בלבד - שורות התלמידים לא משתנות)
        if (h === 'unlocked_through') { const cur = existing ? Number(existing[i]) || 0 : 0; return cur ? Math.min(cur, n - 1) : ''; }
        if (h === 'school_id' || h === 'class_id') return body[h];
        return existing ? existing[i] : '';
      }));
      return _json({ ok: true, closed_from: n });
    }

    // פתיחת שיעור ביניים לכיתה (כרגע רק 5.5 = side "55"). מוסיף ל-side_quests ולא מוריד לעולם;
    // לא נוגע ב-unlocked_through (שיעורי ביניים לא נכנסים לרצף 1–17).
    if (body.type === 'class_side_unlock') {
      const side = String(body.side || '');
      if (!body.school_id || !body.class_id || ['55'].indexOf(side) === -1) return _json({ ok: false, error: 'school_id, class_id, side required' });
      const denied = _guard(body, body.school_id, body.class_id);
      if (denied) return _json(denied);
      const rowValues = _upsert(_classUnlocksSheet(), CLASS_UNLOCKS_FIELDS, CLASS_UNLOCKS_KEY_FIELDS, body, (headers, existing) => headers.map((h, i) => {
        if (h === 'last_updated') return new Date().toISOString();
        if (h === 'side_quests') {
          const cur = existing ? String(existing[i] || '').split(',').filter(Boolean) : [];
          if (cur.indexOf(side) === -1) cur.push(side);
          return cur.join(',');
        }
        if (h === 'school_id' || h === 'class_id') return body[h];
        return existing ? existing[i] : ''; // unlocked_through, closed_from - נשמרים
      }));
      return _json({ ok: true, side_quests: rowValues[_headersOf(_classUnlocksSheet()).indexOf('side_quests')] });
    }

    // פתיחת שיעור לתלמיד/ה בודד/ת (לפי school+class+code) - אותו עיקרון, רק שורה אחת.
    if (body.type === 'student_unlock') {
      const n = Math.min(17, Number(body.unlocked_through) || 0);
      if (!body.school_id || !body.class_id || !body.code || n < 1) return _json({ ok: false, error: 'school_id, class_id, code, unlocked_through required' });
      // allowGeneral: סיסמת המורה הכללית פותחת ממחשב של תלמיד/ה (עד שהיא מבוטלת בשלב ד)
      const denied = _guard(body, body.school_id, body.class_id, { allowGeneral: true });
      if (denied) return _json(denied);
      // שיעור שהמדריך/ה סגר/ה לכל הכיתה - פתיחה אישית לא עוקפת את הסגירה
      const closed = _classUnlockInfo(body.school_id, body.class_id).closed;
      if (closed && n >= closed) return _json({ ok: false, error: 'class_closed', closed_from: closed });
      const updated = _raiseStudentsUnlock((r) =>
        String(r.school_id) === String(body.school_id) && String(r.class_id) === String(body.class_id) &&
        String(r.code) === String(body.code), n);
      return _json({ ok: true, students_updated: updated });
    }

    // ── ניהול כיתה ע"י המדריך/ה (assets/teacher-panel.js) ──
    // שינוי שם תלמיד/ה: מסמן name_by_teacher כדי שמכשיר התלמיד/ה לא ידרוס את השם בחזרה
    // בסנכרון הבא (upsert רגיל משאיר את השם הקיים כשהדגל דולק; pullMine מאמץ אותו מקומית).
    if (body.type === 'rename_student') {
      const name = String(body.student_name || '').trim();
      if (!body.school_id || !body.class_id || !body.code || !_field(name)) return _json({ ok: false, error: 'school_id, class_id, code, student_name required' });
      const denied = _guard(body, body.school_id, body.class_id);
      if (denied) return _json(denied);
      const updated = _setStudentFields(body.school_id, body.class_id, [body.code], { student_name: name, name_by_teacher: '1' });
      return _json(updated ? { ok: true, students_updated: updated } : { ok: false, error: 'student not found' });
    }

    // שיוך לזוג/קבוצה: codes = כל התלמידים שמקבלים את אותו group_name (איחוד), או קוד יחיד
    // עם group_name חדש/ריק (פיצול). תלמידים לא שולחים group_name - רק המדריך/ה קובע/ת.
    if (body.type === 'set_group_name') {
      const codes = Array.isArray(body.codes) ? body.codes : (body.code ? [body.code] : []);
      if (!body.school_id || !body.class_id || !codes.length) return _json({ ok: false, error: 'school_id, class_id, code(s) required' });
      const denied = _guard(body, body.school_id, body.class_id);
      if (denied) return _json(denied);
      if (_text(body.group_name) && !_field(body.group_name)) return _json({ok:false,error:'invalid_group'});
      const updated = _setStudentFields(body.school_id, body.class_id, codes, { group_name: String(body.group_name || '').trim() });
      return _json(updated ? { ok: true, students_updated: updated } : { ok: false, error: 'student not found' });
    }

    // הוספת תלמיד/ה ע"י המדריך/ה: שורה חדשה עם קוד 4 ספרות פנוי בכיתה. התלמיד/ה נכנס/ת
    // אחר כך בשם ובקוד. המסלול נקבע לפי הכיתה שנבחרה.
    if (body.type === 'add_student') {
      const name = String(body.student_name || '').trim();
      if (!body.school_id || !body.class_id || !_field(name)) return _json({ ok: false, error: 'school_id, class_id, student_name required' });
      const denied = _guard(body, body.school_id, body.class_id);
      if (denied) return _json(denied);
      const sh = _sheet();
      const used = _rowsAsObjects(sh).filter((r) => String(r.school_id) === String(body.school_id) &&
        String(r.class_id) === String(body.class_id)).map((r) => String(r.code));
      let code = '';
      for (let k = 0; k < 200 && !code; k++) {
        const c = String(1000 + parseInt(Utilities.getUuid().slice(0,8),16)%9000);
        if (used.indexOf(c) === -1) code = c;
      }
      if (!code) return _json({ ok: false, error: 'no free code' });
      const now = new Date().toISOString();
      const vals = { track: body.track==='elementary'?'elementary':'middle', school_id: body.school_id, class_id: body.class_id, student_name: name, code: code,
        name_by_teacher: '1', last_updated: now };
      sh.appendRow(_headersOf(sh).map((h) => (vals[h] !== undefined ? vals[h] : '')));
      return _json({ ok: true, code: code, student_name: name });
    }

    // הסרת תלמיד/ה מהכיתה (restore=true מבטל). השורה וההתקדמות נשארות בגיליון - רק מוסתרות.
    if (body.type === 'remove_student') {
      if (!body.school_id || !body.class_id || !body.code) return _json({ ok: false, error: 'school_id, class_id, code required' });
      const denied = _guard(body, body.school_id, body.class_id);
      if (denied) return _json(denied);
      const updated = _setStudentFields(body.school_id, body.class_id, [body.code], { removed: body.restore ? '' : '1' });
      return _json(updated ? { ok: true, students_updated: updated } : { ok: false, error: 'student not found' });
    }

    // שם תצוגה לכיתה - שורה אחת ל-school+class בגיליון class_meta
    if (body.type === 'class_meta') {
      if (!body.school_id || !body.class_id) return _json({ ok: false, error: 'school_id, class_id required' });
      const denied = _guard(body, body.school_id, body.class_id);
      if (denied) return _json(denied);
      if (_text(body.display_name) && !_field(body.display_name)) return _json({ok:false,error:'invalid_name'});
      _upsert(_classMetaSheet(), CLASS_META_FIELDS, CLASS_META_KEY_FIELDS, body, (headers) => headers.map((h) => {
        if (h === 'last_updated') return new Date().toISOString();
        if (h === 'display_name') return String(body.display_name || '').trim();
        return body[h] !== undefined ? body[h] : '';
      }));
      return _json({ ok: true });
    }

    if (body.type === 'group') {
      // addLeaves מתווסף לסכום הקיים של הקבוצה (לא דורס) - תואם את addToGroup() ב-leaves.html
      if (!_field(body.group_name)) return _json({ok:false,error:'invalid_group'});
      const add = Number(body.addLeaves) || 0;
      const rowValues = _upsert(_groupsSheet(), GROUPS_FIELDS, GROUPS_KEY_FIELDS, body, (headers, existing) => {
        const currentLeaves = existing ? Number(existing[headers.indexOf('leaves')]) || 0 : 0;
        return headers.map((h) => {
          if (h === 'last_updated') return new Date().toISOString();
          if (h === 'leaves') return currentLeaves + add;
          return body[h] !== undefined ? body[h] : '';
        });
      });
      return _json({ ok: true, leaves: rowValues[GROUPS_FIELDS.indexOf('leaves')] });
    }

    if (body.type !== 'student_save') return _json({ok:false,error:'unsupported'});
    // Optimistic concurrency for free-form data. A late beacon can never replace
    // a newer passport. Student writes cannot change names, groups or access.
    const next = Object.assign({},student);
    for (const field of ['passport1','achievements']) {
      if (body[field] === undefined) continue;
      const value = JSON.parse(body[field]);
      if (typeof body[field] !== 'string' || !value || Array.isArray(value) ||
          typeof value !== 'object' || body[field].length>49000) return _json({ok:false,error:'invalid_data'});
      if (Object.keys(value).length || !next[field]) next[field] = body[field];
    }
    const revision = _revision(next);
    if (body.revision !== _revision(student) && revision !== _revision(student)) return _json({ok:false,error:'conflict'});
    _upsert(_sheet(), FIELDS, KEY_FIELDS, student, (headers, existing) => headers.map((h,i) => {
      if (h==='last_updated' || h==='last_seen') return new Date().toISOString();
      if (/^ls\d+$/.test(h) || h==='leaves_spent') return Math.max(Number(existing[i])||0, Number(body[h])||0);
      if (h==='passport1' || h==='achievements') return next[h] || '{}';
      return existing[i];
    }));
    return _json({ok:true,revision});
  } catch (err) {
    return _json({ ok: false, error: 'request_failed' });
  } finally {
    lock.releaseLock();
  }
}
