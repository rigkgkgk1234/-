// 로우폴리 모델 생성 (모든 3D 모델을 코드로 만듭니다)
import * as THREE from '../lib/three-bundle.js';
import { mergeGeometries } from '../lib/three-bundle.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();

// 기본 도형 + 색 + 변환 → 비인덱스 지오메트리
function P(geo, color, t = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  _e.set(t.rx || 0, t.ry || 0, t.rz || 0);
  _q.setFromEuler(_e);
  _m.compose(new THREE.Vector3(t.x || 0, t.y || 0, t.z || 0), _q, new THREE.Vector3(t.sx ?? t.s ?? 1, t.sy ?? t.s ?? 1, t.sz ?? t.s ?? 1));
  g.applyMatrix4(_m);
  _c.set(color);
  if (t.bright) _c.multiplyScalar(t.bright);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = _c.r;
    col[i * 3 + 1] = _c.g;
    col[i * 3 + 2] = _c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const merge = (parts) => {
  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
};

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const sph = (r, ws = 8, hs = 6) => new THREE.SphereGeometry(r, ws, hs);
const cyl = (rt, rb, h, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s);
const cone = (r, h, s = 8) => new THREE.ConeGeometry(r, h, s);
const ico = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
const oct = (r) => new THREE.OctahedronGeometry(r, 0);
const dod = (r) => new THREE.DodecahedronGeometry(r, 0);
const tor = (r, t, rs = 6, ts = 16) => new THREE.TorusGeometry(r, t, rs, ts);

export const vcMat = (opts = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75, metalness: 0.05, ...opts });
export const glowMat = (color, opts = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...opts });

// 공통 눈
function eyes(y, z, sep, r, white = '#ffffff', pupil = '#1a1020', glow = 0) {
  if (glow)
    return [P(sph(r, 6, 4), white, { x: -sep, y, z, bright: glow }), P(sph(r, 6, 4), white, { x: sep, y, z, bright: glow })];
  return [
    P(sph(r, 6, 4), white, { x: -sep, y, z }),
    P(sph(r, 6, 4), white, { x: sep, y, z }),
    P(sph(r * 0.55, 6, 4), pupil, { x: -sep, y, z: z + r * 0.6 }),
    P(sph(r * 0.55, 6, 4), pupil, { x: sep, y, z: z + r * 0.6 }),
  ];
}

