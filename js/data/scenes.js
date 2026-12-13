// 장면 정의: 배경(테마 · 시간 · 소품) + 탐색할 수 있는 사람과 사물
// 사물: kind npc | ghost | mon | spot | exit | deco, run = 대본 라벨, when = 조건
// must: 이야기를 이어 가려면 꼭 들러야 하는 곳 — 이것만 머리 위에 ! 가 뜸. 나머지는 가까이 가야 이름표가 뜸
const G = 200;

const villageProps = (lit = true) => [
  { t: 'tree', kind: 'pine', x: 20, h: 80 },
  { t: 'house', x: 40, w: 96, h: 58, door: true, chimney: true, lit, wall: '#5a4a40' }, // 에다의 집
  { t: 'laundry', x: 140, w: 70, y: 120 },
  { t: 'fence', x: 150, w: 56 },
  { t: 'well', x: 250 },
  { t: 'house', x: 300, w: 110, h: 66, door: true, sign: true, signCol: '#c89060', lit, wall: '#4e4038' }, // 대장간
  { t: 'barrel', x: 420 },
  { t: 'crate', x: 436 },
  { t: 'pedestal', x: 520, dim: true },
  { t: 'table', x: 590, box: true, candle: true },
  { t: 'house', x: 640, w: 120, h: 72, door: true, chimney: true, lit, stone: true, wall: '#5a5458', roof: '#3a2a2e' }, // 촌장 집
  { t: 'lamp', x: 780, h: 40, lit },
  { t: 'tree', kind: 'pine', x: 820, h: 90 },
  { t: 'fence', x: 836, w: 50 },
];

