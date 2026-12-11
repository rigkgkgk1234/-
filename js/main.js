// 재의 이름 — 게임 진행: 대본 실행기의 host, 화면 전환, 저장, 타이틀 · 엔딩
import { $, h, esc, sleep, clamp, fmtTime } from './util.js';
import { parseScript, mergeStories, evalCond, compileCond } from './script.js';
import { State, Meta, TRUST, NAMES, ITEMS } from './state.js';
import { VM } from './vm.js';
import { Stage } from './stage.js';
import { UI, josa } from './ui.js';
import { Explore } from './explore.js';
import { Input } from './input.js';
import { BattleView } from './battle.js';
import { SKILLS } from './data/battle.js';
import { SCENES } from './data/scenes.js';
import { STORY_FILES } from './story/index.js';
import { ENDINGS } from './data/endings.js';
import { initAudio, suspendAudio, setVolumes, playMusic, playAmb, sfx } from './audio.js';
import { GROUND, W } from './bg.js';
import { warm } from './art.js';

const VERSION = '1.0.0';
const CH_TITLES = [
  ['서장', '재가 내리는 밤'],
  ['1장', '잿빛 숲'],
  ['2장', '소금 나루'],
  ['3장', '무너진 수도원'],
  ['4장', '회색 속으로'],
  ['5장', '등불의 도시'],
];

class Game {
  constructor() {
    this.meta = new Meta();
    this.state = new State();
    this.stage = new Stage($('#cv'));
    this.ui = new UI(this);
    this.input = new Input((e) => this.key(e));
    this.explore = new Explore(this);
    this.battleView = new BattleView(this);
    const parsed = STORY_FILES.map(([file, src]) => parseScript(src, file));
    for (const p of parsed) for (const e of p.errors) console.warn('대본 오류', e);
    this.story = mergeStories(parsed);
    this.vm = new VM(this.story, this.state, this);
    this.scriptRunning = false;
    this.autoBattle = false;
    this.followersOn = true;
    this.black = false;
    this.onTitle = true;
    this.lastCheckpoint = null;
    this.stage.overlays.push((g, t) => this.explore.drawMarks(g, t));
    this.applySettings();
    this.bindSystem();
  }

  // ───── 기본 ─────
  sceneDef(id) {
    const S = SCENES[id];
    if (!S) {
      console.warn('없는 장면', id);
      return SCENES.dock;
    }
    return S;
  }
  busy() {
    return this.scriptRunning || this.ui.modalOpen() || this.battleView.active || this.onTitle || !!this.ui.choice;
  }
  skillName(id) {
    return SKILLS[id] ? SKILLS[id].name : id;
  }
  applySettings() {
    const S = this.meta.settings;
    setVolumes(S.music, S.sfx);
    document.body.classList.toggle('plainfont', S.font === 'plain');
    this.stage.shakeOn = S.shake;
    this.ui.layout();
  }

