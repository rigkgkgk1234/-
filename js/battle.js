// 전투 화면: 무대 연출 + 명령 UI. 규칙은 battle_core.js가 맡습니다.
import { Battle } from './battle_core.js';
import { ENCOUNTERS, SKILLS, HEROES, XP_GAIN, MAX_LV } from './data/battle.js';
import { rewardScreen, pickFlow } from './levelup.js';
import { GROUND } from './bg.js';
import { monster, portrait, sprite, spriteTop } from './art.js';
import { $, h, esc, makeCanvas, sleep, clamp, lerp, onTap } from './util.js';
import { sfx, playMusic, currentMusic } from './audio.js';
import { ITEMS } from './state.js';
import { josa } from './ui.js';
import { SPEAKERS } from './data/looks.js';
import { iconHTML } from './icons.js';

// 화면 x, 높이 보정 (앞줄 → 뒷줄)
const PSLOTS = [[206, 3], [180, -5], [154, 4], [128, -4], [102, 2]];
const ESLOTS = [[294, 3], [332, -6], [370, 4], [408, -5], [446, 2]];
const HUGE_X = 384;

const TUT = {
  basic: ['전투의 기본', '위쪽 줄은 *행동 순서*입니다. 빠른 쪽이 더 자주 움직입니다.\n\n적의 머리 위 표시는 *다음에 할 행동*과 노리는 대상입니다. 빨갛게 깜박이는 칼 표시는 강한 공격이니 대비해야 합니다.\n\n기본 공격은 일행이 함께 쓰는 *빛*을 1 모읍니다. 강한 기술은 빛을 씁니다.\n\n재그림자에게 맞으면 이름 옆의 *재* 칸(○)이 채워집니다. 칸이 모두 차면 *잠식*되어 큰 피해를 입고 한 차례 쉬게 됩니다.\n\n*방어*는 받는 피해를 절반으로 줄이고 빛을 1 모읍니다.'],
  mira: ['함께 싸우기', '미라의 *등불 휘두르기*가 재그림자처럼 재로 된 적에 닿으면, 잠시 뒤 재가 흩뿌려지며 피해가 더 들어갑니다.\n\n*따스한 빛*은 체력을 돌려주고 쌓인 재를 털어냅니다.\n\n이안의 *수호*로 적이 노리는 동료를 대신 막을 수 있습니다.\n\n빛 막대 곁의 *자동* 단추를 누르면 일행이 알아서 싸웁니다. 전투가 어려우면 설정에서 *이야기 난이도*로 바꿀 수 있습니다.'],
};

// 차례 · 대상 화살표 (도트, 진한 테두리 · 왼쪽 윗부분은 밝게) — 11×10, 끝이 (5, 8)
function arrowSprite(fill, light, dark) {
  const rows = [3, 3, 3, 9, 7, 5, 3, 1]; // 꼬리 → 끝
  const [c, g] = makeCanvas(11, 10);
  const on = (x, y) => y >= 1 && y <= rows.length && Math.abs(x - 5) <= (rows[y - 1] - 1) / 2;
  for (let y = 0; y < 10; y++)
    for (let x = 0; x < 11; x++) {
      if (on(x, y)) g.fillStyle = (x < 5 && y <= 5) || (x === 5 && y <= 3) ? light : fill;
      else if ([[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]].some(([dx, dy]) => on(x + dx, y + dy))) g.fillStyle = dark;
      else continue;
      g.fillRect(x, y, 1, 1);
    }
  return c;
}
let arrowCur = null, arrowTgt = null;
const ARROW = {
  cur: () => arrowCur || (arrowCur = arrowSprite('#ffb63c', '#fff0b0', '#2a1606')),
  tgt: () => arrowTgt || (arrowTgt = arrowSprite('#8ad070', '#e4ffd0', '#0e2008')),
};

export class BattleView {
  constructor(game) {
    this.g = game;
    this.el = $('#battle');
    this.tweens = [];
    this.active = false;
    this.cmd = null;
    this.icons = new Map();
    // 화면에 보이는 체력 · 방패 · 재 · 쓰러짐 (uid → 값). 계산은 행동 하나를 통째로 먼저 끝내므로,
    // 화면은 이 값을 맞는 장면마다 한 대씩 따라 줄이고, 행동이 다 보이면 계산과 다시 맞춤
    this.vis = new Map();
    // 불러오기 · 타이틀로 가기로 전투를 끊으면 올라감 (예전 전투는 더 진행하지 않음)
    this.token = 0;
    $('#bauto').addEventListener('click', () => {
      this.g.autoBattle = !this.g.autoBattle;
      sfx('click');
      this.syncAuto();
      if (this.g.autoBattle && this.cmd) this.cmd.resolve(this.B.auto(this.cmd.u));
    });
    $('#stage').addEventListener('pointerdown', (e) => this.stageTap(e));
    this.overlay = (g, t, camX) => this.drawOverlay(g, t, camX);
    this.tops = new Map();
  }
  syncAuto() {
    $('#bauto').classList.toggle('on', !!this.g.autoBattle);
  }

  // ───── 진입 ─────
  async run(id) {
    const def = ENCOUNTERS[id];
    if (!def) {
      console.warn('없는 전투', id);
      return 'win';
    }
    const G = this.g, st = G.stage;
    const prevMusic = currentMusic();
    // 전투 전 무대를 기억했다가 되돌림
    const saved = {
      scene: st.scene, camX: st.camX, camFollow: st.camFollow, filter: st.filter, darkAdd: st.darkAdd, darkOverride: st.darkOverride,
      hidden: new Set(st.hidden), dimmed: new Map(st.dimmed), weather: st.weather,
      actors: [...st.actors.entries()].map(([k, a]) => [k, { ...a, onArrive: null, bubble: null }]),
    };
    const exploring = G.explore.active;
    G.explore.active = false;
    const tok = this.token;
    let res, tries = 0;
    for (;;) {
      res = await this.fight(id, def, tries);
      if (tok !== this.token) return 'cancelled';
      if (res === 'win' || (res === 'lose' && def.losable)) break;
      const c = await this.gameOver(tries);
      if (tok !== this.token) return 'cancelled';
      if (c === 'retry') {
        tries++;
        continue;
      }
      res = 'gameover';
      break;
    }
    if (res === 'gameover') G.ui.setBattleView(null);
    if (res !== 'gameover') {
      await G.ui.fade(true, 400);
      G.ui.setBattleView(null);
      if (tok !== this.token) return 'cancelled';
      st.setScene(saved.scene, saved.camX);
      Object.assign(st, { camFollow: saved.camFollow, filter: saved.filter, darkAdd: saved.darkAdd, darkOverride: saved.darkOverride, weather: saved.weather });
      st.hidden = saved.hidden;
      st.dimmed = saved.dimmed;
      st.actors = new Map(saved.actors);
      G.explore.active = exploring;
      if (exploring) G.ui.hud(true);
      G.syncCounter();
      if (prevMusic && def.music !== prevMusic) playMusic(prevMusic);
      G.ui.fade(false, 400);
    }
    return res;
  }

  async gameOver(tries = 0) {
    const G = this.g;
    sfx('defeat');
    const S = G.meta.settings;
    return new Promise((res) => {
      const body = h('div', {},
        h('p', { style: { lineHeight: '1.7', marginTop: 0 }, text: '등불이 꺼져 간다… 하지만 아직 끝이 아니다.' }),
        tries < 3 ? h('p', { style: { fontSize: '0.8em', color: 'var(--dim)', marginTop: 0 }, text: '다시 싸울 때마다 적의 공격이 조금씩 약해집니다.' }) : '',
        h('button', { class: 'btn', text: '다시 싸우기', onclick: () => (M.done(), res('retry')) }),
        S.diff !== 'story' ? h('button', { class: 'btn', text: '난이도를 낮추고 다시 싸우기', onclick: () => {
          S.diff = S.diff === 'hard' ? 'normal' : 'story';
          G.meta.save();
          M.done();
          res('retry');
        } }) : '',
        h('button', { class: 'btn', text: '타이틀로', onclick: () => (M.done(), res('title')) })
      );
      const M = G.ui.openModal('쓰러졌다', body, { noClose: true });
      this.pendingOver = (v) => (M.done(), res(v));
    }).finally(() => (this.pendingOver = null));
  }

