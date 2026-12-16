# -*- coding: utf-8 -*-
"""Add full nikud to Hebrew slide text via Dicta Nakdan, with a reviewable cache.

- cache:     presentations/src/nikud-cache.json      {plain text: nikud text}  (machine output)
- overrides: presentations/src/nikud-overrides.json  {plain word or whole line: nikud}  (human fixes, win always;
             a key with spaces/punctuation is a whole-line fix, a single word is fixed everywhere)

Only lesson text is ever sent (never student data). Latin text, digits and code pass through untouched.
"""
import json, os, re, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'presentations', 'src', 'nikud-cache.json')
OVERRIDES = os.path.join(ROOT, 'presentations', 'src', 'nikud-overrides.json')
API = 'https://nakdan-2-0.loadbalancer.dicta.org.il/api'

HEB = re.compile(r'[\u05D0-\u05EA]')
MARKS = re.compile(r'[\u0591-\u05BD\u05BF-\u05C2\u05C4-\u05C7]')  # nikud/cantillation, not maqaf or sof pasuq
METEG = '\u05BD'


def _load(p):
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}


_cache = _load(CACHE)
_over = _load(OVERRIDES)


def plain(s):
    return MARKS.sub('', s)


def _normalize(s):
    s = s.replace(METEG, '').replace('|', '')
    # holam written on the consonant before a bare vav  ->  vav with holam (אֹוכֶל -> אוֹכֶל)
    s = re.sub(r'([\u05D0-\u05EA])\u05B9\u05D5(?![\u05B0-\u05BC])', '\\1\u05D5\u05B9', s)
    return s


def _dicta(text):
    body = {"task": "nakdan", "data": text, "genre": "modern", "addmorph": False, "keepqq": False,
            "nodageshdefmem": False, "patachma": False, "keepmetagim": False}
    req = urllib.request.Request(API, data=json.dumps(body).encode('utf-8'),
                                 headers={"Content-Type": "application/json"})
    for k in range(4):
        try:
            res = json.load(urllib.request.urlopen(req, timeout=40))
            return ''.join((w['options'][0] if w.get('options') else w['word']) for w in res)
        except Exception:
            time.sleep(3 * (k + 1))
    raise RuntimeError('Dicta Nakdan unreachable')


def _apply_overrides(s):
    if not _over:
        return s
    def fix(m):
        w = m.group(0)
        return _over.get(plain(w), w)
    return re.sub(r'[\u05D0-\u05EA\u0591-\u05C7]+', fix, s)


def nikud(text):
    """Return text with nikud. Text that already has nikud, or has no Hebrew, is returned as is."""
    if text in _over:  # whole-line fix (for words whose reading depends on context)
        return _over[text]
    if not HEB.search(text) or MARKS.search(text):
        return _apply_overrides(text)
    if text not in _cache:
        _cache[text] = _normalize(_dicta(text))
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        json.dump(_cache, open(CACHE, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        time.sleep(0.3)
    return _apply_overrides(_cache[text])
