// assets/core.js — גדלים למחר | תשתית משותפת לכל הלומדות
// גרסה 1.0 | RTL | Vanilla JS | localStorage only
'use strict';

// ── NAMESPACE ──────────────────────────────────────────────────────────────
const GC = window.GC || {};
window.GC = GC;

// ── HARD CAP: אין אפשרות לצבור מעבר למקסימום הידוע של שיעור ─────────────────
// עוטף localStorage.setItem גלובלית (לא רק GC.addLeaves) - כי רוב הלומדות (02-17)
// עדיין כותבות ל-ls{N} דרך addLv המקומי שלהן, לא רק דרך GC.addLeaves. בלי זה, אפשר
// לחזור על אותו שיעור שוב ושוב ולצבור עלים ללא הגבלה. הבדיקה מול GC.LESSON_MAX
// נעשית בזמן קריאה (lazy) כדי לא תלוי בסדר טעינה מול assets/points.config.js.
(function () {
  const _origSetItem = localStorage.setItem.bind(localStorage);
  localStorage.setItem = function (key, value) {
    const m = /^ls(\d+)$/.exec(key);
    if (m && GC.LESSON_MAX && GC.LESSON_MAX[m[1]]) {
      const cap = GC.LESSON_MAX[m[1]];
      const num = parseInt(value, 10);
      if (!isNaN(num) && num > cap) value = String(cap);
    }
    return _origSetItem(key, value);
  };
})();

// ── STATE (set by initLesson) ──────────────────────────────────────────────
GC._steps   = 6;
GC._cur     = 1;
GC._maxR    = 1;   // maxReached
GC._lid     = null; // lessonId
GC._lv      = 0;
GC._mascMsg = {};
GC._cascades= {};
GC._mascTimer = null;

// ── DEFAULTS (overridden by points.config.js if loaded) ───────────────────
if (!GC.LEVELS) GC.LEVELS = [
  [0,'🌱 זרע'],[150,'🌿 שתיל'],[400,'🌳 צמח צעיר'],[700,'🌻 פורח'],[1050,'🏆 חקלאי העתיד'],
];
if (!GC.POINTS) GC.POINTS = { quiz_correct:5 };

// ── MSK (Minimum Sensational Kit) ─────────────────────────────────────────
GC._msk = null;
GC._loadMSK = function() {
  if (GC._msk) return GC._msk;
  try { GC._msk = JSON.parse(localStorage.getItem('gc_msk') || '{"K":0,"S":0,"M":0,"streak":0,"combo":0,"lastLesson":0}'); }
  catch(e) { GC._msk = {K:0,S:0,M:0,streak:0,combo:0,lastLesson:0}; }
  return GC._msk;
};
GC._saveMSK = function() {
  localStorage.setItem('gc_msk', JSON.stringify(GC._msk));
};
GC.trackMSK = function(axis) {
  const m = GC._loadMSK();
  if (axis === 'K' || axis === 'S' || axis === 'M') m[axis] = (m[axis]||0) + 1;
  GC._saveMSK();
};
GC.getMSK = function() { return GC._loadMSK(); };

// ── INIT ───────────────────────────────────────────────────────────────────
GC.initLesson = function(opts) {
  const o = opts || {};
  GC._steps   = o.steps    || 6;
  GC._lid     = o.lessonId || null;
  GC._mascMsg = o.mascotMessages || {};
  GC._cascades= o.cascades || {};
  GC._lv      = GC._lid ? parseInt(localStorage.getItem('ls' + GC._lid) || '0') : 0;

  // Build step dots
  const dotsEl = document.getElementById('dots');
  if (dotsEl) {
    dotsEl.innerHTML = '';
    for (let i = 1; i <= GC._steps; i++) {
      const d = document.createElement('div');
      d.className = 'step-dot' + (i === 1 ? ' current' : '');
      d.title = 'שלב ' + i;
      d.onclick = () => { if (i <= GC._maxR) GC.goTo(i); };
      dotsEl.appendChild(d);
    }
  }

  // Initial display
  GC._syncLeafDisplay();
  GC._updateHeader();
  if (GC._mascMsg[1]) GC.mascotSay(GC._mascMsg[1], '🌱');
};

// ── NAVIGATION ─────────────────────────────────────────────────────────────
GC.goTo = function(n) {
  if (n < 1 || n > GC._steps) return;
  const prev = document.getElementById('step-' + GC._cur);
  if (prev) prev.classList.remove('active');
  GC._cur = n;
  if (GC._cur > GC._maxR) GC._maxR = GC._cur;
  const next = document.getElementById('step-' + GC._cur);
  if (next) next.classList.add('active');
  GC._renderDots();
  GC._updateHeader();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  const msg = GC._mascMsg[n];
  if (msg) GC.mascotSay(msg, '🌱');
};

GC._updateHeader = function() {
  const pl = document.getElementById('plabel');
  if (pl) pl.textContent = 'שלב ' + GC._cur + ' מתוך ' + GC._steps;
  const pb = document.getElementById('pbar');
  if (pb) pb.style.width = Math.round((GC._cur / GC._steps) * 100) + '%';
};

GC._renderDots = function() {
  document.querySelectorAll('.step-dot').forEach((d, i) => {
    d.className = 'step-dot' +
      (i + 1 < GC._cur  ? ' done'    : '') +
      (i + 1 === GC._cur ? ' current' : '');
  });
};

// ── LEAVES ─────────────────────────────────────────────────────────────────
// Match the storage cap before updating any counter or animation. The base
// lesson goal used for retries can be lower because of original bonus points.
GC.limitLeafAward = function(requested, current, lesson) {
  const limit = GC.LESSON_MAX?.[lesson] ?? Infinity;
  return current >= 0 ? Math.max(0, Math.min(requested, limit - current)) : 0;
};
GC.addLeaves = function(n, axis) {
  axis = axis || 'K';
  n = GC.limitLeafAward(n, GC._lv, GC._lid);
  GC.trackMSK(axis);
  if (!n) return 0;
  GC._lv += n;
  if (GC._lid) localStorage.setItem('ls' + GC._lid, GC._lv);
  GC._syncLeafDisplay();
  GC._leafBurst(n);
  return n;
};

// Backward compat — called from inline onclick in lesson HTML
function addLv(n) { GC.addLeaves(n, 'K'); }

GC._syncLeafDisplay = function() {
  const lc  = document.getElementById('lc');
  const flv = document.getElementById('final-lv');
  if (lc)  lc.textContent  = GC._lv;
  if (flv) flv.textContent = GC._lv;
};

GC.getLeavesEarned = function() {
  let total = 0;
  for (let i = 1; i <= 17; i++) total += parseInt(localStorage.getItem('ls' + i) || '0');
  return total;
};

GC.getLeavesBalance = function() {
  return Math.max(0, GC.getLeavesEarned() - parseInt(localStorage.getItem('leaves_spent') || '0'));
};

GC._leafBurst = function(n) {
  const count = Math.min(n, 8);
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.className = 'leaf-burst';
    el.textContent = '🌿';
    el.style.left = (20 + Math.random() * 60) + 'vw';
    el.style.top  = (15 + Math.random() * 50) + 'vh';
    el.style.setProperty('--tx', (Math.random() * 120 - 60) + 'px');
    el.style.setProperty('--ty', (-80 - Math.random() * 80) + 'px');
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }
};

