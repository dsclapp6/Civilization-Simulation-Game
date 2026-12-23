"""Imports the CC-BY-SA clothes, armour and helmets into the game's wardrobe (docs/OUTFITS.md).

    python tools/outfits/import_outfits.py <folder with the sources> [output folder, default public/outfits]

The sources are not in this repository. They are, under <folder>:
    mill/...  github.com/0ADMods/millenniumad, its art/ folder (the textures and helmet models named below)
Needs Pillow and numpy. Every picture is cropped and resampled from the source body's texture layout onto the wardrobe's own
(src/assets/characters/outfit/layout.ts), and its painted reds, yellows and blues become two dye channels, so one picture can
wear any colours. Output (CC-BY-SA 3.0, as the sources): imported_colour.png, imported_mask.png, imported.json.
"""
import json, os, site, sys
sys.dont_write_bytecode = True
sys.path.append(site.getusersitepackages()); sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import dae

W, H = 128, 256
# x, y, width, height: keep in step with layout.ts (tests/assets/characters/outfit.test.ts checks)
RECT = dict(body=(0, 0, 128, 160), leg=(0, 160, 48, 96), arm=(48, 160, 40, 96), boot=(88, 160, 40, 32), shoe=(88, 192, 40, 24))
BELT = 64
SRC, OUT = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else 'public/outfits')
SK = SRC + '/mill/textures/skins/skeletal/'; PR = SRC + '/mill/textures/skins/props/'

lin = lambda s: np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
srgb = lambda l: np.where(l <= .0031308, l * 12.92, 1.055 * np.maximum(l, 1e-9) ** (1 / 2.4) - .055)
lum = lambda a: a @ np.array([.2126, .7152, .0722])

