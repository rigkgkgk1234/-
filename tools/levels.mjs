// 레벨 · 특성 · 기술 수치 검사: 실제 전투 규칙(battle_core)에 넣어 보고 설명대로 숫자가 나오는지 확인
// node tools/levels.mjs [-v]
import { Battle, heroSkills } from '../js/battle_core.js';
import { HEROES, SKILLS, TRAITS, TREE, ENEMIES, EACTS as ACTIONS, statLvl, MAX_LV, BASE_SKILLS, canPick } from '../js/data/battle.js';
import { State } from '../js/state.js';
import { heroStats } from '../js/levelup.js';

const VERBOSE = process.argv.includes('-v');
let fails = 0, checks = 0;
const ok = (c, m) => {
  checks++;
  if (!c) {
    fails++;
    console.log('  ✗ ' + m);
  } else if (VERBOSE) console.log('  ✓ ' + m);
};
// 반올림된 피해 숫자 비교 (±0.5 + 비율) · 비율 비교 · 실수 비교
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= Math.abs(b) * tol + 0.51;
const nr = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
const nf = (a, b) => Math.abs(a - b) < 1e-6;
// 받침에 맞춰 은/는
const josa = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? '은' : '는'); };
const ratio = (a, b) => (b ? a / b : NaN);
const section = (t) => console.log('\n■ ' + t);

// 시험용 적: 방어 0 · 체력 많음 / 재그림자 / 단단한 적
ENEMIES.t_dummy = { name: '허수아비', hp: 100000, atk: 10, def: 0, spd: 5, ai: ['slash'] };
ENEMIES.t_shade = { name: '허수 그림자', hp: 100000, atk: 10, def: 0, spd: 5, shade: true, ai: ['slash'] };
ENEMIES.t_armor = { name: '갑옷 허수아비', hp: 100000, atk: 10, def: 40, spd: 5, ai: ['slash'] };

const tierOf = (id, k) => (TREE[id] || []).find(([, a, b]) => a === k || b === k);
const heroOfTrait = (k) => Object.keys(TREE).find((id) => tierOf(id, k));
// 전투 하나 만들기 (난수는 고정값, 바꿀 수 있음)
function mk(party, { lv = MAX_LV, picks = {}, enemies = ['t_dummy'], chapter = 2, r = 0.99 } = {}) {
  let rv = r;
  const b = new Battle({ scene: 'dock', enemies, party, light: 5 }, { party, chapter, diff: 'normal', items: {}, skills: {}, lv, picks, rng: () => rv });
  b.setR = (x) => (rv = x);
  b.hero = (id) => b.units.find((u) => u.side === 'p' && u.id === id);
  b.foe = (i = 0) => b.units.filter((u) => u.side === 'e')[i];
  return b;
}
const withTrait = (k) => {
  const id = heroOfTrait(k), [l] = tierOf(id, k);
  return { [id]: { [l]: k } };
};
// 기술 쓰기 (빛은 넉넉히)
function act(b, u, skill, target, light = 10) {
  b.light = light;
  return b.heroAct(u, { skill, target: target ? target.uid : null });
}
const dmgTo = (ev, t) => ev.filter((e) => e.t === 'hit' && (!t || e.u === t)).reduce((s, e) => s + (e.dmg || 0) + (e.absorbed || 0), 0);
// 몇 대 쳤나 (재 흩뿌림은 한 대가 아니라 그 한 대에 딸린 것이라 뺌)
const hitsTo = (ev, t) => ev.filter((e) => e.t === 'hit' && !e.burst && (!t || e.u === t)).length;
// 같은 조건에서 특성이 있을 때 / 없을 때 피해 비율
function cmp(party, k, fn, opt = {}) {
  const A = mk(party, { ...opt, picks: withTrait(k) }), B = mk(party, opt);
  return [fn(A), fn(B)];
}
const R = 0.99, ROLL = 0.92 + R * 0.16;

// ───── 1. 레벨 능력치 ─────
section('레벨 능력치 (절반 성장) · 레벨 업 창 숫자');
ok(statLvl(1) === 0 && statLvl(9) === 5, `레벨 보정: Lv1 0 · Lv9 ${statLvl(9)} (예전 최대 10의 절반)`);
for (const id of Object.keys(HEROES)) {
  const H = HEROES[id];
  let prev = null;
  for (let lv = 1; lv <= MAX_LV; lv++) {
    const u = mk([id], { lv }).hero(id), s = statLvl(lv);
    const want = { hp: Math.round(H.hp[0] + H.hp[1] * s), atk: H.atk[0] + H.atk[1] * s, def: H.def[0] + H.def[1] * s };
    ok(u.maxHp === want.hp && nf(u.atk, want.atk) && nf(u.def, want.def) && u.spd === H.spd, `${H.name} Lv${lv}: 체력 ${u.maxHp} 공격 ${u.atk.toFixed(1)} 방어 ${u.def.toFixed(1)}`);
    const d = heroStats(id, lv);
    ok(d.hp === u.maxHp && d.atk === Math.round(u.atk) && d.def === Math.round(u.def), `${H.name} Lv${lv}: 화면 숫자 = 전투 숫자 (${d.hp}/${d.atk}/${d.def})`);
    if (prev) {
      const g = { hp: d.hp - prev.hp, atk: d.atk - prev.atk, def: d.def - prev.def };
      ok(g.hp === u.maxHp - prev.u.maxHp, `${H.name} Lv${lv - 1}→${lv}: 레벨 업 창 체력 +${g.hp} = 실제 증가`);
    }
    prev = { ...d, u };
  }
}

// ───── 2. 고른 기술만 생김 ─────
section('고른 갈래만 기술로 생김');
for (const [id, tiers] of Object.entries(TREE)) {
  for (const [l, a, b] of tiers) {
    if (!SKILLS[a]) continue;
    const got = heroSkills(id, 5, [], { [id]: { [l]: a } }, l);
    ok(got.includes(a) && !got.includes(b), `${HEROES[id].name} Lv${l}: ${SKILLS[a].name} 고르면 ${josa(SKILLS[b].name)} 없음`);
    ok(!heroSkills(id, 5, [], { [id]: { [l]: a } }, l - 1).includes(a), `${HEROES[id].name}: Lv${l} 기술은 레벨이 모자라면 없음`);
    ok(!heroSkills(id, 5, [a, b], {}, 9).some((x) => x === a || x === b), `${HEROES[id].name}: 예전 저장의 ${SKILLS[a].name}(이야기로 익힌 것)은 고르기 없이 생기지 않음`);
  }
}


