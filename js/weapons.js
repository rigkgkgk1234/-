// 무기 9종 (레벨 1~5 + 진화)
import * as THREE from '../lib/three-bundle.js';
import { sfx } from './audio.js';
import { TAU, rand, dist2 } from './util.js';
import { radialTexture } from './models.js';

const C = (h, m = 1) => new THREE.Color(h).multiplyScalar(m);
const pick = (arr, lv) => arr[Math.min(lv, arr.length) - 1];
const tmp = [];

export const WEAPONS = {
  bolt: {
    name: '마력탄',
    icon: 'bolt',
    desc: '가장 가까운 적에게 마력탄을 발사합니다',
    evo: { name: '비전 폭풍', req: 'haste', desc: '적을 쫓아가는 마력탄을 폭풍처럼 쏟아냅니다 (시간의 모래 필요)' },
    stats: (lv, e) => (e ? { dmg: 40, cd: 0.35, count: 4, pierce: 3, speed: 22 } : { dmg: pick([14, 18, 22, 28, 34], lv), cd: pick([0.9, 0.8, 0.75, 0.65, 0.55], lv), count: pick([1, 1, 2, 2, 3], lv), pierce: pick([0, 1, 1, 2, 2], lv), speed: 20 }),
  },
  blades: {
    name: '수호 검',
    icon: 'blades',
    desc: '주위를 도는 검이 닿는 적을 벱니다',
    evo: { name: '검의 성역', req: 'area', desc: '거대한 검 8자루가 두 겹으로 회전합니다 (확장의 인장 필요)' },
    stats: (lv, e) => (e ? { dmg: 38, count: 8, radius: 3.4, speed: 4.2 } : { dmg: pick([13, 16, 19, 23, 28], lv), count: pick([2, 3, 3, 4, 5], lv), radius: pick([2.6, 2.7, 2.9, 3.0, 3.2], lv), speed: pick([3.2, 3.4, 3.6, 3.8, 4.0], lv) }),
  },
  aura: {
    name: '화염 오라',
    icon: 'aura',
    desc: '주변의 적을 계속 태우는 불꽃 고리',
    evo: { name: '지옥불', req: 'vitality', desc: '넓은 지옥불이 적을 태우고 느리게 만듭니다 (거인의 심장 필요)' },
    stats: (lv, e) => (e ? { dmg: 26, radius: 5.2, cd: 0.35, slow: 0.3 } : { dmg: pick([6, 8, 10, 13, 16], lv), radius: pick([2.4, 2.8, 3.2, 3.6, 4.0], lv), cd: 0.5 }),
  },
  lightning: {
    name: '연쇄 번개',
    icon: 'lightning',
    desc: '무작위 적에게 떨어져 주변 적에게 튑니다',
    evo: { name: '뇌신의 분노', req: 'might', desc: '번개가 세 갈래로 떨어지며 끝없이 튑니다 (힘의 룬 필요)' },
    stats: (lv, e) => (e ? { dmg: 70, cd: 1.0, chains: 8, strikes: 3 } : { dmg: pick([22, 28, 34, 42, 52], lv), cd: pick([2.2, 2.0, 1.8, 1.5, 1.3], lv), chains: pick([2, 3, 4, 5, 6], lv), strikes: 1 }),
  },
  nova: {
    name: '서리 파동',
    icon: 'nova',
    desc: '주기적으로 냉기 파동을 터뜨려 적을 느리게 합니다',
    evo: { name: '절대 영도', req: 'armor', desc: '적을 얼려 거의 멈추게 하는 거대한 파동 (강철 갑옷 필요)' },
    stats: (lv, e) => (e ? { dmg: 60, cd: 2.0, radius: 9, slow: 0.9 } : { dmg: pick([15, 20, 25, 30, 38], lv), cd: pick([4, 3.6, 3.2, 2.9, 2.5], lv), radius: pick([4.5, 5, 5.6, 6.2, 7], lv), slow: pick([0.4, 0.45, 0.5, 0.55, 0.6], lv) }),
  },
  meteor: {
    name: '유성 낙하',
    icon: 'meteor',
    desc: '하늘에서 유성을 떨어뜨려 넓은 범위에 피해',
    evo: { name: '종말의 비', req: 'crit', desc: '유성우가 쏟아지고 땅을 불태웁니다 (매의 눈 필요)' },
    stats: (lv, e) => (e ? { dmg: 120, cd: 1.4, count: 6, radius: 3.6 } : { dmg: pick([40, 50, 62, 76, 92], lv), cd: pick([3.2, 2.9, 2.6, 2.3, 2.0], lv), count: pick([1, 1, 2, 2, 3], lv), radius: pick([2.4, 2.6, 2.8, 3.0, 3.3], lv) }),
  },
  axe: {
    name: '회전 도끼',
    icon: 'axe',
    desc: '날아갔다 돌아오는 도끼가 적을 관통합니다',
    evo: { name: '폭풍 도끼', req: 'boots', desc: '거대한 도끼들이 사방으로 휘몰아칩니다 (바람 장화 필요)' },
    stats: (lv, e) => (e ? { dmg: 48, cd: 0.9, count: 5, radius: 1.4 } : { dmg: pick([18, 22, 27, 33, 40], lv), cd: pick([1.6, 1.5, 1.4, 1.2, 1.1], lv), count: pick([1, 1, 2, 2, 3], lv), radius: pick([0.9, 0.95, 1.0, 1.1, 1.2], lv) }),
  },
  flask: {
    name: '독병',
    icon: 'flask',
    desc: '독병을 던져 독 웅덩이를 만듭니다',
    evo: { name: '역병 늪', req: 'regen', desc: '거대한 늪이 오래 남아 적을 녹입니다 (생명의 씨앗 필요)' },
    stats: (lv, e) => (e ? { dmg: 22, cd: 1.6, count: 4, radius: 3.6, dur: 7 } : { dmg: pick([7, 9, 11, 14, 17], lv), cd: pick([3, 2.8, 2.5, 2.3, 2.0], lv), count: pick([1, 1, 2, 2, 3], lv), radius: pick([1.8, 2.0, 2.2, 2.5, 2.8], lv), dur: pick([3, 3.5, 4, 4.5, 5], lv) }),
  },
  spirit: {
    name: '정령 구슬',
    icon: 'spirit',
    desc: '주위를 맴도는 정령이 적을 쏩니다',
    evo: { name: '정령왕의 합창', req: 'wisdom', desc: '정령들이 세 갈래 광선을 빠르게 쏩니다 (현자의 책 필요)' },
    stats: (lv, e) => (e ? { dmg: 32, cd: 0.32, count: 4, pierce: 3 } : { dmg: pick([11, 14, 17, 21, 26], lv), cd: pick([0.8, 0.72, 0.65, 0.56, 0.48], lv), count: pick([1, 2, 2, 3, 3], lv), pierce: pick([1, 1, 2, 2, 3], lv) }),
  },
};

