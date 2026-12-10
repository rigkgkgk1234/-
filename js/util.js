// 공용 유틸리티
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const choose = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
export const TAU = Math.PI * 2;

export function weighted(items, wfn) {
  let sum = 0;
  for (const it of items) sum += Math.max(0, wfn(it));
  let r = Math.random() * sum;
  for (const it of items) {
    r -= Math.max(0, wfn(it));
    if (r <= 0) return it;
  }
  return items[items.length - 1];
}

export function fmtTime(s) {
  s = Math.max(0, Math.floor(s));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % TAU) - Math.PI;
  if (d < -Math.PI) d += TAU;
  return a + d * t;
}

// 공간 해시 (적 충돌·탐색용)
export class SpatialHash {
  constructor(cell = 3) {
    this.cell = cell;
    this.map = new Map();
  }
  clear() {
    for (const a of this.map.values()) a.length = 0;
  }
  key(cx, cz) {
    return (cx + 1000) * 4096 + (cz + 1000);
  }
  insert(o) {
    const k = this.key(Math.floor(o.x / this.cell), Math.floor(o.z / this.cell));
    let a = this.map.get(k);
    if (!a) this.map.set(k, (a = []));
    a.push(o);
  }
  // 반경 안 후보를 out 배열에 채움
  query(x, z, r, out) {
    out.length = 0;
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let cx = x0; cx <= x1; cx++)
      for (let cz = z0; cz <= z1; cz++) {
        const a = this.map.get(this.key(cx, cz));
        if (a) for (let i = 0; i < a.length; i++) out.push(a[i]);
      }
    return out;
  }
}