// ───── 2-1. 배우지 않은 기술의 강화는 못 고름 ─────
section('배우지 않은 기술의 강화는 못 고름');
{
  // 기술 이름이 설명에 나오는 특성은 모두 needs 가 있어야 함 (처음부터 가진 기술은 빼고)
  for (const [id, tiers] of Object.entries(TREE)) {
    const base = (BASE_SKILLS[id] || []).map(([, k]) => k);
    const treeSk = tiers.flatMap(([, a, b]) => [a, b]).filter((k) => SKILLS[k]);
    for (const [l, a, b] of tiers) {
      for (const k of [a, b]) {
        const T = TRAITS[k];
        if (!T) continue;
        const named = treeSk.filter((sk) => T.desc.includes(SKILLS[sk].name) || (sk === 'serin_smoke' && T.desc.includes('연막')));
        const unmet = named.filter((sk) => !(T.needs || []).includes(sk));
        ok(!unmet.length, `${T.name}: 설명에 나온 갈래 기술(${named.map((x) => SKILLS[x].name).join(', ') || '없음'})이 조건에 들어 있음`);
        for (const sk of T.needs || []) {
          const at = tiers.find(([, x, y]) => x === sk || y === sk);
          ok(base.includes(sk) || (at && at[0] < l), `${T.name}: 필요한 ${SKILLS[sk].name}은 더 낮은 레벨(${at ? 'Lv' + at[0] : '기본'})에서 배움`);
          const P0 = {}, P1 = {};
          for (const [l2, x, y] of tiers) if (l2 < l) { P1[l2] = x === sk || y === sk ? sk : x; P0[l2] = x === sk ? y : y === sk ? x : x; }
          ok(!canPick(id, k, P0) && canPick(id, k, P1), `${T.name}: ${SKILLS[sk].name} 없으면 못 고르고, 있으면 고름`);
        }
      }
      ok(canPick(id, a, {}) || canPick(id, b, {}) || TRAITS[a]?.needs?.length + TRAITS[b]?.needs?.length < 2, `${HEROES[id].name} Lv${l}: 두 갈래가 함께 막히는 일 없음`);
      ok(!(TRAITS[a]?.needs && TRAITS[b]?.needs), `${HEROES[id].name} Lv${l}: 한쪽은 늘 고를 수 있음`);
    }
  }
  // 상태: 막힌 쪽을 고르려 하면 다른 쪽이 들어감 (예전 자동 고르기 · 잘못된 입력 대비)
  const S = new State();
  S.picks = { bran: { 2: 'bran_heavy' } };
  S.pick('bran', 7, 'tr_bran_wall');
  ok(S.picks.bran[7] === 'tr_bran_rage', `상태: 방패벽 없이 철벽을 고르면 분노가 들어감 (${S.picks.bran[7]})`);
  S.picks.mira = { 2: 'mira_veil' };
  S.pick('mira', 7, 'tr_mira_thick');
  ok(S.picks.mira[7] === 'tr_mira_thick', '상태: 빛의 장막을 배웠으면 두꺼운 장막을 고름');
}

