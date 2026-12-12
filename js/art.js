// 픽셀 아트 생성기 — 인물 스프라이트, 초상화, 괴물을 전부 코드로 그립니다.
import { rng, dark, light, mix, makeCanvas, hexToRgb, clamp } from './util.js';
import { LOOKS } from './data/looks.js';

const OUT = '#100c16';
export const SPR_W = 44, SPR_H = 54, SPR_AX = 22, SPR_FOOT = 51; // 스프라이트 캔버스와 발 기준점

// ───── 기본 도구 ─────
function plot(g, x, y, c) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), 1, 1);
}
function box(g, x, y, w, h, c) {
  if (w <= 0 || h <= 0) return;
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function thick(g, x0, y0, x1, y1, w, c) {
  g.fillStyle = c;
  const dx = x1 - x0, dy = y1 - y0;
  const n = Math.max(Math.abs(Math.round(dx)), Math.abs(Math.round(dy)), 1);
  const o = Math.floor(w / 2);
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + (dx * i) / n), y = Math.round(y0 + (dy * i) / n);
    g.fillRect(x - o, y - o, w, w);
  }
}
function disc(g, cx, cy, rx, ry, c) {
  g.fillStyle = c;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    const t = (y - cy) / ry;
    if (Math.abs(t) > 1) continue;
    const hw = rx * Math.sqrt(1 - t * t);
    g.fillRect(Math.round(cx - hw), y, Math.max(1, Math.round(hw * 2)), 1);
  }
}
const rad = (d) => (d * Math.PI) / 180;
const dirv = (a) => [Math.sin(rad(a)), Math.cos(rad(a))]; // 0=아래, 90=앞, 180=위

// 불투명 픽셀 둘레에 1px 외곽선
export function outline(c, col = OUT) {
  const g = c.getContext('2d');
  const w = c.width, h = c.height;
  const id = g.getImageData(0, 0, w, h);
  const d = id.data;
  const [r, gg, b] = hexToRgb(col);
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 90;
  const marks = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (solid(x, y)) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) marks.push((y * w + x) * 4);
    }
  for (const i of marks) {
    d[i] = r;
    d[i + 1] = gg;
    d[i + 2] = b;
    d[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  return c;
}

// 회색 혼령 필터: 흑백 + 푸른 기운 + 아래로 갈수록 흩어짐
export function ghostify(c, opt = {}) {
  const g = c.getContext('2d');
  const w = c.width, h = c.height;
  const id = g.getImageData(0, 0, w, h);
  const d = id.data;
  const R = rng(opt.seed || 7);
  const tint = hexToRgb(opt.tint || '#a8b8d8');
  const fadeFrom = opt.fadeFrom ?? h * 0.72;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] === 0) continue;
      let l = (d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15) / 255;
      // 눈(아주 밝은 점)은 빛나게
      const glow = d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235;
      l = Math.pow(l, 0.9);
      d[i] = Math.min(255, l * tint[0] * 1.05 + 18);
      d[i + 1] = Math.min(255, l * tint[1] * 1.05 + 18);
      d[i + 2] = Math.min(255, l * tint[2] * 1.1 + 26);
      if (glow) {
        d[i] = 240;
        d[i + 1] = 250;
        d[i + 2] = 255;
      }
      let a = opt.alpha ?? 0.92;
      if (y > fadeFrom) {
        const t = (y - fadeFrom) / (h - fadeFrom);
        a *= 1 - t * 0.9;
        if (R() < t * 0.8) a = 0;
      }
      if (R() < (opt.holes ?? 0.03)) a *= 0.35;
      d[i + 3] = Math.round(d[i + 3] * a);
    }
  g.putImageData(id, 0, 0);
  return c;
}

// ═════════════════ 인물 스프라이트 ═════════════════
// 몸통 기본 너비 · 머리를 몸보다 앞(오른쪽)으로 내미는 칸 수
const TW = 7, HEADX = 2;
const BUILDS = {
  normal: { legH: 14, legW: 3, torsoH: 11, torsoW: TW, headW: 11, headH: 11, armW: 2, up: 5, low: 5 },
  slim: { legH: 14, legW: 2, torsoH: 10, torsoW: TW - 1, headW: 11, headH: 11, armW: 2, up: 5, low: 4 },
  big: { legH: 14, legW: 4, torsoH: 13, torsoW: TW + 3, headW: 11, headH: 11, armW: 3, up: 6, low: 5 },
  child: { legH: 9, legW: 2, torsoH: 8, torsoW: TW - 1, headW: 11, headH: 10, armW: 2, up: 4, low: 3 },
  old: { legH: 12, legW: 3, torsoH: 11, torsoW: TW, headW: 11, headH: 11, armW: 2, up: 5, low: 4, hunch: 1 },
};

const POSES = {
  // 서 있을 때 빈손인 팔은 drawHumanoid 에서 손 자리로 정함 (아래 값은 무기 쪽 기본값)
  idle0: { lf: 1, lb: -1, bob: 0, aF: [14, 30], aB: [8, 26] },
  idle1: { lf: 1, lb: -1, bob: 1, aF: [16, 34], aB: [8, 28] },
  walk0: { lf: 4, lb: -3, aF: [-25, -10], aB: [25, 35] },
  walk1: { lf: 1, lb: 0, lbl: 2, bob: -1, aF: [0, 8], aB: [0, 8] },
  walk2: { lf: -3, lb: 4, aF: [25, 35], aB: [-25, -10] },
  walk3: { lf: 0, lb: 1, lfl: 2, bob: -1, aF: [0, 8], aB: [0, 8] },
  atk0: { lf: 2, lb: -3, lean: -1, aF: [-40, -10], aB: [-20, 0] },
  atk1: { lf: 5, lb: -4, lean: 2, bob: 1, aF: [85, 90], aB: [-30, -10] },
  cast: { lf: 1, lb: -1, aF: [125, 145], aB: [-15, 5] },
  hurt: { lf: -1, lb: -3, lean: -2, aF: [-35, -70], aB: [-40, -80] },
  guard: { lf: 2, lb: -2, bob: 1, aF: [55, 150], aB: [20, 100] },
  kneel: { lf: 3, lb: -3, bob: 5, lfl: 0, aF: [20, 40], aB: [-5, 10], kneel: true },
};
export const POSE_NAMES = Object.keys(POSES);

function kindOf(p) {
  return p.startsWith('walk') ? 'walk' : p.startsWith('idle') ? 'idle' : p;
}

// 무기: 앞손(front) / 뒷손(back) 그리기와 자세별 팔·무기 각도
const WEAPONS = {
  none: {},
  book: {
    poses: { idle: { aF: [-4, 75] }, walk: { aF: [20, 105] } },
    front(g, hd) {
      box(g, hd[0] - 1, hd[1] - 3, 4, 5, '#5a3a2a');
      box(g, hd[0], hd[1] - 2, 2, 3, '#e8dcc0');
    },
  },
  hook: {
    poses: {
      idle: { aF: [12, 85] },
      walk: { aF: [12, 95] },
      cast: { aF: [60, 140] },
      guard: { aF: [50, 130] },
    },
    ang: { idle: 160, walk: 172, atk0: 210, atk1: 92, cast: 168, hurt: 150, guard: 135, kneel: 160 },
    front(g, hd, a) {
      const [dx, dy] = dirv(a);
      const x0 = hd[0] - dx * 8, y0 = hd[1] - dy * 8;
      const x1 = hd[0] + dx * 20, y1 = hd[1] + dy * 20;
      thick(g, x0, y0, x1, y1, 1, '#7a5636');
      // 갈고리 끝
      const [px, py] = [-dy, dx]; // 수직 방향
      plot(g, x1 + dx, y1 + dy, '#c8ccd4');
      plot(g, x1 + dx * 2, y1 + dy * 2, '#e8ecf0');
      plot(g, x1 - px * 1 + dx, y1 - py * 1 + dy, '#a8acb4');
      plot(g, x1 - px * 2, y1 - py * 2, '#a8acb4');
      plot(g, x1 - px * 2 - dx, y1 - py * 2 - dy, '#888c94');
    },
  },
  spear: {
    poses: { idle: { aF: [12, 85] }, walk: { aF: [12, 95] } },
    ang: { idle: 160, walk: 172, atk0: 210, atk1: 92, cast: 168, hurt: 150, guard: 135, kneel: 160 },
    front(g, hd, a) {
      const [dx, dy] = dirv(a);
      thick(g, hd[0] - dx * 8, hd[1] - dy * 8, hd[0] + dx * 19, hd[1] + dy * 19, 1, '#6a4a30');
      const tx = hd[0] + dx * 20, ty = hd[1] + dy * 20;
      thick(g, tx, ty, tx + dx * 3, ty + dy * 3, 2, '#c8ccd4');
      plot(g, tx + dx * 4, ty + dy * 4, '#e8ecf0');
    },
  },
  lantern: {
    poses: { idle: { aF: [8, 16] }, cast: { aF: [140, 160] }, guard: { aF: [60, 120] } },
    front(g, hd, a, L, meta) {
      const x = hd[0] - 2, y = hd[1] + 1;
      plot(g, hd[0], hd[1], '#3a3030');
      box(g, x, y + 1, 5, 6, '#3a2e2c');
      box(g, x + 1, y + 2, 3, 4, '#ffd36e');
      box(g, x + 2, y + 3, 1, 2, '#fff8e0');
      box(g, x, y, 5, 1, '#5a4a40');
      meta.light = [x + 2, y + 4];
    },
  },
  staff: {
    poses: { idle: { aF: [18, 90] }, walk: { aF: [15, 90] }, cast: { aF: [120, 130] } },
    ang: { idle: 158, walk: 176, atk0: 200, atk1: 120, cast: 165, hurt: 150, guard: 150, kneel: 170 },
    front(g, hd, a, L, meta) {
      const [dx, dy] = dirv(a);
      thick(g, hd[0] - dx * 10, hd[1] - dy * 10, hd[0] + dx * 15, hd[1] + dy * 15, 1, '#c8a050');
      const tx = hd[0] + dx * 17, ty = hd[1] + dy * 17;
      disc(g, tx, ty, 2, 2.5, '#e8f4ff');
      plot(g, tx, ty, '#ffffff');
      meta.light = [tx, ty];
    },
  },
  sword: {
    poses: { idle: { aF: [-6, 18] }, atk0: { aF: [170, 200] }, atk1: { aF: [90, 95] } },
    ang: { idle: 40, walk: 45, atk0: 210, atk1: 95, cast: 160, hurt: 130, guard: 120, kneel: 140 },
    front(g, hd, a) {
      sword(g, hd, a, 11);
    },
    back(g, hd) {
      disc(g, hd[0] - 1, hd[1] - 1, 3, 3.5, '#6a4a30');
      plot(g, hd[0] - 1, hd[1] - 1, '#c8ccd4');
    },
  },
  blade: {
    poses: { idle: { aF: [-6, 18] }, atk0: { aF: [170, 200] }, atk1: { aF: [90, 95] } },
    ang: { idle: 45, walk: 50, atk0: 215, atk1: 95, cast: 160, hurt: 130, guard: 120, kneel: 140 },
    front(g, hd, a) {
      const [dx, dy] = dirv(a);
      thick(g, hd[0] - dx * 2, hd[1] - dy * 2, hd[0], hd[1], 1, '#3a2a2a');
      for (let i = 1; i <= 13; i++) {
        const bend = Math.sin((i / 13) * Math.PI) * 1.2;
        plot(g, hd[0] + dx * i - dy * bend, hd[1] + dy * i + dx * bend, i > 10 ? '#d0d4dc' : '#8a8e98');
      }
    },
  },
  axe: {
    poses: { idle: { aF: [-6, 18] }, atk0: { aF: [170, 200] }, atk1: { aF: [90, 95] } },
    ang: { idle: 160, walk: 160, atk0: 210, atk1: 95, cast: 160, hurt: 130, guard: 120, kneel: 140 },
    front(g, hd, a) {
      const [dx, dy] = dirv(a);
      thick(g, hd[0] - dx * 3, hd[1] - dy * 3, hd[0] + dx * 12, hd[1] + dy * 12, 1, '#6a4a30');
      const tx = hd[0] + dx * 11, ty = hd[1] + dy * 11;
      disc(g, tx + dy * 2, ty - dx * 2, 2.5, 3, '#a8acb4');
      plot(g, tx + dy * 3, ty - dx * 3, '#e0e4ec');
    },
  },
  daggers: {
    poses: { idle: { aF: [-6, 30], aB: [-10, 40] }, atk1: { aF: [90, 95], aB: [60, 80] }, walk: {} },
    ang: { idle: 120, walk: 110, atk0: 200, atk1: 92, cast: 150, hurt: 130, guard: 140, kneel: 120 },
    front(g, hd, a) {
      sword(g, hd, a, 5, true);
    },
    back(g, hd, a) {
      sword(g, hd, (a ?? 120) - 20, 5, true);
    },
  },
  bow: {
    poses: { idle: { aF: [-6, 6] }, atk0: { aF: [85, 90], aB: [80, 120] }, atk1: { aF: [88, 90], aB: [70, 100] } },
    front(g, hd) {
      for (let i = -7; i <= 7; i++) {
        const bx = hd[0] + 1 + Math.round(Math.cos((i / 7) * 1.3) * 2.5) - 1;
        plot(g, bx, hd[1] + i, '#6a4a2a');
      }
      thick(g, hd[0], hd[1] - 7, hd[0], hd[1] + 7, 1, '#d8d0c0');
    },
  },
  sword_shield: {
    poses: {
      idle: { aF: [10, 80], aB: [-5, 0] },
      walk: { aF: [25, 95] },
      atk0: { aF: [30, 95], aB: [170, 190] },
      atk1: { aF: [40, 100], aB: [110, 95] },
      cast: { aF: [40, 110], aB: [150, 170] },
      guard: { aF: [60, 100], aB: [-5, 0] },
      hurt: { aF: [0, 60] },
    },
    angB: { idle: 20, walk: 25, atk0: 200, atk1: 100, cast: 175, hurt: 160, guard: 20, kneel: 30 },
    back(g, hd, a) {
      sword(g, hd, a, 11);
    },
    front(g, hd, a, L) {
      // 커다란 방패
      const x = hd[0] - 3, y = hd[1] - 9;
      box(g, x, y, 8, 15, '#8a94a4');
      box(g, x + 1, y + 1, 6, 13, L.trim || '#2c3c64');
      box(g, x + 1, y + 13, 6, 1, dark(L.trim || '#2c3c64', 0.3));
      // 등불 문장
      plot(g, x + 4, y + 4, '#f0e0a0');
      box(g, x + 3, y + 5, 3, 3, '#f0e0a0');
      plot(g, x + 4, y + 6, '#fff8e0');
      box(g, x + 7, y, 1, 15, '#c8d0dc');
    },
  },
};
function sword(g, hd, a, len, short) {
  const [dx, dy] = dirv(a);
  const [px, py] = [-dy, dx];
  // 손잡이
  plot(g, hd[0] - dx, hd[1] - dy, '#5a3a24');
  // 가드
  if (!short) {
    plot(g, hd[0] + dx + px, hd[1] + dy + py, '#c8a050');
    plot(g, hd[0] + dx - px, hd[1] + dy - py, '#c8a050');
  }
  for (let i = 1; i <= len; i++) {
    plot(g, hd[0] + dx * (i + 1), hd[1] + dy * (i + 1), i === len ? '#f4f6fa' : i % 3 === 0 ? '#e0e4ec' : '#b8bcc8');
  }
}

