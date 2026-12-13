// WebAudio 합성 음악 · 효과음 · 환경음 · 목소리 (음원 파일 없음)
import { makeVoiceKit } from './voice.js';

let ctx = null, master, musicBus, sfxBus, ambBus, voiceBus, verb, verbMusic, verbSfx, noiseBuf, vkit = null;
const vol = { music: 0.8, sfx: 0.7, voice: 0.8 };
// 설정 음량(0~1) → 실제 크기: 귀에 고르게 들리도록 제곱 곡선에 배율을 곱함
// (100%로 올려도 마지막 리미터가 0 dBFS를 넘지 않게 막음)
const MUSIC_K = 3.4, AMB_K = 2.6, SFX_K = 5.0, VOICE_K = 0.4;
// 잔향으로 보내는 양 (악기 · 효과음 쪽 크기에 맞춰 함께 줄어듦 → 음량 0이면 잔향도 0)
const VERB_MUSIC = 0.3, VERB_SFX = 0.086;
const curve = (v) => Math.max(0, Math.min(1, v)) ** 2;

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return;
  ctx = new AC();
  // 부드러운 압축 → 마지막에 소리가 찢어지지 않게 막는 리미터
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -2;
  limit.knee.value = 0;
  limit.ratio.value = 20;
  limit.attack.value = 0.002;
  limit.release.value = 0.1;
  // 마지막 안전장치: 리미터를 살짝 넘는 순간값만 부드럽게 둥글림 (찢어지는 소리 방지)
  const safe = ctx.createWaveShaper();
  const sc = new Float32Array(2049);
  for (let i = 0; i < sc.length; i++) {
    const x = i / 1024 - 1, a = Math.abs(x); // 들어오는 값 -1 ~ 1 (넘는 값은 끝값)
    sc[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18));
  }
  safe.curve = sc;
  safe.oversample = '2x';
  limit.connect(safe);
  safe.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 10;
  comp.ratio.value = 4;
  comp.connect(limit);
  master = ctx.createGain();
  master.gain.value = 1;
  master.connect(comp);
  // 음악: 휴대폰 스피커가 못 내는 맨 아래 저음을 덜어 그만큼 크게 (저음이 천장을 다 차지하지 않게)
  musicBus = ctx.createGain();
  const mlow = ctx.createBiquadFilter();
  mlow.type = 'lowshelf';
  mlow.frequency.value = 150;
  mlow.gain.value = -6;
  musicBus.connect(mlow);
  mlow.connect(master);
  sfxBus = ctx.createGain();
  sfxBus.connect(master);
  ambBus = ctx.createGain();
  ambBus.connect(master);
  // 목소리: 짧게 톡 튀는 소리라 순간 최고값만 따로 눌러 줌 (음악은 건드리지 않게 목소리 쪽에만)
  voiceBus = ctx.createGain();
  const vlim = ctx.createDynamicsCompressor();
  vlim.threshold.value = -3;
  vlim.knee.value = 2;
  vlim.ratio.value = 20;
  vlim.attack.value = 0.001;
  vlim.release.value = 0.05;
  voiceBus.connect(vlim);
  vlim.connect(limit); // 음악 압축기는 거치지 않음 → 대사가 나와도 음악 크기가 출렁이지 않음
  // 잔향
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.6;
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  verb.buffer = ir;
  verbMusic = ctx.createGain();
  verbMusic.connect(verb);
  verbSfx = ctx.createGain();
  verbSfx.connect(verb);
  verb.connect(master);
  applyVol(0);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  setInterval(schedule, 60);
  if (wantTrack) playMusic(wantTrack, true);
  if (wantAmb) playAmb(wantAmb);
}
export function suspendAudio(on) {
  if (!ctx) return;
  on ? ctx.suspend() : ctx.resume();
}
function applyVol(tc) {
  const set = (node, v) => (tc ? node.gain.setTargetAtTime(v, ctx.currentTime, tc) : (node.gain.value = v));
  const m = curve(vol.music), s = curve(vol.sfx);
  set(musicBus, m * MUSIC_K);
  set(ambBus, m * AMB_K);
  set(verbMusic, m * MUSIC_K * VERB_MUSIC);
  set(sfxBus, s * SFX_K);
  set(verbSfx, s * SFX_K * VERB_SFX);
  set(voiceBus, curve(vol.voice) * VOICE_K);
}
// 배경음(음악 · 환경음) · 효과음 · 목소리 (각 0~1)
export function setVolumes(m, s, v = vol.voice) {
  vol.music = m;
  vol.sfx = s;
  vol.voice = v;
  if (ctx) applyVol(0.04);
}

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const send = (out) => (out === sfxBus || out.isSfx ? verbSfx : verbMusic);

