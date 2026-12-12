// 장면 배경 화가: 하늘 · 원경 · 건물 · 소품을 코드로 그려 시차(parallax) 레이어로 만듭니다.
import { rng, dark, light, mix, makeCanvas, hexToRgb, clamp } from './util.js';

export const W = 480, H = 270, GROUND = 200;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// 디더링 그라데이션 (레트로 느낌의 하늘)
function gradient(g, x0, y0, w, h, stops, step = 7) {
  const id = g.getImageData(x0, y0, w, h);
  const d = id.data;
  const cols = stops.map(([t, c]) => [t, hexToRgb(c)]);
  for (let y = 0; y < h; y++) {
    const t = y / Math.max(1, h - 1);
    let i = 0;
    while (i < cols.length - 2 && t > cols[i + 1][0]) i++;
    const [ta, ca] = cols[i], [tb, cb] = cols[i + 1];
    const u = clamp((t - ta) / Math.max(0.0001, tb - ta), 0, 1);
    const base = [0, 1, 2].map((k) => ca[k] + (cb[k] - ca[k]) * u);
    for (let x = 0; x < w; x++) {
      const b = (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * step;
      const o = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) d[o + k] = clamp(Math.round((base[k] + b) / step) * step, 0, 255);
      d[o + 3] = 255;
    }
  }
  g.putImageData(id, x0, y0);
}
function box(g, x, y, w, h, c) {
  if (w <= 0 || h <= 0) return;
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function px(g, x, y, c) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), 1, 1);
}
function tri(g, x0, y0, x1, y1, x2, y2, c) {
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.lineTo(x2, y2);
  g.closePath();
  g.fill();
}
function disc(g, cx, cy, r, c, ry = r) {
  g.fillStyle = c;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    const t = (y - cy) / ry;
    if (Math.abs(t) > 1) continue;
    const hw = r * Math.sqrt(1 - t * t);
    g.fillRect(Math.round(cx - hw), y, Math.max(1, Math.round(hw * 2)), 1);
  }
}
function line(g, x0, y0, x1, y1, c, w = 1) {
  g.fillStyle = c;
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) g.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), w, w);
}

// 산 능선
function ridge(g, R, w, base, amp, col, opt = {}) {
  const n = Math.ceil(w / 4) + 2;
  const pts = [];
  let v = 0;
  for (let i = 0; i < n; i++) {
    v += (R() - 0.5) * (opt.rough ?? 0.8);
    v *= 0.92;
    pts.push(v);
  }
  const ph = R() * 10, fq = opt.freq ?? 0.012;
  for (let x = 0; x < w; x++) {
    const i = x / 4, a = pts[Math.floor(i)], b = pts[Math.floor(i) + 1];
    const nv = a + (b - a) * (i - Math.floor(i));
    const y = base - (Math.sin(x * fq + ph) * 0.5 + 0.5) * amp - nv * amp * 0.35 - (opt.peaks ? Math.abs(Math.sin(x * fq * 2.7 + ph)) * amp * 0.4 : 0);
    box(g, x, y, 1, H - y, col);
    if (opt.cap && R() < 0.9) px(g, x, y, opt.cap);
    if (opt.cap2) box(g, x, y, 1, 2, opt.cap2);
  }
}

// ───── 나무 ─────
function pine(g, x, base, h, col, R) {
  const w = h * 0.36;
  for (let y = 0; y < h; y++) {
    const t = y / h;
    const hw = w * t * (0.75 + 0.25 * Math.sin(t * 22)) * 0.9 + 0.5;
    box(g, x - hw, base - h + y, hw * 2, 1, col);
  }
  box(g, x - 1, base - 3, 2, 3, dark(col, 0.2));
}
function deadTree(g, R, x, base, h, col) {
  const branch = (x0, y0, ang, len, w, depth) => {
    const x1 = x0 + Math.sin(ang) * len, y1 = y0 - Math.cos(ang) * len;
    line(g, x0, y0, x1, y1, col, Math.max(1, Math.round(w)));
    if (depth <= 0 || len < 3) return;
    const k = R() < 0.3 ? 3 : 2;
    for (let i = 0; i < k; i++) branch(x1, y1, ang + (R() - 0.5) * 1.4, len * (0.62 + R() * 0.15), w * 0.65, depth - 1);
  };
  branch(x, base, (R() - 0.5) * 0.15, h * 0.42, Math.max(2, h / 14), 4);
  box(g, x - Math.max(1, h / 20), base - 2, Math.max(2, h / 10), 2, col);
}
function oak(g, R, x, base, h, col, leaf) {
  line(g, x, base, x, base - h * 0.5, col, 3);
  for (let i = 0; i < 9; i++) disc(g, x + (R() - 0.5) * h * 0.6, base - h * 0.55 - R() * h * 0.35, h * 0.18 + R() * 3, i < 4 ? dark(leaf, 0.2) : leaf);
}

// ───── 건물 · 소품 ─────
function house(g, R, p, lights, base) {
  const { x, w = 90, h = 60 } = p;
  const wall = p.wall || '#5a4a40', roof = p.roof || '#4a2e2a';
  const top = base - h;
  if (p.stone) {
    box(g, x, top, w, h, wall);
    for (let y = top + 2; y < base; y += 5)
      for (let xx = x + ((y / 5) % 2 ? 0 : 4); xx < x + w; xx += 9) box(g, xx, y, 8, 1, dark(wall, 0.18));
  } else {
    box(g, x, top, w, h, wall);
    for (let xx = x + 3; xx < x + w; xx += 6) box(g, xx, top, 1, h, dark(wall, 0.15));
    box(g, x, top, 2, h, dark(wall, 0.3));
    box(g, x + w - 2, top, 2, h, dark(wall, 0.3));
  }
  box(g, x, base - 3, w, 3, dark(wall, 0.35));
  // 지붕
  const rh = p.roofH ?? Math.round(w * 0.32);
  const ov = 6;
  if (!p.flat) {
    for (let i = 0; i <= rh; i++) {
      const t = i / rh;
      const hw = (w / 2 + ov) * t;
      box(g, x + w / 2 - hw, top - rh + i, hw * 2, 1, i === rh ? dark(roof, 0.35) : (i % 4 === 0 ? dark(roof, 0.15) : roof));
    }
    line(g, x + w / 2, top - rh, x - ov, top, light(roof, 0.15));
  } else {
    box(g, x - 3, top - 4, w + 6, 4, roof);
    box(g, x - 3, top - 1, w + 6, 1, dark(roof, 0.4));
  }
  if (p.chimney) {
    box(g, x + w * 0.72, top - rh * 0.8, 7, rh * 0.6, dark(wall, 0.2));
    box(g, x + w * 0.72 - 1, top - rh * 0.8, 9, 2, dark(wall, 0.4));
  }
  if (p.ruin) {
    // 무너진 지붕
    g.clearRect(x + w * 0.3, top - rh - 1, w * 0.5, rh * 0.8);
    for (let i = 0; i < 18; i++) box(g, x + w * 0.3 + R() * w * 0.5, top - rh * 0.3 + R() * rh * 0.3, 2 + R() * 4, 2, dark(roof, 0.4));
  }
  // 창문
  const nw = p.win ?? 2;
  for (let i = 0; i < nw; i++) {
    const wx = x + (w / (nw + 1)) * (i + 1) - 6 + (p.door && i === Math.floor(nw / 2) ? 10 : 0);
    const wy = top + h * 0.28;
    const lit = p.lit !== false && !(p.litMask && !p.litMask[i]);
    box(g, wx - 1, wy - 1, 14, 13, dark(wall, 0.45));
    box(g, wx, wy, 12, 11, lit ? '#f0b860' : '#141420');
    if (lit) {
      box(g, wx, wy + 7, 12, 4, '#d08a40');
      lights.push({ x: wx + 6, y: wy + 6, r: 26, col: '#ffb860', fl: 0.08 });
    }
    box(g, wx + 5, wy, 2, 11, dark(wall, 0.45));
    box(g, wx, wy + 5, 12, 1, dark(wall, 0.45));
  }
  if (p.door) {
    const dx = x + w / 2 - 8, dw = 16, dh = Math.min(30, h - 8);
    box(g, dx - 1, base - dh - 1, dw + 2, dh + 1, dark(wall, 0.5));
    box(g, dx, base - dh, dw, dh, p.doorCol || '#3a2820');
    for (let yy = base - dh + 3; yy < base; yy += 4) box(g, dx, yy, dw, 1, dark(p.doorCol || '#3a2820', 0.3));
    px(g, dx + dw - 4, base - dh / 2, '#c8a060');
  }
  if (p.sign) {
    box(g, x + w + 2, top + 8, 2, 8, '#2a1e18');
    box(g, x + w - 2, top + 16, 18, 11, '#6a4a30');
    box(g, x + w, top + 18, 14, 7, p.signCol || '#c8a060');
  }
}

