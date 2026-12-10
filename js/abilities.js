// 패시브 · 전설 능력 정의 + 능력치 계산 + 카드 뽑기
import { WEAPONS } from './weapons.js';
import { weighted } from './util.js';

export const MAX_WEAPONS = 6;
export const MAX_PASSIVES = 6;

export const PASSIVES = {
  might: { name: '힘의 룬', icon: 'might', max: 5, desc: '모든 피해 +12%', apply: (s, l) => (s.dmgMul += 0.12 * l) },
  haste: { name: '시간의 모래', icon: 'haste', max: 5, desc: '무기 재사용 대기시간 -8%', apply: (s, l) => (s.cdMul *= Math.pow(0.92, l)) },
  boots: { name: '바람 장화', icon: 'boots', max: 5, desc: '이동 속도 +8%', apply: (s, l) => (s.speed *= 1 + 0.08 * l) },
  vitality: { name: '거인의 심장', icon: 'vitality', max: 5, desc: '최대 체력 +20 (즉시 회복)', apply: (s, l) => (s.maxHp += 20 * l) },
  regen: { name: '생명의 씨앗', icon: 'regen', max: 5, desc: '초당 체력 0.4 재생', apply: (s, l) => (s.regen += 0.4 * l) },
  magnet: { name: '자력석', icon: 'magnet', max: 5, desc: '아이템 획득 범위 +35%', apply: (s, l) => (s.magnet *= 1 + 0.35 * l) },
  crit: { name: '매의 눈', icon: 'crit', max: 5, desc: '치명타 확률 +7%, 치명타 피해 +15%', apply: (s, l) => ((s.crit += 0.07 * l), (s.critMul += 0.15 * l)) },
  area: { name: '확장의 인장', icon: 'area', max: 5, desc: '공격 범위 +12%', apply: (s, l) => (s.areaMul += 0.12 * l) },
  multi: { name: '분열의 수정', icon: 'multi', max: 2, desc: '투사체·소환 개수 +1', apply: (s, l) => (s.countAdd += l) },
  armor: { name: '강철 갑옷', icon: 'armor', max: 5, desc: '받는 피해 -1.5', apply: (s, l) => (s.armor += 1.5 * l) },
  wisdom: { name: '현자의 책', icon: 'wisdom', max: 5, desc: '경험치 획득 +12%', apply: (s, l) => (s.xpMul += 0.12 * l) },
  vamp: { name: '흡혈 송곳니', icon: 'vamp', max: 5, desc: '처치 시 6% 확률로 체력 3 회복', apply: (s, l) => (s.vampChance += 0.06 * l) },
  luck: { name: '네잎 클로버', icon: 'luck', max: 3, desc: '희귀 카드 확률↑, 골드 +10%', apply: (s, l) => ((s.luck += 0.2 * l), (s.goldMul += 0.1 * l)) },
};

export const LEGENDS = {
  phoenix: { name: '불사조의 깃털', icon: 'phoenix', desc: '죽음에 이르면 한 번 되살아나며 주변을 불태운다', apply: (s) => s.revive++ },
  corpse: { name: '시체 폭발', icon: 'corpse', desc: '처치한 적이 35% 확률로 폭발해 주변에 피해', apply: (s) => (s.corpseBoom = true) },
  timewarp: { name: '시간 왜곡', icon: 'timewarp', desc: '모든 적의 이동 속도 -20%', apply: (s) => (s.enemySlow *= 0.8) },
  berserk: { name: '광전사의 피', icon: 'berserk', desc: '잃은 체력에 비례해 피해 최대 +60%', apply: (s) => (s.berserk = true) },
  twin: { name: '쌍둥이 그림자', icon: 'twin', desc: '모든 무기 개수 +1, 재사용 대기 -5%', apply: (s) => ((s.countAdd += 1), (s.cdMul *= 0.95)) },
  midas: { name: '미다스의 손', icon: 'midas', desc: '골드 2배, 경험치 +20%', apply: (s) => ((s.goldMul += 1), (s.xpMul += 0.2)) },
  aegis: { name: '수호의 방패', icon: 'aegis', desc: '10초마다 피해를 한 번 막는 보호막', apply: (s) => (s.aegis = true) },
  dashmaster: { name: '질풍 돌격', icon: 'dashmaster', desc: '대시 대기 -50%, 대시로 지나간 적에게 큰 피해', apply: (s) => ((s.dashCd *= 0.5), (s.dashDmg = true)) },
};

