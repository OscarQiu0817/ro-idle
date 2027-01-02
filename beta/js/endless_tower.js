/* 無盡之塔（使用者 2026-12-27：照 iRO Wiki「Endless Tower」建）。
   101 層，每層的怪物種類與數量照官方；清光一層才往上，打不回頭。第 100 層骷髏觸角魔、第 101 層夜勝魔。
   照官方：Lv50、10,000z、總共 4 小時、進塔給 2 個黑暗之灰（出塔後可以再進去 2 次，從離開的那層接著打）、
           塔裡禁用冰牆／反射盾／易燃之網等技能、怪物照常給經驗與掉落（沒有另外的通關獎勵）。
   跟官方不同（放置遊戲）：
     - 一個帳號一天一次，每天 0 點換（跟每日任務同一條線，使用者 2026-12-27）；官方是 6 天 20 小時、各角色分開算。
     - 4 小時只算人在塔裡、遊戲開著的時間；不能離線打。不強制組隊，隊友可以一起進。
     - 開層時整層的怪一次擺好、散在整張圖上，跟野外一樣走到附近才會動（使用者 2026-12-27）；血量攻擊照官方原值。
     - 骨刺不用清，當骷髏觸角魔的護衛，王倒下就消失。
     - 小而精（使用者 2026-12-31：三轉特效多，怪一多就卡）：小怪減半（TOWER_CUT，比例不變，最少留 TOWER_MOBS_MIN 隻），少掉的換成每隻更強；首領的護衛最多 TOWER_SLAVES 隻。
   無盡噩夢之塔（使用者 2026-12-28）：這個帳號登頂過普通塔才能進，每天另外算一趟。
     自己一份怪物表 TOWER_NM_FLOORS（使用者 2026-12-31：換成別的強怪、首領變多，不是放大數字）。
   進度存在 state.tower（正在爬或最近爬的那座，nm＝噩夢），另一座放 state.towerAlt；
   帳號那份存在錢包：tower／towerNm＝今天誰進過、towerTop＝登頂過普通塔。
   這個檔案在 daily_quests.js 之後載入。 */
