// 무대: 배경 레이어 · 인물 · 입자 · 조명 · 화면 효과를 그립니다.
import { W, H, GROUND, buildScene, drawDyn, drawProp } from './bg.js';
import { sprite, monster, ghostSprite, spriteTop, spriteSpan, ashOverlay } from './art.js';
import { makeCanvas, rgba, clamp, lerp, rand } from './util.js';
import { iconCanvas } from './icons.js';

const FONT = '11px Galmuri11, monospace';

export class Stage {
  constructor(canvas, hi = null) {
    canvas.width = W;
    canvas.height = H;
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.g.imageSmoothingEnabled = false;
    // 글자 층 (화면 해상도). 무대 좌표 그대로 쓰되 크게 그려서 선명하게
    this.hi = hi;
    this.hg = hi ? hi.getContext('2d') : null;
    this.hk = 1;
    this.hiUsed = true;
    this.hiStale = true;
    if (hi) addEventListener('resize', () => (this.hiStale = true));
    [this.lc, this.lg] = makeCanvas(W, H, false);
    this.scene = null;
    this.built = null;
    this.camX = 0;
    // 지금 화면에 보이는 무대 가로 범위 (세로 화면에선 양옆이 잘림 — UI 가 알려 줌)
    this.view = () => [0, W];
    this.camFollow = null;
    this.camTween = null;
    this.actors = new Map();
    this.parts = [];
    this.fx = [];
    this.texts = [];
    this.shakeT = 0;
    this.shakeMag = 0;
    this.flashA = 0;
    this.flashCol = '#ffffff';
    this.filter = null;
    this.t = 0;
    this.weather = null;
    this.darkAdd = 0;
    this.darkOverride = null;
    this.hidden = new Set(); // 꺼진 조명 id
    this.dimmed = new Map();
    this.overlays = []; // (g, t) => void
    this.uiMarks = []; // 조명 · 색 필터 위에 그리는 표시 (어두운 곳에서도 보이게)
    this.shakeOn = true;
  }

  setScene(S, camX = 0) {
    this.scene = S;
    this.built = buildScene(S);
    this.camX = clamp(camX, 0, Math.max(0, S.width - W));
    this.camTween = null;
    this.weather = S.weather || null;
    this.parts = this.parts.filter((p) => p.keep);
    this.filter = S.filter || null;
    this.darkAdd = 0;
    this.darkOverride = null;
    this.hidden.clear();
    this.dimmed.clear();
    this.fx = [];
    // 날씨 입자 미리 채우기
    for (let i = 0; i < 80; i++) this.spawnWeather(true);
  }

