// 플레이어: 이동 · 대시 · 체력 · 애니메이션
import * as THREE from '../lib/three-bundle.js';
import { buildHero } from './models.js';
import { clamp, angleLerp } from './util.js';
import { sfx } from './audio.js';

export class Player {
  constructor(gfx) {
    this.gfx = gfx;
    this.model = null;
    this.x = 0;
    this.z = 0;
  }
  setCharacter(id) {
    if (this.model) this.gfx.scene.remove(this.model.group);
    this.model = buildHero(id);
    this.gfx.scene.add(this.model.group);
    // 보호막 구체
    const sh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#60c0ff').multiplyScalar(1.5), transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    sh.scale.setScalar(1.1);
    sh.position.y = 0.9;
    sh.visible = false;
    this.model.group.add(sh);
    this.shieldMesh = sh;
  }
  reset(stats) {
    this.x = 0;
    this.z = 0;
    this.vx = 0;
    this.vz = 0;
    this.fx = 0;
    this.fz = 1;
    this.ry = 0;
    this.hp = stats.maxHp;
    this.inv = 0;
    this.dashT = 0;
    this.dashCd = 0;
    this.walk = 0;
    this.alive = true;
    this.shield = stats.aegis;
    this.shieldT = 0;
    this.hurtFlash = 0;
    this.dashHit = new Set();
  }
  heal(v) {
    this.hp = Math.min(this.game.stats.maxHp, this.hp + v);
  }
  tryDash(g) {
    if (this.dashCd > 0 || this.dashT > 0) return;
    this.dashT = 0.2;
    this.dashCd = g.stats.dashCd;
    this.inv = Math.max(this.inv, 0.3);
    this.dashHit.clear();
    sfx.dash();
  }

  update(dt, g, input) {
    const s = g.stats;
    this.inv = Math.max(0, this.inv - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    if (s.regen) this.heal(s.regen * dt);
    if (s.aegis && !this.shield) {
      this.shieldT += dt;
      if (this.shieldT >= 10) {
        this.shield = true;
        this.shieldT = 0;
      }
    }
    let mx = input.x, mz = input.z;
    const m = Math.hypot(mx, mz);
    if (m > 1) {
      mx /= m;
      mz /= m;
    }
    let sp = s.speed;
    let tvx = mx * sp, tvz = mz * sp;
    if (this.dashT > 0) {
      this.dashT -= dt;
      const l = Math.hypot(this.fx, this.fz) || 1;
      tvx = (this.fx / l) * 26;
      tvz = (this.fz / l) * 26;
      this.vx = tvx;
      this.vz = tvz;
      g.fx.trail(this.x, 0.9, this.z, this.model.dashCol || (this.model.dashCol = new THREE.Color(this.model.color).multiplyScalar(2)), 0.35, 0.3);
      if (s.dashDmg) {
        for (const e of g.enemyMgr.query(this.x, this.z, 2, [])) {
          if (this.dashHit.has(e) || (e.x - this.x) ** 2 + (e.z - this.z) ** 2 > (e.r + 1) ** 2) continue;
          this.dashHit.add(e);
          g.hit(e, 60 + g.time / 6, null, { kx: this.fx, kz: this.fz, knock: 10 });
        }
      }
    } else {
      const k = 1 - Math.exp(-14 * dt);
      this.vx += (tvx - this.vx) * k;
      this.vz += (tvz - this.vz) * k;
    }
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    g.world.resolve(this, 0.45);
    if (m > 0.1) {
      this.fx = mx;
      this.fz = mz;
    }
    // 애니메이션
    const M = this.model;
    const speed = Math.hypot(this.vx, this.vz);
    this.walk += speed * dt * 2.2;
    const targetRy = Math.atan2(this.fx, this.fz);
    this.ry = angleLerp(this.ry, targetRy, 1 - Math.exp(-14 * dt));
    M.group.position.set(this.x, 0, this.z);
    M.root.rotation.y = this.ry;
    const sw = Math.sin(this.walk) * clamp(speed / 5, 0, 1);
    M.legL.rotation.x = sw * 0.8;
    M.legR.rotation.x = -sw * 0.8;
    M.armL.rotation.x = -sw * 0.6;
    M.armR.rotation.x = sw * 0.6 - 0.2;
    M.root.position.y = Math.abs(Math.sin(this.walk)) * 0.08 * clamp(speed / 5, 0, 1);
    M.root.rotation.x = this.dashT > 0 ? 0.35 : clamp(speed / 30, 0, 0.12);
    // 무적 깜빡임
    M.root.visible = !(this.inv > 0 && this.dashT <= 0 && Math.floor(this.inv * 20) % 2 === 0);
    this.shieldMesh.visible = this.shield;
    if (this.shield) this.shieldMesh.rotation.y += dt;
    // 랜턴 빛
    this.gfx.lantern.position.set(this.x, 4.2, this.z + 0.8);
  }
}
