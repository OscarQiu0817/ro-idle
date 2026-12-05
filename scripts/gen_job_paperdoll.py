"""後加職業的紙娃娃圖層（使用者 2026-12-04：超級初心者、擴充職業換成 grf 的真圖）。
   原本的 js/paperdoll_layers.js 沒有這些職業，超級初心者借初心者的圖。
   這支把 grf_ex 的身體與武器轉成同格式圖層，寫 js/paperdoll_jobs.js（接在 paperdoll_layers.js 後面載入）。
   武器用哪個攻擊動作（P.atk）照 ATK_FROM 那個職業同性別同武器的設定。
   刀光（gen_paperdoll_glow.py）、朝上動作（gen_paperdoll_north.py）也會讀這個檔，加職業後要重跑那兩支。
   python -X utf8 scripts/gen_job_paperdoll.py """
import json, os, subprocess, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'lib'))
from ro_paperdoll import build_layer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPR = os.path.join(ROOT, 'grf_ex', 'sprite', '인간족')
OUT_IMG = os.path.join(ROOT, 'images', 'paperdoll')
OUT_JS = os.path.join(ROOT, 'js', 'paperdoll_jobs.js')

# 圖層職業名 → (grf 檔名, 攻擊動作照哪個職業)
JOBS = {
    'supernovice': ('슈퍼노비스', 'novice'),
}
WEAPONS = {'검': 'sword1', '양손검': 'sword2', '단검': 'dagger', '도끼': 'axe1', '양손도끼': 'axe2', '창': 'spear1', '양손창': 'spear2',
           '클럽': 'mace', '롯드': 'rod1', '활': 'bow', '카타르_카타르': 'katar', '너클': 'knuckle', '책': 'book'}
GENDERS = {'남': 'male', '여': 'female'}


def base_atk():
    out = subprocess.check_output(['node', '-e',
        "global.window={};require('./js/paperdoll_layers.js');console.log(JSON.stringify(window.PAPERDOLL.atk))"], cwd=ROOT)
    return json.loads(out)


def main():
    atk0 = base_atk()
    img, clip, atk = {}, {}, {}
    for job, (kr, atk_from) in JOBS.items():
        for gk, g in GENDERS.items():
            sp = os.path.join(SPR, '몸통', gk, f'{kr}_{gk}')
            if not os.path.exists(sp + '.spr'):
                print('沒有身體圖', job, g)
                continue
            key = f'body/{job}/{g}'
            name = f'body_{job}_{g}.png'
            img[key], clip[key] = build_layer(sp + '.spr', sp + '.act', os.path.join(OUT_IMG, name), 'images/paperdoll/' + name)
            n = 0
            for wk, cat in WEAPONS.items():
                wp = os.path.join(SPR, kr, f'{kr}_{gk}_{wk}')
                if not os.path.exists(wp + '.spr'):
                    continue
                key = f'weapon/{job}/{g}/{cat}'
                name = f'weapon_{job}_{g}_{cat}.png'
                img[key], clip[key] = build_layer(wp + '.spr', wp + '.act', os.path.join(OUT_IMG, name), 'images/paperdoll/' + name)
                atk[key] = atk0.get(f'weapon/{atk_from}/{g}/{cat}', 'slash')
                n += 1
            print(job, g, '武器', n)
    js = ('/* 由 scripts/gen_job_paperdoll.py 產生，不要手改。後加職業（超級初心者、擴充職業）的身體與武器圖層，接在 paperdoll_layers.js 後面。 */\n'
          '(function (P) {\n  if (!P) return;\n'
          f'  Object.assign(P.img, {json.dumps(img, ensure_ascii=False, separators=(",", ":"))});\n'
          f'  Object.assign(P.clip, {json.dumps(clip, ensure_ascii=False, separators=(",", ":"))});\n'
          f'  Object.assign(P.atk, {json.dumps(atk, ensure_ascii=False, separators=(",", ":"))});\n'
          '})(window.PAPERDOLL);\n')
    open(OUT_JS, 'w', encoding='utf-8').write(js)
    print('wrote', OUT_JS, len(js), 'bytes')


main()
