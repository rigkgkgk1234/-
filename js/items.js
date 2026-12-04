// 아이템(블록/벽지/오브젝트) 정의
export const CATS = [
  { id: 'struct', name: '구조', icon: 'brick' },
  { id: 'roof', name: '지붕', icon: 'roofRed_L' },
  { id: 'open', name: '문·창', icon: 'window' },
  { id: 'back', name: '벽지', icon: 'wpYellow' },
  { id: 'furn', name: '가구', icon: 'bedRed' },
  { id: 'kitchen', name: '주방·욕실', icon: 'stove' },
  { id: 'light', name: '조명', icon: 'floorLamp' },
  { id: 'decor', name: '장식', icon: 'plant' },
  { id: 'outdoor', name: '야외', icon: 'tree' },
];

// 블록 (전경)
const B = (id, name, cost, lvl, extra = {}) => ({ id, name, cat: 'struct', kind: 'block', cost, lvl, sprite: id, solid: true, ...extra });
export const BLOCKS = [
  B('dirt', '흙', 0, 1, { natural: true }),
  B('grass', '잔디', 0, 1, { natural: true }),
  B('stone', '돌', 1, 1, { natural: true }),
  B('bedrock', '기반암', 0, 99, { natural: true, hidden: true, fixed: true }),
  B('plank', '나무판자', 2, 1),
  B('log', '통나무', 3, 1),
  B('floorboard', '마루', 3, 1),
  B('brick', '벽돌', 4, 1),
  B('plaster', '회벽', 3, 2),
  B('timber', '목골 회벽', 5, 3),
  B('stonebrick', '석재', 5, 2),
  B('glass', '유리 블록', 6, 3, { transparent: true }),
  B('marble', '대리석', 10, 5),
  B('ladder', '사다리', 3, 1, { solid: false, climb: true, boundary: true, transparent: true }),
  B('platform', '나무 발판', 2, 2, { solid: false, platform: true, boundary: true, transparent: true }),
  // 지붕
  ...[
    ['roofRed', '빨간 기와', 3, 1],
    ['roofBlue', '파란 기와', 3, 1],
    ['roofWood', '나무 지붕', 2, 1],
    ['roofGreen', '초록 기와', 4, 2],
    ['roofStraw', '초가 지붕', 2, 3],
    ['roofSlate', '슬레이트', 5, 4],
  ].map(([id, name, cost, lvl]) => B(id, name, cost, lvl, { cat: 'roof', roof: true })),
  B('chimney', '굴뚝', 8, 2, { cat: 'roof', chimney: true }),
  // 창문 (블록형)
  ...[
    ['window', '나무 창문', 8, 1],
    ['windowWhite', '흰 창문', 10, 2],
    ['windowArch', '아치 창문', 14, 3],
    ['windowCurtain', '커튼 창문', 16, 3],
    ['windowRound', '둥근 창문', 12, 4],
    ['windowStained', '스테인드글라스', 30, 6],
  ].map(([id, name, cost, lvl]) => B(id, name, cost, lvl, { cat: 'open', window: true, transparent: true, comfort: 1 })),
];

// 배경벽
const K = (id, name, cost, lvl) => ({ id, name, cat: 'back', kind: 'back', cost, lvl, sprite: id });
export const BACKS = [
  { ...K('backDirt', '흙벽', 0, 99), hidden: true, natural: true },
  K('backWood', '나무 벽', 1, 1),
  K('backBrick', '벽돌 벽', 2, 1),
  K('backStone', '돌 벽', 2, 1),
  K('wpYellow', '노랑 꽃무늬', 2, 1),
  K('wpBlue', '하늘 물방울', 2, 2),
  K('wpPink', '분홍 꽃벽지', 3, 2),
  K('wpStripe', '초록 줄무늬', 3, 3),
  K('wpCheck', '체크 벽지', 3, 3),
  K('backTile', '욕실 타일', 3, 2),
  K('wpMint', '민트 벽지', 4, 4),
  K('wpPurple', '라벤더 벽지', 4, 5),
];