// ───── 3. 특성 ─────
section('특성 36개');
const big = (u) => ((u.atk = 1000), u);
// 능력치 배율
for (const [k, stat, m] of [['tr_ian_body', 'maxHp', 1.12], ['tr_corwin_oath', 'maxHp', 1.15], ['tr_bran_blade', 'atk', 1.1], ['tr_bran_armor', 'def', 1.15], ['tr_serin_quick', 'spd', 1.1]]) {
  const id = heroOfTrait(k);
  const [a, b] = cmp([id], k, (B) => B.hero(id)[stat]);
  ok(stat === 'maxHp' ? a === Math.round(b * m) : nf(a, b * m), `${TRAITS[k].name}: ${stat} ${b.toFixed(1)} → ${a.toFixed(1)} (×${m})`);
}
// 기술별 피해 배율
for (const [k, sk] of [['tr_ian_edge', 'ian_strike'], ['tr_corwin_lead', 'corwin_charge']]) {
  const id = heroOfTrait(k);
  const [a, b] = cmp([id], k, (B) => dmgTo(act(B, big(B.hero(id)), sk, B.foe())));
  ok(nr(ratio(a, b), 1.2, 0.01), `${TRAITS[k].name}: ${SKILLS[sk].name} 피해 ×${ratio(a, b).toFixed(3)} (설명 +20%)`);
}
// 추격: 쓰러뜨리면 빛 +1
{
  const [a, b] = cmp(['ian'], 'tr_ian_chase', (B) => {
    B.foe().hp = 1;
    act(B, B.hero('ian'), 'ian_strike', B.foe(), 5);
    return B.light;
  });
  ok(a === b + 1, `추격: 쓰러뜨린 뒤 빛 ${b} → ${a}`);
}
// 지키는 자: 수호하는 동안 받는 피해 -25%
{
  const [a, b] = cmp(['ian', 'mira'], 'tr_ian_keeper', (B) => {
    const u = B.hero('ian'), e = B.foe();
    e.atk = 1000;
    u.st.protecting = [B.hero('mira').uid];
    return B.hit(e, u, 1).dmg;
  });
  ok(nr(ratio(a, b), 0.75, 0.01), `지키는 자: 수호 중 받는 피해 ×${ratio(a, b).toFixed(3)}`);
  const [c, d] = cmp(['ian', 'mira'], 'tr_ian_keeper', (B) => ((B.foe().atk = 1000), B.hit(B.foe(), B.hero('ian'), 1).dmg));
  ok(c === d, '지키는 자: 수호하지 않을 때는 그대로');
}
// 결전: 체력 절반 이하 공격 +20%
{
  const f = (hpPart) => cmp(['ian'], 'tr_ian_last', (B) => {
    const u = big(B.hero('ian'));
    u.hp = Math.floor(u.maxHp * hpPart);
    return dmgTo(act(B, u, 'ian_strike', B.foe()));
  });
  const [a, b] = f(0.4), [c, d] = f(0.9);
  ok(nr(ratio(a, b), 1.2, 0.01) && c === d, `결전: 체력 40%일 때 ×${ratio(a, b).toFixed(3)}, 90%일 때 ×${ratio(c, d).toFixed(3)}`);
}
// 재 털기: 차례가 올 때 확률로 재 1
{
  const [a, b] = cmp(['ian'], 'tr_ian_shake', (B) => {
    const u = B.hero('ian');
    u.ash = 2;
    for (const x of B.units) x.ct = 9999;
    u.ct = 0;
    B.setR(0.1);
    B.nextTurn();
    return u.ash;
  });
  ok(a === 1 && b === 2, `재 털기: 차례 시작에 재 2 → ${a} (없으면 ${b})`);
}
// 급소: 치명타 확률 +10%
{
  const [a, b] = cmp(['ian'], 'tr_ian_crit', (B) => {
    B.setR(0.12);
    return act(B, big(B.hero('ian')), 'ian_strike', B.foe()).find((e) => e.t === 'hit').crit;
  });
  ok(a === true && b === false, `급소: 난수 0.12에서 치명타 ${a} (없으면 ${b}, 기본 확률 8%)`);
}
// 마지막 방패: 동료가 쓰러질 공격을 한 번 대신 받음
{
  const B = mk(['ian', 'mira'], { picks: withTrait('tr_ian_shield') });
  const ian = B.hero('ian'), mira = B.hero('mira'), e = B.foe();
  e.atk = 1000;
  mira.hp = 10;
  const r1 = B.hit(e, mira, 1);
  ok(r1.u === ian && !mira.dead && r1.saved === mira, `마지막 방패: 미라 대신 이안이 맞음 (피해 ${r1.dmg})`);
  ian.hp = ian.maxHp;
  const r2 = B.hit(e, mira, 1);
  ok(r2.u === mira && mira.dead, '마지막 방패: 전투마다 한 번만');
}
// 타오르는 등불: 재그림자 피해 +20%
{
  const [a, b] = cmp(['mira'], 'tr_mira_flame', (B) => dmgTo(act(B, big(B.hero('mira')), 'mira_spear', B.foe())), { enemies: ['t_shade'] });
  const [c, d] = cmp(['mira'], 'tr_mira_flame', (B) => dmgTo(act(B, big(B.hero('mira')), 'mira_spear', B.foe())));
  ok(nr(ratio(a, b), 1.2, 0.01) && c === d, `타오르는 등불: 재그림자 ×${ratio(a, b).toFixed(3)}, 다른 적 ×${ratio(c, d).toFixed(3)}`);
}
// 따스한 손: 회복량 +20% (한 번에 · 이어지는 회복 모두)
{
  const heal1 = (B) => {
    const t = B.hero('ian');
    t.maxHp = 100000;
    t.hp = 1;
    const ev = act(B, B.hero('mira'), 'mira_heal', t);
    return ev.find((e) => e.t === 'heal').n;
  };
  const [a, b] = cmp(['mira', 'ian'], 'tr_mira_hands', heal1);
  ok(nr(ratio(a, b), 1.2, 0.01), `따스한 손: 따스한 빛 ${b} → ${a}`);
  const [c, d] = cmp(['mira', 'ian'], 'tr_mira_hands', (B) => {
    const t = B.hero('ian');
    t.maxHp = 100000;
    t.hp = 1;
    act(B, B.hero('mira'), 'mira_dew');
    return t.hp - 1;
  });
  ok(nr(ratio(c, d), 1.2, 0.01), `따스한 손: 새벽 이슬 ${d} → ${c}`);
  const [g, w] = cmp(['mira', 'ian'], 'tr_mira_hands', (B) => {
    const t = B.hero('ian');
    t.maxHp = 100000;
    t.hp = 1;
    act(B, B.hero('mira'), 'mira_ward');
    for (const x of B.units) x.ct = 9999;
    t.ct = 0;
    B.nextTurn();
    return t.hp - 1;
  });
  ok(nr(ratio(g, w), 1.2, 0.01), `따스한 손: 등불 지키기의 이어지는 회복 ${w} → ${g}`);
}
// 빛 넘침: 기술을 쓰면 확률로 빛 1 돌려받음
{
  const [a, b] = cmp(['mira'], 'tr_mira_overflow', (B) => {
    B.setR(0.1);
    act(B, B.hero('mira'), 'mira_spear', B.foe(), 5);
    return B.light;
  });
  ok(a === b + 1 && b === 2, `빛 넘침: 빛 5에서 기술(빛 3) 뒤 ${a} (없으면 ${b})`);
}
// 맑은 빛: 회복 기술이 재를 1 더
{
  const [a, b] = cmp(['mira', 'ian'], 'tr_mira_clear', (B) => {
    const t = B.hero('ian');
    t.ash = 4;
    act(B, B.hero('mira'), 'mira_heal', t);
    return t.ash;
  });
  ok(a === 1 && b === 2, `맑은 빛: 재 4 → ${a} (없으면 ${b})`);
}
// 집중: 빛 4 이상일 때 기술 피해 +20%
{
  const f = (L) => cmp(['mira'], 'tr_mira_focus', (B) => {
    B.light = L;
    return dmgTo(B.heroAct(big(B.hero('mira')), { skill: 'mira_spear', target: B.foe().uid }));
  });
  const [a, b] = f(5), [c, d] = f(3);
  ok(nr(ratio(a, b), 1.2, 0.01) && c === d, `집중: 빛 5일 때 ×${ratio(a, b).toFixed(3)}, 빛 3일 때 ×${ratio(c, d).toFixed(3)}`);
}
// 두꺼운 장막: 장막 +30%
{
  const [a, b] = cmp(['mira'], 'tr_mira_thick', (B) => (act(B, B.hero('mira'), 'mira_veil'), B.hero('mira').st.shield));
  ok(Math.abs(a - b * 1.3) <= 1.3 * 0.5 + 0.5, `두꺼운 장막: 장막 ${b} → ${a}`);
}
// 불꽃 번짐: 쓰러뜨리면 다른 적들에게 작은 피해
{
  const [a, b] = cmp(['mira'], 'tr_mira_spread', (B) => {
    const m = big(B.hero('mira'));
    B.foe(0).hp = 1;
    return dmgTo(act(B, m, 'mira_lamp', B.foe(0)), B.foe(1));
  }, { enemies: ['t_dummy', 't_dummy'] });
  ok(b === 0 && near(a, 1000 * 0.3 * ROLL, 0.01), `불꽃 번짐: 옆 적 피해 ${a} (공격력 1000 × 0.3)`);
}
// 기도: 시작할 때 모두 장막 (최대 체력 10%)
{
  const B = mk(['mira', 'ian', 'bran'], { picks: withTrait('tr_mira_pray') });
  ok(B.party().every((u) => u.st.shield === Math.round(u.maxHp * 0.1)), '기도: ' + B.party().map((u) => `${u.name} 장막 ${u.st.shield}/${u.maxHp}`).join(', '));
}
// 압박: 기절한 적 +30%
{
  const f = (stun) => cmp(['bran'], 'tr_bran_press', (B) => {
    if (stun) B.foe().st.stun = 1;
    return dmgTo(act(B, big(B.hero('bran')), 'bran_smash', B.foe()));
  });
  const [a, b] = f(true), [c, d] = f(false);
  ok(nr(ratio(a, b), 1.3, 0.01) && c === d, `압박: 기절한 적 ×${ratio(a, b).toFixed(3)}, 아닌 적 ×${ratio(c, d).toFixed(3)}`);
}
// 끈질긴 도발: 도발 한 차례 더
{
  const [a, b] = cmp(['bran'], 'tr_bran_taunt', (B) => (act(B, B.hero('bran'), 'bran_taunt'), B.hero('bran').st.taunt));
  ok(a === b + 1, `끈질긴 도발: 도발 ${b} → ${a}`);
}
// 분노: 맞을 때마다 다음 공격 +10% (최대 3번), 공격하면 사라짐
{
  const B = mk(['bran'], { picks: withTrait('tr_bran_rage') }), C = mk(['bran']);
  for (const X of [B, C]) for (let i = 0; i < 5; i++) X.hit(X.foe(), X.hero('bran'), 0.01);
  ok(B.hero('bran').st.rage === 3 && !C.hero('bran').st.rage, `분노: 다섯 번 맞은 뒤 쌓임 ${B.hero('bran').st.rage} (최대 3)`);
  const a = dmgTo(act(B, big(B.hero('bran')), 'bran_smash', B.foe())), b = dmgTo(act(C, big(C.hero('bran')), 'bran_smash', C.foe()));
  ok(nr(ratio(a, b), 1.3, 0.01) && !B.hero('bran').st.rage, `분노: 3번 쌓인 공격 ×${ratio(a, b).toFixed(3)}, 공격 뒤 사라짐`);
}
// 철벽: 방패벽 40% → 55%
{
  const [a, b] = cmp(['bran', 'mira'], 'tr_bran_wall', (B) => {
    act(B, B.hero('bran'), 'bran_wall');
    B.foe().atk = 1000;
    return B.hit(B.foe(), B.hero('mira'), 1).dmg;
  });
  const C = mk(['bran', 'mira']);
  C.foe().atk = 1000;
  const base = C.hit(C.foe(), C.hero('mira'), 1).dmg;
  ok(nr(ratio(b, base), 0.6, 0.01) && nr(ratio(a, base), 0.45, 0.01), `철벽: 방패벽 피해 ×${ratio(b, base).toFixed(3)} → ×${ratio(a, base).toFixed(3)}`);
}
// 처형자: 체력 30% 이하 +30%
{
  const f = (p) => cmp(['bran'], 'tr_bran_exec', (B) => {
    B.foe().hp = Math.floor(B.foe().maxHp * p);
    return dmgTo(act(B, big(B.hero('bran')), 'bran_smash', B.foe()));
  });
  const [a, b] = f(0.25), [c, d] = f(0.5);
  ok(nr(ratio(a, b), 1.3, 0.01) && c === d, `처형자: 25% 적 ×${ratio(a, b).toFixed(3)}, 50% 적 ×${ratio(c, d).toFixed(3)}`);
}
// 무너지지 않는 벽: 방어 태세 중 재가 안 쌓임
{
  const [a, b] = cmp(['bran'], 'tr_bran_iron', (B) => {
    const u = B.hero('bran');
    u.st.guard = true;
    B.addAsh(u, 1, []);
    return u.ash;
  });
  const [c] = cmp(['bran'], 'tr_bran_iron', (B) => (B.addAsh(B.hero('bran'), 1, []), B.hero('bran').ash));
  ok(a === 0 && b === 1 && c === 1, `무너지지 않는 벽: 방어 중 재 ${a} (없으면 ${b}), 방어 안 할 때 ${c}`);
}
// 독 장인: 독 피해 +30%
{
  const [a, b] = cmp(['serin'], 'tr_serin_venom', (B) => (act(B, B.hero('serin'), 'serin_poison', B.foe()), B.foe().st.poison.dmg));
  ok(nf(a, b * 1.3), `독 장인: 독 ${b.toFixed(1)} → ${a.toFixed(1)}`);
}
// 연격: 쌍격 25% 확률로 한 번 더
{
  const f = (r) => cmp(['serin'], 'tr_serin_combo', (B) => (B.setR(r), hitsTo(act(B, B.hero('serin'), 'serin_twin', B.foe()))));
  const [a, b] = f(0.1), [c, d] = f(0.5);
  ok(a === 3 && b === 2 && c === 2 && d === 2, `연격: 난수 0.1에서 ${a}번 (없으면 ${b}), 0.5에서 ${c}번`);
}
// 몸놀림: 회피 +10%
{
  const [a, b] = cmp(['serin'], 'tr_serin_nimble', (B) => (B.setR(0.05), B.hit(B.foe(), B.hero('serin'), 1).t));
  ok(a === 'miss' && b === 'hit', `몸놀림: 난수 0.05에서 ${a} (없으면 ${b})`);
}
// 사냥꾼: 독에 걸린 적 +20%
{
  const f = (p) => cmp(['serin'], 'tr_serin_hunter', (B) => {
    if (p) B.foe().st.poison = { dmg: 1, t: 3 };
    return dmgTo(act(B, big(B.hero('serin')), 'serin_vital', B.foe()));
  });
  const [a, b] = f(true), [c, d] = f(false);
  ok(nr(ratio(a, b), 1.2, 0.01) && c === d, `사냥꾼: 독 걸린 적 ×${ratio(a, b).toFixed(3)}, 아닌 적 ×${ratio(c, d).toFixed(3)}`);
}
// 기회 포착: 적의 차례를 늦추면 빛 +1 (누가 늦추든)
{
  const [a, b] = cmp(['serin', 'ian'], 'tr_serin_chance', (B) => (act(B, B.hero('ian'), 'ian_hook', B.foe(), 5), B.light));
  ok(a === b + 1, `기회 포착: 이안의 걸어 당기기 뒤 빛 ${b} → ${a}`);
}
// 그림자: 치명타 피해 +40%
{
  const [a, b] = cmp(['serin'], 'tr_serin_shade', (B) => dmgTo(act(B, big(B.hero('serin')), 'serin_vital', B.foe())));
  ok(nr(ratio(a, b), 1.9 / 1.5, 0.01), `그림자: 치명타 ×1.5 → ×${((ratio(a, b) * 1.5)).toFixed(2)}`);
}
// 교란: 연막 한 차례 더 · 회피 +10%
{
  const [a, b] = cmp(['serin'], 'tr_serin_confuse', (B) => (act(B, B.hero('serin'), 'serin_smoke'), B.hero('serin').st.evade));
  ok(a.t === b.t + 1 && nf(a.p, b.p + 0.1), `교란: 연막 ${b.t}차례 ${b.p} → ${a.t}차례 ${a.p.toFixed(2)}`);
}
// 선봉: 첫 차례가 빨리
{
  const [a, b] = cmp(['corwin'], 'tr_corwin_van', (B) => B.hero('corwin').ct);
  ok(nf(a, b * 0.3), `선봉: 첫 차례까지 ${b.toFixed(1)} → ${a.toFixed(1)}`);
}
// 깃발: 외침 한 차례 더
{
  const [a, b] = cmp(['corwin'], 'tr_corwin_flag', (B) => (act(B, B.hero('corwin'), 'corwin_rally'), B.hero('corwin').st.atkUp));
  ok(a === b + 1, `깃발: 공격력 상승 ${b} → ${a}`);
}
// 위에서 다루지 않은 특성이 있으면 알림
{
  const covered = new Set(['tr_ian_body', 'tr_corwin_oath', 'tr_bran_blade', 'tr_bran_armor', 'tr_serin_quick', 'tr_ian_edge', 'tr_corwin_lead', 'tr_ian_chase', 'tr_ian_keeper', 'tr_ian_last', 'tr_ian_shake', 'tr_ian_crit', 'tr_ian_shield', 'tr_mira_flame', 'tr_mira_hands', 'tr_mira_overflow', 'tr_mira_clear', 'tr_mira_focus', 'tr_mira_thick', 'tr_mira_spread', 'tr_mira_pray', 'tr_bran_press', 'tr_bran_taunt', 'tr_bran_rage', 'tr_bran_wall', 'tr_bran_exec', 'tr_bran_iron', 'tr_serin_venom', 'tr_serin_combo', 'tr_serin_nimble', 'tr_serin_hunter', 'tr_serin_chance', 'tr_serin_shade', 'tr_serin_confuse', 'tr_corwin_van', 'tr_corwin_flag']);
  const miss = Object.keys(TRAITS).filter((k) => !covered.has(k));
  ok(!miss.length, `특성 ${Object.keys(TRAITS).length}개 모두 검사` + (miss.length ? ' — 빠짐: ' + miss.join(', ') : ''));
}

