// 전투 데이터: 동료 · 기술 · 적 · 적 행동 · 조우
export const HEROES = {
  ian: { name: '이안', hp: [64, 13], atk: [11, 2.3], def: [3, 1.1], spd: 10, row: 2 },
  mira: { name: '미라', hp: [48, 9.5], atk: [8, 1.7], def: [2, 0.8], spd: 11, row: 4 },
  bran: { name: '브란', hp: [92, 16], atk: [10, 2.1], def: [6, 1.5], spd: 8, row: 0 },
  serin: { name: '세린', hp: [54, 10.5], atk: [12, 2.5], def: [2, 0.9], spd: 14, row: 3 },
  corwin: { name: '코윈', hp: [60, 11], atk: [10, 2.1], def: [4, 1.1], spd: 9, row: 1 },
};

// 장(chapter)마다 자동으로 열리는 기술
export const BASE_SKILLS = {
  ian: [[0, 'ian_strike'], [0, 'ian_guard'], [0, 'ian_hook'], [1, 'ian_sweep']], // 결의는 이야기 속에서 열림
  mira: [[0, 'mira_lamp'], [0, 'mira_heal'], [2, 'mira_requiem'], [2, 'mira_veil'], [3, 'mira_purify']],
  bran: [[0, 'bran_smash'], [0, 'bran_taunt'], [1, 'bran_wall'], [2, 'bran_judgment']],
  serin: [[0, 'serin_twin'], [0, 'serin_poison'], [0, 'serin_smoke'], [3, 'serin_execute']],
  corwin: [[0, 'corwin_slash'], [0, 'corwin_charge'], [0, 'corwin_rally']],
};

export const SKILLS = {
  ian_strike: { name: '찌르기', tgt: 'enemy', pow: 1.0, gain: 1, anim: 'thrust', desc: '갈고리창으로 찌른다.' },
  ian_hook: { name: '걸어 당기기', tgt: 'enemy', pow: 0.7, cost: 1, delay: 50, anim: 'thrust', desc: '갈고리로 걸어 넘어뜨려 적의 차례를 크게 늦춘다.' },
  ian_guard: { name: '수호', tgt: 'ally', protect: true, gain: 1, anim: 'guard', desc: '다음 차례까지 동료 하나에게 오는 공격을 대신 받으며, 자신은 방어 태세를 취한다.' },
  ian_sweep: { name: '휩쓸기', tgt: 'allEnemies', pow: 0.62, cost: 3, anim: 'sweep', desc: '창을 크게 휘둘러 모든 적을 벤다.' },
  ian_resolve: { name: '결의', tgt: 'enemy', pow: 1.6, missing: 1.2, cost: 4, anim: 'thrust', desc: '잃은 체력이 많을수록 강해지는 일격. 끝까지 놓지 않겠다는 마음이 담겼다.' },
  mira_lamp: { name: '등불 휘두르기', tgt: 'enemy', pow: 0.8, vsShade: 1.9, gain: 1, anim: 'lamp', desc: '등불로 후려친다. 재그림자에게 특히 아프다.' },
  mira_heal: { name: '따스한 빛', tgt: 'ally', heal: 0.22, healAtk: 1.0, cleanse: 2, cost: 2, anim: 'cast', desc: '동료 하나의 상처를 감싸고 재 2를 털어낸다.' },
  mira_requiem: { name: '진혼', tgt: 'enemy', pow: 0.9, vsShade: 1.4, rest: 0.42, cost: 2, anim: 'cast', desc: '체력이 42% 이하인 재그림자를 죽이지 않고 고이 잠재운다. 그 밖의 적은 빛으로 공격한다.' },
  mira_veil: { name: '빛의 장막', tgt: 'allAllies', shield: 0.16, shieldAtk: 1.2, cost: 3, anim: 'cast', desc: '모든 동료를 빛의 장막으로 감싸 피해를 막는다.' },
  mira_purify: { name: '정화의 불꽃', tgt: 'allEnemies', pow: 0.55, vsShade: 2.0, cleanseAll: true, cost: 4, anim: 'cast', desc: '모든 동료의 재를 씻어내고 모든 적을 태운다.' },
  bran_smash: { name: '내려치기', tgt: 'enemy', pow: 1.0, gain: 1, anim: 'swing', desc: '검으로 내려친다.' },
  bran_taunt: { name: '도발', tgt: 'self', taunt: 2, guard: true, gain: 1, anim: 'guard', desc: '방패를 두드려 두 차례 동안 적의 공격을 끌어오며, 자신은 방어 태세를 취한다.' },
  bran_wall: { name: '방패벽', tgt: 'self', wall: true, cost: 2, anim: 'guard', desc: '다음 차례까지 모든 동료가 받는 피해를 40% 줄인다.' },
  bran_judgment: { name: '심판', tgt: 'enemy', pow: 1.75, stun: 1, cost: 4, anim: 'swing', desc: '온 힘으로 내려쳐 적을 기절시킨다.' },
  serin_twin: { name: '쌍격', tgt: 'enemy', pow: 0.56, hits: 2, gain: 1, anim: 'thrust', desc: '두 단검으로 연달아 벤다.' },
  serin_poison: { name: '독날', tgt: 'enemy', pow: 0.5, poison: [0.45, 3], cost: 1, anim: 'thrust', desc: '독을 바른 칼날로 베어 세 차례 동안 독 피해를 준다.' },
  serin_smoke: { name: '연막', tgt: 'allAllies', evade: [0.45, 2], cost: 3, anim: 'cast', desc: '연막을 터뜨려 두 차례 동안 동료들이 공격을 더 잘 피하게 한다.' },
  serin_execute: { name: '마무리', tgt: 'enemy', pow: 1.1, execute: [0.35, 2.6], cost: 3, anim: 'thrust', desc: '체력이 35% 이하인 적에게 치명적인 일격을 날린다.' },
  corwin_slash: { name: '베기', tgt: 'enemy', pow: 1.0, gain: 1, anim: 'swing', desc: '검으로 벤다.' },
  corwin_charge: { name: '돌격', tgt: 'enemy', pow: 1.45, cost: 2, anim: 'thrust', desc: '방패를 앞세워 돌진한다.' },
  corwin_rally: { name: '외침', tgt: 'allAllies', buff: 'atk', turns: 2, cost: 2, anim: 'cast', desc: '"등불을 위하여!" 두 차례 동안 동료들의 공격력을 높인다.' },
  guard: { name: '방어', tgt: 'self', guard: true, gain: 1, anim: 'guard', desc: '다음 차례까지 받는 피해를 절반으로 줄이고 빛을 1 모은다.' },
  // 마지막 전투 전용
  mira_call: { name: '이름 부르기', tgt: 'self', channel: true, anim: 'cast', desc: '회색 속의 이름을 부른다.' },
};