// 오브젝트
// support: floor(아래에 받침) / ceiling(위에 블록) / wall(배경벽 필요) / ground(흙·잔디 위) / any
const O = (id, name, cat, cost, lvl, w, h, extra = {}) => ({ id, name, cat, kind: 'obj', cost, lvl, sprite: id, w, h, support: 'floor', comfort: 1, tags: [], ...extra });
export const OBJECTS = [
  O('doorWood', '나무 문', 'open', 15, 1, 1, 2, { tags: ['door'], comfort: 0, door: true }),
  O('doorWhite', '흰 문', 'open', 20, 2, 1, 2, { tags: ['door'], comfort: 0, door: true }),
  O('doorRed', '빨간 문', 'open', 22, 3, 1, 2, { tags: ['door'], comfort: 0, door: true }),
  O('doorGlass', '유리 문', 'open', 30, 4, 1, 2, { tags: ['door'], comfort: 1, door: true, transparent: true }),

  O('bedRed', '빨간 침대', 'furn', 30, 1, 2, 1, { tags: ['bed'], comfort: 3 }),
  O('bedBlue', '파란 침대', 'furn', 30, 2, 2, 1, { tags: ['bed'], comfort: 3 }),
  O('bedGreen', '초록 침대', 'furn', 35, 3, 2, 1, { tags: ['bed'], comfort: 3 }),
  O('bunkBed', '2층 침대', 'furn', 80, 5, 2, 2, { tags: ['bed', 'bed2'], comfort: 4 }),
  O('chair', '의자', 'furn', 8, 1, 1, 1, { tags: ['seat'], comfort: 1 }),
  O('table', '식탁', 'furn', 20, 1, 2, 1, { tags: ['table'], comfort: 2, surface: true }),
  O('dresser', '서랍장', 'furn', 15, 1, 1, 1, { tags: ['storage'], comfort: 1, surface: true }),
  O('sofa', '소파', 'furn', 40, 2, 2, 1, { tags: ['seat', 'sofa'], comfort: 3 }),
  O('bookshelf', '책장', 'furn', 30, 2, 1, 2, { tags: ['book'], comfort: 2 }),
  O('wardrobe', '옷장', 'furn', 35, 2, 1, 2, { tags: ['storage'], comfort: 2 }),
  O('desk', '책상', 'furn', 30, 3, 2, 1, { tags: ['table', 'desk'], comfort: 2, surface: true }),
  O('tv', 'TV', 'furn', 60, 3, 1, 1, { tags: ['tv'], comfort: 3, frames: 2, light: { r: 2, i: 0.35 } }),
  O('computer', '컴퓨터', 'furn', 80, 4, 1, 1, { tags: ['pc'], comfort: 3, frames: 2, light: { r: 2, i: 0.3 } }),
  O('piano', '피아노', 'furn', 150, 5, 2, 2, { tags: ['music'], comfort: 6 }),

  O('counter', '조리대', 'kitchen', 15, 1, 1, 1, { tags: ['kitchen'], comfort: 1, surface: true }),
  O('stove', '가스레인지', 'kitchen', 40, 1, 1, 1, { tags: ['kitchen', 'cook'], comfort: 2, frames: 2 }),
  O('sink', '싱크대', 'kitchen', 30, 1, 1, 1, { tags: ['kitchen'], comfort: 1 }),
  O('fridge', '냉장고', 'kitchen', 60, 2, 1, 2, { tags: ['kitchen', 'cook'], comfort: 2 }),
  O('toilet', '변기', 'kitchen', 30, 1, 1, 1, { tags: ['bath'], comfort: 1 }),
  O('basin', '세면대', 'kitchen', 25, 2, 1, 1, { tags: ['bath'], comfort: 1 }),
  O('bathtub', '욕조', 'kitchen', 70, 3, 2, 1, { tags: ['bath'], comfort: 3 }),
  O('mirror', '거울', 'kitchen', 20, 2, 1, 1, { tags: ['bath', 'decor'], comfort: 1, support: 'wall' }),

  O('torch', '벽 횃불', 'light', 5, 1, 1, 1, { tags: ['light'], comfort: 0, support: 'wall', frames: 2, light: { r: 6, i: 0.85 } }),
  O('candle', '촛불', 'light', 6, 1, 1, 1, { tags: ['light'], comfort: 1, frames: 2, light: { r: 5, i: 0.7 } }),
  O('floorLamp', '스탠드', 'light', 25, 1, 1, 2, { tags: ['light'], comfort: 1, light: { r: 8, i: 1, dy: 0 } }),
  O('ceilingLamp', '천장 등', 'light', 20, 2, 1, 1, { tags: ['light'], comfort: 1, support: 'ceiling', light: { r: 8, i: 1 } }),
  O('chandelier', '샹들리에', 'light', 120, 5, 2, 1, { tags: ['light'], comfort: 4, support: 'ceiling', frames: 2, light: { r: 11, i: 1 } }),
  O('fireplace', '벽난로', 'light', 100, 4, 2, 2, { tags: ['light', 'warm'], comfort: 5, frames: 2, light: { r: 9, i: 1 } }),
  O('streetLamp', '가로등', 'light', 40, 2, 1, 3, { tags: ['light'], comfort: 0, light: { r: 10, i: 1, dy: -1 } }),

  O('plant', '화분', 'decor', 10, 1, 1, 1, { tags: ['decor'], comfort: 1 }),
  O('bigPlant', '큰 화분', 'decor', 25, 2, 1, 2, { tags: ['decor'], comfort: 2 }),
  O('painting', '풍경화', 'decor', 20, 1, 1, 1, { tags: ['decor'], comfort: 2, support: 'wall' }),
  O('painting2', '초상화', 'decor', 35, 3, 1, 1, { tags: ['decor'], comfort: 2, support: 'wall' }),
  O('clock', '벽시계', 'decor', 18, 2, 1, 1, { tags: ['decor'], comfort: 1, support: 'wall', frames: 2 }),
  O('teddy', '곰인형', 'decor', 15, 2, 1, 1, { tags: ['decor'], comfort: 2 }),
  O('aquarium', '어항', 'decor', 60, 4, 2, 1, { tags: ['decor'], comfort: 3, frames: 2 }),
  O('catBed', '고양이 방석', 'decor', 50, 3, 1, 1, { tags: ['cat'], comfort: 2 }),
  O('wreath', '크리스마스 리스', 'decor', 20, 2, 1, 1, { tags: ['decor', 'xmas'], comfort: 2, support: 'wall' }),
  O('xmasTree', '크리스마스 트리', 'decor', 90, 3, 2, 3, { tags: ['decor', 'xmas', 'light'], comfort: 5, frames: 2, light: { r: 6, i: 0.8 } }),

  O('tree', '참나무', 'outdoor', 20, 1, 3, 5, { tags: ['nature'], comfort: 0, support: 'ground', behind: true }),
  O('pine', '소나무', 'outdoor', 20, 1, 3, 5, { tags: ['nature'], comfort: 0, support: 'ground', behind: true }),
  O('bush', '덤불', 'outdoor', 5, 1, 1, 1, { tags: ['nature'], comfort: 0, support: 'ground' }),
  O('flowers', '꽃', 'outdoor', 4, 1, 1, 1, { tags: ['nature'], comfort: 1, support: 'ground' }),
  O('tulips', '튤립', 'outdoor', 5, 2, 1, 1, { tags: ['nature'], comfort: 1, support: 'ground' }),
  O('fence', '울타리', 'outdoor', 3, 1, 1, 1, { tags: ['fence'], comfort: 0 }),
  O('mailbox', '우체통', 'outdoor', 15, 1, 1, 1, { tags: ['mail'], comfort: 0 }),
  O('bench', '벤치', 'outdoor', 25, 2, 2, 1, { tags: ['seat'], comfort: 1 }),
  O('snowman', '눈사람', 'outdoor', 15, 1, 1, 2, { tags: ['xmas'], comfort: 1 }),
  O('well', '우물', 'outdoor', 60, 3, 2, 2, { tags: ['nature'], comfort: 2, support: 'ground' }),
];

export const ALL = [...BLOCKS, ...BACKS, ...OBJECTS];
export const BY_ID = Object.fromEntries(ALL.map((d) => [d.id, d]));

// 그리드용 숫자 인덱스 (0 = 비어있음)
export const BLOCK_IDX = Object.fromEntries(BLOCKS.map((d, i) => [d.id, i + 1]));
export const BACK_IDX = Object.fromEntries(BACKS.map((d, i) => [d.id, i + 1]));
BLOCKS.forEach((d, i) => (d.idx = i + 1));
BACKS.forEach((d, i) => (d.idx = i + 1));

export function itemsFor(cat) {
  return ALL.filter((d) => d.cat === cat && !d.hidden);
}

// 집 등급 경험치 기준
export const LEVELS = [0, 25, 60, 120, 200, 320, 480, 700, 1000, 1400, 2000];
export function levelFromScore(s) {
  let l = 1;
  for (let i = 1; i < LEVELS.length; i++) if (s >= LEVELS[i]) l = i + 1;
  return l;
}
