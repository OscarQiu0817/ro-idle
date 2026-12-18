"""紙娃娃補方向（使用者 2026-12-17）：從 grf_ex 轉 RO 的坐下與斜向動作，key 一律是「<前綴>＋原本的圖層 key」。
   兩組（python -X utf8 scripts/gen_paperdoll_dirs.py sit|diag|atk，不給就全部轉）：
     sit   坐下五個方向：sit 朝南 act 16、sit_se 東南 23、sit_s 朝東 22、sit_ne 東北 21、sit_n 朝北 20
           → 前綴 sit/，js/paperdoll_sit/、images/paperdoll/sit/
     diag  斜向站立與走路：idle_se 7、idle_ne 5、walk_se 15、walk_ne 13
           → 前綴 d/，js/paperdoll_d/、images/paperdoll/diag/
     atk   攻擊三種（attack／slash／atk88）與戰鬥待機（ready）的東南、東、東北、北（待機的東原本就有）
           → 前綴 a/，js/paperdoll_a/、images/paperdoll/atk/
   朝西那半邊（西南、西、西北）用東半邊左右翻（跟原本的側面一樣）。
   每組分檔：core.js（身體含轉生換色與騎乘、頭髮、武器、盾牌）、hat_<view>.js、robe_<資料夾>.js，用到才載入（js/paperdoll.js）。
   同一件披肩／頭飾的所有職業、性別共用一張圖集，同樣的小圖比對像素只放一次。 """
import json, os, re, subprocess, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'lib'))
from ro_sprite import read_spr
from ro_paperdoll import read_act_anchors
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from gen_costume_robes import JOB_KR, JOB_KR_F   # noqa: E402（同一份職業對照）
from gen_paperdoll_north import WEAPON_KR, GK, job_kr, MOUNT_BODY, MOUNT_WEAPON   # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GRF = os.path.join(ROOT, 'grf_ex')
SPR = os.path.join(GRF, 'sprite', '인간족')
ROBE = os.path.join(GRF, 'sprite', '로브')
# 組名 → (動作表, 圖片資料夾, js 資料夾, 全域旗標)
SETS = {
    'sit': ({'sit': (16, True), 'sit_se': (23, True), 'sit_s': (22, True), 'sit_ne': (21, True), 'sit_n': (20, True)},
            'sit', 'paperdoll_sit', 'PAPERDOLL_SIT'),
    'diag': ({'idle_se': (7, True), 'idle_ne': (5, True), 'walk_se': (15, False), 'walk_ne': (13, False)},
             'diag', 'paperdoll_d', 'PAPERDOLL_D'),
    # 攻擊朝向：原本的 attack 40、slash 80、atk88 88、cast（戰鬥待機）32 都朝南；補東南 +7、東 +6、東北 +5、北 +4（待機的東原本就有 ready_s）
    'atk': ({f'{n}_{d}': (b + o, False) for n, b in (('attack', 40), ('slash', 80), ('atk88', 88), ('ready', 32))
             for d, o in (('se', 7), ('s', 6), ('ne', 5), ('n', 4)) if not (n == 'ready' and d == 's')},
            'atk', 'paperdoll_a', 'PAPERDOLL_A'),
}
ACTS, OUT_IMG, OUT_JS, FLAG = None, None, None, None
# 轉生一轉換色（同 scripts/gen_upper_paperdoll.py）
UPPER = {'novice', 'swordsman', 'mage', 'archer', 'acolyte', 'merchant', 'thief'}
UPPER_PAL = 1
SHIELD_VIEWS = {1: '가드', 2: '버클러', 3: '쉴드', 4: '미러쉴드'}
SHIELD_FOLDER = {'highpriest': '하이프리스트', 'sura': '수라'}


_spr_cache = {}


def load_spr(spr, pal):
    ck = (spr, pal)
    if ck not in _spr_cache:
        if len(_spr_cache) > 64:
            _spr_cache.clear()
        _spr_cache[ck] = read_spr(spr, pal)
    return _spr_cache[ck]


def layer(spr, act, pal, group):
    """把這個圖層的坐下動作加進 group（一張圖集；同一張圖只放一次，用像素比對）；回傳 clip，沒有坐下動作回 None"""
    if not os.path.exists(spr) or not os.path.exists(act):
        return None
    ims, rgba = load_spr(spr, pal)
    group.setdefault('used', {}); group.setdefault('order', [])
    used, order = group['used'], group['order']
    acts = read_act_anchors(act)
    clip = {}
    for name, (ai, first) in ACTS.items():
        if ai >= len(acts):
            return None
        out = []
        for layers, anchors in (acts[ai][:1] if first else acts[ai]):
            flat = []
            for x, y, idx, mirror, typ in layers:
                pool = rgba if typ == 1 else ims
                if idx < 0 or idx >= len(pool):
                    continue
                im = pool[idx]
                k = (im.size, hash(im.tobytes()))
                if k not in used:
                    used[k] = len(order); order.append(im)
                flat += [used[k], x, y, 1 if mirror else 0]
            ax, ay = anchors[0] if anchors else (0, 0)
            out.append([ax, ay, flat])
        clip[name] = out
    return clip


