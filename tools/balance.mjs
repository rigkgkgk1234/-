// 전투 균형 시뮬레이션: node tools/balance.mjs [난이도] [반복] [갈래 a|b|mix]
// 자동 전투 AI로 각 조우를 여러 번 돌려 승률과 남은 체력을 봅니다.
// 파티 레벨은 본 줄거리대로 싸워 왔을 때 그 전투 직전의 레벨, 갈래는 모두 공격(a) · 모두 지원(b) · 번갈아(mix)
import { simulate } from '../js/battle_core.js';
import { ENCOUNTERS, TREE, canPick } from '../js/data/battle.js';

const diff = process.argv[2] || 'normal';
const N = +(process.argv[3] || 200);
const MODE = process.argv[4] || 'a';
// 전투 직전 파티 레벨 (validate.mjs 무작위 완주에서 본 가장 낮은 값)
const LV = {
  tut1: 1, tut2: 1, duel_bran: 1, wood_hounds: 2, wood_shades: 2, sol_destroy: 2, ambush: 3,
  road_shades: 4, manor_fight: 4, pier_defense: 4, lamp_night: 4, road_night: 4,
  pass_hounds: 6, ash_revenge: 6, bound: 6, kas_abbey: 6, grey1: 7, grey_rest: 7, colossus: 7,
  sewer: 8, kas_tower: 8, tower_gate: 8, bran_stairs: 8, serin_final: 8, varek: 8, calling: 8, flood: 8,
};
const picks = {};
for (const [h, t] of Object.entries(TREE)) {
  picks[h] = {};
  t.forEach(([l, a, b], i) => {
    const k = MODE === 'a' ? a : MODE === 'b' ? b : i % 2 ? b : a;
    // 배우지 않은 기술의 강화는 못 고름
    picks[h][l] = canPick(h, k, picks[h]) ? k : k === a ? b : a;
  });
}

// 조우별: [장, 최소 일행, 최대 일행]
const PLAN = {
  tut1: [0, ['ian']],
  tut2: [0, ['ian', 'mira']],
  duel_bran: [0, ['ian']],
  wood_hounds: [1, ['ian', 'mira', 'bran', 'corwin']],
  wood_shades: [1, ['ian', 'mira', 'bran', 'corwin']],
  sol_destroy: [1, ['ian', 'mira', 'bran', 'corwin']],
  ambush: [1, ['ian', 'mira', 'bran', 'corwin']],
  road_shades: [2, ['ian', 'mira', 'bran'], ['ian', 'mira', 'bran', 'serin']],
  manor_fight: [2, ['ian', 'mira', 'bran'], ['ian', 'mira', 'bran', 'serin']],
  pier_defense: [2, ['ian', 'mira', 'bran'], ['ian', 'mira', 'bran', 'serin', 'corwin']],
  lamp_night: [2, ['ian', 'mira', 'bran'], ['ian', 'mira', 'bran', 'serin', 'corwin']],
  road_night: [2, ['ian', 'mira', 'bran'], ['ian', 'mira', 'bran', 'serin']],
  pass_hounds: [3, ['ian', 'mira', 'bran'], ['ian', 'mira', 'bran', 'serin', 'corwin']],
  ash_revenge: [3, ['ian', 'mira', 'bran'], ['ian', 'mira', 'bran', 'corwin']],
  bound: [3, ['ian', 'mira', 'bran'], ['ian', 'mira', 'bran', 'serin', 'corwin']],
  kas_abbey: [3, ['ian', 'mira', 'bran'], ['ian', 'mira', 'bran', 'corwin']],
  grey1: [4, ['ian', 'mira'], ['ian', 'mira', 'bran', 'serin', 'corwin']],
  grey_rest: [4, ['ian', 'mira'], ['ian', 'mira', 'bran', 'serin']],
  colossus: [4, ['ian', 'mira'], ['ian', 'mira', 'bran', 'serin', 'corwin']],
  sewer: [5, ['ian', 'mira'], ['ian', 'mira', 'bran', 'serin']],
  tower_gate: [5, ['ian', 'mira'], ['ian', 'mira', 'bran', 'serin']],
  kas_tower: [5, ['ian', 'mira'], ['ian', 'mira', 'bran']],
  bran_stairs: [5, ['ian', 'mira'], ['ian', 'mira', 'serin']],
  serin_final: [5, ['ian', 'mira'], ['ian', 'mira', 'bran']],
  varek: [5, ['ian', 'mira'], ['ian', 'mira', 'bran', 'serin']],
  calling: [5, ['ian', 'mira'], ['ian', 'mira', 'bran', 'serin']],
  flood: [5, ['ian', 'mira'], ['ian', 'mira', 'bran', 'serin']],
};

const skills = { ian: ['ian_resolve'] };
const items = { herb: 2, tonic: 1, oil: 1, water: 1 };
let warn = 0;
for (const [id, def] of Object.entries(ENCOUNTERS)) {
  const P = PLAN[id];
  if (!P) {
    console.log('계획 없음', id);
    continue;
  }
  const [ch, minP, maxP] = P;
  const row = [];
  for (const party of [def.party || minP, maxP].filter(Boolean)) {
    let win = 0, hp = 0, turns = 0;
    for (let i = 0; i < N; i++) {
      const r = simulate(def, { party, chapter: ch, lv: LV[id], picks, diff, items: ch >= 2 ? items : { herb: 2, oil: 1 }, skills: ch >= 4 ? skills : {}, charm: false, names: 4 });
      if (r.outcome === 'win') {
        win++;
        hp += r.hp;
      }
      turns += r.turns;
    }
    const wr = win / N;
    row.push(`${party.filter((p) => !(def.bench || []).includes(p)).length}인 승률 ${(wr * 100).toFixed(0).padStart(3)}% 남은HP ${win ? ((hp / win) * 100).toFixed(0).padStart(3) : '  -'}% 행동 ${(turns / N).toFixed(0).padStart(3)}`);
    if (!def.losable && def.enemies[0] !== 'shade_girl' && ((diff === 'normal' && (wr < 0.55 || (party === maxP && wr < 0.8))) || (diff === 'story' && wr < 0.97))) warn++;
    if (def.party) break;
  }
  console.log(id.padEnd(13), row.join('  |  '));
}
console.log('경고', warn);
