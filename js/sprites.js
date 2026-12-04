// 모든 도트 그래픽은 코드로 직접 그립니다 (외부 이미지 없음)
import { makeCanvas, mulberry32, shade, hash2 } from './util.js';

const OUT = '#2a1c1c';
export const SPR = {}; // 이름 -> {frames:[canvas], w, h}

function painter(w, h, fn, { outline = false, seed = 1 } = {}) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed * 9973 + 17);
  const g = {
    ctx,
    w,
    h,
    rnd,
    r(x, y, ww, hh, col) {
      ctx.fillStyle = col;
      ctx.fillRect(x, y, ww, hh);
    },
    p(x, y, col) {
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    },
    // 무작위 반점 텍스처
    speck(x, y, ww, hh, cols, density) {
      for (let j = 0; j < hh; j++)
        for (let i = 0; i < ww; i++)
          if (rnd() < density) {
            ctx.fillStyle = cols[Math.floor(rnd() * cols.length)];
            ctx.fillRect(x + i, y + j, 1, 1);
          }
    },
    hline(x, y, len, col) {
      ctx.fillStyle = col;
      ctx.fillRect(x, y, len, 1);
    },
    vline(x, y, len, col) {
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, len);
    },
    circle(cx, cy, rad, col) {
      ctx.fillStyle = col;
      for (let y = -rad; y <= rad; y++)
        for (let x = -rad; x <= rad; x++)
          if (x * x + y * y <= rad * rad + rad * 0.8) ctx.fillRect(cx + x, cy + y, 1, 1);
    },
  };
  fn(g);
  if (outline) addOutline(c);
  return c;
}

function addOutline(c, col = OUT) {
  const ctx = c.getContext('2d');
  const { width: w, height: h } = c;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 40;
  const marks = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) marks.push(x, y);
  ctx.fillStyle = col;
  for (let i = 0; i < marks.length; i += 2) ctx.fillRect(marks[i], marks[i + 1], 1, 1);
}

function flip(c) {
  const f = makeCanvas(c.width, c.height);
  const x = f.getContext('2d');
  x.translate(c.width, 0);
  x.scale(-1, 1);
  x.drawImage(c, 0, 0);
  return f;
}

function darken(c, alpha, col = '#140f24') {
  const f = makeCanvas(c.width, c.height);
  const x = f.getContext('2d');
  x.drawImage(c, 0, 0);
  x.globalCompositeOperation = 'source-atop';
  x.globalAlpha = alpha;
  x.fillStyle = col;
  x.fillRect(0, 0, c.width, c.height);
  return f;
}

function mask(c, fnKeep) {
  const f = makeCanvas(c.width, c.height);
  const x = f.getContext('2d');
  x.drawImage(c, 0, 0);
  const img = x.getImageData(0, 0, c.width, c.height);
  for (let y = 0; y < c.height; y++)
    for (let xx = 0; xx < c.width; xx++) if (!fnKeep(xx, y)) img.data[(y * c.width + xx) * 4 + 3] = 0;
  x.putImageData(img, 0, 0);
  return f;
}

function def(name, frames, w = 16, h = 16) {
  SPR[name] = { frames: Array.isArray(frames) ? frames : [frames], w, h };
}

const VAR = 4; // 타일 변형 개수

// ───────────────────────── 타일 (전경 블록) ─────────────────────────
const W = { base: '#9a643e', light: '#bb8152', dark: '#6b4128', deep: '#4a2c1c' };

function tileSet(name, fn) {
  const frames = [];
  for (let v = 0; v < VAR; v++) frames.push(painter(16, 16, fn, { seed: name.length * 31 + v * 7 + 3 }));
  def(name, frames);
}

