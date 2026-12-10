// 시작점: 렌더 루프 · 타이틀 연출 · 자동 그래픽 품질 · 뒤로가기/백그라운드 처리
import { Gfx } from './gfx.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { initAudio, setSfx, setMusic, suspendAudio, music } from './audio.js';
import * as THREE from '../lib/three-bundle.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#cv');

function fatal(msg) {
  $('#loading').innerHTML = `<div class="lt">룬 서바이버</div><div class="ls">${msg}</div>`;
}

let gfx;
try {
  gfx = new Gfx(canvas);
} catch (e) {
  console.error(e);
  fatal('이 기기에서는 3D 그래픽(WebGL)을 사용할 수 없어요.<br>브라우저를 업데이트하거나 다른 기기에서 실행해 주세요.');
  throw e;
}

const game = new Game(gfx);
const input = new Input($('#touch'), $('#joy'), $('#knob'));
const app = { gfx, game, input };
const ui = new UI(game, app);
app.ui = ui;
window.__rs = app; // 디버그용

// ───── 설정 적용 · 자동 품질 ─────
const auto = { frames: 0, time: 0, good: 0, locked: false };
app.applySettings = () => {
  const s = game.meta.settings;
  setSfx(s.sfx);
  setMusic(s.music);
  gfx.shakeOn = s.shake;
  game.fx.numOn = s.nums;
  if (s.quality !== 'auto') {
    if (gfx.qualityName !== s.quality) gfx.setQuality(s.quality);
  }
};
function autoQuality(raw) {
  if (game.meta.settings.quality !== 'auto') return;
  auto.frames++;
  auto.time += raw;
  if (auto.time < 3) return;
  const fps = auto.frames / auto.time;
  auto.frames = 0;
  auto.time = 0;
  const q = gfx.qualityName;
  if (fps < 40 && q !== 'low') {
    gfx.setQuality(q === 'high' ? 'medium' : 'low');
    auto.locked = true; // 한 번 내려가면 다시 올리지 않음(깜빡임 방지)
    auto.good = 0;
  } else if (fps > 56 && !auto.locked && q !== 'high') {
    if (++auto.good >= 2) {
      gfx.setQuality(q === 'low' ? 'medium' : 'high');
      auto.good = 0;
    }
  } else auto.good = 0;
}

// ───── 타이틀 ─────
let tt = 0;
app.showHero = (id) => {
  game.player.setCharacter(id);
  game.player.reset(game.stats);
};
app.toTitle = (show = true) => {
  game.state = 'title';
  game.weapons.forEach((w) => w.dispose(game));
  game.weapons = [];
  game.enemyMgr.clear();
  game.proj.clear();
  game.pickups.clear();
  game.fx.clear();
  game.boss = null;
  ui.bossBar(null);
  ui.hideCards();
  $('#hud').classList.add('hidden');
  $('#vignette').className = '';
  input.enabled = false;
  input.reset();
  music.playing = true;
  music.intensity = 0;
  app.showHero(ui.selChar || game.meta.lastChar);
  if (show) ui.title();
};
function titleScene(dt) {
  tt += dt;
  const M = game.player.model;
  const a = tt * 0.12;
  M.group.position.set(0, 0, 0);
  M.root.visible = true;
  M.root.position.y = Math.sin(tt * 2.2) * 0.03;
  M.root.rotation.set(0, a + Math.sin(tt * 0.7) * 0.35, 0);
  M.legL.rotation.x = M.legR.rotation.x = 0;
  M.armL.rotation.x = Math.sin(tt * 2.2) * 0.08;
  M.armR.rotation.x = -0.35 + Math.sin(tt * 2.2 + 1) * 0.1;
  const portrait = gfx.aspect < 1;
  const r = portrait ? 9.5 : 8;
  const cam = gfx.camera;
  cam.position.set(Math.sin(a) * r, 3.4, Math.cos(a) * r);
  // 가로 화면: 왼쪽엔 메뉴, 오른쪽에 영웅이 보이도록 시선을 옮김
  const off = portrait ? 0 : 2.6;
  cam.lookAt(-Math.cos(a) * off, portrait ? 1.5 : 1.4, Math.sin(a) * off);
  gfx.camTarget.set(0, 0, 0);
  gfx.lantern.position.set(Math.sin(a) * 2.5, 3.8, Math.cos(a) * 2.5);
  gfx.sun.position.set(8, 20, 6);
  gfx.sun.target.position.set(0, 0, 0);
  // 떠다니는 불씨
  if (Math.random() < dt * 14) {
    const ang = Math.random() * 6.283, d = 2 + Math.random() * 7;
    game.fx.burst(Math.sin(ang) * d, 0.2, Math.cos(ang) * d, EMBER, 1, 0.5, 2.4, 0.07, -0.9);
  }
}
const EMBER = new THREE.Color('#ff9a40').multiplyScalar(2.2);

