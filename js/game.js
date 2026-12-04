// 게임 상태 · 경제 · 퀘스트 · 시간/날씨 · 저장
import { World, GROUND } from './world.js';
import { BY_ID, BLOCKS, BACKS, levelFromScore, LEVELS } from './items.js';
import { newResident, restoreResident, serializeResident, updateResident, spawnPoint, bfs, residentSay } from './residents.js';
import { sfx } from './audio.js';
import { clamp, pick } from './util.js';

export const DAY_LEN = 360; // 하루 = 6분
const SAVE_KEY = 'dothouse.save.v1';

export const QUESTS = [
  { id: 'blocks', text: '구조 블록을 10개 쌓아 보세요', reward: 30, check: (g, s) => s.blocks >= 10, prog: (g, s) => [s.blocks, 10] },
  { id: 'back', text: '벽지(배경벽)를 12칸 칠하세요', reward: 30, check: (g, s) => s.backs >= 12, prog: (g, s) => [s.backs, 12] },
  { id: 'door', text: '문을 달아 보세요', reward: 30, check: (g, s) => s.tag.door >= 1 },
  { id: 'roof', text: '지붕 블록을 8개 올리세요', reward: 40, check: (g, s) => s.roofs >= 8, prog: (g, s) => [s.roofs, 8] },
  { id: 'window', text: '창문을 2개 다세요', reward: 30, check: (g, s) => s.windows >= 2, prog: (g, s) => [s.windows, 2] },
  { id: 'light', text: '조명을 설치하세요', reward: 30, check: (g, s) => s.tag.light >= 1 },
  { id: 'room', text: '첫 번째 방을 완성하세요 (벽지·문·조명)', reward: 60, check: (g) => g.world.rooms.some((r) => r.valid) },
  { id: 'bed', text: '방에 침대를 놓아 입주민을 맞이하세요', reward: 80, check: (g) => g.people() >= 1 },
  { id: 'kitchen', text: '주방을 만드세요 (가스레인지/냉장고)', reward: 80, check: (g) => g.world.rooms.some((r) => r.enclosed && r.tags.cook) },
  { id: 'bath', text: '욕실을 만드세요 (변기/욕조)', reward: 80, check: (g) => g.world.rooms.some((r) => r.enclosed && r.tags.bath) },
  { id: 'tip', text: '입주민의 팁 동전을 3번 받으세요', reward: 40, check: (g) => g.stats.tips >= 3, prog: (g) => [g.stats.tips, 3] },
  { id: 'ladder', text: '사다리로 2층을 연결하세요', reward: 50, check: (g, s) => s.ladders >= 3, prog: (g, s) => [s.ladders, 3] },
  { id: 'res3', text: '입주민 3명과 함께 살기', reward: 150, check: (g) => g.people() >= 3, prog: (g) => [g.people(), 3] },
  { id: 'cat', text: '고양이 방석을 놓아 고양이 입양하기', reward: 100, check: (g) => g.cats() >= 1 },
  { id: 'xmas', text: '크리스마스 트리로 집 꾸미기', reward: 100, check: (g, s) => s.tag.xmas >= 2, prog: (g, s) => [s.tag.xmas || 0, 2] },
  { id: 'comfort', text: '안락도 ★15 이상인 방 만들기', reward: 150, check: (g) => g.world.rooms.some((r) => r.enclosed && r.comfort >= 15) },
  { id: 'lv5', text: '집 등급 Lv.5 달성', reward: 200, check: (g) => g.level >= 5 },
  { id: 'res6', text: '입주민 6명과 함께 살기', reward: 300, check: (g) => g.people() >= 6, prog: (g) => [g.people(), 6] },
  { id: 'lv8', text: '집 등급 Lv.8 달성', reward: 500, check: (g) => g.level >= 8 },
  { id: 'lv11', text: '최고 등급 Lv.11 달성 — 꿈의 집!', reward: 1000, check: (g) => g.level >= 11 },
];