// ───── 악기 ─────
function env(g, t, a, peak, dur, rel) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + Math.max(a, dur));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, dur) + rel);
}
const INST = {
  pad(t, f, dur, v, out) {
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    for (const det of [-7, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 1.6);
    }
    lp.connect(g);
    env(g, t, 0.5, v * 0.5, dur, 1.4);
    g.connect(out);
    g.connect(send(out));
  },
  pluck(t, f, dur, v, out) {
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'triangle';
    o.frequency.value = f;
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(500, t + 0.4);
    o.connect(lp).connect(g);
    env(g, t, 0.005, v, 0.02, Math.min(1.4, dur + 0.5));
    g.connect(out);
    g.connect(send(out));
    o.start(t);
    o.stop(t + dur + 1.6);
  },
  bell(t, f, dur, v, out) {
    for (const [mul, k] of [[1, 1], [2.0, 0.25], [3.01, 0.12]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f * mul;
      o.connect(g);
      env(g, t, 0.004, v * k, 0.01, 1.6 + dur * 0.3);
      g.connect(out);
      g.connect(send(out));
      o.start(t);
      o.stop(t + dur + 2);
    }
  },
  bass(t, f, dur, v, out) {
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.value = f;
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    o.connect(lp).connect(g);
    env(g, t, 0.01, v, dur * 0.8, 0.12);
    g.connect(out);
    o.start(t);
    o.stop(t + dur + 0.3);
  },
  lead(t, f, dur, v, out) {
    const o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    lfo.frequency.value = 5.2;
    lg.gain.value = f * 0.008;
    lfo.connect(lg).connect(o.frequency);
    o.connect(g);
    env(g, t, 0.04, v, dur * 0.9, 0.25);
    g.connect(out);
    g.connect(send(out));
    o.start(t);
    lfo.start(t);
    o.stop(t + dur + 0.4);
    lfo.stop(t + dur + 0.4);
  },
  choir(t, f, dur, v, out) {
    const g = ctx.createGain(), bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 800;
    bp.Q.value = 0.7;
    for (const det of [-10, 0, 9]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(bp);
      o.start(t);
      o.stop(t + dur + 2);
    }
    bp.connect(g);
    env(g, t, 0.8, v * 0.6, dur, 1.6);
    g.connect(out);
    g.connect(send(out));
  },
  kick(t, f, dur, v, out) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    o.connect(g);
    env(g, t, 0.002, v, 0.02, 0.22);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.35);
  },
  snare(t, f, dur, v, out) {
    noiseHit(t, v * 0.7, 1800, 'bandpass', 0.16, out);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 190;
    o.connect(g);
    env(g, t, 0.002, v * 0.4, 0.01, 0.08);
    g.connect(out);
    o.start(t);
    o.stop(t + 0.15);
  },
  hat(t, f, dur, v, out) {
    noiseHit(t, v * 0.35, 7000, 'highpass', 0.04, out);
  },
  tom(t, f, dur, v, out) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f || 160, t);
    o.frequency.exponentialRampToValueAtTime((f || 160) * 0.5, t + 0.3);
    o.connect(g);
    env(g, t, 0.003, v, 0.02, 0.35);
    g.connect(out);
    g.connect(send(out));
    o.start(t);
    o.stop(t + 0.45);
  },
};
// 반짝임: 좁은 대역의 잡음이 위로 미끄러지며 사라짐
function shimmer(t, v, dur) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 4;
  f.frequency.setValueAtTime(2400, t);
  f.frequency.exponentialRampToValueAtTime(6500, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(v, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  s.connect(f).connect(g).connect(sfxOut || sfxBus);
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
}
function noiseHit(t, v, freq, type, dur, out) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = ctx.createGain();
  env(g, t, 0.002, v, 0.005, dur);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.1);
}

