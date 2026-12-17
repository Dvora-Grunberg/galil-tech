// assets/sheets-sync.js — סנכרון ל-Google Sheets (שלב 9ד, MASTER-WORKFLOW.md)
// שכבה דקה מעל GC_ID (זהות, שלב 9ג) + מפתחות ls{N}/passport1 הקיימים ב-core.js.
// לא פעיל כברירת מחדל — ראה data/sheets-config.js (enabled=false עד שיש Apps Script פרוס).
(function () {
  const GC_SYNC = (window.GC_SYNC = {});
  let syncTimer = null;

  function cfg() {
    return window.SHEETS_CONFIG || { enabled: false };
  }

  function collectPayload() {
    const id = window.GC_ID && GC_ID.getIdentity();
    if (!id) return null;
    const payload = {
      token: cfg().token,
      track: id.track || 'middle', // שומרים על המסלול של הרשומה הקיימת; ברירת המחדל תואמת לגרסה הקודמת
      school_id: id.school || '',
      class_id: id.className || '',
      group_name: '',
      student_name: id.name || '',
      code: id.code || '',
      leaves_spent: localStorage.getItem('leaves_spent') || '0',
      passport1: localStorage.getItem('passport1') || '{}',
      achievements: localStorage.getItem('gc_achievements') || '{}',
      // השיעור הגבוה ביותר שמותר לפתוח - משתקף מהערך המקומי. הקידום קורה ברגע שמסומן
      // lesson{N}_completed (core.js → GC_ID.syncUnlockedThrough), והשרת לעולם לא מוריד אותו.
      unlocked_through: localStorage.getItem('gc_unlocked_through') || '1',
    };
    for (let i = 1; i <= 17; i++) payload['ls' + i] = localStorage.getItem('ls' + i) || '0';
    return payload;
  }

  // שליחה מיידית — מחזיר Promise עם תשובת השרת (או {skipped:true} אם הסנכרון כבוי/אין זהות)
  GC_SYNC.pushNow = function () {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ skipped: true, reason: 'sync disabled' });
    const payload = collectPayload();
    if (!payload) return Promise.resolve({ skipped: true, reason: 'no identity' });
    return fetch(c.url, { method: 'POST', body: JSON.stringify(payload) })
      .then((r) => r.json())
      .catch((err) => ({ ok: false, error: String(err) }));
  };

  // סנכרון מבוזבז (debounced) — נקרא הרבה פעמים (כל addLeaves/savePassport), שולח פעם
  // אחת בפועל אחרי 3 שניות שקט, כדי לא להציף את ה-Apps Script בכל תשובת quiz בודדת.
  GC_SYNC.scheduleSync = function () {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { syncTimer = null; GC_SYNC.pushNow(); }, 3000);
  };

  // עזיבת דף (ניווט/רענון/סגירה) — מפנה מוקדם רק סנכרון שכבר היה ממתין (syncTimer פעיל),
  // ולא יוצר שליחה חדשה משלו על כל עזיבת דף. חשוב: אם היינו שולחים תמיד, מצב-ביניים ישן
  // שנתפס כאן עלול להגיע לשרת אחרי POST טרי יותר (sendBeacon לא מבטיח סדר הגעה) ולדרוס
  // אותו — "כתיבה אחרונה מנצחת" בשרת. לכן שולחים כאן רק אם יש שינוי אמיתי שממתין.
  window.addEventListener('pagehide', function () {
    if (!syncTimer) return;
    clearTimeout(syncTimer);
    syncTimer = null;
    const c = cfg();
    if (!c.enabled || !c.url) return;
    const payload = collectPayload();
    if (!payload) return;
    try {
      navigator.sendBeacon(c.url, new Blob([JSON.stringify(payload)], { type: 'text/plain' }));
    } catch (e) {}
  });

  // ── שלב 9ה: משיכת נתונים אמיתיים (לא רק שליחה) ──────────────────────────

  // מושך את השורה האישית של התלמיד/ה (לפי school+class+code) ומאחד לתוך localStorage:
  // per-lesson leaves = מקסימום בין המקומי לזה שבגיליון (אף פעם לא נסוג אחורה, גם אם
  // המכשיר הזה "מפגר" אחרי מכשיר אחר של אותו תלמיד/זוג). passport1/achievements
  // מאומצים מהגיליון רק אם המקומי עדיין ריק — כדי לא לדרוס עריכות טריות מהמכשיר הזה.
  // זיהוי לפי שם וקוד: משתמשים בשאילתה הקיימת לפי code בלבד, בלי למשוך כיתות שלמות.
  // בית הספר והכיתה נשארים חלק ממפתח הרשומה בשרת.
  const normalizeName = (name) => String(name || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('he');
  GC_SYNC.sameStudentName = (a, b) => normalizeName(a) === normalizeName(b);
  // הכניסה דורשת שם פרטי בלבד. שם מורכב, למשל שני שמות פרטיים, מתקבל גם הוא
  // אם הוא תחילית שלמה של השם הרשום (לא תחילית של מילה).
  GC_SYNC.matchesLoginName = function (savedName, enteredName) {
    const saved = normalizeName(savedName), entered = normalizeName(enteredName);
    return !!entered && (saved === entered || saved.startsWith(entered + ' '));
  };
  GC_SYNC.rowsForCode = function (code) {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, error: 'sync disabled' });
    const url = c.url + '?token=' + encodeURIComponent(c.token) + '&code=' + encodeURIComponent(code);
    return fetch(url).then((r) => r.json()).then((resp) => {
      if (!resp || !resp.ok || !Array.isArray(resp.rows)) return { ok: false, error: 'lookup failed' };
      return resp;
    }).catch((err) => ({ ok: false, error: String(err) }));
  };
  // רישום מפורש בלבד. לא משנים את המפתח של תלמיד קיים ולא שולחים התקדמות אורח.
  GC_SYNC.registerStudent = function (id) {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, error: 'sync disabled' });
    const payload = {
      token: c.token, track: id.track || 'middle',
      school_id: id.school, class_id: id.className, student_name: id.name, code: id.code,
      group_name: '', passport1: '{}', achievements: '{}', unlocked_through: 1, leaves_spent: 0
    };
    for (let i = 1; i <= 17; i++) payload['ls' + i] = 0;
    return fetch(c.url, { method: 'POST', body: JSON.stringify(payload) })
      .then((r) => r.json()).catch((err) => ({ ok: false, error: String(err) }));
  };

  // השלמת שם משפחה בחשבון ישן: אותו מפתח בדיוק. ה-upsert הקיים בשרת משמר
  // את ההתקדמות ואת ה-JSON כשהם לא נשלחים; אין רישום מחדש או יצירת קוד.
  GC_SYNC.completeStudentName = function (row, fullName) {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, error: 'sync disabled' });
    const payload = {
      token: c.token, track: row.track || 'middle', school_id: row.school_id,
      class_id: row.class_id, code: String(row.code), student_name: fullName,
      group_name: row.group_name || ''
    };
    return fetch(c.url, { method: 'POST', body: JSON.stringify(payload) })
      .then((r) => r.json()).catch((err) => ({ ok: false, error: String(err) }));
  };

  GC_SYNC.mergeStudentRow = function (row) {
    for (let i = 1; i <= 17; i++) {
      const key = 'ls' + i;
      const local = parseInt(localStorage.getItem(key) || '0');
      const remote = parseInt(row[key] || 0);
      if (remote > local) localStorage.setItem(key, remote);
    }
    // A streak restored from another device has already been earned.
    if (window.GC && typeof GC.getStreak === 'function') GC._lastStreakBonus = Math.floor(GC.getStreak() / 3);
    const localSpent = parseInt(localStorage.getItem('leaves_spent') || '0');
    const remoteSpent = parseInt(row.leaves_spent || 0);
    if (remoteSpent > localSpent) localStorage.setItem('leaves_spent', remoteSpent);
    const localUnlocked = parseInt(localStorage.getItem('gc_unlocked_through') || '1');
    const remoteUnlocked = parseInt(row.unlocked_through || 1);
    if (remoteUnlocked > localUnlocked) localStorage.setItem('gc_unlocked_through', remoteUnlocked);
    const localPassport = localStorage.getItem('passport1');
    if ((!localPassport || localPassport === '{}') && row.passport1 && row.passport1 !== '{}') {
      localStorage.setItem('passport1', row.passport1);
    } else if (localPassport && row.passport1) {
      // An already signed-in computer can have a passport but no history, or
      // older results for another lesson. Preserve unrelated local passport edits.
      try {
        const local = JSON.parse(localPassport), remote = JSON.parse(row.passport1);
        if (remote && remote.lessonProgress && typeof remote.lessonProgress === 'object') {
          const merged = { ...remote, ...local };
          merged.lessonProgress = { ...local.lessonProgress };
          for (const [k,theirs] of Object.entries(remote.lessonProgress)) {
            if (!/^(elementary|middle):([1-9]|1[0-7])$/.test(k) || !theirs || typeof theirs !== 'object') continue;
            const ours = merged.lessonProgress[k];
            if (!ours || Number(theirs.updated) > Number(ours.updated || 0)) merged.lessonProgress[k] = theirs;
          }
          merged.answers = { ...local.answers };
          for (const [k,answer] of Object.entries(remote.answers || {})) {
            if (!/^[a-zA-Z0-9_-]+$/.test(k) || ['__proto__','constructor','prototype'].includes(k)) continue;
            const existing = merged.answers[k];
            if (answer && (!existing || Number(answer.ts) > Number(existing.ts || 0))) {
              merged.answers[k] = answer;
              if (typeof answer.text === 'string') merged[k] = answer.text;
            }
          }
          const text = JSON.stringify(merged);
          if (text !== localPassport) localStorage.setItem('passport1',text);
        }
      } catch (e) { /* retain the existing local passport when a cell is malformed */ }
    }
    const localAch = localStorage.getItem('gc_achievements');
    if ((!localAch || localAch === '{}') && row.achievements && row.achievements !== '{}') {
      localStorage.setItem('gc_achievements', row.achievements);
    }
  };
  GC_SYNC.pullMine = function () {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ skipped: true, reason: 'sync disabled' });
    const id = window.GC_ID && GC_ID.getIdentity();
    if (!id) return Promise.resolve({ skipped: true, reason: 'no identity' });
    const url = c.url + '?token=' + encodeURIComponent(c.token) +
      '&school=' + encodeURIComponent(id.school || '') +
      '&class=' + encodeURIComponent(id.className || '') +
      '&code=' + encodeURIComponent(id.code || '') +
      (id.track ? '&track=' + encodeURIComponent(id.track) : '');
    return fetch(url).then((r) => r.json()).then((resp) => {
      if (!resp.ok || !resp.rows || !resp.rows.length) return resp;
      // אם הסשן השתנה בזמן הבקשה, אין למזג נתונים של חשבון קודם.
      const current = GC_ID.getIdentity();
      if (!current || current.code !== id.code || current.school !== id.school || current.className !== id.className || current.track !== id.track) return resp;
      const row = resp.rows[0];
      GC_SYNC.mergeStudentRow(row);
      // במחשב שכבר היה מחובר בשם פרטי בלבד, מאמצים את השם שהושלם בענן
      // כשהרשומה שייכת לאותו מסלול. כך לא מציגים/שולחים את השם המקוצר שוב.
      const fullName = String(row.student_name || '').trim();
      if (fullName && /\s/.test(fullName) &&
          !/\s/.test(String(current.name || '').trim()) &&
          GC_SYNC.matchesLoginName(fullName, current.name) &&
          (row.track || 'middle') === (current.track || 'middle')) {
        GC_ID.setIdentity(Object.assign({}, current, { name: fullName }));
      }
      return resp;
    }).catch((err) => ({ ok: false, error: String(err) }));
  };

  // מושך את לוח המנהיגות בין-קבוצתי (כל הקבוצות באותו school+class) — משותף אמיתי בין
  // כל תלמידי הכיתה, לא רק מה שנשמר בדפדפן הזה.
  GC_SYNC.pullGroups = function () {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, rows: [], skipped: true });
    const id = window.GC_ID && GC_ID.getIdentity();
    if (!id) return Promise.resolve({ ok: false, rows: [], skipped: true });
    const url = c.url + '?token=' + encodeURIComponent(c.token) + '&type=groups' +
      '&school=' + encodeURIComponent(id.school || '') +
      '&class=' + encodeURIComponent(id.className || '');
    return fetch(url).then((r) => r.json()).catch((err) => ({ ok: false, error: String(err), rows: [] }));
  };

  // מוסיף עלים לקבוצת-פרויקט (מצטבר בשרת, לא דורס) — תואם את addToGroup() ב-leaves.html
  GC_SYNC.pushGroup = function (name, addLeaves) {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ skipped: true });
    const id = window.GC_ID && GC_ID.getIdentity();
    if (!id) return Promise.resolve({ skipped: true });
    const payload = {
      token: c.token, type: 'group',
      school_id: id.school || '', class_id: id.className || '',
      group_name: name, addLeaves: addLeaves,
    };
    return fetch(c.url, { method: 'POST', body: JSON.stringify(payload) })
      .then((r) => r.json())
      .catch((err) => ({ ok: false, error: String(err) }));
  };

  // הידרציה שקטה בטעינת כל דף שטוען את הקובץ הזה: אם יש זהות וסנכרון פעיל, למשוך את
  // ההתקדמות האישית האמיתית (fire-and-forget - לא חוסם רינדור ראשוני של הדף).
  if (window.GC_ID && GC_ID.getIdentity()) { GC_SYNC.initialPull = GC_SYNC.pullMine(); }

  // ── מורה+כיתה: הערות לשיעור + קצב התקדמות (בקשת המשתמש, אחרי שלב 10) ─────
  // notes_json הוא בלוק JSON אחד {"1":"הערה לשיעור 1", "5":"..."} - כמו passport1
  // אצל תלמידים, לא 17 שדות נפרדים. לא נטען אוטומטית בכל דף (בניגוד ל-pullMine למעלה) -
  // רק teacher-class.html קורא ל-pullTeacherMine במפורש, כי זה רלוונטי רק שם.
  let teacherSyncTimer = null;
  let teacherWrite = Promise.resolve();
  function teacherCollectPayload() {
    const t = window.GC_ID && GC_ID.getTeacherClassIdentity && GC_ID.getTeacherClassIdentity();
    if (!t) return null;
    return {
      token: cfg().token, type: 'teacher',
      school_id: t.school || '', class_id: t.className || '',
      teacher_name: t.teacherName || '', code: t.code || '',
      notes_json: localStorage.getItem('gc_teacher_notes') || '{}',
    };
  }
  GC_SYNC.pushTeacherNotesNow = function () {
    clearTimeout(teacherSyncTimer);
    teacherSyncTimer = null;
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ skipped: true, reason: 'sync disabled' });
    const payload = teacherCollectPayload();
    if (!payload) return Promise.resolve({ skipped: true, reason: 'no teacher identity' });
    // Keep the last edit ahead of logout, even when a previous save is in flight.
    const identity = localStorage.getItem('gc_teacher_class_identity');
    localStorage.setItem('gc_teacher_notes_pending','1');
    teacherWrite = teacherWrite.then(async () => {
      if (identity !== localStorage.getItem('gc_teacher_class_identity')) return {skipped:true};
      const response = await fetch(c.url, { method: 'POST', body: JSON.stringify(payload) });
      const result = await response.json();
      if (result.ok && identity === localStorage.getItem('gc_teacher_class_identity') &&
          payload.notes_json === (localStorage.getItem('gc_teacher_notes') || '{}')) {
        localStorage.removeItem('gc_teacher_notes_pending');
      }
      return result;
    }).catch((err) => ({ ok: false, error: String(err) }));
    return teacherWrite;
  };
  // סנכרון מבוזבז קצר (1.5 שניות) - קצר יותר מזה של תלמידים (3 שניות) כי הערות טקסט
  // חופשי, לא רוצים לאבד הרבה אם המורה סוגר/ת טאב מהר אחרי הקלדה.
  GC_SYNC.scheduleTeacherSync = function () {
    localStorage.setItem('gc_teacher_notes_pending','1');
    clearTimeout(teacherSyncTimer);
    teacherSyncTimer = setTimeout(function () { teacherSyncTimer = null; GC_SYNC.pushTeacherNotesNow(); }, 1500);
  };
  GC_SYNC.pullTeacherMine = function () {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ skipped: true, reason: 'sync disabled' });
    const t = window.GC_ID && GC_ID.getTeacherClassIdentity && GC_ID.getTeacherClassIdentity();
    if (!t) return Promise.resolve({ skipped: true, reason: 'no teacher identity' });
    const identity = localStorage.getItem('gc_teacher_class_identity');
    const url = c.url + '?token=' + encodeURIComponent(c.token) + '&type=teacher_notes' +
      '&school=' + encodeURIComponent(t.school || '') +
      '&class=' + encodeURIComponent(t.className || '') +
      '&code=' + encodeURIComponent(t.code || '');
    return fetch(url).then((r) => r.json()).then((resp) => {
      if (identity !== localStorage.getItem('gc_teacher_class_identity')) return {skipped:true};
      if (!resp.ok || !resp.rows || !resp.rows.length) return resp;
      const row = resp.rows[0];
      const localNotes = localStorage.getItem('gc_teacher_notes');
      if ((!localNotes || localNotes === '{}') && row.notes_json && row.notes_json !== '{}') {
        localStorage.setItem('gc_teacher_notes', row.notes_json);
      }
      return resp;
    }).catch((err) => ({ ok: false, error: String(err) }));
  };

  // קצב התקדמות הכיתה - כל התלמידים/קבוצות ב-school+class הספציפיים, לא רק מה שהמורה
  // שומר/ת מקומית - זו בדיוק הנקודה של הפיצ'ר: לראות את כל הכיתה, לא רק את עצמו/ה.
  GC_SYNC.pullClassProgress = function (school, className) {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, rows: [], skipped: true });
    const url = c.url + '?token=' + encodeURIComponent(c.token) + '&type=class_progress' +
      '&school=' + encodeURIComponent(school || '') +
      '&class=' + encodeURIComponent(className || '');
    return fetch(url).then((r) => r.json()).catch((err) => ({ ok: false, error: String(err), rows: [] }));
  };

  // ── שלב 9ו: שיתוף בין כיתות ובתי ספר ────────────────────────────────────

  // לוח "מי הצמיח הכי גבוה" - גלוי לכולם (כל בתי הספר), לא רק לכיתה של המשתמש/ת.
  GC_SYNC.pullHeights = function () {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, rows: [], skipped: true });
    const url = c.url + '?token=' + encodeURIComponent(c.token) + '&type=heights';
    return fetch(url).then((r) => r.json()).catch((err) => ({ ok: false, error: String(err), rows: [] }));
  };

  // גלריית אבטיפוסים - קריאה גלויה לכולם
  GC_SYNC.pullGallery = function () {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, rows: [], skipped: true });
    const url = c.url + '?token=' + encodeURIComponent(c.token) + '&type=gallery';
    return fetch(url).then((r) => r.json()).catch((err) => ({ ok: false, error: String(err), rows: [] }));
  };

  GC_SYNC.submitGallery = function (entry) {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, skipped: true });
    const id = window.GC_ID && GC_ID.getIdentity();
    const payload = {
      token: c.token, type: 'gallery_submit',
      school_id: (id && id.school) || '', class_id: (id && id.className) || '',
      group_name: (id && id.name) || '',
      title: entry.title || '', image_url: entry.image_url || '', description: entry.description || '',
    };
    return fetch(c.url, { method: 'POST', body: JSON.stringify(payload) })
      .then((r) => r.json())
      .catch((err) => ({ ok: false, error: String(err) }));
  };

  GC_SYNC.voteGallery = function (id) {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, skipped: true });
    return fetch(c.url, { method: 'POST', body: JSON.stringify({ token: c.token, type: 'gallery_vote', id: id }) })
      .then((r) => r.json())
      .catch((err) => ({ ok: false, error: String(err) }));
  };

  // dump מלא לכל בתי הספר/המסלולים - למנהל/ת המגמה בלבד (admin-dashboard.html מפעיל את
  // זה רק אחרי אישור סיסמת מנהל בצד הלקוח, לא נטען אוטומטית בטעינת הקובץ).
  GC_SYNC.pullAdminAll = function () {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, rows: [], groups: [], skipped: true });
    const url = c.url + '?token=' + encodeURIComponent(c.token) + '&type=admin_students';
    return fetch(url).then((r) => r.json()).catch((err) => ({ ok: false, error: String(err), rows: [], groups: [] }));
  };

  // רשימת תלמידי כיתה ספציפית למורה+כיתה מהרשימה (data/roster.js) - מפעיל dump מלא
  // (pullAdminAll, אותו endpoint שמשמש את admin-dashboard.html) ומסנן בצד הלקוח לפי
  // school_id+class_id, בלי לגעת ב-Apps Script.
  GC_SYNC.pullClass = function (school, classId) {
    return GC_SYNC.pullAdminAll().then(function (resp) {
      if (!resp || !resp.ok) return resp;
      const match = function (r) {
        return String(r.school_id) === String(school) && String(r.class_id) === String(classId);
      };
      const rows = (resp.rows || []).filter(match);
      // ערך הפתיחה הכיתתי (0 אם אין / פריסה ישנה בלי class_unlocks)
      const cu = (resp.class_unlocks || []).filter(match)[0];
      return Object.assign({}, resp, { rows: rows, classUnlockedThrough: cu ? Number(cu.unlocked_through) || 0 : 0 });
    });
  };

  // ── פתיחת שיעור ע"י מדריך/ה (teacher-dashboard.html) ──────────────────────
  // קודם בודקים שהפריסה של Apps Script מכירה את class_unlock/student_unlock (type=features).
  // פריסה ישנה הייתה מפילה POST כזה ל-upsert של תלמיד ויוצרת שורת זבל - לכן לא שולחים בלי אישור.
  let featuresPromise = null;
  GC_SYNC.getFeatures = function () {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve([]);
    if (!featuresPromise) {
      featuresPromise = fetch(c.url + '?token=' + encodeURIComponent(c.token) + '&type=features')
        .then((r) => r.json())
        .then((resp) => (resp && resp.ok && Array.isArray(resp.features)) ? resp.features : [])
        .catch(() => { featuresPromise = null; return []; });
    }
    return featuresPromise;
  };
  function postUnlock(type, payload) {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, error: 'sync disabled' });
    return GC_SYNC.getFeatures().then(function (features) {
      if (features.indexOf(type) === -1) return { ok: false, error: 'server_outdated' };
      return fetch(c.url, { method: 'POST', body: JSON.stringify(Object.assign({ token: c.token, type: type }, payload)) })
        .then((r) => r.json());
    }).catch((err) => ({ ok: false, error: String(err) }));
  }
  // school = שם בית הספר כפי שנשמר ב-school_id בגיליון (GC_ROSTER schoolName)
  GC_SYNC.setClassUnlock = function (school, classId, n) {
    return postUnlock('class_unlock', { school_id: school, class_id: classId, unlocked_through: n });
  };
  GC_SYNC.setStudentUnlock = function (school, classId, code, n) {
    return postUnlock('student_unlock', { school_id: school, class_id: classId, code: code, unlocked_through: n });
  };

  GC_SYNC.deleteGalleryItem = function (id) {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, skipped: true });
    return fetch(c.url, { method: 'POST', body: JSON.stringify({ token: c.token, type: 'gallery_delete', id: id }) })
      .then((r) => r.json())
      .catch((err) => ({ ok: false, error: String(err) }));
  };
})();