// ───── 4. 새 기술 ─────
section('새 기술 26개');
// 피해 = 공격력 × 위력 × 배율 × 난수 − 방어/2
const expect = (atk, pow, def = 0) => Math.max(1, Math.round(atk * pow * ROLL - def * 0.5));
const one = (party, sk, opt = {}, prep) => {
  const B = mk(party, opt), u = big(B.hero(party[0]));
  if (prep) prep(B, u);
  return { B, u, ev: act(B, u, sk, B.foe()) };
};
for (const [sk, pow, en, n] of [
  ['ian_pierce', 1.25, 't_armor', 1], ['ian_flurry', 0.45, 't_dummy', 3], ['ian_hunt', 2.6, 't_shade', 1], ['ian_hunt', 1.3, 't_dummy', 1],
  ['mira_spear', 3, 't_shade', 1], ['mira_spear', 1.5, 't_dummy', 1], ['bran_heavy', 1.45, 't_dummy', 1], ['serin_bind', 0.4, 't_dummy', 1],
  ['serin_disarm', 0.5, 't_dummy', 1], ['corwin_bash', 0.8, 't_dummy', 1], ['corwin_strike', 1.5, 't_dummy', 1], ['mira_ember', 0.5, 't_dummy', 1],
]) {
  const who = sk.split('_')[0];
  const { B, ev } = one([who], sk, { enemies: [en] });
  const want = expect(1000, pow, sk === 'ian_pierce' ? 0 : ENEMIES[en].def) * n;
  ok(near(dmgTo(ev, B.foe()), want, 0.002) && hitsTo(ev, B.foe()) === n, `${SKILLS[sk].name} (${ENEMIES[en].name}): 피해 ${dmgTo(ev, B.foe())} = 기대 ${want}${n > 1 ? ` (${n}번)` : ''}`);
}
// 방어 무시: 단단한 적에게 찌르기보다 덜 깎임
{
  const a = one(['ian'], 'ian_pierce', { enemies: ['t_armor'] }), b = one(['ian'], 'ian_strike', { enemies: ['t_armor'] });
  ok(dmgTo(a.ev) === expect(1000, 1.25) && dmgTo(b.ev) === expect(1000, 1, 40), `꿰뚫기: 방어 40 무시 (${dmgTo(a.ev)}), 찌르기는 방어만큼 덜 (${dmgTo(b.ev)})`);
}
// 모든 적 기술
for (const [sk, pow, en] of [['bran_spin', 0.7, 't_dummy'], ['mira_dawn', 0.9 * 1.6, 't_shade'], ['mira_dawn', 0.9, 't_dummy'], ['serin_fog', 0.2, 't_dummy']]) {
  const who = sk.split('_')[0];
  const { B, ev } = one([who], sk, { enemies: [en, en, en] });
  const each = B.units.filter((u) => u.side === 'e').map((e) => dmgTo(ev, e));
  ok(each.every((d) => near(d, expect(1000, pow), 0.002)), `${SKILLS[sk].name} (${ENEMIES[en].name} 셋): 각 ${each.join('/')} = 기대 ${expect(1000, pow)}`);
}
// 칼날 춤: 아무나 세 번
{
  const { B, ev } = one(['serin'], 'serin_dance', { enemies: ['t_dummy', 't_dummy'] });
  ok(hitsTo(ev) === 3 && near(dmgTo(ev), expect(1000, 0.5) * 3, 0.002), `칼날 춤: ${hitsTo(ev)}번, 합 ${dmgTo(ev)}`);
}
// 일격 (자기 체력 비례)
{
  const f = (p) => one(['bran'], 'bran_flash', {}, (B, u) => (u.hp = Math.round(u.maxHp * p)));
  const a = f(1), b = f(0.5), c = f(0.1);
  ok(near(dmgTo(a.ev), expect(1000, 2.1), 0.002) && near(dmgTo(b.ev), expect(1000, 2.1 * 0.5), 0.01) && near(dmgTo(c.ev), expect(1000, 2.1 * 0.35), 0.01), `섬광 일격: 체력 100% ${dmgTo(a.ev)} · 50% ${dmgTo(b.ev)} · 10% ${dmgTo(c.ev)} (최소 35%)`);
}
// 급소 찌르기: 반드시 치명타 ×1.5
{
  const { ev } = one(['serin'], 'serin_vital');
  const h = ev.find((e) => e.t === 'hit');
  ok(h.crit && near(h.dmg, Math.round(1000 * 1.2 * ROLL * 1.5), 0.002), `급소 찌르기: 치명타 ${h.crit}, 피해 ${h.dmg}`);
}
// 불씨: 세 차례 태움, 재그림자는 두 배
{
  const a = one(['mira'], 'mira_ember'), b = one(['mira'], 'mira_ember', { enemies: ['t_shade'] });
  const pa = a.B.foe().st.burn, pb = b.B.foe().st.burn;
  ok(nf(pa.dmg, 350) && pa.t === 3 && nf(pb.dmg, 700), `불씨: 화상 ${pa.dmg}×${pa.t}차례, 재그림자 ${pb.dmg}`);
  const e = a.B.foe(), hp0 = e.hp;
  for (const x of a.B.units) x.ct = 9999;
  e.ct = 0;
  a.B.nextTurn();
  ok(hp0 - e.hp === 350 && e.st.burn.t === 2, `불씨: 적 차례에 ${hp0 - e.hp} 타고 ${e.st.burn.t}차례 남음`);
}
// 독안개: 모든 적에 독
{
  const { B } = one(['serin'], 'serin_fog', { enemies: ['t_dummy', 't_dummy'] });
  ok(B.units.filter((u) => u.side === 'e').every((e) => e.st.poison && nf(e.st.poison.dmg, 320) && e.st.poison.t === 3), '독안개: 적 모두 독 320×3차례');
}
// 옭아매기: 차례 늦춤 + 취약 (피해 ×1.3)
{
  const B = mk(['serin', 'bran']), e = B.foe(), ct0 = e.ct;
  act(B, big(B.hero('serin')), 'serin_bind', e);
  ok(e.ct === ct0 + 40 && e.st.vuln === 2, `옭아매기: 차례 +40, 취약 ${e.st.vuln}차례`);
  const C = mk(['serin', 'bran']);
  const a = dmgTo(act(B, big(B.hero('bran')), 'bran_smash', e)), b = dmgTo(act(C, big(C.hero('bran')), 'bran_smash', C.foe()));
  ok(nr(ratio(a, b), 1.3, 0.01), `옭아매기: 취약한 적 피해 ×${ratio(a, b).toFixed(3)}`);
}
// 무장 해제: 강화 지움 + 기절
{
  const { B } = one(['serin'], 'serin_disarm', {}, (B) => Object.assign(B.foe().st, { atkUp: 2, shield: 50, evade: { p: 0.5, t: 2 }, guard: true }));
  const s = B.foe().st;
  ok(!s.atkUp && !s.shield && !s.evade && !s.guard && s.stun === 1, '무장 해제: 강화 모두 지우고 기절 1');
}
// 밀쳐내기: 차례 늦춤
{
  const B = mk(['corwin']), e = B.foe(), ct0 = e.ct;
  act(B, B.hero('corwin'), 'corwin_bash', e);
  ok(e.ct === ct0 + 40, `밀쳐내기: 적 차례 +40`);
}
// 강타: 빛 +1
{
  const B = mk(['corwin']);
  act(B, B.hero('corwin'), 'corwin_strike', B.foe(), 5);
  ok(B.light === 5 - 2 + 1, `강타: 빛 5 → ${B.light} (빛 2 쓰고 1 모음)`);
}
// 버티기: 방어 · 재 2 털기 · 다음 차례 빨리
{
  const B = mk(['ian']), u = B.hero('ian');
  u.ash = 3;
  u.ct = 100;
  act(B, u, 'ian_brace');
  ok(u.st.guard && u.ash === 1 && u.ct === 50, `버티기: 방어 ${u.st.guard}, 재 3 → ${u.ash}, 다음 차례 100 → ${u.ct}`);
}
// 모두 지키기: 동료 모두를 대신 맞고 받는 피해 -40%
{
  const B = mk(['ian', 'mira', 'bran']), ian = B.hero('ian'), e = B.foe();
  e.atk = 1000;
  for (const x of B.party()) x.maxHp = x.hp = 1e6;
  const base = B.hit(e, ian, 1).dmg;
  ian.hp = ian.maxHp;
  act(B, ian, 'ian_bulwark');
  ok(B.hero('mira').st.protectedBy === ian.uid && B.hero('bran').st.protectedBy === ian.uid, '모두 지키기: 미라 · 브란 모두 이안이 지킴');
  const d = B.hit(e, ian, 1).dmg;
  ok(nr(ratio(d, base), 0.6, 0.01), `모두 지키기: 받는 피해 ×${ratio(d, base).toFixed(3)}`);
  // 적이 미라를 노리면 이안이 맞음
  ian.hp = ian.maxHp;
  e.intent = { A: ACTIONS.slash, key: 'slash', target: B.hero('mira') };
  const ev = B.enemyAct(e);
  ok(ev.some((x) => x.t === 'redirect' && x.to === ian) && hitsTo(ev, B.hero('mira')) === 0, '모두 지키기: 미라를 노린 공격을 이안이 받음');
}
// 일으켜 세우기: 쓰러진 동료를 체력 30%로
{
  const B = mk(['ian', 'mira']), m = B.hero('mira');
  ok(!B.canUse(B.hero('ian'), 'ian_raise'), '일으켜 세우기: 쓰러진 동료가 없으면 못 씀');
  m.hp = 0;
  B.kill(m);
  ok(B.canUse(B.hero('ian'), 'ian_raise'), '일으켜 세우기: 쓰러진 동료가 있으면 씀');
  act(B, B.hero('ian'), 'ian_raise', m);
  ok(!m.dead && m.hp === Math.round(m.maxHp * 0.3), `일으켜 세우기: 미라 체력 ${m.hp}/${m.maxHp}`);
}
// 새벽 이슬: 모두 회복 (최대 체력 13% + 공격력 × 0.4)
{
  const B = mk(['mira', 'ian', 'bran']), m = B.hero('mira');
  for (const u of B.party()) u.hp = 1;
  act(B, m, 'mira_dew');
  ok(B.party().every((u) => u.hp - 1 === Math.round(u.maxHp * 0.13 + m.atk * 0.4)), '새벽 이슬: ' + B.party().map((u) => `${u.name} +${u.hp - 1}`).join(', '));
}
// 축복: 동료(자신 제외) 차례를 바로 당기고 공격력 상승
{
  const B = mk(['mira', 'ian']), m = B.hero('mira'), ian = B.hero('ian');
  ian.ct = 80;
  act(B, m, 'mira_bless', ian);
  ok(ian.ct <= 0 && ian.st.atkUp === 3, `축복: 이안 차례 80 → ${ian.ct}, 공격력 상승 ${ian.st.atkUp - 1}번 공격`);
  const C = mk(['mira', 'ian']);
  act(C, C.hero('mira'), 'mira_bless', C.hero('mira'));
  ok(!C.hero('mira').st.atkUp && C.hero('ian').st.atkUp === 3, '축복: 자신을 골라도 동료에게');
}
// 등불 지키기: 두 차례 재 막음 + 조금씩 회복
{
  const B = mk(['mira', 'ian']), ian = B.hero('ian');
  act(B, B.hero('mira'), 'mira_ward');
  B.addAsh(ian, 2, []);
  ok(ian.ash === 0 && ian.st.ashGuard === 2 && ian.st.regen.t === 2, `등불 지키기: 재 막음 ${ian.st.ashGuard}차례 · 회복 ${ian.st.regen.t}차례`);
}
// 굳건히: 두 차례 받는 피해 -60% + 도발
{
  const B = mk(['bran']), u = B.hero('bran'), e = B.foe();
  e.atk = 1000;
  u.maxHp = u.hp = 1e6;
  const base = B.hit(e, u, 1).dmg;
  u.hp = u.maxHp;
  act(B, u, 'bran_stand');
  const d = B.hit(e, u, 1).dmg;
  ok(nr(ratio(d, base), 0.4, 0.01) && u.st.taunt === 3 && u.st.dr.t === 2, `굳건히: 받는 피해 ×${ratio(d, base).toFixed(3)}, 도발 · 2차례`);
}
// 반격 태세: 맞으면 되받아침 (공격력 × 0.8)
{
  const B = mk(['bran']), u = big(B.hero('bran')), e = B.foe();
  act(B, u, 'bran_counter');
  e.intent = { A: ACTIONS.slash, key: 'slash', target: u };
  const hp0 = e.hp, ev = B.enemyAct(e);
  ok(ev.some((x) => x.t === 'status' && x.text === '반격') && near(hp0 - e.hp, expect(1000, 0.8), 0.002) && u.st.guard, `반격 태세: 되받아친 피해 ${hp0 - e.hp} (방어 태세도)`);
}
// 불굴: 쓰러지지 않고 체력 1 + 동료 모두 방어 상승 (받는 피해 ×0.8)
{
  const B = mk(['bran', 'mira']), u = B.hero('bran'), m = B.hero('mira'), e = B.foe();
  e.atk = 1000;
  const base = B.hit(e, m, 0.05).dmg;
  m.hp = m.maxHp;
  act(B, u, 'bran_endure');
  e.atk = 100000;
  B.hit(e, u, 1);
  e.atk = 1000;
  const d = B.hit(e, m, 0.05).dmg;
  ok(!u.dead && u.hp === 1 && m.st.defUp === 2 && nr(ratio(d, base), 0.8, 0.02), `불굴: 큰 공격에도 체력 ${u.hp}, 동료 받는 피해 ×${ratio(d, base).toFixed(3)}`);
}
// 그림자 일격: 숨어서 노려지지 않고, 다음 공격 ×2.4 (한 번)
{
  const B = mk(['serin', 'bran']), s = big(B.hero('serin'));
  act(B, s, 'serin_shadow');
  const t = B.pickTarget(B.foe(), ACTIONS.slash);
  ok(s.st.hidden && t !== s, `그림자 일격: 숨은 동안 적은 ${t && t.name}을(를) 노림`);
  const C = mk(['serin', 'bran']);
  const a = dmgTo(act(B, s, 'serin_twin', B.foe())), b = dmgTo(act(C, big(C.hero('serin')), 'serin_twin', C.foe()));
  ok(nr(ratio(a, b), 2.4, 0.01) && !s.st.ambush, `그림자 일격: 다음 공격 ×${ratio(a, b).toFixed(3)}, 쓰고 나면 사라짐`);
}
// 진형: 두 차례 동료 모두 방어 상승
{
  const B = mk(['corwin', 'mira']), m = B.hero('mira'), e = B.foe();
  e.atk = 1000;
  const base = B.hit(e, m, 0.05).dmg;
  m.hp = m.maxHp;
  act(B, B.hero('corwin'), 'corwin_form');
  const d = B.hit(e, m, 0.05).dmg;
  ok(m.st.defUp === 2 && nr(ratio(d, base), 0.8, 0.02), `진형: 받는 피해 ×${ratio(d, base).toFixed(3)} · ${m.st.defUp}차례`);
}
{
  const newSk = [...new Set(Object.values(TREE).flatMap((t) => t.flatMap(([, a, b]) => [a, b])).filter((k) => SKILLS[k]))];
  console.log(`  (갈래 기술 ${newSk.length}개 가운데 예전부터 있던 것: ${['ian_sweep', 'ian_hook', 'mira_veil', 'mira_purify', 'bran_wall', 'bran_judgment', 'serin_execute', 'serin_smoke', 'corwin_rally', 'corwin_bash'].filter((k) => newSk.includes(k)).length}개)`);
}

