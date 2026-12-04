// WebAudio 칩튠 효과음 + 배경음악 (파일 없이 합성)
let ctx = null;
let master, sfxGain, musicGain;
export const audioState = { sfx: true, music: true };

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.6;
  master.connect(ctx.destination);
  sfxGain = ctx.createGain();
  sfxGain.gain.value = audioState.sfx ? 0.5 : 0;
  sfxGain.connect(master);
  musicGain = ctx.createGain();
  musicGain.gain.value = audioState.music ? 0.12 : 0;
  musicGain.connect(master);
  startMusic();
}

export function setSfx(on) {
  audioState.sfx = on;
  if (sfxGain) sfxGain.gain.value = on ? 0.5 : 0;
}
export function setMusic(on) {
  audioState.music = on;
  if (musicGain) musicGain.gain.setTargetAtTime(on ? 0.12 : 0, ctx.currentTime, 0.3);
}

function tone(freq, dur, type = 'square', vol = 0.3, when = 0, slide = 0, dest = sfxGain) {
  if (!ctx || !dest) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(dest);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur, vol = 0.2, when = 0, hp = 800) {
  if (!ctx || !audioState.sfx) return;
  const t = ctx.currentTime + when;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = ctx.createBufferSource();
  s.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = hp;
  const g = ctx.createGain();
  g.gain.value = vol;
  s.connect(f);
  f.connect(g);
  g.connect(sfxGain);
  s.start(t);
}

let lastPlace = 0;
export const sfx = {
  place() {
    const now = performance.now();
    if (now - lastPlace < 45) return;
    lastPlace = now;
    tone(180 + Math.random() * 40, 0.07, 'square', 0.18, 0, -60);
    noise(0.05, 0.12, 0, 1500);
  },
  remove() {
    tone(320, 0.08, 'square', 0.15, 0, -200);
    noise(0.08, 0.15, 0, 600);
  },
  obj() {
    tone(392, 0.06, 'square', 0.18);
    tone(523, 0.09, 'square', 0.18, 0.06);
  },
  coin() {
    tone(988, 0.06, 'square', 0.16);
    tone(1319, 0.18, 'square', 0.16, 0.06);
  },
  error() {
    tone(140, 0.15, 'sawtooth', 0.15);
  },
  click() {
    tone(660, 0.03, 'square', 0.1);
  },
  quest() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 'square', 0.16, i * 0.09));
  },
  levelup() {
    [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.25, i * 0.1));
  },
  arrive() {
    [659, 784, 988].forEach((f, i) => tone(f, 0.12, 'triangle', 0.22, i * 0.08));
  },
  meow() {
    tone(700, 0.25, 'triangle', 0.15, 0, 400);
  },
};

// ── 배경음악: 잔잔한 칩튠 루프 ──
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
const CHORDS = [
  [0, 4, 7],
  [-3, 0, 4],
  [-7, -3, 0],
  [-5, -1, 2],
];
let step = 0;
let nextTime = 0;
function midi(n) {
  return 440 * Math.pow(2, (n - 69) / 12);
}
function startMusic() {
  nextTime = ctx.currentTime + 0.3;
  setInterval(schedule, 120);
}
let melodyNote = 4;
function schedule() {
  if (!ctx || !audioState.music) {
    if (ctx) nextTime = ctx.currentTime + 0.1;
    return;
  }
  const beat = 0.32;
  while (nextTime < ctx.currentTime + 0.4) {
    const bar = Math.floor(step / 8) % 4;
    const ch = CHORDS[bar];
    const root = 60;
    // 베이스
    if (step % 4 === 0) tone(midi(root - 12 + ch[0]), beat * 1.8, 'triangle', 0.5, nextTime - ctx.currentTime, 0, musicGain);
    // 아르페지오
    const ap = ch[step % 3] + (step % 8 >= 4 ? 12 : 0);
    tone(midi(root + ap), beat * 0.6, 'square', 0.08, nextTime - ctx.currentTime, 0, musicGain);
    // 멜로디 (가끔)
    if (step % 2 === 0 && Math.random() < 0.55) {
      melodyNote = Math.max(0, Math.min(SCALE.length - 1, melodyNote + Math.floor(Math.random() * 3) - 1));
      tone(midi(root + 12 + SCALE[melodyNote]), beat * 1.4, 'triangle', 0.22, nextTime - ctx.currentTime, 0, musicGain);
    }
    nextTime += beat;
    step++;
  }
}
