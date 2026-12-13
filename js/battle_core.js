// 전투 규칙 (화면과 분리 — Node에서도 시뮬레이션 가능)
// 행동 순서는 속도에 따른 타임라인(CTB). 적은 다음 행동을 미리 드러냄(의도).
// '빛'은 일행이 함께 쓰는 자원, '재'는 재그림자에게 맞으면 쌓이고 가득 차면 잠식된다.
import { HEROES, BASE_SKILLS, SKILLS, EACTS, ENEMIES, TREE, TRAITS, LV_FLOOR, statLvl } from './data/battle.js';

export const DIFF = {
  story: { hp: 0.58, atk: 0.6, light: 2, crit: 0.12 },
  normal: { hp: 1, atk: 1, light: 0, crit: 0.08 },
  hard: { hp: 1.28, atk: 1.2, light: -1, crit: 0.06 },
};
// 장마다 적의 공격력 보정, 일행 수에 따른 적 체력 보정
const ENEMY_ATK = [1, 1.426, 1.445, 1.376, 1.166, 1.0];
const ENEMY_HP = [1, 1.38, 1.333, 1.28, 1.116, 0.97];
const hpByParty = (n) => 0.62 + 0.1 * n;
const atkByParty = (n) => 0.82 + 0.05 * n;
const MAX_FIELD = 5;
const LETTERS = 'ABCDEFG';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// 갈래에서 고를 수 있는 것 (이야기로 얻은 기술 목록에 섞여 있어도 고른 것만 씀 — 예전 저장 호환)
const TREE_IDS = new Set(Object.values(TREE).flatMap((t) => t.flatMap(([, a, b]) => [a, b])));
// 고른 갈래 (레벨 lv 까지): picks = { 동료: { 레벨: 고른 id } }
export function heroPicks(id, picks, lv = 99) {
  const P = (picks && picks[id]) || {};
  return (TREE[id] || []).filter(([l, a, b]) => l <= lv && (P[l] === a || P[l] === b)).map(([l]) => P[l]);
}
export function heroSkills(id, chapter, extra = [], picks = null, lv = 99) {
  const base = (BASE_SKILLS[id] || []).filter(([c]) => c <= chapter).map(([, s]) => s);
  for (const s of heroPicks(id, picks, lv)) if (SKILLS[s] && !base.includes(s)) base.push(s);
  for (const s of extra) if (SKILLS[s] && !TREE_IDS.has(s) && !base.includes(s)) base.push(s);
  return base;
}
// 고른 특성을 하나로 합침 (숫자는 더하고, 기술별 배율은 기술마다 더함)
export function heroTraits(id, picks, lv = 99) {
  const out = { skillMul: {} };
  for (const t of heroPicks(id, picks, lv)) {
    const T = TRAITS[t];
    if (!T) continue;
    for (const [k, v] of Object.entries(T)) {
      if (k === 'name' || k === 'desc' || k === 'needs') continue;
      if (k === 'skillMul') for (const [sk, m] of Object.entries(v)) out.skillMul[sk] = (out.skillMul[sk] || 0) + m;
      else out[k] = (out[k] || 0) + v;
    }
  }
  return out;
}

export class Battle {
  constructor(def, o) {
    this.def = def;
    this.o = o;
    this.R = o.rng || Math.random;
    this.D = DIFF[def.tutorial ? 'normal' : o.diff] || DIFF.normal;
    this.units = [];
    this.uid = 0;
    this.light = clamp((def.light ?? 3) + this.D.light, 0, 10);
    this.time = 0;
    this.round = 1;
    this.outcome = null;
    this.items = { ...(o.items || {}) };
    this.used = {};
    this.rested = 0;
    this.calls = 0;
    this.turns = 0;
    this.fired = new Set();
    this.pendingSay = [];
    const ch = Math.min(5, o.chapter | 0);
    this.chapter = ch;
    // 파티 레벨 (없으면 그 장의 최소 레벨)
    this.lv = o.lv || LV_FLOOR[ch];
    const lvl = statLvl(this.lv);
    // bench: 이야기에는 있지만 이 싸움에는 나서지 않는 동료 (예: 4장에서 잠든 미라)
    for (const id of o.party) if (!(def.bench || []).includes(id)) this.addHero(id, lvl);
    // 기도: 전투가 시작될 때 동료 모두 작은 장막
    const pray = Math.max(0, ...this.party().map((u) => u.tr.pray || 0));
    if (pray) for (const p of this.party()) p.st.shield = (p.st.shield || 0) + Math.round(p.maxHp * pray);
    this.eAtk = ENEMY_ATK[ch] * this.D.atk * (def.party ? 1 : atkByParty(this.party().length));
    // 같은 전투에서 질 때마다 적의 공격이 조금씩 약해짐 (막힌 곳에서 끝없이 되풀이하지 않게, 최대 30%)
    if (o.assist) this.eAtk *= Math.max(0.7, 1 - 0.1 * o.assist);
    this.eHp = ENEMY_HP[ch] * this.D.hp * (def.party ? 1 : hpByParty(this.party().length));
    // 이름 부르기: 기억한 이름이 많을수록 회색이 약해진다
    this.names = o.names || 0;
    if (def.channel) this.eAtk *= Math.max(0.55, 1 - 0.05 * this.names);
    this.maxField = def.channel ? Math.min(MAX_FIELD, this.party().length + 2) : MAX_FIELD;
    // fewer: 싸우는 일행이 적을 때 쓰는 적 구성 ({ 일행 수: [적…] })
    for (const e of (def.fewer && def.fewer[this.party().length]) || def.enemies) this.addEnemy(e);
    for (const u of this.units) u.ct = this.period(u) * (u.side === 'p' ? 0.3 + this.R() * 0.25 : 0.4 + this.R() * 0.4);
    // 선봉: 첫 차례가 빨리 옴
    for (const u of this.party()) if (u.tr.van) u.ct *= 0.3;
    for (const u of this.enemies()) this.chooseIntent(u);
    this.fireEvents('start');
  }