/* 正式開放（使用者 2027-01-01）。改成 false＝主城沒有 NPC、進不了塔；改了要重產規則表（scripts/gen_cloud_rules.js），伺服器先部署 */
let TOWER_OPEN = true;
const TOWER_MAP = 'endless_tower';
const TOWER_NAME = '無盡之塔';
const TOWER_NM_NAME = '無盡噩夢之塔';
const TOWER_NM_HP = 1.5, TOWER_NM_ATK = 2;   // 換怪之後再乘的（模擬 160 級隊伍調的）
/* 首領與護衛的攻擊折扣：第 80 層起全部同一個，不逐層調；難度靠排怪往上爬（使用者 2027-01-01，tools/sim_tower_top.js 量的） */
const TOWER_NM_EASE_FROM = 80, TOWER_NM_EASE = 0.25;
const TOWER_CUT = 0.5, TOWER_MOBS_MIN = 12, TOWER_SLAVES = 5;
/* 普通塔後段的首領樓層：攻擊打折（含護衛），數字減不掉的單隻首領才用（使用者 2026-12-28）；噩夢塔另有一份 */
const TOWER_EASE = { 80: 0.7, 85: 0.7, 90: 0.35, 95: 0.6, 99: 0.7, 100: 0.2, 101: 0.5 };
const TOWER_MIN_LV = 50;
const TOWER_FEE = 10000;
const TOWER_LIMIT_MS = 4 * 3600 * 1000;
const TOWER_ASHES = 2;
const TOWER_HALF = 16;          // 一層的大小：進場位置 ±16 格（使用者 2026-12-27：不用像野外的 ±30 那麼散）
const TOWER_SIGHT = 10;         // 走近幾格內怪才會追人（看得到的距離更遠，各裝置不同）
const TOWER_START_SAFE = 11;    // 開層時身邊這幾格內沒有怪
const TOWER_REST_MS = 3000;   // 清完一層到下一層開打
// 塔裡放不出來的技能（官方：瞬間移動、冰牆、反射盾、纖維鎖、極限空虛、狼咬、反射傷害、月光；瞬間移動在本作是迴避被動，不擋）
const TOWER_BLOCKED = new Set(['wz_icewall', 'cr_reflectshield', 'pf_spiderweb', 'so_vacuum_extreme', 'ra_wugbite', 'lg_reflectdamage', 'cg_moonlit']);
// 每層「怪物 數量」
const TOWER_FLOORS = [
  'metaling 15,drops 5,marin 5,poporing 5,poring 5,mastering 1',
  'desert_wolf 20,desert_wolf_b 10,vagabond_wolf 1',
  'archer_skeleton 5,orc_skeleton 5,pirate_skel 5,soldier_skeleton 5,skel_worker 5,skeleton 5',
  'argiope 15,argos 5,hornet 5,mantis 5,rocker 5,vocal 1',
  'thief_bug_female 15,thief_bug_ 15,thief_bug 15,thief_bug_egg 5,golden_bug 1',
  'dragon_egg 5,pecopeco_egg 5,pupa 5,thief_bug_egg 5',
  'anopheles 15,drainliar 15,explosion 15,farmiliar 15',
  'cruiser 15,antique_firelock 15',
  'golem 15,obsidian 15,stapo 10',
  'giant_honet 25,hornet 20,mistress 1',   // 10
  'dryad 15,wild_ginseng 15,parasite 15,rafflesia 15',
  'demon_pungus 25,punk 25',
  'bon_gun 15,hyegun 15,munak 10',
  'high_orc 15,orc_archer 10,orc_lady 10,orc_baby 5,ork_warrior 5',
  'andre 15,deniro 15,piere 15,ant_egg 5,phreeoni 1,maya 1',
  'archer_skeleton 10,gargoyle 10,orc_archer 10,raydric_archer 10',
  'strouf 15,baphomet_ 10,merman 10,hill_wind_1 5',
  'cramp 25,tarou 15',
  'deviace 10,megalodon 10,phen 10,sword_fish 10',
  'pirate_skel 50,drake 1',   // 20
  'plasma_p 10,plasma_y 10,plasma_b 5,plasma_g 5,plasma_r 5',
  'drosera 15,flora 15,hydra 15,muscipular 15,mandragora 15,rafflesia 15',
  'penomena 15,marse 10,obeaune 10,sword_fish 10,hydra 5',
  'carat 15,joker 15,jakk 10',
  'cat_o_nine_tail 15,nine_tail 15,moonlight 1',
  'live_peach_tree 10,gibbet 10,stone_shooter 10,wooden_golem 10,elder_wilow 5',
  'goblin_archer 10,goblin_1 10,goblin_3 5,goblin_2 5,goblin_4 5,goblin_5 5',
  'arclouse 30,neraid 15,pest 15,kukre 10',
  'dark_frame 10,hylozoist 10,the_paper 10,whisper 10,lude 5,quve 5',
  'wicked_nymph 30,bacsojin_ 1',   // 30
  'gig 20,iron_fist 15,argiope 10,scorpion 5',
  'goblin_archer 10,goblin_1 10,goblin_3 5,goblin_2 5,goblin_4 5,goblin_5 5,goblin_leader 1',
  'kobold_archer 15,kobold_1 15,kobold_2 10,kobold_3 5,kobold_leader 1',
  'flame_skull 20,whisper_boss 10,whisper 10',
  'freezer 10,heater 10,permeter 10,assulter 10,solider 10,turtle_general 1',
  'anolian 30,alligator 10,green_iguana 10',
  'alarm 30,clock 10,c_tower_manager 10',
  'deathword 25,rideword 25',
  'wicked_nymph 10,civil_servant 10,dancing_dragon 10,evil_cloud_hermit 10,li_me_mang_ryang 5',
  'miyabi_ningyo 10,shinobi 10,tengu 10,antique_firelock 5,karakasa 5,incantation_samurai 1',   // 40
  'kraben 50',
  'sleeper 20,increase_soil 10,sting 10,hode 5,sand_man 5',
  'side_winder 40,medusa 10,anacondaq 5,snake 5',
  'baphomet_ 20,garm_baby 20,desert_wolf_b 10,savage_babe 10,orc_baby 1',
  'mummy 15,ancient_mummy 15,verit 15,osiris 1',
  'beholder 20,seeker 20',
  'deleter 20,deleter_ 10,petit_ 10,petit 10',
  'ancient_mimic 10,ancient_mummy 10,ancient_worm 10',
  'grizzly 20,leib_olmai 7,bigfoot 5,sasquatch 5,zipper_bear 5',
  'anubis 10,matyr 10,marduk 10,amon_ra 1,pharaoh 1',   // 50
  'diabolic 20,mini_demon 20,deviruchi 10',
  'harpy 20,blood_butterfly 10,gargoyle 10,grand_peco 10,hill_wind 5,hill_wind_1 5',
  'shinobi 30,assulter 25',
  'chepet 10,marionette 10,miyabi_ningyo 10',
  'medusa 25,isis 15,side_winder 15,dark_snake_lord 1',
  'ice_titan 15,freezer 10,gazeti 10,garm_baby 10,snowier 10',
  'metaling 25,drops 5,marin 5,poporing 5,mastering 1,ghostring 1,angeling 1,deviling 1,archangeling 1',
  'phendark 20,rybio 10,zombie_prisoner 10,injustice 5,skel_prisoner 5',
  'ancient_mimic 30,mimic 20,mystcase 10',
  'ygnizem 10,erend 10,kavac 10,rawrel 10,whikebain 10,armaia 10,doppelganger 1,b_ygnizem 1',   // 60
  'agav 10,echio 10,mobster 10,pasana 10,isilla 5,vanberk 5',
  'wander_man 35',
  'ragged_zombie 20,zombie_master 10,orc_zombie 5,zombie_prisoner 5,zombie 5',
  'ungoliant 30,ancient_worm 2,caterpillar 2,cremy_fear 2,giant_honet 2,killer_mantis 2',
  'galion 20,atroce 1',
  'incubus 20,aliot 20,injustice 10',
  'acidus_ 10,acidus 10,mutant_dragon 10,deleter 5,petit_ 5',
  'stalactic_golem 18,ice_titan 10,lava_golem 10,golem 5,wooden_golem 5',
  'observation 20,fake_angel 10,retribution 10,solace 10,shelter 10',
  'orc_baby 20,ork_hero 1,orc_lord 1',   // 70
  'incubus 20,nightmare_terror 20,succubus 20,nightmare 5',
  'live_peach_tree 10,erend 10,permeter 10,magaleta 10',
  'loli_ruri 20,aliza 10,chung_e 10,succubus 10,alice 5,zherlthsh 5',
  'dimik 24,venatu 24,archdam 6',
  'baphomet_ 20,dark_illusion 10,dark_lord 1,baphomet 1',
  'knight_of_abyss 30,nightmare_terror 20,nightmare 10',
  'banshee 30,evil_druid 10,wind_ghost 10,wraith_dead 10,wraith 10',
  'raydric 20,bloody_knight 10,dullahan 10,sword_guardian 5,knight_of_abyss 5',
  'ferus_ 10,ferus 10,hydro 10,deleter_ 5,petit 5',
  'necromancer 8,fallingbishop 1',   // 80
  'mysteltainn 20,tirfing 20,executioner 20',
  'agav 10,bloody_knight 10,bloody_murderer 10,injustice 10,skogul 10',
  'chimera 10,dark_illusion 10,gryphon 10,skeggiold_ 10',
  'dark_illusion 20,incubus 20,owl_baron 10,owl_duke 10,succubus 10',
  'ifrit 1',
  'chimera 10,gryphon 10,hydro 10,majoruros 10',
  'kasa 20,lava_golem 15,salamander 15,gajomart 10',
  'anubis 15,necromancer 15,ancient_mummy 10,khalitzburg 10,wraith_dead 10',
  'tha_odium 6,tha_despero 6,tha_maero 6,tha_dolor 6',
  'retribution 10,fake_angel 10,solace 10,randgris 1',   // 90
  'kavac 10,bow_guardian 3,shecil 2',   // 91：官方 30＋10＋10；80、91～94、96、98、99 層的三轉怪與守護者都減量（使用者 2026-12-28：中度玩家勉強過得了）
  'katrinn 6,elder 10,rawrel 6,marduk 10,wind_ghost 10',
  'seyren 5,knight_of_abyss 10,bloody_knight 10,wander_man 10',
  'sword_guardian 10,bow_guardian 6',
  'hunter_fly 30,chonchon 5,dragon_fly 5,steel_chonchon 5,beelzebub_ 1',
  'tower_valkyrie 2,skeggiold 5,skeggiold_ 5',
  'morocc_4 5,morocc_2 5,morocc_1 5,morocc_3 5',
  'seyren 1,eremes 1,harword 1,magaleta 1,shecil 1,katrinn 1',
  '',   // 99：進場時從 TOWER_F99 抽 7 組
  'entweihen 1',   // 100（骨刺當護衛，見下面 BOSS_SLAVES.entweihen）
  'naght_sieger 1',   // 101：官方另有 210 隻小怪，太多會卡，只留首領（使用者 2026-12-27）
];
const TOWER_F99 = [
  'katrinn 2', 'seyren 2', 'magaleta 2', 'eremes 2', 'harword 2', 'shecil 2', 'morocc_1 5', 'morocc_4 5', 'morocc_2 5', 'morocc_3 5', 'tower_valkyrie 2', 'skeggiold 10', 'skeggiold_ 10', 'seyren 5', 'bloody_knight 10', 'knight_of_abyss 10', 'wander_man 10', 'sword_guardian 10', 'bow_guardian 6', 'katrinn 6', 'elder 10', 'rawrel 6', 'wind_ghost 10', 'shecil 2', 'bow_guardian 6', 'kavac 10', 'retribution 10', 'solace 10', 'fake_angel 10',
];
// 噩夢塔：從 105 級的怪起跳，每 5 層一組首領，80 層以後幾乎層層都是首領級
const TOWER_NM_FLOORS = [
  'dullahan 5,raydric 5',
  'deleter 5,deleter_ 5',
  'pinguicula 4,nepenthes 4,pinguicula_d 2',
  'dimik_1 3,dimik_2 3,dimik_3 3,dimik_4 3',
  'bloody_murderer 5,loli_ruri 4,dracula 1,doppelganger 1',
  'magmaring 6,salamander 2',
  'naga 5,king_dramoh 5',
  'zakudam 5,tikbalang 5',
  'venatu_1 3,venatu_2 3,venatu_3 3,venatu_4 3',
  'khalitzburg 5,knight_of_abyss 4,knight_of_windstorm 1,dark_lord 1',   // 10
  'violy 5,cornus 5',
  'plasma_r 3,plasma_b 3,plasma_g 3,plasma_y 3',
  'banshee_master 5,wraith_dead 5',
  'fanat 5,beholder_master 5',
  'centipede 5,centipede_larva 4,boitata 1,gopinich 1',
  'apocalips 5,hell_apocalips 5',
  'aqua_elemental 6,ice_titan 4',
  'hodremlin 5,hillsrion 5',
  'succubus 5,incubus 5',
  'hillsrion 5,hodremlin 3,tendrilrion 1,leak 1',   // 20
  'isilla 4,vanberk 4,seeker 3',
  'zombie_slaughter 5,ragged_zombie 5',
  'ferus 4,ferus_ 4',
  'skogul 4,frus 4,knocker 3',
  'retribution 3,solace 3,shelter 2,garm 1,ktullanux 1',
  'agav 4,echio 4,rata 2',
  'imp 9',
  'acidus 4,acidus_ 4',
  'banshee 4,necromancer 4',
  'dimik_3 4,venatu_3 3,rsx_0806 1,kiel_ 1',   // 30
  'tatacho 5,aqua_elemental 4',
  'bradium_golem 8',
  'horn_scaraba 4,horn_scaraba2 3',
  'whikebain 2,erend 2,rawrel 2,armaia 2,kavac 2,ygnizem 2',
  'antler_scaraba 2,rake_scaraba 2,queen_scaraba 1,tao_gunka 1',
  'salamander 4,kasa 4',
  'duneyrr 4,byorgue 3',
  'tha_odium 2,tha_despero 2,tha_maero 2,tha_dolor 2',
  'mysteltainn 4,tirfing 3,executioner 3',
  'ygnizem 4,b_ygnizem 1,s_nydhog 1',   // 40
  'gemini 6',
  'skeggiold 4,skeggiold_ 4',
  'sword_guardian 4,bow_guardian 4',
  'morocc_1 2,morocc_2 2,morocc_3 2,morocc_4 2',
  'tha_odium 1,tha_despero 1,tha_maero 1,tha_dolor 1,thanatos 1,dark_snake_lord 1',
  'killer_mantis 5,giant_spider 5',
  'ill_ice_titan 5,ice_titan 3',
  'gaster 5,knocker 3',
  'seyren 2,eremes 2,harword 2',
  'lost_dragon 2,detale 1,gloomundernight 1',   // 50
  'magaleta 2,shecil 2,katrinn 2',
  'randel 2,celia 2,chen 2',
  'gertie 2,alphoccio 2,trentini 2',
  'lost_dragon 3',
  'hell_apocalips 5,apocalips_h 1,rsx_0806 1,kiel_ 1',
  'ill_ice_titan 7',
  'ep17_2_bookworm 3,ep17_2_roaming_splbook 3',
  'horn_scaraba2 3,antler_scaraba 2,rake_scaraba 2',
  'seyren 2,magaleta 2,shecil 2',
  'hardrock_mommoth 1,ktullanux 1,ill_ice_titan 4',   // 60
  'ill_assulter 2,ill_solider 2',
  'arc_elder 3,big_bell 2',
  'ill_obeaune 4',
  'immortal_co_cmder 3,g_seyren 1',
  'necromancer 4,fallingbishop 1,dark_lord 1',
  'owl_viscount 3,owl_marquees 2',
  'randel 2,chen 2,gertie 2',
  'seyren 2,harword 2,katrinn 2,g_eremes 1',
  'ill_giearth 2,ill_soldier_andr 2',
  'g_harword 1,g_magaleta 1,gloomundernight 1',   // 70
  'ill_obeaune 3,ill_assulter 2',
  'big_bell 4,arc_elder 2',
  'n_amon_ra 1,pharaoh 1,amon_ra 1',
  'ep17_1_dolor2 3',
  'queen_scaraba 1,mechaspider 1,gemini 3',
  'immortal_co_cmder 4',
  'owl_marquees 3,owl_viscount 2',
  'g_shecil 1,g_katrinn 1,katrinn 2',
  'ill_giearth 2,ill_obeaune 2',
  'fallingbishop 1,gloomundernight 1,apocalips_h 1',   // 80
  'v_alphoccio 1,v_celia 1',
  'ill_giearth 2,ill_soldier_andr 2',
  'ifrit 1,kiel_ 1,salamander 3',
  'v_gertie 1,v_chen 1',
  'g_seyren 1,g_eremes 1,g_harword 1',
  'nightmare_terror_h 3',
  'v_katrinn 1,v_magaleta 1,v_randel 1',
  'b_shecil 1,b_katrinn 1',
  'v_eremes 1,v_gertie 1,v_celia 1',
  'randgris 1,tower_valkyrie 1,detale 1',   // 90
  'raydric_h 2',
  'wander_man_h 2',
  'morocc_ 1,morocc_1 1,morocc_2 1,morocc_3 1,morocc_4 1',
  'v_seyren 1,v_magaleta 1,v_chen 1,v_katrinn 1',
  'beelzebub_ 1,beelzebub 1',
  'tower_valkyrie 3',
  'morocc 1,s_nydhog 1',
  'b_seyren 1,b_magaleta 1',
  'b_eremes 1,b_shecil 1,b_katrinn 1',
  'entweihen 1,fallingbishop 1',   // 100
  'naght_sieger 1,dark_lord 1,s_nydhog 1,b_harword 1',
];
const TOWER_TOP = TOWER_FLOORS.length;