// ───── 스프라이트 머리 (오른쪽으로 비스듬히 돌린 3/4 얼굴) — 초상화 특징을 살려서 ─────
// 머리 상자 11×11. 가까운 눈 x+4~5 · 먼 눈 x+8, 눈 y+5~6. 코 · 귀는 그리지 않고 그림자 한 점으로만
// 머리 모양 · 수염은 글자 지도로: 지도의 (0,0) 이 머리 상자 왼쪽 위에서 왼쪽 3칸 · 위로 4칸
//   h 머리 · H 머리 그림자 · i 머리 빛 · r 수염 · R 수염 그림자
//   o 두건 · 모자 · 너울 · O 그 그림자 · q 그 밝은 면 · m 쇠 · M 쇠 그림자 · n 쇠 빛 · t 끈(옷3) · g 금
const HX = 3, HY = 4;
const SFACES = {
  oval: [
    '...sssss...',
    '..sssssss..',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.Sssssssss.',
    '..Sssssss..',
    '...SSsss...',
    '.....SS....',
  ],
  soft: [
    '...sssss...',
    '..sssssss..',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.Sssssssss.',
    '..Sssssss..',
    '....SSss...',
    '.....SS....',
  ],
  square: [
    '...sssss...',
    '..sssssss..',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.Sssssssss.',
    '.Sssssssss.',
    '..SSssssS..',
    '....SSSS...',
  ],
  sharp: [
    '...sssss...',
    '..sssssss..',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.Sssssssss.',
    '..Sssssss..',
    '....SSsss..',
    '......SS...',
  ],
  long: [
    '...sssss...',
    '..sssssss..',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.Sssssssss.',
    '.Sssssssss.',
    '..Sssssss..',
    '...SSsss...',
    '.....SS....',
  ],
  child: [
    '...sssss...',
    '..sssssss..',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.sssssssss.',
    '.Sssssssss.',
    '..SSsssss..',
    '....SSSS...',
  ],
};
const HAIRMAP = {
  // 이안 · 테오: 옆으로 흘러내린 앞머리, 끝이 몇 가닥 삐침
  side: [
    '..................',
    '.......h...h......',
    '.....hhhhhhhhh....',
    '....hhhiiihhhhh...',
    '...hhhhhhihhhhhh..',
    '..hhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhH..',
    '..hhhhhhhhhhh.hH..',
    '..hhhH...H..H..H..',
    '..hhhH............',
    '..hhH.............',
    '...hH.............',
    '...H..............',
  ],
  // 미라 · 리네: 눈썹까지 내려온 앞머리, 등까지 내려오는 긴 머리
  long_bangs: [
    '..................',
    '..................',
    '.....hhhhhhhh.....',
    '....hhiiiihhhh....',
    '...hhhiihhhhhhh...',
    '..hhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhh..',
    '..hhhhhHhhHhhhHh..',
    '..hhhhH.......hh..',
    '..hhhhH.......H...',
    '..hhhhH...........',
    '..hhhhH...........',
    '..hhhh............',
    '..hhhH............',
    '..hhhH............',
    '..hhhH............',
    '..hhhH............',
    '...hhH............',
    '...hH.............',
    '...H..............',
  ],
  // 엘라 · 니아: 가르마, 얼굴 옆으로 흘러내린 긴 머리 (이마 드러남)
  long_part: [
    '..................',
    '..................',
    '.....hhhhhhhh.....',
    '....hhhhiihhhh....',
    '...hhhhhiihhhhh...',
    '..hhhhhhhiihhhhh..',
    '..hhhhhhH..Hhhhh..',
    '..hhhhhH.....hhh..',
    '..hhhhH.......hh..',
    '..hhhhH.......hH..',
    '..hhhhH.......H...',
    '..hhhhH...........',
    '..hhhhH...........',
    '..hhhh............',
    '..hhhH............',
    '..hhhH............',
    '..hhhH............',
    '...hhH............',
    '...hH.............',
  ],
  // 세린: 높이 묶어 뒤로 늘어뜨린 말총머리, 얼굴 옆 잔머리
  pony: [
    '...hhh............',
    '..hhihh...........',
    '.hhHthhhhhhhh.....',
    '.hH.hhiiiihhhh....',
    'hH.hhhhiihhhhhh...',
    'hH.hhhhhhhhhhhhh..',
    'hH.hhhhhhhhhhhhH..',
    'hH.hhhhhhhh.hhhH..',
    '.hH.hhH.hH....hH..',
    '.hH.hH........h...',
    '.hH..H........h...',
    '..hH..............',
    '..hH..............',
    '...H..............',
  ],
  // 솔: 양 갈래
  pigtails: [
    '..................',
    '..................',
    '.....hhhhhhhh.....',
    '....hhiiiihhhh....',
    '...hhhhhhhhhhhh...',
    '.thhhhhhhhhhhhhh..',
    'hh.hhhhhhhhhhhhH..',
    'hh.hhhhHhhhHhhH...',
    'hH.hhhH........h..',
    'hH..hH............',
    '.H................',
  ],
  // 코윈: 단정하게 옆으로 빗은 금발, 앞머리 끝이 살짝 솟음
  neat: [
    '..................',
    '..................',
    '......hhhhhhh.....',
    '....hhhiiiiihhh...',
    '...hhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhhH.',
    '..hhhhhhhhhhhhhH..',
    '..hhhhhHhhhH.hH...',
    '..hhhH...........',
    '..hhH.............',
    '...H..............',
  ],
  // 브란 · 홀트 · 도르크: 짧게 깎은 머리
  cropped: [
    '..................',
    '..................',
    '..................',
    '.....hhhhhhhh.....',
    '....hiiiiiihhhh...',
    '...hhhhhhhhhhhhh..',
    '...hhhhhhhhhhhhH..',
    '...hhhhH...H.hH...',
    '...hhH............',
    '...hH.............',
  ],
  // 카스: 덥수룩하게 뻗친 붉은 머리, 귀를 덮음
  wild: [
    '..................',
    '.....h..h..h......',
    '....hhhhhhhhhh....',
    '...hhhiiiihhhhh...',
    '..hhhhhiihhhhhhh..',
    '.hhhhhhhhhhhhhhhh.',
    '.hhhhhhhhhhhhhhhH.',
    'hhhhhhhhhhhhh.hhH.',
    '.hhhhH.hHhH.h..H..',
    'hhhhhH............',
    '.hhhH.............',
    'hhhhH.............',
    '.hhH..............',
    '..hH..............',
  ],
  // 바렉: 뒤로 넘긴 흰 긴 머리, 어깨까지
  white_long: [
    '..................',
    '..................',
    '......hhhhhh......',
    '....hhhiiiihhh....',
    '...hhhhhiihhhhh...',
    '..hhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhH...',
    '..hhhhhhH....hH...',
    '..hhhhhH.....H....',
    '..hhhhhH..........',
    '..hhhhH...........',
    '..hhhhH...........',
    '..hhhhH...........',
    '..hhhh............',
    '..hhhH............',
    '..hhhH............',
    '...hhH............',
    '...hH.............',
  ],
  // 에다 · 마르타 · 마을 아낙: 틀어 올린 쪽머리
  bun: [
    '..................',
    '..hhh.............',
    '.hhihhhhhhhh......',
    '.hhhhhiiiihhhh....',
    '..hhhhhhiihhhhh...',
    '..hhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhH..',
    '..hhhhhHhhH..hH...',
    '..hhhH............',
    '..hhH.............',
    '...H..............',
  ],
  // 고드윈: 벗어진 머리, 옆과 뒤에만 흰 머리
  bald: [
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '..................',
    '...hh.............',
    '..hhhH............',
    '..hhH.............',
    '..hH..............',
    '..................',
  ],
  // 토비: 눈썹까지 덮는 바가지 머리
  mop: [
    '..................',
    '........h.........',
    '.....hhhhhhhhh....',
    '....hhiiiiihhhh...',
    '...hhhhhiihhhhhh..',
    '..hhhhhhhhhhhhhhh.',
    '..hhhhhhhhhhhhhhH.',
    '..hhhhhhhhhhhhhH..',
    '..hhhhHhHhhHhhH...',
    '..hhhH............',
    '...hH.............',
  ],
  // 핀: 제멋대로 뻗은 짧은 머리
  scruffy: [
    '..................',
    '.....h..h.h.......',
    '....hhhhhhhhhh....',
    '...hhhiihhhhhhh...',
    '..hhhhhhhhhhhhhh..',
    '..hhhhhhhhhhhhhhh.',
    '.hhhhhhhhhhhhhhH..',
    '..hhhhhhHhh.hhH...',
    '.hhhH...H.....H...',
    '..hH..............',
  ],
  // 페트로: 기름 발라 넘긴 머리 (윤기)
  slick: [
    '..................',
    '..................',
    '..................',
    '.....hhhhhhhh.....',
    '....hhiiiiiihhh...',
    '...hhhhhhhhhhhhH..',
    '..hhhhhhhhhhhhH...',
    '..hhhhhH....H.....',
    '..hhhH............',
    '...hH.............',
  ],
  // 오렌 · 재의 손: 두건
  hood: [
    '..................',
    '..................',
    '.....ooooooo......',
    '....ooqqqqoooo....',
    '...oooooooooooo...',
    '..ooooooooooooooO.',
    '..ooooooooooooooO.',
    '..oooooOOOOOOO.O..',
    '..ooooO.......O...',
    '..ooooO...........',
    '..ooooO...........',
    '..ooooO...........',
    '..ooooO...........',
    '..oooooO..........',
    '...ooooO..........',
  ],
  // 일사: 너울
  veil: [
    '..................',
    '..................',
    '.....ooooooo......',
    '....oqqqqqoooo....',
    '...oooooooooooo...',
    '..ooooooooooooooO.',
    '..oooooooooooooO..',
    '..ooooooOOOOOO.O..',
    '..ooooO.......O...',
    '..ooooO...........',
    '..ooooO...........',
    '..ooooO...........',
    '..oooo............',
    '..oooo............',
    '..oooo............',
    '..oooO............',
    '...oO.............',
  ],
  // 하멜: 챙이 앞으로 난 어부 모자
  cap: [
    '..................',
    '..................',
    '.....ooooooo......',
    '....oqqqqqoooo....',
    '...oooooooooooo...',
    '..oooooooooooooo..',
    '..OOOOOOOOOOOOOOOO',
    '..hhhH............',
    '..hhH.............',
    '...hH.............',
  ],
  // 가렛 · 경비병 · 등불 기사: 둥근 투구
  helmet: [
    '..................',
    '..................',
    '......mmmmmm......',
    '....mmnnnnmmmm....',
    '...mmmnnmmmmmmm...',
    '..mmmmmmmmmmmmmm..',
    '..mmmmmmmmmmmmmmM.',
    '..MMMMMMMMMMMMMMM.',
    '..mmmM.........m..',
    '..mmmM............',
    '..mmM.............',
    '...M..............',
  ],
};
HAIRMAP.short = HAIRMAP.side;
HAIRMAP.messy = HAIRMAP.side;
HAIRMAP.long = HAIRMAP.long_bangs;

// 수염: 턱선을 따라 단정하게 (얼굴 아래쪽 기준 — 마지막 줄이 턱 끝 아래 한 칸)
const BEARDMAP = {
  beard_short: [
    '...........',
    '..r........',
    '.Rr..rrr...',
    '.RRr.....r.',
    '..RRrrrrR..',
    '....RRRR...',
  ],
  beard_long: [
    '...r.......',
    '..rr.....r.',
    '.Rrr.rrrrr.',
    '.RRrrrrrrr.',
    '..Rrrrrrrr.',
    '...Rrrrrrr.',
    '....rrrrrR.',
    '....Rrrrr..',
    '.....RrrR..',
    '......RR...',
  ],
};

