# -*- coding: utf-8 -*-
"""Save one Wikimedia Commons image into presentations/assets/img/<key>.jpg and record its license.

Usage:  python tools/fetch_image.py <key> "File:Exact title.jpg" [focus_top 0..1]
Only free licenses are accepted (CC0, public domain, CC BY, CC BY-SA). The image is re-encoded
(max 1600px wide) and credits.json gets title, artist, license and the Commons page, so every slide
can show a credit line and the deck has a full source list.
"""
import io, json, os, re, sys, time, urllib.parse, urllib.request
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG_DIR = os.path.join(ROOT, 'presentations', 'assets', 'img')
CRED = os.path.join(IMG_DIR, 'credits.json')
UA = {'User-Agent': 'edu-slide-builder/0.1 (educational, non-commercial)'}
OK = re.compile(r'^(cc0|public domain|pd.*|cc by(-sa)? ?[1-4]\.0.*)$', re.I)


def strip(h):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', h or '')).strip()


def get(url):
    for k in range(6):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
        except Exception as e:
            print('retry', e)
            time.sleep(8 * (k + 1))
    raise RuntimeError(url)


def main(key, title, focus=None):
    q = {'action': 'query', 'format': 'json', 'titles': title, 'prop': 'imageinfo',
         'iiprop': 'url|extmetadata|size', 'iiurlwidth': 1920}
    r = json.loads(get('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(q)))
    page = next(iter(r['query']['pages'].values()))
    ii = page['imageinfo'][0]
    md = ii.get('extmetadata', {})
    lic = strip(md.get('LicenseShortName', {}).get('value'))
    if not OK.match(lic):
        sys.exit(f'license not allowed: {lic}')
    artist = strip(md.get('Artist', {}).get('value')) or 'Unknown'
    artist = re.sub(r'\s*\(talk\)|\s*\(.*?\)$', '', artist)[:40]
    im = Image.open(io.BytesIO(get(ii['thumburl']))).convert('RGB')
    if im.width > 1600:
        im = im.resize((1600, round(im.height * 1600 / im.width)), Image.LANCZOS)
    os.makedirs(IMG_DIR, exist_ok=True)
    im.save(os.path.join(IMG_DIR, key + '.jpg'), quality=85, optimize=True)
    cred = json.load(open(CRED, encoding='utf-8')) if os.path.exists(CRED) else {}
    cred[key] = {'title': page['title'], 'page': ii['descriptionurl'], 'artist': artist, 'license': lic}
    if focus is not None:
        cred[key]['focus_top'] = float(focus)
    json.dump(cred, open(CRED, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(key, lic, artist, im.size)


if __name__ == '__main__':
    main(*sys.argv[1:])