export class Weapon {
  constructor(id) {
    this.id = id;
    this.def = WEAPONS[id];
    this.level = 1;
    this.evolved = false;
    this.t = 0.3;
    this.dmgDone = 0;
  }
  get s() {
    return this.def.stats(this.level, this.evolved);
  }
  count(g) {
    return this.s.count + g.stats.countAdd;
  }
  update(dt, g) {
    const s = this.s;
    if (s.cd === undefined || !this.fire) return this.tick(dt, g, s);
    this.t -= dt;
    this.tick && this.tick(dt, g, s);
    if (this.t <= 0) {
      const ok = this.fire(g, s);
      this.t = ok === false ? 0.2 : s.cd * g.stats.cdMul;
    }
  }
  dispose() {}
}

// ── 마력탄 ──
class Bolt extends Weapon {
  fire(g, s) {
    const p = g.player;
    const n = this.count(g);
    const targets = g.enemyMgr.nearestN(p.x, p.z, 14, n);
    if (!targets.length) return false;
    const col = this.evolved ? C('#ff70ff', 2.2) : C('#8a7aff', 2.2);
    for (let i = 0; i < n; i++) {
      const e = targets[i % targets.length];
      let a = Math.atan2(e.x - p.x, e.z - p.z) + (i >= targets.length ? rand(-0.3, 0.3) : 0);
      const sp = s.speed * g.stats.projSpeed;
      g.proj.spawn({
        kind: 'bolt', src: this, x: p.x, y: 1, z: p.z, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, life: 1.1, dmg: s.dmg, pierce: s.pierce, r: 0.35, col, s: this.evolved ? 1.3 : 1,
        homing: this.evolved ? 9 : 0, trail: col,
      });
    }
    sfx.shoot();
  }
}