const PROPS = {
  house,
  tree(g, R, p, L, base) {
    if (p.kind === 'pine') pine(g, p.x, base, p.h || 70, p.col || '#1a2420', R);
    else if (p.kind === 'oak') oak(g, R, p.x, base, p.h || 60, p.col || '#2a2018', p.leaf || '#2a3a2a');
    else deadTree(g, R, p.x, base, p.h || 70, p.col || '#2a2628');
  },
  lamp(g, R, p, L, base) {
    const h = p.h || 44;
    box(g, p.x - 1, base - h, 3, h, '#2a2224');
    box(g, p.x - 4, base - h - 8, 9, 9, '#2a2224');
    const lit = p.lit !== false;
    box(g, p.x - 3, base - h - 7, 7, 7, lit ? '#ffcf70' : '#2a2a34');
    if (lit) {
      px(g, p.x, base - h - 4, '#fff6d0');
      L.push({ x: p.x, y: base - h - 4, r: p.r || 60, col: '#ffc060', fl: 0.12 });
    }
    box(g, p.x - 5, base - h - 9, 11, 2, '#1a1416');
  },
  beacon(g, R, p, L, base) {
    // 마을의 작은 등불 — 대등의 조각을 얹은 기둥
    const h = p.h || 92;
    box(g, p.x - 3, base - h, 6, h, '#3a3236');
    box(g, p.x - 2, base - h, 1, h, '#4a4246');
    box(g, p.x - 9, base - 6, 18, 6, '#2e282c');
    box(g, p.x - 7, base - h - 4, 14, 4, '#c8a050');
    box(g, p.x - 5, base - h - 18, 10, 14, '#5a5060');
    box(g, p.x - 3, base - h - 17, 6, 12, p.dim ? '#8a90a8' : '#eef4ff');
    px(g, p.x, base - h - 12, '#ffffff');
    tri(g, p.x - 7, base - h - 18, p.x + 7, base - h - 18, p.x, base - h - 26, '#c8a050');
    L.push({ x: p.x, y: base - h - 12, r: p.r || (p.dim ? 70 : 140), col: '#dfe8ff', fl: p.dim ? 0.35 : 0.06, id: p.id || 'beacon' });
  },
  fence(g, R, p, L, base) {
    const c = p.col || '#3a2e28';
    for (let x = p.x; x < p.x + (p.w || 60); x += 8) box(g, x, base - 16, 3, 16, c);
    box(g, p.x - 2, base - 13, (p.w || 60) + 2, 2, c);
    box(g, p.x - 2, base - 7, (p.w || 60) + 2, 2, c);
  },
  barrel(g, R, p, L, base) {
    box(g, p.x - 6, base - 15, 12, 15, '#5a3e2a');
    box(g, p.x - 7, base - 12, 14, 2, '#2a2224');
    box(g, p.x - 7, base - 5, 14, 2, '#2a2224');
    box(g, p.x + 3, base - 15, 3, 15, '#4a3020');
  },
  crate(g, R, p, L, base) {
    const s = p.s || 14;
    box(g, p.x - s / 2, base - s, s, s, '#6a4e34');
    box(g, p.x - s / 2, base - s, s, 2, '#7a5e44');
    line(g, p.x - s / 2, base - s, p.x + s / 2 - 1, base - 1, '#4a3424');
    box(g, p.x - s / 2, base - s, 1, s, '#3a2a1c');
  },
  well(g, R, p, L, base) {
    box(g, p.x - 14, base - 14, 28, 14, '#5a5658');
    for (let y = base - 12; y < base; y += 4) box(g, p.x - 14 + ((y / 4) % 2) * 3, y, 28, 1, '#3a3638');
    box(g, p.x - 12, base - 36, 3, 22, '#4a3424');
    box(g, p.x + 9, base - 36, 3, 22, '#4a3424');
    tri(g, p.x - 17, base - 34, p.x + 17, base - 34, p.x, base - 46, '#4a2e2a');
    line(g, p.x, base - 34, p.x, base - 20, '#8a8070');
  },
  sign(g, R, p, L, base) {
    box(g, p.x - 1, base - 26, 3, 26, '#3a2a20');
    box(g, p.x - 12, base - 28, 24, 9, '#6a4e34');
    box(g, p.x - 10, base - 26, 20, 1, '#3a2a20');
    box(g, p.x - 10, base - 23, 14, 1, '#3a2a20');
  },
  tent(g, R, p, L, base) {
    const c = p.col || '#6a5a48', w = p.w || 44;
    tri(g, p.x - w / 2, base, p.x + w / 2, base, p.x, base - w * 0.6, c);
    tri(g, p.x - 4, base, p.x + 6, base, p.x + 1, base - w * 0.4, '#1a1414');
    line(g, p.x, base - w * 0.6, p.x - w / 2, base, light(c, 0.15));
  },
  campfire(g, R, p, L, base) {
    for (let i = 0; i < 7; i++) disc(g, p.x - 12 + i * 4, base - 2, 3, i % 2 ? '#5a5658' : '#4a4648', 2);
    line(g, p.x - 8, base - 2, p.x + 8, base - 6, '#4a3020', 2);
    line(g, p.x + 8, base - 2, p.x - 8, base - 6, '#5a3a24', 2);
    L.push({ x: p.x, y: base - 10, r: 110, col: '#ff9a40', fl: 0.18, id: 'fire' });
  },
  boat(g, R, p, L, base) {
    const y = p.y || base + 14, w = p.w || 48;
    for (let i = 0; i < 9; i++) box(g, p.x - w / 2 + i * 1.5, y - 9 + i, w - i * 3, 1, i < 2 ? '#7a5a3a' : '#4a3424');
    box(g, p.x - 2, y - 9, 4, 3, '#3a2a1c');
  },
  dock(g, R, p, L, base) {
    for (let x = p.x0; x < p.x1; x += 7) {
      box(g, x, base, 6, 5, R() < 0.2 ? '#4a3a2c' : '#5e4834');
      box(g, x, base, 6, 1, '#7a6048');
    }
    for (let x = p.x0 + 10; x < p.x1; x += 46) box(g, x, base + 5, 4, 26, '#2e241c');
  },
  hut(g, R, p, L, base) {
    house(g, R, { ...p, w: p.w || 70, h: p.h || 46, wall: '#4a3e36', roof: '#3a2e2a', win: 1, door: true }, L, base);
  },
  rocks(g, R, p, L, base) {
    for (let i = 0; i < (p.n || 4); i++) disc(g, p.x + (R() - 0.5) * 30, base - 3, 4 + R() * 6, i % 2 ? (p.col || '#4a4650') : dark(p.col || '#4a4650', 0.2), 3 + R() * 4);
  },
  grave(g, R, p, L, base) {
    box(g, p.x - 5, base - 16, 10, 16, '#5a5a62');
    disc(g, p.x, base - 16, 5, '#5a5a62', 3);
    box(g, p.x - 1, base - 14, 2, 8, '#3a3a42');
    box(g, p.x - 3, base - 12, 6, 2, '#3a3a42');
  },
  ruinwall(g, R, p, L, base) {
    const c = p.col || '#5a5660', w = p.w || 60, h = p.h || 60;
    for (let x = 0; x < w; x += 1) {
      const hh = h * (0.5 + 0.5 * Math.abs(Math.sin(x * 0.11 + p.x))) - (R() < 0.1 ? 4 : 0);
      box(g, p.x + x, base - hh, 1, hh, (x % 9 === 0) ? dark(c, 0.2) : c);
    }
    for (let y = base - h; y < base; y += 6) for (let x = p.x + ((y / 6) % 2) * 5; x < p.x + w; x += 11) box(g, x, y, 1, 6, dark(c, 0.25));
  },
  arch(g, R, p, L, base) {
    const c = p.col || '#6a6470', w = p.w || 70, h = p.h || 110;
    box(g, p.x, base - h, 10, h, c);
    box(g, p.x + w - 10, base - h, 10, h, dark(c, 0.15));
    for (let i = 0; i <= w / 2; i++) {
      const a = (i / (w / 2)) * Math.PI;
      box(g, p.x + w / 2 - Math.cos(a) * (w / 2 - 5) - 5, base - h - Math.sin(a) * w * 0.35, 10, 6, c);
    }
    box(g, p.x + 2, base - h, 1, h, light(c, 0.2));
  },
  pillar(g, R, p, L, base) {
    const c = p.col || '#6a6470', h = p.h || 150, w = p.w || 16;
    box(g, p.x - w / 2, base - h, w, h, c);
    box(g, p.x - w / 2, base - h, 3, h, light(c, 0.15));
    box(g, p.x + w / 2 - 4, base - h, 4, h, dark(c, 0.25));
    box(g, p.x - w / 2 - 3, base - h, w + 6, 6, dark(c, 0.1));
    box(g, p.x - w / 2 - 3, base - 6, w + 6, 6, dark(c, 0.1));
    if (p.broken) g.clearRect(p.x - w / 2 - 3, base - h - 1, w + 6, h * 0.35);
  },
  bookshelf(g, R, p, L, base) {
    const w = p.w || 50, h = p.h || 90, y0 = base - h;
    box(g, p.x, y0, w, h, '#3a2618');
    for (let y = y0 + 4; y < base - 8; y += 14) {
      box(g, p.x + 3, y + 11, w - 6, 2, '#2a1a10');
      for (let x = p.x + 4; x < p.x + w - 5;) {
        const bw = 2 + Math.floor(R() * 3), bh = 7 + Math.floor(R() * 4);
        if (R() < 0.12) { x += bw + 1; continue; }
        box(g, x, y + 11 - bh, bw, bh, ['#6a2a2a', '#2a4a5a', '#5a5a2a', '#4a3a5a', '#7a6a4a', '#3a5a3a'][Math.floor(R() * 6)]);
        x += bw;
      }
    }
    box(g, p.x, y0, w, 3, '#4a3424');
  },
  desk(g, R, p, L, base) {
    box(g, p.x - 22, base - 20, 44, 4, '#5a3e2a');
    box(g, p.x - 20, base - 16, 3, 16, '#3a2818');
    box(g, p.x + 17, base - 16, 3, 16, '#3a2818');
    box(g, p.x - 12, base - 23, 10, 3, '#e8dcc0');
    box(g, p.x + 2, base - 24, 6, 4, '#4a3a5a');
    if (p.candle !== false) PROPS.candle(g, R, { x: p.x + 14, y: base - 20 }, L, base);
  },
  candle(g, R, p, L, base) {
    const y = p.y || base;
    box(g, p.x - 1, y - 6, 3, 6, '#e8e0c8');
    px(g, p.x, y - 8, '#ffe080');
    px(g, p.x, y - 7, '#ffb040');
    L.push({ x: p.x, y: y - 8, r: p.r || 36, col: '#ffb860', fl: 0.15 });
  },
  window(g, R, p, L, base) {
    const { x, y = 60, w = 30, h = 46 } = p;
    box(g, x - 3, y - 3, w + 6, h + 6, '#2a2028');
    const sky = p.sky || '#1c2240';
    box(g, x, y, w, h, sky);
    if (p.kind === 'stained') {
      const cols = ['#8a3a4a', '#3a5a8a', '#c8a050', '#4a7a5a'];
      for (let yy = 0; yy < h; yy += 6) for (let xx = 0; xx < w; xx += 6) box(g, x + xx, y + yy, 5, 5, cols[Math.floor(R() * 4)]);
      if (p.broken) for (let i = 0; i < 10; i++) box(g, x + R() * w, y + R() * h * 0.5, 4, 4, sky);
      L.push({ x: x + w / 2, y: y + h / 2, r: 70, col: '#c8a0e0', fl: 0.02 });
    } else if (p.kind === 'lamp') {
      // 창밖으로 보이는 대등의 빛
      disc(g, x + w / 2, y + h * 0.35, 5, '#ffffff');
      L.push({ x: x + w / 2, y: y + h * 0.35, r: 90, col: '#e8f0ff', fl: 0.03 });
    } else {
      px(g, x + w * 0.7, y + h * 0.2, '#c8c8d8');
    }
    if (p.arched) for (let i = 0; i <= w / 2; i++) box(g, x + i, y - 3 - Math.sqrt(Math.max(0, (w / 2) ** 2 - (i - w / 2) ** 2)) * 0.5, w - i * 2, 1, '#2a2028');
    box(g, x + w / 2 - 1, y, 2, h, '#2a2028');
    box(g, x, y + h / 2 - 1, w, 2, '#2a2028');
  },
  fireplace(g, R, p, L, base) {
    box(g, p.x - 24, base - 46, 48, 46, '#5a5258');
    for (let y = base - 44; y < base; y += 5) box(g, p.x - 24 + ((y / 5) % 2) * 4, y, 48, 1, '#4a4248');
    box(g, p.x - 15, base - 28, 30, 28, '#140c0c');
    box(g, p.x - 28, base - 50, 56, 5, '#4a3a2a');
    L.push({ x: p.x, y: base - 12, r: 120, col: '#ff9040', fl: 0.18, id: 'fire' });
  },
  table(g, R, p, L, base) {
    box(g, p.x - 26, base - 18, 52, 4, '#5a3e2a');
    box(g, p.x - 24, base - 14, 3, 14, '#3a2818');
    box(g, p.x + 21, base - 14, 3, 14, '#3a2818');
    if (p.box) {
      // 제비뽑기 상자
      box(g, p.x - 8, base - 28, 16, 10, '#6a3a2a');
      box(g, p.x - 8, base - 28, 16, 2, '#c8a050');
      box(g, p.x - 2, base - 26, 4, 3, '#c8a050');
    }
    if (p.candle) PROPS.candle(g, R, { x: p.x + 16, y: base - 18 }, L, base);
  },
  banner(g, R, p, L, base) {
    const c = p.col || '#2c3c64', y = p.y || 40, h = p.h || 70;
    box(g, p.x - 12, y - 2, 24, 2, '#c8a050');
    box(g, p.x - 10, y, 20, h, c);
    tri(g, p.x - 10, y + h, p.x + 10, y + h, p.x, y + h - 8, '#000000');
    g.clearRect(0, 0, 0, 0);
    box(g, p.x - 2, y + 18, 4, 4, '#f0e0a0');
    box(g, p.x - 1, y + 14, 2, 4, '#f0e0a0');
    box(g, p.x + 6, y, 4, h - 6, dark(c, 0.25));
  },
  statue(g, R, p, L, base) {
    const c = '#b8b4b0';
    box(g, p.x - 14, base - 20, 28, 20, '#8a8684');
    box(g, p.x - 7, base - 70, 14, 50, c);
    disc(g, p.x, base - 76, 6, c);
    line(g, p.x + 6, base - 60, p.x + 14, base - 86, c, 3);
    disc(g, p.x + 15, base - 90, 4, '#f0f0e0');
    box(g, p.x + 3, base - 70, 4, 50, dark(c, 0.2));
  },
  barricade(g, R, p, L, base) {
    const w = p.w || 70;
    for (let i = 0; i < w; i += 10) {
      line(g, p.x + i, base, p.x + i + 12, base - 30, '#4a3424', 3);
      line(g, p.x + i + 12, base, p.x + i, base - 30, '#5a3e2a', 3);
    }
    box(g, p.x - 4, base - 20, w + 8, 3, '#3a2818');
  },
  pedestal(g, R, p, L, base) {
    // 마을 광장의 등불 받침
    box(g, p.x - 16, base - 10, 32, 10, '#6a6670');
    box(g, p.x - 10, base - 44, 20, 34, '#5a5660');
    box(g, p.x - 14, base - 48, 28, 4, '#c8a050');
    disc(g, p.x, base - 56, 7, p.dim ? '#6a7088' : '#e8f0ff', 8);
    px(g, p.x, base - 57, p.dim ? '#9aa0b8' : '#ffffff');
    L.push({ x: p.x, y: base - 56, r: p.dim ? 55 : 130, col: '#dfe8ff', fl: p.dim ? 0.4 : 0.05, id: 'pedestal' });
  },
  wallgate(g, R, p, L, base) {
    const w = p.w || 120, h = p.h || 120, c = p.col || '#6a6670';
    box(g, p.x, base - h, w, h, c);
    for (let y = base - h + 4; y < base; y += 8) for (let x = p.x + ((y / 8) % 2) * 6; x < p.x + w; x += 13) box(g, x, y, 12, 1, dark(c, 0.2));
    for (let x = p.x; x < p.x + w; x += 12) box(g, x, base - h - 8, 7, 8, c);
    const gw = w * 0.42;
    box(g, p.x + w / 2 - gw / 2, base - h * 0.55, gw, h * 0.55, '#1a1418');
    for (let i = 0; i <= gw / 2; i++) box(g, p.x + w / 2 - i, base - h * 0.55 - Math.sqrt(Math.max(0, (gw / 2) ** 2 - i * i)) * 0.5, i * 2, 1, '#1a1418');
    if (p.bars) for (let x = p.x + w / 2 - gw / 2 + 3; x < p.x + w / 2 + gw / 2; x += 6) box(g, x, base - h * 0.6, 2, h * 0.6, '#3a3640');
  },
  chains(g, R, p, L, base) {
    for (let k = 0; k < (p.n || 3); k++) {
      const x = p.x + k * 14;
      for (let y = 0; y < (p.h || 60); y += 3) box(g, x + Math.sin(y * 0.1 + k) * 1.5, y, 2, 2, y % 6 ? '#6a6e78' : '#8a8e98');
    }
  },
  sarcophagus(g, R, p, L, base) {
    box(g, p.x - 24, base - 16, 48, 16, '#6a6670');
    box(g, p.x - 26, base - 20, 52, 5, '#7a7680');
    box(g, p.x - 6, base - 19, 12, 2, '#9a96a0');
  },
  painting(g, R, p, L, base) {
    const { x, y = 70, w = 34, h = 42 } = p;
    box(g, x - 3, y - 3, w + 6, h + 6, '#c8a050');
    box(g, x, y, w, h, p.bg || '#3a3048');
    if (p.girl) {
      disc(g, x + w / 2, y + 16, 7, '#e8d0b8');
      box(g, x + w / 2 - 9, y + 9, 18, 26, '#e0d0a8');
      disc(g, x + w / 2, y + 16, 6, '#f0d8c0');
      box(g, x + w / 2 - 10, y + 28, 20, h - 28, '#e6e0d2');
      px(g, x + w / 2 - 2, y + 16, '#3a4a5a');
      px(g, x + w / 2 + 2, y + 16, '#3a4a5a');
    } else {
      ridgeMini(g, x, y, w, h);
    }
  },
  // 엎어진 시신 (푸른 망토의 기사) — 머리가 p.dir 쪽
  corpse(g, R, p, L, base) {
    const d = p.dir || -1, x = p.x;
    const at = (dx, y, w, h, c) => box(g, d < 0 ? x + dx : x - dx - w, y, w, h, c);
    at(9, base - 3, 5, 3, '#2a2420'); // 장화
    at(4, base - 4, 6, 4, '#6a6a76'); // 다리 · 갑옷
    at(-7, base - 6, 13, 6, '#2e4878'); // 푸른 망토
    at(-7, base - 6, 13, 1, '#4a6aa8');
    at(-3, base - 2, 6, 2, '#1e3058');
    at(-11, base - 5, 4, 4, '#4a3a2a'); // 머리
    at(-12, base - 2, 3, 2, '#c8a080'); // 손
    at(-6, base - 1, 18, 1, '#1a1418'); // 그림자
    for (let i = 0; i < 6; i++) px(g, x - 10 + Math.floor(R() * 22), base - 6 + Math.floor(R() * 3), '#8a8690'); // 쌓인 재
  },
  // 흙무덤 위에 꽂은 칼
  mound(g, R, p, L, base) {
    const x = p.x;
    disc(g, x, base - 1, 12, '#3e342c', 4);
    disc(g, x, base - 2, 9, '#4e4236', 3);
    box(g, x - 6, base - 4, 12, 1, '#5e5040');
    box(g, x, base - 24, 1, 20, '#c8c8d4'); // 칼날
    box(g, x + 1, base - 24, 1, 20, '#8a8a96');
    box(g, x - 3, base - 25, 8, 2, '#a08a50'); // 칼코
    box(g, x, base - 30, 2, 5, '#4a3424'); // 손잡이
    box(g, x - 1, base - 31, 4, 2, '#a08a50');
    box(g, x - 4, base - 21, 10, 3, '#2e4878'); // 칼에 걸친 망토 자락
    box(g, x - 4, base - 18, 3, 5, '#2e4878');
  },
  // 재 속의 은빛 약초
  herb(g, R, p, L, base) {
    const x = p.x;
    for (const [dx, h] of [[-4, 5], [-2, 7], [0, 9], [2, 6], [4, 5]]) {
      box(g, x + dx, base - h, 1, h, '#5a7a6a');
      box(g, x + dx - 1, base - h, 3, 2, '#c8dce0');
    }
    px(g, x, base - 10, '#f0fbff');
  },
  cart(g, R, p, L, base) {
    box(g, p.x - 22, base - 22, 44, 12, '#5a3e2a');
    box(g, p.x - 22, base - 22, 44, 2, '#6a4e34');
    disc(g, p.x - 12, base - 7, 7, '#3a2818');
    disc(g, p.x - 12, base - 7, 3, '#5a3e2a');
    disc(g, p.x + 12, base - 7, 7, '#3a2818');
    disc(g, p.x + 12, base - 7, 3, '#5a3e2a');
    line(g, p.x + 22, base - 16, p.x + 40, base - 8, '#4a3424', 2);
  },
  laundry(g, R, p, L, base) {
    const w = p.w || 80, y = p.y || 110;
    for (let i = 0; i < w; i++) px(g, p.x + i, y + Math.sin((i / w) * Math.PI) * 8, '#2a2224');
    for (let i = 8; i < w - 8; i += 14) box(g, p.x + i, y + Math.sin((i / w) * Math.PI) * 8, 8, 10 + R() * 6, ['#8a7a6a', '#6a7a8a', '#9a6a5a', '#c8c0b0'][Math.floor(R() * 4)]);
  },
  stairs(g, R, p, L, base) {
    const c = p.col || '#6a6470';
    for (let i = 0; i < (p.n || 8); i++) box(g, p.x + i * 10, base - i * 6 - 6, (p.n - i) * 10 + 20, 6, i % 2 ? c : dark(c, 0.1));
  },
  crystal(g, R, p, L, base) {
    // 대등 — 탑 꼭대기의 거대한 등불 (동적 렌더링에서 빛남)
    box(g, p.x - 40, base - 14, 80, 14, '#8a8478');
    box(g, p.x - 34, base - 20, 68, 6, '#c8a050');
    L.push({ x: p.x, y: base - 110, r: 260, col: '#f0f4ff', fl: 0.04, id: 'lamp' });
  },
  reeds(g, R, p, L, base) {
    for (let i = 0; i < (p.w || 40); i += 2) {
      const h = 10 + R() * 18;
      line(g, p.x + i, base + 8, p.x + i + (R() - 0.5) * 4, base + 8 - h, p.col || '#1a2018');
    }
  },
};
function ridgeMini(g, x, y, w, h) {
  box(g, x, y, w, h, '#4a5a7a');
  for (let i = 0; i < w; i++) box(g, x + i, y + h * 0.5 + Math.sin(i * 0.3) * 3, 1, h * 0.5 - Math.sin(i * 0.3) * 3, '#3a4a3a');
}

