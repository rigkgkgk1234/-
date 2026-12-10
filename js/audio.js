// WebAudio 합성 효과음 + 배경음악 (음원 파일 없음)
let ctx = null, master, sfxBus, musicBus, comp;
export const audioState = { sfx: true, music: true, vol: 0.8 };

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 6;
  comp.connect(ctx.destination);
  master = ctx.createGain();
  master.gain.value = audioState.vol;
  master.connect(comp);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = audioState.sfx ? 0.55 : 0;
  sfxBus.connect(master);
  musicBus = ctx.createGain();
  musicBus.gain.value = audioState.music ? 0.16 : 0;
  musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  setInterval(schedule, 100);
}
let noiseBuf;
export function suspendAudio(on) {
  if (!ctx) return;
  if (on) ctx.suspend();
  else ctx.resume();
}

export function setSfx(on) {
  audioState.sfx = on;
  if (sfxBus) sfxBus.gain.value = on ? 0.55 : 0;
}
export function setMusic(on) {
  audioState.music = on;
  if (musicBus) musicBus.gain.setTargetAtTime(on ? 0.16 : 0, ctx.currentTime, 0.3);
}

// 같은 소리가 한 프레임에 수십 번 겹치지 않도록 제한
const last = {};
function gate(name, ms) {
  const n = performance.now();
  if (last[name] && n - last[name] < ms) return false;
  last[name] = n;
  return true;
}

function tone(f, dur, type = 'square', vol = 0.2, when = 0, slide = 0, bus = sfxBus) {
  if (!ctx || !bus) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.05);
}
function noise(dur, vol = 0.2, freq = 1200, type = 'lowpass', when = 0, bus = sfxBus) {
  if (!ctx || !bus) return;
  const t = ctx.currentTime + when;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(bus);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.05);
}

let gemPitch = 0, gemT = 0;
export const sfx = {
  shoot: () => gate('shoot', 70) && tone(880, 0.08, 'square', 0.06, 0, -500),
  pew: () => gate('pew', 60) && tone(1300, 0.05, 'triangle', 0.06, 0, -700),
  slash: () => gate('slash', 80) && noise(0.06, 0.12, 3000, 'highpass'),
  hit: () => gate('hit', 45) && (noise(0.05, 0.12, 900), tone(200, 0.05, 'square', 0.05, 0, -100)),
  kill: () => gate('kill', 40) && (tone(300 + Math.random() * 80, 0.08, 'square', 0.07, 0, -220), noise(0.08, 0.1, 700)),
  zap: () => gate('zap', 80) && (noise(0.2, 0.22, 4000, 'highpass'), tone(1800, 0.15, 'sawtooth', 0.05, 0, -1500)),
  nova: () => (tone(1200, 0.4, 'sine', 0.12, 0, -900), noise(0.35, 0.12, 5000, 'highpass')),
  boom: () => gate('boom', 60) && (noise(0.45, 0.4, 400), tone(110, 0.35, 'sine', 0.3, 0, -70)),
  whoosh: () => gate('whoosh', 100) && noise(0.2, 0.1, 1500, 'bandpass'),
  throw: () => gate('throw', 100) && tone(500, 0.12, 'triangle', 0.08, 0, 300),
  splash: () => gate('splash', 80) && noise(0.25, 0.15, 900, 'bandpass'),
  gem: () => {
    if (!gate('gem', 30)) return;
    const n = performance.now();
    gemPitch = n - gemT < 400 ? Math.min(gemPitch + 1, 14) : 0;
    gemT = n;
    tone(700 * Math.pow(2, gemPitch / 24), 0.07, 'triangle', 0.06);
  },
  coin: () => gate('coin', 50) && (tone(1400, 0.05, 'square', 0.06), tone(1900, 0.12, 'square', 0.06, 0.05)),
  heal: () => [523, 659, 784].forEach((f, i) => tone(f, 0.15, 'triangle', 0.12, i * 0.07)),
  hurt: () => gate('hurt', 150) && (tone(180, 0.2, 'sawtooth', 0.18, 0, -100), noise(0.15, 0.2, 600)),
  dash: () => noise(0.18, 0.18, 2500, 'bandpass'),
  levelup: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.18, 'square', 0.09, i * 0.06)),
  card: () => (tone(660, 0.08, 'square', 0.1), tone(990, 0.2, 'square', 0.1, 0.07)),
  flip: () => noise(0.06, 0.08, 4000, 'highpass'),
  click: () => tone(880, 0.04, 'square', 0.06),
  chest: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.25, 'triangle', 0.13, i * 0.08)),
  shield: () => tone(1500, 0.25, 'sine', 0.15, 0, -600),
  boss: () => (tone(70, 1.4, 'sawtooth', 0.25, 0, -30), tone(105, 1.4, 'sawtooth', 0.18, 0, -40), noise(1.2, 0.2, 300)),
  warn: () => [0, 0.25, 0.5].forEach((w) => tone(440, 0.18, 'square', 0.1, w)),
  revive: () => [262, 392, 523, 784, 1047].forEach((f, i) => tone(f, 0.4, 'triangle', 0.15, i * 0.1)),
  victory: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.3, 'square', 0.1, i * 0.14)),
  gameover: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'triangle', 0.15, i * 0.25)),
};

// ── 배경 음악: 단조 다크 판타지 루프 ──
const prog = [
  [57, 60, 64],
  [53, 57, 60],
  [55, 59, 62],
  [52, 56, 59],
];
let step = 0, nextT = 0;
export const music = { intensity: 0, playing: false };
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
function schedule() {
  if (!ctx) return;
  if (!music.playing || !audioState.music) {
    nextT = ctx.currentTime + 0.1;
    return;
  }
  const beat = 0.2;
  while (nextT < ctx.currentTime + 0.35) {
    const bar = Math.floor(step / 16) % 4;
    const ch = prog[bar];
    const w = nextT - ctx.currentTime;
    const s16 = step % 16;
    if (s16 % 4 === 0) tone(midi(ch[0] - 24), beat * 3, 'triangle', 0.55, w, 0, musicBus);
    if (s16 % 8 === 6) tone(midi(ch[0] - 24), beat, 'triangle', 0.4, w, 0, musicBus);
    // 아르페지오
    const ap = ch[[0, 1, 2, 1][s16 % 4]] + (s16 >= 8 ? 12 : 0);
    tone(midi(ap), beat * 0.8, 'square', 0.07, w, 0, musicBus);
    // 드럼 (긴장도에 따라)
    if (music.intensity > 0) {
      if (s16 % 4 === 0) {
        tone(120, 0.12, 'sine', 0.5, w, -80, musicBus);
      }
      if (s16 % 8 === 4) noise(0.1, 0.25, 2500, 'highpass', w, musicBus);
      if (music.intensity > 1 && s16 % 2 === 1) noise(0.03, 0.08, 7000, 'highpass', w, musicBus);
    }
    // 멜로디
    if (s16 % 4 === 2 && Math.random() < 0.45) tone(midi(ch[Math.floor(Math.random() * 3)] + 12), beat * 2, 'triangle', 0.16, w, 0, musicBus);
    nextT += beat;
    step++;
  }
}
