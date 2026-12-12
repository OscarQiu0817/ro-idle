"""原作小地圖轉成遊戲用的小圖（使用者 2026-12-12：小地圖底圖用原作地圖）。

用法：
  python scripts/gen_minimaps.py <小地圖資料夾> <輸出資料夾> [地圖 id ...]

<小地圖資料夾> 是用戶端解出來的 `유저인터페이스/map`（一張圖一個 .bmp，檔名＝地圖 id）。
沒給地圖 id 就轉 js/world_data.js 裡出現的全部地圖。
輸出：<輸出資料夾>/<id>.webp（192×192，洋紅與純黑邊框變透明），
以及 js/minimap_box.js：MINIMAP_BOX[id] = [x0, y0, x1, y1]，
圖裡實際有地圖內容的範圍（0～1），遊戲把族群範圍、城鎮範圍對到這一塊；
MINIMAP_WARPS[id][目的地] = [[u, v], ...]：往那張圖的傳點在小地圖上的位置（0～1）。

傳點座標取自 rAthena 傳點腳本（<傳點資料夾>，可給多個，用 --warps 指定），座標單位是格、y 軸朝上。
地圖的格數不在資料裡，用小地圖上烘進去的紅點（就是出口傳點）反推：
橫、直各自找一個格數，讓紅點跟傳點座標最對得上，再把每個傳點吸到最近的紅點。
"""
import glob
import json
import os
import re
import sys

from PIL import Image

SIZE = 192


def is_border(p):
    r, g, b = p[:3]
    return (r > 240 and g < 20 and b > 240) or (r < 8 and g < 8 and b < 8)


def red_dots(im):
    """小地圖上的紅點（出口）中心，0～1"""
    w, h = im.size
    px = im.load()
    seen = set()
    dots = []
    for y in range(h):
        for x in range(w):
            if (x, y) in seen:
                continue
            r, g, b = px[x, y][:3]
            if not (r > 200 and g < 60 and b < 60):
                continue
            stack, pts = [(x, y)], []
            seen.add((x, y))
            while stack:
                cx, cy = stack.pop()
                pts.append((cx, cy))
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in seen:
                        r2, g2, b2 = px[nx, ny][:3]
                        if r2 > 200 and g2 < 60 and b2 < 60:
                            seen.add((nx, ny))
                            stack.append((nx, ny))
            if 6 <= len(pts) <= 200:
                dots.append((sum(p[0] for p in pts) / len(pts) / w, sum(p[1] for p in pts) / len(pts) / h))
    return dots


def fit_axis(coords, targets, flip):
    """找格數 n，讓 coords/n（flip 時 1 - coords/n）最貼近 targets；回傳 (n, 平均誤差)"""
    best = (None, 9)
    lo = max(coords) + 1
    for n in range(int(lo), 520):
        err = 0
        for t in targets:
            err += min(abs((1 - c / n if flip else c / n) - t) for c in coords)
        err /= len(targets)
        if err < best[1]:
            best = (n, err)
    return best


def warp_spots(mid, warps, dots):
    """這張圖每個出口的位置（0～1）。對不上（沒紅點、誤差太大）回 None"""
    ws = warps.get(mid)
    if not ws or not dots:
        return None
    xs = [w[0] for w in ws]
    ys = [w[1] for w in ws]
    W, ex = fit_axis(xs, [d[0] for d in dots], False)
    H, ey = fit_axis(ys, [d[1] for d in dots], True)
    if not W or not H:
        return None
    out = {}
    for x, y, dest in ws:
        u, v = x / W, 1 - y / H
        # 吸到最近的紅點上（城鎮的紅點畫在城門口，跟傳點座標差一點）；附近沒紅點的是進室內的小門，不要
        d = min(dots, key=lambda p: (p[0] - u) ** 2 + (p[1] - v) ** 2)
        if ((d[0] - u) ** 2 + (d[1] - v) ** 2) ** 0.5 > 0.15:
            continue
        u, v = round(d[0], 3), round(d[1], 3)
        if [u, v] not in out.setdefault(dest, []):   # 兩份傳點腳本常重複
            out[dest].append([u, v])
    return out or None


def load_warps(dirs):
    warps = {}
    for d in dirs:
        for f in glob.glob(os.path.join(d, '**', '*.txt'), recursive=True):
            for line in open(f, encoding='utf-8', errors='ignore'):
                m = re.match(r'^([a-z0-9_@\-]+),(\d+),(\d+),\d+\s+warp2?\s+\S+\s+\d+,\d+,([a-z0-9_@\-]+),', line.strip(), re.I)
                if m:
                    warps.setdefault(m.group(1).lower(), []).append((int(m.group(2)), int(m.group(3)), m.group(4).lower()))
    return warps


def convert(src, out_dir, mid):
    im = Image.open(src).convert('RGBA')
    dots = red_dots(im)
    w, h = im.size
    px = im.load()
    x0, y0, x1, y1 = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            if is_border(px[x, y]):
                px[x, y] = (0, 0, 0, 0)
            else:
                x0, y0, x1, y1 = min(x0, x), min(y0, y), max(x1, x), max(y1, y)
    if x1 < 0:
        return None
    im.resize((SIZE, SIZE), Image.LANCZOS).save(os.path.join(out_dir, mid + '.webp'), quality=72, method=6)
    return [round(x0 / w, 3), round(y0 / h, 3), round((x1 + 1) / w, 3), round((y1 + 1) / h, 3)], dots


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    args = sys.argv[1:]
    warp_dirs = []
    while '--warps' in args:
        i = args.index('--warps')
        warp_dirs.append(args[i + 1])
        del args[i:i + 2]
    src_dir, out_dir = args[0], args[1]
    ids = [a.lower() for a in args[2:]]
    warps = load_warps(warp_dirs)
    if not ids:
        here = os.path.dirname(os.path.abspath(__file__))
        txt = open(os.path.join(here, '..', 'js', 'world_data.js'), encoding='utf-8').read()
        ids = sorted(set(re.findall(r'"id":\s*"([a-z0-9_@\-]+)"', txt)))
    files = {f[:-4].lower(): f for f in os.listdir(src_dir) if f.lower().endswith('.bmp')}
    os.makedirs(out_dir, exist_ok=True)
    idx_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'js', 'minimap_box.js')
    box, spots = {}, {}
    if os.path.exists(idx_path):   # 分批轉的時候保留之前的
        txt = open(idx_path, encoding='utf-8').read()
        m = re.search(r'MINIMAP_BOX = (\{.*?\});', txt, re.S)
        if m:
            box = json.loads(m.group(1))
        m = re.search(r'MINIMAP_WARPS = (\{.*?\});', txt, re.S)
        if m:
            spots = json.loads(m.group(1))
    n = 0
    for mid in ids:
        if mid not in files:
            continue
        r = convert(os.path.join(src_dir, files[mid]), out_dir, mid)
        if r:
            box[mid] = r[0]
            sp = warp_spots(mid, warps, r[1])
            if sp:
                spots[mid] = sp
            else:
                spots.pop(mid, None)
            n += 1
    with open(idx_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* 由 scripts/gen_minimaps.py 產生：原作小地圖裡有地圖內容的範圍（0～1）。不要手改 */\n')
        f.write('const MINIMAP_BOX = ' + json.dumps(box, separators=(',', ':'), sort_keys=True) + ';\n')
        f.write('const MINIMAP_WARPS = ' + json.dumps(spots, separators=(',', ':'), sort_keys=True) + ';\n')
    print('轉了', n, '張，索引共', len(box), '張，有傳點位置', len(spots), '張')


if __name__ == '__main__':
    main()