def atlas(order, fn):
    rects, x, y, row_h, W = [], 0, 0, 0, 512
    for im in order:
        if x + im.width > W:
            x, y, row_h = 0, y + row_h + 1, 0
        rects.append([x, y, im.width, im.height]); x += im.width + 1; row_h = max(row_h, im.height)
    img = Image.new('RGBA', (W if order else 1, max(1, y + row_h)), (0, 0, 0, 0))
    for im, r_ in zip(order, rects):
        img.alpha_composite(im, (r_[0], r_[1]))
    img.save(os.path.join(OUT_IMG, fn), optimize=True)
    return {'src': 'images/paperdoll/' + os.path.basename(OUT_IMG) + '/' + fn, 'f': rects}


def source(key, view_name):
    """原本圖層 key → (spr, act, 調色盤)；找不到回 None"""
    p = key.split('/')
    if p[0] == 'body':
        job, g = p[1], p[2]
        if job in MOUNT_BODY:
            b = os.path.join(SPR, '몸통', GK[g], f'{MOUNT_BODY[job]}_{GK[g]}')
            return b + '.spr', b + '.act', None
        base_job = job[:-2] if job.endswith('_h') else job
        kr = job_kr(base_job, g)
        if not kr:
            return None
        b = os.path.join(SPR, '몸통', GK[g], f'{kr}_{GK[g]}')
        pal = None
        if job.endswith('_h'):
            pf = os.path.join(GRF, 'palette', '몸', f'{kr}_{GK[g]}_{UPPER_PAL}.pal')
            if not os.path.exists(pf):
                return None
            pal = open(pf, 'rb').read()
        return b + '.spr', b + '.act', pal
    if p[0] == 'head' and len(p) == 4:
        g, st, co = p[1], p[2], p[3]
        b = os.path.join(SPR, '머리통', GK[g], f'{st}_{GK[g]}')
        pf = os.path.join(GRF, 'palette', '머리', f'머리{st}_{GK[g]}_{co}.pal')
        return b + '.spr', b + '.act', open(pf, 'rb').read() if os.path.exists(pf) else None
    if p[0] == 'weapon':
        job, g, cat = p[1], p[2], p[3]
        folder = MOUNT_WEAPON.get(job) or {'royalguard': '로얄가드'}.get(job) or job_kr(job, g)
        w = WEAPON_KR.get(cat)
        if not folder or not w:
            return None
        b = os.path.join(SPR, folder, f'{folder}_{GK[g]}_{w}')
        return b + '.spr', b + '.act', None
    if p[0] == 'hat':
        n = view_name.get(int(p[1]))
        if not n:
            return None
        b = os.path.join(GRF, 'sprite', '악세사리', GK[p[2]], GK[p[2]] + n)
        return b + '.spr', b + '.act', None
    if p[0] == 'shield':
        job, g, v = p[1], p[2], int(p[3])
        kr = JOB_KR_F[job] if g == 'female' and job in JOB_KR_F else SHIELD_FOLDER.get(job) or JOB_KR.get(job)
        if not kr or v not in SHIELD_VIEWS:
            return None
        b = os.path.join(SPR, '방패', kr, f'{kr}_{GK[g]}_{SHIELD_VIEWS[v]}')
        return b + '.spr', b + '.act', None
    if p[0] == 'robe':
        folder, job, g = p[1], p[2], p[3]
        kr = JOB_KR.get(job)
        if not kr:
            return None
        name = JOB_KR_F.get(job, kr) if g == 'female' else kr
        b = os.path.join(ROBE, folder, GK[g], f'{name}_{GK[g]}')
        spr = b + '.spr' if os.path.exists(b + '.spr') else os.path.join(ROBE, folder, folder + '.spr')
        return spr, b + '.act', None
    return None


def js_wrap(img, clip, flag, note=''):
    return (f'/* 由 scripts/gen_paperdoll_dirs.py 產生，不要手改。{note} */\n'
            '(function (P) { if (!P) return;\n'
            f'  Object.assign(P.img, {json.dumps(img, ensure_ascii=False, separators=(",", ":"))});\n'
            f'  Object.assign(P.clip, {json.dumps(clip, ensure_ascii=False, separators=(",", ":"))});\n'
            f'  (window.{FLAG} = window.{FLAG} || {{}})[{json.dumps(flag)}] = 1;\n'
            '})(window.PAPERDOLL);\n')