// ───────────── 적 ─────────────
export const ENEMY_GEO = {
  slime: () =>
    merge([
      P(sph(0.55, 10, 7), '#58d06a', { y: 0.42, sy: 0.78 }),
      P(sph(0.36, 8, 6), '#8ef09a', { y: 0.58, z: 0.05, sy: 0.6 }),
      ...eyes(0.55, 0.42, 0.17, 0.1),
    ]),
  bat: () =>
    merge([
      P(sph(0.3, 8, 6), '#5a3a7a', { y: 0 }),
      P(box(0.75, 0.05, 0.36), '#3a2050', { x: -0.45, y: 0.05, rz: 0.35 }),
      P(box(0.75, 0.05, 0.36), '#3a2050', { x: 0.45, y: 0.05, rz: -0.35 }),
      P(cone(0.08, 0.2, 4), '#5a3a7a', { x: -0.14, y: 0.3 }),
      P(cone(0.08, 0.2, 4), '#5a3a7a', { x: 0.14, y: 0.3 }),
      ...eyes(0.06, 0.24, 0.1, 0.06, '#ff4040', '', 2.2),
    ]),
  skeleton: () =>
    merge([
      P(box(0.46, 0.5, 0.28), '#e8e2d0', { y: 0.85 }),
      P(box(0.5, 0.06, 0.3), '#c8c0aa', { y: 0.72 }),
      P(sph(0.26, 8, 6), '#f4f0e2', { y: 1.33 }),
      P(box(0.3, 0.1, 0.16), '#f4f0e2', { y: 1.17, z: 0.08 }),
      ...eyes(1.36, 0.2, 0.09, 0.07, '#ff7030', '', 2),
      P(cyl(0.06, 0.06, 0.6), '#e8e2d0', { x: -0.13, y: 0.3 }),
      P(cyl(0.06, 0.06, 0.6), '#e8e2d0', { x: 0.13, y: 0.3 }),
      P(cyl(0.05, 0.05, 0.55), '#e8e2d0', { x: -0.32, y: 0.85, rz: 0.2 }),
      P(cyl(0.05, 0.05, 0.55), '#e8e2d0', { x: 0.32, y: 0.85, rz: -0.2 }),
      P(box(0.08, 0.7, 0.04), '#8a7a6a', { x: 0.4, y: 0.85, z: 0.25, rx: 0.6 }),
    ]),
  golem: () =>
    merge([
      P(box(1.2, 1.0, 0.9), '#7a7068', { y: 1.0 }),
      P(box(1.25, 0.25, 0.95), '#4f8a4a', { y: 1.55 }),
      P(box(0.6, 0.5, 0.55), '#8a8078', { y: 1.75, z: 0.12 }),
      ...eyes(1.8, 0.4, 0.14, 0.08, '#ffa020', '', 3),
      P(box(0.4, 0.9, 0.4), '#6a6058', { x: -0.85, y: 0.9 }),
      P(box(0.4, 0.9, 0.4), '#6a6058', { x: 0.85, y: 0.9 }),
      P(box(0.42, 0.5, 0.45), '#5a5048', { x: -0.3, y: 0.25 }),
      P(box(0.42, 0.5, 0.45), '#5a5048', { x: 0.3, y: 0.25 }),
    ]),
  caster: () =>
    merge([
      P(cone(0.48, 1.3, 7), '#3a2458', { y: 0.65 }),
      P(sph(0.26, 8, 6), '#2a1840', { y: 1.38 }),
      P(cone(0.28, 0.4, 7), '#3a2458', { y: 1.65, rx: -0.3, z: -0.05 }),
      ...eyes(1.38, 0.2, 0.09, 0.055, '#70ff90', '', 3),
      P(cyl(0.035, 0.035, 1.3), '#6a4a30', { x: 0.42, y: 0.75 }),
      P(sph(0.13, 6, 4), '#70ff90', { x: 0.42, y: 1.45, bright: 2.5 }),
    ]),
  bomber: () =>
    merge([
      P(sph(0.45, 10, 7), '#2a2228', { y: 0.48 }),
      P(sph(0.46, 10, 7), '#c83a2a', { y: 0.48, sy: 0.35 }),
      P(cyl(0.05, 0.06, 0.3), '#8a7a5a', { y: 1.0 }),
      P(sph(0.09, 6, 4), '#ffd040', { y: 1.17, bright: 3 }),
      ...eyes(0.6, 0.38, 0.14, 0.08, '#ffe060', '', 2),
    ]),
  ghost: () =>
    merge([
      P(sph(0.42, 10, 7), '#d8e8ff', { y: 1.0 }),
      P(cone(0.42, 0.8, 10), '#b8d0ff', { y: 0.45, rx: Math.PI }),
      P(sph(0.07, 6, 4), '#101020', { x: -0.13, y: 1.05, z: 0.36 }),
      P(sph(0.07, 6, 4), '#101020', { x: 0.13, y: 1.05, z: 0.36 }),
      P(sph(0.08, 6, 4), '#101020', { y: 0.88, z: 0.38, sy: 1.3 }),
    ]),
};

