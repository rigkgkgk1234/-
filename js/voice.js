// 캐릭터 목소리 (js/audio.js가 씀): 인물마다 정해진 한 음을 글자가 찍히는 동안 짧게 반복 (말소리 흉내 대신 '삑삑' 목소리)
//  f     : 그 인물의 음 (Hz) — 한 음만 씀
//  wave  : sine · triangle · square · sawtooth · pulseNN(펄스 폭 NN%)
//  lp/bp : 음색 필터 (lowpass / bandpass 주파수, q) · hp: 낮은 목소리의 맨 아래 성분 덜기
//  d     : 한 번 소리의 길이(초) · a: 시작 빠르기 · hold: 꼭대기에서 머무는 시간 (낮은 목소리를 꽉 차게)
//  gap   : 소리 사이 최소 간격(초) — 말 빠르기
//  bend  : 소리 머리 8ms 동안 몇 반음 위/아래에서 제 음으로 미끄러짐 (말투의 '억양', 그래도 한 음으로 들림)
//  fm    : [배수, 깊이] 쇳소리 · 종소리 색
//  noise : 숨소리 · 쉰 소리 양 · nf: 숨소리 대역
//  chorus: 두 겹으로 어긋나게 (센트) — 회색 속 영혼들
//  vib   : 떨림 (센트) · echo: 메아리 보내는 양
//  v     : 크기 (실제 크기는 아래 표에서 귀에 고르게 맞춤)
export const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
const N = { D2: 38, E2: 40, F2: 41, G2: 43, A2: 45, B2: 47, C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59, C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, B4: 71, C5: 72, D5: 74, E5: 76, F5: 77, G5: 79, A5: 81, B5: 83, C6: 84 };
const f = (k) => NOTE(N[k]);