GC.showTotals = function() {
  const earned = GC.getLeavesEarned();
  const lvl = GC.LEVELS.filter(l => earned >= l[0]).pop();
  const elT = document.getElementById('total-leaves-display');
  const elL = document.getElementById('total-level');
  if (elT) elT.textContent = earned;
  if (elL) elL.textContent = lvl[1] + ' (' + earned + ' עלים)';
};

// ── QUIZ ───────────────────────────────────────────────────────────────────
// Called from inline onclick: ansQ(this, true/false, 'qid')
function ansQ(el, correct, qid) {
  const container = document.getElementById(qid);
  if (!container || container.dataset.done) return;
  container.dataset.done = '1';
  container.querySelectorAll('.quiz-opt').forEach(o => o.style.pointerEvents = 'none');
  el.classList.add(correct ? 'correct' : 'wrong');
  if (!correct) {
    const c = container.querySelector('[data-correct="true"]');
    if (c) c.classList.add('correct');
  }
  const fb = document.getElementById('fb-' + qid);
  if (fb) {
    fb.className = 'mt-3 rounded-xl p-4 text-sm ' +
      (correct ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800');
    fb.textContent = correct ? '✅ מצוין! +5 עלים 🌿' : '❌ לא בדיוק – תשובה נכונה מסומנת בירוק';
    fb.classList.remove('hidden');
  }
  // Use the lesson's own counter (notably for bonus questions in 6 and 7).
  if (correct && !GC.restoringLesson) addLv(GC.POINTS.quiz_correct || 5);
  // Run lesson-registered cascade
  const casc = GC._cascades[qid];
  if (casc) casc(correct);
}

GC.registerCascades = function(cascadesObj) {
  GC._cascades = Object.assign(GC._cascades, cascadesObj);
};

// ── MASCOT ─────────────────────────────────────────────────────────────────
GC.mascotSay = function(msg, emoji) {
  const m = document.getElementById('mascot');
  const b = document.getElementById('mascot-bubble');
  if (!m || !b) return;
  if (emoji) m.textContent = emoji;
  b.textContent = msg;
  b.classList.remove('hidden');
  m.classList.add('mascot-bounce');
  clearTimeout(GC._mascTimer);
  GC._mascTimer = setTimeout(() => {
    b.classList.add('hidden');
    m.classList.remove('mascot-bounce');
  }, 5000);
};

// ── TUTORIAL ───────────────────────────────────────────────────────────────
// מנוע spotlight גנרי מבוסס-מסקוט, לשימוש חוזר בכל פיצ'ר חדש (לא רק שיעור 1).
// לא בונה UI חדש - משתמש ב-#mascot/#mascot-bubble הקיימים, רק מגדיל את הבועה
// ומאפשר בה קליק (pointer-events:auto) בזמן הטutorial. חסימת המסך נעשית ע"י 4
// מלבנים כהים סביב האלמנט המודגש (לא מסכה/clip-path) - כך שהחור עצמו הוא "אין
// שם שום אלמנט", והקליק על האלמנט המודגש עצמו מגיע אליו ישירות בלי יירוט
// (חשוב לצעד wait:'click' על כפתור עם onclick קיים - לא שוברים אותו).
GC.Tutorial = (function () {
  let steps = [], idx = 0, tutId = null, dom = null, resizeHandler = null;
  let curTarget = null, curClickHandler = null;
  let mascotPrevZ = '';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;' }[c]));
  }

  function buildOverlay() {
    if (dom) return;
    const mk = () => {
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;background:rgba(0,0,0,.62);z-index:9990;pointer-events:auto;';
      document.body.appendChild(d);
      return d;
    };
    dom = { top: mk(), bottom: mk(), left: mk(), right: mk() };
    dom.ring = document.createElement('div');
    dom.ring.style.cssText = 'position:fixed;z-index:9991;border:3px solid #a3e635;border-radius:14px;box-shadow:0 0 0 4px rgba(163,230,53,.35);pointer-events:none;display:none;';
    document.body.appendChild(dom.ring);
    dom.skip = document.createElement('button');
    dom.skip.type = 'button';
    dom.skip.textContent = 'דלג ✕';
    dom.skip.style.cssText = 'position:fixed;top:14px;left:14px;z-index:9995;background:white;color:#166534;font-family:Heebo,sans-serif;font-weight:800;font-size:.8rem;padding:8px 16px;border:none;border-radius:20px;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25);';
    dom.skip.onclick = function () { GC.Tutorial.skip(); };
    document.body.appendChild(dom.skip);

    // המסקוט חייב לצייר מעל המלבנים הכהים (שהם z-index:9990) כדי שהבועה תיראה ותהיה לחיצה
    const wrap = document.getElementById('mascot-wrap');
    if (wrap) { mascotPrevZ = wrap.style.zIndex || ''; wrap.style.zIndex = '9996'; }
  }

  function placeHole(rect) {
    const vw = window.innerWidth, vh = window.innerHeight;
    if (!rect) {
      Object.assign(dom.top.style,    { top:'0px', left:'0px', width:vw+'px', height:vh+'px' });
      Object.assign(dom.bottom.style, { width:'0px', height:'0px' });
      Object.assign(dom.left.style,   { width:'0px', height:'0px' });
      Object.assign(dom.right.style,  { width:'0px', height:'0px' });
      dom.ring.style.display = 'none';
      return;
    }
    const pad = 8;
    const t = Math.max(rect.top - pad, 0), b = Math.min(rect.bottom + pad, vh);
    const l = Math.max(rect.left - pad, 0), r = Math.min(rect.right + pad, vw);
    Object.assign(dom.top.style,    { top:'0px', left:'0px', width:vw+'px', height:t+'px' });
    Object.assign(dom.bottom.style, { top:b+'px', left:'0px', width:vw+'px', height:Math.max(vh-b,0)+'px' });
    Object.assign(dom.left.style,   { top:t+'px', left:'0px', width:l+'px', height:(b-t)+'px' });
    Object.assign(dom.right.style,  { top:t+'px', left:r+'px', width:Math.max(vw-r,0)+'px', height:(b-t)+'px' });
    Object.assign(dom.ring.style,   { top:t+'px', left:l+'px', width:(r-l)+'px', height:(b-t)+'px', display:'block' });
  }

  function clearTargetListener() {
    if (curTarget && curClickHandler) curTarget.removeEventListener('click', curClickHandler);
    curTarget = null; curClickHandler = null;
  }

  function renderStep() {
    const step = steps[idx];
    if (!step) { finish(); return; }
    clearTargetListener();
    const target = step.target ? document.querySelector(step.target) : null;
    if (target && target.scrollIntoView) target.scrollIntoView({ block: 'center', behavior: 'auto' });
    placeHole(target ? target.getBoundingClientRect() : null);

    const m = document.getElementById('mascot');
    const b = document.getElementById('mascot-bubble');
    if (m && step.emoji) m.textContent = step.emoji;
    if (b) {
      clearTimeout(GC._mascTimer); // לא לתת ל-mascotSay הרגיל לסגור את הבועה מתחת לרגלינו
      b.style.pointerEvents = 'auto';
      b.style.maxWidth = '260px';
      b.classList.remove('hidden');
      if (m) m.classList.add('mascot-bounce');
      // wait:'click' עם target - חייבים גם כפתור מילוט ("הבנתי, אמשיך לבד"), כדי שתלמיד/ה
      // שלא מוצא/ת את האלמנט (או במורה - שרק סוקר/ת ולא באמת רוצה ללחוץ) לא ייתקע/תיתקע.
      // הכפתור לא מחליף את הקליק על היעד - שניהם מקדמים לצעד הבא, כל אחד בדרכו.
      const isClickWait = step.wait === 'click' && !!target;
      const btnLabel = isClickWait ? 'הבנתי, אמשיך לבד ←' : 'הבנתי ←';
      const btnStyle = isClickWait
        ? 'margin-top:10px;background:transparent;color:#166534;border:1px solid #166534;padding:6px 12px;border-radius:12px;font-weight:800;cursor:pointer;font-size:.72rem;'
        : 'margin-top:10px;background:#166534;color:white;border:none;padding:8px 16px;border-radius:12px;font-weight:800;cursor:pointer;font-size:.85rem;';
      b.innerHTML = '<div>' + esc(step.text) + '</div>' +
        '<button id="gc-tut-next" style="' + btnStyle + '">' + btnLabel + '</button>';
      document.getElementById('gc-tut-next').onclick = function () { next(); };
      if (isClickWait) {
        curClickHandler = function () { next(); };
        curTarget = target;
        target.addEventListener('click', curClickHandler);
      }
    }
  }

  function next() { idx++; renderStep(); }

  function teardown() {
    clearTargetListener();
    if (resizeHandler) {
      window.removeEventListener('resize', resizeHandler);
      window.removeEventListener('scroll', resizeHandler);
      resizeHandler = null;
    }
    if (dom) {
      [dom.top, dom.bottom, dom.left, dom.right, dom.ring, dom.skip].forEach(el => el && el.remove());
      dom = null;
    }
    const wrap = document.getElementById('mascot-wrap');
    if (wrap) wrap.style.zIndex = mascotPrevZ;
    const b = document.getElementById('mascot-bubble');
    if (b) { b.style.pointerEvents = ''; b.style.maxWidth = ''; b.classList.add('hidden'); }
    const m = document.getElementById('mascot');
    if (m) m.classList.remove('mascot-bounce');
  }

  function finish() {
    if (tutId) localStorage.setItem('gc_tutorial_' + tutId, '1');
    teardown();
  }

  return {
    start: function (id, stepList) {
      if (GC.lessonInReview || !id || !stepList || !stepList.length) return;
      if (localStorage.getItem('gc_tutorial_' + id) === '1') return;
      tutId = id; steps = stepList; idx = 0;
      buildOverlay();
      resizeHandler = function () {
        const step = steps[idx];
        const target = step && step.target ? document.querySelector(step.target) : null;
        placeHole(target ? target.getBoundingClientRect() : null);
      };
      window.addEventListener('resize', resizeHandler);
      window.addEventListener('scroll', resizeHandler, { passive: true });
      renderStep();
    },
    skip: function () { finish(); },
    done: function () { finish(); },
  };
})();

