# -*- coding: utf-8 -*-
"""Checks a built deck against the measurable rules of the build-presentation skill.

Usage:  python tools/check_deck.py presentations/lesson-03-el.pptx [more.pptx ...]
Exit code 0 = all rules pass. Prints one line per problem.

Rules (counted, not estimated):
  R1  at most 10 slides
  R2  at most 30 words of visible text per slide (credits and code boxes are not counted)
  R3  every Hebrew word on a slide has nikud (code and credits excepted)
  R4  every paragraph with Hebrew is rtl="1" and its Hebrew runs are lang he-IL
  R5  every picture has a credit on the slide and an entry in credits.json
  R6  code: at most 10 lines per slide
  R7  every slide has speaker notes (for the teacher)
  R8  punctuation: no ASCII hyphen glued to a Hebrew letter (use maqaf ־ or an en dash –),
      no number range with a dash (PowerPoint shows 5.5–6.5 as 6.5–5.5 in RTL; write "5.5 עד 6.5"),
      no space before . , ? ! :, no double spaces, no "--"
"""
import json, os, re, sys
from pptx import Presentation
from pptx.oxml.ns import qn

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CREDITS = json.load(open(os.path.join(ROOT, 'presentations', 'assets', 'img', 'credits.json'), encoding='utf-8'))
HEBW = re.compile(r'[א-ת][א-ת֑-ׇ׳״"\']*')
MARK = re.compile(r'[ְ-ׇּׁׂ]')
WORD = re.compile(r'[\w֐-׿]')
MAX_SLIDES, MAX_WORDS, MAX_CODE = 10, 30, 10


def words(s):
    return [t for t in s.split() if WORD.search(t)]


def check(path):
    prs = Presentation(path)
    probs = []
    if len(prs.slides) > MAX_SLIDES:
        probs.append(f'R1 {len(prs.slides)} slides (max {MAX_SLIDES})')
    for i, s in enumerate(prs.slides, 1):
        n_words, pics, credits = 0, [], 0
        for sh in s.shapes:
            if sh.shape_type == 13:
                pics.append(sh.name.replace('img:', ''))
                continue
            if not sh.has_text_frame:
                continue
            if sh.name == 'credit':
                credits += 1 if sh.text_frame.text.strip() else 0
                continue
            if sh.name in ('pageno', 'icon'):
                continue
            if sh.name == 'code':
                lines = [l for l in sh.text_frame.text.split('\n')]
                if len(lines) > MAX_CODE:
                    probs.append(f'slide {i}: R6 code has {len(lines)} lines (max {MAX_CODE})')
                continue
            t = sh.text_frame.text
            n_words += len(words(t))
            for w in HEBW.findall(t):
                core = re.sub(r'[^א-ת]', '', w)
                if len(core) >= 2 and not MARK.search(w):
                    probs.append(f'slide {i}: R3 no nikud: {w}')
            for p in sh.text_frame.paragraphs:
                if re.search(r'[א-ת]', p.text):
                    if p._p.pPr is None or p._p.pPr.get('rtl') != '1':
                        probs.append(f'slide {i}: R4 paragraph not rtl: {p.text[:30]}')
                    for r in p.runs:
                        if re.search(r'[א-ת]', r.text) and r._r.rPr.get('lang') != 'he-IL':
                            probs.append(f'slide {i}: R4 Hebrew run not he-IL: {r.text[:20]}')
                pt = re.sub(r'[֑-ׇ]', '', p.text)
                if re.search(r'[א-ת]-|-[א-ת]', pt):
                    probs.append(f'slide {i}: R8 ASCII hyphen next to Hebrew: {pt[:40]}')
                if re.search(r'\d\s?[–-]\s?\d', pt):
                    probs.append(f'slide {i}: R8 number range with a dash flips in RTL, write "X עד Y": {pt[:40]}')
                if re.search(r' [.,?!:]', pt) or '  ' in pt or '--' in pt:
                    probs.append(f'slide {i}: R8 spacing/punctuation: {pt[:40]}')
        if n_words > MAX_WORDS:
            probs.append(f'slide {i}: R2 {n_words} words (max {MAX_WORDS})')
        for k in pics:
            if k not in CREDITS:
                probs.append(f'slide {i}: R5 picture without credits.json entry: {k}')
        if pics and credits < len(set(pics)):
            probs.append(f'slide {i}: R5 {len(set(pics))} pictures but {credits} credit lines')
        if not (s.has_notes_slide and s.notes_slide.notes_text_frame.text.strip()):
            probs.append(f'slide {i}: R7 no speaker notes')
    return probs


def word_table(path):
    prs = Presentation(path)
    out = []
    for i, s in enumerate(prs.slides, 1):
        n = sum(len(words(sh.text_frame.text)) for sh in s.shapes
                if sh.has_text_frame and sh.name not in ('credit', 'code', 'pageno', 'icon'))
        out.append(n)
    return out


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    bad = 0
    for p in sys.argv[1:]:
        probs = check(p)
        wt = word_table(p)
        print(f'== {os.path.basename(p)}: {len(wt)} slides · words per slide {wt} · '
              f'{"OK" if not probs else str(len(probs)) + " problems"}')
        for x in probs:
            print('   ', x)
        bad += len(probs)
    sys.exit(1 if bad else 0)