function stamp(g, map, x, y, pal) {
  if (!map) return;
  for (let r = 0; r < map.length; r++) {
    const row = map[r];
    if (!row) continue;
    for (let k = 0; k < row.length; k++) {
      const ch = row[k];
      if (ch === '.' || !pal[ch]) continue;
      plot(g, x + k, y + r, pal[ch]);
    }
  }
}

function drawSpriteHead(g, L, x, y, B) {
  const skin = L.skin, skinD = dark(skin, 0.16);
  const ex = L.extras || [];
  const has = (e) => ex.includes(e);
  const hairC = L.hair, hairD = dark(hairC, 0.3);
  const hoodC = L.hood || L.veil || L.cap || L.top;
  const beardC = L.beard || hairC;
  const pal = {
    h: hairC, H: hairD, i: light(hairC, 0.3),
    r: beardC, R: dark(beardC, 0.22),
    o: hoodC, O: dark(hoodC, 0.3), q: light(hoodC, 0.16),
    m: '#a4aebe', M: '#6a7484', n: '#dce4ee',
    t: L.cloth3 || '#b02a30', g: '#e8c050', s: skin, S: skinD,
  };
  // 이목구비 기준 x
  const fx = x;
  const face = SFACES[L.face] || SFACES.oval;
  const H = face.length;
  stamp(g, face, x, y, pal);
  // 볼 · 콧날 그림자 (아주 옅게)
  plot(g, fx + 7, y + 7, mix(skin, skinD, 0.6));
  const E = L.eyes;
  // 눈썹 (앞머리에 가려도 그만)
  const brow = dark(hairC, 0.1);
  if (E === 'sharp') {
    plot(g, fx + 4, y + 3, brow);
    plot(g, fx + 5, y + 4, brow);
    plot(g, fx + 8, y + 4, brow);
  } else {
    box(g, fx + 4, y + 4, 2, 1, brow);
    plot(g, fx + 8, y + 4, brow);
  }
  // 눈: 가까운 눈 2×2 · 먼 눈 1×2. 윗줄 속눈썹, 아랫줄 눈동자
  const K = '#1a1220', eye = L.eye || '#3a3a3a', eyeL = light(eye, 0.45), W = '#f4f0ea';
  if (E === 'narrow') {
    box(g, fx + 4, y + 6, 2, 1, K);
    plot(g, fx + 8, y + 6, K);
  } else if (E === 'old' || E === 'tired') {
    box(g, fx + 4, y + 5, 2, 1, mix(skin, K, 0.35));
    plot(g, fx + 8, y + 5, mix(skin, K, 0.35));
    plot(g, fx + 4, y + 6, eye);
    plot(g, fx + 5, y + 6, K);
    plot(g, fx + 8, y + 6, eye);
  } else {
    box(g, fx + 4, y + 5, 2, 1, K);
    plot(g, fx + 8, y + 5, K);
    // 눈동자는 앞쪽(오른쪽), 밝은 칸은 뒤쪽
    plot(g, fx + 4, y + 6, E === 'sharp' ? eye : eyeL);
    plot(g, fx + 5, y + 6, eye);
    plot(g, fx + 8, y + 6, eye);
    if (E === 'soft' || (!L.male && E !== 'sharp')) plot(g, fx + 3, y + 5, K); // 바깥 속눈썹
    if (E === 'sharp') plot(g, fx + 3, y + 4, K); // 치켜 올라간 눈꼬리
  }
  // 입: 살짝 (여자 · 아이는 붉은 기)
  plot(g, fx + 7, y + H - 3, L.male ? mix(skin, '#5a2a2a', 0.22) : mix(skin, '#c04848', 0.35));
  // 볼그레함
  if (!L.male || L.face === 'child') {
    plot(g, fx + 3, y + 7, mix(skin, '#ff7a6a', 0.3));
    if (has('freckles')) plot(g, fx + 2, y + 7, mix(skin, '#8a4a30', 0.3));
  }
  // 흉터 · 표식 (작게)
  if (has('scar_brow')) plot(g, fx + 5, y + 4, light(skin, 0.3));
  if (has('scar_eye')) {
    plot(g, fx + 5, y + 4, '#d88a80');
    plot(g, fx + 5, y + 7, '#d88a80');
  }
  if (has('scar_cheek')) plot(g, fx + 2, y + 7, light(skin, 0.28));
  if (has('stubble')) {
    const st = mix(skin, hairC, 0.18);
    box(g, fx + 3, y + H - 2, 5, 1, st);
  }
  // 수염
  const beard = has('beard_long') ? BEARDMAP.beard_long : has('beard_short') ? BEARDMAP.beard_short : null;
  if (beard) stamp(g, beard, fx, y + H - 5, pal);
  if (has('mustache')) {
    box(g, fx + 6, y + H - 4, 3, 1, beardC);
  }
  if (has('mask')) {
    const mc = L.cloth2 || '#7c7c84';
    box(g, fx + 2, y + 7, 9, 3, mc);
    box(g, fx + 3, y + 10, 6, 1, dark(mc, 0.3));
  }
  // 머리 모양
  const style = L.hair_p || L.sHair;
  stamp(g, HAIRMAP[style] || HAIRMAP.side, x - HX, y - HY, pal);
  if (has('grey_streak')) {
    plot(g, x + 4, y - 1, '#d0ccc4');
    plot(g, x + 5, y, '#d0ccc4');
  }
  if (style === 'bald') {
    plot(g, x + 5, y + 1, light(skin, 0.35));
    plot(g, x + 6, y + 1, light(skin, 0.25));
  }
  // 땋은 머리 (어깨 앞으로) · 귀걸이
  if (has('braid')) {
    for (let k = 0; k < 7; k++) {
      plot(g, x + 1 + (k > 2 ? 1 : 0), y + 9 + k, k % 2 ? hairD : hairC);
      plot(g, x + 2 + (k > 2 ? 1 : 0), y + 9 + k, k % 2 ? hairC : hairD);
    }
    box(g, x + 2, y + 16, 2, 1, pal.t);
    plot(g, x + 2, y + 17, hairD);
  }
  if (has('earring')) plot(g, x + 2, y + 8, pal.g);
}

// 옷 특징 (몸통을 그린 뒤 · 머리 앞에): 초상화 옷차림에 맞춰
function outfitBody(g, L, o) {
  const { cx, torsoTop, legTop, B, lean } = o;
  const x0 = cx - Math.floor(B.torsoW / 2) + lean, x1 = x0 + B.torsoW - 1;
  const gold = '#d8b050';
  switch (L.outfit) {
    case 'coat': {
      // 이안: 깃을 세운 외투와 놋쇠 단추
      box(g, x0, torsoTop - 1, 3, 2, dark(L.top, 0.25));
      for (let y = torsoTop + 3; y < legTop; y += 3) plot(g, x1 - 1, y, gold);
      break;
    }
    case 'mantle':
    case 'shawl': {
      // 미라 · 엘라: 어깨를 덮는 망토와 앞섶의 브로치
      const mc = L.cloth;
      for (let k = 0; k < 5; k++) box(g, x0 - 1 - (k > 2 ? 1 : 0), torsoTop + k, B.torsoW + 1 + (k > 2 ? 1 : 0), 1, k === 4 ? dark(mc, 0.18) : mc);
      box(g, x0 - 2, torsoTop + 3, 1, 2, dark(mc, 0.3));
      if (L.outfit === 'mantle') {
        box(g, x1 - 1, torsoTop + 5, 2, legTop - torsoTop - 7, L.cloth2);
        plot(g, x1, torsoTop + 1, L.cloth2 === '#56704a' ? '#e8c050' : L.cloth2);
        plot(g, x1 - 1, torsoTop + 1, '#8ab070');
      }
      break;
    }
    case 'armor': {
      // 브란 · 가렛 · 등불 기사: 푸른 겉옷에 등불 문장
      const fw = Math.ceil(B.torsoW * 0.55);
      box(g, x1 - fw + 1, torsoTop + 2, fw, legTop - torsoTop - 2, L.cloth);
      box(g, x1 - fw + 1, torsoTop + 2, 1, legTop - torsoTop - 2, dark(L.cloth, 0.3));
      plot(g, x1 - 1, torsoTop + 4, '#f0e0a0');
      box(g, x1 - 2, torsoTop + 5, 2, 2, '#f0e0a0');
      box(g, x0, torsoTop, B.torsoW, 1, '#c8d0dc');
      break;
    }
    case 'leather': {
      // 세린: 가죽 조끼와 비스듬한 띠
      for (let k = 0; k < legTop - torsoTop; k++) plot(g, x0 + Math.round((k * (B.torsoW - 1)) / (legTop - torsoTop)), torsoTop + k, L.cloth3);
      plot(g, x1 - 2, torsoTop + 6, '#b0b4bc');
      break;
    }
    case 'tabard': {
      // 코윈: 쇠사슬 옷 위 푸른 겉옷과 금빛 문장
      box(g, x0, torsoTop, B.torsoW, 2, L.cloth);
      box(g, x0, torsoTop + 2, 2, legTop - torsoTop - 2, dark(L.cloth, 0.15));
      plot(g, x1 - 2, torsoTop + 4, '#f0e0a0');
      box(g, x1 - 3, torsoTop + 5, 3, 2, '#f0e0a0');
      break;
    }
    case 'dark': {
      // 카스: 검은 옷에 붉은 깃
      box(g, x0 + 1, torsoTop, B.torsoW - 1, 1, L.cloth3);
      box(g, x1 - 1, torsoTop + 1, 1, legTop - torsoTop - 3, L.cloth3);
      break;
    }
    case 'warden': {
      // 바렉: 흰 옷에 금빛 어깨 망토와 앞단
      for (let k = 0; k < 4; k++) box(g, x0 - 1, torsoTop + k, B.torsoW + 2 - (k === 3 ? 1 : 0), 1, k === 3 ? dark(L.cloth2, 0.25) : L.cloth2);
      box(g, x1 - 1, torsoTop + 4, 1, legTop - torsoTop - 4, L.cloth2);
      break;
    }
    case 'monk':
      box(g, x0, legTop - 2, B.torsoW, 1, L.cloth3);
      plot(g, x1 - 1, legTop - 1, L.cloth3);
      plot(g, x1 - 1, legTop, L.cloth3);
      break;
    case 'priest':
      box(g, x0 + 1, torsoTop, B.torsoW - 2, 1, L.cloth2);
      plot(g, x1 - 1, torsoTop + 2, L.cloth3);
      plot(g, x1 - 1, torsoTop + 3, L.cloth3);
      plot(g, x1 - 1, torsoTop + 4, '#f0d070');
      break;
    case 'noble':
      box(g, x1, torsoTop, 1, legTop - torsoTop, L.cloth3);
      box(g, x1 - 2, torsoTop, 2, 2, L.cloth2);
      break;
    case 'apron': {
      box(g, x1 - 3, torsoTop + 2, 4, legTop - torsoTop - 2, L.cloth2);
      box(g, x1 - 3, torsoTop + 2, 1, legTop - torsoTop - 2, dark(L.cloth2, 0.2));
      break;
    }
    case 'guard':
      for (let k = 0; k < legTop - torsoTop; k++) plot(g, x1 - Math.round((k * (B.torsoW - 1)) / (legTop - torsoTop)), torsoTop + k, L.cloth3);
      break;
    case 'rags':
      plot(g, x0 + 2, torsoTop + 4, dark(L.top, 0.3));
      plot(g, x0 + 3, torsoTop + 7, L.cloth3);
      break;
    case 'tunic':
      plot(g, x1 - 1, torsoTop + 1, L.cloth2);
      break;
    default:
  }
}
// 앞팔 위에 얹는 것 (어깨 갑옷)
function outfitFront(g, L, o) {
  const { shF } = o;
  if (L.outfit === 'armor') {
    const [sx, sy] = shF;
    box(g, sx - 2, sy - 2, 5, 3, L.cloth2);
    box(g, sx - 1, sy - 2, 3, 1, light(L.cloth2, 0.35));
    box(g, sx - 2, sy + 1, 5, 1, dark(L.cloth2, 0.35));
  }
  if (L.outfit === 'tabard') {
    const [sx, sy] = shF;
    box(g, sx - 1, sy - 1, 3, 2, L.cloth);
  }
}

