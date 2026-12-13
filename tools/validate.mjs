// 대본 검사기 + 무작위 완주 시뮬레이션
//   node tools/validate.mjs [runs]
// 1) 정적 검사: 라벨, 장면, 전투, 외형, 표정, 음악, 효과음, 물건, 이름, 기술, 조건식
// 2) 실제 VM으로 처음부터 끝까지 무작위 선택을 반복해 모든 엔딩에 닿는지, 막히는 곳은 없는지 확인
import { readFileSync } from 'node:fs';
import { parseScript, mergeStories, compileCond, condVars } from '../js/script.js';
import { VM } from '../js/vm.js';
import { State, ITEMS, NAMES, TRUST } from '../js/state.js';
import { STORY_FILES } from '../js/story/index.js';
import { SCENES } from '../js/data/scenes.js';
import { LOOKS, SPEAKERS, EXPR } from '../js/data/looks.js';
import { ENCOUNTERS, HEROES, SKILLS, ENEMIES, XP_GAIN, TREE, TRAITS } from '../js/data/battle.js';
import { ENDINGS } from '../js/data/endings.js';

const RUNS = parseInt(process.argv[2] || '4000', 10);
const audioSrc = readFileSync(new URL('../js/audio.js', import.meta.url), 'utf8');
const artSrc = readFileSync(new URL('../js/art.js', import.meta.url), 'utf8');
const tracksBlock = audioSrc.slice(audioSrc.indexOf('const TRACKS'), audioSrc.indexOf('};', audioSrc.indexOf('const TRACKS')));
const MUSIC = new Set([...tracksBlock.matchAll(/^  (\w+): /gm)].map((m) => m[1]));
const SFX = new Set([...audioSrc.matchAll(/case '(\w+)':/g)].map((m) => m[1]));
const AMB = new Set([...audioSrc.matchAll(/id === '(\w+)'/g)].map((m) => m[1]));
const monBlock = artSrc.slice(artSrc.indexOf('const MONSTERS'), artSrc.indexOf('export const MONSTER_KINDS'));
const MONS = new Set([...monBlock.matchAll(/^  (\w+)\(f\)/gm)].map((m) => m[1]));
const POSES = new Set([...artSrc.slice(artSrc.indexOf('const POSES'), artSrc.indexOf('export const POSE_NAMES')).matchAll(/^  (\w+): \{/gm)].map((m) => m[1]));

const errors = [], warns = [];
const err = (m) => errors.push(m);
// 레벨 갈래: 기술 · 특성이 모두 있어야 하고, 경험치가 없는 전투는 일부러 뺀 것만
for (const [h, tiers] of Object.entries(TREE)) for (const [l, a, b] of tiers) for (const k of [a, b]) if (!SKILLS[k] && !TRAITS[k]) err(`갈래 ${h} Lv${l}: 없는 기술/특성 ${k}`);
for (const id of Object.keys(ENCOUNTERS)) if (!XP_GAIN[id] && !['sol_destroy', 'calling'].includes(id)) err(`전투 ${id}: 경험치 없음`);
const warn = (m) => warns.push(m);

const parsed = STORY_FILES.map(([f, src]) => parseScript(src, f));
const story = mergeStories(parsed);
for (const e of story.errors) err('파싱: ' + e);

const VM_CMDS = 'set unset add fx trust item name party log skill look rested goto call return end chapter checkpoint battle explore ending'.split(' ');
const HOST_CMDS = 'scene show tutorial actor move face pose hide emote cam music amb sfx fade flash shake wait title filter weather dark light vfx followers hud counter place save refresh'.split(' ');
const KNOWN = new Set([...VM_CMDS, ...HOST_CMDS]);

const setVars = new Set(['last_battle', '_followers']), readVars = new Map();
const gotoTargets = new Set();
const callTargets = new Set();
const actorLooks = new Map(); // label → actor ids
const noteRead = (c, at) => {
  for (const v of condVars(c)) {
    if (/^(p|n|i)_/.test(v) || ['names', 'ch', 'rested'].includes(v) || TRUST[v]) {
      if (v.startsWith('p_') && !HEROES[v.slice(2)]) err(`${at} 없는 동료 ${v}`);
      if (v.startsWith('n_') && !NAMES[v.slice(2)]) err(`${at} 없는 이름 ${v}`);
      if (v.startsWith('i_') && !ITEMS[v.slice(2)]) err(`${at} 없는 물건 ${v}`);
      continue;
    }
    if (v.startsWith('seen_')) continue;
    if (!readVars.has(v)) readVars.set(v, at);
  }
};
const noteSet = (v, at) => {
  if (/^(p|n|i)_/.test(v)) err(`${at} 깃발 이름이 예약된 접두사(p_/n_/i_)로 시작함: ${v}`);
  setVars.add(v);
};
const fxCheck = (fx, at) => {
  let m;
  if ((m = fx.match(/^item:(\w+)([+-]\d+)$/))) ITEMS[m[1]] || err(`${at} 없는 물건 ${m[1]}`);
  else if ((m = fx.match(/^name:(\w+)$/))) NAMES[m[1]] || err(`${at} 없는 이름 ${m[1]}`);
  else if ((m = fx.match(/^(\w+)([+-]\d+)$/))) noteSet(m[1], at);
  else if ((m = fx.match(/^!(\w+)$/))) noteSet(m[1], at);
  else if ((m = fx.match(/^(\w+)=(.+)$/))) noteSet(m[1], at);
  else if ((m = fx.match(/^(\w+)$/))) noteSet(m[1], at);
  else err(`${at} 알 수 없는 효과 ${fx}`);
};
const lookOk = (l) => !!LOOKS[l];

const cpLabels = new Map();
for (const [bid, nodes] of Object.entries(story.blocks)) {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const at = n.at || n.id || bid;
    if (n.t === 'say') {
      const look = n.look || SPEAKERS[n.who];
      if (n.look && !lookOk(n.look)) err(`${at} 없는 외형 ${n.look}`);
      if (n.expr && !EXPR[n.expr]) err(`${at} 없는 표정 ${n.expr} (${n.who})`);
      if (!look) warn(`${at} 초상 없는 화자 "${n.who}"`);
      if (/[:：]\s/.test(n.text.slice(0, 14)) && n.text.length < 200) {
        // 대사 안의 콜론 — 문제는 아님
      }
    }
    if (n.t === 'nar') {
      if (/^[^\s]{1,12}\/[가-힣]+:/.test(n.text)) err(`${at} 화자 형식이 서술로 해석됨: ${n.text.slice(0, 30)}`);
      if (n.text.startsWith('@') || n.text.startsWith('* ') || n.text.startsWith('? ')) err(`${at} 이상한 서술: ${n.text.slice(0, 30)}`);
    }
    if (n.t === 'if') for (const br of n.branches) if (br.cond) noteRead(br.cond, br.at);
    if (n.t === 'choice') {
      for (const o of n.opts) {
        if (o.cond) noteRead(o.cond, o.at);
        if (o.vis) noteRead(o.vis, o.at);
        for (const fx of o.fx) fxCheck(fx, o.at);
        if (o.cond && !o.lock && o.cond !== 'false') {
          // 조건만 있고 잠금 사유가 없으면 숨겨진 선택지 — 괜찮음
        }
      }
    }
    if (n.t !== 'cmd') continue;
    if (['explore', 'ending', 'goto', 'end'].includes(n.name) && i < nodes.length - 1) err(`${at} @${n.name} 뒤의 줄은 실행되지 않음: ${JSON.stringify(nodes[i + 1].text || nodes[i + 1].name || nodes[i + 1].t)}`);
    const a = n.argv;
    const opts = Object.fromEntries(a.filter((x) => /^\w+=/.test(x)).map((x) => x.split(/=(.*)/s).slice(0, 2)));
    const pos = a.filter((x) => !/^\w+=/.test(x));
    if (!KNOWN.has(n.name)) err(`${at} 모르는 명령 @${n.name}`);
    switch (n.name) {
      case 'goto':
      case 'call':
        gotoTargets.add(a[0]);
        if (n.name === 'call') callTargets.add(a[0]);
        if (!story.labels[a[0]]) err(`${at} 없는 라벨 ${a[0]}`);
        break;
      case 'battle': {
        if (!ENCOUNTERS[a[0]]) err(`${at} 없는 전투 ${a[0]}`);
        const lose = a.find((x) => x.startsWith('lose='));
        if (lose) {
          gotoTargets.add(lose.slice(5));
          if (!story.labels[lose.slice(5)]) err(`${at} 없는 라벨 ${lose}`);
        }
        break;
      }
      case 'scene':
        if (!SCENES[a[0]]) err(`${at} 없는 장면 ${a[0]}`);
        break;
      case 'explore':
        if (!SCENES[a[0]]) err(`${at} 없는 장면 ${a[0]}`);
        else if (!(SCENES[a[0]].objects || []).length) err(`${at} 탐색 장면에 물체가 없음 ${a[0]}`);
        break;
      case 'chapter':
      case 'checkpoint': {
        const nx = nodes[i + 1];
        if (!nx || nx.t !== 'cmd' || !['scene', 'chapter'].includes(nx.name)) err(`${at} @${n.name} 다음에는 @scene 이 와야 함 (불러오기 시 화면이 비어 있음)`);
        // 게임이 업데이트되어 저장 위치가 어긋나면 라벨 처음부터 다시 시작하므로,
        // 기록 지점은 라벨 맨 바깥에 두고 그 앞에는 상태를 바꾸는 줄이 없어야 함
        const label = bid.replace(/#\d+$/, '');
        if (story.labels[label] !== bid) err(`${at} @${n.name} 는 라벨 ${label} 의 맨 바깥 단계에 있어야 함`);
        else {
          cpLabels.set(label, at);
          for (const p of nodes.slice(0, i))
            if (p.t !== 'cmd' || (VM_CMDS.includes(p.name) && !['chapter', 'checkpoint'].includes(p.name)))
              err(`${at} @${n.name} 앞에 다시 실행되면 안 되는 줄이 있음: ${p.at || p.name || p.t}`);
        }
        break;
      }
      case 'actor': {
        const look = opts.look || a[0];
        const kind = opts.kind || 'char';
        if (kind === 'mon') MONS.has(look) || err(`${at} 없는 괴물 ${look}`);
        else if (!lookOk(look) && !opts.look) {
          // 이미 있는 배우를 고치는 경우일 수 있음 — 외형 id 가 배우 id 와 다르면 경고
          if (!SPEAKERS[look] && !lookOk(look)) err(`${at} 외형을 알 수 없는 배우 ${a[0]} (look= 필요)`);
        } else if (opts.look && !lookOk(opts.look)) err(`${at} 없는 외형 ${opts.look}`);
        if (opts.pose && opts.pose !== 'none' && !POSES.has(opts.pose)) err(`${at} 없는 자세 ${opts.pose}`);
        if (pos[1] !== undefined && isNaN(parseFloat(pos[1]))) err(`${at} 배우 위치가 숫자가 아님 ${pos[1]}`);
        break;
      }
      case 'move':
        if (opts.pose && !POSES.has(opts.pose)) err(`${at} 없는 자세 ${opts.pose}`);
        break;
      case 'pose':
        if (a[1] && a[1] !== 'none' && !POSES.has(a[1])) err(`${at} 없는 자세 ${a[1]}`);
        break;
      case 'music':
        if (a[0] !== 'off' && !MUSIC.has(a[0])) err(`${at} 없는 음악 ${a[0]}`);
        break;
      case 'amb':
        if (!AMB.has(a[0] || 'off')) err(`${at} 없는 환경음 ${a[0]}`);
        break;
      case 'sfx':
        if (!SFX.has(a[0])) err(`${at} 없는 효과음 ${a[0]}`);
        break;
      case 'item':
        ITEMS[a[0]] || err(`${at} 없는 물건 ${a[0]}`);
        break;
      case 'name':
        NAMES[a[0]] || err(`${at} 없는 이름 ${a[0]}`);
        break;
      case 'skill':
        if (!HEROES[a[0]] || !SKILLS[a[1]]) err(`${at} 없는 기술 ${a[0]} ${a[1]}`);
        break;
      case 'party':
        for (const p of a) if (!HEROES[p.slice(1)] || !/^[+-]/.test(p)) err(`${at} 잘못된 일행 ${p}`);
        break;
      case 'look':
        lookOk(a[1]) || err(`${at} 없는 외형 ${a[1]}`);
        break;
      case 'set':
      case 'unset':
      case 'add':
        noteSet(a[0], at);
        break;
      case 'trust':
        TRUST[a[0]] || err(`${at} 없는 신뢰 대상 ${a[0]}`);
        break;
      case 'fx':
        for (const fx of n.args.split(',').map((x) => x.trim())) fxCheck(fx, at);
        break;
      case 'ending':
        ENDINGS[a[0]] || err(`${at} 없는 엔딩 ${a[0]}`);
        break;
      case 'vfx':
        if (!['pillar', 'burst', 'ash', 'ring'].includes(a[0])) err(`${at} 없는 연출 ${a[0]}`);
        break;
      case 'tutorial':
        if (!['explore', 'choice', 'timed'].includes(a[0])) err(`${at} 없는 안내 ${a[0]}`);
        break;
      case 'title':
        if (!n.args.includes(' / ')) warn(`${at} 제목 카드에 부제 없음`);
        break;
    }
  }
}

// 장면 물체
for (const [id, S] of Object.entries(SCENES)) {
  for (const o of S.objects || []) {
    const at = `scene:${id}/${o.id}`;
    if (!story.labels[o.run]) err(`${at} 없는 라벨 ${o.run}`);
    else gotoTargets.add(o.run);
    if (o.when) {
      try {
        compileCond(o.when);
        noteRead(o.when, at);
      } catch (e) {
        err(`${at} 조건식 오류 ${o.when}`);
      }
    }
    if (o.look && !lookOk(o.look)) err(`${at} 없는 외형 ${o.look}`);
    if (/^(p|n|i)_/.test(o.id)) {
      // 물체 id 는 조건 변수와 무관하지만 seen_ 깃발에 쓰임 — 괜찮음
    }
  }
  if (S.music && !MUSIC.has(S.music)) err(`scene:${id} 없는 음악 ${S.music}`);
  if (S.amb && !AMB.has(S.amb)) err(`scene:${id} 없는 환경음 ${S.amb}`);
}

// 전투 정의
for (const [id, E] of Object.entries(ENCOUNTERS)) {
  if (!SCENES[E.scene]) err(`battle:${id} 없는 장면 ${E.scene}`);
  for (const k of [...E.enemies, ...Object.values(E.waves || {}).flat(), ...Object.values(E.fewer || {}).flat()]) ENEMIES[k] || err(`battle:${id} 없는 적 ${k}`);
  for (const h of E.bench || []) HEROES[h] || err(`battle:${id} 없는 동료 ${h} (bench)`);
  if (E.music && !MUSIC.has(E.music)) err(`battle:${id} 없는 음악 ${E.music}`);
  for (const ev of E.events || [])
    for (const [spk] of ev.say || []) {
      const m = spk.match(/^([^@/]+)(?:@([a-z_0-9]+))?(?:\/(.+))?$/);
      if (!m) err(`battle:${id} 화자 형식 ${spk}`);
      else {
        if (m[3] && !EXPR[m[3]]) err(`battle:${id} 없는 표정 ${m[3]}`);
        if (!SPEAKERS[m[1]] && !m[2]) warn(`battle:${id} 초상 없는 화자 ${m[1]}`);
      }
    }
}

// 읽기만 하고 아무도 쓰지 않는 변수 (오타 의심)
for (const [v, at] of readVars) if (!setVars.has(v)) err(`${at} 조건에 쓰였지만 어디서도 설정되지 않는 변수: ${v}`);

// 아무도 가지 않는 라벨
for (const l of Object.keys(story.labels)) if (l !== 'start' && !gotoTargets.has(l)) warn(`도달하지 않는 라벨 ${l}`);
for (const [l, at] of cpLabels) if (callTargets.has(l)) err(`${at} @call 로 부르는 라벨 ${l} 안에 기록 지점이 있음`);

// ───── 무작위 완주 ─────
const visited = new Set();
class Host {
  constructor(state, rnd) {
    this.S = state;
    this.rnd = rnd;
    this.scene = null;
    this.problems = [];
  }
  async say() {}
  async note() {}
  toast() {}
  partyChanged() {}
  lookChanged() {}
  async nameGained() {}
  checkpoint() {}
  async chapter() {}
  async choose(n, opts) {
    const ok = opts.filter((o) => o.ok);
    // 기본: 무작위. 조건이 걸린 선택지(열려 있는)는 조금 더 자주 고름 → 희귀 경로 탐색
    const w = ok.map((o) => (o.cond ? 2 : 1));
    let r = this.rnd() * w.reduce((s, x) => s + x, 0);
    for (let i = 0; i < ok.length; i++) if ((r -= w[i]) <= 0) return ok[i].k;
    return ok[ok.length - 1].k;
  }
  async battle(id) {
    const E = ENCOUNTERS[id];
    if (!E) this.problems.push('없는 전투 ' + id);
    const party = this.S.party;
    if (!party.includes('ian')) this.problems.push(`전투 ${id}: 이안이 일행에 없음`);
    if (E && (E.bench || []).includes('ian')) this.problems.push(`전투 ${id}: 이안이 싸우지 않음 (bench)`);
    if (E && E.protect && !party.includes(E.protect)) this.problems.push(`전투 ${id}: 지켜야 할 ${E.protect} 없음`);
    if (id === 'serin_final' && party.includes('serin')) this.problems.push('serin_final 에 세린이 아군으로 있음');
    if (id === 'bran_stairs' && party.includes('bran')) this.problems.push('bran_stairs 에 브란이 아군으로 있음');
    // 전투 직전 파티 레벨 기록 → 이기면(져도 이야기가 이어지면) 경험치
    (lvSeen[id] = lvSeen[id] || new Set()).add(this.S.lv);
    const res = id === 'duel_bran' ? (this.rnd() < 0.5 ? 'win' : 'lose') : 'win';
    if (res === 'win' || (E && E.losable)) this.S.gainXp(XP_GAIN[id] || 0);
    return res;
  }
  async cmd(n) {
    if (n.name === 'explore') this.scene = n.argv[0];
    if (n.name === 'ending') this.ending = n.argv[0];
  }
}

function mulberry(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const endCount = {}, stuck = {}, nameHist = {}, lvSeen = {};
const chosenOpts = new Set();
let totalProblems = 0;
const origWarn = console.warn;
for (let run = 0; run < RUNS; run++) {
  const rnd = mulberry(run * 7919 + 13);
  const S = new State();
  const H = new Host(S, rnd);
  const vm = new VM(story, S, H);
  const lockWarn = [];
  console.warn = (...x) => lockWarn.push(x.join(' '));
  H.choiceMade = (n, o) => chosenOpts.add(o.at);
  const origExec = vm.exec.bind(vm);
  vm.exec = async (n) => {
    visited.add(n.at || n.id);
    return origExec(n);
  };
  let reason;
  let steps = 0;
  try {
    reason = await vm.run('start');
    while (steps++ < 600) {
      if (reason === 'ending') break;
      if (reason === 'gameover') {
        H.problems.push('패배로 끝남');
        break;
      }
      if (reason === 'explore' || reason === 'end') {
        if (!H.scene) {
          H.problems.push('탐색 장면 없이 대본이 끝남 @' + vm.label);
          break;
        }
        const objs = (SCENES[H.scene].objects || []).filter((o) => !o.when || vm.cond(o.when));
        const unseen = objs.filter((o) => !S.v['seen_' + o.id] && o.kind !== 'exit');
        const exits = objs.filter((o) => o.kind === 'exit');
        let pick;
        if (unseen.length && (rnd() < 0.8 || !exits.length)) pick = unseen[Math.floor(rnd() * unseen.length)];
        else pick = (exits.length && rnd() < 0.7 ? exits : objs)[Math.floor(rnd() * (exits.length && rnd() < 0.7 ? exits.length : objs.length))] || objs[0];
        if (!pick) {
          H.problems.push('탐색 장면에 고를 물체가 없음 ' + H.scene);
          break;
        }
        S.v['seen_' + pick.id] = true;
        reason = await vm.run(pick.run);
        continue;
      }
      H.problems.push('알 수 없는 정지 ' + reason);
      break;
    }
    if (steps >= 600) H.problems.push(`탐색에서 빠져나오지 못함: ${H.scene}`);
  } catch (e) {
    H.problems.push('실행 오류: ' + e.message + ' @' + (vm.cur && vm.cur.at));
  }
  console.warn = origWarn;
  for (const l of lockWarn) H.problems.push(l);
  const key = H.ending || 'none';
  endCount[key] = (endCount[key] || 0) + 1;
  if (H.ending) nameHist[S.names.length] = (nameHist[S.names.length] || 0) + 1;
  for (const p of H.problems) {
    stuck[p] = (stuck[p] || 0) + 1;
    totalProblems++;
  }
}

// 한 번도 실행되지 않은 대본 줄 (경로 탐색 부족이거나 갈 수 없는 길)
const allNodes = [];
for (const nodes of Object.values(story.blocks)) for (const n of nodes) allNodes.push(n.at || n.id);
const never = allNodes.filter((x) => x && !visited.has(x));
const neverOpts = [];
for (const nodes of Object.values(story.blocks)) for (const n of nodes) if (n.t === 'choice') for (const o of n.opts) if (!chosenOpts.has(o.at) && (!o.cond || o.cond !== 'false')) neverOpts.push(o.at + ' ' + o.text.slice(0, 24));

console.log(`라벨 ${Object.keys(story.labels).length}개, 블록 ${Object.keys(story.blocks).length}개`);
console.log(`\n오류 ${errors.length}개`);
for (const e of errors) console.log('  ✗ ' + e);
console.log(`\n경고 ${warns.length}개`);
for (const w of warns.slice(0, 40)) console.log('  · ' + w);
console.log(`\n무작위 완주 ${RUNS}회 — 엔딩 분포`);
for (const [k, v] of Object.entries(endCount).sort()) console.log(`  ${k.padEnd(4)} ${v} (${((v / RUNS) * 100).toFixed(1)}%)${ENDINGS[k] ? ' ' + ENDINGS[k].title : ''}`);
console.log('  이름 수 분포: ' + Object.entries(nameHist).map(([k, v]) => `${k}:${v}`).join(' '));
const missing = Object.keys(ENDINGS).filter((k) => !endCount[k]);
if (missing.length) console.log('  ✗ 한 번도 닿지 않은 엔딩: ' + missing.join(', '));
console.log('  전투 직전 파티 레벨: ' + Object.entries(lvSeen).map(([k, v]) => `${k} ${[...v].sort().join('/')}`).join(', '));
console.log(`\n완주 중 문제 ${totalProblems}건`);
for (const [p, c] of Object.entries(stuck).sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(`  ✗ ${c}× ${p}`);
console.log(`\n실행되지 않은 줄 ${never.length}개 / ${allNodes.length}`);
for (const x of never.slice(0, 40)) console.log('  · ' + x);
console.log(`\n한 번도 고르지 않은 선택지 ${neverOpts.length}개`);
for (const x of neverOpts.slice(0, 40)) console.log('  · ' + x);
process.exit(errors.length || missing.length ? 1 : 0);