  // ───── 인물 ─────
  actor(id, opt = {}) {
    let a = this.actors.get(id);
    if (!a) {
      a = { id, look: id, kind: 'char', x: 0, y: GROUND, face: 1, pose: null, walking: false, speed: 62, alpha: 1, visible: true, bubble: null, bob: Math.random() * 6 };
      this.actors.set(id, a);
    }
    Object.assign(a, opt);
    return a;
  }
  removeActor(id) {
    this.actors.delete(id);
  }
  clearActors(keep = []) {
    for (const id of [...this.actors.keys()]) if (!keep.includes(id)) this.actors.delete(id);
  }
  // skipOff: 보이는 화면 밖 구간은 건너뜀 (대본의 걷기). 밖에서 들어오는 사람은 화면 끝 바로 바깥에서 출발하고,
  //  밖으로 나가는 사람은 화면을 벗어나는 순간 도착한 것으로 침
  walkTo(id, x, speed, skipOff = false) {
    const a = this.actors.get(id);
    if (!a) return Promise.resolve();
    a.exitView = false;
    // 걷는 그림으로 잼
    a.walking = true;
    if (skipOff && x !== a.x) {
      const [v0, v1] = this.view(), dir = x > a.x ? 1 : -1;
      const [x0, x1] = this.extent(a, a.x, dir), [t0, t1] = this.extent(a, x, dir);
      const out = (p, q) => q <= v0 || p >= v1;
      // 끝자리가 무대(0~480) 밖 — 걸어서 사라지는 길
      const gone = t1 <= 0 || t0 >= W;
      // 처음부터 끝까지 같은 쪽 화면 밖: 걷는 모습이 안 보이니 바로 그 자리로
      if (gone && out(x0, x1) && (x1 <= v0) === (t1 <= v0)) {
        a.x = x;
        a.face = dir;
        a.walking = false;
        a.target = null;
        return Promise.resolve();
      }
      if (out(x0, x1)) {
        // 들어오는 쪽 화면 끝 바로 바깥으로 (가는 방향으로만 당김)
        if (dir > 0 && x1 <= v0 && t1 > v0) a.x += v0 - x1;
        else if (dir < 0 && x0 >= v1 && t0 < v1) a.x -= x0 - v1;
      }
      // 무대 밖으로 사라지는 길이면 보이는 칸 끝을 벗어나는 순간 끝
      if (gone) a.exitView = true;
    }
    return new Promise((res) => {
      a.target = x;
      a.walking = true;
      if (speed) a.speed = speed;
      a.onArrive = res;
    });
  }
  // 사람이 그려지는 가로 범위 [왼쪽, 오른쪽] (화면 기준, 첫 그림으로 잼)
  extent(a, x = a.x, face = a.face, camX = this.camX) {
    const s = this.spriteFor(a, true), [l, r] = spriteSpan(s), sx = Math.round(x - camX);
    return face < 0 ? [sx + s.ax - r, sx + s.ax - l] : [sx - s.ax + l, sx - s.ax + r];
  }
  // 카메라가 가는 곳 (움직이는 중이면 도착할 자리)
  camDest() {
    const S = this.scene;
    if (!S) return this.camX;
    if (this.camTween) return this.camTween.to;
    const a = this.camFollow && this.actors.get(this.camFollow);
    if (a) return clamp(a.x - W / 2 + a.face * 30, 0, Math.max(0, S.width - W));
    return this.camX;
  }
  emote(id, kind, dur = 1.6) {
    const a = this.actors.get(id);
    if (a) a.bubble = { kind, t: dur };
  }

  // ───── 효과 ─────
  shake(mag = 3, dur = 0.3) {
    if (!this.shakeOn) return;
    // 흔들리는 중이면 더 센 쪽, 멈춰 있었으면 새로 (예전 센 흔들림이 남아 작은 흔들림까지 세지지 않게)
    this.shakeMag = this.shakeT > 0 ? Math.max(this.shakeMag, mag) : mag;
    this.shakeT = Math.max(this.shakeT, dur);
    this.shakeDur = Math.max(this.shakeT, 0.01);
  }
  flash(col = '#ffffff', a = 0.8) {
    this.flashCol = col;
    this.flashA = a;
  }
  burst(x, y, col, n = 12, sp = 60, opt = {}) {
    for (let i = 0; i < n; i++) {
      const ang = rand(Math.PI * 2), s = rand(sp * 0.3, sp);
      this.parts.push({ x, y, vx: Math.cos(ang) * s, vy: Math.sin(ang) * s - (opt.up || 0), life: rand(0.3, 0.8) * (opt.life || 1), max: 1, col, sz: opt.sz || (Math.random() < 0.3 ? 2 : 1), g: opt.g ?? 60, screen: true });
    }
  }
  // 흩뿌림: 한쪽으로 퍼졌다가 공기에 끌려 느려지고, 바람에 실려 일렁이며 떠다니다 사라짐
  //   o: n · col(여러 색) · ang/spread(퍼지는 방향 · 폭) · sp[느림, 빠름] · w/h(나오는 자리) · drag · g · wx(바람)
  //      wob[작게, 크게](일렁임) · wf[느리게, 빠르게] · life[짧게, 길게] · fk(사라지는 빠르기) · fl(깜박임) · big(2칸 비율)
  scatter(x, y, o) {
    const cols = [].concat(o.col);
    for (let i = 0; i < o.n; i++) {
      const ang = o.ang + rand(-o.spread / 2, o.spread / 2), s = rand(o.sp[0], o.sp[1]);
      this.parts.push({
        x: x + rand(-o.w / 2, o.w / 2), y: y + rand(o.h[0], o.h[1]), vx: Math.cos(ang) * s, vy: Math.sin(ang) * s,
        life: rand(o.life[0], o.life[1]), col: cols[(Math.random() * cols.length) | 0], sz: Math.random() < (o.big || 0) ? 2 : 1,
        g: o.g || 0, drag: o.drag, wx: o.wx || 0, wob: rand(o.wob[0], o.wob[1]), wf: rand(o.wf[0], o.wf[1]), ph: rand(6.28),
        fk: o.fk, fl: o.fl, screen: true,
      });
    }
  }
  ring(x, y, col, r = 30, dur = 0.45) {
    this.fx.push({ type: 'ring', x, y, col, r, t: 0, dur });
  }
  slash(x, y, col = '#ffffff', dir = 1) {
    this.fx.push({ type: 'slash', x, y, col, t: 0, dur: 0.22, dir });
  }
  beam(x0, y0, x1, y1, col = '#fff6d0', dur = 0.35) {
    this.fx.push({ type: 'beam', x0, y0, x1, y1, col, t: 0, dur });
  }
  pillar(x, col = '#f0f4ff', dur = 0.7) {
    this.fx.push({ type: 'pillar', x, col, t: 0, dur });
  }
  floatText(x, y, text, col = '#ffffff', big = false) {
    this.texts.push({ x, y, text, col, t: 0, dur: big ? 1.2 : 0.95, big });
  }

