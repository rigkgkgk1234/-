// 캔버스 렌더러
import { SPR, variantOf } from './sprites.js';
import { BY_ID } from './items.js';
import { makeCanvas, hash2, mix, clamp, smooth } from './util.js';

const SKY_KEYS = [
  [0, '#0a0f2c', '#1b2452'],
  [4.5, '#0f1538', '#2a2d5e'],
  [6, '#4a6aa8', '#f4b088'],
  [7.5, '#5aa0e8', '#c4e6f8'],
  [16.5, '#5aa0e8', '#c4e6f8'],
  [18.3, '#4a5aa8', '#f49a6a'],
  [19.6, '#1d2456', '#6a4a7a'],
  [21, '#0a0f2c', '#1b2452'],
  [24, '#0a0f2c', '#1b2452'],
];

export function skyColors(hour, gloom) {
  let a = SKY_KEYS[0], b = SKY_KEYS[1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++)
    if (hour >= SKY_KEYS[i][0] && hour <= SKY_KEYS[i + 1][0]) {
      a = SKY_KEYS[i];
      b = SKY_KEYS[i + 1];
      break;
    }
  const t = (hour - a[0]) / (b[0] - a[0] || 1);
  let top = mix(a[1], b[1], t), bot = mix(a[2], b[2], t);
  if (gloom > 0) {
    top = mix(top, '#5a6270', gloom * 0.6);
    bot = mix(bot, '#8a929e', gloom * 0.6);
  }
  return [top, bot];
}

export function daylight(hour) {
  return clamp(smooth(5, 7.5, hour) * (1 - smooth(17.8, 20, hour)), 0, 1);
}

