// 화면 UI: 대화창 · 선택지 · 알림 · 메뉴 · 기록 · 설정 · 타이틀 · 엔딩
import { $, h, esc, makeCanvas, clamp, fmtTime, onTap } from './util.js';
import { portrait, spriteSpan } from './art.js';
import { iconHTML, iconTokens, installIcons } from './icons.js';
import { LOOKS, SPEAKERS, EXPR } from './data/looks.js';
import { TRUST, ITEMS, NAMES, PARTY_INFO, SAVE_SLOTS } from './state.js';
import { sfx, setVolumes, voiceBlip } from './audio.js';
import { voiceOf, BY_NAME } from './voice.js';
import { treeView } from './levelup.js';

export function josa(word, a, b) {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return word + b;
  return word + ((c - 0xac00) % 28 ? a : b);
}

const SPEEDS = [28, 50, 90, 9999];
// 세로 화면 이야기 · 탐색에서 무대를 얼마나 크게 그릴지 (양옆을 잘라 냄. 사람이 잘리면 덜 확대)
const PZ = 1.2;

// 대사 HTML: 문장마다 하나의 덩어리(.sn, inline-block)로 감쌈
//  → 줄 끝에 남은 자리에 다 들어가지 않는 문장은 중간에서 끊기지 않고 통째로 다음 줄에서 시작
//  (한 줄보다 긴 문장만 그 안에서 낱말 단위로 줄을 바꿈)
// n: 지금까지 찍힌 글자 수. 아직 안 찍힌 글자도 자리는 차지하게(.yet = 보이지 않음) 넣어서,
//    글자가 찍히는 동안 낱말이 줄 끝에서 다음 줄로 튀지 않음
const SENT_END = '.!?…~', SENT_CLOSE = '\'"’”)」』]';
export function dialogHTML(text, n = Infinity) {
  // '*강조*' 표시를 뺀 글자들과 각 글자의 강조 여부
  const cs = [];
  let em = false;
  for (const c of text) {
    if (c === '*') em = !em;
    else cs.push([c, em]);
  }
  // 문장 경계: 마침표류(+닫는 따옴표 · 괄호) 다음의 띄어쓰기
  const parts = [];
  let st = 0;
  for (let i = 0; i < cs.length; i++) {
    if (!SENT_END.includes(cs[i][0])) continue;
    let j = i + 1;
    while (j < cs.length && SENT_END.includes(cs[j][0])) j++;
    while (j < cs.length && SENT_CLOSE.includes(cs[j][0])) j++;
    if (j >= cs.length || !/\s/.test(cs[j][0])) {
      i = j - 1;
      continue;
    }
    let k = j;
    while (k < cs.length && /\s/.test(cs[k][0])) k++;
    parts.push([st, j, k]);
    st = k;
    i = k - 1;
  }
  if (st < cs.length) parts.push([st, cs.length, cs.length]);
  const run = (a, b) => {
    // 같은 (강조, 찍힘) 묶음끼리 이어 붙임
    let out = '';
    for (let i = a; i < b; ) {
      const e = cs[i][1], shown = i < n;
      let j = i, s = '';
      while (j < b && cs[j][1] === e && j < n === shown) s += esc(cs[j++][0]);
      if (e) s = '<em>' + s + '</em>';
      out += shown ? s : '<span class="yet">' + s + '</span>';
      i = j;
    }
    return out;
  };
  let html = '';
  for (const [a, b, c] of parts) html += '<span class="sn">' + run(a, b) + '</span>' + run(b, c);
  return iconTokens(html);
}

// 목소리가 나지 않는 글자 (문장 부호 · 빈칸)
const MUTE = '.,!?…~-—()\'"‘’“”「」『』';

// 빨리 넘기기에서 한 대사가 머무는 시간 (초)
const SKIP_HOLD = 0.15;

