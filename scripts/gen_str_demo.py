"""同一份 .str 特效的兩種做法（使用者 2026-11-14：暴風雪做兩版比較）

  python scripts/gen_str_demo.py [名稱=stormgust] [縮放=0.5] [烘焙fps=20]

  A 預先轉圖：照關鍵格離線畫完整段，存成一張 WebP 合圖
      → images/effects/skill/demo_<名稱>_baked.webp
  B 程式即時畫：只輸出關鍵格資料與貼圖，交給 js/str_player.js 用 WebGL 當場畫
      → images/effects/str/<名稱>.js、images/effects/tex/<貼圖>.png
  比較頁要的數字（格數、大小、錨點）→ proto/fx_demo_data.js

跟整批轉檔（gen_skill_fx.py 的 render_str）不同的地方：
  ・畫布照整段動畫的實際範圍開，不裁掉（整批那版固定 400×400，大範圍技會被切到）
  ・混色 5,7（SRC_ALPHA, DST_ALPHA）與 0,0 當加亮（不透明畫面上 DST_ALPHA＝1，等於加亮）
"""
import json
import math
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_skill_fx as G  # noqa: E402

NAME = sys.argv[1] if len(sys.argv) > 1 else 'stormgust'
SCALE = float(sys.argv[2]) if len(sys.argv) > 2 else 0.5
BAKE_FPS = int(sys.argv[3]) if len(sys.argv) > 3 else 20
ROOT = G.ROOT
STR_OUT = os.path.join(ROOT, 'images', 'effects', 'str')
TEX_OUT = os.path.join(ROOT, 'images', 'effects', 'tex')
BS = chr(92)


def tex_base(t):
    return t.replace(BS, '/').split('/')[-1]


def additive(key):
    return key['dst'] in (2, 7, 0)


def quad(key, sc):
    """回傳四角（貼圖左上、右上、左下、右下），以 STR 的 (320,320) 為原點、已乘縮放"""
    cx, cy = (key['pos'][0] - 320) * sc, (key['pos'][1] - 320) * sc
    xs, ys = key['xy'][0:4], key['xy'][4:8]
    a = math.radians(key['angle'])
    ca, sa = math.cos(a), math.sin(a)
    pts = [(cx + (x * ca - y * sa) * sc, cy + (x * sa + y * ca) * sc) for x, y in zip(xs, ys)]
    return [pts[0], pts[1], pts[3], pts[2]]


def main():
    fps, max_key, layers = G.read_str(os.path.join(G.TEX, NAME + '.str'))
    layers = [L for L in layers if L['keys'] and L['texs']]

    # ---------- B：關鍵格資料＋貼圖 ----------
    os.makedirs(STR_OUT, exist_ok=True)
    os.makedirs(TEX_OUT, exist_ok=True)
    tex_bytes = 0
    seen = set()
    out_layers = []
    for L in layers:
        names = []
        for t in L['texs']:
            base = tex_base(t)
            png = os.path.splitext(base)[0].lower() + '.png'
            names.append(png)
            if png in seen:
                continue
            seen.add(png)
            im = G.load_tex(t)
            if im is None:
                continue
            im.save(os.path.join(TEX_OUT, png), optimize=True)
            tex_bytes += os.path.getsize(os.path.join(TEX_OUT, png))
        keys = []
        for k in L['keys']:
            r = lambda v: round(v, 4)
            keys.append([k['frame'], k['type'], r(k['pos'][0]), r(k['pos'][1])] + [r(v) for v in k['xy']]
                        + [r(k['aniframe']), k['anitype'], r(k['delay']), r(k['angle'])] + [r(c) for c in k['color']]
                        + [1 if additive(k) else 0])
        out_layers.append({'tex': names, 'keys': keys})
    # 存成 .js（用 <script> 載入，單機雙擊開啟也讀得到；fetch 在 file:// 會被擋）
    str_path = os.path.join(STR_OUT, NAME + '.js')
    with open(str_path, 'w', encoding='utf-8') as f:
        f.write('(window.STR_DATA=window.STR_DATA||{})["%s"]=' % NAME
                + json.dumps({'fps': fps, 'maxKey': max_key, 'layers': out_layers}, separators=(',', ':')) + ';\n')
    import gzip
    str_gz = len(gzip.compress(open(str_path, 'rb').read()))

    # ---------- A：整段預先畫好 ----------
    step = fps / BAKE_FPS
    plan = []          # 每格：[(tex, corners, color, additive)]
    x0 = y0 = 1e9
    x1 = y1 = -1e9
    k = 0.0
    while k < max_key:
        ki = int(k)
        items = []
        for L in layers:
            key = G.str_key_at(L, ki)
            if not key:
                continue
            col = [max(0.0, min(1.0, c)) for c in key['color']]
            if col[3] <= 0.004:
                continue
            tex = G.load_tex(L['texs'][min(len(L['texs']) - 1, max(0, int(key['aniframe'])))])
            if tex is None:
                continue
            q = quad(key, SCALE)
            for (x, y) in q:
                x0, y0, x1, y1 = min(x0, x), min(y0, y), max(x1, x), max(y1, y)
            items.append((tex, q, col, additive(key)))
        plan.append(items)
        k += step
    pad = 2
    W, H = int(math.ceil(x1 - x0)) + pad * 2, int(math.ceil(y1 - y0)) + pad * 2
    ox, oy = -x0 + pad, -y0 + pad          # 原點（＝目標位置）在畫布上的座標
    frames = []
    for items in plan:
        canvas = Image.new('RGB', (W, H))
        for tex, q, col, add in items:
            G.draw_quad(canvas, tex, [(x + ox, y + oy) for x, y in q], col, add)
        frames.append(G.to_rgba(canvas))
    meta = {}
    out_name = 'demo_%s_baked' % NAME
    G.save(out_name, frames, (ox, oy), round(1000 / BAKE_FPS), meta, scale=1.0, quality=80)
    m = meta[out_name]
    baked_bytes = os.path.getsize(os.path.join(G.OUT, out_name + '.webp'))
    cols = m['cols']
    rows = math.ceil(m['n'] / cols)
    info = {
        'name': NAME, 'scale': SCALE, 'fps': fps, 'maxKey': max_key, 'seconds': round(max_key / fps, 2),
        'layers': len(layers),
        'baked': dict(m, file='images/effects/skill/%s.webp' % out_name, bytes=baked_bytes,
                      memBytes=cols * m['w'] * rows * m['h'] * 4, fps=BAKE_FPS),
        'runtime': {'str': 'images/effects/str/%s.js' % NAME, 'strBytes': os.path.getsize(str_path), 'strGzip': str_gz,
                    'texBytes': tex_bytes, 'texCount': len(seen),
                    'memBytes': sum(Image.open(os.path.join(TEX_OUT, p)).size[0] * Image.open(os.path.join(TEX_OUT, p)).size[1] * 4 for p in seen)},
    }
    with open(os.path.join(ROOT, 'proto', 'fx_demo_data.js'), 'w', encoding='utf-8') as f:
        f.write('/* 由 scripts/gen_str_demo.py 產生 */\nconst FX_DEMO = ' + json.dumps(info, ensure_ascii=False) + ';\n')
    print(json.dumps(info, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