function buildTiles() {
  tileSet('dirt', (g) => {
    g.r(0, 0, 16, 16, '#7a4f33');
    g.speck(0, 0, 16, 16, ['#6a4329', '#8a5c3c', '#5c3923'], 0.25);
    g.speck(0, 0, 16, 16, ['#9a9090', '#7d7373'], 0.015);
  });
  tileSet('grass', (g) => {
    g.r(0, 0, 16, 16, '#7a4f33');
    g.speck(0, 4, 16, 12, ['#6a4329', '#8a5c3c', '#5c3923'], 0.25);
    g.r(0, 0, 16, 4, '#5fae3a');
    g.hline(0, 0, 16, '#86cf4f');
    for (let x = 0; x < 16; x++) {
      const d = Math.floor(g.rnd() * 3);
      g.vline(x, 4, d, g.rnd() < 0.5 ? '#4c9230' : '#5fae3a');
      if (g.rnd() < 0.25) g.p(x, 1, '#9fe066');
    }
  });
  tileSet('stone', (g) => {
    g.r(0, 0, 16, 16, '#7c7f8a');
    g.speck(0, 0, 16, 16, ['#6c6f7a', '#8f93a0', '#5d606b'], 0.3);
    for (let i = 0; i < 2; i++) {
      let x = Math.floor(g.rnd() * 14), y = Math.floor(g.rnd() * 14);
      for (let k = 0; k < 5; k++) {
        g.p(x, y, '#4b4d57');
        x += g.rnd() < 0.5 ? 1 : 0;
        y += 1;
      }
    }
  });
  tileSet('bedrock', (g) => {
    g.r(0, 0, 16, 16, '#35323d');
    g.speck(0, 0, 16, 16, ['#2a2731', '#45414f', '#1e1c24'], 0.4);
  });
  tileSet('plank', (g) => {
    for (let r = 0; r < 4; r++) {
      const y = r * 4;
      const c = r % 2 ? '#a96e43' : '#b47a4c';
      g.r(0, y, 16, 4, c);
      g.hline(0, y, 16, shade(c, 0.15));
      g.hline(0, y + 3, 16, '#6b4128');
      const seam = (r * 7 + Math.floor(g.rnd() * 4)) % 16;
      g.vline(seam, y, 3, '#6b4128');
      g.speck(0, y + 1, 16, 2, ['#9a643e', '#bf8858'], 0.15);
    }
    g.p(2, 1, '#4a2c1c');
    g.p(13, 9, '#4a2c1c');
  });
  tileSet('log', (g) => {
    for (let r = 0; r < 2; r++) {
      const y = r * 8;
      g.r(0, y, 16, 8, '#7d5233');
      g.hline(0, y + 1, 16, '#996640');
      g.hline(0, y + 2, 16, '#a8734a');
      g.hline(0, y + 5, 16, '#6a4429');
      g.hline(0, y + 6, 16, '#56361f');
      g.hline(0, y + 7, 16, '#3e2716');
      g.speck(0, y + 2, 16, 3, ['#8a5a38', '#6a4429'], 0.2);
    }
  });
  tileSet('brick', (g) => {
    g.r(0, 0, 16, 16, '#d7c4b0');
    for (let r = 0; r < 4; r++) {
      const y = r * 4;
      const off = r % 2 ? 4 : 0;
      for (let b = -1; b < 3; b++) {
        const x = b * 8 + off;
        const col = ['#b04a3a', '#a3443a', '#bc5442', '#9c3e33'][Math.floor(g.rnd() * 4)];
        g.r(x + 1, y, 7, 3, col);
        g.hline(x + 1, y, 7, shade(col, 0.15));
        g.p(x + 2 + Math.floor(g.rnd() * 5), y + 1 + Math.floor(g.rnd() * 2), shade(col, -0.2));
      }
    }
  });
  tileSet('stonebrick', (g) => {
    g.r(0, 0, 16, 16, '#5e606a');
    for (let r = 0; r < 2; r++) {
      const off = r ? 4 : 0;
      for (let b = -1; b < 2; b++) {
        const x = b * 8 + off, y = r * 8;
        const col = ['#9a9ca8', '#8e909c', '#a4a6b2'][Math.floor(g.rnd() * 3)];
        g.r(x + 1, y + 1, 7, 6, col);
        g.hline(x + 1, y + 1, 7, shade(col, 0.2));
        g.vline(x + 1, y + 1, 6, shade(col, 0.1));
        g.speck(x + 2, y + 2, 5, 4, [shade(col, -0.12)], 0.2);
      }
    }
  });
  tileSet('plaster', (g) => {
    g.r(0, 0, 16, 16, '#efe3c8');
    g.speck(0, 0, 16, 16, ['#e4d6b8', '#f6ecd6'], 0.25);
  });
  tileSet('timber', (g) => {
    g.r(0, 0, 16, 16, '#efe3c8');
    g.speck(0, 0, 16, 16, ['#e4d6b8', '#f6ecd6'], 0.2);
    g.r(0, 0, 16, 2, '#5c3a26');
    g.r(0, 14, 16, 2, '#5c3a26');
    g.r(7, 0, 2, 16, '#5c3a26');
    for (let i = 0; i < 12; i++) g.r(1 + Math.floor(i / 2) - 0, 2 + i, 2, 1, '#6b4128');
  });
  tileSet('marble', (g) => {
    g.r(0, 0, 16, 16, '#f2f0f4');
    g.speck(0, 0, 16, 16, ['#e6e3ea', '#fafafc'], 0.3);
    let x = Math.floor(g.rnd() * 16), y = 0;
    while (y < 16) {
      g.p(x, y, '#c4c0cc');
      x = (x + (g.rnd() < 0.5 ? -1 : 1) + 16) % 16;
      y++;
    }
    g.hline(0, 15, 16, '#d8d4de');
  });
  tileSet('floorboard', (g) => {
    for (let c = 0; c < 4; c++) {
      const col = ['#7a4a2a', '#84512e', '#6e4225', '#8a5632'][(c + Math.floor(g.rnd() * 2)) % 4];
      g.r(c * 4, 0, 4, 16, col);
      g.vline(c * 4, 0, 16, shade(col, -0.25));
      g.speck(c * 4 + 1, 0, 3, 16, [shade(col, 0.1), shade(col, -0.1)], 0.15);
      const s = Math.floor(g.rnd() * 14) + 1;
      g.hline(c * 4, s, 4, shade(col, -0.25));
    }
    g.hline(0, 0, 16, '#b07a4f');
  });
  tileSet('glass', (g) => {
    g.r(0, 0, 16, 16, 'rgba(170,220,255,0.35)');
    g.r(0, 0, 16, 1, '#dff3ff');
    g.r(0, 15, 16, 1, '#86b4d6');
    g.r(0, 0, 1, 16, '#dff3ff');
    g.r(15, 0, 1, 16, '#86b4d6');
    for (let i = 0; i < 5; i++) g.p(3 + i, 7 - i, 'rgba(255,255,255,0.8)');
    for (let i = 0; i < 3; i++) g.p(8 + i, 12 - i, 'rgba(255,255,255,0.6)');
  });
  tileSet('chimney', (g) => {
    g.r(0, 0, 16, 16, '#cbb8a4');
    for (let r = 0; r < 4; r++) {
      const off = r % 2 ? 3 : 0;
      for (let b = -1; b < 3; b++) g.r(b * 6 + off + 1, r * 4, 5, 3, ['#8e3d32', '#9c4536'][Math.floor(g.rnd() * 2)]);
    }
  });

  // 지붕 (모양 변형: full / L(/) / R(\) / peak)
  const roofCols = {
    roofRed: ['#c4473a', '#9e3429', '#e06a55'],
    roofBlue: ['#3f6fb8', '#2f5590', '#6593d6'],
    roofGreen: ['#3f8f55', '#2e6d40', '#64b574'],
    roofWood: ['#8a5a36', '#6a4227', '#a8744a'],
    roofStraw: ['#d6b35a', '#b48f3e', '#ecd384'],
    roofSlate: ['#55576a', '#3f4152', '#727590'],
  };
  for (const [name, [b, d, l]] of Object.entries(roofCols)) {
    const frames = { full: [], L: [], R: [], peak: [] };
    for (let v = 0; v < VAR; v++) {
      const full = painter(16, 16, (g) => {
        g.r(0, 0, 16, 16, d);
        for (let r = 0; r < 4; r++) {
          const off = r % 2 ? 2 : 0;
          for (let s = -1; s < 4; s++) {
            const x = s * 4 + off;
            const c = g.rnd() < 0.2 ? shade(b, -0.08) : b;
            g.r(x, r * 4, 4, 3, c);
            g.hline(x, r * 4 + 2, 4, d);
            g.p(x, r * 4 + 2, shade(d, -0.2));
            g.hline(x + 1, r * 4, 2, l);
          }
        }
      }, { seed: v * 13 + name.length });
      frames.full.push(full);
      const trim = name === 'roofStraw' ? '#8f6a28' : '#f3ead9';
      const L = mask(full, (x, y) => x + y >= 15);
      const lx = L.getContext('2d');
      lx.fillStyle = trim;
      for (let i = 0; i < 16; i++) lx.fillRect(i, 15 - i, 1, 1);
      lx.fillStyle = shade(trim, -0.3);
      for (let i = 1; i < 16; i++) lx.fillRect(i, 16 - i, 1, 1);
      frames.L.push(L);
      frames.R.push(flip(L));
      const P = mask(full, (x, y) => y >= Math.abs(x - 7.5) - 0.5);
      const px = P.getContext('2d');
      px.fillStyle = trim;
      for (let x = 0; x < 16; x++) px.fillRect(x, Math.round(Math.abs(x - 7.5) - 0.5), 1, 1);
      frames.P = frames.peak;
      frames.peak.push(P);
    }
    def(name, frames.full);
    def(name + '_L', frames.L);
    def(name + '_R', frames.R);
    def(name + '_P', frames.peak);
  }

  // 창문 블록 (낮 / 밤 불빛)
  const windowDraw = (kind, lit) => (g) => {
    const frame = kind === 'white' ? '#f4efe6' : '#8a5a36';
    const frameD = kind === 'white' ? '#c9c0b0' : '#5c3a26';
    const glass = lit ? '#ffd877' : 'rgba(150,205,240,0.55)';
    const glass2 = lit ? '#ffe9a8' : 'rgba(220,245,255,0.8)';
    if (kind === 'round') {
      g.circle(8, 8, 7, frame);
      g.circle(8, 8, 5, lit ? '#ffd877' : '#9fd3f2');
      if (!lit) g.circle(8, 8, 5, 'rgba(0,0,0,0)');
      g.ctx.clearRect(0, 0, 0, 0);
      g.vline(8, 3, 11, frameD);
      g.hline(3, 8, 11, frameD);
      if (!lit) {
        g.p(5, 5, '#fff');
        g.p(6, 4, '#fff');
      } else g.p(5, 5, '#fff6d0');
      return;
    }
    if (kind === 'arch') {
      g.r(1, 4, 14, 12, frame);
      g.r(3, 2, 10, 2, frame);
      g.r(5, 1, 6, 1, frame);
      g.r(3, 5, 10, 9, glass);
      g.r(4, 4, 8, 1, glass);
      g.r(5, 3, 6, 1, glass);
      g.vline(8, 3, 11, frameD);
      g.hline(3, 9, 10, frameD);
      g.r(1, 14, 14, 2, frameD);
      g.p(5, 6, glass2);
      g.p(6, 5, glass2);
      return;
    }
    if (kind === 'stained') {
      g.r(1, 1, 14, 15, '#3b2a3a');
      const cols = lit ? ['#ffcf6a', '#ff9a6a', '#ffe38a', '#ffb3d0'] : ['#c44a6a', '#3f78c8', '#e0b840', '#4aa06a', '#9a5ac8'];
      for (let y = 0; y < 6; y++)
        for (let x = 0; x < 6; x++) g.r(2 + x * 2, 2 + y * 2, 2, 2, cols[(x * 3 + y * 5 + (x ^ y)) % cols.length]);
      g.vline(8, 2, 12, '#3b2a3a');
      g.hline(2, 8, 12, '#3b2a3a');
      g.r(1, 14, 14, 2, '#5c3a26');
      return;
    }
    g.r(0, 0, 16, 16, frame);
    g.r(2, 2, 12, 11, glass);
    g.vline(7, 2, 11, frameD);
    g.vline(8, 2, 11, frame);
    g.hline(2, 7, 12, frame);
    g.r(0, 13, 16, 3, frameD);
    g.hline(0, 13, 16, shade(frame, 0.15));
    g.hline(0, 0, 16, shade(frame, 0.2));
    if (kind === 'curtain') {
      const c = '#d65a7a', cd = '#a83d5c';
      g.r(2, 2, 3, 11, c);
      g.r(11, 2, 3, 11, c);
      g.vline(3, 2, 11, cd);
      g.vline(12, 2, 11, cd);
      g.r(2, 2, 12, 2, cd);
    }
    if (!lit) {
      g.p(3, 3, glass2);
      g.p(4, 4, glass2);
      g.p(9, 3, glass2);
    }
  };
  for (const [name, kind] of [['window', 'wood'], ['windowWhite', 'white'], ['windowArch', 'arch'], ['windowRound', 'round'], ['windowCurtain', 'curtain'], ['windowStained', 'stained']]) {
    def(name, painter(16, 16, windowDraw(kind, false)));
    def(name + '_lit', painter(16, 16, windowDraw(kind, true)));
  }

  // 사다리 (투명 배경)
  def('ladder', painter(16, 16, (g) => {
    g.r(2, 0, 2, 16, '#8a5a36');
    g.r(12, 0, 2, 16, '#8a5a36');
    g.vline(2, 0, 16, '#b07a4f');
    g.vline(12, 0, 16, '#b07a4f');
    for (const y of [2, 7, 12]) {
      g.r(4, y, 8, 2, '#a06a40');
      g.hline(4, y + 1, 8, '#6b4128');
    }
  }));
  def('platform', painter(16, 16, (g) => {
    g.r(0, 0, 16, 4, '#a96e43');
    g.hline(0, 0, 16, '#c99260');
    g.hline(0, 3, 16, '#5c3a26');
    g.r(2, 4, 2, 3, '#6b4128');
    g.r(12, 4, 2, 3, '#6b4128');
  }));
}