if (typeof MAPS !== 'undefined' && !MAPS.some(m => m.id === TOWER_MAP)) {
  MAPS.push({ id: TOWER_MAP, imgId: 0, name: TOWER_NAME, monsters: [], bg: 'map-city', lv: '', arena: true });
}
if (typeof MAP_FLOOR_RULES !== 'undefined') MAP_FLOOR_RULES.unshift([/^endless_tower$/, 'glast_heim']);
if (typeof MAP_BGM !== 'undefined') MAP_BGM[TOWER_MAP] = MAP_BGM.gl_cas01;   // 官方配樂本作沒有檔案，借古城的
/* 遊戲原本沒有的怪（數值照 rAthena mob_db：1765、1958～1961）；都是召喚專用版，不給經驗與掉落 */
function towerMobs() {
  const add = (id, src, o) => {
    if (MONSTERS[id] || !MONSTERS[src]) return;
    MONSTERS[id] = Object.assign({}, MONSTERS[src], { id, exp: 0, jobExp: 0, drops: [], isMvp: false, isBoss: false, towerOnly: true }, o);
    if (typeof MOB_MOVE !== 'undefined' && MOB_MOVE[src]) MOB_MOVE[id] = Object.assign({}, MOB_MOVE[src], o.move);
    delete MONSTERS[id].move;
  };
  add('tower_valkyrie', 'randgris', { name: '女武神', level: 141, hp: 1005000, atk: 6343, move: { attackDelay: 576, range: 3 } });
  const thorn = (id, name, hp, atk, delay) => add(id, 'entweihen', { imgId: 1958, name, level: 89, hp, atk, size: 'small', move: { attackDelay: delay, attackMotion: 288, size: 'small', immobile: true } });
  thorn('tower_thorn_bone', '骨之荊棘', 5400000, 4444, 432);
  thorn('tower_thorn_heal', '回復荊棘', 350000, 2244, 2864);
  thorn('tower_thorn_magic', '魔法荊棘', 5400000, 2244, 1024);
  thorn('tower_thorn_pure', '淨化荊棘', 5400000, 2244, 2864);
  /* 官方技能（rAthena mob_skill_db：1957～1961）：[技能, 等級, 機率 %, 冷卻秒, 條件]；效果沿用技能表裡同名的那一招 */
  if (typeof MONSTER_SKILLS !== 'undefined') {
    const base = {};
    Object.values(MONSTER_SKILLS).forEach(rows => rows.forEach(e => { const k = e.s + (e.healFriend ? '+' : ''); if (!base[k]) base[k] = e; }));
    const set = (id, rows) => {
      if (!MONSTER_SKILLS[id]) MONSTER_SKILLS[id] = rows.filter(r => base[r[0]]).map(([k, lv, rate, cd, cond]) => {
        const e = Object.assign({}, base[k], { lv, rate, cd });
        delete e.cond;
        if (cond) e.cond = cond;
        return e;
      });
    };
    set('entweihen', [['ASC_BREAKER', 5, 5, 20, { hpLt: 30 }], ['NPC_PULSESTRIKE', 5, 100, 30, { hpLt: 40 }], ['NPC_EVILLAND', 4, 100, 50, { hpLt: 70 }],
      ['NPC_DARKSTRIKE', 10, 20, 5], ['NPC_DARKNESSATTACK', 3, 20, 5], ['AC_SHOWER', 3, 5, 5], ['WZ_METEOR', 11, 20, 10], ['NPC_WIDECURSE', 5, 50, 20]]);
    set('tower_thorn_bone', [['SN_SHARPSHOOTING', 3, 5, 5], ['AC_SHOWER', 3, 5, 5]]);
    set('tower_thorn_heal', [['AL_HEAL+', 11, 100, 5, { friendHpLt: 99 }]]);
    set('tower_thorn_magic', [['MG_SOULSTRIKE', 9, 50, 5], ['WZ_HEAVENDRIVE', 3, 30, 5], ['MG_THUNDERSTORM', 5, 20, 5], ['MG_LIGHTNINGBOLT', 7, 100, 20], ['WZ_STORMGUST', 5, 5, 15]]);
    set('tower_thorn_pure', [['NPC_SLOWCAST', 5, 100, 30], ['SA_DISPELL', 5, 5, 30]]);
  }
}
/* 兩座塔會出現的怪（算掉落來源用，js/cash_shop.js reachableLootMonsters） */
const towerMobIds = () => new Set([...TOWER_FLOORS, ...TOWER_F99, ...TOWER_NM_FLOORS].flatMap(row => towerParse(row).map(([id]) => id)).filter(id => MONSTERS[id]));
/* 這隻怪在塔的哪幾層（圖鑑用）：['無盡之塔 第 3、8 層', '無盡噩夢之塔 第 101 層'] */
let _towerFloorsOf = null;
function towerFloorTexts(id) {
  if (!_towerFloorsOf) {
    _towerFloorsOf = {};
    const add = (nm, floor, row) => towerParse(row).forEach(([m]) => { const o = (_towerFloorsOf[m] = _towerFloorsOf[m] || [[], []])[nm]; if (!o.includes(floor)) o.push(floor); });
    TOWER_FLOORS.forEach((row, i) => add(0, i + 1, row));
    TOWER_F99.forEach(row => add(0, 99, row));
    TOWER_NM_FLOORS.forEach((row, i) => add(1, i + 1, row));
  }
  return (_towerFloorsOf[id] || []).map((f, nm) => f.length ? `${towerName(nm)} 第 ${f.sort((a, b) => a - b).join('、')} 層` : '').filter(Boolean);
}
/* 開放時才做的：塔專用的怪、骷髏觸角魔的首領資料、主城的 NPC */
function towerOpenUp() {
  TOWER_OPEN = true;
  towerMobs();
  // 官方是首領，原本的資料漏標
  if (MONSTERS.entweihen) Object.assign(MONSTERS.entweihen, { isBoss: true, isMvp: true });
  if (typeof BOSS_SLAVES !== 'undefined' && !BOSS_SLAVES.entweihen) {
    const mobs = ['!tower_thorn_bone', '!tower_thorn_magic', '!tower_thorn_heal', '!tower_thorn_pure'];
    BOSS_SLAVES.entweihen = { spawn: { n: 8, mobs }, recall: [{ n: 4, mobs, cond: 'slavele', val: 2, rate: 10000, delay: 20000 }] };
  }
  if (typeof HUB_LAYOUT === 'undefined' || HUB_LAYOUT.npcs.some(n => n.id === 'tower')) return;
  // 副本區排成弧形：道館、無盡之塔在前，攻城戰、魔法大賽在後（使用者 2026-12-27）
  HUB_LAYOUT.npcs.push({ id: 'tower', name: '詹森船長', bubble: '無盡之塔', role: 'tower', district: 'dungeon', x: -12, y: -0.6, spr: '4_m_seaman' });
  const at = { dojo: [-21, -0.6], gvg: [-18, -3], gmt: [-15, -3] };
  HUB_LAYOUT.npcs.forEach(n => { if (at[n.id]) [n.x, n.y] = at[n.id]; });
  HUB_LAYOUT.districts.find(d => d.id === 'dungeon').x = -16.5;
}
if (TOWER_OPEN) towerOpenUp();

