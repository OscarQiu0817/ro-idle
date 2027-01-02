"""把世界首領的 6 張點陣圖（透明底）縮回真正的點陣，做成戰鬥用的拼圖與頁面用的單張圖。
用法：python scripts/gen_world_boss_sprite.py <首領代號> <站立> <舉起> <打下> <大招> <受擊> <倒下>
輸出：images/mob_anim/wb_<代號>.png（一列 8 格，最後兩格是站立、吸氣）、images/monsters/wb_<代號>.png，並印出 WB_ANIM 要填的數字。
只給站立一張也可以：其他動作先用同一張頂著，用來看大小和風格。
前 5 張要同一個構圖（畫布大小可以不同、比例要一樣），身體照站立那張對齊，腳可以抬；倒下那張可以橫放，跟站立同一個構圖也行。"""
import math, sys
from PIL import Image, ImageFilter
bid, paths = sys.argv[1], sys.argv[2:8]
BASE = 960   # 先把前 5 張都縮放到同樣寬度

def load(p, fix):
    im = Image.open(p).convert('RGBA')
    return im.resize((BASE, round(im.height * BASE / im.width)), Image.LANCZOS) if fix and im.width != BASE else im
def edges(im, ax):
    w, h = im.size; g = im.convert('L').tobytes(); a = im.getchannel('A').tobytes(); n = w if ax == 0 else h; p = [0] * n; d = 1 if ax == 0 else w
    for y in range(0, h - 1, 2 if ax == 0 else 1):
        for x in range(0, w - 1, 1 if ax == 0 else 2):
            i = y * w + x
            if a[i] > 200 and a[i + d] > 200: p[x if ax == 0 else y] += abs(g[i] - g[i + d])
    return p
def wave(p, s):
    m = sum(p) / len(p); c = sum((v - m) * math.cos(2 * math.pi * i / s) for i, v in enumerate(p)); k = sum((v - m) * math.sin(2 * math.pi * i / s) for i, v in enumerate(p))
    return c * c + k * k, (math.atan2(k, c) / (2 * math.pi) * s) % s + 1
def grid(p, lo, hi):   # 一格多大
    return max((wave(p, s / 50)[0], s / 50) for s in range(int(lo * 50), int(hi * 50)))[1]
