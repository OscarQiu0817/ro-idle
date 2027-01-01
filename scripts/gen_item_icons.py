"""補道具圖示：客戶端的道具 .spr 第一格 → images/<分類>/<圖號>.png（24×24）。
   python scripts/gen_item_icons.py <清單.json> <道具 sprite 資料夾> [--check]
   清單：[{ "path": "images/items/1.png", "spr": "檔名.spr" }]；已經有的圖不覆蓋。
   跟現有的圖一模一樣的不另存，只列進別名（js/img_alias.js）。--check 只跟現有的圖比對，不寫檔 """
import json, os, re, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
from ro_sprite import read_spr
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = [a for a in sys.argv[1:] if a != '--check']
check = '--check' in sys.argv
if len(args) != 2:
    sys.exit(__doc__)
rows, src = json.load(open(args[0], encoding='utf-8')), args[1]


def icon(f):
    idx, rgba = read_spr(os.path.join(src, f))
    im = (idx or rgba)[0].convert('RGBA')
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            if px[x, y][0] > 250 and px[x, y][1] < 5 and px[x, y][2] > 250 or px[x, y][3] == 0:
                px[x, y] = (0, 0, 0, 0)   # 洋紅是透明色
    box = im.getbbox()
    if not box:
        return Image.new('RGBA', (24, 24))
    im = im.crop(box)
    if max(im.size) > 24:   # 少數比格子大，縮到放得下
        k = 24 / max(im.size)
        im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.Resampling.LANCZOS)
    out = Image.new('RGBA', (24, 24), (0, 0, 0, 0))
    out.paste(im, ((24 - im.width) // 2, (24 - im.height) // 2))
    return out


if check:
    same = diff = 0
    for r in rows:
        p = os.path.join(ROOT, r['path'])
        # 對齊外框再比：內容一樣、位置差一兩格不算不同
        a, b = (m.crop(m.getbbox() or (0, 0, 1, 1)) for m in (icon(r['spr']), Image.open(p).convert('RGBA')))
        b = b.resize(a.size) if abs(a.width - b.width) + abs(a.height - b.height) <= 2 else b
        pa, pb = a.tobytes(), b.tobytes()
        gap = sum(abs(x - y) for x, y in zip(pa, pb)) / max(1, len(pa)) if a.size == b.size else 999
        if gap < 25:
            same += 1
        else:
            diff += 1
            print('不同', r['path'], r['spr'], a.size, b.size, round(gap))
    sys.exit(print('一樣', same, '不同', diff))

alias_path = os.path.join(ROOT, 'js', 'img_alias.js')
text = open(alias_path, encoding='utf-8', newline='').read()
m = re.search(r'const IMG_ALIAS = (\{.*?\});', text, re.S)
alias = json.loads(m.group(1))
has = lambda p: os.path.exists(os.path.join(ROOT, p)) and os.path.getsize(os.path.join(ROOT, p)) > 0   # 0 位元組的壞檔要重做
known, made, linked, odd = {}, 0, 0, []
for d in sorted({os.path.dirname(r['path']) for r in rows}):
    for f in sorted(os.listdir(os.path.join(ROOT, d))):
        if f.endswith('.png') and os.path.getsize(os.path.join(ROOT, d, f)):
            im = Image.open(os.path.join(ROOT, d, f)).convert('RGBA')
            known.setdefault((im.size, im.tobytes()), d + '/' + f)
for r in rows:
    d, f = os.path.split(r['path'])
    if has(r['path']) or f in alias.get(d[7:], {}):
        continue
    if r.get('same'):   # 指定用另一張現有的圖
        alias.setdefault(d[7:], {})[f] = r['same'][7:]
        linked += 1
        continue
    im = icon(r['spr'])
    if im.size != (24, 24):
        odd.append((r['path'], im.size))
    key = (im.size, im.tobytes())
    if key in known:
        alias.setdefault(d[7:], {})[f] = known[key][7:]
        linked += 1
        continue
    im.save(os.path.join(ROOT, r['path']), optimize=True)
    known[key] = r['path']
    made += 1
open(alias_path, 'w', encoding='utf-8', newline='').write(text[:m.start(1)] + json.dumps(alias, ensure_ascii=False, separators=(',', ':')) + text[m.end(1):])
print('新圖', made, '別名', linked, '尺寸特別', odd[:20])