  // ───── 구성 ─────
  addHero(id, lvl) {
    const H = HEROES[id];
    if (!H) return;
    const tr = heroTraits(id, this.o.picks, this.lv);
    const u = {
      uid: 'u' + this.uid++, side: 'p', id, name: H.name, look: (this.o.looks && this.o.looks[id]) || id, row: H.row,
      maxHp: Math.round((H.hp[0] + H.hp[1] * lvl) * (1 + (tr.hp || 0))), atk: (H.atk[0] + H.atk[1] * lvl) * (1 + (tr.atk || 0)),
      def: (H.def[0] + H.def[1] * lvl) * (1 + (tr.def || 0)), spd: H.spd * (1 + (tr.spd || 0)),
      ash: 0, ashMax: this.o.charm ? 6 : 5, st: {}, dead: false, tr,
      skills: heroSkills(id, this.chapter, (this.o.skills || {})[id] || [], this.o.picks, this.lv),
    };
    if (id === 'mira' && this.o.miraWeak) u.maxHp = Math.round(u.maxHp * 0.7);
    if (this.def.channel === id) u.channel = true;
    u.hp = u.maxHp;
    this.units.push(u);
    return u;
  }
  addEnemy(key) {
    const E = ENEMIES[key];
    if (!E) throw new Error('없는 적: ' + key);
    const same = this.units.filter((u) => u.side === 'e' && u.key === key).length;
    const u = {
      uid: 'u' + this.uid++, side: 'e', key, name: E.name, art: E.art || null, look: E.look || null,
      maxHp: Math.round(E.hp * (E.untouchable ? 1 : this.eHp)), atk: E.atk * this.eAtk, def: E.def, spd: E.spd, tr: { skillMul: {} },
      shade: !!E.shade, boss: !!E.boss, big: !!E.big, huge: !!E.huge, untouchable: !!E.untouchable,
      pattern: E.pattern || null, ai: E.ai || null, pi: 0, summon: E.summon, st: {}, dead: false, intent: null, last: null,
    };
    u.hp = u.maxHp;
    // 같은 적이 여럿이면 A, B …
    if (!u.boss) {
      const all = this.units.filter((x) => x.side === 'e' && x.key === key);
      if (all.length === 1 && !all[0].tag) all[0].tag = 'A';
      if (same > 0) u.tag = LETTERS[same] || '';
    }
    this.units.push(u);
    return u;
  }
  label(u) {
    return u.tag ? u.name + ' ' + u.tag : u.name;
  }
  period(u) {
    return 1000 / u.spd;
  }
  party() {
    return this.units.filter((u) => u.side === 'p' && !u.dead);
  }
  enemies() {
    return this.units.filter((u) => u.side === 'e' && !u.dead);
  }
  targetable() {
    return this.enemies().filter((u) => !u.untouchable);
  }
  byId(uid) {
    return this.units.find((u) => u.uid === uid);
  }

  // ───── 타임라인 ─────
  timeline(n = 8) {
    const sim = this.units.filter((u) => !u.dead).map((u) => ({ u, ct: u.ct }));
    const out = [];
    if (!sim.length) return out;
    for (let i = 0; i < n; i++) {
      sim.sort((a, b) => a.ct - b.ct || (a.u.side === 'p' ? -1 : 1));
      const s = sim[0];
      out.push(s.u);
      const d = s.ct;
      for (const x of sim) x.ct -= d;
      s.ct = this.period(s.u);
    }
    return out;
  }

  nextTurn() {
    const ev = [];
    if (this.outcome) return { u: null, ev };
    const alive = this.units.filter((u) => !u.dead);
    alive.sort((a, b) => a.ct - b.ct || (a.side === 'p' ? -1 : 1));
    const u = alive[0];
    const d = Math.max(0, u.ct);
    for (const x of alive) x.ct -= d;
    this.time += d;
    // 라운드 경과: 증원 · 버티기
    const nr = Math.floor(this.time / 100) + 1;
    while (this.round < nr && !this.outcome) {
      this.round++;
      ev.push({ t: 'round', n: this.round });
      if (this.def.survive && this.round > this.def.survive) {
        this.outcome = 'win';
        ev.push({ t: 'survived' });
        return { u: null, ev };
      }
      const wave = this.def.waves && this.def.waves[this.round - 1];
      if (wave) for (const k of wave) if (this.targetable().length < this.maxField) ev.push(this.spawn(k));
      this.fireEvents('round', ev);
    }
    u.ct = this.period(u);
    this.turns++;
    // 차례 시작: 상태 정리
    const st = u.st;
    if (st.guard) st.guard = false;
    if (st.wall) st.wall = false;
    if (st.protecting) {
      for (const id of [].concat(st.protecting)) {
        const t = this.byId(id);
        if (t && t.st.protectedBy === u.uid) delete t.st.protectedBy;
      }
      delete st.protecting;
    }
    // 다음 차례까지만 가는 것들
    for (const k of ['bulwark', 'counter', 'hidden']) delete st[k];
    for (const k of ['taunt', 'atkUp', 'vuln', 'weak', 'endure', 'defUp', 'ashGuard']) if (st[k] && !--st[k]) delete st[k];
    if (st.evade && --st.evade.t <= 0) delete st.evade;
    if (st.dr && --st.dr.t <= 0) delete st.dr;
    if (st.regen) {
      const h = this.heal(u, u.maxHp * st.regen.p);
      if (h && h.n) ev.push(h);
      if (--st.regen.t <= 0) delete st.regen;
    }
    // 재 털기: 차례마다 확률로 재 1
    if (u.tr.shake && u.ash > 0 && this.R() < u.tr.shake && this.cleanse(u, 1)) ev.push({ t: 'cleanse', u, n: u.ash });
    for (const k of ['poison', 'burn']) {
      if (!st[k]) continue;
      const dmg = Math.max(1, Math.round(st[k].dmg));
      ev.push(this.applyDamage(null, u, dmg, { poison: k === 'poison', burn: k === 'burn' }));
      if (st[k] && --st[k].t <= 0) delete st[k];
      if (u.dead) {
        this.check(ev);
        return { u: null, ev };
      }
    }
    if (st.stun > 0) {
      st.stun--;
      ev.push({ t: 'stunned', u });
      if (u.side === 'e' && u.intent) {
        // 기절하면 준비하던 행동을 잃는다
        this.chooseIntent(u);
      }
      return { u, ev, skip: true };
    }
    return { u, ev };
  }

