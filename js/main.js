// 재의 이름 — 게임 진행: 대본 실행기의 host, 화면 전환, 저장, 타이틀 · 엔딩
import { $, h, esc, sleep, clamp, fmtTime } from './util.js';
import { parseScript, mergeStories, evalCond, compileCond } from './script.js';
import { State, Meta, TRUST, NAMES, ITEMS, SAVE_SLOTS } from './state.js';
import { VM } from './vm.js';
import { Stage } from './stage.js';
import { UI, josa } from './ui.js';
import { Explore } from './explore.js';
import { Input } from './input.js';
import { BattleView } from './battle.js';
import { joinScreen, growScreen } from './levelup.js';
import { SKILLS } from './data/battle.js';
import { SCENES } from './data/scenes.js';
import { SPEAKERS } from './data/looks.js';
import { STORY_FILES } from './story/index.js';
import { ENDINGS } from './data/endings.js';
import { initAudio, suspendAudio, setVolumes, playMusic, playAmb, sfx, touchSound, currentMusic, currentAmb } from './audio.js';
import { GROUND, W } from './bg.js';
import { warm } from './art.js';

const VERSION = '1.0.0';
const CH_TITLES = [
  ['서장', '재가 내리는 밤'],
  ['1장', '잿빛 숲'],
  ['2장', '소금 나루'],
  ['3장', '무너진 수도원'],
  ['4장', '회색 속의 이름들'],
  ['5장', '등불의 도시'],
];

class Game {
  constructor() {
    this.meta = new Meta();
    this.state = new State();
    this.stage = new Stage($('#cv'), $('#hi'));
    this.ui = new UI(this);
    this.stage.view = () => this.ui.viewRange();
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
    // 저장할 지점: 지금 보고 있는 대사 · 선택지 · 전투의 시작 (resume)
    // 그리고 대본이 바뀌어 그 줄을 찾지 못할 때 돌아갈 마지막 기록 지점 · 탐색 지점 (base)
    this.resume = null;
    this.base = null;
    this.runTok = 0;
    this.stage.propCond = (w) => this.vm.cond(w);
    this.stage.overlays.push((g, t) => this.explore.drawMarks(g, t));
    this.stage.uiMarks.push((g, t, camX) => this.explore.drawWalkMark(g, t, camX));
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
    return this.scriptRunning || this.loading || this.ui.modalOpen() || this.battleView.active || this.onTitle || this.onEnding || !!this.ui.choice;
  }
  skillName(id) {
    return SKILLS[id] ? SKILLS[id].name : id;
  }
  applySettings() {
    const S = this.meta.settings;
    setVolumes(S.music, S.sfx, S.voice);
    document.body.classList.toggle('plainfont', S.font === 'plain');
    this.stage.shakeOn = S.shake;
    this.ui.layout();
  }