// ───────────────────────── 배경벽 ─────────────────────────
function buildBackWalls() {
  const bw = (name, fn) => {
    const frames = [];
    for (let v = 0; v < VAR; v++) frames.push(darken(painter(16, 16, fn, { seed: v * 5 + name.length }), 0.38));
    def(name, frames);
  };
  bw('backDirt', (g) => {
    g.r(0, 0, 16, 16, '#5a3a26');
    g.speck(0, 0, 16, 16, ['#4b301f', '#64422c'], 0.3);
  });
  bw('backWood', (g) => {
    for (let c = 0; c < 4; c++) {
      const col = c % 2 ? '#8e5c38' : '#996440';
      g.r(c * 4, 0, 4, 16, col);
      g.vline(c * 4 + 3, 0, 16, '#5c3a26');
      g.speck(c * 4, 0, 3, 16, [shade(col, 0.1), shade(col, -0.1)], 0.12);
    }
  });
  bw('backBrick', (g) => {
    g.r(0, 0, 16, 16, '#b8a490');
    for (let r = 0; r < 4; r++) {
      const off = r % 2 ? 4 : 0;
      for (let b = -1; b < 3; b++) g.r(b * 8 + off + 1, r * 4, 7, 3, ['#a04a3a', '#934236', '#a95040'][Math.floor(g.rnd() * 3)]);
    }
  });
  bw('backStone', (g) => {
    g.r(0, 0, 16, 16, '#4e505a');
    for (let r = 0; r < 2; r++)
      for (let b = -1; b < 2; b++) g.r(b * 8 + (r ? 4 : 0) + 1, r * 8 + 1, 7, 6, ['#80828e', '#787a86'][Math.floor(g.rnd() * 2)]);
  });
  bw('wpYellow', (g) => {
    g.r(0, 0, 16, 16, '#f2d98a');
    for (let y = 2; y < 16; y += 8) for (let x = 2; x < 16; x += 8) {
      g.p(x + 1, y, '#e6b84e');
      g.p(x, y + 1, '#e6b84e');
      g.p(x + 2, y + 1, '#e6b84e');
      g.p(x + 1, y + 2, '#e6b84e');
      g.p(x + 1, y + 1, '#f7eec4');
    }
  });
  bw('wpBlue', (g) => {
    g.r(0, 0, 16, 16, '#9cc8e6');
    for (let y = 0; y < 16; y += 4) for (let x = (y / 4) % 2 ? 2 : 0; x < 16; x += 4) g.p(x + 1, y + 1, '#d8ecf8');
  });
  bw('wpPink', (g) => {
    g.r(0, 0, 16, 16, '#f2b8c6');
    const f = (x, y) => {
      g.p(x, y - 1, '#e07a96');
      g.p(x - 1, y, '#e07a96');
      g.p(x + 1, y, '#e07a96');
      g.p(x, y + 1, '#e07a96');
      g.p(x, y, '#fff2a8');
    };
    f(4, 4);
    f(12, 11);
  });
  bw('wpStripe', (g) => {
    for (let x = 0; x < 16; x++) g.vline(x, 0, 16, x % 8 < 4 ? '#a6cf8e' : '#d9ecc4');
  });
  bw('wpCheck', (g) => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) g.r(x * 4, y * 4, 4, 4, (x + y) % 2 ? '#e9d3b6' : '#c99f74');
  });
  bw('backTile', (g) => {
    g.r(0, 0, 16, 16, '#b9c7cf');
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      g.r(x * 8 + 1, y * 8 + 1, 7, 7, '#eef6fa');
      g.p(x * 8 + 2, y * 8 + 2, '#ffffff');
    }
  });
  bw('wpPurple', (g) => {
    g.r(0, 0, 16, 16, '#b9a2d8');
    for (let y = 0; y < 16; y += 8) {
      g.hline(0, y + 3, 16, '#a68cc8');
      for (let x = 0; x < 16; x += 4) g.p(x + ((y / 8) % 2) * 2, y + 6, '#d9ccef');
    }
  });
  bw('wpMint', (g) => {
    g.r(0, 0, 16, 16, '#a8e0cc');
    for (let i = 0; i < 16; i++) g.p(i, (i * 2) % 16, '#c9eee0');
    for (let i = 0; i < 16; i++) g.p((i + 8) % 16, (i * 2 + 1) % 16, '#8ccdb6');
  });
}

// ───────────────────────── 오브젝트 ─────────────────────────
function obj(name, w, h, fn, frames = 1) {
  const fr = [];
  for (let f = 0; f < frames; f++) fr.push(painter(w * 16, h * 16, (g) => fn(g, f), { outline: true, seed: f + 1 }));
  def(name, fr, w * 16, h * 16);
}