  fireEvents(at, ev = null) {
    for (const [i, e] of (this.def.events || []).entries()) {
      if (e.at !== at || this.fired.has(i)) continue;
      if (at === 'round' && e.n !== this.round) continue;
      this.fired.add(i);
      const item = { t: 'say', lines: e.say };
      if (ev) ev.push(item);
      else this.pendingSay.push(item);
    }
  }
  checkHpEvents(u, ev) {
    for (const [i, e] of (this.def.events || []).entries()) {
      if (e.at !== 'hp' || this.fired.has(i) || e.id !== u.key) continue;
      if (u.hp / u.maxHp <= e.below) {
        this.fired.add(i);
        ev.push({ t: 'say', lines: e.say });
      }
    }
  }

  spawn(key) {
    const u = this.addEnemy(key);
    u.ct = this.period(u) * (0.6 + this.R() * 0.4);
    this.chooseIntent(u);
    return { t: 'spawn', u };
  }

  // ───── 피해 · 회복 ─────
  wallOn() {
    return this.party().some((p) => p.st.wall);
  }
  // 방패벽이 남기는 피해 비율 (철벽이면 더 줄임)
  wallFactor() {
    const w = this.party().filter((p) => p.st.wall);
    return w.length ? 0.6 - Math.max(...w.map((p) => p.tr.wallPlus || 0)) : 1;
  }
  hit(src, tgt, pow, opt = {}) {
    if (tgt.dead) return { t: 'miss', u: tgt, src };
    if (tgt.untouchable) return { t: 'hit', u: tgt, src, dmg: 0, immune: true };
    const evd = (tgt.st.evade ? tgt.st.evade.p : 0) + (tgt.tr.evade || 0);
    if (evd > 0 && this.R() < evd && !opt.sure) return { t: 'miss', u: tgt, src };
    const tr = src.tr;
    let atk = src.atk * (src.st.atkUp ? 1.3 : 1) * (src.st.weak ? 0.75 : 1);
    if (tr.lowAtk && src.hp / src.maxHp <= 0.5) atk *= 1 + tr.lowAtk;
    if (src.st.rage) atk *= 1 + (tr.rage || 0) * src.st.rage;
    let dmg = atk * pow * (0.92 + this.R() * 0.16) - (opt.pierce ? 0 : tgt.def * 0.5);
    let crit = false;
    if (src.side === 'p' && (opt.sureCrit || this.R() < this.D.crit + (tr.crit || 0))) {
      crit = true;
      dmg *= 1.5 + (tr.critDmg || 0);
    }
    if (tgt.st.guard) dmg *= 0.5;
    if (tgt.side === 'p') dmg *= this.wallFactor();
    if (tgt.st.vuln) dmg *= 1.3;
    if (tgt.st.defUp) dmg *= 0.8;
    if (tgt.st.bulwark) dmg *= 0.6;
    if (tgt.st.dr) dmg *= 1 - tgt.st.dr.p;
    if (tgt.tr.keeper && (tgt.st.protecting || tgt.st.bulwark)) dmg *= 1 - tgt.tr.keeper;
    dmg = Math.max(1, Math.round(dmg));
    // 마지막 방패: 동료가 쓰러질 공격을 전투마다 한 번 대신 받음
    let saved = null;
    if (tgt.side === 'p' && dmg >= tgt.hp + (tgt.st.shield || 0) && !tgt.st.endure) {
      const g = this.party().find((p) => p !== tgt && p.tr.lastShield && !p.lastShieldUsed);
      if (g) {
        g.lastShieldUsed = true;
        saved = tgt;
        tgt = g;
      }
    }
    const e = this.applyDamage(src, tgt, dmg, {});
    e.crit = crit;
    if (saved) e.saved = saved;
    // 분노: 맞을 때마다 다음 공격이 강해짐
    if (tgt.tr.rage && !tgt.dead && src.side === 'e') tgt.st.rage = Math.min(3, (tgt.st.rage || 0) + 1);
    return e;
  }
  applyDamage(src, tgt, dmg, opt) {
    let absorbed = 0;
    if (tgt.st.shield > 0) {
      absorbed = Math.min(tgt.st.shield, dmg);
      tgt.st.shield -= absorbed;
      dmg -= absorbed;
      if (tgt.st.shield <= 0) delete tgt.st.shield;
    }
    // 일정 체력에서 물러나는 상대(endAt)는 한 번에 큰 피해를 받아도 쓰러지지 않고 무릎을 꿇음
    if (this.def.endAt && tgt.key === this.def.endAt.id && dmg >= tgt.hp) dmg = Math.max(0, tgt.hp - 1);
    // 불굴: 체력 1로 버팀
    if (tgt.st.endure && dmg >= tgt.hp) dmg = Math.max(0, tgt.hp - 1);
    tgt.hp = Math.max(0, tgt.hp - dmg);
    const e = { t: 'hit', u: tgt, src, dmg, absorbed, poison: !!opt.poison, burn: !!opt.burn, ash: !!opt.ash };
    if (tgt.hp <= 0) this.kill(tgt);
    e.died = tgt.dead;
    // 이 한 대 뒤의 체력 · 방패 (화면은 계산이 다 끝난 뒤에 한 대씩 보여 주므로, 맞는 장면에서 이 값으로 줄임)
    e.hp = tgt.hp;
    e.sh = tgt.st.shield || 0;
    return e;
  }
  kill(u) {
    u.dead = true;
    u.hp = 0;
    u.st = {};
    u.ash = 0;
    // 지켜주던 동료 해제
    for (const x of this.units) if (x.st.protectedBy === u.uid) delete x.st.protectedBy;
  }
  heal(u, n) {
    if (u.dead || !(n > 0)) return null;
    const before = u.hp;
    u.hp = Math.min(u.maxHp, u.hp + Math.round(n));
    return { t: 'heal', u, n: u.hp - before, hp: u.hp };
  }
  addAsh(u, n, ev) {
    if (u.dead || u.side !== 'p' || n <= 0) return;
    // 등불 지키기 · 무너지지 않는 벽(방어 태세 중)
    if (u.st.ashGuard || (u.tr.guardAsh && u.st.guard)) {
      ev.push({ t: 'status', u, text: '재 막음' });
      return;
    }
    u.ash += n;
    if (u.ash >= u.ashMax) {
      u.ash = 0;
      ev.push({ t: 'consume', u });
      ev.push(this.applyDamage(null, u, Math.round(u.maxHp * 0.2), { ash: true }));
      if (!u.dead) u.st.stun = Math.max(u.st.stun || 0, 1);
    } else ev.push({ t: 'ash', u, n: u.ash });
  }
  cleanse(u, n) {
    const b = u.ash;
    u.ash = Math.max(0, u.ash - n);
    return b - u.ash;
  }
  gainLight(n, ev) {
    const b = this.light;
    this.light = clamp(this.light + n, 0, 10);
    if (this.light !== b) ev.push({ t: 'light', n: this.light - b, total: this.light });
  }