// ───── 재가 묻은 얼룩 (전투에서 재 칸이 3칸 넘게 차면) ─────
// 윤곽 안쪽에만, 위에서 아래까지 고르게 흩어진 작은 덩어리. 밑그림 색에 재 빛깔을 섞어 '묻은' 느낌
// 얼굴 · 손(피부)과 등불 불빛에는 묻히지 않음. k: 0~1 (얼마나 묻었나)
const ashCache = new WeakMap();
const ASH_RGB = [162, 158, 168];
function ahash(a, b) {
  let h = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x7f4a, 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export function ashOverlay(s, k, lookId) {
  const lv = Math.round(clamp(k, 0, 1) * 10);
  let m = ashCache.get(s.c);
  if (!m) ashCache.set(s.c, (m = {}));
  if (m[lv]) return m[lv];
  const w = s.c.width, h = s.c.height;
  const d = s.c.getContext('2d').getImageData(0, 0, w, h).data;
  const op = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 128;
  // 윤곽선(바깥과 닿은 칸)은 건드리지 않음 → 모양이 그대로 보임
  const inner = (x, y) => op(x, y) && op(x - 1, y) && op(x + 1, y) && op(x, y - 1) && op(x, y + 1);
  const skin = (LOOKS[lookId] || {}).skin;
  const SK = skin ? [skin, dark(skin, 0.16), dark(skin, 0.3)].map(hexToRgb) : [];
  const isSkin = (i) => SK.some((c) => Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]) < 60);
  const L = s.meta && s.meta.light;
  const ok = (x, y) => inner(x, y) && !isSkin((y * w + x) * 4) && !(L && Math.abs(x - L[0]) <= 3 && Math.abs(y - L[1]) <= 4);
  const [c, g] = makeCanvas(w, h);
  const img = g.createImageData(w, h), o = img.data;
  const put = (x, y, a) => {
    const i = (y * w + x) * 4;
    if (o[i + 3] && a <= 0.4) return;
    for (let j = 0; j < 3; j++) o[i + j] = d[i + j] + (ASH_RGB[j] - d[i + j]) * a;
    o[i + 3] = 255;
  };
  // 3×3 칸으로 나누고(발 기준 좌표라 숨 쉬는 그림이 바뀌어도 자리가 거의 그대로), 9줄 띠마다 얼룩 자리를 골라 고르게 흩음
  const kx = (x) => x - s.ax + 60, ky = (y) => y - s.foot + 90;
  const cells = new Map();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!ok(x, y)) continue;
      const cx = Math.floor(kx(x) / 3), cy = Math.floor(ky(y) / 3), key = cx * 1000 + cy;
      if (!cells.has(key)) cells.set(key, { cx, cy, px: [] });
      cells.get(key).px.push([x, y]);
    }
  const bands = new Map();
  for (const cl of cells.values()) {
    if (cl.px.length < 4) continue;
    const b = Math.floor(cl.cy / 3);
    if (!bands.has(b)) bands.set(b, []);
    bands.get(b).push(cl);
  }
  const q = lv / 10, per = q <= 0.5 ? 1 : 2;
  for (const [b, list] of bands) {
    list.sort((p, r) => ahash(p.cx, p.cy) - ahash(r.cx, r.cy));
    const n = Math.min(list.length, per - (ahash(b, 7) < 0.3 ? 1 : 0)); // 어떤 띠는 덜 묻음
    for (let i = 0; i < n; i++) {
      const cl = list[i];
      for (const [x, y] of cl.px) {
        const r = ahash(kx(x), ky(y));
        if (r < 0.62) put(x, y, r < 0.28 ? 0.7 : 0.45);
      }
      // 많이 묻으면 옆으로 조금 번짐
      if (q > 0.5) {
        const dx = ahash(cl.cx, cl.cy + 3) < 0.5 ? 3 : -3;
        for (const [x, y] of cl.px) if (ok(x + dx, y) && ahash(kx(x + dx), ky(y)) < 0.3) put(x + dx, y, 0.32);
      }
    }
  }
  // 작은 재 티
  for (const cl of cells.values()) for (const [x, y] of cl.px) if (ahash(kx(x) + 100, ky(y) + 100) < 0.008 + q * 0.01) put(x, y, 0.45);
  g.putImageData(img, 0, 0);
  m[lv] = c;
  return c;
}

const sprCache = new Map();
// 그림의 맨 위(머리 · 무기 끝)가 발에서 몇 칸 위인지 (그림마다 한 번만 잼)
const topCache = new WeakMap();
export function spriteTop(s) {
  let v = topCache.get(s);
  if (v == null) {
    v = 40;
    const c = s.c, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    find: for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++)
        if (d[(y * c.width + x) * 4 + 3] > 20) {
          v = s.foot - y;
          break find;
        }
    topCache.set(s, v);
  }
  return v;
}

// 그림에서 실제로 칠해진 가로 범위 [왼쪽, 오른쪽+1] (그림마다 한 번만 잼)
const spanCache = new WeakMap();
export function spriteSpan(s) {
  let v = spanCache.get(s);
  if (!v) {
    const c = s.c, w = c.width, d = c.getContext('2d').getImageData(0, 0, w, c.height).data;
    let l = w, r = 0;
    for (let i = 3, n = 0; i < d.length; i += 4, n++)
      if (d[i] > 20) {
        const x = n % w;
        if (x < l) l = x;
        if (x >= r) r = x + 1;
      }
    v = r > l ? [l, r] : [0, w];
    spanCache.set(s, v);
  }
  return v;
}

export function sprite(lookId, pose = 'idle0') {
  const key = lookId + ':' + pose;
  let s = sprCache.get(key);
  if (!s) {
    s = drawHumanoid(LOOKS[lookId] || LOOKS.villager_m, pose);
    sprCache.set(key, s);
  }
  return s;
}

function drawHumanoid(L, poseName) {
  const B = BUILDS[L.build || 'normal'];
  const kind = kindOf(poseName);
  const Wp = WEAPONS[L.weapon || 'none'] || WEAPONS.none;
  const pose = { ...POSES[poseName], ...((Wp.poses && (Wp.poses[poseName] || Wp.poses[kind])) || {}) };
  const [c, g] = makeCanvas(SPR_W, SPR_H);
  const meta = {};
  const cx = SPR_AX, fy = SPR_FOOT;
  const bob = pose.bob || 0;
  const lean = (pose.lean || 0) + (B.hunch || 0);
  const legTop = fy - B.legH + 1 + bob;
  const torsoTop = legTop - B.torsoH;
  const headTop = torsoTop - 1 - B.headH;
  const skin = L.skin, skinD = dark(skin, 0.3);
  const top = L.top, topD = dark(top, 0.35), topL = light(top, 0.18);
  const legs = L.legs || '#3a3040', legsD = dark(legs, 0.35);
  const boots = L.boots || '#2a2028';
  const sway = kind === 'walk' ? (poseName === 'walk0' || poseName === 'walk2' ? 1 : 0) : 0;
  const shoulderY = torsoTop + 2;
  // 몸이 오른쪽으로 비스듬히 돌아 있음: 가까운 팔(앞팔)은 왼쪽 어깨 · 먼 팔(뒷팔)은 오른쪽 어깨
  const shF = [cx - 2 + lean, shoulderY], shB = [cx - Math.floor(B.torsoW / 2) + B.torsoW - 1 + lean, shoulderY];

  // 망토
  if (L.cape) {
    const cc = L.cape;
    for (let y = torsoTop + 1; y < legTop + 9 + bob; y++) {
      const t = (y - torsoTop) / (legTop + 9 - torsoTop);
      const x0 = Math.round(cx - 4 - t * 4 - sway * t * 2 + lean * (1 - t));
      const x1 = Math.round(cx + 0 + lean * (1 - t));
      box(g, x0, y, x1 - x0, 1, y > legTop + 6 ? dark(cc, 0.2) : cc);
      plot(g, x0, y, dark(cc, 0.35));
    }
  }
  // 뒷머리(긴 머리는 몸 뒤로)
  // 뒷팔
  // 서 있을 때 빈 뒷손은 허리선 바로 바깥에 붙임 (체형마다 몸통 너비가 달라서 자리로 정함)
  const farHand = kind === 'idle' && !(Wp.poses && Wp.poses.idle && Wp.poses.idle.aB);
  const waistR = cx - Math.floor(B.torsoW / 2) + B.torsoW - 2;
  const armB = farHand ? armTo(g, shB, [waistR + 2, legTop - 1], B, topD, skinD) : arm(g, shB, pose.aB, B, topD, skinD);
  if (Wp.back) Wp.back(g, armB, Wp.angB ? Wp.angB[kind] : Wp.ang ? Wp.ang[kind] : 120, L, meta);
  // 다리
  const robeFull = L.robe === 'robe';
  if (pose.kneel) {
    // 무릎 꿇기
    box(g, cx - 3, fy - 3, 7, 3, legsD);
    box(g, cx + 2, fy - 6, 3, 4, legs);
    box(g, cx - 5, fy - 1, 4, 2, boots);
  } else if (!robeFull) {
    if (kind === 'idle') {
      // 서 있을 때: 오른쪽(앞쪽) 다리가 먼 다리 — 한 칸 위 · 어둡게, 왼쪽 다리가 가까운 다리
      leg(g, cx, legTop, cx + (pose.lf || 0), fy - 1, B.legW, legsD, dark(boots, 0.3));
      leg(g, cx - B.legW + 1, legTop, cx - B.legW + 1 + (pose.lb || 0), fy, B.legW, legs, boots);
    } else {
      leg(g, cx - B.legW + 1, legTop, cx - B.legW + 1 + (pose.lb || 0), fy - (pose.lbl || 0), B.legW, legsD, dark(boots, 0.3));
      leg(g, cx, legTop, cx + (pose.lf || 0), fy - (pose.lfl || 0), B.legW, legs, boots);
    }
  }
  // 몸통
  for (let y = torsoTop; y < legTop; y++) {
    const t = (legTop - y) / B.torsoH;
    const sh = Math.round(lean * t);
    const waist = y > legTop - 4 ? 1 : 0;
    const x0 = cx - Math.floor(B.torsoW / 2) + sh + (waist && B.torsoW > 8 ? 1 : 0);
    const w = B.torsoW - waist - (waist && B.torsoW > 8 ? 1 : 0);
    box(g, x0, y, w, 1, top);
    plot(g, x0, y, topD);
    if (B.torsoW >= 10) plot(g, x0 + 1, y, topD);
    plot(g, x0 + w - 1, y, topL);
  }
  // 허리띠 / 옷 장식
  box(g, cx - Math.floor(B.torsoW / 2) + 1, legTop - 2, B.torsoW - 2, 1, L.trim || dark(top, 0.5));
  if (L.scarf) {
    box(g, cx - 3 + lean, torsoTop, 7, 2, L.scarf);
    box(g, cx - 4 + lean - sway, torsoTop + 2, 2, 4, L.scarf);
  }
  // 외투 자락 / 로브 / 치마
  const skirt = L.robe ? (L.robe === 'robe' ? fy - legTop : 8) : L.coat || 0;
  if (skirt) {
    const sc = L.robeColor || top;
    for (let y = legTop; y < Math.min(fy + 1, legTop + skirt); y++) {
      const k = y - legTop;
      const w = B.torsoW + Math.floor(k / 3);
      const x0 = cx - Math.floor(w / 2) - (kind === 'walk' ? (sway ? 1 : 0) : 0);
      box(g, x0, y, w, 1, sc);
      plot(g, x0, y, dark(sc, 0.35));
      plot(g, x0 + w - 1, y, light(sc, 0.12));
      if (L.coat && k > 1) plot(g, cx + 1, y, dark(sc, 0.25));
    }
    if (robeFull) {
      box(g, cx + (pose.lf || 0) + 1, fy - 1, 3, 2, boots);
      box(g, cx - 3 + (pose.lb || 0), fy, 3, 1, dark(boots, 0.3));
    }
  }
  // 옷차림 특징
  outfitBody(g, L, { cx, torsoTop, legTop, B, lean });
  // 먼 손은 몸통보다 앞에 그려서 허리 옆으로 살짝 보이게
  if (farHand) box(g, waistR + 1, legTop - 2, 2, 2, skinD);
  // 목
  box(g, cx - 1 + lean, torsoTop - 1, 3, 1, skinD);
  // 머리
  drawSpriteHead(g, L, cx - Math.floor(B.headW / 2) + lean + HEADX, headTop, B);
  // 앞팔: 빈손으로 서 있으면 손을 등 선에서 떨어진 엉덩이 앞에 둠
  const nearTo = kind === 'idle' && !(Wp.poses && Wp.poses.idle && Wp.poses.idle.aF) ? [cx, legTop] : null;
  const drawF = (p, sl, hd) => (nearTo ? armTo(g, p, [nearTo[0] + p[0] - shF[0], nearTo[1]], B, sl, hd) : arm(g, p, pose.aF, B, sl, hd));
  // 앞팔이 몸통에 드리우는 그림자 (몸통 안에서만) — 팔과 몸이 한 덩어리로 보이지 않게
  g.save();
  g.beginPath();
  g.rect(cx - Math.floor(B.torsoW / 2) - 2, torsoTop, B.torsoW + 4, legTop - torsoTop + 3);
  g.clip();
  drawF([shF[0] + 1, shF[1]], topD, topD);
  g.restore();
  const armF = drawF(shF, topL, skin);
  outfitFront(g, L, { shF });
  if (Wp.front) Wp.front(g, armF, Wp.ang ? Wp.ang[kind] : 0, L, meta);
  outline(c);
  return { c, meta, ax: SPR_AX, foot: SPR_FOOT };
}

function leg(g, hx, hy, fx, fy, w, col, bootCol) {
  thick(g, hx + Math.floor(w / 2), hy, fx + Math.floor(w / 2), fy - 2, w, col);
  box(g, fx, fy - 2, w + 1, 3, bootCol);
  plot(g, fx + w + 1, fy, bootCol);
}