// ── REVEAL ─────────────────────────────────────────────────────────────────
GC.reveal = function(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('show');
};

// ── DRAG-DROP TOUCH UTILS ──────────────────────────────────────────────────
// Attach touch events to all .drag-item elements in the page
// Each lesson registers its own dropFn(e, zone) and dropZone selector
GC.initTouch = function(dragSelector, dropZoneSelector, dropFn) {
  document.addEventListener('dragstart', e => {
    if (e.target.matches(dragSelector)) GC._dragSrc = e.target;
  });

  document.querySelectorAll(dragSelector).forEach(el => {
    el.addEventListener('touchstart', e => {
      GC._touchSrc = e.currentTarget;
      e.currentTarget.style.opacity = '0.6';
    }, { passive: true });

    el.addEventListener('touchmove', e => {
      e.preventDefault();
      const t = e.touches[0];
      document.querySelectorAll(dropZoneSelector).forEach(z => z.classList.remove('drag-over'));
      const found = document.elementFromPoint(t.clientX, t.clientY);
      if (found) {
        const z = found.closest(dropZoneSelector);
        if (z) z.classList.add('drag-over');
      }
    }, { passive: false });

    el.addEventListener('touchend', e => {
      if (GC._touchSrc) GC._touchSrc.style.opacity = '';
      const t = e.changedTouches[0];
      const found = document.elementFromPoint(t.clientX, t.clientY);
      const zone = found ? found.closest(dropZoneSelector) : null;
      if (zone && dropFn) dropFn({ preventDefault: () => {} }, zone);
      document.querySelectorAll(dropZoneSelector).forEach(z => z.classList.remove('drag-over'));
      GC._touchSrc = null;
    });
  });
};

GC._dragSrc  = null;
GC._touchSrc = null;

// Generic drop helper — handles drag-over cleanup + correct/wrong visual
GC.handleDrop = function(e, zone, correctVal, onCorrect, onWrong) {
  e.preventDefault();
  zone.classList.remove('drag-over');
  if (zone.dataset.filled) return false;
  const src = GC._dragSrc || GC._touchSrc;
  if (!src) return false;
  const val = src.dataset.val;
  const ok = (val === correctVal) || (typeof correctVal === 'function' && correctVal(val, zone));
  if (ok) {
    zone.dataset.filled = '1';
    zone.classList.add('correct-drop');
    if (onCorrect) onCorrect(src, zone, val);
    src.classList.add('used');
  } else {
    zone.classList.add('wrong-drop');
    setTimeout(() => zone.classList.remove('wrong-drop'), 400);
    if (onWrong) onWrong(src, zone, val);
  }
  GC._dragSrc = null;
  GC._touchSrc = null;
  return ok;
};

// ── PASSPORT ───────────────────────────────────────────────────────────────
GC.savePassport = function(key, data) {
  try {
    const p = JSON.parse(localStorage.getItem('passport1') || '{}');
    p[key] = data;
    localStorage.setItem('passport1', JSON.stringify(p));
  } catch(e) {}
  if (window.GC_SYNC) GC_SYNC.scheduleSync();
};

GC.getPassport = function(key) {
  try {
    const p = JSON.parse(localStorage.getItem('passport1') || '{}');
    return key !== undefined ? p[key] : p;
  } catch(e) { return key !== undefined ? null : {}; }
};

// ── OPEN ANSWERS ───────────────────────────────────────────────────────────
// שמירה גנרית לשדות טקסט חופשי (בלי כפתור "שמור" ייעודי) — כתובים ל-passport1
// גם תחת answers[key] (עם timestamp, לתצוגת מורה) וגם כשדה שטוח passport1[key],
// כדי שקוד קיים שכבר קורא p.name/p.why/וכו' ימשיך לעבוד בלי שינוי.
GC.saveOpenAnswer = function(key, text) {
  try {
    const p = JSON.parse(localStorage.getItem('passport1') || '{}');
    if (!p.answers) p.answers = {};
    p.answers[key] = { text: text, ts: Date.now() };
    p[key] = text;
    localStorage.setItem('passport1', JSON.stringify(p));
  } catch(e) {}
  if (window.GC_SYNC) GC_SYNC.scheduleSync();
};

GC.getOpenAnswer = function(key) {
  const p = GC.getPassport();
  if (!p) return '';
  if (p.answers && p.answers[key] && p.answers[key].text) return p.answers[key].text;
  return p[key] || '';
};

