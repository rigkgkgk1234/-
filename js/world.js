// 아레나: 바닥 · 벽 · 소품 · 장애물 충돌
import * as THREE from '../lib/three-bundle.js';
import { PROP_GEO, vcMat, groundTexture, radialTexture } from './models.js';
import { rand, TAU, clamp } from './util.js';

const _o = new THREE.Object3D();

export class World {
  constructor(gfx) {
    this.gfx = gfx;
    this.half = 55;
    this.obstacles = [];
    this.grid = new Map();
    this.cell = 6;
    const scene = gfx.scene;
    const H = this.half;

    // 바닥
    const tex = groundTexture();
    tex.repeat.set((H * 2 + 40) / 6, (H * 2 + 40) / 6);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(H * 2 + 40, H * 2 + 40), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // 중앙 룬 문양
    const rune = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.6, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color('#7a50ff').multiplyScalar(1.2), transparent: true, opacity: 0.55, toneMapped: false, depthWrite: false }));
    rune.rotation.x = -Math.PI / 2;
    rune.position.y = 0.02;
    scene.add(rune);
    const rune2 = new THREE.Mesh(new THREE.CircleGeometry(3.2, 48), new THREE.MeshBasicMaterial({ map: radialTexture('rgba(120,80,255,0.35)', 'rgba(120,80,255,0)'), transparent: true, depthWrite: false, toneMapped: false }));
    rune2.rotation.x = -Math.PI / 2;
    rune2.position.y = 0.03;
    scene.add(rune2);
    this.rune = rune;

    // 벽
    const mat = vcMat();
    const wallGeo = PROP_GEO.wall();
    const segs = Math.ceil((H * 2) / 4) + 1;
    const walls = new THREE.InstancedMesh(wallGeo, mat, segs * 4);
    let k = 0;
    for (let side = 0; side < 4; side++)
      for (let i = 0; i < segs; i++) {
        const t = -H + i * 4;
        const [x, z, ry] = side === 0 ? [t, -H - 1, 0] : side === 1 ? [t, H + 1, 0] : side === 2 ? [-H - 1, t, Math.PI / 2] : [H + 1, t, Math.PI / 2];
        _o.position.set(x, 0, z);
        _o.rotation.set(0, ry, 0);
        _o.scale.set(1, 0.8 + Math.random() * 0.5, 1);
        _o.updateMatrix();
        walls.setMatrixAt(k++, _o.matrix);
      }
    walls.receiveShadow = true;
    scene.add(walls);

    // 소품
    const kinds = [
      ['pillar', 14, 0.75, true],
      ['brokenPillar', 12, 0.75, true],
      ['rock', 22, 0.95, true],
      ['crystal', 14, 0.55, true],
      ['brazier', 12, 0.45, true],
      ['grave', 16, 0.45, true],
      ['deadTree', 12, 0.3, true],
      ['bones', 40, 0, false],
      ['mushroom', 40, 0, false],
    ];
    for (const [name, n, r, solid] of kinds) {
      const im = new THREE.InstancedMesh(PROP_GEO[name](), name === 'crystal' || name === 'mushroom' ? vcMat({ emissive: '#000' }) : mat, n);
      im.castShadow = solid;
      im.receiveShadow = true;
      let placed = 0;
      for (let tries = 0; tries < n * 20 && placed < n; tries++) {
        const x = rand(-H + 3, H - 3), z = rand(-H + 3, H - 3);
        if (x * x + z * z < 10 * 10) continue;
        if (solid && this.blocked(x, z, r + 2.2)) continue;
        _o.position.set(x, 0, z);
        _o.rotation.set(0, rand(0, TAU), 0);
        const s = name === 'rock' ? rand(0.8, 1.5) : rand(0.85, 1.15);
        _o.scale.setScalar(s);
        _o.updateMatrix();
        im.setMatrixAt(placed++, _o.matrix);
        if (solid) this.addObstacle(x, z, r * s);
      }
      im.count = placed;
      scene.add(im);
    }
    // 화로 위 불씨용 좌표는 따로 저장할 필요 없음 (블룸으로 빛남)
  }

  addObstacle(x, z, r) {
    const o = { x, z, r };
    this.obstacles.push(o);
    const c = this.cell;
    for (let cx = Math.floor((x - r) / c); cx <= Math.floor((x + r) / c); cx++)
      for (let cz = Math.floor((z - r) / c); cz <= Math.floor((z + r) / c); cz++) {
        const k = cx * 1000 + cz;
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(o);
      }
  }
  near(x, z) {
    return this.grid.get(Math.floor(x / this.cell) * 1000 + Math.floor(z / this.cell));
  }
  blocked(x, z, r) {
    for (const o of this.obstacles) if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r) ** 2) return true;
    return false;
  }
  // 원 충돌 밀어내기 + 경계
  resolve(e, r) {
    const list = this.near(e.x, e.z);
    if (list)
      for (const o of list) {
        const dx = e.x - o.x, dz = e.z - o.z;
        const d2 = dx * dx + dz * dz, rr = o.r + r;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 0.001;
          e.x = o.x + (dx / d) * rr;
          e.z = o.z + (dz / d) * rr;
        }
      }
    const H = this.half - r;
    e.x = clamp(e.x, -H, H);
    e.z = clamp(e.z, -H, H);
  }
}
