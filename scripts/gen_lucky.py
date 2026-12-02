"""完全迴避的「LUCKY!!」泡泡（使用者 2026-12-02，比照官方）。
roBrowser：受擊動作 11（lucky dodge）在被打的人頭上播 msg.spr 第 3 組動作一次。
輸出橫排圖集 images/effects/lucky.png ＋每格大小／每格毫秒印在終端，填進 ui.js 的 LUCKY_FX。
用法：python scripts/gen_lucky.py"""
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'lib'))
from ro_sprite import read_spr, read_act, render_motion  # noqa: E402

D = os.path.join(ROOT, 'grf_ex', 'sprite', '이팩트')
spr = read_spr(os.path.join(D, 'msg.spr'))
acts, delays = read_act(os.path.join(D, 'msg.act'))
frames = [render_motion(m, spr, canvas=160)[0] for m in acts[3]]
box = None
for f in frames:
    b = f.getbbox()
    if b:
        box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
frames = [f.crop(box) for f in frames]
w, h = box[2] - box[0], box[3] - box[1]
sheet = Image.new('RGBA', (w * len(frames), h))
for i, f in enumerate(frames):
    sheet.alpha_composite(f, (i * w, 0))
out = os.path.join(ROOT, 'images', 'effects', 'lucky.png')
sheet.save(out, optimize=True)
print(f'{len(frames)} 格，每格 {w}x{h}，每格 {int(delays[3] * 25)}ms → {out}')