export const RARITY = {
  common: { name: '일반', w: 100 },
  rare: { name: '희귀', w: 38 },
  epic: { name: '영웅', w: 14 },
  legendary: { name: '전설', w: 5 },
};

// 플레이어 최종 능력치
export function computeStats(game) {
  const ch = game.character;
  const m = game.meta.up;
  const s = {
    maxHp: ch.hp + (m.hp || 0) * 10,
    speed: ch.speed * (1 + (m.speed || 0) * 0.04),
    dmgMul: 1 + (m.dmg || 0) * 0.05 + (ch.dmgMul || 0),
    cdMul: ch.cdMul || 1,
    areaMul: 1 + (ch.area || 0),
    countAdd: 0,
    crit: 0.05 + (ch.crit || 0),
    critMul: 2,
    magnet: 2.4 * (1 + (m.magnet || 0) * 0.15),
    regen: 0,
    armor: ch.armor || 0,
    xpMul: 1 + (m.xp || 0) * 0.05,
    goldMul: 1 + (m.greed || 0) * 0.1,
    luck: (m.luck || 0) * 0.1,
    vampChance: 0,
    revive: m.revive || 0,
    corpseBoom: false,
    enemySlow: 1,
    berserk: false,
    aegis: false,
    dashCd: 2.6,
    dashDmg: false,
    projSpeed: 1,
  };
  for (const [id, lv] of Object.entries(game.passives)) PASSIVES[id].apply(s, lv);
  for (const id of game.legends) LEGENDS[id].apply(s);
  s.revive -= game.revivesUsed;
  return s;
}

// ───── 카드 후보 만들기 ─────
export function rollCards(game, n = 3, bonusLuck = 0) {
  const pool = [];
  const wIds = game.weapons.map((w) => w.id);
  const luck = game.stats.luck + bonusLuck;
  for (const w of game.weapons) {
    const d = WEAPONS[w.id];
    if (!w.evolved && w.level < 5) pool.push({ kind: 'wup', id: w.id, rarity: w.level >= 3 ? 'rare' : 'common' });
    if (!w.evolved && w.level >= 5 && (game.passives[d.evo.req] || 0) >= 1) pool.push({ kind: 'evo', id: w.id, rarity: 'legendary', force: true });
  }
  if (game.weapons.length < MAX_WEAPONS)
    for (const id of Object.keys(WEAPONS)) if (!wIds.includes(id)) pool.push({ kind: 'wnew', id, rarity: 'rare' });
  const pIds = Object.keys(game.passives);
  for (const [id, p] of Object.entries(PASSIVES)) {
    const lv = game.passives[id] || 0;
    if (lv >= p.max) continue;
    if (!lv && pIds.length >= MAX_PASSIVES) continue;
    pool.push({ kind: 'passive', id, rarity: lv >= 3 ? 'rare' : 'common' });
  }
  if (game.level >= 5)
    for (const id of Object.keys(LEGENDS)) if (!game.legends.includes(id)) pool.push({ kind: 'legend', id, rarity: id === 'phoenix' || id === 'twin' ? 'legendary' : 'epic' });

  const picks = [];
  // 진화 카드는 우선 노출
  const evo = pool.filter((c) => c.force);
  for (const c of evo) if (picks.length < 1) picks.push(c);
  const rest = pool.filter((c) => !picks.includes(c));
  const weight = (c) => {
    let w = RARITY[c.rarity].w;
    if (c.rarity !== 'common') w *= 1 + luck;
    if (c.kind === 'wnew' && game.weapons.length <= 2) w *= 1.6; // 초반엔 새 무기 우대
    if (c.kind === 'wup') w *= 1.35;
    return w;
  };
  while (picks.length < n && rest.length) {
    const c = weighted(rest, weight);
    picks.push(c);
    rest.splice(rest.indexOf(c), 1);
  }
  // 후보가 모자라면 회복/골드 카드
  const fill = [{ kind: 'heal', id: 'heal', rarity: 'common' }, { kind: 'gold', id: 'gold', rarity: 'common' }];
  while (picks.length < n) picks.push(fill[picks.length % 2]);
  return picks.map((c) => describe(game, c));
}