  spawnWeather(pre = false) {
    const w = this.weather;
    if (!w) return;
    const y = pre ? rand(H) : -4;
    if (w === 'ash') this.parts.push({ x: rand(-20, W + 20), y, vx: rand(-6, 4), vy: rand(8, 18), life: 99, col: Math.random() < 0.3 ? '#c8c4c8' : '#7a7680', sz: Math.random() < 0.15 ? 2 : 1, sway: rand(6), weather: true });
    else if (w === 'snow') this.parts.push({ x: rand(-20, W + 20), y, vx: rand(-10, -2), vy: rand(14, 28), life: 99, col: Math.random() < 0.5 ? '#ffffff' : '#c8d0e0', sz: Math.random() < 0.3 ? 2 : 1, sway: rand(6), weather: true });
    else if (w === 'embers') this.parts.push({ x: rand(W), y: pre ? rand(H) : H + 4, vx: rand(-4, 4), vy: -rand(8, 20), life: 99, col: Math.random() < 0.5 ? '#ffb050' : '#ff7030', sz: 1, sway: rand(6), weather: true });
    else if (w === 'motes') this.parts.push({ x: rand(W), y: pre ? rand(H) : H + 4, vx: rand(-2, 2), vy: -rand(2, 6), life: 99, col: '#d8c8a0', sz: 1, sway: rand(6), weather: true, a: 0.5 });
    else if (w === 'light') this.parts.push({ x: rand(W), y: pre ? rand(H) : H + 4, vx: rand(-3, 3), vy: -rand(6, 14), life: 99, col: Math.random() < 0.5 ? '#ffffff' : '#c8d8ff', sz: 1, sway: rand(6), weather: true });
  }