// ───── 곡 ─────
// 주제 선율 (라단조, 16분음표 단위: [박, 음, 길이])
const THEME_MIN = [[0, 69, 6], [6, 74, 2], [8, 72, 4], [12, 69, 4], [16, 70, 6], [22, 69, 2], [24, 67, 8], [32, 65, 6], [38, 67, 2], [40, 69, 4], [44, 72, 4], [48, 67, 12], [60, 64, 4], [64, 69, 6], [70, 74, 2], [72, 76, 4], [76, 77, 4], [80, 74, 6], [86, 72, 2], [88, 70, 8], [96, 69, 4], [100, 67, 4], [104, 65, 4], [108, 64, 4], [112, 64, 6], [118, 69, 10]];
const THEME_MAJ = [[0, 69, 6], [6, 74, 2], [8, 73, 4], [12, 69, 4], [16, 71, 6], [22, 69, 2], [24, 64, 8], [32, 66, 6], [38, 67, 2], [40, 69, 4], [44, 74, 4], [48, 71, 12], [60, 67, 4], [64, 69, 6], [70, 74, 2], [72, 76, 4], [76, 78, 4], [80, 76, 6], [86, 74, 2], [88, 73, 8], [96, 71, 4], [100, 69, 4], [104, 67, 4], [108, 66, 4], [112, 64, 6], [118, 69, 10]];
const C = {
  Dm: [50, 57, 62, 65], Bb: [46, 53, 58, 62], F: [41, 53, 57, 60], Cmaj: [48, 55, 60, 64], Gm: [43, 55, 58, 62], A: [45, 57, 61, 64],
  Am: [45, 52, 57, 60], Fm7: [41, 48, 56, 60], G: [43, 50, 55, 59], Em: [40, 52, 55, 59], B: [47, 54, 59, 63],
  D: [50, 57, 62, 66], Bm: [47, 54, 59, 62], Gmaj: [43, 50, 59, 62], Amaj: [45, 52, 57, 61], Cm: [48, 55, 60, 63], Ab: [44, 51, 56, 60], Fmin: [41, 53, 56, 60], Gdom: [43, 50, 55, 59],
  Ecl: [40, 47, 53, 58], Fcl: [41, 48, 54, 59],
};
const melodyVoice = (mel, inst, v, oct = 0, len = 128) => (cur, bar, st, t, spb) => {
  const s = cur.step % len;
  for (const [p, m, d] of mel) if (p === s) play(inst, m + oct, t, d * spb, v, cur);
};
const padVoice = (v = 0.25, inst = 'pad') => (cur, bar, st, t, spb) => {
  if (st === 0) for (const m of cur.T.prog[bar].slice(1)) play(inst, m, t, 15 * spb, v, cur);
};
const bassVoice = (pattern, v = 0.35) => (cur, bar, st, t, spb) => {
  const p = pattern[st];
  if (p != null) play('bass', cur.T.prog[bar][0] + p - 12, t, spb * 1.8, v, cur);
};
const arpVoice = (steps, v = 0.18, inst = 'pluck', up = 12) => (cur, bar, st, t, spb) => {
  const i = steps.indexOf(st);
  if (i >= 0) {
    const ch = cur.T.prog[bar];
    play(inst, ch[1 + (i % 3)] + up, t, spb * 3, v, cur);
  }
};
const drums = (k, s, hh, v = 0.5) => (cur, bar, st, t) => {
  if (k.includes(st)) play('kick', 0, t, 0, v, cur);
  if (s.includes(st)) play('snare', 0, t, 0, v * 0.8, cur);
  if (hh.includes(st)) play('hat', 0, t, 0, v * 0.6, cur);
};