  bindSystem() {
    const unlock = () => initAudio();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        suspendAudio(true);
        this.meta.flushRead();
        this.meta.save();
      } else suspendAudio(false);
    });
    window.addEventListener('pagehide', () => {
      this.meta.flushRead();
      this.meta.save();
    });
    setInterval(() => this.meta.flushRead(), 8000);
    // 안드로이드 뒤로 가기
    const cap = window.Capacitor;
    if (cap && cap.Plugins && cap.Plugins.App) {
      cap.Plugins.App.addListener('backButton', () => this.back());
      if (cap.Plugins.StatusBar) cap.Plugins.StatusBar.hide().catch(() => {});
    } else {
      history.pushState({ g: 1 }, '');
      window.addEventListener('popstate', () => {
        history.pushState({ g: 1 }, '');
        this.back();
      });
    }
    if (!cap && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
    if (!('ontouchstart' in window) && !navigator.maxTouchPoints) document.body.classList.add('nomobile');
  }
  back() {
    if (this.ui.closeModal()) return;
    if (this.ui.closeNote) return this.ui.closeNote();
    if (this.onTitle) {
      const cap = window.Capacitor;
      if (cap && cap.Plugins && cap.Plugins.App) cap.Plugins.App.exitApp();
      return;
    }
    this.openMenu();
  }

  key(e) {
    const k = e.key;
    if (this.ui.modalOpen()) {
      if (k === 'Escape') {
        if (this.ui.closeNote) this.ui.closeNote();
        else this.ui.closeModal();
        return true;
      }
      if ((k === 'Enter' || k === ' ') && this.ui.closeNote) {
        this.ui.closeNote();
        return true;
      }
      return false;
    }
    if (this.onTitle) return false;
    if (this.ui.choice) return this.ui.choiceKey(e);
    if (this.battleView.key(e)) return true;
    if (k === 'Escape') {
      this.openMenu();
      return true;
    }
    if (this.ui.wait || this.ui.typing) {
      if (k === ' ' || k === 'Enter' || k === 'z' || k === 'Z') {
        this.ui.advance();
        return true;
      }
      return false;
    }
    if (!this.scriptRunning) return this.explore.key(e);
    return false;
  }

  // ───── 대본 실행 ─────
  async runScript(label, pos = null) {
    if (this.scriptRunning) return;
    this.scriptRunning = true;
    $('#walkpad').classList.add('hidden');
    let reason;
    try {
      reason = await this.vm.run(label, pos);
    } catch (err) {
      console.error(err);
      reason = 'error';
      this.ui.toast({ type: 'text', text: '대본 오류: ' + err.message });
    }
    this.scriptRunning = false;
    this.ui.hideDialog();
    await this.ensureVisible();
    if (reason === 'gameover') return this.toTitle();
    if (reason === 'ending' || reason === 'title') return;
    if (this.explore.active) {
      this.explore.refresh();
      this.ui.hud(true);
      $('#walkpad').classList.remove('hidden');
    } else if (reason !== 'explore') {
      console.warn('대본이 갈 곳 없이 끝남:', label);
    }
  }
  async ensureVisible() {
    if (this.black) {
      this.black = false;
      await this.ui.fade(false, 500);
    }
  }

  // VM host
  async say(n) {
    await this.ensureVisible();
    await this.ui.say(n);
  }
  async note(n) {
    await this.ensureVisible();
    this.ui.hideDialog();
    await this.ui.note(n.title, n.text);
  }
  async choose(n, opts) {
    await this.ensureVisible();
    return this.ui.choose(n, opts);
  }
  choiceMade() {}
  toast(t) {
    this.ui.toast(t);
  }
  partyChanged() {
    if (this.explore.active) this.explore.placeFollowers(false);
  }
  lookChanged(id) {
    const a = this.stage.actors.get(id);
    if (a) a.look = this.state.look[id] || id;
  }
  async nameGained(id) {
    if (!this.meta.namesSeen.includes(id)) {
      this.meta.namesSeen.push(id);
      this.meta.save();
    }
  }
  async battle(id) {
    await this.ensureVisible();
    this.ui.hideDialog();
    const res = await this.battleView.run(id);
    return res;
  }
  checkpoint(pos, label) {
    this.lastCheckpoint = { state: this.state.snapshot(), pos, label };
    this.autosave();
  }
  async chapter(n, pos) {
    const [a, b] = CH_TITLES[n] || ['', ''];
    const snap = { state: this.state.snapshot(), pos, label: this.vm.label };
    this.meta.chapters[n] = snap;
    this.meta.save();
    this.lastCheckpoint = snap;
    this.autosave();
    this.ui.hideDialog();
    this.ui.hud(false);
    this.stage.clearActors();
    if (!this.black) await this.ui.fade(true, 600);
    this.black = true;
    await this.ui.card(a, b, 3.4);
  }

  autosave() {
    const d = this.saveData();
    if (d) {
      this.meta.saves.auto = d;
      this.meta.save();
    }
  }
  saveData() {
    const S = this.state;
    const base = { chapter: S.chapter, place: this.stage.scene ? this.stage.scene.name || '' : '', playtime: Math.round(S.playtime), time: Date.now() };
    if (this.explore.active && !this.scriptRunning) return { ...base, state: S.snapshot(), explore: { ...S.scene } };
    if (this.lastCheckpoint) return { ...base, chapter: this.lastCheckpoint.state.chapter, state: this.lastCheckpoint.state, pos: this.lastCheckpoint.pos, label: this.lastCheckpoint.label, playtime: Math.round(S.playtime) };
    return null;
  }
  saveTo(slot) {
    const d = this.saveData();
    if (!d) return;
    this.meta.saves[slot] = d;
    this.meta.save();
  }
  async loadFrom(slot) {
    const d = this.meta.saves[slot];
    if (!d) return;
    await this.startFrom(d);
  }
  async startFrom(d) {
    this.vm.stop('title');
    this.ui.closeModal();
    await this.ui.fade(true, 500);
    this.resetView();
    const pt = d.playtime || 0;
    this.state.restore(d.state);
    this.state.playtime = Math.max(pt, this.state.playtime || 0);
    this.onTitle = false;
    this.ui.screen(null);
    this.black = true;
    // 실행 중인 대본이 멈출 때까지 기다림
    for (let i = 0; i < 50 && this.scriptRunning; i++) await sleep(30);
    this.scriptRunning = false;
    if (d.explore) {
      this.lastCheckpoint = null;
      this.cmdExplore([d.explore.id, d.explore.x, d.explore.face]);
      await this.ensureVisible();
    } else {
      this.lastCheckpoint = { state: d.state, pos: d.pos, label: d.label };
      this.runScript(d.label, d.pos);
    }
  }
  resetView() {
    this.explore.active = false;
    this.ui.hideDialog();
    this.ui.hud(false);
    this.ui.setCounter('');
    $('#choices').classList.add('hidden');
    this.ui.choice = null;
    this.ui.wait = null;
    this.ui.typing = null;
    this.ui.backlog = [];
    this.battleView.cleanup();
    this.stage.clearActors();
    this.stage.filter = null;
    $('#walkpad').classList.add('hidden');
  }

  // ───── 관계 상태 (여정의 기록) ─────
  relStatus(id) {
    const S = this.state, v = S.get(id);
    if (id === 'mira') {
      const t = v >= 8 ? '이안을 온전히 믿는다. "오빠"라고 부르는 일이 잦아졌다.' : v >= 6 ? '이안에게 마음을 열었다. 두려움을 털어놓기 시작했다.' : v >= 4 ? '이안을 믿고 싶어 한다. 하지만 아직 조심스럽다.' : v >= 2 ? '이안이 자신을 짐짝처럼 여긴다고 느낀다.' : '이안에게 마음을 닫았다.';
      return { text: t, expr: v >= 6 ? 'smile' : v >= 3 ? 'neutral' : 'sad', tag: S.get('mira_weak') ? '지침' : '' };
    }
    if (id === 'bran') {
      if (S.get('bran_dead')) return { text: '이안의 곁에서 마지막까지 싸웠다.', tag: '전사', expr: 'sad' };
      if (S.get('bran_spared')) return { text: '탑의 계단에서 이안과 칼을 맞댔다. 그리고 길을 비켰다.', tag: '계단', expr: 'sad' };
      if (S.get('bran_state') === 'left') return { text: '이안과 다른 길을 택했다. 기사단의 맹세를 지키러 떠났다.', tag: '떠남', expr: 'serious' };
      const t = v >= 8 ? '이안을 다시 전우로 여긴다. 등을 맡길 수 있다.' : v >= 5 ? '팔 년 전의 일을 묻어 두기로 한 듯하다.' : v >= 3 ? '이안을 지켜보고 있다. 아직 판단을 미뤘다.' : '이안을 탈영병으로만 본다.';
      return { text: t, expr: v >= 6 ? 'soft' : 'serious', tag: S.get('bran_state') === 'wavering' ? '흔들림' : S.get('bran_state') === 'ally' ? '동지' : '' };
    }
    if (id === 'serin') {
      const f = S.get('serin_fate');
      if (!f) return null;
      if (f === 'dead') return { text: '잿빛 숲에서 이안의 손에 죽었다.', tag: '죽음', expr: 'sad' };
      if (S.get('serin_left')) return { text: '불의 방에서 끝내 이안의 선택을 등지고 떠났다.', tag: '떠남', expr: 'sad' };
      if (!S.get('p_serin') && f === 'released' && !S.get('serin_joined')) return { text: '숲에서 풀려나 사라졌다. 어디선가 지켜보고 있을지도 모른다.', tag: '떠남', expr: 'smirk' };
      const t = v >= 7 ? '이안 일행을 동료라 부른다. 웃는 얼굴이 늘었다.' : v >= 4 ? '이안 일행과 함께 걷는다. 여전히 날이 서 있지만.' : v >= 2 ? '경계를 풀지 않는다. 언제든 칼을 뽑을 수 있다.' : '이안 일행을 원수로 여긴다.';
      return { text: t, expr: v >= 6 ? 'smile' : 'serious', tag: S.get('serin_hostile') ? '적대' : '' };
    }
    return null;
  }
  extraStatus() {
    const S = this.state, out = [];
    if (S.get('corwin_dead')) out.push({ name: '코윈', text: '소금 나루의 등불이 되었다.' });
    else if (S.chapter >= 1) out.push({ name: '코윈', text: S.get('corwin_wounded') && !S.get('corwin_healed') ? '숲에서 입은 상처가 깊다.' : '대장을 따르는 젊은 기사. 아직 살아 있다.' });
    if (S.get('godwin_exposed')) out.push({ name: '고드윈', text: '제비뽑기를 속인 일이 마을에 알려졌다.' });
    else if (S.get('godwin_owes')) out.push({ name: '고드윈', text: '이안에게 약점을 잡혔다. 기사 휘장을 내주었다.' });
    if (S.get('kas_ally')) out.push({ name: '카스', text: '재의 손과 손을 잡았다. 그의 계획이 무엇이든.' });
    else if (S.get('kas_hostile')) out.push({ name: '카스', text: '재의 손은 이제 이안 일행을 노린다.' });
    if (S.get('varek_yield')) out.push({ name: '바렉', text: '딸의 편지를 읽고, 등불의 방 문을 열어 두었다.' });
    else if (S.get('varek_doubt')) out.push({ name: '바렉', text: '흔들렸지만, 대감시관의 자리를 내려놓지 못했다.' });
    if (S.get('petro_exposed')) out.push({ name: '페트로', text: '숨겨 둔 잉걸이 드러나 소금 나루 사람들 앞에 섰다.' });
    return out;
  }

  // ───── 명령 ─────
  actorId(id) {
    if (this.stage.actors.has(id)) return id;
    if (this.stage.actors.has('o:' + id)) return 'o:' + id;
    return id;
  }
  parseOpts(argv) {
    const o = {}, pos = [];
    for (const a of argv) {
      const m = a.match(/^(\w+)=(.*)$/);
      if (m) o[m[1]] = m[2];
      else pos.push(a);
    }
    return [pos, o];
  }
  num(v, def) {
    if (v === undefined || v === '') return def;
    if (v === 'left') return -1;
    if (v === 'right') return 1;
    const n = parseFloat(v);
    return isNaN(n) ? def : n;
  }
  interp(t) {
    return t.replace(/\{([^}]+)\}/g, (_, e) => {
      try {
        return String(compileCond(e.trim())((id) => this.state.get(id)));
      } catch {
        return '';
      }
    });
  }

  cmdExplore(a) {
    const [id, x, face] = a;
    this.ui.hideDialog();
    this.explore.enter(id, this.num(x, 100), this.num(face, 1));
    const S = this.sceneDef(id);
    if (S.music) playMusic(S.music);
    playAmb(S.amb || 'off');
    $('#walkpad').classList.toggle('hidden', false);
    this.autosaveSoon = true;
  }

  async cmd(n) {
    const st = this.stage, ui = this.ui, S = this.state;
    const [a, o] = this.parseOpts(n.argv);
    switch (n.name) {
      case 'scene': {
        // 장면 전환: 화면을 가리고 새 장면을 깔아 둔다. 다음 대사나 'show'에서 밝아진다.
        const S2 = this.sceneDef(a[0]);
        this.explore.active = false;
        ui.hud(false);
        $('#walkpad').classList.add('hidden');
        if (!this.black && o.fade !== 'no') {
          ui.hideDialog();
          await ui.fade(true, this.num(o.ms, 500));
          this.black = true;
        }
        st.clearActors();
        st.setScene(S2, this.num(a[1], 0));
        st.camFollow = null;
        st.extraLights = [];
        if (S2.music && o.music !== 'keep') playMusic(S2.music);
        playAmb(S2.amb || 'off');
        ui.setPlace(S2.name || '');
        S.scene = { id: a[0], x: 0, face: 1 };
        break;
      }
      case 'show':
        await this.ensureVisible();
        break;
      case 'explore':
        this.cmdExplore(a);
        await this.ensureVisible();
        if (this.autosaveSoon) {
          this.autosaveSoon = false;
          // 탐색 진입 시점 자동 저장
          setTimeout(() => !this.scriptRunning && this.explore.active && this.autosave(), 50);
        }
        break;
      case 'tutorial': {
        const T = {
          explore: ['돌아다니기', '화면을 누르거나 ◀ ▶ (키보드 ← →)로 걷습니다.\n\n반짝이는 표시가 있는 사람이나 물건 가까이 가면 *대화 · 조사* 단추가 나타납니다.\n\n화면 끝의 화살표는 다른 곳으로 가는 길입니다. 떠나기 전에 충분히 둘러보세요. *어떤 일은 다시 돌아올 수 없습니다.*'],
          choice: ['선택', '이 이야기의 선택은 되돌릴 수 없습니다. 누군가는 당신의 선택을 *기억*합니다.\n\n🔒 표시가 붙은 선택지는 지금은 고를 수 없습니다. 무엇이 부족한지 적혀 있으니, 다음에는 다른 길을 걸어 보세요.\n\n☰ 메뉴의 *여정의 기록*에서 동료들의 마음과 지금까지의 선택을 볼 수 있습니다.'],
          timed: ['시간 제한', '어떤 순간에는 망설일 시간이 없습니다. 막대가 다 줄어들면 *망설인 채로* 지나갑니다.'],
        }[a[0]];
        if (T && !this.meta.seenTutorial['t_' + a[0]]) {
          this.meta.seenTutorial['t_' + a[0]] = 1;
          this.meta.save();
          await this.ensureVisible();
          ui.hideDialog();
          await ui.note(T[0], T[1]);
        }
        break;
      }
      case 'actor': {
        const id = a[0];
        const ex = st.actors.get(this.actorId(id));
        const kind = o.kind || (ex ? ex.kind : 'char');
        const look = o.look || (ex ? ex.look : S.look[id] || id);
        const A = st.actor(ex ? ex.id : id, {
          look, kind,
          x: a[1] !== undefined ? this.num(a[1], 0) : ex ? ex.x : 0,
          face: a[2] !== undefined ? this.num(a[2], 1) : ex ? ex.face : 1,
          y: GROUND + this.num(o.dy, ex ? ex.y - GROUND : 0),
          pose: o.pose ? (o.pose === 'none' ? null : o.pose) : ex ? ex.pose : null,
          alpha: this.num(o.alpha, ex ? ex.alpha : 1),
          z: this.num(o.z, ex ? ex.z : 5),
          visible: true,
        });
        if (o.light) A.light = o.light === 'off' ? false : undefined;
        if (o.lightR) A.lightR = this.num(o.lightR, 70);
        if (o.fade === 'in') {
          A.alpha = 0;
          A.fade = 1.2;
        }
        break;
      }
      case 'move': {
        const id = this.actorId(a[0]);
        const A = st.actors.get(id);
        if (!A) break;
        const sp = this.num(o.speed, a[2] ? this.num(a[2], 62) : 62);
        // ~30 / ~-30 은 지금 자리에서 상대 이동
        const x = a[1] && a[1][0] === '~' ? A.x + parseFloat(a[1].slice(1)) : this.num(a[1], A.x);
        A.pose = o.pose || null;
        const p = st.walkTo(id, x, sp);
        if (o.wait !== 'no') {
          await this.ensureVisible();
          await p;
          if (o.face) A.face = this.num(o.face, A.face);
        }
        break;
      }
      case 'face': {
        const A = st.actors.get(this.actorId(a[0]));
        if (!A) break;
        const t = st.actors.get(this.actorId(a[1]));
        A.face = t ? (t.x >= A.x ? 1 : -1) : this.num(a[1], 1);
        break;
      }
      case 'pose': {
        const A = st.actors.get(this.actorId(a[0]));
        if (A) A.pose = !a[1] || a[1] === 'none' ? null : a[1];
        break;
      }
      case 'hide': {
        const id = this.actorId(a[0]);
        const A = st.actors.get(id);
        if (!A) break;
        if (o.fade === 'no' || !A.alpha) st.removeActor(id);
        else {
          A.fade = -1.5;
          await sleep(o.wait === 'no' ? 0 : 650);
          if (o.wait !== 'no') st.removeActor(id);
        }
        break;
      }
      case 'look': // VM이 처리 (여기 오지 않음)
        break;
      case 'emote':
        st.emote(this.actorId(a[0]), a[1] || '!', this.num(a[2], 1.6));
        sfx(a[1] === '!' ? 'tick' : 'blip', 0.6);
        break;
      case 'cam': {
        await this.ensureVisible();
        const dur = this.num(a[1], 1.2);
        if (a[0] === 'follow') {
          st.camFollow = this.actorId(a[1] || 'ian');
          break;
        }
        st.camFollow = null;
        const A = st.actors.get(this.actorId(a[0]));
        const x = A ? A.x - W / 2 : this.num(a[0], 0);
        if (o.wait === 'no') st.panTo(x, dur);
        else await st.panTo(x, dur);
        break;
      }
      case 'music':
        playMusic(a[0] === 'off' ? null : a[0]);
        break;
      case 'amb':
        playAmb(a[0] || 'off');
        break;
      case 'sfx':
        sfx(a[0], this.num(a[1], 1));
        break;
      case 'fade':
        ui.hideDialog();
        if (a[0] === 'out') {
          await ui.fade(true, this.num(a[1], 700));
          this.black = true;
        } else {
          this.black = false;
          await ui.fade(false, this.num(a[1], 700));
        }
        break;
      case 'flash':
        st.flash(a[0] || '#ffffff', this.num(a[1], 0.8));
        break;
      case 'shake':
        st.shake(this.num(a[0], 3), this.num(a[1], 0.4));
        break;
      case 'wait':
        await this.ensureVisible();
        ui.hideDialog();
        await sleep(this.num(a[0], 1) * 1000);
        break;
      case 'title': {
        ui.hideDialog();
        const [t, s] = n.args.split(' / ');
        await ui.card(t, s || '', this.num(o.dur, 3));
        break;
      }
      case 'filter':
        st.filter = a[0] === 'none' ? null : a[0];
        break;
      case 'weather':
        st.weather = a[0] === 'none' ? null : a[0];
        if (st.weather) for (let i = 0; i < 60; i++) st.spawnWeather(true);
        else st.parts = st.parts.filter((p) => !p.weather);
        break;
      case 'dark':
        if (a[0] === 'reset') {
          st.darkOverride = null;
          st.darkAdd = 0;
        } else if (a[0][0] === '+' || a[0][0] === '-') st.darkAdd = parseFloat(a[0]);
        else st.darkOverride = parseFloat(a[0]);
        break;
      case 'light': {
        // @light 등불id off|on|dim 0.4
        const id = a[0];
        if (a[1] === 'off') st.hidden.add(id);
        else if (a[1] === 'on') {
          st.hidden.delete(id);
          st.dimmed.delete(id);
        } else if (a[1] === 'dim') st.dimmed.set(id, this.num(a[2], 0.5));
        break;
      }
      case 'vfx': {
        await this.ensureVisible();
        const A = st.actors.get(this.actorId(a[1]));
        const x = A ? A.x - st.camX : this.num(a[1], 240);
        const y = A ? A.y - 26 : 120;
        if (a[0] === 'pillar') st.pillar(x, a[2] || '#fff6d0', this.num(a[3], 0.9));
        else if (a[0] === 'burst') st.burst(x, y, a[2] || '#fff6d0', 24, 50, { up: 30, g: -20 });
        else if (a[0] === 'ash') st.burst(x, y, '#5a5660', 30, 50, { up: 20 });
        else if (a[0] === 'ring') st.ring(x, y, a[2] || '#fff6d0', 30, 0.6);
        break;
      }
      case 'followers':
        S.v._followers = a.length ? a.join(',') : 'on';
        if (this.explore.active) this.explore.placeFollowers(true);
        break;
      case 'hud':
        ui.hud(a[0] !== 'off');
        break;
      case 'counter':
        ui.setCounter(a[0] === 'off' ? '' : this.interp(n.args));
        break;
      case 'place':
        ui.setPlace(n.args);
        break;
      case 'save':
        this.autosave();
        break;
      case 'ending':
        await this.showEnding(a[0]);
        break;
      case 'refresh':
        if (this.explore.active) this.explore.refresh();
        break;
      default:
        console.warn('모르는 명령', n.name, n.at);
    }
  }

  // ───── 엔딩 ─────
  async showEnding(code) {
    const E = ENDINGS[code];
    const M = this.meta, S = this.state;
    const first = !M.endings[code];
    M.endings[code] = M.endings[code] || { time: Date.now(), playtime: Math.round(S.playtime) };
    M.runs++;
    for (const id of S.names) if (!M.namesSeen.includes(id)) M.namesSeen.push(id);
    delete M.saves.auto;
    M.save();
    this.explore.active = false;
    this.ui.hud(false);
    this.ui.hideDialog();
    playMusic(E.music || 'memory');
    if (!this.black) await this.ui.fade(true, 900);
    this.black = true;
    const box = h('div', { class: 'box' });
    const scr = h('div', { class: 'scr ending' }, box);
    this.ui.screen(scr);
    await this.ui.fade(false, 600);
    this.black = false;
    // 엔딩 제목
    const found = Object.keys(M.endings).length;
    box.append(h('div', { class: 'en', text: `엔딩 ${E.no} / ${Object.keys(ENDINGS).length}` }), h('div', { class: 'et', text: E.title }), h('div', { class: 'en', text: E.sub }));
    await sleep(1600);
    // 선택의 기록
    const sum = h('div', { class: 'sum' });
    const CH = ['서장', '1장', '2장', '3장', '4장', '5장', '종장'];
    sum.append(h('h3', { text: '당신이 걸어온 길' }));
    for (const l of S.log) sum.append(h('div', { class: 'logline', html: `<span class="ch">${CH[l.ch] || ''}</span>${this.ui.formatText(l.text)}` }));
    sum.append(h('h3', { text: '동료들' }));
    for (const id of ['mira', 'bran', 'serin']) {
      const r = this.relStatus(id);
      if (r) sum.append(h('div', { class: 'logline', html: `<span class="who">${TRUST[id]}</span> ${esc(r.text)}` }));
    }
    for (const e of this.extraStatus()) sum.append(h('div', { class: 'logline', html: `<span class="who">${esc(e.name)}</span> ${esc(e.text)}` }));
    sum.append(h('h3', { text: '이름의 책' }));
    sum.append(h('div', { class: 'logline', text: S.names.length ? S.names.map((id) => NAMES[id].name).join(' · ') + ` — ${S.names.length}개의 이름을 불렀다.` : '아무의 이름도 부르지 못했다.' }));
    if (S.rested) sum.append(h('div', { class: 'logline', text: `잠재운 재그림자: ${S.rested}` }));
    sum.append(h('h3', { text: '기록' }));
    sum.append(h('div', { class: 'logline', text: `플레이 시간 ${fmtTime(S.playtime)} · 찾은 엔딩 ${found} / ${Object.keys(ENDINGS).length}${first ? ' · 새 엔딩!' : ''}` }));
    const hints = Object.entries(ENDINGS).filter(([k]) => !M.endings[k]);
    if (hints.length) {
      sum.append(h('h3', { text: '아직 가 보지 않은 길' }));
      for (const [, e] of hints) sum.append(h('div', { class: 'logline', text: '— ' + e.hint }));
    }
    box.append(sum);
    box.append(h('button', { class: 'btn', style: { marginTop: '1.2em' }, text: '타이틀로', onclick: () => (sfx('confirm'), this.toTitle()) }));
  }

  // ───── 메뉴 ─────
  openMenu() {
    if (this.onTitle || this.ui.modalOpen()) return;
    sfx('click');
    const body = h('div', {});
    const btn = (t, fn, dis) => body.append(h('button', { class: 'btn', text: t, disabled: !!dis, onclick: () => (sfx('click'), fn()) }));
    btn('이어서 하기', () => this.ui.closeModal());
    btn('여정의 기록', () => (this.ui.closeModal(), this.ui.openJournal()));
    btn('대사 기록', () => (this.ui.closeModal(), this.ui.openBacklog()));
    btn('저장하기', () => (this.ui.closeModal(), this.ui.openSaves('save')), !this.saveData());
    btn('불러오기', () => (this.ui.closeModal(), this.ui.openSaves('load')));
    btn('설정', () => (this.ui.closeModal(), this.ui.openSettings()));
    btn('타이틀로', async () => {
      this.ui.closeModal();
      if (await this.ui.confirm('타이틀로 돌아갈까요? 저장하지 않은 진행은 마지막 자동 저장 지점부터 이어집니다.')) this.toTitle();
    });
    const sv = this.explore.active && !this.scriptRunning ? '지금 이 자리에서 저장됩니다.' : '대화 중에는 마지막 기록 지점이 저장됩니다.';
    body.append(h('p', { style: { fontSize: '0.75em', color: 'var(--dim)', margin: '0.6em 0 0' }, text: `${CH_TITLES[this.state.chapter]?.join(' — ') || ''} · ${fmtTime(this.state.playtime)} · ${sv}` }));
    this.ui.openModal('메뉴', body);
  }

  // ───── 타이틀 ─────
  async toTitle() {
    this.vm.stop('title');
    await this.ui.fade(true, 500);
    this.resetView();
    this.onTitle = true;
    this.lastCheckpoint = null;
    this.meta.save();
    const st = this.stage;
    st.setScene(this.sceneDef('title'), 0);
    st.actor('mira', { look: 'mira', x: 300, face: -1, y: GROUND, z: 5, pose: null });
    st.actor('ian', { look: 'ian', x: 272, face: 1, y: GROUND, z: 4, pose: null, light: false });
    st.camFollow = null;
    playMusic('title');
    playAmb('water');
    const M = this.meta;
    const menu = h('div', { class: 'menu' });
    const add = (t, fn, sub) => menu.append(h('button', { class: 'btn', onclick: () => (sfx('confirm'), fn()) }, t, sub ? h('small', { text: sub }) : ''));
    if (M.saves.auto) add('이어하기', () => this.startFrom(M.saves.auto), `${CH_TITLES[M.saves.auto.chapter]?.join(' — ') || ''} · ${fmtTime(M.saves.auto.playtime || 0)}`);
    add('새로 시작', () => this.newGame());
    if (Object.keys(M.chapters).length > 1) add('장 선택', () => this.chapterSelect());
    if (['s1', 's2', 's3'].some((k) => M.saves[k])) add('불러오기', () => this.ui.openSaves('load'));
    add('엔딩 목록', () => this.endingList());
    add('설정', () => this.ui.openSettings());
    const found = Object.keys(M.endings).length;
    const scr = h('div', { class: 'scr title' },
      h('div', { class: 'logo', text: '재의 이름' }),
      h('div', { class: 'sub', text: found ? `찾은 엔딩 ${found} / ${Object.keys(ENDINGS).length}` : '등불 시종을 왕도로 데려가는 이야기' }),
      menu,
      h('div', { class: 'ver', text: 'v' + VERSION })
    );
    this.ui.screen(scr);
    this.black = false;
    await this.ui.fade(false, 700);
  }

  newGame() {
    const body = h('div', {});
    const opt = (k, t, d) => body.append(h('button', { class: 'btn', onclick: () => {
      sfx('confirm');
      this.meta.settings.diff = k;
      this.meta.save();
      this.ui.closeModal();
      this.begin();
    } }, t, h('small', { text: d })));
    opt('story', '이야기', '전투가 쉬워집니다. 이야기와 선택에 집중하고 싶다면.');
    opt('normal', '보통', '기술과 순서를 생각하며 싸워야 합니다. 권장.');
    opt('hard', '어려움', '적이 강하고 빛이 부족합니다. 모든 기술을 써야 합니다.');
    body.append(h('p', { style: { fontSize: '0.75em', color: 'var(--dim)' }, text: '난이도는 설정에서 언제든 바꿀 수 있습니다. 이야기는 약 2시간입니다.' }));
    this.ui.openModal('난이도', body);
  }
  async begin(label = 'start') {
    await this.ui.fade(true, 700);
    this.resetView();
    this.state.reset(this.meta.settings.diff);
    this.onTitle = false;
    this.ui.screen(null);
    this.black = true;
    this.lastCheckpoint = null;
    this.runScript(label);
  }
  chapterSelect() {
    const body = h('div', {});
    for (const [n, d] of Object.entries(this.meta.chapters).sort((a, b) => a[0] - b[0])) {
      const [a, b] = CH_TITLES[n] || ['', ''];
      body.append(h('button', { class: 'btn', onclick: () => (sfx('confirm'), this.startFrom({ ...d, playtime: d.state.playtime })) }, `${a} — ${b}`, h('small', { text: '그 장을 처음 시작했을 때의 선택을 그대로 이어받습니다.' })));
    }
    this.ui.openModal('장 선택', body);
  }
  endingList() {
    const M = this.meta, body = h('div', {});
    for (const [k, e] of Object.entries(ENDINGS)) {
      const got = M.endings[k];
      body.append(h('div', { class: 'namecard' }, h('span', { class: 'nm', text: got ? `${e.no}. ${e.title}` : `${e.no}. ？？？` }), h('div', { class: 'tx', text: got ? e.sub : '단서: ' + e.hint })));
    }
    const ns = M.namesSeen.length;
    body.append(h('div', { class: 'logline', text: `지금까지 들은 이름: ${ns} / ${Object.keys(NAMES).length}` }));
    this.ui.openModal('엔딩 목록', body);
  }

  // ───── 주 반복 ─────
  start() {
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.stage.update(dt);
      this.battleView.update(dt);
      this.ui.update(dt);
      this.explore.update(dt);
      this.stage.render();
      if (!this.onTitle) this.state.playtime += dt;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}

// 시작
async function boot() {
  try {
    await Promise.race([document.fonts.load('11px Galmuri11'), sleep(2500)]);
  } catch {}
  const G = new Game();
  window.__game = G;
  // 자주 쓰는 초상화를 미리 그려 둠
  warm(['ian', 'mira', 'mira0', 'bran']);
  G.start();
  $('#loading').remove();
  await G.toTitle();
  // 개발용: #play=라벨 로 바로 시작
  const m = location.hash.match(/play=([\w]+)/);
  if (m) G.begin(m[1]);
}
boot();