// ── 수호 검 ──
class Blades extends Weapon {
  constructor(id) {
    super(id);
    this.ang = 0;
  }
  tick(dt, g, s) {
    const p = g.player;
    const n = this.count(g);
    this.ang += s.speed * dt;
    const R = s.radius * g.stats.areaMul;
    const scale = (this.evolved ? 1.6 : 1.1) * Math.sqrt(g.stats.areaMul);
    const col = this.evolved ? C('#ffd060', 1.8) : C('#bfe8ff', 1.6);
    const rings = this.evolved ? [R * 0.6, R] : [R];
    for (let ri = 0; ri < rings.length; ri++) {
      const rr = rings[ri];
      const nn = this.evolved ? Math.ceil(n / 2) : n;
      for (let i = 0; i < nn; i++) {
        const a = (ri ? -1 : 1) * this.ang + (i / nn) * TAU + ri * 0.4;
        const x = p.x + Math.sin(a) * rr, z = p.z + Math.cos(a) * rr;
        g.draw('blade', x, 0.9, z, a + Math.PI / 2, scale, col);
        const list = g.enemyMgr.query(x, z, 1.4 * scale, tmp);
        for (const e of list) {
          if (dist2(x, z, e.x, e.z) > (0.55 * scale + e.r) ** 2) continue;
          if (!g.canHit(e, this, 0.35)) continue;
          const dx = e.x - p.x, dz = e.z - p.z, l = Math.hypot(dx, dz) || 1;
          g.hit(e, s.dmg, this, { kx: dx / l, kz: dz / l, knock: 5 });
          if (Math.random() < 0.3) sfx.slash();
        }
      }
    }
  }
}

// ── 화염 오라 ──
class Aura extends Weapon {
  constructor(id) {
    super(id);
    this.mesh = null;
    this.ph = 0;
  }
  ensure(g) {
    if (this.mesh) return;
    const mat = new THREE.MeshBasicMaterial({ map: radialTexture(0, 0, true), color: C('#ff6a20', 1.2), transparent: true, opacity: 0.38, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 40), mat);
    this.mesh.rotation.x = -Math.PI / 2;
    g.gfx.scene.add(this.mesh);
  }
  onEvolve() {
    if (this.mesh) this.mesh.material.color.copy(C('#c040ff', 1.6));
  }
  tick(dt, g, s) {
    this.ensure(g);
    const p = g.player;
    this.ph += dt;
    const R = s.radius * g.stats.areaMul;
    this.mesh.position.set(p.x, 0.06, p.z);
    const pulse = 1 + Math.sin(this.ph * 6) * 0.03;
    this.mesh.scale.setScalar(R * pulse);
    this.mesh.rotation.z += dt * 0.8;
    if (Math.random() < dt * 20) {
      const a = rand(0, TAU), r = rand(0.3, R);
      g.fx.burst(p.x + Math.sin(a) * r, 0.2, p.z + Math.cos(a) * r, this.evolved ? C('#d070ff', 2) : C('#ff8a30', 2), 1, 0.6, 0.7, 0.12, -2);
    }
  }
  fire(g, s) {
    const p = g.player;
    const R = s.radius * g.stats.areaMul;
    const list = g.enemyMgr.query(p.x, p.z, R + 1, tmp);
    for (const e of list) {
      if (dist2(p.x, p.z, e.x, e.z) > (R + e.r * 0.5) ** 2) continue;
      g.hit(e, s.dmg, this, { slow: s.slow || 0, slowT: 0.6, silent: true });
    }
  }
  dispose(g) {
    if (this.mesh) g.gfx.scene.remove(this.mesh);
  }
}