def main(set_name):
    global ACTS, OUT_IMG, OUT_JS, FLAG
    acts, img_dir, js_dir, FLAG = SETS[set_name]
    ACTS = acts
    OUT_IMG = os.path.join(ROOT, 'images', 'paperdoll', img_dir)
    OUT_JS = os.path.join(ROOT, 'js', js_dir)
    pre = {'sit': 'sit/', 'diag': 'd/', 'atk': 'a/'}[set_name]
    keys = json.loads(subprocess.check_output(['node', '-e',
        "global.window={};require('./js/paperdoll_layers.js');require('./js/paperdoll_mount.js');require('./js/paperdoll_jobs.js');console.log(JSON.stringify(Object.keys(window.PAPERDOLL.clip)))"], cwd=ROOT))
    for v in json.load(open(os.path.join(ROOT, 'scripts', 'out', 'costume_hats.json'), encoding='utf-8')):
        keys += [f'hat/{v}/male', f'hat/{v}/female']
    jobs_g = {tuple(k.split('/')[1:3]) for k in keys if k.startswith('body/')}
    for job, g in list(jobs_g):
        if job.endswith('_mount'):
            jobs_g.discard((job, g))   # 騎乘沒有披肩、盾牌的另一套圖
        elif job in UPPER:
            keys.append(f'body/{job}_h/{g}')
    for f in os.listdir(os.path.join(ROOT, 'js', 'paperdoll_shield')):
        job, g, v = f[:-3].rsplit('_', 2)
        keys.append(f'shield/{job}/{g}/{v}')
    robes = json.load(open(os.path.join(ROOT, 'scripts', 'out', 'costume_robes.json'), encoding='utf-8'))
    for folder in robes:
        for job, g in jobs_g:
            keys.append(f'robe/{folder}/{job}/{g}')
    view_name = json.loads(subprocess.check_output(['node', '-e', r"""
const fs=require('fs');const src=fs.readFileSync('scripts/lib/lub.js','utf8').replace("d.toString('utf8', pos, pos + n - 1)","new TextDecoder('euc-kr').decode(d.subarray(pos, pos + n - 1))");
const m={exports:{}};new Function('module','exports','require',src)(m,m.exports,require);
const AN=m.exports.readLub('grf_ex/accname.lub').AccNameTable, AI=m.exports.readLub('grf_ex/accessoryid.lub').ACCESSORY_IDs;
const o={};for(const [k,v] of Object.entries(AN)){const id=AI[k.replace('ACCESSORY_IDs.','')];if(id!=null)o[id]=v;}console.log(JSON.stringify(o));"""], cwd=ROOT))
    view_name = {int(k): v for k, v in view_name.items()}
    os.makedirs(OUT_IMG, exist_ok=True); os.makedirs(OUT_JS, exist_ok=True)
    files = {}    # 檔名 → (img, clip)
    groups = {}   # (spr, 調色盤) → { used, order, keys: [(檔名, key)] }
    stat = {'ok': 0, 'nosrc': 0}
    for key in sorted(set(keys)):
        src = source(key, view_name)
        if not src:
            stat['nosrc'] += 1; continue
        spr, act, pal = src
        p = key.split('/')
        # 披肩：同一件的所有職業放同一張圖集（各職業的圖多半一樣，比對後只放一次）；頭飾男女合併
        gk = ('robe', p[1]) if p[0] == 'robe' else ('hat', p[1]) if p[0] == 'hat' else (spr, pal)
        fn = ('robe_' + p[1] if p[0] == 'robe' else 'hat_' + p[1] if p[0] == 'hat' else re.sub(r'[^a-z0-9_]', '_', key.lower())) + '.png'
        grp = groups.setdefault(gk, {'keys': [], 'fn': re.sub(r'[^A-Za-z0-9_.]', '_', fn)})
        clip = layer(spr, act, pal, grp)
        if not clip:
            stat['nosrc'] += 1; continue
        name = 'hat_' + p[1] if p[0] == 'hat' else 'robe_' + p[1] if p[0] == 'robe' else 'core'
        files.setdefault(name, ({}, {}))
        files[name][1][pre + key] = clip
        grp['keys'].append((name, pre + key))
        stat['ok'] += 1
    for grp in groups.values():
        if not grp['keys']:
            continue
        meta = atlas(grp['order'], grp['fn'])
        for name, k in grp['keys']:
            files[name][0][k] = meta
    for name, (img, clip) in files.items():
        open(os.path.join(OUT_JS, name + '.js'), 'w', encoding='utf-8').write(js_wrap(img, clip, name, {'sit': '坐下的圖層', 'diag': '斜向站立與走路的圖層', 'atk': '攻擊各方向的圖層'}[set_name]))
    print(stat, 'files', len(files))


if __name__ == '__main__':
    import shutil
    for name in (sys.argv[1:] or list(SETS)):
        a = SETS[name]
        for d in (os.path.join(ROOT, 'images', 'paperdoll', a[1]), os.path.join(ROOT, 'js', a[2])):
            shutil.rmtree(d, ignore_errors=True)   # 重轉前清掉，不留舊檔
        main(name)
