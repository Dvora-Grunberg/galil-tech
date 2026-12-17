// assets/identity.js — זיהוי תלמיד/מורה (שלב 9ג, MASTER-WORKFLOW.md)
// זהות נשמרת מקומית ומסונכרנת מול Sheets. קוד 4 ספרות הוא מזהה לימודי, לא מנגנון אבטחה חזק.
(function () {
  const GC_ID = (window.GC_ID = {});
  const KEY_STUDENT = 'gc_identity';
  const KEY_TEACHER = 'gc_teacher_identity';
  // זהות מורה+כיתה עשירה (קוד אישי, בקשת המשתמש אחרי שלב 10) - נפרדת מ-KEY_TEACHER
  // הישן (תיוג בית-ספר קליל בלבד, עדיין בשימוש ב-index.html למעבר "מצב מורה" רגיל).
  // זו רק לגישה ל-teacher-class.html (הערות לשיעור + קצב התקדמות כיתה ספציפית).
  const KEY_TEACHER_CLASS = 'gc_teacher_class_identity';

  // מיקום הסקריפט המשותף קובע את שורש הלומדה, גם ב-GitHub Pages תחת
  // /galil-tech/ וגם בדפי שיעור שעומקם שונה. שומרים אותו בזמן טעינת הסקריפט.
  const identityScriptUrl = document.currentScript && document.currentScript.src;
  function goToStudentHome() {
    if (identityScriptUrl) {
      location.replace(new URL('../index.html', identityScriptUrl).href);
      return;
    }
    // גיבוי לסביבה שבה הסקריפט נטען שלא דרך תג script רגיל.
    const path = location.pathname || '';
    const prefix = /\/elementary\/lessons\/[^/]+$/.test(path) ? '../../'
      : /\/lessons\/[^/]+$/.test(path) ? '../' : '';
    location.replace(prefix + 'index.html');
  }

  function qs(name) {
    return new URLSearchParams(location.search).get(name);
  }
  function rand4() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  GC_ID.getIdentity = function () {
    try { return JSON.parse(localStorage.getItem(KEY_STUDENT) || 'null'); } catch (e) { return null; }
  };
  GC_ID.setIdentity = function (obj) {
    localStorage.setItem(KEY_STUDENT, JSON.stringify(obj));
    // דפים שתלויים בבית הספר (למשל index.html - מסלול יסודי/חטיבה) מרנדרים מחדש
    try { window.dispatchEvent(new Event('gc:identity')); } catch (e) {}
  };
  GC_ID.clearIdentity = function () {
    localStorage.removeItem(KEY_STUDENT);
  };

  // מוחק את כל ההתקדמות האישית מהמחשב הזה (עלים, דרכון, הישגים, דגלי-השלמה, נעילת
  // שיעורים) — לא את הזהות עצמה (ראה clearIdentity). ההתקדמות האמיתית נשארת בטוחה
  // בגיליון תחת הקוד האישי, ותחזור אוטומטית (GC_SYNC.pullMine) כשמזדהים איתו שוב.
  GC_ID.wipeLocalProgress = function () {
    for (let i = 1; i <= 17; i++) {
      localStorage.removeItem('ls' + i);
      localStorage.removeItem('lesson' + i + '_completed');
      localStorage.removeItem('gc_qseed_' + i);
    }
    localStorage.removeItem('passport1');
    localStorage.removeItem('gc_passport_pending');
    localStorage.removeItem('plantName');
    localStorage.removeItem('gc_achievements');
    localStorage.removeItem('gc_msk');
    localStorage.removeItem('leaves_spent');
    localStorage.removeItem('studentName');
    localStorage.removeItem('gc_unlocked_through');
  };

  // "השיעור הגבוה ביותר שמותר לפתוח" = max(הערך השמור, השיעור שאחרי השיעור האחרון
  // שסומן lesson{N}_completed). «הושלם» = הגיע לשלב האחרון בלומדה (core.js) - בלי דרישת
  // מקסימום עלים (GC.LESSON_MAX נשאר לגיימיפיקציה בלבד). לעולם לא מוריד ערך קיים.
  GC_ID.computeUnlockedThrough = function () {
    const current = parseInt(localStorage.getItem('gc_unlocked_through') || '1', 10) || 1;
    let lastDone = 0;
    for (let n = 1; n <= 17; n++) {
      if (localStorage.getItem('lesson' + n + '_completed') === '1') lastDone = n;
    }
    return Math.max(current, Math.min(17, lastDone + 1));
  };
  // מחשב ושומר מקומית; מחזיר את הערך. נקרא מ-core.js ברגע סיום שיעור ומ-index.html אחרי pullMine.
  GC_ID.syncUnlockedThrough = function () {
    const n = GC_ID.computeUnlockedThrough();
    localStorage.setItem('gc_unlocked_through', n);
    return n;
  };

  // יציאה מלאה מהסשן (פינוי מחשב משותף): שומר את הנעילה העדכנית, דוחף סנכרון אחרון,
  // ואז מנקה זהות+התקדמות מקומית ומרענן. ההתקדמות חוזרת מהגיליון בכניסה הבאה.
  GC_ID.logout = function () {
    const id = GC_ID.getIdentity();
    GC_ID.syncUnlockedThrough();
    const finish = function () {
      GC_ID.clearIdentity();
      GC_ID.wipeLocalProgress();
      location.reload();
    };
    const sync = (window.GC_SYNC && typeof GC_SYNC.pushNow === 'function') ? GC_SYNC.pushNow() : Promise.resolve();
    const timeout = new Promise((resolve) => setTimeout(resolve, 4000));
    return Promise.race([sync, timeout]).then(finish).catch(finish);
  };
  GC_ID.getTeacherIdentity = function () {
    try { return JSON.parse(localStorage.getItem(KEY_TEACHER) || 'null'); } catch (e) { return null; }
  };
  GC_ID.setTeacherIdentity = function (obj) {
    localStorage.setItem(KEY_TEACHER, JSON.stringify(obj));
  };
  GC_ID.clearTeacherIdentity = function () {
    localStorage.removeItem(KEY_TEACHER);
  };

  GC_ID.getTeacherClassIdentity = function () {
    try { return JSON.parse(localStorage.getItem(KEY_TEACHER_CLASS) || 'null'); } catch (e) { return null; }
  };
  GC_ID.setTeacherClassIdentity = function (obj) {
    localStorage.setItem(KEY_TEACHER_CLASS, JSON.stringify(obj));
  };
  GC_ID.clearTeacherClassIdentity = function () {
    localStorage.removeItem(KEY_TEACHER_CLASS);
    localStorage.removeItem('gc_teacher_notes');
  };

  // ── תג זיהוי קטן בפינת המסך (תלמיד) ──
  function renderBadge() {
    if (!document.body) return; // נקרא לפעמים עוד לפני שה-<body> נטען (ensureStudentIdentity ב-<head>); DOMContentLoaded יקרא שוב בהמשך
    const old = document.getElementById('gc-id-badge');
    if (old) old.remove();
    const id = GC_ID.getIdentity();
    if (!id) return;
    const b = document.createElement('div');
    b.id = 'gc-id-badge';
    // right (לא left) - כדי לא להתנגש עם #mascot-wrap שקבוע bottom-left בכל דפי הלומדה
    b.style.cssText = 'position:fixed;bottom:10px;right:10px;z-index:9998;background:white;border:2px solid #d1fae5;border-radius:16px;padding:6px 12px;font-family:Heebo,sans-serif;font-size:.72rem;color:#166534;box-shadow:0 2px 10px rgba(0,0,0,.12);direction:rtl;cursor:pointer;max-width:230px;line-height:1.5;';
    b.innerHTML = '🏫 ' + esc(id.school || '—') + ' · ' + esc(id.className || '—') + '<br><b>' + esc(id.name || 'תלמיד/ה') + '</b> (' + esc(id.code || '----') + ') · <span style="text-decoration:underline">החלף/י</span>';
    b.onclick = function () {
      const unsynced = localStorage.getItem('gc_passport_pending');
      const question = unsynced
        ? 'יש שינויים בדרכון שעדיין לא סונכרנו. כדאי לחזור לדרכון ולנסות שוב לפני היציאה. לצאת בכל זאת?'
        : 'לסיים ולפנות את המחשב לתלמיד/ה הבא/ה?\nההתקדמות שלכם שמורה בענן תחת הקוד ' + esc(id.code || '----') + ', ותחזור אוטומטית כשתיכנסו איתו שוב (גם ממחשב אחר).';
      if (confirm(question)) {
        GC_ID.logout();
      }
    };
    document.body.appendChild(b);
  }

  function esc(s) {
    return String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  }

  // ── מודל כניסה לתלמיד/קבוצה ──
  // אם GC_ROSTER טעון (data/roster.js) — בית ספר וכיתה נבחרים מרשימה סגורה (SELECT),
  // ובחירת בית ספר מרעננת את רשימת הכיתות. בלי roster — נשאר input חופשי כמו קודם.
  // ה-value הוא שם בית הספר (לא ה-id) - זה מה שנשמר ב-school_id בגיליון מאז ההתחלה,
  // ושינוי שלו היה מנתק תלמידים קיימים מהשורות שלהם. מתחיל ב"בחרו" כדי שלא ייבחר
  // בטעות בית הספר הראשון ברשימה.
  function schoolOptionsHtml(selected) {
    return '<option value="">— בחרו בית ספר —</option>' + GC_ROSTER.schools.map(function (s) {
      return '<option value="' + esc(s.name) + '"' + (s.name === selected ? ' selected' : '') + '>' + esc(s.name) + '</option>';
    }).join('');
  }
  function classOptionsHtml(schoolName, selected) {
    const s = GC_ROSTER.schoolByName ? GC_ROSTER.schoolByName(schoolName)
      : GC_ROSTER.schools.find(function (sc) { return sc.name === schoolName; });
    if (!s) return '<option value="">— קודם בחרו בית ספר —</option>';
    const list = s.classes.length === 1 ? '' : '<option value="">— בחרו כיתה —</option>';
    return list + s.classes.map(function (c) {
      return '<option value="' + esc(c.id) + '"' + (c.id === selected ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
  }

  function showStudentModal(prefill) {
    if (document.getElementById('gc-id-modal')) return;
    prefill = prefill || {};
    const hasRoster = !!(window.GC_ROSTER && GC_ROSTER.schools && GC_ROSTER.schools.length);
    const overlay = document.createElement('div');
    overlay.id = 'gc-id-modal';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;font-family:Heebo,sans-serif;direction:rtl;';
    const fieldStyle = 'display:block;width:100%;padding:11px 12px;border:2px solid #d1d5db;border-radius:10px;margin:5px 0 16px;font-size:1rem;box-sizing:border-box;background:white;color:#1f2937;';
    const labelStyle = 'display:block;font-size:.9rem;font-weight:700;color:#374151;';
    const primaryStyle = 'width:100%;background:#166534;color:white;border:none;padding:12px;border-radius:10px;font-size:1rem;font-weight:800;cursor:pointer;';
    const linkStyle = 'background:none;border:none;color:#166534;text-decoration:underline;text-underline-offset:3px;font-size:.85rem;font-weight:600;cursor:pointer;padding:7px;';
    const defaultSchool = prefill.school || '';
    const schoolField = hasRoster
      ? '<select id="gc-id-school" required style="' + fieldStyle + '">' + schoolOptionsHtml(defaultSchool) + '</select>'
      : '<input id="gc-id-school" required value="' + esc(defaultSchool) + '" style="' + fieldStyle + '">';
    const classField = hasRoster
      ? '<select id="gc-id-class" required style="' + fieldStyle + '">' + classOptionsHtml(defaultSchool, prefill.className || '') + '</select>'
      : '<input id="gc-id-class" required value="' + esc(prefill.className || '') + '" style="' + fieldStyle + '">';
    overlay.innerHTML =
      '<div role="dialog" aria-modal="true" aria-labelledby="gc-id-title" style="background:white;border-radius:24px;max-width:410px;width:100%;padding:28px;box-shadow:0 20px 60px rgba(0,0,0,.3);max-height:90vh;overflow:auto;box-sizing:border-box;">' +
      '<div style="font-size:2rem;text-align:center;margin-bottom:6px;" aria-hidden="true">🌱</div>' +
      '<h2 id="gc-id-title" style="font-weight:900;font-size:1.4rem;text-align:center;color:#166534;margin:0 0 8px;">גדלים למחר</h2>' +
      '<p id="gc-id-subtitle" style="font-size:.95rem;color:#4b5563;text-align:center;margin:0 0 22px;">כניסה ללומדה</p>' +
      '<form id="gc-id-form">' +
      '<div id="gc-id-fields">' +
      '<label for="gc-id-name" style="' + labelStyle + '">שם פרטי</label>' +
      '<input id="gc-id-name" required autocomplete="given-name" value="' + esc(prefill.name || '') + '" style="' + fieldStyle + '" placeholder="למשל: דנה">' +
      '<div id="gc-id-lastname-wrap" hidden>' +
      '<label for="gc-id-lastname" style="' + labelStyle + '">שם משפחה</label>' +
      '<input id="gc-id-lastname" required autocomplete="family-name" style="' + fieldStyle + '" placeholder="למשל: לוי">' +
      '</div>' +
      '<div id="gc-id-code-wrap">' +
      '<label for="gc-id-existing-code" style="' + labelStyle + '">קוד אישי</label>' +
      '<input id="gc-id-existing-code" required type="text" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" dir="ltr" style="' + fieldStyle + 'text-align:center;letter-spacing:.35em;" placeholder="4 ספרות">' +
      '</div>' +
      '<div id="gc-id-school-wrap" hidden>' +
      '<label for="gc-id-school" style="' + labelStyle + '">בית ספר</label>' + schoolField +
      '<label for="gc-id-class" style="' + labelStyle + '">כיתה</label>' + classField +
      '</div></div>' +
      '<div id="gc-id-err" role="alert" hidden style="color:#b91c1c;font-size:.85rem;line-height:1.5;margin-bottom:12px;"></div>' +
      '<button id="gc-id-submit" type="submit" style="' + primaryStyle + '">כניסה</button>' +
      '</form>' +
      '<div id="gc-id-links" style="text-align:center;margin-top:10px;">' +
      '<button id="gc-id-forgot" type="button" style="' + linkStyle + '">שכחתם את הקוד?</button>' +
      '<div style="border-top:1px solid #e5e7eb;margin-top:7px;padding-top:11px;font-size:.85rem;color:#4b5563;">' +
      'עוד לא נרשמתם? <button id="gc-id-register" type="button" style="' + linkStyle + '">רישום בפעם הראשונה</button></div>' +
      '</div>' +
      '<div id="gc-id-help" hidden style="text-align:center;color:#374151;font-size:.95rem;line-height:1.7;">' +
      '<p>פנו למדריך או למדריכה ובקשו את הקוד האישי שלכם. אפשר למצוא אותו ברשימת התלמידים של הכיתה.</p>' +
      '<p>אל תירשמו שוב, כדי שלא תאבדו את ההתקדמות שכבר צברתם.</p></div>' +
      '<div id="gc-id-confirm" hidden style="text-align:center;color:#374151;">' +
      '<p>זה הקוד האישי שלכם. רשמו אותו או צלמו את המסך.</p>' +
      '<div id="gc-id-confirm-code" dir="ltr" style="font-size:2.4rem;font-weight:900;letter-spacing:.2em;background:#f0fdf4;color:#166534;border:1px solid #bbf7d0;border-radius:12px;padding:16px;margin:16px 0;"></div>' +
      '<button id="gc-id-confirm-go" type="button" style="' + primaryStyle + '">שמרתי את הקוד, כניסה ללומדה</button></div>' +
      '<button id="gc-id-back" type="button" hidden style="' + linkStyle + 'width:100%;margin-top:12px;">חזרה לכניסה</button>' +
      '<button id="gc-id-skip" type="button" style="display:block;margin:14px auto 0;background:none;border:0;color:#64748b;text-decoration:underline;font-size:.8rem;cursor:pointer;padding:7px;">המשך ללא הזדהות</button>' +
      '</div>';
    document.body.appendChild(overlay);

    const el = (id) => overlay.querySelector('#gc-id-' + id);
    const form = el('form'), name = el('name'), lastname = el('lastname'), code = el('existing-code');
    const school = el('school'), className = el('class'), submit = el('submit');
    let mode = 'login', busy = false, needsClass = false, registeredId = null, pendingId = null, legacyRow = null;

    // hidden attribute must remain effective even when a field has display:block inline.
    function show(element, visible) { element.hidden = !visible; element.style.display = visible ? '' : 'none'; }
    function error(message) {
      el('err').textContent = message || '';
      show(el('err'), !!message);
    }
    function refreshClassFields() {
      const wantClass = mode === 'register' || (mode === 'login' && needsClass);
      show(el('school-wrap'), wantClass);
      school.disabled = !wantClass || busy;
      className.disabled = !wantClass || busy;
    }
    function setBusy(value) {
      busy = value;
      form.setAttribute('aria-busy', String(value));
      for (const control of overlay.querySelectorAll('button, input, select')) control.disabled = value;
      code.disabled = value || mode !== 'login';
      lastname.disabled = value || (mode !== 'register' && mode !== 'completeName');
      refreshClassFields();
      submit.textContent = value ? 'רגע, בודקים…' : mode === 'register' ? 'הרשמה וקבלת קוד' : mode === 'completeName' ? 'שמירת השם וכניסה' : 'כניסה';
      submit.style.opacity = value ? '.65' : '1';
      if (!value && mode === 'confirm') el('confirm-go').focus();
      if (!value && mode === 'completeName') lastname.focus();
    }
    function setMode(next) {
      mode = next;
      needsClass = false;
      error('');
      show(form, next === 'login' || next === 'register' || next === 'completeName');
      show(el('lastname-wrap'), next === 'register' || next === 'completeName');
      lastname.disabled = next !== 'register' && next !== 'completeName';
      show(el('code-wrap'), next === 'login');
      code.disabled = next !== 'login';
      show(el('links'), next === 'login');
      show(el('help'), next === 'help');
      show(el('confirm'), next === 'confirm');
      show(el('back'), next === 'register' || next === 'help' || next === 'completeName');
      show(el('skip'), next === 'login');
      el('subtitle').textContent = {
        login: 'כניסה ללומדה', register: 'רישום בפעם הראשונה',
        help: 'שחזור הקוד האישי', confirm: 'נרשמתם בהצלחה!',
        completeName: 'עדכון חד-פעמי: השלימו את שמכם המלא'
      }[next];
      name.placeholder = 'למשל: דנה';
      submit.textContent = next === 'register' ? 'הרשמה וקבלת קוד' : next === 'completeName' ? 'שמירת השם וכניסה' : 'כניסה';
      refreshClassFields();
      if (next === 'login' || next === 'register') name.focus();
      else if (next === 'completeName') lastname.focus();
      else if (next === 'help') el('back').focus();
      else el('confirm-go').focus();
    }

    if (hasRoster) school.addEventListener('change', function () {
      className.innerHTML = classOptionsHtml(this.value, '');
    });
    code.addEventListener('input', function () { this.value = this.value.replace(/\D/g, '').slice(0, 4); });
    lastname.addEventListener('input', function () { error(''); });
    name.addEventListener('input', function () {
      if (needsClass) { needsClass = false; refreshClassFields(); }
      error('');
    });
    code.addEventListener('input', function () {
      if (needsClass) { needsClass = false; refreshClassFields(); }
      error('');
    });

    function startSession(id, row) {
      // במחשבים משותפים אסור להכניס עלים או דרכונים של אורחים לחשבון אחר.
      GC_ID.wipeLocalProgress();
      if (row) GC_SYNC.mergeStudentRow(row);
      GC_ID.setIdentity(Object.assign({}, id, { savedAt: Date.now() }));
      sessionStorage.removeItem('gc_id_skipped');
      // לאחר כל כניסה או רישום, אפילו אם הגעתם מקישור ישיר לשיעור,
      // נוחתים בעמוד הבית. שם התלמידים בוחרים בעצמם לאן להמשיך.
      goToStudentHome();
    }
    function chooseCode() {
      // קוד 4 ספרות נשאר תואם לקודים הקיימים; אקראיות טובה יותר במידת האפשר.
      if (window.crypto && crypto.getRandomValues) {
        return String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 9000);
      }
      return rand4();
    }
    function validRow(row) {
      return row && row.school_id && row.class_id && /^\d{4}$/.test(String(row.code)) && row.student_name;
    }
    function identityFromRow(row) {
      return { school: String(row.school_id), className: String(row.class_id), name: String(row.student_name),
        code: String(row.code), track: row.track || 'middle' };
    }
    function sameRegistration(a, b) {
      return a && b && a.school === b.school && a.className === b.className && GC_SYNC.sameStudentName(a.name, b.name);
    }
    const connectionError = 'לא הצלחנו להתחבר כרגע. בדקו את החיבור לאינטרנט ונסו שוב.';

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (busy || (mode !== 'login' && mode !== 'register' && mode !== 'completeName')) return;
      const studentName = name.value.trim().replace(/\s+/g, ' ');
      const familyName = lastname.value.trim().replace(/\s+/g, ' ');
      const fullName = studentName + ' ' + familyName;
      const studentCode = code.value.trim();
      const selectedSchool = school.value.trim(), selectedClass = className.value.trim();
      if (!studentName) { error('יש למלא שם פרטי.'); name.focus(); return; }
      if ((mode === 'register' || mode === 'completeName') && !familyName) { error('יש למלא שם משפחה.'); lastname.focus(); return; }
      if (mode === 'login' && !/^\d{4}$/.test(studentCode)) { error('הקוד האישי מורכב מ-4 ספרות.'); code.focus(); return; }
      if ((mode === 'register' || needsClass) && (!selectedSchool || !selectedClass)) {
        error('יש לבחור בית ספר וכיתה.'); return;
      }
      if (!window.GC_SYNC || !GC_SYNC.rowsForCode) { error(connectionError); return; }
      error('');
      setBusy(true);
      try {
        if (mode === 'login') {
          const response = await GC_SYNC.rowsForCode(studentCode);
          if (!response.ok) { error(connectionError); return; }
          let matches = response.rows.filter((r) => validRow(r) && String(r.code) === studentCode && GC_SYNC.matchesLoginName(r.student_name, studentName));
          if (needsClass) matches = matches.filter((r) => String(r.school_id) === selectedSchool && String(r.class_id) === selectedClass);
          if (matches.length === 1) {
            const row = matches[0];
            // בחשבונות ישנים נשמר לעיתים שם פרטי בלבד. אי אפשר להסיק את שם
            // המשפחה ללא מידע מהתלמיד/ה, ולכן נבקש השלמה חד-פעמית לאחר אימות הקוד.
            if (!/\s/.test(String(row.student_name).trim())) {
              legacyRow = row;
              name.value = String(row.student_name).trim();
              lastname.value = '';
              setMode('completeName');
            } else {
              startSession(identityFromRow(row), row);
            }
          } else if (matches.length > 1 && !needsClass) {
            needsClass = true;
            error('מצאנו יותר מחשבון אחד עם אותם פרטים. יש לבחור בית ספר וכיתה.');
          } else if (matches.length > 1) {
            error('לא ניתן לזהות חשבון יחיד. פנו למדריך או למדריכה לקבלת עזרה.');
          } else {
            error('לא נמצא חשבון עם הפרטים האלה. בדקו שהשם והקוד זהים לאלה שאיתם נרשמתם.');
          }
          return;
        }

        if (mode === 'completeName') {
          if (!legacyRow) { error('יש לחזור לכניסה ולנסות שוב.'); return; }
          const response = await GC_SYNC.completeStudentName(legacyRow, fullName);
          if (!response || !response.ok) { error(connectionError); return; }
          const updated = Object.assign({}, legacyRow, { student_name: fullName });
          startSession(identityFromRow(updated), updated);
          return;
        }

        const id = { school: selectedSchool, className: selectedClass, name: fullName, track: 'middle' };
        // אם חיבור נפל אחרי כתיבה, נסיון חוזר לא יוצר מיד קוד נוסף.
        if (sameRegistration(pendingId, id)) id.code = pendingId.code;
        else pendingId = null;
        let available = false;
        for (let i = 0; i < 8; i++) {
          id.code = id.code || chooseCode();
          const response = await GC_SYNC.rowsForCode(id.code);
          if (!response.ok) { error(connectionError); return; }
          if (!response.rows.length) { available = true; break; }
          if (pendingId && response.rows.length === 1 && validRow(response.rows[0]) &&
              sameRegistration(identityFromRow(response.rows[0]), id)) {
            registeredId = identityFromRow(response.rows[0]);
            el('confirm-code').textContent = registeredId.code;
            setMode('confirm');
            return;
          }
          id.code = null;
          pendingId = null;
        }
        if (!available) { error('לא הצלחנו למצוא קוד פנוי. נסו שוב.'); return; }
        pendingId = Object.assign({}, id);
        const response = await GC_SYNC.registerStudent(id);
        if (!response || !response.ok) { error(connectionError); return; }
        registeredId = id;
        el('confirm-code').textContent = id.code;
        setMode('confirm');
      } catch (e) {
        error(connectionError);
      } finally {
        setBusy(false);
      }
    });

    el('register').onclick = () => setMode('register');
    el('forgot').onclick = () => setMode('help');
    el('back').onclick = () => { legacyRow = null; lastname.value = ''; setMode('login'); };
    el('confirm-go').onclick = () => { if (registeredId) startSession(registeredId); };
    el('skip').onclick = function () {
      sessionStorage.setItem('gc_id_skipped', '1');
      goToStudentHome();
    };
    setMode('login');
  }

  GC_ID.ensureStudentIdentity = function () {
    const urlSchool = qs('school'), urlClass = qs('class'), urlStudent = qs('student'), urlName = qs('name');
    if (urlSchool || urlClass || urlStudent) {
      // קישור עם פרמטרים (למשל ששיתפה המורה) — מאמצים ושומרים בלי לשאול שוב
      GC_ID.setIdentity({ school: urlSchool || '', className: urlClass || '', name: urlName || '', code: urlStudent || rand4(), savedAt: Date.now() });
      renderBadge();
      return;
    }
    if (GC_ID.getIdentity()) { renderBadge(); return; }
    if (sessionStorage.getItem('gc_id_skipped') === '1') return;
    const show = function () { showStudentModal(); };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  };

  // ── מודל כניסה למורה+כיתה (קוד נפרד לכל צירוף מורה+כיתה - מורה עם 5 כיתות
  // מחזיק/ה 5 קודים שונים, אחד לכל כיתה) - לגישה ל-teacher-class.html בלבד. ──
  function showTeacherClassModal(prefill, onReady) {
    prefill = prefill || {};
    const overlay = document.createElement('div');
    overlay.id = 'gc-tc-modal';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;font-family:Heebo,sans-serif;direction:rtl;';
    overlay.innerHTML =
      '<div style="background:white;border-radius:24px;max-width:420px;width:100%;padding:28px;box-shadow:0 20px 60px rgba(0,0,0,.3);max-height:90vh;overflow:auto;">' +
      '<div style="font-size:2rem;text-align:center;margin-bottom:6px;">🍎</div>' +
      '<h2 style="font-weight:900;font-size:1.3rem;text-align:center;color:#166534;margin-bottom:4px;">הכיתה שלי</h2>' +
      '<p style="font-size:.85rem;color:#666;text-align:center;margin-bottom:18px;">מלמדים כמה כיתות? כל כיתה מקבלת קוד נפרד משלה - כך שההערות והנתונים לא מתערבבים</p>' +
      '<label style="font-size:.8rem;font-weight:700;color:#333;">בית ספר</label>' +
      '<input id="gc-tc-school" value="' + esc(prefill.school || '') + '" style="width:100%;padding:10px;border:2px solid #e5e7eb;border-radius:10px;margin:4px 0 12px;font-size:.9rem;box-sizing:border-box;" placeholder="למשל: מעלה">' +
      '<label style="font-size:.8rem;font-weight:700;color:#333;">כיתה</label>' +
      '<input id="gc-tc-class" value="' + esc(prefill.className || '') + '" style="width:100%;padding:10px;border:2px solid #e5e7eb;border-radius:10px;margin:4px 0 12px;font-size:.9rem;box-sizing:border-box;" placeholder="למשל: ח1">' +
      '<label style="font-size:.8rem;font-weight:700;color:#333;">שם המורה</label>' +
      '<input id="gc-tc-name" style="width:100%;padding:10px;border:2px solid #e5e7eb;border-radius:10px;margin:4px 0 12px;font-size:.9rem;box-sizing:border-box;" placeholder="למשל: רונית">' +
      '<div id="gc-tc-err" style="display:none;color:#dc2626;font-size:.78rem;margin-bottom:8px;">נא למלא בית ספר, כיתה ושם לפני שממשיכים</div>' +
      '<div style="display:flex;gap:8px;margin-bottom:14px;">' +
      '<button id="gc-tc-new" style="flex:1;background:#166534;color:white;border:none;padding:10px;border-radius:10px;font-weight:800;cursor:pointer;">🆕 קוד חדש לכיתה הזו</button>' +
      '<button id="gc-tc-existing-toggle" style="flex:1;background:#f3f4f6;color:#333;border:none;padding:10px;border-radius:10px;font-weight:800;cursor:pointer;">🔑 יש לי כבר קוד</button>' +
      '</div>' +
      '<div id="gc-tc-existing-wrap" style="display:none;margin-bottom:10px;">' +
      '<input id="gc-tc-existing-code" maxlength="4" style="width:100%;padding:10px;border:2px solid #e5e7eb;border-radius:10px;font-size:1.2rem;text-align:center;letter-spacing:6px;box-sizing:border-box;" placeholder="1234">' +
      '<button id="gc-tc-existing-go" style="width:100%;margin-top:8px;background:#166534;color:white;border:none;padding:10px;border-radius:10px;font-weight:800;cursor:pointer;">המשך/י</button>' +
      '</div>' +
      '</div>';
    document.body.appendChild(overlay);

    function fields() {
      return {
        school: document.getElementById('gc-tc-school').value.trim(),
        className: document.getElementById('gc-tc-class').value.trim(),
        teacherName: document.getElementById('gc-tc-name').value.trim(),
      };
    }
    function valid(f) {
      if (!f.school || !f.className || !f.teacherName) {
        document.getElementById('gc-tc-err').style.display = 'block';
        return false;
      }
      return true;
    }
    function finish(code) {
      const f = fields();
      if (!valid(f)) return false;
      GC_ID.setTeacherClassIdentity({ school: f.school, className: f.className, teacherName: f.teacherName, code: code, savedAt: Date.now() });
      overlay.remove();
      renderTeacherClassBadge();
      return true;
    }

    document.getElementById('gc-tc-new').onclick = function () {
      const code = rand4();
      if (finish(code)) {
        alert('הקוד לכיתה הזו הוא: ' + code + '\nתזכרו אותו - תצטרכו אותו כדי לחזור לאותה כיתה ממחשב אחר, ואם אתם מלמדים כמה כיתות תצטרכו קוד נפרד לכל אחת.');
        if (window.GC_SYNC && typeof GC_SYNC.pushTeacherNotesNow === 'function') GC_SYNC.pushTeacherNotesNow();
        if (onReady) onReady(GC_ID.getTeacherClassIdentity());
      }
    };
    document.getElementById('gc-tc-existing-toggle').onclick = function () {
      document.getElementById('gc-tc-existing-wrap').style.display = 'block';
    };
    document.getElementById('gc-tc-existing-go').onclick = function () {
      const code = document.getElementById('gc-tc-existing-code').value.trim();
      if (!/^\d{4}$/.test(code)) { alert('קוד צריך להיות 4 ספרות'); return; }
      if (finish(code)) {
        if (window.GC_SYNC && typeof GC_SYNC.pullTeacherMine === 'function') GC_SYNC.pullTeacherMine();
        if (onReady) onReady(GC_ID.getTeacherClassIdentity());
      }
    };
  }

  // תג זיהוי מורה+כיתה - נפרד מתג התלמיד/ה (renderBadge), רק בעמוד teacher-class.html.
  function renderTeacherClassBadge() {
    if (!document.body) return;
    const old = document.getElementById('gc-tc-badge');
    if (old) old.remove();
    const t = GC_ID.getTeacherClassIdentity();
    if (!t) return;
    const b = document.createElement('div');
    b.id = 'gc-tc-badge';
    b.style.cssText = 'position:fixed;bottom:10px;right:10px;z-index:9998;background:white;border:2px solid #d1fae5;border-radius:16px;padding:6px 12px;font-family:Heebo,sans-serif;font-size:.72rem;color:#166534;box-shadow:0 2px 10px rgba(0,0,0,.12);direction:rtl;cursor:pointer;max-width:230px;line-height:1.5;';
    b.innerHTML = '🍎 ' + esc(t.school || '—') + ' · ' + esc(t.className || '—') + '<br><b>' + esc(t.teacherName || 'מורה') + '</b> (' + esc(t.code || '----') + ') · <span style="text-decoration:underline">להחליף כיתה</span>';
    b.onclick = function () {
      if (confirm('להחליף לכיתה אחרת? (ההערות של הכיתה הנוכחית שמורות בענן תחת הקוד ' + esc(t.code || '----') + ' - יחזרו אם תיכנסו איתו שוב)')) {
        GC_ID.clearTeacherClassIdentity();
        location.reload();
      }
    };
    document.body.appendChild(b);
  }

  // חוסם עד שנבחרה כיתה (בניגוד לתלמיד/ה - אין "דלג/י", כי בלי זהות אין מה להציג בדף
  // הזה בכלל). קורא ל-teacher-class.html בלבד, לא לכל עמוד.
  GC_ID.ensureTeacherClassIdentity = function (onReady) {
    const existing = GC_ID.getTeacherClassIdentity();
    if (existing) { renderTeacherClassBadge(); if (onReady) onReady(existing); return; }
    const show = function () { showTeacherClassModal(null, onReady); };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  };

  // ── מורה: זיהוי בית-ספר קליל, לא חוסם (שלב 9ג — הרשאות אמיתיות רק ב-9ד/9ה) ──
  GC_ID.ensureTeacherIdentity = function () {
    const existing = GC_ID.getTeacherIdentity();
    if (existing && existing.school) return existing;
    const school = prompt('לאיזה בית ספר את/ה שייכ/ת? (לתיוג בלבד כרגע — הפרדת הרשאות אמיתית תיבנה בהמשך)');
    if (school && school.trim()) {
      GC_ID.setTeacherIdentity({ school: school.trim(), savedAt: Date.now() });
    }
    return GC_ID.getTeacherIdentity();
  };

  window.addEventListener('gc:identity', renderBadge);
  window.addEventListener('DOMContentLoaded', renderBadge);
})();