// 적 행동
export const EACTS = {
  claw: { name: '할퀴기', kind: 'atk', pow: 1.0, ash: 1 },
  grasp: { name: '움켜쥐기', kind: 'atk', pow: 0.8, ash: 2 },
  smother: { name: '잿빛 숨결', kind: 'aoe', pow: 0.5, ash: 1 },
  slam: { name: '내리찍기', kind: 'heavy', pow: 1.7, ash: 1 },
  wail: { name: '울음', kind: 'none' },
  bite: { name: '물어뜯기', kind: 'atk', pow: 1.0, bleed: [0.3, 2] },
  howl: { name: '울부짖기', kind: 'buff', buff: 'atk', all: true, turns: 2 },
  lunge: { name: '덮치기', kind: 'atk', pow: 1.25, prefer: 'back' },
  slash: { name: '베기', kind: 'atk', pow: 1.0 },
  shot: { name: '조준 사격', kind: 'atk', pow: 1.15, prefer: 'low' },
  volley: { name: '화살비', kind: 'aoe', pow: 0.5 },
  twin: { name: '쌍격', kind: 'atk', pow: 0.6, hits: 2 },
  smoke: { name: '연막', kind: 'buff', evadeSelf: [0.5, 2] },
  poison: { name: '독 단검 던지기', kind: 'atk', pow: 0.6, poison: [0.4, 3], prefer: 'back' },
  stab: { name: '찌르기', kind: 'atk', pow: 1.0 },
  shieldup: { name: '방패 들기', kind: 'def' },
  cleave: { name: '휩쓸기', kind: 'aoe', pow: 0.7 },
  crush: { name: '도끼 내려찍기', kind: 'heavy', pow: 1.9 },
  rally: { name: '독려', kind: 'buff', buff: 'atk', all: true, turns: 2 },
  chain: { name: '사슬 묶기', kind: 'atk', pow: 0.8, stun: 1, prefer: 'high' },
  devour: { name: '삼키기', kind: 'atk', pow: 1.3, drain: 0.5, ash: 1 },
  ashstorm: { name: '재 폭풍', kind: 'aoe', pow: 0.6, ash: 2 },
  black: { name: '검은 불꽃', kind: 'aoe', pow: 0.7, vuln: 2 },
  blades: { name: '칼날 춤', kind: 'atk', pow: 0.55, hits: 3 },
  summon: { name: '부르기', kind: 'summon' },
  quake: { name: '짓누르기', kind: 'heavy', pow: 2.0, ash: 2 },
  wave: { name: '잿빛 파도', kind: 'aoe', pow: 0.65, ash: 2 },
  lance: { name: '빛의 창', kind: 'atk', pow: 1.3, prefer: 'mira' },
  sentence: { name: '등불의 판결', kind: 'heavy', pow: 1.35, aoe: true },
  absorb: { name: '빛 흡수', kind: 'heal', heal: 0.07 },
  ward: { name: '수호 결계', kind: 'def', shieldAll: 0.1 },
  shieldbash: { name: '방패 밀치기', kind: 'atk', pow: 0.9, delay: 30 },
  judgment: { name: '심판', kind: 'heavy', pow: 1.8, stun: 1 },
  taunt_e: { name: '도전', kind: 'def' },
  reach: { name: '손 뻗기', kind: 'atk', pow: 0.9, ash: 2, prefer: 'mira' },
  sob: { name: '흐느낌', kind: 'none' },
};