// ───────────── 보스 ─────────────
export const BOSS_GEO = {
  slimeKing: () =>
    merge([
      P(sph(1.6, 14, 10), '#4ac85e', { y: 1.25, sy: 0.8 }),
      P(sph(1.05, 12, 8), '#86f096', { y: 1.65, z: 0.1, sy: 0.6 }),
      ...eyes(1.65, 1.3, 0.5, 0.26),
      P(cyl(0.75, 0.85, 0.35, 8), '#ffcc30', { y: 2.55 }),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => P(cone(0.14, 0.45, 4), '#ffd84a', { x: Math.cos((i / 8) * 6.28) * 0.75, z: Math.sin((i / 8) * 6.28) * 0.75, y: 2.9 })),
      P(sph(0.14, 6, 4), '#ff3060', { y: 2.6, z: 0.82, bright: 1.6 }),
    ]),
  boneKnight: () =>
    merge([
      P(box(1.2, 1.3, 0.7), '#4a4a5a', { y: 2.1 }),
      P(box(1.0, 0.9, 0.6), '#e8e2d0', { y: 1.8, z: 0.06 }),
      P(sph(0.5, 8, 6), '#f4f0e2', { y: 3.1 }),
      P(box(0.95, 0.55, 0.95), '#3a3a4a', { y: 3.3 }),
      P(cone(0.12, 0.7, 4), '#c83a2a', { y: 3.9 }),
      ...eyes(3.1, 0.45, 0.17, 0.1, '#40d0ff', '', 3),
      P(box(0.45, 1.3, 0.45), '#3a3a4a', { x: -0.35, y: 0.7 }),
      P(box(0.45, 1.3, 0.45), '#3a3a4a', { x: 0.35, y: 0.7 }),
      P(box(0.4, 1.1, 0.4), '#4a4a5a', { x: -0.85, y: 2.0 }),
      P(box(0.4, 1.1, 0.4), '#4a4a5a', { x: 0.85, y: 2.0 }),
      P(box(0.18, 2.6, 0.08), '#c8d0e0', { x: 1.0, y: 2.3, z: 0.6, rx: 0.3 }),
      P(box(0.6, 0.12, 0.12), '#806040', { x: 1.0, y: 1.1, z: 0.25, rx: 0.3 }),
      P(box(0.9, 1.2, 0.15), '#5a3030', { x: -1.05, y: 1.9, z: 0.3 }),
    ]),
  abyssLord: () =>
    merge([
      P(cone(1.3, 3.0, 9), '#1e1030', { y: 1.5 }),
      P(sph(0.75, 10, 8), '#2a1640', { y: 3.2 }),
      P(cone(0.18, 1.0, 5), '#d8c8a8', { x: -0.55, y: 3.9, rz: 0.5 }),
      P(cone(0.18, 1.0, 5), '#d8c8a8', { x: 0.55, y: 3.9, rz: -0.5 }),
      ...eyes(3.25, 0.65, 0.24, 0.12, '#ff40c0', '', 3),
      P(oct(0.45), '#c040ff', { y: 2.2, z: 0.9, bright: 3 }),
      P(box(2.8, 0.12, 0.5), '#2a1640', { y: 2.6, z: -0.2 }),
      P(box(0.6, 1.6, 0.12), '#3a1a50', { x: -1.5, y: 2.0, z: -0.2, rz: 0.2 }),
      P(box(0.6, 1.6, 0.12), '#3a1a50', { x: 1.5, y: 2.0, z: -0.2, rz: -0.2 }),
    ]),
};