  update(dt) {
    this.t += dt;
    const S = this.scene;
    // 빨리 넘기는 동안에는 걷기 · 카메라 · 말풍선 · 나타나고 사라지기가 빨라짐 (입자 · 날씨는 그대로)
    const fdt = dt * (this.fast || 1);
    // 인물 이동
    for (const a of this.actors.values()) {
      if (a.walking && a.target != null) {
        const d = a.target - a.x;
        a.face = d >= 0 ? 1 : -1;
        const step = a.speed * fdt;
        let done = Math.abs(d) <= step;
        if (!done) {
          a.x += Math.sign(d) * step;
          // 화면 밖으로 걸어 나가는 사람: 보이는 화면을 벗어나는 순간 도착한 것으로 (안 보이는 길을 기다리지 않게)
          if (a.exitView) {
            const [v0, v1] = this.view(), [x0, x1] = this.extent(a);
            done = d > 0 ? x0 >= v1 : x1 <= v0;
          }
        }
        if (done) {
          a.x = a.target;
          a.walking = false;
          a.target = null;
          a.exitView = false;
          const cb = a.onArrive;
          a.onArrive = null;
          cb && cb();
        }
      }
      if (a.bubble) {
        a.bubble.t -= fdt;
        if (a.bubble.t <= 0) a.bubble = null;
      }
      if (a.fade) {
        a.alpha = clamp(a.alpha + a.fade * fdt, 0, 1);
        if (a.alpha === 0 || a.alpha === 1) a.fade = 0;
      }
    }
    // 카메라
    if (S) {
      const maxX = Math.max(0, S.width - W);
      const prev = this.camX;
      if (this.camTween) {
        const c = this.camTween;
        c.t += fdt;
        const k = clamp(c.t / c.dur, 0, 1);
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        this.camX = lerp(c.from, c.to, e);
        if (k >= 1) {
          this.camTween = null;
          c.res && c.res();
        }
      } else if (this.camFollow) {
        const a = this.actors.get(this.camFollow);
        if (a) {
          const target = clamp(a.x - W / 2 + a.face * 30, 0, maxX);
          this.camX += (target - this.camX) * Math.min(1, fdt * 3);
        }
      }
      this.camX = clamp(this.camX, 0, maxX);
      const dcx = this.camX - prev;
      for (const p of this.parts) if (p.weather) p.x -= dcx * 0.6;
    }
    // 입자
    if (this.weather) {
      const rate = this.weather === 'motes' ? 6 : this.weather === 'light' ? 14 : 30;
      if (Math.random() < rate * dt) this.spawnWeather();
      if (this.parts.length < 40) this.spawnWeather(true);
    }
    for (const p of this.parts) {
      if (p.weather) {
        p.x += (p.vx + Math.sin(this.t * 1.5 + p.sway) * 6) * dt;
        p.y += p.vy * dt;
        // 옆으로 나간 것은 반대쪽으로 돌림 — 카메라가 옆으로 가도 새로 보이는 칸이 비지 않게
        //   (위에서 새로 떨어질 때까지 기다리면 한참 텅 비어 보임)
        if (p.y > H + 6 || p.y < -10) p.life = 0;
        else if (p.x < -40 || p.x > W + 40) p.x = ((((p.x + 40) % (W + 80)) + W + 80) % (W + 80)) - 40;
      } else {
        // 흩뿌림 입자는 공기에 끌려 느려지고(drag) 바람(wx)에 실려 일렁임(wob)
        if (p.drag) {
          const f = Math.exp(-p.drag * dt);
          p.vx *= f;
          p.vy *= f;
        }
        p.vy += (p.g || 0) * dt;
        p.vx += (p.wx || 0) * dt;
        p.x += (p.vx + (p.wob ? Math.sin(this.t * p.wf + p.ph) * p.wob : 0)) * dt;
        p.y += p.vy * dt;
        if (!p.drag) p.vx *= 0.98;
        p.life -= dt;
      }
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < f.dur);
    for (const tx of this.texts) tx.t += dt;
    this.texts = this.texts.filter((tx) => tx.t < tx.dur);
    if (this.shakeT > 0 && (this.shakeT -= dt) <= 0) this.shakeMag = 0;
    this.flashA = Math.max(0, this.flashA - dt * 2.5);
  }

  panTo(x, dur = 1) {
    const S = this.scene;
    const to = clamp(x, 0, Math.max(0, S.width - W));
    return new Promise((res) => {
      this.camTween = { from: this.camX, to, t: 0, dur, res };
      if (dur <= 0) {
        this.camX = to;
        this.camTween = null;
        res();
      }
    });
  }

  // still: 움직이는 그림 대신 첫 그림 (크기 재기용)
  spriteFor(a, still = false) {
    const t = still ? 0 : this.t + a.bob;
    if (a.kind === 'mon') return monster(a.look, Math.floor(t * 5) % 4);
    let pose = a.pose;
    if (!pose) pose = a.walking ? 'walk' + (Math.floor(t * 8) % 4) : 'idle' + (Math.floor(t * 1.6) % 2);
    return a.kind === 'ghost' ? ghostSprite(a.look, pose) : sprite(a.look, pose);
  }

