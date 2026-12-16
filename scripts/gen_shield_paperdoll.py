"""盾牌圖層（使用者 2026-12-16：角色外觀要畫出裝備中的盾牌）。
   來源：官方 data/sprite/인간족/방패/<職業>/<職業>_<남|여>_<가드|버클러|쉴드|미러쉴드>.spr/.act（匯出到 grf_ex/sprite/인간족/방패）。
   外觀編號照 rAthena item_db 盾牌的 View：1 가드、2 버클러、3 쉴드、4 미러쉴드（5 以上是書、瘋兔等特例，先不畫）。
   輸出：
     images/paperdoll/shield_<job>_<gender>_<view>.png   圖集（正面、側面、朝上共用一張）
     js/paperdoll_shield/<job>_<gender>_<view>.js        img＋clip（shield/… 與朝上的 n/shield/…），用到才載入
     js/paperdoll_shield.js                               盾牌道具→外觀、哪些職業有哪些外觀（一開始就載入，很小）
   盾牌 act 沒有錨點，座標跟身體同一個原點（同武器）。
   python -X utf8 scripts/gen_shield_paperdoll.py [grf_ex 資料夾，預設專案裡的 grf_ex] """
import json, os, re, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'lib'))
sys.path.insert(0, os.path.dirname(__file__))
from ro_sprite import read_spr
from ro_paperdoll import read_act_anchors, ACTIONS
from gen_costume_robes import JOB_KR, JOB_KR_F
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GRF = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'grf_ex')
SRC = os.path.join(GRF, 'sprite', '인간족', '방패')
OUT_IMG = os.path.join(ROOT, 'images', 'paperdoll')
OUT_DIR = os.path.join(ROOT, 'js', 'paperdoll_shield')
OUT_INDEX = os.path.join(ROOT, 'js', 'paperdoll_shield.js')
GK = {'male': '남', 'female': '여'}
VIEWS = {1: '가드', 2: '버클러', 3: '쉴드', 4: '미러쉴드'}
NORTH = {'idle_n': (4, True), 'walk_n': (12, False)}
# 盾牌資料夾名跟身體不同的
FOLDER = {'highpriest': '하이프리스트', 'sura': '수라'}


def folder_of(job, g):
    if job.endswith('_mount'):
        return None   # 騎乘的盾牌官方另有資料夾，這次沒匯出
    if g == 'female' and job in JOB_KR_F:
        return JOB_KR_F[job]
    return FOLDER.get(job) or JOB_KR.get(job)


def frames(acts, table):
    out = {}
    for name, (ai, first) in table.items():
        if ai < len(acts):
            out[name] = acts[ai][:1] if first else acts[ai]
    return out


def build(base, fn):
    ims, rgba = read_spr(base + '.spr')
    acts = read_act_anchors(base + '.act')
    used, order = {}, []

    def clip_of(table):
        clip = {}
        for name, fr in frames(acts, table).items():
            seq = []
            for layers, _anchors in fr:
                flat = []
                for x, y, idx, mirror, typ in layers:
                    pool = rgba if typ == 1 else ims
                    if idx < 0 or idx >= len(pool):
                        continue
                    k = (typ, idx)
                    if k not in used:
                        used[k] = len(order); order.append(pool[idx])
                    flat += [used[k], x, y, 1 if mirror else 0]
                seq.append([0, 0, flat])
            clip[name] = seq
        return clip
    south, north = clip_of(ACTIONS), clip_of(NORTH)
    rects, x, y, row_h, W = [], 0, 0, 0, 512
    for im in order:
        if x + im.width > W:
            x, y, row_h = 0, y + row_h + 1, 0
        rects.append([x, y, im.width, im.height]); x += im.width + 1; row_h = max(row_h, im.height)
    w = max((r[0] + r[2] for r in rects), default=1)
    atlas = Image.new('RGBA', (w, max(1, y + row_h)), (0, 0, 0, 0))
    for im, r in zip(order, rects):
        atlas.alpha_composite(im, (r[0], r[1]))
    atlas.save(os.path.join(OUT_IMG, fn), optimize=True)
    return rects, south, north


def item_views():
    """rAthena item_db：盾牌（Armor、Left_Hand）的道具編號 → View（1～4）"""
    text = open(os.path.join(GRF, 'item_db_equip.yml'), encoding='utf-8').read()
    out = {}
    for b in re.split(r'\n  - Id: ', text)[1:]:
        if 'Type: Armor' not in b or 'Left_Hand: true' not in b:
            continue
        m = re.search(r'\n    View: (\d+)', b)
        v = int(m.group(1)) if m else 0
        if v in VIEWS:
            out[int(b.split('\n', 1)[0])] = v
    return out


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    jobs = sorted({f[5:].rsplit('_', 1)[0] for f in os.listdir(OUT_IMG) if f.startswith('body_') and f.endswith('.png')})
    has, total = {}, 0
    for job in jobs:
        if job.endswith('_h'):
            continue   # 轉生一轉換色：盾牌用一轉的
        for g, gk in GK.items():
            kr = folder_of(job, g)
            if not kr or not os.path.exists(os.path.join(OUT_IMG, f'body_{job}_{g}.png')):
                continue
            views = ''
            for v, vk in VIEWS.items():
                base = os.path.join(SRC, kr, f'{kr}_{gk}_{vk}')
                if not os.path.exists(base + '.spr'):
                    continue
                key = f'shield/{job}/{g}/{v}'
                fn = f'shield_{job}_{g}_{v}.png'
                rects, south, north = build(base, fn)
                src = 'images/paperdoll/' + fn
                img = {key: {'src': src, 'f': rects}}
                clip = {key: south}
                if north:
                    img['n/' + key] = img[key]
                    clip['n/' + key] = north
                name = f'{job}_{g}_{v}'
                js = ('/* 由 scripts/gen_shield_paperdoll.py 產生，不要手改 */\n(function (P) { if (!P) return;\n'
                      f'  Object.assign(P.img, {json.dumps(img, separators=(",", ":"))});\n'
                      f'  Object.assign(P.clip, {json.dumps(clip, separators=(",", ":"))});\n'
                      f'  (window.PAPERDOLL_SHIELD = window.PAPERDOLL_SHIELD || {{}})[{json.dumps(name)}] = 1;\n'
                      '})(window.PAPERDOLL);\n')
                open(os.path.join(OUT_DIR, name + '.js'), 'w', encoding='utf-8').write(js)
                views += str(v); total += 1
            if views:
                has[f'{job}/{g}'] = views
            else:
                print('沒有盾牌圖', job, g, kr)
    iv = item_views()
    js = ('/* 由 scripts/gen_shield_paperdoll.py 產生，不要手改。盾牌圖層索引：\n'
          '   shieldView：盾牌道具編號（imgId）→ 外觀（1 가드、2 버클러、3 쉴드、4 미러쉴드）\n'
          '   shieldHas：「職業/性別」→ 有圖的外觀；圖層本身在 js/paperdoll_shield/<職業>_<性別>_<外觀>.js，用到才載入 */\n'
          '(function (P) {\n  if (!P) return;\n'
          f'  P.shieldView = {json.dumps(iv, separators=(",", ":"))};\n'
          f'  P.shieldHas = {json.dumps(has, separators=(",", ":"))};\n'
          '})(window.PAPERDOLL);\n')
    open(OUT_INDEX, 'w', encoding='utf-8').write(js)
    print('圖層', total, '道具', len(iv), '索引', len(js), 'bytes')


main()