export const VOICES = {
  // ── 일행
  ian: { name: '이안', note: 'A3', f: f('A3'), wave: 'pulse30', lp: 1500, q: 1, a: 0.004, d: 0.06, hold: 0.01, gap: 0.072, bend: 1, v: 1, desc: '낮고 차분한 중저음. 부드럽게 깎은 네모파' },
  mira: { name: '미라', note: 'E5', f: f('E5'), wave: 'sine', fm: [2, 0.55], a: 0.004, d: 0.075, gap: 0.07, bend: 2, noise: 0.04, nf: 4000, v: 1, desc: '맑고 높은 소리. 작은 종처럼 울림' },
  bran: { name: '브란', note: 'G2', f: f('G2'), wave: 'pulse40', lp: 1000, hp: 150, q: 0.8, a: 0.006, d: 0.09, hold: 0.025, gap: 0.095, bend: 0, noise: 0.03, nf: 900, v: 1, desc: '묵직하고 느린 저음. 거친 숨이 섞인 네모파' },
  serin: { name: '세린', note: 'C5', f: f('C5'), wave: 'pulse20', lp: 3200, q: 0.7, a: 0.004, d: 0.04, gap: 0.058, bend: -1, v: 1, desc: '날카롭고 빠른 소리. 끊어 말함' },
  corwin: { name: '코윈', note: 'D4', f: f('D4'), wave: 'pulse50', lp: 2100, q: 1, a: 0.003, d: 0.055, gap: 0.064, bend: 3, v: 1, desc: '힘찬 젊은 목소리. 머리가 살짝 올라감' },
  // ── 하솔 마을
  eda: { name: '에다', note: 'G4', f: f('G4'), wave: 'triangle', lp: 3000, a: 0.006, d: 0.075, gap: 0.08, bend: -1, vib: 12, v: 1, desc: '따뜻한 어머니 목소리. 살짝 떨림' },
  godwin: { name: '고드윈', note: 'C3', f: f('C3'), wave: 'square', lp: 900, hp: 195, q: 1, a: 0.008, d: 0.1, hold: 0.02, gap: 0.1, bend: 0, vib: 15, v: 1, desc: '늙은 촌장. 느리고 낮은 오르간 소리' },
  tobi: { name: '토비', note: 'B5', f: f('B5'), wave: 'pulse25', lp: 4200, q: 0.7, a: 0.003, d: 0.035, gap: 0.055, bend: 2, v: 1, desc: '아이. 아주 높고 짧은 소리' },
  smith: { name: '홀트', note: 'F2', f: f('F2'), wave: 'square', lp: 800, hp: 130, q: 0.8, a: 0.004, d: 0.07, hold: 0.025, gap: 0.09, bend: 0, noise: 0.04, nf: 700, v: 1, desc: '대장장이. 뭉툭하고 굵은 저음' },
  villager_m: { name: '마을 사람', note: 'F3', f: f('F3'), wave: 'pulse40', lp: 1500, hp: 260, q: 0.8, a: 0.004, d: 0.055, hold: 0.015, gap: 0.072, bend: 0, v: 1, desc: '평범한 남자 목소리' },
  villager_f: { name: '아낙', note: 'A4', f: f('A4'), wave: 'triangle', lp: 3200, a: 0.004, d: 0.05, gap: 0.064, bend: 1, v: 1, desc: '수다스러운 여자 목소리' },
  kid: { name: '아이', note: 'C6', f: f('C6'), wave: 'pulse25', lp: 4200, q: 0.7, a: 0.003, d: 0.032, gap: 0.055, bend: 2, v: 1, desc: '이름 없는 아이들' },
  // ── 소금 나루
  petro: { name: '페트로', note: 'G3', f: f('G3'), wave: 'sawtooth', bp: 1250, q: 3, a: 0.005, d: 0.065, hold: 0.015, gap: 0.072, bend: -2, v: 1, desc: '행정관. 콧소리 섞인 느끼한 소리' },
  ilsa: { name: '일사', note: 'F4', f: f('F4'), wave: 'sine', a: 0.01, d: 0.09, gap: 0.085, bend: 0, echo: 0.18, v: 1, desc: '사제. 부드럽고 성당처럼 살짝 울림' },
  fin: { name: '핀', note: 'G5', f: f('G5'), wave: 'pulse20', lp: 4000, q: 0.7, a: 0.003, d: 0.035, gap: 0.055, bend: 1, v: 1, desc: '거리의 아이. 높고 까칠한 소리' },
  physician: { name: '마르타', note: 'E4', f: f('E4'), wave: 'triangle', lp: 2600, a: 0.003, d: 0.05, hold: 0.01, gap: 0.064, bend: 0, v: 1, desc: '의원. 또박또박 빠른 소리' },
  guard: { name: '경비병', note: 'A2', f: f('A2'), wave: 'square', lp: 950, hp: 165, q: 1, a: 0.003, d: 0.05, hold: 0.02, gap: 0.075, bend: 0, v: 1, desc: '경비병. 딱딱한 저음' },
  merc: { name: '도르크', note: 'D2', f: f('D2'), wave: 'square', lp: 800, hp: 110, q: 0.8, a: 0.006, d: 0.075, hold: 0.025, gap: 0.09, bend: -1, noise: 0.05, nf: 600, v: 1, desc: '용병. 쉰 듯한 아주 낮은 소리' },
  // ── 재의 손
  kas: { name: '카스', note: 'B2', f: f('B2'), wave: 'pulse35', lp: 1100, hp: 185, q: 0.8, a: 0.004, d: 0.065, hold: 0.02, gap: 0.082, bend: 0, v: 1, desc: '반란군 우두머리. 어둡고 차가운 저음' },
  rebel: { name: '반란군', note: 'C3', f: f('C3'), wave: 'sawtooth', lp: 1000, hp: 195, q: 1, a: 0.004, d: 0.055, hold: 0.02, gap: 0.07, bend: 1, noise: 0.07, nf: 1200, v: 1, desc: '반란군. 거친 소리' },
  // ── 기사단 · 왕도
  knight: { name: '등불 기사', note: 'E3', f: f('E3'), wave: 'square', lp: 1600, hp: 250, fm: [3.5, 0.25], a: 0.003, d: 0.055, hold: 0.015, gap: 0.075, bend: 0, v: 1, desc: '투구 속 목소리. 살짝 쇳소리' },
  varek: { name: '바렉', note: 'D2', f: f('D2'), wave: 'square', lp: 1300, hp: 110, q: 1, a: 0.012, d: 0.13, hold: 0.02, gap: 0.11, bend: 0, chorus: 3, echo: 0.22, v: 1, desc: '대감시관. 깊고 무거운 오르간, 성당 울림' },
  nia: { name: '니아', note: 'A5', f: f('A5'), wave: 'triangle', lp: 5000, a: 0.004, d: 0.045, gap: 0.06, bend: 2, v: 1, desc: '브란의 딸. 밝고 높은 소리' },
  // ── 회색 속 영혼들 (메아리 · 두 겹 · 떨림)
  ela: { name: '엘라', note: 'D5', f: f('D5'), wave: 'sine', a: 0.01, d: 0.09, gap: 0.075, bend: 1, chorus: 9, vib: 20, echo: 0.35, v: 1, desc: '8년 전의 시종. 맑지만 멀리서 들리는 소리' },
  oren: { name: '오렌', note: 'G2', f: f('G2'), wave: 'pulse40', lp: 1000, hp: 150, a: 0.015, d: 0.13, hold: 0.02, gap: 0.11, bend: 0, chorus: 12, vib: 25, echo: 0.4, v: 1, desc: '이름을 잃은 수사. 텅 빈 저음' },
  sol: { name: '솔', note: 'C6', f: f('C6'), wave: 'sine', a: 0.008, d: 0.06, gap: 0.07, bend: 0, noise: 0.18, nf: 5000, chorus: 10, echo: 0.4, v: 1, desc: '재그림자 아이. 속삭이는 높은 소리' },
  hamel: { name: '하멜', note: 'A2', f: f('A2'), wave: 'sawtooth', lp: 800, hp: 165, q: 1.2, a: 0.008, d: 0.1, hold: 0.02, gap: 0.1, bend: -1, noise: 0.1, nf: 900, chorus: 8, echo: 0.35, v: 1, desc: '늙은 뱃사공의 혼. 쉰 저음' },
  garret: { name: '가렛', note: 'E3', f: f('E3'), wave: 'square', lp: 1200, hp: 250, q: 1.4, a: 0.003, d: 0.045, hold: 0.012, gap: 0.095, bend: 0, chorus: 5, echo: 0.3, v: 1, desc: '보고를 되풀이하는 기사의 혼. 딱딱 끊김' },
  teo: { name: '테오', note: 'A5', f: f('A5'), wave: 'sine', a: 0.004, d: 0.05, gap: 0.06, bend: 2, chorus: 8, echo: 0.3, v: 1, desc: '세린의 동생. 밝은 아이의 혼' },
  line: { name: '리네', note: 'F5', f: f('F5'), wave: 'triangle', lp: 4000, a: 0.008, d: 0.08, gap: 0.075, bend: 0, chorus: 9, vib: 15, echo: 0.35, v: 1, desc: '바렉의 딸. 여리고 슬픈 소리' },
  // 모르는 사람
  _default: { name: '기타', note: 'C4', f: f('C4'), wave: 'pulse35', lp: 2000, q: 0.8, a: 0.004, d: 0.055, gap: 0.072, bend: 0, v: 1, desc: '정해지지 않은 인물' },
};
// 같은 목소리를 쓰는 외형
export const ALIAS = { mira0: 'mira', archer: 'rebel' };
// 이름표만 있고 외형이 없는 인물
export const BY_NAME = { 아이: 'kid', 아이들: 'kid' };

