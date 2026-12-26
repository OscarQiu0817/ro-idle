"""遠征用的場景物件、主角圖、特效與音效（只用專案裡的 grf_ex/ 與 images/）

  python scripts/gen_expedition_art.py

輸出 proto/expedition/art/：props.webp（合圖）＋ props.js（每個物件在合圖的位置）、player/（主角動作圖）、sfx/；
官方升級特效 angel、joblvup 轉成 images/effects/str/（js/str_player.js 播）。
樹、枯樹、松樹、石柱、岩石沒有現成的圖，用地板材質（images/maps/grf_floor）貼在圓塊上算出來。
"""
import json
import math
import os
import random
import re
import shutil
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'lib'))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
from ro_sprite import read_spr, read_act, render_motion  # noqa: E402

OUT = os.path.join(ROOT, 'proto', 'expedition', 'art')
FLOOR = os.path.join(ROOT, 'images', 'maps', 'grf_floor')
SPRITES = {   # 名稱: (資料夾, 檔名, 倍率)
    'chest': ('npc', '4_treasure_box', 1), 'woodbox': ('npc', '4_woodbox', 1), 'woodpile': ('npc', '4_woodpile', 1.1),
    'steelbox': ('npc', '4_steelbox', 1), 'statue': ('npc', '4_f_08_statue', 1.2), 'gargoyle': ('npc', '4_gargoyle_statue', 1.3),
    'seal': ('npc', '4_4job_sealstone', 1.2), 'flag': ('npc', '1_flag_lion', 0.75), 'tomb': ('npc', 'mob_tomb', 1.2),
    'bonfire': ('npc', '4_bonfire', 1), 'rune': ('npc', '4_runestone', 1.1), 'fence': ('npc', '4_ed_fence', 1.2),
    'flower': ('npc', '4_ep18_halfflower', 0.7), 'crystal': ('몬스터', 'purplestone', 1.3), 'rubble': ('몬스터', 'headstone0', 1.1),
    'plantg': ('몬스터', 'green_plant', 1), 'plantr': ('몬스터', 'red_plant', 1), 'planty': ('몬스터', 'yellow_plant', 1), 'planto': ('몬스터', 'blue_plant', 1),
    'mush': ('몬스터', 'red_mushroom', 1.1), 'mushb': ('몬스터', 'black_mushroom', 1.1), 'redtree': ('몬스터', 'summon_helltree', 1.2),
}


def sprite(folder, name, k):
    p = os.path.join(ROOT, 'grf_ex', 'sprite', folder, name)
    spr = read_spr(p + '.spr')
    acts, _ = read_act(p + '.act')
    im, _ = render_motion(acts[0][0], spr)
    im = im.crop(im.getbbox())
    return im if k == 1 else im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)


def tex(fid):
    f = [x for x in os.listdir(FLOOR) if x.startswith(fid)][0]
    return Image.open(os.path.join(FLOOR, f)).convert('RGB')


def lit(im, k):
    return im.point([min(255, int(i * k)) for i in range(256)] * 3)


def clump(t, r, light, rnd):
    """一團葉子：材質隨機取一塊，邊緣參差、左上亮右下暗"""
    d = r * 2
    x, y = rnd.randrange(256 - d), rnd.randrange(256 - d)
    im = t.crop((x, y, x + d, y + d))
    mask = Image.new('L', (d, d), 0)
    dr = ImageDraw.Draw(mask)
    pts = [(r + math.cos(a / 26 * 6.283) * r * rnd.uniform(.66, 1), r + math.sin(a / 26 * 6.283) * r * rnd.uniform(.66, 1)) for a in range(26)]
    dr.polygon(pts, fill=255)
    hi, lo = lit(im, light * 1.3), lit(im, light * 0.5)
    g = Image.radial_gradient('L').resize((d * 2, d * 2)).crop((int(d * .72), int(d * .8), int(d * .72) + d, int(d * .8) + d))
    return Image.composite(lo, hi, g.point(lambda v: min(255, int(v * 1.5)))), mask