export function describe(game, c) {
  const out = { ...c };
  if (c.kind === 'wnew' || c.kind === 'wup' || c.kind === 'evo') {
    const d = WEAPONS[c.id];
    const w = game.weapons.find((x) => x.id === c.id);
    out.icon = d.icon;
    if (c.kind === 'wnew') {
      out.name = d.name;
      out.tag = '새 무기';
      out.desc = d.desc;
      out.lv = 1;
    } else if (c.kind === 'wup') {
      out.name = d.name;
      out.tag = `Lv.${w.level} → ${w.level + 1}`;
      out.desc = statDiff(d.stats(w.level, false), d.stats(w.level + 1, false));
      out.lv = w.level + 1;
    } else {
      out.name = d.evo.name;
      out.tag = '무기 진화!';
      out.desc = d.evo.desc;
      out.lv = 6;
    }
    out.max = 5;
  } else if (c.kind === 'passive') {
    const p = PASSIVES[c.id];
    const lv = game.passives[c.id] || 0;
    out.name = p.name;
    out.icon = p.icon;
    out.tag = lv ? `Lv.${lv} → ${lv + 1}` : '새 능력';
    out.desc = p.desc;
    out.lv = lv + 1;
    out.max = p.max;
  } else if (c.kind === 'legend') {
    const p = LEGENDS[c.id];
    out.name = p.name;
    out.icon = p.icon;
    out.tag = '전설 능력';
    out.desc = p.desc;
  } else if (c.kind === 'heal') {
    out.name = '회복의 물약';
    out.icon = 'heal';
    out.tag = '소모품';
    out.desc = '체력을 40% 회복';
  } else if (c.kind === 'gold') {
    out.name = '금화 주머니';
    out.icon = 'gold';
    out.tag = '소모품';
    out.desc = '골드 +30';
  }
  return out;
}

const LABEL = { dmg: '피해', cd: '재사용', count: '개수', pierce: '관통', radius: '범위', dur: '지속', chains: '연쇄', slow: '둔화', speed: '속도', strikes: '타격 수' };
function statDiff(a, b) {
  const parts = [];
  for (const k of Object.keys(LABEL)) {
    if (a[k] === undefined || a[k] === b[k]) continue;
    if (k === 'cd') parts.push(`${LABEL[k]} ${a[k]}초→${b[k]}초`);
    else if (k === 'slow') parts.push(`${LABEL[k]} ${Math.round(a[k] * 100)}%→${Math.round(b[k] * 100)}%`);
    else if (k === 'count' || k === 'pierce' || k === 'chains' || k === 'strikes') parts.push(`${LABEL[k]} +${b[k] - a[k]}`);
    else parts.push(`${LABEL[k]} ${a[k]}→${b[k]}`);
  }
  return parts.join(', ') || '강화';
}

export function applyCard(game, c) {
  if (c.kind === 'wnew') game.addWeapon(c.id);
  else if (c.kind === 'wup') game.weapons.find((w) => w.id === c.id).level++;
  else if (c.kind === 'evo') {
    const w = game.weapons.find((x) => x.id === c.id);
    w.evolved = true;
    w.onEvolve && w.onEvolve(game);
  } else if (c.kind === 'passive') game.passives[c.id] = (game.passives[c.id] || 0) + 1;
  else if (c.kind === 'legend') game.legends.push(c.id);
  else if (c.kind === 'heal') game.player.heal(game.stats.maxHp * 0.4);
  else if (c.kind === 'gold') game.addGold(30, true);
  const oldMax = game.stats.maxHp;
  game.recalc();
  if (game.stats.maxHp > oldMax) game.player.heal(game.stats.maxHp - oldMax);
}