function buildObjects() {
  const wood = '#a06a40', woodL = '#c58c58', woodD = '#6b4128';
  // 침대
  const bed = (blanket) => (g) => {
    g.r(1, 3, 3, 12, woodD);
    g.r(1, 3, 3, 1, woodL);
    g.r(28, 8, 3, 7, woodD);
    g.r(4, 10, 24, 3, wood);
    g.r(4, 7, 24, 3, '#f1ebe0');
    g.r(4, 6, 7, 3, '#ffffff');
    g.hline(4, 8, 7, '#d8d0c4');
    g.r(11, 6, 17, 4, blanket);
    g.hline(11, 6, 17, shade(blanket, 0.3));
    g.vline(11, 6, 4, shade(blanket, -0.25));
    g.hline(12, 8, 15, shade(blanket, -0.12));
    g.r(4, 13, 2, 2, woodD);
    g.r(26, 13, 2, 2, woodD);
  };
  obj('bedRed', 2, 1, bed('#d0484f'));
  obj('bedBlue', 2, 1, bed('#4a7cd0'));
  obj('bedGreen', 2, 1, bed('#4ea86a'));
  obj('bunkBed', 2, 2, (g) => {
    g.r(1, 2, 2, 29, woodD);
    g.r(29, 2, 2, 29, woodD);
    for (const y of [8, 24]) {
      g.r(3, y + 2, 26, 3, wood);
      g.r(3, y - 1, 26, 3, '#f1ebe0');
      g.r(3, y - 2, 6, 3, '#fff');
      g.r(9, y - 2, 20, 4, y === 8 ? '#e0a040' : '#5a9ad0');
      g.hline(9, y - 2, 20, shade(y === 8 ? '#e0a040' : '#5a9ad0', 0.3));
    }
    for (let y = 12; y < 22; y += 3) g.hline(25, y, 4, woodL);
    g.vline(25, 11, 12, woodD);
  });
  obj('chair', 1, 1, (g) => {
    g.r(3, 2, 2, 13, woodD);
    g.r(3, 2, 2, 1, woodL);
    g.r(3, 8, 9, 2, wood);
    g.hline(3, 8, 9, woodL);
    g.r(10, 10, 2, 5, woodD);
    g.r(4, 4, 1, 3, wood);
  });
  obj('table', 2, 1, (g) => {
    g.r(1, 5, 30, 2, woodL);
    g.r(1, 7, 30, 1, woodD);
    g.r(2, 8, 28, 2, wood);
    g.r(3, 10, 2, 5, woodD);
    g.r(27, 10, 2, 5, woodD);
    g.r(10, 3, 4, 2, '#f2f2f2');
    g.p(11, 2, '#d04848');
    g.r(19, 4, 6, 1, '#e8e0d0');
  });
  obj('sofa', 2, 1, (g) => {
    const c = '#6a8fd0', cd = '#4a6ab0', cl = '#8eb0e8';
    g.r(3, 3, 26, 7, cd);
    g.hline(3, 3, 26, cl);
    g.r(1, 6, 4, 8, c);
    g.r(27, 6, 4, 8, c);
    g.hline(1, 6, 4, cl);
    g.hline(27, 6, 4, cl);
    g.r(5, 9, 22, 4, c);
    g.hline(5, 9, 22, cl);
    g.vline(16, 9, 4, cd);
    g.r(2, 14, 2, 1, woodD);
    g.r(28, 14, 2, 1, woodD);
    g.r(5, 13, 22, 1, cd);
  });
  obj('bookshelf', 1, 2, (g) => {
    g.r(1, 1, 14, 30, woodD);
    g.r(2, 2, 12, 28, '#3e2716');
    const cols = ['#c44a4a', '#4a7cc4', '#e0b040', '#4aa060', '#9a5ac8', '#e07a3a', '#e8e0d0'];
    for (let s = 0; s < 3; s++) {
      const y = 2 + s * 9;
      let x = 2;
      while (x < 13) {
        const bw = 1 + Math.floor(g.rnd() * 2);
        const bh = 5 + Math.floor(g.rnd() * 3);
        g.r(x, y + 8 - bh, bw, bh, cols[Math.floor(g.rnd() * cols.length)]);
        x += bw + (g.rnd() < 0.2 ? 1 : 0);
      }
      g.r(2, y + 8, 12, 1, wood);
    }
    g.hline(1, 1, 14, woodL);
  });
  obj('dresser', 1, 1, (g) => {
    g.r(1, 4, 14, 11, wood);
    g.hline(1, 4, 14, woodL);
    g.r(2, 6, 12, 3, woodL);
    g.r(2, 10, 12, 3, woodL);
    g.r(7, 7, 2, 1, woodD);
    g.r(7, 11, 2, 1, woodD);
    g.r(2, 14, 2, 1, woodD);
    g.r(12, 14, 2, 1, woodD);
  });
  obj('wardrobe', 1, 2, (g) => {
    g.r(1, 2, 14, 28, wood);
    g.hline(1, 2, 14, woodL);
    g.vline(8, 3, 26, woodD);
    g.r(3, 5, 4, 10, woodL);
    g.r(9, 5, 4, 10, woodL);
    g.r(3, 18, 4, 9, woodL);
    g.r(9, 18, 4, 9, woodL);
    g.p(7, 16, '#e8c060');
    g.p(9, 16, '#e8c060');
    g.r(2, 30, 2, 1, woodD);
    g.r(12, 30, 2, 1, woodD);
  });
  obj('desk', 2, 1, (g) => {
    g.r(1, 5, 30, 2, woodL);
    g.r(1, 7, 30, 1, woodD);
    g.r(20, 8, 10, 7, wood);
    g.r(21, 9, 8, 2, woodL);
    g.r(21, 12, 8, 2, woodL);
    g.p(25, 10, woodD);
    g.p(25, 13, woodD);
    g.r(2, 8, 2, 7, woodD);
  });
  obj('piano', 2, 2, (g) => {
    const b = '#2c2630', bl = '#4a4252';
    g.r(2, 4, 28, 26, b);
    g.hline(2, 4, 28, bl);
    g.r(4, 7, 24, 7, '#3a3240');
    g.r(3, 16, 26, 4, '#f4f0ea');
    for (let x = 4; x < 28; x += 2) g.vline(x, 16, 4, '#c8c0b8');
    for (let x = 5; x < 28; x += 4) g.r(x, 16, 1, 2, b);
    g.r(3, 20, 26, 2, bl);
    g.r(4, 22, 2, 9, b);
    g.r(26, 22, 2, 9, b);
    g.r(8, 2, 6, 3, '#f4f0ea');
    g.hline(9, 3, 4, '#555');
  });
  obj('fireplace', 2, 2, (g, f) => {
    const s = '#9a9ca8', sd = '#6c6e7a';
    g.r(1, 4, 30, 27, s);
    g.r(0, 3, 32, 3, '#7a4a2a');
    g.hline(0, 3, 32, '#a06a40');
    for (let y = 7; y < 31; y += 4) for (let x = 1 + ((y / 4) % 2) * 3; x < 31; x += 6) g.r(x, y, 1, 3, sd);
    g.r(7, 12, 18, 19, '#2a1c1c');
    g.r(8, 13, 16, 18, '#3a2424');
    // 장작
    g.r(9, 27, 14, 2, '#6b4128');
    g.r(11, 25, 10, 2, '#7d5233');
    // 불꽃
    const fl = f ? [0, 2, 1, 3, 1, 2, 0] : [1, 3, 2, 1, 3, 1, 1];
    for (let i = 0; i < 7; i++) {
      const hgt = 5 + fl[i] * 2;
      g.r(10 + i * 2, 25 - hgt, 2, hgt, '#e0582a');
      g.r(10 + i * 2, 25 - hgt + 3, 2, hgt - 3, '#f5a030');
      if (hgt > 7) g.r(10 + i * 2, 25 - hgt + 6, 2, hgt - 6, '#ffe070');
    }
  }, 2);
  obj('tv', 1, 1, (g, f) => {
    g.r(1, 3, 14, 9, '#2a2630');
    g.r(2, 4, 12, 7, f ? '#58a8e8' : '#5ec070');
    g.p(3, 5, '#fff');
    g.r(f ? 5 : 8, 7, 3, 3, f ? '#f0d050' : '#f07070');
    g.r(6, 12, 4, 1, '#3a3640');
    g.r(4, 13, 8, 2, '#3a3640');
  }, 2);
  obj('computer', 1, 1, (g, f) => {
    g.r(2, 3, 12, 8, '#e0dcd4');
    g.r(3, 4, 10, 6, f ? '#2a5ab0' : '#1e3e80');
    g.hline(4, 5, 5, '#9fd0ff');
    g.hline(4, 7, 7, '#9fd0ff');
    g.r(7, 11, 2, 2, '#c8c4bc');
    g.r(4, 13, 8, 2, '#c8c4bc');
  }, 2);
  obj('counter', 1, 1, (g) => {
    g.r(0, 4, 16, 2, '#d8d4cc');
    g.hline(0, 4, 16, '#f4f0ea');
    g.r(1, 6, 14, 9, '#e8dcc8');
    g.r(2, 7, 12, 7, '#d8c8ac');
    g.r(10, 9, 2, 1, '#7a6a5a');
  });
  obj('stove', 1, 1, (g, f) => {
    g.r(1, 3, 14, 12, '#eceae6');
    g.r(1, 3, 14, 2, '#3a3640');
    g.p(4, 3, f ? '#f05030' : '#5a5660');
    g.p(11, 3, '#5a5660');
    g.r(3, 7, 10, 6, '#3a3640');
    g.r(4, 8, 8, 4, f ? '#7a3a2a' : '#4a4652');
    g.hline(3, 6, 10, '#9a98a0');
    g.r(2, 1, 5, 2, '#5a5660');
    g.p(7, 1, '#5a5660');
  }, 2);
  obj('fridge', 1, 2, (g) => {
    g.r(1, 1, 14, 30, '#eef2f4');
    g.vline(14, 1, 30, '#c8d0d6');
    g.hline(1, 11, 14, '#b0b8c0');
    g.r(11, 4, 1, 5, '#9aa4ac');
    g.r(11, 14, 1, 8, '#9aa4ac');
    g.r(3, 15, 3, 3, '#e8605a');
    g.r(6, 17, 2, 2, '#f0c040');
  });
  obj('sink', 1, 1, (g) => {
    g.r(0, 6, 16, 2, '#d8d4cc');
    g.r(1, 8, 14, 7, '#e8dcc8');
    g.r(2, 9, 12, 5, '#d8c8ac');
    g.r(3, 5, 10, 1, '#a8b8c4');
    g.r(7, 1, 2, 5, '#a8b0b8');
    g.r(8, 1, 3, 1, '#a8b0b8');
    g.p(10, 2, '#a8b0b8');
  });
  obj('toilet', 1, 1, (g) => {
    g.r(2, 2, 5, 8, '#f4f6f8');
    g.vline(6, 2, 8, '#c8d0d6');
    g.r(3, 9, 11, 3, '#f4f6f8');
    g.hline(3, 9, 11, '#ffffff');
    g.r(5, 12, 6, 3, '#e4e8ec');
    g.p(3, 4, '#a8b0b8');
  });
  obj('bathtub', 2, 1, (g) => {
    g.r(2, 6, 28, 7, '#f4f6f8');
    g.hline(1, 5, 30, '#ffffff');
    g.r(4, 6, 24, 2, '#8ccae8');
    g.p(8, 4, '#d8f0ff');
    g.p(12, 3, '#d8f0ff');
    g.p(14, 4, '#ffffff');
    g.vline(29, 1, 5, '#a8b0b8');
    g.r(26, 1, 3, 1, '#a8b0b8');
    g.r(4, 13, 2, 2, '#c8a040');
    g.r(26, 13, 2, 2, '#c8a040');
    g.hline(2, 12, 28, '#c8d0d6');
  });
  obj('basin', 1, 1, (g) => {
    g.r(2, 4, 12, 3, '#f4f6f8');
    g.hline(2, 4, 12, '#fff');
    g.r(4, 5, 8, 1, '#8ccae8');
    g.r(6, 7, 4, 8, '#e4e8ec');
    g.r(7, 2, 2, 2, '#a8b0b8');
  });
  obj('mirror', 1, 1, (g) => {
    g.r(3, 1, 10, 13, '#c8a040');
    g.r(4, 2, 8, 11, '#bfe4f4');
    g.p(5, 3, '#fff');
    g.p(6, 4, '#fff');
    g.p(5, 5, '#fff');
  });
  // 조명
  obj('torch', 1, 1, (g, f) => {
    g.r(7, 7, 2, 7, '#7d5233');
    g.r(6, 6, 4, 2, '#5a5660');
    g.r(6, f ? 2 : 3, 4, f ? 4 : 3, '#f08a30');
    g.r(7, f ? 3 : 4, 2, 2, '#ffe070');
  }, 2);
  obj('floorLamp', 1, 2, (g) => {
    g.r(3, 3, 10, 7, '#f0e0b0');
    g.hline(3, 3, 10, '#fff4d0');
    g.r(4, 2, 8, 1, '#f0e0b0');
    g.r(6, 10, 4, 1, '#ffd860');
    g.r(7, 11, 2, 18, '#4a4252');
    g.r(4, 29, 8, 2, '#4a4252');
  });
  obj('ceilingLamp', 1, 1, (g) => {
    g.r(7, 0, 2, 6, '#4a4252');
    g.r(3, 6, 10, 4, '#e8d070');
    g.hline(3, 6, 10, '#fff0a0');
    g.r(6, 10, 4, 2, '#fffbe0');
  });
  obj('candle', 1, 1, (g, f) => {
    g.r(4, 12, 8, 2, '#c8a040');
    g.r(6, 7, 4, 5, '#f4ecd8');
    g.p(8, 6, '#3a3030');
    g.r(7, f ? 3 : 4, 2, f ? 3 : 2, '#ffb030');
    g.p(7, 5, '#fff0a0');
  }, 2);
  obj('chandelier', 2, 1, (g, f) => {
    g.r(15, 0, 2, 4, '#c8a040');
    g.r(5, 6, 22, 2, '#e0b850');
    g.r(13, 4, 6, 4, '#e0b850');
    for (const x of [5, 11, 19, 25]) {
      g.r(x, 3, 2, 3, '#f4ecd8');
      g.r(x, f && x % 2 ? 0 : 1, 2, 2, '#ffd050');
      g.r(x - 1, 8, 4, 2, '#c8a040');
    }
    g.r(14, 9, 4, 3, '#bfe8ff');
  }, 2);
  obj('streetLamp', 1, 3, (g) => {
    g.r(7, 10, 2, 36, '#3a3a44');
    g.r(5, 44, 6, 3, '#3a3a44');
    g.r(3, 2, 10, 2, '#3a3a44');
    g.r(4, 4, 8, 6, '#ffe8a0');
    g.vline(8, 4, 6, '#d8c070');
    g.r(5, 10, 6, 1, '#3a3a44');
    g.r(6, 0, 4, 2, '#3a3a44');
  });
  // 장식
  obj('plant', 1, 1, (g) => {
    g.r(4, 10, 8, 5, '#c06a3a');
    g.hline(3, 10, 10, '#d8804a');
    g.r(5, 14, 6, 1, '#904a2a');
    const l = '#4ea84a', ld = '#367a36';
    g.r(7, 3, 2, 7, ld);
    g.r(3, 4, 4, 3, l);
    g.r(9, 2, 4, 3, l);
    g.r(4, 7, 3, 2, ld);
    g.r(9, 6, 4, 3, l);
    g.p(6, 2, l);
  });
  obj('bigPlant', 1, 2, (g) => {
    g.r(3, 24, 10, 7, '#e4e0d8');
    g.hline(2, 24, 12, '#ffffff');
    g.r(7, 12, 2, 12, '#367a36');
    const l = '#4ea84a', ld = '#367a36', ll = '#78c860';
    for (const [x, y, w, h, c] of [[2, 4, 5, 4, l], [9, 2, 5, 5, l], [1, 11, 6, 3, ld], [9, 9, 6, 4, l], [4, 16, 4, 3, ld], [9, 16, 5, 3, l], [6, 1, 4, 4, ll]]) g.r(x, y, w, h, c);
  });
  obj('painting', 1, 1, (g) => {
    g.r(1, 2, 14, 11, '#c8a040');
    g.r(2, 3, 12, 9, '#8ccae8');
    g.r(2, 8, 12, 4, '#5ab05a');
    g.r(5, 6, 4, 3, '#3e8a48');
    g.r(10, 4, 2, 2, '#ffe070');
    g.hline(1, 2, 14, '#e8c860');
  });
  obj('painting2', 1, 1, (g) => {
    g.r(1, 1, 14, 13, '#5c3a26');
    g.r(2, 2, 12, 11, '#f0e8d8');
    g.circle(8, 7, 3, '#e8b090');
    g.r(5, 10, 6, 3, '#4a6ab0');
    g.r(5, 3, 6, 2, '#5c3a26');
  });
  obj('clock', 1, 1, (g, f) => {
    g.circle(8, 7, 6, '#7d5233');
    g.circle(8, 7, 5, '#f8f4ea');
    g.vline(8, 3, 4, '#2a2630');
    if (f) g.hline(8, 7, 4, '#2a2630');
    else g.vline(8, 7, 4, '#d04848');
    g.p(8, 7, '#2a2630');
  }, 2);
  obj('aquarium', 2, 1, (g, f) => {
    g.r(2, 3, 28, 10, '#6cc0e8');
    g.r(2, 3, 28, 2, '#a8e0f8');
    g.r(2, 11, 28, 2, '#e0c890');
    g.r(1, 13, 30, 2, '#3a3640');
    g.vline(5, 7, 4, '#3e8a48');
    g.vline(6, 6, 5, '#4ea84a');
    const fx = f ? 12 : 16;
    g.r(fx, 6, 3, 2, '#f08a30');
    g.p(fx + (f ? -1 : 3), 6, '#f08a30');
    g.r(22 - (f ? 2 : 0), 9, 2, 1, '#f0d040');
    g.p(25, f ? 5 : 6, '#e0f4ff');
  }, 2);
  obj('catBed', 1, 1, (g) => {
    g.r(1, 9, 14, 6, '#c86a8a');
    g.hline(1, 9, 14, '#e890aa');
    g.r(3, 10, 10, 3, '#f4d8e0');
  });
  obj('teddy', 1, 1, (g) => {
    const b = '#b07a4f', bd = '#8a5a36';
    g.circle(8, 5, 3, b);
    g.r(5, 1, 2, 2, b);
    g.r(10, 1, 2, 2, b);
    g.r(5, 8, 6, 6, b);
    g.r(3, 9, 2, 3, bd);
    g.r(11, 9, 2, 3, bd);
    g.r(5, 13, 2, 2, bd);
    g.r(9, 13, 2, 2, bd);
    g.p(7, 5, '#2a1c1c');
    g.p(9, 5, '#2a1c1c');
    g.r(7, 6, 2, 1, '#e8c8a8');
    g.r(6, 9, 4, 1, '#d04848');
  });
  obj('wreath', 1, 1, (g) => {
    g.circle(8, 7, 6, '#2e7a3e');
    g.circle(8, 7, 3, 'rgba(0,0,0,0)');
    g.ctx.clearRect(6, 5, 5, 5);
    g.ctx.clearRect(5, 6, 7, 3);
    g.ctx.clearRect(7, 4, 3, 7);
    for (const [x, y] of [[4, 3], [12, 5], [3, 9], [11, 11], [7, 12]]) g.p(x, y, '#e03a3a');
    g.r(7, 12, 3, 2, '#e03a3a');
  });
  obj('xmasTree', 2, 3, (g, f) => {
    const gr = '#2e7a3e', gl = '#3f9a4e';
    for (let t = 0; t < 4; t++) {
      const top = 4 + t * 9, w = 8 + t * 6;
      for (let y = 0; y < 12; y++) {
        const ww = Math.min(w, 4 + y * 2);
        g.r(16 - ww / 2, top + y, ww, 1, y % 3 === 0 ? gl : gr);
      }
    }
    g.r(14, 40, 4, 5, '#6b4128');
    g.r(11, 44, 10, 3, '#c44a4a');
    const cols = f ? ['#ffe070', '#ff6a6a', '#6ab0ff'] : ['#ff6a6a', '#6ab0ff', '#ffe070'];
    let i = 0;
    for (const [x, y] of [[15, 9], [11, 15], [19, 17], [14, 21], [9, 26], [21, 27], [16, 30], [7, 36], [12, 35], [20, 36], [25, 37]]) g.r(x, y, 2, 2, cols[i++ % 3]);
    g.r(15, 0, 2, 5, '#ffd030');
    g.r(13, 2, 6, 1, '#ffd030');
    g.p(16, 1, '#fff8c0');
  }, 2);
  // 야외
  obj('tree', 3, 5, (g) => {
    g.r(20, 44, 8, 34, '#7d5233');
    g.vline(21, 44, 34, '#996640');
    g.r(17, 75, 14, 3, '#6b4128');
    g.r(12, 52, 8, 3, '#7d5233');
    const blobs = [[24, 22, 15], [13, 30, 11], [35, 30, 11], [24, 38, 12], [16, 16, 8], [32, 15, 8]];
    for (const [x, y, rr] of blobs) g.circle(x, y, rr, '#3f8f45');
    for (const [x, y, rr] of blobs) g.circle(x - 2, y - 3, rr - 4, '#55aa52');
    for (const [x, y, rr] of blobs) g.circle(x - 3, y - 5, Math.max(1, rr - 9), '#78c860');
    g.speck(4, 4, 40, 44, ['#367a36'], 0.0);
    for (let k = 0; k < 6; k++) g.r(10 + Math.floor(g.rnd() * 28), 14 + Math.floor(g.rnd() * 28), 2, 2, '#e04848');
  });
  obj('pine', 3, 5, (g) => {
    g.r(21, 64, 6, 14, '#6b4128');
    for (let t = 0; t < 5; t++) {
      const top = 4 + t * 12;
      for (let y = 0; y < 16; y++) {
        const ww = Math.min(10 + t * 7, 2 + y * 2);
        g.r(24 - ww / 2, top + y, ww, 1, y % 4 === 0 ? '#3c7a52' : '#2c6044');
      }
    }
  });
  obj('bush', 1, 1, (g) => {
    g.circle(5, 10, 4, '#3f8f45');
    g.circle(11, 10, 4, '#3f8f45');
    g.circle(8, 7, 5, '#55aa52');
    g.p(6, 5, '#78c860');
    g.p(10, 9, '#e8e070');
    g.r(1, 13, 14, 2, '#3f8f45');
  });
  obj('flowers', 1, 1, (g) => {
    const stems = [[3, 7], [7, 4], [11, 6], [13, 9]];
    const cols = ['#e04868', '#f0d040', '#e04868', '#f8f8ff'];
    stems.forEach(([x, y], i) => {
      g.vline(x, y + 1, 15 - y - 1, '#3f8f45');
      g.p(x - 1, y, cols[i]);
      g.p(x + 1, y, cols[i]);
      g.p(x, y - 1, cols[i]);
      g.p(x, y + 1, cols[i]);
      g.p(x, y, '#ffe070');
    });
    g.r(5, 12, 2, 2, '#4ea84a');
    g.r(9, 11, 2, 2, '#4ea84a');
  });
  obj('tulips', 1, 1, (g) => {
    for (const [x, y, c] of [[3, 5, '#a858d0'], [8, 3, '#f08a30'], [12, 6, '#a858d0']]) {
      g.vline(x + 1, y + 3, 15 - y - 3, '#3f8f45');
      g.r(x, y, 3, 3, c);
      g.p(x + 1, y - 1, c);
      g.p(x, y - 1, c);
      g.p(x + 2, y - 1, c);
      g.ctx.clearRect(x + 1, y - 1, 1, 1);
    }
    g.r(6, 11, 2, 2, '#4ea84a');
  });
  obj('fence', 1, 1, (g) => {
    const c = '#f4efe6', cd = '#c9c0b0';
    g.r(2, 3, 3, 12, c);
    g.r(11, 3, 3, 12, c);
    g.p(3, 2, c);
    g.p(12, 2, c);
    g.r(0, 6, 16, 2, c);
    g.r(0, 11, 16, 2, c);
    g.hline(0, 7, 16, cd);
    g.hline(0, 12, 16, cd);
  });
  obj('mailbox', 1, 1, (g) => {
    g.r(7, 8, 2, 7, '#6b4128');
    g.r(3, 3, 10, 6, '#c44a4a');
    g.r(4, 2, 8, 1, '#c44a4a');
    g.hline(3, 3, 10, '#e06a6a');
    g.r(12, 1, 1, 4, '#3a3640');
    g.r(13, 1, 2, 2, '#f0d040');
  });
  obj('snowman', 1, 2, (g) => {
    g.circle(8, 23, 6, '#f4f8ff');
    g.circle(8, 13, 4, '#f4f8ff');
    g.circle(8, 6, 3, '#f4f8ff');
    g.r(5, 1, 6, 2, '#2a2630');
    g.r(6, 0, 4, 1, '#2a2630');
    g.p(7, 5, '#2a1c1c');
    g.p(9, 5, '#2a1c1c');
    g.r(9, 7, 3, 1, '#f08a30');
    g.r(4, 9, 8, 2, '#d04848');
    g.p(8, 13, '#2a1c1c');
    g.p(8, 16, '#2a1c1c');
    g.p(8, 21, '#2a1c1c');
    g.r(1, 12, 3, 1, '#6b4128');
    g.r(12, 12, 3, 1, '#6b4128');
  });
  obj('bench', 2, 1, (g) => {
    g.r(2, 3, 28, 2, wood);
    g.r(2, 6, 28, 2, wood);
    g.hline(2, 3, 28, woodL);
    g.r(1, 9, 30, 2, woodL);
    g.r(3, 2, 2, 13, '#3a3a44');
    g.r(27, 2, 2, 13, '#3a3a44');
  });
  obj('well', 2, 2, (g) => {
    g.r(3, 18, 26, 13, '#9a9ca8');
    for (let y = 20; y < 31; y += 3) for (let x = 3 + (y % 2) * 3; x < 29; x += 6) g.r(x, y, 1, 2, '#6c6e7a');
    g.r(2, 17, 28, 2, '#b0b2bc');
    g.r(5, 4, 2, 14, woodD);
    g.r(25, 4, 2, 14, woodD);
    g.r(1, 1, 30, 4, '#c4473a');
    g.hline(1, 1, 30, '#e06a55');
    g.r(7, 8, 18, 2, wood);
    g.r(15, 10, 1, 5, '#c8b890');
    g.r(13, 14, 5, 3, '#7d5233');
  });
  // 문 (닫힘/열림)
  const door = (body, bodyL, bodyD, glass) => (open) => (g) => {
    if (open) {
      g.r(1, 1, 14, 30, '#2a1c1c');
      g.r(2, 2, 12, 29, 'rgba(0,0,0,0)');
      g.ctx.clearRect(2, 2, 12, 29);
      g.r(1, 1, 3, 30, body);
      g.vline(1, 1, 30, bodyL);
      g.p(3, 16, '#e8c060');
      g.r(1, 1, 14, 1, bodyD);
      return;
    }
    g.r(1, 1, 14, 30, body);
    g.hline(1, 1, 14, bodyL);
    g.vline(1, 1, 30, bodyL);
    if (glass) {
      g.r(3, 3, 10, 12, '#9fd3f2');
      g.p(4, 4, '#fff');
      g.p(5, 5, '#fff');
      g.vline(8, 3, 12, body);
    } else {
      g.r(3, 3, 10, 11, bodyD);
      g.r(4, 4, 8, 9, body);
    }
    g.r(3, 17, 10, 11, bodyD);
    g.r(4, 18, 8, 9, body);
    g.r(11, 15, 2, 2, '#e8c060');
  };
  for (const [name, b, l, d, gls] of [
    ['doorWood', '#9a643e', '#bb8152', '#6b4128', false],
    ['doorWhite', '#eeeae0', '#ffffff', '#c8c0b0', false],
    ['doorRed', '#b8443c', '#d8645a', '#8a2e28', false],
    ['doorGlass', '#5c3a26', '#7d5233', '#3e2716', true],
  ]) {
    const fn = door(b, l, d, gls);
    def(name, painter(16, 32, fn(false), { outline: true }), 16, 32);
    def(name + '_open', painter(16, 32, fn(true), { outline: true }), 16, 32);
  }
}