// ───── 6. 재 흩뿌림: 빛이 재로 된 적에 닿으면 한 대 뒤 따로 더 들어감 ─────
section('재 흩뿌림 (등불 · 빛 기술 → 재로 된 적)');
{
  const lampEv = (enemies, prep) => {
    const B = mk(['mira'], { enemies }), m = big(B.hero('mira'));
    if (prep) prep(B, m);
    return { B, ev: act(B, m, 'mira_lamp', B.foe()) };
  };
  {
    const { B, ev } = lampEv(['t_shade']), hs = ev.filter((e) => e.t === 'hit');
    const main = expect(1000, 0.8);
    ok(hs.length === 2 && !hs[0].burst && hs[1].burst && hs[0].dmg === main && hs[1].dmg === Math.round(main * 1.1), `등불 휘두르기 → 허수 그림자: 한 대 ${hs[0]?.dmg} (기대 ${main}) 뒤 재 흩뿌림 +${hs[1]?.dmg} (기대 ${Math.round(main * 1.1)}) · 합 ×2.1`);
  }
  {
    const { ev } = lampEv(['t_dummy']);
    ok(!ev.some((e) => e.burst) && dmgTo(ev) === expect(1000, 0.8), `등불 휘두르기 → 재가 아닌 적: 재 흩뿌림 없음 (${dmgTo(ev)})`);
  }
  {
    const B = mk(['mira'], { enemies: ['t_shade'], picks: { mira: { 3: 'tr_mira_flame' } } }), m = big(B.hero('mira'));
    const hs = act(B, m, 'mira_lamp', B.foe()).filter((e) => e.t === 'hit');
    ok(hs[0].dmg === expect(1000, 0.8) && hs[1].dmg === Math.round(hs[0].dmg * (2.1 * 1.2 - 1)), `타오르는 등불: 재 흩뿌림이 커짐 (+${hs[1].dmg}, 합 ×${(2.1 * 1.2).toFixed(2)})`);
    const B2 = mk(['mira'], { enemies: ['t_shade'], picks: { mira: { 3: 'tr_mira_flame', 2: 'mira_ember' } } }), m2 = big(B2.hero('mira'));
    const h2 = act(B2, m2, 'mira_ember', B2.foe()).filter((e) => e.t === 'hit');
    ok(h2.length === 2 && h2[1].burst && h2[1].dmg === Math.round(h2[0].dmg * 0.2), `타오르는 등불: 불티도 재에 닿으면 +20% 만큼 더 들어감 (+${h2[1]?.dmg})`);
  }
  {
    // 한 대로는 안 쓰러지고 재 흩뿌림에 쓰러지면: 쓰러짐 · 추격(빛 +1)이 재 흩뿌림에 붙음
    const B = mk(['ian'], { enemies: ['t_shade', 't_dummy'], picks: { ian: { 5: 'tr_ian_chase', 8: 'ian_hunt' } } }), u = big(B.hero('ian'));
    const main = expect(1000, 1.3);
    B.foe().hp = main + 5;
    B.light = 9;
    const ev = act(B, u, 'ian_hunt', B.foe(), 9), hs = ev.filter((e) => e.t === 'hit');
    ok(!hs[0].died && hs[1].burst && hs[1].died && B.foe(0).dead && B.light === 9 - 3 + 1, `재 흩뿌림으로 쓰러뜨림: 한 대 ${hs[0].dmg} → 흩뿌림에 쓰러짐, 추격 빛 ${B.light} (9 - 3 + 1)`);
  }
  {
    // 장막(막음)이 있으면 막힌 양까지 쳐서 더 들어감
    const { ev } = lampEv(['t_shade'], (B) => (B.foe().st.shield = 50));
    const hs = ev.filter((e) => e.t === 'hit');
    ok(hs[1].dmg + hs[1].absorbed === Math.round((hs[0].dmg + hs[0].absorbed) * 1.1), `장막 낀 재 적: 막힌 것까지 쳐서 더 들어감 (${hs[0].dmg}+막음${hs[0].absorbed} → +${hs[1].dmg})`);
  }
  // 어느 적이 '재로 된 적'인가: 등불 휘두르기를 실제 적에게 휘둘러 봄
  const ash = [], not = [];
  for (const [k, E] of Object.entries(ENEMIES)) {
    if (k.startsWith('t_') || E.untouchable) continue;
    const B = mk(['mira'], { enemies: [k] }), m = big(B.hero('mira'));
    B.foe().hp = B.foe().maxHp = 1e7;
    const burst = act(B, m, 'mira_lamp', B.foe()).some((e) => e.burst);
    ok(burst === !!E.shade, `${E.name}: ${E.shade ? '재로 된 적 → 흩뿌림' : '사람 · 그 밖 → 없음'}`);
    (burst ? ash : not).push(E.name);
  }
  console.log(`  · 재가 흩뿌려지는 적: ${[...new Set(ash)].join(', ')}`);
  console.log(`  · 흩뿌림 없는 적: ${[...new Set(not)].join(', ')}`);
}

console.log(`\n검사 ${checks}개 — ${fails ? `✗ ${fails}개 틀림` : '모두 맞음'}`);
process.exit(fails ? 1 : 0);