export class Game {
  constructor() {
    this.world = new World();
    this.residents = [];
    this.particles = [];
    this.floaters = [];
    this.cam = { x: 56 * 16, y: (GROUND - 6) * 16, k: 6 };
    this.events = { toast() {}, coins() {}, level() {}, quests() {}, sel() {} };
    this.undoStack = [];
    this.redoStack = [];
    this.stroke = null;
    this.ghost = null;
    this.showRooms = false;
    this.selected = null;
    this.newGame('normal');
  }

  newGame(mode, example = false) {
    this.mode = mode;
    this.seed = Math.floor(Math.random() * 1e6);
    this.world.generate(this.seed % 1000);
    this.residents = [];
    this.particles = [];
    this.floaters = [];
    this.coins = mode === 'free' ? Infinity : 400;
    this.time = 7.5 / 24;
    this.day = 1;
    this.weather = 'clear';
    this.weatherAmt = 0;
    this.snowCover = 0;
    this.level = mode === 'free' ? 11 : 1;
    this.maxLevel = this.level;
    this.score = 0;
    this.stats = { tips: 0, earned: 0 };
    this.quests = {};
    this.undoStack = [];
    this.redoStack = [];
    this.arriveCd = 3;
    this.lastHour = this.hour();
    this.cam.x = 56 * 16;
    this.cam.y = (GROUND - 6) * 16;
    if (example) this.buildExample();
    this.refresh();
  }

  hour() {
    return (this.time % 1) * 24;
  }
  isNight() {
    const h = this.hour();
    return h >= 21.5 || h < 6;
  }
  people() {
    return this.residents.filter((r) => r.kind === 'person' && !r.homeless).length;
  }
  cats() {
    return this.residents.filter((r) => r.kind === 'cat' && !r.homeless).length;
  }
  canAfford(c) {
    return this.mode === 'free' || this.coins >= c;
  }
  addCoins(n, x, y) {
    if (this.mode === 'free') return;
    this.coins += n;
    if (n > 0) this.stats.earned += n;
    this.events.coins();
    if (x !== undefined) this.floaters.push({ text: (n > 0 ? '+' : '') + n, x, y, life: 1.6, vy: -14, c: n > 0 ? '#ffe070' : '#ff8a8a' });
  }
  unlocked(def) {
    return this.mode === 'free' || def.lvl <= this.maxLevel;
  }

  // ───── 편집 (스트로크 단위 실행취소) ─────
  beginStroke() {
    this.stroke = { ops: [], coins: 0, layer: null };
  }
  endStroke() {
    const s = this.stroke;
    this.stroke = null;
    if (s && s.ops.length) {
      this.undoStack.push(s);
      if (this.undoStack.length > 80) this.undoStack.shift();
      this.redoStack = [];
      this.refresh();
    }
  }
  cancelStroke() {
    const s = this.stroke;
    this.stroke = null;
    if (s && s.ops.length) this.revert(s);
  }
  charge(cost) {
    if (this.mode === 'free') return true;
    if (this.coins < cost) return false;
    this.coins -= cost;
    if (this.stroke) this.stroke.coins -= cost;
    this.events.coins();
    return true;
  }
  refund(amt) {
    if (this.mode === 'free' || !amt) return;
    this.coins += amt;
    if (this.stroke) this.stroke.coins += amt;
    this.events.coins();
  }
  op(o) {
    if (this.stroke) this.stroke.ops.push(o);
  }