  // ───── 전투 한 판 ─────
  async fight(id, def, tries = 0) {
    const G = this.g, S = G.state, st = G.stage, ui = G.ui;
    const tok = this.token;
    const gone = () => tok !== this.token;
    // 아직 고르지 않은 갈래가 있으면 싸우기 전에 고름 (예전 저장 · 장이 바뀌며 오른 레벨)
    const bench = (def.bench || []).filter((p) => S.party.includes(p));
    if (tries === 0) {
      const need = S.pendingHeroes((def.party || S.party).filter((p) => S.party.includes(p) && !bench.includes(p)));
      if (need.length) {
        await pickFlow(G, need);
        if (gone()) return 'cancelled';
      }
    }
    await ui.fade(true, 350);
    if (gone()) return 'cancelled';
    ui.hideDialog();
    ui.hud(false);
    const party = (def.party || S.party).filter((p) => HEROES[p]);
    const B = (this.B = new Battle(def, {
      party, chapter: S.chapter, diff: G.meta.settings.diff, items: S.items, skills: S.skills, lv: S.lv, picks: S.picks,
      charm: (S.items.charm || 0) > 0, miraWeak: !!S.get('mira_weak'), names: S.names.length, looks: S.look, assist: tries,
    }));
    this.def = def;
    this.id = id;
    // 이야기가 벌어지던 그 자리에서 싸움: 같은 장면이면 카메라 · 조명(꺼진 등불, 어둠)을 그대로
    const same = st.scene && st.scene.id === def.scene;
    const keep = same && { camX: st.camX, darkOverride: st.darkOverride, darkAdd: st.darkAdd, hidden: new Set(st.hidden), dimmed: new Map(st.dimmed), filter: st.filter, weather: st.weather };
    st.clearActors();
    st.setScene(G.sceneDef(def.scene), keep ? keep.camX : def.cam || 0);
    if (keep) {
      Object.assign(st, { darkOverride: keep.darkOverride, darkAdd: keep.darkAdd, hidden: keep.hidden, dimmed: keep.dimmed, filter: keep.filter, weather: keep.weather });
      // 너무 어두우면 싸우는 모습이 안 보이므로 조금 밝힘
      const S0 = st.scene, dark = (st.darkOverride ?? S0.dark ?? 0) + st.darkAdd;
      if (dark > 0.62) st.darkOverride = 0.62 - st.darkAdd;
    }
    st.camFollow = null;
    st.camTween = null;
    this.cam = st.camX;
    // 일행 배치
    const P = B.units.filter((u) => u.side === 'p').sort((a, b) => a.row - b.row);
    P.forEach((u, i) => {
      const [x, dy] = PSLOTS[i] || PSLOTS[4];
      u.home = this.cam + x;
      st.actor('b:' + u.uid, { look: u.look, kind: 'char', x: u.home, y: GROUND + dy, face: 1, z: 10, pose: null, alpha: 1, light: u.id === 'mira' ? undefined : false, ash: 0, ashWait: 0 });
    });
    // 싸우지 않는 동료: 일행 맨 뒤에서 무릎을 꿇고 잠듦 (등불이 숨결에 맞춰 작아졌다 커졌다)
    const backX = PSLOTS[Math.min(P.length, 5) - 1][0];
    bench.forEach((id, i) => {
      st.actor('bench:' + id, {
        look: (S.look && S.look[id]) || id, kind: 'char', x: this.cam + backX - 34 - i * 22, y: GROUND, face: 1, z: 9, pose: 'kneel', alpha: 1,
        light: id === 'mira' ? undefined : false, lightR: 70, sleep: 1.2 + i,
      });
    });
    this.slots = [];
    const foes = B.units.filter((x) => x.side === 'e');
    for (const u of foes) this.placeEnemy(u, false);
    // 세로 화면: 싸우는 자리(일행 맨 뒤 ~ 적이 설 수 있는 맨 끝)만 확대해 보여 줌
    {
      const grow = def.waves || foes.some((u) => (u.pattern || []).includes('summon'));
      const en = Math.max(1, Math.min(5, grow ? B.maxField : foes.length));
      const x0 = backX - (bench.length ? 34 + (bench.length - 1) * 22 + 16 : 24);
      const x1 = foes.some((u) => u.huge) ? HUGE_X + 76 : ESLOTS[en - 1][0] + 26;
      ui.setBattleView({ x0, x1, n: P.length, huge: foes.some((u) => u.huge) });
    }
    // 처음 싸울 때: 적이 오른쪽에서 스며 나오며 다가옴 (전투가 툭 시작되지 않게)
    const intro = tries === 0 ? foes.map((u) => st.actors.get('b:' + u.uid)).filter(Boolean) : [];
    for (const a of intro) {
      a.x += 34;
      a.alpha = 0;
    }
    // 체력 · 의도 · 차례 표시는 조명 뒤에 그려서 어두운 곳에서도 또렷하게
    if (!st.uiMarks.includes(this.overlay)) st.uiMarks.push(this.overlay);
    this.active = true;
    this.el.classList.remove('hidden');
    $('#ui').classList.add('inbattle');
    $('#walkpad').classList.add('hidden');
    this.syncAuto();
    this.vis = new Map();
    this.syncVis();
    this.renderAll(null);
    playMusic(def.music || 'battle');
    await ui.fade(false, 350);
    if (gone()) return 'cancelled';
    sfx('whoosh');
    if (intro.length) {
      for (const a of intro) a.fade = 2.4;
      await Promise.all(intro.map((a, i) => sleep(i * 70).then(() => this.tween(a, a.x - 34, 0.45))));
      await sleep(200);
      if (gone()) return 'cancelled';
    }
    // 처음 보는 전투 안내
    if (def.tutorial && !G.meta.seenTutorial[def.tutorial]) {
      G.meta.seenTutorial[def.tutorial] = 1;
      G.meta.save();
      const [t, txt] = TUT[def.tutorial];
      await ui.note(t, txt);
      if (gone()) return 'cancelled';
    }
    await this.play(B.pendingSay.splice(0));
    let guard = 0;
    while (!B.outcome && guard++ < 2000) {
      // 메뉴가 열려 있는 동안에는 전투를 멈춤
      while (ui.modalOpen() && !gone()) await sleep(100);
      if (gone()) return 'cancelled';
      const { u, ev, skip } = B.nextTurn();
      await this.play(ev);
      if (gone()) return 'cancelled';
      if (!u || skip || B.outcome) continue;
      this.renderAll(u);
      let evs;
      if (u.side === 'p') {
        const auto = G.autoBattle || u.channel;
        let cmd;
        if (auto) {
          await sleep(u.channel ? 350 : 200);
          while (ui.modalOpen() && !gone()) await sleep(100);
          if (gone()) return 'cancelled';
          cmd = B.auto(u);
        } else cmd = await this.command(u);
        if (gone() || !cmd) return 'cancelled';
        evs = B.heroAct(u, cmd);
      } else {
        await sleep(260);
        while (ui.modalOpen() && !gone()) await sleep(100);
        if (gone()) return 'cancelled';
        evs = B.enemyAct(u);
      }
      await this.play(evs, u);
      if (gone()) return 'cancelled';
    }
    // 결과
    this.renderAll(null);
    const out = B.outcome;
    // 쓴 물건 · 잠재운 재그림자 반영 (이기거나, 져도 이야기가 이어지는 전투일 때. 다시 싸우면 처음 그대로)
    if (out === 'win' || def.losable) {
      for (const [k, n] of Object.entries(B.used)) S.item(k, -n);
      S.rested += B.rested;
    }
    if (out === 'win') {
      sfx('victory');
      this.msg(def.survive ? '버텨 냈다!' : '승리');
      for (const u of B.party()) {
        const a = st.actors.get('b:' + u.uid);
        if (a) a.pose = 'idle0';
      }
    } else {
      this.msg(def.losable ? '…' : '쓰러졌다');
    }
    await sleep(out === 'win' ? 1300 : 1100);
    if (gone()) return 'cancelled';
    // 경험치 (이기거나, 져도 이야기가 이어지는 전투)
    const xp = XP_GAIN[id] || 0;
    if (xp && (out === 'win' || def.losable)) {
      const r = S.gainXp(xp);
      // 이미 최고 레벨이면 보여 줄 것이 없음
      if (r.lv0 < MAX_LV) await rewardScreen(G, { title: out === 'win' ? (def.survive ? '버텨 냈다' : '승리') : '전투 끝', gain: xp, ...r });
      if (gone()) return 'cancelled';
    }
    this.cleanup(true);
    return out;
  }

