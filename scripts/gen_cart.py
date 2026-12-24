"""手推車圖集：grf_ex/sprite/이팩트/손수레*.spr → images/cart/<款式>.png＋js/cart_index.js
   一列一個方向（官方動作順序：南、西南、西、西北、北、東北、東、東南），一欄一格走路動畫。
   款式 1～9 是官方改裝順序，10 是超級初學者的手推車。
   python scripts/gen_cart.py """
import hashlib, json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'lib'))
from ro_sprite import read_spr, read_act, render_motion
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPR = os.path.join(ROOT, 'grf_ex', 'sprite', '이팩트')
OUT = os.path.join(ROOT, 'images', 'cart')
SRC = {1: '손수레', **{i + 1: '손수레%d' % i for i in range(1, 9)}, 10: '슈노손수레'}

os.makedirs(OUT, exist_ok=True)
index = {}
for key, name in SRC.items():
    spr = read_spr(os.path.join(SPR, name + '.spr'))
    acts, _ = read_act(os.path.join(SPR, name + '.act'))
    rows = [[render_motion(m, spr, 256) for m in acts[d]] for d in range(8)]
    n = min(len(r) for r in rows)
    boxes = [im.getbbox() for r in rows for im, _ in r[:n]]
    l, t = min(b[0] for b in boxes), min(b[1] for b in boxes)
    r_, b_ = max(b[2] for b in boxes), max(b[3] for b in boxes)
    w, h = r_ - l, b_ - t
    ox, oy = rows[0][0][1]
    sheet = Image.new('RGBA', (w * n, h * 8), (0, 0, 0, 0))
    for y, row in enumerate(rows):
        for x, (im, _) in enumerate(row[:n]):
            sheet.alpha_composite(im.crop((l, t, r_, b_)), (x * w, y * h))
    path = os.path.join(OUT, '%d.png' % key)
    sheet.quantize(255, method=Image.Quantize.FASTOCTREE).save(path, optimize=True)
    v = hashlib.md5(open(path, 'rb').read()).hexdigest()[:8]
    index[key] = {'w': w, 'h': h, 'ax': ox - l, 'ay': oy - t, 'n': n, 'v': v}
    print(key, index[key], os.path.getsize(path))
with open(os.path.join(ROOT, 'js', 'cart_index.js'), 'w', encoding='utf-8', newline='\n') as f:
    f.write('/* 手推車圖集索引：scripts/gen_cart.py 產生，不要手改 */\nconst CART_ANIM = ' + json.dumps(index, separators=(',', ':')) + ';\n')