// ───────────── 투사체 / 픽업 ─────────────
export const MISC_GEO = {
  bolt: () => merge([P(sph(0.2, 8, 6), '#ffffff'), P(cone(0.15, 0.5, 6), '#ffffff', { z: -0.3, rx: -Math.PI / 2 })]),
  blade: () => merge([P(cone(0.16, 1.1, 4), '#ffffff', { rx: Math.PI / 2, sy: 1, sx: 1, sz: 0.25 }), P(box(0.4, 0.08, 0.08), '#ffd060', { z: -0.5 })]),
  axe: () =>
    merge([
      P(box(0.08, 0.08, 1.0), '#7a5030'),
      P(box(0.08, 0.5, 0.36), '#d8dce8', { z: 0.38, y: 0.1 }),
      P(box(0.08, 0.5, 0.36), '#d8dce8', { z: -0.38, y: -0.1 }),
    ]),
  orb: () => merge([P(sph(0.26, 8, 6), '#ffffff')]),
  flask: () => merge([P(sph(0.22, 8, 6), '#7aff6a'), P(cyl(0.07, 0.07, 0.2), '#e0f0ff', { y: 0.25 }), P(cyl(0.09, 0.09, 0.06), '#8a5a30', { y: 0.37 })]),
  meteor: () => merge([P(ico(0.6, 1), '#a04a20'), P(ico(0.32, 0), '#ffd080', { x: 0.25, y: 0.3, z: 0.1 }), P(ico(0.28, 0), '#ffb060', { x: -0.3, y: 0.1, z: -0.2 })]),
  bone: () => merge([P(cyl(0.07, 0.07, 0.8, 5), '#f4f0e2', { rx: Math.PI / 2 }), P(sph(0.12, 5, 4), '#f4f0e2', { z: 0.4 }), P(sph(0.12, 5, 4), '#f4f0e2', { z: -0.4 })]),
  spirit: () => merge([P(oct(0.25), '#ffffff')]),
  gem: () => merge([P(oct(0.2), '#ffffff', { sy: 1.4 })]),
  coin: () => merge([P(cyl(0.22, 0.22, 0.06, 10), '#ffd040', { rx: Math.PI / 2 }), P(cyl(0.14, 0.14, 0.07, 10), '#ffe890', { rx: Math.PI / 2 })]),
  heart: () => merge([P(sph(0.2, 8, 6), '#ff4060', { x: -0.13, y: 0.1 }), P(sph(0.2, 8, 6), '#ff4060', { x: 0.13, y: 0.1 }), P(cone(0.3, 0.4, 8), '#ff4060', { y: -0.15, rx: Math.PI })]),
  magnet: () => merge([P(tor(0.25, 0.08, 6, 12), '#e04040', { sy: 1 }), P(box(0.14, 0.14, 0.14), '#e0e0f0', { x: -0.25, y: -0.12 }), P(box(0.14, 0.14, 0.14), '#e0e0f0', { x: 0.25, y: -0.12 })]),
  chest: () =>
    merge([
      P(box(0.9, 0.5, 0.6), '#8a5a30', { y: 0.25 }),
      P(box(0.92, 0.28, 0.62), '#a06a38', { y: 0.62 }),
      P(box(0.95, 0.08, 0.64), '#ffd040', { y: 0.5 }),
      P(box(0.15, 0.2, 0.05), '#ffd040', { y: 0.45, z: 0.32 }),
      P(box(0.08, 0.8, 0.64), '#ffd040', { x: -0.35, y: 0.4 }),
      P(box(0.08, 0.8, 0.64), '#ffd040', { x: 0.35, y: 0.4 }),
    ]),
};

