// 전투 규칙 (화면과 분리 — Node에서도 시뮬레이션 가능)
// 행동 순서는 속도에 따른 타임라인(CTB). 적은 다음 행동을 미리 드러냄(의도).
// '빛'은 일행이 함께 쓰는 자원, '재'는 재그림자에게 맞으면 쌓이고 가득 차면 잠식된다.
import { HEROES, BASE_SKILLS, SKILLS, EACTS, ENEMIES } from './data/battle.js';

export const DIFF = {
  story: { hp: 0.58, atk: 0.6, light: 2, crit: 0.12 },
  normal: { hp: 1, atk: 1, light: 0, crit: 0.08 },
  hard: { hp: 1.28, atk: 1.2, light: -1, crit: 0.06 },
};
export const LVL = [0, 2, 4, 6, 8, 10];
// 장마다 적의 공격력 보정, 일행 수에 따른 적 체력 보정
const ENEMY_ATK = [1, 1.55, 1.68, 1.72, 1.62, 1.58];
const ENEMY_HP = [1, 1.5, 1.55, 1.6, 1.55, 1.5];
const hpByParty = (n) => 0.62 + 0.1 * n;
const atkByParty = (n) => 0.82 + 0.05 * n;
const MAX_FIELD = 5;
const LETTERS = 'ABCDEFG';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function heroSkills(id, chapter, extra = []) {
  const base = (BASE_SKILLS[id] || []).filter(([c]) => c <= chapter).map(([, s]) => s);
  for (const s of extra) if (SKILLS[s] && !base.includes(s)) base.push(s);
  return base;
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
    const lvl = LVL[ch] + (o.lvlBonus || 0);
    for (const id of o.party) this.addHero(id, lvl);
    this.eAtk = ENEMY_ATK[ch] * this.D.atk * (def.party ? 1 : atkByParty(this.party().length));
    // 같은 전투에서 질 때마다 적의 공격이 조금씩 약해짐 (막힌 곳에서 끝없이 되풀이하지 않게, 최대 30%)
    if (o.assist) this.eAtk *= Math.max(0.7, 1 - 0.1 * o.assist);
    this.eHp = ENEMY_HP[ch] * this.D.hp * (def.party ? 1 : hpByParty(this.party().length));
    // 이름 부르기: 기억한 이름이 많을수록 회색이 약해진다
    this.names = o.names || 0;
    if (def.channel) this.eAtk *= Math.max(0.55, 1 - 0.05 * this.names);
    this.maxField = def.channel ? Math.min(MAX_FIELD, this.party().length + 2) : MAX_FIELD;
    for (const e of def.enemies) this.addEnemy(e);
    for (const u of this.units) u.ct = this.period(u) * (u.side === 'p' ? 0.3 + this.R() * 0.25 : 0.4 + this.R() * 0.4);
    for (const u of this.enemies()) this.chooseIntent(u);
    this.fireEvents('start');
  }

  // ───── 구성 ─────
  addHero(id, lvl) {
    const H = HEROES[id];
    if (!H) return;
    const u = {
      uid: 'u' + this.uid++, side: 'p', id, name: H.name, look: (this.o.looks && this.o.looks[id]) || id, row: H.row,
      maxHp: Math.round(H.hp[0] + H.hp[1] * lvl), atk: H.atk[0] + H.atk[1] * lvl, def: H.def[0] + H.def[1] * lvl, spd: H.spd,
      ash: 0, ashMax: this.o.charm ? 6 : 5, st: {}, dead: false,
      skills: heroSkills(id, this.chapter, (this.o.skills || {})[id] || []),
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
      maxHp: Math.round(E.hp * (E.untouchable ? 1 : this.eHp)), atk: E.atk * this.eAtk, def: E.def, spd: E.spd,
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
      const t = this.byId(st.protecting);
      if (t && t.st.protectedBy === u.uid) delete t.st.protectedBy;
      delete st.protecting;
    }
    for (const k of ['taunt', 'atkUp', 'vuln', 'weak']) if (st[k]) st[k]--;
    if (st.evade && --st.evade.t <= 0) delete st.evade;
    if (st.poison) {
      const dmg = Math.max(1, Math.round(st.poison.dmg));
      ev.push(this.applyDamage(null, u, dmg, { poison: true }));
      if (--st.poison.t <= 0) delete st.poison;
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
  hit(src, tgt, pow, opt = {}) {
    if (tgt.dead) return { t: 'miss', u: tgt, src };
    if (tgt.untouchable) return { t: 'hit', u: tgt, src, dmg: 0, immune: true };
    if (tgt.st.evade && this.R() < tgt.st.evade.p && !opt.sure) return { t: 'miss', u: tgt, src };
    let atk = src.atk * (src.st.atkUp ? 1.3 : 1) * (src.st.weak ? 0.75 : 1);
    let dmg = atk * pow * (0.92 + this.R() * 0.16) - tgt.def * 0.5;
    let crit = false;
    if (src.side === 'p' && this.R() < this.D.crit) {
      crit = true;
      dmg *= 1.5;
    }
    if (tgt.st.guard) dmg *= 0.5;
    if (tgt.side === 'p' && this.wallOn()) dmg *= 0.6;
    if (tgt.st.vuln) dmg *= 1.3;
    dmg = Math.max(1, Math.round(dmg));
    const e = this.applyDamage(src, tgt, dmg, {});
    e.crit = crit;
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
    tgt.hp = Math.max(0, tgt.hp - dmg);
    const e = { t: 'hit', u: tgt, src, dmg, absorbed, poison: !!opt.poison, ash: !!opt.ash };
    if (tgt.hp <= 0) this.kill(tgt);
    e.died = tgt.dead;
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
    if (u.dead) return null;
    const before = u.hp;
    u.hp = Math.min(u.maxHp, u.hp + Math.round(n));
    return { t: 'heal', u, n: u.hp - before };
  }
  addAsh(u, n, ev) {
    if (u.dead || u.side !== 'p' || n <= 0) return;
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
    const P = this.party();
    if (!P.length) return null;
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
      else if (!it.target || it.target.dead) it.target = this.pickTarget(e, it.A);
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
            ev.push({ t: 'shield', u: x });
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
    return !!S && (S.cost || 0) <= this.light;
  }
  consumables() {
    return Object.keys(this.items).filter((k) => this.items[k] > 0 && ['herb', 'tonic', 'oil', 'water'].includes(k));
  }
  heroAct(u, cmd) {
    const ev = [];
    if (cmd.item) return this.useItem(u, cmd, ev);
    const S = SKILLS[cmd.skill];
    if (S.cost) {
      this.light -= S.cost;
      ev.push({ t: 'light', n: -S.cost, total: this.light });
    }
    ev.push({ t: 'act', u, name: S.name, skill: cmd.skill, anim: S.anim, tgt: S.tgt });
    let tgt = cmd.target ? this.byId(cmd.target) : null;
    const T = this.targetable();
    if (S.tgt === 'enemy' && (!tgt || tgt.dead || tgt.untouchable)) tgt = T[0];
    if (S.tgt === 'ally' && (!tgt || tgt.dead)) tgt = u;
    const strike = (t, pow) => {
      if (!t || t.dead) return;
      let p = pow;
      if (S.vsShade && t.shade) p *= S.vsShade;
      if (S.missing) p *= 1 + (1 - u.hp / u.maxHp) * S.missing;
      if (S.execute && t.hp / t.maxHp <= S.execute[0]) p *= S.execute[1];
      for (let i = 0; i < (S.hits || 1); i++) {
        if (t.dead) break;
        const r = this.hit(u, t, p);
        ev.push(r);
        if (r.t === 'hit' && !t.dead) {
          if (S.poison && i === 0) t.st.poison = { dmg: u.atk * S.poison[0], t: S.poison[1] };
          if (S.stun) t.st.stun = Math.max(t.st.stun || 0, S.stun);
          if (S.delay && i === 0) {
            t.ct += S.delay;
            ev.push({ t: 'delay', u: t });
          }
        }
      }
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
          for (const p of this.party()) if (this.cleanse(p, 99)) ev.push({ t: 'cleanse', u: p });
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
        if (S.heal) {
          const h = this.heal(tgt, tgt.maxHp * S.heal + u.atk * (S.healAtk || 0));
          if (h) ev.push(h);
        }
        if (S.cleanse && this.cleanse(tgt, S.cleanse)) ev.push({ t: 'cleanse', u: tgt });
        break;
      case 'self':
        if (S.guard) u.st.guard = true;
        if (S.taunt) {
          u.st.taunt = S.taunt + 1;
          this.retarget();
          ev.push({ t: 'status', u, text: '도발' });
        }
        if (S.wall) {
          u.st.wall = true;
          ev.push({ t: 'status', u, text: '방패벽', all: true, party: true });
        }
        if (S.guard && !S.taunt) ev.push({ t: 'status', u, text: '방어' });
        if (S.channel) {
          this.calls++;
          ev.push({ t: 'call', u, n: this.calls });
          // 불러 준 이름들이 일행을 감싼다
          if (this.names) for (const p of this.party()) {
            p.st.shield = (p.st.shield || 0) + Math.round(p.maxHp * 0.035 * this.names);
            ev.push({ t: 'shield', u: p });
          }
        }
        break;
      case 'allAllies':
        for (const p of this.party()) {
          if (S.shield) p.st.shield = (p.st.shield || 0) + Math.round(p.maxHp * S.shield + u.atk * (S.shieldAtk || 0));
          // 회피: 각자 차례가 시작될 때 줄어듦 — 쓴 사람도 다른 동료와 같은 횟수만큼
          if (S.evade) p.st.evade = { p: S.evade[0], t: S.evade[1] };
          // 공격력: 차례가 시작될 때 먼저 줄어드므로 +1 해야 모두가 '두 차례' 강해진 채로 행동함
          if (S.buff === 'atk') p.st.atkUp = S.turns + 1;
        }
        ev.push({ t: 'status', u, text: S.shield ? '빛의 장막' : S.evade ? '연막' : '공격력 상승', all: true, party: true });
        break;
    }
    // 빛은 행동이 끝난 뒤에 참 (공격이면 맞힌 다음)
    if (S.gain) this.gainLight(S.gain, ev);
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
      if (this.cleanse(tgt, 1)) ev.push({ t: 'cleanse', u: tgt });
    } else if (k === 'tonic') {
      for (const p of this.party()) {
        const h = this.heal(p, p.maxHp * 0.25);
        h && ev.push(h);
      }
    } else if (k === 'oil') this.gainLight(3, ev);
    else if (k === 'water') {
      if (this.cleanse(tgt, 99)) ev.push({ t: 'cleanse', u: tgt });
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
    switch (u.id) {
      case 'ian':
        if (heavyOn && heavyOn.target !== u && heavyOn.target.hp / heavyOn.target.maxHp < 0.75 && u.hp / u.maxHp > 0.4) return pick('ian_guard', heavyOn.target);
        if (has('ian_resolve') && u.hp / u.maxHp < 0.6 && L >= 4) return pick('ian_resolve', boss);
        if (has('ian_sweep') && T.length >= 3 && L >= 3) return pick('ian_sweep');
        if (has('ian_hook') && boss && boss.boss && boss.intent && boss.intent.A.kind === 'heavy' && L >= 2) return pick('ian_hook', boss);
        return pick('ian_strike', weakest);
      case 'mira':
        if (has('mira_heal') && lowest.hp / lowest.maxHp < 0.45) return pick('mira_heal', lowest);
        if (has('mira_heal') && ashy && ashy.ash >= ashy.ashMax - 1) return pick('mira_heal', ashy);
        if (has('mira_requiem')) {
          const r = T.find((t) => t.shade && !t.boss && t.hp / t.maxHp <= 0.42);
          if (r) return pick('mira_requiem', r);
        }
        if (has('mira_veil') && aoeSoon && L >= 5) return pick('mira_veil');
        if (has('mira_purify') && T.length >= 3 && L >= 6) return pick('mira_purify');
        if (has('mira_heal') && lowest.hp / lowest.maxHp < 0.65 && L >= 4) return pick('mira_heal', lowest);
        return pick('mira_lamp', T.find((t) => t.shade) && weakest && !weakest.shade ? T.find((t) => t.shade) : weakest);
      case 'bran':
        if (!u.st.taunt && P.length > 1 && (lowest.hp / lowest.maxHp < 0.5 || heavyOn) && lowest !== u && u.hp / u.maxHp > 0.45) return pick('bran_taunt');
        if (has('bran_wall') && aoeSoon && L >= 4) return pick('bran_wall');
        if (has('bran_judgment') && boss && L >= 6) return pick('bran_judgment', boss);
        return pick('bran_smash', weakest);
      case 'serin':
        if (has('serin_execute') && L >= 3) {
          const x = T.find((t) => t.hp / t.maxHp <= 0.35 && t.hp > 12);
          if (x) return pick('serin_execute', x);
        }
        if (has('serin_poison') && boss && boss.boss && !boss.st.poison && L >= 2) return pick('serin_poison', boss);
        if (has('serin_smoke') && L >= 7 && intents.filter((i) => i.A.kind !== 'buff' && i.A.kind !== 'def').length >= 3) return pick('serin_smoke');
        return pick('serin_twin', weakest);
      case 'corwin':
        if (has('corwin_rally') && L >= 5 && !u.st.atkUp) return pick('corwin_rally');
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