  // ───── 결과 판정 ─────
  check(ev) {
    if (this.outcome) return this.outcome;
    for (const u of this.units) if (u.side === 'e' && u.dead === false) this.checkHpEvents(u, ev);
    const P = this.party();
    if (!P.length) this.outcome = 'lose';
    else if (this.def.protect && !P.some((u) => u.id === this.def.protect)) {
      this.outcome = 'lose';
      ev.push({ t: 'protectFail' });
    } else if (this.def.endAt) {
      const b = this.units.find((u) => u.key === this.def.endAt.id);
      if (b && (b.dead || b.hp / b.maxHp <= this.def.endAt.hp)) {
        this.outcome = 'win';
        b.yielded = true;
        ev.push({ t: 'yield', u: b });
      }
    }
    if (!this.outcome && !this.targetable().length) {
      const more = this.def.waves && Object.keys(this.def.waves).some((r) => +r + 1 > this.round);
      if (!this.def.survive || !more) this.outcome = 'win';
    }
    if (this.outcome) ev.push({ t: 'end', outcome: this.outcome });
    return this.outcome;
  }

  // ───── 적 ─────
  pickTarget(e, A) {
    // 숨은 동료는 노리지 않음 (모두 숨었으면 그래도 누군가를)
    const all = this.party();
    if (!all.length) return null;
    const P = all.some((u) => !u.st.hidden) ? all.filter((u) => !u.st.hidden) : all;
    const taunt = P.find((u) => u.st.taunt > 0);
    if (taunt) return taunt;
    const pref = A.prefer;
    if (pref === 'mira') {
      const m = P.find((u) => u.id === 'mira');
      if (m) return m;
    }
    if (pref === 'low') return [...P].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (pref === 'high') return [...P].sort((a, b) => b.hp - a.hp)[0];
    if (pref === 'back') return [...P].sort((a, b) => b.row - a.row)[0];
    // 앞줄일수록 잘 노려짐
    const w = P.map((u) => 1 + (4 - u.row) * 0.2);
    let r = this.R() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < P.length; i++) if ((r -= w[i]) <= 0) return P[i];
    return P[P.length - 1];
  }
  isSingle(A) {
    return A.kind === 'atk' || (A.kind === 'heavy' && !A.aoe);
  }
  chooseIntent(e) {
    let key;
    if (e.pattern) {
      key = e.pattern[e.pi % e.pattern.length];
      e.pi++;
    } else {
      for (let tries = 0; tries < 6; tries++) {
        key = e.ai[Math.floor(this.R() * e.ai.length)];
        const A = EACTS[key];
        if ((A.kind === 'buff' || A.kind === 'def') && e.last === key) continue;
        if (A.kind === 'buff' && A.buff && this.enemies().every((x) => x.st.atkUp)) continue;
        break;
      }
    }
    let A = EACTS[key];
    if (A.kind === 'summon' && this.targetable().length >= MAX_FIELD) {
      key = 'smother';
      A = EACTS[key];
    }
    e.last = key;
    e.intent = { key, A, target: this.isSingle(A) ? this.pickTarget(e, A) : null };
  }
  retarget() {
    for (const e of this.enemies()) {
      const it = e.intent;
      if (!it || !this.isSingle(it.A)) continue;
      const taunt = this.party().find((u) => u.st.taunt > 0);
      if (taunt) it.target = taunt;
      else if (!it.target || it.target.dead || it.target.st.hidden) it.target = this.pickTarget(e, it.A);
    }
  }

  enemyAct(e) {
    const ev = [];
    if (!e.intent) this.chooseIntent(e);
    this.retarget();
    const { A, key } = e.intent;
    let tgt = e.intent.target;
    ev.push({ t: 'act', u: e, name: A.name, kind: A.kind, key });
    const P = this.party();
    const strike = (t, pow) => {
      // 수호: 지켜주는 동료가 대신 맞는다
      if (t.st.protectedBy) {
        const g = this.byId(t.st.protectedBy);
        if (g && !g.dead) {
          ev.push({ t: 'redirect', from: t, to: g });
          t = g;
        }
      }
      const r = this.hit(e, t, pow);
      ev.push(r);
      if (r.t === 'hit' && !t.dead) {
        if (A.ash) this.addAsh(t, A.ash, ev);
        if (A.bleed) t.st.poison = { dmg: e.atk * A.bleed[0], t: A.bleed[1] };
        if (A.poison) t.st.poison = { dmg: e.atk * A.poison[0], t: A.poison[1] };
        if (A.stun && !t.dead) t.st.stun = Math.max(t.st.stun || 0, A.stun);
        if (A.delay) {
          t.ct += A.delay;
          ev.push({ t: 'delay', u: t });
        }
        if (A.vuln) t.st.vuln = A.vuln;
      }
      // 반격 태세: 맞으면 되받아침
      if (r.t === 'hit' && !t.dead && t.st.counter && !e.dead) {
        ev.push({ t: 'status', u: t, text: '반격' });
        ev.push(this.hit(t, e, t.st.counter));
      }
      if (r.t === 'hit' && A.drain) {
        const h = this.heal(e, r.dmg * A.drain);
        if (h && h.n) ev.push(h);
      }
      return r;
    };
    switch (A.kind) {
      case 'atk':
      case 'heavy':
        if (A.aoe) {
          for (const t of P) strike(t, A.pow);
        } else {
          if (!tgt || tgt.dead) tgt = this.pickTarget(e, A);
          if (tgt) for (let i = 0; i < (A.hits || 1); i++) if (!tgt.dead) strike(tgt, A.pow);
        }
        break;
      case 'aoe':
        // 전체 공격도 수호받는 동료 몫은 지켜 주는 동료가 대신 맞음 ('전체' 강공격과 같게)
        for (const t of P) strike(t, A.pow);
        break;
      case 'buff':
        if (A.buff) {
          for (const x of A.all ? this.enemies() : [e]) x.st.atkUp = A.turns || 2;
          ev.push({ t: 'status', u: e, text: '공격력 상승', all: !!A.all });
        }
        if (A.evadeSelf) {
          e.st.evade = { p: A.evadeSelf[0], t: A.evadeSelf[1] };
          ev.push({ t: 'status', u: e, text: '회피 상승' });
        }
        break;
      case 'def':
        e.st.guard = true;
        if (A.shieldAll) {
          for (const x of this.enemies()) {
            x.st.shield = (x.st.shield || 0) + Math.round(x.maxHp * A.shieldAll);
            ev.push({ t: 'shield', u: x, sh: x.st.shield });
          }
        } else ev.push({ t: 'status', u: e, text: '방어 태세' });
        break;
      case 'heal': {
        const h = this.heal(e, e.maxHp * A.heal);
        if (h) ev.push(h);
        if (this.light > 0) {
          const n = Math.min(2, this.light);
          this.light -= n;
          ev.push({ t: 'light', n: -n, total: this.light });
        }
        break;
      }
      case 'summon': {
        const n = A.n || 1;
        for (let i = 0; i < n; i++) if (this.targetable().length < this.maxField) ev.push(this.spawn(e.summon || 'shade'));
        break;
      }
      default:
        ev.push({ t: 'status', u: e, text: A.name });
    }
    if (!e.dead) this.chooseIntent(e);
    this.check(ev);
    return ev;
  }

  // ───── 일행 ─────
  canUse(u, sk) {
    const S = SKILLS[sk];
    if (!S || (S.cost || 0) > this.light) return false;
    if (S.tgt === 'fallen') return this.fallen().length > 0;
    if (S.noSelf) return this.party().some((p) => p !== u);
    return true;
  }
  fallen() {
    return this.units.filter((x) => x.side === 'p' && x.dead && !x.channel);
  }
  consumables() {
    return Object.keys(this.items).filter((k) => this.items[k] > 0 && ['herb', 'tonic', 'oil', 'water'].includes(k));
  }
  heroAct(u, cmd) {
    const ev = [];
    if (cmd.item) return this.useItem(u, cmd, ev);
    const S = SKILLS[cmd.skill], sk = cmd.skill, tr = u.tr;
    const L0 = this.light;
    if (S.cost) {
      this.light -= S.cost;
      ev.push({ t: 'light', n: -S.cost, total: this.light });
    }
    ev.push({ t: 'act', u, name: S.name, skill: sk, anim: S.anim, tgt: S.tgt });
    let tgt = cmd.target ? this.byId(cmd.target) : null;
    const T = this.targetable();
    if (S.tgt === 'enemy' && (!tgt || tgt.dead || tgt.untouchable)) tgt = T[0];
    if (S.tgt === 'ally' && (!tgt || tgt.dead || (S.noSelf && tgt === u))) tgt = S.noSelf ? this.party().find((p) => p !== u) || u : u;
    if (S.tgt === 'fallen' && (!tgt || !tgt.dead || tgt.side !== 'p')) tgt = this.fallen()[0] || null;
    let delayed = false, struck = false;
    const heal = (t, n) => {
      const h = this.heal(t, n * (1 + (tr.healMul || 0)));
      if (h) ev.push(h);
      const c = (S.cleanse || 0) + (tr.cleansePlus || 0);
      if (c && this.cleanse(t, c)) ev.push({ t: 'cleanse', u: t, n: t.ash });
    };
    // 한 대 (기술 · 특성 배율을 모두 얹음)
    const hitOnce = (t, pow, first) => {
      let p = pow;
      // 빛이 재로 된 적(shade)에 닿으면: 한 대 친 뒤 재가 흩뿌려지며 더 들어감 (따로 떼어 보여 줌)
      const ashMul = t.shade ? (S.vsShade || 1) * (1 + (tr.vsShade || 0)) : 1;
      if (S.missing) p *= 1 + (1 - u.hp / u.maxHp) * S.missing;
      if (S.execute && t.hp / t.maxHp <= S.execute[0]) p *= S.execute[1];
      if (S.hpScale) p *= Math.max(0.35, u.hp / u.maxHp);
      if (tr.skillMul[sk]) p *= 1 + tr.skillMul[sk];
      if (tr.vsStun && t.st.stun > 0) p *= 1 + tr.vsStun;
      if (tr.vsLow && t.hp / t.maxHp <= 0.3) p *= 1 + tr.vsLow;
      if (tr.vsPoison && t.st.poison) p *= 1 + tr.vsPoison;
      if (tr.focus && S.cost && L0 >= 4) p *= 1 + tr.focus;
      if (u.st.ambush && sk !== 'serin_shadow') p *= u.st.ambush;
      const r = this.hit(u, t, p, { pierce: S.pierce, sureCrit: S.sureCrit });
      ev.push(r);
      struck = true;
      if (r.t === 'hit' && !t.dead) {
        if (S.poison && first) t.st.poison = { dmg: u.atk * S.poison[0] * (1 + (tr.poisonMul || 0)), t: S.poison[1] };
        if (S.burn && first) t.st.burn = { dmg: u.atk * S.burn[0] * (t.shade ? 2 : 1), t: S.burn[1] };
        if (S.stun) t.st.stun = Math.max(t.st.stun || 0, S.stun);
        if (S.vuln && first) t.st.vuln = Math.max(t.st.vuln || 0, S.vuln);
        if (S.dispel && first) {
          for (const k of ['atkUp', 'shield', 'evade', 'guard']) delete t.st[k];
          ev.push({ t: 'status', u: t, text: '강화 해제' });
        }
        if (S.delay && first) {
          t.ct += S.delay;
          ev.push({ t: 'delay', u: t });
          delayed = true;
        }
      }
      // 재 흩뿌림: 들어간 피해(막힌 것 포함)의 (배율 - 1) 만큼 한 번 더
      let died = r.t === 'hit' && r.died;
      if (ashMul > 1 && r.t === 'hit' && !r.immune && !t.dead) {
        const b = this.applyDamage(u, t, Math.max(1, Math.round((r.dmg + (r.absorbed || 0)) * (ashMul - 1))), {});
        b.burst = true;
        ev.push(b);
        died = b.died;
      }
      if (died && t.side === 'e') {
        if (tr.killLight) this.gainLight(tr.killLight, ev);
        // 불꽃 번짐: 다른 적들에게 작은 피해
        if (tr.splash) for (const o of this.targetable()) if (o !== t) ev.push(this.hit(u, o, tr.splash));
      }
    };
    const strike = (t, pow) => {
      if (!t || t.dead) return;
      let n = S.hits || 1;
      if (sk === 'serin_twin' && tr.combo && this.R() < tr.combo) n++;
      for (let i = 0; i < n && !t.dead; i++) hitOnce(t, pow, i === 0);
    };
    switch (S.tgt) {
      case 'enemy':
        if (S.rest && tgt && tgt.shade && !tgt.boss && tgt.hp / tgt.maxHp <= S.rest) {
          tgt.dead = true;
          tgt.rested = true;
          this.rested++;
          ev.push({ t: 'rest', u: tgt });
        } else strike(tgt, S.pow);
        break;
      case 'allEnemies':
        for (const t of T) strike(t, S.pow);
        if (S.cleanseAll) {
          for (const p of this.party()) if (this.cleanse(p, 99)) ev.push({ t: 'cleanse', u: p, n: p.ash });
        }
        break;
      case 'randomEnemies':
        // 닥치는 대로: 한 대마다 살아 있는 적 가운데 아무나
        for (let i = 0; i < (S.hits || 1); i++) {
          const L = this.targetable();
          if (!L.length) break;
          hitOnce(L[Math.floor(this.R() * L.length)], S.pow, true);
        }
        break;
      case 'ally':
        if (S.protect) {
          if (tgt !== u) {
            tgt.st.protectedBy = u.uid;
            u.st.protecting = tgt.uid;
            ev.push({ t: 'status', u: tgt, text: '수호받음' });
          }
          u.st.guard = true;
          this.retarget();
        }
        if (S.heal) heal(tgt, tgt.maxHp * S.heal + u.atk * (S.healAtk || 0));
        else if (S.cleanse && this.cleanse(tgt, S.cleanse)) ev.push({ t: 'cleanse', u: tgt, n: tgt.ash });
        if (S.haste && tgt !== u) {
          // 축복: 바로 다음 차례
          tgt.ct = Math.min(tgt.ct, 0);
          ev.push({ t: 'status', u: tgt, text: '축복' });
        }
        if (S.buff === 'atk') tgt.st.atkUp = S.turns + 1;
        break;
      case 'fallen':
        if (tgt && tgt.dead) {
          tgt.dead = false;
          tgt.hp = Math.max(1, Math.round(tgt.maxHp * S.revive));
          tgt.st = {};
          tgt.ct = this.period(tgt);
          ev.push({ t: 'revive', u: tgt });
          ev.push({ t: 'heal', u: tgt, n: tgt.hp, hp: tgt.hp });
          this.retarget();
        }
        break;
      case 'self':
        if (S.guard) u.st.guard = true;
        if (S.taunt) {
          u.st.taunt = S.taunt + 1 + (tr.tauntPlus || 0);
          this.retarget();
          ev.push({ t: 'status', u, text: '도발' });
        }
        if (S.wall) {
          u.st.wall = true;
          ev.push({ t: 'status', u, text: '방패벽', all: true, party: true });
        }
        if (S.cleanseSelf && this.cleanse(u, S.cleanseSelf)) ev.push({ t: 'cleanse', u, n: u.ash });
        if (S.haste) u.ct *= 1 - S.haste;
        if (S.protectAll) {
          const others = this.party().filter((p) => p !== u);
          for (const p of others) p.st.protectedBy = u.uid;
          u.st.protecting = others.map((p) => p.uid);
          u.st.bulwark = true;
          this.retarget();
          ev.push({ t: 'status', u, text: '모두 지키기', all: true, party: true });
        }
        if (S.dr) {
          u.st.dr = { p: S.dr[0], t: S.dr[1] };
          ev.push({ t: 'status', u, text: '굳건히' });
        }
        if (S.counter) {
          u.st.counter = S.counter;
          ev.push({ t: 'status', u, text: '반격 태세' });
        }
        if (S.endure) {
          u.st.endure = S.endure;
          for (const p of this.party()) p.st.defUp = S.partyDef;
          ev.push({ t: 'status', u, text: '불굴', all: true, party: true });
        }
        if (S.hide) {
          u.st.hidden = true;
          u.st.ambush = S.ambush;
          this.retarget();
          ev.push({ t: 'status', u, text: '숨음' });
        }
        if (S.guard && !S.taunt && !S.counter && !S.cleanseSelf) ev.push({ t: 'status', u, text: '방어' });
        else if (S.cleanseSelf) ev.push({ t: 'status', u, text: '버티기' });
        if (S.channel) {
          this.calls++;
          ev.push({ t: 'call', u, n: this.calls });
          // 불러 준 이름들이 일행을 감싼다
          if (this.names) for (const p of this.party()) {
            p.st.shield = (p.st.shield || 0) + Math.round(p.maxHp * 0.035 * this.names);
            ev.push({ t: 'shield', u: p, sh: p.st.shield });
          }
        }
        break;
      case 'allAllies':
        for (const p of this.party()) {
          if (S.shield) p.st.shield = (p.st.shield || 0) + Math.round((p.maxHp * S.shield + u.atk * (S.shieldAtk || 0)) * (1 + (tr.shieldMul || 0)));
          // 회피: 각자 차례가 시작될 때 줄어듦 — 쓴 사람도 다른 동료와 같은 횟수만큼
          if (S.evade) p.st.evade = { p: S.evade[0] + (tr.smokePlus ? 0.1 : 0), t: S.evade[1] + (tr.smokePlus || 0) };
          // 공격력: 차례가 시작될 때 먼저 줄어드므로 +1 해야 모두가 '두 차례' 강해진 채로 행동함
          if (S.buff === 'atk') p.st.atkUp = S.turns + 1 + (tr.rallyPlus || 0);
          if (S.buff === 'def') p.st.defUp = S.turns;
          if (S.ashGuard) p.st.ashGuard = S.ashGuard;
          // 이어지는 회복에도 회복량 특성이 붙는다
          if (S.regen) p.st.regen = { p: S.regen * (1 + (tr.healMul || 0)), t: 2 };
          if (S.heal) heal(p, p.maxHp * S.heal + u.atk * (S.healAtk || 0));
        }
        ev.push({ t: 'status', u, text: S.shield ? '빛의 장막' : S.evade ? '연막' : S.buff === 'atk' ? '공격력 상승' : S.buff === 'def' ? '방어 상승' : S.name, all: true, party: true });
        break;
    }
    // 그림자 일격 · 분노는 공격하면 다 씀
    if (struck) {
      if (u.st.ambush && sk !== 'serin_shadow') delete u.st.ambush;
      if (u.st.rage) delete u.st.rage;
    }
    // 기회 포착: 적의 차례를 늦추면 빛 +1
    if (delayed && this.party().some((p) => p.tr.delayLight)) this.gainLight(1, ev);
    // 빛은 행동이 끝난 뒤에 참 (공격이면 맞힌 다음)
    if (S.gain) this.gainLight(S.gain, ev);
    // 빛 넘침: 기술을 쓰면 확률로 빛 1을 돌려받음
    if (S.cost && tr.refund && this.R() < tr.refund) this.gainLight(1, ev);
    this.check(ev);
    return ev;
  }
  useItem(u, cmd, ev) {
    const k = cmd.item;
    this.items[k]--;
    this.used[k] = (this.used[k] || 0) + 1;
    let tgt = cmd.target ? this.byId(cmd.target) : u;
    if (!tgt || tgt.dead) tgt = u;
    const NAMES = { herb: '약초', tonic: '강장제', oil: '등유', water: '정화수' };
    ev.push({ t: 'act', u, name: NAMES[k], item: k, anim: 'item' });
    if (k === 'herb') {
      const h = this.heal(tgt, tgt.maxHp * 0.4);
      h && ev.push(h);
      if (this.cleanse(tgt, 1)) ev.push({ t: 'cleanse', u: tgt, n: tgt.ash });
    } else if (k === 'tonic') {
      for (const p of this.party()) {
        const h = this.heal(p, p.maxHp * 0.25);
        h && ev.push(h);
      }
    } else if (k === 'oil') this.gainLight(3, ev);
    else if (k === 'water') {
      if (this.cleanse(tgt, 99)) ev.push({ t: 'cleanse', u: tgt, n: tgt.ash });
      const h = this.heal(tgt, tgt.maxHp * 0.15);
      h && ev.push(h);
    }
    this.check(ev);
    return ev;
  }

  // ───── 자동 전투 (그리고 시뮬레이션) ─────
  auto(u) {
    if (u.channel) return { skill: 'mira_call' };
    const P = this.party();
    const T = this.targetable();
    const L = this.light;
    const has = (s) => u.skills.includes(s) && this.canUse(u, s);
    const lowest = [...P].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    const weakest = T.length ? [...T].sort((a, b) => a.hp - b.hp)[0] : null;
    const boss = T.find((t) => t.boss) || T.slice().sort((a, b) => b.hp - a.hp)[0];
    const intents = this.enemies().map((e) => e.intent).filter(Boolean);
    const heavyOn = intents.find((i) => i.A.kind === 'heavy' && i.target && !i.target.dead && !i.A.aoe);
    const aoeSoon = intents.some((i) => i.A.kind === 'aoe' || (i.A.kind === 'heavy' && i.A.aoe));
    const ashy = P.find((p) => p.ash >= p.ashMax - 2);
    const items = this.consumables();
    const healer = P.find((p) => p.id === 'mira' && !p.channel);
    // 위급하면 물건
    if (lowest.hp / lowest.maxHp < 0.28 && (!healer || L < 2)) {
      if (items.includes('herb')) return { item: 'herb', target: lowest.uid };
      if (items.includes('tonic') && P.filter((p) => p.hp / p.maxHp < 0.5).length >= 2) return { item: 'tonic' };
    }
    if (ashy && ashy.ash >= ashy.ashMax - 1 && items.includes('water') && !healer) return { item: 'water', target: ashy.uid };
    if (L <= 1 && items.includes('oil') && u.id !== 'mira' && T.length > 1) return { item: 'oil' };
    const pick = (s, t) => ({ skill: s, target: t ? t.uid : null });
    const fallen = this.fallen();
    const hurt = P.filter((p) => p.hp / p.maxHp < 0.6).length;
    const onMe = intents.filter((i) => i.target === u || i.A.kind === 'aoe' || i.A.aoe).length;
    // 숨었다가 나온 차례: 가장 센 공격으로
    if (u.st.ambush && boss) {
      for (const s of ['serin_execute', 'serin_vital', 'serin_twin']) if (has(s)) return pick(s, boss);
    }
    switch (u.id) {
      case 'ian':
        if (has('ian_raise') && fallen.length) return pick('ian_raise', fallen[0]);
        if (has('ian_bulwark') && aoeSoon && P.length >= 3 && u.hp / u.maxHp > 0.6 && L >= 4) return pick('ian_bulwark');
        if (heavyOn && heavyOn.target !== u && heavyOn.target.hp / heavyOn.target.maxHp < 0.75 && u.hp / u.maxHp > 0.4) return pick('ian_guard', heavyOn.target);
        if (has('ian_resolve') && u.hp / u.maxHp < 0.6 && L >= 4) return pick('ian_resolve', boss);
        if (has('ian_sweep') && T.length >= 3 && L >= 3) return pick('ian_sweep');
        if (has('ian_hook') && boss && boss.boss && boss.intent && boss.intent.A.kind === 'heavy' && L >= 2) return pick('ian_hook', boss);
        if (has('ian_brace') && u.ash >= u.ashMax - 2) return pick('ian_brace');
        if (has('ian_hunt') && boss && boss.shade && L >= 5) return pick('ian_hunt', boss);
        if (has('ian_pierce') && boss && boss.def >= 4 && L >= 4) return pick('ian_pierce', boss);
        if (has('ian_flurry') && L >= 6) return pick('ian_flurry', boss && boss.boss ? boss : weakest);
        return pick('ian_strike', weakest);
      case 'mira':
        if (has('mira_dew') && hurt >= 2 && L >= 3) return pick('mira_dew');
        if (has('mira_heal') && lowest.hp / lowest.maxHp < 0.45) return pick('mira_heal', lowest);
        if (has('mira_ward') && P.filter((p) => p.ash >= p.ashMax - 2).length >= 2 && L >= 5) return pick('mira_ward');
        if (has('mira_heal') && ashy && ashy.ash >= ashy.ashMax - 1) return pick('mira_heal', ashy);
        if (has('mira_requiem')) {
          const r = T.find((t) => t.shade && !t.boss && t.hp / t.maxHp <= 0.42);
          if (r) return pick('mira_requiem', r);
        }
        if (has('mira_veil') && aoeSoon && L >= 5) return pick('mira_veil');
        if (has('mira_purify') && T.length >= 3 && L >= 6) return pick('mira_purify');
        if (has('mira_dawn') && T.length >= 3 && L >= 6) return pick('mira_dawn');
        if (has('mira_heal') && lowest.hp / lowest.maxHp < 0.65 && L >= 4) return pick('mira_heal', lowest);
        if (has('mira_bless') && L >= 5 && lowest.hp / lowest.maxHp > 0.7) {
          const s = P.filter((p) => p !== u && !p.st.atkUp).sort((a, b) => b.atk - a.atk)[0];
          if (s) return pick('mira_bless', s);
        }
        if (has('mira_spear') && L >= 5 && boss) return pick('mira_spear', boss);
        if (has('mira_ember') && boss && boss.boss && !boss.st.burn && L >= 2) return pick('mira_ember', boss);
        return pick('mira_lamp', T.find((t) => t.shade) && weakest && !weakest.shade ? T.find((t) => t.shade) : weakest);
      case 'bran':
        if (has('bran_endure') && P.length >= 2 && (aoeSoon || heavyOn) && hurt >= 1 && L >= 6 && !u.st.endure) return pick('bran_endure');
        if (!u.st.taunt && P.length > 1 && (lowest.hp / lowest.maxHp < 0.5 || heavyOn) && lowest !== u && u.hp / u.maxHp > 0.45) return pick(has('bran_stand') && L >= 3 ? 'bran_stand' : 'bran_taunt');
        if (has('bran_wall') && aoeSoon && L >= 4) return pick('bran_wall');
        if (has('bran_counter') && onMe >= 2 && L >= 3 && u.hp / u.maxHp > 0.5) return pick('bran_counter');
        if (has('bran_judgment') && boss && L >= 6) return pick('bran_judgment', boss);
        if (has('bran_flash') && boss && u.hp / u.maxHp > 0.7 && L >= 6) return pick('bran_flash', boss);
        if (has('bran_spin') && T.length >= 3 && L >= 4) return pick('bran_spin');
        if (has('bran_heavy') && L >= 4) return pick('bran_heavy', boss && boss.boss ? boss : weakest);
        return pick('bran_smash', weakest);
      case 'serin':
        if (has('serin_execute') && L >= 3) {
          const x = T.find((t) => t.hp / t.maxHp <= 0.35 && t.hp > 12);
          if (x) return pick('serin_execute', x);
        }
        if (has('serin_disarm') && boss && boss.boss && boss.intent && boss.intent.A.kind === 'heavy' && L >= 5) return pick('serin_disarm', boss);
        if (has('serin_bind') && boss && boss.boss && boss.intent && boss.intent.A.kind === 'heavy' && L >= 3) return pick('serin_bind', boss);
        if (has('serin_shadow') && boss && boss.boss && L >= 6) return pick('serin_shadow');
        if (has('serin_fog') && T.filter((t) => !t.st.poison).length >= 3 && L >= 4) return pick('serin_fog');
        if (has('serin_poison') && boss && boss.boss && !boss.st.poison && L >= 2) return pick('serin_poison', boss);
        if (has('serin_smoke') && L >= 7 && intents.filter((i) => i.A.kind !== 'buff' && i.A.kind !== 'def').length >= 3) return pick('serin_smoke');
        if (has('serin_dance') && T.length >= 2 && L >= 5) return pick('serin_dance');
        if (has('serin_vital') && L >= 5) return pick('serin_vital', boss && boss.boss ? boss : weakest);
        return pick('serin_twin', weakest);
      case 'corwin':
        if (has('corwin_form') && aoeSoon && L >= 4 && !u.st.defUp) return pick('corwin_form');
        if (has('corwin_bash') && boss && boss.intent && boss.intent.A.kind === 'heavy' && L >= 2) return pick('corwin_bash', boss);
        if (has('corwin_rally') && L >= 5 && !u.st.atkUp) return pick('corwin_rally');
        if (has('corwin_strike') && L >= 4) return pick('corwin_strike', boss);
        if (has('corwin_charge') && L >= 4) return pick('corwin_charge', boss);
        return pick('corwin_slash', weakest);
    }
    return pick(u.skills[0], weakest);
  }
}

// 노드에서 전투 결과 시뮬레이션
export function simulate(def, o, maxTurns = 400) {
  const B = new Battle(def, o);
  let n = 0;
  while (!B.outcome && n++ < maxTurns) {
    const { u, skip } = B.nextTurn();
    if (!u || skip) continue;
    if (u.side === 'p') B.heroAct(u, B.auto(u));
    else B.enemyAct(u);
  }
  const P = B.units.filter((u) => u.side === 'p');
  return { outcome: B.outcome || 'timeout', turns: B.turns, hp: P.reduce((a, u) => a + u.hp, 0) / P.reduce((a, u) => a + u.maxHp, 0), dead: P.filter((u) => u.dead).length, rounds: B.round };
}
