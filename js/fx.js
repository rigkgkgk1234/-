// 이펙트: 파티클 · 고리 · 장판 · 번개 · 폭발 · 데미지 숫자
import * as THREE from '../lib/three-bundle.js';
import { Batch } from './batch.js';
import { radialTexture } from './models.js';
import { rand, TAU } from './util.js';

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 0, 1);
const _sc = new THREE.Vector3();

export class FX {
  constructor(gfx) {
    this.gfx = gfx;
    const scene = gfx.scene;
    // 파티클
    this.parts = [];
    this.pBatch = new Batch(scene, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), 1200);
    // 빔 (번개)
    this.beams = [];
    const bg = new THREE.BoxGeometry(1, 1, 1);
    bg.translate(0, 0, 0.5);
    this.bBatch = new Batch(scene, bg, new THREE.MeshBasicMaterial({ toneMapped: false }), 300);
    // 고리 / 장판 / 폭발 풀
    this.ringTex = radialTexture(0, 0, true, 0.03); // 가장자리만 밝은 고리 (안쪽이 화면을 덮지 않게)
    this.discTex = radialTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');
    this.meshes = [];
    this.sphereGeo = new THREE.IcosahedronGeometry(1, 2);
    this.circleGeo = new THREE.CircleGeometry(1, 40);
    this.pools = [];
    // 데미지 숫자 DOM 풀
    this.layer = document.getElementById('dmgLayer');
    this.nums = [];
    this.numOn = true;
    for (let i = 0; i < 48; i++) {
      const el = document.createElement('div');
      el.className = 'dmg';
      this.layer.appendChild(el);
      this.nums.push({ el, life: 0, x: 0, y: 0, z: 0 });
    }
    this.numIdx = 0;
    this._p = { x: 0, y: 0, vis: true };
  }

  burst(x, y, z, col, n = 8, spd = 4, life = 0.5, size = 0.15, grav = 10) {
    for (let i = 0; i < n; i++) {
      if (this.parts.length > 1100) this.parts.shift();
      const a = rand(0, TAU), up = rand(0.2, 1);
      const sp = spd * rand(0.4, 1);
      this.parts.push({ x, y, z, vx: Math.sin(a) * sp, vy: up * sp, vz: Math.cos(a) * sp, life: life * rand(0.6, 1), max: life, s: size * rand(0.6, 1.2), col: col.clone ? col.clone() : col, grav, rot: rand(0, 3) });
    }
  }
  trail(x, y, z, col, size = 0.12, life = 0.25) {
    if (this.parts.length > 1100) return;
    this.parts.push({ x, y, z, vx: 0, vy: 0.5, vz: 0, life, max: life, s: size, col, grav: 0, rot: rand(0, 3) });
  }

  // 지그재그 번개
  bolt(ax, ay, az, bx, by, bz, col, life = 0.15, w = 0.1) {
    const seg = 5;
    let px = ax, py = ay, pz = az;
    for (let i = 1; i <= seg; i++) {
      const t = i / seg;
      let nx = ax + (bx - ax) * t, ny = ay + (by - ay) * t, nz = az + (bz - az) * t;
      if (i < seg) {
        nx += rand(-0.5, 0.5);
        ny += rand(-0.3, 0.3);
        nz += rand(-0.5, 0.5);
      }
      this.beams.push({ ax: px, ay: py, az: pz, bx: nx, by: ny, bz: nz, w, col, life, max: life });
      px = nx;
      py = ny;
      pz = nz;
    }
  }

  mesh(kind) {
    let m = this.meshes.find((o) => !o.alive && o.kind === kind);
    if (!m) {
      let mesh;
      if (kind === 'sphere') mesh = new THREE.Mesh(this.sphereGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      else {
        mesh = new THREE.Mesh(this.circleGeo, new THREE.MeshBasicMaterial({ map: kind === 'ring' ? this.ringTex : this.discTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        mesh.rotation.x = -Math.PI / 2;
      }
      this.gfx.scene.add(mesh);
      m = { kind, mesh, alive: false };
      this.meshes.push(m);
    }
    m.alive = true;
    m.mesh.visible = true;
    return m;
  }

  ring(x, z, r0, r1, life, col, y = 0.2) {
    const m = this.mesh('ring');
    Object.assign(m, { x, z, y, r0, r1, life, max: life, type: 'ring' });
    m.mesh.material.color.copy(col);
    return m;
  }
  // 경고 원 / 장판
  disc(x, z, r, col, life, op = 0.5, grow = false) {
    const m = this.mesh('disc');
    Object.assign(m, { x, z, y: 0.05, r0: grow ? 0.2 * r : r, r1: r, life, max: life, type: 'disc', op });
    m.mesh.material.color.copy(col);
    return m;
  }
  boom(x, y, z, r, col, life = 0.35) {
    const m = this.mesh('sphere');
    Object.assign(m, { x, y, z, r0: r * 0.3, r1: r, life, max: life, type: 'boom' });
    m.mesh.material.color.copy(col);
    return m;
  }
  // 지속 장판 (독/불): tick 콜백
  pool(x, z, r, col, dur, tick) {
    const d = this.disc(x, z, r, col, dur, 0.55, false);
    d.pool = true;
    this.pools.push({ x, z, r, t: 0, life: dur, tick, d });
  }

  num(x, y, z, v, crit = false, col = null) {
    if (!this.numOn) return;
    const n = this.nums[this.numIdx];
    this.numIdx = (this.numIdx + 1) % this.nums.length;
    n.x = x + rand(-0.3, 0.3);
    n.y = y;
    n.z = z + rand(-0.2, 0.2);
    n.life = 0.75;
    n.el.textContent = Math.round(v);
    n.el.className = 'dmg' + (crit ? ' crit' : '') + (col ? ' ' + col : '');
    n.el.style.display = 'block';
  }

  update(dt) {
    // 파티클
    const b = this.pBatch;
    b.begin();
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.parts.splice(i, 1);
        continue;
      }
      p.vy -= p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy *= -0.3;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      p.rot += dt * 5;
      const k = p.life / p.max;
      b.add(p.x, p.y, p.z, p.rot, p.s * (0.4 + 0.6 * k), _c.copy(p.col).multiplyScalar(0.3 + 0.6 * k), p.rot * 0.7);
    }
    b.end();
    // 빔
    const bb = this.bBatch;
    bb.begin();
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const s = this.beams[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.beams.splice(i, 1);
        continue;
      }
      _v.set(s.bx - s.ax, s.by - s.ay, s.bz - s.az);
      const len = _v.length();
      _q.setFromUnitVectors(_up, _v.normalize());
      const w = s.w * (s.life / s.max + 0.3);
      _m.compose(_s.set(s.ax, s.ay, s.az), _q, _sc.set(w, w, len));
      bb.addMatrix(_m, s.col);
    }
    bb.end();
    // 메쉬 이펙트
    for (const m of this.meshes) {
      if (!m.alive) continue;
      m.life -= dt;
      if (m.life <= 0) {
        m.alive = false;
        m.mesh.visible = false;
        continue;
      }
      const t = 1 - m.life / m.max;
      const mat = m.mesh.material;
      if (m.type === 'ring') {
        const r = m.r0 + (m.r1 - m.r0) * (1 - Math.pow(1 - t, 2));
        m.mesh.position.set(m.x, m.y, m.z);
        m.mesh.scale.setScalar(r);
        mat.opacity = 1 - t;
      } else if (m.type === 'disc') {
        const r = m.r0 + (m.r1 - m.r0) * Math.min(1, t * 1.5);
        m.mesh.position.set(m.x, m.y, m.z);
        m.mesh.scale.setScalar(r);
        mat.opacity = m.pool ? m.op * Math.min(1, m.life * 2) * (0.85 + Math.sin(t * 40) * 0.15) : m.op * (0.5 + 0.5 * Math.sin(t * 30));
      } else {
        // 폭발 돔: 납작하게, 빠르게 옅어지도록 (화면을 하얗게 덮지 않게)
        const r = m.r0 + (m.r1 - m.r0) * (1 - Math.pow(1 - t, 3));
        m.mesh.position.set(m.x, 0, m.z);
        m.mesh.scale.set(r, r * 0.55, r);
        mat.opacity = (1 - t) * (1 - t) * 0.45;
      }
    }
    // 지속 장판
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i];
      p.life -= dt;
      p.t -= dt;
      if (p.t <= 0) {
        p.t = 0.35;
        p.tick(p.x, p.z, p.r);
        if (Math.random() < 0.6) this.burst(p.x + rand(-p.r, p.r) * 0.7, 0.1, p.z + rand(-p.r, p.r) * 0.7, p.d.mesh.material.color, 1, 1, 0.8, 0.14, -1.5);
      }
      if (p.life <= 0) this.pools.splice(i, 1);
    }
  }

  // 데미지 숫자 위치 갱신 (렌더 직전)
  updateNums(dt) {
    for (const n of this.nums) {
      if (n.life <= 0) continue;
      n.life -= dt;
      if (n.life <= 0) {
        n.el.style.display = 'none';
        continue;
      }
      n.y += dt * 1.6;
      this.gfx.project(n.x, n.y, n.z, this._p);
      const a = Math.min(1, n.life * 3);
      n.el.style.transform = `translate(${this._p.x | 0}px,${this._p.y | 0}px) translate(-50%,-50%) scale(${0.8 + a * 0.3})`;
      n.el.style.opacity = a;
    }
  }

  clear() {
    this.parts.length = 0;
    this.beams.length = 0;
    this.pools.length = 0;
    for (const m of this.meshes) {
      m.alive = false;
      m.mesh.visible = false;
    }
    for (const n of this.nums) {
      n.life = 0;
      n.el.style.display = 'none';
    }
  }
}
