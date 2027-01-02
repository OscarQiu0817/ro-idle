"""把世界首領的 6 張綠底圖做成戰鬥用的拼圖與頁面用的單張圖。
用法：python scripts/gen_world_boss_sprite.py <首領代號> <站立> <舉起> <打下> <大招> <受擊> <倒下>
輸出：images/mob_anim/wb_<代號>.png（一列 6 格）、images/monsters/wb_<代號>.png，並印出 WB_ANIM 要填的數字。
前 5 張要同一個畫布、腳的位置一樣；倒下那張可以橫放，同樣的比例。"""
import sys
from PIL import Image
STAND = 460   # 站立的高度（畫面上最高 230，留兩倍給高解析度螢幕）
bid, paths = sys.argv[1], sys.argv[2:8]
src = [Image.open(p).convert('RGB') for p in paths]

def key(im, k):
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    bg = im.getpixel((3, 3)); full = bg[1] - max(bg[0], bg[2])
    out = []
    raw = im.tobytes()
    for r, g, b in zip(raw[::3], raw[1::3], raw[2::3]):
        ex = g - max(r, b)                       # 綠色多出來的量＝背景透出來多少
        a = 1 - min(1, max(0, (ex - 10) / (full * .86 - 10)))
        if a < .07: out.append((0, 0, 0, 0)); continue
        c = [min(255, max(0, (v - (1 - a) * w) / a)) for v, w in zip((r, g, b), bg)]
        if ex > -60: c[1] = min(c[1], c[0] * .6 + c[2] * .4)   # 去掉殘留的綠：火焰回到橘色、煙回到灰色
        out.append((*map(round, c), round(a * 255)))
    res = Image.new('RGBA', im.size); res.putdata(out); return res

def box(im): return im.getchannel('A').point(lambda v: 255 if v > 150 else 0).getbbox()
first = key(src[0], 1); x0, y0, x1, y1 = box(first)
k = STAND / (y1 - y0)
im = [key(s, k) for s in src]
b = [box(i) for i in im]
cx, foot = (b[0][0] + b[0][2]) / 2, b[0][3]
# 每張相對於腳底中心的位置；倒下那張自己置中、底邊對腳底再往上一點
pos = [(-cx, -foot)] * 5 + [(-(b[5][0] + b[5][2]) / 2, -b[5][3] - STAND * .03)]
ext = [i.getbbox() for i in im]
half = max(max(-(p[0] + e[0]), p[0] + e[2]) for p, e in zip(pos, ext)) + 2
mid = -(b[0][3] - b[0][1]) / 2                   # 格子上下以站立的身體為中心
tall = max(max(mid - (p[1] + e[1]), p[1] + e[3] - mid) for p, e in zip(pos, ext)) + 2
w, h = 2 * int(half + .99), 2 * int(tall + .99)
sheet = Image.new('RGBA', (w * 6, h))
for i, (m, p, e) in enumerate(zip(im, pos, ext)):
    sheet.alpha_composite(m.crop(e), (i * w + round(w / 2 + p[0] + e[0]), round(h / 2 - mid + p[1] + e[1])))
def save(i, path): i.quantize(256, method=Image.FASTOCTREE, dither=Image.FLOYDSTEINBERG).save(path, optimize=True)
save(sheet, f'images/mob_anim/wb_{bid}.png')
save(im[0].crop(ext[0]), f'images/monsters/wb_{bid}.png')
print(f"cell: [{w}, {h}], anchor: [{w // 2}, {round(h / 2 - mid)}], fit: [{b[0][2] - b[0][0]}, {b[0][3] - b[0][1]}]")
