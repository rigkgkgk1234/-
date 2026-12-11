// 전투 균형 시뮬레이션: node tools/balance.mjs [난이도] [반복]
// 자동 전투 AI로 각 조우를 여러 번 돌려 승률과 남은 체력을 봅니다.
import { simulate } from '../js/battle_core.js';
import { ENCOUNTERS } from '../js/data/battle.js';

const diff = process.argv[2] || 'normal';
const N = +(process.argv[3] || 200);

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
      const r = simulate(def, { party, chapter: ch, diff, items: ch >= 2 ? items : { herb: 2, oil: 1 }, skills: ch >= 4 ? skills : {}, charm: false, names: 4 });
      if (r.outcome === 'win') {
        win++;
        hp += r.hp;
      }
      turns += r.turns;
    }
    const wr = win / N;
    row.push(`${party.length}인 승률 ${(wr * 100).toFixed(0).padStart(3)}% 남은HP ${win ? ((hp / win) * 100).toFixed(0).padStart(3) : '  -'}% 행동 ${(turns / N).toFixed(0).padStart(3)}`);
    if (!def.losable && def.enemies[0] !== 'shade_girl' && ((diff === 'normal' && (wr < 0.55 || (party === maxP && wr < 0.8))) || (diff === 'story' && wr < 0.97))) warn++;
    if (def.party) break;
  }
  console.log(id.padEnd(13), row.join('  |  '));
}
console.log('경고', warn);