  drawActor(g, a, ox) {
    if (!a.visible || a.alpha <= 0) return;
    const s = this.spriteFor(a);
    const x = Math.round(a.x - ox), y = Math.round(a.y + (a.dy || 0));
    if (x < -80 || x > W + 80) return;
    g.save();
    g.globalAlpha = a.alpha * (a.kind === 'ghost' ? 0.75 + Math.sin(this.t * 3 + a.bob) * 0.12 : 1);
    // 그림자
    if (a.kind !== 'ghost' && !a.noShadow) {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(x - 7, y - 1, 14, 2);
      g.fillRect(x - 5, y, 10, 1);
    }
    if (a.flashT > 0) g.filter = 'brightness(3)';
    const sy = y - s.foot - (a.kind === 'ghost' ? Math.round(Math.sin(this.t * 2 + a.bob) * 2) : 0);
    let sx = x - s.ax;
    if (a.face < 0) {
      g.translate(x, 0);
      g.scale(-1, 1);
      sx = -s.ax;
    }
    g.drawImage(s.c, sx, sy);
    // 전투에서 재가 묻은 얼룩 (막 묻을 때는 서서히)
    if (a.ash > 0 && a.kind === 'char') {
      g.globalAlpha *= a.ashFade ?? 1;
      g.drawImage(ashOverlay(s, a.ash, a.look), sx, sy);
    }
    g.restore();
    // 말풍선은 그림의 실제 머리 위에 (아이 · 무릎 꿇은 사람도 허공에 뜨지 않게)
    if (a.bubble) this.drawBubble(g, x, y - spriteTop(s) - 2, a.bubble.kind);
    // 등불 빛
    if (s.meta && s.meta.light && a.light !== false) {
      const lx = a.face < 0 ? x + (s.ax - s.meta.light[0]) : x - s.ax + s.meta.light[0];
      a._light = { x: lx, y: y - s.foot + s.meta.light[1], r: a.lightR || 70, col: '#ffcc70', fl: 0.1, screen: true };
    } else a._light = null;
  }

  drawBubble(g, x, y, kind) {
    g.fillStyle = '#f4ecdc';
    g.fillRect(x - 6, y - 12, 13, 10);
    g.fillRect(x - 1, y - 2, 3, 2);
    // ♥ ♪ 는 기기에 따라 컬러 이모지로 그려지므로 도트 아이콘으로
    const ico = (kind === 'heart' || kind === 'note') && iconCanvas(kind);
    if (ico) {
      g.drawImage(ico, Math.round(x + 1 - ico.width / 2), Math.round(y - 7 - ico.height / 2));
      return;
    }
    const txt = { '!': '!', '?': '?', '...': '…', sweat: ';', anger: '#' }[kind] || kind;
    this.hiText(txt, x + 0.5, y - 7, { col: '#1a1420', font: 'bold 11px Galmuri11, monospace' });
  }

  // 글자 층 크기를 화면에 맞춤 (기기 픽셀 비율까지, 너무 크면 줄임)
  syncHi() {
    const hi = this.hi;
    this.hiStale = false;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    let w = Math.round(hi.clientWidth * dpr), h = Math.round(hi.clientHeight * dpr);
    if (!w || !h) {
      this.hiStale = true;
      return;
    }
    if (w > 2880) {
      h = Math.round((h * 2880) / w);
      w = 2880;
    }
    if (hi.width !== w || hi.height !== h) {
      hi.width = w;
      hi.height = h;
    }
    this.hk = w / W;
    this.hiUsed = true;
  }
  // 선명한 글자 (outline: 테두리 두께, 무대 픽셀 단위)
  hiText(text, x, y, o = {}) {
    const g = this.hg || this.g;
    this.hiUsed = true;
    g.font = o.font || FONT;
    g.textAlign = o.align || 'center';
    g.textBaseline = o.base || 'middle';
    g.globalAlpha = o.alpha ?? 1;
    if (o.outline) {
      g.lineJoin = 'round';
      g.lineWidth = o.outline;
      g.strokeStyle = o.stroke || '#100c16';
      g.strokeText(text, x, y);
    }
    g.fillStyle = o.col || '#ffffff';
    g.fillText(text, x, y);
    g.globalAlpha = 1;
  }