export class Renderer {
  constructor(canvas, game) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.game = game;
    this.light = makeCanvas(game.world.W, game.world.H);
    this.lctx = this.light.getContext('2d');
    this.limg = this.lctx.createImageData(game.world.W, game.world.H);
    this.stars = Array.from({ length: 90 }, (_, i) => [hash2(i, 1), hash2(i, 2) * 0.6, hash2(i, 3)]);
    this.hills = [];
    for (let x = 0; x < 400; x++) this.hills.push([Math.sin(x * 0.05) * 6 + Math.sin(x * 0.13 + 1) * 3, Math.sin(x * 0.08 + 3) * 4 + Math.sin(x * 0.19) * 2]);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.dpr = dpr;
    this.cv.width = Math.floor(window.innerWidth * dpr);
    this.cv.height = Math.floor(window.innerHeight * dpr);
    this.cv.style.width = window.innerWidth + 'px';
    this.cv.style.height = window.innerHeight + 'px';
  }

  get k() {
    return this.game.cam.k;
  }
  origin() {
    const { cam } = this.game;
    return [Math.round(this.cv.width / 2 - cam.x * cam.k), Math.round(this.cv.height / 2 - cam.y * cam.k)];
  }
  screenToWorld(sx, sy) {
    const [ox, oy] = this.origin();
    return [(sx * this.dpr - ox) / this.k, (sy * this.dpr - oy) / this.k];
  }

  spr(name, frame, wx, wy, alpha = 1, flipIdx = 0) {
    const s = SPR[name];
    if (!s) return;
    const img = Array.isArray(s.frames[frame]) ? s.frames[frame][flipIdx] : s.frames[frame % s.frames.length];
    const k = this.k;
    const [ox, oy] = this.o;
    if (alpha !== 1) this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(img, Math.round(ox + wx * k), Math.round(oy + wy * k), img.width * k, img.height * k);
    if (alpha !== 1) this.ctx.globalAlpha = 1;
  }

  draw(t) {
    const g = this.game;
    const w = g.world;
    const ctx = this.ctx;
    const k = this.k;
    ctx.imageSmoothingEnabled = false;
    this.o = this.origin();
    const [ox, oy] = this.o;
    const cw = this.cv.width, ch = this.cv.height;
    const hour = g.hour();
    const day = daylight(hour);
    const gloom = g.weather === 'clear' ? 0 : g.weatherAmt;

    // 1) 하늘
    const [top, bot] = skyColors(hour, gloom);
    const grd = ctx.createLinearGradient(0, 0, 0, ch);
    grd.addColorStop(0, top);
    grd.addColorStop(1, bot);
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, cw, ch);

    // 별
    const starA = (1 - day) * (1 - gloom);
    if (starA > 0.05) {
      for (const [sx, sy, tw] of this.stars) {
        const a = starA * (0.5 + 0.5 * Math.sin(t * 2 + tw * 20));
        ctx.fillStyle = `rgba(255,255,230,${a})`;
        const px = Math.max(1, Math.round(k / 2));
        ctx.fillRect(Math.round(sx * cw), Math.round(sy * ch), px, px);
      }
    }
    // 해 / 달
    {
      const isDay = hour >= 5.5 && hour < 19.5;
      const p = isDay ? (hour - 5.5) / 14 : ((hour + 24 - 19.5) % 24) / 10;
      const sx = cw * (0.1 + 0.8 * p);
      const sy = ch * (0.42 - Math.sin(p * Math.PI) * 0.32);
      const img = SPR[isDay ? 'sun' : 'moon'].frames[0];
      const sk = Math.max(2, k);
      ctx.globalAlpha = 1 - gloom * 0.7;
      if (isDay) {
        ctx.fillStyle = 'rgba(255,240,160,0.25)';
        ctx.beginPath();
        ctx.arc(sx, sy, 14 * sk, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.drawImage(img, Math.round(sx - 8 * sk), Math.round(sy - 8 * sk), 16 * sk, 16 * sk);
      ctx.globalAlpha = 1;
    }

    // 2) 먼 언덕 (패럴랙스)
    const groundScreenY = oy + 40 * 16 * k;
    const hillCols = [mix('#7aa0c8', '#1a2048', 1 - day), mix('#5f9a7a', '#152038', 1 - day)];
    for (let layer = 0; layer < 2; layer++) {
      const par = layer ? 0.45 : 0.25;
      const step = 4 * k;
      const baseY = groundScreenY - (layer ? 10 : 22) * 16 * k * 0.25 - (1 - par) * 0;
      ctx.fillStyle = hillCols[layer];
      const shift = (g.cam.x * k * par) / step;
      const n0 = Math.floor(shift);
      for (let i = -1; i < cw / step + 2; i++) {
        const hi = this.hills[((i + n0) % 400 + 400) % 400][layer];
        const h = (hi + 12) * k * (layer ? 2.2 : 3.2);
        const x = Math.round((i - (shift - n0)) * step);
        const y = Math.round(baseY - h + (g.cam.y * k * (1 - par)) * 0.0);
        ctx.fillRect(x, y + (oy * (1 - par)) * 0 , step, ch);
      }
    }

    // 구름
    for (let i = 0; i < 7; i++) {
      const name = 'cloud' + (i % 3);
      const img = SPR[name].frames[0];
      const sp = 3 + (i % 3);
      const wx = ((hash2(i, 9) * 2400 + t * sp) % 2400) - 300;
      const wy = 60 + hash2(i, 5) * 260;
      const par = 0.6;
      const sx = Math.round(wx * k - g.cam.x * k * par + cw / 2 - 1000 * k * 0.4);
      const sy = Math.round(oy * par + wy * k * 0.9);
      ctx.globalAlpha = (0.55 + 0.4 * day) * (1 - gloom * 0.3);
      if (gloom > 0.3) ctx.filter = 'none';
      ctx.drawImage(img, sx, sy, img.width * k, img.height * k);
    }
    ctx.globalAlpha = 1;
    if (gloom > 0.2) {
      ctx.fillStyle = `rgba(70,78,92,${gloom * 0.35})`;
      ctx.fillRect(0, 0, cw, ch);
    }

    // 3) 타일 범위
    const tk = 16 * k;
    const x0 = Math.max(0, Math.floor(-ox / tk) - 1), x1 = Math.min(w.W - 1, Math.ceil((cw - ox) / tk) + 1);
    const y0 = Math.max(0, Math.floor(-oy / tk) - 1), y1 = Math.min(w.H - 1, Math.ceil((ch - oy) / tk) + 1);
    this.vis = { x0, x1, y0, y1 };

    // 배경벽
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const bk = w.backAt(x, y);
        if (!bk) continue;
        const b = w.block(x, y);
        if (b && b.solid && !b.transparent && !b.roof) continue;
        const img = SPR[bk.sprite].frames[variantOf(x, y)];
        ctx.drawImage(img, ox + x * tk, oy + y * tk, tk, tk);
      }

    // 뒤에 그리는 오브젝트 (나무)
    const objs = [...w.objects.values()];
    for (const o of objs) if (o.def.behind) this.drawObject(o, t);

    // 전경 블록
    const snow = g.snowCover;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const b = w.block(x, y);
        if (!b) continue;
        let name = b.sprite, v = variantOf(x, y);
        if (b.id === 'grass' && w.isSolid(x, y - 1)) name = 'dirt';
        if (b.roof) name += roofShape(w, x, y);
        if (b.window && day < 0.6 && w.art[y * w.W + x] > 0.25) name += '_lit';
        const s = SPR[name];
        const img = s.frames[s.frames.length > 1 ? v % s.frames.length : 0];
        ctx.drawImage(img, ox + x * tk, oy + y * tk, tk, tk);
        // 테두리
        if (b.solid && !b.window && !b.transparent && !b.roof) {
          ctx.fillStyle = 'rgba(20,12,20,0.35)';
          if (!sameSolid(w, x, y - 1)) ctx.fillRect(ox + x * tk, oy + y * tk, tk, k);
          if (!sameSolid(w, x, y + 1)) ctx.fillRect(ox + x * tk, oy + (y + 1) * tk - k, tk, k);
          if (!sameSolid(w, x - 1, y)) ctx.fillRect(ox + x * tk, oy + y * tk, k, tk);
          if (!sameSolid(w, x + 1, y)) ctx.fillRect(ox + (x + 1) * tk - k, oy + y * tk, k, tk);
        }
        // 눈 쌓임
        if (snow > 0.05 && b.solid && w.inb(x, y - 1) && w.open[(y - 1) * w.W + x] && !w.isSolid(x, y - 1)) {
          const sh = roofShape(w, x, y);
          ctx.fillStyle = '#f4f8ff';
          const hpx = Math.max(1, Math.round(snow * 4));
          if (sh === '_L' || sh === '_R') {
            for (let i = 0; i < 16; i += 1) {
              const yy = sh === '_L' ? 15 - i : i;
              ctx.fillRect(ox + x * tk + i * k, oy + y * tk + (yy - hpx + 1) * k, k, hpx * k);
            }
          } else if (sh === '_P') {
            for (let i = 0; i < 16; i++) ctx.fillRect(ox + x * tk + i * k, oy + y * tk + Math.round(Math.abs(i - 7.5) - hpx) * k, k, hpx * k);
          } else ctx.fillRect(ox + x * tk, oy + y * tk, tk, hpx * k);
        }
      }

    // 오브젝트
    for (const o of objs) if (!o.def.behind) this.drawObject(o, t);

    // 입주민
    for (const r of g.residents) this.drawResident(r, t);

    // 파티클(먼지/연기)
    for (const p of g.particles) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1) * (p.a ?? 1);
      ctx.fillStyle = p.c;
      const s = Math.max(1, Math.round(p.s * k));
      ctx.fillRect(Math.round(ox + p.x * k), Math.round(oy + p.y * k), s, s);
    }
    ctx.globalAlpha = 1;

    // 4) 조명 오버레이
    this.drawLighting(day, gloom, t);

    // 5) 날씨
    this.drawWeather(t);

    // 6) 방 표시
    if (g.showRooms) this.drawRooms();

    // 7) 고스트 / 커서
    if (g.ghost) this.drawGhost(g.ghost);

    // 말풍선 & 플로터
    for (const r of g.residents) this.drawBubble(r, t);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of g.floaters) {
      const a = clamp(f.life / 0.6, 0, 1);
      ctx.globalAlpha = a;
      const fs = Math.round(7 * k * (f.big ? 1.3 : 1));
      ctx.font = `bold ${fs}px Galmuri11, monospace`;
      const sx = ox + f.x * k, sy = oy + f.y * k;
      ctx.lineWidth = Math.max(2, k);
      ctx.strokeStyle = '#2a1c1c';
      ctx.strokeText(f.text, sx, sy);
      ctx.fillStyle = f.c || '#ffe070';
      ctx.fillText(f.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }

  drawObject(o, t) {
    const d = o.def;
    let name = d.sprite;
    let frame = 0;
    if (d.door) {
      const g = this.game;
      const open = g.residents.some((r) => Math.abs(r.x - o.x) < 0.9 && r.y >= o.y - 0.5 && r.y <= o.y + 1.5);
      if (open) name += '_open';
    } else if (d.frames) {
      frame = Math.floor(t * (d.light ? 5 : 1.5) + o.phase) % d.frames;
    }
    this.spr(name, frame, o.x * 16, o.y * 16);
  }

  drawResident(r, t) {
    const pose = r.climbing ? 'climb' : r.state === 'sleep' ? 'sleep' : r.path.length ? (Math.floor(r.anim * 7) % 2 ? 'walk1' : 'walk0') : r.state === 'sit' ? 'idle' : 'idle';
    const img = r.spr[pose][r.dir];
    const k = this.k;
    const [ox, oy] = this.o;
    const ctx = this.ctx;
    if (r.state === 'sleep' && !r.path.length) {
      const bed = this.game.world.objects.get(r.bedId);
      if (bed && r.kind === 'person') {
        // 베개 위 머리만
        const bx = bed.x * 16 + (bed.def.w === 2 && bed.def.h === 1 ? 2 : 2);
        const by = (bed.y + bed.def.h - 1) * 16 - 3;
        ctx.drawImage(img, 3, 0, 10, 9, Math.round(ox + bx * k), Math.round(oy + by * k), 10 * k, 9 * k);
        return;
      }
    }
    const sy = r.state === 'sit' && !r.path.length ? 2 : 0;
    ctx.drawImage(img, Math.round(ox + r.x * 16 * k), Math.round(oy + (r.y * 16 + sy) * k), 16 * k, 16 * k);
    if (this.game.selected === r) {
      ctx.strokeStyle = '#ffe070';
      ctx.lineWidth = k;
      ctx.strokeRect(Math.round(ox + r.x * 16 * k), Math.round(oy + r.y * 16 * k), 16 * k, 16 * k);
    }
  }

  drawBubble(r, t) {
    const k = this.k;
    const [ox, oy] = this.o;
    const ctx = this.ctx;
    let bx = r.x * 16, by = r.y * 16 - 14;
    if (r.state === 'sleep' && r.bedId) {
      const bed = this.game.world.objects.get(r.bedId);
      if (bed) {
        bx = bed.x * 16 + 6;
        by = (bed.y + bed.def.h - 1) * 16 - 16;
      }
    }
    if (r.bubble) {
      const bob = Math.round(Math.sin(t * 4 + r.id) * 1.5);
      const name = r.bubble.type === 'coin' ? 'coin' : r.bubble.type === 'heart' ? 'heart' : 'zzz';
      if (r.bubble.type === 'coin') {
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        const cx = ox + (bx + 8) * k, cy = oy + (by + bob + 8) * k;
        ctx.beginPath();
        ctx.arc(cx, cy, 9 * k, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#2a1c1c';
        ctx.lineWidth = k;
        ctx.stroke();
      }
      this.spr(name, 0, bx, by + bob);
    }
    if (r.sayT > 0 && r.say) {
      const fs = Math.round(6 * k);
      ctx.font = `${fs}px Galmuri11, monospace`;
      const tw = ctx.measureText(r.say).width + 6 * k;
      const sx = ox + (r.x * 16 + 8) * k, sy = oy + (r.y * 16 - 10) * k - (r.bubble ? 16 * k : 0);
      ctx.fillStyle = '#fffaf0';
      ctx.fillRect(Math.round(sx - tw / 2), Math.round(sy - fs), Math.round(tw), Math.round(fs * 2));
      ctx.fillRect(Math.round(sx - k), Math.round(sy + fs), 2 * k, 2 * k);
      ctx.strokeStyle = '#2a1c1c';
      ctx.lineWidth = k;
      ctx.strokeRect(Math.round(sx - tw / 2), Math.round(sy - fs), Math.round(tw), Math.round(fs * 2));
      ctx.fillStyle = '#2a1c1c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.say, sx, sy);
    }
  }

  drawLighting(day, gloom, t) {
    const g = this.game;
    const w = g.world;
    const d = this.limg.data;
    const dayL = day * (1 - gloom * 0.35);
    const N = w.W * w.H;
    for (let i = 0; i < N; i++) {
      const L = Math.max(w.sky[i] * Math.max(dayL, 0.13), w.art[i] * 1.05, 0.03);
      const a = clamp(1 - L, 0, 1);
      const j = i * 4;
      d[j] = 6;
      d[j + 1] = 8;
      d[j + 2] = 26;
      d[j + 3] = Math.round(a * 235);
    }
    this.lctx.putImageData(this.limg, 0, 0);
    const ctx = this.ctx;
    const [ox, oy] = this.o;
    const tk = 16 * this.k;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.light, ox - tk / 2 + tk / 2, oy, w.W * tk, w.H * tk);
    ctx.imageSmoothingEnabled = false;
    // 맵 밖 (좌우/아래) 어둡게
    // 따뜻한 불빛 글로우
    const glowA = (1 - day) * 0.55 + 0.1;
    ctx.globalCompositeOperation = 'lighter';
    for (const o of w.objects.values()) {
      const L = o.def.light;
      if (!L) continue;
      const cx = ox + (o.x + o.def.w / 2) * tk;
      const cy = oy + (o.y + (L.dy === -1 ? 0.3 : o.def.h / 2)) * tk;
      if (cx < -300 || cy < -300 || cx > this.cv.width + 300 || cy > this.cv.height + 300) continue;
      const R = L.r * tk * 0.55;
      const fl = 1 + Math.sin(t * 9 + o.phase * 3) * 0.04;
      const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * fl);
      rg.addColorStop(0, `rgba(255,190,90,${0.35 * glowA * L.i})`);
      rg.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawWeather(t) {
    const g = this.game;
    if (g.weather === 'clear' || g.weatherAmt < 0.02) return;
    const ctx = this.ctx;
    const cw = this.cv.width, ch = this.cv.height;
    const k = this.k;
    const n = Math.floor(160 * g.weatherAmt);
    if (g.weather === 'rain') {
      ctx.fillStyle = 'rgba(170,200,240,0.55)';
      for (let i = 0; i < n; i++) {
        const sx = (hash2(i, 1) * cw + t * 60 * k) % cw;
        const sy = (hash2(i, 2) * ch + t * 420 * k * (0.8 + hash2(i, 3) * 0.4)) % ch;
        ctx.fillRect(Math.round(sx), Math.round(sy), Math.max(1, Math.round(k / 2)), 5 * k);
      }
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (let i = 0; i < n; i++) {
        const sp = 0.5 + hash2(i, 3);
        const sx = (hash2(i, 1) * cw + Math.sin(t * sp + i) * 12 * k + t * 10 * k) % cw;
        const sy = (hash2(i, 2) * ch + t * 40 * k * sp) % ch;
        const s = Math.round(k * (hash2(i, 4) < 0.3 ? 2 : 1));
        ctx.fillRect(Math.round(sx), Math.round(sy), s, s);
      }
    }
  }

  drawRooms() {
    const g = this.game;
    const w = g.world;
    const ctx = this.ctx;
    const [ox, oy] = this.o;
    const tk = 16 * this.k;
    const k = this.k;
    w.rooms.forEach((rm) => {
      ctx.fillStyle = rm.valid ? 'rgba(90,220,120,0.22)' : 'rgba(255,170,60,0.22)';
      for (const i of rm.cells) {
        const x = i % w.W, y = (i / w.W) | 0;
        ctx.fillRect(ox + x * tk, oy + y * tk, tk, tk);
      }
    });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    w.rooms.forEach((rm) => {
      const cx = ox + (rm.bbox.x + rm.bbox.w / 2) * tk;
      const cy = oy + (rm.bbox.y + rm.bbox.h / 2) * tk;
      const fs = Math.round(6 * k);
      ctx.font = `bold ${fs}px Galmuri11, monospace`;
      const l1 = `${rm.type} ★${rm.comfort}`;
      const l2 = rm.issues[0] || (rm.beds ? `침대 ${rm.beds}` : '완성!');
      const tw = Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width) + 8 * k;
      ctx.fillStyle = rm.valid ? 'rgba(30,80,40,0.85)' : 'rgba(110,60,20,0.85)';
      ctx.fillRect(Math.round(cx - tw / 2), Math.round(cy - fs * 1.4), Math.round(tw), Math.round(fs * 2.8));
      ctx.fillStyle = '#fff';
      ctx.fillText(l1, cx, cy - fs * 0.6);
      ctx.fillStyle = rm.valid ? '#b8f0c0' : '#ffd890';
      ctx.font = `${Math.round(fs * 0.85)}px Galmuri11, monospace`;
      ctx.fillText(l2, cx, cy + fs * 0.7);
    });
  }

  drawGhost(gh) {
    const ctx = this.ctx;
    const [ox, oy] = this.o;
    const tk = 16 * this.k;
    const k = this.k;
    const d = gh.def;
    const w = d && d.kind === 'obj' ? d.w : 1, h = d && d.kind === 'obj' ? d.h : 1;
    if (d && gh.show) {
      let name = d.sprite;
      if (d.roof) name += '';
      this.spr(name, 0, gh.x * 16, gh.y * 16, 0.6);
    }
    ctx.strokeStyle = gh.ok ? '#7dff9a' : '#ff6a6a';
    ctx.lineWidth = Math.max(2, Math.round(k * 0.75));
    ctx.setLineDash([3 * k, 2 * k]);
    ctx.strokeRect(ox + gh.x * tk, oy + gh.y * tk, w * tk, h * tk);
    ctx.setLineDash([]);
  }

  // 사진용: 집이 있는 영역을 통째로 렌더
  snapshot() {
    const g = this.game;
    const w = g.world;
    // 사용자가 만든 영역 찾기
    let minX = w.W, minY = w.H, maxX = 0, maxY = 0;
    for (let y = 0; y < w.H; y++)
      for (let x = 0; x < w.W; x++) {
        const b = w.block(x, y);
        const built = (b && !b.natural) || (w.backAt(x, y) && !w.backAt(x, y).natural) || (w.objectAt(x, y) && !w.objectAt(x, y).def.behind);
        if (built) {
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      }
    if (maxX < minX) {
      minX = 40; maxX = 72; minY = 28; maxY = 44;
    }
    minX = Math.max(0, minX - 4);
    maxX = Math.min(w.W - 1, maxX + 4);
    minY = Math.max(0, minY - 4);
    maxY = Math.min(w.H - 1, maxY + 3);
    const k = 4;
    const cv = makeCanvas((maxX - minX + 1) * 16 * k, (maxY - minY + 1) * 16 * k);
    const saved = { cv: this.cv, ctx: this.ctx, cam: { ...g.cam }, sel: g.selected, ghost: g.ghost, rooms: g.showRooms };
    this.cv = cv;
    this.ctx = cv.getContext('2d');
    g.cam.k = k;
    g.cam.x = ((minX + maxX + 1) / 2) * 16;
    g.cam.y = ((minY + maxY + 1) / 2) * 16;
    g.selected = null;
    g.ghost = null;
    g.showRooms = false;
    this.draw(performance.now() / 1000);
    // 워터마크
    const ctx = this.ctx;
    ctx.font = `bold ${8 * k}px Galmuri11, monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText('도트 하우스', cv.width - 4 * k + k, cv.height - 3 * k + k);
    ctx.fillStyle = '#fff';
    ctx.fillText('도트 하우스', cv.width - 4 * k, cv.height - 3 * k);
    this.cv = saved.cv;
    this.ctx = saved.ctx;
    Object.assign(g.cam, saved.cam);
    g.selected = saved.sel;
    g.ghost = saved.ghost;
    g.showRooms = saved.rooms;
    return cv;
  }
}

function sameSolid(w, x, y) {
  const b = w.block(x, y);
  return !!(b && b.solid && !b.transparent);
}

function isRoofish(w, x, y) {
  const b = w.block(x, y);
  return !!(b && b.solid);
}

export function roofShape(w, x, y) {
  const b = w.block(x, y);
  if (!b || !b.roof) return '';
  const upOpen = !w.isSolid(x, y - 1);
  if (!upOpen) return '';
  const l = isRoofish(w, x - 1, y), r = isRoofish(w, x + 1, y);
  if (!l && r) return '_L';
  if (l && !r) return '_R';
  if (!l && !r) return '_P';
  return '';
}