export const SCENES = {
  title: {
    id: 'title', name: '', width: 480, theme: 'lake', time: 'night', weather: 'ash', dark: 0.3, music: 'title', amb: 'water',
    props: [{ t: 'dock', x0: 180, x1: 420 }, { t: 'lamp', x: 230, h: 36 }, { t: 'boat', x: 400, y: G + 16, w: 46 }, { t: 'reeds', x: 120, w: 50 }, { t: 'reeds', x: 440, w: 40 }],
  },

  // ───── 서장: 하솔 ─────
  dock: {
    id: 'dock', name: '하솔 — 선착장', width: 640, theme: 'lake', time: 'night', weather: 'ash', dark: 0.35, music: 'night', amb: 'water',
    props: [
      { t: 'reeds', x: 0, w: 60 },
      { t: 'dock', x0: 40, x1: 640 },
      { t: 'lamp', x: 120, h: 38 },
      { t: 'boat', x: 250, y: G + 16, w: 50 },
      { t: 'barrel', x: 330 },
      { t: 'crate', x: 345 },
      { t: 'lamp', x: 470, h: 38 },
      { t: 'boat', x: 560, y: G + 18, w: 44 },
      { t: 'reeds', x: 600, w: 40, front: true },
    ],
  },
  village: {
    id: 'village', name: '하솔 — 마을', width: 900, theme: 'village', time: 'night', weather: 'ash', dark: 0.32, music: 'night', amb: 'wind', road: true,
    props: villageProps(true),
    objects: [
      { id: 'v_exit_dock', kind: 'exit', x: 14, label: '선착장', run: 'v_exit_dock', dir: -1 },
      { id: 'v_eda', kind: 'npc', look: 'eda', x: 88, face: 1, run: 'v_eda', label: '에다' },
      { id: 'v_laundry', kind: 'spot', x: 150, h: 40, run: 'v_laundry', label: '빨랫줄' },
      { id: 'v_woman', kind: 'npc', look: 'villager_f', x: 196, face: -1, run: 'v_woman', label: '빨래하는 아낙' },
      { id: 'v_tobi', kind: 'npc', look: 'tobi', x: 268, face: -1, run: 'v_tobi', label: '토비' },
      { id: 'v_holt', kind: 'npc', look: 'smith', x: 362, face: 1, run: 'v_holt', label: '대장장이 홀트' },
      { id: 'v_crate', kind: 'spot', x: 430, h: 26, run: 'v_crate', label: '기사단의 짐' },
      { id: 'v_corwin', kind: 'npc', look: 'corwin', x: 470, face: 1, run: 'v_corwin', label: '젊은 기사' },
      { id: 'v_lamp', kind: 'spot', x: 520, h: 60, run: 'v_lamp', label: '마을의 등불' },
      { id: 'v_box', kind: 'spot', x: 590, h: 34, run: 'v_box', label: '제비뽑기 상자' },
      { id: 'v_godwin', kind: 'npc', look: 'godwin', x: 700, face: -1, run: 'v_godwin', label: '촌장 고드윈' },
      { id: 'v_bran', kind: 'npc', look: 'bran', x: 800, face: -1, run: 'v_bran', label: '브란' },
      { id: 'v_fence', kind: 'spot', x: 860, h: 28, run: 'v_fence', label: '호숫가 울타리' },
    ],
  },
  village_dawn: {
    id: 'village_dawn', name: '하솔 — 새벽', width: 900, theme: 'village', time: 'dawn', weather: 'ash', dark: 0, music: 'sad', amb: 'wind', road: true,
    props: villageProps(false),
  },

  // ───── 1장: 잿빛 숲 ─────
  wood: {
    id: 'wood', name: '잿빛 숲', width: 1000, theme: 'forest', time: 'ashday', dead: true, weather: 'ash', dark: 0.12, music: 'wood', amb: 'wind', fogA: 0.3,
    props: [
      { t: 'tree', kind: 'dead', x: 60, h: 90 },
      { t: 'rocks', x: 160 },
      { t: 'tree', kind: 'dead', x: 260, h: 70 },
      { t: 'cart', x: 380 },
      { t: 'tree', kind: 'dead', x: 520, h: 100 },
      { t: 'rocks', x: 640, n: 3 },
      { t: 'tree', kind: 'dead', x: 760, h: 80 },
      { t: 'tree', kind: 'dead', x: 900, h: 110 },
      { t: 'tree', kind: 'dead', x: 980, h: 70, front: true },
    ],
    objects: [
      { id: 'w_cart', kind: 'spot', x: 380, h: 30, run: 'w_cart', label: '부서진 마차' },
      { id: 'w_rocks', kind: 'spot', x: 165, h: 22, run: 'w_rocks', label: '재에 덮인 바위' },
      { id: 'w_tree', kind: 'spot', x: 262, h: 60, run: 'w_tree', label: '불탄 고목' },
      { id: 'w_mark', kind: 'spot', x: 760, h: 60, run: 'w_mark', label: '표식이 새겨진 나무' },
      { id: 'w_herb', kind: 'spot', x: 640, h: 16, run: 'w_herb', label: '잿빛 약초', when: '!w_herb_taken' },
      { id: 'w_corwin', kind: 'npc', look: 'corwin', x: 470, face: -1, run: 'w_corwin', label: '코윈' },
      { id: 'w_bran', kind: 'npc', look: 'bran', x: 820, face: -1, run: 'w_bran', label: '브란' },
      { id: 'w_exit', kind: 'exit', x: 985, label: '숲 깊은 곳', run: 'w_exit', dir: 1 },
    ],
    // 마차 옆 시신 → 묻어 주면 칼을 꽂은 흙무덤, 약초는 캐면 사라짐
    condProps: [
      { t: 'corpse', x: 434, dir: 1, when: '!cart_done' },
      { t: 'mound', x: 434, when: 'cart_done' },
      { t: 'herb', x: 646, when: '!w_herb_taken' },
    ],
  },
  wood_ruin: {
    id: 'wood_ruin', name: '느릅골 — 버려진 마을', width: 720, theme: 'forest', time: 'ashday', dead: true, weather: 'ash', dark: 0.18, music: 'wood', amb: 'wind', fogA: 0.35,
    props: [
      { t: 'house', x: 30, w: 90, h: 54, ruin: true, lit: false, wall: '#4a4440', roof: '#3a3034' },
      { t: 'fence', x: 130, w: 40 },
      { t: 'well', x: 260 },
      { t: 'house', x: 340, w: 100, h: 60, ruin: true, lit: false, wall: '#4e4644', roof: '#3a3034', door: true },
      { t: 'grave', x: 480 },
      { t: 'grave', x: 500 },
      { t: 'tree', kind: 'dead', x: 560, h: 80 },
      { t: 'ruinwall', x: 600, w: 70, h: 50 },
    ],
  },
  camp: {
    id: 'camp', name: '잿빛 숲 — 야영지', width: 520, theme: 'forest', time: 'night', dead: true, dark: 0.55, music: 'camp', amb: 'fire', fogA: 0.18,
    props: [
      { t: 'tree', kind: 'dead', x: 30, h: 90 },
      { t: 'tent', x: 110, w: 46 },
      { t: 'campfire', x: 250 },
      { t: 'rocks', x: 330, n: 2 },
      { t: 'tent', x: 420, w: 40, col: '#5a4a5a' },
      { t: 'tree', kind: 'dead', x: 500, h: 100 },
    ],
    objects: [
      { id: 'c_mira', kind: 'npc', look: 'mira', x: 222, face: 1, run: 'c_mira', label: '미라', pose: 'kneel' },
      { id: 'c_bran', kind: 'npc', look: 'bran', x: 300, face: -1, run: 'c_bran', label: '브란' },
      { id: 'c_pack', kind: 'spot', x: 345, h: 20, run: 'c_pack', label: '브란의 짐' },
      { id: 'c_corwin', kind: 'npc', look: 'corwin', x: 140, face: 1, run: 'c_corwin', label: '코윈', pose: 'kneel' },
      { id: 'c_serin', kind: 'npc', look: 'serin', x: 440, face: -1, run: 'c_serin', label: '세린', pose: 'kneel', when: "serin_fate=='prisoner'" },
      { id: 'c_sleep', kind: 'spot', x: 110, h: 24, run: 'c_sleep', label: '잠자리에 든다', verb: '쉬기', must: true },
    ],
  },

  // ───── 2장: 소금 나루 ─────
  riverroad: {
    id: 'riverroad', name: '강변 길', width: 800, theme: 'village', time: 'dusk', weather: 'ash', dark: 0.1, music: 'calm', amb: 'wind', road: true,
    props: [{ t: 'tree', kind: 'oak', x: 80, h: 60 }, { t: 'sign', x: 300 }, { t: 'rocks', x: 420 }, { t: 'tree', kind: 'oak', x: 560, h: 70, leaf: '#3a3a2e' }, { t: 'fence', x: 640, w: 80 }],
  },
  saltford: {
    id: 'saltford', name: '소금 나루', width: 1100, theme: 'town', time: 'night', weather: 'ash', dark: 0.4, music: 'tension', amb: 'wind',
    props: [
      { t: 'wallgate', x: 0, w: 90, h: 110, col: '#5a5660' },
      { t: 'house', x: 110, w: 100, h: 70, door: true, stone: true, wall: '#5a5458', roof: '#2e3440', lit: true, flat: false }, // 예배당
      { t: 'banner', x: 160, y: 60, h: 40, col: '#3a3a5a' },
      { t: 'house', x: 250, w: 90, h: 58, door: true, lit: true, wall: '#4e4440' }, // 의원
      { t: 'beacon', x: 420, h: 96, dim: true, id: 'beacon' },
      { t: 'barricade', x: 470, w: 50 },
      { t: 'house', x: 560, w: 120, h: 62, door: true, wall: '#4a3e36', roof: '#3a2e2a', lit: false, win: 3 }, // 창고
      { t: 'crate', x: 700 },
      { t: 'crate', x: 714, s: 10 },
      { t: 'barrel', x: 730 },
      { t: 'house', x: 780, w: 140, h: 84, door: true, stone: true, chimney: true, wall: '#6a6064', roof: '#4a2a34', lit: true, win: 3 }, // 행정관 저택
      { t: 'lamp', x: 950, h: 44 },
      { t: 'fence', x: 980, w: 100 },
    ],
    objects: [
      { id: 's_chapel', kind: 'spot', x: 160, h: 40, run: 's_chapel', label: '예배당 (사제 일사)', verb: '들어가기', must: true },
      { id: 's_gate', kind: 'spot', x: 70, h: 50, run: 's_gate', label: '성문 게시판' },
      { id: 's_clinic', kind: 'spot', x: 295, h: 40, run: 's_clinic', label: '의원 (코윈)', verb: '들어가기' },
      { id: 's_fin', kind: 'npc', look: 'fin', x: 360, face: 1, run: 's_fin', label: '고아 소년' },
      { id: 's_beacon', kind: 'spot', x: 420, h: 110, run: 's_beacon', label: '꺼져 가는 등불' },
      { id: 's_serin', kind: 'npc', look: 'serin', x: 520, face: -1, run: 's_serin', label: '세린', when: "!serin_joined && (serin_fate=='prisoner' || serin_fate=='released')" },
      { id: 's_warehouse', kind: 'spot', x: 620, h: 40, run: 's_warehouse', label: '잠긴 창고', verb: '조사', must: true },
      { id: 's_crates', kind: 'spot', x: 716, h: 26, run: 's_crates', label: '빈 상자 더미' },
      { id: 's_manor', kind: 'spot', x: 850, h: 40, run: 's_manor', label: '행정관 저택' },
      { id: 's_lamppost', kind: 'spot', x: 950, h: 50, run: 's_lamppost', label: '저택 앞 가로등' },
      { id: 's_pier', kind: 'exit', x: 1086, label: '부두', run: 's_pier', dir: 1 },
      { id: 's_mira', kind: 'npc', look: 'mira', x: 450, face: -1, run: 's_mira', label: '미라' },
      { id: 's_bran', kind: 'npc', look: 'bran', x: 390, face: 1, run: 's_bran', label: '브란' },
    ],
  },
  chapel: {
    id: 'chapel', name: '소금 나루 — 예배당', width: 480, theme: 'interior', time: 'night', wallKind: 'stone', wall: '#3a3844', floor: '#2a2630', dark: 0.35, music: 'calm', grass: false,
    props: [{ t: 'window', x: 220, y: 40, w: 40, h: 70, kind: 'stained', arched: true }, { t: 'candle', x: 150, y: G - 30 }, { t: 'candle', x: 330, y: G - 30 }, { t: 'pillar', x: 80, h: 200, col: '#4a4656' }, { t: 'pillar', x: 400, h: 200, col: '#4a4656' }, { t: 'table', x: 240 }],
  },
  clinic: {
    id: 'clinic', name: '소금 나루 — 의원', width: 480, theme: 'interior', time: 'night', wall: '#4a3a30', floor: '#2a2018', dark: 0.3, music: 'calm', grass: false,
    props: [{ t: 'window', x: 80, y: 60, w: 28, h: 36 }, { t: 'bookshelf', x: 320, w: 60, h: 80 }, { t: 'table', x: 200, candle: true }, { t: 'fireplace', x: 420 }],
  },
  warehouse: {
    id: 'warehouse', name: '소금 나루 — 창고', width: 480, theme: 'interior', time: 'night', wall: '#3a2e26', floor: '#221a14', dark: 0.6, music: 'tension', grass: false,
    props: [{ t: 'crate', x: 80, s: 20 }, { t: 'crate', x: 100, s: 14 }, { t: 'barrel', x: 140 }, { t: 'barrel', x: 156 }, { t: 'desk', x: 260 }, { t: 'crate', x: 360, s: 22 }, { t: 'crate', x: 390, s: 16 }, { t: 'barrel', x: 430 }],
  },
  manor: {
    id: 'manor', name: '행정관 저택 — 지하', width: 600, theme: 'interior', time: 'night', wallKind: 'rich', wall: '#4a3038', floor: '#2a1a20', carpet: '#5a2a2a', dark: 0.3, music: 'tension', grass: false,
    props: [{ t: 'painting', x: 70, y: 70 }, { t: 'bookshelf', x: 140, w: 56, h: 84 }, { t: 'fireplace', x: 300 }, { t: 'crate', x: 460, s: 20 }, { t: 'crate', x: 484, s: 20 }, { t: 'crate', x: 472, s: 14, base: G - 20 }, { t: 'candle', x: 540, y: G - 40 }],
  },
  pier: {
    id: 'pier', name: '소금 나루 — 부두', width: 640, theme: 'lake', time: 'night', weather: 'ash', dark: 0.45, music: 'night', amb: 'water', water: '#141c26',
    props: [{ t: 'dock', x0: 0, x1: 600 }, { t: 'lamp', x: 90, h: 38, lit: false }, { t: 'boat', x: 200, y: G + 16, w: 56 }, { t: 'boat', x: 330, y: G + 18, w: 48 }, { t: 'crate', x: 420 }, { t: 'boat', x: 520, y: G + 16, w: 60 }, { t: 'reeds', x: 610, w: 30 }],
  },

  // ───── 3장: 수도원 ─────
  pass: {
    id: 'pass', name: '서리 고개', width: 900, theme: 'mountain', time: 'snow', weather: 'snow', dark: 0.05, music: 'wood', amb: 'wind', groundCol: '#c8ccd8',
    props: [{ t: 'rocks', x: 120, col: '#7a7e8a' }, { t: 'tree', kind: 'pine', x: 260, h: 70, col: '#2a3438' }, { t: 'grave', x: 400 }, { t: 'tree', kind: 'pine', x: 560, h: 90, col: '#2a3438' }, { t: 'rocks', x: 700, col: '#7a7e8a' }, { t: 'tree', kind: 'pine', x: 860, h: 80, col: '#2a3438' }],
  },
  abbey: {
    // 무너진 수도원: 벽 윗부분이 들쭉날쭉 무너져 폭풍 하늘이 보이고, 뚫린 지붕으로 재가 내림
    id: 'abbey', name: '무너진 수도원', width: 1000, theme: 'ruin', time: 'storm', wall: '#3a3a44', floor: '#26242c', dark: 0.5, music: 'night', amb: 'wind', grass: false, weather: 'ash',
    // 남은 벽 높이 lo~hi, keep: [시작, 끝, 높이] 창 · 초상 · 벽난로 쪽 벽은 남음, holes: 벽 구멍, beams: 무너진 들보
    ruin: { lo: 112, hi: 176, keep: [[70, 172, 200], [590, 702, 200], [730, 832, 184]], holes: [[652, 22, 22, 14], [118, 150, 6, 5]], beams: [[172, 24, 300, 66], [586, 12, 452, 60], [832, 34, 934, 92]] },
    props: [
      { t: 'rpillar', x: 40, h: 200, left: 0.55, col: '#4a4856' },
      { t: 'rubble', x: 54, w: 46, h: 16 },
      { t: 'window', x: 110, y: 40, w: 40, h: 80, kind: 'stained', arched: true, broken: true, sky: '#20202c' },
      { t: 'pillar', x: 200, h: 200, col: '#4a4856' },
      { t: 'ashpile', x: 150, w: 44 },
      { t: 'statueT', x: 280, lamp: true },
      { t: 'rpillar', x: 360, h: 200, left: 0.42, col: '#4a4856' },
      { t: 'rubble', x: 374, w: 40, h: 12 },
      { t: 'bookshelf', x: 400, w: 60, h: 100 },
      { t: 'ashpile', x: 478, w: 40, h: 5 },
      { t: 'desk', x: 500 },
      { t: 'bookshelf', x: 540, w: 50, h: 90 },
      { t: 'painting', x: 620, y: 66, girl: true },
      { t: 'pillar', x: 700, h: 200, col: '#4a4856' },
      { t: 'fireplace', x: 780 },
      { t: 'rpillar', x: 860, h: 200, left: 0.3, col: '#4a4856' },
      { t: 'rubble', x: 846, w: 56, h: 18 },
      { t: 'stairs', x: 900, n: 4, col: '#3a3844' },
    ],
    objects: [
      { id: 'a_statue', kind: 'spot', x: 280, h: 118, run: 'a_statue', label: '부서진 성상' },
      { id: 'a_window', kind: 'spot', x: 128, h: 100, run: 'a_window', label: '깨진 색유리 창' },
      { id: 'a_shelf', kind: 'spot', x: 428, h: 60, run: 'a_shelf', label: '약초 서가' },
      { id: 'a_ledger', kind: 'spot', x: 500, h: 30, run: 'a_ledger', label: '책상 위의 장부', must: true },
      { id: 'a_journal', kind: 'spot', x: 560, h: 60, run: 'a_journal', label: '서가' },
      { id: 'a_painting', kind: 'spot', x: 637, h: 100, run: 'a_painting', label: '소녀의 초상' },
      { id: 'a_mira', kind: 'npc', look: 'mira', x: 760, face: -1, run: 'a_mira', label: '미라' },
      { id: 'a_rubble', kind: 'spot', x: 872, h: 26, run: 'a_rubble', label: '돌무더기' },
      { id: 'a_bran', kind: 'npc', look: 'bran', x: 220, face: 1, run: 'a_bran', label: '브란', when: "bran_state!='left'" },
      { id: 'a_serin', kind: 'npc', look: 'serin', x: 340, face: -1, run: 'a_serin', label: '세린', when: 'p_serin' },
      { id: 'a_crypt', kind: 'exit', x: 975, label: '지하 묘소', run: 'a_crypt', dir: 1 },
    ],
  },
  crypt: {
    id: 'crypt', name: '수도원 지하 묘소', width: 480, theme: 'interior', time: 'night', wallKind: 'stone', wall: '#2a2a32', floor: '#1a1a20', dark: 0.7, music: 'grey', grass: false,
    props: [{ t: 'chains', x: 60, n: 3, h: 90 }, { t: 'sarcophagus', x: 180 }, { t: 'candle', x: 250, y: G - 2 }, { t: 'sarcophagus', x: 320 }, { t: 'chains', x: 400, n: 2, h: 70 }],
  },

  // ───── 4장: 회색 ─────
  grey_edge: {
    id: 'grey_edge', name: '회색의 경계', width: 700, theme: 'mountain', time: 'ashday', weather: 'ash', dark: 0.05, music: 'grey', amb: 'wind',
    props: [{ t: 'grave', x: 100 }, { t: 'sign', x: 220 }, { t: 'rocks', x: 380 }, { t: 'tree', kind: 'dead', x: 500, h: 60 }, { t: 'ruinwall', x: 600, w: 60, h: 40 }],
  },
  grey: {
    id: 'grey', name: '회색 속', width: 1000, theme: 'grey', time: 'grey', weather: 'ash', dark: 0, music: 'grey', amb: 'hum',
    props: [{ t: 'house', x: 120, w: 70, h: 40, ruin: true, lit: false, wall: '#9a98a0', roof: '#8a8890' }, { t: 'well', x: 380 }, { t: 'tree', kind: 'dead', x: 560, h: 80, col: '#8a8890' }, { t: 'grave', x: 700 }, { t: 'boat', x: 860, y: G, w: 46 }],
  },
  grey_heart: {
    id: 'grey_heart', name: '회색의 심장', width: 480, theme: 'grey', time: 'grey', weather: 'ash', dark: 0.12, darkCol: '#3a3840', music: 'grey', amb: 'hum',
    props: [{ t: 'ruinwall', x: 40, w: 50, h: 40, col: '#8a8890' }, { t: 'pillar', x: 430, h: 120, col: '#9a98a0', broken: true }],
  },
  memory: {
    id: 'memory', name: '팔 년 전', width: 640, theme: 'lake', time: 'dusk', filter: 'sepia', music: 'memory', amb: 'water',
    props: [{ t: 'dock', x0: 40, x1: 640 }, { t: 'lamp', x: 120, h: 38 }, { t: 'boat', x: 250, y: G + 16, w: 50 }, { t: 'lamp', x: 470, h: 38 }],
  },

  // ───── 5장: 등불의 도시 ─────
  capital_gate: {
    id: 'capital_gate', name: '왕도 — 성문', width: 800, theme: 'town', time: 'dusk', weather: 'embers', dark: 0.1, music: 'capital', amb: 'crowd',
    props: [{ t: 'banner', x: 60, y: 50, col: '#2c3c64' }, { t: 'wallgate', x: 160, w: 200, h: 140, bars: true }, { t: 'banner', x: 400, y: 50, col: '#2c3c64' }, { t: 'cart', x: 520 }, { t: 'lamp', x: 640, h: 50 }, { t: 'crate', x: 720 }],
  },
  lower: {
    id: 'lower', name: '왕도 — 아랫마을', width: 800, theme: 'town', time: 'night', weather: 'ash', dark: 0.55, music: 'tension', amb: 'wind',
    props: [{ t: 'house', x: 40, w: 80, h: 60, lit: false, wall: '#3a3438' }, { t: 'laundry', x: 130, w: 60, y: 118 }, { t: 'house', x: 200, w: 70, h: 54, lit: true, wall: '#3e3638', win: 1 }, { t: 'barrel', x: 300 }, { t: 'well', x: 380 }, { t: 'house', x: 460, w: 90, h: 66, lit: true, wall: '#3a3438', door: true }, { t: 'lamp', x: 600, h: 40, lit: false }, { t: 'barricade', x: 660, w: 60 }],
    objects: [
      { id: 'l_kid', kind: 'npc', look: 'fin', x: 250, face: 1, run: 'l_kid', label: '아이들' },
      { id: 'l_house', kind: 'spot', x: 78, h: 40, run: 'l_house', label: '불 꺼진 집' },
      { id: 'l_laundry', kind: 'spot', x: 160, h: 40, run: 'l_laundry', label: '빨랫줄' },
      { id: 'l_old', kind: 'npc', look: 'villager_m', x: 330, face: -1, run: 'l_old', label: '늙은 짐꾼' },
      { id: 'l_woman', kind: 'npc', look: 'villager_f', x: 420, face: -1, run: 'l_woman', label: '빵 굽는 여자' },
      { id: 'l_mira', kind: 'npc', look: 'mira', x: 510, face: -1, run: 'l_mira', label: '미라', must: true },
      { id: 'l_lamp', kind: 'spot', x: 604, h: 44, run: 'l_lamp', label: '꺼진 가로등' },
      { id: 'l_barricade', kind: 'spot', x: 690, h: 30, run: 'l_barricade', label: '바리케이드' },
      { id: 'l_go', kind: 'exit', x: 780, label: '대감시관의 관저', run: 'l_go', dir: 1 },
    ],
  },
  study: {
    id: 'study', name: '대감시관의 집무실', width: 480, theme: 'interior', time: 'night', wallKind: 'rich', wall: '#3a2a34', floor: '#221a20', carpet: '#3a2a4a', dark: 0.25, music: 'capital', grass: false,
    props: [{ t: 'bookshelf', x: 20, w: 70, h: 110 }, { t: 'window', x: 150, y: 36, w: 50, h: 80, kind: 'lamp', arched: true, sky: '#0e1024' }, { t: 'painting', x: 270, y: 64, girl: true }, { t: 'desk', x: 360 }, { t: 'fireplace', x: 440 }],
  },
  safehouse: {
    id: 'safehouse', name: '왕도 — 숨은 방', width: 520, theme: 'interior', time: 'night', wall: '#3a2e2a', floor: '#221a16', dark: 0.5, music: 'camp', amb: 'fire', grass: false,
    props: [{ t: 'window', x: 70, y: 56, w: 30, h: 40, kind: 'lamp', sky: '#0e1024' }, { t: 'table', x: 190, candle: true }, { t: 'crate', x: 290 }, { t: 'fireplace', x: 420 }],
    objects: [
      { id: 'n_mira', kind: 'npc', look: 'mira', x: 80, face: 1, run: 'n_mira', label: '미라 (창가)', must: true },
      { id: 'n_bran', kind: 'npc', look: 'bran', x: 400, face: -1, run: 'n_bran', label: '브란', when: "p_bran" },
      { id: 'n_serin', kind: 'npc', look: 'serin', x: 270, face: -1, run: 'n_serin', label: '세린', when: 'p_serin', pose: 'kneel' },
      { id: 'n_lantern', kind: 'spot', x: 190, h: 30, run: 'n_lantern', label: '미라의 등불', when: 'ember_planted && !ember_found' },
      { id: 'n_sleep', kind: 'spot', x: 330, h: 24, run: 'n_sleep', label: '마지막 밤을 보낸다', verb: '쉬기', must: true },
      { id: 'n_hearth', kind: 'spot', x: 452, h: 30, run: 'n_hearth', label: '화덕 옆 바구니' },
    ],
  },
  plaza: {
    id: 'plaza', name: '왕도 — 등불 광장', width: 900, theme: 'town', time: 'dusk', weather: 'embers', dark: 0.05, music: 'capital', amb: 'crowd',
    props: [{ t: 'banner', x: 60, y: 40, col: '#2c3c64' }, { t: 'statue', x: 180 }, { t: 'banner', x: 300, y: 40, col: '#2c3c64' }, { t: 'lamp', x: 380, h: 50 }, { t: 'wallgate', x: 560, w: 220, h: 160, col: '#7a7480' }, { t: 'banner', x: 820, y: 40, col: '#2c3c64' }],
  },
  tower: {
    id: 'tower', name: '대등의 탑', width: 700, theme: 'interior', time: 'night', wallKind: 'stone', wall: '#3a3844', floor: '#2a2834', dark: 0.3, music: 'boss', grass: false,
    props: [{ t: 'window', x: 80, y: 40, w: 30, h: 60, kind: 'lamp', arched: true }, { t: 'stairs', x: 200, n: 6, col: '#4a4856' }, { t: 'banner', x: 420, y: 40, col: '#2c3c64' }, { t: 'window', x: 520, y: 40, w: 30, h: 60, kind: 'lamp', arched: true }, { t: 'candle', x: 640, y: G - 50 }],
  },
  chamber: {
    id: 'chamber', name: '대등 — 불의 방', width: 480, theme: 'chamber', time: 'night', dark: 0.15, music: 'final', amb: 'hum', lampX: 240, grass: false,
    props: [{ t: 'crystal', x: 240 }],
  },

  // ───── 엔딩 ─────
  lake_dawn: {
    id: 'lake_dawn', name: '하솔', width: 640, theme: 'lake', time: 'dawn', dark: 0, music: 'hope', amb: 'water',
    props: [{ t: 'reeds', x: 0, w: 60 }, { t: 'dock', x0: 40, x1: 640 }, { t: 'lamp', x: 120, h: 38, lit: false }, { t: 'boat', x: 250, y: G + 16, w: 50 }, { t: 'lamp', x: 470, h: 38, lit: false }],
  },
  lake_night: {
    id: 'lake_night', name: '하솔', width: 640, theme: 'lake', time: 'night', weather: 'ash', dark: 0.45, music: 'sad', amb: 'water',
    props: [{ t: 'reeds', x: 0, w: 60 }, { t: 'dock', x0: 40, x1: 640 }, { t: 'lamp', x: 120, h: 38 }, { t: 'boat', x: 250, y: G + 16, w: 50 }, { t: 'lamp', x: 470, h: 38 }],
  },
  capital_dawn: {
    id: 'capital_dawn', name: '왕도', width: 900, theme: 'town', time: 'dawn', weather: 'light', dark: 0, music: 'hope', amb: 'off',
    props: [{ t: 'statue', x: 180 }, { t: 'lamp', x: 380, h: 50, lit: false }, { t: 'wallgate', x: 560, w: 220, h: 160, col: '#7a7480' }],
  },
  capital_ash: {
    id: 'capital_ash', name: '왕도', width: 900, theme: 'town', time: 'storm', weather: 'ash', dark: 0.5, music: 'sad', amb: 'wind',
    props: [{ t: 'statue', x: 180 }, { t: 'barricade', x: 300, w: 60 }, { t: 'lamp', x: 380, h: 50, lit: false }, { t: 'wallgate', x: 560, w: 220, h: 160, col: '#5a5460' }],
  },
  faraway: {
    id: 'faraway', name: '먼 곳', width: 640, theme: 'village', time: 'day', dark: 0, music: 'calm', amb: 'wind',
    props: [{ t: 'tree', kind: 'oak', x: 80, h: 60, leaf: '#3a4a34' }, { t: 'hut', x: 200 }, { t: 'fence', x: 290, w: 60 }, { t: 'tree', kind: 'oak', x: 480, h: 70, leaf: '#3a4a34' }],
  },
};
