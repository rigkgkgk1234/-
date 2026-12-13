// 탐색: 옆으로 걸으며 사람과 사물을 조사합니다.
import { W, GROUND } from './bg.js';
import { h, clamp } from './util.js';
import { sfx } from './audio.js';
import { sprite, ghostSprite, monster, spriteTop } from './art.js';

const RANGE = 24;
const KEEP = 10; // 이름표가 뜬 뒤에는 이만큼 더 멀어져야 사라짐

export class Explore {
  constructor(game) {
    this.g = game;
    this.active = false;
    this.trail = [];
    this.near = null;
    this.walkTarget = null;
    this.pointer = null;
    this.hsEl = document.getElementById('hotspots');
    const stage = document.getElementById('stage');
    stage.addEventListener('pointerdown', (e) => this.pointerDown(e));
    window.addEventListener('pointermove', (e) => this.pointer && (this.pointer.x = e.clientX));
    window.addEventListener('pointerup', () => this.pointerUp());
    window.addEventListener('pointercancel', () => this.pointerUp());
    const hold = (id, dir) => {
      const b = document.getElementById(id);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.padDir = dir;
        this.walkTarget = null;
      });
      const up = () => this.padDir === dir && (this.padDir = 0);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointerleave', up);
      b.addEventListener('pointercancel', up);
    };
    this.padDir = 0;
    hold('padL', -1);
    hold('padR', 1);
    document.getElementById('padAct').addEventListener('click', () => this.interact());
  }

  get scene() {
    return this.g.stage.scene;
  }
  objects() {
    const S = this.scene;
    return (S && S.objects ? S.objects : []).filter((o) => !o.when || this.g.vm.cond(o.when));
  }

  // 장면에 들어가며 인물 배치
  enter(sceneId, x, face = 1) {
    const G = this.g, st = G.stage;
    const S = G.sceneDef(sceneId);
    st.clearActors();
    st.setScene(S, x - W / 2);
    const P = st.actor('ian', { look: 'ian', kind: 'char', x, face, y: GROUND, z: 10, walking: false, pose: null });
    P.speed = 72;
    st.camFollow = 'ian';
    st.camX = clamp(x - W / 2 + face * 30, 0, Math.max(0, S.width - W));
    this.trail = [];
    for (let i = 0; i < 120; i++) this.trail.push(x - face * (120 - i) * 0.5);
    this.placeFollowers(true);
    this.refresh();
    this.active = true;
    G.state.mode = 'explore';
    G.state.scene = { id: sceneId, x, face };
    G.ui.setPlace(S.name || '');
    G.ui.hud(true);
  }

  followers() {
    const S = this.g.state;
    // 따라다니는 동료: 'on' | 'off' | 'mira,bran'
    const f = S.v._followers ?? 'on';
    const list = S.party.filter((p) => p !== 'ian');
    if (f === 'off') return [];
    if (f === 'on') return list;
    const allow = String(f).split(',');
    return list.filter((p) => allow.includes(p));
  }
  placeFollowers(snap) {
    const st = this.g.stage;
    const fl = this.followers();
    for (const id of ['mira', 'bran', 'serin', 'corwin']) {
      if (!fl.includes(id)) {
        const a = st.actors.get(id);
        if (a && a.follower) st.removeActor(id);
      }
    }
    fl.forEach((id, i) => {
      const a = st.actor(id, { look: this.g.state.look[id] || id, kind: 'char', y: GROUND, z: 9 - i, follower: true });
      a.pose = null;
      if (snap) {
        const P = st.actors.get('ian');
        a.x = P.x - P.face * (18 + i * 16);
        a.face = P.face;
      }
    });
  }

  // 사물의 지금 자리. 대본이 사람을 옮겼으면(@move) 그 사람을 따라감
  // (머리 위 표시 · 이름표 · 가까이 있는지 · 눌렀을 때 걸어갈 곳이 모두 이 자리를 씀)
  ox(o) {
    const a = this.g.stage.actors.get('o:' + o.id);
    if (a) return a.x;
    const v = this.g.state.v['_ox_' + o.id];
    return typeof v === 'number' ? v : o.x;
  }

  // 머리 위 표시 · 이름표를 둘 높이 (사람은 그림의 실제 키에 맞춤: 아이 · 무릎 꿇은 사람도 머리 바로 위)
  topOf(o) {
    if (o.kind === 'npc' || o.kind === 'ghost' || o.kind === 'mon') {
      const a = this.g.stage.actors.get('o:' + o.id);
      const look = a ? a.look : o.look, pose = (a ? a.pose : o.pose) || 'idle0';
      const s = o.kind === 'mon' ? monster(look, 0) : o.kind === 'ghost' ? ghostSprite(look, pose) : sprite(look, pose);
      return (a ? a.y : GROUND + (o.dy || 0)) - spriteTop(s);
    }
    if (o.kind === 'exit') return GROUND - 40;
    return GROUND - (o.h || (o.kind === 'spot' ? 36 : 46));
  }

  // 장면의 사람 · 사물 갱신 (조건이 바뀌었을 때)
  refresh() {
    const st = this.g.stage, V = this.g.state.v;
    const objs = this.objects();
    const ids = new Set(objs.map((o) => 'o:' + o.id));
    for (const k of [...st.actors.keys()]) if (k.startsWith('o:') && !ids.has(k)) st.removeActor(k);
    for (const o of objs) {
      if (o.kind === 'npc' || o.kind === 'ghost' || o.kind === 'mon') {
        const a = st.actors.get('o:' + o.id);
        if (!a) st.actor('o:' + o.id, { look: o.look, kind: o.kind === 'npc' ? 'char' : o.kind, x: this.ox(o), face: o.face || -1, y: GROUND + (o.dy || 0), z: 5, alpha: 1, pose: o.pose || null, light: o.light });
        else {
          // 대본이 옮겨 둔 자리를 기억 (저장 · 불러오기, 장면에 다시 들어올 때도 그 자리에)
          const x = Math.round(a.walking && typeof a.target === 'number' ? a.target : a.x);
          if (x !== o.x) V['_ox_' + o.id] = x;
          else delete V['_ox_' + o.id];
        }
      }
    }
    this.placeFollowers(false);
  }

  pointerDown(e) {
    if (!this.active || this.g.busy()) return;
    const [sx] = this.g.ui.toStage(e.clientX, e.clientY);
    const wx = sx + this.g.stage.camX;
    // 사물을 눌렀으면 그쪽으로 걸어가서 조사
    let best = null, bd = 18;
    for (const o of this.objects()) {
      const d = Math.abs(this.ox(o) - wx);
      if (d < bd && o.kind !== 'deco') {
        bd = d;
        best = o;
      }
    }
    if (best) {
      this.walkTarget = { x: this.ox(best), obj: best };
      return;
    }
    this.pointer = { x: e.clientX, t: performance.now() };
    this.walkTarget = { x: this.walkable(wx) };
  }
  // 걸을 수 있는 범위 (화면 끝을 눌러도 목표 표시가 닿을 수 있는 곳에)
  walkable(x) {
    const S = this.scene;
    return clamp(x, 12, (S ? S.width : W) - 12);
  }
  pointerUp() {
    if (this.pointer) {
      this.pointer = null;
    }
  }

  interact(o = this.near) {
    if (!this.active || !o || this.g.busy()) return;
    const st = this.g.stage;
    const P = st.actors.get('ian');
    P.walking = false;
    this.walkTarget = null;
    this.padDir = 0;
    P.face = this.ox(o) >= P.x ? 1 : -1;
    const a = st.actors.get('o:' + o.id);
    if (a && o.kind !== 'mon' && !o.noTurn) a.face = P.x >= a.x ? 1 : -1;
    this.g.ui.cast.add('o:' + o.id);
    sfx(o.kind === 'exit' ? 'step' : 'tick');
    // 대화 중에 저장하면 이 직전으로 돌아옴
    this.g.markExplore();
    this.g.state.v['seen_' + o.id] = true;
    this.g.runScript(o.run);
  }

  key(e) {
    if (!this.active) return false;
    if (['e', ' ', 'enter', 'z'].includes(e.key.toLowerCase())) {
      this.interact();
      return true;
    }
    return false;
  }

  update(dt) {
    const G = this.g, st = G.stage, S = this.scene;
    const P = st.actors.get('ian');
    if (!this.active || !P || !S) {
      this.hsEl.innerHTML = '';
      return;
    }
    const busy = G.busy();
    let dir = 0;
    if (!busy) {
      if (G.input.down('arrowleft', 'a')) dir = -1;
      else if (G.input.down('arrowright', 'd')) dir = 1;
      else if (this.padDir) dir = this.padDir;
      if (dir) this.walkTarget = null;
      if (this.pointer) {
        const [sx] = G.ui.toStage(this.pointer.x, 0);
        this.walkTarget = { x: this.walkable(sx + st.camX) };
      }
    }
    let moving = false;
    if (!busy && dir) {
      P.x += dir * P.speed * dt;
      P.face = dir;
      moving = true;
    } else if (!busy && this.walkTarget) {
      const d = this.walkTarget.x - P.x;
      if (Math.abs(d) < 3 || (this.walkTarget.obj && Math.abs(d) < RANGE * 0.6)) {
        const o = this.walkTarget.obj;
        this.walkTarget = null;
        if (o) {
          this.near = o;
          this.interact(o);
        }
      } else {
        P.x += Math.sign(d) * P.speed * dt;
        P.face = Math.sign(d);
        moving = true;
      }
    }
    P.x = clamp(P.x, 12, S.width - 12);
    // 대본이 이안을 걸리는 중(@move ian: 목적지가 있음)이면 걷는 그림을 대본에 맡김
    if (!busy || P.target == null) P.walking = moving;
    if (moving) {
      sfx('step');
      const last = this.trail[this.trail.length - 1];
      if (Math.abs(P.x - last) >= 0.5) {
        this.trail.push(P.x);
        if (this.trail.length > 200) this.trail.shift();
      }
    }
    // 동료가 뒤따라 걸음
    this.followers().forEach((id, i) => {
      const a = st.actors.get(id);
      if (!a || a.walking) return;
      const idx = Math.max(0, this.trail.length - 1 - (i + 1) * 34);
      const tx = this.trail[idx];
      const d = tx - a.x;
      if (Math.abs(d) > 1.5) {
        a.x += Math.sign(d) * Math.min(Math.abs(d), P.speed * 1.1 * dt);
        a.face = Math.sign(d);
        a._moving = true;
      } else a._moving = false;
      a.pose = a._moving ? 'walk' + (Math.floor(st.t * 8 + i) % 4) : null;
    });
    G.state.scene.x = Math.round(P.x);
    G.state.scene.face = P.face;
    // 가까운 사물: 한 번 뜬 이름표는 조금 더 넓은 범위를 벗어날 때까지 그대로 둠
    // (경계에서 떴다 사라졌다 깜빡이지 않게). 다른 것이 확실히 더 가까울 때만 바꿈
    let near = null, nd = RANGE;
    if (!busy) {
      const objs = this.objects().filter((o) => o.kind !== 'deco');
      const cur = this.near && objs.includes(this.near) ? this.near : null;
      if (cur) {
        const d = Math.abs(this.ox(cur) - P.x);
        if (d < RANGE + KEEP) {
          near = cur;
          nd = Math.min(RANGE, d - 6);
        }
      }
      for (const o of objs) {
        if (o === cur) continue;
        const d = Math.abs(this.ox(o) - P.x);
        if (d < nd) {
          nd = d;
          near = o;
        }
      }
    }
    this.near = near;
    this.renderHotspots(busy);
  }

  renderHotspots(busy) {
    const st = this.g.stage;
    const el = this.hsEl;
    const pad = document.getElementById('padAct');
    pad.classList.toggle('dim', !this.near);
    // 단추 글자를 가까운 것에 맞춤 (대화 · 조사 · 이동)
    const pv = this.near ? this.verbOf(this.near) : '조사';
    if (pad.textContent !== pv) pad.textContent = pv;
    if (busy) {
      if (el.childElementCount) el.innerHTML = '';
      this._hsKey = '';
      return;
    }
    const o = this.near;
    const verb = o ? this.verbOf(o) : '';
    // 같은 대상이면 이름표를 새로 만들지 않고 자리만 옮김 (새로 만들면 나타나는 움직임이 되풀이돼 떨림)
    const id = o ? o.id + '|' + verb + '|' + (o.label || '') : '';
    let b = el.firstElementChild;
    if (id !== this._hsKey || !b) {
      this._hsKey = id;
      el.innerHTML = '';
      this._hsPos = '';
      if (!o) return;
      b = h('button', { class: 'hs', html: `<b>${verb}</b>${o.label || ''}` });
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.interact(o);
      });
      el.append(b);
    }
    // 이름표는 어른 키 높이보다 낮아지지 않게 (옆에 선 이안의 머리를 가리지 않도록)
    const people = o.kind === 'npc' || o.kind === 'ghost' || o.kind === 'mon';
    const [x, y] = this.g.ui.toScreen(this.ox(o) - st.camX, people ? Math.min(this.topOf(o), GROUND - 46) : this.topOf(o));
    const pos = Math.round(x) + ',' + Math.round(y) + ',' + window.innerWidth;
    if (pos === this._hsPos) return;
    this._hsPos = pos;
    b.style.left = x + 'px';
    b.style.top = y + 'px';
    // 화면 밖으로 잘리지 않게 (화면 끝의 출구 이름표)
    const r = b.getBoundingClientRect(), vw = window.innerWidth;
    if (r.left < 4) b.style.left = x + (4 - r.left) + 'px';
    else if (r.right > vw - 4) b.style.left = x - (r.right - vw + 4) + 'px';
  }
  verbOf(o) {
    return o.verb || (o.kind === 'npc' || o.kind === 'ghost' ? '대화' : o.kind === 'exit' ? '이동' : '조사');
  }

  // 눌러서 걸어가는 곳: 바닥에 둥근 표시. 다 걸으면(또는 멈추면) 잠깐 흐려지며 사라짐
  drawWalkMark(g, t, camX) {
    const wt = this.active && !this.g.busy() ? this.walkTarget : null;
    if (wt) {
      if (!this.mark || this.mark.out != null) this.mark = { x: wt.x, t0: t, out: null };
      this.mark.x = wt.x;
    } else if (this.mark && this.mark.out == null) this.mark.out = t;
    const m = this.mark;
    if (!m) return;
    if (!this.active) return void (this.mark = null);
    const fade = m.out == null ? 1 : 1 - (t - m.out) / 0.18;
    if (fade <= 0) return void (this.mark = null);
    const age = t - m.t0;
    const grow = Math.min(1, 0.55 + age * 4); // 눌렀을 때 작게 → 제 크기로
    const x = Math.round(m.x - camX), y = GROUND + 1;
    if (x < -20 || x > W + 20) return;
    // 도트 타원 테두리: 줄마다 바깥 줄이 덮지 않는 칸만 칠함 (끊김 없는 고리)
    const ring = (rx, ry, col, a, dy = 0) => {
      g.globalAlpha = a * fade;
      g.fillStyle = col;
      const ext = (k) => (Math.abs(k) > ry ? -1 : Math.round(rx * Math.sqrt(Math.max(0, 1 - (k / (ry + 0.5)) ** 2))));
      for (let k = -ry; k <= ry; k++) {
        const e = ext(k), o = ext(k === 0 ? 1 : k + Math.sign(k)); // 바깥쪽 이웃 줄
        const yy = y + k + dy;
        if (Math.abs(k) === ry) g.fillRect(x - e, yy, e * 2 + 1, 1);
        else {
          const from = Math.max(o + 1, 0), w = e - from + 1;
          if (w > 0) {
            g.fillRect(x - e, yy, w, 1);
            g.fillRect(x + from, yy, w, 1);
          }
        }
      }
    };
    // 퍼져 나가는 물결
    const p = (age * 1.2) % 1;
    ring(Math.round(8 + p * 8), 2 + Math.round(p * 2), '#f0b860', 0.6 * (1 - p));
    // 바닥 고리: 아래에 어두운 그림자 한 줄, 위에 밝은 고리
    const rx = Math.round(8 * grow), ry = grow < 0.8 ? 1 : 2;
    ring(rx, ry, '#100c16', 0.8, 1);
    ring(rx, ry, '#ffd890', 1);
    g.globalAlpha = fade;
    g.fillStyle = '#f0b860';
    g.fillRect(x, y, 1, 1);
    // 위에서 가리키는 작은 화살표 (통통 튐)
    const by = y - 14 + Math.round(Math.sin(t * 6) * 1.5);
    g.fillStyle = '#100c16';
    g.fillRect(x - 4, by - 1, 9, 1);
    for (let i = 0; i < 4; i++) g.fillRect(x - 4 + i, by + i, 9 - i * 2, 1);
    g.fillRect(x, by + 4, 1, 1);
    g.fillStyle = '#ffd890';
    for (let i = 0; i < 3; i++) g.fillRect(x - 3 + i, by + i, 7 - i * 2, 1);
    g.fillRect(x, by + 3, 1, 1);
    g.globalAlpha = 1;
  }

  // 아직 조사하지 않은 곳에 작은 반짝임 — 이야기를 이어 가는 데 꼭 필요한 곳(must)에만.
  //  그 밖의 사람 · 사물은 표시 없이 가까이 가야 이름표가 뜸 (구석구석 살펴야 찾음)
  drawMarks(g, t) {
    if (!this.active || this.g.busy()) return;
    const st = this.g.stage;
    for (const o of this.objects()) {
      if (o.kind === 'deco' || o.kind === 'exit') {
        if (o.kind === 'exit') {
          const x = Math.round(this.ox(o) - st.camX);
          const a = 0.5 + Math.sin(t * 4) * 0.3;
          g.globalAlpha = a;
          g.fillStyle = '#f0b860';
          const d = o.dir || (o.x < 100 ? -1 : 1);
          // 가는 쪽을 가리키는 화살표 (끝이 뾰족)
          for (let i = 0; i < 4; i++) g.fillRect(x + d * i * 2, GROUND - 16 + i, 2, 7 - i * 2);
          g.globalAlpha = 1;
        }
        continue;
      }
      if (!o.must || (this.g.state.v['seen_' + o.id] && !o.always)) continue;
      // 사람 표시는 그 사람이 보일 때만 (대본이 잠깐 숨긴 사이 허공에 뜨지 않게)
      if (o.kind === 'npc' || o.kind === 'ghost' || o.kind === 'mon') {
        const a = st.actors.get('o:' + o.id);
        if (!a || a.visible === false || a.alpha < 0.3) continue;
      }
      const x = Math.round(this.ox(o) - st.camX);
      const people = o.kind === 'npc' || o.kind === 'ghost' || o.kind === 'mon';
      const y = Math.round(people ? this.topOf(o) - 10 : GROUND - (o.h || 30) - 6) + Math.round(Math.sin(t * 3 + o.x) * 2);
      g.fillStyle = '#100c16';
      g.fillRect(x - 2, y - 1, 5, 7);
      g.fillStyle = o.kind === 'spot' ? '#9ac0ff' : '#f0b860';
      g.fillRect(x - 1, y, 3, 3);
      g.fillRect(x - 1, y + 4, 3, 1);
      // 반짝임
      const tw = Math.sin(t * 5 + o.x * 0.7);
      if (tw > 0.55) {
        g.globalAlpha = (tw - 0.55) * 2.2;
        g.fillStyle = '#fff6d0';
        g.fillRect(x, y - 3, 1, 2);
        g.fillRect(x + 3, y + 1, 2, 1);
        g.fillRect(x - 4, y + 1, 2, 1);
        g.globalAlpha = 1;
      }
    }
  }
}
