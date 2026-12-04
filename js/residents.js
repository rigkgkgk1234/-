// 입주민(사람/고양이) AI · 길찾기
import { makePerson, makeCat } from './sprites.js';
import { pick } from './util.js';

const NAMES = ['민지', '서준', '하은', '도윤', '지우', '예준', '수아', '시우', '하린', '주원', '유나', '건우', '채원', '은호', '다인', '로운', '아린', '태오', '소율', '이안', '보람', '나래', '한결', '새봄'];
const CAT_NAMES = ['나비', '치즈', '까망이', '모찌', '보리', '두부', '호떡', '구름'];
const SKINS = ['#f4c8a0', '#e8b088', '#d09068', '#a8704a', '#f8d8b8'];
const HAIRS = ['#2a1c1c', '#5a3a2a', '#8a5a36', '#d8a848', '#c44a3a', '#6a6a7a', '#f0e0b0', '#4a3a6a'];
const SHIRTS = ['#d04848', '#4a8ad0', '#4ea86a', '#e0a040', '#9a5ac8', '#e07aa0', '#40a8a8', '#f0f0f0', '#3a3a5a'];
const PANTS = ['#3a3a5a', '#4a4a4a', '#5a3a2a', '#2a4a7a', '#6a5a4a'];
const CAT_COLS = ['#f0a040', '#3a3640', '#f4f0ea', '#9a9098', '#c8905a'];
const LINES_HAPPY = ['이 집 너무 좋아요!', '오늘도 행복해요 ♪', '창밖 풍경이 멋져요', '집주인님 최고!', '여기 살길 잘했어요'];
const LINES_MEH = ['조금만 더 꾸며주세요', '가구가 더 있으면 좋겠어요', '창문이 더 있으면 좋겠네요', '그럭저럭 지낼 만해요'];
const LINES_SAD = ['방이 너무 허전해요…', '여긴 좀 어둡네요', '집이 좀 불편해요'];

let rid = 1;

export function newResident(kind, rng = Math.random) {
  if (kind === 'cat') {
    const col = pick(CAT_COLS, rng);
    return init({ id: rid++, kind, name: pick(CAT_NAMES, rng), look: { col } });
  }
  const look = {
    skin: pick(SKINS, rng),
    hair: pick(HAIRS, rng),
    shirt: pick(SHIRTS, rng),
    pants: pick(PANTS, rng),
    hairStyle: Math.floor(rng() * 4),
  };
  return init({ id: rid++, kind, name: pick(NAMES, rng), look });
}

export function restoreResident(d) {
  if (d.id >= rid) rid = d.id + 1;
  return init({ ...d });
}

function init(r) {
  r.spr = r.kind === 'cat' ? makeCat(r.look.col) : makePerson(r.look);
  r.x = r.x ?? 0;
  r.y = r.y ?? 0;
  r.dir = 0;
  r.path = [];
  r.state = 'idle';
  r.wait = 1;
  r.anim = 0;
  r.happy = r.happy ?? 60;
  r.bubble = null;
  r.tipTimer = 30 + Math.random() * 60;
  r.days = r.days ?? 0;
  return r;
}

export function serializeResident(r) {
  return { id: r.id, kind: r.kind, name: r.name, look: r.look, x: r.x, y: r.y, bedId: r.bedId, happy: r.happy, days: r.days };
}

export function residentSay(r) {
  if (r.kind === 'cat') return pick(['야옹~', '냐아', '골골골…', '(꾹꾹이 중)']);
  if (r.happy >= 75) return pick(LINES_HAPPY);
  if (r.happy >= 45) return pick(LINES_MEH);
  return pick(LINES_SAD);
}

// ── 길찾기 ──
export function navigable(w, x, y) {
  if (x < 0 || x >= w.W || y < 0 || y >= w.H) return false;
  return !w.isSolid(x, y);
}
export function standable(w, x, y) {
  if (!navigable(w, x, y)) return false;
  if (y + 1 >= w.H) return true;
  const b = w.block(x, y + 1);
  return !!(b && (b.solid || b.platform || b.climb));
}