  // 블록/벽지 놓기 · 지우기
  paint(x, y, def) {
    const w = this.world;
    if (!w.inb(x, y)) return false;
    if (def.kind === 'block') {
      const old = w.block(x, y);
      if (old === def) return false;
      if (old && old.fixed) return false;
      if (w.objectAt(x, y)) return this.fail('물건이 있어요');
      if (this.residents.some((r) => Math.round(r.x) === x && Math.round(r.y) === y) && def.solid) return false;
      const oldCost = old && !old.natural ? old.cost : 0;
      if (!this.canAfford(def.cost - oldCost)) return this.fail('코인이 부족해요');
      this.charge(def.cost);
      this.refund(oldCost);
      w.setFront(x, y, def);
      this.op({ t: 'f', x, y, from: old ? old.idx : 0, to: def.idx });
      this.dust(x, y, def);
      sfx.place();
      return true;
    }
    if (def.kind === 'back') {
      const old = w.backAt(x, y);
      if (old === def) return false;
      const oldCost = old && !old.natural ? old.cost : 0;
      if (!this.canAfford(def.cost - oldCost)) return this.fail('코인이 부족해요');
      this.charge(def.cost);
      this.refund(oldCost);
      w.setBack(x, y, def);
      this.op({ t: 'b', x, y, from: old ? old.idx : 0, to: def.idx });
      sfx.place();
      return true;
    }
    return false;
  }

  placeObject(x, y, def) {
    const w = this.world;
    const chk = w.canPlaceObject(def, x, y);
    if (!chk.ok) return this.fail(chk.why);
    if (!this.charge(def.cost)) return this.fail('코인이 부족해요');
    const o = w.addObject(def, x, y);
    this.op({ t: 'oa', id: o.id, def: def.id, x, y });
    for (let i = 0; i < def.w; i++) this.dust(x + i, y + def.h - 1, null, '#f4f0ea');
    sfx.obj();
    if (navigator.vibrate) navigator.vibrate(12);
    return true;
  }

  // 지우개: 레이어 우선순위 (오브젝트 > 블록 > 배경)
  erase(x, y) {
    const w = this.world;
    if (!w.inb(x, y)) return false;
    const s = this.stroke;
    let layer = s && s.layer;
    if (!layer) {
      layer = w.objectAt(x, y) ? 'o' : w.block(x, y) ? 'f' : w.backAt(x, y) ? 'b' : null;
      if (!layer) return false;
      if (s) s.layer = layer;
    }
    if (layer === 'o') {
      const o = w.objectAt(x, y);
      if (!o) return false;
      this.removeObj(o);
      sfx.remove();
      return true;
    }
    if (layer === 'f') {
      const b = w.block(x, y);
      if (!b || b.fixed) return false;
      w.setFront(x, y, null);
      this.op({ t: 'f', x, y, from: b.idx, to: 0 });
      if (!b.natural) this.refund(b.cost);
      this.dust(x, y, b);
      this.dropUnsupported();
      sfx.remove();
      return true;
    }
    if (layer === 'b') {
      const b = w.backAt(x, y);
      if (!b) return false;
      w.setBack(x, y, null);
      this.op({ t: 'b', x, y, from: b.idx, to: 0 });
      if (!b.natural) this.refund(b.cost);
      this.dropUnsupported();
      sfx.remove();
      return true;
    }
    return false;
  }

  removeObj(o) {
    this.world.removeObject(o.id);
    this.op({ t: 'or', id: o.id, def: o.def.id, x: o.x, y: o.y, free: o.free });
    if (!o.free) this.refund(o.def.cost);
    for (let i = 0; i < o.def.w; i++) this.dust(o.x + i, o.y + o.def.h - 1, null, '#d8c8b0');
  }

  dropUnsupported() {
    let list;
    let guard = 0;
    while ((list = this.world.unsupportedObjects()).length && guard++ < 10) for (const o of list) this.removeObj(o);
  }

