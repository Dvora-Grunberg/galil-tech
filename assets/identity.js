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
  function courseURL(page) {
    if (identityScriptUrl) return new URL('../' + page, identityScriptUrl).href;
    const path = location.pathname || '';
    const prefix = /\/elementary\/(?:lessons|teachers)\/[^/]+$/.test(path) ? '../../'
      : /\/(?:lessons|teachers|simulators)\/[^/]+$/.test(path) ? '../' : '';
    return prefix + page;
  }
  function goToStudentHome() {
    location.replace(courseURL('index.html'));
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

  // יציאה מלאה: סנכרון אחרון לפני ניקוי הנתונים המקומיים. אחרי היציאה
  // עמוד הבית נשאר פתוח במצב אורח, כך שהכניסה לחשבון זמינה שוב בתפריט.
  let logoutInFlight = null;
  function accountKey(id) {
    return id ? JSON.stringify([id.school, id.className, id.code, id.track || 'middle']) : '';
  }
  GC_ID.logout = function () {
    if (logoutInFlight) return logoutInFlight;
    const id = GC_ID.getIdentity();
    if (!id) return Promise.resolve(false);
    GC_ID.syncUnlockedThrough();
    const sync = (window.GC_SYNC && typeof GC_SYNC.pushNow === 'function')
      ? Promise.resolve(GC_SYNC.initialPull).then(() => accountKey(GC_ID.getIdentity()) === accountKey(id) ? GC_SYNC.pushNow() : { ok: false }).catch(() => ({ ok: false }))
      : Promise.resolve({ ok: false });
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve({ ok: false, timeout: true }), 4000); });
    logoutInFlight = Promise.race([sync, timeout]).then(result => {
      if (accountKey(GC_ID.getIdentity()) !== accountKey(id)) return false;
      if ((!result || !result.ok) && !confirm('לא הצלחנו לוודא שההתקדמות שלכם נשמרה בענן. אם תתנתקו כעת, שינויים שטרם סונכרנו עלולים ללכת לאיבוד. לצאת בכל זאת?')) return false;
      // מנקים לפני שחוזרים הביתה; דף הבית לא יפתח שוב מיד את חלון ההזדהות.
      GC_ID.clearIdentity();
      GC_ID.wipeLocalProgress();
      sessionStorage.setItem('gc_id_skipped', '1');
      goToStudentHome();
      return true;
    }).finally(() => { clearTimeout(timer); logoutInFlight = null; });
    return logoutInFlight;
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
    localStorage.removeItem('gc_teacher_notes_pending');
  };

  // The staff area and the dashboard have separate existing gates. Their
  // session keys control this UI only; neither grants access to the other.
  const guidePath = /(?:^|\/)((?:elementary\/)?teachers\/teacher-(?:intro|0[1-9]|1[0-7])\.html)$/;
  const guide = (location.pathname || '').match(guidePath)?.[1];
  const classPage = /\/teacher-class\.html$/.test(location.pathname);
  const dashboard = /\/teacher-dashboard\.html$/.test(location.pathname);
  const staffEntry = classPage && qs('entry') === 'staff';
  const staffLogoutKey = 'gc_teacher_logout';
  const teacherArea = () => sessionStorage.getItem('gc_teacher_pw_ok') === '1';
  const teacherActive = () => teacherArea() || !!sessionStorage.getItem('gc_teacher_dash_pw');
  function clearStaffSession() {
    for (const key of ['teacher','gc_teacher_pw_ok','gc_teacher_dash_pw']) sessionStorage.removeItem(key);
  }
  // sessionStorage belongs to a tab. Revoke old tabs before the inline gates
  // can restore them, including tabs returning from the back-forward cache.
  function checkStaffLogout() {
    const logout = localStorage.getItem(staffLogoutKey);
    if (!logout || logout === sessionStorage.getItem(staffLogoutKey)) return false;
    const active = teacherActive();
    clearStaffSession();
    sessionStorage.setItem(staffLogoutKey,logout);
    return active;
  }
  checkStaffLogout();
  function closeStaffPage() {
    const page = document.getElementById('page');
    if (page && (dashboard || classPage)) page.hidden = true;
    document.getElementById('gc-tc-modal')?.remove();
    const privateNotes = document.querySelector('[data-guide-notes]');
    if (privateNotes) {
      privateNotes.hidden = true;
      privateNotes.querySelector('textarea').value = '';
    }
    sessionStorage.setItem('gc_id_skipped','1');
    goToStudentHome();
  }
  function verifyStaffPage() {
    const revoked = checkStaffLogout();
    if (revoked || (staffPageWasOpen && (!teacherActive() || openedAfterLogout !== localStorage.getItem(staffLogoutKey)))) {
      closeStaffPage();
      return false;
    }
    return true;
  }
  let staffPageWasOpen = teacherActive();
  const openedAfterLogout = localStorage.getItem(staffLogoutKey);
  window.addEventListener('storage', event => {
    if (event.key === staffLogoutKey) verifyStaffPage();
  });

  // Use the original masked teacher password field. No credential is copied
  // to guides, passed in a URL or used in place of a dashboard password.
  GC_ID.openTeacherLogin = function () {
    if (teacherArea() && typeof window.switchToTeacher === 'function') {
      window.switchToTeacher();
      renderBadge();
      return;
    }
    const dest = 'teacher-class.html?entry=staff' + (guide ? '&guide=' + encodeURIComponent(guide) : '');
    location.replace(courseURL(dest));
  };
  function setupStaffGate() {
    const gate = document.getElementById('pw-gate');
    if (!gate || gate.classList.contains('hidden')) return;
    if (staffEntry) {
      document.title = 'כניסה לצוות ההוראה | גדלים למחר';
      gate.querySelector('h1').textContent = 'כניסה לצוות ההוראה';
      gate.querySelector('p').textContent = 'מרכז ההוראה · גדלים למחר';
      const label = document.createElement('label');
      label.className = 'block text-sm text-gray-500 mb-3';
      label.textContent = 'בית ספר (לא חובה)';
      const school = document.createElement('input');
      school.id = 'gc-staff-school';
      school.className = 'w-full border-2 rounded-xl p-3 mt-1 text-center';
      school.value = GC_ID.getTeacherIdentity()?.school || '';
      label.append(school);
      gate.querySelector('button').before(label);
      school.onkeydown = e => { if (e.key === 'Enter') gate.querySelector('button').click(); };
    }
    const input = document.getElementById('pw');
    input.setAttribute('aria-label',input.placeholder);
    input.focus();
    const bar = document.createElement('nav');
    bar.id = 'gc-staff-gate';
    bar.className = 'bg-green-800 text-white sticky top-0 z-50 shadow-xl';
    bar.innerHTML = '<div class="max-w-7xl mx-auto px-4 py-3"><a href="index.html" class="text-lg font-black">🌱 גדלים למחר</a></div>';
    gate.before(bar);
    if (staffEntry) {
      const dashboardLink = document.createElement('a');
      dashboardLink.href = 'teacher-dashboard.html';
      dashboardLink.className = 'block mt-4 text-sm font-bold text-green-700';
      dashboardLink.textContent = '📊 כניסה ישירה ללוח הבקרה למורה';
      gate.querySelector('button').after(dashboardLink);
      const back = qs('guide');
      if (back && back.match(guidePath)?.[1] === back) {
        const cancel = gate.querySelector('a[href="index.html"]');
        cancel.href = courseURL(back);
        cancel.textContent = 'חזרה למערך ללא כניסה';
      }
    }
  }
  function completeStaffEntry() {
    const school = document.getElementById('gc-staff-school')?.value.trim();
    if (school) GC_ID.setTeacherIdentity({school,savedAt:Date.now()});
    const back = qs('guide');
    // Accept only an exact course-relative guide path, never a URL.
    const target = back && back.match(guidePath)?.[1] === back ? back : 'index.html';
    location.replace(courseURL(target));
  }
  async function finishTeacherNotes() {
    if (!localStorage.getItem('gc_teacher_notes_pending')) return true;
    let timer;
    try {
      const timeout = new Promise(resolve => { timer = setTimeout(resolve,4000); });
      await Promise.race([window.GC_SYNC?.pushTeacherNotesNow?.(),timeout]);
    } catch (_) { /* keep pending until a confirmed write */ }
    finally { clearTimeout(timer); }
    return !localStorage.getItem('gc_teacher_notes_pending') ||
      confirm('חלק מההערות של הכיתה עדיין לא נשמרו בענן. אם תמשיכו הן עלולות להימחק מהמחשב. להמשיך בכל זאת?');
  }
  let leavingStaff = false;
  GC_ID.logoutTeacher = async function () {
    if (leavingStaff || !teacherActive()) return false;
    const message = 'להתנתק מחשבון המורה בכל הלשוניות בדפדפן הזה?' +
      (GC_ID.getIdentity() ? '\nחשבון התלמידים יישאר מחובר.' : '');
    if (!confirm(message)) return false;
    leavingStaff = true;
    try {
      if (!(await finishTeacherNotes())) return false;
      GC_ID.clearTeacherIdentity();
      GC_ID.clearTeacherClassIdentity();
      clearStaffSession();
      const now = String(Date.now());
      sessionStorage.setItem(staffLogoutKey,now);
      localStorage.setItem(staffLogoutKey,now);
      closeStaffPage();
      return true;
    } finally { leavingStaff = false; }
  };
  function renderTeacherControl(account) {
    const active = teacherActive();
    staffPageWasOpen = active;
    account.setAttribute('aria-label','חשבון מורה');
    account.classList.add('gc-staff-control');
    const label = document.createElement(active ? 'a' : 'span');
    label.className = 'gc-account-label';
    label.textContent = '👨‍🏫 מורה';
    if (active) {
      label.href = courseURL(teacherArea() ? 'index.html' : 'teacher-dashboard.html');
      label.title = teacherArea() ? 'מרכז ההוראה' : 'לוח בקרה למורה';
      label.setAttribute('aria-label',label.title);
      if (teacherArea()) label.onclick = () => sessionStorage.setItem('teacher','1');
    }
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'gc-account-action';
    action.textContent = active ? 'התנתקות' : 'כניסה לחשבון';
    action.onclick = async function () {
      if (!active) {
        const field = document.getElementById('pw');
        if (field) field.focus();
        else GC_ID.openTeacherLogin();
        return;
      }
      action.disabled = true;
      try { await GC_ID.logoutTeacher(); }
      finally { action.disabled = false; }
    };
    account.append(label,action);
  }

  // Shared controls for staff and students.
  // למורה ולמנהל/ת יש מנגנון זיהוי נפרד; לא מציגים אצלם את חשבון התלמיד.
  function studentAccountPage() {
    const path = location.pathname || '';
    return !/\/(?:teacher-class|teacher-dashboard|admin-dashboard)\.html$/.test(path)
      && !/\/(?:teachers|presentations|bootcamp-agtech101)\//.test(path);
  }
  const ACCOUNT_CSS = [
    '.gc-account-nav{position:sticky;top:0;z-index:50}',
    '.gc-account-nav-inner{display:grid!important;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px 16px}',
    '.gc-account-nav-inner> :first-child{grid-column:1;grid-row:1;min-width:0}',
    '.gc-account-nav-inner> :not(:first-child):not(#gc-account-control){grid-column:2;grid-row:1;min-width:0;flex-wrap:wrap;justify-content:center}',
    '#gc-account-control{grid-column:3;grid-row:1;justify-self:end;position:relative;display:flex;align-items:center;gap:8px;direction:rtl;color:#fff;font:600 .83rem/1.3 Heebo,Arial,sans-serif;max-width:100%;min-width:0;background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.30);border-radius:12px;padding:5px 7px}',
    '#gc-account-control .gc-account-label,#gc-account-control summary{display:flex;align-items:center;gap:5px;min-width:0;max-width:150px;color:#fff;font-weight:700;white-space:nowrap}',
    '#gc-account-control .gc-account-name{display:block;overflow:hidden;text-overflow:ellipsis;max-width:130px}',
    '#gc-account-control .gc-account-action{border:0;background:#fff;color:#14532d;padding:8px 11px;border-radius:8px;font:800 .83rem/1.2 Heebo,Arial,sans-serif;min-height:36px;white-space:nowrap;cursor:pointer;flex-shrink:0}',
    '#gc-account-control .gc-account-action:hover{background:#dcfce7}',
    '#gc-account-control .gc-account-action:disabled{opacity:.65;cursor:wait}',
    '#gc-account-control a:focus-visible,#gc-account-control button:focus-visible,#gc-account-control summary:focus-visible{outline:3px solid #bef264;outline-offset:3px}',
    '#gc-account-control details{min-width:0;position:relative}',
    '#gc-account-control summary{cursor:pointer;list-style:none;padding:5px 2px}',
    '#gc-account-control summary::-webkit-details-marker{display:none}',
    '#gc-account-control summary:after{content:"▾";font-size:.75rem}',
    '#gc-account-control .gc-account-details{position:absolute;top:calc(100% + 12px);left:0;background:#fff;color:#14532d;border:1px solid #d1fae5;box-shadow:0 8px 25px rgba(0,0,0,.18);border-radius:12px;min-width:175px;max-width:240px;padding:12px;z-index:51;white-space:normal;overflow-wrap:anywhere;font-weight:500}',
    '#gc-account-control .gc-account-details p{margin:2px 0}',
    '.gc-account-nav-inner[data-teacher-guide]{grid-template-columns:minmax(0,1fr) auto;gap:12px}',
    '.gc-account-nav-inner[data-teacher-guide]>:nth-child(2){grid-column:1/-1!important;grid-row:2!important;justify-content:flex-start!important}',
    '[data-teacher-guide]>#gc-account-control{grid-column:2}',
    '#gc-staff-gate + #pw-gate{min-height:calc(100vh - 75px)}',
    '@media(max-width:600px){[data-teacher-guide].gc-account-nav-inner{padding:12px;gap:10px}[data-teacher-guide] h1{grid-column:1/-1;grid-row:2}[data-teacher-guide]>:first-child{display:contents}[data-teacher-guide]>:first-child>span{grid-column:1;grid-row:1}.gc-account-nav-inner[data-teacher-guide]>:nth-child(2){grid-row:3!important}}',
    '@media(max-width:900px){.gc-account-nav-inner{grid-template-columns:minmax(0,1fr) auto;gap:8px 10px}.gc-account-nav-inner> :not(:first-child):not(#gc-account-control){grid-column:1/-1;grid-row:2;justify-content:center}.gc-account-nav-inner>#gc-account-control{grid-column:2;grid-row:1}#gc-account-control .gc-account-name{max-width:100px}}',
    '@media(max-width:420px){#gc-account-control{gap:5px;padding:4px 5px}#gc-account-control .gc-account-name{max-width:78px}#gc-account-control .gc-account-action{font-size:.76rem;padding:7px 8px}.gc-account-nav-inner> :first-child{overflow-wrap:anywhere;font-size:.95rem}}',
    '@media print{#gc-account-control{display:none!important}}'
  ].join('\n');
  let lastAccountKey = accountKey(GC_ID.getIdentity());
  function renderBadge() {
    if (!document.body || !document.querySelector) return;
    const teacherPage = guide || classPage || dashboard;
    if (!teacherPage && !studentAccountPage()) return;
    const gate = document.getElementById('gc-staff-gate');
    if (gate && document.getElementById('pw-gate')?.classList.contains('hidden')) gate.remove();
    const old = document.getElementById('gc-id-badge');
    if (old) old.remove();
    const existing = document.getElementById('gc-account-control');
    if (existing) existing.remove();
    const nav = document.querySelector(guide ? '[data-teacher-guide]' : 'nav');
    if (!nav || ((dashboard || classPage) && !document.getElementById('pw-gate'))) return;
    const container = guide ? nav : nav.firstElementChild || nav;
    nav.classList.add('gc-account-nav');
    container.classList.add('gc-account-nav-inner');
    if (!document.getElementById('gc-account-style')) {
      const style = document.createElement('style');
      style.id = 'gc-account-style';
      style.textContent = ACCOUNT_CSS;
      document.head.appendChild(style);
    }
    const id = GC_ID.getIdentity();
    lastAccountKey = accountKey(id);
    const account = document.createElement('div');
    account.id = 'gc-account-control';
    if (teacherPage || teacherActive()) {
      renderTeacherControl(account);
      container.appendChild(account);
      return;
    }
    account.setAttribute('aria-label', 'חשבון משתמש');
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'gc-account-action';
    if (id) {
      // השם המלא גלוי, הקוד האישי נשמר בפרטים הנפתחים ולא מוצג לכל מי שיושב ליד המסך.
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      const icon = document.createElement('span');
      icon.textContent = '👤'; icon.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.className = 'gc-account-name';
      name.textContent = id.name || 'החשבון שלי';
      name.title = id.name || 'החשבון שלי';
      summary.append(icon, name);
      const info = document.createElement('div');
      info.className = 'gc-account-details';
      const school = document.createElement('p');
      school.textContent = 'בית ספר: ' + (id.school || '—');
      const cls = document.createElement('p');
      cls.textContent = 'כיתה: ' + (id.className || '—');
      const code = document.createElement('p');
      code.textContent = 'הקוד האישי: ' + (id.code || '—');
      info.append(school, cls, code);
      details.append(summary, info);
      account.appendChild(details);
      action.textContent = 'התנתקות';
      action.onclick = async function () {
        if (!confirm(localStorage.getItem('gc_passport_pending')
          ? 'יש שינויים בדרכון שטרם סונכרנו. מומלץ לסנכרן לפני היציאה. להתנתק בכל זאת?'
          : 'להתנתק מהחשבון?')) return;
        action.disabled = true;
        action.textContent = 'מתנתקים…';
        try { await GC_ID.logout(); }
        finally { action.disabled = false; action.textContent = 'התנתקות'; }
      };
    } else {
      const label = document.createElement('span');
      label.className = 'gc-account-label';
      label.textContent = '👤 מצב אורח';
      account.appendChild(label);
      action.textContent = 'כניסה לחשבון';
      action.onclick = function () { GC_ID.openLogin(); };
    }
    account.appendChild(action);
    container.appendChild(account);
  }

  // אם חשבון הוחלף בלשונית אחרת, לא משאירים על המסך שיעור/דרכון של חשבון קודם.
  function refreshAccountContext() {
    if (!studentAccountPage() || teacherActive()) return;
    const current = GC_ID.getIdentity();
    if (accountKey(current) !== lastAccountKey) {
      if (!current) sessionStorage.setItem('gc_id_skipped', '1');
      else sessionStorage.removeItem('gc_id_skipped');
      goToStudentHome();
    } else renderBadge();
  }
  window.addEventListener('storage', function (event) {
    if (event.key === KEY_STUDENT) refreshAccountContext();
  });
  // חזרה לעמוד שהדפדפן שמר בזיכרון לאחר התנתקות לא תחשוף את החשבון הישן.
  window.addEventListener('pageshow', function (event) {
    if (event.persisted && verifyStaffPage()) {
      if (guide || dashboard || classPage) renderBadge();
      else refreshAccountContext();
    }
  });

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
      '<button id="gc-id-staff" type="button" style="' + linkStyle + '">👨‍🏫 כניסה לצוות ההוראה</button>' +
      '</div>' +
      '<div id="gc-id-help" hidden style="text-align:center;color:#374151;font-size:.95rem;line-height:1.7;">' +
      '<p>פנו למדריך או למדריכה ובקשו את הקוד האישי שלכם. אפשר למצוא אותו ברשימת התלמידים של הכיתה.</p>' +
      '<p>אל תירשמו שוב, כדי שלא תאבדו את ההתקדמות שכבר צברתם.</p></div>' +
      '<div id="gc-id-confirm" hidden style="text-align:center;color:#374151;">' +
      '<p>זה הקוד האישי שלכם. רשמו אותו או צלמו את המסך.</p>' +
      '<div id="gc-id-confirm-code" dir="ltr" style="font-size:2.4rem;font-weight:900;letter-spacing:.2em;background:#f0fdf4;color:#166534;border:1px solid #bbf7d0;border-radius:12px;padding:16px;margin:16px 0;"></div>' +
      '<button id="gc-id-confirm-go" type="button" style="' + primaryStyle + '">שמרתי את הקוד, כניסה ללומדה</button></div>' +
      '<button id="gc-id-back" type="button" hidden style="' + linkStyle + 'width:100%;margin-top:12px;">חזרה לכניסה</button>' +
      '<button id="gc-id-skip" type="button" style="display:block;margin:14px auto 0;background:none;border:0;color:#64748b;text-decoration:underline;font-size:.8rem;cursor:pointer;padding:7px;">' + (prefill.manual ? 'חזרה ללא כניסה' : 'המשך ללא הזדהות') + '</button>' +
      '</div>';
    document.body.appendChild(overlay);

    const el = (id) => overlay.querySelector('#gc-id-' + id);
    el('staff').onclick = GC_ID.openTeacherLogin;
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
      if (prefill.manual) {
        overlay.remove();
        renderBadge();
        const trigger = document.querySelector && document.querySelector('#gc-account-control button');
        if (trigger) trigger.focus();
      } else goToStudentHome();
    };
    setMode('login');
  }

  // בעמודים שאינם טוענים מראש את רשימת בתי הספר, טוענים את אותה הרשימה
  // פעם אחת לפני פתיחת טופס הכניסה/הרישום, ללא יצירת מסכים שונים.
  let rosterPromise = null;
  function prepareRoster() {
    if (window.GC_ROSTER && GC_ROSTER.schools && GC_ROSTER.schools.length) return null;
    if (!identityScriptUrl || !document.head) return null;
    if (!rosterPromise) rosterPromise = new Promise(resolve => {
      const script = document.createElement('script');
      script.src = new URL('../data/roster.js', identityScriptUrl).href;
      let done = false;
      const finish = function () { if (done) return; done = true; clearTimeout(timer); if (!(window.GC_ROSTER && GC_ROSTER.schools)) rosterPromise = null; resolve(); };
      const timer = setTimeout(finish, 4000);
      script.onload = script.onerror = finish;
      document.head.appendChild(script);
    });
    return rosterPromise;
  }
  // פתיחה מפורשת מהתפריט עוקפת את דגל הכניסה כאורח, בלי לרענן את העמוד.
  GC_ID.openLogin = function (manual = true) {
    if (GC_ID.getIdentity()) return;
    const show = function () {
      if (GC_ID.getIdentity() || document.getElementById('gc-id-modal')) return;
      const pending = prepareRoster();
      if (pending) pending.then(() => { if (!GC_ID.getIdentity()) showStudentModal({ manual }); });
      else showStudentModal({ manual });
    };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show, { once: true });
  };

  GC_ID.ensureStudentIdentity = function () {
    if (teacherActive()) return;
    const urlSchool = qs('school'), urlClass = qs('class'), urlStudent = qs('student'), urlName = qs('name');
    if (urlSchool || urlClass || urlStudent) {
      // קישור עם פרמטרים (למשל ששיתפה המורה) — מאמצים ושומרים בלי לשאול שוב
      GC_ID.setIdentity({ school: urlSchool || '', className: urlClass || '', name: urlName || '', code: urlStudent || rand4(), savedAt: Date.now() });
      renderBadge();
      return;
    }
    if (GC_ID.getIdentity()) { renderBadge(); return; }
    if (sessionStorage.getItem('gc_id_skipped') === '1') return;
    GC_ID.openLogin(false);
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
      '<div style="display:flex;justify-content:space-between;align-items:center;color:#166534;font-size:.9rem;">' +
      '<a href="index.html">חזרה למרכז ההוראה</a>' +
      '<button id="gc-tc-logout" type="button" style="padding:8px;font-weight:bold">התנתקות</button></div></div>';
    document.body.appendChild(overlay);
    document.getElementById('gc-tc-logout').onclick = GC_ID.logoutTeacher;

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
        if (onReady) onReady(GC_ID.getTeacherClassIdentity());
      }
    };
  }

  // Keep switching classes separate from signing out of all teacher areas.
  function renderTeacherClassBadge() {
    if (!classPage || document.getElementById('gc-switch-class')) return;
    const change = document.createElement('button');
    change.id = 'gc-switch-class';
    change.type = 'button';
    change.className = 'hover:text-lime-300';
    change.textContent = '🍎 החלפת כיתה';
    change.onclick = async () => {
      if (!confirm('לעבור לכיתה אחרת?')) return;
      if (!(await finishTeacherNotes())) return;
      GC_ID.clearTeacherClassIdentity();
      location.reload();
    };
    document.querySelector('#page nav a[href="index.html"]:last-child').parentElement.append(change);
  }

  // Called by the existing teacher-class password gate only after validation.
  GC_ID.ensureTeacherClassIdentity = function (onReady) {
    if (!classPage || !teacherArea()) return;
    sessionStorage.setItem('teacher','1');
    function ready() {
      document.getElementById('pw').value = '';
      if (staffEntry) { completeStaffEntry(); return; }
      renderBadge();
      const existing = GC_ID.getTeacherClassIdentity();
      if (!existing) { showTeacherClassModal(null,onReady); return; }
      renderTeacherClassBadge();
      if (onReady) onReady(existing);
    }
    // Initialisation needs the class page's lesson titles to be defined.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',ready,{once:true});
    else ready();
  };

  GC_ID.ensureTeacherIdentity = GC_ID.getTeacherIdentity;
  GC_ID.refreshAccount = renderBadge;
  window.addEventListener('gc:identity', renderBadge);
  window.addEventListener('DOMContentLoaded', () => {
    if (dashboard || classPage) setupStaffGate();
    if (guide && teacherArea()) {
      const notes = document.querySelector('[data-guide-notes]');
      if (notes) { notes.hidden = false; window.load(); }
    }
    renderBadge();
  });
})();
