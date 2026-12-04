// 진입점: 초기화 · 입력 · 게임 루프
import { buildAllSprites } from './sprites.js';
import { Game } from './game.js';
import { Renderer } from './render.js';
import { UI } from './ui.js';
import { initAudio, setSfx, setMusic, audioState } from './audio.js';
import { clamp } from './util.js';

const PREF_KEY = 'dothouse.prefs';

class App {
  constructor() {
    buildAllSprites();
    this.cv = document.getElementById('cv');
    this.game = new Game();
    this.renderer = new Renderer(this.cv, this.game);
    this.speed = 1;
    this.loadPrefs();
    this.ui = new UI(this.game, this);
    this.game.tool = { type: 'hand' };
    this.ui.setTool({ type: 'hand' });
    this.ui.hint('');
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.bindInput();
    const hasSave = this.game.hasSave() && this.game.load();
    if (hasSave) {
      this.ui.buildPalette();
      this.ui.updateTop();
    }
    this.ui.title(hasSave);
    document.getElementById('loading').remove();
    this.last = performance.now();
    this.saveT = 0;
    requestAnimationFrame((t) => this.loop(t));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.game.save();
    });
    window.addEventListener('pagehide', () => this.game.save());
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.installPrompt = e;
    });
  }

  afterStart(fresh) {
    initAudio();
    this.fitCamera();
    if (fresh) setTimeout(() => this.ui.help(), 300);
    else this.ui.toast(`다시 오셨군요! ${this.game.day}일차예요`, 'day');
  }

  loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      if (p.sfx === false) setSfx(false);
      if (p.music === false) setMusic(false);
    } catch (e) {}
  }
  savePrefs() {
    localStorage.setItem(PREF_KEY, JSON.stringify({ sfx: audioState.sfx, music: audioState.music }));
  }

  resize() {
    this.renderer.resize();
    const d = this.renderer.dpr;
    this.minK = Math.max(1, Math.round(d * 1.25));
    this.maxK = Math.round(d * 9);
    if (!this.kInit) {
      this.kInit = true;
      this.game.cam.k = Math.round(d * 3);
    }
    this.game.cam.k = clamp(this.game.cam.k, this.minK, this.maxK);
    this.game.cam.kc = this.game.cam.k;
  }

  fitCamera() {
    // 화면 세로에 약 22칸이 보이도록
    const d = this.renderer.dpr;
    const k = clamp(Math.round(this.cv.height / (22 * 16)), this.minK, this.maxK);
    this.game.cam.k = k;
    this.game.cam.kc = k;
    if (!this.game.cam.x) this.game.cam.x = 56 * 16;
    this.clampCam();
    void d;
  }

  clampCam() {
    const c = this.game.cam;
    const w = this.game.world;
    c.x = clamp(c.x, 0, w.W * 16);
    c.y = clamp(c.y, 4 * 16, w.H * 16 - 4 * 16);
  }

  // ───────── 입력 ─────────
  bindInput() {
    const cv = this.cv;
    const ptrs = new Map();
    let gest = null;
    const R = this.renderer;
    const g = this.game;

    const cellAt = (sx, sy) => {
      const [wx, wy] = R.screenToWorld(sx, sy);
      return [Math.floor(wx / 16), Math.floor(wy / 16), wx, wy];
    };
    const objCell = (def, sx, sy) => {
      const [, , wx, wy] = cellAt(sx, sy);
      // 손가락 기준 아래쪽 중앙 정렬
      return [Math.round(wx / 16 - def.w / 2), Math.round(wy / 16 - def.h + 0.5)];
    };
    const residentAt = (sx, sy, needBubble = false) => {
      const [, , wx, wy] = cellAt(sx, sy);
      let best = null, bd = 1e9;
      for (const r of g.residents) {
        let cx = r.x * 16 + 8, cy = r.y * 16 + 8;
        if (r.state === 'sleep' && r.bedId) {
          const b = g.world.objects.get(r.bedId);
          if (b) {
            cx = b.x * 16 + 8;
            cy = (b.y + b.def.h - 1) * 16 + 4;
          }
        }
        const hasCoin = r.bubble && r.bubble.type === 'coin';
        if (needBubble && !hasCoin) continue;
        // 버블은 머리 위 (터치하기 쉽게 크게)
        const dy = hasCoin ? Math.min(Math.abs(wy - cy), Math.abs(wy - (cy - 20))) : Math.abs(wy - cy);
        const dx = Math.abs(wx - cx);
        const tol = 14 + 24 / g.cam.k;
        if (dx < tol && dy < tol + 4) {
          const d = dx + dy;
          if (d < bd) {
            bd = d;
            best = r;
          }
        }
      }
      return best;
    };

    const updateGhost = (sx, sy, show = true) => {
      const t = g.tool;
      if (!t || t.type === 'hand') {
        g.ghost = null;
        return;
      }
      if (t.type === 'erase') {
        const [x, y] = cellAt(sx, sy);
        const o = g.world.objectAt(x, y);
        g.ghost = o ? { x: o.x, y: o.y, def: o.def, ok: false, show: false } : { x, y, ok: false, show: false };
        return;
      }
      const d = t.def;
      if (d.kind === 'obj') {
        const [x, y] = objCell(d, sx, sy);
        const ok = g.world.canPlaceObject(d, x, y).ok && g.canAfford(d.cost);
        g.ghost = { x, y, def: d, ok, show };
      } else {
        const [x, y] = cellAt(sx, sy);
        g.ghost = { x, y, def: d, ok: g.canAfford(d.cost), show: false };
      }
    };

    const applyLine = (x0, y0, x1, y1) => {
      // 브레젠햄 선
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      let x = x0, y = y0;
      for (let n = 0; n < 200; n++) {
        applyCell(x, y);
        if (x === x1 && y === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) {
          err += dy;
          x += sx;
        }
        if (e2 <= dx) {
          err += dx;
          y += sy;
        }
      }
    };
    const applyCell = (x, y) => {
      const t = g.tool;
      if (t.type === 'erase') g.erase(x, y);
      else if (t.type === 'item' && t.def.kind !== 'obj') g.paint(x, y, t.def);
    };

    const startPinch = () => {
      const [a, b] = [...ptrs.values()];
      if (gest && gest.mode === 'paint') g.cancelStroke();
      g.ghost = null;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      gest = {
        mode: 'pinch',
        d0: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        k0: g.cam.kc || g.cam.k,
        wp: R.screenToWorld(mx, my),
      };
    };

    cv.addEventListener('pointerdown', (e) => {
      initAudio();
      cv.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) {
        startPinch();
        return;
      }
      if (ptrs.size > 2) return;
      const sx = e.clientX, sy = e.clientY;
      gest = { mode: 'none', sx, sy, moved: false, t: performance.now() };
      // 팁 동전 먼저
      const rb = residentAt(sx, sy, true);
      if (rb) {
        g.collectTip(rb);
        gest.mode = 'done';
        return;
      }
      const t = g.tool;
      if (e.button === 1 || e.button === 2 || t.type === 'hand') {
        gest.mode = 'pan';
        return;
      }
      if (t.type === 'erase' || (t.type === 'item' && t.def.kind !== 'obj')) {
        gest.mode = 'paint';
        g.beginStroke();
        const [x, y] = cellAt(sx, sy);
        gest.cx = x;
        gest.cy = y;
        applyCell(x, y);
        updateGhost(sx, sy);
        return;
      }
      if (t.type === 'item') {
        gest.mode = 'obj';
        updateGhost(sx, sy);
      }
    });

    cv.addEventListener('pointermove', (e) => {
      const p = ptrs.get(e.pointerId);
      if (!p) {
        // 마우스 호버 미리보기
        if (e.pointerType === 'mouse') updateGhost(e.clientX, e.clientY);
        return;
      }
      const px = p.x, py = p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (!gest) return;
      if (gest.mode === 'pinch' && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const kc = clamp(gest.k0 * (d / gest.d0), this.minK, this.maxK);
        g.cam.kc = kc;
        g.cam.k = Math.round(kc);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const dpr = R.dpr;
        g.cam.x = gest.wp[0] - (mx * dpr - this.cv.width / 2) / g.cam.k;
        g.cam.y = gest.wp[1] - (my * dpr - this.cv.height / 2) / g.cam.k;
        this.clampCam();
        return;
      }
      if (Math.hypot(e.clientX - gest.sx, e.clientY - gest.sy) > 8) gest.moved = true;
      if (gest.mode === 'pan') {
        g.cam.x -= ((e.clientX - px) * R.dpr) / g.cam.k;
        g.cam.y -= ((e.clientY - py) * R.dpr) / g.cam.k;
        this.clampCam();
      } else if (gest.mode === 'paint') {
        const [x, y] = cellAt(e.clientX, e.clientY);
        if (x !== gest.cx || y !== gest.cy) {
          applyLine(gest.cx, gest.cy, x, y);
          gest.cx = x;
          gest.cy = y;
        }
        updateGhost(e.clientX, e.clientY);
      } else if (gest.mode === 'obj') {
        updateGhost(e.clientX, e.clientY);
      }
    });

    const end = (e) => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (!gest) return;
      if (gest.mode === 'pinch') {
        if (ptrs.size < 2) gest = { mode: 'done' };
        return;
      }
      if (gest.mode === 'paint') {
        g.endStroke();
        if (e.pointerType !== 'mouse') g.ghost = null;
      } else if (gest.mode === 'obj' && e.type !== 'pointercancel') {
        const gh = g.ghost;
        if (gh && gh.def) {
          g.beginStroke();
          g.placeObject(gh.x, gh.y, gh.def);
          g.endStroke();
        }
        if (e.pointerType !== 'mouse') g.ghost = null;
      } else if (gest.mode === 'pan' && !gest.moved) {
        // 탭: 입주민 / 방 정보
        const r = residentAt(gest.sx, gest.sy);
        if (r) {
          g.selected = r;
          this.ui.showResident(r);
          if (r.kind === 'cat') import('./audio.js').then((m) => m.sfx.meow());
          r.say = r.kind === 'cat' ? '냐~' : '안녕하세요!';
          r.sayT = 2;
        } else {
          const [x, y] = cellAt(gest.sx, gest.sy);
          const ri = g.world.inb(x, y) ? g.world.roomAt[y * g.world.W + x] : -1;
          if (ri >= 0) this.ui.showRoom(g.world.rooms[ri]);
          else this.ui.hideInfo();
        }
      }
      if (ptrs.size === 0) gest = null;
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !ptrs.size) g.ghost = null;
    });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());

    cv.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const wp = R.screenToWorld(e.clientX, e.clientY);
        const k = clamp(g.cam.k + (e.deltaY < 0 ? 1 : -1), this.minK, this.maxK);
        g.cam.k = k;
        g.cam.kc = k;
        g.cam.x = wp[0] - (e.clientX * R.dpr - this.cv.width / 2) / k;
        g.cam.y = wp[1] - (e.clientY * R.dpr - this.cv.height / 2) / k;
        this.clampCam();
      },
      { passive: false }
    );

    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? g.redo() : g.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        g.redo();
      } else if (e.key === 'e') this.ui.setTool({ type: 'erase' });
      else if (e.key === 'h' || e.key === 'Escape') this.ui.setTool({ type: 'hand' });
      const pan = 32;
      if (e.key === 'ArrowLeft') g.cam.x -= pan;
      if (e.key === 'ArrowRight') g.cam.x += pan;
      if (e.key === 'ArrowUp') g.cam.y -= pan;
      if (e.key === 'ArrowDown') g.cam.y += pan;
    });
  }

  // ───────── 루프 ─────────
  loop(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const g = this.game;
    const modalOpen = !document.getElementById('modal').classList.contains('hidden');
    if (!modalOpen && this.speed > 0) {
      for (let i = 0; i < this.speed; i++) g.update(dt);
    }
    // 그리는 도중에도 빛은 실시간 반영
    if (g.world.lightDirty) g.world.computeLight();
    this.renderer.draw(now / 1000);
    this.clockT = (this.clockT || 0) - dt;
    if (this.clockT <= 0) {
      this.clockT = 0.5;
      this.ui.updateClock();
      if (g.selected && !document.getElementById('info').classList.contains('hidden')) {
        // 카드 유지 (내용 갱신은 탭할 때)
      }
    }
    this.saveT += dt;
    if (this.saveT > 15) {
      this.saveT = 0;
      g.save();
    }
    requestAnimationFrame((t) => this.loop(t));
  }
}

window.addEventListener('load', () => {
  const start = () => {
    window.app = new App();
  };
  // 폰트 로드 후 시작 (캔버스 글자용)
  if (document.fonts && document.fonts.load) {
    Promise.race([document.fonts.load('12px Galmuri11'), new Promise((r) => setTimeout(r, 1500))]).then(start, start);
  } else start();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
});
