// Lessons 3–5 edit the same records as the standalone plant passport.
// Only an explicit lesson submission can award leaves or enable a next step.
(function () {
  'use strict';
  const elementary = /\/elementary\/lessons\//.test(location.pathname);
  const lesson = Number(location.pathname.match(/lesson-0([345])\.html$/)[1]);
  const prefix = (elementary ? 'elementary:' : 'middle:') + lesson + ':';
  const $ = id => document.getElementById(id);
  const available = () => GC_ID.current() && !GC_ID.staleLesson() && !window.GC_LESSON_LOCKED;
  const present = value => value != null && value !== '';
  const date = () => new Date().toLocaleDateString('he-IL');
  let priorNote = false;

  function latest(p) {
    if (!Array.isArray(p.measurements)) return null;
    return p.measurements.findLast(m => Number(m?.lesson) === lesson) || null;
  }

  // A draft in an open-answer field may be newer than the last submission.
  function restore(render) {
    const apply = () => {
      if (!available()) return;
      const p = GC.getPassport() || {};
      const entry = lesson === 3 ? p.lesson3 : !elementary && lesson === 4 ? p.lesson4 : latest(p);
      const values = render(p, entry || {});
      for (const [id, value] of Object.entries(values)) {
        const field = $(id);
        const key = field.dataset.answerKey;
        field.value = (key ? p.answers?.[key]?.text ?? p[key] : null) ?? value ?? '';
      }
      if (elementary && lesson !== 3) {
        const key = 'l0' + lesson + 'e_passport';
        priorNote = !!(p.answers?.[key]?.text ?? p[key]);
        $(lesson === 4 ? 'p-watch' : 'p-water').value = p.answers?.[key]?.text ?? p[key] ?? '';
      }
    };
    // Restore from the scoped cache immediately. Never replace an active edit
    // with the result of a slow initial read.
    apply();
    let edited = false;
    const touch = () => { edited = true; };
    const controls = document.querySelectorAll('input,textarea,select,#status');
    for (const el of controls) el.addEventListener(el.id === 'status' ? 'click' : 'input', touch);
    GC_SYNC.hydrated.then(() => {
      for (const el of controls) el.removeEventListener(el.id === 'status' ? 'click' : 'input', touch);
      if (!edited) apply();
    });
  }

  // Returns true on the first award, false on correction, null for stale pages.
  // The record itself is evidence for old passports without explicit award keys.
  function commit(activity, change) {
    if (GC.restoringLesson || !available()) return null;
    const p = JSON.parse(GC_STORE.getItem('passport1') || '{}');
    const previouslySaved = change(p);
    const key = prefix + activity;
    const award = !previouslySaved && !p.passportAwards?.[key];
    p.passportAwards = {...p.passportAwards, [key]: 1};
    GC_STORE.setItem('passport1', JSON.stringify(p));
    GC_SYNC.scheduleSync();
    return award;
  }

  function restoreProfile() {
    restore((p, entry) => ({
      'plant-name': p.plantName ?? entry.name, 'plant-desc': p.plantDescription ?? entry.desc
    }));
  }

  function saveProfile(name, desc) {
    const award = commit('profile', p => {
      const old = p.lesson3;
      p.plantName = name;
      p.plantDescription = desc;
      p.lesson3 = { ...old, name, desc, date: old?.date || date() };
      return !!old;
    });
    if (award == null) return null;
    if (name) GC_STORE.setItem('plantName', name);
    else GC_STORE.removeItem('plantName');
    if (elementary) {
      GC.saveOpenAnswer('l03e_plant_name', name);
      GC.saveOpenAnswer('l03e_passport', desc);
    }
    return award;
  }

  function saveMeasurement(values) {
    const award = commit('measurement', p => {
      if (!elementary && lesson === 4) {
        const old = p.lesson4;
        p.lesson4 = {...old, ...values, date: old?.date || date()};
        return present(old?.height) || present(old?.leaves) || present(old?.obs);
      }
      const old = latest(p);
      if (old) Object.assign(old, values);
      else {
        if (!p.measurements) p.measurements = [];
        p.measurements.push({lesson, ...values, ts: Date.now()});
      }
      return !!old;
    });
    if (award != null && elementary) {
      const aliases = {obs: 'observe', color: 'status'};
      for (const [field, value] of Object.entries(values)) {
        GC.saveOpenAnswer('l0' + lesson + 'e_' + (aliases[field] || field), String(value ?? ''));
      }
    }
    return award;
  }

  function saveNote(value) {
    const award = commit('note', () => priorNote);
    if (award == null) return null;
    GC.saveOpenAnswer('l0' + lesson + 'e_passport', value);
    if (award) GC.addLeaves(5, 'S');
    return award;
  }

  function validNumbers(...ids) {
    return ids.every(id => $(id).reportValidity());
  }

  const colors = {green:'ירוק ובריא', light:'ירוק בהיר', yellow:'עלים צהובים', spots:'כתמים', wilted:'נבול'};
  const colorLabel = color => Object.hasOwn(colors, color) ? colors[color] : String(color);
  GC.lessonPassport = {restore, restoreProfile, saveProfile, saveMeasurement, saveNote, commit, validNumbers, colorLabel};
})();