// 크기 (게임과 같은 연결로 잰 값): 여자 · 아이 같은 높은 목소리는 모두 같은 크기(-19.5 LUFS)로,
//  낮은 목소리는 휴대폰 스피커에서도 묻히지 않게 더 크게 (리미터가 6.5dB 넘게 누르지 않는 데까지)
export const GAIN = {
  _default: 2.86, bran: 4.028, corwin: 2.042, eda: 2.264, ela: 1.429, fin: 3.055,
  garret: 1.739, godwin: 1.7, guard: 2.139, hamel: 4.122, ian: 1.906, ilsa: 1.584,
  kas: 3.98, kid: 2.511, knight: 1.446, line: 1.995, merc: 3.589, mira: 1.841,
  nia: 2.345, oren: 3.022, petro: 5.889, physician: 2.291, rebel: 3.76, serin: 4.17,
  smith: 3.551, sol: 1.585, teo: 1.8, tobi: 2.454, varek: 3.429, villager_f: 2.483,
  villager_m: 1.64
};

export function voiceOf(id) {
  id = ALIAS[id] || id;
  return VOICES[id] || VOICES._default;
}

// ctx · 나갈 곳을 받아 소리를 내는 도구를 만듦
export function makeVoiceKit(ctx, out) {
  const waves = {};
  const pulse = (d) => {
    if (waves[d]) return waves[d];
    const n = 48, re = new Float32Array(n), im = new Float32Array(n);
    for (let k = 1; k < n; k++) re[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * d);
    return (waves[d] = ctx.createPeriodicWave(re, im));
  };
  // 메아리 (회색 속 영혼 · 성당)
  const echoIn = ctx.createGain();
  const dl = ctx.createDelay(1);
  dl.delayTime.value = 0.14;
  const fb = ctx.createGain();
  fb.gain.value = 0.42;
  const elp = ctx.createBiquadFilter();
  elp.type = 'lowpass';
  elp.frequency.value = 2400;
  echoIn.connect(dl);
  dl.connect(elp);
  elp.connect(fb);
  fb.connect(dl);
  elp.connect(out);
  // 숨소리
  const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = nb.getChannelData(0);
  let s = 12345;
  for (let i = 0; i < nd.length; i++) {
    s = (s * 16807) % 2147483647;
    nd[i] = (s / 2147483647) * 2 - 1;
  }

  // 한 번 소리
  function blip(id, t, opt = {}) {
    let key = ALIAS[id] || id;
    if (!VOICES[key]) key = '_default';
    const V = VOICES[key];
    const vol = V.v * (GAIN[key] ?? 1) * (opt.think ? 0.6 : 1) * (opt.vol ?? 1);
    const hold = V.hold || 0;
    const end = t + V.a + hold + V.d;
    // 모양: 빠르게 올라가 (hold만큼 머문 뒤) 지수로 사라짐
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + V.a);
    if (hold) g.gain.setValueAtTime(vol, t + V.a + hold);
    g.gain.exponentialRampToValueAtTime(0.0008, end);
    // 음색 필터
    let head = g;
    if (V.lp || V.bp) {
      const fl = ctx.createBiquadFilter();
      fl.type = V.bp ? 'bandpass' : 'lowpass';
      fl.frequency.value = V.bp || V.lp;
      fl.Q.value = V.q || 0.8;
      fl.connect(g);
      head = fl;
    }
    // 낮은 목소리: 휴대폰 스피커가 못 내는 맨 아래 성분을 덜어 내고 그만큼 크게 (음은 그대로 들림)
    if (V.hp) {
      const hf = ctx.createBiquadFilter();
      hf.type = 'highpass';
      hf.frequency.value = V.hp;
      hf.Q.value = 0.7;
      hf.connect(head);
      head = hf;
    }
    // 생각하는 말: 먹먹하게
    let tail = g;
    if (opt.think) {
      const m = ctx.createBiquadFilter();
      m.type = 'lowpass';
      m.frequency.value = 900;
      g.connect(m);
      tail = m;
    }
    tail.connect(out);
    if (V.echo) {
      const es = ctx.createGain();
      es.gain.value = V.echo;
      tail.connect(es);
      es.connect(echoIn);
    }
    const stopAt = end + 0.02;
    const oscs = [];
    const layers = V.chorus ? [-V.chorus, V.chorus] : [0];
    for (const det of layers) {
      const o = ctx.createOscillator();
      if (V.wave.startsWith('pulse')) o.setPeriodicWave(pulse(+V.wave.slice(5) / 100));
      else o.type = V.wave;
      const f0 = V.bend ? V.f * Math.pow(2, V.bend / 12) : V.f;
      o.frequency.setValueAtTime(f0, t);
      if (V.bend) o.frequency.exponentialRampToValueAtTime(V.f, t + 0.008);
      o.detune.value = det;
      const og = ctx.createGain();
      og.gain.value = 1 / layers.length;
      o.connect(og).connect(head);
      oscs.push(o);
    }
    if (V.fm) {
      const m = ctx.createOscillator();
      m.frequency.value = V.f * V.fm[0];
      const mg = ctx.createGain();
      mg.gain.value = V.f * V.fm[1];
      m.connect(mg);
      for (const o of oscs) mg.connect(o.frequency);
      m.start(t);
      m.stop(stopAt);
    }
    if (V.vib) {
      const l = ctx.createOscillator();
      l.frequency.value = 7;
      const lg = ctx.createGain();
      lg.gain.value = V.vib;
      l.connect(lg);
      for (const o of oscs) lg.connect(o.detune);
      l.start(t);
      l.stop(stopAt);
    }
    for (const o of oscs) {
      o.start(t);
      o.stop(stopAt);
    }
    if (V.noise) {
      const ns = ctx.createBufferSource();
      ns.buffer = nb;
      const nf = ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = V.nf || 2000;
      nf.Q.value = 1;
      const ng = ctx.createGain();
      ng.gain.value = V.noise * 4;
      ns.connect(nf).connect(ng).connect(g);
      ns.start(t, Math.random() * 0.5);
      ns.stop(stopAt);
    }
  }
  return { blip };
}