  revert(s) {
    const w = this.world;
    for (let i = s.ops.length - 1; i >= 0; i--) {
      const o = s.ops[i];
      if (o.t === 'f') w.setFront(o.x, o.y, o.from ? BLOCKS[o.from - 1] : null);
      else if (o.t === 'b') w.setBack(o.x, o.y, o.from ? BACKS[o.from - 1] : null);
      else if (o.t === 'oa') w.removeObject(o.id);
      else if (o.t === 'or') {
        const ob = w.addObject(BY_ID[o.def], o.x, o.y, o.id);
        ob.free = o.free;
      }
    }
    if (this.mode !== 'free') this.coins -= s.coins;
    this.events.coins();
  }
  replay(s) {
    const w = this.world;
    for (const o of s.ops) {
      if (o.t === 'f') w.setFront(o.x, o.y, o.to ? BLOCKS[o.to - 1] : null);
      else if (o.t === 'b') w.setBack(o.x, o.y, o.to ? BACKS[o.to - 1] : null);
      else if (o.t === 'oa') w.addObject(BY_ID[o.def], o.x, o.y, o.id);
      else if (o.t === 'or') w.removeObject(o.id);
    }
    if (this.mode !== 'free') this.coins += s.coins;
    this.events.coins();
  }
  undo() {
    const s = this.undoStack.pop();
    if (!s) return false;
    this.revert(s);
    this.redoStack.push(s);
    this.refresh();
    sfx.click();
    return true;
  }
  redo() {
    const s = this.redoStack[this.redoStack.length - 1];
    if (!s) return false;
    if (this.mode !== 'free' && this.coins + s.coins < 0) return this.fail('코인이 부족해요');
    this.redoStack.pop();
    this.replay(s);
    this.undoStack.push(s);
    this.refresh();
    sfx.click();
    return true;
  }

  fail(msg) {
    const now = performance.now();
    if (!this._lastFail || now - this._lastFail > 900 || this._lastMsg !== msg) {
      this.events.toast(msg, 'warn');
      sfx.error();
      this._lastFail = now;
      this._lastMsg = msg;
    }
    return false;
  }

  dust(x, y, def, col) {
    const c = col || (def ? dustColor(def) : '#c8b8a0');
    for (let i = 0; i < 6; i++)
      this.particles.push({ x: x * 16 + 2 + Math.random() * 12, y: y * 16 + 4 + Math.random() * 12, vx: (Math.random() - 0.5) * 40, vy: -20 - Math.random() * 40, g: 120, life: 0.5, max: 0.5, s: 1.5, c });
  }

  // ───── 월드 변경 후 갱신 ─────
  refresh() {
    const w = this.world;
    if (w.roomsDirty) w.computeRooms();
    if (w.lightDirty) w.computeLight();
    this.assignHomes();
    this.computeScore();
    this.checkQuests();
  }

  bedSlots() {
    const slots = [];
    for (const rm of this.world.rooms) {
      if (!rm.valid) continue;
      for (const b of rm.bedObjs) {
        slots.push({ bedId: b.id, slot: 0 });
        if (b.def.tags.includes('bed2')) slots.push({ bedId: b.id, slot: 1 });
      }
    }
    return slots;
  }
  catSlots() {
    const res = [];
    for (const rm of this.world.rooms) if (rm.enclosed && rm.doors) for (const o of rm.objs) if (o.def.tags.includes('cat')) res.push({ bedId: o.id, slot: 0 });
    return res;
  }

  assignHomes() {
    for (const kind of ['person', 'cat']) {
      const slots = kind === 'person' ? this.bedSlots() : this.catSlots();
      const key = (s) => s.bedId + ':' + s.slot;
      const valid = new Map(slots.map((s) => [key(s), s]));
      const taken = new Set();
      const list = this.residents.filter((r) => r.kind === kind);
      for (const r of list) {
        const k = r.bedId + ':' + (r.slot || 0);
        if (r.bedId && valid.has(k) && !taken.has(k)) {
          taken.add(k);
          if (r.homeless) {
            r.homeless = false;
            r.state = 'idle';
          }
          r.homeT = 0;
        } else r.bedId = null;
      }
      for (const r of list) {
        if (r.bedId) continue;
        const free = slots.find((s) => !taken.has(key(s)));
        if (free) {
          r.bedId = free.bedId;
          r.slot = free.slot;
          taken.add(key(free));
          r.homeless = false;
        } else if (!r.homeless) {
          r.homeless = false;
          r.homeT = r.homeT || 25; // 유예 시간 후 떠남
        }
      }
      this['free_' + kind] = slots.filter((s) => !taken.has(key(s)));
    }
  }