const TRACKS = {
  title: { bpm: 72, prog: [C.Dm, C.Bb, C.F, C.Cmaj, C.Dm, C.Bb, C.Gm, C.A], voices: [padVoice(0.22), melodyVoice(THEME_MIN, 'bell', 0.22), arpVoice([0, 6, 10], 0.08, 'pluck', 0)] },
  calm: { bpm: 64, prog: [C.Am, C.F, C.Cmaj, C.G], voices: [padVoice(0.2), arpVoice([0, 6, 12], 0.09, 'bell', 12)] },
  night: { bpm: 60, prog: [C.Dm, C.Bb, C.Gm, C.A], voices: [padVoice(0.2), arpVoice([0, 10], 0.07, 'bell', 12), (cur, bar, st, t, spb) => { if (st === 8 && bar % 2 === 1) play('pluck', cur.T.prog[bar][3] + 12, t, spb * 6, 0.07, cur); }] },
  camp: { bpm: 84, prog: [C.D, C.Bm, C.Gmaj, C.Amaj], voices: [arpVoice([0, 3, 6, 8, 11, 14], 0.12, 'pluck', 0), (cur, bar, st, t, spb) => { if (st === 0) play('bass', cur.T.prog[bar][0] - 12, t, spb * 14, 0.18, cur); }, padVoice(0.09)] },
  tension: { bpm: 96, prog: [C.Em, C.Cmaj, C.Am, C.B], voices: [bassVoice([0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 7, null], 0.28), padVoice(0.15), drums([], [], [4, 12], 0.35), (cur, bar, st, t, spb) => { if (st === 12 && bar === 3) play('bell', 75, t, spb * 4, 0.08, cur); }] },
  wood: { bpm: 66, prog: [C.Ecl, C.Fcl, C.Ecl, C.Dm], voices: [padVoice(0.16), (cur, bar, st, t, spb) => { if ((st === 0 || st === 7) && Math.random() < 0.6) play('pluck', cur.T.prog[bar][1 + Math.floor(Math.random() * 3)] + 12, t, spb * 4, 0.08, cur); }] },
  grey: { bpm: 50, prog: [C.Ecl, C.Fcl, C.Dm, C.Ecl], voices: [(cur, bar, st, t, spb) => { if (st === 0) for (const m of cur.T.prog[bar]) play('choir', m + 12, t, 16 * spb, 0.12, cur); }, (cur, bar, st, t, spb) => { if (st === 0) play('bass', cur.T.prog[bar][0] - 12, t, 16 * spb, 0.12, cur); }, (cur, bar, st, t, spb) => { if (st % 5 === 0 && Math.random() < 0.25) play('bell', 84 + Math.floor(Math.random() * 6), t, spb * 2, 0.04, cur); }] },
  battle: {
    bpm: 136, prog: [C.Dm, C.Bb, C.Cmaj, C.A],
    voices: [drums([0, 6, 8, 11], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14], 0.5), bassVoice([0, null, 0, 12, 0, null, 0, 12, 0, null, 0, 12, 0, 7, 10, 12], 0.32), padVoice(0.1),
      (cur, bar, st, t, spb) => { const R = [0, 3, 6, 8, 10, 12]; if (R.includes(st) && (cur.step >> 6) % 2 === 1) { const ch = cur.T.prog[bar]; play('lead', ch[1 + ((st >> 1) % 3)] + 12, t, spb * 1.6, 0.13, cur); } }],
  },
  boss: {
    bpm: 150, prog: [C.Cm, C.Ab, C.Fmin, C.Gdom],
    voices: [drums([0, 3, 8, 10, 11], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14], 0.55), bassVoice([0, 0, 12, 0, 0, 12, 0, 12, 0, 0, 12, 0, 10, 0, 7, 0], 0.32), (cur, bar, st, t, spb) => { if (st === 0) for (const m of cur.T.prog[bar].slice(1)) play('choir', m + 12, t, 15 * spb, 0.1, cur); },
      (cur, bar, st, t, spb) => { if ([0, 4, 6, 10, 14].includes(st)) play('lead', cur.T.prog[bar][1 + (st % 3)] + 12, t, spb * 1.4, 0.12, cur); }],
  },
  sad: { bpm: 58, prog: [C.Dm, C.Bb, C.F, C.Cmaj, C.Dm, C.Bb, C.Gm, C.A], voices: [padVoice(0.15), melodyVoice(THEME_MIN, 'bell', 0.2, -12)] },
  memory: { bpm: 66, prog: [C.Dm, C.Bb, C.F, C.Cmaj, C.Dm, C.Bb, C.Gm, C.A], voices: [melodyVoice(THEME_MIN, 'bell', 0.16, 12), arpVoice([0, 4, 8, 12], 0.05, 'bell', 24)] },
  hope: { bpm: 76, prog: [C.D, C.Amaj, C.Bm, C.Gmaj, C.D, C.Amaj, C.Gmaj, C.Amaj], voices: [padVoice(0.18), melodyVoice(THEME_MAJ, 'lead', 0.16), arpVoice([0, 4, 8, 12], 0.08, 'pluck', 0)] },
  final: {
    bpm: 112, prog: [C.Dm, C.Bb, C.F, C.Cmaj, C.Dm, C.Bb, C.Gm, C.A],
    voices: [drums([0, 8, 10], [4, 12], [2, 6, 10, 14], 0.5), (cur, bar, st, t, spb) => { if (st === 0) for (const m of cur.T.prog[bar].slice(1)) play('choir', m + 12, t, 15 * spb, 0.12, cur); }, melodyVoice(THEME_MIN, 'lead', 0.16), bassVoice([0, null, null, 0, null, null, 0, null, 0, null, null, 0, null, null, 7, null], 0.3)],
  },
  capital: { bpm: 70, prog: [C.Dm, C.Gm, C.Bb, C.A], voices: [(cur, bar, st, t, spb) => { if (st === 0) for (const m of cur.T.prog[bar].slice(1)) play('choir', m, t, 15 * spb, 0.11, cur); }, (cur, bar, st, t, spb) => { if (st === 0 || st === 8) play('tom', 90, t, 0, 0.22, cur); }, arpVoice([0, 8], 0.06, 'bell', 24)] },
};

