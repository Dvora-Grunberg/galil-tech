// Shared transport for the account-aware Apps Script. No names, personal codes
// or session tokens in query strings. Older servers must not receive v2 writes.
(function () {
  'use strict';
  const GC_SYNC = window.GC_SYNC = {};
  const ROOT = new URL('../',document.currentScript.src).href;
  // An inherited production URL is never a development backend. Test environments
  // explicitly opt in after providing a separate deployment and test spreadsheet.
  const cfg = () => window.SHEETS_CONFIG?.accountsV2 === true ? window.SHEETS_CONFIG : {};
  const data = GC_STORE;
  const disabled = {ok:false,error:'disabled',rows:[]};
  const changed = {ok:false,error:'session_changed',rows:[]};
  const still = epoch => GC_ID.current() && GC_ID.epoch()===epoch;
  async function request(type, values={}, keepalive=false) {
    const c=cfg(), epoch=GC_ID.epoch();
    if (!c.enabled || !c.url) return disabled;
    if (!still(epoch)) return changed;
    try {
      const features=await GC_SYNC.getFeatures();
      if (!features.includes('accounts_v2')) return {ok:false,error:features.length?'server_outdated':'network',rows:[]};
      if (!still(epoch)) return changed;
      const ctrl=new AbortController();
      const timer=setTimeout(()=>ctrl.abort(),15000);
      try {
        const body=JSON.stringify({...values,token:c.token,type});
        // Long Hebrew answers can be below the sheet's character limit but
        // above the browser's 64 KiB keepalive budget. Use a regular POST then.
        const res=await fetch(c.url,{method:'POST',body,
          keepalive:keepalive && new Blob([body]).size < 65536,
          signal:ctrl.signal,referrerPolicy:'no-referrer'});
        const result=await res.json();
        return still(epoch) ? result : changed;
      } finally { clearTimeout(timer); }
    } catch { return {ok:false,error:'network',rows:[]}; }
  }
  GC_SYNC.accountRequest=request;
  const keys=Array.from({length:17},(_,i)=>'ls'+(i+1)).concat(['ls55','leaves_spent']);
  function sessionFields() {
    const id=GC_ID.getIdentity();
    return id && {track:id.track,school_id:id.school,class_id:id.className,code:id.code,exp:id.exp,student_token:id.student_token};
  }
  function studentRequest(type,values={},keepalive=false) {
    const id=sessionFields();
    if (!id) return Promise.resolve(changed);
    return request(type,{...values,...id},keepalive).then(r=>{
      if (r.error==='student_auth' && GC_ID.getIdentity()?.student_token===id.student_token) GC_ID.expire();
      return r;
    });
  }
  function canonical(raw) {
    try { return JSON.stringify(JSON.parse(raw || '{}')); } catch { return raw; }
  }
  function snapshot() {
    const result={passport1:canonical(data.getItem('passport1')), achievements:canonical(data.getItem('gc_achievements'))};
    for (const k of keys) result[k]=Number(data.getItem(k))||0;
    return result;
  }
  function baseline() {
    try { return JSON.parse(data.getItem('baseline')||'null'); } catch { return null; }
  }
  function remember(revision,values) {
    data.setItem('baseline',JSON.stringify({revision,values}));
  }
  function pending() {
    const base=baseline(), state=snapshot();
    if (!base) return null;
    const delta={};
    for (const k of Object.keys(state)) if (state[k]!==base.values[k]) delta[k]=state[k];
    return Object.keys(delta).length ? {delta:{...delta,revision:base.revision},state} : null;
  }
  // Use the same account revision for lessons and the standalone editor.
  GC_SYNC.passportPending=()=>pending()?.delta.passport1!==undefined;
  GC_SYNC.hasStudentSnapshot=()=>!!(GC_ID.getIdentity() && baseline()?.revision);
  let syncTimer=null, sending=null;
  async function send() {
    const epoch=GC_ID.epoch();
    if (sending) await sending;
    if (!still(epoch) || !GC_ID.getIdentity()) return changed;
    const diff=pending();
    if (!diff) return {ok:true,unchanged:true};
    const task=studentRequest('student_save',diff.delta,true);
    sending=task;
    const res=await task;
    if (sending===task) sending=null;
    if (res.ok && res.revision && still(epoch) && baseline()?.revision===diff.delta.revision) {
      remember(res.revision,diff.state);
      document.getElementById('gc-save-size')?.remove();
    }
    if (res.error==='conflict') warnConflict();
    if (res.error==='invalid_data' && diff.delta.passport1?.length>49000 &&
        still(epoch) && document.body && !document.getElementById('gc-save-size')) {
      const msg=document.createElement('p');
      msg.id='gc-save-size'; msg.setAttribute('role','alert');
      msg.style.cssText='background:#fff5da;color:#713f12;padding:14px;text-align:center;font-weight:bold';
      msg.textContent='אין מספיק מקום בחשבון לשמירת כל התשובות. השינויים נשמרו במחשב הזה בלבד. לפני היציאה שמרו עותק של התשובות ופנו למורה.';
      document.body.prepend(msg);
    }
    return res;
  }
  function warnConflict() {
    if (!document.body || document.getElementById('gc-save-conflict')) return;
    const msg=document.createElement('p');
    msg.id='gc-save-conflict'; msg.setAttribute('role','alert');
    msg.style.cssText='background:#fff5da;color:#713f12;padding:14px;text-align:center;font-weight:bold';
    msg.textContent='נשמר עדכון במכשיר אחר. שינויים שלא סונכרנו נשארו במחשב הזה. שמרו העתק שלהם לפני התנתקות.';
    document.body.prepend(msg);
  }
  GC_SYNC.pushNow=send;
  GC_SYNC.scheduleSync=function() {
    if (!GC_ID.getIdentity()) return;
    clearTimeout(syncTimer);
    syncTimer=setTimeout(()=>{syncTimer=null;send();},2000);
  };
  GC_SYNC.flushStudent=async function () {
    clearTimeout(syncTimer); syncTimer=null;
    if (!pending() && !sending) return {ok:true};
    const res=await send();
    if (!res.ok) return res;
    return pending() ? send() : res;
  };
  window.addEventListener('pagehide',()=>{
    if (!GC_ID.getIdentity() || sending) return;
    clearTimeout(syncTimer);
    const p=pending(), c=cfg();
    if (!p || !c.enabled || !c.url || !serverReady) return;
    const body={...p.delta,...sessionFields(),type:'student_save',token:c.token};
    try { navigator.sendBeacon(c.url,new Blob([JSON.stringify(body)],{type:'text/plain'})); } catch {}
  });
  function applyRow(resp,login) {
    const row=resp.row, id=GC_ID.getIdentity();
    if (GC_ID.staleLesson() || !id || !row || !resp.revision || String(row.code)!==id.code || row.school_id!==id.school ||
        row.class_id!==id.className || row.track!==id.track) return changed;
    const base=baseline(), local=snapshot();
    // Fast-forward unchanged fields. Never bless a conflicting local copy with
    // the server's latest revision, even after a tab reload or a lost response.
    const remote={passport1:canonical(row.passport1),achievements:canonical(row.achievements)};
    let conflict=false, loadedPassport=false;
    for (const field of ['passport1','achievements']) {
      const initial=base?.values[field];
      if (login || !base || local[field]===initial || local[field]===remote[field]) {
        if (field==='passport1') loadedPassport=true;
        data.setItem(field==='passport1'?'passport1':'gc_achievements',remote[field]);
      } else if (resp.revision!==base.revision && remote[field]!==initial) conflict=true;
    }
    for (const k of keys) {
      remote[k]=Number(row[k])||0;
      if (remote[k]>local[k]) data.setItem(k,remote[k]);
    }
    const unlocked=Math.max(Number(data.getItem('gc_unlocked_through'))||1, Number(row.unlocked_through)||1);
    data.setItem('gc_unlocked_through',unlocked);
    // The class can move back even when personal access stays higher.
    data.setItem('gc_class_unlocked_through',Number(row.class_unlocked_through)||0);
    if (row.class_closed_from) data.setItem('gc_closed_from',Number(row.class_closed_from)||0);
    else data.removeItem('gc_closed_from');
    if (String(row.class_side_quests||'').split(',').includes('55')) data.setItem('gc_side_55','1');
    if (row.student_name && row.student_name!==id.name) GC_ID.setIdentity({...id,name:String(row.student_name)});
    if (window.GC?.getStreak) GC._lastStreakBonus=Math.floor(GC.getStreak()/3);
    if (conflict) {
      if (document.body) warnConflict(); else document.addEventListener('DOMContentLoaded',warnConflict);
    } else {
      // Normalizing the loaded passport alone must not trigger a write on logout.
      if (loadedPassport) {
        mergePassport(remote.passport1);
        remote.passport1=canonical(data.getItem('passport1'));
      }
      remember(resp.revision,remote);
      if (pending()) GC_SYNC.scheduleSync();
    }
    return {ok:true,rows:[row],conflict};
  }
  GC_SYNC.acceptLogin=resp=>applyRow(resp,true);
  GC_SYNC.pullMine=()=>studentRequest('student_read').then(r=>r.ok ? applyRow(r,false) : r);

  function mergePassport(remoteRaw) {
    let local = {}, remote = {};
    try { local = JSON.parse(data.getItem('passport1') || '{}') || {}; } catch (e) {}
    try { remote = JSON.parse(remoteRaw || '{}') || {}; } catch (e) {}
    const merged = Object.assign({}, remote, local);
    if (remote.answers || local.answers) merged.answers = Object.assign({}, remote.answers, local.answers);
    const lr = local.resume, rr = remote.resume;
    merged.resume = (rr && (!lr || (rr.ts || 0) > (lr.ts || 0))) ? rr : lr;
    if (!merged.resume) delete merged.resume;
    if (remote.done || local.done) merged.done = Object.assign({}, remote.done, local.done);
    // אלקטרונים (שיעור 5.5): איחוד פריטים משני המכשירים - פריט שנאסף לא נעלם (כמו done)
    if (remote.electrons55 || local.electrons55) merged.electrons55 = Object.assign({}, remote.electrons55, local.electrons55);
    if (remote.electrons55b || local.electrons55b) merged.electrons55b = Object.assign({}, remote.electrons55b, local.electrons55b);
    // דגלי completed שכבר קיימים במחשב הזה (מלפני שהיה done) - נכנסים ל-done כדי שיגיעו לגיליון
    for (let i = 1; i <= 17; i++) {
      if (data.getItem('lesson' + i + '_completed') === '1' && !(merged.done && merged.done[i])) {
        merged.done = Object.assign({}, merged.done, { [i]: 1 });
      }
    }
    // A score alone records activity. Opening a later lesson never completes an earlier one.
    if (Object.keys(merged).length) data.setItem('passport1', JSON.stringify(merged));
    // «הושלם» גם בלי דגל מקומי: done מהגיליון, או resume שהגיע לשלב האחרון ויש בו עלים.
    // לא נוגעים בעלים ולא ב-gc_unlocked_through (הנעילה נשארת של המורה).
    Object.keys(merged.done || {}).forEach(function (k) {
      if (merged.done[k]) data.setItem('lesson' + k + '_completed', '1');
    });
    for (const r of [...Object.values(merged.resumeByLesson || {}), merged.resume]) {
      if (r && r.lesson && r.steps && r.step >= r.steps && Number(data.getItem('ls' + r.lesson)) > 0) {
        data.setItem('lesson' + r.lesson + '_completed', '1');
      }
    }
  }


  GC_SYNC.pullGroups=()=>studentRequest('groups');
  GC_SYNC.pushGroup=(name,addLeaves)=>studentRequest('group',{group_name:name,addLeaves});
  // Public boards are only fetched from servers that anonymise legacy rows too.
  async function publicBoard(type) {
    if (!(await GC_SYNC.getFeatures()).includes('accounts_v2')) return disabled;
    return fetch(cfg().url+'?token='+encodeURIComponent(cfg().token)+'&type='+type)
      .then(r=>r.json()).catch(()=>disabled);
  }
  GC_SYNC.pullHeights=()=>publicBoard('heights');
  GC_SYNC.pullGallery=()=>GC_ID.getIdentity()?studentRequest('gallery_list'):publicBoard('gallery');
  GC_SYNC.submitGallery=entry=>studentRequest('gallery_submit',entry);
  GC_SYNC.voteGallery=id=>studentRequest('gallery_vote',{id});
  GC_SYNC.pullClassProgress=(school,className)=>teacherGet('class_progress',{school,class:className});

  let notesTimer, notesWrite;
  function classFields() {
    const t=GC_ID.getTeacherClassIdentity();
    return t && {school_id:t.school,class_id:t.className,teacher_name:t.teacherName,code:t.code};
  }
  GC_SYNC.pushTeacherNotesNow=async function () {
    clearTimeout(notesTimer);
    if (notesWrite) await notesWrite;
    const cls=classFields();
    if (!data.getItem('gc_notes_pending')) return {ok:true};
    if (!cls) return changed;
    const notes_json=data.getItem('gc_teacher_notes');
    notesWrite=GC_SYNC.staffRequest('teacher_save',{...cls,notes_json});
    const result=await notesWrite;
    notesWrite=null;
    if (result.ok && notes_json===data.getItem('gc_teacher_notes') && classFields()?.code===cls.code) {
      data.removeItem('gc_notes_pending');
    }
    const status=document.getElementById('notes-saved');
    if (status) status.textContent=result.ok?'✓ נשמר בחשבון':'השמירה נכשלה. נסו שוב.';
    return result;
  };
  GC_SYNC.scheduleTeacherSync=function() {
    data.setItem('gc_notes_pending','1');
    clearTimeout(notesTimer);
    notesTimer=setTimeout(GC_SYNC.pushTeacherNotesNow,450);
  };
  GC_SYNC.flushTeacher=GC_SYNC.pushTeacherNotesNow;
  GC_SYNC.pullTeacherMine=async function() {
    const t=classFields();
    if (!t) return changed;
    const result=await GC_SYNC.staffRequest('teacher_open',t);
    if (result.ok && JSON.stringify(t)===JSON.stringify(classFields()) && !data.getItem('gc_notes_pending')) {
      data.setItem('gc_teacher_notes',result.notes_json||'{}');
    }
    return result;
  };

  GC_SYNC.pullAdminAll = function () {
    return teacherGet('admin_students', {}).then((resp) => Object.assign({ rows: [], groups: [] }, resp));
  };

  // תלמידי כיתה אחת למדריך/ה (class_progress - השרת מסנן ובודק שהכיתה שלו/ה).
  // לא משתמשים יותר ב-admin_students (dump של כל בתי הספר) לצורך הזה.
  GC_SYNC.pullClass = function (school, classId) {
    return GC_SYNC.pullClassProgress(school, classId).then(function (resp) {
      if (!resp || !resp.ok) return resp;
      return Object.assign({}, resp, { rows: resp.rows || [],
        classUnlockedThrough: Number(resp.class_unlocked_through) || 0,
        classDisplayName: resp.display_name || '',
        classClosedFrom: Number(resp.class_closed_from) || 0,
        classSideQuests: String(resp.class_side_quests || '').split(',').filter(Boolean) });
    });
  };

  // מסך הכרטיסים בדשבורד - סיכום לכל הכיתות בקריאה אחת. classes = [{schoolName, classId}]
  GC_SYNC.pullTeacherOverview = function (classes) {
    const list = (classes || []).map((x) => ({ school: x.schoolName, class: x.classId }));
    return teacherGet('teacher_overview', { classes: JSON.stringify(list) });
  };

  // ── פתיחת שיעור ע"י מדריך/ה (teacher-dashboard.html) ──────────────────────
  // קודם בודקים שהפריסה של Apps Script מכירה את class_unlock/student_unlock (type=features).
  // פריסה ישנה הייתה מפילה POST כזה ל-upsert של תלמיד ויוצרת שורת זבל - לכן לא שולחים בלי אישור.
  let featuresPromise = null, serverReady=false;
  GC_SYNC.getFeatures = function () {
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve([]);
    if (!featuresPromise) {
      featuresPromise = fetch(c.url + '?token=' + encodeURIComponent(c.token) + '&type=features',{signal:AbortSignal.timeout(12000)})
        .then((r) => r.json())
        .then(resp=>{
          const f=resp && resp.ok && Array.isArray(resp.features) ? resp.features : [];
          serverReady=f.includes('accounts_v2');
          if (!f.length) featuresPromise=null;
          return f;
        })
        .catch(() => { featuresPromise = null; return []; });
    }
    return featuresPromise;
  };

  GC_SYNC.teacherSession=GC_ID.staff;
  GC_SYNC.teacherLoggedIn=()=>!!GC_ID.staff();
  GC_SYNC.teacherToken=()=>GC_ID.staff()?.token || '';
  GC_SYNC.restoreTeacher=()=>Promise.resolve(GC_ID.staff());
  const AUTH_ERRORS=['auth_invalid','auth_required','auth_expired'];
  function serverLogin(password,remember) {
    return request('login',{password:String(password||'').trim(),remember:!!remember});
  }
  GC_SYNC.teacherLogin=async function(pw,remember=false,reauth=false,role=null) {
    const result=await serverLogin(pw,remember);
    if (!result.ok) return result;
    if (result.teacher?.role==='general') return {ok:false,error:'general_password'};
    if (role && result.teacher?.role!==role) return {ok:false,error:'not_coordinator'};
    if (!await GC_ID.beginStaff(result,remember,reauth)) return {ok:false,error:reauth?'different_teacher':'cancelled'};
    return result;
  };
  GC_SYNC.teacherLogout=GC_ID.logoutTeacher;
  GC_SYNC.teacherLoginErrorText = function (resp) {
    const e = resp && resp.error;
    if (e === 'different_teacher') return 'נדרשת הסיסמה של חשבון ההוראה הנוכחי.';
    if (e === 'cancelled') return 'המעבר לחשבון הוראה בוטל.';
    if (e === 'disabled') return 'שרת הבדיקה אינו מחובר.';
    if (e === 'bad_password') return 'סיסמה שגויה';
    if (e === 'general_password') return 'זו הסיסמה הכללית - לכניסה למצב מורה צריך את הסיסמה האישית שלך';
    if (e === 'too_many_attempts') return 'יותר מדי ניסיונות שגויים. נסו שוב בעוד 10 דקות.';
    if (e === 'server_outdated') return 'שרת הבדיקה אינו תומך בגרסת החשבונות החדשה.';
    if (e === 'sync disabled') return 'הסנכרון לגיליון כבוי במחשב הזה - אי אפשר להיכנס.';
    if (e === 'class_closed') return 'השיעור הזה סגור לכל הכיתה. כדי לפתוח אותו - סמנו «לכל הכיתה».';
    if (e === 'forbidden') return 'הכיתה הזו לא משויכת אליך.';
    return 'אין חיבור לשרת - נסו שוב.';
  };
  function passwordModal(title, sub, check, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      const old = document.getElementById('gc-tu-modal');
      if (old) old.remove();
      const o = document.createElement('div');
      o.id = 'gc-tu-modal';
      o.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;';
      o.innerHTML = '<form dir="rtl" style="background:white;border-radius:20px;padding:22px;max-width:320px;width:100%;box-sizing:border-box;font-family:Heebo,sans-serif;text-align:center;">' +
        '<p style="font-weight:900;font-size:1.05rem;margin:0 0 4px;color:#166534;"></p>' +
        '<p style="margin:0 0 12px;color:#4b5563;font-size:.85rem;"></p>' +
        '<input id="gc-tu-pw" type="password" autocomplete="off" aria-label="סיסמת מורה" style="width:100%;box-sizing:border-box;border:2px solid #d1d5db;border-radius:12px;padding:8px 10px;font-size:1rem;text-align:center;">' +
        (opts.checkbox ? '<label style="display:flex;gap:6px;align-items:center;justify-content:center;margin:10px 0 0;font-size:.85rem;font-weight:700;color:#374151;cursor:pointer;">' +
          '<input id="gc-tu-chk" type="checkbox" checked style="width:16px;height:16px;"><span></span></label>' : '') +
        '<p id="gc-tu-err" role="alert" style="display:none;color:#dc2626;font-size:.8rem;margin:6px 0 0;"></p>' +
        '<div style="display:flex;gap:8px;margin-top:14px;">' +
        '<button type="submit" id="gc-tu-ok" style="flex:1;background:#16a34a;color:white;font-weight:900;border:0;border-radius:999px;padding:9px;cursor:pointer;">אישור</button>' +
        '<button type="button" id="gc-tu-cancel" style="flex:1;background:#f3f4f6;font-weight:700;border:0;border-radius:999px;padding:9px;cursor:pointer;">ביטול</button>' +
        '</div></form>';
      const ps = o.querySelectorAll('form > p');
      ps[0].textContent = title;
      ps[1].textContent = sub;
      if (opts.checkbox) o.querySelector('label span').textContent = opts.checkbox;
      document.body.appendChild(o);
      const input = o.querySelector('#gc-tu-pw');
      const btn = o.querySelector('#gc-tu-ok');
      const err = o.querySelector('#gc-tu-err');
      input.focus();
      o.querySelector('#gc-tu-cancel').onclick = function () { o.remove(); resolve(false); };
      o.querySelector('form').onsubmit = function (e) {
        e.preventDefault();
        o.querySelector('#gc-tu-cancel').disabled=true; btn.disabled = true; btn.textContent = '...';
        const chk = o.querySelector('#gc-tu-chk');
        check(input.value, !!(chk && chk.checked)).then(function (resp) {
          o.querySelector('#gc-tu-cancel').disabled=false; btn.disabled = false; btn.textContent = 'אישור';
          if (resp && resp.ok) { o.remove(); resolve(true); return; }
          err.textContent = GC_SYNC.teacherLoginErrorText(resp);
          err.style.display = 'block'; input.value = ''; input.focus();
        });
      };
    });
  }
  // הכניסה פגה באמצע עבודה → סיסמה שוב, בלי לאבד את הדף. בקשה אחת בכל רגע.
  let reauthPromise = null;
  GC_SYNC.askTeacherLogin = function () {
    if (!reauthPromise) {
      const remember = !!GC_ID.staff()?.remember;
      reauthPromise = passwordModal('🔑 הכניסה למצב מורה פגה', 'הקלידו שוב את הסיסמה האישית שלכם',
        (pw) => GC_SYNC.teacherLogin(pw, remember, true))
        .then(function (ok) { reauthPromise = null; return ok; });
    }
    return reauthPromise;
  };
  function withReauth(run) {
    return run().then(function (resp) {
      if (resp && AUTH_ERRORS.indexOf(resp.error) !== -1 && document.body && GC_ID.staff()) {
        const epoch = GC_ID.epoch();
        return GC_SYNC.askTeacherLogin().then(ok => {
          if (!still(epoch)) return changed;
          if (ok) return run();
          GC_ID.expire();
          return resp;
        });
      }
      return resp;
    });
  }

  GC_SYNC.staffRequest=function(type,payload) {
    if (!GC_ID.staff()) return Promise.resolve(changed);
    return withReauth(()=>request(type,{...payload,teacher_token:GC_SYNC.teacherToken()}));
  };
  function teacherGet(action,params) {
    return GC_SYNC.staffRequest('teacher_read',{action,...params});
  }
  function postUnlock(type,payload,tokenOverride) {
    if (tokenOverride!==undefined) return request(type,{...payload,teacher_token:tokenOverride});
    return GC_SYNC.staffRequest(type,payload);
  }
  GC_SYNC.setClassUnlock = function (school, classId, n) {
    return postUnlock('class_unlock', { school_id: school, class_id: classId, unlocked_through: n });
  };
  // שיעור ביניים (side = "55" לשיעור 5.5) - דגל כיתתי נפרד, לא נכנס ל-unlocked_through
  GC_SYNC.setClassSideUnlock = function (school, classId, side) {
    return postUnlock('class_side_unlock', { school_id: school, class_id: classId, side: side });
  };
  GC_SYNC.setStudentUnlock = function (school, classId, code, n) {
    return postUnlock('student_unlock', { school_id: school, class_id: classId, code: code, unlocked_through: n });
  };
  // סגירה לכיתה: שיעור n ומעלה נעולים (שיעור שנפתח בטעות). פתיחה לכיתה עד n ומעלה מבטלת.
  GC_SYNC.setClassLock = function (school, classId, n) {
    return postUnlock('class_lock', { school_id: school, class_id: classId, closed_from: n });
  };
  // הוספת תלמיד/ה - השרת מחזיר {ok, code}; הסרה (restore=true מבטל) - השורה נשארת בגיליון
  GC_SYNC.addStudent = function (school, classId, name, track) {
    return postUnlock('add_student', { track, school_id: school, class_id: classId, student_name: name });
  };
  GC_SYNC.removeStudent = function (school, classId, code, restore) {
    return postUnlock('remove_student', { school_id: school, class_id: classId, code: code, restore: !!restore });
  };
  // השיעור הגבוה ביותר שפתוח בפועל במחשב הזה: gc_unlocked_through, עד התקרה אם הכיתה נסגרה
  GC_SYNC.unlockedThrough = function () {
    const u = parseInt(data.getItem('gc_unlocked_through') || '1', 10) || 1;
    const cf = parseInt(data.getItem('gc_closed_from') || '0', 10) || 0;
    return cf ? Math.max(1, Math.min(u, cf - 1)) : u;
  };

  // ── ניהול כיתה ע"י מדריך/ה (assets/teacher-panel.js + teacher-dashboard.html) ──
  // הכול נכתב לגיליון (המחשבים בכיתה מתחלפים) - לא רק ל-data. עובר דרך postUnlock,
  // כך שפריסת Apps Script ישנה מחזירה server_outdated במקום ליצור שורת זבל.
  GC_SYNC.renameStudent = function (school, classId, code, name) {
    return postUnlock('rename_student', { school_id: school, class_id: classId, code: code, student_name: name });
  };
  // codes = קוד אחד או מערך (איחוד כמה תלמידים לאותו זוג). groupName ריק = פיצול/הסרה.
  GC_SYNC.setGroupName = function (school, classId, codes, groupName) {
    return postUnlock('set_group_name', { school_id: school, class_id: classId,
      codes: [].concat(codes), group_name: groupName || '' });
  };
  // שם תצוגה לכיתה (גיליון class_meta) - class_id עצמו לא משתנה
  GC_SYNC.setClassDisplayName = function (school, classId, displayName) {
    return postUnlock('class_meta', { school_id: school, class_id: classId, display_name: displayName || '' });
  };
  GC_SYNC.pullClassMeta = async function () {
    if (!(await GC_SYNC.getFeatures()).includes('accounts_v2')) return disabled;
    const c = cfg();
    if (!c.enabled || !c.url) return Promise.resolve({ ok: false, rows: [], skipped: true });
    return fetch(c.url + '?token=' + encodeURIComponent(c.token) + '&type=class_meta')
      .then((r) => r.json()).catch((err) => ({ ok: false, error: String(err), rows: [] }));
  };

  // ── פתיחת שיעור מהמחשב של התלמיד/ה בסיסמת מורה ─────────────────────────────
  // הסיסמה נבדקת בשרת (serverLogin, בלי לשמור session על מחשב התלמיד/ה): סיסמה אישית של
  // מדריך/ה של בית הספר, רכז/ת, או הסיסמה הכללית (role=general - עד שהיא מבוטלת בשלב ד במעבר).
  // הצלחה = gc_unlocked_through עד n מקומית + student_unlock בגיליון (נשמר גם אחרי התנתקות).


  // forClass = פתיחה לכל הכיתה של התלמיד/ה שמחובר/ת (class_unlock) - רק בסיסמה אישית של
  // מדריך/ה או רכז/ת. הסיסמה הכללית פותחת רק לתלמיד/ה הזה/ו.
  GC_SYNC.teacherUnlock = function (n, password, forClass) {
    const pw = String(password || '').trim();
    const id = window.GC_ID && GC_ID.getIdentity();
    if (!pw) return Promise.resolve({ ok: false, error: 'bad_password' });
    const check = serverLogin(pw,false);
    return check.then(function (resp) {
      if (!resp || !resp.ok) return resp || { ok: false };
      const t = resp.teacher;
      // מדריך/ה של בית ספר אחר - השרת היה דוחה את student_unlock ממילא
      if (t && t.role === 'teacher' && id && id.school &&
          !(t.classes || []).some(function (x) { return x.school === id.school; })) return { ok: false, error: 'bad_password' };
      const raise = function () {
        const cur = parseInt(data.getItem('gc_unlocked_through') || '1', 10) || 1;
        if (n > cur) data.setItem('gc_unlocked_through', n);
      };
      if (forClass && id && id.school && id.className && resp.token && t && t.role !== 'general') {
        return postUnlock('class_unlock', { school_id: id.school, class_id: id.className, unlocked_through: n }, resp.token)
          .then(function (r) {
            if (!r || !r.ok) return r || { ok: false };
            raise();
            data.setItem('gc_class_unlocked_through', Number(r.unlocked_through) || n);
            if (!r.closed_from) data.removeItem('gc_closed_from');
            else data.setItem('gc_closed_from', r.closed_from);
            return { ok: true, forClass: true };
          });
      }
      const cf = parseInt(data.getItem('gc_closed_from') || '0', 10) || 0;
      if (cf && n >= cf) return { ok: false, error: 'class_closed' };
      if (!id) { raise(); return {ok:true}; }
      return postUnlock('student_unlock',{school_id:id.school,class_id:id.className,code:id.code,unlocked_through:n},resp.token)
        .then(r=>{ if (r.ok && r.students_updated) { raise(); return {ok:true}; } return r.ok?{ok:false,error:'forbidden'}:r; });
    });
  };
  // onOk נקרא אחרי פתיחה מוצלחת.
  GC_SYNC.askTeacherUnlock = function (n, onOk) {
    if (document.getElementById('gc-tu-modal')) return;
    const id = window.GC_ID && GC_ID.getIdentity();
    const canClass = !!(id && id.school && id.className && cfg().enabled);
    passwordModal('🔑 פתיחת שיעור ' + n, 'המורה מקליד/ה סיסמה', (pw, all) => GC_SYNC.teacherUnlock(n, pw, canClass && all),
      canClass ? { checkbox: 'לכל הכיתה (' + (GC_ID.classDisplay ? GC_ID.classDisplay(id.school, id.className) : id.className) + ')' } : null)
      .then(function (ok) { if (ok && onOk) onOk(); });
  };

  // מחיקה מהגלריה - רכז/ת בלבד (השרת דורש teacher_token עם role=coordinator)
  GC_SYNC.deleteGalleryItem = function (id) {
    return postUnlock('gallery_delete', { id: id });
  };


  GC_SYNC.hydrated=GC_ID.getIdentity()?GC_SYNC.pullMine():Promise.resolve({skipped:true});
  // פאנל מדריך/ה צף: נטען בכל דף שיש בו את הקובץ הזה, רק אם מדריך/ה כבר נכנס/ה.
  // כך אפשר לפעול גם ממחשב של תלמיד/ה בלי להקליד סיסמה שוב.
  (function autoloadTeacherPanel() {
    if (window.GC_TPANEL || !ROOT || !GC_SYNC.teacherLoggedIn()) return;
    GC_SYNC.restoreTeacher().then(function (session) {
      if (!session || window.GC_TPANEL) return;
      const s = document.createElement('script');
      s.src = ROOT + 'assets/teacher-panel.js';
      document.head.appendChild(s);
    });
  })();

  // ── נעילת כניסה ישירה ל-URL של לומדה (lessons/ + elementary/lessons/) ─────────
  // שיעור N מוצג רק אם N <= gc_unlocked_through (מה שהמדריך/ה פתח/ה, אחרי pullMine אם יש
  // זהות). שיעור 1 תמיד פתוח; שיעור שכבר הושלם פתוח לחזרה; מצב מורה (index.html) לא ננעל.
  (function lessonGate() {
    const m = location.pathname.match(/\/lessons\/lesson-0*(\d+)\.html$/);
    if (!m) return;
    const n = parseInt(m[1], 10);
    if (n <= 1) return;
    if (GC_SYNC.teacherLoggedIn()) return;
    const allowed = function () {
      return n <= GC_SYNC.unlockedThrough() || data.getItem('lesson' + n + '_completed') === '1';
    };
    const c = cfg();
    const syncing = !!(window.GC_ID && GC_ID.getIdentity() && c.enabled && c.url);
    let hide = null;
    const home = (/\/elementary(-bilingual)?\//.test(location.pathname) ? '../../' : '../') + 'index.html#lessons-section';
    const lock = function () {
      document.body.innerHTML =
        '<div dir="rtl" style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;font-family:Heebo,sans-serif;background:#f0fdf4;">' +
        '<div style="background:white;border-radius:20px;padding:28px 24px;max-width:360px;text-align:center;box-shadow:0 4px 20px rgba(0,0,0,.1);">' +
        '<p style="font-size:2.5rem;margin:0 0 8px;">🔒</p>' +
        '<p style="font-weight:900;font-size:1.15rem;margin:0 0 6px;color:#166534;">השיעור הזה עוד לא נפתח.</p>' +
        '<p style="margin:0 0 18px;color:#4b5563;">המורה פותח אותו.</p>' +
        '<a href="' + home + '" style="display:inline-block;background:#16a34a;color:white;font-weight:900;padding:10px 20px;border-radius:999px;text-decoration:none;">לדף הבית ←</a>' +
        '<p style="margin:16px 0 0;"><button type="button" id="gc-tu-open" style="background:none;border:0;color:#6b7280;font-size:.85rem;text-decoration:underline;cursor:pointer;font-family:inherit;">🔑 מורה? פתיחה בסיסמה</button></p>' +
        '</div></div>';
      GC_ID.refreshAccount();
      if (hide) hide.remove();
      document.getElementById('gc-tu-open').onclick = function () {
        GC_SYNC.askTeacherUnlock(n, function () { location.reload(); });
      };
    };
    const lockNow = function () {
      window.GC_LESSON_LOCKED = true;
      if (document.body) lock(); else document.addEventListener('DOMContentLoaded', lock);
    };
    if (allowed()) {
      // פתוח לפי מה ששמור במחשב - אבל המדריך/ה אולי סגר/ה את השיעור לכיתה (class_lock) ומחשב
      // הזה עוד לא יודע. בודקים שוב אחרי pullMine.
      if (syncing) GC_SYNC.hydrated.then(function () { if (!allowed()) lockNow(); }, function () {});
      return;
    }
    window.GC_LESSON_LOCKED = true; // core.js לא יסמן completed בזמן ההמתנה
    hide = document.createElement('style');
    hide.textContent = 'body{visibility:hidden!important}';
    document.head.appendChild(hide);
    const decide = function () {
      if (allowed()) { window.GC_LESSON_LOCKED = false; hide.remove(); return; }
      lockNow();
    };
    // pullMine רץ כבר למעלה (הידרציה) - כאן מחכים לתוצאה שלו כדי לכלול פתיחה של המורה
    if (syncing) {
      GC_SYNC.hydrated.then(decide, decide);
    } else {
      decide();
    }
  })();

  // ── נעילת לומדה 5.5 (שיעור ביניים, Side Quest) – lessons/ וגם elementary/lessons/ ──
  // פתוחה אם המדריך/ה פתח/ה אותה לכיתה (gc_side_55), אם הכיתה כבר פתוחה עד שיעור 6 ומעלה,
  // או במצב מורה. אחרת - אותו מסך נעילה כמו בשאר הלומדות.
  (function sideLessonGate() {
    if (!/\/lessons\/lesson-05-5(-basic)?\.html$/.test(location.pathname)) return;
    if (GC_SYNC.teacherLoggedIn()) return;
    const allowed = function () {
      return data.getItem('gc_side_55') === '1' || GC_SYNC.unlockedThrough() >= 6;
    };
    if (allowed()) return;
    window.GC_LESSON_LOCKED = true;
    const hide = document.createElement('style');
    hide.textContent = 'body{visibility:hidden!important}';
    document.head.appendChild(hide);
    const lock = function () {
      document.body.innerHTML =
        '<div dir="rtl" style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;font-family:Heebo,sans-serif;background:#eef2ff;">' +
        '<div style="background:white;border-radius:20px;padding:28px 24px;max-width:360px;text-align:center;box-shadow:0 4px 20px rgba(0,0,0,.1);">' +
        '<p style="font-size:2.5rem;margin:0 0 8px;">⚡🔒</p>' +
        '<p style="font-weight:900;font-size:1.15rem;margin:0 0 6px;color:#3730a3;">שיעור 5.5 עוד לא נפתח.</p>' +
        '<p style="margin:0 0 18px;color:#4b5563;">המורה פותח אותו לכיתה.</p>' +
        '<a href="' + (/\/elementary\//.test(location.pathname) ? '../../' : '../') + 'index.html#lessons-section" style="display:inline-block;background:#4f46e5;color:white;font-weight:900;padding:10px 20px;border-radius:999px;text-decoration:none;">לדף הבית ←</a>' +
        '</div></div>';
      GC_ID.refreshAccount();
      hide.remove();
    };
    const decide = function () {
      if (allowed()) { window.GC_LESSON_LOCKED = false; hide.remove(); return; }
      if (document.body) lock(); else document.addEventListener('DOMContentLoaded', lock);
    };
    const c = cfg();
    if (window.GC_ID && GC_ID.getIdentity() && c.enabled && c.url) GC_SYNC.hydrated.then(decide, decide);
    else decide();
  })();
})();