  // 불러오기 · 타이틀로: 진행 중인 전투를 버림 (결과 · 쓴 물건은 반영하지 않음)
  cancel() {
    this.token++;
    if (this.cmd) this.cmd.resolve(null);
    if (this.pendingOver) this.pendingOver('title');
    for (const tw of this.tweens) tw.res();
    this.tweens = [];
    this.cleanup();
  }

  cleanup(keepView) {
    const st = this.g.stage;
    // 확대는 보통 화면이 어두워진 뒤에 풂 (run) — 끊길 때 · 게임 오버는 바로
    if (!keepView) this.g.ui.setBattleView(null);
    this.active = false;
    this.cmd = null;
    for (const a of st.actors.values()) if (a.ash) a.ash = a.ashWait = 0;
    this.el.classList.add('hidden');
    $('#ui').classList.remove('inbattle');
    st.uiMarks = st.uiMarks.filter((o) => o !== this.overlay);
    $('#bcmd').innerHTML = '';
    this.msg('');
    this.g.ui.setCounter('');
  }

  placeEnemy(u, fadeIn) {
    const st = this.g.stage;
    let x, dy;
    if (u.huge) {
      x = HUGE_X;
      dy = 0;
      u.slot = -1;
    } else {
      // 비어 있는 자리 찾기 (거대한 적이 있으면 앞쪽 자리만)
      const hasHuge = this.B.units.some((e) => e.side === 'e' && e.huge && !e.dead);
      const order = hasHuge ? [0, 1, 2] : [0, 1, 2, 3, 4];
      let s = order.find((i) => !this.B.units.some((e) => e !== u && e.side === 'e' && !e.dead && e.slot === i));
      if (s === undefined) s = order[Math.floor(Math.random() * order.length)];
      u.slot = s;
      [x, dy] = ESLOTS[s];
      if (hasHuge) x -= 20 + s * 8;
    }
    u.home = this.cam + x;
    st.actor('b:' + u.uid, {
      look: u.art || u.look, kind: u.art ? 'mon' : 'char', x: u.home, y: GROUND + dy, face: -1, z: u.huge ? 4 : 8, pose: null,
      alpha: fadeIn ? 0 : 1, fade: fadeIn ? 2.5 : 0, light: false,
    });
  }