/* ---------------- 進出 ---------------- */
function towerInside() { return !!(state && state.tower && state.mapId === TOWER_MAP && !state.tower.done); }
// 這個角色今天的進度（昨天的不算；人還在塔裡跨過 0 點可以繼續打完）
function towerRun(nm) { return (state && [state.tower, state.towerAlt].find(d => d && d.day === gmtToday() && !!d.nm === !!nm)) || null; }
function towerName(nm) { return nm ? TOWER_NM_NAME : TOWER_NAME; }
// 塔裡的怪：血量與攻擊倍率（召喚的護衛跟著首領）。few＝隻數減少換來的攻擊
function towerNmHp(mon) { return mon && mon.nm ? TOWER_NM_HP : 1; }
function towerNmAtk(mon) { return mon ? (mon.nm ? TOWER_NM_ATK : 1) * (mon.ease || 1) * (mon.few || 1) : 1; }
function towerNmOpen() { return !!wallet().towerTop || (state.towerBest || 0) >= TOWER_TOP; }
function towerParse(row) { return row ? row.split(',').map(x => { const [id, n] = x.split(' '); return [id, +n]; }) : []; }
function towerRawMobs(floor, nm) {
  if (nm) return towerParse(TOWER_NM_FLOORS[floor - 1]);
  if (floor !== 99) return towerParse(TOWER_FLOORS[floor - 1]);
  const sum = {};
  for (let i = 0; i < 7; i++) towerParse(TOWER_F99[Math.floor(rng() * TOWER_F99.length)]).forEach(([id, n]) => { sum[id] = (sum[id] || 0) + n; });
  return Object.entries(sum);
}
/* 普通塔的小怪照比例減半（每種至少 1 隻），MVP 不動；噩夢塔的表本來就少，不減 */
function towerFloorMobs(floor, nm) {
  if (nm == null) nm = !!(state && state.tower && state.tower.nm);
  const raw = towerRawMobs(floor, nm);
  if (nm) return raw;
  const small = raw.filter(([id]) => !MONSTERS[id].isMvp), sum = small.reduce((t, [, n]) => t + n, 0);
  const k = Math.max(sum * TOWER_CUT, TOWER_MOBS_MIN) / sum;
  if (!(k < 1)) return raw;
  return raw.map(([id, n]) => [id, MONSTERS[id].isMvp ? n : Math.max(1, Math.round(n * k))]);
}
/* 換到某一層：排怪，並記下小怪少了幾倍（d.few），出場時換成血量與攻擊 */
function towerSetFloor(d, floor) {
  d.floor = floor;
  d.left = towerFloorMobs(floor, !!d.nm);
  const n = d.left.reduce((t, [id, c]) => t + (MONSTERS[id].isMvp ? 0 : c), 0);
  const was = d.nm ? 0 : floor === 99 ? 33 : towerRawMobs(floor, false).reduce((t, [id, c]) => t + (MONSTERS[id].isMvp ? 0 : c), 0);
  d.few = n && was > n ? was / n : 1;
}
const towerFewHp = k => Math.pow(k || 1, 0.5), towerFewAtk = k => Math.pow(k || 1, 0.25);
function towerBlockReason(nm) {
  if (!TOWER_OPEN) return '還沒開放。';
  const d = towerRun(nm);
  if ((state.baseLevel || 1) < TOWER_MIN_LV) return `要基本等級 ${TOWER_MIN_LV} 以上。`;
  if (nm && !towerNmOpen()) return `要先登上${TOWER_NAME}頂層（這個帳號任一角色都算）。`;
  if (d) {
    if (d.done) return '今天已經登頂了，明天再來。';
    if (d.usedMs >= TOWER_LIMIT_MS) return '今天的時間用完了，明天再來。';
    if (!(d.ashes > 0)) return '黑暗之灰用完了，明天再來。';
  } else {
    const w = wallet()[nm ? 'towerNm' : 'tower'];
    if (w && w.day === gmtToday()) return `這個帳號今天已經用「${w.name}」進過${towerName(nm)}了，明天再來。`;
    if ((state.gold || 0) < TOWER_FEE) return `要捐 ${TOWER_FEE.toLocaleString()}z，鋅幣不足。`;
  }
  if (state.dojo || state.gmt || state.gvg || state.vDuel) return '正在進行其他挑戰。';
  if (state.bossChallenge || state.bossHunt) return '正在挑戰或討伐首領。';
  if (state.travel) return '趕路中，先停下來。';
  if (!(state.hp > 0)) return '倒下時不能進塔。';
  return null;
}
function towerEnter(nm) {
  nm = !!nm;
  const why = towerBlockReason(nm);
  if (why) { logMsg('⚠️ ' + why); return false; }
  const old = towerRun(nm);
  if (!changeMap(TOWER_MAP, { party: true })) return false;
  const last = state.tower;   // 換另一座：手上這座收起來，今天還能回去
  if (last && last !== old && !!last.nm !== nm) state.towerAlt = last;
  if (old) state.tower = old;
  towerRefresh();
  if (old) {
    old.ashes--;
    logMsg(`🗼 用掉 1 個黑暗之灰，回到${towerName(nm)}第 ${old.floor} 層（還剩 ${old.ashes} 個）。`);
  } else {
    state.gold -= TOWER_FEE;
    const day = gmtToday();
    state.tower = { day, floor: 1, left: [], usedMs: 0, ashes: TOWER_ASHES };
    if (nm) state.tower.nm = true;
    towerSetFloor(state.tower, 1);
    wallet()[nm ? 'towerNm' : 'tower'] = { day, name: state.name };
    walletTouch();
    questCount('dungeon', 1);
    logMsg(`🗼 進入${towerName(nm)}！拿到 ${TOWER_ASHES} 個黑暗之灰，出塔後可以用它再進來。`);
  }
  towerStartFloor();
  saveGame();
  return true;
}
function towerStartFloor() {
  const d = state.tower;
  state.monsters = []; state.monster = null; state.bossCasts = [];
  _towerField = null;
  d.restAt = gameNow() + TOWER_REST_MS;
  d.downAt = 0;
  towerStatStart();
  if (typeof renderMapTab === 'function' && towerInside()) renderMapTab();
  logMsg(`🗼 第 ${d.floor} 層：${d.left.filter(([, n]) => n > 0).map(([id, n]) => `${MONSTERS[id].name}×${n}`).join('、')}`);
}
/* ---- 沒打贏的結算（使用者 2026-12-28）----
   統計列跟道館共用（js/dojo.js dojoStatStart），一層一張、只放記憶體；全隊倒下或時間到才跳。
   一層可能有幾十隻，怪按種類併成一列；ref 是假的，剩幾隻看 state.tower.left */