// ───────────── 배경 소품 ─────────────
export const PROP_GEO = {
  pillar: () =>
    merge([
      P(box(1.3, 0.3, 1.3), '#5a5468', { y: 0.15 }),
      P(cyl(0.45, 0.5, 3.2, 8), '#787088', { y: 1.9 }),
      P(box(1.2, 0.3, 1.2), '#5a5468', { y: 3.6 }),
      P(box(0.5, 0.3, 0.4), '#6a6478', { x: 0.3, y: 3.9, rz: 0.3 }),
    ]),
  brokenPillar: () =>
    merge([
      P(box(1.3, 0.3, 1.3), '#5a5468', { y: 0.15 }),
      P(cyl(0.45, 0.5, 1.4, 8), '#787088', { y: 1.0 }),
      P(cyl(0.35, 0.45, 0.4, 6), '#787088', { y: 1.8, rz: 0.4, x: 0.1 }),
      P(cyl(0.4, 0.4, 1.2, 8), '#6a6478', { x: 1.1, y: 0.35, z: 0.4, rz: Math.PI / 2, ry: 0.6 }),
    ]),
  rock: () => merge([P(dod(0.9), '#5c5866', { y: 0.45, sy: 0.7 }), P(dod(0.5), '#6c6876', { x: 0.7, y: 0.25, z: 0.3, sy: 0.6 })]),
  crystal: () =>
    merge([
      P(dod(0.5), '#3a3448', { y: 0.2, sy: 0.5 }),
      P(cone(0.28, 1.6, 5), '#5ad8ff', { y: 1.0, bright: 1.8 }),
      P(cone(0.2, 1.0, 5), '#5ad8ff', { x: 0.3, y: 0.6, rz: -0.5, bright: 1.8 }),
      P(cone(0.18, 0.8, 5), '#a070ff', { x: -0.28, y: 0.5, z: 0.1, rz: 0.6, bright: 1.8 }),
    ]),
  brazier: () =>
    merge([
      P(cyl(0.12, 0.2, 1.1, 6), '#3a3440', { y: 0.55 }),
      P(cyl(0.5, 0.3, 0.35, 8), '#4a4450', { y: 1.25 }),
      P(cone(0.35, 0.8, 6), '#ff9a30', { y: 1.75, bright: 2.6 }),
      P(cone(0.2, 0.55, 6), '#ffe080', { y: 1.7, bright: 3 }),
    ]),
  grave: () => merge([P(box(0.7, 0.9, 0.18), '#6a6478', { y: 0.45 }), P(cyl(0.35, 0.35, 0.18, 10, 1), '#6a6478', { y: 0.9, rx: Math.PI / 2, sy: 1 }), P(box(0.8, 0.1, 0.5), '#3a3440', { y: 0.05, z: 0.3 })]),
  deadTree: () =>
    merge([
      P(cyl(0.12, 0.25, 2.4, 6), '#3a2a2a', { y: 1.2 }),
      P(cyl(0.05, 0.1, 1.2, 5), '#3a2a2a', { x: 0.4, y: 2.1, rz: -0.8 }),
      P(cyl(0.05, 0.09, 1.0, 5), '#3a2a2a', { x: -0.35, y: 1.8, rz: 0.9 }),
      P(cyl(0.04, 0.07, 0.8, 5), '#3a2a2a', { x: 0.1, y: 2.7, z: 0.2, rx: 0.5 }),
    ]),
  bones: () => merge([P(cyl(0.05, 0.05, 0.6, 5), '#d8d0c0', { y: 0.05, rz: Math.PI / 2, ry: 0.5 }), P(cyl(0.05, 0.05, 0.5, 5), '#d8d0c0', { y: 0.05, rz: Math.PI / 2, ry: -0.7, z: 0.2 }), P(sph(0.16, 6, 5), '#e8e0d0', { x: 0.3, y: 0.14, z: -0.1 })]),
  mushroom: () => merge([P(cyl(0.06, 0.08, 0.3, 6), '#e8e0d0', { y: 0.15 }), P(sph(0.2, 8, 4, 0), '#c040ff', { y: 0.32, sy: 0.6, bright: 1.6 }), P(cyl(0.04, 0.05, 0.2, 6), '#e8e0d0', { x: 0.2, y: 0.1, z: 0.1 }), P(sph(0.12, 6, 4), '#c040ff', { x: 0.2, y: 0.22, z: 0.1, sy: 0.6, bright: 1.6 })]),
  wall: () => merge([P(box(4, 3, 1.2), '#3e3848', { y: 1.5 }), P(box(4.1, 0.4, 1.3), '#4e4858', { y: 3.1 }), P(box(1, 0.5, 1.3), '#4e4858', { x: -1.2, y: 3.5 }), P(box(1, 0.5, 1.3), '#4e4858', { x: 1.2, y: 3.5 })]),
};

