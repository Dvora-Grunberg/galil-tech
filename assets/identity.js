// All course pages load this before the lesson engine. A page may read/write
// only the session that opened it, even during tab changes or browser restore.
(function () {
  'use strict';
  const GC_ID = (window.GC_ID = {});
  const ROOT = new URL('../',document.currentScript.src).href;
  const courseURL = path => new URL(path,ROOT).href;
  const qs = name => new URLSearchParams(location.search).get(name);
  const path = location.pathname.slice(new URL(ROOT).pathname.length);
  const guidePath = /^(?:(?:elementary|elementary-bilingual)\/)?teachers\/teacher-(?:intro|0[1-9]|1[0-7]|05-5(?:-basic)?)\.html$/;
  const guide = guidePath.test(path) ? path : null;
  const dashboard = path === 'teacher-dashboard.html' || path === 'admin-dashboard.html';
  const classPage = path === 'teacher-class.html';
  const teacherPage = guide || dashboard || classPage || path==='phase2-review.html';
  const ACTIVE = 'gc_v2_active', STUDENT = 'gc_v2_student', STAFF = 'gc_v2_staff';
  const read = (storage,key) => { try { return JSON.parse(storage.getItem(key)||'null'); } catch { return null; } };
  const nonce = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n=>n.toString(16).padStart(2,'0')).join('');
  let epoch = localStorage.getItem(ACTIVE) || '';
  const current = () => epoch === (localStorage.getItem(ACTIVE)||'');
  const owner = (store,key) => {
    const id = read(store,key);
    return current() && id && id.epoch === epoch && id.exp > Date.now() ? id : null;
  };
  GC_ID.current = current;
  GC_ID.epoch = () => epoch;
  GC_ID.staff = () => owner(localStorage,STAFF) || owner(sessionStorage,STAFF);
  GC_ID.getIdentity = () => owner(localStorage,STUDENT);
  GC_ID.setIdentity = function (id) {
    const prev = GC_ID.getIdentity();
    if (!prev || prev.epoch !== id.epoch || prev.student_token !== id.student_token) return;
    localStorage.setItem(STUDENT, JSON.stringify(id));
    window.dispatchEvent(new Event('gc:identity'));
  };

  // Guest and demonstration data stay in the tab. Signed-in students share
  // only their own generation. Previous versions' unowned keys are never read.
  const prefix = e => 'gc_v2_data.'+(e || 'guest')+'.';
  // Only non-personal device preferences survive a change of account.
  const preference = k => k==='gc_sound' || k.startsWith('gc_tutorial_');
  const store = k => preference(k) || GC_ID.getIdentity() ? localStorage : sessionStorage;
  const keyOf = k => preference(k) ? k : prefix(epoch)+k;
  // An older lesson tab can have stale inputs, counters and debounced answers
  // even when it belongs to the same account. Freeze that editor on a change
  // from another tab. Check synchronously as well as on the storage event.
  const editor = (path==='passport.html' || /(?:^|\/)(?:lessons|simulators)\//.test(path)) && !!GC_ID.getIdentity();
  const opened = epoch;
  let knownPassport = editor && localStorage.getItem(keyOf('passport1'));
  let stale = false;
  function staleLesson() {
    if (!editor || opened!==epoch || !current()) return false;
    if (!stale && localStorage.getItem(keyOf('passport1'))!==knownPassport) markStale();
    return stale;
  }
  function markStale() {
    if (stale) return;
    stale=true;
    const explain=()=>{
      if (!current() || opened!==epoch || leaving) return;
      const banner=document.createElement('dialog');
      banner.id='gc-stale-lesson';
      banner.dir='rtl';
      banner.style.cssText='max-width:min(92vw,440px);padding:22px;border-radius:18px;margin:auto';
      banner.innerHTML='<p>ההתקדמות שלך עודכנה בלשונית אחרת. כדי לשמור עליה, העריכה כאן נעצרה. אפשר להמשיך בלשונית השנייה או לרענן כאן.</p>'+
        '<button type="button" class="mt-4 bg-green-800 rounded-xl px-4 py-2 text-white">רענון והמשך</button>';
      banner.querySelector('button').onclick=()=>location.reload();
      banner.addEventListener('cancel',e=>e.preventDefault());
      document.body.appendChild(banner);
      banner.showModal();
    };
    if (document.body) explain(); else document.addEventListener('DOMContentLoaded',explain,{once:true});
  }
  GC_ID.staleLesson=staleLesson;
  if (editor) window.addEventListener('storage',e=>{
    if (!current() || opened!==epoch || e.storageArea!==localStorage || !e.key?.startsWith(prefix(epoch))) return;
    const field=e.key.slice(prefix(epoch).length);
    if (/^ls\d+$/.test(field) && e.newValue!==null) markStale();
    else if (field==='passport1') staleLesson();
  });
  function change(k,v) {
    if (!current() || (k!=='baseline' && !preference(k) && staleLesson())) return;
    if (v===null) store(k).removeItem(keyOf(k));
    else store(k).setItem(keyOf(k),v);
    if (editor && k==='passport1') knownPassport=v===null ? null : String(v);
  }
  const data = window.GC_STORE = {
    getItem(k) { return current() ? store(k).getItem(keyOf(k)) : null; },
    setItem(k,v) { change(k,String(v)); },
    removeItem(k) { change(k,null); }
  };
  function forget(store,e) {
    const p=prefix(e);
    for (let i=store.length-1;i>=0;i--) {
      const k=store.key(i);
      if (k && k.startsWith(p)) store.removeItem(k);
    }
  }
  function closeTabSession() {
    forget(sessionStorage,epoch);
    for (const k of [STAFF,'gc_v2_class','teacher','gc_teacher_pw_ok','gc_id_skipped']) sessionStorage.removeItem(k);
  }
  let leaving=false;
  function home() {
    leaving=true;
    document.documentElement.style.visibility='hidden';
    location.replace(courseURL('index.html'));
  }
  function onSwitch() {
    if (leaving || current()) return;
    closeTabSession();
    sessionStorage.setItem('gc_id_skipped','1');
    home();
  }
  function activate(key, account, persistent) {
    if (!current()) return false;
    const previous = epoch;
    closeTabSession();
    forget(localStorage,previous);
    for (const k of [STUDENT,STAFF]) localStorage.removeItem(k);
    epoch = nonce();
    if (key) (persistent ? localStorage : sessionStorage).setItem(key,JSON.stringify({...account,epoch}));
    localStorage.setItem(ACTIVE,epoch);
    if (key===STAFF) sessionStorage.setItem('teacher','1');
    if (!key) sessionStorage.setItem('gc_id_skipped','1');
    watchExpiry();
    window.dispatchEvent(new Event('gc:identity'));
    return true;
  }
  function endSession() {
    if (!activate(null)) return onSwitch();
    home();
  }
  GC_ID.expire = endSession;
  let expiration;
  function watchExpiry() {
    clearTimeout(expiration);
    const a = read(localStorage,STUDENT)||read(localStorage,STAFF)||read(sessionStorage,STAFF);
    if (!a || a.epoch!==epoch) return;
    if (a.exp<=Date.now()) { endSession(); return; }
    expiration = setTimeout(watchExpiry,a.exp-Date.now()+10);
  }
  window.addEventListener('storage',e=>{
    if (!e.key || e.key===ACTIVE) onSwitch();
    else if (e.key===STUDENT && current() && e.newValue) renderBadge();
  });
  window.addEventListener('pageshow',e=>{
    if (!e.persisted) return;
    if (!current()) return onSwitch();
    // The browser may have restored a document from before a logout.
    location.reload();
  });
  window.addEventListener('pagehide', e=>{
    if(e.persisted) document.documentElement.style.visibility='hidden';
  });
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) { if (!current()) onSwitch(); else watchExpiry(); }
  });
  watchExpiry();

  async function finishStudent() {
    if (!GC_ID.getIdentity()) return true;
    const r = await GC_SYNC.flushStudent();
    if (r.ok) return true;
    const reason = r.error === 'conflict' ? 'במכשיר אחר נשמרו נתונים חדשים יותר.' : 'לא הצלחנו לסנכרן את השינויים.';
    return confirm(reason+' יציאה עכשיו תמחק את השינויים המקומיים שלא נשמרו. לצאת בכל זאת?');
  }
  GC_ID.logout = async function () {
    if (GC_ID.staff()) return GC_ID.logoutTeacher();
    if (await finishStudent()) endSession();
  };
  GC_ID.beginStaff = async function (resp,remember,reauth) {
    const staff=GC_ID.staff();
    if (!current() || !resp.teacher?.id || !resp.token || !(resp.exp>Date.now())) return false;
    if (reauth) {
      if (!staff || resp.teacher.id !== staff.teacher.id) return false;
      const next={...staff,token:resp.token,exp:resp.exp,teacher:resp.teacher};
      (staff.remember?localStorage:sessionStorage).setItem(STAFF,JSON.stringify(next));
      watchExpiry(); return true;
    }
    if (GC_ID.getIdentity() &&
        (!confirm('מעבר למצב מורה ינתק את חשבון התלמיד או התלמידה במחשב הזה. להמשיך?') || !(await finishStudent()))) return false;
    if (staff && !(await finishNotes())) return false;
    return activate(STAFF,{teacher:resp.teacher,token:resp.token,exp:resp.exp,remember},remember);
  };
  GC_ID.logoutTeacher = async function () {
    if (!confirm('להתנתק מחשבון ההוראה במחשב הזה?')) return;
    if (await finishNotes()) endSession();
  };
  GC_ID.openTeacherLogin = function () {
    const next = guide ? '?guide='+encodeURIComponent(guide) : '?entry=staff';
    location.assign(courseURL('teacher-dashboard.html'+next));
  };
  GC_ID.teacherReturn = function () {
    const from = qs('guide');
    if (guidePath.test(from)) { location.replace(courseURL(from)); return true; }
    if (qs('entry')==='staff') { location.replace(courseURL('index.html?teacher=1')); return true; }
    return false;
  };
  function startStudent(resp) {
    const r = resp.row;
    if (!r || !resp.student_token || !resp.revision || resp.exp<=Date.now()) return;
    const id = {code:String(r.code),school:r.school_id,className:r.class_id,name:r.student_name,
      track:r.track,student_token:resp.student_token,exp:resp.exp};
    if (!activate(STUDENT,id,true)) return;
    GC_SYNC.acceptLogin(resp);
    home();
  }
  function teacherActive() { return !!GC_ID.staff(); }
  GC_ID.ensureTeacherIdentity = () => GC_ID.staff()?.teacher || null;
  GC_ID.getTeacherClassIdentity = function () {
    const c=read(sessionStorage,'gc_v2_class');
    return c && c.epoch===epoch && c.teacher_id===GC_ID.staff()?.teacher.id ? c : null;
  };
  GC_ID.setTeacherClassIdentity = function (c) {
    if (GC_ID.staff()) sessionStorage.setItem('gc_v2_class', JSON.stringify({...c,epoch,teacher_id:GC_ID.staff().teacher.id}));
  };
  GC_ID.clearTeacherClassIdentity = function () {
    sessionStorage.removeItem('gc_v2_class');
    data.removeItem('gc_teacher_notes');
    data.removeItem('gc_notes_pending');
  };

  // שיעורי היסודי שכבר נבנו (elementary/lessons/). מקור יחיד - index.html קורא מכאן.
  GC_ID.ELEMENTARY_READY = [1, 2, 3, 4, 5, 6, 7, 8];

  // roster.js לא נטען בכל הלומדות - נטען לפי דרישה
  GC_ID.loadRoster = function () {
    if (window.GC_ROSTER || !ROOT) return Promise.resolve();
    return new Promise(function (resolve) {
      const s = document.createElement('script');
      s.src = ROOT + 'data/roster.js';
      s.onload = s.onerror = function () { resolve(); };
      document.head.appendChild(s);
    });
  };

  // שם התצוגה של הכיתה שהמדריך/ה בחר/ה (גיליון class_meta) - כדי שגם התלמידים יראו אותו, לא
  // רק לוח הבקרה. class_id עצמו (מה שנשמר בזהות ובגיליון) לא משתנה. מטמון מקומי, מתרענן כל 10 דק'.
  const KEY_CLASS_META = 'gc_class_meta';
  function classMeta() {
    try { return JSON.parse(GC_STORE.getItem(KEY_CLASS_META) || '{}') || {}; } catch (e) { return {}; }
  }
  GC_ID.classDisplay = function (school, classId) {
    const m = classMeta().names || {};
    const d = m[school + '|' + classId];
    if (d) return d;
    const s = window.GC_ROSTER && GC_ROSTER.schoolByName ? GC_ROSTER.schoolByName(school) : null;
    const c = s && s.classes.find(function (x) { return x.id === classId; });
    return (c && c.name) || classId || '';
  };
  GC_ID.refreshClassMeta = function (force) {
    const cached = classMeta();
    if (!force && cached.ts && Date.now() - cached.ts < 10 * 60 * 1000) return Promise.resolve(false);
    if (!window.GC_SYNC || !GC_SYNC.pullClassMeta) return Promise.resolve(false);
    return GC_SYNC.pullClassMeta().then(function (resp) {
      if (!resp || !resp.ok) return false;
      const names = {};
      (resp.rows || []).forEach(function (r) { if (r.display_name) names[r.school_id + '|' + r.class_id] = String(r.display_name); });
      const changed = JSON.stringify(names) !== JSON.stringify(cached.names || {});
      try { GC_STORE.setItem(KEY_CLASS_META, JSON.stringify({ ts: Date.now(), names: names })); } catch (e) {}
      if (changed) {
        renderBadge();
        try { window.dispatchEvent(new Event('gc:classmeta')); } catch (e) {}
      }
      return changed;
    }).catch(function () { return false; });
  };

  // Older passports have just the most recent position.
  GC_ID.getResume = function (n, passport) {
    let p = passport;
    if (!p) {
      try { p = JSON.parse(GC_STORE.getItem('passport1') || '{}') || {}; }
      catch (e) { return null; }
    }
    const r = p.resume;
    if (n == null) return r || null;
    return r && r.lesson === n ? r : p.resumeByLesson?.[n] || null;
  };

  // Classroom position never determines anyone's completion or personal next step.
  GC_ID.lessonPlan = function (open, done, started, passport) {
    const n = Number(GC_STORE.getItem('gc_class_unlocked_through'));
    const current = !GC_ID.staff() && GC_ID.getIdentity() && Number.isInteger(n) &&
      n >= 1 && n <= 17 && n <= GC_ID.computeUnlockedThrough() && open(n) ? n : null;
    let first = null, resume = null, latest = -1;
    for (let i = 1; i <= 17; i++) {
      if (!open(i) || done(i)) continue;
      if (!first) first = i;
      if (!started(i)) continue;
      const ts = Number(GC_ID.getResume(i, passport)?.ts) || 0;
      if (ts > latest) { resume = i; latest = ts; }
    }
    return { current, next: resume || first };
  };

  // "השיעור הגבוה ביותר שמותר לפתוח" = רק מה שהמדריך/ה פתח/ה: ברירת מחדל 1, או הערך
  // מהגיליון (pullMine - פתיחה כיתתית/אישית מלוח המורה). סיום שיעור (lesson{N}_completed)
  // לא מקדם את הנעילה. אם המדריך/ה סגר/ה לכיתה (gc_closed_from) - לא מעבר לשיעור שלפני הסגירה.
  GC_ID.computeUnlockedThrough = function () {
    const u = parseInt(GC_STORE.getItem('gc_unlocked_through') || '1', 10) || 1;
    const cf = parseInt(GC_STORE.getItem('gc_closed_from') || '0', 10) || 0;
    return cf ? Math.max(1, Math.min(u, cf - 1)) : u;
  };
  // שומר מקומית; מחזיר את הערך. נקרא מ-index.html אחרי pullMine ומ-logout.
  // הערך הגולמי (בלי התקרה) - gc_unlocked_through לעולם לא יורד.
  GC_ID.syncUnlockedThrough = function () {
    const n = parseInt(GC_STORE.getItem('gc_unlocked_through') || '1', 10) || 1;
    GC_STORE.setItem('gc_unlocked_through', n);
    return n;
  };

  // Teacher notes use the authenticated teacher as owner, never the browser
  // or a display name. Keep failed writes available for a deliberate retry.
  let guideInput, guideSaved='', guideTimer, guideWrite;
  async function storeGuide() {
    clearTimeout(guideTimer);
    if (guideWrite) await guideWrite;
    if (!guideInput || guideInput.disabled || guideInput.value===guideSaved) return true;
    const note=guideInput.value, status=document.querySelector('[data-note-status]');
    const submitted=GC_ID.epoch();
    status.textContent='שומרת…';
    guideWrite=GC_SYNC.staffRequest('guide_note',{guide:guideInput.dataset.guideKey,note});
    const result=await guideWrite;
    guideWrite=null;
    if (!current() || submitted!==epoch) return false;
    if (result.ok) guideSaved=note;
    status.textContent=result.ok?'✓ נשמר בחשבון ההוראה':'השמירה נכשלה. נסו שוב לפני היציאה.';
    return !!result.ok;
  }
  async function finishNotes() {
    const ok=await storeGuide() && (await GC_SYNC.flushTeacher()).ok;
    return ok || confirm('יש הערות שעדיין לא נשמרו בחשבון. לצאת ולאבד את השינויים?');
  }
  function openGuide() {
    const box=document.querySelector('[data-guide-notes]');
    if (!box || !guide || !GC_ID.staff()) return;
    const input=box.querySelector('textarea');
    const status=box.querySelector('[data-note-status]');
    const start=epoch;
    box.hidden=false;
    status.textContent='טוענת את ההערה שלך…';
    GC_SYNC.staffRequest('guide_note',{guide:input.dataset.guideKey}).then(r=>{
      if (!current() || start!==epoch) return;
      if (!r.ok) { status.textContent='לא הצלחנו לטעון את ההערה. נסו לרענן את הדף.'; return; }
      guideInput=input;
      input.value=guideSaved=r.note||'';
      input.disabled=false;
      status.textContent='נשמר אוטומטית בחשבון ההוראה שלך';
      input.oninput=()=>{
        status.textContent='ממתינה לשמירה…';
        clearTimeout(guideTimer);
        guideTimer=setTimeout(storeGuide,450);
      };
      input.onchange=storeGuide;
    });
    window.addEventListener('beforeunload',e=>{
      if (!leaving && current() && guideInput && guideInput.value!==guideSaved) {
        e.preventDefault(); e.returnValue='';
      }
    });
  }

  GC_ID.ensureTeacherClassIdentity = function (ready) {
    const staff=GC_ID.staff();
    if (!staff) return;
    const classes=window.GC_ROSTER?.classesFor(staff.teacher)?.classes || [];
    const existing=GC_ID.getTeacherClassIdentity();
    const mount=()=>{
      renderBadge();
      ready();
    };
    if (existing && classes.some(c=>c.schoolName===existing.school && c.classId===existing.className)) return mount();
    GC_ID.clearTeacherClassIdentity();
    const modal=document.getElementById('class-picker');
    const el=k=>modal.querySelector('#gc-tc-'+k);
    modal.hidden=false;
    classes.forEach((c,i)=>el('class').add(new Option(c.schoolName+' · '+c.className,String(i))));
    modal.onsubmit=async e=>{
      e.preventDefault();
      const creating=e.submitter===el('new'), c=classes[Number(el('class').value)];
      if (!c || !current()) return;
      const picked={school:c.schoolName,className:c.classId,teacherName:staff.teacher.name,code:el('code').value.trim()};
      if (!creating && !/^\d{4}$/.test(picked.code)) { el('err').textContent='יש להזין קוד כיתה בן 4 ספרות.'; return; }
      for(const b of modal.querySelectorAll('button')) b.disabled=true;
      const r=await GC_SYNC.staffRequest(creating?'teacher_create':'teacher_open',{
        school_id:picked.school,class_id:picked.className,teacher_name:picked.teacherName,code:picked.code});
      for(const b of modal.querySelectorAll('button')) b.disabled=false;
      if (!current()) return;
      if (!r.ok) { el('err').textContent='לא ניתן לפתוח את ההערות. בדקו את הקוד, הכיתה והחיבור.'; return; }
      picked.code=String(r.code);
      GC_ID.setTeacherClassIdentity(picked);
      data.setItem('gc_teacher_notes',r.notes_json);
      if (creating) alert('קוד הכיתה שלך הוא '+picked.code+'. שמרו אותו לכניסה הבאה.');
      modal.hidden=true;
      mount();
    };
  };
  GC_ID.switchClass = async function () {
    if (await finishNotes()) { GC_ID.clearTeacherClassIdentity(); location.reload(); }
  };

  function renderTeacherControl(account) {
    const active = teacherActive();
    account.setAttribute('aria-label','חשבון מורה');
    account.classList.add('gc-staff-control');
    const label = document.createElement(active ? 'a' : 'span');
    label.className = 'gc-account-label';
    label.textContent = active && !teacherPage && sessionStorage.getItem('teacher')!=='1' ? '👨‍🏫 הדגמה' : '👨‍🏫 מורה';
    if (active) {
      label.href = courseURL('index.html?teacher=1');
      label.title = 'מרכז ההוראה';
      label.setAttribute('aria-label',label.title);
      label.onclick = () => sessionStorage.setItem('teacher','1');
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

  function renderBadge() {
    if (!document.body || leaving || !current()) return;
    const gate=document.getElementById('pw-gate') || document.getElementById('gate');
    const needsBar=gate && !gate.classList.contains('hidden');
    const old=document.getElementById('gc-staff-gate');
    if (old && !needsBar && document.querySelector('nav:not(#gc-staff-gate)')) old.remove();
    document.getElementById('gc-account-control')?.remove();
    let nav=document.querySelector(guide?'[data-teacher-guide]':'nav');
    if (!nav || (needsBar && !old)) {
      nav=document.createElement('nav');
      nav.id='gc-staff-gate';
      nav.className='bg-green-800 text-white sticky top-0 z-50 shadow-xl';
      nav.innerHTML='<div class="max-w-7xl mx-auto px-4 py-3"><a class="text-lg font-bold">🌱 גדלים למחר</a></div>';
      nav.querySelector('a').href=courseURL('index.html');
      document.body.prepend(nav);
    }
    const container = nav.hasAttribute('data-teacher-guide') ? nav : nav.firstElementChild || nav;
    nav.classList.add('gc-account-nav');
    container.classList.add('gc-account-nav-inner');
    if (!document.getElementById('gc-account-style')) {
      const style = document.createElement('style');
      style.id = 'gc-account-style';
      style.textContent = ACCOUNT_CSS;
      document.head.appendChild(style);
    }
    const id = GC_ID.getIdentity();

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
      cls.textContent = 'כיתה: ' + GC_ID.classDisplay(id.school,id.className);
      const code = document.createElement('p');
      code.textContent = 'הקוד האישי: ' + (id.code || '—');
      const full=document.createElement('p');
      full.textContent = id.name;
      info.append(full,school,cls,code);
      details.append(summary, info);
      account.appendChild(details);
      action.textContent = 'התנתקות';
      action.onclick = async function () {
        if (!confirm(path==='passport.html' && window.GC_SYNC?.passportPending()
          ? 'יש שינויים בדרכון שטרם סונכרנו. לנסות לשמור ולהתנתק?'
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
      return '<option value="' + esc(c.id) + '"' + (c.id === selected ? ' selected' : '') + '>' + esc((classMeta().names || {})[schoolName + '|' + c.id] || c.name) + '</option>';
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
      '<input id="gc-id-name" required autocomplete="off" value="' + esc(prefill.name || '') + '" style="' + fieldStyle + '" placeholder="למשל: דנה">' +
      '<div id="gc-id-lastname-wrap" hidden>' +
      '<label for="gc-id-lastname" style="' + labelStyle + '">שם משפחה</label>' +
      '<input id="gc-id-lastname" required autocomplete="off" style="' + fieldStyle + '" placeholder="למשל: לוי">' +
      '</div>' +
      '<div id="gc-id-code-wrap">' +
      '<label for="gc-id-existing-code" style="' + labelStyle + '">קוד אישי</label>' +
      '<input id="gc-id-existing-code" required type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" dir="ltr" style="' + fieldStyle + 'text-align:center;letter-spacing:.35em;" placeholder="4 ספרות">' +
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
    let mode = 'login', busy = false, needsClass = false, registeredId = null, legacyRow = null;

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

    let requestId = nonce();
    form.onsubmit = async function(e) {
      e.preventDefault();
      if (busy || !current() || !['login','register','completeName'].includes(mode)) return;
      error('');
      const first=name.value.trim(), last=lastname.value.trim();
      if (!first || (mode!=='login' && !last)) return error('מלאו את שדות השם.');
      if (mode!=='register' && !/^\d{4}$/.test(code.value)) return error('הקוד האישי צריך להכיל 4 ספרות.');
      const payload={first};
      if (mode!=='login') payload.last=last;
      if (mode!=='register') payload.code=code.value;
      if (mode==='register' || needsClass || (mode==='completeName' && legacyRow)) {
        const sc=window.GC_ROSTER?.schoolByName(school.value);
        if (!sc || !sc.classes.some(c=>String(c.id)===className.value)) return error('בחרו בית ספר וכיתה מהרשימה. אם הרשימה לא נטענה, רעננו את הדף.');
        payload.school_id=sc.name;
        payload.class_id=className.value;
        payload.track=sc.track==='elementary'?'elementary':'middle';
      }
      if (mode==='register') payload.request_id=requestId;
      setBusy(true);
      try {
        const result = await GC_SYNC.accountRequest(mode==='register'?'student_register':'student_login',payload);
        if (!current() || !overlay.isConnected) return;
        if (result.error==='choose_class') {
          needsClass=true;
          return error('יש יותר מחשבון מתאים אחד. בחרו את בית הספר ואת הכיתה שלכם.');
        }
        if (result.error==='complete_name') {
          legacyRow=needsClass;
          name.readOnly=true;
          setMode('completeName');
          return;
        }
        if (!result.ok || !result.row || !result.student_token || !result.revision) {
          return error(({
            invalid_login:'השם או הקוד אינם מתאימים. בדקו אותם ונסו שוב.',
            ask_teacher:'לא ניתן לזהות חשבון יחיד. פנו לצוות ההוראה.',
            too_many_attempts:'היו כמה ניסיונות כניסה שגויים. נסו שוב בעוד חמש דקות.',
            server_outdated:'גרסת הפיתוח מחכה לחיבור לשרת החשבונות החדש. אפשר להמשיך כאורח.',
            disabled:'שרת הבדיקה אינו מחובר. אפשר להמשיך כאורח.'
          })[result.error] || 'לא הצלחנו להתחבר. בדקו את החיבור ונסו שוב.');
        }
        if (mode==='register') {
          registeredId=result;
          el('confirm-code').textContent=result.row.code;
          setMode('confirm');
        } else startStudent(result);
      } catch {
        error('לא הצלחנו להיכנס לחשבון. בדקו את החיבור ונסו שוב.');
      } finally { setBusy(false); }
    };
    el('register').onclick = ()=>{ lastname.value=''; setMode('register'); };
    el('forgot').onclick = ()=>setMode('help');
    el('back').onclick = ()=>{ legacyRow=null; name.readOnly=false; lastname.value=''; setMode('login'); };
    el('confirm-go').onclick = ()=>{ if (registeredId) startStudent(registeredId); };
    el('skip').onclick = function () {
      sessionStorage.setItem('gc_id_skipped', '1');
      overlay.remove();
      if (!prefill.manual) home();
      else document.querySelector('#gc-account-control button')?.focus();
    };
    setMode('login');
  }

  GC_ID.openLogin = function (manual=true) {
    const show = async function () {
      if (teacherActive() || GC_ID.getIdentity() || !current()) return;
      await GC_ID.loadRoster();
      if (current() && !GC_ID.getIdentity() && !teacherActive()) {
        // A class link can prefill the registration list, never sign in or switch identity.
        showStudentModal({manual,school:qs('school'),className:qs('class')});
      }
    };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded',show,{once:true});
  };
  GC_ID.ensureStudentIdentity = function () {
    if (sessionStorage.getItem('gc_id_skipped')!=='1') GC_ID.openLogin(false);
  };


  GC_ID.refreshAccount=renderBadge;
  window.addEventListener('gc:identity',renderBadge);
  window.addEventListener('DOMContentLoaded',()=>{
    renderBadge();
    openGuide();
  });
  // שם תצוגה לכיתה (class_meta) - sheets-sync.js נטען אחרי הקובץ הזה, לכן אחרי DOMContentLoaded
  window.addEventListener('DOMContentLoaded', function () {
    GC_ID.refreshClassMeta(); // מוגבל לפעם ב-10 דקות
  });
  // מודל הכניסה פתוח כשהשמות מתעדכנים - מרעננים את רשימת הכיתות בלי לאבד את הבחירה
  window.addEventListener('gc:classmeta', function () {
    const sel = document.getElementById('gc-id-class'), sc = document.getElementById('gc-id-school');
    if (sel && sc && sel.tagName === 'SELECT' && window.GC_ROSTER) { const v = sel.value; sel.innerHTML = classOptionsHtml(sc.value, v); }
  });
})();
