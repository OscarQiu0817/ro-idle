"""轉生一轉的身體換色（使用者 2026-12-06：轉生後的一轉官方是另一套顏色，比對過是 1 號身體顏色檔）。
   拿原本的身體圖集（朝下 images/paperdoll/body_*.png、朝上 images/paperdoll/north/body_*.png），
   每一塊小圖比對出是 spr 的第幾張，換成 1 號顏色重畫後貼回同一個位置——矩形、動作資料都沿用原圖層，不另存。
   輸出 images/paperdoll/body_<職業>_h_<性別>.png、north/ 同名；圖層 key 是 body/<職業>_h/<性別>（js/paperdoll_upper.js 指過去）。
   python -X utf8 scripts/gen_upper_paperdoll.py """
import json, os, subprocess, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'lib'))
from ro_sprite import read_spr
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPR = os.path.join(ROOT, 'grf_ex', 'sprite', '인간족', '몸통')
PAL = os.path.join(ROOT, 'grf_ex', 'palette', '몸')
OUT = os.path.join(ROOT, 'images', 'paperdoll')
PAL_NO = 1
JOBS = {'novice': '초보자', 'swordsman': '검사', 'mage': '마법사', 'archer': '궁수', 'acolyte': '성직자', 'merchant': '상인', 'thief': '도둑'}
GENDERS = {'male': '남', 'female': '여'}


def rects():
    js = ("global.window={};require('./js/paperdoll_layers.js');const P=window.PAPERDOLL;"
          "require('./js/paperdoll_n/core.js');console.log(JSON.stringify(P.img))")
    return json.loads(subprocess.check_output(['node', '-e', js], cwd=ROOT))


def clean(im):
    """透明的像素顏色歸零（原圖集存檔時清掉了，比對前要一致）"""
    bg = Image.new('RGBA', im.size, (0, 0, 0, 0))
    bg.paste(im, (0, 0), im.getchannel('A'))
    return bg


def recolor(atlas_path, f, base_imgs, pal_imgs, out_path):
    base_imgs = [clean(im) for im in base_imgs]
    atlas = clean(Image.open(atlas_path).convert('RGBA'))
    out = atlas.copy()
    by_size = {}
    for i, im in enumerate(base_imgs):
        by_size.setdefault(im.size, []).append(i)
    miss = 0
    for x, y, w, h in f:
        crop = atlas.crop((x, y, x + w, y + h)).tobytes()
        hit = None
        for i in by_size.get((w, h), []):
            for mir in (False, True):
                b = base_imgs[i].transpose(Image.FLIP_LEFT_RIGHT) if mir else base_imgs[i]
                if b.tobytes() == crop:
                    hit = (i, mir)
                    break
            if hit:
                break
        if not hit:
            miss += 1
            continue
        i, mir = hit
        p, b = pal_imgs[i], base_imgs[i]
        # 顏色檔裡的洋紅（用戶端當透明色）換回原色
        px, bp = p.load(), b.load()
        p = p.copy(); px = p.load()
        for yy in range(h):
            for xx in range(w):
                c = px[xx, yy]
                if c[3] and c[0] > 250 and c[1] < 5 and c[2] > 250:
                    px[xx, yy] = bp[xx, yy]
        if mir:
            p = p.transpose(Image.FLIP_LEFT_RIGHT)
        out.paste(p, (x, y))
    out.save(out_path, optimize=True)
    return miss


def main():
    img = rects()
    for job, kr in JOBS.items():
        for g, gk in GENDERS.items():
            spr = os.path.join(SPR, gk, f'{kr}_{gk}.spr')
            pal = open(os.path.join(PAL, f'{kr}_{gk}_{PAL_NO}.pal'), 'rb').read()
            base, pal_imgs = read_spr(spr)[0], read_spr(spr, pal)[0]
            for pre, sub in (('', ''), ('n/', 'north')):
                key = f'{pre}body/{job}/{g}'
                if key not in img:
                    print('沒有圖層', key)
                    continue
                src = os.path.join(ROOT, img[key]['src'])
                dst = os.path.join(OUT, sub, f'body_{job}_h_{g}.png')
                miss = recolor(src, img[key]['f'], base, pal_imgs, dst)
                print(key, '對不到', miss, '塊' if miss else '')


main()