function towerStatStart() {
  const d = state.tower;
  if (typeof dojoStatStart !== 'function') return;
  dojoStatStart();
  const B = dojoStatB();
  if (!B) return;
  const plan = towerFloorMobs(d.floor);
  const row = id => { const r = { ref: { hp: 1, maxHp: 1 }, side: 'foe', id, name: MONSTERS[id].name, job: '', dmg: 0, taken: 0, heal: 0, potion: 0, downs: [], skills: {} }; B.stats.push(r); return r; };
  B.tower = plan;
  B.partial = plan.reduce((t, [, n]) => t + n, 0) !== towerLeft();
  B.rowOf = ref => {
    if (!ref || !ref.defId) return dojoRowOf(ref);
    const id = ref.tw || ref.defId;   // 變成別的怪也算原本那種；護衛第一次出手或挨打才加
    return B.stats.find(r => r.id === id) || (MONSTERS[id] ? row(id) : null);
  };
  plan.forEach(([id]) => row(id));
}
function towerStatEnd(why) {
  const B = typeof dojoStatB === 'function' ? dojoStatB() : null, d = state.tower;
  if (!B || !B.tower) return null;
  const rows = dojoStatRows();
  dojoStatClear();
  rows.forEach((r, i) => {
    r.downN = r.downs.length; r.downs = r.downs.slice(-1); r.skills = r.skills.slice(0, BOSS_REPORT_SKILLS_MAX);
    if (r.side !== 'foe') return;
    const id = B.stats[i].id, p = B.tower.find(x => x[0] === id), e = d.left.find(x => x[0] === id);
    if (!p) { r.guard = true; return; }
    r.total = p[1]; r.left = e ? e[1] : 0;
    const m = r.total === 1 && r.left && state.monsters.find(x => x.tw === id && x.hp > 0);
    if (m) r.hpPct = Math.max(0.1, Math.round(m.hp / m.maxHp * 1000) / 10);
  });
  rows.sort((a, b) => (b.left > 0) - (a.left > 0));   // 還沒清光的排前面（我方沒有 left，順序不變）
  return { kind: 'tower', title: `${towerName(d.nm)} 第 ${d.floor} 層`, win: false, why, ms: Math.max(0, gameNow() - B.startAt), usedMs: d.usedMs,
    left: towerLeft(), partial: B.partial, floor: d.floor, best: state[d.nm ? 'towerBestNm' : 'towerBest'] || 0,
    ashes: d.ashes, back: !!towerRun(d.nm) && d.ashes > 0 && d.usedMs < TOWER_LIMIT_MS, over: !towerRun(d.nm), rows };
}
// 離開（自己走、時間到、登頂、全隊倒下）。fail：沒打贏的原因，有給才跳結算
function towerLeave(why, fail) {
  const d = state.tower;
  if (!towerInside() && !(d && d.done && state.mapId === TOWER_MAP)) return;
  const rep = fail ? towerStatEnd(fail) : null;
  if (typeof dojoStatClear === 'function') dojoStatClear();
  state.monsters = []; state.monster = null; state.bossCasts = [];
  if (why) logMsg('🗼 ' + why);
  const dead = !(state.hp > 0);
  changeMap(HUB_TOWN, { party: true, tower: true });
  if (dead) {
    state.deaths = (state.deaths || 0) + 1;
    reviveAlliesInTown();
    state.hp = state.maxHp; state.sp = state.maxSp;
    state.lastAttackTime = gameNow();
  }
  towerRefresh();
  saveGame();
  if (rep && typeof showGvgStats === 'function') showGvgStats(rep);
}
// changeMap 不換配樂與地板
function towerRefresh() {
  if (typeof playMapMusic === 'function') playMapMusic();
  if (typeof renderMapBackground === 'function') renderMapBackground();
  if (typeof renderMapTab === 'function') renderMapTab();
}