def tree(seed, leaf, w=210, h=250, trunk='a67a0be2', tint=1.0):
    rnd = random.Random(seed)
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    bark = tex(trunk).resize((128, 128))
    m = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(m)
    cx = w // 2
    d.polygon([(cx - 9, h * .45), (cx + 9, h * .45), (cx + 12, h - 16), (cx + 24, h - 5), (cx + 6, h - 9), (cx - 3, h - 2), (cx - 8, h - 9), (cx - 24, h - 6), (cx - 13, h - 18)], fill=255)
    b = Image.new('RGB', (w, h))
    for x in range(0, w, 128):
        for y in range(0, h, 128):
            b.paste(bark, (x, y))
    shade = Image.linear_gradient('L').rotate(90).resize((40, h))
    s = Image.new('L', (w, h), 255)
    s.paste(shade, (cx - 20, 0))
    b = Image.composite(lit(b, .95), lit(b, .35), s)
    im.paste(b, (0, 0), m)
    t = tex(leaf)
    blobs = []
    for _ in range(95):
        a, q = rnd.uniform(0, 6.283), math.sqrt(rnd.random())
        x, y = cx + math.cos(a) * q * (w * .37), h * .37 + math.sin(a) * q * (h * .27)
        nx, ny = math.cos(a) * q, math.sin(a) * q
        light = 1.0 - ny * .5 - nx * .28
        blobs.append((-ny * .2 + rnd.uniform(0, .35) + (1 - q), x, y, light))
    blobs.sort()
    for _, x, y, light in blobs:
        r = rnd.randint(17, 30)
        c, cm = clump(t, r, max(.42, light) * tint, rnd)
        im.paste(c, (int(x - r), int(y - r)), cm)
    return im.crop(im.getbbox())