// Write the draft synchronously. Only the network transfer is debounced, so changing
// page or signing out immediately cannot discard the last edit or fire a stale timer.
GC.bindOpenAnswers = function() {
  document.querySelectorAll('[data-answer-key]').forEach(function(el) {
    const key = el.dataset.answerKey;
    const existing = GC.getOpenAnswer(key);
    if (existing && !el.value) el.value = existing;
    if (el.dataset.answerBound) return;
    el.dataset.answerBound = '1';
    const student = () => {
      const id = window.GC_ID && GC_ID.getIdentity();
      return id && JSON.stringify([id.school,id.className,id.code,id.track || 'middle']);
    };
    const owner = student();
    const save = () => {
      if (owner !== student()) return;
      const text = el.value.trim();
      if (text !== GC.getOpenAnswer(key)) GC.saveOpenAnswer(key, text);
    };
    el.addEventListener('input', save);
    el.addEventListener('change', save);
  });
};

// The home page needs these targets without running the points configuration's
// storage cleanup. Elementary lesson totals differ from the original track.
GC.LESSON_GOALS = {
  elementary: { 1: 50, 2: 45, 3: 45, 4: 45 },
  // Lessons 5–7 include two questions per visit, not the entire bonus bank.
  middle: {
    1: 50, 2: 65, 3: 65, 4: 75, 5: 136, 6: 120, 7: 142,
    8: 85, 9: 65, 10: 50, 11: 55, 12: 55, 13: 65,
    14: 75, 15: 55, 16: 55, 17: 55,
  }
};
// Completion and an unresolved mistake determine access. A leaf target only
// controls the offer of points, never whether a student can practise.
GC.scoredQuestion = group => /^(ansQ|pickQ|pickSc):/.test(group) && !/^ansQ:q-code[12]$/.test(group);
GC.retryGroups = function(row) {
  if (row?.done !== true) return [];
  return Object.keys(row.retry || {}).filter(group =>
    row.retry[group] === 'missed' && row.choices?.[group] &&
    (GC.scoredQuestion(group) || /^(ladderGuess|ratioAns|countAns|placeAns|placeBet|cmpAns|symAns|detectAns|hallAns):/.test(group)));
};
// One-time compatibility for the home page. Up to 8b20242e, the passport
// saved the selected option for these activities but did not flag mistakes.
// Frozen identifiers are the choice() signatures of the old incorrect options
// (onclick + '|' + textContent). No question text or student data is stored.
// The lesson rechecks each selection against its current content on opening.
// New records use the live lesson's keys and never need this table updated.
function legacyPracticeMiss(track,n,row) {
  if (row?.done !== true || row.practiceIndexed || !row.choices) return false;
  const previous = {
    'elementary:1': {
      'countAns:cnt1': ['1ov8gmu','fntql3'],
      'countAns:cnt2': ['1jff86v','pxjp6m'],
      'ladderGuess:0': ['1n932zy','1r54oh0'],
      'ladderGuess:1': ['1xb3gz5','o3678h'],
      'ladderGuess:2': ['18sap3m','1afg0pk'],
      'ladderGuess:3': ['1apn2c1','1pz8qkq'],
      'ladderGuess:4': ['16fgmgz','mkithp'],
      'ladderGuess:5': ['1tdkv0g','1ywhafp'],
      'ladderGuess:6': ['1nt78nk','yexf5'],
      'placeAns:pl1': ['1rqmcck','pfcjgz'],
      'placeAns:pl2': ['1k9hrwe','7k5dy9'],
      'placeAns:pl3': ['j3wfdm'],
      'ratioAns:1': ['swxabk','znhbxn'],
      'ratioAns:2': ['5j1sjz','7us7yo'],
      'ratioAns:3': ['dfbpfo','t6ww0j'],
      'ratioAns:4': ['79tqr1','t6ww0j'],
      'ratioAns:5': ['1baezk5','izts0'],
      'ratioAns:6': ['s0g402','swxabk'],
    },
    'middle:1': {
      'cmpAns:0': ['9sh5zx'],
      'cmpAns:1': ['1058hil'],
      'cmpAns:2': ['5ri8j7'],
      'cmpAns:3': ['682r03'],
      'cmpAns:4': ['jb0khl'],
      'cmpAns:5': ['o5wb21'],
      'placeBet:b1': ['12ahu3s','1js2rjj'],
      'placeBet:b2': ['cothr0','svqwyk'],
    },
    'middle:3': {
      'symAns:0': ['1fqe7kz','1sscgcl','xluhbn'],
      'symAns:1': ['17xddb4','r0m0pa'],
      'symAns:2': ['11vr1j3','1jwlfr9'],
    },
    'middle:9': {
      'detectAns:0': ['1h4ihbl','1ng271r','t7y529'],
      'detectAns:1': ['1v2fk5u','lymzwm','qnyane'],
      'detectAns:2': ['1ntxivf','1ujxgcx','w9nbj3'],
    },
    'middle:12': {
      'hallAns:0': ['11mm5io'],
      'hallAns:1': ['1xoo7fo'],
      'hallAns:2': ['12vjcu6'],
      'hallAns:3': ['16unxva'],
    },
  }[track + ':' + n];
  return previous && Object.keys(previous).some(group =>
    !row.retry?.[group] && previous[group].includes(row.choices[group]));
}
GC.retryLabel = function(track, n, row = GC.getLessonRecord(track,n)) {
  const missed = GC.retryGroups(row);
  if (!missed.length) return legacyPracticeMiss(track,n,row) ? 'לתקן תשובות' : '';
  const score = Number(localStorage.getItem('ls' + n) || 0);
  const earns = score >= 0 && score < GC.LESSON_GOALS[track]?.[n] && missed.some(GC.scoredQuestion);
  return earns ? 'לשפר' : 'לתקן תשובות';
};

// Keys follow the actual lesson URL. Some elementary accounts still carry a
// legacy "middle" track on the server. Class-wide access is not completion.
GC.getLessonRecord = function(track, n) {
  const history = GC.getPassport('lessonProgress');
  return history && history[track + ':' + n];
};
GC.wasLessonDone = function(track, n) {
  const row = GC.getLessonRecord(track, n);
  if (row) return row.done === true;
  if (GC.getLessonRecord(track === 'elementary' ? 'middle' : 'elementary', n)) return false;
  // Pre-upgrade sessions only had a local completion flag. On a new computer
  // keep the same limited fallback the home page used for legacy accounts.
  return localStorage.getItem('lesson' + n + '_completed') === '1' ||
    (Number(localStorage.getItem('gc_unlocked_through')) > n && Number(localStorage.getItem('ls' + n)) > 0);
};

// Append to array in passport (for measurement history)
GC.pushPassport = function(key, entry) {
  try {
    const p = JSON.parse(localStorage.getItem('passport1') || '{}');
    if (!Array.isArray(p[key])) p[key] = [];
    p[key].push(entry);
    localStorage.setItem('passport1', JSON.stringify(p));
  } catch(e) {}
  if (window.GC_SYNC) GC_SYNC.scheduleSync();
};

// ── STUDENT NAME ───────────────────────────────────────────────────────────
GC.getStudentName = function() {
  return localStorage.getItem('studentName') || GC.getPassport('name') || 'תלמיד';
};

// ── SHOW / HIDE BUTTON ─────────────────────────────────────────────────────
GC.showBtn = function(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
};
GC.hideBtn = function(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
};

// ────────────────────────────────────────────────────────────────────────────
// ██████████████████████████  P H A S E  2  ████████████████████████████████
// ────────────────────────────────────────────────────────────────────────────

