// assets/points.config.js — גדלים למחר | ערכי עלים לכל שיעור ופעולה
'use strict';

GC.POINTS = {
  quiz_correct: 5,       // תשובה נכונה בשאלת quiz
  drag_complete: 10,     // השלמת משחק גרירה
  bet_participate: 5,    // השתתפות בהימור (ללא קשר לנכונות)
  passport_entry: 10,    // כניסה לדרכון חקלאי
  project_mission: 10,   // משימת פרויקט בודדת (כשהחישוב פר-משימה)
  project_milestone: 20, // מיילסטון פרויקט (3+ משימות)
  project_major: 30,     // מיילסטון פרויקט גדול (לוג בנייה, סיור)
  pov_statement: 15,     // כתיבת POV
  brainstorm: 15,        // סיעור מוחות (3+ רעיונות)
  idea_choice: 10,       // בחירת רעיון סופי
  canvas_save: 20,       // שמירת Lean Canvas
  insight_badge: 20,     // תובנה — באדג' מדען נתונים
  ai_work: 20,           // עבודת AI (שאלה + תשובה + השוואה)
  pitch_draft: 15,       // כתיבת טיוטת פיץ'
  pitch_feedback: 20,    // קבלת משוב "קהל בוחר"
  success_test: 10,      // הגדרת מבחן הצלחה
  mapping: 15,           // מיפוי אישי (שיעור 17)
  close_passport: 15,    // סגירת דרכון (שיעור 17)
  survey: 5,             // שאלון משוב
  letter: 5,             // מכתב לדור הבא
  badge_claim: 5,        // קבלת באדג'
};

// רמות עלים
GC.LEVELS = [
  [0,    '🌱 זרע'],
  [150,  '🌿 שתיל'],
  [400,  '🌳 צמח צעיר'],
  [700,  '🌻 פורח'],
  [1050, '🏆 חקלאי העתיד'],
];

// Keep historical storage limits independent of the track's display goal.
// Lowering a cap here would trim previously earned leaves on page load.
GC.LESSON_MAX = GC.LESSON_GOALS.middle;

// ניקוי חד-פעמי: אם כבר הצטברו עלים מעבר למקסימום (למשל מ"חזרות" על שיעור לפני
// שהתווסף החסם ב-core.js) - חותכים עכשיו. רץ פעם אחת בכל טעינת עמוד, אחרי ש-
// GC.LESSON_MAX כבר קיים (בניגוד לחסם עצמו ב-core.js, שלא תלוי בסדר טעינה).
(function () {
  Object.keys(GC.LESSON_MAX).forEach(function (n) {
    const key = 'ls' + n, cap = GC.LESSON_MAX[n];
    const cur = parseInt(localStorage.getItem(key) || '0', 10);
    if (cur > cap) localStorage.setItem(key, cap);
  });
})();