// ───── 시간대 팔레트 ─────
const TIMES = {
  night: { sky: [[0, '#06070f'], [0.55, '#111428'], [1, '#262038']], far: '#141628', mid: '#1a1b2e', ground: '#2a2628', grass: '#1e2420', stars: true, moon: '#d8dce8' },
  dusk: { sky: [[0, '#1c1830'], [0.5, '#4a3048'], [0.85, '#a05a50'], [1, '#d08a60']], far: '#2e2238', mid: '#3a2a3a', ground: '#3a3030', grass: '#2e3028', sun: '#f0a060' },
  day: { sky: [[0, '#6a6c7a'], [0.6, '#9a98a0'], [1, '#bab4aa']], far: '#6a6a78', mid: '#55555f', ground: '#5a5250', grass: '#4a4c40' },
  ashday: { sky: [[0, '#5a5860'], [0.6, '#8a8688'], [1, '#a8a29c']], far: '#6e6a72', mid: '#58545c', ground: '#5e5a5a', grass: '#56544e' },
  grey: { sky: [[0, '#8e8c94'], [0.5, '#b4b2b8'], [1, '#c8c6ca']], far: '#a4a2aa', mid: '#8e8c96', ground: '#7a7880', grass: '#6e6c74' },
  storm: { sky: [[0, '#14141e'], [0.6, '#2a2836'], [1, '#3e3a46']], far: '#22212e', mid: '#2a2836', ground: '#34303a', grass: '#2a2e2a' },
  dawn: { sky: [[0, '#2a3a6a'], [0.45, '#7a7aa0'], [0.75, '#e8a888'], [1, '#ffe0b0']], far: '#4a4a6a', mid: '#3e3e58', ground: '#4a4040', grass: '#3a4a38', sun: '#fff0c0' },
  snow: { sky: [[0, '#2a3040'], [0.6, '#56607a'], [1, '#8a92a4']], far: '#9aa2b4', mid: '#6a7286', ground: '#c8ccd8', grass: '#a8aebc' },
};