  bindSystem() {
    const cap = window.Capacitor;
    // 켜자마자 소리: 앱은 화면을 누르기 전에도 소리를 낼 수 있게 해 두었으므로 바로 켬.
    // 브라우저가 막으면 첫 터치에 켬 — 휴대폰은 손가락을 뗄 때(pointerup · touchend)에만
    // 소리를 허락하므로 누를 때 · 뗄 때 모두 시도
    initAudio();
    const unlock = (e) => {
      initAudio();
      if (e.type !== 'pointerdown') this.wantFullscreen(); // 전체화면도 손을 뗄 때만 허락됨
    };
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, unlock, { capture: true });
    // 화면을 누를 때마다 터치음 (타이틀 화면에선 예전 클릭음)
    window.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      touchSound(this.onTitle);
    }, { capture: true });
    // 길게 눌러도 메뉴 · 진동이 나오지 않게 (글 입력칸은 그대로)
    window.addEventListener('contextmenu', (e) => {
      if (!e.target.closest || !e.target.closest('input, textarea')) e.preventDefault();
    });
    this.fsWanted = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        suspendAudio(true);
        this.saveOnLeave();
      } else {
        suspendAudio(false);
        this.fsWanted = true; // 돌아오면 다음 터치에 다시 전체화면
      }
    });
    window.addEventListener('pagehide', () => this.saveOnLeave());
    setInterval(() => this.meta.flushRead(), 8000);
    // 안드로이드 뒤로 가기
    if (cap && cap.Plugins && cap.Plugins.App) {
      cap.Plugins.App.addListener('backButton', () => this.back());
      const hideBar = () => cap.Plugins.StatusBar && cap.Plugins.StatusBar.hide().catch(() => {});
      hideBar();
      cap.Plugins.App.addListener('resume', hideBar);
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
  // 휴대폰 브라우저: 터치하면 전체화면으로 (앱 · 홈 화면에 설치한 경우는 이미 전체화면)
  wantFullscreen() {
    if (!this.fsWanted || window.Capacitor || document.body.classList.contains('nomobile')) return;
    this.fsWanted = false;
    const el = document.documentElement;
    if (document.fullscreenElement || !el.requestFullscreen) return;
    if (matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) return;
    el.requestFullscreen({ navigationUI: 'hide' }).catch(() => (this.fsWanted = true));
  }
  // 앱을 내리거나 닫을 때: 탐색 중이면 지금 자리를 자동 저장
  saveOnLeave() {
    this.meta.flushRead();
    if (this.saveData()) this.autosave(false);
    else this.meta.save();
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
      if (this.ui.modalKey && this.ui.modalKey(e)) return true;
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
    const tok = ++this.runTok;
    $('#walkpad').classList.add('hidden');
    let reason;
    try {
      reason = await this.vm.run(label, pos);
    } catch (err) {
      if (tok !== this.runTok) return;
      console.error(err);
      reason = 'error';
      this.ui.toast({ type: 'text', text: '대본 오류: ' + err.message });
    }
    // 불러오기 · 타이틀로 가기로 끊긴 실행: 뒷정리는 새 실행이 맡음
    if (tok !== this.runTok || reason === 'cancelled') return;
    this.scriptRunning = false;
    // 빨리 넘기기는 한 대화(대본 한 번)에서만
    this.ui.skip = false;
    this.ui.syncCtl();
    this.ui.hideDialog();
    await this.ensureVisible();
    if (tok !== this.runTok) return;
    if (reason === 'gameover') return this.toTitle();
    if (reason === 'ending' || reason === 'title') return;
    if (this.explore.active) {
      this.explore.refresh();
      this.ui.hud(true);
      this.syncCounter();
      $('#walkpad').classList.remove('hidden');
      // 탐색으로 돌아올 때마다 자동 저장 (조사 · 대화 결과까지)
      this.autosave();
    } else if (reason !== 'explore') {
      console.warn('대본이 갈 곳 없이 끝남:', label);
    }
  }
  // 진행 중인 대본 · 전투 · 대기를 모두 끊음
  cancelRun() {
    this.runTok++;
    this.vm.cancel();
    this.battleView.cancel();
    this.ui.abortPending();
    this.ui.skip = false;
    this.ui.syncCtl();
    this.scriptRunning = false;
    this.holdSaved = this.savedLater = false;
  }
  stale(gen) {
    return gen !== this.vm.gen;
  }
  // 빨리 넘기기(또는 Ctrl) 중인 대본: 움직이는 장면 · 기다리기도 이만큼 빨리
  fastRate() {
    return this.scriptRunning && (this.ui.skip || this.input.ctrl) ? 4 : 1;
  }
  // 기다리기: 빨리 넘기는 동안에는 시간이 빨리 흐름 (도중에 켜고 꺼도 맞게)
  async skipSleep(ms) {
    let left = ms;
    while (left > 0) {
      const r = this.fastRate(), step = Math.min(50, left / r);
      await sleep(step);
      left -= step * r;
    }
  }
  // 새 장면 · 전투 · 장으로 넘어가면 빨리 넘기기를 멈춤
  stopSkip() {
    if (!this.ui.skip) return;
    this.ui.skip = false;
    this.ui.syncCtl();
  }
  async ensureVisible() {
    if (this.black) {
      this.black = false;
      await this.ui.fade(false, 500);
    }
  }

  // VM host
  async say(n) {
    const gen = this.vm.gen;
    await this.ensureVisible();
    if (this.stale(gen)) return;
    // 아직 만나지 않은 동료는 여정의 기록에 보이지 않게
    if (n.who && SPEAKERS[n.who] === 'bran') this.state.v._met_bran = 1;
    this.markLine(n);
    await this.ui.say(n);
  }
  async note(n) {
    const gen = this.vm.gen;
    await this.ensureVisible();
    if (this.stale(gen)) return;
    this.ui.hideDialog();
    this.markLine(n);
    await this.ui.note(n.title, n.text);
  }
  async choose(n, opts) {
    const gen = this.vm.gen;
    await this.ensureVisible();
    if (this.stale(gen)) return null;
    this.markLine(n);
    // 선택지 앞에서는 늘 자동 저장
    this.autosave();
    return this.ui.choose(n, opts);
  }
  choiceMade() {}
  toast(t) {
    this.ui.toast(t);
  }
  async partyChanged(added = []) {
    if (this.explore.active) this.explore.placeFollowers(false);
    // 새로 들어온 동료: 파티 레벨에 맞춰 자라고 놓친 갈래를 고름
    if (added.length && this.state.pendingHeroes(added).length) {
      const gen = this.vm.gen;
      await this.ensureVisible();
      if (this.stale(gen)) return;
      await joinScreen(this, added);
    }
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
  async battle(id, info) {
    const gen = this.vm.gen;
    await this.ensureVisible();
    if (this.stale(gen)) return 'cancelled';
    this.stopSkip();
    this.ui.hideDialog();
    // 전투 중에 저장하면 전투가 시작되기 직전으로
    if (info && info.pos) {
      const f = info.pos[info.pos.length - 1];
      this.resume = this.point('battle', this.story.blocks[f.b][f.i], info.pos, info.snap, info.label);
    }
    const res = await this.battleView.run(id);
    return res;
  }
  // 저장된 위치가 들어 있는 라벨 (기록 지점은 언제나 라벨의 맨 바깥에 있음)
  labelOf(pos) {
    const b = pos && pos[0] && pos[0].b;
    const l = b ? b.replace(/#\d+$/, '') : '';
    return this.story.labels[l] ? l : this.vm.label;
  }
  checkpoint(pos) {
    this.base = this.resume = { kind: 'cp', state: this.state.snapshot(), pos, label: this.labelOf(pos), place: '' };
    this.autosave();
  }
  async chapter(n, pos, lv0) {
    const gen = this.vm.gen;
    const [a, b] = CH_TITLES[n] || ['', ''];
    this.base = this.resume = { kind: 'cp', state: this.state.snapshot(), pos, label: this.labelOf(pos), place: '' };
    this.meta.chapters[n] = { state: this.resume.state, pos, label: this.resume.label };
    this.meta.save();
    this.stopSkip();
    // 장이 넘어가는 동안에는 자동 저장 알림을 띄우지 않고, 장 제목이 지나간 뒤에 띄움
    this.ui.clearSavedToast();
    this.holdSaved = true;
    this.autosave();
    this.ui.hideDialog();
    this.ui.hud(false);
    this.stage.clearActors();
    if (!this.black) await this.ui.fade(true, 600);
    if (this.stale(gen)) return;
    this.black = true;
    await this.ui.card(a, b, 3.4);
    // 장마다 정해진 가장 낮은 레벨까지 올랐다면 알려 주고 갈래를 고름
    if (lv0 && this.state.lv > lv0 && !this.stale(gen)) await growScreen(this, lv0);
    if (this.stale(gen)) return;
    this.holdSaved = false;
    if (this.savedLater) this.ui.toast({ type: 'saved' });
    this.savedLater = false;
  }
  // 탐색 중 대화 · 조사를 시작하기 직전의 모습 (대화 중에 저장하면 이 지점으로)
  exploreSnap() {
    const st = this.stage, S = this.state;
    return {
      kind: 'explore',
      state: S.snapshot(),
      explore: { ...S.scene },
      view: {
        music: currentMusic(), amb: currentAmb(), filter: st.filter, weather: st.weather, darkAdd: st.darkAdd, darkOverride: st.darkOverride,
        hidden: [...st.hidden], dimmed: [...st.dimmed],
      },
      place: this.sceneDef(S.scene.id).name || '',
    };
  }
  markExplore() {
    if (this.explore.active && !this.scriptRunning) this.base = this.resume = this.exploreSnap();
  }

  // ───── 대사 단위 저장 ─────
  // 대본이 바뀌었는지 알아보기 위한 줄의 지문
  sigOf(n) {
    if (!n) return { t: '', at: '', tx: '' };
    const tx = n.text || n.prompt || (n.opts ? n.opts.map((o) => o.text).join('|') : n.args || '');
    return { t: n.t, at: n.at || n.id || '', tx: String(tx).slice(0, 48) };
  }
  // 무대의 지금 모습 (장면 · 인물 · 카메라 · 조명 · 음악)
  stageSnap() {
    const st = this.stage, S = this.state;
    const actors = [];
    for (const a of st.actors.values()) {
      if (String(a.id).startsWith('b:')) continue;
      const o = { ...a };
      for (const k of ['onArrive', 'bubble', 'flashT', 'hurtT', 'busy', '_moving', 'target']) delete o[k];
      // 걷는 중이면 도착할 자리에, 나타나는 중 · 사라지는 중이면 끝난 모습으로
      if (a.walking && typeof a.target === 'number') o.x = a.target;
      o.walking = false;
      if (a.fade > 0) o.alpha = 1;
      if (a.fade < 0) o.alpha = 0;
      o.fade = 0;
      actors.push(o);
    }
    return {
      scene: S.scene ? S.scene.id : null, camX: st.camTween ? st.camTween.to : st.camX, camFollow: st.camFollow,
      filter: st.filter, weather: st.weather, darkAdd: st.darkAdd, darkOverride: st.darkOverride,
      hidden: [...st.hidden], dimmed: [...st.dimmed], actors,
      music: currentMusic(), amb: currentAmb(), place: $('#place').textContent,
    };
  }
  // 대사 · 선택지 · 쪽지 · 전투 지점 (pos 는 그 줄을 가리킴)
  point(kind, node, pos, state, label) {
    return {
      kind, state, pos, label, sig: this.sigOf(node), view: this.stageSnap(),
      ex: this.explore.active ? { ...this.state.scene } : null,
      fb: this.base,
    };
  }
  markLine(n) {
    const pos = this.vm.position();
    pos[pos.length - 1].i -= 1;
    this.resume = this.point('line', n, pos, this.state.snapshot(), this.vm.label);
    // 오래 저장하지 않았으면 자동 저장
    if (this.state.playtime - (this.lastAuto || 0) > 60) this.autosave();
  }
  // 저장한 줄이 지금 대본에서도 같은 자리에 있는지 (게임이 업데이트되면 달라질 수 있음)
  validLine(d) {
    const pos = d.pos;
    if (!pos || !pos.length || !d.sig) return false;
    for (let k = 0; k < pos.length; k++) {
      const f = pos[k], nodes = this.story.blocks[f.b];
      if (!nodes || !(f.i >= 0 && f.i < nodes.length + 1)) return false;
      if (k < pos.length - 1) {
        // 바깥 단계는 조건 · 선택지 · 부르기 바로 뒤에 멈춰 있어야 함
        const prev = nodes[f.i - 1];
        if (!prev || !(prev.t === 'if' || prev.t === 'choice' || (prev.t === 'cmd' && prev.name === 'call'))) return false;
      }
    }
    const f = pos[pos.length - 1], s = this.sigOf(this.story.blocks[f.b][f.i]);
    return s.t === d.sig.t && s.at === d.sig.at && s.tx === d.sig.tx;
  }
  restoreView(v, ex) {
    const st = this.stage;
    st.clearActors();
    if (ex) this.explore.enter(ex.id, ex.x, ex.face);
    else st.setScene(this.sceneDef(v.scene), v.camX || 0);
    st.clearActors();
    for (const a of v.actors || []) st.actors.set(a.id, { ...a, bob: Math.random() * 6 });
    Object.assign(st, { camX: v.camX || 0, camFollow: v.camFollow || null, camTween: null, filter: v.filter ?? null, darkAdd: v.darkAdd || 0, darkOverride: v.darkOverride ?? null });
    st.hidden = new Set(v.hidden || []);
    st.dimmed = new Map(v.dimmed || []);
    if ((v.weather ?? null) !== st.weather) {
      st.weather = v.weather ?? null;
      st.parts = st.parts.filter((p) => !p.weather);
      if (st.weather) for (let i = 0; i < 60; i++) st.spawnWeather(true);
    }
    playMusic(v.music || null);
    playAmb(v.amb || 'off');
    this.ui.setPlace(v.place || '');
    if (!ex) this.ui.hud(false);
  }
  syncCounter() {
    const t = this.state.v._counter;
    this.ui.setCounter(t ? this.interp(t) : '');
  }

  // show: 저장했다고 알림 (장이 넘어가는 동안에는 장 제목이 지나간 뒤로 미룸)
  autosave(show = true) {
    const d = this.saveData();
    if (d) {
      this.lastAuto = this.state.playtime;
      this.meta.saves.auto = d;
      this.meta.save();
      if (!show) return;
      if (this.holdSaved) this.savedLater = true;
      else this.ui.toast({ type: 'saved' });
    }
  }
  saveData() {
    const S = this.state;
    if (this.onTitle || this.onEnding || this.loading) return null;
    const r = this.explore.active && !this.scriptRunning ? this.exploreSnap() : this.resume;
    if (!r) return null;
    const place = r.place || (r.view && r.view.place) || (this.stage.scene && this.stage.scene.name) || '';
    return { ...r, chapter: r.state.chapter, place, playtime: Math.round(S.playtime), time: Date.now() };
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
  // 저장된 대본 위치가 지금 대본에서도 같은 기록 지점을 가리키는지 (게임이 업데이트되면 달라질 수 있음)
  validPos(pos) {
    if (!pos || !pos.length) return false;
    for (const f of pos) {
      const nodes = this.story.blocks[f.b];
      if (!nodes || f.i < 0 || f.i > nodes.length) return false;
    }
    const f = pos[pos.length - 1], prev = this.story.blocks[f.b][f.i - 1];
    return !!prev && prev.t === 'cmd' && (prev.name === 'checkpoint' || prev.name === 'chapter');
  }
  async startFrom(d) {
    if (this.loading) return;
    this.loading = true;
    try {
      // 하던 일을 먼저 모두 끊고 나서 화면을 가림
      this.cancelRun();
      this.ui.closeModal();
      await this.ui.fade(true, 500);
      this.cancelRun();
      this.resetView();
      // 대본이 바뀌어 저장한 줄을 찾을 수 없으면 그 앞의 기록 지점 · 탐색 지점으로
      let r = d;
      if (r.sig && !this.validLine(r)) r = r.fb || { state: d.state, pos: null, label: this.labelOf(d.pos) };
      this.state.restore(r.state);
      this.state.playtime = Math.max(d.playtime || 0, this.state.playtime || 0);
      this.onTitle = false;
      this.onEnding = false;
      this.ui.screen(null);
      this.black = true;
      this.resume = { ...r };
      this.base = r.sig ? r.fb || null : this.resume;
      this.lastAuto = this.state.playtime;
      if (r.explore) {
        this.cmdExplore([r.explore.id, r.explore.x, r.explore.face]);
        const v = r.view;
        if (v) {
          const st = this.stage;
          if (v.music !== undefined && v.music !== currentMusic()) playMusic(v.music);
          if (v.amb !== undefined) playAmb(v.amb || 'off');
          Object.assign(st, { filter: v.filter ?? null, weather: v.weather ?? null, darkAdd: v.darkAdd || 0, darkOverride: v.darkOverride ?? null });
          st.hidden = new Set(v.hidden || []);
          st.dimmed = new Map(v.dimmed || []);
        }
        this.syncCounter();
        this.base = this.resume = this.exploreSnap();
        await this.ensureVisible();
      } else if (r.sig) {
        // 저장한 대사 · 선택지 · 전투부터: 그때의 무대를 그대로 깔고 이어 실행
        this.restoreView(r.view, r.ex);
        this.syncCounter();
        this.runScript(this.story.labels[r.label] ? r.label : this.labelOf(r.pos), r.pos.map((f) => ({ ...f })));
      } else {
        this.syncCounter();
        const d = r;
        const label = this.story.labels[d.label] ? d.label : this.labelOf(d.pos);
        // 대본이 바뀌어 위치가 맞지 않으면 그 장면의 처음부터
        let pos = this.validPos(d.pos) ? d.pos.map((f) => ({ ...f })) : null;
        // 장의 시작이면 장 제목부터 다시 보여 줌
        if (pos) {
          const f = pos[pos.length - 1];
          if (this.story.blocks[f.b][f.i - 1].name === 'chapter') f.i--;
        }
        this.runScript(label, pos);
      }
    } finally {
      this.loading = false;
    }
  }
  resetView() {
    this.explore.active = false;
    this.ui.hideDialog();
    this.ui.hud(false);
    this.ui.setCounter('');
    $('#choices').classList.add('hidden');
    $('#card').classList.add('hidden');
    this.ui.choice = null;
    this.ui.wait = null;
    this.ui.typing = null;
    this.ui.backlog = [];
    this.battleView.cleanup();
    this.stage.clearActors();
    this.stage.filter = null;
    this.stage.camFollow = null;
    this.stage.camTween = null;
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
      if (S.chapter === 0 && !S.get('_met_bran')) return null;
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
      const t = v >= 7 ? '이안 일행을 동료라 부른다. 웃는 얼굴이 늘었다.' : v >= 4 ? '여전히 날이 서 있지만, 이안 일행과 함께 걷는다.' : v >= 2 ? '경계를 풀지 않는다. 언제든 칼을 뽑을 수 있다.' : '이안 일행을 원수로 여긴다.';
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
    if (S.get('kas_ally')) out.push({ name: '카스', text: '이안 일행과 손을 잡았다. 그 계획이 무엇이든 이제 한배를 탔다.' });
    else if (S.get('kas_hostile')) out.push({ name: '카스', text: '재의 손은 이제 이안 일행을 노린다.' });
    if (S.get('varek_yield')) out.push({ name: '바렉', text: '딸의 편지를 읽고, 등불의 방 문을 열어 두었다.' });
    else if (S.get('varek_doubt')) out.push({ name: '바렉', text: '흔들렸지만, 대감시관의 자리를 내려놓지 못했다.' });
    if (S.get('petro_exposed')) out.push({ name: '페트로', text: '숨겨 둔 잉걸이 드러나 소금 나루 사람들 앞에 무릎을 꿇었다.' });
    return out;
  }

  // ───── 명령 ─────
  actorId(id) {
    if (this.stage.actors.has(id)) return id;
    if (this.stage.actors.has('o:' + id)) {
      this.ui.cast.add('o:' + id);
      return 'o:' + id;
    }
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
  }

  async cmd(n) {
    const st = this.stage, ui = this.ui, S = this.state;
    const [a, o] = this.parseOpts(n.argv);
    // 기다리는 사이 불러오기 · 타이틀로 가기로 실행이 끊겼는지
    const gen = this.vm.gen, stale = () => this.stale(gen);
    switch (n.name) {
      case 'scene': {
        // 장면 전환: 화면을 가리고 새 장면을 깔아 둔다. 다음 대사나 'show'에서 밝아진다.
        const S2 = this.sceneDef(a[0]);
        this.stopSkip();
        this.explore.active = false;
        ui.hud(false);
        $('#walkpad').classList.add('hidden');
        if (!this.black && o.fade !== 'no') {
          ui.hideDialog();
          await ui.fade(true, this.num(o.ms, 500));
          if (stale()) break;
          this.black = true;
        }
        // 기록 지점 바로 뒤의 장면 이름을 저장 목록에 보여 줌
        if (this.resume && this.resume.kind === 'cp' && !this.resume.place && S2.name) {
          this.resume.place = S2.name;
          this.autosave();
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
        // 자동 저장은 대본이 끝나 탐색이 시작될 때 (runScript)
        this.cmdExplore(a);
        await this.ensureVisible();
        break;
      case 'tutorial': {
        const T = {
          // 터치 화면에는 ◀ 조사 ▶ 단추가, 키보드 화면에는 단추 없이 키 안내가 맞음
          explore: document.body.classList.contains('nomobile')
            ? ['돌아다니기', '가고 싶은 곳을 누르거나 키보드 ← → (A · D)로 걷습니다.\n\n사람이나 물건 가까이 가면 *대화 · 조사* 이름표가 나타납니다. 이름표를 누르거나 E · Space 로 말을 걸고 살펴봅니다.\n\n머리 위의 반짝이는 표시는 *꼭 들러야 할 곳*에만 뜹니다. 표시가 없는 사람과 물건도 많으니 구석구석 다가가 보세요. 무엇을 알아냈는지에 따라 *결말이 달라집니다.*\n\n땅 위의 깜박이는 화살표는 다른 곳으로 가는 길입니다. 떠나기 전에 충분히 둘러보는 것이 좋습니다. *어떤 일은 다시 돌아올 수 없습니다.*']
            : ['돌아다니기', '가고 싶은 곳을 누르거나 아래의 ◀ ▶ 단추로 걷습니다.\n\n사람이나 물건 가까이 가면 *대화 · 조사* 이름표가 나타납니다. 이름표나 아래의 *대화 · 조사* 단추를 누르면 말을 걸고 살펴봅니다.\n\n머리 위의 반짝이는 표시는 *꼭 들러야 할 곳*에만 뜹니다. 표시가 없는 사람과 물건도 많으니 구석구석 다가가 보세요. 무엇을 알아냈는지에 따라 *결말이 달라집니다.*\n\n땅 위의 깜박이는 화살표는 다른 곳으로 가는 길입니다. 떠나기 전에 충분히 둘러보는 것이 좋습니다. *어떤 일은 다시 돌아올 수 없습니다.*'],
          choice: ['선택', '이 이야기의 선택은 되돌릴 수 없습니다. 누군가는 당신의 선택을 *기억*합니다.\n\n{i:lock} 표시가 붙은 선택지는 지금은 고를 수 없습니다. 무엇이 부족한지는 선택지에 적혀 있습니다.\n\n☰ 메뉴의 *여정의 기록*에서 동료들의 마음과 지금까지의 선택을 볼 수 있습니다.'],
          timed: ['시간 제한', '어떤 순간에는 망설일 시간이 없습니다. 막대가 다 줄어들면 *망설인 채로* 지나갑니다.'],
        }[a[0]];
        if (T && !this.meta.seenTutorial['t_' + a[0]]) {
          this.meta.seenTutorial['t_' + a[0]] = 1;
          this.meta.save();
          await this.ensureVisible();
          if (stale()) break;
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
        const p = st.walkTo(id, x, sp, true);
        if (o.wait !== 'no') {
          await this.ensureVisible();
          await p;
          if (!stale() && o.face) A.face = this.num(o.face, A.face);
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
          await this.skipSleep(o.wait === 'no' ? 0 : 650);
          if (o.wait !== 'no' && !stale() && st.actors.get(id) === A) st.removeActor(id);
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
        if (stale()) break;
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
          await ui.fade(true, this.num(a[1], 700) / this.fastRate());
          if (!stale()) this.black = true;
        } else {
          this.black = false;
          await ui.fade(false, this.num(a[1], 700) / this.fastRate());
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
        if (stale()) break;
        ui.hideDialog();
        await this.skipSleep(this.num(a[0], 1) * 1000);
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
        if (stale()) break;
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
        // 저장 · 불러오기와 전투 뒤에도 다시 보이도록 상태에 둠
        if (a[0] === 'off') delete S.v._counter;
        else S.v._counter = n.args;
        this.syncCounter();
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
    this.onEnding = true;
    this.resume = this.base = null;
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
    sum.append(h('div', { class: 'logline', text: S.names.length ? S.names.map((id) => NAMES[id].name).join(' · ') + ` — ${S.names.length}개의 이름을 불렀다.` : '누구의 이름도 부르지 못했다.' }));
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
    if (this.onTitle || this.onEnding || this.loading || this.ui.modalOpen()) return;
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
      if (await this.ui.confirm('타이틀로 돌아갈까요? 지금 진행은 자동 저장되어 *이어하기*로 계속할 수 있습니다.')) {
        this.autosave(false);
        this.toTitle();
      }
    });
    this.ui.openModal('메뉴', body);
  }

  // ───── 타이틀 ─────
  async toTitle() {
    this.cancelRun();
    this.onTitle = true;
    this.onEnding = false;
    this.resume = this.base = null;
    await this.ui.fade(true, 500);
    this.cancelRun();
    this.resetView();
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
    if (SAVE_SLOTS.some((k) => M.saves[k])) add('불러오기', () => this.ui.openSaves('load'));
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
    opt('story', '이야기', '전투가 쉬워집니다. 이야기와 선택에 집중하고 싶을 때 알맞습니다.');
    opt('normal', '보통', '기술과 순서를 생각하며 싸워야 합니다. 권장하는 난이도입니다.');
    opt('hard', '어려움', '적이 강하고 빛이 부족합니다. 모든 기술을 써야 합니다.');
    body.append(h('p', { style: { fontSize: '0.75em', color: 'var(--dim)' }, text: '난이도는 설정에서 언제든 바꿀 수 있습니다. 이야기는 약 2시간입니다.' }));
    this.ui.openModal('난이도', body);
  }
  async begin(label = 'start') {
    this.cancelRun();
    await this.ui.fade(true, 700);
    this.cancelRun();
    this.resetView();
    this.state.reset(this.meta.settings.diff);
    this.lastAuto = 0;
    this.onTitle = false;
    this.onEnding = false;
    this.ui.screen(null);
    this.black = true;
    this.resume = this.base = null;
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
      this.stage.fast = this.fastRate();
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