  spawnResident(kind, slot) {
    const r = newResident(kind);
    const [sx, sy] = spawnPoint(this.world);
    r.x = sx;
    r.y = sy;
    r.bedId = slot.bedId;
    r.slot = slot.slot;
    r.wait = 0.5;
    this.residents.push(r);
    this.free_person = (this.free_person || []).filter((s) => s !== slot);
    if (kind === 'person') {
      this.events.toast(`🏠 새 입주민 ${r.name}님이 이사 왔어요!`, 'good');
      sfx.arrive();
    } else {
      this.events.toast(`🐱 고양이 ${r.name}(이)가 찾아왔어요!`, 'good');
      sfx.meow();
    }
    // 집으로 바로 향하기
    const bed = this.world.objects.get(r.bedId);
    if (bed) {
      const b = bfs(this.world, sx, sy);
      const tx = bed.x, ty = bed.y + bed.def.h - 1;
      if (b.dist[ty * this.world.W + tx] >= 0) {
        let i = ty * this.world.W + tx;
        const p = [];
        while (b.prev[i] >= 0) {
          p.push([i % this.world.W, (i / this.world.W) | 0]);
          i = b.prev[i];
        }
        r.path = p.reverse();
        r.goal = { type: 'wander' };
        r.state = 'walk';
      } else {
        r.sayT = 4;
        r.say = '집에 들어갈 문이 없어요!';
      }
    }
  }

  residentLeft(r) {
    this.residents = this.residents.filter((x) => x !== r);
    if (this.selected === r) {
      this.selected = null;
      this.events.sel();
    }
    this.events.toast(`${r.name}님이 집을 떠났어요… (침대 방이 부족해요)`, 'warn');
  }

  computeScore() {
    const w = this.world;
    let s = 0;
    for (const rm of w.rooms) {
      if (!rm.enclosed) continue;
      s += rm.valid ? 8 + rm.comfort * 2 : rm.comfort;
    }
    s += this.people() * 15 + this.cats() * 6;
    s += Object.keys(this.quests).length * 4;
    this.score = s;
    const lv = levelFromScore(s);
    if (this.mode !== 'free') {
      if (lv > this.maxLevel) {
        this.maxLevel = lv;
        this.events.level(lv);
        sfx.levelup();
      }
      this.level = Math.max(lv, this.level);
    }
    this.events.coins();
  }
  levelProgress() {
    const l = this.maxLevel;
    if (l >= LEVELS.length) return 1;
    const a = LEVELS[l - 1], b = LEVELS[l];
    return clamp((this.score - a) / (b - a), 0, 1);
  }

  happinessOf(r) {
    const w = this.world;
    const bed = r.bedId ? w.objects.get(r.bedId) : null;
    if (!bed) return 20;
    const ri = w.roomAt[(bed.y + bed.def.h - 1) * w.W + bed.x];
    const rm = w.rooms[ri];
    let h = 30;
    if (rm) h += rm.comfort * 4 + (rm.windows ? 5 : 0);
    const rooms = w.rooms.filter((x) => x.enclosed && x.doors);
    if (rooms.some((x) => x.tags.cook)) h += 10;
    if (rooms.some((x) => x.tags.bath)) h += 10;
    if (rooms.some((x) => x.tags.sofa || x.tags.tv || x.tags.warm || x.tags.music)) h += 6;
    if (this.cats() && r.kind === 'person') h += 4;
    // 같은 방 인원 과밀
    const same = this.residents.filter((o) => o.kind === 'person' && o.bedId && w.roomAt[(w.objects.get(o.bedId)?.y ?? 0) * w.W + (w.objects.get(o.bedId)?.x ?? 0)] === ri).length;
    if (same > 2) h -= (same - 2) * 8;
    return clamp(Math.round(h), 0, 100);
  }
  roomOf(r) {
    const w = this.world;
    const bed = r.bedId ? w.objects.get(r.bedId) : null;
    if (!bed) return null;
    return w.rooms[w.roomAt[(bed.y + bed.def.h - 1) * w.W + bed.x]] || null;
  }
  rentOf(r) {
    if (r.kind !== 'person') return 0;
    const rm = this.roomOf(r);
    const base = 10 + (rm ? rm.comfort * 2 : 0);
    return Math.round(base * (0.5 + r.happy / 100));
  }