// ───── 테마 (하늘 · 원경 · 바닥) ─────
function layer(S, f, draw) {
  const w = Math.ceil(Math.max(0, S.width - W) * f) + W;
  const [c, g] = makeCanvas(w, H);
  draw(g, w);
  return { f, c };
}

function skyLayers(S, T, R, out) {
  out.push(layer(S, 0, (g) => {
    gradient(g, 0, 0, W, H, T.sky);
    if (T.stars) for (let i = 0; i < 90; i++) px(g, R() * W, R() * 150, R() < 0.2 ? '#c8ccd8' : '#5a5e78');
    if (T.moon) {
      disc(g, 360, 46, 13, '#3a3c52');
      disc(g, 360, 46, 11, T.moon);
      disc(g, 364, 43, 9, mix(T.moon, '#3a3c52', 0.25));
      disc(g, 360, 46, 11, 'rgba(0,0,0,0)');
    }
    if (T.sun) {
      disc(g, 130, 150, 18, T.sun);
      disc(g, 130, 150, 12, light(T.sun, 0.4));
    }
  }));
}

function groundLayer(g, w, R, T, S, y0 = GROUND) {
  const gcol = S.groundCol || T.ground;
  box(g, 0, y0, w, H - y0, gcol);
  box(g, 0, y0, w, 2, light(gcol, 0.12));
  for (let i = 0; i < w * 0.35; i++) px(g, R() * w, y0 + 2 + R() * (H - y0), R() < 0.5 ? dark(gcol, 0.2) : light(gcol, 0.08));
  if (S.grass !== false)
    for (let x = 0; x < w; x += 2) if (R() < 0.5) box(g, x, y0 - 1 - Math.floor(R() * 3), 1, 2 + Math.floor(R() * 2), T.grass);
  if (S.road) {
    box(g, 0, y0 + 10, w, 22, dark(gcol, 0.1));
    for (let x = 0; x < w; x += 9) box(g, x + (R() * 4), y0 + 12 + R() * 18, 5, 2, light(gcol, 0.06));
  }
}

