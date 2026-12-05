/* 自動產生：scripts/gen_gmt_cards.js（吉芬魔法大賽怪物的官方卡片，使用者 2026-12-05）。不要手改。
   名稱、說明照台服 itemInfo；效果照 rAthena 腳本轉換。GMT_CARD_DROPS：大賽怪物 → 掉落的卡（官方 0.01%）。 */
(function () {
  const items = {
 "archi_card": {
  "id": "archi_card",
  "imgId": 27249,
  "name": "雅樂西卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "ATK+15、MATK+15、MHP+500、HIT+15、FLEE+15。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "dio_anemos_card": {
  "id": "dio_anemos_card",
  "imgId": 27250,
  "name": "狄歐艾瑞默司卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "MATK+3%。 地屬性、無屬性魔法傷害+5%。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "geffen_thief_card": {
  "id": "geffen_thief_card",
  "imgId": 27253,
  "name": "吉芬小偷卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "MATK+3%。 火屬性、聖屬性的魔法傷害+5%。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "geffen_thug_card": {
  "id": "geffen_thug_card",
  "imgId": 27252,
  "name": "吉芬小混混卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "攻擊速度增加(攻擊後延遲-3%)。 暴擊傷害+5%。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "geffen_gang_card": {
  "id": "geffen_gang_card",
  "imgId": 27251,
  "name": "吉芬流氓卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "暴擊傷害+3%。 攻擊速度增加(攻擊後延遲-5%)。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "pa_monk_card": {
  "id": "pa_monk_card",
  "imgId": 27254,
  "name": "沛蒙卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "SP自然恢復量+10%。 受到物理攻擊時, 以較低機率觸發自動念咒狂蓄氣Lv.1。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "ordre_card": {
  "id": "ordre_card",
  "imgId": 27255,
  "name": "奧樂德卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "MATK+3%。 風屬性、水屬性魔法傷害+5%。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "blut_hase_card": {
  "id": "blut_hase_card",
  "imgId": 27256,
  "name": "布魯德哈載卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "ATK+3%。 遠距離物理傷害+5%。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "kuro_akuma_card": {
  "id": "kuro_akuma_card",
  "imgId": 27257,
  "name": "庫洛雅庫瑪卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "變動詠唱-3%。 風刃、冰閃槍、火炎花的傷害+5%。 遠距離物理傷害+5%。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "hyper_death_card": {
  "id": "hyper_death_card",
  "imgId": 27258,
  "name": "伊佛德斯卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "ATK+3%。 攻擊速度增加(攻擊後延遲-5%)。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "rechenier_card": {
  "id": "rechenier_card",
  "imgId": 27259,
  "name": "萊采尼芮卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "MATK+3%。 聖屬性魔法傷害+5%。 治癒量+5%。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "odorico_card": {
  "id": "odorico_card",
  "imgId": 27260,
  "name": "歐託莉柯卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "攻擊速度增加(攻擊後延遲-3%)。 遠距離物理傷害+5%。 系列: 卡片 裝備: 鞋子 重量: 1"
 },
 "jew_card": {
  "id": "jew_card",
  "imgId": 27261,
  "name": "朱朱卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "火箭術、冰箭術、雷擊術的傷害+10%。 若武器是書籍時火箭術、冰箭術、雷擊術的傷害再+20%。精煉+14以上時, 火箭術、冰箭術、雷擊術的傷害再+20%。 系列: 卡片 裝備: 武器 重量: 1"
 },
 "fei_kanabian_card": {
  "id": "fei_kanabian_card",
  "imgId": 27263,
  "name": "培坎納比恩卡片",
  "type": "material",
  "icon": "📦",
  "weight": 1,
  "sell": 10,
  "buyPrice": 20,
  "desc": "近距離物理攻擊時。以較低機率10秒內變身為巨石怪。 變身為巨石怪時, 持續時間內DEF + 300。 系列: 卡片 裝備: 鞋子 重量: 1"
 }
};
  const cards = {
 "archi_card": {
  "id": "archi_card",
  "monsterId": "geffen_mage_1",
  "name": "雅樂西卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "atk": 15,
   "matk": 15,
   "hp": 500,
   "hit": 15,
   "flee": 15
  },
  "desc": "ATK+15、MATK+15、MHP+500、HIT+15、FLEE+15。"
 },
 "dio_anemos_card": {
  "id": "dio_anemos_card",
  "monsterId": "geffen_mage_2",
  "name": "狄歐艾瑞默司卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "matkPct": 3,
   "magicEleDmg_none": 5,
   "magicEleDmg_earth": 5
  },
  "desc": "MATK+3%。 地屬性、無屬性魔法傷害+5%。"
 },
 "geffen_thief_card": {
  "id": "geffen_thief_card",
  "monsterId": "geffen_mage_3_1",
  "name": "吉芬小偷卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "matkPct": 3,
   "magicEleDmg_fire": 5,
   "magicEleDmg_holy": 5
  },
  "desc": "MATK+3%。 火屬性、聖屬性的魔法傷害+5%。"
 },
 "geffen_thug_card": {
  "id": "geffen_thug_card",
  "monsterId": "geffen_mage_3_2",
  "name": "吉芬小混混卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "critDmgPct": 5,
   "aspdPct": 3
  },
  "desc": "攻擊速度增加(攻擊後延遲-3%)。 暴擊傷害+5%。"
 },
 "geffen_gang_card": {
  "id": "geffen_gang_card",
  "monsterId": "geffen_mage_3_3",
  "name": "吉芬流氓卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "critDmgPct": 3,
   "aspdPct": 5
  },
  "desc": "暴擊傷害+3%。 攻擊速度增加(攻擊後延遲-5%)。"
 },
 "pa_monk_card": {
  "id": "pa_monk_card",
  "monsterId": "geffen_mage_4",
  "name": "沛蒙卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "spRegenPct": 10
  },
  "desc": "SP自然恢復量+10%。 受到物理攻擊時, 以較低機率觸發自動念咒狂蓄氣Lv.1。",
  "autoSpell": [
   {
    "on": "hit",
    "skill": "ch_soulcollect",
    "lv": 1,
    "chance": 1
   }
  ]
 },
 "ordre_card": {
  "id": "ordre_card",
  "monsterId": "geffen_mage_5",
  "name": "奧樂德卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "matkPct": 3,
   "magicEleDmg_wind": 5,
   "magicEleDmg_water": 5
  },
  "desc": "MATK+3%。 風屬性、水屬性魔法傷害+5%。"
 },
 "blut_hase_card": {
  "id": "blut_hase_card",
  "monsterId": "geffen_mage_6",
  "name": "布魯德哈載卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "atkPct": 3,
   "rangedDmgPct": 5
  },
  "desc": "ATK+3%。 遠距離物理傷害+5%。"
 },
 "kuro_akuma_card": {
  "id": "kuro_akuma_card",
  "monsterId": "geffen_mage_7",
  "name": "庫洛雅庫瑪卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "castVarPct": -3,
   "rangedDmgPct": 5
  },
  "desc": "變動詠唱-3%。 風刃、冰閃槍、火炎花的傷害+5%。 遠距離物理傷害+5%。"
 },
 "hyper_death_card": {
  "id": "hyper_death_card",
  "monsterId": "geffen_mage_8",
  "name": "伊佛德斯卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "atkPct": 3,
   "aspdPct": 5
  },
  "desc": "ATK+3%。 攻擊速度增加(攻擊後延遲-5%)。"
 },
 "rechenier_card": {
  "id": "rechenier_card",
  "monsterId": "geffen_mage_9",
  "name": "萊采尼芮卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "matkPct": 3,
   "magicEleDmg_holy": 5,
   "healPower": 5
  },
  "desc": "MATK+3%。 聖屬性魔法傷害+5%。 治癒量+5%。"
 },
 "odorico_card": {
  "id": "odorico_card",
  "monsterId": "geffen_mage_10",
  "name": "歐託莉柯卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {
   "aspdPct": 3,
   "rangedDmgPct": 5
  },
  "desc": "攻擊速度增加(攻擊後延遲-3%)。 遠距離物理傷害+5%。"
 },
 "jew_card": {
  "id": "jew_card",
  "monsterId": "geffen_mage_11",
  "name": "朱朱卡片",
  "icon": "🃏",
  "slot": "weapon",
  "bonus": {
   "skillDmg_mg_firebolt": 10,
   "skillDmg_mg_coldbolt": 10,
   "skillDmg_mg_lightningbolt": 10
  },
  "desc": "火箭術、冰箭術、雷擊術的傷害+10%。 若武器是書籍時火箭術、冰箭術、雷擊術的傷害再+20%。精煉+14以上時, 火箭術、冰箭術、雷擊術的傷害再+20%。",
  "condBonus": [
   {
    "when": {
     "refineMin": 14
    },
    "bonus": {
     "skillDmg_mg_firebolt": 20,
     "skillDmg_mg_coldbolt": 20,
     "skillDmg_mg_lightningbolt": 20
    }
   },
   {
    "when": {
     "weaponCat": [
      "book"
     ]
    },
    "bonus": {
     "skillDmg_mg_firebolt": 20,
     "skillDmg_mg_coldbolt": 20,
     "skillDmg_mg_lightningbolt": 20
    }
   }
  ]
 },
 "fei_kanabian_card": {
  "id": "fei_kanabian_card",
  "monsterId": "fei_kanabian",
  "name": "培坎納比恩卡片",
  "icon": "🃏",
  "slot": "footgear",
  "bonus": {},
  "desc": "近距離物理攻擊時。以較低機率10秒內變身為巨石怪。 變身為巨石怪時, 持續時間內DEF + 300。",
  "autoBonus": [
   {
    "on": "attack",
    "chance": 2,
    "durMs": 10000,
    "bonus": {
     "def": 300
    }
   }
  ]
 }
};
  for (const id in items) if (!ITEMS[id]) ITEMS[id] = items[id];
  for (const id in cards) if (!CARDS[id]) CARDS[id] = cards[id];
})();
const GMT_CARD_DROPS = {
 "geffen_mage_1": {
  "card": "archi_card",
  "chance": 0.0001
 },
 "geffen_mage_2": {
  "card": "dio_anemos_card",
  "chance": 0.0001
 },
 "geffen_mage_3_1": {
  "card": "geffen_thief_card",
  "chance": 0.0001
 },
 "geffen_mage_3_2": {
  "card": "geffen_thug_card",
  "chance": 0.0001
 },
 "geffen_mage_3_3": {
  "card": "geffen_gang_card",
  "chance": 0.0001
 },
 "geffen_mage_4": {
  "card": "pa_monk_card",
  "chance": 0.0001
 },
 "geffen_mage_5": {
  "card": "ordre_card",
  "chance": 0.0001
 },
 "geffen_mage_6": {
  "card": "blut_hase_card",
  "chance": 0.0001
 },
 "geffen_mage_7": {
  "card": "kuro_akuma_card",
  "chance": 0.0001
 },
 "geffen_mage_8": {
  "card": "hyper_death_card",
  "chance": 0.0001
 },
 "geffen_mage_9": {
  "card": "rechenier_card",
  "chance": 0.0001
 },
 "geffen_mage_10": {
  "card": "odorico_card",
  "chance": 0.0001
 },
 "geffen_mage_11": {
  "card": "jew_card",
  "chance": 0.0001
 },
 "geffen_mage_12": {
  "card": "dy_card",
  "chance": 0.0001
 },
 "fei_kanabian": {
  "card": "fei_kanabian_card",
  "chance": 0.0001
 }
};
