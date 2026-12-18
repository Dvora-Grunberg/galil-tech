# -*- coding: utf-8 -*-
# גרסת השוואה: אותה מצגת (lesson-04-mid.py), אבל כל שקף על איור שבן יצר בגרוק (18.12) לפי
# drafts/v0.6/grok-prompts-lesson-04-mid.md. התוכן, הסדר והערות הדובר – מהמצגת המקורית.
# שקף 7 נשאר גרף PowerPoint אמיתי (כמות שמשתנה). רקע הגרף מגרוק (s07) עוד לא בשימוש.
import importlib.util, os, copy
_spec = importlib.util.spec_from_file_location('base', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lesson-04-mid.py'))
_base = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(_base)
B = _base.DECK['slides']
INK, OCHRE, TERRA, GREEN, WHITE, GREY = '263448', 'B7802A', 'C46246', '3E6B4C', 'FFFFFF', '4F5D6B'


def canvas(i, img, texts, extra=''):
    return dict(layout='canvas', img=img, texts=texts, glow=True, notes=B[i]['notes'] + (' ' + extra if extra else '') + ' (איור: Grok, לפי פרומפט.)')


DECK = dict(_base.DECK, id='lesson-04-mid-grok')
DECK['slides'] = [
    canvas(0, 'grok-l04-s01', [
        dict(t='שיעור 4 · חטיבה', x=600, y=120, w=320, h=34, size=18, bold=True, color=OCHRE),
        dict(t='מה החקלאי צריך?', x=520, y=160, w=400, h=80, size=50, bold=True),
        dict(t='בשיעור 3: מה הצמח צריך. היום: מה צריך מי שמגדל אלף צמחים?', x=560, y=250, w=360, h=90, size=24, color=GREY)]),
    canvas(1, 'grok-l04-s02', [
        dict(t='מה עולה לגדל שדה?', x=420, y=34, w=500, h=64, size=40, bold=True),
        dict(t='לפני שנמכר ירק אחד, כבר יצא הרבה כסף.', x=420, y=98, w=500, h=44, size=22, color=GREY),
        dict(t='זרעים ודשן', x=650, y=486, w=220, h=40, size=24, bold=True, color=INK, align='c', step=1),
        dict(t='מים וחשמל', x=400, y=486, w=220, h=40, size=24, bold=True, color=INK, align='c', step=2),
        dict(t='עבודה', x=190, y=486, w=200, h=40, size=24, bold=True, color=INK, align='c', step=3),
        dict(t='זמן', x=35, y=486, w=200, h=40, size=24, bold=True, color=INK, align='c', step=4)]),
    canvas(2, 'grok-l04-s03', [
        dict(t='גינת סבתא או חקלאי?', x=48, y=10, w=864, h=60, size=38, bold=True, align='c'),
        dict(t='גינת סבתא: מגדלת בשביל הכיף. צמח מת? חבל.', x=500, y=430, w=430, h=60, size=22, bold=True, color=INK, align='c'),
        dict(t='חקלאי: חייב להרוויח. צמח מת? הפסד כסף.', x=30, y=430, w=430, h=60, size=22, bold=True, color=INK, align='c', step=1),
        dict(t='חקלאות היא גם עסק: עלות, סיכון, רווח.', x=48, y=490, w=864, h=44, size=24, bold=True, color=INK, align='c', step=2)]),
    canvas(3, 'grok-l04-s04', [
        dict(t='כרטיס עלויות', x=560, y=26, w=360, h=36, size=22, bold=True, color=OCHRE),
        dict(t='30 שתילים. השקיה ודשן עולים 90 ₪ בחודש. כמה עולה שתיל אחד?', x=560, y=62, w=370, h=120, size=26, bold=True),
        dict(t='3 ₪ לשתיל.', x=560, y=186, w=370, h=56, size=38, bold=True, color=TERRA, step=1),
        dict(t='הכנסה: 10 ₪', x=480, y=345, w=240, h=40, size=22, bold=True, step=2),
        dict(t='עלות: 3 ₪', x=480, y=390, w=240, h=40, size=22, bold=True, step=2),
        dict(t='רווח: 7 ₪', x=480, y=435, w=240, h=40, size=24, bold=True, color=GREEN, step=3)],
        '[באיור המגש יש 40 תאים ולא 30 – לא כתבנו "30 שתילים" על המגש. כדאי לייצר מחדש עם 6 עמודות.]'),
    canvas(4, 'grok-l04-s05', [
        dict(t='הידעת?', x=660, y=56, w=260, h=36, size=22, bold=True, color=OCHRE),
        dict(t='חרקים ומחלות. איזה חלק מהיבול העולמי הם הורסים בכל שנה?', x=650, y=92, w=280, h=140, size=26, bold=True),
        dict(t='עד 40%', x=640, y=236, w=290, h=100, size=78, bold=True, color=TERRA, step=1),
        dict(t='נזק של יותר מ־220 מיליארד דולר בשנה.', x=650, y=340, w=280, h=80, size=22, bold=True, step=1),
        dict(t='4 ארגזים מכל 10', x=330, y=490, w=270, h=36, size=20, bold=True, color=TERRA, align='c', step=1)]),
    canvas(5, 'grok-l04-s06', [
        dict(t='מה החקלאי מחפש?', x=200, y=110, w=720, h=90, size=56, bold=True, align='c'),
        dict(t='מחלה? מזיק? חוסר מים? לבדוק כל הזמן – לזה קוראים ניטור.', x=360, y=210, w=560, h=70, size=24, bold=True, color=INK, align='c')]),
    B[6],
    canvas(7, 'grok-l04-s08', [
        dict(t='FieldIn: השדה מדבר', x=520, y=28, w=400, h=56, size=36, bold=True),
        dict(t='חברה ישראלית, נוסדה בחיפה ב־2013.', x=520, y=90, w=400, h=40, size=22),
        dict(t='חיישנים על טרקטורים מספרים מה נעשה בכל חלקה.', x=520, y=128, w=400, h=64, size=22),
        dict(t='ניטור עולה כסף. מתי הוא משתלם?', x=520, y=196, w=320, h=64, size=26, bold=True, color=TERRA, step=1)]),
    canvas(8, 'grok-l04-s09', [
        dict(t='ניטור: בודקים כמו חקלאים', x=480, y=36, w=440, h=60, size=34, bold=True),
        dict(t='1. מודדים גובה מבסיס הגבעול.', x=480, y=130, w=440, h=44, size=26, step=1),
        dict(t='2. סופרים עלים.', x=480, y=200, w=440, h=44, size=26, step=2),
        dict(t='3. מחפשים בעיות: צבע, חרקים, נבילה.', x=480, y=270, w=440, h=70, size=26, step=3),
        dict(t='4. רושמים ומצלמים.', x=480, y=370, w=440, h=44, size=26, step=4)]),
    canvas(9, 'grok-l04-s10', [
        dict(t='לפני שנפרדים', x=560, y=36, w=360, h=56, size=36, bold=True),
        dict(t='בדרכון', x=560, y=110, w=360, h=30, size=18, bold=True, color=GREEN),
        dict(t='גובה, מספר עלים, ומה מצאנו בניטור.', x=560, y=138, w=360, h=64, size=24),
        dict(t='חידה לשיעור הבא', x=560, y=220, w=360, h=30, size=18, bold=True, color='3C78A0'),
        dict(t='ומה אם המערכת תמדוד לבד, כל הזמן?', x=560, y=248, w=360, h=64, size=24),
        dict(t='כוכב הצפון', x=560, y=330, w=360, h=30, size=18, bold=True, color=OCHRE),
        dict(t='למה המדידה של היום חשובה לאבטיפוס שלנו?', x=560, y=358, w=360, h=64, size=24)]),
]