const THEMES = {
  lake(S, T, R, out, L) {
    skyLayers(S, T, R, out);
    out.push(layer(S, 0.12, (g, w) => ridge(g, R, w, 150, 40, T.far, { peaks: true })));
    out.push(layer(S, 0.3, (g, w) => {
      ridge(g, R, w, 160, 12, T.mid);
      // 건너편 기슭의 작은 불빛들
      for (let i = 0; i < 6; i++) px(g, 40 + R() * (w - 80), 152 + R() * 6, '#f0b060');
      box(g, 0, 162, w, H - 162, S.water || '#121a2e');
      for (let i = 0; i < 160; i++) box(g, R() * w, 165 + R() * 100, 3 + R() * 10, 1, light(S.water || '#121a2e', 0.12));
    }));
    S.dyn.push({ type: 'water', y0: 163, y1: H, f: 0.3, col: S.water || '#121a2e' });
  },
  village(S, T, R, out, L) {
    skyLayers(S, T, R, out);
    out.push(layer(S, 0.1, (g, w) => ridge(g, R, w, 140, 36, T.far, { peaks: true })));
    out.push(layer(S, 0.35, (g, w) => {
      ridge(g, R, w, 168, 16, T.mid);
      for (let x = 10; x < w; x += 14 + R() * 20) pine(g, x, 172, 30 + R() * 30, dark(T.mid, 0.2), R);
    }));
    out.push(layer(S, 1, (g, w) => groundLayer(g, w, R, T, S)));
  },
  town(S, T, R, out, L) {
    skyLayers(S, T, R, out);
    out.push(layer(S, 0.12, (g, w) => ridge(g, R, w, 150, 30, T.far)));
    out.push(layer(S, 0.4, (g, w) => {
      // 멀리 보이는 지붕들
      for (let x = 0; x < w; x += 26 + R() * 18) {
        const hh = 30 + R() * 40;
        box(g, x, 180 - hh, 24, hh + 20, T.mid);
        tri(g, x - 3, 180 - hh, x + 27, 180 - hh, x + 12, 180 - hh - 12, dark(T.mid, 0.1));
        if (R() < 0.4) box(g, x + 8, 190 - hh, 5, 5, S.time === 'night' || S.time === 'dusk' ? '#c08a50' : dark(T.mid, 0.3));
      }
    }));
    out.push(layer(S, 1, (g, w) => {
      groundLayer(g, w, R, T, S);
      // 포장 돌
      for (let y = GROUND + 4; y < H; y += 6) for (let x = (y / 6) % 2 ? 0 : 6; x < w; x += 12) box(g, x, y, 10, 1, dark(S.groundCol || T.ground, 0.18));
    }));
  },
  forest(S, T, R, out, L) {
    skyLayers(S, T, R, out);
    out.push(layer(S, 0.1, (g, w) => ridge(g, R, w, 150, 30, T.far)));
    out.push(layer(S, 0.25, (g, w) => {
      for (let x = 0; x < w; x += 8 + R() * 14) (S.dead ? deadTree : (gg, RR, xx, b, h, c) => pine(gg, xx, b, h, c, RR))(g, R, x, 185, 50 + R() * 50, mix(T.far, T.mid, 0.5));
    }));
    out.push(layer(S, 0.55, (g, w) => {
      for (let x = 0; x < w; x += 18 + R() * 26) (S.dead ? deadTree : (gg, RR, xx, b, h, c) => pine(gg, xx, b, h, c, RR))(g, R, x, 196, 70 + R() * 70, T.mid);
    }));
    out.push(layer(S, 1, (g, w) => groundLayer(g, w, R, T, S)));
    S.dyn.push({ type: 'fog', y: 150, h: 60, col: S.fogCol || mix(T.sky[T.sky.length - 1][1], '#ffffff', 0.1), a: S.fogA ?? 0.22 });
  },
  mountain(S, T, R, out, L) {
    skyLayers(S, T, R, out);
    out.push(layer(S, 0.08, (g, w) => ridge(g, R, w, 150, 90, T.far, { peaks: true, rough: 1.2, cap: '#e8ecf4' })));
    out.push(layer(S, 0.3, (g, w) => ridge(g, R, w, 175, 60, T.mid, { peaks: true, rough: 1, cap2: '#c8d0dc' })));
    out.push(layer(S, 1, (g, w) => {
      groundLayer(g, w, R, T, S);
      for (let x = 0; x < w; x += 60 + R() * 80) PROPS.rocks(g, R, { x, n: 3, col: '#5a5e6a' }, [], GROUND + 4);
    }));
  },
  grey(S, T, R, out, L) {
    skyLayers(S, T, R, out);
    out.push(layer(S, 0.15, (g, w) => {
      // 거꾸로 매달린 마을의 잔상
      for (let x = 0; x < w; x += 40 + R() * 50) {
        const hh = 20 + R() * 30;
        box(g, x, 0, 26, hh, mix(T.far, T.sky[1][1], 0.4));
        tri(g, x - 4, hh, x + 30, hh, x + 13, hh + 14, mix(T.far, T.sky[1][1], 0.3));
      }
    }));
    out.push(layer(S, 0.4, (g, w) => {
      for (let x = 0; x < w; x += 30 + R() * 40) {
        const hh = 40 + R() * 60;
        box(g, x, 190 - hh, 18 + R() * 20, hh, mix(T.mid, T.sky[2][1], 0.35));
      }
    }));
    out.push(layer(S, 1, (g, w) => groundLayer(g, w, R, T, S)));
    S.dyn.push({ type: 'fog', y: 60, h: 180, col: '#d8d6dc', a: 0.3 });
    S.dyn.push({ type: 'figures' });
  },
  interior(S, T, R, out, L) {
    out.push(layer(S, 1, (g, w) => {
      const wall = S.wall || '#3a2a24';
      box(g, 0, 0, w, GROUND, wall);
      if (S.wallKind === 'stone') {
        for (let y = 0; y < GROUND; y += 8) for (let x = (y / 8) % 2 ? 0 : 8; x < w; x += 16) {
          box(g, x, y, 15, 7, R() < 0.3 ? dark(wall, 0.08) : wall);
          box(g, x, y + 7, 16, 1, dark(wall, 0.3));
          box(g, x + 15, y, 1, 8, dark(wall, 0.3));
        }
      } else if (S.wallKind === 'rich') {
        for (let x = 0; x < w; x += 24) box(g, x, 0, 12, GROUND, dark(wall, 0.08));
        box(g, 0, GROUND - 40, w, 40, dark(wall, 0.3));
        box(g, 0, GROUND - 42, w, 2, '#c8a050');
      } else {
        for (let x = 0; x < w; x += 8) box(g, x, 0, 1, GROUND, dark(wall, 0.25));
        for (let x = 0; x < w; x += 64) box(g, x, 0, 5, GROUND, dark(wall, 0.35));
        box(g, 0, 26, w, 5, dark(wall, 0.4));
      }
      const floor = S.floor || '#2a1e18';
      box(g, 0, GROUND, w, H - GROUND, floor);
      for (let y = GROUND; y < H; y += 6) box(g, 0, y, w, 1, dark(floor, 0.25));
      for (let y = GROUND; y < H; y += 6) for (let x = ((y / 6) % 3) * 20; x < w; x += 60) box(g, x, y, 1, 6, dark(floor, 0.3));
      if (S.carpet) box(g, 40, GROUND + 6, w - 80, H - GROUND - 6, S.carpet);
      box(g, 0, GROUND, w, 2, light(floor, 0.1));
    }));
  },
  chamber(S, T, R, out, L) {
    out.push(layer(S, 0, (g) => {
      gradient(g, 0, 0, W, H, [[0, '#0a0a14'], [0.6, '#1a1a2a'], [1, '#2a2838']]);
    }));
    out.push(layer(S, 1, (g, w) => {
      for (let x = 0; x < w; x += 60) PROPS.pillar(g, R, { x: x + 20, h: 200, w: 20, col: '#4a4656' }, [], GROUND);
      box(g, 0, GROUND, w, H - GROUND, '#3a3644');
      for (let y = GROUND; y < H; y += 7) box(g, 0, y, w, 1, '#2a2834');
      box(g, 0, GROUND, w, 2, '#c8a050');
    }));
    S.dyn.push({ type: 'lampcore', x: S.lampX || 240, y: 90 });
  },
};