// ───────────────────────── 캐릭터 ─────────────────────────
export function makePerson(look) {
  const { skin, hair, shirt, pants, hairStyle } = look;
  const draw = (pose) => (g) => {
    const dy = pose === 'walk1' ? 1 : 0;
    // 머리카락 (뒤)
    if (hairStyle === 1) g.r(4, 4 + dy, 3, 7, hair);
    // 얼굴
    g.r(5, 3 + dy, 7, 6, skin);
    // 머리카락 (위)
    g.r(4, 1 + dy, 8, 3, hair);
    g.r(4, 3 + dy, 2, 3, hair);
    if (hairStyle === 2) g.r(6, 0 + dy, 4, 1, hair);
    if (hairStyle === 3) {
      g.r(3, 2 + dy, 2, 2, hair);
      g.p(2, 3 + dy, hair);
    }
    // 눈 / 볼
    if (pose === 'sleep') {
      g.hline(8, 6 + dy, 2, '#2a1c1c');
    } else {
      g.p(8, 5 + dy, '#2a1c1c');
      g.p(10, 5 + dy, '#2a1c1c');
      g.p(10, 7 + dy, '#f09090');
    }
    if (pose === 'climb') {
      g.r(5, 3, 7, 6, hair);
      g.r(5, 9, 6, 4, shirt);
      g.p(4, 8, skin);
      g.p(11, 8, skin);
      g.r(5, 13, 6, 2, pants);
      g.p(5, 15, '#3a2a2a');
      g.p(10, 14, '#3a2a2a');
      return;
    }
    // 몸
    g.r(6, 9 + dy, 5, 4 - dy, shirt);
    g.p(9, 10 + dy, shade(shirt, -0.2));
    // 팔
    if (pose === 'walk0') g.p(11, 10, skin);
    else g.p(10, 11 + dy, skin);
    // 다리
    g.r(6, 13, 5, 1, pants);
    if (pose === 'walk0') {
      g.r(5, 14, 2, 1, pants);
      g.r(10, 14, 2, 1, pants);
      g.p(5, 15, '#3a2a2a');
      g.p(11, 15, '#3a2a2a');
    } else {
      g.r(7, 14, 3, 1, pants);
      g.r(7, 15, 3, 1, '#3a2a2a');
    }
  };
  const res = {};
  for (const pose of ['idle', 'walk0', 'walk1', 'climb', 'sleep']) {
    const c = painter(16, 16, draw(pose), { outline: true });
    res[pose] = [c, flip(c)];
  }
  return res;
}