// ── P2.2 · COMBO MULTIPLIER ────────────────────────────────────────────────
GC._combo = 0;
GC._comboMult = function() {
  if (GC._combo >= 5) return 2;
  if (GC._combo >= 3) return 1.5;
  return 1;
};
GC._showComboToast = function(combo, mult) {
  const msgs = { 3:'🔥 Combo ×3! +50%', 4:'🔥🔥 Combo ×4! +50%', 5:'🚀 Combo ×5! DOUBLE!' };
  const colors = { 3:'#f59e0b', 4:'#ef4444', 5:'#7c3aed' };
  const t = document.createElement('div');
  t.style.cssText = `position:fixed;top:80px;left:50%;transform:translateX(-50%);background:${colors[combo]||'#ef4444'};color:white;font-family:Heebo,sans-serif;font-weight:900;font-size:1.1rem;padding:12px 28px;border-radius:24px;z-index:9999;animation:gc-fadeUp .3s ease;box-shadow:0 4px 24px rgba(0,0,0,.25);pointer-events:none;`;
  t.textContent = msgs[combo] || `🔥 Combo ×${combo}! DOUBLE!`;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1800);
  GC.playSound('combo');
};

// Override ansQ to apply combo logic
const _ansQBase = ansQ;
ansQ = function(el, correct, qid) {
  // Reopening a recorded choice needs only the UI and follow-up questions.
  if (GC.restoringLesson) return _ansQBase(el, correct, qid);
  // Update combo counter BEFORE base call (which calls addLeaves)
  if (correct) {
    GC._combo++;
    const mult = GC._comboMult();
    // Override points temporarily
    const base = GC.POINTS.quiz_correct || 5;
    const bonus = Math.round(base * mult) - base;
    // Call base — it adds `base` points
    _ansQBase(el, correct, qid);
    // Add bonus on top if combo > 1
    if (bonus > 0) addLv(bonus);
    if (GC._combo >= 3) GC._showComboToast(GC._combo, mult);
  } else {
    GC._combo = 0;
    _ansQBase(el, correct, qid);
  }
  GC._checkAchievements();
};

// ── P2.6 · SOUND (Web Audio API, default OFF) ─────────────────────────────
GC._soundCtx = null;
GC.soundOn = JSON.parse(localStorage.getItem('gc_sound') || 'false');

GC._getAudioCtx = function() {
  if (!GC._soundCtx) {
    try { GC._soundCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e) {}
  }
  return GC._soundCtx;
};

GC.playSound = function(type) {
  if (!GC.soundOn) return;
  const ctx = GC._getAudioCtx();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain); gain.connect(ctx.destination);
  const now = ctx.currentTime;
  if (type === 'leaf') {
    osc.frequency.setValueAtTime(523, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.15);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.start(now); osc.stop(now + 0.25);
  } else if (type === 'combo') {
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.setValueAtTime(660, now + 0.08);
    osc.frequency.setValueAtTime(880, now + 0.16);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.start(now); osc.stop(now + 0.35);
  } else if (type === 'achievement') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(523, now);
    osc.frequency.setValueAtTime(659, now + 0.1);
    osc.frequency.setValueAtTime(784, now + 0.2);
    osc.frequency.setValueAtTime(1047, now + 0.3);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.start(now); osc.stop(now + 0.55);
  }
};

GC.toggleSound = function() {
  GC.soundOn = !GC.soundOn;
  localStorage.setItem('gc_sound', GC.soundOn);
  const btn = document.getElementById('gc-sound-btn');
  if (btn) btn.textContent = GC.soundOn ? '🔊' : '🔇';
  if (GC.soundOn) GC.playSound('leaf');
};

GC._initSoundBtn = function() {
  const btn = document.createElement('button');
  btn.id = 'gc-sound-btn';
  btn.textContent = GC.soundOn ? '🔊' : '🔇';
  btn.title = 'הפעל/כבה סאונד';
  btn.style.cssText = 'position:fixed;top:68px;left:12px;z-index:60;background:white;border:2px solid #d1fae5;border-radius:50%;width:36px;height:36px;font-size:1rem;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.1);';
  btn.onclick = GC.toggleSound;
  document.body.appendChild(btn);
};

// ── P2.5 · ACHIEVEMENTS ────────────────────────────────────────────────────
GC._achievementDefs = {
  'first_correct':  { title:'⭐ תשובה ראשונה נכונה!',      desc:'המסע מתחיל', key:'first_correct' },
  'combo_3':        { title:'🔥 Combo ×3!',                desc:'3 ברצף',      key:'combo_3' },
  'level_2':        { title:'🌿 עלית לרמה: שתיל!',         desc:'150+ עלים',   key:'level_2' },
  'level_3':        { title:'🌳 צמח צעיר!',                desc:'400+ עלים',   key:'level_3' },
  'level_4':        { title:'🌻 פורח!',                    desc:'700+ עלים',   key:'level_4' },
  'level_5':        { title:'🏆 חקלאי העתיד!',             desc:'1050+ עלים',  key:'level_5' },
  'all_steps':      { title:'📌 סיימת את כל השלבים!',      desc:'שיעור מלא',   key:'all_steps' },
};

GC._earnedAchievements = function() {
  return JSON.parse(localStorage.getItem('gc_achievements') || '{}');
};

GC._grantAchievement = function(key) {
  const all = GC._earnedAchievements();
  if (all[key]) return;
  all[key] = Date.now();
  localStorage.setItem('gc_achievements', JSON.stringify(all));
  const def = GC._achievementDefs[key];
  if (!def) return;
  GC._showAchievementToast(def);
  GC.playSound('achievement');
};

GC._showAchievementToast = function(def) {
  const t = document.createElement('div');
  t.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%) translateY(-80px);background:linear-gradient(135deg,#166534,#15803d);color:white;font-family:Heebo,sans-serif;padding:14px 24px;border-radius:20px;z-index:9999;box-shadow:0 8px 32px rgba(0,0,0,.25);text-align:center;min-width:200px;transition:transform .4s cubic-bezier(.34,1.56,.64,1);pointer-events:none;';
  t.innerHTML = `<div style="font-weight:900;font-size:1rem;">${def.title}</div><div style="font-size:.8rem;opacity:.8;margin-top:2px;">${def.desc}</div>`;
  document.body.appendChild(t);
  requestAnimationFrame(() => { t.style.transform = 'translateX(-50%) translateY(0)'; });
  setTimeout(() => {
    t.style.transform = 'translateX(-50%) translateY(-80px)';
    setTimeout(() => t.remove(), 400);
  }, 2800);
};

GC._checkAchievements = function() {
  if (GC.restoringLesson) return;
  const earned = GC.getLeavesEarned();
  const lvlIdx = GC.LEVELS.map(l=>l[0]).filter(t=>earned>=t).length - 1;
  const levelKeys = ['','','level_2','level_3','level_4','level_5'];
  if (levelKeys[lvlIdx]) GC._grantAchievement(levelKeys[lvlIdx]);
  if (GC._combo === 1) GC._grantAchievement('first_correct');
  if (GC._combo >= 3) GC._grantAchievement('combo_3');
  GC._checkStreak();
};

// ── P2.5 · STREAK ─────────────────────────────────────────────────────────
// Counts consecutive lessons (1→N) where ls{N} > 0
GC.getStreak = function() {
  let streak = 0;
  for (let i = 1; i <= 17; i++) {
    if (parseInt(localStorage.getItem('ls' + i) || '0') > 0) streak++;
    else break; // consecutive from the start
  }
  return streak;
};