// 곡마다 크기 맞춤: 조용한 곡을 다른 곡들과 비슷하게 끌어올림
const TRIM = { memory: 2.0, capital: 1.8, wood: 1.25, grey: 1.25, camp: 1.2, sad: 1.15, night: 1.1, calm: 1.05 };
let cur = null, fading = [], wantTrack = null;
function play(inst, m, t, dur, v, track) {
  INST[inst](t, mtof(m), Math.max(0.05, dur), v, track.gain);
}
function schedule() {
  if (!ctx) return;
  for (const tr of [cur, ...fading]) {
    if (!tr) continue;
    const spb = 60 / tr.T.bpm / 4;
    while (tr.next < ctx.currentTime + 0.25) {
      const st = tr.step % 16;
      const bar = Math.floor(tr.step / 16) % tr.T.prog.length;
      for (const v of tr.T.voices) v(tr, bar, st, tr.next, spb);
      tr.step++;
      tr.next += spb;
    }
  }
  fading = fading.filter((f) => ctx.currentTime < f.endAt);
}
export function playMusic(id, force = false) {
  wantTrack = id;
  if (!ctx) return;
  if (cur && cur.id === id && !force) return;
  if (cur) {
    cur.gain.gain.cancelScheduledValues(ctx.currentTime);
    cur.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.5);
    cur.endAt = ctx.currentTime + 2.2;
    fading.push(cur);
    cur = null;
  }
  if (!id || id === 'off' || !TRACKS[id]) return;
  const gain = ctx.createGain();
  gain.gain.value = 0.0001;
  gain.gain.setTargetAtTime(TRIM[id] || 1, ctx.currentTime + 0.1, 0.6);
  gain.connect(musicBus);
  cur = { id, T: TRACKS[id], gain, step: 0, next: ctx.currentTime + 0.15 };
}
export function currentMusic() {
  return wantTrack;
}

// ───── 환경음 ─────
let amb = null, wantAmb = null;
export function currentAmb() {
  return wantAmb;
}
export function playAmb(id) {
  wantAmb = id;
  if (!ctx) return;
  if (amb && amb.id === id) return;
  if (amb) {
    const a = amb;
    a.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.6);
    setTimeout(() => a.nodes.forEach((n) => n.stop && n.stop()), 2500);
    clearInterval(a.iv);
    amb = null;
  }
  if (!id || id === 'off') return;
  const g = ctx.createGain();
  g.gain.value = 0.0001;
  g.gain.setTargetAtTime(1, ctx.currentTime, 0.8);
  g.connect(ambBus);
  const nodes = [];
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  const lg = ctx.createGain();
  const lfo = ctx.createOscillator(), lfoG = ctx.createGain();
  lfo.frequency.value = 0.13;
  let iv = null;
  if (id === 'wind') {
    f.type = 'bandpass';
    f.frequency.value = 450;
    f.Q.value = 0.8;
    lg.gain.value = 0.25;
    lfoG.gain.value = 0.15;
  } else if (id === 'water') {
    f.type = 'lowpass';
    f.frequency.value = 420;
    lg.gain.value = 0.3;
    lfoG.gain.value = 0.12;
    lfo.frequency.value = 0.3;
  } else if (id === 'fire') {
    f.type = 'lowpass';
    f.frequency.value = 300;
    lg.gain.value = 0.2;
    lfoG.gain.value = 0.05;
    iv = setInterval(() => {
      if (Math.random() < 0.6) noiseHit(ctx.currentTime + Math.random() * 0.1, 0.08 + Math.random() * 0.1, 2500 + Math.random() * 2000, 'bandpass', 0.02, g);
    }, 120);
  } else if (id === 'crowd') {
    f.type = 'bandpass';
    f.frequency.value = 700;
    f.Q.value = 0.5;
    lg.gain.value = 0.18;
    lfoG.gain.value = 0.08;
    lfo.frequency.value = 0.4;
  } else if (id === 'hum') {
    f.type = 'lowpass';
    f.frequency.value = 160;
    lg.gain.value = 0.35;
    lfoG.gain.value = 0.1;
    const o = ctx.createOscillator();
    o.frequency.value = 55;
    const og = ctx.createGain();
    og.gain.value = 0.08;
    o.connect(og).connect(g);
    o.start();
    nodes.push(o);
  } else {
    f.type = 'lowpass';
    f.frequency.value = 200;
    lg.gain.value = 0.1;
    lfoG.gain.value = 0.05;
  }
  lfo.connect(lfoG).connect(lg.gain);
  src.connect(f).connect(lg).connect(g);
  src.start();
  lfo.start();
  nodes.push(src, lfo);
  amb = { id, g, nodes, iv };
}

