// 경험치 보석 · 골드 · 회복 · 자석 · 보물상자
import * as THREE from '../lib/three-bundle.js';
import { Batch } from './batch.js';
import { MISC_GEO, vcMat } from './models.js';
import { rand, TAU, dist2 } from './util.js';
import { sfx } from './audio.js';

const GEM_COL = [new THREE.Color('#5aa8ff').multiplyScalar(1.8), new THREE.Color('#5aff8a').multiplyScalar(1.8), new THREE.Color('#ff5a7a').multiplyScalar(2), new THREE.Color('#ffd040').multiplyScalar(2.2)];
const gemTier = (v) => (v >= 50 ? 3 : v >= 15 ? 2 : v >= 4 ? 1 : 0);

export class Pickups {
  constructor(gfx) {
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.gemB = new Batch(gfx.scene, MISC_GEO.gem(), glow, 600);
    this.coinB = new Batch(gfx.scene, MISC_GEO.coin(), vcMat({ metalness: 0.6, roughness: 0.3, emissive: '#3a2a00' }), 150);
    this.items = {
      heart: new Batch(gfx.scene, MISC_GEO.heart(), vcMat({ emissive: '#400010' }), 20),
      magnet: new Batch(gfx.scene, MISC_GEO.magnet(), vcMat({ emissive: '#300000' }), 10),
      chest: new Batch(gfx.scene, MISC_GEO.chest(), vcMat({ metalness: 0.3, emissive: '#2a1a00' }), 10, { shadow: true }),
    };
    this.list = [];
  }
  clear() {
    this.list.length = 0;
  }
  drop(kind, x, z, value = 1) {
    // 보석이 너무 많으면 멀리 있는 것끼리 합침
    if (kind === 'gem' && this.list.length > 520) {
      const far = this.list.find((p) => p.kind === 'gem' && !p.pull);
      if (far) {
        far.value += value;
        return;
      }
    }
    const a = rand(0, TAU);
    this.list.push({ kind, x, z, value, vx: Math.sin(a) * 2.5, vz: Math.cos(a) * 2.5, pull: false, t: 0, ph: rand(0, TAU) });
  }
  magnetAll() {
    for (const p of this.list) if (p.kind === 'gem' || p.kind === 'coin') p.pull = true;
  }

  update(dt, g) {
    const pl = g.player;
    const mag = g.stats.magnet;
    const L = this.list;
    this.gemB.begin();
    this.coinB.begin();
    for (const b of Object.values(this.items)) b.begin();
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.t += dt;
      p.ph += dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.vx *= 1 - Math.min(1, 6 * dt);
      p.vz *= 1 - Math.min(1, 6 * dt);
      const d2 = dist2(p.x, p.z, pl.x, pl.z);
      const reach = p.kind === 'chest' ? 1.2 : mag;
      if (!p.pull && p.t > 0.3 && d2 < reach * reach) p.pull = true;
      if (p.pull && p.kind !== 'chest') {
        const d = Math.sqrt(d2) || 0.01;
        const sp = 9 + p.t * 4;
        p.x += ((pl.x - p.x) / d) * sp * dt;
        p.z += ((pl.z - p.z) / d) * sp * dt;
      }
      if (d2 < 0.55 * 0.55 || (p.kind === 'chest' && d2 < 1.3)) {
        this.collect(p, g);
        L[i] = L[L.length - 1];
        L.pop();
        continue;
      }
      const bob = Math.sin(p.ph * 4) * 0.12;
      if (p.kind === 'gem') this.gemB.add(p.x, 0.45 + bob, p.z, p.ph * 2, 0.8 + gemTier(p.value) * 0.25, GEM_COL[gemTier(p.value)]);
      else if (p.kind === 'coin') this.coinB.add(p.x, 0.45 + bob, p.z, p.ph * 3, 1.1);
      else if (p.kind === 'chest') this.items.chest.add(p.x, 0, p.z, p.ph * 0.6, 1.2, null);
      else this.items[p.kind].add(p.x, 0.6 + bob, p.z, p.ph * 2, 1.3);
    }
    this.gemB.end();
    this.coinB.end();
    for (const b of Object.values(this.items)) b.end();
  }

  collect(p, g) {
    if (p.kind === 'gem') {
      g.addXp(p.value);
      sfx.gem();
    } else if (p.kind === 'coin') {
      g.addGold(p.value);
      sfx.coin();
    } else if (p.kind === 'heart') {
      g.player.heal(30);
      sfx.heal();
      g.fx.burst(g.player.x, 1, g.player.z, new THREE.Color('#ff5a7a').multiplyScalar(2), 14, 4, 0.6, 0.15, 3);
    } else if (p.kind === 'magnet') {
      this.magnetAll();
      sfx.levelup();
    } else if (p.kind === 'chest') {
      g.openChest();
    }
  }
}