// 적 (hp·atk는 '보통' 기준)
export const ENEMIES = {
  shade0: { name: '재그림자', art: 'shade', hp: 22, atk: 6, def: 0, spd: 9, shade: true, ai: ['claw', 'claw', 'grasp'] },
  shade: { name: '재그림자', art: 'shade', hp: 30, atk: 9, def: 0, spd: 9, shade: true, ai: ['claw', 'claw', 'grasp'] },
  shade2: { name: '재그림자', art: 'shade', hp: 44, atk: 13, def: 1, spd: 9.5, shade: true, ai: ['claw', 'grasp', 'claw', 'smother'] },
  shade3: { name: '짙은 재그림자', art: 'shade', hp: 62, atk: 17, def: 2, spd: 10, shade: true, ai: ['claw', 'grasp', 'smother', 'claw'] },
  shade_big: { name: '굶주린 재그림자', art: 'shade_big', hp: 90, atk: 14, def: 3, spd: 6.5, shade: true, big: true, pattern: ['smother', 'claw', 'slam'] },
  shade_big2: { name: '굶주린 재그림자', art: 'shade_big', hp: 130, atk: 19, def: 4, spd: 7, shade: true, big: true, pattern: ['smother', 'claw', 'slam'] },
  shade_girl: { name: '작은 재그림자', art: 'shade_girl', hp: 14, atk: 0, def: 0, spd: 6, shade: true, pattern: ['sob'] },
  hound: { name: '재늑대', art: 'hound', hp: 34, atk: 9, def: 1, spd: 14, shade: true, ai: ['bite', 'bite', 'lunge', 'howl'] },
  hound2: { name: '재늑대', art: 'hound', hp: 50, atk: 13, def: 2, spd: 14.5, shade: true, ai: ['bite', 'bite', 'lunge', 'howl'] },
  rebel: { name: '재의 손 투사', look: 'rebel', hp: 44, atk: 10, def: 2, spd: 10, ai: ['slash', 'slash', 'stab'] },
  rebel2: { name: '재의 손 투사', look: 'rebel', hp: 64, atk: 15, def: 3, spd: 10.5, ai: ['slash', 'slash', 'stab', 'rally'] },
  archer: { name: '재의 손 궁수', look: 'archer', hp: 32, atk: 11, def: 1, spd: 12, ai: ['shot', 'shot', 'volley'] },
  archer2: { name: '재의 손 궁수', look: 'archer', hp: 48, atk: 15, def: 2, spd: 12.5, ai: ['shot', 'shot', 'volley'] },
  serin_b: { name: '세린', look: 'serin', hp: 150, atk: 12, def: 2, spd: 15, boss: true, pattern: ['twin', 'poison', 'twin', 'smoke'] },
  guard: { name: '경비병', look: 'guard', hp: 54, atk: 12, def: 4, spd: 9, ai: ['stab', 'stab', 'shieldup'] },
  merc: { name: '용병대장 도르크', look: 'merc', hp: 210, atk: 16, def: 5, spd: 9.5, boss: true, pattern: ['cleave', 'stab', 'rally', 'crush'] },
  bound: { name: '묶인 자', art: 'bound', hp: 300, atk: 17, def: 4, spd: 9, shade: true, boss: true, big: true, pattern: ['chain', 'devour', 'ashstorm', 'devour'] },
  kas: { name: '카스', look: 'kas', hp: 280, atk: 18, def: 4, spd: 13, boss: true, pattern: ['blades', 'black', 'slash', 'rally'] },
  kas2: { name: '카스', look: 'kas', hp: 380, atk: 22, def: 5, spd: 13.5, boss: true, pattern: ['blades', 'black', 'slash', 'blades', 'rally'] },
  colossus: { name: '회색의 거인', art: 'colossus', hp: 540, atk: 20, def: 5, spd: 7, shade: true, boss: true, huge: true, pattern: ['wave', 'quake', 'summon', 'wave', 'reach', 'quake'], summon: 'shade2' },
  knight: { name: '등불 기사', look: 'knight', hp: 86, atk: 17, def: 7, spd: 9, ai: ['slash', 'shieldbash', 'slash', 'shieldup'] },
  tguard: { name: '탑 경비병', look: 'guard', hp: 66, atk: 15, def: 5, spd: 9.5, ai: ['stab', 'stab', 'shieldup'] },
  bran_duel: { name: '브란', look: 'bran', hp: 120, atk: 9, def: 3, spd: 8, boss: true, pattern: ['shieldbash', 'slash', 'shieldup', 'judgment'] },
  bran_b: { name: '브란', look: 'bran', hp: 420, atk: 22, def: 9, spd: 8.5, boss: true, pattern: ['slash', 'shieldbash', 'shieldup', 'judgment', 'slash'] },
  serin_f: { name: '세린', look: 'serin', hp: 300, atk: 20, def: 4, spd: 15, boss: true, pattern: ['twin', 'poison', 'blades', 'smoke'] },
  varek: { name: '대감시관 바렉', look: 'varek', hp: 440, atk: 21, def: 6, spd: 10, boss: true, pattern: ['lance', 'ward', 'sentence', 'lance', 'absorb'] },
  lamp_guard: { name: '등불 수호체', art: 'lamp_guard', hp: 110, atk: 16, def: 8, spd: 8, ai: ['slash', 'slash', 'ward'] },
  heart: { name: '회색', art: 'heart', hp: 9999, atk: 16, def: 99, spd: 7, shade: true, huge: true, untouchable: true, pattern: ['reach', 'summon', 'wave', 'reach', 'summon'], summon: 'shade2' },
  flood: { name: '밀려드는 재', art: 'shade_big', hp: 120, atk: 18, def: 3, spd: 8, shade: true, big: true, pattern: ['smother', 'claw', 'slam'] },
};