// ── 연쇄 번개 ──
class Lightning extends Weapon {
  fire(g, s) {
    const p = g.player;
    const strikes = s.strikes + (g.stats.countAdd > 0 ? Math.min(g.stats.countAdd, 2) : 0);
    let any = false;
    const used = new Set();
    for (let k = 0; k < strikes; k++) {
      const first = g.enemyMgr.randomNear(p.x, p.z, 11, used);
      if (!first) break;
      any = true;
      let cur = first;
      let px = cur.x, pz = cur.z;
      g.fx.bolt(px, 9, pz, px, 0.5, pz, C('#d8f0ff', 3), 0.18, 0.12);
      const hitSet = new Set();
      for (let c = 0; c <= s.chains && cur; c++) {
        hitSet.add(cur);
        used.add(cur);
        if (c > 0) g.fx.bolt(px, 0.8, pz, cur.x, 0.8, cur.z, C('#9fd8ff', 3), 0.16, 0.08);
        g.fx.burst(cur.x, 0.8, cur.z, C('#bfe8ff', 2.5), 4, 4, 0.3, 0.1);
        px = cur.x;
        pz = cur.z;
        g.hit(cur, s.dmg, this, { knock: 1.5 });
        cur = g.enemyMgr.nearestExcept(px, pz, 5, hitSet);
      }
    }
    if (any) sfx.zap();
    return any;
  }
}

// ── 서리 파동 ──
class Nova extends Weapon {
  fire(g, s) {
    const p = g.player;
    const R = s.radius * g.stats.areaMul;
    const col = this.evolved ? C('#e0f8ff', 2.2) : C('#80d8ff', 2);
    g.fx.ring(p.x, p.z, 0.5, R, 0.45, col, 0.3);
    g.fx.ring(p.x, p.z, 0.2, R * 0.7, 0.35, col, 0.5);
    const list = g.enemyMgr.query(p.x, p.z, R + 1, tmp);
    for (const e of list) {
      if (dist2(p.x, p.z, e.x, e.z) > R * R) continue;
      const dx = e.x - p.x, dz = e.z - p.z, l = Math.hypot(dx, dz) || 1;
      g.hit(e, s.dmg, this, { kx: dx / l, kz: dz / l, knock: 7, slow: s.slow, slowT: this.evolved ? 2.2 : 2.5, frost: true });
    }
    sfx.nova();
  }
}

// ── 유성 ──
class Meteor extends Weapon {
  fire(g, s) {
    const p = g.player;
    const n = this.count(g);
    const R = s.radius * g.stats.areaMul;
    for (let i = 0; i < n; i++) {
      const e = g.enemyMgr.randomNear(p.x, p.z, 13);
      let tx, tz;
      if (e) {
        tx = e.x + rand(-1, 1);
        tz = e.z + rand(-1, 1);
      } else {
        const a = rand(0, TAU), r = rand(3, 9);
        tx = p.x + Math.sin(a) * r;
        tz = p.z + Math.cos(a) * r;
      }
      const delay = i * 0.12;
      const fall = 0.65;
      g.fx.disc(tx, tz, R, C('#ff5020', 1.5), fall + delay, 0.45, true);
      g.proj.spawn({
        kind: 'meteor', src: this, x: tx + 4, y: 9, z: tz - 4, vx: -4 / fall, vy: -9 / fall, vz: 4 / fall, life: fall + delay, delay, dmg: s.dmg, pierce: 99, r: 0, col: null, s: 0.8 + R * 0.12, noHit: true, spin: 6, trail: C('#ff7020', 2.5),
        onEnd: (pr, g) => {
          g.explode(pr.x, pr.z, R, s.dmg, this, C('#ff8030', 2.5));
          if (this.evolved) g.fx.pool(pr.x, pr.z, R * 0.8, C('#ff5020', 1.2), 3, (x, z, r) => g.areaDamage(x, z, r, 12, this, { silent: true }));
        },
      });
    }
  }
}

// ── 회전 도끼 ──
class Axe extends Weapon {
  fire(g, s) {
    const p = g.player;
    const n = this.count(g);
    const tgt = g.enemyMgr.nearest(p.x, p.z, 12);
    let base = tgt ? Math.atan2(tgt.x - p.x, tgt.z - p.z) : Math.atan2(p.fx, p.fz);
    const scale = s.radius * Math.sqrt(g.stats.areaMul) * (this.evolved ? 1.4 : 1);
    for (let i = 0; i < n; i++) {
      const a = base + (n === 1 ? 0 : this.evolved ? (i / n) * TAU : (i - (n - 1) / 2) * 0.45);
      const sp = 15 * g.stats.projSpeed;
      g.proj.spawn({
        kind: 'axe', src: this, x: p.x, y: 1, z: p.z, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, life: 3, dmg: s.dmg, pierce: 999, r: 0.5 * scale, s: scale * 1.2, rehit: 0.4, spin: 14, col: this.evolved ? C('#ffe080', 1.3) : null,
        upd: (pr, dt, g) => {
          pr.age = (pr.age || 0) + dt;
          if (pr.age < 0.45) {
            pr.vx *= 1 - 3 * dt;
            pr.vz *= 1 - 3 * dt;
          } else {
            const dx = g.player.x - pr.x, dz = g.player.z - pr.z, l = Math.hypot(dx, dz) || 1;
            const sp2 = Math.min(22, 6 + (pr.age - 0.45) * 30);
            pr.vx = (dx / l) * sp2;
            pr.vz = (dz / l) * sp2;
            if (l < 0.8) return false;
          }
          return true;
        },
      });
    }
    sfx.whoosh();
  }
}

