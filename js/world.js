// 월드 그리드 · 배치 규칙 · 방 판정 · 빛 계산
import { BLOCKS, BACKS, BY_ID, BLOCK_IDX, BACK_IDX } from './items.js';
import { mulberry32 } from './util.js';

export const WW = 112;
export const WH = 56;
export const GROUND = 40; // 지표면 줄

export class World {
  constructor() {
    this.W = WW;
    this.H = WH;
    this.front = new Uint8Array(WW * WH);
    this.back = new Uint8Array(WW * WH);
    this.objAt = new Int32Array(WW * WH);
    this.objects = new Map();
    this.nextId = 1;
    this.rooms = [];
    this.roomAt = new Int32Array(WW * WH).fill(-1);
    this.sky = new Float32Array(WW * WH);
    this.art = new Float32Array(WW * WH);
    this.open = new Uint8Array(WW * WH); // 하늘이 보이는 칸
    this.version = 0;
    this.lightDirty = true;
    this.roomsDirty = true;
  }

  idx(x, y) {
    return y * this.W + x;
  }
  inb(x, y) {
    return x >= 0 && y >= 0 && x < this.W && y < this.H;
  }

  generate(seed = 1) {
    const r = mulberry32(seed);
    const { W, H } = this;
    this.front.fill(0);
    this.back.fill(0);
    this.objAt.fill(0);
    this.objects.clear();
    for (let x = 0; x < W; x++) {
      // 완만한 언덕 (가운데는 평평하게)
      const edge = Math.min(x, W - 1 - x);
      let top = GROUND;
      if (edge < 22) top = GROUND - Math.round(Math.max(0, Math.sin((x + seed) * 0.21) * 1.5 + (22 - edge) * 0.08));
      for (let y = top; y < H; y++) {
        let b = 'dirt';
        if (y === top) b = 'grass';
        else if (y > GROUND + 5 + r() * 2) b = 'stone';
        if (y === H - 1) b = 'bedrock';
        this.front[this.idx(x, y)] = BLOCK_IDX[b];
        if (y > top) this.back[this.idx(x, y)] = BACK_IDX.backDirt;
      }
    }
    // 장식 나무
    const treeSpots = [6, 15, W - 18, W - 9];
    for (const tx of treeSpots) {
      const gy = this.surfaceY(tx + 1);
      const d = BY_ID[r() < 0.5 ? 'tree' : 'pine'];
      this.addObject(d, tx, gy - d.h).free = true;
    }
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(r() * W);
      if (x > 30 && x < W - 30) continue;
      const gy = this.surfaceY(x);
      const d = BY_ID[pickOf(r, ['bush', 'flowers', 'tulips', 'flowers'])];
      if (this.canPlaceObject(d, x, gy - 1).ok) this.addObject(d, x, gy - 1).free = true;
    }
    this.touch();
  }

  surfaceY(x) {
    for (let y = 0; y < this.H; y++) if (this.isSolid(x, y)) return y;
    return this.H;
  }

  touch() {
    this.version++;
    this.lightDirty = true;
    this.roomsDirty = true;
  }

  // ── 조회 ──
  block(x, y) {
    if (!this.inb(x, y)) return null;
    const v = this.front[this.idx(x, y)];
    return v ? BLOCKS[v - 1] : null;
  }
  backAt(x, y) {
    if (!this.inb(x, y)) return null;
    const v = this.back[this.idx(x, y)];
    return v ? BACKS[v - 1] : null;
  }
  objectAt(x, y) {
    if (!this.inb(x, y)) return null;
    const id = this.objAt[this.idx(x, y)];
    return id ? this.objects.get(id) : null;
  }
  isSolid(x, y) {
    if (!this.inb(x, y)) return y >= this.H;
    const b = this.block(x, y);
    return !!(b && b.solid);
  }
  isOpaque(x, y) {
    const b = this.block(x, y);
    return !!(b && b.solid && !b.transparent);
  }
  isLadder(x, y) {
    const b = this.block(x, y);
    return !!(b && b.climb);
  }
  isDoor(x, y) {
    const o = this.objectAt(x, y);
    return !!(o && o.def.door);
  }
  // 방 경계: 단단한 블록, 사다리/발판, 문
  isBoundary(x, y) {
    const b = this.block(x, y);
    if (b && (b.solid || b.boundary)) return true;
    return this.isDoor(x, y);
  }
  // 오브젝트가 설 수 있는 받침
  supportsTop(x, y) {
    if (!this.inb(x, y)) return y >= this.H;
    const b = this.block(x, y);
    if (b && (b.solid || b.platform || b.climb)) return true;
    const o = this.objectAt(x, y);
    return !!(o && o.def.surface && o.y === y);
  }

  // ── 블록 편집 ──
  setFront(x, y, def) {
    const i = this.idx(x, y);
    const old = this.front[i];
    this.front[i] = def ? def.idx : 0;
    if (old !== this.front[i]) this.touch();
    return old ? BLOCKS[old - 1] : null;
  }
  setBack(x, y, def) {
    const i = this.idx(x, y);
    const old = this.back[i];
    this.back[i] = def ? def.idx : 0;
    if (old !== this.back[i]) this.touch();
    return old ? BACKS[old - 1] : null;
  }

  // ── 오브젝트 ──
  canPlaceObject(def, x, y) {
    if (x < 0 || y < 0 || x + def.w > this.W || y + def.h > this.H) return { ok: false, why: '맵 밖이에요' };
    for (let j = 0; j < def.h; j++)
      for (let i = 0; i < def.w; i++) {
        const b = this.block(x + i, y + j);
        if (b) return { ok: false, why: '블록이 막고 있어요' };
        if (this.objAt[this.idx(x + i, y + j)]) return { ok: false, why: '다른 물건이 있어요' };
      }
    return this.supportOK(def, x, y) ? { ok: true } : { ok: false, why: supportMsg[def.support] };
  }

  supportOK(def, x, y, ignoreId = 0) {
    const s = def.support;
    if (s === 'any') return true;
    if (s === 'floor' || s === 'ground') {
      for (let i = 0; i < def.w; i++) {
        const bx = x + i, by = y + def.h;
        if (s === 'ground') {
          const b = this.block(bx, by);
          if (!b || !(b.id === 'grass' || b.id === 'dirt')) {
            if (by < this.H) return false;
          }
        } else {
          if (!this.inb(bx, by)) return by >= this.H;
          const b = this.block(bx, by);
          if (b && (b.solid || b.platform || b.climb)) continue;
          const o = this.objectAt(bx, by);
          if (o && o.id !== ignoreId && o.def.surface && o.y === by) continue;
          return false;
        }
      }
      return true;
    }
    if (s === 'ceiling') {
      for (let i = 0; i < def.w; i++) if (!this.isSolid(x + i, y - 1)) return false;
      return true;
    }
    if (s === 'wall') {
      for (let j = 0; j < def.h; j++) for (let i = 0; i < def.w; i++) if (!this.back[this.idx(x + i, y + j)]) return false;
      return true;
    }
    return true;
  }

  addObject(def, x, y, id = 0) {
    const o = { id: id || this.nextId++, def, x, y, phase: Math.random() * 10 };
    if (o.id >= this.nextId) this.nextId = o.id + 1;
    this.objects.set(o.id, o);
    for (let j = 0; j < def.h; j++) for (let i = 0; i < def.w; i++) this.objAt[this.idx(x + i, y + j)] = o.id;
    this.touch();
    return o;
  }
  removeObject(id) {
    const o = this.objects.get(id);
    if (!o) return null;
    for (let j = 0; j < o.def.h; j++) for (let i = 0; i < o.def.w; i++) this.objAt[this.idx(o.x + i, o.y + j)] = 0;
    this.objects.delete(id);
    this.touch();
    return o;
  }

  // 받침을 잃은 물건 목록
  unsupportedObjects() {
    const res = [];
    for (const o of this.objects.values()) if (!this.supportOK(o.def, o.x, o.y, o.id)) res.push(o);
    return res;
  }

  // ── 방 판정 ──
  computeRooms() {
    const { W, H } = this;
    const roomAt = this.roomAt.fill(-1);
    const seen = new Uint8Array(W * H);
    const rooms = [];
    const stack = [];
    for (let sy = 0; sy < H; sy++)
      for (let sx = 0; sx < W; sx++) {
        const si = sy * W + sx;
        if (seen[si] || this.isBoundary(sx, sy)) continue;
        // flood fill
        const cells = [];
        let leak = false;
        let noBack = 0;
        stack.length = 0;
        stack.push(si);
        seen[si] = 1;
        while (stack.length) {
          const i = stack.pop();
          cells.push(i);
          const x = i % W, y = (i / W) | 0;
          if (!this.back[i]) noBack++;
          if (x === 0 || y === 0 || x === W - 1 || y === H - 1) leak = true;
          if (cells.length > 420) leak = true;
          const nb = [i - 1, i + 1, i - W, i + W];
          const nx = [x - 1, x + 1, x, x];
          const ny = [y, y, y - 1, y + 1];
          for (let k = 0; k < 4; k++) {
            if (!this.inb(nx[k], ny[k])) continue;
            const ni = nb[k];
            if (seen[ni] || this.isBoundary(nx[k], ny[k])) continue;
            seen[ni] = 1;
            stack.push(ni);
          }
        }
        if (leak || cells.length < 2) continue;
        const room = this.analyzeRoom(cells, noBack);
        room.index = rooms.length;
        for (const c of cells) roomAt[c] = room.index;
        rooms.push(room);
      }
    this.rooms = rooms;
    this.roomsDirty = false;
    return rooms;
  }

  analyzeRoom(cells, noBack) {
    const { W } = this;
    const inRoom = new Set(cells);
    const objs = new Set();
    let doors = new Set(), windows = 0, minX = 1e9, minY = 1e9, maxX = -1, maxY = -1, natural = 0;
    const winSeen = new Set();
    for (const i of cells) {
      const x = i % W, y = (i / W) | 0;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      const oid = this.objAt[i];
      if (oid) {
        const o = this.objects.get(oid);
        if (o && !o.def.door) objs.add(o);
      }
      const bk = this.backAt(x, y);
      if (bk && bk.natural) natural++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!this.inb(nx, ny)) continue;
        const ni = ny * W + nx;
        if (inRoom.has(ni)) continue;
        const o = this.objectAt(nx, ny);
        if (o && o.def.door) doors.add(o.id);
        const b = this.block(nx, ny);
        if (b && b.climb) doors.add('L' + ni);
        if (b && b.window && !winSeen.has(ni)) {
          winSeen.add(ni);
          windows++;
        }
        // 벽에 걸린 물건/천장 등
      }
    }
    // 방 안에 일부라도 걸친 오브젝트 (천장등 등은 방 칸 안에 있음)
    const tags = {};
    let comfort = 0, lights = 0, beds = 0;
    const bedObjs = [];
    for (const o of objs) {
      for (const t of o.def.tags) tags[t] = (tags[t] || 0) + 1;
      comfort += o.def.comfort || 0;
      if (o.def.light) lights++;
      if (o.def.tags.includes('bed')) {
        beds += o.def.tags.includes('bed2') ? 2 : 1;
        bedObjs.push(o);
      }
    }
    comfort += Math.min(windows, 4);
    comfort += Math.min(Math.floor(cells.length / 8), 4);
    if (natural > cells.length / 2) comfort -= 2;
    if (!windows) comfort -= 1;
    const size = cells.length;
    let type = '빈 방';
    if (tags.bed) type = '침실';
    else if (tags.bath) type = '욕실';
    else if (tags.cook) type = '주방';
    else if (tags.sofa || tags.tv || tags.music || tags.warm) type = '거실';
    else if (tags.book || tags.desk || tags.pc) type = '서재';
    else if (tags.storage) type = '창고';
    if (tags.bed && tags.cook) type = '원룸';
    const issues = [];
    if (noBack > 0) issues.push('벽지가 비어 있어요');
    if (!doors.size) issues.push('문(출입구)이 없어요');
    if (!lights) issues.push('조명이 없어요');
    if (size < 6) issues.push('너무 좁아요');
    const enclosed = noBack === 0;
    const valid = enclosed && doors.size > 0 && lights > 0 && size >= 6;
    if (!enclosed) comfort = Math.min(comfort, 0);
    return {
      cells,
      size,
      bbox: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
      doors: doors.size,
      windows,
      tags,
      objs: [...objs],
      lights,
      beds,
      bedObjs,
      comfort: Math.max(0, comfort),
      type,
      issues,
      enclosed,
      valid,
    };
  }

  // ── 빛 ──
  computeLight() {
    const { W, H } = this;
    const open = this.open.fill(0);
    const sky = this.sky.fill(0);
    for (let x = 0; x < W; x++)
      for (let y = 0; y < H; y++) {
        if (this.isOpaque(x, y)) {
          sky[y * W + x] = 1; // 표면 블록은 밝게
          break;
        }
        open[y * W + x] = 1;
        sky[y * W + x] = 1;
      }
    // 하늘빛 퍼짐 (정수 레벨 BFS)
    const lvl = new Uint8Array(W * H);
    const buckets = Array.from({ length: 21 }, () => []);
    for (let i = 0; i < W * H; i++)
      if (sky[i] > 0) {
        lvl[i] = 20;
        buckets[20].push(i);
      }
    for (let L = 20; L > 0; L--) {
      const q = buckets[L];
      for (let k = 0; k < q.length; k++) {
        const i = q[k];
        if (lvl[i] !== L) continue;
        const x = i % W, y = (i / W) | 0;
        const opaque = this.isOpaque(x, y);
        for (const [dx, dy] of DIR4) {
          const nx = x + dx, ny = y + dy;
          if (!this.inb(nx, ny)) continue;
          const ni = ny * W + nx;
          const nOpaque = this.isOpaque(nx, ny);
          const dec = opaque ? 5 : nOpaque ? 4 : this.back[ni] ? 2 : 1;
          const nl = L - dec;
          if (nl > lvl[ni]) {
            lvl[ni] = nl;
            if (nl > 0) buckets[nl].push(ni);
          }
        }
      }
    }
    for (let i = 0; i < W * H; i++) {
      sky[i] = lvl[i] / 20;
      // 지붕·굴뚝은 속까지 밝게 (안쪽이 검게 뭉치지 않도록)
      const f = this.front[i];
      if (f && (BLOCKS[f - 1].roof || BLOCKS[f - 1].chimney)) sky[i] = Math.max(sky[i], 0.92);
    }

    // 인공 조명
    const art = this.art.fill(0);
    const dist = new Int16Array(W * H);
    for (const o of this.objects.values()) {
      const L = o.def.light;
      if (!L) continue;
      const cx = o.x + Math.floor((o.def.w - 1) / 2);
      const cy = o.y + (L.dy !== undefined ? (L.dy < 0 ? 0 : L.dy) : Math.floor((o.def.h - 1) / 2));
      const R = L.r;
      dist.fill(-1);
      const q = [cy * W + cx];
      dist[q[0]] = 0;
      for (let k = 0; k < q.length; k++) {
        const i = q[k];
        const x = i % W, y = (i / W) | 0;
        const d = dist[i];
        const v = L.i * (1 - d / (R + 1));
        if (v > art[i]) art[i] = v;
        if (d >= R || this.isOpaque(x, y)) continue;
        for (const [dx, dy] of DIR4) {
          const nx = x + dx, ny = y + dy;
          if (!this.inb(nx, ny)) continue;
          const ni = ny * W + nx;
          if (dist[ni] >= 0) continue;
          dist[ni] = d + 1;
          q.push(ni);
        }
      }
    }
    this.lightDirty = false;
  }

  // ── 직렬화 ──
  serialize() {
    return {
      W: this.W,
      H: this.H,
      front: rle(this.front),
      back: rle(this.back),
      fmap: BLOCKS.map((b) => b.id),
      bmap: BACKS.map((b) => b.id),
      objects: [...this.objects.values()].map((o) => [o.def.id, o.x, o.y, o.id]),
    };
  }
  load(s) {
    if (s.W !== this.W || s.H !== this.H) throw new Error('size');
    const f = unrle(s.front, this.W * this.H);
    const b = unrle(s.back, this.W * this.H);
    // id 맵 변환 (아이템 순서가 바뀌어도 안전)
    for (let i = 0; i < f.length; i++) this.front[i] = f[i] ? BLOCK_IDX[s.fmap[f[i] - 1]] || 0 : 0;
    for (let i = 0; i < b.length; i++) this.back[i] = b[i] ? BACK_IDX[s.bmap[b[i] - 1]] || 0 : 0;
    this.objAt.fill(0);
    this.objects.clear();
    this.nextId = 1;
    for (const [id, x, y, oid] of s.objects) {
      const d = BY_ID[id];
      if (d && d.kind === 'obj') this.addObject(d, x, y, oid);
    }
    this.touch();
  }
}

const DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const supportMsg = {
  floor: '바닥 위에 놓아야 해요',
  ground: '흙이나 잔디 위에 심어야 해요',
  ceiling: '천장 아래에 달아야 해요',
  wall: '벽지(배경벽) 위에 걸어야 해요',
};

function pickOf(r, arr) {
  return arr[Math.floor(r() * arr.length)];
}

function rle(arr) {
  const out = [];
  let prev = arr[0], n = 0;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] === prev) n++;
    else {
      out.push(prev, n);
      prev = arr[i];
      n = 1;
    }
  }
  out.push(prev, n);
  return out;
}
function unrle(data, len) {
  const a = new Uint8Array(len);
  let p = 0;
  for (let i = 0; i < data.length; i += 2) {
    a.fill(data[i], p, p + data[i + 1]);
    p += data[i + 1];
  }
  return a;
}
