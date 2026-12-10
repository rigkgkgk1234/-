// 영구 진행: 캐릭터 · 영구 강화 · 기록 · 설정 저장
const KEY = 'runesurvivor.meta.v1';

export const CHARACTERS = {
  knight: { name: '기사 레온', desc: '튼튼한 체력과 갑옷. 수호 검으로 시작', hp: 130, speed: 5.4, armor: 1, start: 'blades', cost: 0, color: '#9aa6c0' },
  mage: { name: '마법사 세라', desc: '재사용 대기 -10%. 마력탄으로 시작', hp: 85, speed: 5.7, cdMul: 0.9, start: 'bolt', cost: 0, color: '#8a5ad8' },
  ranger: { name: '사냥꾼 카이', desc: '빠른 발, 치명타 +8%. 회전 도끼로 시작', hp: 95, speed: 6.4, crit: 0.08, start: 'axe', cost: 400, color: '#3a8a4a' },
  alchemist: { name: '연금술사 모아', desc: '공격 범위 +15%. 독병으로 시작', hp: 100, speed: 5.7, area: 0.15, start: 'flask', cost: 800, color: '#c8803a' },
};

export const UPGRADES = {
  hp: { name: '체력 단련', desc: '최대 체력 +10', max: 5, base: 60, icon: 'vitality' },
  dmg: { name: '날카로운 칼날', desc: '모든 피해 +5%', max: 5, base: 80, icon: 'might' },
  speed: { name: '가벼운 발걸음', desc: '이동 속도 +4%', max: 5, base: 60, icon: 'boots' },
  magnet: { name: '끌어당김', desc: '획득 범위 +15%', max: 3, base: 50, icon: 'magnet' },
  xp: { name: '빠른 학습', desc: '경험치 +5%', max: 5, base: 70, icon: 'wisdom' },
  greed: { name: '탐욕', desc: '골드 획득 +10%', max: 5, base: 60, icon: 'gold' },
  luck: { name: '행운', desc: '희귀 카드 확률↑', max: 3, base: 120, icon: 'luck' },
  reroll: { name: '다시 뽑기', desc: '카드 다시 뽑기 +1회', max: 3, base: 150, icon: 'haste' },
  revive: { name: '두 번째 기회', desc: '한 판에 한 번 부활', max: 1, base: 1000, icon: 'phoenix' },
};

export function upgradeCost(id, lv) {
  return Math.round(UPGRADES[id].base * Math.pow(1.75, lv));
}

export function loadMeta() {
  let d = {};
  try {
    d = JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch (e) {}
  return {
    gold: d.gold || 0,
    up: d.up || {},
    chars: d.chars || ['knight', 'mage'],
    best: d.best || { time: 0, level: 0, kills: 0, wins: 0, runs: 0 },
    settings: { quality: 'auto', sfx: true, music: true, shake: true, nums: true, ...(d.settings || {}) },
    lastChar: d.lastChar || 'knight',
    tutorial: d.tutorial || false,
  };
}
export function saveMeta(m) {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch (e) {}
}