// 어깨에서 팔꿈치까지 곧게 내린 뒤 정한 자리로 손을 둠
function armTo(g, sh, hd, B, sleeve, hand) {
  const ex = sh[0], ey = sh[1] + B.up;
  thick(g, sh[0], sh[1], ex, ey, B.armW, sleeve);
  thick(g, ex, ey, hd[0], hd[1], B.armW, sleeve);
  box(g, hd[0] - 1, hd[1] - 1, 2, 2, hand);
  return hd;
}
function arm(g, sh, ang, B, sleeve, hand) {
  const [a1, a2] = ang || [10, 10];
  const [d1x, d1y] = dirv(a1), [d2x, d2y] = dirv(a2);
  const ex = sh[0] + d1x * B.up, ey = sh[1] + d1y * B.up;
  const hx = ex + d2x * B.low, hy = ey + d2y * B.low;
  thick(g, sh[0], sh[1], ex, ey, B.armW, sleeve);
  thick(g, ex, ey, hx, hy, B.armW, sleeve);
  box(g, Math.round(hx) - 1, Math.round(hy) - 1, 2, 2, hand);
  return [Math.round(hx), Math.round(hy)];
}

// ═════════════════ 괴물 스프라이트 ═════════════════
const monCache = new Map();
export function monster(kind, frame = 0) {
  const key = kind + ':' + frame;
  let s = monCache.get(key);
  if (!s) {
    const fn = MONSTERS[kind];
    s = fn ? fn(frame) : MONSTERS.shade(frame);
    monCache.set(key, s);
  }
  return s;
}

function mask(w, h) {
  const M = new Uint8Array(w * h);
  return {
    w, h, M,
    ell(cx, cy, rx, ry, v = 1) {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const dx = (x - cx) / rx, dy = (y - cy) / ry;
          if (dx * dx + dy * dy <= 1) M[y * w + x] = v;
        }
    },
    rect(x0, y0, ww, hh, v = 1) {
      for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + ww; x++) if (x >= 0 && y >= 0 && x < w && y < h) M[y * w + x] = v;
    },
    line(x0, y0, x1, y1, t, v = 1) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let i = 0; i <= n; i++) this.ell(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, t, t, v);
    },
    poly(pts, v = 1) {
      let minY = Infinity, maxY = -Infinity;
      for (const p of pts) {
        minY = Math.min(minY, p[1]);
        maxY = Math.max(maxY, p[1]);
      }
      for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
        const xs = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          if ((a[1] <= y + 0.5 && b[1] > y + 0.5) || (b[1] <= y + 0.5 && a[1] > y + 0.5)) {
            xs.push(a[0] + ((y + 0.5 - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
          }
        }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2)
          for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) if (x >= 0 && x < w && y >= 0 && y < h) M[y * w + x] = v;
      }
    },
    get(x, y) {
      return x >= 0 && y >= 0 && x < w && y < h ? M[y * w + x] : 0;
    },
  };
}

// 마스크를 재 질감으로 칠함
function paintAsh(g, m, base, R, opt = {}) {
  const { w, h } = m;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = m.get(x, y);
      if (!v) continue;
      let col = base;
      const edgeTop = !m.get(x, y - 1);
      const edgeR = !m.get(x + 1, y);
      const edgeL = !m.get(x - 1, y);
      if (edgeTop || edgeL) col = light(base, 0.12);
      if (edgeR) col = dark(base, 0.25);
      const n = R();
      if (n < 0.07) col = light(base, 0.1);
      else if (n < 0.22) col = dark(base, 0.22);
      if (v === 2) col = opt.inner || dark(base, 0.4);
      box(g, x, y, 1, 1, col);
    }
}
function wisps(m, R, x0, x1, yStart, maxLen) {
  for (let x = x0; x <= x1; x++) {
    if (R() < 0.45) continue;
    const len = Math.floor(R() * maxLen);
    for (let k = 0; k < len; k++) if (R() < 0.85) m.rect(x + (R() < 0.2 ? (R() < 0.5 ? -1 : 1) : 0), yStart + k, 1, 1);
  }
}
function eyesGlow(g, pts, col = '#f0f4ff') {
  for (const [x, y] of pts) {
    box(g, x, y, 1, 1, col);
  }
}

const MONSTERS = {
  shade(f) {
    const W = 36, H = 50;
    const [c, g] = makeCanvas(W, H);
    const R = rng(100 + f * 13);
    const m = mask(W, H);
    const sw = [0, 1, 0, -1][f % 4];
    m.ell(20 + sw, 13, 4.5, 5);
    m.ell(18 + sw, 23, 8, 7);
    m.poly([[11 + sw, 22], [26 + sw, 22], [24, 40], [13, 40]]);
    // 팔
    m.line(25 + sw, 21, 30, 31 + sw, 1.2);
    m.line(30, 31 + sw, 31, 36, 0.8);
    m.line(11 + sw, 21, 8, 32, 1.2);
    m.line(8, 32, 7, 37, 0.8);
    wisps(m, R, 12, 24, 40, 9);
    paintAsh(g, m, '#2e2a36', R);
    eyesGlow(g, [[21 + sw, 12], [23 + sw, 12]]);
    box(g, 21 + sw, 13, 3, 1, '#4a4656');
    outline(c, '#0a080e');
    return { c, ax: 18, foot: 46, eye: [22, 12] };
  },
  shade_big(f) {
    const W = 60, H = 66;
    const [c, g] = makeCanvas(W, H);
    const R = rng(200 + f * 7);
    const m = mask(W, H);
    const sw = [0, 1, 0, -1][f % 4];
    m.ell(36 + sw, 16, 6, 6);
    m.ell(30 + sw, 30, 15, 12);
    m.poly([[16, 30], [44 + sw, 30], [40, 54], [20, 54]]);
    m.line(43 + sw, 26, 52, 44, 2.5);
    m.line(52, 44, 54, 56, 1.8);
    m.line(17 + sw, 28, 10, 46, 2.5);
    m.line(10, 46, 9, 56, 1.8);
    wisps(m, R, 20, 40, 54, 10);
    paintAsh(g, m, '#2a2632', R);
    eyesGlow(g, [[37 + sw, 14], [40 + sw, 14], [38 + sw, 15]]);
    // 등의 작은 얼굴들
    for (let i = 0; i < 3; i++) {
      const x = 22 + i * 6 + sw, y = 30 + (i % 2) * 6;
      plot(g, x, y, '#8a8696');
      plot(g, x + 2, y, '#8a8696');
      plot(g, x + 1, y + 2, '#5a5666');
    }
    outline(c, '#0a080e');
    return { c, ax: 30, foot: 62, eye: [38, 14] };
  },
  shade_girl(f) {
    const W = 30, H = 40;
    const [c, g] = makeCanvas(W, H);
    const R = rng(300 + f * 3);
    const m = mask(W, H);
    m.ell(15, 12, 4.5, 5);
    m.rect(10, 11, 3, 9);
    m.rect(17, 11, 3, 7);
    m.ell(15, 22, 5, 5);
    m.poly([[10, 22], [20, 22], [22, 33], [8, 33]]);
    wisps(m, R, 9, 21, 33, 6);
    paintAsh(g, m, '#6a6878', R);
    eyesGlow(g, [[15, 12], [17, 12]], '#ffffff');
    outline(c, '#3a3848');
    return { c, ax: 15, foot: 37, eye: [16, 12] };
  },
  hound(f) {
    const W = 48, H = 34;
    const [c, g] = makeCanvas(W, H);
    const R = rng(400 + f * 5);
    const m = mask(W, H);
    const st = [0, 2, 0, -2][f % 4];
    m.ell(22, 16, 12, 6);
    m.ell(36, 12, 5, 4.5);
    m.poly([[38, 11], [46, 13], [45, 16], [38, 16]]);
    m.poly([[33, 8], [35, 3], [37, 8]]);
    // 다리
    m.line(14, 20, 12 - st, 30, 1);
    m.line(18, 20, 19 + st, 30, 1);
    m.line(28, 20, 26 + st, 30, 1);
    m.line(31, 19, 34 - st, 30, 1);
    // 꼬리
    m.line(10, 14, 4, 10 + st, 1);
    wisps(m, R, 3, 8, 8, 4);
    paintAsh(g, m, '#3a3440', R);
    eyesGlow(g, [[39, 11], [40, 11]], '#ff9040');
    box(g, 42, 16, 3, 1, '#d8d0c8');
    outline(c, '#0a080e');
    return { c, ax: 24, foot: 31, eye: [40, 11] };
  },
  colossus(f) {
    const W = 128, H = 132;
    const [c, g] = makeCanvas(W, H);
    const R = rng(500 + f * 11);
    const m = mask(W, H);
    const sw = [0, 1, 0, -1][f % 4];
    m.ell(66 + sw, 26, 14, 14);
    m.ell(62 + sw, 58, 36, 28);
    m.poly([[30, 60], [96 + sw, 60], [88, 118], [38, 118]]);
    m.line(92 + sw, 46, 112, 86, 7);
    m.line(112, 86, 116, 116, 5);
    m.line(34 + sw, 46, 16, 84, 7);
    m.line(16, 84, 12, 114, 5);
    wisps(m, R, 38, 88, 118, 12);
    paintAsh(g, m, '#2a2630', R);
    // 몸에 박힌 얼굴들
    for (let i = 0; i < 16; i++) {
      const x = 38 + R() * 50 + sw, y = 44 + R() * 60;
      if (!m.get(Math.round(x), Math.round(y))) continue;
      disc(g, x, y, 3, 3.5, '#4a4654');
      plot(g, x - 1, y - 1, '#c8c4d8');
      plot(g, x + 1, y - 1, '#c8c4d8');
      plot(g, x, y + 1.5, '#1a1820');
    }
    // 가슴의 불씨
    disc(g, 62 + sw, 62, 5, 5, '#1a1218');
    disc(g, 62 + sw, 62, 3, 3, '#ff7a3a');
    plot(g, 62 + sw, 62, '#ffe0a0');
    eyesGlow(g, [[64 + sw, 24], [70 + sw, 24], [65 + sw, 25], [71 + sw, 25]]);
    outline(c, '#0a080e');
    return { c, ax: 64, foot: 126, eye: [67, 24] };
  },
  bound(f) {
    const W = 72, H = 70;
    const [c, g] = makeCanvas(W, H);
    const R = rng(600 + f * 9);
    const m = mask(W, H);
    const sw = [0, 1, 0, -1][f % 4];
    m.ell(36 + sw, 16, 7, 8);
    m.poly([[26, 20], [46 + sw, 20], [52, 58], [20, 58]]);
    m.line(28, 26, 16, 38 + sw, 2);
    m.line(44, 26, 56, 38 - sw, 2);
    wisps(m, R, 20, 52, 58, 8);
    paintAsh(g, m, '#3a3440', R);
    // 두건 그림자
    disc(g, 37 + sw, 17, 4, 4, '#121016');
    eyesGlow(g, [[36 + sw, 16], [39 + sw, 16]], '#9ad0ff');
    // 사슬
    const chain = (x0, y0, x1, y1) => {
      const n = 10;
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n + Math.sin(i * 0.9 + f) * 1;
        box(g, x, y, 2, 2, i % 2 ? '#7a7e88' : '#b0b4bc');
      }
    };
    chain(16, 38 + sw, 0, 30);
    chain(56, 38 - sw, 71, 30);
    chain(36, 50, 36, 69);
    outline(c, '#0a080e');
    return { c, ax: 36, foot: 64, eye: [37, 16] };
  },
  lamp_guard(f) {
    const W = 48, H = 62;
    const [c, g] = makeCanvas(W, H);
    const R = rng(700);
    const sw = [0, 1, 0, -1][f % 4];
    const cr = (pts, col) => {
      const m = mask(W, H);
      m.poly(pts);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) if (m.get(x, y)) box(g, x, y, 1, 1, R() < 0.1 ? light(col, 0.3) : x % 5 === 0 ? dark(col, 0.15) : col);
    };
    cr([[24, 4 + sw], [30, 12 + sw], [24, 20 + sw], [18, 12 + sw]], '#e8f0f8');
    cr([[12, 22], [36, 22], [32, 42], [16, 42]], '#c8d8e8');
    cr([[8, 22], [14, 22], [10, 38], [5, 36]], '#b8c8d8');
    cr([[34, 22], [40, 22], [43, 36], [38, 38]], '#b8c8d8');
    cr([[16, 42], [22, 42], [20, 58], [14, 58]], '#a8b8c8');
    cr([[26, 42], [32, 42], [34, 58], [28, 58]], '#a8b8c8');
    box(g, 12, 22, 24, 2, '#c8a050');
    disc(g, 24, 31, 4, 4, '#fff4c0');
    plot(g, 24, 31, '#ffffff');
    box(g, 22, 11 + sw, 4, 1, '#3a5a8a');
    outline(c, '#1a2030');
    return { c, ax: 24, foot: 58, eye: [24, 11] };
  },
  heart(f) {
    // 회색의 심장 — 마지막 전투의 거대한 존재
    const W = 140, H = 150;
    const [c, g] = makeCanvas(W, H);
    const R = rng(800 + f);
    const m = mask(W, H);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + f * 0.2;
      m.ell(70 + Math.cos(a) * 34, 70 + Math.sin(a) * 40, 22, 26);
    }
    m.ell(70, 70, 40, 46);
    wisps(m, R, 30, 110, 112, 30);
    paintAsh(g, m, '#3a3644', R);
    for (let i = 0; i < 40; i++) {
      const x = 20 + R() * 100, y = 18 + R() * 100;
      if (!m.get(Math.round(x), Math.round(y))) continue;
      disc(g, x, y, 3, 3.5, '#57536a');
      plot(g, x - 1, y - 1, '#e0e4f0');
      plot(g, x + 1, y - 1, '#e0e4f0');
    }
    disc(g, 70, 70, 10, 12, '#1a1620');
    disc(g, 70, 70, 6, 7, '#e8ecff');
    disc(g, 70, 70, 3, 4, '#ffffff');
    outline(c, '#0a080e');
    return { c, ax: 70, foot: 140, eye: [70, 70] };
  },
};
export const MONSTER_KINDS = Object.keys(MONSTERS);