// ───── 장면 만들기 ─────
const cache = new Map();
export function buildScene(S) {
  if (cache.has(S.id)) return cache.get(S.id);
  const T = TIMES[S.time || 'night'];
  const R = rng(S.id);
  const out = [];
  const lights = [];
  const SS = { ...S, dyn: [] };
  (THEMES[S.theme] || THEMES.village)(SS, T, R, out, lights);
  // 소품 레이어 (f = 1)
  const props = S.props || [];
  const back = props.filter((p) => !p.front), front = props.filter((p) => p.front);
  if (back.length) out.push(layer(SS, 1, (g) => back.forEach((p) => PROPS[p.t] && PROPS[p.t](g, R, p, lights, p.base || GROUND))));
  const fronts = [];
  if (front.length) fronts.push(layer(SS, 1, (g) => front.forEach((p) => PROPS[p.t] && PROPS[p.t](g, R, p, lights, p.base || GROUND))));
  for (const l of S.lights || []) lights.push(l);
  for (const p of props) if (p.t === 'campfire') SS.dyn.push({ type: 'fire', x: p.x, y: (p.base || GROUND) - 4 });
  for (const p of props) if (p.t === 'fireplace') SS.dyn.push({ type: 'fire', x: p.x, y: (p.base || GROUND) - 4, small: true });
  for (const p of props) if (p.t === 'crystal') SS.dyn.push({ type: 'lampcore', x: p.x, y: (p.base || GROUND) - 110 });
  const built = { layers: out, fronts, lights, dyn: SS.dyn, time: S.time || 'night', T };
  cache.set(S.id, built);
  return built;
}
// 조건에 따라 나타나고 사라지는 소품 (매 프레임 무대 위에 바로 그림)
export function drawProp(g, p, camX) {
  const f = PROPS[p.t];
  if (!f) return;
  g.save();
  g.translate(-Math.round(camX), 0);
  f(g, rng(p.t + p.x), p, [], p.base || GROUND);
  g.restore();
}
export function clearSceneCache() {
  cache.clear();
}

