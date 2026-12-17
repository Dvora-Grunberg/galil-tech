// Shared by both tracks, including the lessons that implement their own goTo/quiz.
// The account's passport already travels in both directions through Sheets. Keep
// compact answer identifiers here, never page HTML or executable instructions.
(function () {
  'use strict';
  const route = location.pathname.match(/\/(elementary\/)?lessons\/lesson-0*(\d+)\.html$/);
  if (!route) return;
  const track = route[1] ? 'elementary' : 'middle', number = Number(route[2]);
  const key = track + ':' + number;
  const byId = id => document.getElementById(id);
  const all = (selector, node = document) => Array.from(node.querySelectorAll(selector));
  const own = (obj, name) => Object.prototype.hasOwnProperty.call(obj, name);
  const record = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  function account() {
    const id = window.GC_ID && GC_ID.getIdentity();
    return id ? JSON.stringify([id.school, id.className, id.code, id.track || 'middle']) : 'guest';
  }

  function start() {
    const panels = all('.step-panel[id^="step-"]').sort((a,b) => +a.id.slice(5) - +b.id.slice(5));
    const total = panels.length, dots = byId('dots');
    if (!dots || total < 2) return;
    const owner = account();
    let state, edited = false;
    const current = () => panels.findIndex(el => el.classList.contains('active')) + 1;
    const forward = panels.map((panel, i) => all('button[onclick]',panel).find(b => {
      const action = b.getAttribute('onclick').replace(/\s/g,'');
      return action.startsWith('goTo(' + (i + 2) + ')') || action === 'next()';
    }));
    function load() {
      const prior = record(GC.getLessonRecord(track, number));
      const done = GC.wasLessonDone(track, number);
      state = {
        done, reached: done ? total : Math.min(total-1, Math.max(1, Number(prior.reached) || 1)),
        choices: record(prior.choices), fields: record(prior.fields), matches: record(prior.matches),
        ready: record(prior.ready), awards: record(prior.awards)
      };
      if (Number.isInteger(prior.bonusSeed)) state.bonusSeed = prior.bonusSeed;
      GC.lessonInReview = done;
    }
    function persist() {
      if (GC.restoringLesson || account() !== owner) return;
      edited = true;
      if (byId('bonus-q-' + number)) state.bonusSeed = Number(localStorage.getItem('gc_qseed_' + number)) || 0;
      state.updated = Date.now();
      try {
        const passport = JSON.parse(localStorage.getItem('passport1') || '{}');
        passport.lessonProgress = record(passport.lessonProgress);
        passport.lessonProgress[key] = state;
        localStorage.setItem('passport1', JSON.stringify(passport));
        if (window.GC_SYNC) GC_SYNC.scheduleSync();
      } catch (error) {
        note.textContent = 'לא הצלחנו לשמור את ההתקדמות במכשיר הזה. פנו למורה לפני היציאה.';
      }
    }

    // Native buttons replace the differently implemented dot controls. Only visited
    // panels can be selected. Revealing "next" alone never marks a lesson complete.
    const nav = document.createElement('nav'), note = document.createElement('p');
    nav.className = 'gc-stages'; nav.setAttribute('aria-label','מעבר בין שלבי השיעור');
    note.className = 'gc-stages-note'; note.setAttribute('role','status');
    const buttons = panels.map((panel,i) => {
      const btn = document.createElement('button'), n = i + 1;
      const heading = panel.querySelector('h2,h3');
      btn.type = 'button'; btn.textContent = String(n);
      btn.title = 'שלב ' + n + (heading ? ' · ' + heading.textContent.trim().slice(0,65) : '');
      btn.setAttribute('aria-label',btn.title);
      btn.onclick = () => {
        if (account() === owner && n <= state.reached && n !== current()) window.goTo(n);
      };
      nav.appendChild(btn); return btn;
    });
    dots.hidden = true;
    dots.after(nav,note);
    function paint() {
      const active = current();
      GC._maxR = state.reached;
      buttons.forEach((btn,i) => {
        btn.disabled = i + 1 > state.reached;
        if (i + 1 === active) btn.setAttribute('aria-current','step'); else btn.removeAttribute('aria-current');
        if (forward[i] && (i + 1 < state.reached || state.ready[i+1])) forward[i].classList.remove('hidden');
      });
      note.textContent = state.done ? 'השיעור הושלם. אפשר לעבור לכל שלב בלחיצה על המספר שלו.'
        : state.reached > 1 ? 'אפשר לחזור לכל שלב שכבר פתחתם.' : '';
    }
    function visit() {
      if (account() !== owner) return;
      const n = current();
      if (n > state.reached) {
        state.reached = n;
        if (n === total) state.done = true;
        persist();
      }
      paint();
    }

    // Bind only known answer controls from the lesson itself. A stored identifier
    // can select one of these options, never a selector, a URL, or a submit action.
    const single = new Set(['ansQ','pickQ','pickSc','countAns','placeAns','placeBet',
      'cmpAns','symAns','detectAns','hallAns','ladderGuess','ratioAns']);
    const changeable = new Set(['pickStatus','chooseSystem','takeSide','rateStar','setRecommend','pickPath']);
    const actions = new Set(['openNeed','checkMission','checkTask','checkLoop','checkPlant',
      'checkMeasure','checkBuild','checkTest','revealSyn','showDay','revealCode','ladderNext']);
    const controls = new WeakMap();
    function signature(text) {
      let hash = 2166136261;
      for (const c of text.replace(/\s+/g,' ').trim()) hash = Math.imul(hash ^ c.charCodeAt(0),16777619);
      return (hash >>> 0).toString(36);
    }
    function choice(el) {
      if (controls.has(el)) return controls.get(el);
      const source = el.getAttribute('onclick') || '';
      const match = /^(\w+)\(([^;()]*)\)\s*;?\s*$/.exec(source);
      if (!match) return null;
      const fn = match[1], args = match[2].split(',').map(s => s.trim().replace(/['"]/g,''));
      const ladder = ['ladderGuess','ratioAns','ladderNext'].includes(fn);
      let group = fn;
      if (ladder) group += ':' + byId('ladder-q').dataset.rung;
      else if (single.has(fn)) group += ':' + (fn === 'ansQ' ? args[2] : args[0]);
      else if (actions.has(fn)) group += ':' + signature(source + (fn === 'openNeed' ? el.textContent : ''));
      else if (!changeable.has(fn)) return null;
      const token = signature(source + '|' + (fn === 'rateStar' || actions.has(fn) ? '' : el.textContent));
      const entry = {fn, group, token, ladder};
      if (!ladder) controls.set(el,entry);
      return entry;
    }
    function mark(el, item) {
      if (!single.has(item.fn)) return;
      el.classList.add('gc-picked');
      el.setAttribute('aria-label',el.textContent.trim() + ' · הבחירה שלכם');
    }
    function rememberChoice(e) {
      if (GC.restoringLesson || account() !== owner) return;
      const el = e.target.closest('[onclick]');
      if (!el || !el.closest('.step-panel')) return;
      const item = choice(el);
      if (!item || el.disabled) return;
      const {group,token,fn} = item;
      // Repeated keyboard activation of a previously answered question is ignored
      // just like a second pointer click. A deliberate change of preference is kept.
      if (single.has(fn) && own(state.choices,group)) {
        // Two code blanks in lesson 8 explicitly require a correct answer.
        // Keep the previous attempt on screen until a new choice is made.
        const question = el.closest('[data-retry]');
        if (!question) {
          if (el.closest('[data-done]') || el.classList.contains('locked')) {
            e.stopImmediatePropagation(); return;
          }
        } else for (const old of all('.gc-picked',question)) {
          old.classList.remove('gc-picked');
          old.removeAttribute('aria-label');
        }
      }
      if (fn === 'showDay') delete state.choices[group]; // both days matter, retain order
      state.choices[group] = token;
      mark(el,item);
      persist();
    }
    // The first elementary activity replaces the question in place at each rung.
    // Reconstruct its reached rung and keep a readable history of earlier guesses.
    function restoreLadder() {
      if (!byId('ladder-q')) return;
      const lines = [];
      for (let i=0; i<24; i++) {
        const rung = byId('ladder-q').dataset.rung;
        for (const type of ['ladder','ratio']) {
          const wrap = byId(type+'-opts');
          if (!wrap || (type === 'ratio' && byId('ratio-box').classList.contains('hidden'))) continue;
          const el = all('button[onclick]',wrap).find(b => {
            const c = choice(b);
            return c && state.choices[c.group] === c.token;
          });
          if (el) {
            el.click(); mark(el,choice(el));
            lines.push(byId(type+'-q').textContent + ' · ' + el.textContent);
          }
        }
        const next = byId('ladder-next'), c = choice(next);
        if (!c || state.choices[c.group] !== c.token || next.classList.contains('hidden')) break;
        next.click();
        if (byId('ladder-q').dataset.rung === rung) break;
      }
      if (lines.length) {
        const history = document.createElement('details'), title = document.createElement('summary');
        title.textContent = 'התשובות שלכם בסולם המספרים'; history.appendChild(title);
        for (const text of lines) {
          const p = document.createElement('p'); p.textContent = text; history.appendChild(p);
        }
        history.className = 'gc-ladder-history'; byId('ladder-box').after(history);
      }
    }
    function restoreChoices() {
      restoreLadder();
      const options = new Map();
      for (const el of all('.step-panel [onclick]')) {
        const c = choice(el);
        if (c && !c.ladder) options.set(c.group + '/' + c.token, el);
      }
      for (const [k,v] of Object.entries(state.choices)) {
        const el = options.get(k + '/' + v);
        if (el) {
          el.click(); mark(el,choice(el));
          // A question can have been revealed by a simulator or a save button
          // whose side effects must not be replayed just to display its answer.
          for (let parent=el.parentElement; parent && !parent.classList.contains('step-panel'); parent=parent.parentElement) {
            if (parent.classList.contains('reveal')) parent.classList.add('show');
          }
        }
      }
      if (byId('status') && !state.choices.pickStatus) {
        const previous = GC.getOpenAnswer('l04e_status');
        const btn = all('#status [data-val]').find(b => b.dataset.val === previous);
        if (btn) btn.click();
      }
    }

    // Free text bound to the passport remains canonical there, including edits
    // made on passport.html. Other lesson fields store only their value.
    const fields = new Map();
    for (const panel of panels) {
      all('input,textarea,select',panel).forEach((el,i) => {
        if (['password','hidden','file','button','submit'].includes(el.type)) return;
        fields.set(el,el.id || (panel.id + ':' + i));
      });
    }
    function saveField(e) {
      const el = e.target;
      if (GC.restoringLesson || !fields.has(el) || account() !== owner) return;
      if (!el.dataset.answerKey) {
        state.fields[fields.get(el)] = el.type === 'checkbox' ? el.checked : el.value;
      }
      persist();
    }
    function restoreFields() {
      for (const [el,id] of fields) {
        if (el.dataset.answerKey) {
          const text = GC.getOpenAnswer(el.dataset.answerKey);
          if (text !== '') el.value = text;
        } else if (own(state.fields,id)) {
          const value = state.fields[id];
          if (el.type === 'checkbox') {
            el.checked = value === true;
            if (el.checked) el.dispatchEvent(new Event('change'));
          } else if (typeof value === 'string') {
            el.value = value;
            if (el.type === 'range') el.dispatchEvent(new Event('input'));
            if (el.classList.contains('code-blank') && value.trim()) {
              el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
            }
          }
        }
      }
    }
    const zones = all('.step-panel [ondrop][data-correct],.step-panel .code-slot[data-answer],.step-panel .drop-zone[data-answer]');
    const matchKey = z => z.closest('.step-panel').id + ':' + (z.dataset.correct || z.dataset.answer);
    function restoreMatches() {
      for (const z of zones) {
        if (!state.matches[matchKey(z)] || z.dataset.filled) continue;
        if (z.restoreMatch) z.restoreMatch();
        else if (z.classList.contains('code-slot')) window.dropOnSlot(z,z.dataset.answer);
        else {
          const src = all('[draggable="true"][data-val]',z.closest('.step-panel')).find(el => el.dataset.val === z.dataset.correct);
          if (!src || !z.ondrop) continue;
          src.dispatchEvent(new Event('dragstart',{bubbles:true}));
          z.ondrop(new Event('drop'));
          GC._dragSrc = null;
        }
      }
    }

    // Use the existing lesson renderers so that the explanation, follow-up
    // questions and internal counters all agree. Never call a save/submit button.
    function restore() {
      load();
      GC.restoringLesson = true;
      const muted = [[GC,'addLeaves'],[window,'addLv'],[GC,'savePassport'],[GC,'mascotSay'],
        [window,'mascotSay'],[GC,'playSound'],[GC,'_showComboToast']];
      const original = muted.map(([obj,name]) => obj[name]), combo = GC._combo;
      try {
        muted.forEach(([obj,name]) => { obj[name] = () => {}; });
        if (byId('bonus-q-' + number) && state.bonusSeed != null &&
            Number(localStorage.getItem('gc_qseed_' + number)) !== state.bonusSeed) {
          GC.injectBonusQuestions(number,'bonus-q-' + number);
        }
        restoreFields();
        restoreMatches();
        restoreChoices();
      } finally {
        muted.forEach(([obj,name],i) => { obj[name] = original[i]; });
        GC._combo = combo;
        GC.restoringLesson = false;
        paint();
      }
    }
    restore();
    // Explicit saves may still edit a response. Award their leaves once, even
    // if an older lesson initializes its own in-memory saved flag on each load.
    const saves = new Set(all('.step-panel button[onclick]').map(el =>
      /^(save\w+|submit\w+|claimFinalBadge|closePassport|revealCode)\(/.exec(el.getAttribute('onclick'))?.[1]
    ).filter(Boolean));
    for (const method of saves) {
      const action = window[method];
      if (typeof action !== 'function') continue;
      window[method] = function(...args) {
        if (GC.restoringLesson) return action.apply(this,args);
        if (account() !== owner) return;
        const score = () => Number(localStorage.getItem('ls' + number) || 0);
        const before = score(), local = window.addLv, shared = GC.addLeaves;
        if (state.awards[method]) window.addLv = GC.addLeaves = () => {};
        try { return action.apply(this,args); }
        finally {
          window.addLv = local; GC.addLeaves = shared;
          if (score() > before) { state.awards[method] = true; persist(); }
        }
      };
    }
    document.addEventListener('click', rememberChoice, true);
    document.addEventListener('input', saveField);
    document.addEventListener('change', saveField);
    const steps = new MutationObserver(visit);
    panels.forEach(el => steps.observe(el,{attributes:true,attributeFilter:['class']}));
    const matches = new MutationObserver(entries => {
      for (const {target} of entries) {
        if (!target.dataset.filled || state.matches[matchKey(target)]) continue;
        state.matches[matchKey(target)] = true;
        persist();
      }
    });
    zones.forEach(el => matches.observe(el,{attributes:true,attributeFilter:['data-filled']}));
    const available = new MutationObserver(entries => {
      for (const {target} of entries) {
        const n = forward.indexOf(target) + 1;
        if (n && !target.classList.contains('hidden') && n >= state.reached && !state.ready[n]) {
          state.ready[n] = true;
          persist();
        }
      }
    });
    forward.forEach(b => { if (b) available.observe(b,{attributes:true,attributeFilter:['class']}); });
    // A direct lesson link can resolve the initial student row after DOM ready.
    // Do not replace something the student has already started editing.
    const before = GC.getLessonRecord(track,number)?.updated;
    if (window.GC_SYNC && GC_SYNC.initialPull) GC_SYNC.initialPull.then(() => {
      if (edited || owner !== account()) return;
      const remote = GC.getLessonRecord(track,number);
      if (before == null && (remote || GC.wasLessonDone(track,number) !== state.done)) restore();
      else if (remote && before && Number(remote.updated) > before) {
        // A newer copy won the merge. Rebuild once with the synchronized state.
        location.reload();
      }
      else for (const el of fields.keys()) {
        if (el.dataset.answerKey && !el.value) el.value = GC.getOpenAnswer(el.dataset.answerKey);
      }
    });
  }
  document.addEventListener('DOMContentLoaded',start,{once:true});
})();