def pine(seed, leaf, snow=False):
    rnd = random.Random(seed)
    w, h = 170, 260
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle((w // 2 - 7, h - 50, w // 2 + 7, h - 4), fill=(70, 48, 32, 255))
    t, sn = tex(leaf), tex('e18bd3e5')
    for lv in range(17):
        y = h - 46 - lv * 12.5
        half = 74 * (1 - lv / 18) + 6
        n = max(3, int(half / 7))
        for i in range(n * 2 + 1):
            u = (i - n) / n
            r = 13 + int(5 * (1 - lv / 17))
            c, m = clump(sn if snow and rnd.random() < .38 and lv > 1 else t, r, (1.0 - u * .3) * (.72 + lv * .025), rnd)
            im.paste(c, (int(w / 2 + u * half - r), int(y + abs(u) * 9 - r)), m)
    return im.crop(im.getbbox())


def deadtree(seed):
    rnd = random.Random(seed)
    w, h = 190, 230
    m = Image.new('L', (w * 2, h * 2), 0)
    d = ImageDraw.Draw(m)

    def br(x, y, a, ln, wd):
        x2, y2 = x + math.cos(a) * ln, y + math.sin(a) * ln
        d.line((x, y, x2, y2), fill=255, width=max(2, int(wd)))
        d.ellipse((x2 - wd / 2, y2 - wd / 2, x2 + wd / 2, y2 + wd / 2), fill=255)
        if wd < 4:
            return
        for _ in range(2 if wd > 8 else 3):
            br(x2, y2, a + rnd.uniform(-.85, .85), ln * rnd.uniform(.6, .82), wd * rnd.uniform(.5, .72))
    br(w, h * 2 - 10, -1.57, 130, 34)
    d.polygon([(w - 17, h * 2 - 40), (w + 17, h * 2 - 40), (w + 44, h * 2 - 4), (w, h * 2 - 14), (w - 44, h * 2 - 4)], fill=255)
    m = m.resize((w, h), Image.LANCZOS)
    b = Image.new('RGB', (256, 256))
    b.paste(tex('0eb3d443'))
    b = b.crop((0, 0, w, h))
    edge = ImageChops.offset(m, 4, 2)
    b = Image.composite(lit(b, .5), lit(b, 1.25), edge.filter(ImageFilter.GaussianBlur(1)))
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    im.paste(b, (0, 0), m)
    return im.crop(im.getbbox())


def column(fid, height, broken, seed=1):
    """圓柱：材質按圓柱面展開，左上來光"""
    rnd = random.Random(seed)
    r, w = 24, 84
    h = height + 40
    t = tex(fid).load()
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    px = im.load()
    cx = w / 2

    def cyl(r0, y0, y1, top=True, jag=None):
        for x in range(w):
            u = (x + .5 - cx) / r0
            if abs(u) >= 1:
                continue
            nz = math.sqrt(1 - u * u)
            a = math.asin(u)
            drop = nz * r0 * .42
            li = max(.22, .3 + .85 * max(0, -u * .55 + nz * .6))
            ys = y0 + (jag[int((u + 1) * 7.99)] if jag else 0)
            for y in range(int(ys + (drop if top else -drop)), int(y1 + drop)):
                if 0 <= y < h:
                    c = t[int(a * r0 * 2.2) % 256, int(y * 2.0) % 256]
                    px[x, y] = tuple(min(255, int(v * li)) for v in c) + (255,)
            if top and not jag:
                for y in range(int(y0 - drop), int(y0 + drop)):
                    if 0 <= y < h:
                        c = t[(x * 3) % 256, (y * 6) % 256]
                        px[x, y] = tuple(min(255, int(v * 1.15)) for v in c) + (255,)
    jag = [rnd.randint(0, 26) for _ in range(16)] if broken else None
    cyl(r + 10, h - 30, h - 17)
    cyl(r, 22, h - 32, True, jag)
    if not broken:
        cyl(r + 9, 16, 30)
    return im.crop(im.getbbox())


def rock(fid, seed, w=110, h=84):
    """岩石：幾塊多面體疊起來，每面一個亮度"""
    rnd = random.Random(seed)
    im = Image.new('RGBA', (w * 2, h * 2), (0, 0, 0, 0))
    t = tex(fid).resize((512, 512))
    blocks = [(w, h * 2 - 8, w * .62, h * 1.45), (w * .5, h * 2 - 6, w * .4, h * .8), (w * 1.55, h * 2 - 4, w * .36, h * .62)]
    for bx, by, bw, bh in blocks:
        n = 9
        ring = [(bx + math.cos(i / n * 6.283) * bw * rnd.uniform(.82, 1.08), by - bh * .42 + math.sin(i / n * 6.283) * bh * .42 * rnd.uniform(.85, 1.05)) for i in range(n)]
        peak = (bx + rnd.uniform(-.2, .1) * bw, by - bh * rnd.uniform(.85, 1))
        mid = [((x * .5 + peak[0] * .5) + rnd.uniform(-6, 6), (y * .45 + peak[1] * .55) + rnd.uniform(-4, 4)) for x, y in ring]
        faces = []
        for i in range(n):
            j = (i + 1) % n
            a = (i + .5) / n * 6.283
            base = .72 - math.cos(a) * .3 - math.sin(a) * .16
            faces.append((math.sin(a), [ring[i], ring[j], mid[j], mid[i]], base * .8))
            faces.append((math.sin(a) + .1, [mid[i], mid[j], peak], base * 1.12))
        faces.sort(key=lambda f: f[0])
        for _, poly, li in faces:
            m = Image.new('L', im.size, 0)
            ImageDraw.Draw(m).polygon(poly, fill=255)
            im.paste(lit(t.crop((0, 0) + im.size), max(.3, li * rnd.uniform(.9, 1.1))), (0, 0), m)
    im = im.resize((w, h), Image.LANCZOS)
    return im.crop(im.getbbox())


def main():
    os.makedirs(OUT, exist_ok=True)
    ims = {k: sprite(*v) for k, v in SPRITES.items()}
    for i in range(3):
        ims['tree%d' % i] = tree(11 + i, 'ebc94136' if i != 1 else '4c679f09', tint=1.0 if i != 1 else .85)
    ims['treed'] = tree(31, '785e0f38', tint=1.25)
    ims['pine0'], ims['pine1'] = pine(3, '785e0f38'), pine(4, 'fb8974bc', True)
    ims['dead0'], ims['dead1'] = deadtree(5), deadtree(9)
    for k, f in (('g', 'dca3b3b3'), ('s', '6977fefa'), ('d', 'a702b01f')):
        ims['col' + k], ims['cob' + k] = column(f, 150, False), column(f, 78, True, 3)
    ims['rock0'], ims['rock1'], ims['rock2'] = rock('7a11945a', 1), rock('b7e65505', 5), rock('1acde2b3', 8)
    # 合圖：由高到低一列一列放
    W, x, y, row, pos = 1024, 0, 0, 0, {}
    order = sorted(ims, key=lambda k: -ims[k].height)
    for k in order:
        im = ims[k]
        if x + im.width > W:
            x, y, row = 0, y + row + 2, 0
        pos[k] = [x, y, im.width, im.height]
        x += im.width + 2
        row = max(row, im.height)
    sheet = Image.new('RGBA', (W, y + row), (0, 0, 0, 0))
    for k in order:
        sheet.paste(ims[k], tuple(pos[k][:2]))
    sheet.save(os.path.join(OUT, 'props.webp'), quality=88, method=6)
    with open(os.path.join(OUT, 'props.js'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* 自動產生：scripts/gen_expedition_art.py。物件名 → [x, y, 寬, 高]（art/props.webp，底邊＝腳底） */\nwindow.EXP_PROPS = %s;\n' % json.dumps(pos))
    # arena.js 用到的地板材質：前 8 碼 → 完整檔名
    arena = open(os.path.join(ROOT, 'proto', 'expedition', 'arena.js'), encoding='utf-8').read()
    ids = sorted(set(re.findall(r"(?:base|path|wall): '([0-9a-f]{8})'", arena)))
    floors = {i: [x for x in os.listdir(FLOOR) if x.startswith(i)][0][:-4] for i in ids}
    with open(os.path.join(OUT, 'props.js'), 'a', encoding='utf-8', newline='\n') as f:
        f.write('window.EXP_FLOORS = %s;\n' % json.dumps(floors))
    # 主角動作圖：data.js 用到的那幾張（images/player_anim 沒有進版本紀錄，線上會缺）
    data = open(os.path.join(ROOT, 'proto', 'expedition', 'data.js'), encoding='utf-8').read()
    os.makedirs(os.path.join(OUT, 'player'), exist_ok=True)
    names = sorted(set(re.findall(r'/([a-z0-9_]+)\.(?:png|webp)","anim":\{"cell"', ' '.join(re.findall(r'"sheet":"[^"]*","anim":\{"cell"', data)))))
    for n in names:
        Image.open(os.path.join(ROOT, 'images', 'player_anim', n + '.png')).convert('RGBA').save(os.path.join(OUT, 'player', n + '.webp'), lossless=True, method=6)
    os.makedirs(os.path.join(OUT, 'sfx'), exist_ok=True)
    shutil.copy(os.path.join(ROOT, 'grf_ex', 'wav', 'se_get_coin.wav'), os.path.join(OUT, 'sfx', 'coin.wav'))
    import gen_skill_fx
    for s in ('angel', 'joblvup'):
        print(s, gen_skill_fx.str_meta(s, .6))
    print('物件 %d、合圖 %s、主角 %d 張' % (len(ims), sheet.size, len(names)))


if __name__ == '__main__':
    main()