// ───── 목소리 ─────
// 인물 id(외형)의 정해진 음을 한 번 냄 (think: 생각하는 말 — 먹먹하게) · when: 몇 초 뒤
export function voiceBlip(id, opt = {}, when = 0) {
  if (!ctx || vol.voice <= 0 || ctx.state !== 'running') return;
  if (!vkit) vkit = makeVoiceKit(ctx, voiceBus);
  vkit.blip(id, ctx.currentTime + 0.004 + when, opt);
}

// ───── 효과음 ─────
const last = {};
function gate(n, ms) {
  const t = performance.now();
  if (last[n] && t - last[n] < ms) return false;
  last[n] = t;
  return true;
}
function tone(f, dur, type = 'sine', v = 0.2, when = 0, slide = 0, out) {
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur);
  env(g, t, 0.005, v, dur * 0.3, dur * 0.7);
  o.connect(g).connect(out || sfxOut || sfxBus);
  o.start(t);
  o.stop(t + dur + 0.1);
}
// 잡음 한 번: 필터(대역 · 훑기) · 크기 · 오르는 시간 · 길이
function burst(t, o, out) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = o.type || 'bandpass';
  f.frequency.setValueAtTime(o.f, t);
  if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + (o.a ?? 0.001) + o.d);
  f.Q.value = o.q ?? 1;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(o.v, t + (o.a ?? 0.001));
  g.gain.exponentialRampToValueAtTime(0.0005, t + (o.a ?? 0.001) + o.d);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 1.5);
  s.stop(t + o.d + 0.05);
}
// 불길: 잡음 → 필터(오름) → 크기(일었다 사그라듦) → 일렁임(서로 다른 두 빠르기로 떨림)
function flame(t, o, out) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = o.type || 'lowpass';
  f.Q.value = o.q ?? 0.8;
  const end = t + o.a + o.d;
  f.frequency.setValueAtTime(o.f, t);
  f.frequency.exponentialRampToValueAtTime(o.f1, end);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(o.v, t + o.a);
  g.gain.exponentialRampToValueAtTime(0.0005, end);
  const fl = ctx.createGain();
  fl.gain.value = 1;
  if (o.fl) for (const r of [o.fr, o.fr * 1.37]) {
    const l = ctx.createOscillator(), lg = ctx.createGain();
    l.frequency.value = r * (0.9 + Math.random() * 0.2);
    lg.gain.value = o.fl / 2;
    l.connect(lg).connect(fl.gain);
    l.start(t);
    l.stop(end + 0.05);
  }
  s.connect(f).connect(g).connect(fl).connect(out);
  s.start(t, Math.random() * 1.5);
  s.stop(end + 0.05);
}
// 장작 타닥: 짧은 톡(높게) + 가끔 낮은 툭
function crackle(t, n, span, v, out) {
  for (let i = 0; i < n; i++) {
    const u = t + Math.random() * span, w = v * (0.4 + Math.random() * 0.6);
    burst(u, { f: 1600 + Math.random() * 2600, q: 2.5, d: 0.003 + Math.random() * 0.006, v: w }, out);
    if (Math.random() < 0.3) burst(u + 0.002, { type: 'lowpass', f: 500 + Math.random() * 400, d: 0.02, v: w * 0.8 }, out);
  }
}
// 화면을 누를 때: 잉걸이 타닥 튀고 치익 식는 소리 (누를 때마다 조금씩 다르게). 타이틀 화면에선 예전 클릭음
let lastTouch = -1e9;
export function touchSound(title) {
  if (!ctx || vol.sfx <= 0 || !gate('touch', 35)) return;
  lastTouch = performance.now();
  if (title) return play1('click', 1);
  const t = ctx.currentTime + 0.002;
  const out = ctx.createGain();
  out.gain.value = 0.64;
  out.connect(sfxBus);
  const vary = (x, k) => x * (1 + (Math.random() * 2 - 1) * k);
  burst(t, { type: 'highpass', f: vary(2800, 0.1), d: 0.009, v: 0.28 }, out);
  burst(t + 0.003, { f: vary(1300, 0.1), q: 1.6, d: 0.045, v: 0.14 }, out);
  burst(t + 0.002, { type: 'lowpass', f: 700, a: 0.004, d: 0.07, v: 0.08 }, out);
  burst(t + 0.01, { f: vary(3200, 0.1), f1: 2200, q: 1.2, a: 0.02, d: 0.19, v: 0.045 }, out);
  const n = Math.random() < 0.5 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const u = t + 0.03 + i * 0.035 + Math.random() * 0.02;
    burst(u, { type: 'highpass', f: vary(3400, 0.15), d: 0.005, v: 0.1 - i * 0.025 }, out);
    burst(u + 0.001, { f: vary(1900, 0.15), q: 2, d: 0.012, v: 0.045 }, out);
  }
}
// 누르자마자 난 터치음과 겹치는 단추 소리는 생략 (키보드로 할 때는 그대로)
const TAPPY = new Set(['click', 'tick', 'move']);
// p: 크기 배율 ('blip'만 음높이 배율)
let sfxOut = null;
export function sfx(name, p = 1) {
  if (!ctx || vol.sfx <= 0) return;
  if (TAPPY.has(name) && performance.now() - lastTouch < 800) return;
  sfxOut = sfxBus;
  if (p !== 1 && name !== 'blip' && name !== 'xp') {
    sfxOut = ctx.createGain();
    sfxOut.gain.value = p;
    sfxOut.connect(sfxBus);
    sfxOut.isSfx = true;
  }
  try {
    play1(name, p);
  } finally {
    sfxOut = sfxBus;
  }
}
function play1(name, p) {
  switch (name) {
    case 'blip':
      if (!gate('blip', 45)) return;
      tone(520 * p + Math.random() * 30, 0.04, 'triangle', 0.05);
      break;
    case 'tick':
      tone(900, 0.03, 'sine', 0.05);
      break;
    case 'xp': // 경험치가 차오름: 작은 똑딱 소리, 찰수록 조금씩 높아짐 (p = 0 → 1)
      tone(880 * Math.pow(2, p * 0.9), 0.035, 'sine', 0.035);
      break;
    case 'levelUp': // 레벨 업: 위로 오르는 짧은 종소리
      [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.22, 'triangle', 0.075, i * 0.07));
      shimmer(ctx.currentTime + 0.2, 0.12, 0.3);
      break;
    case 'click':
      tone(700, 0.04, 'square', 0.05);
      break;
    case 'move':
      tone(620, 0.03, 'triangle', 0.07);
      break;
    case 'confirm':
      tone(660, 0.06, 'triangle', 0.1);
      tone(990, 0.1, 'triangle', 0.08, 0.05);
      break;
    case 'cancel':
      tone(500, 0.06, 'triangle', 0.08);
      tone(360, 0.08, 'triangle', 0.06, 0.05);
      break;
    case 'deny':
      tone(180, 0.12, 'square', 0.06);
      break;
    case 'choice':
      tone(440, 0.3, 'sine', 0.06);
      tone(660, 0.4, 'sine', 0.05, 0.08);
      break;
    case 'trustUp':
      tone(523, 0.25, 'sine', 0.1);
      tone(784, 0.4, 'sine', 0.09, 0.12);
      break;
    case 'trustDown':
      tone(392, 0.3, 'sine', 0.1);
      tone(311, 0.45, 'sine', 0.09, 0.14);
      break;
    case 'item':
      tone(880, 0.08, 'triangle', 0.08);
      tone(1320, 0.15, 'triangle', 0.07, 0.07);
      break;
    case 'name':
      [659, 784, 988, 1319].forEach((f, i) => INST.bell(ctx.currentTime + i * 0.12, f, 0.3, 0.12, sfxOut));
      break;
    case 'card':
      INST.bell(ctx.currentTime, 294, 1, 0.15, sfxOut);
      INST.bell(ctx.currentTime + 0.02, 440, 1, 0.1, sfxOut);
      break;
    case 'page':
      noiseHit(ctx.currentTime, 0.15, 3000, 'bandpass', 0.12, sfxOut);
      break;
    case 'step':
      if (!gate('step', 200)) return;
      noiseHit(ctx.currentTime, 0.04, 600, 'lowpass', 0.05, sfxOut);
      break;
    case 'door':
      tone(120, 0.25, 'square', 0.06, 0, -40);
      noiseHit(ctx.currentTime, 0.1, 800, 'lowpass', 0.2, sfxOut);
      break;
    case 'hit':
      if (!gate('hit', 40)) return;
      noiseHit(ctx.currentTime, 0.3, 1500, 'bandpass', 0.1, sfxOut);
      tone(160, 0.12, 'square', 0.1, 0, -80);
      break;
    case 'crit':
      noiseHit(ctx.currentTime, 0.4, 2500, 'bandpass', 0.14, sfxOut);
      tone(220, 0.2, 'sawtooth', 0.1, 0, -150);
      tone(1200, 0.1, 'square', 0.05, 0.02);
      break;
    case 'slash':
      noiseHit(ctx.currentTime, 0.22, 4000, 'highpass', 0.12, sfxOut);
      break;
    case 'heal':
      [523, 659, 784].forEach((f, i) => tone(f, 0.3, 'sine', 0.07, i * 0.07));
      break;
    case 'light':
      [784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.4, 'sine', 0.06, i * 0.05));
      break;
    case 'lightUp': // 빛 1칸이 참: 작고 짧은 반짝임 (타격음을 가리지 않게)
      shimmer(ctx.currentTime, 0.07, 0.16);
      tone(1760, 0.1, 'sine', 0.022, 0.02);
      break;
    case 'lampFire': {
      // 등불을 휘두름: 불길이 화르륵 일었다 사그라짐 + 타닥 (휘두르기 시작할 때, 타격 조금 전)
      const t = ctx.currentTime, o = sfxOut || sfxBus;
      flame(t, { f: 450, f1: 1700, q: 0.7, a: 0.06, d: 0.26, v: 0.58, fl: 0.45, fr: 21 }, o);
      flame(t + 0.01, { type: 'bandpass', f: 900, f1: 2100, q: 0.9, a: 0.05, d: 0.18, v: 0.18 }, o);
      crackle(t + 0.04, 6, 0.3, 0.14, o);
      break;
    }
    case 'ashBurst': {
      // 빛에 닿은 재가 흩뿌려짐: 바람 같은 쉬익 (불 소리보다 작게)
      const t = ctx.currentTime, o = sfxOut || sfxBus;
      burst(t, { f: 3800, f1: 1400, q: 0.8, a: 0.045, d: 0.32, v: 0.088 }, o);
      burst(t + 0.01, { type: 'highpass', f: 7200, a: 0.04, d: 0.24, v: 0.02 }, o);
      break;
    }
    case 'ash':
      noiseHit(ctx.currentTime, 0.18, 900, 'bandpass', 0.35, sfxOut);
      tone(110, 0.4, 'sawtooth', 0.04, 0, -30);
      break;
    case 'guard':
      tone(330, 0.15, 'square', 0.07);
      noiseHit(ctx.currentTime, 0.15, 5000, 'highpass', 0.08, sfxOut);
      break;
    case 'stun':
      [880, 660, 880, 660].forEach((f, i) => tone(f, 0.06, 'square', 0.04, i * 0.06));
      break;
    case 'death':
      noiseHit(ctx.currentTime, 0.25, 600, 'lowpass', 0.6, sfxOut);
      tone(200, 0.6, 'sine', 0.08, 0, -150);
      break;
    case 'rest':
      [988, 1319, 1568, 1976].forEach((f, i) => INST.bell(ctx.currentTime + i * 0.09, f, 0.2, 0.07, sfxOut));
      break;
    case 'miss':
      tone(300, 0.15, 'sine', 0.05, 0, 200);
      break;
    case 'turn':
      tone(740, 0.05, 'triangle', 0.05);
      break;
    case 'victory':
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.1, i * 0.11));
      break;
    case 'defeat':
      [392, 349, 311, 262].forEach((f, i) => tone(f, 0.4, 'triangle', 0.09, i * 0.22));
      break;
    case 'bell':
      INST.bell(ctx.currentTime, 196, 2, 0.25, sfxOut);
      INST.bell(ctx.currentTime, 392, 2, 0.1, sfxOut);
      break;
    case 'thunder':
      noiseHit(ctx.currentTime, 0.6, 200, 'lowpass', 1.6, sfxOut);
      break;
    case 'boom':
      noiseHit(ctx.currentTime, 0.7, 300, 'lowpass', 1.0, sfxOut);
      tone(80, 0.8, 'sine', 0.2, 0, -40);
      break;
    case 'heart':
      tone(60, 0.15, 'sine', 0.25, 0, -10);
      tone(55, 0.15, 'sine', 0.2, 0.18, -10);
      break;
    case 'whoosh':
      noiseHit(ctx.currentTime, 0.2, 1200, 'bandpass', 0.4, sfxOut);
      break;
    case 'lamp':
      [262, 392, 523, 784].forEach((f) => INST.choir(ctx.currentTime, f, 1.5, 0.08, sfxOut));
      break;
  }
}