// 혼령 스프라이트 (사람 모습 그대로 회색으로)
const ghostCache = new Map();
export function ghostSprite(lookId, pose = 'idle0') {
  const key = lookId + ':' + pose;
  let s = ghostCache.get(key);
  if (!s) {
    const base = drawHumanoid(LOOKS[lookId], pose);
    const [c2, g2] = makeCanvas(base.c.width, base.c.height);
    g2.drawImage(base.c, 0, 0);
    ghostify(c2, { seed: 3 + pose.length, fadeFrom: base.foot - 14, holes: 0.05, alpha: 0.85 });
    s = { ...base, c: c2 };
    ghostCache.set(key, s);
  }
  return s;
}

// ═════════════════ 초상화 (64×64) ═════════════════
const P = 64, CX = 32;
const FACES = {
  oval: { y0: 15, y1: 44, hw: 11, taper: 1.4, start: 0.62 },
  soft: { y0: 15, y1: 43, hw: 11, taper: 1.8, start: 0.6 },
  square: { y0: 14, y1: 45, hw: 12, taper: 1.2, start: 0.74 },
  sharp: { y0: 15, y1: 44, hw: 10.5, taper: 1.15, start: 0.6 },
  long: { y0: 13, y1: 45, hw: 10.5, taper: 1.3, start: 0.66 },
  child: { y0: 17, y1: 43, hw: 11.5, taper: 2.2, start: 0.58 },
};
function faceHW(F, y) {
  const t = (y - F.y0) / (F.y1 - F.y0);
  if (t < 0 || t > 1) return 0;
  if (t < 0.14) return F.hw - 3 + 3 * Math.sqrt(t / 0.14);
  if (t < F.start) return F.hw;
  const k = (t - F.start) / (1 - F.start);
  return F.hw - (F.hw - 3.5) * Math.pow(k, F.taper);
}

const EXPRS = {
  neutral: { lid: 0, low: 0, brow: [0, 0], mouth: 'neutral' },
  soft: { lid: 0, low: 1, brow: [0, 0], mouth: 'soft' },
  smile: { closed: 'happy', brow: [-1, 0], mouth: 'grin', blush: true },
  sad: { lid: 1, look: 1, brow: [-2, 1], mouth: 'sad' },
  angry: { lid: 1, brow: [2, -1], mouth: 'teeth', tiltIn: true },
  surprised: { lid: -1, small: true, brow: [-2, -2], mouth: 'o' },
  hurt: { lid: 1, wink: true, brow: [2, 0], mouth: 'grimace' },
  serious: { lid: 1, brow: [1, 0], mouth: 'frown' },
  cry: { lid: 1, look: 1, brow: [-2, 1], mouth: 'wobble', tears: true },
  smirk: { lid: 1, brow: [0, -1], mouth: 'smirk' },
  flustered: { lid: 0, brow: [-1, 1], mouth: 'wobble', sweat: true, blush: true },
};

const portCache = new Map();
export function portrait(lookId, expr = 'neutral') {
  const key = lookId + ':' + expr;
  let c = portCache.get(key);
  if (!c) {
    c = drawPortrait(LOOKS[lookId] || LOOKS.villager_m, EXPRS[expr] ? expr : 'neutral');
    portCache.set(key, c);
  }
  return c;
}

function drawPortrait(L, exprName) {
  const [c, g] = makeCanvas(P, P);
  const E = EXPRS[exprName];
  const F = FACES[L.face] || FACES.oval;
  const skin = L.skin, skinS = dark(skin, 0.22), skinSS = dark(skin, 0.4), skinH = light(skin, 0.25);
  const hasX = (e) => L.extras && L.extras.includes(e);
  const shadeMode = !!L.shade;
  const big = L.build === 'big', child = L.build === 'child';

  // 머리카락 마스크 (1: 뒤, 2: 앞)
  const HM = hairMask(L, F);
  paintHair(g, HM, 1, L);

  // 어깨 · 옷
  const shTop = child ? 50 : big ? 46 : 47;
  const shMax = child ? 19 : big ? 28 : 24;
  if (L.outfit === 'mantle') disc(g, CX, shTop + 1, 16, 4, dark(L.cloth, 0.25)); // 등 뒤 두건 주름
  for (let y = shTop; y < P; y++) {
    const hw = Math.min(shMax, (child ? 8 : 9) + (y - shTop) * 3.2);
    for (let x = Math.round(CX - hw); x < Math.round(CX + hw); x++) {
      let col = L.cloth;
      if (x > CX + hw * 0.55) col = dark(L.cloth, 0.22);
      if (x < CX - hw * 0.7 && y < shTop + 6) col = light(L.cloth, 0.12);
      box(g, x, y, 1, 1, col);
    }
  }
  // 목
  const neckW = child ? 4 : big ? 6 : 4.5;
  for (let y = F.y1 - 5; y < shTop + 4; y++)
    for (let x = Math.round(CX - neckW); x < Math.round(CX + neckW); x++) box(g, x, y, 1, 1, x > CX + 1 ? skinS : skin);
  box(g, CX - neckW, F.y1 - 1, neckW * 2, 2, skinSS);
  outfitDetail(g, L, shTop, shMax);

  // 얼굴
  for (let y = F.y0; y <= F.y1; y++) {
    const hw = faceHW(F, y);
    const x0 = Math.round(CX - hw), x1 = Math.round(CX + hw);
    for (let x = x0; x < x1; x++) {
      let col = skin;
      if (x >= x1 - 3) col = skinS;
      if (x === x1 - 1 && y > F.y0 + 3) col = skinSS;
      if (y >= F.y1 - 1) col = skinS;
      if (x <= x0 + 3 && x > x0 && y > 29 && y < 37) col = skinH;
      box(g, x, y, 1, 1, col);
    }
  }
  // 귀
  if (!['long_bangs', 'long_part', 'veil', 'hood', 'wild', 'white_long', 'helmet'].includes(L.hair_p)) {
    const ex = Math.round(faceHW(F, 31));
    box(g, CX - ex - 2, 29, 2, 6, skin);
    plot(g, CX - ex - 1, 31, skinS);
    box(g, CX + ex, 29, 2, 6, skinS);
    plot(g, CX + ex, 31, skinSS);
    if (hasX('earring')) {
      plot(g, CX + ex + 1, 35, '#e0b040');
      plot(g, CX + ex + 1, 36, '#fff0a0');
    }
  }

  // 눈
  const ey = child ? 31 : 30;
  drawEyes(g, L, E, ey, skin, shadeMode);
  // 코
  plot(g, CX, ey + 4, skinS);
  plot(g, CX + 1, ey + 5, skinSS);
  plot(g, CX - 1, ey + 5, skinS);
  plot(g, CX - 1, ey + 3, skinH);
  // 입
  drawMouth(g, L, E, ey + 9, skin);
  // 뺨 · 주름 · 흉터 등
  if (E.blush || hasX('blush')) {
    for (const bx of [CX - 9, CX + 6]) {
      box(g, bx, ey + 5, 3, 1, mix(skin, '#e06070', 0.35));
      plot(g, bx + 1, ey + 6, mix(skin, '#e06070', 0.25));
    }
  }
  if (hasX('freckles')) for (const [fx, fy] of [[-7, 5], [-5, 6], [-8, 7], [5, 5], [7, 6], [4, 7]]) plot(g, CX + fx, ey + fy, mix(skin, '#8a4a30', 0.35));
  if (hasX('wrinkles') || hasX('wrinkles_light')) {
    const wc = dark(skin, 0.18);
    plot(g, CX - 6, ey + 8, wc);
    plot(g, CX + 5, ey + 8, wc);
    plot(g, CX - 6, ey + 9, wc);
    plot(g, CX + 5, ey + 9, wc);
    if (hasX('wrinkles')) {
      box(g, CX - 4, F.y0 + 4, 8, 1, wc);
      box(g, CX - 3, F.y0 + 6, 6, 1, wc);
      plot(g, CX - 11, ey, wc);
      plot(g, CX + 10, ey, wc);
      plot(g, CX - 11, ey + 1, wc);
      plot(g, CX + 10, ey + 1, wc);
    }
  }
  if (hasX('eyebags')) {
    box(g, CX - 8, ey + 3, 4, 1, dark(skin, 0.15));
    box(g, CX + 4, ey + 3, 4, 1, dark(skin, 0.15));
  }
  if (hasX('stubble') || hasX('beard_short')) {
    const sc = hasX('beard_short') ? L.beard || L.hair : mix(skin, L.hair, 0.3);
    for (let y = ey + 6; y <= F.y1; y++) {
      const hw = faceHW(F, y);
      for (let x = Math.round(CX - hw); x < Math.round(CX + hw); x++) {
        const nearMouth = Math.abs(x - CX) < 4 && Math.abs(y - (ey + 9)) < 2;
        if (nearMouth && !hasX('beard_short')) continue;
        if (hasX('beard_short')) {
          if (y >= ey + 7 && (Math.abs(x - CX) > 2 || y > ey + 10 || y === ey + 7)) {
            if (!(Math.abs(x - CX) < 3 && y >= ey + 8 && y <= ey + 10)) box(g, x, y, 1, 1, (x + y) % 3 === 0 ? dark(sc, 0.2) : sc);
          }
        } else if ((x + y) % 2 === 0 && y > ey + 7) box(g, x, y, 1, 1, sc);
      }
    }
  }
  if (hasX('mustache')) {
    box(g, CX - 4, ey + 7, 3, 1, L.beard || L.hair);
    box(g, CX + 1, ey + 7, 3, 1, L.beard || L.hair);
    plot(g, CX - 5, ey + 8, L.beard || L.hair);
    plot(g, CX + 4, ey + 8, L.beard || L.hair);
  }
  if (hasX('scar_brow')) {
    const sc = mix(skin, '#c07070', 0.45);
    plot(g, CX - 7, ey - 6, sc);
    plot(g, CX - 6, ey - 5, sc);
    plot(g, CX - 6, ey - 3, sc);
    plot(g, CX - 5, ey - 2, sc);
  }
  if (hasX('scar_cheek')) {
    const sc = mix(skin, '#c07070', 0.4);
    box(g, CX - 9, ey + 4, 4, 1, sc);
  }
  if (hasX('scar_chin')) plot(g, CX + 2, F.y1 - 2, mix(skin, '#c07070', 0.5));
  if (hasX('scar_eye')) {
    const sc = mix(skin, '#a05050', 0.5);
    for (let y = ey - 7; y <= ey + 6; y++) if (y < ey - 1 || y > ey + 2) plot(g, CX + 6 + (y > ey ? 1 : 0), y, sc);
  }
  if (hasX('dirt')) {
    box(g, CX + 5, ey + 6, 3, 2, mix(skin, '#5a4a3a', 0.4));
    plot(g, CX - 8, ey - 3, mix(skin, '#5a4a3a', 0.4));
  }
  if (hasX('mask')) {
    for (let y = ey + 4; y <= F.y1 + 2; y++) {
      const hw = faceHW(F, Math.min(y, F.y1)) + 1;
      box(g, CX - hw, y, hw * 2, 1, y % 3 === 0 ? dark(L.cloth2, 0.2) : L.cloth2);
    }
  }
  if (E.tears) {
    const tc = '#9ad0f0';
    for (let k = 0; k < 5; k++) {
      plot(g, CX - 7 + (k > 2 ? 0 : 0), ey + 3 + k, tc);
      plot(g, CX + 7, ey + 3 + k + 1, tc);
    }
    plot(g, CX - 7, ey + 3, '#ffffff');
  }
  if (E.sweat) {
    box(g, CX + 11, F.y0 + 6, 2, 3, '#a8d8f0');
    plot(g, CX + 11, F.y0 + 6, '#ffffff');
  }

  // 앞머리 · 머리 장식
  paintHair(g, HM, 2, L);
  if (hasX('beard_long')) {
    const bc = L.beard || L.hair;
    const m = mask(P, P);
    m.poly([[CX - 9, ey + 6], [CX + 9, ey + 6], [CX + 8, 58], [CX, 63], [CX - 8, 58]]);
    for (let y = 0; y < P; y++)
      for (let x = 0; x < P; x++) {
        if (!m.get(x, y)) continue;
        if (Math.abs(x - CX) < 3 && y >= ey + 8 && y <= ey + 10) continue;
        box(g, x, y, 1, 1, (x + Math.floor(y / 2)) % 4 === 0 ? dark(bc, 0.18) : x > CX + 4 ? dark(bc, 0.1) : bc);
      }
    box(g, CX - 2, ey + 9, 4, 1, dark(skin, 0.5));
  }
  if (hasX('braid')) {
    for (let i = 0; i < 6; i++) {
      const bx = CX + 13 + Math.min(i, 3), by = 40 + i * 4;
      disc(g, bx, by, 2.5, 2.2, i % 2 ? dark(L.hair, 0.15) : L.hair);
      plot(g, bx - 1, by - 1, light(L.hair, 0.25));
    }
    box(g, CX + 15, 62, 3, 2, L.cloth3 || '#b02a30');
  }

  outline(c);
  if (shadeMode) ghostify(c, { seed: 11, fadeFrom: 46, holes: 0.04, alpha: 0.95 });
  return c;
}