def hsv(a):
    mx, mn = a.max(-1), a.min(-1); d = mx - mn + 1e-9; r, g, b = a[..., 0], a[..., 1], a[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, np.where(mx > 0, (mx - mn) / (mx + 1e-9), 0), mx

def near(h, c, tol): return np.abs((h - c + 180) % 360 - 180) < tol

def size(a, w, h):
    """Area-averaged resize of a float picture (any number of channels)."""
    a = np.atleast_3d(a)
    return np.stack([np.asarray(Image.fromarray(a[..., k].astype(np.float32), 'F').resize((w, h), Image.BOX if a.shape[0] >= h and a.shape[1] >= w else Image.BILINEAR)) for k in range(a.shape[2])], -1)

def crisp(a, k=.55):
    """A light unsharp mask, so the small picture keeps its lines."""
    p = np.pad(a, ((1, 1), (1, 1), (0, 0)), 'edge')
    m = sum(p[1 + dy:p.shape[0] - 1 + dy, 1 + dx:p.shape[1] - 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1)) / 9
    return np.clip(a + (a - m) * k, 0, 1)

# name, picture, body kind, dye A hue, dye B hue, metal regions
TUNIC, ROBE, GOWN = 'tunic', 'robe', 'gown'
RED, YEL, BLU, PUR, GOLD = (0, 22), (45, 16), (200, 30), (315, 40), (40, 12)
OUTFITS = [
    ('shirt', 'norse/basic/shirt2a', TUNIC, None, None, ''),
    ('tunic_tablet', 'norse/advanced/dyed/dyed1a', TUNIC, RED, YEL, ''),
    ('tunic_frank', 'caro/advanced/dyed/dyed1b', TUNIC, RED, BLU, ''),
    ('tunic_plain', 'caro/basic/dyed/dyed1b', TUNIC, RED, None, ''),
    ('gambeson_pale', 'norse/advanced/dyed/padded1a', TUNIC, RED, YEL, ''),
    ('gambeson_brown', 'norse/advanced/padded1a', TUNIC, None, None, ''),
    ('gambeson_studded', 'norse/advanced/padded6a', TUNIC, None, YEL, ''),
    ('mail', 'norse/elite/chainmail1a', TUNIC, None, None, 'body arm'),
    ('mail_dark', 'caro/elite/chainmail1b', TUNIC, None, None, 'body arm'),
    ('mail_quilt', 'norse/elite/chainmail5a', TUNIC, None, None, ''),
    ('mail_pteruges', 'byza/elite/chainmail_pteruges1a', TUNIC, None, None, 'body'),
    ('scale', 'caro/elite/scale1a', TUNIC, None, None, 'body arm'),
    ('scale_harness', 'byza/elite/scale1a', TUNIC, RED, None, 'body arm'),
    ('mail_scale', 'caro/elite/chainmail_scale1b', TUNIC, None, None, 'body arm'),
    ('lamellar', 'byza/elite/lamellar1a', TUNIC, None, None, 'body arm'),
    ('lamellar_gilt', 'byza/elite/lamellar1b', TUNIC, None, None, 'body arm'),
    ('lamellar_mail', 'byza/elite/chainmail_lamellar1a_geared', TUNIC, None, None, 'body arm leg'),
    ('basileus', 'byza/hero/basileus', TUNIC, (265, 25), None, 'body'),
    ('robe_royal', 'caro/hero/royal_dress1', ROBE, GOLD, PUR, ''),
    ('robe_priest', 'caro/etc/healer/caro_priest', ROBE, None, None, ''),
    ('gown_frank', 'caro/etc/female/caro_female1b', GOWN, RED, BLU, ''),
    ('gown_norse', 'norse/female/norse_female01', GOWN, (0, 14), None, ''),
]

# riding boots for every outfit: the leather leggings of one of the sources
_b = np.asarray(Image.open(SK + 'byza/elite/lamellar1a.png').convert('RGB').resize((512, 512))).astype(np.float32) / 255
BOOTS = np.dstack([_b[4:124, 86:168].transpose(1, 0, 2), np.zeros((82, 120, 3), np.float32)])

def outfit(name, pic, kind, hueA, hueB, metal):
    im = Image.open(SK + pic + '.png').convert('RGBA').resize((512, 512))
    s = np.asarray(im).astype(float) / 255; rgb, al = s[..., :3].copy(), s[..., 3]
    v, u = np.mgrid[0:512, 0:512] / 512.0
    h, sat, val = hsv(rgb)
    band = v > .252
    # the bare throat in the neckline becomes a linen undershirt (people have their own skin colours)
    cx = (.36, .853) if kind == GOWN else (0., .5, 1.)
    neck = np.zeros_like(u, bool)
    for c in cx: neck |= ((u - c) / .118) ** 2 + ((v - .25) / (.13 if kind == GOWN else .1)) ** 2 < 1
    skin = neck & band & near(h, 16, 24) & (sat > .16) & (val > .32)
    if skin.any(): rgb[skin] = np.array([.80, .76, .68]) * (.86 + .14 * (np.indices(u.shape).sum(0)[skin, None] // 6 % 2))
    A = np.clip(1.25 - al * 1.25, 0, 1) > .5
    if hueA: A |= near(h, *hueA) & (sat > .34) & ~skin & (v < 1)
    B = np.zeros_like(A)
    if hueB: B = near(h, *hueB) & (sat > .38) & ~skin & ~A
    # belts, straps, purses and shoes are leather: dull browns stay as painted
    lea = near(h, 26, 20) & (sat < .62) & (val < .55)
    A &= ~lea | (al < .5); B &= ~lea
    legs = (v <= .25) & (u < .333); shoe = (v <= .25) & (u >= .333) & (u < .5); arms = (v <= .25) & (u >= .5) & (u < .875)
    if kind == TUNIC: A |= legs & (sat < .16) & (val > .5) & (name != 'lamellar_mail')
    A &= ~shoe; B &= ~shoe
    met = np.zeros_like(A)
    if 'body' in metal: met |= band & (sat < .3) & ~skin
    if 'arm' in metal: met |= arms & (sat < .3)
    if 'leg' in metal: met |= legs & (sat < .3) & (val > .2)
    if 'gilt' in name or name == 'basileus': met |= band & near(h, 40, 14) & (sat > .5) & (val > .45)
    met &= ~A & ~B
    # dyed cloth keeps its folds and weave as light and shade around a fixed mean, the dye gives the colour
    for m in (A, B):
        for reg in (band, legs, arms):
            q = m & reg
            if q.sum() < 40: continue
            L = lum(lin(rgb[q])); L = np.clip(.4 * (L / max(1e-3, L.mean())) ** .9, .03, 1)
            rgb[q] = srgb(L)[:, None]
    full = np.dstack([rgb, A, B, met]).astype(np.float32)
    out = np.zeros((H, W, 6), np.float32)
    px = lambda t: int(round(t * 512))
    def put(key, a):
        x, y, w, hh = RECT[key]; a = size(a, w, hh); a[..., :3] = crisp(a[..., :3]); out[y:y + hh, x:x + w] = a
    # body: the band around the trunk, rolled so the front lies in the middle; above the belt and below it apart
    b = full[px(.252):]
    if kind == GOWN:
        b = b[:, (np.arange(512) - 256 + px(.36)) % 512]
    belt = px(.655) - px(.252)
    top, low = b[:belt], b[belt:]
    if kind != TUNIC:
        st = full[2:px(.247), 2:px(.33)]
        if kind == ROBE: st = st.transpose(1, 0, 2)          # down the skirt runs along u
        st = st[:, ::-1] if kind == ROBE else st
        half = size(st, 256, int(len(low) * .97)); low = np.concatenate([low, np.concatenate([half, half[:, ::-1]], 1)[:, (np.arange(512) + 256) % 512]])
    x, y, w, hh = RECT['body']
    for part, y0, y1 in ((top, 0, BELT), (low, BELT, hh)):
        a = size(part, w, y1 - y0); a[..., :3] = crisp(a[..., :3]); out[y0:y1] = a
    # limbs: half wraps, back (left edge) to front (right edge); the game mirrors them round the limb, so they have no seam
    leg = full[2:px(.247), 2:px(.33)].transpose(1, 0, 2); arm = full[2:px(.247), px(.505):px(.87)].transpose(1, 0, 2)
    if kind == TUNIC: put('leg', leg)
    else:
        plain = np.zeros((64, 64, 6), np.float32); plain[..., :3] = srgb(np.array(.4)) * (.94 + .06 * (np.indices((64, 64)).sum(0)[..., None] % 2)); plain[..., 3] = 1
        put('leg', plain)
    put('arm', arm); put('shoe', full[4:px(.24), px(.345):px(.485)].transpose(1, 0, 2)); put('boot', BOOTS)
    return out

def cloak(pic, dye):
    s = np.asarray(Image.open(PR + pic + '.png').convert('RGBA')).astype(float) / 255
    n = len(s); rgb = s[int(n * .43):int(n * .96), 18:110, :3].copy(); L = lum(lin(rgb))       # the cloth below the neck hole
    if dye: rgb = np.repeat(srgb(np.clip(.4 * (L / L.mean()) ** 1.2, .03, 1))[..., None], 3, -1)
    else: rgb = srgb(np.clip(((L / L.mean()) ** .6)[..., None] * np.array([.125, .088, .058]), 0, 1)) # a shaggy brown pelt
    f = np.dstack([rgb, np.full(L.shape, float(dye)), np.zeros(L.shape), np.zeros(L.shape)]).astype(np.float32)
    out = np.zeros((H, W, 6), np.float32); out[:160] = size(f, 128, 160); out[:160, :, :3] = crisp(out[:160, :, :3])
    out[160:] = out[40:136]
    return out

def fur(pic, tint):
    s = np.asarray(Image.open(PR + pic + '.png').convert('RGB').resize((96, 96), Image.BOX)).astype(float) / 255
    L = np.clip(lum(lin(s)), 0, 1); L = (L / L.mean()) ** .7
    rgb = srgb(np.clip(L[..., None] * lin(np.array(tint)), 0, 1))
    t = np.tile(np.concatenate([np.concatenate([rgb, rgb[:, ::-1]], 1), np.concatenate([rgb[::-1], rgb[::-1, ::-1]], 1)]), (2, 1, 1))[:H, :W]
    return np.dstack([t, np.zeros((H, W, 3))]).astype(np.float32)

# name, model, picture, tint of the metal (None: as painted)
HELMETS = [
    ('spangen', 'norse_helmet_a', 'norse_helmet'), ('spangen_mail', 'norse_helmet_b', 'norse_helmet_dark'), ('hersir', 'norse_helmet_hersir', 'norse_helmet_rusty'),
    ('huscarl', 'norse_helmet_huscarl', 'norse_helmet_huscarl'), ('shorwell', 'anglo_shorwell_helmet', 'anglo_shorwell_helmet'),
    ('coppergate', 'anglo_copper_gate_helmet', 'anglo_copper_gate_helmet'), ('sutton_hoo', 'anglo_sutton_hoo_helmet', 'anglo_sutton_hoo_helmet2'),
    ('ridge', 'byza_archer_helmet_basic', 'byzantine_archer_helmet_iron'), ('lamellar_helm', 'byza_helmet_basic', 'byzantine_helmet_iron'),
    ('frankish', 'caro_cavalry_helmet', 'caro_cavalry_helmet'), ('pointed', 'rus_helmet_a', 'norse_helmet'), ('crown_saxon', 'anglo_crown', 'anglo_crown'),
]

def helmets(first):
    """Helmet pictures two to a layer (128 x 128 each) and their models, y up, in the source's units, with the head bone at the origin."""
    layers, meta = [], []
    for i, (name, mesh, pic) in enumerate(HELMETS):
        P, T, _, _ = dae.load(f'{SRC}/mill/meshes/props/helmet/{mesh}.dae')
        im = Image.open(f'{PR}helmet/{pic}.png').convert('RGB'); s = np.asarray(im.resize((512, 512), Image.LANCZOS)).astype(float) / 255
        T = T % 1.0001; lo, hi = T.reshape(-1, 2).min(0), T.reshape(-1, 2).max(0); hi = np.maximum(hi, lo + .05)
        c = s[int(lo[1] * 511):int(np.ceil(hi[1] * 511)) + 1, int(lo[0] * 511):int(np.ceil(hi[0] * 511)) + 1]
        a = crisp(size(c, 128, 128))
        h, sat, val = hsv(a)
        # nothing on a helmet is dyed; the lot is metal but for strong reds and dull browns (linings and straps)
        met = ~(near(h, 5, 20) & (sat > .3))
        if name != 'crown_saxon': a = np.clip(srgb(lin(a) * (.30 / max(.05, float(np.median(lum(lin(a[lum(a) > .12]))))))), 0, 1) if name not in ('huscarl', 'coppergate') else np.clip(a * 1.25, 0, 1)
        else: a = np.clip(srgb(lin(a) * 2.6), 0, 1)
        lay = np.dstack([a, np.zeros((128, 128, 2)), met]).astype(np.float32)
        if i % 2 == 0: layers.append(np.zeros((H, W, 6), np.float32))
        layers[-1][(i % 2) * 128:(i % 2) * 128 + 128] = lay
        uv = (T - lo) / (hi - lo); uv[..., 1] = (uv[..., 1] * .98 + .01 + i % 2) / 2; uv[..., 0] = uv[..., 0] * .98 + .01
        key = np.round(np.concatenate([P.reshape(-1, 3), uv.reshape(-1, 2)], 1), 4)
        uq, inv = np.unique(key, axis=0, return_inverse=True)
        meta.append(dict(name=name, layer=first + len(layers) - 1, position=uq[:, :3].round(4).ravel().tolist(), uv=uq[:, 3:].round(4).ravel().tolist(), index=inv.ravel().tolist()))
    return layers, meta

names, layers = [], []
for o in OUTFITS: names.append(o[0]); layers.append(outfit(*o))
for n, p, d in (('cloak_wool', 'cape_player_bright', True), ('cloak_norse', 'cape_ivar', False)): names.append(n); layers.append(cloak(p, d))
for n, p, t in (('fur_brown', 'helmet/pelt2', (.42, .29, .19)), ('fur_grey', 'helmet/pelt', (.52, .50, .47))): names.append(n); layers.append(fur(p, t))
hl, hm = helmets(len(layers)); names += [f'helmets_{i}' for i in range(len(hl))]; layers += hl

COLS = 8; rows = (len(layers) + COLS - 1) // COLS
C = np.zeros((rows * H, COLS * W, 3), np.uint8); K = np.zeros_like(C)
for i, l in enumerate(layers):
    y, x = i // COLS * H, i % COLS * W
    C[y:y + H, x:x + W] = np.clip(l[..., :3] * 255 + .5, 0, 255); K[y:y + H, x:x + W] = (l[..., 3:] > .5) * 255
os.makedirs(OUT, exist_ok=True)
Image.fromarray(C).save(OUT + '/imported_colour.png', compress_level=9); Image.fromarray(K).save(OUT + '/imported_mask.png', compress_level=9)
json.dump(dict(licence='CC-BY-SA 3.0, see CREDITS.md', width=W, height=H, columns=COLS, belt=BELT, rects=RECT, layers=names, helmets=hm), open(OUT + '/imported.json', 'w'), separators=(',', ':'))
print(len(layers), 'layers', C.shape, [os.path.getsize(OUT + '/' + f) // 1024 for f in ('imported_colour.png', 'imported_mask.png', 'imported.json')], 'KB')