  scanStats() {
    const w = this.world;
    const s = { blocks: 0, backs: 0, roofs: 0, windows: 0, ladders: 0, tag: {} };
    for (let i = 0; i < w.W * w.H; i++) {
      const f = w.front[i];
      if (f) {
        const b = BLOCKS[f - 1];
        if (!b.natural) {
          if (b.roof) s.roofs++;
          else if (b.window) s.windows++;
          else if (b.climb) s.ladders++;
          else s.blocks++;
        }
      }
      const bk = w.back[i];
      if (bk && !BACKS[bk - 1].natural) s.backs++;
    }
    for (const o of w.objects.values()) if (!o.free) for (const t of o.def.tags) s.tag[t] = (s.tag[t] || 0) + 1;
    return s;
  }

  checkQuests() {
    const s = this.scanStats();
    this._stats = s;
    let changed = false;
    for (const q of QUESTS) {
      if (this.quests[q.id]) continue;
      if (q.check(this, s)) {
        this.quests[q.id] = true;
        changed = true;
        if (this.mode !== 'free') this.coins += q.reward;
        this.events.toast(`📜 퀘스트 완료: ${q.text}  +${q.reward}`, 'quest');
        sfx.quest();
      }
    }
    if (changed) this.events.coins();
    this.events.quests();
  }
  activeQuests(n = 3) {
    return QUESTS.filter((q) => !this.quests[q.id]).slice(0, n);
  }