function drawEyes(g, L, E, ey, skin, shadeMode) {
  const style = L.eyes || 'kind';
  const lash = dark(L.hair === '#e8e4dc' || L.hair === '#ece8e0' ? '#6a6a6a' : L.hair, 0.5);
  const lashCol = style === 'soft' ? '#2a1a20' : lash;
  const ew = style === 'narrow' || style === 'sharp' ? 5 : 5;
  let eh = style === 'soft' || style === 'child' ? 3 : 2;
  let lid = (E.lid || 0) + (style === 'tired' || style === 'narrow' || style === 'old' ? 1 : 0);
  if (style === 'sharp' && !E.small) lid = Math.max(lid, 0);
  const iris = shadeMode ? '#ffffff' : L.eye;
  const irisD = shadeMode ? '#ffffff' : dark(L.eye, 0.35);
  const sclera = shadeMode ? '#d8dce8' : '#f2ece6';
  const skinS = dark(skin, 0.2);
  const brow = dark(L.hair === '#e8e4dc' || L.hair === '#ece8e0' ? '#a8a49c' : L.hair, 0.35);
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? CX - 3 - ew - 1 : CX + 3;
    const outer = side < 0 ? x0 : x0 + ew - 1;
    const inner = side < 0 ? x0 + ew - 1 : x0;
    const top = ey - 1 - (E.small ? 1 : 0);
    // 눈썹
    const by = ey - 4 - (E.small ? 1 : 0) - (style === 'child' ? 1 : 0);
    const [bIn, bOut] = E.brow || [0, 0];
    for (let k = 0; k < 6; k++) {
      const bx = side < 0 ? x0 - 1 + k : x0 + ew - k;
      const t = k / 5; // 0=바깥 → 1=안쪽
      const yy = Math.round(by + bOut * (1 - t) + bIn * t - (k === 2 || k === 3 ? 1 : 0));
      plot(g, bx, yy, brow);
      if (L.male && style !== 'child') plot(g, bx, yy - 1, k > 1 && k < 5 ? brow : dark(skin, 0.05));
    }
    if (E.closed === 'happy') {
      for (let k = 0; k < ew; k++) {
        const yy = k === 0 || k === ew - 1 ? ey + 1 : ey;
        plot(g, x0 + k, yy, lashCol);
      }
      continue;
    }
    if (E.wink && side > 0) {
      box(g, x0, ey + 1, ew, 1, lashCol);
      plot(g, inner, ey, lashCol);
      continue;
    }
    // 흰자 · 홍채
    const rows = eh + (E.small ? 1 : 0);
    for (let r = 0; r < rows; r++)
      for (let k = 0; k < ew; k++) {
        const x = x0 + k, y = top + 1 + r;
        let col = sclera;
        const irisC = E.small ? [2] : [1, 2, 3];
        const lookY = E.look || 0;
        if (irisC.includes(k) && r >= lookY) col = r === rows - 1 ? irisD : iris;
        if (k === 2 && r === Math.min(rows - 1, 1 + lookY) && !shadeMode) col = '#1a1418';
        if (k === 1 && r === lookY && !E.small && !shadeMode) col = '#ffffff';
        box(g, x, y, 1, 1, col);
      }
    // 윗눈꺼풀
    if (lid > 0) for (let r = 0; r < lid; r++) box(g, x0, top + 1 + r, ew, 1, skinS);
    const lidY = top + Math.max(0, lid);
    for (let k = 0; k < ew; k++) {
      let yy = lidY;
      const x = x0 + k;
      if (E.tiltIn && x === inner) yy += 1;
      if (E.look && x === outer) yy += 1;
      plot(g, x, yy, lashCol);
    }
    if (style === 'soft' || style === 'sharp') plot(g, outer + side, lidY - (style === 'sharp' ? 1 : 0), lashCol);
    // 아랫눈꺼풀
    if (E.low) box(g, x0 + 1, top + rows, ew - 2, 1, skinS);
    else plot(g, x0 + 2, top + rows + 1, dark(skin, 0.12));
  }
}

function drawMouth(g, L, E, my, skin) {
  const lip = L.male ? dark(skin, 0.38) : mix(dark(skin, 0.3), '#c05060', 0.35);
  const dk = '#3a1a20', teeth = '#f4f0ea';
  switch (E.mouth) {
    case 'soft':
      plot(g, CX - 2, my - 1, lip);
      box(g, CX - 1, my, 3, 1, lip);
      plot(g, CX + 2, my - 1, lip);
      break;
    case 'grin':
      plot(g, CX - 3, my - 1, lip);
      box(g, CX - 2, my, 5, 1, dk);
      box(g, CX - 2, my, 5, 1, teeth);
      box(g, CX - 1, my + 1, 3, 1, dk);
      plot(g, CX + 3, my - 1, lip);
      break;
    case 'sad':
      plot(g, CX - 3, my + 1, lip);
      box(g, CX - 2, my, 4, 1, lip);
      plot(g, CX + 2, my + 1, lip);
      break;
    case 'teeth':
      box(g, CX - 3, my - 1, 6, 1, dk);
      box(g, CX - 3, my, 6, 1, teeth);
      box(g, CX - 2, my + 1, 4, 1, dk);
      break;
    case 'o':
      box(g, CX - 1, my - 1, 2, 1, dk);
      box(g, CX - 2, my, 4, 2, dk);
      box(g, CX - 1, my + 2, 2, 1, dk);
      break;
    case 'grimace':
      box(g, CX - 3, my, 6, 1, teeth);
      plot(g, CX - 3, my - 1, dk);
      plot(g, CX - 1, my + 1, dk);
      plot(g, CX + 1, my - 1, dk);
      plot(g, CX + 3, my + 1, dk);
      break;
    case 'frown':
      box(g, CX - 2, my, 5, 1, lip);
      plot(g, CX - 3, my + 1, dark(skin, 0.2));
      break;
    case 'wobble':
      plot(g, CX - 3, my + 1, lip);
      plot(g, CX - 2, my, lip);
      plot(g, CX - 1, my + 1, lip);
      plot(g, CX, my, lip);
      plot(g, CX + 1, my + 1, lip);
      plot(g, CX + 2, my, lip);
      break;
    case 'smirk':
      box(g, CX - 2, my, 4, 1, lip);
      plot(g, CX + 2, my - 1, lip);
      plot(g, CX + 3, my - 2, lip);
      break;
    default:
      box(g, CX - 2, my, 5, 1, lip);
  }
}

// 머리카락 모양 (초상화)
function hairMask(L, F) {
  const m = mask(P, P);
  const st = L.hair_p;
  const top = F.y0;
  const R = rng(L.name || 'x');
  const cap = (ry = 9, drop = 0) => {
    m.ell(CX, top + 6 + drop, F.hw + 3, ry, 2);
  };
  const clearBelow = (fn) => {
    for (let x = 0; x < P; x++) {
      const yLim = fn(x);
      for (let y = Math.ceil(yLim); y < P; y++) if (m.get(x, y) === 2) m.M[y * P + x] = 0;
    }
  };
  switch (st) {
    case 'side': {
      m.ell(CX, top + 12, F.hw + 3, 14, 1);
      cap(10);
      // 옆으로 쓸어 넘긴 앞머리
      clearBelow((x) => {
        const base = 26 - (x - 20) * 0.28;
        return base + ((x * 7) % 3 === 0 ? 2 : 0);
      });
      m.rect(CX - F.hw - 2, top + 4, 3, 16, 2);
      m.rect(CX + F.hw - 1, top + 4, 3, 12, 2);
      m.ell(CX - 6, top - 1, 4, 3, 2);
      m.ell(CX + 3, top - 2, 4, 3, 2);
      break;
    }
    case 'long_bangs':
    case 'long_part': {
      m.ell(CX, top + 14, F.hw + 5, 17, 1);
      m.rect(CX - F.hw - 6, top + 14, (F.hw + 6) * 2, 28, 1);
      cap(10);
      if (st === 'long_bangs') {
        clearBelow((x) => 25 + ((x % 3) === 0 ? 2 : (x % 3) === 1 ? 1 : 0));
      } else {
        // 가운데 가르마
        clearBelow((x) => 18 + Math.abs(x - CX) * 0.9);
      }
      m.rect(CX - F.hw - 3, top + 6, 4, 30, 2);
      m.rect(CX + F.hw - 1, top + 6, 4, 30, 2);
      m.rect(CX - F.hw - 2, top + 36, 3, 4, 2);
      break;
    }
    case 'cropped': {
      m.ell(CX, top + 10, F.hw + 2, 12, 1);
      m.ell(CX, top + 4, F.hw + 2, 7, 2);
      clearBelow((x) => top + 5 - (Math.abs(x - CX) < 5 ? 1 : 0) + (Math.abs(x - CX) > 8 ? 4 : 0));
      m.rect(CX - F.hw - 1, top + 4, 2, 12, 2);
      m.rect(CX + F.hw - 1, top + 4, 2, 10, 2);
      break;
    }
    case 'pony': {
      m.ell(CX, top + 10, F.hw + 2, 12, 1);
      // 묶은 꼬리
      m.ell(CX + 13, top - 1, 5, 4, 1);
      m.poly([[CX + 12, top], [CX + 19, top + 4], [CX + 21, top + 26], [CX + 16, top + 36], [CX + 13, top + 20]], 1);
      cap(9);
      clearBelow((x) => (x < CX ? top + 6 : top + 7 + (x - CX) * 0.3));
      // 늘어진 한 가닥
      m.line(CX + 8, top + 5, CX + 10, top + 20, 0.8, 2);
      m.rect(CX - F.hw - 1, top + 6, 2, 8, 2);
      break;
    }
    case 'neat': {
      m.ell(CX, top + 10, F.hw + 2, 12, 1);
      cap(9);
      clearBelow((x) => (x < CX - 4 ? 21 : 22 - (x - CX) * 0.15));
      m.rect(CX - F.hw - 1, top + 4, 2, 13, 2);
      m.rect(CX + F.hw - 1, top + 4, 2, 13, 2);
      m.M[(top + 3) * P + CX - 4] = 0;
      break;
    }
    case 'bun': {
      m.ell(CX, top + 10, F.hw + 2, 13, 1);
      m.ell(CX, top - 3, 6, 5, 1);
      cap(9);
      clearBelow((x) => 17 + Math.abs(x - CX) * 0.8);
      m.rect(CX - F.hw - 2, top + 5, 3, 14, 2);
      m.rect(CX + F.hw - 1, top + 5, 3, 14, 2);
      break;
    }
    case 'bald': {
      m.ell(CX - F.hw - 1, 31, 3, 6, 2);
      m.ell(CX + F.hw + 1, 31, 3, 6, 2);
      break;
    }
    case 'mop':
    case 'scruffy': {
      m.ell(CX, top + 10, F.hw + 3, 13, 1);
      cap(11);
      clearBelow((x) => 23 + Math.floor(R() * 4));
      m.rect(CX - F.hw - 2, top + 4, 3, 14, 2);
      m.rect(CX + F.hw - 1, top + 4, 3, 12, 2);
      for (let i = 0; i < 5; i++) m.ell(CX - 10 + i * 5, top - 1 - (i % 2) * 2, 2, 2.5, 2);
      if (st === 'scruffy') m.rect(CX - F.hw - 3, top + 14, 4, 10, 1);
      break;
    }
    case 'slick': {
      m.ell(CX, top + 10, F.hw + 2, 12, 1);
      cap(8, -1);
      clearBelow((x) => top + 5 + Math.abs(x - CX) * 0.35 - (Math.abs(x - CX) < 2 ? -2 : 0));
      m.rect(CX - F.hw - 1, top + 3, 2, 12, 2);
      m.rect(CX + F.hw - 1, top + 3, 2, 12, 2);
      break;
    }
    case 'veil':
    case 'hood': {
      m.ell(CX, top + 12, F.hw + 6, 17, 1);
      m.rect(CX - F.hw - 8, top + 18, (F.hw + 8) * 2, 34, 1);
      m.ell(CX, top + 7, F.hw + 5, 12, 2);
      // 얼굴 부분을 비움
      for (let y = 0; y < P; y++)
        for (let x = 0; x < P; x++) {
          const fy = (y - (top + 17)) / (F.y1 - top - 8);
          const fx = (x - CX) / (F.hw + 0.5);
          if (fx * fx + fy * fy < 1 && y > top + (st === 'veil' ? 5 : 3)) m.M[y * P + x] = m.M[y * P + x] === 2 ? 0 : m.M[y * P + x];
        }
      break;
    }
    case 'wild': {
      m.ell(CX, top + 14, F.hw + 8, 18, 1);
      m.rect(CX - F.hw - 9, top + 14, (F.hw + 9) * 2, 24, 1);
      for (let i = 0; i < 8; i++) m.ell(CX - 18 + i * 5, top + 38 + (i % 3) * 3, 2.5, 4, 1);
      cap(11);
      clearBelow((x) => (x < CX ? 20 + (CX - x) * 0.5 : 20 + (x - CX) * 0.6) + (x % 4 === 0 ? 2 : 0));
      m.rect(CX - F.hw - 3, top + 6, 4, 26, 2);
      m.rect(CX + F.hw - 1, top + 6, 4, 26, 2);
      break;
    }
    case 'white_long': {
      m.ell(CX, top + 14, F.hw + 4, 16, 1);
      m.rect(CX - F.hw - 5, top + 14, (F.hw + 5) * 2, 30, 1);
      cap(8, -2);
      clearBelow((x) => top + 4 + Math.abs(x - CX) * 0.4);
      m.rect(CX - F.hw - 2, top + 3, 3, 30, 2);
      m.rect(CX + F.hw - 1, top + 3, 3, 30, 2);
      break;
    }
    case 'helmet': {
      m.ell(CX, top + 9, F.hw + 3, 11, 3);
      for (let x = 0; x < P; x++) for (let y = top + 12; y < P; y++) if (m.get(x, y) === 3) m.M[y * P + x] = 0;
      m.rect(CX - F.hw - 2, top + 9, 4, 16, 3);
      m.rect(CX + F.hw - 2, top + 9, 4, 16, 3);
      m.rect(CX - 1, top + 9, 3, 12, 3);
      break;
    }
    case 'cap': {
      m.ell(CX - F.hw, 30, 3, 6, 2);
      m.ell(CX + F.hw, 30, 3, 6, 2);
      m.ell(CX, top + 3, F.hw + 3, 7, 4);
      for (let x = 0; x < P; x++) for (let y = top + 6; y < P; y++) if (m.get(x, y) === 4) m.M[y * P + x] = 0;
      m.rect(CX - F.hw - 4, top + 5, (F.hw + 4) * 2, 2, 4);
      break;
    }
    case 'pigtails': {
      m.ell(CX, top + 10, F.hw + 2, 12, 1);
      m.ell(CX - F.hw - 5, top + 16, 4, 9, 1);
      m.ell(CX + F.hw + 5, top + 16, 4, 9, 1);
      cap(10);
      clearBelow((x) => 24 + (x % 3 === 0 ? 1 : 0));
      break;
    }
    default:
      cap(9);
  }
  return m;
}

