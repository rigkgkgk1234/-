// 적 · 보스 · 스폰 디렉터
import * as THREE from '../lib/three-bundle.js';
import { Batch } from './batch.js';
import { ENEMY_GEO, BOSS_GEO, vcMat } from './models.js';
import { SpatialHash, rand, TAU, dist2, choose, clamp } from './util.js';
import { sfx } from './audio.js';

export const TYPES = {
  slime: { name: '슬라임', hp: 14, speed: 2.4, dmg: 6, r: 0.5, xp: 1, y: 0, cap: 300 },
  bat: { name: '박쥐', hp: 9, speed: 4.0, dmg: 5, r: 0.4, xp: 1, y: 1.1, cap: 200, fly: true },
  skeleton: { name: '해골', hp: 34, speed: 2.1, dmg: 10, r: 0.5, xp: 2, y: 0, cap: 200 },
  caster: { name: '주술사', hp: 28, speed: 2.0, dmg: 8, r: 0.5, xp: 3, y: 0, cap: 60, ranged: true },
  bomber: { name: '폭탄충', hp: 18, speed: 3.3, dmg: 14, r: 0.45, xp: 2, y: 0, cap: 80, bomber: true },
  golem: { name: '골렘', hp: 140, speed: 1.45, dmg: 18, r: 1.0, xp: 7, y: 0, cap: 60, heavy: true },
  ghost: { name: '유령', hp: 24, speed: 2.8, dmg: 9, r: 0.45, xp: 2, y: 0.2, cap: 120, ghost: true },
};

export const BOSSES = {
  slimeKing: { name: '슬라임 왕', hp: 2200, speed: 2.0, dmg: 22, r: 1.6, xp: 120, at: 180 },
  boneKnight: { name: '해골 기사단장', hp: 6500, speed: 2.4, dmg: 28, r: 1.2, xp: 250, at: 360 },
  abyssLord: { name: '심연의 군주', hp: 18000, speed: 1.8, dmg: 32, r: 1.4, xp: 0, at: 600, final: true },
};

const tmp = [];
const _c = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);
let uid = 1;

export class EnemyManager {
  constructor(gfx) {
    this.gfx = gfx;
    this.list = [];
    this.hash = new SpatialHash(3);
    this.batches = {};
    for (const [k, t] of Object.entries(TYPES)) {
      const mat = t.ghost ? vcMat({ transparent: true, opacity: 0.6, depthWrite: false, emissive: '#203060' }) : vcMat();
      this.batches[k] = new Batch(gfx.scene, ENEMY_GEO[k](), mat, t.cap * 1.3 | 0, { shadow: !t.ghost });
    }
    this.eliteBatch = {};
    this.bossMeshes = {};
  }

  spawn(type, x, z, g, opts = {}) {
    const T = TYPES[type];
    const hpMul = g.hpScale();
    const elite = !!opts.elite;
    const e = {
      id: uid++, type, T, x, z, kx: 0, kz: 0, ry: 0,
      hp: T.hp * hpMul * (elite ? 10 : 1), maxHp: 0,
      speed: T.speed * rand(0.9, 1.1) * (elite ? 0.95 : 1),
      dmg: T.dmg * (1 + g.time / 900) * (elite ? 1.5 : 1),
      r: T.r * (elite ? 1.6 : 1), xp: T.xp * (elite ? 12 : 1),
      scale: elite ? 1.6 : 1, elite, flash: 0, slowT: 0, slow: 0, frost: 0, poison: 0,
      hitT: new Map(), ph: rand(0, TAU), cd: rand(1, 3), fuse: -1, spawnT: 0.35,
    };
    e.maxHp = e.hp;
    this.list.push(e);
    return e;
  }

  spawnBoss(key, g) {
    const B = BOSSES[key];
    const p = g.player;
    const a = rand(0, TAU);
    let mesh = this.bossMeshes[key];
    if (!mesh) {
      mesh = new THREE.Mesh(BOSS_GEO[key](), vcMat({ roughness: 0.6 }));
      mesh.castShadow = true;
      this.bossMeshes[key] = mesh;
    }
    mesh.material.emissive = new THREE.Color(0, 0, 0);
    this.gfx.scene.add(mesh);
    const hp = B.hp * (1 + (g.metaBossHp || 0));
    const e = {
      id: uid++, type: 'boss', key, B, boss: true, x: clamp(p.x + Math.sin(a) * 13, -50, 50), z: clamp(p.z + Math.cos(a) * 13, -50, 50), kx: 0, kz: 0, ry: 0,
      hp, maxHp: hp, speed: B.speed, dmg: B.dmg, r: B.r, xp: B.xp, scale: 1, flash: 0, slowT: 0, slow: 0, frost: 0, poison: 0,
      hitT: new Map(), ph: 0, cd: 3, state: 'walk', st: 0, mesh, y: 0, spawnT: 0.8,
    };
    this.list.push(e);
    return e;
  }