// 패배 연출: 쓰러지기
function overScene(dt) {
  const p = game.player;
  const M = p.model;
  if (!p.alive) {
    M.root.visible = true;
    M.root.rotation.z += (1.5 - M.root.rotation.z) * Math.min(1, dt * 6);
    M.root.position.y += (0.15 - M.root.position.y) * Math.min(1, dt * 6);
  }
  gfx.follow(p.x, p.z, dt);
}

// ───── 루프 ─────
let last = performance.now();
let firstFrame = true;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.max(0, (now - last) / 1000);
  last = now;
  const dt = Math.min(0.05, raw);
  const st = game.state;
  if (st === 'play') {
    input.poll();
    game.update(dt, input);
    game.fx.updateNums(dt);
    ui.updateHud();
    autoQuality(raw);
  } else if (st === 'title') {
    titleScene(dt);
    game.idle(dt);
  } else if (st === 'over') {
    overScene(dt);
    game.idle(dt);
    game.fx.updateNums(dt);
  } else {
    ui.updateHud();
  }
  gfx.render();
  if (firstFrame) {
    firstFrame = false;
    setTimeout(() => $('#loading').classList.add('hidden'), 150);
  }
}

// ───── 시작 ─────
app.applySettings();
if (game.meta.settings.quality === 'auto') gfx.setQuality(matchMedia('(pointer: coarse)').matches ? 'medium' : 'high');
app.toTitle();
window.addEventListener('resize', () => gfx.resize());
window.addEventListener('orientationchange', () => setTimeout(() => gfx.resize(), 200));
// 첫 터치에서 오디오 시작(브라우저 정책)
window.addEventListener('pointerdown', () => initAudio(), { capture: true });
window.addEventListener('keydown', () => initAudio(), { capture: true });
requestAnimationFrame((t) => {
  last = t;
  frame(t);
});

// 백그라운드로 가면 자동 일시정지
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (game.state === 'play') ui.pause();
    suspendAudio(true);
  } else suspendAudio(false);
});
window.addEventListener('blur', () => {
  if (game.state === 'play') ui.pause();
});

// 뒤로가기: 일시정지/메뉴 이동, 타이틀에서는 앱 종료
function back() {
  const st = game.state;
  if (st === 'play') ui.pause();
  else if (st === 'pause') ui.resume();
  else if (st === 'levelup') return true;
  else if (st === 'over') app.toTitle();
  else if (ui.view && ui.view !== 'title') app.toTitle();
  else return false;
  return true;
}
const CapApp = window.Capacitor?.Plugins?.App;
if (CapApp) {
  CapApp.addListener('backButton', () => {
    if (!back()) CapApp.exitApp();
  });
  window.Capacitor?.Plugins?.StatusBar?.hide?.().catch?.(() => {});
} else {
  // 웹: 히스토리를 하나 쌓아 두고 뒤로가기를 가로챔
  let armed = false;
  const arm = () => {
    if (!armed) {
      history.pushState({ rs: 1 }, '');
      armed = true;
    }
  };
  window.addEventListener('popstate', () => {
    armed = false;
    if (back() && !(game.state === 'title' && ui.view === 'title')) arm();
  });
  document.addEventListener('click', () => {
    if (!(game.state === 'title' && ui.view === 'title')) arm();
  });
}

// 화면 꺼짐 방지(지원 시)
let wake = null;
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && !wake && !document.hidden) {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener('release', () => (wake = null));
    }
  } catch (e) {}
}
document.addEventListener('click', keepAwake);
document.addEventListener('visibilitychange', keepAwake);

// 오프라인 캐시(PWA) — 앱(APK) 안에서는 불필요
if ('serviceWorker' in navigator && !window.Capacitor && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