// ───────────── 주인공 ─────────────
export function buildHero(kind) {
  const C = {
    knight: { body: '#9aa6c0', trim: '#ffd060', skin: '#f2c8a0', leg: '#5a6078', head: '#c0c8d8', accent: '#d83a3a' },
    mage: { body: '#6a3ab8', trim: '#ffd060', skin: '#f2c8a0', leg: '#3a2468', head: '#6a3ab8', accent: '#60e0ff' },
    ranger: { body: '#3a8a4a', trim: '#c89050', skin: '#e8b890', leg: '#5a4030', head: '#2e6e3c', accent: '#ffd060' },
    alchemist: { body: '#8a5a3a', trim: '#c0c0c8', skin: '#f2c8a0', leg: '#4a3428', head: '#5a3a2a', accent: '#7aff6a' },
  }[kind];
  const mat = vcMat({ roughness: 0.6 });
  const mk = (parts) => {
    const m = new THREE.Mesh(merge(parts), mat);
    m.castShadow = true;
    return m;
  };
  const g = new THREE.Group();
  const root = new THREE.Group();
  g.add(root);
  const body = mk([P(box(0.62, 0.62, 0.42), C.body, { y: 0 }), P(box(0.66, 0.1, 0.46), C.trim, { y: -0.22 })]);
  body.position.y = 0.85;
  root.add(body);
  const headParts = [P(box(0.5, 0.46, 0.46), C.skin, { y: 0 })];
  headParts.push(P(box(0.08, 0.1, 0.02), '#2a1c1c', { x: -0.11, y: 0.02, z: 0.235 }), P(box(0.08, 0.1, 0.02), '#2a1c1c', { x: 0.11, y: 0.02, z: 0.235 }));
  if (kind === 'knight') {
    headParts.push(P(box(0.56, 0.52, 0.52), C.head, { y: 0.03, z: -0.02 }), P(box(0.4, 0.07, 0.04), '#202030', { y: 0.03, z: 0.26 }), P(box(0.08, 0.3, 0.4), C.accent, { y: 0.4, z: -0.05 }));
    headParts.splice(1, 2);
  } else if (kind === 'mage') {
    headParts.push(P(cone(0.42, 0.75, 8), C.head, { y: 0.55, rz: 0.12 }), P(cyl(0.44, 0.44, 0.08, 10), C.trim, { y: 0.22 }), P(box(0.5, 0.12, 0.2), '#e8e8f0', { y: -0.24, z: 0.16 }));
  } else if (kind === 'ranger') {
    headParts.push(P(box(0.56, 0.3, 0.52), C.head, { y: 0.2, z: -0.03 }), P(cone(0.2, 0.5, 4), C.head, { y: 0.0, z: -0.32, rx: -1.3 }));
  } else {
    headParts.push(P(box(0.52, 0.18, 0.5), C.head, { y: 0.25 }), P(cyl(0.08, 0.08, 0.05, 8), C.accent, { x: -0.11, y: 0.06, z: 0.24, rx: Math.PI / 2, bright: 1.5 }), P(cyl(0.08, 0.08, 0.05, 8), C.accent, { x: 0.11, y: 0.06, z: 0.24, rx: Math.PI / 2, bright: 1.5 }));
  }
  const head = mk(headParts);
  head.position.y = 1.42;
  root.add(head);
  const leg = () => {
    const m = mk([P(box(0.2, 0.5, 0.22), C.leg, { y: -0.25 }), P(box(0.22, 0.12, 0.3), '#3a2a20', { y: -0.48, z: 0.04 })]);
    return m;
  };
  const legL = leg(), legR = leg();
  legL.position.set(-0.16, 0.55, 0);
  legR.position.set(0.16, 0.55, 0);
  root.add(legL, legR);
  const arm = () => mk([P(box(0.16, 0.48, 0.18), C.body, { y: -0.22 }), P(box(0.16, 0.12, 0.18), C.skin, { y: -0.48 })]);
  const armL = arm(), armR = arm();
  armL.position.set(-0.4, 1.1, 0);
  armR.position.set(0.4, 1.1, 0);
  root.add(armL, armR);
  // 손에 든 것
  let held;
  if (kind === 'knight') {
    held = mk([P(box(0.08, 0.9, 0.04), '#e0e6f0', { y: 0.35 }), P(box(0.3, 0.06, 0.08), C.trim, { y: -0.1 }), P(box(0.06, 0.2, 0.06), '#6a4a30', { y: -0.22 })]);
    const shield = mk([P(box(0.12, 0.6, 0.48), C.accent), P(box(0.13, 0.2, 0.2), C.trim)]);
    shield.position.set(-0.12, -0.3, 0.1);
    armL.add(shield);
  } else if (kind === 'mage') {
    held = mk([P(cyl(0.035, 0.035, 1.3, 6), '#7a5030', { y: 0.3 }), P(oct(0.13), C.accent, { y: 1.0, bright: 3 })]);
  } else if (kind === 'ranger') {
    held = mk([P(tor(0.4, 0.035, 4, 10), '#8a5a30', { ry: Math.PI / 2, sz: 1 }), P(box(0.01, 0.8, 0.01), '#e0e0e0', { z: 0 })]);
    held.children;
  } else {
    held = mk([P(sph(0.16, 8, 6), C.accent, { y: 0.1, bright: 1.6 }), P(cyl(0.05, 0.05, 0.15, 6), '#e0f0ff', { y: 0.3 })]);
  }
  held.position.set(0, -0.5, 0.12);
  armR.add(held);
  // 그림자 원
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  g.add(shadow);
  return { group: g, root, body, head, legL, legR, armL, armR, held, color: C.accent };
}

