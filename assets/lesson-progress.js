// Shared by both tracks, including the lessons that implement their own goTo/quiz.
// The account's passport already travels in both directions through Sheets. Keep
// compact answer identifiers here, never page HTML or executable instructions.
(function () {
  'use strict';
  const route = location.pathname.match(/\/(elementary\/)?lessons\/lesson-0*(\d+|5-5(?:-basic)?)\.html$/);
  if (!route) return;
  const track = route[1] ? 'elementary' : 'middle';
  // The extended 5.5 activity uses electrons. The basic version earns ls55.
  const extended = track === 'middle' && route[2] === '5-5';
  const number = extended ? 5.5 : route[2].includes('-') ? 55 : Number(route[2]);
  GC.managesProgress = true;
  const owner = GC_ID.epoch(), student = !!GC_ID.getIdentity();
  function available() {
    return owner === GC_ID.epoch() && GC_ID.current() && (!student || GC_ID.getIdentity()) &&
      !window.GC_LESSON_LOCKED && !GC_ID.staleLesson();
  }
  const key = track + ':' + number;
  const byId = id => document.getElementById(id);
  const all = (selector, node = document) => Array.from(node.querySelectorAll(selector));
  const own = (obj, name) => Object.prototype.hasOwnProperty.call(obj, name);
  const record = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const requested = new URLSearchParams(location.search).get('retry') === '1';
  if (requested) document.documentElement.classList.add('gc-retry-loading');

  // A cycle moves every answer out of its original slot, including the right one.
  // If the same shuffle comes up twice in a row, use its inverse.
  function shuffleAnswers(question) {
    const original = question.answers, order = original.slice();
    for (let i = order.length - 1; i > 0; --i) {
      const j = Math.floor(Math.random() * i);
      [order[i],order[j]] = [order[j],order[i]];
    }
    if (question.lastOrder && order.every((a,i) => a === question.lastOrder[i])) {
      question.lastOrder = original.map(answer => original[order.indexOf(answer)]);
    } else question.lastOrder = order;
    return question.lastOrder;
  }

  // Keep the annotated lesson intact behind an opaque, modal view. Construct
  // fresh buttons from plain text; never copy the marked nodes or their handlers.
  function retryView(pending, answer) {
    const dialog = document.createElement('dialog');
    dialog.className = 'gc-retry';
    dialog.setAttribute('aria-labelledby','gc-retry-title');
    const part = (tag, cls, text = '') => {
      const el = document.createElement(tag);
      el.className = cls; el.textContent = text; dialog.appendChild(el);
      return el;
    };
    const counter = part('p','gc-retry-counter');
    const title = part('h2','gc-retry-title'); title.id = 'gc-retry-title'; title.tabIndex = -1;
    const context = part('div','gc-retry-context');
    const options = part('div','gc-retry-options');
    const status = part('p','gc-retry-status'); status.setAttribute('role','status');
    const next = part('button','gc-retry-next');
    const close = part('button','gc-retry-exit','חזרה לשיעור');
    const home = part('a','gc-retry-exit','לרשימת השיעורים');
    home.href = (track === 'elementary' ? '../../' : '../') + 'index.html#lessons-section';
    close.onclick = () => { if (dialog.close) dialog.close(); else dialog.remove(); };
    dialog.onclose = () => dialog.remove();
    document.body.appendChild(dialog);
    let queue, index, gained = 0, solved = 0;
    function begin() {
      queue = pending(); index = 0;
      show();
    }
    function show() {
      const q = queue[index];
      counter.textContent = 'ניסיון חוזר · שיעור ' + (number === 55 ? '5.5' : number);
      context.replaceChildren(); options.replaceChildren(); status.textContent = '';
      next.hidden = true;
      if (q) {
        counter.textContent += ' · שאלה ' + (index+1) + ' מתוך ' + queue.length;
        title.textContent = q.prompt;
        context.textContent = q.context || '';
        const chart = q.grid.closest('.step-panel')?.querySelector('svg[data-retry-figure]');
        if (chart) {
          const copy = chart.cloneNode(true);
          // Keep the reference to the chart's own arrowhead unique.
          for (const marker of all('marker[id]', copy)) {
            for (const line of all('[marker-end]',copy)) {
              if (line.getAttribute('marker-end') === 'url(#' + marker.id + ')')
                line.setAttribute('marker-end','url(#retry-' + marker.id + ')');
            }
            marker.id = 'retry-' + marker.id;
          }
          context.appendChild(copy);
        }
        let answered = false;
        for (const item of shuffleAnswers(q)) {
          const btn = document.createElement('button');
          btn.type = 'button'; btn.textContent = item.label;
          btn.onclick = () => {
            if (answered) return;
            answered = true;
            for (const b of options.children) b.disabled = true;
            const result = answer(q,item);
            if (result.error) { status.textContent = result.error; return; }
            btn.classList.add(item.correct ? 'is-right' : 'is-wrong');
            if (item.correct) {
              solved++; gained += result.points;
              status.textContent = result.points === 1 ? 'נכון! נוסף עלה אחד 🌿' :
                result.points ? 'נכון! נוספו ' + result.points + ' עלים 🌿' : 'נכון! התשובה תוקנה ✓';
            } else status.textContent = 'עדיין לא. אפשר לנסות שוב בסוף הסבב.';
            next.hidden = false;
            next.textContent = index + 1 < queue.length ? 'לשאלה הבאה' : 'לסיכום';
            next.onclick = () => { index++; show(); };
            next.focus();
          };
          options.appendChild(btn);
        }
      } else {
        const more = pending().length;
        title.textContent = more ? 'סיימתם את הסבב' : 'סיימתם את הניסיון החוזר!';
        status.textContent = solved
          ? (solved === 1 ? 'תיקנתם תשובה אחת' : 'תיקנתם ' + solved + ' תשובות') +
            (gained === 0 ? ' ✓' : gained === 1 ? ' וקיבלתם עלה אחד 🌿' : ' וצברתם ' + gained + ' עלים 🌿')
          : 'אפשר לנסות שוב או לחזור לשיעור ולקרוא את ההסברים.';
        if (more) {
          next.textContent = 'לנסות שוב'; next.onclick = begin; next.hidden = false;
        }
      }
      dialog.scrollTop = 0; title.focus();
    }
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open','');
    begin();
  }

  function start() {
    const panels = all('.step-panel[id^="step-"]').sort((a,b) => +a.id.slice(5) - +b.id.slice(5));
    const total = panels.length, dots = byId('dots');
    if (!dots || total < 2) {
      document.documentElement.classList.remove('gc-retry-loading');
      return;
    }
    let state, needsIndex = false;
    const resume = extended ? null : GC_ID.getResume(number);
    const go = n => (window.goTo || GC.goTo)(n);
    const current = () => panels.findIndex(el => el.classList.contains('active')) + 1;
    const forward = panels.map((panel, i) => all('button[onclick]',panel).find(b => {
      const action = b.getAttribute('onclick').replace(/\s/g,'');
      return action.startsWith('goTo(' + (i + 2) + ')') || action === 'next()';
    }));
    function load() {
      const prior = record(GC.getLessonRecord(track, number));
      const done = GC.wasLessonDone(track, number);
      state = {
        done, reached: done ? total : Math.min(total-1, Math.max(1, Number(prior.reached) || 1, Number(resume?.step) || 1)),
        updated: prior.updated, retry: record(prior.retry), practiceIndexed: true,
        choices: record(prior.choices), fields: record(prior.fields), matches: record(prior.matches),
        ready: record(prior.ready), awards: record(prior.awards)
      };
      if (extended) state.position = prior.position;
      if (prior.retrySize) state.retrySize = record(prior.retrySize);
      if (prior.firstOption) state.firstOption = record(prior.firstOption);
      if (prior.corrections) state.corrections = record(prior.corrections);
      if (Number.isInteger(prior.bonusSeed)) state.bonusSeed = prior.bonusSeed;
      GC.lessonInReview = done;
    }
    function persist() {
      if (GC.restoringLesson || !available()) return;
      if (byId('bonus-q-' + number)) state.bonusSeed = Number(GC_STORE.getItem('gc_qseed_' + number)) || 0;
      state.updated = Date.now();
      try {
        const passport = JSON.parse(GC_STORE.getItem('passport1') || '{}');
        if (!state.done && GC._rememberStep) GC._rememberStep(passport);
        passport.lessonProgress = record(passport.lessonProgress);
        passport.lessonProgress[key] = state;
        const serialized = JSON.stringify(passport);
        GC_STORE.setItem('passport1', serialized);
        if (GC_STORE.getItem('passport1') !== serialized) throw new Error('stale session');
        if (window.GC_SYNC) GC_SYNC.scheduleSync();
        return true;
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
        if (available() && n <= state.reached && n !== current()) go(n);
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
      retryButton.hidden = !pending().length;
      note.textContent = state.done ? 'השיעור הושלם. אפשר לעבור לכל שלב בלחיצה על המספר שלו.'
        : state.reached > 1 ? 'אפשר לחזור לכל שלב שכבר פתחתם.' : '';
    }
    function visit() {
      if (!available()) return;
      const n = current();
      if (n > state.reached || (extended && n && !state.done && state.position !== n)) {
        if (extended) state.position = n;
        state.reached = Math.max(state.reached,n);
        if (n === total) state.done = true;
        persist();
      }
      paint();
    }

    // Bind only known answer controls from the lesson itself. A stored identifier
    // can select one of these options, never a selector, a URL, or a submit action.
    const single = new Set(['ansQ','pickQ','pickPractice','pickSc','countAns','placeAns','placeBet',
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
      // Quoted option labels may themselves contain parentheses, e.g. "(דישון)".
      const match = /^(\w+)\(((?:[^;'"()]|'[^']*'|"[^"]*")*)\)\s*;?\s*$/.exec(source);
      if (!match) return null;
      const fn = match[1], args = match[2].split(',').map(s => s.trim().replace(/['"]/g,''));
      const ladder = ['ladderGuess','ratioAns','ladderNext'].includes(fn);
      let group = fn;
      if (ladder) group += ':' + byId('ladder-q').dataset.rung;
      else if (single.has(fn)) group += ':' + (fn === 'ansQ' ? args[2] : args[0]);
      else if (actions.has(fn)) group += ':' + signature(source + (fn === 'openNeed' ? el.textContent : ''));
      else if (!changeable.has(fn)) return null;
      const token = signature(source + '|' + (fn === 'rateStar' || actions.has(fn) ? '' : el.textContent));
      const graded = GC.scoredQuestion(group);
      const retryable = graded || (single.has(fn) && (el.hasAttribute('data-ok') || fn === 'placeBet'));
      const correct = graded ? args[fn === 'ansQ' ? 1 : 2] === 'true' : el.dataset.ok === '1';
      const entry = {fn, group, token, ladder, graded, retryable, correct};
      if (!ladder) controls.set(el,entry);
      return entry;
    }
    function mark(el, item) {
      if (!single.has(item.fn)) return;
      el.classList.add('gc-picked');
      el.setAttribute('aria-label',el.textContent.trim() + ' · הבחירה שלכם');
    }
    function rememberChoice(e) {
      if (GC.restoringLesson || !available()) return;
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
        if (!question || el.classList.contains('locked') || question.dataset.done) {
          if (item.retryable || el.closest('[data-done]') || el.classList.contains('locked')) {
            e.stopImmediatePropagation(); return;
          }
        } else for (const old of all('.gc-picked',question)) {
          old.classList.remove('gc-picked');
          old.removeAttribute('aria-label');
        }
      }
      if (fn === 'showDay') delete state.choices[group]; // both days matter, retain order
      state.choices[group] = token;
      if (item.retryable) {
        if (item.ladder) rememberRung(el,item);
        const q = questions.get(group);
        if (q && !item.correct) state.retry[group] = 'missed';
        else if (q) delete state.retry[group];
        if (q && fn === 'cmpAns') {
          state.firstOption ||= {};
          state.firstOption[group] = q.answers[0].token;
        }
      }
      mark(el,item);
      persist();
      if (state.done && item.retryable) retryButton.hidden = !pending().length;
    }
    // A quiz pays for correctness. The other activities already pay for
    // participation/completion (or pay nothing), so a correction is worth zero.
    const questions = new Map();
    function registerQuestion(grid,item) {
      const {group,fn,graded} = item;
      if (questions.has(group)) return questions.get(group);
      let prompt = grid.previousElementSibling;
      // Some questions have a hint directly above the answers.
      if (prompt && !prompt.textContent.includes('?') && prompt.previousElementSibling?.matches('p'))
        prompt = prompt.previousElementSibling;
      const ten = fn !== 'ansQ' ||
        (track === 'middle' && number === 5 && !group.startsWith('ansQ:bq_'));
      const q = {
        group, grid, prompt:grid.dataset.retryPrompt || prompt?.textContent.trim(),
        context:grid.dataset.retryContext || '', points:graded ? (ten ? 10 : 5) : 0, answers:[]
      };
      // The comparison activity randomly swaps its two buttons on every load.
      // Recreate the student's first order before shuffling it for the retry.
      let options = all('[onclick]',grid).filter(el => choice(el)?.group === group);
      if (fn === 'cmpAns' && options.length === 2 &&
          choice(options[1]).token === state.firstOption?.[group]) {
        grid.appendChild(options[0]);
        options.reverse();
      }
      for (const el of options) {
        const {token,correct} = choice(el);
        q.answers.push({token,correct,label:el.dataset.retryLabel || el.textContent.trim()});
      }
      // Some activities (e.g. choosing a growing location) accept multiple options.
      if (!q.prompt || !q.answers.some(a => a.correct) || !q.answers.some(a => !a.correct)) return;
      questions.set(group,q);
      return q;
    }
    function indexQuestions() {
      questions.clear();
      for (const el of all('.step-panel [onclick]')) {
        const item = choice(el);
        if (item?.retryable && !item.ladder) registerQuestion(el.parentElement,item);
      }
    }
    function indexMistakes() {
      // Validate against the current lesson, including the original bonus pair
      // and each rung rebuilt during restore. Older records lack practice flags.
      const prior = state.retry;
      state.retry = {};
      for (const [group,q] of questions) {
        const original = q.answers.find(a => a.token === state.choices[group]);
        if (!original || original.correct) continue;
        state.retry[group] = prior[group] === 'corrected' ? 'corrected' : 'missed';
        if (state.retry[group] === 'corrected') markCorrection(q);
      }
      return Object.keys(prior).length !== Object.keys(state.retry).length ||
        Object.keys(state.retry).some(group => prior[group] !== state.retry[group]);
    }
    function markCorrection(q, item = null) {
      if (q.onCorrect) return q.onCorrect(item);
      const corrected = q.answers.find(a => a.correct && a.token === state.corrections?.[q.group]) ||
        q.answers.find(a => a.correct);
      const msg = document.createElement('span');
      msg.className = 'gc-corrected';
      msg.textContent = '✓ בניסיון החוזר עניתם נכון';
      if (!q.points) msg.textContent += ' · ' + corrected.label;
      if (q.historyLine) {
        // The live ladder reuses the same two grids for every rung. The history
        // is the stable place to show a correction to an earlier question.
        q.historyLine.appendChild(msg);
        if (q.group.split(':')[1] !== byId('ladder-q').dataset.rung) return;
      }
      const picked = q.grid.querySelector('.gc-picked');
      if (picked) {
        picked.classList.add('gc-first-choice');
        picked.setAttribute('aria-label',picked.textContent.trim() + ' · הבחירה הראשונה שלכם');
      }
      const feedback = q.grid.nextElementSibling;
      if (q.historyLine) {
        if (feedback) {
          feedback.className = 'mt-3 text-sm font-bold text-green-800';
          feedback.textContent = msg.textContent;
        }
        return;
      }
      if (feedback?.id.match(/^(fb-|(?:sym|det|hall)-fb-)/)) {
        // Keep explanations without continuing to announce the old mistake.
        const explanation = feedback.textContent.trim().replace(/^[💡👀❌]\s*/u,'').replace(/^לא בדיוק[. —–-]*/,'');
        feedback.textContent = explanation.includes('מסומנת בירוק') ? '' : explanation;
        feedback.className = feedback.textContent ? 'mt-2 text-sm' : 'hidden';
      }
      q.grid.after(msg);
    }
    function pending() {
      if (!available()) return [];
      return GC.retryGroups(state).map(group => questions.get(group)).filter(Boolean);
    }
    const score = () => extended ? 0 : Number(GC_STORE.getItem('ls' + number) || 0);
    // Some older lessons keep a top-level "let lv" in addition to GC._lv.
    // A later save must start at the synchronized score, including corrections.
    function syncCounters() {
      if (extended) return;
      const total = score();
      if (!Number.isFinite(total)) return;
      if (typeof lv === 'number') lv = total;
      GC._lid = number; GC._lv = total; GC._syncLeafDisplay();
      if (byId('fl')) byId('fl').textContent = '🌿 ' + total;
    }
    function answerRetry(q,item) {
      const live = GC.getLessonRecord(track,number);
      if (!available() || !state.done || state.retry[q.group] !== 'missed' ||
          live?.choices?.[q.group] !== state.choices[q.group] ||
          live?.retry?.[q.group] === 'corrected' || live?.updated !== state.updated) {
        return {error:'ההתקדמות השתנתה. חזרו לרשימת השיעורים ופתחו את השיעור מחדש.'};
      }
      if (!item.correct) return {points:0};
      // Record the correction first. Never replay the original click handler,
      // which can also unlock panels, fire combo bonuses or save a form.
      const before = score(), goal = GC.LESSON_GOALS[track]?.[number];
      const points = !q.onCorrect && before >= 0 && before < goal ? Math.min(q.points,goal - before) : 0;
      state.retry[q.group] = 'corrected';
      if (q.answers.filter(a => a.correct).length > 1) {
        state.corrections ||= {};
        state.corrections[q.group] = item.token;
      }
      if (!persist()) {
        state.retry[q.group] = 'missed';
        if (state.corrections) delete state.corrections[q.group];
        return {error:'התיקון לא נשמר. פנו למורה לפני היציאה.'};
      }
      if (points) {
        GC_STORE.setItem('ls' + number, String(before + points));
        syncCounters();
      }
      const awarded = markCorrection(q,item);
      paint();
      return {points: q.onCorrect ? Number(awarded) || 0 : points};
    }
    const retryButton = document.createElement('button');
    retryButton.className = 'gc-improve'; retryButton.type = 'button';
    retryButton.textContent = 'ניסיון חוזר'; retryButton.hidden = true;
    retryButton.onclick = () => {
      if (pending().length && !document.querySelector('.gc-retry[open]')) retryView(pending,answerRetry);
    };
    note.after(retryButton);

    // Capture the prompt, options and context while this rung is visible.
    // Only the original answer token and its correction travel with the account.
    function rememberRung(el,item) {
      const q = registerQuestion(el.parentElement,item);
      if (!q || q.historyLine) return;
      let history = document.querySelector('.gc-ladder-history');
      if (!history) {
        history = document.createElement('details');
        const title = document.createElement('summary');
        title.textContent = 'התשובות שלכם בסולם המספרים'; history.appendChild(title);
        history.className = 'gc-ladder-history'; byId('ladder-box').after(history);
      }
      q.historyLine = document.createElement('p');
      q.historyLine.textContent = q.prompt + ' · הבחירה הראשונה שלכם: ' + el.textContent.trim();
      history.appendChild(q.historyLine);
    }
    function restoreLadder() {
      if (!byId('ladder-q')) return;
      document.querySelector('.gc-ladder-history')?.remove();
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
            const item = choice(el);
            rememberRung(el,item);
            el.click(); mark(el,item);
          }
        }
        const next = byId('ladder-next'), c = choice(next);
        if (!c || state.choices[c.group] !== c.token || next.classList.contains('hidden')) break;
        next.click();
        if (byId('ladder-q').dataset.rung === rung) break;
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
          if (k === 'pickStatus' && window.pickStatus) window.pickStatus(el,true);
          else el.click();
          mark(el,choice(el));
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
        if (el.closest('#p2-main') || ['password','hidden','file','button','submit'].includes(el.type)) return;
        fields.set(el,el.id || (panel.id + ':' + i));
      });
    }
    function saveField(e) {
      const el = e.target;
      if (GC.restoringLesson || !fields.has(el) || !available()) return;
      if (el.dataset.answerKey) {
        const value = el.value.trim();
        if (GC.getOpenAnswer(el.dataset.answerKey) !== value) GC.saveOpenAnswer(el.dataset.answerKey,value);
      } else {
        state.fields[fields.get(el)] = el.type === 'checkbox' ? el.checked : el.value;
      }
      persist();
    }
    function restoreFields() {
      for (const [el,id] of fields) {
        if (el.dataset.answerKey) {
          const p = GC.getPassport(), key = el.dataset.answerKey;
          if (own(p,key) || own(p.answers || {},key)) el.value = GC.getOpenAnswer(key);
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
    const zones = all('.step-panel [ondrop][data-correct],.step-panel .code-slot[data-answer],.step-panel .drop-zone[data-answer],.step-panel [data-match]');
    const matchKey = z => z.closest('.step-panel').id + ':' + (z.dataset.correct || z.dataset.answer || z.dataset.match);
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
            Number(GC_STORE.getItem('gc_qseed_' + number)) !== state.bonusSeed) {
          GC.injectBonusQuestions(number,'bonus-q-' + number);
        }
        // A few legacy controls write directly. Replaying their render logic must
        // never resubmit an answer, a measurement or a reward.
        for (const [obj,name] of [[GC_STORE,'setItem'],[GC_STORE,'removeItem'],[GC_SYNC,'scheduleSync']]) {
          muted.push([obj,name]); original.push(obj[name]); obj[name] = () => {};
        }
        GC._lastStreakBonus = Math.floor(GC.getStreak() / 3);
        indexQuestions();
        syncCounters();
        window.restoreLessonSubmission?.(GC.getPassport());
        restoreFields();
        restoreMatches();
        restoreChoices();
        const api = {state, questions, persist, paint, signature};
        window.P2?.bindProgress?.(api);
        GC.bindLessonProgress?.(api);
        needsIndex = indexMistakes();
      } finally {
        muted.forEach(([obj,name],i) => { obj[name] = original[i]; });
        GC._combo = combo;
        GC.restoringLesson = false;
        paint();
      }
    }
    restore();
    const position = extended ? state.position : resume?.step;
    if (!state.done && Number.isInteger(position) && position > 1 && position <= state.reached &&
        current() !== position) {
      go(position);
      paint();
    }
    // Older lessons write their own counter without calling GC.addLeaves.
    if (typeof lv === 'number' && typeof window.addLv === 'function') {
      const localAward = window.addLv;
      window.addLv = function(n) {
        if (!available()) return;
        const gained = GC.limitLeafAward(n,lv,number);
        if (gained) localAward(gained);
      };
    }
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
        if (!available()) return;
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
    const forwardObserver = new MutationObserver(entries => {
      for (const {target} of entries) {
        const n = forward.indexOf(target) + 1;
        if (n && !target.classList.contains('hidden') && n >= state.reached && !state.ready[n]) {
          state.ready[n] = true;
          persist();
        }
      }
    });
    forward.forEach(b => { if (b) forwardObserver.observe(b,{attributes:true,attributeFilter:['class']}); });
    if (needsIndex && state.done) persist();
    if (requested && pending().length) retryButton.onclick();
  }

  // The V2 gate can revoke access on a delayed read. Wait for that decision
  // and for dynamic panels before accepting input, even on a direct retry URL.
  document.addEventListener('DOMContentLoaded', async () => {
    const panels = all('.step-panel');
    for (const panel of panels) panel.inert = true;
    try {
      await GC_SYNC.hydrated;
      for (const panel of panels) panel.inert = false;
      if (available()) start();
    } finally {
      for (const panel of panels) panel.inert = false;
      document.documentElement.classList.remove('gc-retry-loading');
    }
  }, {once:true});
})();
