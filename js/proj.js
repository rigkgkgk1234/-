// 투사체 (플레이어 / 적) — 종류별 인스턴스 렌더
import * as THREE from '../lib/three-bundle.js';
import { Batch } from './batch.js';
import { MISC_GEO, vcMat } from './models.js';
import { dist2 } from './util.js';

const tmp = [];
const _c = new THREE.Color();

export class Projectiles {
  constructor(gfx) {
    const scene = gfx.scene;
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const lit = vcMat();
    this.batches = {
      bolt: new Batch(scene, MISC_GEO.bolt(), glow, 400),
      blade: new Batch(scene, MISC_GEO.blade(), glow, 40),
      axe: new Batch(scene, MISC_GEO.axe(), lit, 60, { shadow: true }),
      orb: new Batch(scene, MISC_GEO.orb(), glow, 300),
      flask: new Batch(scene, MISC_GEO.flask(), lit, 30),
      meteor: new Batch(scene, MISC_GEO.meteor(), vcMat({ emissive: '#ff4a10', emissiveIntensity: 0.9 }), 30),
      bone: new Batch(scene, MISC_GEO.bone(), lit, 120),
      spirit: new Batch(scene, MISC_GEO.spirit(), glow, 12),
    };
    this.list = [];
  }
  spawn(p) {
    p.hits = p.rehit ? new Map() : new Set();
    p.rot = 0;
    p.y = p.y ?? 1;
    p.vy = p.vy || 0;
    this.list.push(p);
    return p;
  }
  begin() {
    for (const b of Object.values(this.batches)) b.begin();
  }
  end() {
    for (const b of Object.values(this.batches)) b.end();
  }
  draw(kind, x, y, z, ry, s, col, rx = 0, rz = 0) {
    this.batches[kind].add(x, y, z, ry, s, col, rx, rz);
  }
  clear() {
    this.list.length = 0;
  }

  update(dt, g) {
    const L = this.list;
    const half = g.world.half + 4;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      if (p.delay > 0) {
        p.delay -= dt;
        p.life -= dt;
        continue;
      }
      p.life -= dt;
      let dead = false;
      if (p.grav) p.vy -= p.grav * dt;
      if (p.homing) {
        const e = g.enemyMgr.nearest(p.x, p.z, 8);
        if (e) {
          const sp = Math.hypot(p.vx, p.vz);
          const dx = e.x - p.x, dz = e.z - p.z, l = Math.hypot(dx, dz) || 1;
          const k = Math.min(1, p.homing * dt);
          p.vx += ((dx / l) * sp - p.vx) * k;
          p.vz += ((dz / l) * sp - p.vz) * k;
          const n = Math.hypot(p.vx, p.vz) || 1;
          p.vx = (p.vx / n) * sp;
          p.vz = (p.vz / n) * sp;
        }
      }
      if (p.upd && p.upd(p, dt, g) === false) dead = true;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.floorY !== undefined && p.y < p.floorY) {
        p.y = p.floorY;
        p.vy = 0;
      }
      p.rot += (p.spin || 0) * dt;
      if (p.trail && Math.random() < 0.7) g.fx.trail(p.x, p.y, p.z, p.trail, 0.12 * (p.s || 1));
      if (!p.noHit && !dead) {
        if (p.enemy) {
          const pl = g.player;
          if (dist2(p.x, p.z, pl.x, pl.z) < (p.r + 0.45) ** 2) {
            g.hurtPlayer(p.dmg, p.x, p.z);
            dead = true;
          }
        } else {
          const list = g.enemyMgr.query(p.x, p.z, p.r + 2, tmp);
          for (const e of list) {
            if (e.hp <= 0) continue;
            if (dist2(p.x, p.z, e.x, e.z) > (p.r + e.r) ** 2) continue;
            if (p.rehit) {
              const t = p.hits.get(e);
              if (t !== undefined && g.time - t < p.rehit) continue;
              p.hits.set(e, g.time);
            } else {
              if (p.hits.has(e)) continue;
              p.hits.add(e);
            }
            const l = Math.hypot(p.vx, p.vz) || 1;
            g.hit(e, p.dmg, p.src, { kx: p.vx / l, kz: p.vz / l, knock: 3 });
            if (p.onHit) p.onHit(p, e, g);
            if (--p.pierce < 0) {
              dead = true;
              g.fx.burst(p.x, p.y, p.z, p.col || _c.set(1, 1, 1), 5, 3, 0.25, 0.1);
              break;
            }
          }
        }
      }
      if (p.life <= 0 || dead || Math.abs(p.x) > half || Math.abs(p.z) > half) {
        if (p.onEnd) p.onEnd(p, g);
        L[i] = L[L.length - 1];
        L.pop();
        continue;
      }
      // 그리기
      const ry = p.kind === 'axe' || p.kind === 'meteor' ? p.rot : Math.atan2(p.vx, p.vz);
      const rx = p.kind === 'meteor' || p.kind === 'flask' ? p.rot * 0.7 : p.kind === 'bone' ? p.rot : 0;
      this.batches[p.kind].add(p.x, p.y, p.z, ry, p.s || 1, p.col || null, rx);
    }
  }
}
