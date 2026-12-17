# -*- coding: utf-8 -*-
"""Original 'hand-drawn infographic' backgrounds for lesson 4 (middle school), slides 2 to 5.
Paper background, ink outlines with a slight wobble, muted palette. No text in the image:
the Hebrew text is placed by slidekit on top (stays editable and RTL-correct).
Usage: python tools/draw_infographic_lesson04.py presentations/assets/img"""
import sys, random, math
from PIL import Image, ImageDraw, ImageFilter
OUT = sys.argv[1]
S = 2
W, H = 1920 * S, 1080 * S
INK = (38, 52, 72)
PAPER = (247, 241, 228)
GREEN, LEAF, OCHRE, TERRA, SKY, WOOD, BROWN = (74, 124, 89), (126, 176, 110), (214, 160, 72), (196, 98, 70), (120, 170, 200), (176, 126, 78), (140, 100, 60)
R = random.Random(4)


def paper():
    im = Image.new('RGB', (W, H), PAPER)
    px = im.load()
    noise = Image.effect_noise((W // 4, H // 4), 18).resize((W, H)).filter(ImageFilter.GaussianBlur(3))
    return Image.blend(im, Image.merge('RGB', [noise] * 3).point(lambda v: 232 + v // 16), 0.25)


def wob(pts, amp=3):
    return [(x + R.uniform(-amp, amp) * S, y + R.uniform(-amp, amp) * S) for x, y in pts]


def line(d, pts, w=5, col=INK, amp=2.5):
    d.line(wob(pts, amp), fill=col, width=w * S, joint='curve')


def poly(d, pts, fill, w=5):
    p = wob(pts, 2)
    d.polygon(p, fill=fill)
    d.line(p + [p[0]], fill=INK, width=w * S, joint='curve')


def ell(d, box, fill, w=5, n=40):
    x0, y0, x1, y1 = box
    cx, cy, rx, ry = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    pts = [(cx + rx * math.cos(2 * math.pi * k / n), cy + ry * math.sin(2 * math.pi * k / n)) for k in range(n)]
    poly(d, pts, fill, w)


def sx(v):
    return v * S


# ---------- slide 2: what does it cost to grow a field ----------
def costs():
    im = paper(); d = ImageDraw.Draw(im)
    ground = sx(760)
    # soft field band
    d.rectangle([0, ground, W, H], fill=(233, 222, 196))
    for k in range(6):
        y = ground + sx(40 + k * 45)
        line(d, [(sx(60), y), (sx(1860), y)], w=2, col=(205, 186, 150), amp=2)
    line(d, [(sx(40), ground), (sx(1880), ground)], w=5)
    # 4 objects, right to left, centres
    C = [1600, 1180, 760, 340]
    base = ground - sx(10)
    # 1 seed sack + fertiliser
    x = sx(C[0])
    poly(d, [(x - sx(110), base), (x + sx(110), base), (x + sx(90), base - sx(250)), (x + sx(40), base - sx(290)), (x - sx(40), base - sx(290)), (x - sx(90), base - sx(250))], (226, 204, 160))
    line(d, [(x - sx(55), base - sx(270)), (x + sx(55), base - sx(270))], w=6)
    for k in range(7):
        sx_ = x + sx(R.uniform(-60, 60)); sy_ = base - sx(R.uniform(60, 180))
        ell(d, [sx_ - sx(9), sy_ - sx(13), sx_ + sx(9), sy_ + sx(13)], BROWN, w=3)
    ell(d, [x + sx(120), base - sx(70), x + sx(200), base], GREEN, w=4)  # fertiliser pellet tub
    # 2 water drop + lightning (water and electricity)
    x = sx(C[1])
    cy_, r_ = base - sx(150), sx(140)
    drop = [(x + r_ * 0.75 * math.sin(t) * math.sin(t / 2), cy_ - r_ * math.cos(t)) for t in [i * 2 * math.pi / 48 for i in range(48)]]
    poly(d, drop, SKY)
    line(d, [(x - sx(45), base - sx(110)), (x - sx(30), base - sx(60))], w=7, col=(240, 248, 252))
    poly(d, [(x + sx(140), base - sx(250)), (x + sx(90), base - sx(140)), (x + sx(130), base - sx(140)), (x + sx(100), base - sx(40)), (x + sx(185), base - sx(170)), (x + sx(145), base - sx(170)), (x + sx(180), base - sx(250))], OCHRE)
    # 3 hoe + glove (work)
    x = sx(C[2])
    line(d, [(x - sx(80), base), (x + sx(60), base - sx(300))], w=12, col=WOOD, amp=1.5)
    line(d, [(x - sx(80), base), (x + sx(60), base - sx(300))], w=3, amp=1.5)
    poly(d, [(x - sx(130), base - sx(20)), (x - sx(40), base - sx(20)), (x - sx(60), base + sx(5)), (x - sx(140), base + sx(5))], (150, 160, 170))
    # straw hat hung on the hoe handle
    ell(d, [x - sx(20), base - sx(250), x + sx(170), base - sx(205)], OCHRE, w=5)
    poly(d, [(x + sx(25), base - sx(232)), (x + sx(35), base - sx(300)), (x + sx(115), base - sx(300)), (x + sx(125), base - sx(232))], OCHRE)
    line(d, [(x + sx(30), base - sx(245)), (x + sx(120), base - sx(245))], w=8, col=TERRA, amp=1)
    # 4 hourglass + calendar (time)
    x = sx(C[3])
    line(d, [(x - sx(90), base - sx(300)), (x + sx(90), base - sx(300))], w=12, col=WOOD, amp=1)
    line(d, [(x - sx(90), base), (x + sx(90), base)], w=12, col=WOOD, amp=1)
    poly(d, [(x - sx(70), base - sx(290)), (x + sx(70), base - sx(290)), (x + sx(8), base - sx(150)), (x + sx(70), base - sx(10)), (x - sx(70), base - sx(10)), (x - sx(8), base - sx(150))], (236, 244, 248))
    poly(d, [(x - sx(55), base - sx(15)), (x + sx(55), base - sx(15)), (x, base - sx(85))], OCHRE, w=3)
    poly(d, [(x - sx(35), base - sx(240)), (x + sx(35), base - sx(240)), (x, base - sx(170))], OCHRE, w=3)
    # sprouts along the ground
    for gx in [120, 980, 1400, 1820]:
        g = sx(gx)
        line(d, [(g, ground), (g, ground - sx(40))], w=4, col=GREEN)
        ell(d, [g - sx(30), ground - sx(55), g, ground - sx(35)], LEAF, w=3)
        ell(d, [g, ground - sx(60), g + sx(30), ground - sx(40)], LEAF, w=3)
    im.resize((W // S, H // S), Image.LANCZOS).save(OUT + '/ig-costs.jpg', quality=92)


def beetle(d, x, y):
    """A cartoon beetle rubbing its hands over the crates, with a sly look."""
    # legs
    for k in (-1, 1):
        for j in range(3):
            line(d, [(x + k * sx(60), y + sx(10 + j * 28)), (x + k * sx(110), y + sx(25 + j * 34)), (x + k * sx(125), y + sx(60 + j * 34))], w=6)
    ell(d, [x - sx(85), y - sx(40), x + sx(85), y + sx(120)], (122, 92, 62), w=6)        # body
    line(d, [(x, y - sx(30)), (x, y + sx(115))], w=4)                                     # wing split
    for sp in [(-40, 20), (35, 45), (-30, 80), (40, 90)]:
        d.ellipse([x + sx(sp[0] - 10), y + sx(sp[1] - 10), x + sx(sp[0] + 10), y + sx(sp[1] + 10)], fill=(80, 58, 38))
    ell(d, [x - sx(60), y - sx(120), x + sx(60), y - sx(20)], (150, 112, 74), w=6)        # head
    for k in (-1, 1):                                                                     # antennae
        line(d, [(x + k * sx(25), y - sx(115)), (x + k * sx(55), y - sx(185)), (x + k * sx(85), y - sx(190))], w=5)
        d.ellipse([x + k * sx(85) - sx(10), y - sx(200), x + k * sx(85) + sx(10), y - sx(180)], fill=INK)
    for k in (-1, 1):                                                                     # half-closed, sly eyes
        ex = x + k * sx(24)
        ell(d, [ex - sx(18), y - sx(92), ex + sx(18), y - sx(60)], (255, 255, 255), w=4)
        d.ellipse([ex - sx(6) + k * sx(6), y - sx(80), ex + sx(6) + k * sx(6), y - sx(68)], fill=INK)
        d.polygon([(ex - sx(20), y - sx(94)), (ex + sx(20), y - sx(94)), (ex + sx(20), y - sx(78)), (ex - sx(20), y - sx(82) - k * sx(4))], fill=(150, 112, 74))
        line(d, [(ex - sx(20), y - sx(82) - k * sx(4)), (ex + sx(20), y - sx(78))], w=4)
    d.arc([x - sx(30), y - sx(70), x + sx(30), y - sx(35)], 10, 170, fill=INK, width=sx(5))  # grin
    # little hands rubbing together in front
    line(d, [(x - sx(70), y + sx(5)), (x - sx(18), y + sx(40))], w=7)
    line(d, [(x + sx(70), y + sx(5)), (x + sx(18), y + sx(40))], w=7)
    ell(d, [x - sx(30), y + sx(28), x + sx(30), y + sx(58)], (150, 112, 74), w=4)
    for a_ in (-1, 1):                                                                    # "rub" marks
        line(d, [(x + a_ * sx(45), y + sx(60)), (x + a_ * sx(60), y + sx(75))], w=3, col=TERRA)


# ---------- slide 3: grandma's garden or a farmer ----------
def garden_vs_field():
    im = paper(); d = ImageDraw.Draw(im)
    ground = sx(640)
    mid = W // 2
    # right: grandma's garden
    d.rectangle([mid, ground, W, H], fill=(226, 214, 186))
    line(d, [(mid + sx(40), ground), (W - sx(40), ground)], w=5)
    for k in range(9):                                     # picket fence
        fx = mid + sx(90 + k * 90)
        poly(d, [(fx, ground), (fx + sx(40), ground), (fx + sx(40), ground - sx(130)), (fx + sx(20), ground - sx(160)), (fx, ground - sx(130))], (250, 248, 240), w=4)
    line(d, [(mid + sx(70), ground - sx(90)), (W - sx(70), ground - sx(90))], w=5)
    fx = mid + sx(330)                                     # sunflower
    line(d, [(fx, ground), (fx, ground - sx(290))], w=8, col=GREEN, amp=1)
    ell(d, [fx - sx(10), ground - sx(170), fx + sx(80), ground - sx(130)], LEAF, w=4)
    for t in range(12):
        a_ = 2 * math.pi * t / 12
        px, py = fx + sx(62) * math.cos(a_), ground - sx(320) + sx(62) * math.sin(a_)
        ell(d, [px - sx(26), py - sx(26), px + sx(26), py + sx(26)], OCHRE, w=3)
    ell(d, [fx - sx(42), ground - sx(362), fx + sx(42), ground - sx(278)], BROWN, w=4)
    px_ = mid + sx(640)                                    # flower pot
    poly(d, [(px_ - sx(70), ground - sx(120)), (px_ + sx(70), ground - sx(120)), (px_ + sx(50), ground), (px_ - sx(50), ground)], TERRA)
    for k in (-35, 0, 35):
        line(d, [(px_ + sx(k), ground - sx(120)), (px_ + sx(k * 1.4), ground - sx(200))], w=5, col=GREEN)
        ell(d, [px_ + sx(k * 1.4) - sx(18), ground - sx(225), px_ + sx(k * 1.4) + sx(18), ground - sx(190)], (230, 120, 140), w=3)
    # left: the farmer's field
    d.rectangle([0, ground, mid, H], fill=(233, 222, 196))
    line(d, [(sx(40), ground), (mid - sx(40), ground)], w=5)
    for r in range(5):                                     # rows going to the horizon
        y = ground - sx(40 + r * 32)
        for c in range(12 - r):
            cx = sx(70 + r * 30) + c * sx(70 - r * 4)
            if cx > mid - sx(70):
                break
            ell(d, [cx - sx(22 - r * 3), y - sx(22 - r * 3), cx + sx(22 - r * 3), y + sx(10 - r)], LEAF if (c + r) % 2 else GREEN, w=3)
    tx = sx(760)                                           # price tag on a stake
    line(d, [(tx, ground + sx(30)), (tx, ground - sx(300))], w=10, col=WOOD, amp=1)
    poly(d, [(tx - sx(10), ground - sx(380)), (tx + sx(110), ground - sx(380)), (tx + sx(150), ground - sx(330)), (tx + sx(110), ground - sx(280)), (tx - sx(10), ground - sx(280))], (250, 236, 200))
    d.ellipse([tx + sx(105), ground - sx(340), tx + sx(125), ground - sx(320)], fill=INK)
    ell(d, [tx + sx(10), ground - sx(370), tx + sx(80), ground - sx(290)], OCHRE, w=4)   # coin
    # dashed divider
    for k in range(0, 400, 40):
        line(d, [(mid, sx(230 + k)), (mid, sx(250 + k))], w=4, amp=1)
    im.resize((W // S, H // S), Image.LANCZOS).save(OUT + '/ig-garden-field.jpg', quality=92)


# ---------- slide 4: the cost card ----------
def cost_card():
    im = paper(); d = ImageDraw.Draw(im)
    # tray of 30 seedlings (6 x 5) on the left
    x0, y0, cw = sx(90), sx(360), sx(110)
    poly(d, [(x0 - sx(30), y0 - sx(40)), (x0 + 6 * cw + sx(10), y0 - sx(40)), (x0 + 6 * cw + sx(10), y0 + 5 * sx(100)), (x0 - sx(30), y0 + 5 * sx(100))], (110, 120, 130))
    for r in range(5):
        for c in range(6):
            cx, cy = x0 + c * cw + sx(30), y0 + r * sx(100) + sx(30)
            d.ellipse([cx - sx(40), cy - sx(20), cx + sx(40), cy + sx(40)], fill=(120, 90, 60))
            line(d, [(cx, cy + sx(10)), (cx, cy - sx(25))], w=4, col=GREEN)
            ell(d, [cx - sx(34), cy - sx(45), cx, cy - sx(20)], LEAF, w=3)
            ell(d, [cx, cy - sx(50), cx + sx(34), cy - sx(25)], LEAF, w=3)
    # a paper receipt on the right, lower half (text is placed on it by the slide)
    rx0, ry0, rx1, ry1 = sx(1130), sx(520), sx(1830), sx(1010)
    zig = [(rx0 + k * sx(35), ry1 + (sx(18) if k % 2 else 0)) for k in range(int((rx1 - rx0) / sx(35)) + 1)]
    poly(d, [(rx0, ry0), (rx1, ry0)] + [(rx1, ry1)] + zig[::-1], (255, 253, 246), w=5)
    for y in (ry0 + sx(160), ry0 + sx(320)):
        for k in range(0, rx1 - rx0 - sx(60), sx(30)):
            line(d, [(rx0 + sx(30) + k, y), (rx0 + sx(45) + k, y)], w=3, col=(150, 150, 150), amp=0.5)
    im.resize((W // S, H // S), Image.LANCZOS).save(OUT + '/ig-cost-card.jpg', quality=92)


# ---------- slide 5: up to 40% of the harvest lost ----------
def crates():
    im = paper(); d = ImageDraw.Draw(im)
    # crates on the left half: 2 rows x 5
    cw, ch = sx(150), sx(110)
    x0, y0 = sx(70), sx(420)
    bad = {0, 1, 5, 6}  # 4 of 10, the ones on the far left
    for r in range(2):
        for c in range(5):
            x = x0 + c * (cw + sx(18)); y = y0 + r * (ch + sx(120))
            k = r * 5 + c
            # lettuce heads peeking out
            for j in range(3):
                lx = x + sx(30 + j * 45)
                col = (150, 120, 70) if k in bad else (LEAF if j % 2 else GREEN)
                ell(d, [lx - sx(34), y - sx(48), lx + sx(34), y + sx(14)], col, w=4)
                if k in bad:
                    for _ in range(3):
                        bx, by = lx + sx(R.uniform(-18, 18)), y - sx(R.uniform(5, 35))
                        d.ellipse([bx - sx(5), by - sx(5), bx + sx(5), by + sx(5)], fill=(90, 60, 35))
            poly(d, [(x, y), (x + cw, y), (x + cw, y + ch), (x, y + ch)], WOOD)
            for s in (0.33, 0.66):
                line(d, [(x + sx(6), y + ch * s), (x + cw - sx(6), y + ch * s)], w=3)
            if k in bad:  # a caterpillar on the bad crates
                cx, cy = x + cw - sx(30), y + ch - sx(20)
                for t in range(5):
                    ell(d, [cx - sx(14) - t * sx(16), cy - sx(14), cx + sx(14) - t * sx(16), cy + sx(14)], (150, 190, 90), w=3)
    beetle(d, sx(250), sx(235))
    # ink bracket under the 4 bad crates
    by = y0 + 2 * ch + sx(150)
    line(d, [(x0, by - sx(20)), (x0, by), (x0 + 2 * (cw + sx(18)) - sx(18), by), (x0 + 2 * (cw + sx(18)) - sx(18), by - sx(20))], w=5, col=TERRA)
    im.resize((W // S, H // S), Image.LANCZOS).save(OUT + '/ig-crates.jpg', quality=92)


costs(); garden_vs_field(); cost_card(); crates()
