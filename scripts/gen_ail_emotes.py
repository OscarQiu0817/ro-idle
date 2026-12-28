"""頭上的異常狀態動畫（使用者 2026-12-28，比照官方）：沉默的「…」、混亂轉圈眼、昏迷星星、睡眠 Zzz、詛咒死神。
輸出橫排圖集 images/effects/ail/<異常>.png，尺寸印在終端，填進 ui.js 的 AIL_EMOTE。
用法：python scripts/gen_ail_emotes.py"""
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'lib'))
from ro_sprite import read_spr, read_act, render_motion  # noqa: E402

FX = os.path.join(ROOT, 'grf_ex', 'sprite', '이팩트')
EMO = os.path.join(ROOT, 'grf_ex', 'sprite', '인간족')
OUT = os.path.join(ROOT, 'images', 'effects', 'ail')
# 異常：資料夾、檔名、動作、取哪幾格（表情頭尾的放大與淡出不要，才能一直循環）、縮放
SRC = {
    'silence': (EMO, 'emotion', 10, slice(3, 25), 1),
    'confusion': (EMO, 'emotion', 52, slice(3, 25), 1),
    'stun': (FX, 'status-stun', 0, slice(None), 1),
    'sleep': (FX, 'status-sleep', 0, slice(None), 1),
    'curse': (FX, 'status-curse', 0, slice(None), 0.5),
}
os.makedirs(OUT, exist_ok=True)
for key, (d, name, act, part, scale) in SRC.items():
    spr = read_spr(os.path.join(d, name + '.spr'))
    acts, delays = read_act(os.path.join(d, name + '.act'))
    frames = [render_motion(m, spr, canvas=300)[0] for m in acts[act][part]]
    boxes = [b for b in (f.getbbox() for f in frames) if b]
    box = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
    w, h = round((box[2] - box[0]) * scale), round((box[3] - box[1]) * scale)
    sheet = Image.new('RGBA', (w * len(frames), h))
    for i, f in enumerate(frames):
        sheet.alpha_composite(f.crop(box).resize((w, h), Image.NEAREST if scale == 1 else Image.LANCZOS), (i * w, 0))
    sheet.save(os.path.join(OUT, key + '.png'), optimize=True)
    print(f'{key}: {{ w: {w}, h: {h}, n: {len(frames)}, ms: {int(delays[act] * 25)} }}')