def shrink(im, s, ox, oy):
    """每一格取中間幾個像素的中間值；邊緣不混色才會銳利"""
    w, h = im.size; P = im.load(); i0, j0 = -1, -1; out = Image.new('RGBA', (int(w / s) + 3, int(h / s) + 3)); q = out.load(); lo, hi = s * .28, s * .72
    for j in range(out.height):
        for i in range(out.width):
            x0, y0 = ox + (i + i0) * s, oy + (j + j0) * s
            px = [P[x, y] for y in range(max(0, round(y0 + lo)), min(h, round(y0 + hi))) for x in range(max(0, round(x0 + lo)), min(w, round(x0 + hi)))]
            if not px: continue
            al = sum(p[3] for p in px) / len(px)
            if al < 50: continue
            px = sorted((p for p in px if p[3] > 20), key=lambda p: p[0] + p[1] + p[2]); m = px[len(px) // 2]
            q[i, j] = (*m[:3], 255 if al > 140 else 130)
    return out
def box(im): return im.getchannel('A').point(lambda v: 255 if v > 200 else 0).getbbox()

def match(a, c):   # c 要移幾格才跟站立的 a 疊得最齊（大部分身體沒動）
    A, C = a.load(), c.load()
    def cost(dx, dy):
        t = 0
        for y in range(0, a.height, 2):
            for x in range(0, a.width, 2):
                p = A[x, y]
                if p[3] < 200: continue
                u, v = x - dx, y - dy; q = C[u, v] if 0 <= u < c.width and 0 <= v < c.height else (0, 0, 0, 0)
                t += min(120, abs(p[0] - q[0]) + abs(p[1] - q[1]) + abs(p[2] - q[2])) if q[3] > 200 else 120
        return t
    return min(((cost(dx, dy), dx, dy) for dx in range(-4, 5) for dy in range(-4, 5)))[1:]

src = [load(p, n < 5) for n, p in enumerate(paths)]
SAME = len(src) == 6 and abs(src[5].width / src[5].height - src[0].width / src[0].height) < .01   # 倒下那張也是同一個構圖
if SAME: src[5] = load(paths[5], True)
s = grid(edges(src[0], 0), 5, 14); print('一格', s)
nat = []
for n, im in enumerate(src):
    if n == 5 and not SAME:   # 倒下那張的格子跟前面不一樣大，對不齊：改用平均縮小再銳化
        t = im.resize((round(im.width / s), round(im.height / s)), Image.BOX); a = t.getchannel('A').point(lambda v: 255 if v > 120 else 130 if v > 60 else 0)
        t = t.convert('RGB').filter(ImageFilter.UnsharpMask(1, 70, 0)).quantize(40, method=Image.MEDIANCUT, dither=Image.NONE).convert('RGBA'); t.putalpha(a); nat.append(t); continue
    ex, ey = edges(im, 0), edges(im, 1)
    nat.append(shrink(im, s, wave(ex, s)[1], wave(ey, s)[1]))
nat += [nat[0]] * (6 - len(nat))
def fray(im, left, right):   # 特效被畫布左右切平的地方散開，不留直線
    q = im.load(); x0, _, x1, _ = im.getbbox()
    for y in range(im.height):
        k = (y * 5 + y // 3) % 6
        for x in [*range(x0, x0 + k * left), *range(x1 - k * right, x1)]: q[x, y] = (0, 0, 0, 0)
for im, n in zip(src, nat):
    e = im.getchannel('A').point(lambda v: 255 if v > 200 else 0).getbbox()
    fray(n, e[0] == 0, e[2] == im.width)
stand = nat[0].crop(box(nat[0]))
b = [box(i) for i in nat]; cx = (b[0][0] + b[0][2]) // 2
off = [(0, 0)] + [match(nat[0], i) if i is not nat[0] else (0, 0) for i in nat[1:5]]; print('對齊', off)
if SAME: dx5 = match(nat[0].crop((0, 0, nat[0].width, b[0][3] // 2)), nat[5])[0]   # 左右照殼對齊，腳底貼地
pos = [(dx - cx, dy - b[0][3]) for dx, dy in off] + [(dx5 - cx, -b[5][3]) if SAME else (-(b[5][0] + b[5][2]) // 2, -b[5][3] - (2 if len(paths) > 1 else 0))]   # 腳底對齊
ext = [i.getbbox() for i in nat]; mid = -stand.height // 2
half = max(max(-(p[0] + e[0]), p[0] + e[2]) for p, e in zip(pos, ext)) + 1
tall = max(max(mid - (p[1] + e[1]), p[1] + e[3] - mid) for p, e in zip(pos, ext)) + 1
w, h = half * 2, tall * 2; foot = tall - mid
sheet = Image.new('RGBA', (w * 8, h))
for n, (m, p, e) in enumerate(zip(nat, pos, ext)): sheet.alpha_composite(m.crop(e), (n * w + half + p[0] + e[0], foot + p[1] + e[1]))
cut = round(stand.height * .6); breath = Image.new('RGBA', stand.size)   # 吸氣：腰以上往下一格
breath.paste(stand.crop((0, cut, stand.width, stand.height)), (0, cut)); breath.paste(stand.crop((0, 0, stand.width, cut - 1)), (0, 1))
for n, m in ((6, stand), (7, breath)): sheet.alpha_composite(m, (n * w + half + pos[0][0] + b[0][0], foot - stand.height))
sheet.save(f'images/mob_anim/wb_{bid}.png', optimize=True)
stand.resize((stand.width * 4, stand.height * 4), Image.NEAREST).save(f'images/monsters/wb_{bid}.png', optimize=True)
print(f"['{bid}', [{w}, {h}], [{half}, {foot}], [{stand.width}, {stand.height}]]")