// ── 독병 ──
class Flask extends Weapon {
  fire(g, s) {
    const p = g.player;
    const n = this.count(g);
    const R = s.radius * g.stats.areaMul;
    for (let i = 0; i < n; i++) {
      const e = g.enemyMgr.randomNear(p.x, p.z, 10);
      let tx, tz;
      if (e) {
        tx = e.x;
        tz = e.z;
      } else {
        const a = rand(0, TAU);
        tx = p.x + Math.sin(a) * 5;
        tz = p.z + Math.cos(a) * 5;
      }
      const T = 0.6;
      g.proj.spawn({
        kind: 'flask', src: this, x: p.x, y: 1.2, z: p.z, vx: (tx - p.x) / T, vy: 7, vz: (tz - p.z) / T, grav: 20, life: T, dmg: 0, r: 0, noHit: true, spin: 10,
        onEnd: (pr, g) => {
          sfx.splash();
          g.fx.burst(pr.x, 0.3, pr.z, C('#7aff6a', 2), 10, 4, 0.5, 0.12, 8);
          const col = this.evolved ? C('#a0ff40', 1.4) : C('#50e040', 1.2);
          g.fx.pool(pr.x, pr.z, R, col, s.dur * (1 + (g.stats.areaMul - 1) * 0.5), (x, z, r) => g.areaDamage(x, z, r, s.dmg, this, { slow: 0.25, slowT: 0.5, silent: true, poison: true }));
        },
      });
    }
    sfx.throw();
  }
}

// ── 정령 구슬 ──
class Spirit extends Weapon {
  constructor(id) {
    super(id);
    this.ang = 0;
    this.cds = [];
  }
  tick(dt, g, s) {
    const p = g.player;
    const n = this.count(g);
    this.ang += dt * 1.6;
    const col = this.evolved ? C('#ffe070', 2.4) : C('#40e8ff', 2.4);
    for (let i = 0; i < n; i++) {
      const a = this.ang + (i / n) * TAU;
      const x = p.x + Math.sin(a) * 1.5, z = p.z + Math.cos(a) * 1.5, y = 1.8 + Math.sin(this.ang * 3 + i) * 0.2;
      g.draw('spirit', x, y, z, this.ang * 3, 1, col);
      this.cds[i] = (this.cds[i] ?? rand(0, s.cd)) - dt;
      if (this.cds[i] <= 0) {
        const e = g.enemyMgr.nearest(x, z, 10);
        this.cds[i] = s.cd * g.stats.cdMul;
        if (!e) continue;
        const base = Math.atan2(e.x - x, e.z - z);
        const shots = this.evolved ? [-0.2, 0, 0.2] : [0];
        for (const o of shots) {
          const sp = 18 * g.stats.projSpeed;
          g.proj.spawn({ kind: 'bolt', src: this, x, y, z, vx: Math.sin(base + o) * sp, vy: -(y - 0.6) / 0.6, vz: Math.cos(base + o) * sp, life: 0.6, dmg: s.dmg, pierce: s.pierce, r: 0.35, col, s: 0.7, floorY: 0.6 });
        }
        if (Math.random() < 0.5) sfx.pew();
      }
    }
  }
}

const CLASSES = { bolt: Bolt, blades: Blades, aura: Aura, lightning: Lightning, nova: Nova, meteor: Meteor, axe: Axe, flask: Flask, spirit: Spirit };
export function makeWeapon(id) {
  return new CLASSES[id](id);
}