function paintHair(g, m, layer, L) {
  const hc = L.hair;
  const hairD = dark(hc, 0.3), hairDD = dark(hc, 0.5), hairL = light(hc, 0.3);
  const grey = L.extras && L.extras.includes('grey_streak');
  for (let y = 0; y < P; y++)
    for (let x = 0; x < P; x++) {
      const v = m.get(x, y);
      if (layer === 2 && v === 3) {
        // 투구
        const s = '#9aa4b4';
        let col = s;
        if (x > CX + 6) col = dark(s, 0.25);
        if (y < 16 && x < CX) col = light(s, 0.35);
        if (!m.get(x, y + 1)) col = dark(s, 0.4);
        box(g, x, y, 1, 1, col);
        continue;
      }
      if (layer === 2 && v === 4) {
        const k = L.cap || '#3a4a5a';
        box(g, x, y, 1, 1, x > CX + 6 ? dark(k, 0.25) : k);
        continue;
      }
      if (v !== layer) continue;
      const isCloth = L.hair_p === 'veil' || L.hair_p === 'hood';
      const base = isCloth ? L.veil || L.hood || L.cloth : hc;
      let col = layer === 1 ? dark(base, 0.15) : base;
      const below = m.get(x, y + 1) !== v;
      if (below) col = dark(base, 0.4);
      else if (x > CX + 7) col = dark(base, layer === 1 ? 0.35 : 0.25);
      // 윤기
      const arc = Math.abs(Math.hypot((x - CX) * 0.8, y - 34) - 21);
      if (layer === 2 && arc < 1.2 && x < CX + 6 && !isCloth) col = hairL;
      if (!isCloth && (x + Math.floor(y / 3)) % 5 === 0 && !below && col !== hairL) col = layer === 1 ? hairDD : hairD;
      if (grey && (x * 3 + y) % 11 === 0) col = '#c8c4bc';
      box(g, x, y, 1, 1, col);
    }
}

function outfitDetail(g, L, shTop, shMax) {
  const C = L.cloth, C2 = L.cloth2, C3 = L.cloth3;
  const emblem = (x, y, col = '#f0e0a0') => {
    plot(g, x, y, col);
    box(g, x - 1, y + 1, 3, 2, col);
    box(g, x - 2, y + 3, 5, 2, col);
    plot(g, x, y + 3, '#fff8e0');
    box(g, x - 1, y + 5, 3, 1, dark(col, 0.3));
  };
  switch (L.outfit) {
    case 'coat': {
      // 높은 깃 + 목도리
      box(g, CX - 7, shTop - 3, 14, 4, C2);
      box(g, CX - 7, shTop - 3, 14, 1, light(C2, 0.2));
      box(g, CX + 3, shTop - 2, 4, 3, dark(C2, 0.25));
      box(g, CX - 9, shTop + 1, 3, 12, C2);
      box(g, CX - 9, shTop + 13, 3, 1, dark(C2, 0.3));
      box(g, CX - 12, shTop - 1, 4, 9, light(C, 0.1));
      box(g, CX + 8, shTop - 1, 4, 9, dark(C, 0.15));
      for (const by of [shTop + 7, shTop + 11, shTop + 15]) plot(g, CX + 2, by, '#c8a060');
      box(g, CX + 1, shTop + 3, 1, 16, dark(C, 0.35));
      break;
    }
    case 'mantle': {
      const m = mask(P, P);
      m.poly([[CX - 6, shTop], [CX + 6, shTop], [CX + 2, P], [CX - 2, P]]);
      for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) if (m.get(x, y)) box(g, x, y, 1, 1, C2);
      box(g, CX - 2, shTop + 2, 4, 2, '#d8b050');
      plot(g, CX - 1, shTop + 2, '#fff0b0');
      plot(g, CX - 1, shTop + 4, C3);
      plot(g, CX, shTop + 5, C3);
      for (let y = shTop + 4; y < P; y += 3) {
        plot(g, CX - 14 - (y % 2), y, dark(C, 0.2));
        plot(g, CX + 12 + (y % 2), y, dark(C, 0.3));
      }
      break;
    }
    case 'shawl': {
      for (let y = shTop; y < P; y++)
        for (let x = 0; x < P; x++) if ((x + y * 2) % 4 === 0) {
          const t = g.getImageData(x, y, 1, 1).data;
          if (t[3]) plot(g, x, y, dark(C, 0.15));
        }
      const m = mask(P, P);
      m.poly([[CX - 5, shTop + 1], [CX + 5, shTop + 1], [CX + 1, shTop + 12], [CX - 1, shTop + 12]]);
      for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) if (m.get(x, y)) box(g, x, y, 1, 1, C2);
      box(g, CX - 7, shTop + 11, 14, 2, dark(C, 0.3));
      break;
    }
    case 'armor': {
      // 목가리개 · 어깨 갑옷 · 문장
      box(g, CX - 8, shTop - 3, 16, 5, C2);
      box(g, CX - 8, shTop - 3, 16, 1, light(C2, 0.35));
      box(g, CX + 4, shTop - 2, 4, 4, dark(C2, 0.25));
      for (const side of [-1, 1]) {
        const px = CX + side * (shMax - 7);
        const col = side < 0 ? C2 : dark(C2, 0.2);
        disc(g, px, shTop + 7, 9, 6, col);
        box(g, px - 7, shTop + 3, 12, 1, light(C2, 0.4));
        box(g, px - 8, shTop + 11, 16, 1, dark(C2, 0.45));
        plot(g, px - 4, shTop + 6, dark(C2, 0.5));
        plot(g, px + 4, shTop + 6, dark(C2, 0.5));
      }
      emblem(CX, shTop + 6, C3);
      break;
    }
    case 'tabard': {
      for (let y = shTop; y < P; y++) for (let x = CX - shMax; x < CX + shMax; x++) if ((x + y) % 3 === 0) {
        const t = g.getImageData(x, y, 1, 1).data;
        if (t[3]) plot(g, x, y, dark(C, 0.25));
      }
      box(g, CX - 8, shTop + 3, 16, P - shTop, C2);
      box(g, CX + 4, shTop + 3, 4, P - shTop, dark(C2, 0.25));
      emblem(CX, shTop + 7, C3);
      box(g, CX - 6, shTop - 2, 12, 4, '#6a4a30');
      break;
    }
    case 'leather': {
      box(g, CX - 8, shTop - 5, 16, 7, C2);
      box(g, CX - 8, shTop - 5, 16, 1, light(C2, 0.25));
      box(g, CX + 3, shTop - 4, 5, 6, dark(C2, 0.25));
      for (let k = 0; k < 18; k++) box(g, CX - 14 + k, shTop + 4 + k, 3, 1, C3);
      plot(g, CX - 5, shTop + 13, '#c8ccd4');
      // 재의 손 표식(회색 손바닥)
      box(g, CX - 4, shTop - 3, 3, 3, light(C2, 0.35));
      plot(g, CX - 4, shTop - 4, light(C2, 0.35));
      plot(g, CX - 2, shTop - 4, light(C2, 0.35));
      break;
    }
    case 'apron': {
      box(g, CX - 9, shTop + 6, 18, P - shTop, C2);
      box(g, CX + 4, shTop + 6, 5, P - shTop, dark(C2, 0.2));
      box(g, CX - 9, shTop, 3, 7, C2);
      box(g, CX + 6, shTop, 3, 7, dark(C2, 0.15));
      box(g, CX - 5, shTop - 1, 10, 2, dark(C, 0.3));
      break;
    }
    case 'robe':
    case 'monk': {
      const m = mask(P, P);
      m.poly([[CX - 6, shTop - 1], [CX + 6, shTop - 1], [CX, shTop + 10]]);
      for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) if (m.get(x, y)) box(g, x, y, 1, 1, C2);
      box(g, CX - 7, shTop - 1, 2, 12, dark(C, 0.3));
      box(g, CX + 5, shTop - 1, 2, 12, dark(C, 0.4));
      if (L.outfit === 'monk') {
        box(g, CX - 1, shTop + 12, 2, 6, C3);
        plot(g, CX - 1, shTop + 18, '#fff0b0');
      }
      break;
    }
    case 'noble': {
      for (let y = shTop - 2; y < shTop + 6; y++) {
        const hw = Math.min(shMax, 10 + (y - shTop + 2) * 3);
        for (let x = Math.round(CX - hw); x < Math.round(CX + hw); x++)
          box(g, x, y, 1, 1, (x * 7 + y * 3) % 5 === 0 ? dark(C2, 0.3) : x > CX + hw * 0.5 ? dark(C2, 0.15) : C2);
      }
      for (let k = -8; k <= 8; k++) plot(g, CX + k, shTop + 10 + Math.round((k * k) / 16), k % 2 ? C3 : light(C3, 0.4));
      break;
    }
    case 'priest': {
      box(g, CX - 6, shTop - 1, 12, 3, C2);
      box(g, CX - 6, shTop + 2, 12, 1, dark(C2, 0.3));
      box(g, CX - 1, shTop + 4, 2, 6, C3);
      emblem(CX, shTop + 9, C3);
      break;
    }
    case 'rags':
    case 'tunic': {
      box(g, CX - 5, shTop - 1, 10, 2, dark(C, 0.35));
      box(g, CX - 1, shTop + 1, 2, 5, dark(C, 0.35));
      box(g, CX - 14, shTop + 8, 5, 5, C2);
      plot(g, CX - 14, shTop + 8, dark(C2, 0.3));
      if (L.outfit === 'rags') {
        box(g, CX + 8, shTop + 12, 4, 4, C3);
        for (let x = CX - 16; x < CX + 16; x += 3) plot(g, x, P - 1, dark(C, 0.4));
      }
      break;
    }
    case 'warden': {
      box(g, CX - 9, shTop - 6, 4, 10, C2);
      box(g, CX + 5, shTop - 6, 4, 10, dark(C2, 0.2));
      for (let y = shTop - 6; y < shTop + 4; y += 2) {
        plot(g, CX - 8, y, light(C2, 0.4));
        plot(g, CX + 6, y, C3);
      }
      for (let k = 0; k < 20; k++) {
        plot(g, CX - 10 - k, shTop + 2 + Math.floor(k * 0.6), C2);
        plot(g, CX + 9 + k, shTop + 2 + Math.floor(k * 0.6), dark(C2, 0.2));
      }
      emblem(CX, shTop + 6, C2);
      box(g, CX - 1, shTop + 13, 2, P - shTop - 13, C2);
      break;
    }
    case 'dark': {
      for (let y = shTop - 1; y < shTop + 8; y++) {
        const hw = Math.min(shMax, 9 + (y - shTop + 1) * 3.2);
        for (let x = Math.round(CX - hw); x < Math.round(CX + hw); x++) if (Math.abs(x - CX) > 5)
          box(g, x, y, 1, 1, (x * 5 + y * 7) % 4 === 0 ? dark(C2, 0.35) : x > CX ? dark(C2, 0.15) : C2);
      }
      box(g, CX - 1, shTop + 3, 2, 10, C3);
      break;
    }
    case 'guard': {
      box(g, CX - 12, shTop + 3, 24, P - shTop, C2);
      box(g, CX + 6, shTop + 3, 6, P - shTop, dark(C2, 0.25));
      box(g, CX - 12, shTop + 3, 24, 1, light(C2, 0.3));
      box(g, CX - 3, shTop + 6, 6, 8, C3);
      box(g, CX - 6, shTop - 2, 12, 4, '#6a4a30');
      break;
    }
    case 'rebel': {
      box(g, CX - 7, shTop - 3, 14, 6, C2);
      box(g, CX + 3, shTop - 2, 4, 5, dark(C2, 0.25));
      for (let k = 0; k < 16; k++) box(g, CX - 12 + k, shTop + 6 + k, 2, 1, C3);
      break;
    }
  }
}

// 프리로드 (첫 대화 때 멈칫하지 않도록)
export function warm(ids, exprs = ['neutral']) {
  for (const id of ids) {
    for (const e of exprs) portrait(id, e);
    for (const p of ['idle0', 'idle1', 'walk0', 'walk1', 'walk2', 'walk3']) sprite(id, p);
  }
}