// 바닥 텍스처 (돌 타일)
export function groundTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = '#1a1622';
  x.fillRect(0, 0, S, S);
  const n = 4, ts = S / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const l = 24 + Math.random() * 10;
      x.fillStyle = `hsl(${255 + Math.random() * 20}, 10%, ${l}%)`;
      x.fillRect(i * ts + 3, j * ts + 3, ts - 6, ts - 6);
      // 얼룩
      for (let k = 0; k < 60; k++) {
        x.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.06})`;
        const r = 4 + Math.random() * 18;
        x.beginPath();
        x.arc(i * ts + Math.random() * ts, j * ts + Math.random() * ts, r, 0, 6.28);
        x.fill();
      }
      // 균열
      if (Math.random() < 0.5) {
        x.strokeStyle = 'rgba(10,8,16,0.7)';
        x.lineWidth = 2;
        x.beginPath();
        let px = i * ts + Math.random() * ts, py = j * ts + 6;
        x.moveTo(px, py);
        for (let k = 0; k < 5; k++) {
          px += (Math.random() - 0.5) * 30;
          py += ts / 6;
          x.lineTo(px, py);
        }
        x.stroke();
      }
      // 이끼
      if (Math.random() < 0.3) {
        x.fillStyle = 'rgba(70,120,60,0.25)';
        for (let k = 0; k < 20; k++) {
          x.beginPath();
          x.arc(i * ts + Math.random() * 30, j * ts + Math.random() * ts, 3 + Math.random() * 6, 0, 6.28);
          x.fill();
        }
      }
      // 하이라이트 테두리
      x.fillStyle = 'rgba(255,255,255,0.05)';
      x.fillRect(i * ts + 3, j * ts + 3, ts - 6, 3);
    }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// 부드러운 원형 텍스처 (오라·장판용)
export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', ring = false, fill = 0.15) {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  if (ring) {
    g.addColorStop(0, `rgba(255,255,255,${fill})`);
    g.addColorStop(0.75, `rgba(255,255,255,${Math.min(1, fill * 2.3)})`);
    g.addColorStop(0.92, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
  } else {
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
  }
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  return t;
}