function neighbors(w, x, y, out) {
  out.length = 0;
  const onLadder = w.isLadder(x, y);
  const st = standable(w, x, y);
  if (st || onLadder) {
    for (const dx of [-1, 1]) {
      const nx = x + dx;
      if (navigable(w, nx, y)) {
        if (standable(w, nx, y) || w.isLadder(nx, y)) out.push(nx, y);
        else if (st) {
          // 낙하 (최대 4칸)
          for (let k = 1; k <= 4; k++) {
            if (!navigable(w, nx, y + k)) break;
            if (standable(w, nx, y + k) || w.isLadder(nx, y + k)) {
              out.push(nx, y + k);
              break;
            }
          }
        }
      } else if (st && navigable(w, x, y - 1) && standable(w, nx, y - 1)) {
        out.push(nx, y - 1); // 한 칸 점프
      }
    }
  }
  if (onLadder && navigable(w, x, y - 1) && (w.isLadder(x, y - 1) || standable(w, x, y - 1))) out.push(x, y - 1);
  if (w.isLadder(x, y + 1)) out.push(x, y + 1);
  else if (onLadder && navigable(w, x, y + 1) && standable(w, x, y + 1)) out.push(x, y + 1);
}

// BFS: 시작점에서 도달 가능한 거리 맵
export function bfs(w, sx, sy, maxD = 400) {
  const W = w.W;
  const dist = new Int16Array(W * w.H).fill(-1);
  const prev = new Int32Array(W * w.H).fill(-1);
  const q = [sy * W + sx];
  dist[q[0]] = 0;
  const nb = [];
  for (let k = 0; k < q.length; k++) {
    const i = q[k];
    if (dist[i] >= maxD) continue;
    const x = i % W, y = (i / W) | 0;
    neighbors(w, x, y, nb);
    for (let j = 0; j < nb.length; j += 2) {
      const ni = nb[j + 1] * W + nb[j];
      if (dist[ni] >= 0) continue;
      dist[ni] = dist[i] + 1;
      prev[ni] = i;
      q.push(ni);
    }
  }
  return { dist, prev, order: q };
}

function pathTo(w, b, tx, ty) {
  const W = w.W;
  let i = ty * W + tx;
  if (b.dist[i] < 0) return null;
  const p = [];
  while (b.prev[i] >= 0) {
    p.push([i % W, (i / W) | 0]);
    i = b.prev[i];
  }
  return p.reverse();
}

// ── 업데이트 ──
export function updateResident(r, dt, game) {
  const w = game.world;
  r.anim += dt;
  if (r.bubble) {
    r.bubble.t -= dt;
    if (r.bubble.t <= 0) r.bubble = null;
  }
  if (r.sayT > 0) r.sayT -= dt;

  // 경로 이동
  if (r.path.length) {
    const [nx, ny] = r.path[0];
    const climbing = nx === Math.round(r.x) && ny !== Math.round(r.y) && (w.isLadder(nx, ny) || w.isLadder(Math.round(r.x), Math.round(r.y)));
    const sp = (climbing ? 2.2 : r.kind === 'cat' ? 2.6 : 2.4) * dt * (r.state === 'leaving' ? 1.3 : 1);
    const dx = nx - r.x, dy = ny - r.y;
    if (Math.abs(dx) > 0.01) r.dir = dx > 0 ? 0 : 1;
    const d = Math.hypot(dx, dy);
    r.climbing = climbing;
    if (d <= sp) {
      r.x = nx;
      r.y = ny;
      r.path.shift();
      // 경로가 막혔으면 재계산
      if (r.path.length) {
        const [ax, ay] = r.path[0];
        if (!navigable(w, ax, ay)) r.path = [];
      }
    } else {
      r.x += (dx / d) * sp;
      r.y += (dy / d) * sp;
    }
    if (!r.path.length) onArrive(r, game);
    return;
  }
  r.climbing = false;

  // 중력
  const cx = Math.round(r.x), cy = Math.round(r.y);
  if (!w.isLadder(cx, cy) && !standable(w, cx, cy)) {
    if (!navigable(w, cx, cy)) {
      // 블록에 끼었으면 위로 빼냄
      for (let k = 1; k < 20; k++)
        if (standable(w, cx, cy - k)) {
          r.y = cy - k;
          break;
        }
    } else {
      r.vy = (r.vy || 0) + 30 * dt;
      r.y += r.vy * dt;
      if (Math.round(r.y) >= w.H - 1) r.y = w.H - 2;
      const ny = Math.round(r.y);
      if (standable(w, cx, ny) && r.y >= ny) {
        r.y = ny;
        r.vy = 0;
      }
    }
    return;
  }
  r.vy = 0;
  r.x = cx;
  r.y = cy;

  if (r.state === 'leaving') {
    game.residentLeft(r);
    return;
  }

  r.wait -= dt;
  if (r.wait > 0) return;
  decide(r, game);
}