export function makeCat(col) {
  const dark = shade(col, -0.3);
  const draw = (pose) => (g) => {
    const y = pose === 'sit' ? 0 : 1;
    if (pose === 'sit') {
      g.r(5, 8, 6, 6, col);
      g.r(8, 5, 5, 4, col);
      g.p(8, 4, col);
      g.p(12, 4, col);
      g.p(10, 6, '#2a1c1c');
      g.p(12, 6, '#2a1c1c');
      g.r(3, 12, 3, 2, col);
      g.p(3, 11, col);
      g.r(6, 14, 1, 1, dark);
      g.r(9, 14, 1, 1, dark);
      return;
    }
    g.r(3, 9 + y, 9, 4, col);
    g.r(10, 6 + y, 5, 4, col);
    g.p(10, 5 + y, col);
    g.p(14, 5 + y, col);
    g.p(12, 7 + y, '#2a1c1c');
    g.p(14, 7 + y, '#2a1c1c');
    g.r(1, 7 + y, 2, 1, col);
    g.p(2, 8 + y, col);
    g.p(1, 6 + y, col);
    const a = pose === 'walk1';
    g.r(a ? 4 : 3, 13 + y, 1, 2 - y, dark);
    g.r(a ? 10 : 11, 13 + y, 1, 2 - y, dark);
    g.r(5, 10 + y, 3, 1, dark);
  };
  const res = {};
  for (const pose of ['walk0', 'walk1', 'sit']) {
    const c = painter(16, 16, draw(pose), { outline: true });
    res[pose] = [c, flip(c)];
  }
  res.idle = res.sit;
  res.sleep = res.sit;
  res.climb = res.sit;
  return res;
}