  // ───── 명령 고르기 ─────
  command(u) {
    return new Promise((resolve) => {
      this.cmd = { u, resolve: (c) => {
        this.cmd = null;
        $('#bcmd').innerHTML = '';
        $('#bcmd').classList.remove('pick');
        this.clearTargets();
        resolve(c);
      }, mode: 'menu' };
      this.menu(u);
    });
  }
  menu(u) {
    const B = this.B, box = $('#bcmd');
    this.cmd.mode = 'menu';
    this.clearTargets();
    box.innerHTML = '';
    box.classList.remove('pick');
    box.append(h('div', { class: 'who', text: `${u.name}의 차례` }));
    const add = (label, cost, fn, ok = true) => {
      const b = h('button', { class: 'sk', disabled: !ok }, h('span', { text: label }), cost ? h('span', { class: 'c' + (cost[0] === '+' ? ' gain' : ''), text: cost }) : '');
      onTap(b, () => {
        sfx('click');
        fn();
      });
      box.append(b);
    };
    for (const sk of u.skills) {
      const S = SKILLS[sk];
      add(S.name, S.cost ? `빛 ${S.cost}` : S.gain ? `빛 +${S.gain}` : '', () => this.pickTarget(u, sk), B.canUse(u, sk));
    }
    add('방어', '빛 +1', () => this.pickTarget(u, 'guard'));
    const items = B.consumables();
    if (items.length) add('물건', '', () => this.itemMenu(u));
  }
  itemMenu(u) {
    const B = this.B, box = $('#bcmd');
    this.cmd.mode = 'items';
    box.innerHTML = '';
    box.classList.remove('pick');
    box.append(h('div', { class: 'who', text: '물건 — 무엇을 쓸까?' }));
    for (const k of B.consumables()) {
      const it = ITEMS[k];
      const b = h('button', { class: 'sk' }, h('span', { text: it.name }), h('span', { class: 'c', text: '×' + B.items[k] }));
      onTap(b, () => {
        sfx('click');
        this.pickTarget(u, null, k);
      });
      box.append(b);
    }
    this.backBtn(u);
  }
  backBtn(u) {
    const b = h('button', { class: 'sk back', text: '← 뒤로' });
    onTap(b, () => {
      sfx('cancel');
      this.menu(u);
    });
    $('#bcmd').append(b);
  }
  pickTarget(u, sk, item) {
    const B = this.B, box = $('#bcmd');
    const S = sk ? SKILLS[sk] : null;
    const tgt = S ? S.tgt : ITEMS[item].use === 'ally' ? 'ally' : 'self';
    const desc = S ? S.desc : ITEMS[item].desc;
    this.cmd.mode = 'target';
    box.innerHTML = '';
    box.classList.add('pick'); // 설명이 읽기 좋게 패널을 넓힘
    box.append(h('div', { class: 'who', text: S ? S.name : ITEMS[item].name }));
    box.append(h('div', { class: 'sk desc', html: this.g.ui.formatText(desc) }));
    const go = (t) => {
      sfx('confirm');
      this.cmd.resolve(item ? { item, target: t ? t.uid : null } : { skill: sk, target: t ? t.uid : null });
    };
    let list = null;
    if (tgt === 'enemy') list = B.targetable();
    else if (tgt === 'ally') list = S && S.noSelf ? B.party().filter((p) => p !== u) : B.party();
    else if (tgt === 'fallen') list = B.fallen();
    if (list) {
      this.targets = new Map();
      for (const t of list) {
        const intent = t.side === 'e' && t.intent ? this.intentText(t) : '';
        const st = this.statusText(t);
        const b = h('button', { class: 'sk tgt' }, h('span', { html: `${esc(B.label(t))} <small style="color:var(--dim)">${t.hp}/${t.maxHp}${st ? ' · ' + esc(st) : ''}</small>` }), h('span', { class: 'c', style: { color: 'var(--dim)' }, text: intent }));
        onTap(b, () => go(t));
        box.append(b);
        this.targets.set(t.uid, () => go(t));
      }
      this.markTargets(list);
    } else {
      const b = h('button', { class: 'sk tgt', style: { justifyContent: 'center', color: 'var(--amber)' }, text: '사용' });
      onTap(b, () => go(null));
      box.append(b);
      // 자신 · 모두에게 쓰는 기술도 해당 캐릭터(무대 · 아래 칸)를 눌러 쓸 수 있게
      const all = tgt === 'allEnemies' || tgt === 'randomEnemies' ? B.targetable() : tgt === 'allAllies' ? B.party() : [u];
      this.targets = new Map(all.map((t) => [t.uid, () => go(null)]));
      this.markTargets(all);
    }
    this.backBtn(u);
  }
  markTargets(list) {
    this.tgtSet = new Set(list.map((t) => t.uid));
    this.renderParty();
  }
  clearTargets() {
    this.tgtSet = null;
    this.targets = null;
  }
  stageTap(e) {
    if (!this.active || !this.cmd || !this.targets || this.g.ui.modalOpen()) return;
    const [sx, sy] = this.g.ui.toStage(e.clientX, e.clientY);
    const st = this.g.stage;
    // 그림 크기에 맞춘 판정: 큰 적은 몸 어디를 눌러도, 겹치면 중심이 가까운 쪽.
    // 대상이 아닌 캐릭터까지 함께 견줘서, 바로 옆 동료를 눌렀는데 내 기술이 쓰이는 일이 없게
    let best = null, bd = Infinity;
    for (const u of this.B.units) {
      const a = st.actors.get('b:' + u.uid);
      if (!a || u.dead || a.alpha < 0.5) continue;
      const hw = u.huge ? 62 : u.big ? 32 : 16, top = u.huge ? 136 : u.big ? 72 : 58;
      const dx = Math.abs(a.x - st.camX - sx);
      if (dx > hw + 10 || sy < a.y - top || sy > a.y + 18) continue;
      const d = dx / hw;
      if (d < bd) {
        bd = d;
        best = u.uid;
      }
    }
    if (best && this.targets.has(best)) {
      e.stopPropagation();
      this.targets.get(best)();
    }
  }
  key(e) {
    if (!this.active || !this.cmd) return false;
    const btns = [...document.querySelectorAll('#bcmd button:not(:disabled)')];
    if (/^[1-9]$/.test(e.key)) {
      const b = btns.filter((x) => !x.classList.contains('back'))[+e.key - 1];
      if (b) b.click();
      return true;
    }
    if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'x') {
      if (this.cmd.mode !== 'menu') {
        sfx('cancel');
        this.menu(this.cmd.u);
        return true;
      }
    }
    return false;
  }

  intentText(e) {
    const it = e.intent;
    if (!it) return '';
    const A = it.A;
    const tg = it.target ? ' → ' + it.target.name : '';
    if (A.kind === 'heavy') return '!! ' + A.name + (A.aoe ? ' (전체)' : tg);
    if (A.kind === 'aoe') return A.name + ' (전체)';
    if (A.kind === 'atk') return A.name + tg;
    return A.name;
  }
  statusText(u) {
    const s = u.st, out = [];
    if (s.guard) out.push('방어');
    if (s.bulwark) out.push('모두 지킴');
    if (s.protectedBy) out.push('수호받음');
    if (s.taunt) out.push('도발');
    // 방패벽은 쓴 사람만이 아니라 일행 모두를 지킴
    if (s.wall || (u.side === 'p' && !u.dead && this.B && this.B.wallOn())) out.push('방패벽');
    if (s.shield) out.push('장막 ' + s.shield);
    if (s.evade) out.push('회피');
    if (s.atkUp) out.push('공격↑');
    if (s.vuln) out.push('취약');
    if (s.defUp) out.push('방어↑');
    if (s.dr) out.push('피해↓');
    if (s.ashGuard) out.push('재 막음');
    if (s.counter) out.push('반격');
    if (s.endure) out.push('불굴');
    if (s.hidden) out.push('숨음');
    if (s.weak) out.push('약화');
    if (s.poison) out.push('독');
    if (s.burn) out.push('화상');
    if (s.stun) out.push('기절');
    return out.join(' ');
  }

  // ───── UI 그리기 ─────
  msg(t) {
    $('#bmsg').textContent = t || '';
  }
  renderAll(cur) {
    if (cur !== undefined) this.cur = cur;
    this.renderLight();
    this.renderParty();
    this.renderTimeline();
    const B = this.B, d = this.def;
    if (d.survive) this.g.ui.setCounter(`버티기 ${Math.min(B.round, d.survive)} / ${d.survive}`);
    else this.g.ui.setCounter('');
  }
  renderLight(gained = 0) {
    const el = $('#light');
    let s = '<span style="margin-right:4px">빛</span>';
    const L = this.B.light;
    for (let i = 0; i < 10; i++) s += `<i class="${i < L ? 'on' : ''}${i < L && i >= L - gained ? ' new' : ''}"></i>`;
    el.innerHTML = s;
  }
  renderParty() {
    const B = this.B, box = $('#bparty');
    if (!B) return;
    box.innerHTML = '';
    for (const u of B.units.filter((x) => x.side === 'p').sort((a, b) => a.row - b.row)) {
      const v = this.shown(u), r = v.hp / u.maxHp;
      const sh = v.sh ? clamp(v.sh / u.maxHp, 0, 1) : 0;
      let ash = '';
      for (let i = 0; i < u.ashMax; i++) ash += i < v.ash ? '<b class="on">●</b>' : '○';
      const cls = 'pm' + (this.cur === u ? ' act' : '') + (v.dead ? ' dead' : '') + (this.tgtSet && this.tgtSet.has(u.uid) ? ' tgt' : '');
      const el = h('div', { class: cls },
        h('span', { class: 'nm', html: esc(u.name) + (u.channel ? ' ' + iconHTML('spark', '이름을 부르는 중') : '') }),
        h('div', { class: 'hp', html: `<i class="${r < 0.3 ? 'low' : ''}" style="width:${r * 100}%"></i>${sh ? `<b style="right:auto;width:${sh * 100}%"></b>` : ''}` }),
        h('div', { class: 'meta', html: `<span>${v.hp}/${u.maxHp}</span><span class="ash">재 ${ash}</span>${this.statusText(u) ? `<span class="st">${esc(this.statusText(u))}</span>` : ''}` })
      );
      if (this.tgtSet && this.tgtSet.has(u.uid)) onTap(el, () => this.targets && this.targets.get(u.uid)());
      box.append(el);
    }
  }
  icon(u) {
    const key = u.side + (u.art || u.look);
    let c = this.icons.get(key);
    if (c) return c;
    let g;
    [c, g] = makeCanvas(20, 20);
    g.imageSmoothingEnabled = false;
    if (u.art) {
      const m = monster(u.art, 0);
      const s = u.huge ? 48 : u.big ? 28 : 20;
      g.drawImage(m.c, m.eye[0] - s * 0.55, m.eye[1] - s * 0.4, s, s, 0, 0, 20, 20);
    } else {
      g.drawImage(portrait(u.look, 'neutral'), 8, 4, 48, 48, 0, 0, 20, 20);
    }
    this.icons.set(key, c);
    return c;
  }
  renderTimeline() {
    const box = $('#timeline');
    box.innerHTML = '';
    const list = this.B.timeline(8);
    list.forEach((u, i) => {
      const d = h('div', { class: 'tl ' + (u.side === 'p' ? 'party' : 'enemy') + (i === 0 && this.cur === u ? ' now' : '') });
      const [c, g] = makeCanvas(20, 20);
      g.drawImage(this.icon(u), 0, 0);
      d.append(c);
      box.append(d);
    });
  }

  // 무대 위: 적 체력 · 의도 · 상태
  drawOverlay(g, t) {
    const B = this.B, st = this.g.stage;
    if (!B || !this.active) return;
    g.save();
    g.font = '11px Galmuri11, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    for (const u of B.units) {
      const v = this.shown(u);
      if (v.dead) continue;
      const a = st.actors.get('b:' + u.uid);
      if (!a || a.alpha < 0.5) continue;
      const s = st.spriteFor(a);
      const x = Math.round(a.x - st.camX), y = Math.round(a.y);
      if (u.side === 'e') {
        if (!u.untouchable) {
          const w = u.huge ? 60 : u.big ? 34 : 24;
          const by = y + 4;
          g.fillStyle = '#100c16';
          g.fillRect(x - w / 2 - 1, by - 1, w + 2, 4);
          g.fillStyle = '#3a1a1e';
          g.fillRect(x - w / 2, by, w, 2);
          g.fillStyle = v.hp / u.maxHp < 0.35 ? '#e0604a' : '#c04a4a';
          g.fillRect(x - w / 2, by, Math.round((w * v.hp) / u.maxHp), 2);
          if (v.sh) {
            g.fillStyle = '#a8c8ff';
            g.fillRect(x - w / 2, by - 2, Math.min(w, Math.round((w * v.sh) / u.maxHp)), 1);
          }
          // 상태 점
          let px = x - w / 2;
          const dot = (col) => {
            g.fillStyle = col;
            g.fillRect(px, by + 4, 3, 3);
            px += 4;
          };
          if (u.st.poison) dot('#7ad07a');
          if (u.st.burn) dot('#ff9040');
          if (u.st.stun) dot('#f0e060');
          if (u.st.vuln) dot('#ff7a6a');
          if (u.st.atkUp) dot('#f0a040');
          if (u.st.guard) dot('#8ab0ff');
          if (u.st.evade) dot('#c0c0d0');
        }
        // 의도 (전투가 끝났으면 더 보이지 않음)
        if (u.intent && !B.outcome) {
          const top = Math.max(26, y - s.foot + (u.huge ? 20 : a.kind === 'char' ? 6 : 2)) - 4;
          // 이 적 위로 피해 숫자가 떠 있으면 의도 표시를 흐리게 (숫자가 가려지지 않게)
          const busy = st.texts.some((tx) => Math.abs(tx.x - x) < 26 && tx.t < tx.dur);
          g.globalAlpha = busy ? 0.25 : 1;
          this.drawIntent(g, x, top, u, t);
          g.globalAlpha = 1;
        }
        if (this.tgtSet && this.tgtSet.has(u.uid)) {
          const bob = Math.round(Math.sin(t * 6) * 1.5);
          g.fillStyle = '#9ad07a';
          g.fillRect(x - 1, y + 10 + bob, 3, 2);
          g.fillRect(x - 2, y + 12 + bob, 5, 1);
        }
      } else {
        // 일행: 머리 위 화살표 — 차례(주황, 크게), 대상으로 고를 수 있음(초록, 그 위)
        const isCur = this.cur === u;
        const isTgt = this.tgtSet && this.tgtSet.has(u.uid);
        if (isCur || isTgt) {
          const top = y - this.topOf(a) - 3;
          // 무대가 작게 보이는 세로 화면에선 두 배로 (도트 그대로)
          const k = this.g.ui.isPortrait ? 2 : 1;
          const bob = Math.round(Math.sin(t * 5) * 1.6 * k);
          if (isCur) g.drawImage(ARROW.cur(), x - 5 * k, top - 9 * k + bob, 11 * k, 10 * k);
          if (isTgt) g.drawImage(ARROW.tgt(), x - 5 * k, top - 9 * k - (isCur ? 12 * k : 0) + Math.round(Math.sin(t * 6 + 1) * 1.5 * k), 11 * k, 10 * k);
        }
      }
    }
    g.restore();
  }
  drawIntent(g, x, y, u, t) {
    const it = u.intent, A = it.A;
    let label, col;
    if (A.kind === 'heavy') {
      label = A.aoe ? '전체' : it.target ? it.target.name : '';
      col = Math.sin(t * 8) > -0.3 ? '#ff6a50' : '#c04030';
    } else if (A.kind === 'atk') {
      label = it.target ? it.target.name : '';
      col = '#f4ecdc';
    } else if (A.kind === 'aoe') {
      label = '전체';
      col = '#f0a060';
    } else if (A.kind === 'buff') {
      label = '강화';
      col = '#f0c060';
    } else if (A.kind === 'def') {
      label = '방어';
      col = '#8ab0ff';
    } else if (A.kind === 'heal') {
      label = '흡수';
      col = '#9ad07a';
    } else if (A.kind === 'summon') {
      label = '부름';
      col = '#c0a0e0';
    } else {
      label = '…';
      col = '#a098a8';
    }
    const tw = Math.ceil(g.measureText(label).width);
    const iw = A.kind === 'heavy' ? 8 : 6;
    const w = tw + iw + 6;
    const x0 = Math.round(x - w / 2);
    g.fillStyle = 'rgba(12,10,18,0.82)';
    g.fillRect(x0, y - 11, w, 13);
    g.fillStyle = col;
    // 아이콘
    const ix = x0 + 2, iy = y - 8;
    if (A.kind === 'atk' || A.kind === 'heavy') {
      for (let i = 0; i < 5; i++) g.fillRect(ix + i, iy + 5 - i, 1, 1);
      g.fillRect(ix, iy + 4, 2, 2);
      if (A.kind === 'heavy') {
        g.fillRect(ix + 6, iy, 1, 4);
        g.fillRect(ix + 6, iy + 5, 1, 1);
      }
    } else if (A.kind === 'aoe') {
      g.fillRect(ix, iy + 1, 5, 1);
      g.fillRect(ix, iy + 3, 5, 1);
      g.fillRect(ix, iy + 5, 5, 1);
    } else if (A.kind === 'def') {
      g.fillRect(ix, iy, 5, 4);
      g.fillRect(ix + 1, iy + 4, 3, 1);
      g.fillRect(ix + 2, iy + 5, 1, 1);
    } else {
      g.fillRect(ix + 2, iy, 1, 6);
      g.fillRect(ix, iy + 2, 5, 1);
    }
    this.g.stage.hiText(label, x0 + iw + 3 + tw / 2, y, { col, base: 'alphabetic', alpha: g.globalAlpha });
  }
  // 서 있는 그림 기준 머리 높이 (자세가 바뀌어도 화살표가 들썩이지 않게)
  topOf(a) {
    if (a.kind !== 'char') return 40;
    let v = this.tops.get(a.look);
    if (v == null) {
      v = Math.min(60, spriteTop(sprite(a.look, 'idle0')));
      this.tops.set(a.look, v);
    }
    return v;
  }

  // ───── 보이는 값 ─────
  // 계산과 맞춤 (전투 시작 · 행동 하나가 다 보인 뒤)
  syncVis(u) {
    if (!this.B) return;
    for (const x of u ? [u] : this.B.units) this.vis.set(x.uid, { hp: x.hp, sh: x.st.shield || 0, ash: x.ash, dead: x.dead });
  }
  shown(u) {
    return this.vis.get(u.uid) || { hp: u.hp, sh: u.st.shield || 0, ash: u.ash, dead: u.dead };
  }
  setVis(u, o) {
    this.vis.set(u.uid, { ...this.shown(u), ...o });
    // 일행 칸은 글자로 된 표라 바로 다시 그림 (적 체력 막대는 무대가 매 장면 그림)
    if (u.side === 'p' && this.active) this.renderParty();
  }

  // ───── 연출 ─────
  actorOf(u) {
    return this.g.stage.actors.get('b:' + u.uid);
  }
  // 재 칸 수 → 얼룩 정도 (1~2칸은 그대로, 3칸부터 묻기 시작해 다 차기 직전에 가장 많이)
  ashK(u, n = u.ash) {
    return n <= 2 ? 0 : clamp((n - 2) / Math.max(1, u.ashMax - 3), 0, 1);
  }
  applyAsh(a, k) {
    a.ashWait = 0;
    if (k > (a.ash || 0)) a.ashFade = 0;
    a.ash = k;
  }
  // 재가 묻음: 머리 위에서 재 부스러기가 내려앉은 뒤 얼룩이 늘어남 (줄 때는 바로)
  setAsh(u, n, fall) {
    const a = this.actorOf(u);
    if (!a) return;
    const k = this.ashK(u, n);
    if (fall) {
      const st = this.g.stage, x = this.sx(u), hy = this.headY(u);
      for (let i = 0; i < 12; i++) {
        const y0 = hy - 18 - Math.random() * 26, land = hy + 4 + Math.random() * 30, vy = 34 + Math.random() * 16;
        st.parts.push({ x: x - 6 + Math.random() * 12, y: y0, vx: 0, vy, g: 0, life: (land - y0) / vy, max: 1, col: Math.random() < 0.5 ? '#c2bec6' : '#a4a0aa', sz: 1, screen: true });
      }
    }
    if (fall && k > (a.ash || 0)) {
      a.ashWait = 0.75;
      a.ashNext = k;
    } else this.applyAsh(a, k);
  }
  sx(u) {
    const a = this.actorOf(u);
    return a ? a.x - this.g.stage.camX : 240;
  }
  headY(u) {
    const a = this.actorOf(u);
    if (!a) return 120;
    if (u.huge) return a.y - 100;
    if (u.big) return a.y - 52;
    return a.y - (a.kind === 'mon' && u.art === 'hound' ? 26 : 44);
  }
  tween(a, x, dur) {
    return new Promise((res) => this.tweens.push({ a, x0: a.x, x1: x, t: 0, dur, res }));
  }
  update(dt) {
    for (const tw of this.tweens) {
      tw.t += dt;
      const k = clamp(tw.t / tw.dur, 0, 1);
      tw.a.x = lerp(tw.x0, tw.x1, 1 - (1 - k) * (1 - k));
      if (k >= 1) tw.done = true;
    }
    for (const tw of this.tweens.filter((x) => x.done)) tw.res();
    this.tweens = this.tweens.filter((x) => !x.done);
    if (this.active)
      for (const a of this.g.stage.actors.values()) {
        if (a.flashT > 0) a.flashT -= dt;
        // 재: 떨어진 재가 내려앉은 뒤에 묻고, 서서히 나타남
        if (a.ashWait > 0 && (a.ashWait -= dt) <= 0) this.applyAsh(a, a.ashNext);
        if (a.ashFade < 1) a.ashFade = Math.min(1, a.ashFade + dt / 0.35);
        if (a.hurtT > 0) {
          a.hurtT -= dt;
          if (a.hurtT <= 0 && a.pose === 'hurt') a.pose = a.restPose || null;
        }
        // 잠든 동료: 등불이 숨결처럼 커졌다 작아지고, 가끔 z
        if (a.sleep != null) {
          a.breath = (a.breath || 0) + dt;
          a.lightR = 70 + Math.sin(a.breath * 1.7) * 10;
          if ((a.sleep -= dt) <= 0) {
            a.bubble = { kind: 'z', t: 1.3 };
            a.sleep = 3.6;
          }
        }
      }
  }

  async say(lines) {
    const ui = this.g.ui, tok = this.token;
    this.el.classList.add('talk');
    for (const [i, [spk, text]] of lines.entries()) {
      if (tok !== this.token) return;
      const m = spk.match(/^([^@/]+)(?:@([a-z_0-9]+))?(?:\/(.+))?$/);
      // 이 전투에 없는 동료의 대사는 건너뜀 (브란 · 세린처럼 적으로 나와 있으면 그대로 말함)
      const pid = SPEAKERS[m[1]];
      if (pid && HEROES[pid] && this.B && !this.B.units.some((u) => (u.side === 'p' ? u.id : u.look) === pid)) continue;
      await ui.say({ t: 'say', who: m[1], look: m[2], expr: m[3], text, id: `bt:${this.id}:${spk}:${i}:${text.length}` });
    }
    ui.hideDialog();
    this.el.classList.remove('talk');
  }

  restPose(u) {
    if (u.dead || u.yielded) return 'kneel';
    if (u.st.guard || u.st.wall || u.st.taunt > 0) return 'guard';
    return null;
  }
  syncPoses() {
    for (const u of this.B.units) {
      const a = this.actorOf(u);
      if (!a || a.kind !== 'char') continue;
      const p = this.restPose(u);
      a.restPose = p;
      // 숨은 동료는 흐릿하게
      if (u.side === 'p' && !u.dead) a.alpha = u.st.hidden ? 0.55 : 1;
      if (!(a.hurtT > 0) && !a.busy) a.pose = p;
    }
  }

  async play(evs, actor = null) {
    if (!evs || !evs.length) return;
    const st = this.g.stage, B = this.B, tok = this.token;
    let moved = null;
    // 재 흩뿌림: 앞의 한 대에서 0.25초 뒤. 기다리지 않고 다음 일을 이어 감 (여럿을 치는 기술은 차례로)
    const hitAt = new Map(), pend = [];
    for (let i = 0; i < evs.length; i++) {
      if (tok !== this.token) return;
      const e = evs[i];
      if (e.t === 'hit' && e.burst) {
        const t0 = hitAt.get(e.u) ?? performance.now();
        pend.push((async () => {
          await sleep(Math.max(0, t0 + 250 - performance.now()));
          if (tok !== this.token) return;
          this.animBurst(e);
          if (e.died) {
            await sleep(200);
            await this.animDeath(e.u);
          }
        })());
        continue;
      }
      if (e.t === 'hit') hitAt.set(e.u, performance.now());
      switch (e.t) {
        case 'say':
          await this.say(e.lines);
          break;
        case 'round':
          if (this.def.survive && e.n <= this.def.survive) this.msg(`${e.n}번째 고비`);
          break;
        case 'act': {
          const nextT = evs.slice(i + 1).find((x) => x.t === 'hit' || x.t === 'miss' || x.t === 'rest' || x.t === 'heal' || x.t === 'redirect');
          moved = await this.animAct(e, nextT ? nextT.u || nextT.from : null);
          break;
        }
        case 'hit':
          this.animHit(e);
          await sleep(e.src && e.src.side === 'e' && evs.filter((x) => x.t === 'hit').length > 2 ? 130 : 240);
          if (e.died) await this.animDeath(e.u);
          break;
        case 'miss':
          st.floatText(this.sx(e.u), this.headY(e.u), '빗나감', '#a8b0c0');
          sfx('miss');
          await sleep(200);
          break;
        case 'heal':
          if (e.hp != null) this.setVis(e.u, { hp: e.hp });
          if (e.n > 0) {
            st.floatText(this.sx(e.u), this.headY(e.u), '+' + e.n, '#9ad07a');
            st.burst(this.sx(e.u), this.headY(e.u) + 20, '#c8f0a0', 10, 30, { up: 20, g: -10 });
            sfx('heal');
            await sleep(220);
          }
          break;
        case 'ash':
          st.floatText(this.sx(e.u) + 10, this.headY(e.u) + 10, '재 ' + e.n, '#b8b4c0');
          this.setVis(e.u, { ash: e.n });
          this.setAsh(e.u, e.n, true);
          break;
        case 'consume':
          st.floatText(this.sx(e.u), this.headY(e.u) - 8, '잠식!', '#e8e4f0', true);
          st.burst(this.sx(e.u), this.headY(e.u) + 20, '#6a6670', 24, 50, { up: 30 });
          // 묻어 있던 재가 확 털려 나감
          if (this.actorOf(e.u)?.ash) st.burst(this.sx(e.u), this.headY(e.u) + 24, '#a4a0aa', 16, 45, { up: 20 });
          this.setVis(e.u, { ash: 0 });
          this.setAsh(e.u, 0);
          st.flash('#2a2830', 0.5);
          st.shake(4, 0.3);
          sfx('ash');
          await sleep(380);
          break;
        case 'cleanse':
          st.burst(this.sx(e.u), this.headY(e.u) + 18, '#ffffff', 10, 30, { up: 25, g: -20 });
          this.setVis(e.u, { ash: e.n ?? e.u.ash });
          this.setAsh(e.u, e.n ?? e.u.ash);
          break;
        case 'light':
          // 모인 빛: 새로 찬 칸이 잠깐 반짝이고 작은 소리 (많이 차면 조금 더 크게)
          this.renderLight(e.n > 0 ? e.n : 0);
          if (e.n > 0) sfx(e.n >= 2 ? 'light' : 'lightUp', e.n >= 2 ? 0.6 : 1);
          break;
        case 'rest':
          await this.animRest(e.u);
          break;
        case 'spawn':
          this.placeEnemy(e.u, true);
          st.burst(this.sx(e.u), GROUND - 20, '#4a4650', 20, 40, { up: 20 });
          sfx('whoosh');
          await sleep(300);
          break;
        case 'status':
          if (e.all) {
            // 일행이 건 효과(방패벽 · 장막 …)는 일행 위에, 적이 건 효과는 적 위에
            // 글씨는 무리 한가운데 위에 한 번만(나란히 서 있으면 서로 겹침), 각자에게는 빛 고리
            const L = e.party || e.u.side === 'p' ? B.party() : B.enemies();
            const col = e.u.side === 'e' ? '#f0c060' : '#a8c8ff';
            if (L.length) {
              const xs = L.map((u) => this.sx(u));
              const cx = Math.round((Math.min(...xs) + Math.max(...xs)) / 2);
              st.floatText(cx, Math.min(...L.map((u) => this.headY(u))) - 6, e.text, col);
              for (const u of L) st.ring(this.sx(u), this.headY(u) + 24, col, 16, 0.45);
              // 함께 받은 방패(방패벽 등)는 이때 보이게 (뒤에 맞아서 줄어든 것은 맞는 장면에서)
              for (const u of L) this.setVis(u, { sh: Math.max(this.shown(u).sh, u.st.shield || 0) });
            }
          } else {
            st.floatText(this.sx(e.u), this.headY(e.u), e.text, e.u.side === 'e' ? '#f0c060' : '#a8c8ff');
            this.setVis(e.u, { sh: Math.max(this.shown(e.u).sh, e.u.st.shield || 0) });
          }
          sfx('guard', 0.7);
          await sleep(260);
          break;
        case 'shield':
          this.setVis(e.u, { sh: e.sh ?? (e.u.st.shield || 0) });
          st.ring(this.sx(e.u), this.headY(e.u) + 24, '#a8c8ff', 18, 0.4);
          break;
        case 'delay':
          st.floatText(this.sx(e.u), this.headY(e.u) - 10, '늦춤', '#f0e060');
          break;
        case 'stunned': {
          st.floatText(this.sx(e.u), this.headY(e.u), '기절', '#f0e060');
          sfx('stun');
          await sleep(450);
          break;
        }
        case 'redirect': {
          const a = this.actorOf(e.to), b = this.actorOf(e.from);
          if (a && b) {
            st.floatText(this.sx(e.to), this.headY(e.to) - 8, '수호!', '#f0b860');
            sfx('guard');
            a.x = b.x + 12;
            a.pose = 'guard';
            a.busy = true;
            if (!moved || moved.list.indexOf(a) < 0) {
              moved = moved || { list: [] };
              moved.list.push(a);
            }
          }
          break;
        }
        case 'call':
          st.pillar(this.sx(e.u), '#fff6d0', 0.9);
          st.floatText(this.sx(e.u), this.headY(e.u) - 6, '이름을 부른다', '#fff6d0');
          sfx('light');
          await sleep(500);
          break;
        case 'yield': {
          this.msg(josa(e.u.name, '이', '가') + ' 무릎을 꿇었다');
          const a = this.actorOf(e.u);
          if (a && a.kind === 'char') {
            a.pose = 'kneel';
            a.restPose = 'kneel';
            a.hurtT = 0;
          }
          break;
        }
        case 'revive': {
          this.setVis(e.u, { dead: false });
          const a = this.actorOf(e.u);
          if (a) {
            a.alpha = 1;
            a.restPose = null;
            a.pose = null;
            a.hurtT = 0;
            st.pillar(this.sx(e.u), '#fff6d0', 0.7);
            sfx('light', 0.8);
          }
          st.floatText(this.sx(e.u), this.headY(e.u) - 8, '일어섰다', '#fff6d0');
          await sleep(320);
          break;
        }
        case 'survived':
          break;
        case 'protectFail':
          this.msg('미라가 쓰러졌다…');
          break;
      }
      this.renderParty();
    }
    // 재 흩뿌림 · 그 뒤 쓰러짐까지 다 보이고 나서 제자리로
    await Promise.all(pend);
    if (tok !== this.token) return;
    this.syncVis();
    this.renderParty();
    await this.returnHome(moved);
    this.syncPoses();
    this.renderAll(undefined);
  }

  async animAct(e, tgt) {
    const st = this.g.stage, u = e.u, a = this.actorOf(u);
    this.msg(`${this.B.label(u)} — ${e.name}`);
    if (!a) return null;
    a.busy = true;
    const moved = { list: [a] };
    if (u.side === 'p') {
      if (e.anim === 'item') {
        a.pose = 'cast';
        sfx('item');
        await sleep(250);
      } else if (e.anim === 'cast' || e.anim === 'guard' || e.tgt === 'ally' || e.tgt === 'self' || e.tgt === 'allAllies') {
        a.pose = e.anim === 'guard' ? 'guard' : 'cast';
        sfx(e.anim === 'guard' ? 'guard' : 'light', 0.7);
        st.ring(a.x - st.camX, a.y - 22, e.anim === 'guard' ? '#a8c8ff' : '#fff6d0', 22, 0.4);
        if (e.tgt === 'allEnemies') {
          for (const t of this.B.targetable()) st.pillar(this.sx(t), '#fff0c0', 0.6);
          sfx('light', 0.7);
        }
        await sleep(320);
      } else {
        // 근접: 대상 앞으로 달려감
        let tx;
        if (e.anim === 'sweep' || e.tgt === 'allEnemies') {
          const T = this.B.targetable();
          tx = T.length ? Math.min(...T.map((t) => this.actorOf(t)?.x ?? a.x + 80)) - 30 : a.x + 60;
        } else {
          const ta = tgt && this.actorOf(tgt);
          tx = ta ? ta.x - (tgt.huge ? 60 : tgt.big ? 30 : 22) : a.x + 60;
        }
        a.pose = 'walk1';
        sfx('move', 0.5);
        await this.tween(a, Math.max(a.x, tx), 0.2);
        a.pose = 'atk0';
        if (e.anim === 'lamp') sfx('lampFire'); // 불 소리는 휘두르기 시작할 때 (불길이 지나간 뒤 맞게)
        await sleep(70);
        a.pose = 'atk1';
        if (e.anim !== 'lamp') sfx('slash');
      }
    } else {
      // 적
      const kind = e.kind;
      if (kind === 'atk' || kind === 'heavy') {
        if (kind === 'heavy') {
          a.flashT = 0.15;
          st.shake(2, 0.2);
          await sleep(200);
        }
        const ta = tgt && this.actorOf(tgt);
        const tx = ta && !e.aoe ? Math.min(a.x, ta.x + (u.huge ? 70 : u.big ? 34 : 24)) : a.x - 24;
        if (a.kind === 'char') a.pose = 'walk1';
        await this.tween(a, u.huge ? a.x - 16 : tx, 0.18);
        if (a.kind === 'char') a.pose = 'atk1';
        sfx('slash', 0.8);
      } else if (kind === 'aoe') {
        a.flashT = 0.15;
        if (a.kind === 'char') a.pose = 'cast';
        st.shake(3, 0.35);
        sfx('boom', 0.7);
        const P = this.B.party();
        for (const p of P) st.burst(this.sx(p), GROUND - 20, '#6a6670', 10, 40, { up: 30 });
        await sleep(250);
      } else {
        if (a.kind === 'char') a.pose = 'cast';
        a.flashT = 0.12;
        await sleep(220);
      }
    }
    return moved;
  }

  // 빛에 닿은 재가 흩뿌려짐: 맞은 쪽으로 퍼진 재가 바람에 실려 흩날리고, 그 사이로 등불 불씨 몇 점이 깜박이며 떠오름
  //   더 들어간 피해는 숫자만 (번쩍임 · 고리 · 흔들림 없이)
  animBurst(e) {
    const st = this.g.stage, u = e.u, a = this.actorOf(u);
    if (!a) return;
    const x = this.sx(u), y = this.headY(u) + 18;
    this.setVis(u, { hp: e.hp, sh: e.sh });
    const k = u.big || u.huge ? 1.5 : 1, d = u.side === 'e' ? 1 : -1;
    const ang = (r) => (d > 0 ? r : Math.PI - r);
    st.scatter(x, y, {
      n: Math.round(52 * k), col: ['#f2eef4', '#d6d2dc', '#b4b0bc', '#8e8a96', '#6a6672'], big: 0.25,
      ang: ang(-0.3), spread: 1.7, sp: [30, 110], w: 12 * k, h: [-12 * k, 10 * k],
      drag: 3, g: 20, wx: 20 * d, wob: [4, 10], wf: [3, 6], life: [0.9, 1.5], fk: 1.6,
    });
    st.scatter(x, y, {
      n: Math.round(14 * k), col: ['#ffe2a0', '#ffb860', '#ff8a40'],
      ang: ang(-1.1), spread: 1.8, sp: [20, 70], w: 10 * k, h: [-10 * k, 6 * k],
      drag: 2.2, g: -22, wob: [5, 10], wf: [4, 7], life: [0.8, 1.4], fk: 2, fl: 1,
    });
    const txt = e.absorbed ? (e.dmg ? `${e.dmg} (막음 ${e.absorbed})` : `막음 ${e.absorbed}`) : `${e.dmg}`;
    st.floatText(x + 16, y - 8, txt, '#fff0c8', true);
    sfx('ashBurst');
  }

  animHit(e) {
    const st = this.g.stage, u = e.u, a = this.actorOf(u);
    if (!a) return;
    const x = this.sx(u), y = this.headY(u);
    if (e.immune) {
      st.floatText(x, y, '무효', '#a098a8');
      return;
    }
    // 체력은 맞는 이 순간에 줄어듦 (여러 대면 한 대마다)
    this.setVis(u, { hp: e.hp, sh: e.sh });
    a.flashT = 0.12;
    if (a.kind === 'char' && !u.dead) {
      a.pose = 'hurt';
      a.hurtT = 0.3;
    }
    if (!e.poison && !e.burn && !e.ash) st.slash(x, y + 18, u.side === 'p' ? '#ffb0a0' : '#ffffff', u.side === 'p' ? -1 : 1);
    if (u.shade && !e.poison) st.burst(x, y + 16, '#5a5660', 8, 40, { up: 10 });
    if (e.saved) st.floatText(x, y - 12, '마지막 방패!', '#f0b860');
    const col = e.poison ? '#7ad07a' : e.burn ? '#ff9040' : e.ash ? '#c8c4d0' : u.side === 'p' ? '#ff8a7a' : e.crit ? '#ffe070' : '#ffffff';
    let txt = String(e.dmg);
    if (e.absorbed) txt = e.dmg ? `${e.dmg} (막음 ${e.absorbed})` : `막음 ${e.absorbed}`;
    st.floatText(x + (Math.random() * 8 - 4), y, txt + (e.crit ? '!' : ''), col, e.crit);
    sfx(e.crit ? 'crit' : 'hit', e.poison ? 0.5 : 1);
    // 화면 흔들림: 치명타 · 큰 피해는 크게, 그냥 맞아도 (적을 때려도 일행이 맞아도) 늘 보이게. 독 · 불 · 재로 줄어드는 피해는 흔들지 않음
    if (e.crit || e.dmg > u.maxHp * 0.25) st.shake(3, 0.22);
    else if (!e.poison && !e.burn && !e.ash && e.dmg + (e.absorbed || 0) > 0) st.shake(2, u.side === 'p' ? 0.18 : 0.15);
  }
  async animDeath(u) {
    const st = this.g.stage, a = this.actorOf(u);
    this.setVis(u, { hp: 0, sh: 0, dead: true });
    if (!a) return;
    sfx('death');
    if (u.side === 'p') {
      this.setAsh(u, 0);
      a.pose = 'kneel';
      a.restPose = 'kneel';
      a.alpha = 0.6;
      st.floatText(this.sx(u), this.headY(u) - 8, '쓰러짐', '#ff8a7a');
      await sleep(300);
    } else if (u.boss && a.kind === 'char') {
      // 사람 우두머리는 사라지지 않고 무릎을 꿇음 (전투 뒤 이야기와 같게)
      a.pose = 'kneel';
      a.restPose = 'kneel';
      a.hurtT = 0;
      st.burst(this.sx(u), this.headY(u) + 30, '#8a7a6a', 14, 40, { up: 20 });
      await sleep(320);
    } else {
      a.fade = -2.2;
      st.burst(this.sx(u), this.headY(u) + 20, u.shade ? '#4a4650' : '#8a3a3a', u.huge ? 50 : 22, 60, { up: 30 });
      await sleep(260);
    }
  }
  async animRest(u) {
    const st = this.g.stage, a = this.actorOf(u);
    this.setVis(u, { dead: true });
    if (!a) return;
    sfx('light');
    st.pillar(this.sx(u), '#fff6d0', 1.0);
    st.burst(this.sx(u), this.headY(u) + 20, '#fff6d0', 24, 30, { up: 40, g: -30 });
    st.floatText(this.sx(u), this.headY(u) - 6, '잠들다', '#fff6d0', true);
    a.fade = -1.4;
    await sleep(700);
  }
  async returnHome(moved) {
    if (!moved) return;
    const ps = [];
    for (const a of moved.list) {
      const u = this.B.units.find((x) => 'b:' + x.uid === a.id);
      if (!u) continue;
      a.busy = false;
      if (Math.abs(a.x - u.home) > 1) ps.push(this.tween(a, u.home, 0.22));
      a.pose = u.dead ? 'kneel' : null;
    }
    await Promise.all(ps);
    for (const a of moved.list) a.face = a.id && this.B.units.find((x) => 'b:' + x.uid === a.id)?.side === 'e' ? -1 : 1;
  }
}