/* ---------------- 每拍 ---------------- */
function towerLeft() { return ((state.tower && state.tower.left) || []).reduce((t, [, n]) => t + n, 0); }
/* 這一層的怪在哪裡：{ d: 進度, floor, cx, cy, mobs: [{ k, id, x, y, hp, alive }] }，世界座標。
   不存檔——讀檔後照 state.tower.left 重新擺一次 */
let _towerField = null;
/* 打倒一隻（killMonster 一開始呼叫）：用出場時記的種類扣，蟲蛹變成別的怪也算同一隻 */
function towerKill(mon) {
  const o = allyOwnerState(), d = o && o.tower;
  if (!mon.tw || !d) return;
  const e = d.left.find(x => x[0] === mon.tw), f = _towerField && _towerField.mobs[mon.tk];
  if (e && e[1] > 0) e[1]--;
  const B = typeof dojoStatB === 'function' ? dojoStatB() : null, L = B && B.tower && (B.rowOf(mon) || {})._last;
  if (L && L.row) actorStatSkill(L.row, L.what).kills++;
  if (f) f.alive = false;
}
/* 這隻還沒發現人：站著不動（引擎的怪物走動、首領放招前看）。走近或被打到就醒，之後一直追 */
function towerIdle(mon) {
  if (!mon.tw || mon.awake) return false;
  if (mon.d > TOWER_SIGHT && mon.hp >= mon.maxHp) return true;
  mon.awake = true;
  const def = MONSTERS[mon.defId];
  if (def.isMvp) {
    logMsg(`⚠️ ${def.icon || ''} ${def.name}（MVP）發現你了！`);
    summonBossSlaves(def, mon);
  }
  return false;
}
function towerField() {
  const d = state.tower;
  if (_towerField && _towerField.d === d && _towerField.floor === d.floor) return _towerField;
  const cx = state.worldX || 0, cy = state.worldY || 0, mobs = [];
  d.left.forEach(([id, n]) => {
    for (; n > 0; n--) {
      let x, y;
      do { x = (rng() * 2 - 1) * TOWER_HALF; y = (rng() * 2 - 1) * TOWER_HALF; } while (Math.hypot(x, y) < TOWER_START_SAFE);
      mobs.push({ k: mobs.length, id, x: cx + x, y: cy + y, alive: true });
    }
  });
  return (_towerField = { d, floor: d.floor, cx, cy, mobs });
}
/* 走到附近的上場（跟野外同一個距離）；走散的放回地圖上原來那個位置 */
function towerSpawn() {
  const F = towerField(), wx = state.worldX || 0, wy = state.worldY || 0, on = {};
  state.monsters.slice().forEach(m => {   // 首領醒來會叫小兵進場，用副本
    if (!m.tw || !(m.hp > 0)) return;
    towerIdle(m);   // 不會走動的怪（曼陀羅、骷髏觸角魔）也要在這裡醒
    on[m.tk] = true;
    const e = F.mobs[m.tk];
    e.x = wx + m.d * Math.cos(m.a || 0); e.y = wy + m.d * Math.sin(m.a || 0);
  });
  F.mobs.forEach(e => {
    if (!e.alive || on[e.k]) return;
    const x = e.x - wx, y = e.y - wy, dist = Math.hypot(x, y);
    if (dist > mobActiveDist()) return;
    const def = MONSTERS[e.id];
    state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
    const nm = !!state.tower.nm, few = def.isMvp ? 1 : state.tower.few || 1;
    const hp = Math.round(def.hp * towerNmHp({ nm }) * towerFewHp(few));
    const mon = Object.assign({ defId: e.id, hp, maxHp: hp, id: state.monsterIdCounter, spawnedAt: gameNow(), tw: e.id, tk: e.k }, rollMonsterSpot());
    mon.d = dist; mon.a = Math.atan2(y, x);
    if (few > 1) mon.few = towerFewAtk(few);
    if (nm) mon.nm = true;
    const ease = nm ? (def.isBoss && state.tower.floor >= TOWER_NM_EASE_FROM ? TOWER_NM_EASE : 0) : TOWER_EASE[state.tower.floor];
    if (ease) mon.ease = ease;
    if (def.towerOnly) mon.noLoot = true;
    if (def.isBoss) mon.fieldBoss = true;   // 不當成離線的首領擊殺時間
    state.monsters.push(mon);
    codexRecordSeen(e.id);
  });
  state.monster = state.monsters[0] || null;
}
// 最近、還沒上場的那隻在哪（自動走過去、戰鬥畫面上的方向提示共用）
function towerNearest() {
  const F = _towerField;
  if (!F || !towerInside() || F.d !== state.tower) return null;
  let best = null;
  F.mobs.forEach(e => {
    if (!e.alive) return;
    const x = e.x - (state.worldX || 0), y = e.y - (state.worldY || 0), d = Math.hypot(x, y);
    if (!best || d < best.d) best = { d, a: Math.atan2(y, x) };
  });
  return best;
}
/* 附近沒怪：走去找最近的（tickRoam 呼叫）。回傳 true＝塔裡，不用再漫遊 */
function towerSeek(dt) {
  if (!towerInside()) return false;
  const t = gameNow() >= (state.tower.restAt || 0) && towerNearest();
  if (t && t.d > 0.5) { state.roamDir = t.a; playerMoveBy(Math.min(t.d, dt / PLAYER_WALK_MS), t.a); }
  return true;
}
function tickTower(now) {
  const d = state && state.tower;
  if (!d || state.mapId !== TOWER_MAP) { if (d) d.tickAt = 0; return; }
  if (d.done) return;
  d.usedMs += Math.max(0, Math.min(2000, now - (d.tickAt || now)));   // 分頁睡著、離線的時間不算
  d.tickAt = now;
  if (d.usedMs >= TOWER_LIMIT_MS) return towerLeave(`4 小時到了，停在第 ${d.floor} 層。`, '4 小時到了');
  if (!towerLeft()) {
    towerRecord(d.floor);
    if (d.floor >= TOWER_TOP) {
      d.done = true;
      logMsg(`🏆 登上${towerName(d.nm)}頂層！用時 ${towerClock(d.usedMs)}。`, 'loot');
      if (typeof dojoNotify === 'function') dojoNotify(`🏆 登上${towerName(d.nm)}頂層！`, `用時 ${towerClock(d.usedMs)}`);
      return towerLeave('');
    }
    if (state.towerManual && !d.go) return;   // 手動上樓：清光後留在原地，等玩家按「上樓」
    d.go = false;
    towerSetFloor(d, d.floor + 1);
    if (d.floor % 10 === 1 && typeof dojoNotify === 'function') dojoNotify(`🗼 突破第 ${d.floor - 1} 層！`, '');
    towerStartFloor();
    saveGame();
    return;
  }
  if (now < (d.restAt || 0)) return;
  state.monsters.forEach(m => { if (m.tw && m.awake && m.hp > 0 && MONSTERS[m.defId].isMvp) tickBossSlaveRecall(m, now); });
  towerSpawn();
}
/* 清光後自動上樓或等玩家按（使用者 2026-12-27）。state.towerManual 跟著角色存，預設自動 */
function towerWaiting() { return towerInside() && !!state.towerManual && !towerLeft(); }
function towerNext() { if (towerWaiting()) { state.tower.go = true; tickTower(gameNow()); } }
function towerSetManual(on) { state.towerManual = !!on; saveGame(); }
function towerRecord(floor) {
  const key = state.tower.nm ? 'towerBestNm' : 'towerBest';
  if (floor > (state[key] || 0)) state[key] = floor;
  if (key === 'towerBest' && floor >= TOWER_TOP) { wallet().towerTop = true; walletTouch(); }
}
function towerClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), p = n => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}
function towerSkillBlocked(skillId) { const o = allyOwnerState(); return !!(o && o.mapId === TOWER_MAP && TOWER_BLOCKED.has(skillId)); }
/* 讀檔：還在塔裡就從這一層剩下的怪接著打（場上那批滿血重來）；沒有進度的（隊友、過期）放回主城 */
function towerOnLoad() {
  if (state.mapId !== TOWER_MAP) return;
  state.monsters = []; state.monster = null; state.bossCasts = [];
  const d = state.tower;
  if (!TOWER_OPEN || !d || d.done || !Array.isArray(d.left)) { state.mapId = HUB_TOWN; return; }
  if (!(state.hp > 0)) { state.mapId = HUB_TOWN; state.hp = state.maxHp; state.sp = state.maxSp; return; }   // 倒著存檔的：當作被抬出塔
  d.left = d.left.filter(([id]) => MONSTERS[id]);
  d.tickAt = 0;
  d.restAt = gameNow() + TOWER_REST_MS;
  towerStatStart();
}