  render() {
    const g = this.g;
    const S = this.scene;
    const hg = this.hg;
    if (hg) {
      if (this.hiStale) this.syncHi();
      hg.setTransform(1, 0, 0, 1, 0, 0);
      if (this.hiUsed) hg.clearRect(0, 0, this.hi.width, this.hi.height);
      this.hiUsed = false;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    if (!S) return;
    let sx = 0, sy = 0;
    if (this.shakeT > 0) {
      // 그릴 때마다 좌우를 번갈아 (작은 흔들림도 0으로 반올림돼 사라지지 않게), 끝으로 갈수록 약하게
      this.shakeFlip = -(this.shakeFlip || 1);
      const k = 0.5 + 0.5 * clamp(this.shakeT / (this.shakeDur || 0.3), 0, 1);
      const m = Math.max(1, Math.round(this.shakeMag * k));
      sx = this.shakeFlip * m;
      sy = Math.round(rand(-0.6, 0.6) * m);
    }
    g.setTransform(1, 0, 0, 1, sx, sy);
    if (hg) hg.setTransform(this.hk, 0, 0, this.hk, sx * this.hk, sy * this.hk);
    const B = this.built;
    const camX = Math.round(this.camX);
    for (const l of B.layers) g.drawImage(l.c, -Math.round(camX * l.f), 0);
    drawDyn(g, B, camX, this.t, S);
    // 이야기 상태에 따라 바뀌는 소품 (시신 → 무덤 등)
    for (const p of S.condProps || []) if (!p.when || (this.propCond && this.propCond(p.when))) drawProp(g, p, camX);
    // 인물 (뒤 → 앞)
    const list = [...this.actors.values()].sort((a, b) => (a.z || 0) - (b.z || 0) || a.y - b.y);
    for (const a of list) this.drawActor(g, a, camX);
    for (const l of B.fronts) g.drawImage(l.c, -Math.round(camX * l.f), 0);
    for (const o of this.overlays) o(g, this.t, camX);
    // 입자
    for (const p of this.parts) {
      let al = p.weather ? p.a ?? 0.85 : clamp(p.life * (p.fk || 2), 0, 1);
      if (p.fl) al *= 0.55 + 0.45 * Math.sin(this.t * 32 + p.ph * 5); // 불씨는 깜박임
      g.globalAlpha = al;
      g.fillStyle = p.col;
      g.fillRect(Math.round(p.x), Math.round(p.y), p.sz, p.sz);
    }
    g.globalAlpha = 1;
    this.drawFx(g);
    this.drawLighting(g, camX);
    // 색 필터
    if (this.filter) {
      g.save();
      if (this.filter === 'sepia') {
        g.globalCompositeOperation = 'color';
        g.fillStyle = 'rgba(160,120,80,0.85)';
        g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = 'rgba(255,230,190,0.5)';
        g.fillRect(0, 0, W, H);
      } else if (this.filter === 'grey') {
        g.globalCompositeOperation = 'saturation';
        g.fillStyle = 'rgba(128,128,128,0.8)';
        g.fillRect(0, 0, W, H);
      } else if (this.filter === 'red') {
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = 'rgba(255,140,130,1)';
        g.fillRect(0, 0, W, H);
      } else if (this.filter === 'cold') {
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = 'rgba(190,200,240,1)';
        g.fillRect(0, 0, W, H);
      }
      g.restore();
    }
    for (const o of this.uiMarks) o(g, this.t, camX);
    // 숫자
    this.drawTexts();
    if (this.flashA > 0) {
      g.globalAlpha = this.flashA;
      g.fillStyle = this.flashCol;
      g.fillRect(-10, -10, W + 20, H + 20);
      g.globalAlpha = 1;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  lightsNow(camX) {
    const B = this.built;
    const out = [];
    for (const l of B.lights) {
      if (l.id && this.hidden.has(l.id)) continue;
      const k = l.id && this.dimmed.has(l.id) ? this.dimmed.get(l.id) : 1;
      out.push({ x: l.x - camX * (l.f ?? 1), y: l.y, r: l.r * k, col: l.col, fl: l.fl });
    }
    for (const a of this.actors.values()) if (a._light && a.visible && a.alpha > 0.3) out.push(a._light);
    for (const l of this.extraLights || []) out.push(l);
    return out;
  }

  drawLighting(g, camX) {
    const S = this.scene;
    let dark = this.darkOverride ?? S.dark ?? 0;
    dark = clamp(dark + this.darkAdd, 0, 0.95);
    const lights = this.lightsNow(camX);
    if (dark > 0.01) {
      const lg = this.lg;
      lg.globalCompositeOperation = 'source-over';
      lg.clearRect(0, 0, W, H);
      lg.fillStyle = S.darkCol ? rgba(S.darkCol, dark) : `rgba(4,4,12,${dark})`;
      lg.fillRect(0, 0, W, H);
      lg.globalCompositeOperation = 'destination-out';
      for (const l of lights) {
        const fl = 1 + Math.sin(this.t * 7.3 + l.x) * (l.fl || 0) * 0.5 + Math.sin(this.t * 13.1 + l.y) * (l.fl || 0) * 0.3;
        const r = Math.max(4, l.r * fl);
        const gr = lg.createRadialGradient(l.x, l.y, 0, l.x, l.y, r);
        gr.addColorStop(0, 'rgba(0,0,0,1)');
        gr.addColorStop(0.45, 'rgba(0,0,0,0.75)');
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        lg.fillStyle = gr;
        lg.fillRect(l.x - r, l.y - r, r * 2, r * 2);
      }
      g.drawImage(this.lc, 0, 0);
    }
    // 따뜻한 빛 번짐
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      const r = l.r * 0.6;
      const gr = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, r);
      gr.addColorStop(0, rgba(l.col || '#ffc060', 0.22 * (0.4 + dark)));
      gr.addColorStop(1, rgba(l.col || '#ffc060', 0));
      g.fillStyle = gr;
      g.fillRect(l.x - r, l.y - r, r * 2, r * 2);
    }
    g.restore();
  }

  drawFx(g) {
    for (const f of this.fx) {
      const k = f.t / f.dur;
      g.save();
      if (f.type === 'ring') {
        g.globalAlpha = 1 - k;
        g.strokeStyle = f.col;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(f.x, f.y, f.r * (0.2 + k), 0, Math.PI * 2);
        g.stroke();
      } else if (f.type === 'slash') {
        g.globalAlpha = 1 - k;
        g.strokeStyle = f.col;
        g.lineWidth = 3 - k * 2;
        g.beginPath();
        const a0 = -1.2 + k * 0.6;
        g.arc(f.x - f.dir * 6, f.y, 16, a0 * f.dir + (f.dir < 0 ? Math.PI : 0), (a0 + 1.9) * f.dir + (f.dir < 0 ? Math.PI : 0), f.dir < 0);
        g.stroke();
      } else if (f.type === 'beam') {
        g.globalAlpha = 1 - k;
        g.strokeStyle = f.col;
        g.lineWidth = 3 * (1 - k) + 1;
        g.beginPath();
        g.moveTo(f.x0, f.y0);
        g.lineTo(f.x1, f.y1);
        g.stroke();
      } else if (f.type === 'pillar') {
        g.globalAlpha = (1 - k) * 0.8;
        g.fillStyle = f.col;
        const w = 18 * (1 - k * 0.5);
        g.fillRect(f.x - w / 2, 0, w, H);
      }
      g.restore();
    }
  }

  // 피해 숫자 · 상태 글씨: 글자 층에 굵고 또렷하게 (테두리를 둘러 어디서든 읽히게)
  drawTexts() {
    for (const t of this.texts) {
      const k = t.t / t.dur;
      // 처음엔 살짝 크게 튀어 오름
      const pop = 1 + Math.max(0, 0.25 - k) * 1.2;
      const y = t.y - 14 * Math.min(1, k * 3) - k * 6;
      const size = (t.big ? 14 : 12) * pop;
      this.hiText(t.text, t.x, y, {
        font: `bold ${size.toFixed(1)}px Galmuri11, monospace`, col: t.col, outline: t.big ? 3.2 : 2.6,
        alpha: k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1,
      });
    }
  }
}