// 조우
// party: 고정 편성(없으면 현재 일행) / survive: N라운드 버티면 승리 / endAt: 해당 적 체력이 비율 아래로 내려가면 끝
// waves: { 라운드: [적…] } / protect: 이 동료가 쓰러지면 패배 / events: 전투 중 대사
export const ENCOUNTERS = {
  tut1: { scene: 'dock', cam: 160, enemies: ['shade0', 'shade0'], party: ['ian'], music: 'battle', tutorial: 'basic', light: 2 },
  tut2: {
    scene: 'dock', cam: 160, enemies: ['shade0', 'shade0', 'shade0'], party: ['ian', 'mira'], music: 'battle', tutorial: 'mira',
    events: [{ at: 'start', say: [['미라/진지', '오빠, 뒤로 물러나 있어! …아니, 같이 싸워!']] }],
  },
  duel_bran: {
    scene: 'dock', cam: 160, enemies: ['bran_duel'], party: ['ian'], music: 'boss', losable: true, endAt: { id: 'bran_duel', hp: 0.4 },
    events: [{ at: 'start', say: [['브란/진지', '칼을 뽑았으면 끝까지 해라, 이안.']] }, { at: 'hp', id: 'bran_duel', below: 0.6, say: [['브란', '…팔 년 동안 녹이 슬지는 않았군.']] }],
  },
  wood_hounds: { scene: 'wood', cam: 100, enemies: ['hound', 'hound', 'hound'], music: 'battle' },
  wood_shades: {
    scene: 'wood_ruin', cam: 200, enemies: ['shade', 'shade_big', 'shade', 'shade'], music: 'battle',
    events: [{ at: 'start', say: [['브란/진지', '소리를 듣고 모여들었다. 진형!']] }],
  },
  sol_destroy: { scene: 'wood_ruin', cam: 200, enemies: ['shade_girl'], music: 'sad', noFlee: true },
  ambush: {
    scene: 'wood', cam: 700, enemies: ['rebel', 'serin_b', 'archer', 'rebel'], music: 'boss', endAt: { id: 'serin_b', hp: 0.3 },
    events: [
      { at: 'start', say: [['세린/분노', '그 애만 넘기면 아무도 안 다쳐!'], ['브란/분노', '등불 기사단을 상대로 칼을 들었으면 각오해라.']] },
      { at: 'hp', id: 'serin_b', below: 0.6, say: [['세린/냉소', '기사 나리들 꽤 하네. …하지만 화살은 피할 수 있나?']] },
    ],
  },
  road_shades: { scene: 'riverroad', cam: 200, enemies: ['shade2', 'hound', 'shade2'], music: 'battle' },
  manor_fight: {
    scene: 'saltford', cam: 280, enemies: ['guard', 'merc', 'guard'], music: 'boss',
    events: [{ at: 'start', say: [['도르크', '행정관님 지하실을 봤으면 살려 보낼 수 없지.']] }, { at: 'hp', id: 'merc', below: 0.5, say: [['도르크/분노', '이 정도 돈으론 목숨까지 걸 순 없는데…!']] }],
  },
  pier_defense: {
    scene: 'pier', cam: 100, enemies: ['shade2', 'shade2'], music: 'boss', survive: 6,
    waves: { 1: ['shade2'], 2: ['hound', 'shade2'], 3: ['shade_big'], 4: ['shade2', 'hound'], 5: ['shade2', 'shade2'] },
    events: [{ at: 'start', say: [['이안/진지', '마지막 배가 떠날 때까지 버틴다!']] }, { at: 'round', n: 3, say: [['브란', '절반은 건넜다! 조금만 더!']] }],
  },
  lamp_night: {
    scene: 'saltford', cam: 360, enemies: ['shade2', 'shade_big', 'shade2'], music: 'battle',
    events: [{ at: 'start', say: [['브란/진지', '등불이 다시 타오를 때까지 저것들을 막는다!']] }],
  },
  road_night: { scene: 'saltford', cam: 280, enemies: ['shade2', 'shade2', 'shade_big', 'hound'], music: 'battle' },
  pass_hounds: { scene: 'pass', cam: 200, enemies: ['hound2', 'shade_big', 'hound2'], music: 'battle' },
  ash_revenge: {
    scene: 'pass', cam: 500, enemies: ['rebel2', 'archer2', 'rebel2', 'archer2'], music: 'boss',
    events: [{ at: 'start', say: [['반란군', '세린의 원수다! 한 놈도 살려 보내지 마라!']] }],
  },
  bound: {
    scene: 'crypt', cam: 60, enemies: ['bound'], music: 'boss',
    events: [{ at: 'start', say: [['미라/아픔', '배고파… 이 사람은 너무 오래 굶었어…!']] }, { at: 'hp', id: 'bound', below: 0.5, say: [['오렌@oren/분노', '이름… 내 이름을… 누가…']] }],
  },
  kas_abbey: {
    scene: 'abbey', cam: 200, enemies: ['rebel2', 'kas', 'rebel2'], music: 'boss', endAt: { id: 'kas', hp: 0.45 },
    events: [{ at: 'start', say: [['카스/냉소', '기사단의 개가 된 걸 후회하게 해 주지.']] }],
  },
  grey1: { scene: 'grey', cam: 200, enemies: ['shade2', 'shade3', 'shade2'], music: 'battle' },
  grey_rest: {
    scene: 'grey', cam: 700, enemies: ['shade_big2', 'shade3', 'shade_big2'], music: 'boss',
    events: [{ at: 'start', say: [['브란/진지', '쉬는 사이 등불이 약해지자 몰려왔군.'], ['이안/진지', '미라를 지켜! 한 놈도 다가오게 하지 마!']] }],
  },
  colossus: {
    scene: 'grey_heart', cam: 0, enemies: ['colossus'], music: 'boss',
    events: [{ at: 'start', say: [['미라/놀람', '수백 명이… 하나로 엉켜 있어. 다들 아프다고 울고 있어!']] }, { at: 'hp', id: 'colossus', below: 0.4, say: [['이안/진지', '조금만 더! 놈의 가슴에 박힌 저 불씨를 노려!']] }],
  },
  sewer: { scene: 'lower', cam: 50, enemies: ['hound2', 'shade3', 'hound2'], music: 'battle' },
  tower_gate: {
    scene: 'plaza', cam: 420, enemies: ['tguard', 'knight', 'tguard'], music: 'boss',
    events: [{ at: 'start', say: [['등불 기사', '시종을 빼돌리려는 자들이다! 막아라!']] }],
  },
  kas_tower: {
    scene: 'plaza', cam: 420, enemies: ['rebel2', 'kas2', 'archer2'], music: 'boss',
    events: [{ at: 'start', say: [['카스/분노', '그 아이는 내 계획의 불씨다. 내놔!']] }, { at: 'hp', id: 'kas2', below: 0.5, say: [['카스/분노', '너도 결국 기사단과 같아. 누군가를 태워서 이 세상을 굴리지!']] }],
  },
  bran_stairs: {
    scene: 'tower', cam: 200, enemies: ['knight', 'bran_b', 'knight'], music: 'boss',
    events: [{ at: 'start', say: [['브란/진지', '네가 어떤 길을 골랐든, 여기서부터는 지나갈 수 없다.']] }, { at: 'hp', id: 'bran_b', below: 0.5, say: [['브란/아픔', '…왜 아직도 날 베지 않는 거냐, 이안.']] }],
  },
  serin_final: {
    scene: 'chamber', cam: 0, enemies: ['serin_f'], music: 'boss',
    events: [{ at: 'start', say: [['세린/울음', '너도 똑같아. 테오를 태운 놈들이랑 똑같다고!']] }],
  },
  varek: {
    scene: 'chamber', cam: 0, enemies: ['lamp_guard', 'varek', 'lamp_guard'], music: 'boss',
    events: [{ at: 'start', say: [['바렉/진지', '삼백 년의 빛이다. 네 분노 하나로 끌 수 있을 것 같나.']] }, { at: 'hp', id: 'varek', below: 0.5, say: [['바렉/분노', '나는 내 딸도 바쳤다! 너희가 무엇을 안다고!']] }],
  },
  calling: {
    scene: 'chamber', cam: 0, enemies: ['heart', 'shade3'], music: 'final', survive: 6, protect: 'mira', channel: 'mira',
    waves: { 1: ['shade3'], 2: ['shade_big2'], 3: ['shade3', 'shade3'], 4: ['shade_big2'], 5: ['shade3', 'shade3'] },
    events: [
      { at: 'start', say: [['미라/진지', '지금부터 이름을 부를게. 다 부를 때까지… 나를 지켜 줘.']] },
      { at: 'round', n: 2, say: [['미라/아픔', '들려? 이름이 있는 사람들아… 이제 집에 가도 돼.']] },
      { at: 'round', n: 4, say: [['미라/울음', '너무 많아… 그래도 하나도 빠짐없이 부를 거야!']] },
    ],
  },
  flood: {
    scene: 'chamber', cam: 0, enemies: ['flood', 'shade3', 'shade3'], music: 'boss', survive: 4,
    waves: { 1: ['shade3'], 2: ['flood'], 3: ['shade3', 'shade3'] },
    events: [{ at: 'start', say: [['세린/진지', '등불이 깨졌어! 회색이 밀려온다!'], ['이안/진지', '사람들이 탑을 빠져나갈 때까지 버텨!']] }],
  },
};