export class UI {
  constructor(game) {
    this.g = game;
    // 세로 화면에서 화면 안에 꼭 들어와야 하는 탐색 사람들 (말을 건 사람 · 말하거나 대본이 움직인 사람)
    this.cast = new Set();
    this.backlog = [];
    this.auto = false;
    this.skip = false;
    this.typing = null;
    this.wait = null;
    this.choice = null;
    this.modalStack = [];
    this.dlg = $('#dialog');
    this.dtext = $('#dtext');
    this.dname = $('#dname');
    this.dnext = $('#dnext');
    this.port = $('#portrait');
    this.pc = this.port.querySelector('canvas').getContext('2d');
    this.pc.imageSmoothingEnabled = false;
    installIcons();
    this.layout();
    window.addEventListener('resize', () => this.layout());
    window.visualViewport && window.visualViewport.addEventListener('resize', () => this.layout());
    // 대화 넘기기: 단추 · 선택지 · 창이 아닌 곳이면 어디를 눌러도 진행
    // (대화창, 초상화, 무대, 대화창 아래와 양옆의 빈 공간까지)
    const NO_ADV = 'button, a, input, select, textarea, #choices, #modal, #note, #screen > .scr, #bcmd, #bparty, #walkpad, #dctl';
    window.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || this.choice || this.modalOpen()) return;
      if (e.target.closest && e.target.closest(NO_ADV)) return;
      if (this.wait || this.typing) {
        e.preventDefault();
        this.advance();
      }
    });
    $('#dctl').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const a = b.dataset.a;
      sfx('click');
      if (a === 'auto') {
        this.auto = !this.auto;
        this.skip = false;
      } else if (a === 'skip') {
        this.auto = false;
        if (!this.skip && this.wait && !this.wait.read && !this.g.meta.settings.skipUnread) {
          // 지금 대사가 처음 보는 것이면 켜지 않고 바로 알려 줌
          this.skip = false;
          this.toast({ type: 'text', text: '처음 보는 대사는 빨리 넘길 수 없음. 설정에서 바꿀 수 있음.' });
        } else {
          this.skip = !this.skip;
          if (this.skip) this.advance();
        }
      } else if (a === 'log') this.openBacklog();
      else if (a === 'menu') this.g.openMenu();
      this.syncCtl();
    });
    // 선택지 창의 '기록' · '☰' (대화창의 단추와 같은 자리)
    $('#cctl').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.a === 'log') {
        sfx('click');
        this.openBacklog();
      } else this.g.openMenu();
    });
    $('#btnMenu').addEventListener('click', () => {
      sfx('click');
      this.g.openMenu();
    });
    // 쪽지는 '눌렀다 뗄 때' 닫음: 누르는 순간 닫으면 손을 떼는 click 이 아래에 새로 뜬 선택지를 누름
    onTap($('#note'), () => this.closeNote && this.closeNote());
  }

  layout() {
    const vw = window.innerWidth, vh = window.innerHeight;
    let sw = Math.min(vw, (vh * 16) / 9), sh = (sw * 9) / 16;
    const portrait = vh - sh > Math.min(260, vh * 0.32) && vw < vh * 1.1;
    let sx, sy;
    // 그림판(무대 그림)의 실제 크기 · 위치: 보통은 보이는 무대와 같음. 세로 화면 전투에선 더 크게 그리고 양옆을 잘라 냄
    let cw, cx = 0, cy = 0, ch, pf = false;
    const scale = this.g.meta.settings.fontSize || 1;
    const fs = portrait ? clamp(vw / 25, 13, 19) : clamp(sw / 44, 12, 22);
    if (portrait) {
      sw = vw;
      sh = (sw * 9) / 16;
      sx = 0;
      cw = sw;
      const cs = getComputedStyle(document.documentElement);
      const sat = parseInt(cs.getPropertyValue('--sat')) || 0, sab = parseInt(cs.getPropertyValue('--sab')) || 0;
      const bv = this.bview;
      if (bv) {
        // 세로 화면 전투: 싸우는 자리(일행 ~ 적)만 화면 폭에 꽉 차게 확대
        // 무대 아래 자리: 일행 체력 칸 · 빛 · 명령 (명령은 단추 네 줄 정도)
        const f = fs * scale, rows = Math.ceil(Math.max(1, bv.n || 3) / 2);
        const below = 8 + rows * (f * 3.05 + 4) + 6 + f * 1.7 + 6 + f * 13.6 + 6;
        const room = vh - sat - sab - below - 4;
        // 꽉 차게보다 조금 덜 확대해서 싸우는 자리 둘레도 조금 보이게
        let Z = clamp((480 / Math.max(1, bv.x1 - bv.x0)) * 0.86, 1, 2);
        // 높이가 모자라면 빈 바닥 · 하늘을 잘라 내고, 그래도 모자라면 덜 확대
        const Y1 = 236, Y0 = bv.huge ? 36 : 64;
        const full = (vw * Z * 9) / 16;
        let y0 = 0, y1 = 270;
        if (full > room) {
          const keep = (room / full) * 270; // 보여 줄 수 있는 줄 수
          y1 = Math.max(Y1, Math.min(270, keep));
          y0 = Math.min(Y0, Math.max(0, y1 - keep));
          if (y1 - y0 > keep) Z = Math.max(1, (room / (y1 - y0)) * 270 * 16 / 9 / vw);
        }
        cw = vw * Z;
        ch = (cw * 9) / 16;
        sh = Math.min(ch, Math.round(((y1 - y0) / 270) * ch));
        cy = -Math.round((y0 / 270) * ch);
        cx = clamp(Math.round(vw / 2 - (((bv.x0 + bv.x1) / 2) / 480) * cw), Math.round(vw - cw), 0);
        // 남는 높이는 위아래로 나눔 (빈 곳이 한쪽에 몰리지 않게)
        sy = Math.round(sat + clamp((vh - sat - sab - sh - below) / 2, 4, vh));
      } else {
        // 이야기 · 탐색: 무대를 20% 크게 그림 (가운데 고정. 사람이 잘리면 frame() 이 덜 확대)
        sh = Math.round((vw * PZ * 9) / 16);
        // 무대를 화면 세로 한가운데에 둠 — 위쪽은 선택지 · 일행 상태, 아래쪽은 대화창 · 명령 자리
        sy = Math.round(sat + (vh - sat - sab - sh) / 2);
        pf = true;
      }
    } else {
      sx = (vw - sw) / 2;
      sy = (vh - sh) / 2;
      cw = sw;
    }
    const R = document.documentElement.style;
    R.setProperty('--sx', sx + 'px');
    R.setProperty('--sy', sy + 'px');
    R.setProperty('--sw', sw + 'px');
    R.setProperty('--sh', sh + 'px');
    R.setProperty('--fs', fs * scale + 'px');
    R.setProperty('--ipx', Math.max(1, Math.round((fs * scale) / 8)) + 'px'); // 도트 아이콘 한 칸 크기
    document.body.classList.toggle('portrait', portrait);
    this.isPortrait = portrait;
    // 선택지가 떠 있는 동안 화면을 돌리면 대화창도 그 방향에 맞게 (세로: 감춤, 가로: 보임)
    if (this.choice && this.choiceDlg) this.dlg.classList.toggle('hidden', portrait);
    document.body.classList.toggle('bzoom', !!(portrait && this.bview));
    this.pf = pf ? { vw, sx, sy, sh } : null;
    this.box = { x: sx, w: sw };
    if (pf) this.frame(0, true);
    else this.setCanvas(sx, sy, cx, cy, cw, ch || sh);
  }
  // 그림판 자리 · 크기 (무대 칸 안에서). 무대 좌표 ↔ 화면 좌표 변환도 그림판 전체 기준
  setCanvas(sx, sy, cx, cy, cw, ch) {
    this.stageRect = { x: sx + cx, y: sy + cy, w: cw, h: ch };
    const key = cx + ',' + cy + ',' + cw + ',' + ch;
    if (key === this._cvKey) return;
    this._cvKey = key;
    // 무대 칸에만 걸어 둠 (문서 전체에 걸면 바뀔 때마다 모든 글상자를 다시 계산함)
    const C = $('#stage').style;
    C.setProperty('--cx', cx + 'px');
    C.setProperty('--cy', cy + 'px');
    C.setProperty('--cw', cw + 'px');
    C.setProperty('--ch', ch + 'px');
  }
  // 탐색 중 작은 지도 (메뉴 단추 바로 왼쪽): 보이는 칸, 출구(초록) · 사람(노랑) · 나(파랑)
  drawMinimap() {
    const c = (this._mmEl ||= $('#minimap')), hud = (this._hudEl ||= $('#hud'));
    const G = this.g, st = G.stage, S = st && st.scene, E = G.explore;
    const on = !!(S && E && E.active && !hud.classList.contains('hidden'));
    if (c.classList.contains('on') !== on) {
      c.classList.toggle('on', on);
      hud.classList.toggle('mm', on);
    }
    if (!on) return (this._mmKey = '');
    const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1);
    if (!w || !h) return;
    const P = st.actors.get('ian'), [v0, v1] = this.viewRange();
    const objs = E.objects().filter((o) => o.kind === 'exit' || o.kind === 'npc' || o.kind === 'ghost');
    const pts = objs.map((o) => (o.kind === 'exit' ? 'e' : 'p') + Math.round(E.ox(o)));
    const key = [w, h, dpr, S.id, Math.round(st.camX + v0), Math.round(st.camX + v1), P ? Math.round(P.x) : -1, pts.join(',')].join('|');
    if (key === this._mmKey) return;
    this._mmKey = key;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    // 길: 장소 전체 폭을 지도 폭에 맞춤 (세로 가운데)
    const pad = 7, ty = Math.round(h / 2) - 1, L = pad, R = w - pad, sw = Math.max(1, S.width);
    const mx = (x) => Math.round(L + (clamp(x, 0, sw) / sw) * (R - L));
    g.fillStyle = '#3a3448';
    g.fillRect(L, ty, R - L, 2);
    // 지금 화면에 보이는 칸
    const a = mx(st.camX + v0), b = mx(st.camX + v1), bh = Math.min(18, h - 8);
    g.fillStyle = 'rgba(240, 184, 96, 0.1)';
    g.fillRect(a, ty + 1 - bh / 2, b - a, bh);
    g.strokeStyle = 'rgba(240, 184, 96, 0.55)';
    g.lineWidth = 1;
    g.strokeRect(a + 0.5, ty + 1.5 - bh / 2, b - a - 1, bh - 1);
    const dot = (x, y, s, col) => {
      g.fillStyle = '#000';
      g.fillRect(x - s / 2 - 1, y - s / 2 - 1, s + 2, s + 2);
      g.fillStyle = col;
      g.fillRect(x - s / 2, y - s / 2, s, s);
    };
    // 출구는 세로 막대 (초록), 사람은 점 (노랑), 나는 조금 큰 점 (파랑, 맨 위에)
    for (const o of objs) {
      const x = mx(E.ox(o));
      if (o.kind === 'exit') {
        g.fillStyle = '#000';
        g.fillRect(x - 3, ty - 6, 6, 14);
        g.fillStyle = '#5fd38a';
        g.fillRect(x - 2, ty - 5, 4, 12);
      }
    }
    for (const o of objs) if (o.kind !== 'exit') dot(mx(E.ox(o)), ty + 1, 4, '#f2cf4a');
    if (P) dot(mx(P.x), ty + 1, 6, '#4aa8ff');
  }
  // 지금 화면에 보이는 무대 가로 범위 (무대 좌표 0~480). 세로 화면에선 크게 그린 무대의 양옆이 잘림
  viewRange() {
    const B = this.box, r = this.stageRect;
    if (!B || !r || !r.w) return [0, 480];
    return [clamp(((B.x - r.x) / r.w) * 480, 0, 480), clamp(((B.x + B.w - r.x) / r.w) * 480, 0, 480)];
  }
  // 세로 화면 이야기 · 탐색: 무대를 PZ 배 크게 그림. 확대가 부드럽게 오가며 떨리지 않게
  //  - 한 장면(같은 장소 · 카메라, 같은 이야기) 안에서는 덜 확대하기만 하고 되돌리지 않음. 바뀔 때는 한 번에 (끊어 찍기)
  //  - 혼자 걸어 다닐 때는 늘 PZ 배. 장소 끝에서 이안이 잘리지 않게 보이는 칸만 옆으로 미끄러짐
  frame(dt, snap = false) {
    const P = this.pf;
    if (!P) return;
    const G = this.g, st = G.stage;
    const h0 = 240 / PZ;
    if (this.fc == null) this.fc = 240;
    let reset = snap || this.fz == null;
    if (st) {
      if (st.scene !== this._fScene) {
        reset = true;
        this.fc = 240;
      } else if (Math.abs(st.camX - (this._fCam ?? st.camX)) > 30) reset = true;
      this._fScene = st.scene;
      this._fCam = st.camX;
    }
    if (!this.modalOpen()) {
      const idle = !!(st && st.scene && G.explore && G.explore.active && !G.busy());
      // 혼자 걷기 ↔ 이야기: 잠깐 그대로 이어질 때만 바뀐 것으로 (대본이 이어지는 짧은 틈에 흔들리지 않게)
      if (this._fIdle == null) this._fIdle = idle;
      if (idle !== this._fIdle) {
        this._fIdleT = (this._fIdleT || 0) + dt;
        if (reset || this._fIdleT >= 0.15) {
          this._fIdle = idle;
          reset = true;
        }
      } else this._fIdleT = 0;
      if (this._fIdle) {
        this.cast.clear();
        this.fz = PZ;
        const c = this.idleCenter(h0);
        if (reset || c == null) this.fc = c ?? this.fc;
        else {
          this.fc += (c - this.fc) * (1 - Math.exp(-dt * 4));
          if (Math.abs(c - this.fc) < 0.3) this.fc = c;
        }
      } else {
        // 카메라가 따라가는 사람이 걷는 동안엔 갈 곳을 모르니 그대로 두고, 멈추면 잼 (카메라가 갈 자리 기준)
        const fa = st && !st.camTween && st.camFollow && st.actors.get(st.camFollow);
        const moving = !!(fa && fa.walking);
        if (reset) {
          this.fz = PZ;
          this._fNeedT = 0;
        }
        // 잠깐 섰다가 바로 걷는 사람, 장면이 바뀌며 잠깐 놓인 자리 때문에 덜 확대하지 않게:
        // 잘리는 상태가 0.2초 이어질 때만 (장면 첫머리는 보통 어두운 화면이 밝아지는 동안이라 보이지 않음)
        const z = moving ? this.fz : this.storyZoom();
        if (z < this.fz - 0.0005) {
          this._fNeedT = (this._fNeedT || 0) + dt;
          if (this._fNeedT >= 0.2) this.fz = z;
        } else this._fNeedT = 0;
      }
    }
    const z = this.fz, h = 240 / z;
    this.fc = clamp(this.fc, Math.min(h, 240), Math.max(480 - h, 240));
    const cw = Math.round(P.vw * z), ch = Math.round((cw * 9) / 16);
    const cx = clamp(Math.round(P.vw / 2 - (this.fc / 480) * cw), P.vw - cw, 0);
    this.setCanvas(P.sx, P.sy, cx, Math.round((P.sh - ch) / 2), cw, ch);
    // 확대가 바뀌면 글자 층 해상도도 새 크기에 맞춤
    if (st && this._hiZ !== z) {
      this._hiZ = z;
      st.hiStale = true;
    }
  }
  // 혼자 걸을 때 보이는 칸의 가운데: 보통은 무대 가운데, 이안이 끝에 가까우면 이안이 다 보이게
  idleCenter(h) {
    const st = this.g.stage, a = st && st.actors.get('ian');
    if (!a || !a.visible) return null;
    const [x0, x1] = st.extent(a), m = 30;
    return clamp(clamp(240, x1 + m - h, x0 - m + h), h, 480 - h);
  }
  // 이야기 중 확대 배율: 지금 보이는 칸 가운데(fc)를 기준으로 서 있는 사람이 끝에 잘리지 않을 만큼 (1 ~ PZ)
  //  - 걸어 들어오거나 나가는 사람은 재지 않음 (멈추면 잼)
  //  - 탐색 화면에 그냥 서 있는 마을 사람은 반쯤 걸리지만 않게 (아예 들어오거나 빠지거나)
  //  - 카메라가 옮겨 가는 중이면 도착할 자리 기준
  storyZoom() {
    const G = this.g, st = G.stage;
    if (!st || !st.scene) return PZ;
    const camX = st.camDest(), fc = this.fc;
    let need = 0;
    const opt = [];
    for (const a of st.actors.values()) {
      if (!a.visible || a.alpha <= 0.02 || a.walking) continue;
      const [x0, x1] = st.extent(a, a.x, a.face, camX);
      if (x1 <= 0 || x0 >= 480) continue;
      if (G.explore && a.id.startsWith('o:') && !this.cast.has(a.id)) opt.push([x0, x1]);
      else need = Math.max(need, fc - Math.max(0, x0 - 4), Math.min(480, x1 + 4) - fc);
    }
    let z = need > 0 ? clamp(240 / need, 1, PZ) : PZ;
    // 구경꾼이 화면 끝에 반쯤 걸리면 그 사람이 다 들어올 때까지 조금 더 덜 확대
    for (let k = 0; k < 60 && z > 1; k++) {
      const h = 240 / z, c = clamp(fc, h, 480 - h), e0 = c - h, e1 = c + h;
      const hit = opt.find(([a0, a1]) => (e0 > a0 - 1 && e0 < a1 + 1) || (e1 > a0 - 1 && e1 < a1 + 1));
      if (!hit) break;
      z = clamp(240 / Math.max(fc - (hit[0] - 2), hit[1] + 2 - fc), 1, z - 0.001);
    }
    return z;
  }

  // 세로 화면 전투에서 확대해 보여 줄 무대 범위 (무대 좌표 x0~x1, 일행 수 n). null 이면 원래대로
  setBattleView(v) {
    this.bview = v;
    this.layout();
  }
  // 무대 좌표(480×270) → 화면 좌표
  toScreen(x, y) {
    const r = this.stageRect;
    return [r.x + (x / 480) * r.w, r.y + (y / 270) * r.h];
  }
  toStage(cx, cy) {
    const r = this.stageRect;
    return [((cx - r.x) / r.w) * 480, ((cy - r.y) / r.h) * 270];
  }

  modalOpen() {
    return !$('#modal').classList.contains('hidden') || !$('#note').classList.contains('hidden');
  }
  syncCtl() {
    const c = $('#dctl');
    c.querySelector('[data-a=auto]').classList.toggle('on', this.auto);
    c.querySelector('[data-a=skip]').classList.toggle('on', this.skip);
  }

  // ───── 대화 ─────
  speakerInfo(n) {
    if (n.t === 'nar') return { name: '', look: null, expr: 'neutral', think: false };
    let look = n.look || SPEAKERS[n.who] || null;
    if (look && this.g.state.look[look]) look = this.g.state.look[look];
    const think = n.expr === '생각';
    return { name: n.who, look: look && LOOKS[look] ? look : null, expr: EXPR[n.expr] || 'neutral', think };
  }
  formatText(t) {
    return iconTokens(esc(t).replace(/\*([^*]+)\*/g, '<em>$1</em>'));
  }
  hideDialog() {
    this.dlg.classList.add('hidden');
  }
  say(n) {
    const S = this.g.meta.settings;
    const info = this.speakerInfo(n);
    this.dlg.classList.remove('hidden');
    this.dname.textContent = info.name;
    if (info.look) for (const a of this.g.stage.actors.values()) if (a.look === info.look && a.id.startsWith('o:')) this.cast.add(a.id);
    if (info.look) {
      this.port.classList.remove('none');
      this.port.classList.toggle('think', info.think);
      this.port.style.setProperty('--pt', LOOKS[info.look].theme + '55');
      this.pc.clearRect(0, 0, 64, 64);
      this.pc.drawImage(portrait(info.look, info.expr), 0, 0);
    } else this.port.classList.add('none');
    this.dtext.className = n.t === 'nar' ? 'nar' : info.think ? 'think' : '';
    let text = n.text;
    if (info.think) text = '(' + text + ')';
    this.backlog.push({ who: info.name, text });
    if (this.backlog.length > 300) this.backlog.shift();
    const read = this.g.meta.read.has(n.id);
    this.g.meta.markRead(n.id);
    const plain = text.replace(/\*/g, '');
    // 목소리: 외형의 목소리 → 외형 없는 이름(아이 등) → 이름만 있는 사람은 기본 목소리 (해설은 소리 없음)
    const voice = n.t === 'nar' ? null : info.look || BY_NAME[info.name] || (info.name ? '_default' : null);
    this.typing = { full: text, plain, n: 0, shown: -1, speed: SPEEDS[S.textSpeed], pauseT: 0, voice, gap: voice ? voiceOf(voice).gap : 0, vT: 9, think: info.think };
    this.dnext.classList.remove('on');
    this.renderTyping();
    const canSkip = this.skip && (read || S.skipUnread);
    if (this.skip && !canSkip) {
      this.skip = false;
      this.syncCtl();
      // 처음 보는 대사에서는 빨리 넘기기가 멈춤 — 왜 꺼졌는지 알려 줌
      this.toast({ type: 'text', text: '처음 보는 대사라서 빨리 넘기기를 멈춤. 설정에서 바꿀 수 있음.' });
    }
    return new Promise((res) => {
      this.wait = { res, t: 0, read };
      if (canSkip || this.typing.speed > 1000) this.finishTyping();
    });
  }
  finishTyping() {
    if (!this.typing) return;
    this.dtext.innerHTML = dialogHTML(this.typing.full);
    this.typing = null;
    this.dnext.classList.add('on');
  }
  advance() {
    if (this.typing) {
      this.finishTyping();
      return;
    }
    if (this.wait) {
      const w = this.wait;
      this.wait = null;
      this.dnext.classList.remove('on');
      if (!this.skip) sfx('tick');
      w.res();
    }
  }
  renderTyping() {
    const T = this.typing;
    // n글자까지 보이게 (나머지는 자리만 차지) — 같은 글자 수면 다시 그리지 않음
    const n = Math.floor(T.n);
    if (n === T.shown) return;
    T.shown = n;
    this.dtext.innerHTML = dialogHTML(T.full, n);
  }

  // 불러오기 · 타이틀로 갈 때: 기다리던 대사 · 선택 · 쪽지 · 제목 카드를 모두 끝냄
  abortPending() {
    this.typing = null;
    this.dnext.classList.remove('on');
    this.hideDialog();
    if (this.wait) {
      const w = this.wait;
      this.wait = null;
      w.res();
    }
    if (this.choice) {
      const C = this.choice;
      this.choice = null;
      $('#choices').classList.add('hidden');
      C.res(null);
    }
    if (this.noteRes) {
      const r = this.noteRes;
      this.noteRes = null;
      this.closeNote = null;
      $('#note').classList.add('hidden');
      r();
    }
    $('#card').classList.add('hidden');
    this.cardTok = (this.cardTok || 0) + 1;
  }

  update(dt) {
    this.frame(dt);
    this.drawMinimap();
    // 메뉴 · 쪽지가 열려 있는 동안에는 자동 진행과 선택 시간 제한을 멈춤
    const paused = this.modalOpen();
    const T = this.typing;
    const S = this.g.meta.settings;
    // 빨리 넘기기: 대사 도중에 켜도 이미 본 대사면 바로 넘어감 (처음 보는 대사는 설정을 따름)
    const skipping = this.skip && this.wait && (this.wait.read || S.skipUnread);
    if (T && !paused && (skipping || this.g.input.ctrl)) this.finishTyping();
    else if (T && paused) {
      // 메뉴 · 기록이 열려 있는 동안에는 글자도 멈춤
    } else if (T) {
      T.vT += dt;
      if (T.pauseT > 0) T.pauseT -= dt;
      else {
        const before = Math.floor(T.n);
        T.n += T.speed * dt;
        const now = Math.floor(T.n);
        if (now !== before) {
          // 이번에 찍힌 글자들 가운데 마침표 · 쉼표가 있으면 그 자리에서 멈춤
          let ch = T.plain[now - 1];
          for (let i = before; i < now && i < T.plain.length; i++) {
            const c = T.plain[i];
            if ('.!?…'.includes(c) || c === ',') {
              T.n = i + 1;
              ch = c;
              break;
            }
          }
          if ('.!?…'.includes(ch)) T.pauseT = 0.16;
          else if (ch === ',') T.pauseT = 0.07;
          // 목소리: 새로 찍힌 글자가 있고, 지난 소리에서 그 인물의 간격만큼 지났으면 한 번 (글자 속도와 상관없이 고른 박자)
          if (T.voice && T.vT >= T.gap - 1e-6) {
            for (let i = before; i < Math.floor(T.n) && i < T.plain.length; i++) {
              const c = T.plain[i];
              if (c.trim() && !MUTE.includes(c)) {
                voiceBlip(T.voice, { think: T.think });
                T.vT = 0;
                break;
              }
            }
          }
        }
        if (T.n >= T.plain.length) this.finishTyping();
        else this.renderTyping();
      }
    } else if (this.wait && !paused) {
      this.wait.t += dt;
      // 빨리 넘기기: 대사마다 잠깐은 보이게 (너무 빨라 읽을 수 없지 않게)
      if (skipping && this.wait.t > SKIP_HOLD) this.advance();
      else if (this.auto && this.wait.t > S.autoDelay + (this.backlog.at(-1)?.text.length || 0) * 0.035) this.advance();
      else if (this.g.input.ctrl && this.wait.t > 0.05) this.advance();
    }
    if (this.choice && this.choice.timed && !paused) {
      const C = this.choice;
      C.left -= dt;
      $('#ctimer i').style.width = clamp((C.left / C.timed) * 100, 0, 100) + '%';
      if (C.left <= 0) {
        const def = C.opts.find((o) => o.def && o.ok) || [...C.opts].reverse().find((o) => o.ok);
        this.pickChoice(def.k);
      }
    }
  }

  // ───── 선택지 ─────
  choose(n, opts) {
    this.skip = false;
    this.syncCtl();
    const list = $('#clist');
    list.innerHTML = '';
    $('#cprompt').textContent = n.prompt || '';
    const box = $('#choices');
    // 세로 화면: 선택지 창이 대화창 자리를 대신함 (다음 대사가 나오면 대화창이 다시 뜸)
    // 가로 화면: 대화창은 그대로 두고 그 위에 선택지를 띄움
    this.choiceDlg = !this.dlg.classList.contains('hidden');
    if (this.isPortrait) this.hideDialog();
    box.classList.remove('hidden');
    $('#ctimer').classList.toggle('on', !!n.timed);
    const stats = this.g.meta.choiceStats;
    let num = 0;
    opts.forEach((o) => {
      const b = h('button', { class: 'opt' + (o.ok ? '' : ' locked') + (stats[o.at] ? ' seen' : '') });
      if (o.ok) {
        num++;
        b.innerHTML = `<span class="n">${num}</span>${this.formatText(o.text)}`;
        b.dataset.k = o.k;
        onTap(b, () => this.pickChoice(o.k));
      } else {
        b.innerHTML = `<span class="n">${iconHTML('lock', '잠김')}</span>${this.formatText(o.text)}<span class="lk">${esc(o.lock)}</span>`;
        onTap(b, () => sfx('deny'));
      }
      list.append(b);
    });
    // 세로 화면: 무대 아래에 다 들어가지 않으면 화면 아래 끝에 붙여 위로 펼침 (.over)
    // (나타나는 움직임의 transform 은 빼고 재려고 offsetHeight 로 계산)
    box.classList.remove('over');
    list.scrollTop = 0;
    const bs = getComputedStyle(box), ls = getComputedStyle(list);
    const optH = [...list.children].reduce((a, c) => a + c.offsetHeight, 0) + (parseFloat(ls.rowGap) || 0) * Math.max(0, list.children.length - 1);
    const fixed = [$('#cprompt'), $('#ctimer')].filter((c) => c.offsetHeight > 0);
    const need = fixed.reduce((a, c) => a + c.offsetHeight, 0) + optH + parseFloat(ls.paddingTop) + parseFloat(ls.paddingBottom) + (parseFloat(bs.rowGap) || 0) * fixed.length + parseFloat(bs.paddingTop) + parseFloat(bs.paddingBottom) + parseFloat(bs.borderTopWidth) + parseFloat(bs.borderBottomWidth);
    if (need > parseFloat(bs.maxHeight) + 1) box.classList.add('over');
    sfx('choice');
    return new Promise((res) => {
      this.choice = { res, opts, timed: n.timed, left: n.timed || 0, sel: -1 };
    });
  }
  pickChoice(k) {
    if (!this.choice) return;
    const C = this.choice;
    this.choice = null;
    $('#choices').classList.add('hidden');
    sfx('confirm');
    const o = C.opts.find((x) => x.k === k);
    if (o) {
      this.g.meta.choiceStats[o.at] = 1;
      this.backlog.push({ who: '▶', text: o.text });
    }
    C.res(k);
  }
  choiceKey(e) {
    const C = this.choice;
    const btns = [...document.querySelectorAll('#clist .opt:not(.locked)')];
    if (/^[1-9]$/.test(e.key)) {
      const b = btns[+e.key - 1];
      if (b) this.pickChoice(+b.dataset.k);
      return true;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 's' || e.key === 'w') {
      C.sel = (C.sel + (e.key === 'ArrowDown' || e.key === 's' ? 1 : -1) + btns.length) % btns.length;
      btns.forEach((b, i) => b.classList.toggle('sel', i === C.sel));
      sfx('move');
      return true;
    }
    if ((e.key === 'Enter' || e.key === ' ') && C.sel >= 0) {
      this.pickChoice(+btns[C.sel].dataset.k);
      return true;
    }
    return false;
  }

  // ───── 알림 ─────
  toast(t) {
    const box = $('#toasts');
    let el;
    if (t.type === 'trust') {
      const name = TRUST[t.id];
      const [c, g] = makeCanvas(64, 64);
      g.drawImage(portrait(this.g.state.look[t.id] || t.id, t.n > 0 ? 'soft' : 'sad'), 0, 0);
      el = h('div', { class: 'toast ' + (t.n > 0 ? 'up' : 'down') }, c, h('span', { html: `${esc(josa(name, '은', '는'))} 이 일을 기억할 것이다 <span class="ar">${t.n > 0 ? '▲' : '▼'}</span>` }));
      sfx(t.n > 0 ? 'trustUp' : 'trustDown');
    } else if (t.type === 'item') {
      const it = ITEMS[t.id];
      el = h('div', { class: 'toast' }, h('span', { text: `${it ? it.name : t.id} ${t.n > 0 ? '+' + t.n : t.n}` }));
      sfx('item');
    } else if (t.type === 'name') {
      const nm = NAMES[t.id];
      el = h('div', { class: 'toast name' }, h('span', { html: `이름을 기억했다 — <b>${esc(nm ? nm.name : t.id)}</b>` }));
      sfx('name');
    } else if (t.type === 'skill') {
      const sk = this.g.skillName(t.skill);
      el = h('div', { class: 'toast' }, h('span', { text: `${PARTY_INFO[t.id]?.name || t.id} — 새 기술 「${sk}」` }));
      sfx('item');
    } else if (t.type === 'saved') {
      // 자동 저장: 소리 없이 짧게, 여러 번 저장돼도 하나만
      const old = box.querySelector('.toast.saved');
      if (old && performance.now() - old._t < 1500) return;
      old && old.remove();
      el = h('div', { class: 'toast saved' }, h('span', { text: '자동 저장됨' }));
      el._t = performance.now();
      box.append(el);
      setTimeout(() => el.remove(), 2600);
      return;
    } else {
      // 같은 글이 이미 떠 있으면 그것을 지우고 새로 (단추를 여러 번 눌러도 쌓이지 않게)
      for (const o of box.querySelectorAll('.toast.text')) if (o.textContent === t.text) o.remove();
      el = h('div', { class: 'toast text' }, h('span', { text: t.text }));
      sfx('item');
    }
    box.append(el);
    setTimeout(() => el.remove(), 4000);
  }
  // 자동 저장 알림을 바로 지움 (장이 넘어갈 때)
  clearSavedToast() {
    for (const o of $('#toasts').querySelectorAll('.toast.saved')) o.remove();
  }

  // ───── 장 제목 · 쪽지 ─────
  card(title, sub = '', dur = 3.2) {
    const c = $('#card');
    c.querySelector('.ct').textContent = title;
    c.querySelector('.cs').textContent = sub;
    c.classList.remove('hidden');
    // 애니메이션 재시작
    for (const el of c.children) {
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
    }
    sfx('card');
    const tok = (this.cardTok = (this.cardTok || 0) + 1);
    return new Promise((res) =>
      setTimeout(() => {
        // 그사이 다른 카드가 떴다면 그 카드는 건드리지 않음
        if (tok === this.cardTok) c.classList.add('hidden');
        res();
      }, dur * 1000)
    );
  }
  note(title, text) {
    const n = $('#note');
    n.querySelector('.nt').textContent = title;
    n.querySelector('.nb').innerHTML = this.formatText(text);
    n.classList.remove('hidden');
    sfx('page');
    return new Promise((res) => {
      const opened = performance.now();
      this.noteRes = res;
      this.closeNote = () => {
        if (performance.now() - opened < 400) return;
        n.classList.add('hidden');
        this.closeNote = null;
        this.noteRes = null;
        sfx('page');
        res();
      };
    });
  }
  setPlace(text) {
    $('#place').textContent = text || '';
  }
  setCounter(text) {
    const c = $('#counter');
    c.classList.toggle('hidden', !text);
    c.textContent = text || '';
  }
  hud(on) {
    $('#hud').classList.toggle('hidden', !on);
  }
  fade(on, ms = 600) {
    const f = $('#fade');
    f.style.transitionDuration = ms + 'ms';
    f.classList.toggle('on', on);
    return new Promise((r) => setTimeout(r, ms + 30));
  }

  // ───── 모달 ─────
  openModal(title, body, opt = {}) {
    const m = $('#modal');
    m.innerHTML = '';
    const close = h('button', { class: 'x', html: opt.noClose ? '' : '닫기 ' + iconHTML('close') });
    const win = h('div', { class: 'win' }, h('h2', {}, h('span', { text: title }), close), opt.tabs || '', h('div', { class: 'body' }, body));
    m.append(win);
    m.classList.remove('hidden');
    this.modalKey = null;
    const done = () => {
      m.classList.add('hidden');
      m.innerHTML = '';
      this.onModalClose = null;
      this.modalKey = null;
      opt.onClose && opt.onClose();
    };
    if (!opt.noClose) close.addEventListener('click', () => {
      sfx('cancel');
      done();
    });
    this.onModalClose = opt.noClose ? null : done;
    return { win, done, body: win.querySelector('.body') };
  }
  closeModal() {
    if (this.onModalClose) {
      sfx('cancel');
      this.onModalClose();
      return true;
    }
    return false;
  }
  confirm(text, yes = '예', no = '아니오') {
    // 창을 닫으면 onClose가 불리므로, 누른 단추의 답을 먼저 정해 두어야 '예'가 '아니오'로 바뀌지 않음
    return new Promise((res) => {
      let answered = false;
      const answer = (v) => {
        if (answered) return;
        answered = true;
        res(v);
      };
      const body = h('div', {}, h('p', { style: { lineHeight: '1.6' }, text }), h('button', { class: 'btn', text: yes, onclick: () => (answer(true), M.done()) }), h('button', { class: 'btn', text: no, onclick: () => (answer(false), M.done()) }));
      const M = this.openModal('확인', body, { onClose: () => answer(false) });
    });
  }

  openBacklog() {
    const body = h('div', {});
    for (const l of this.backlog.slice(-150)) body.append(h('div', { class: 'logline', html: (l.who ? `<span class="who">${esc(l.who)}</span> ` : '') + this.formatText(l.text) }));
    const M = this.openModal('대사 기록', body);
    setTimeout(() => (M.body.scrollTop = M.body.scrollHeight), 0);
  }

  // ───── 여정의 기록 ─────
  openJournal(tab = 'rel') {
    const S = this.g.state;
    const tabs = h('div', { class: 'tabs' });
    const body = h('div', {});
    const TABS = [['rel', '동료'], ['tree', '기술'], ['names', '이름의 책'], ['log', '선택의 기록'], ['items', '소지품']];
    const show = (k) => {
      tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
      body.innerHTML = '';
      if (k === 'rel') {
        for (const id of ['mira', 'bran', 'serin']) {
          const st = this.g.relStatus(id);
          if (!st) continue;
          const [c, g] = makeCanvas(64, 64);
          g.drawImage(portrait(S.look[id] || id, st.expr || 'neutral'), 0, 0);
          const v = S.get(id);
          body.append(h('div', { class: 'rel' }, c, h('div', { class: 'info' }, h('div', { class: 'nm', text: TRUST[id] + (st.tag ? ' · ' + st.tag : '') }), h('div', { class: 'st', text: st.text }), h('div', { class: 'bar' }, h('i', { style: { width: v * 10 + '%' } })))));
        }
        const extra = this.g.extraStatus();
        for (const e of extra) body.append(h('div', { class: 'logline', html: `<span class="who">${esc(e.name)}</span> ${esc(e.text)}` }));
      } else if (k === 'tree') {
        body.append(treeView(this.g));
      } else if (k === 'names') {
        body.append(h('div', { class: 'logline', text: `회색 속에서 부른 이름: ${S.names.length}개 · 잠재운 재그림자: ${S.rested}` }));
        for (const id of S.names) {
          const nm = NAMES[id];
          body.append(h('div', { class: 'namecard' }, h('span', { class: 'nm', text: nm.name }), h('span', { class: 'wh', text: nm.where }), h('div', { class: 'tx', text: nm.text })));
        }
        if (!S.names.length) body.append(h('div', { class: 'logline', text: '아직 기억한 이름이 없다. 재그림자에게도 이름이 있었다.' }));
      } else if (k === 'log') {
        const CH = ['서장', '1장', '2장', '3장', '4장', '5장', '끝'];
        for (const l of S.log) body.append(h('div', { class: 'logline', html: `<span class="ch">${CH[l.ch] || ''}</span>${this.formatText(l.text)}` }));
        if (!S.log.length) body.append(h('div', { class: 'logline', text: '아직 기록된 선택이 없다.' }));
      } else {
        const keys = Object.keys(S.items).filter((k) => S.items[k] > 0);
        for (const id of keys) {
          const it = ITEMS[id];
          if (!it) continue;
          body.append(h('div', { class: 'namecard' }, h('span', { class: 'nm', style: { color: 'var(--amber)' }, text: it.name + (it.key ? '' : ` ×${S.items[id]}`) }), h('div', { class: 'tx', text: it.desc })));
        }
      }
    };
    for (const [k, t] of TABS) tabs.append(h('button', { 'data-k': k, text: t, onclick: () => (sfx('move'), show(k)) }));
    this.openModal('여정의 기록', body, { tabs });
    show(tab);
  }

  // ───── 저장 · 불러오기 ─────
  openSaves(mode, onDone) {
    const M = this.g.meta;
    const body = h('div', { class: 'slots' });
    const slots = mode === 'save' ? SAVE_SLOTS : ['auto', ...SAVE_SLOTS];
    const CH = ['서장', '1장', '2장', '3장', '4장', '5장', '종장'];
    // 이 목록에서 가장 최근에 저장한 칸을 강조
    let latest = null;
    for (const s of slots) if (M.saves[s] && (!latest || (M.saves[s].time || 0) > (M.saves[latest].time || 0))) latest = s;
    for (const s of slots) {
      const d = M.saves[s];
      const label = s === 'auto' ? '자동 저장' : '기록 ' + s.slice(1);
      // 첫 줄: 장 · 곳 · 플레이 시간, 둘째 줄: 저장한 때
      const info = d ? `${CH[d.chapter] || ''} · ${d.place || ''} · ${fmtTime(d.playtime || 0)}` : '비어 있음';
      const when = d ? new Date(d.time).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      const isNew = s === latest;
      const b = h('button', { class: 'btn' + (isNew ? ' latest' : ''), disabled: mode === 'load' && !d }, label, isNew && h('span', { class: 'badge', text: '최근' }), h('small', { text: info }), when && h('small', { class: 'when', text: when }));
      b.addEventListener('click', async () => {
        if (mode === 'save') {
          if (d && !(await this.confirm('이 기록을 덮어쓸까요?'))) return this.openSaves(mode, onDone);
          this.g.saveTo(s);
          sfx('confirm');
          this.toast({ type: 'text', text: '저장했습니다' });
          this.closeModal();
        } else {
          sfx('confirm');
          this.closeModal();
          this.g.loadFrom(s);
        }
        onDone && onDone();
      });
      body.append(b);
    }
    this.openModal(mode === 'save' ? '저장하기' : '불러오기', body);
  }

  // ───── 설정 ─────
  openSettings() {
    const S = this.g.meta.settings;
    const body = h('div', {});
    const seg = (label, key, opts, after) => {
      const s = h('div', { class: 'seg' });
      const render = () => s.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', opts[i][0] === S[key]));
      for (const [v, t] of opts)
        s.append(h('button', { text: t, onclick: () => {
          S[key] = v;
          render();
          sfx('move');
          this.g.applySettings();
          after && after();
          this.g.meta.save();
        } }));
      render();
      body.append(h('div', { class: 'row' }, h('span', { text: label }), s));
    };
    seg('글자 속도', 'textSpeed', [[0, '느림'], [1, '보통'], [2, '빠름'], [3, '즉시']]);
    seg('자동 진행 대기', 'autoDelay', [[2.6, '길게'], [1.6, '보통'], [0.9, '짧게']]);
    // 음량: 끌어서 1%씩 (마우스 휠 · 방향키도 1%), 양옆 단추로 10%씩
    const volume = (label, key) => {
      const input = h('input', { type: 'range', min: 0, max: 100, step: 1, class: 'vol', 'aria-label': label });
      const out = h('span', { class: 'vv' });
      const set = (v, done) => {
        v = clamp(Math.round(v), 0, 100);
        S[key] = v / 100;
        input.value = v;
        input.style.setProperty('--p', v + '%');
        out.textContent = v ? v + '%' : '끔';
        setVolumes(S.music, S.sfx, S.voice);
        if (done) {
          this.g.meta.save();
          // 효과음 · 목소리는 바뀐 크기로 한 번 들려줌
          if (key === 'sfx') sfx('confirm');
          if (key === 'voice') for (let i = 0; i < 4; i++) voiceBlip('ian', {}, 0.03 + i * 0.075);
        }
      };
      input.addEventListener('input', () => set(+input.value, false));
      input.addEventListener('change', () => set(+input.value, true));
      input.addEventListener('wheel', (e) => {
        e.preventDefault();
        set(+input.value + (e.deltaY < 0 ? 1 : -1), true);
      }, { passive: false });
      const step = (d) => h('button', { class: 'vstep', text: (d > 0 ? '+' : '−') + Math.abs(d), 'aria-label': `${label} ${d > 0 ? '+' : '-'}${Math.abs(d)}%`, onclick: () => set(+input.value + d, true) });
      set((S[key] ?? 0) * 100, false);
      body.append(h('div', { class: 'row vrow' }, h('span', { text: label }), h('div', { class: 'vctl' }, step(-10), input, step(10), out)));
    };
    volume('배경음', 'music');
    volume('효과음', 'sfx');
    volume('목소리', 'voice');
    seg('글꼴', 'font', [['pixel', '픽셀'], ['plain', '일반']]);
    seg('글자 크기', 'fontSize', [[0.9, '작게'], [1, '보통'], [1.15, '크게']], () => this.layout());
    seg('화면 흔들림', 'shake', [[true, '켬'], [false, '끔']]);
    seg('전투 난이도', 'diff', [['story', '이야기'], ['normal', '보통'], ['hard', '어려움']]);
    seg('빨리 넘기기', 'skipUnread', [[false, '읽은 대사만'], [true, '모든 대사']]);
    this.openModal('설정', body);
  }

  // ───── 화면(타이틀 · 엔딩) ─────
  screen(el) {
    const s = $('#screen');
    s.innerHTML = '';
    if (el) s.append(el);
  }
}