function onArrive(r, game) {
  const g = r.goal;
  r.goal = null;
  if (!g) return;
  if (g.type === 'bed') {
    r.state = 'sleep';
    r.wait = 6;
  } else if (g.type === 'sit') {
    r.state = 'sit';
    r.wait = 5 + Math.random() * 8;
  } else if (g.type === 'leave') {
    r.state = 'leaving';
  } else {
    r.state = 'idle';
    r.wait = 1 + Math.random() * 4;
  }
}

function decide(r, game) {
  const w = game.world;
  const night = game.isNight();
  const cx = Math.round(r.x), cy = Math.round(r.y);
  const bed = r.bedId ? w.objects.get(r.bedId) : null;

  if (r.homeless) {
    // 집이 없으면 떠남
    const b = bfs(w, cx, cy);
    const ex = r.x < w.W / 2 ? 0 : w.W - 1;
    let best = null;
    for (let y = 0; y < w.H; y++) if (b.dist[y * w.W + ex] >= 0) { best = [ex, y]; break; }
    if (best) {
      r.path = pathTo(w, b, best[0], best[1]) || [];
      r.goal = { type: 'leave' };
      r.state = 'walk';
      if (!r.path.length) r.state = 'leaving';
    } else {
      r.state = 'leaving';
    }
    return;
  }

  if (night && bed) {
    const tx = bed.x + (r.kind === 'cat' ? 0 : 0), ty = bed.y + bed.def.h - 1;
    if (cx === tx && cy === ty) {
      r.state = 'sleep';
      r.wait = 5;
      if (Math.random() < 0.3) r.bubble = r.bubble && r.bubble.type === 'coin' ? r.bubble : { type: 'zzz', t: 4 };
      return;
    }
    const b = bfs(w, cx, cy);
    const p = pathTo(w, b, tx, ty);
    if (p) {
      r.path = p;
      r.goal = { type: 'bed' };
      r.state = 'walk';
      return;
    }
    // 침대에 못 가면 근처에서 대기
    r.state = 'idle';
    r.wait = 3;
    r.stuck = (r.stuck || 0) + 1;
    return;
  }

  const b = bfs(w, cx, cy, 40);
  const roll = Math.random();
  if (r.kind === 'person' && roll < 0.3) {
    // 앉을 곳 찾기
    const seats = [];
    for (const o of w.objects.values()) {
      if (!o.def.tags.includes('seat')) continue;
      for (let i = 0; i < o.def.w; i++) {
        const tx = o.x + i, ty = o.y + o.def.h - 1;
        const d = b.dist[ty * w.W + tx];
        if (d > 0 && d < 30) seats.push([tx, ty]);
      }
    }
    if (seats.length) {
      const [tx, ty] = pick(seats);
      r.path = pathTo(w, b, tx, ty);
      r.goal = { type: 'sit' };
      r.state = 'walk';
      return;
    }
  }
  if (roll < 0.75) {
    const cand = [];
    // 집 근처(자기 방 우선)
    const homeRoom = bed ? w.roomAt[(bed.y) * w.W + bed.x] : -1;
    for (const i of b.order) {
      const d = b.dist[i];
      if (d < 2 || d > 25) continue;
      const x = i % w.W, y = (i / w.W) | 0;
      if (!standable(w, x, y)) continue;
      cand.push(i);
      if (homeRoom >= 0 && w.roomAt[i] === homeRoom) cand.push(i, i);
    }
    if (cand.length) {
      const i = pick(cand);
      r.path = pathTo(w, b, i % w.W, (i / w.W) | 0);
      r.goal = { type: 'wander' };
      r.state = 'walk';
      return;
    }
  }
  r.state = 'idle';
  r.wait = 2 + Math.random() * 4;
}

// 처음 도착할 위치 (맵 가장자리 지면)
export function spawnPoint(w, rng = Math.random) {
  const x = rng() < 0.5 ? 1 : w.W - 2;
  for (let y = 0; y < w.H; y++) if (standable(w, x, y)) return [x, y];
  return [x, 0];
}