  // ───── 시간 흐름 ─────
  update(dt) {
    const w = this.world;
    const prevH = this.hour();
    this.time += dt / DAY_LEN;
    const h = this.hour();
    if (prevH < 7 && h >= 7) this.newDay();

    // 날씨
    const target = this.weather === 'clear' ? 0 : 1;
    this.weatherAmt += (target - this.weatherAmt) * Math.min(1, dt * 0.3);
    if (this.weather === 'snow' && this.weatherAmt > 0.5) this.snowCover = Math.min(1, this.snowCover + dt / 50);
    else if (this.weather !== 'snow') this.snowCover = Math.max(0, this.snowCover - dt / (h > 9 && h < 17 ? 40 : 160));

    // 입주민 도착
    this.arriveCd -= dt;
    if (this.arriveCd <= 0) {
      this.arriveCd = 2;
      if (this.free_person && this.free_person.length) {
        this.spawnResident('person', this.free_person[0]);
        this.arriveCd = 9;
        this.assignHomes();
      } else if (this.free_cat && this.free_cat.length) {
        this.spawnResident('cat', this.free_cat[0]);
        this.arriveCd = 9;
        this.assignHomes();
      }
    }

    for (const r of [...this.residents]) {
      if (!r.bedId && !r.homeless) {
        r.homeT -= dt;
        if (r.homeT <= 0) {
          r.homeless = true;
          r.path = [];
          r.wait = 0;
          r.say = '살 곳이 없어졌어요…';
          r.sayT = 3;
        }
      }
      updateResident(r, dt, this);
      // 팁
      if (r.kind === 'person' && r.bedId && !this.isNight()) {
        r.tipTimer -= dt;
        if (r.tipTimer <= 0) {
          r.tipTimer = 50 + Math.random() * 70;
          if (r.happy >= 45 && (!r.bubble || r.bubble.type !== 'coin')) r.bubble = { type: 'coin', t: 45, v: 3 + Math.round(r.happy / 12) };
        }
      }
      if (r.kind === 'person' && Math.random() < dt / 40 && !this.isNight() && r.state !== 'sleep') {
        r.say = residentSay(r);
        r.sayT = 3;
      }
    }
    // 행복도 · 퀘스트 · 점수 (가끔)
    this._hT = (this._hT || 0) - dt;
    if (this._hT <= 0) {
      this._hT = 2;
      for (const r of this.residents) r.happy = this.happinessOf(r);
      this.computeScore();
      this.checkQuests();
    }

    // 굴뚝 연기
    this._smokeT = (this._smokeT || 0) - dt;
    if (this._smokeT <= 0) {
      this._smokeT = 0.35;
      for (let x = 0; x < w.W; x++)
        for (let y = 0; y < GROUND; y++) {
          const b = w.block(x, y);
          if (b && b.chimney && !w.isSolid(x, y - 1)) {
            this.particles.push({ x: x * 16 + 6 + Math.random() * 4, y: y * 16 - 2, vx: 4 + Math.random() * 6, vy: -10 - Math.random() * 6, g: -2, life: 3.5, max: 3.5, s: 2 + Math.random() * 2, c: '#d8d8e0', a: 0.6 });
            break;
          }
        }
    }
    // 파티클
    for (const p of this.particles) {
      p.vy += (p.g || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const f of this.floaters) {
      f.y += (f.vy || -12) * dt;
      f.life -= dt;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }

  newDay() {
    this.day++;
    const r = Math.random();
    this.weather = r < 0.5 ? 'clear' : r < 0.82 ? 'snow' : 'rain';
    let total = 0;
    for (const res of this.residents) {
      if (res.kind !== 'person' || !res.bedId) continue;
      res.days++;
      const rent = this.rentOf(res);
      total += rent;
      this.floaters.push({ text: '+' + rent, x: res.x * 16 + 8, y: res.y * 16 - 4, life: 2.2, vy: -10, c: '#ffe070', big: true });
    }
    if (total && this.mode !== 'free') {
      this.coins += total;
      this.stats.earned += total;
      sfx.coin();
    }
    const wname = { clear: '맑음 ☀', snow: '눈 ❄', rain: '비 ☂' }[this.weather];
    this.events.toast(`${this.day}일차 아침 · 날씨: ${wname}${total ? ` · 월세 +${total}` : ''}`, 'day');
    this.events.coins();
    this.save();
  }

  collectTip(r) {
    if (!r.bubble || r.bubble.type !== 'coin') return false;
    const v = r.bubble.v || 5;
    r.bubble = { type: 'heart', t: 1.5 };
    this.addCoins(v, r.x * 16 + 8, r.y * 16 - 6);
    if (this.mode === 'free') this.floaters.push({ text: '♥', x: r.x * 16 + 8, y: r.y * 16 - 6, life: 1.2, c: '#ff8aa0' });
    this.stats.tips++;
    sfx.coin();
    this.checkQuests();
    return true;
  }

  // ───── 예시 집 ─────
  buildExample() {
    const w = this.world;
    const B = (id) => BY_ID[id];
    const gx = 50, gy = GROUND; // 지면
    const put = (x, y, id) => w.setFront(x, y, B(id));
    const back = (x, y, id) => w.setBack(x, y, B(id));
    // 1층: x 50..62, y 34..39 (지면 40)
    for (let x = gx; x <= gx + 12; x++) {
      put(x, gy - 7, 'floorboard');
      for (let y = gy - 6; y < gy; y++) back(x, y, x < gx + 7 ? 'wpYellow' : 'backTile');
    }
    for (let y = gy - 6; y < gy; y++) {
      put(gx, y, 'brick');
      put(gx + 12, y, 'brick');
    }
    for (let y = gy - 6; y < gy; y++) put(gx + 7, y, 'plaster');
    w.setFront(gx + 7, gy - 1, null);
    w.setFront(gx + 7, gy - 2, null);
    w.setFront(gx, gy - 1, null);
    w.setFront(gx, gy - 2, null);
    put(gx, gy - 4, 'window');
    put(gx + 12, gy - 4, 'windowWhite');
    // 2층
    for (let x = gx; x <= gx + 12; x++) for (let y = gy - 12; y < gy - 7; y++) back(x, y, 'wpBlue');
    for (let y = gy - 12; y < gy - 7; y++) {
      put(gx, y, 'brick');
      put(gx + 12, y, 'brick');
    }
    put(gx + 12, gy - 10, 'windowArch');
    put(gx, gy - 10, 'window');
    // 지붕
    for (let r = 0; r < 7; r++) for (let x = gx - 1 + r; x <= gx + 13 - r; x++) put(x, gy - 13 - r, 'roofRed');
    put(gx + 10, gy - 15, 'chimney');
    put(gx + 10, gy - 16, 'chimney');
    // 사다리 (1층 → 2층)
    for (let y = gy - 7; y < gy; y++) put(gx + 11, y, 'ladder');
    const obj = (id, x, y) => {
      const d = B(id);
      if (w.canPlaceObject(d, x, y).ok) w.addObject(d, x, y);
    };
    obj('doorWood', gx, gy - 2);
    obj('doorWhite', gx + 7, gy - 2);
    obj('table', gx + 2, gy - 1);
    obj('chair', gx + 1, gy - 1);
    obj('chair', gx + 4, gy - 1);
    obj('stove', gx + 5, gy - 1);
    obj('fridge', gx + 6, gy - 2);
    obj('ceilingLamp', gx + 3, gy - 6);
    obj('toilet', gx + 8, gy - 1);
    obj('bathtub', gx + 9, gy - 1);
    obj('ceilingLamp', gx + 9, gy - 6);
    obj('bedRed', gx + 1, gy - 8);
    obj('floorLamp', gx + 4, gy - 9);
    obj('plant', gx + 6, gy - 8);
    obj('bookshelf', gx + 8, gy - 9);
    obj('painting', gx + 3, gy - 10);
    obj('mailbox', gx - 3, gy - 1);
    obj('flowers', gx - 2, gy - 1);
    obj('fence', gx + 14, gy - 1);
    obj('fence', gx + 15, gy - 1);
    obj('streetLamp', gx - 5, gy - 3);
    w.touch();
  }

  // ───── 저장 / 불러오기 ─────
  save() {
    try {
      const data = {
        v: 1,
        mode: this.mode,
        coins: this.mode === 'free' ? -1 : this.coins,
        time: this.time,
        day: this.day,
        weather: this.weather,
        snow: this.snowCover,
        maxLevel: this.maxLevel,
        stats: this.stats,
        quests: this.quests,
        cam: this.cam,
        world: this.world.serialize(),
        free: [...this.world.objects.values()].filter((o) => o.free).map((o) => o.id),
        residents: this.residents.filter((r) => !r.homeless).map(serializeResident),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      console.warn('save failed', e);
      return false;
    }
  }
  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      this.mode = d.mode;
      this.coins = d.coins < 0 ? Infinity : d.coins;
      this.time = d.time;
      this.day = d.day;
      this.weather = d.weather;
      this.weatherAmt = d.weather === 'clear' ? 0 : 1;
      this.snowCover = d.snow || 0;
      this.maxLevel = d.maxLevel;
      this.level = d.maxLevel;
      this.stats = d.stats || { tips: 0, earned: 0 };
      this.quests = d.quests || {};
      Object.assign(this.cam, d.cam || {});
      this.world.load(d.world);
      for (const id of d.free || []) {
        const o = this.world.objects.get(id);
        if (o) o.free = true;
      }
      this.residents = (d.residents || []).map(restoreResident);
      this.undoStack = [];
      this.redoStack = [];
      this.arriveCd = 3;
      this.refresh();
      return true;
    } catch (e) {
      console.warn('load failed', e);
      return false;
    }
  }
  hasSave() {
    return !!localStorage.getItem(SAVE_KEY);
  }
}

function dustColor(def) {
  const m = { dirt: '#7a4f33', grass: '#5fae3a', stone: '#8f93a0', brick: '#b04a3a', plank: '#b47a4c', log: '#7d5233', plaster: '#efe3c8', marble: '#f2f0f4' };
  return m[def.id] || (def.roof ? '#c4473a' : '#c8b8a0');
}