// ───── 안개 ─────
// 부드러운 안개 조각 텍스처 (색마다 한 번만 만든다)
const fogTexCache = new Map();
function fogPuff(g, x, y, rx, ry, rgb, a) {
  g.save();
  g.translate(x, y);
  g.scale(rx / ry, 1);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, ry);
  gr.addColorStop(0, `rgba(${rgb},${a})`);
  gr.addColorStop(0.45, `rgba(${rgb},${a * 0.6})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(-ry, -ry, ry * 2, ry * 2);
  g.restore();
}
function fogTextures(col) {
  let set = fogTexCache.get(col);
  if (set) return set;
  set = [];
  const R = rng('fog' + col);
  const rgb = hexToRgb(col).join(',');
  const FW = 220, FH = 96;
  for (let k = 0; k < 6; k++) {
    const [c, g] = makeCanvas(FW, FH, false);
    g.imageSmoothingEnabled = true;
    // 구불구불한 가닥을 따라 흐릿한 덩어리를 겹친다 (양 끝은 가늘게)
    const amp = 4 + R() * 8, fr = 0.6 + R() * 1.4, ph = R() * 6;
    const n = 30;
    for (let i = 0; i < n; i++) {
      const u = (i + R()) / n;
      const taper = Math.pow(Math.sin(Math.PI * u), 0.7);
      const x = 14 + u * (FW - 28);
      const y = FH / 2 + Math.sin(u * fr * Math.PI * 2 + ph) * amp * taper + (R() - 0.5) * 12;
      const rx = (12 + R() * 22) * (0.3 + 0.7 * taper);
      fogPuff(g, x, y, rx, rx * (0.38 + R() * 0.3), rgb, (0.08 + R() * 0.12) * (0.4 + 0.6 * taper));
    }
    // 바람에 결이 진 가늘고 긴 줄기
    for (let i = 0; i < 8; i++) {
      const x = 14 + (0.15 + R() * 0.7) * (FW - 28);
      fogPuff(g, x, FH / 2 + (R() - 0.5) * 18, Math.min(30 + R() * 40, x - 2, FW - 2 - x), 1.5 + R() * 2.5, rgb, 0.06 + R() * 0.08);
    }
    // 군데군데 구멍을 내서 성기게
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 16; i++) fogPuff(g, 20 + R() * (FW - 40), FH / 2 + (R() - 0.5) * 24, 5 + R() * 12, 2 + R() * 4, '0,0,0', 0.3 + R() * 0.4);
    g.globalCompositeOperation = 'source-over';
    set.push(c);
  }
  fogTexCache.set(col, set);
  return set;
}
// 안개: 바닥에 깔린 옅은 띠 위로, 조각들이 피어올랐다가 늘어지며 흩어진다
function drawFog(g, d, camX, t) {
  const tex = fogTextures(d.col);
  g.save();
  g.imageSmoothingEnabled = true;
  // 옅은 바탕 띠
  const band = g.createLinearGradient(0, d.y - d.h * 0.4, 0, d.y + d.h * 1.2);
  const rgb = hexToRgb(d.col).join(',');
  band.addColorStop(0, `rgba(${rgb},0)`);
  band.addColorStop(0.45, `rgba(${rgb},${d.a * 0.6})`);
  band.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = band;
  g.fillRect(0, d.y - d.h * 0.4, W, d.h * 1.6);
  // 떠다니는 조각
  const big = d.h / 60;
  const n = Math.round(14 + big * 8);
  const M = 260, span = W + M * 2;
  for (let i = 0; i < n; i++) {
    const P = 11 + ((i * 7) % 9);
    const life = t / P + i * 0.618;
    const cyc = Math.floor(life), ph = life - cyc;
    const R = rng(i * 7919 + cyc * 104729 + 17);
    const f = 0.45 + R() * 0.35; // 멀수록 느리게 지나간다
    const sc = (0.7 + R() * 0.7) * (0.8 + big * 0.2) * (0.7 + f * 0.6);
    const sx = sc * (0.85 + ph * 0.75), sy = sc * (1.1 - ph * 0.45); // 늙을수록 옆으로 퍼지고 얇아진다
    const img = tex[Math.floor(R() * tex.length)];
    const w = img.width * sx, h = img.height * sy;
    const x0 = R() * span, drift = (3 + R() * 6) * P;
    const x = ((((x0 + ph * drift - camX * f) % span) + span) % span) - M;
    const y = d.y + R() * d.h - ph * 6;
    const env = Math.sin(Math.PI * ph);
    g.globalAlpha = Math.min(1, d.a * 3.4 * env * (0.7 + R() * 0.5));
    if (R() < 0.5) {
      g.save();
      g.translate(x, 0);
      g.scale(-1, 1);
      g.drawImage(img, -w / 2, y - h / 2, w, h);
      g.restore();
    } else g.drawImage(img, x - w / 2, y - h / 2, w, h);
  }
  g.restore();
}

// ───── 매 프레임 그리는 움직이는 요소 ─────
export function drawDyn(g, built, camX, t, scene) {
  for (const d of built.dyn) {
    if (d.type === 'water') {
      const ox = -camX * d.f;
      for (let i = 0; i < 26; i++) {
        const y = d.y0 + 4 + ((i * 37) % (d.y1 - d.y0 - 6));
        const x = ((i * 97 + t * (6 + (i % 5))) % (W + 60)) - 30;
        g.fillStyle = 'rgba(160,180,220,0.18)';
        g.fillRect(Math.round(x), y, 6 + (i % 4) * 3, 1);
      }
      // 달빛 반사
      if (built.T.moon) {
        for (let k = 0; k < 9; k++) {
          const y = d.y0 + 3 + k * 4;
          const w = 10 - k * 0.6 + Math.sin(t * 2 + k) * 3;
          g.fillStyle = `rgba(220,226,240,${0.32 - k * 0.025})`;
          g.fillRect(Math.round(360 - w / 2 + Math.sin(t * 1.3 + k * 1.7) * 2), y, Math.round(w), 1);
        }
      }
    } else if (d.type === 'fire') {
      const x = d.x - camX, y = d.y;
      const s = d.small ? 0.7 : 1;
      for (let i = 0; i < 14; i++) {
        const ph = t * 9 + i * 1.7;
        const fx = x + Math.sin(ph) * 4 * s + (i % 5 - 2) * 2 * s;
        const fy = y - ((t * 30 + i * 9) % (20 * s));
        const k = ((t * 30 + i * 9) % (20 * s)) / (20 * s);
        g.fillStyle = k < 0.3 ? '#fff0a0' : k < 0.6 ? '#ffa040' : '#d04a20';
        const sz = Math.max(1, Math.round((1 - k) * 4 * s));
        g.fillRect(Math.round(fx), Math.round(fy), sz, sz);
      }
    } else if (d.type === 'fog') {
      drawFog(g, d, camX, t);
    } else if (d.type === 'figures') {
      // 회색 속을 떠도는 희미한 사람 형체들
      g.save();
      for (let i = 0; i < 7; i++) {
        const x = ((i * 173 - camX * 0.7 + t * 3 * ((i % 2) * 2 - 1)) % (W + 100) + W + 100) % (W + 100) - 50;
        const y = 150 + (i % 3) * 8;
        g.globalAlpha = 0.12 + 0.08 * Math.sin(t * 0.8 + i);
        g.fillStyle = '#5a5866';
        g.fillRect(Math.round(x), y, 6, 18);
        g.fillRect(Math.round(x) + 1, y - 5, 4, 5);
      }
      g.restore();
    } else if (d.type === 'lampcore') {
      const x = d.x - camX, y = d.y;
      const p = 1 + Math.sin(t * 1.7) * 0.06;
      g.save();
      g.globalAlpha = 0.9;
      g.fillStyle = '#c8d4f0';
      g.beginPath();
      g.moveTo(x, y - 60 * p);
      g.lineTo(x + 28 * p, y);
      g.lineTo(x, y + 60 * p);
      g.lineTo(x - 28 * p, y);
      g.closePath();
      g.fill();
      g.fillStyle = '#f4f8ff';
      g.beginPath();
      g.moveTo(x, y - 40 * p);
      g.lineTo(x + 16 * p, y);
      g.lineTo(x, y + 40 * p);
      g.lineTo(x - 16 * p, y);
      g.closePath();
      g.fill();
      // 안에서 맴도는 얼굴들
      g.fillStyle = 'rgba(90,100,140,0.55)';
      for (let i = 0; i < 9; i++) {
        const a = t * 0.6 + (i / 9) * Math.PI * 2;
        const fx = x + Math.cos(a) * 12, fy = y + Math.sin(a) * 34;
        g.fillRect(Math.round(fx) - 2, Math.round(fy) - 2, 4, 4);
        g.fillStyle = 'rgba(255,255,255,0.7)';
        g.fillRect(Math.round(fx) - 1, Math.round(fy) - 1, 1, 1);
        g.fillRect(Math.round(fx) + 1, Math.round(fy) - 1, 1, 1);
        g.fillStyle = 'rgba(90,100,140,0.55)';
      }
      g.restore();
    }
  }
}