  // ── 탐색 ──
  query(x, z, r, out) {
    return this.hash.query(x, z, r, out);
  }
  nearest(x, z, maxR) {
    let best = null, bd = maxR * maxR;
    for (const e of this.hash.query(x, z, maxR, tmp)) {
      if (e.hp <= 0) continue;
      const d = dist2(x, z, e.x, e.z);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }
  nearestExcept(x, z, maxR, set) {
    let best = null, bd = maxR * maxR;
    for (const e of this.hash.query(x, z, maxR, tmp)) {
      if (e.hp <= 0 || set.has(e)) continue;
      const d = dist2(x, z, e.x, e.z);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }
  nearestN(x, z, maxR, n) {
    const arr = this.hash.query(x, z, maxR, tmp).filter((e) => e.hp > 0 && dist2(x, z, e.x, e.z) < maxR * maxR);
    arr.sort((a, b) => dist2(x, z, a.x, a.z) - dist2(x, z, b.x, b.z));
    return arr.slice(0, n);
  }
  randomNear(x, z, r, exclude) {
    const arr = this.hash.query(x, z, r, tmp).filter((e) => e.hp > 0 && dist2(x, z, e.x, e.z) < r * r && (!exclude || !exclude.has(e)));
    return arr.length ? choose(arr) : null;
  }

  // ── 업데이트 ──
  update(dt, g) {
    const p = g.player;
    const L = this.list;
    const slowG = g.stats.enemySlow;
    // 해시 재구성
    this.hash.clear();
    for (const e of L) this.hash.insert(e);
    for (let i = 0; i < L.length; i++) {
      const e = L[i];
      if (e.hp <= 0) continue;
      e.flash = Math.max(0, e.flash - dt);
      e.spawnT = Math.max(0, e.spawnT - dt);
      if (e.slowT > 0) e.slowT -= dt;
      else e.slow = 0;
      e.ph += dt;
      const dx = p.x - e.x, dz = p.z - e.z;
      const d = Math.hypot(dx, dz) || 0.001;
      let mx = dx / d, mz = dz / d;
      let sp = e.speed * (1 - e.slow) * slowG;
      if (e.boss) {
        this.bossAI(e, dt, g, d, mx, mz);
      } else {
        const T = e.T;
        if (T.ranged) {
          // 거리 유지하며 원거리 공격
          if (d < 7) {
            mx = -mx;
            mz = -mz;
          } else if (d < 9) sp *= 0.2;
          e.cd -= dt;
          if (e.cd <= 0 && d < 14) {
            e.cd = rand(2.6, 3.6);
            const a = Math.atan2(dx, dz);
            const n = e.elite ? 5 : 1;
            for (let k = 0; k < n; k++) {
              const aa = a + (k - (n - 1) / 2) * 0.25;
              g.proj.spawn({ kind: 'orb', enemy: true, x: e.x, y: 1.3, z: e.z, vx: Math.sin(aa) * 6, vz: Math.cos(aa) * 6, life: 3.2, dmg: e.dmg * 0.8, r: 0.3, col: _c.set('#70ff90').multiplyScalar(2.2).clone(), s: 0.9 });
            }
          }
        } else if (T.bomber) {
          if (e.fuse < 0 && d < 1.8) e.fuse = 0.7;
          if (e.fuse >= 0) {
            e.fuse -= dt;
            sp *= 0.3;
            e.flash = Math.sin(e.fuse * 40) > 0 ? 0.05 : 0;
            if (e.fuse <= 0) {
              g.enemyExplode(e);
              continue;
            }
          }
        }
        // 이동
        const nx = e.x + mx * sp * dt + e.kx * dt;
        const nz = e.z + mz * sp * dt + e.kz * dt;
        e.x = nx;
        e.z = nz;
        e.ry = Math.atan2(mx, mz);
      }
      e.kx *= Math.max(0, 1 - 8 * dt);
      e.kz *= Math.max(0, 1 - 8 * dt);
      // 겹침 밀어내기
      if (!e.T || !e.T.fly) {
        const near = this.hash.query(e.x, e.z, e.r + 1.2, tmp);
        let c = 0;
        for (const o of near) {
          if (o === e || o.hp <= 0 || (o.T && o.T.fly)) continue;
          const ox = e.x - o.x, oz = e.z - o.z;
          const rr = e.r + o.r;
          const d2 = ox * ox + oz * oz;
          if (d2 < rr * rr && d2 > 1e-6) {
            const dd = Math.sqrt(d2);
            const push = ((rr - dd) / dd) * (o.boss ? 1 : 0.5);
            e.x += ox * push;
            e.z += oz * push;
          }
          if (++c > 8) break;
        }
      }
      if (!e.T || !e.T.ghost) g.world.resolve(e, e.r * 0.8);
      else {
        const H = g.world.half;
        e.x = clamp(e.x, -H, H);
        e.z = clamp(e.z, -H, H);
      }
      // 접촉 피해
      const pr = e.r + 0.4;
      if (e.spawnT <= 0 && dist2(e.x, e.z, p.x, p.z) < pr * pr && !e.jumping) g.hurtPlayer(e.dmg, e.x, e.z);
    }
    // 죽은 적 제거
    for (let i = L.length - 1; i >= 0; i--)
      if (L[i].hp <= 0) {
        if (L[i].boss) this.gfx.scene.remove(L[i].mesh);
        L[i] = L[L.length - 1];
        L.pop();
      }
  }

  bossAI(e, dt, g, d, mx, mz) {
    const p = g.player;
    e.st += dt;
    e.cd -= dt;
    const sp = e.speed * (1 - e.slow * 0.5) * g.stats.enemySlow;
    const B = e.B;
    if (e.key === 'slimeKing') {
      if (e.state === 'walk') {
        e.x += mx * sp * dt;
        e.z += mz * sp * dt;
        e.ry = Math.atan2(mx, mz);
        if (e.cd <= 0) {
          e.state = 'jump';
          e.st = 0;
          e.jumping = true;
          e.jx = p.x;
          e.jz = p.z;
          e.sx = e.x;
          e.sz = e.z;
          g.fx.disc(e.jx, e.jz, 3.6, _c.set('#ff3030').multiplyScalar(1.4).clone(), 1.0, 0.5, true);
        }
      } else if (e.state === 'jump') {
        const t = Math.min(1, e.st / 1.0);
        e.x = e.sx + (e.jx - e.sx) * t;
        e.z = e.sz + (e.jz - e.sz) * t;
        e.y = Math.sin(t * Math.PI) * 5;
        if (t >= 1) {
          e.y = 0;
          e.jumping = false;
          e.state = 'walk';
          e.cd = rand(3, 4.5);
          g.fx.ring(e.x, e.z, 1, 4.5, 0.5, _c.set('#80ff90').multiplyScalar(2).clone());
          g.gfx.addShake(0.8);
          sfx.boom();
          if (dist2(e.x, e.z, p.x, p.z) < 3.5 ** 2) g.hurtPlayer(e.dmg * 1.3, e.x, e.z);
          for (let k = 0; k < 3; k++) g.enemyMgr.spawn('slime', e.x + rand(-2, 2), e.z + rand(-2, 2), g);
        }
      }
    } else if (e.key === 'boneKnight') {
      if (e.state === 'walk') {
        e.x += mx * sp * dt;
        e.z += mz * sp * dt;
        e.ry = Math.atan2(mx, mz);
        if (e.cd <= 0) {
          if (Math.random() < 0.6) {
            e.state = 'aim';
            e.st = 0;
            e.dx = mx;
            e.dz = mz;
            for (let k = 1; k <= 7; k++) g.fx.disc(e.x + mx * k * 2.2, e.z + mz * k * 2.2, 1.2, _c.set('#ff3030').multiplyScalar(1.4).clone(), 0.8, 0.5);
          } else {
            // 뼈 사방 발사
            for (let k = 0; k < 14; k++) {
              const a = (k / 14) * TAU + e.st;
              g.proj.spawn({ kind: 'bone', enemy: true, x: e.x, y: 1.4, z: e.z, vx: Math.sin(a) * 8, vz: Math.cos(a) * 8, life: 3, dmg: e.dmg * 0.6, r: 0.35, spin: 12 });
            }
            sfx.whoosh();
            e.cd = rand(2.5, 3.5);
          }
        }
      } else if (e.state === 'aim') {
        e.ry = Math.atan2(e.dx, e.dz);
        if (e.st > 0.8) {
          e.state = 'charge';
          e.st = 0;
          sfx.dash();
        }
      } else if (e.state === 'charge') {
        e.x += e.dx * 20 * dt;
        e.z += e.dz * 20 * dt;
        if (Math.random() < 0.5) g.fx.burst(e.x, 0.3, e.z, _c.set('#a0a0b0').clone(), 2, 3, 0.4, 0.2);
        if (e.st > 0.75) {
          e.state = 'walk';
          e.cd = rand(2.5, 3.5);
          g.gfx.addShake(0.5);
        }
      }
    } else if (e.key === 'abyssLord') {
      e.y = 0.6 + Math.sin(e.st * 1.5) * 0.4;
      const ph2 = e.hp < e.maxHp * 0.5;
      if (d > 7) {
        e.x += mx * sp * dt;
        e.z += mz * sp * dt;
      }
      e.ry = Math.atan2(mx, mz);
      e.cd -= dt * (ph2 ? 0.4 : 0);
      if (e.cd <= 0) {
        const r = Math.random();
        const col = _c.set('#ff40d0').multiplyScalar(2.4).clone();
        if (r < 0.4) {
          const n = ph2 ? 24 : 16;
          for (let k = 0; k < n; k++) {
            const a = (k / n) * TAU + e.st;
            g.proj.spawn({ kind: 'orb', enemy: true, x: e.x, y: 1.5, z: e.z, vx: Math.sin(a) * 6, vz: Math.cos(a) * 6, life: 4, dmg: e.dmg * 0.6, r: 0.35, col, s: 1.1 });
          }
          sfx.nova();
          e.cd = 2.2;
        } else if (r < 0.7) {
          // 나선 발사
          e.spiral = 1.6;
          e.cd = 2.6;
        } else {
          for (let k = 0; k < (ph2 ? 3 : 2); k++) {
            const a = rand(0, TAU);
            g.enemyMgr.spawn(choose(['skeleton', 'caster', 'golem']), e.x + Math.sin(a) * 3, e.z + Math.cos(a) * 3, g, { elite: Math.random() < 0.3 });
          }
          g.fx.ring(e.x, e.z, 1, 6, 0.6, col);
          e.cd = 2.5;
        }
      }
      if (e.spiral > 0) {
        e.spiral -= dt;
        e.sp2 = (e.sp2 || 0) - dt;
        if (e.sp2 <= 0) {
          e.sp2 = 0.06;
          for (const off of [0, Math.PI]) {
            const a = e.st * 5 + off;
            g.proj.spawn({ kind: 'orb', enemy: true, x: e.x, y: 1.5, z: e.z, vx: Math.sin(a) * 7, vz: Math.cos(a) * 7, life: 4, dmg: e.dmg * 0.5, r: 0.3, col: _c.set('#c040ff').multiplyScalar(2.4).clone(), s: 0.9 });
          }
        }
      }
    }
  }

  render(time) {
    for (const b of Object.values(this.batches)) b.begin();
    for (const e of this.list) {
      if (e.boss) {
        const m = e.mesh;
        m.position.set(e.x, e.y || 0, e.z);
        m.rotation.y = e.ry;
        const sq = 1 + Math.sin(e.ph * 4 + e.st * 3) * 0.04;
        const sp = e.spawnT > 0 ? 1 - e.spawnT / 0.8 : 1;
        m.scale.set(sp, sp * sq, sp);
        m.material.emissive.setRGB(e.flash > 0 ? 0.8 : e.state === 'aim' ? 0.4 : 0, e.flash > 0 ? 0.8 : 0, e.flash > 0 ? 0.8 : 0);
        continue;
      }
      const T = e.T;
      let y = T.y;
      let sx = e.scale, sy = e.scale;
      const grow = e.spawnT > 0 ? 1 - e.spawnT / 0.35 : 1;
      if (e.type === 'slime') {
        const b = Math.abs(Math.sin(e.ph * 6));
        sy *= 0.85 + b * 0.25;
        sx *= 1.1 - b * 0.12;
        y += b * 0.25;
      } else if (T.fly) y += Math.sin(e.ph * 10) * 0.15;
      else if (e.type === 'ghost') y += Math.sin(e.ph * 3) * 0.2;
      else y += Math.abs(Math.sin(e.ph * 8)) * 0.08;
      // 색: 피격 흰색 / 둔화 파랑 / 엘리트 금색
      if (e.flash > 0) _c.setRGB(2.3, 2.3, 2.3);
      else if (e.slow > 0.5) _c.setRGB(0.6, 0.9, 1.8);
      else if (e.slow > 0) _c.setRGB(0.8, 0.95, 1.3);
      else if (e.elite) _c.setRGB(1.5, 1.2, 0.6);
      else _c.copy(WHITE);
      this.batches[e.type].add(e.x, y * e.scale, e.z, e.ry, sx * grow, _c, 0, 0, sy * grow, sx * grow);
    }
    for (const b of Object.values(this.batches)) b.end();
  }

  clear() {
    for (const e of this.list) if (e.boss) this.gfx.scene.remove(e.mesh);
    this.list.length = 0;
    this.hash.clear();
  }
}

// ── 스폰 디렉터: 시간에 따라 등장하는 적 구성 ──
export class Director {
  constructor() {
    this.acc = 0;
    this.eliteT = 45;
    this.events = new Set();
  }
  pool(t) {
    const p = [['slime', 10]];
    if (t > 30) p.push(['bat', 6 + t / 30]);
    if (t > 75) p.push(['skeleton', 6 + t / 40]);
    if (t > 130) p.push(['caster', 2 + t / 120]);
    if (t > 200) p.push(['bomber', 3 + t / 100]);
    if (t > 250) p.push(['golem', 2 + t / 120]);
    if (t > 320) p.push(['ghost', 5 + t / 80]);
    if (t > 240) p[0][1] = 4;
    return p;
  }
  update(dt, g) {
    const t = g.time;
    const alive = g.enemyMgr.list.length;
    const bossAlive = g.enemyMgr.list.some((e) => e.boss);
    const cap = Math.min(260, 40 + t * 0.55);
    let rate = 1.1 + t / 28 + Math.pow(t / 120, 2);
    if (bossAlive) rate *= 0.45;
    this.acc += rate * dt;
    while (this.acc >= 1) {
      this.acc -= 1;
      if (alive >= cap) continue;
      const pool = this.pool(t);
      let sum = 0;
      for (const [, w] of pool) sum += w;
      let r = Math.random() * sum, type = pool[0][0];
      for (const [k, w] of pool) {
        r -= w;
        if (r <= 0) {
          type = k;
          break;
        }
      }
      this.spawnAround(g, type);
    }
    // 엘리트
    this.eliteT -= dt;
    if (this.eliteT <= 0) {
      this.eliteT = Math.max(25, 50 - t / 20);
      const pool = this.pool(t);
      this.spawnAround(g, choose(pool)[0], { elite: true });
    }
    // 이벤트: 박쥐 포위, 보스
    const ev = (key, at, fn) => {
      if (t >= at && !this.events.has(key)) {
        this.events.add(key);
        fn();
      }
    };
    ev('ring1', 120, () => this.ring(g, 'bat', 28));
    ev('ring2', 300, () => this.ring(g, 'skeleton', 32));
    ev('ring3', 480, () => this.ring(g, 'ghost', 36));
    ev('ring4', 540, () => this.ring(g, 'bat', 44));
    for (const [k, B] of Object.entries(BOSSES)) ev('boss_' + k, B.at, () => g.bossArrive(k));
    // 시간 경고
    for (const [k, B] of Object.entries(BOSSES)) ev('warn_' + k, B.at - 5, () => g.ui.banner(`${B.name} 출현 임박!`, 'warn'));
  }
  spawnAround(g, type, opts) {
    const p = g.player;
    const H = g.world.half - 2;
    for (let tries = 0; tries < 6; tries++) {
      const a = rand(0, TAU), r = rand(17, 22);
      const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
      if (Math.abs(x) > H || Math.abs(z) > H) continue;
      return g.enemyMgr.spawn(type, x, z, g, opts);
    }
    // 가장자리에서 실패하면 반대편
    const a = Math.atan2(-p.x, -p.z) + rand(-0.8, 0.8);
    return g.enemyMgr.spawn(type, clamp(p.x + Math.sin(a) * 18, -H, H), clamp(p.z + Math.cos(a) * 18, -H, H), g, opts);
  }
  ring(g, type, n) {
    const p = g.player;
    g.ui.banner('적에게 포위당했다!', 'warn');
    sfx.warn();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const H = g.world.half - 1;
      g.enemyMgr.spawn(type, clamp(p.x + Math.sin(a) * 14, -H, H), clamp(p.z + Math.cos(a) * 14, -H, H), g);
    }
  }
}