// Existing scores on page load are the baseline, not a new three-lesson milestone.
GC._lastStreakBonus = Math.floor(GC.getStreak() / 3);
GC._checkStreak = function() {
  const streak = GC.getStreak();
  // Bonus every 3 consecutive lessons
  const bonus = Math.floor(streak / 3);
  if (!GC.restoringLesson && bonus > GC._lastStreakBonus) {
    GC._lastStreakBonus = bonus;
    if (streak % 3 === 0) {
      const cur = parseInt(localStorage.getItem('ls' + GC._lid) || '0');
      const gained = GC.limitLeafAward(10,cur,GC._lid);
      if (!gained || !GC._lid) return;
      GC._showAchievementToast({
        title: `🔁 ${streak} שיעורים ברצף!`,
        desc: gained === 1 ? 'עלה בונוס אחד' : '+' + gained + ' עלים בונוס'
      });
      // Add bonus directly (not via addLeaves to avoid recursion)
      GC._lv = cur + gained;
      localStorage.setItem('ls' + GC._lid, GC._lv);
      GC._syncLeafDisplay();
      GC.playSound('achievement');
    }
  }
};

// ── P2.1 · PLANT TWIN ──────────────────────────────────────────────────────
GC._plantEmojis = ['🌱','🌿','🌳','🌻','🌾'];
GC._plantTwinEl = null;
GC._lastInteraction = Date.now();
GC._inactivityTimer = null;

GC._initPlantTwin = function() {
  const p = GC.getPassport();
  const earned = GC.getLeavesEarned();
  const lvlIdx = Math.min(GC.LEVELS.map(l=>l[0]).filter(t=>earned>=t).length - 1, 4);
  const emoji = GC._plantEmojis[lvlIdx];
  const name = p.plantName || p.name || 'השתיל שלי';

  const wrap = document.createElement('div');
  wrap.id = 'gc-plant-twin';
  wrap.style.cssText = 'position:fixed;bottom:72px;left:8px;z-index:41;';
  wrap.innerHTML = `
    <div id="gc-pt-avatar" style="width:48px;height:48px;border-radius:50%;background:white;border:2.5px solid #d1fae5;display:flex;align-items:center;justify-content:center;font-size:1.6rem;cursor:pointer;box-shadow:0 2px 12px rgba(0,0,0,.1);transition:all .3s;user-select:none;" title="${name}">
      ${emoji}
    </div>
    <div id="gc-pt-tip" style="display:none;position:absolute;bottom:54px;left:0;background:white;border:2px solid #d1fae5;border-radius:14px;padding:10px 14px;min-width:150px;box-shadow:0 4px 20px rgba(0,0,0,.12);font-family:Heebo,sans-serif;">
      <div style="font-weight:900;font-size:.85rem;color:#166534;">${emoji} ${name}</div>
      <div id="gc-pt-earned" style="font-size:.75rem;color:#6b7280;margin-top:4px;">0 עלים 🌿</div>
      <div id="gc-pt-level" style="font-size:.75rem;color:#16a34a;"></div>
    </div>
    <div id="gc-pt-attention" style="display:none;position:absolute;bottom:54px;left:0;background:#fef3c7;border:2px solid #fbbf24;border-radius:12px;padding:8px 12px;min-width:140px;font-family:Heebo,sans-serif;font-size:.75rem;font-weight:700;color:#92400e;">
      💧 הצמח שלך צמא! בוא נמשיך...
    </div>
  `;
  document.body.appendChild(wrap);
  GC._plantTwinEl = wrap;

  const avatar = document.getElementById('gc-pt-avatar');
  const tip = document.getElementById('gc-pt-tip');
  avatar.addEventListener('click', () => {
    const att = document.getElementById('gc-pt-attention');
    if (att) att.style.display = 'none';
    tip.style.display = tip.style.display === 'none' ? 'block' : 'none';
    if (tip.style.display === 'block') GC._updatePlantTwinTip();
  });

  GC._updatePlantTwinTip();
  GC._startInactivityTimer();
};

GC._updatePlantTwinTip = function() {
  const earned = GC.getLeavesEarned();
  const lvlIdx = Math.min(GC.LEVELS.map(l=>l[0]).filter(t=>earned>=t).length - 1, 4);
  const emoji = GC._plantEmojis[lvlIdx];
  const level = GC.LEVELS[lvlIdx];
  const nxt = GC.LEVELS[lvlIdx + 1];

  const av = document.getElementById('gc-pt-avatar');
  if (av) av.textContent = emoji;
  const e = document.getElementById('gc-pt-earned');
  if (e) e.textContent = earned + ' עלים 🌿' + (nxt ? ` · עוד ${nxt[0]-earned} לרמה הבאה` : '');
  const l = document.getElementById('gc-pt-level');
  if (l) l.textContent = level[1];
};

GC._pulsePlantTwin = function() {
  const av = document.getElementById('gc-pt-avatar');
  if (!av) return;
  av.style.transform = 'scale(1.3)';
  av.style.borderColor = '#16a34a';
  setTimeout(() => { av.style.transform = 'scale(1)'; av.style.borderColor = '#d1fae5'; }, 400);
  GC._updatePlantTwinTip();
  GC._lastInteraction = Date.now();
};

GC._startInactivityTimer = function() {
  clearInterval(GC._inactivityTimer);
  GC._inactivityTimer = setInterval(() => {
    if (Date.now() - GC._lastInteraction > 180000) { // 3 minutes
      const att = document.getElementById('gc-pt-attention');
      const tip = document.getElementById('gc-pt-tip');
      if (att && tip && tip.style.display === 'none') {
        att.style.display = 'block';
        setTimeout(() => { if (att) att.style.display = 'none'; }, 5000);
      }
    }
  }, 30000);
};

// ── P2.3 · SIDE QUEST FRAMEWORK ───────────────────────────────────────────
GC._sideQuests = {};

GC.registerSideQuest = function(config) {
  // config: {id, title, description, reward, lessonId}
  GC._sideQuests[config.id] = config;
  const done = GC.getPassport('sideQuests') || {};
  if (!done[config.id]) GC._showSideQuestBanner(config);
};

GC._showSideQuestBanner = function(config) {
  const banner = document.createElement('div');
  banner.id = 'gc-sq-' + config.id;
  banner.style.cssText = 'position:fixed;bottom:130px;left:12px;z-index:42;background:white;border:2px solid #fbbf24;border-radius:14px;padding:10px 14px;max-width:200px;font-family:Heebo,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.12);cursor:pointer;';
  banner.innerHTML = `<div style="font-weight:900;font-size:.8rem;color:#92400e;">⚡ Side Quest</div><div style="font-size:.8rem;color:#374151;margin-top:2px;">${config.title}</div><div style="font-size:.7rem;color:#6b7280;margin-top:2px;">+${config.reward} עלים</div>`;
  banner.onclick = () => banner.remove();
  document.body.appendChild(banner);
  setTimeout(() => { if (banner.parentNode) banner.remove(); }, 8000);
};

GC.completeSideQuest = function(id) {
  const done = GC.getPassport('sideQuests') || {};
  if (done[id]) return;
  done[id] = Date.now();
  GC.savePassport('sideQuests', done);
  const config = GC._sideQuests[id];
  if (!config) return;
  GC.addLeaves(config.reward || 15, 'M');
  GC._showAchievementToast({ title:'⚡ Side Quest הושלם!', desc: config.title });
};