// ───────────────────────── 하늘 장식 ─────────────────────────
function buildSky() {
  for (let i = 0; i < 3; i++) {
    const w = 32 + i * 8;
    def('cloud' + i, painter(w, 16, (g) => {
      g.r(4, 8, w - 8, 6, '#ffffff');
      g.circle(10, 8, 5, '#ffffff');
      g.circle(w / 2, 6, 6, '#ffffff');
      g.circle(w - 11, 8, 4, '#ffffff');
      g.r(4, 13, w - 8, 1, '#dde8f4');
    }, { seed: i + 3 }), w, 16);
  }
  def('sun', painter(16, 16, (g) => {
    g.circle(8, 8, 6, '#ffe070');
    g.circle(8, 8, 4, '#fff4b0');
  }));
  def('moon', painter(16, 16, (g) => {
    g.circle(8, 8, 6, '#f4f0d8');
    g.circle(10, 6, 5, 'rgba(0,0,0,0)');
    g.p(6, 9, '#d8d4b8');
    g.p(8, 11, '#d8d4b8');
    g.r(5, 6, 2, 2, '#e0dcc0');
  }));
  def('coin', painter(16, 16, (g) => {
    g.circle(8, 8, 6, '#c8901a');
    g.circle(8, 8, 5, '#f4c030');
    g.circle(7, 7, 3, '#ffe070');
    g.r(7, 5, 2, 6, '#c8901a');
  }, { outline: true }));
  def('heart', painter(16, 16, (g) => {
    g.r(3, 4, 4, 4, '#f04a6a');
    g.r(9, 4, 4, 4, '#f04a6a');
    g.r(3, 7, 10, 2, '#f04a6a');
    g.r(4, 9, 8, 2, '#f04a6a');
    g.r(6, 11, 4, 2, '#f04a6a');
    g.r(7, 13, 2, 1, '#f04a6a');
    g.p(4, 5, '#ffb0c0');
  }, { outline: true }));
  def('zzz', painter(16, 16, (g) => {
    g.hline(3, 3, 4, '#ffffff');
    g.p(5, 4, '#fff');
    g.p(4, 5, '#fff');
    g.hline(3, 6, 4, '#fff');
    g.hline(9, 8, 3, '#fff');
    g.p(10, 9, '#fff');
    g.hline(9, 10, 3, '#fff');
  }, { outline: true }));
  def('home', painter(16, 16, (g) => {
    g.r(3, 8, 10, 6, '#efe3c8');
    for (let i = 0; i < 7; i++) g.hline(8 - i - 1, 2 + i, (i + 1) * 2, '#c4473a');
    g.r(7, 10, 3, 4, '#9a643e');
    g.r(4, 10, 2, 2, '#9fd3f2');
    g.r(11, 3, 2, 3, '#8e3d32');
  }, { outline: true }));
  def('hand', painter(16, 16, (g) => {
    const s = '#f4c8a0';
    g.r(4, 7, 9, 7, s);
    g.r(4, 3, 2, 5, s);
    g.r(6, 2, 2, 5, s);
    g.r(8, 2, 2, 5, s);
    g.r(10, 3, 2, 5, s);
    g.r(13, 8, 1, 3, s);
    g.r(2, 8, 2, 3, s);
  }, { outline: true }));
  def('eraser', painter(16, 16, (g) => {
    for (let i = 0; i < 8; i++) g.r(3 + i, 10 - i, 5, 5, i < 3 ? '#f4f0ea' : '#f07a9a');
    g.hline(2, 14, 12, '#8a8090');
  }, { outline: true }));
  def('undo', painter(16, 16, (g) => {
    g.r(5, 5, 7, 2, '#f4f0ea');
    g.r(11, 6, 2, 6, '#f4f0ea');
    g.r(5, 11, 7, 2, '#f4f0ea');
    g.r(2, 5, 1, 2, '#f4f0ea');
    g.r(3, 4, 1, 4, '#f4f0ea');
    g.r(4, 3, 1, 6, '#f4f0ea');
  }, { outline: true }));
  def('redo', [flip(SPR.undo.frames[0])]);
  def('scroll', painter(16, 16, (g) => {
    g.r(3, 2, 10, 12, '#f4e8c8');
    g.r(2, 1, 12, 2, '#c8a870');
    g.r(2, 13, 12, 2, '#c8a870');
    for (let y = 4; y < 12; y += 2) g.hline(5, y, 6, '#a08860');
  }, { outline: true }));
  def('rooms', painter(16, 16, (g) => {
    g.r(2, 2, 12, 12, '#f4f0ea');
    g.r(3, 3, 5, 5, '#8ccae8');
    g.r(9, 3, 4, 10, '#f0c060');
    g.r(3, 9, 5, 4, '#9ad08a');
  }, { outline: true }));
  def('camera', painter(16, 16, (g) => {
    g.r(2, 5, 12, 8, '#4a4252');
    g.r(5, 3, 4, 2, '#4a4252');
    g.circle(8, 9, 3, '#8ccae8');
    g.p(7, 8, '#fff');
    g.r(11, 6, 2, 1, '#f04a4a');
  }, { outline: true }));
  def('menu', painter(16, 16, (g) => {
    for (const y of [3, 7, 11]) g.r(2, y, 12, 2, '#f4f0ea');
  }, { outline: true }));
  def('person', [makePerson({ skin: '#f4c8a0', hair: '#5a3a2a', shirt: '#4a8ad0', pants: '#3a3a5a', hairStyle: 0 }).idle[0]]);
  def('star', painter(16, 16, (g) => {
    g.r(7, 1, 2, 14, '#ffd030');
    g.r(1, 6, 14, 3, '#ffd030');
    g.r(4, 4, 8, 8, '#ffd030');
    g.r(3, 11, 3, 3, '#ffd030');
    g.r(10, 11, 3, 3, '#ffd030');
    g.p(7, 5, '#fff8c0');
  }, { outline: true }));
}

export function buildAllSprites() {
  buildTiles();
  buildBackWalls();
  buildObjects();
  buildSky();
}

// UI 아이콘용 확대 데이터URL
const iconCache = {};
export function iconURL(name, frame = 0, maxPx = 48) {
  const key = name + ':' + frame + ':' + maxPx;
  if (iconCache[key]) return iconCache[key];
  const s = SPR[name];
  if (!s) return '';
  const src = s.frames[frame] || s.frames[0];
  const scale = Math.max(1, Math.floor(maxPx / Math.max(src.width, src.height)));
  const c = makeCanvas(src.width * scale, src.height * scale);
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  x.drawImage(src, 0, 0, c.width, c.height);
  return (iconCache[key] = c.toDataURL());
}

export function variantOf(x, y) {
  return Math.floor(hash2(x, y, 7) * VAR);
}