// ── HOOK: pulse PlantTwin & play sound on every addLeaves call ─────────────
const _addLeavesBase = GC.addLeaves.bind(GC);
GC.addLeaves = function(n, axis) {
  if (_addLeavesBase(n, axis)) {
    GC.playSound('leaf');
    GC._pulsePlantTwin();
  }
  GC._checkAchievements();
  GC._lastInteraction = Date.now();
  if (window.GC_SYNC) GC_SYNC.scheduleSync();
};

// ── AUTO-INIT P2 on DOMContentLoaded ──────────────────────────────────────
// Called automatically after initLesson; we hook into initLesson
const _initLessonBase = GC.initLesson.bind(GC);
GC.initLesson = function(opts) {
  _initLessonBase(opts);
  // P2 auto-inits (deferred so lesson HTML is fully ready)
  setTimeout(() => {
    GC._initPlantTwin();
    GC._initSoundBtn();
    // Auto-register side quest if questions.js is loaded
    if (typeof GC._autoRegisterSideQuest === 'function') GC._autoRegisterSideQuest(GC._lid);
  }, 100);
};

// ── P3.3 · ACCESSIBILITY — keyboard navigation for quiz options ────────────
// Called once per lesson page load; makes all .quiz-opt keyboard-accessible
GC._initA11y = function() {
  // Set up keyboard handling on existing quiz options
  document.querySelectorAll('.quiz-opt').forEach(el => {
    if (!el.getAttribute('tabindex')) el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'button');
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.click();
      }
    });
  });
  // Watch for new quiz opts added dynamically (e.g., bonus questions)
  const obs = new MutationObserver(muts => {
    muts.forEach(m => m.addedNodes.forEach(node => {
      if (node.nodeType !== 1) return;
      const opts = node.classList && node.classList.contains('quiz-opt') ? [node] : node.querySelectorAll ? node.querySelectorAll('.quiz-opt') : [];
      opts.forEach(el => {
        el.setAttribute('tabindex', '0');
        el.setAttribute('role', 'button');
        el.addEventListener('keydown', e => { if(e.key==='Enter'||e.key===' '){e.preventDefault();el.click();} });
      });
    }));
  });
  obs.observe(document.body, { childList: true, subtree: true });
  // Sound btn accessibility
  const sndBtn = document.getElementById('gc-sound-btn');
  if (sndBtn) { sndBtn.setAttribute('aria-label', 'הפעל/כבה סאונד'); sndBtn.setAttribute('role', 'button'); }
  // Plant twin accessibility
  const ptAvatar = document.getElementById('gc-pt-avatar');
  if (ptAvatar) ptAvatar.setAttribute('aria-label', 'צמח האווטאר שלי — לחץ לפרטים');
};

// Hook a11y init into initLesson
const _initLessonForA11y = GC.initLesson.bind(GC);
GC.initLesson = function(opts) {
  _initLessonForA11y(opts);
  setTimeout(() => GC._initA11y(), 200);
};

// ── GLOBAL WRAPPERS (backward compat for inline onclick handlers) ──────────
// These allow lesson HTML to keep: onclick="goTo(2)", onclick="mascotSay(...)", etc.
function goTo(n)               { GC.goTo(n); }
function mascotSay(msg, emoji) { GC.mascotSay(msg, emoji); }
// addLv and ansQ are already defined as globals above

// ── LESSON COMPLETION TRACKING (index.html sequential unlock, requested by user) ──
// רוב הלומדות (02-17) לא משתמשות ב-GC.goTo/GC._cur בפועל (יש להן goTo() מקומי משלהן,
// שדורס את זה של core.js) - לכן א"א להסתמך על state פנימי של core.js לדעת מתי לומדה
// "הסתיימה". הפתרון הגנרי שעובד לכל 17 הקבצים בלי לגעת בהם: כולם חולקים את אותה
// קונבנציית HTML (<div class="step-panel" id="step-N">, מחלקת .active על השלב הנוכחי,
// ראה build-lesson skill) - אז צופים ב-DOM עצמו, לא בקוד JS של כל שיעור.
(function () {
  const m = location.pathname.match(/lesson-0*(\d+)\.html/);
  if (!m) return;
  const lessonNum = parseInt(m[1], 10);

  function lastStepPanel() {
    let max = 0, maxEl = null;
    document.querySelectorAll('.step-panel[id^="step-"]').forEach((el) => {
      const n = parseInt(el.id.slice(5), 10);
      if (!isNaN(n) && n > max) { max = n; maxEl = el; }
    });
    return maxEl;
  }
  function showSessionEndBanner() {
    if (document.getElementById('gc-session-end-banner')) return;
    if (!(window.GC_ID && GC_ID.getIdentity && GC_ID.getIdentity())) return;
    const earned = parseInt(localStorage.getItem('ls' + lessonNum) || '0', 10);
    const isElementary = location.pathname.indexOf('/elementary/') !== -1;
    const max = GC.LESSON_GOALS[isElementary ? 'elementary' : 'middle'][lessonNum];
    const mastered = max && earned >= max;
    const b = document.createElement('div');
    b.id = 'gc-session-end-banner';
    b.style.cssText = 'position:fixed;bottom:10px;right:10px;z-index:9998;background:linear-gradient(135deg,#166534,#15803d);color:white;font-family:Heebo,sans-serif;font-size:.78rem;padding:10px 14px;border-radius:16px;box-shadow:0 4px 20px rgba(0,0,0,.2);direction:rtl;max-width:220px;line-height:1.5;';
    // השיעור הבא כבר נפתח (ראה check למטה). מקסימום העלים = גיימיפיקציה בלבד, לא חסם.
    // elementary/lessons/ יושב שתי רמות מתחת לשורש (lessons/ - רמה אחת). שיעורי היסודי
    // הבאים עוד לא נבנו - לכן שם לא מכריזים "שיעור N+1 נפתח".
    const homeLink = '<a href="' + (isElementary ? '../../' : '../') + 'index.html#lessons-section" style="color:#d9f99d;font-weight:900;">לדף השיעורים ←</a>';
    const nextLine = (lessonNum < 17 && !isElementary)
      ? '🔓 שיעור ' + (lessonNum + 1) + ' נפתח! ' + homeLink
      : homeLink;
    const head = mastered
      ? '🏆 <b>כל הכבוד, עשיתם את המקסימום!</b>'
      : '🏁 <b>סיימתם את השיעור!</b><br>צברתם ' + earned + (max ? '/' + max : '') + ' עלים.';
    b.innerHTML = '<span id="gc-se-close" style="float:left;cursor:pointer;opacity:.7;padding-inline-start:6px;">✕</span>' +
      head + '<br>' + nextLine +
      '<br><span id="gc-se-btn" style="text-decoration:underline;cursor:pointer;opacity:.85;">🔄 לפנות את המחשב לתלמיד/ה הבא/ה</span>';
    document.body.appendChild(b);
    document.getElementById('gc-se-btn').onclick = function () {
      if (window.GC_ID && typeof GC_ID.logout === 'function') GC_ID.logout();
    };
    document.getElementById('gc-se-close').onclick = function () { b.remove(); };
  }
  function check() {
    const el = lastStepPanel();
    if (el && el.classList.contains('active')) {
      const already = localStorage.getItem('lesson' + lessonNum + '_completed') === '1';
      localStorage.setItem('lesson' + lessonNum + '_completed', '1');
      // פותח את השיעור הבא מיד, באותו סשן (בלי התנתקות), ומסנכרן לגיליון
      if (window.GC_ID && typeof GC_ID.syncUnlockedThrough === 'function') {
        GC_ID.syncUnlockedThrough();
        if (!already && window.GC_SYNC && typeof GC_SYNC.scheduleSync === 'function') GC_SYNC.scheduleSync();
      }
      if (!already && !GC.lessonInReview) showSessionEndBanner();
    }
  }
  function start() {
    check(); // כבר על השלב האחרון בטעינה (למשל חוזרים אחרי שסיימו)
    const obs = new MutationObserver(check);
    document.querySelectorAll('.step-panel').forEach((el) => {
      obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

// Compose the student home from the existing page. Keep the native account
// controls, staff action, lesson links and score updates owned by their sources.
document.addEventListener('DOMContentLoaded', function studentHome() {
  const grid = document.getElementById('student-lessons-grid');
  if (!grid) return;
  const nav = document.querySelector('nav');
  const links = nav.querySelector('.student-only');
  const hero = document.querySelector('.hero');
  const intro = hero.querySelector('.student-only');
  const staff = links.querySelector('button');
  const next = document.getElementById('hero-next-cta');
  const leaves = document.getElementById('hero-lv');
  const level = document.getElementById('hero-lvl');
  const note = document.getElementById('lessons-progress-note');

  // Move the existing button so the staff sign-in path remains unchanged.
  staff.type = 'button';
  staff.className = 'student-only home-staff';
  staff.textContent = 'כניסה לצוות ההוראה';
  document.querySelector('footer').append(staff);
  staff.addEventListener('click', () => {
    if (!document.body.classList.contains('mode-teacher')) return;
    const title = hero.querySelector('.teacher-only h1');
    title.tabIndex = -1;
    title.focus({preventScroll:true});
    window.scrollTo(0,0);
  });

  nav.classList.add('home-nav');
  nav.classList.remove('shadow-2xl');
  nav.setAttribute('aria-label','ניווט ראשי');
  const brand = nav.querySelector('a[href="index.html"]');
  brand.classList.add('home-brand');
  brand.setAttribute('aria-label','גדלים למחר - עמוד הבית');
  brand.querySelector('.float')?.classList.remove('float');
  links.className = 'student-only home-links';
  links.innerHTML = `
    <a href="#lessons-section">שיעורים</a>
    <a href="passport.html">דרכון השתיל שלי</a>
    <a href="#sims-section">סימולטורים</a>`;
  document.querySelectorAll('#tools-section a[href="shop.html"], #tools-section a[href="wall.html"]').forEach(a=>a.remove());
  const gallery = document.querySelector('#tools-section a[href="gallery.html"] h3');
  if (gallery) gallery.textContent = 'גלריית הפרויקטים';

  hero.classList.remove('min-h-screen');
  hero.querySelector('.absolute')?.classList.add('teacher-only');
  intro.parentElement.classList.add('home-intro');
  intro.classList.remove('fi');
  // Only static markup is parsed. Reuse the original nodes for dynamic data.
  intro.innerHTML = `
      <h1>חקלאי <span>העתיד</span></h1>
      <p>אנחנו מגדלים יזמים, מדענים וחקלאים מהגליל המערבי לעולם</p>
      <div class="home-actions">
        <span data-next></span>
        <a href="passport.html">
          <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
            <path d="M20 21H6a2 2 0 0 1 0-4h14V3H6a2 2 0 0 0-2 2v14m15-2v4"/>
            <path d="M12 14c1-4-1-6-4-6q0 4 4 4m0-2q0-4 5-4-1 4-5 4"/>
          </svg>
          עדכון דרכון השתיל שלי
        </a>
      </div>`;
  next.className = '';
  intro.querySelector('[data-next]').replaceWith(next);

  const section = document.getElementById('lessons-section');
  section.querySelector('.student-only > p:not([id])')?.remove();
  section.insertAdjacentHTML('beforebegin', `
    <div class="student-only home-summary">
      <section class="home-progress" aria-label="ההתקדמות שלי">
        <a class="home-leaves" href="leaves.html">
          <svg aria-hidden="true" viewBox="0 0 40 40" width="38" height="38" fill="none">
            <path d="M7 30C-1 7 22 13 34 3c2 21-8 33-24 28Z" fill="#9cda55"/>
            <path d="M34 3C33 23 25 34 10 31Z" fill="#40a767"/>
            <path d="M5 36Q14 23 26 15m-9 7-1-5m-3 9 8-1" stroke="#176343" stroke-width="2.5" stroke-linecap="round"/>
          </svg>
          <div><div class="home-leaf-count">העלים שלי <div data-count></div></div><div data-level></div></div>
          <span class="home-arrow" aria-hidden="true">←</span>
        </a>
        <div class="home-completion">
          <label for="home-meter" id="home-count">ההתקדמות שלי</label>
          <progress id="home-meter" value="0" max="17"></progress>
        </div>
      </section>
      <section class="home-activities" aria-labelledby="activities-title">
        <h2 id="activities-title">אתגרים ופעילויות משותפות</h2>
        <div class="home-activity-links">
          <a href="cross-school.html">
            <span class="activity-icon" aria-hidden="true">
              <svg viewBox="0 0 32 32"><path d="M5 28h22m-15 0v-9m0 2C6 21 3 18 3 13c5 0 9 2 9 8Zm0-3c0-6 3-9 9-9 0 5-3 9-9 9Zm15 10V4h-5m5 6h-2m2 6h-3m3 6h-2"/></svg>
            </span>
            <span><strong>אתגר בין בתי ספר</strong>מי גידל את השתיל הגבוה ביותר?</span>
            <span class="home-arrow" aria-hidden="true">←</span>
          </a>
          <a href="gallery.html">
            <span class="activity-icon" aria-hidden="true">
              <svg viewBox="0 0 32 32"><rect x="4" y="5" width="24" height="22" rx="4"/><circle cx="12" cy="12" r="2.5"/><path d="m5 24 7-6 4 3 6-7 6 7"/></svg>
            </span>
            <span><strong>גלריית הפרויקטים</strong>פרויקטי הגמר של כל בתי הספר</span>
            <span class="home-arrow" aria-hidden="true">←</span>
          </a>
        </div>
      </section>
    </div>`);
  const summary = section.previousElementSibling;
  leaves.className = level.className = '';
  summary.querySelector('[data-count]').replaceWith(leaves);
  summary.querySelector('[data-level]').replaceWith(level);

  // Refresh after the lesson list is rebuilt, including after cloud sync or
  // returning via browser history. An unlocked class lesson is not completion.
  const meter = document.getElementById('home-meter');
  function updateProgress() {
    const total = grid.childElementCount;
    if (!total || typeof lessonDone !== 'function') return;
    let done = 0;
    for (let n=1; n<=total; n++) if (lessonDone(n)) done++;
    meter.max = total;
    meter.value = done;
    document.getElementById('home-count').textContent = 'הושלמו '+done+' מתוך '+total+' שיעורים';
    if (next.getAttribute('href') === '#lessons-section') {
      note.textContent = done === total ? 'כל הכבוד! השלמתם את כל השיעורים' : 'כל הכבוד! השיעור הבא ייפתח בהמשך';
      next.textContent = 'חזרה לרשימת השיעורים';
    } else {
      next.textContent = next.textContent.replace(/^🚀 /u,'');
      note.textContent = done ? 'בחרו שיעור פתוח או חזרו לשיעור שהשלמתם' : 'לחצו על שיעור 1 כדי להתחיל';
    }
    renderHeroLeaves();
  }
  new MutationObserver(updateProgress).observe(grid,{childList:true});
  updateProgress();
}, {once:true});
