// 게임 상태 · 저장/불러오기 · 영구 기록(엔딩, 읽은 대사, 설정)
import { TREE, XP_AT, MAX_LV, LV_FLOOR, HEROES, canPick } from './data/battle.js';

export const TRUST = { mira: '미라', bran: '브란', serin: '세린' };

export const ITEMS = {
  herb: { name: '약초', desc: '아군 하나의 체력을 40% 회복하고 재 1을 털어냅니다.', use: 'ally' },
  tonic: { name: '강장제', desc: '아군 모두의 체력을 25% 회복합니다.', use: 'party' },
  oil: { name: '등유', desc: '빛을 3 채웁니다.', use: 'self' },
  water: { name: '정화수', desc: '아군 하나의 재를 모두 씻어내고 체력을 조금 회복합니다.', use: 'ally' },
  // 중요한 물건 (전투에서 쓰지 않음)
  charm: { name: '토비의 부적', desc: '나무를 깎아 만든 서툰 등불 모양의 부적. "미라 누나 무사히 돌아오게 해 주세요." — 지니고 있으면 재가 한 칸 더 늦게 쌓입니다.', key: true },
  token: { name: '고드윈의 기사 휘장', desc: '촌장이 젊은 시절 받은 등불 기사단의 휘장. 녹이 슬었지만 문장은 또렷하다.', key: true },
  ledger: { name: '시종의 장부 (사본)', desc: '수도원에서 찾은 장부를 베낀 것. 바친 시종의 수와 회색의 경계가 나란히 적혀 있다.', key: true },
  journal: { name: '오렌의 일지', desc: '"이름을 돌려주면, 재는 흩어져 쉰다."', key: true },
  letter: { name: '리네의 편지', desc: '부치지 못한 편지. "아버지께. 저는 무섭지 않아요…"', key: true },
  ember_black: { name: '검은 잉걸', desc: '빛 대신 어둠이 고인 검은 돌. 손에 쥐면 얼어붙을 듯 차갑고, 속에서 무언가가 끓는다.', key: true },
  seal: { name: '행정관의 인장', desc: '소금 나루 행정관 페트로의 인장. 창고 장부에 찍힌 것과 같다.', key: true },
};

// 회색 속 이름들 — 이름의 책에 기록됨
export const NAMES = {
  sol: { name: '솔', where: '잿빛 숲, 느릅골', text: '엄마를 기다리던 아홉 살 아이. 엄마는 끝내 오지 않았지만, 솔은 이제 기다리지 않아도 된다.' },
  hamel: { name: '하멜', where: '소금 나루의 부두', text: '마지막 배를 띄우지 못한 늙은 뱃사공. 딸에게 "늦어서 미안하다"고 전해 달라고 했다.' },
  oren: { name: '오렌', where: '무너진 수도원 지하', text: '이름을 부르는 방법을 처음 적어 남긴 수사. 듣는 자 없이 혼자 시도했다가 재가 되었다.' },
  isak: { name: '이삭', where: '무너진 수도원', text: '오렌 수사의 제자. 지붕이 무너진 밤에도 스승이 지하에서 올라오기를 기다리며 자리를 지켰다.' },
  garret: { name: '가렛', where: '회색 한가운데', text: '오십 년 전 회색에 들어간 등불 기사. 끝내 하지 못한 보고를 마치고 나서야 쉴 수 있었다.' },
  ela: { name: '엘라', where: '회색 한가운데', text: '이안의 동생. 열여섯에 등불 시종이 되었다. 오빠가 이름을 불러 주기를 팔 년 동안 기다렸다.' },
  teo: { name: '테오', where: '회색 한가운데', text: '세린의 동생. 누나가 웃는 얼굴을 한 번만 더 보고 싶었다.' },
  corwin: { name: '코윈', where: '회색 한가운데', text: '소금 나루의 등불을 밝힌 젊은 기사. 죽어서도 대장에게 경례를 붙였다.' },
  miel: { name: '미엘', where: '왕도 아랫마을', text: '아랫마을 빵집의 맏딸. 시종이 되어 대등에 들어갔다가, 재가 되어 동생의 빵 냄새가 나는 골목으로 돌아왔다.' },
  line: { name: '리네', where: '대등 안', text: '바렉의 딸. 삼십 년 동안 불 속에서 아버지를 불렀다.' },
};

export const PARTY_INFO = {
  ian: { name: '이안', look: 'ian' },
  mira: { name: '미라', look: 'mira' },
  bran: { name: '브란', look: 'bran' },
  serin: { name: '세린', look: 'serin' },
  corwin: { name: '코윈', look: 'corwin' },
};

const clone = (o) => JSON.parse(JSON.stringify(o));

export class State {
  constructor() {
    this.reset();
  }
  reset(diff = 'normal') {
    this.v = { mira: 3, bran: 3, serin: 0 };
    this.items = { herb: 2, oil: 1 };
    this.party = ['ian'];
    this.names = [];
    this.log = [];
    this.skills = {};
    this.chapter = 0;
    this.scene = null;
    this.mode = 'script';
    this.playtime = 0;
    this.rested = 0;
    this.diff = diff;
    this.look = { mira: 'mira0' };
    // 파티 레벨 (일행 모두 같은 레벨) · 경험치 · 갈래마다 고른 것 { 동료: { 레벨: 고른 것 } }
    this.lv = 1;
    this.xp = 0;
    this.picks = {};
  }
  // 조건식에서 쓰는 이름 풀이
  get(id) {
    if (id === 'names') return this.names.length;
    if (id === 'ch') return this.chapter;
    if (id === 'rested') return this.rested;
    if (id.startsWith('p_')) return this.party.includes(id.slice(2));
    if (id.startsWith('n_')) return this.names.includes(id.slice(2));
    if (id.startsWith('i_')) return this.items[id.slice(2)] || 0;
    const v = this.v[id];
    return v === undefined ? 0 : v;
  }
  set(id, val = true) {
    this.v[id] = val;
  }
  unset(id) {
    delete this.v[id];
  }
  add(id, n) {
    this.v[id] = (Number(this.v[id]) || 0) + n;
    if (TRUST[id]) this.v[id] = Math.max(0, Math.min(10, this.v[id]));
  }
  item(id, n) {
    this.items[id] = Math.max(0, (this.items[id] || 0) + n);
    if (!this.items[id]) delete this.items[id];
  }
  addName(id) {
    if (this.names.includes(id)) return false;
    this.names.push(id);
    return true;
  }
  partyAdd(id) {
    if (!this.party.includes(id)) this.party.push(id);
  }
  partyRemove(id) {
    this.party = this.party.filter((p) => p !== id);
  }
  addLog(text) {
    this.log.push({ ch: this.chapter, text });
  }
  unlockSkill(ch, sk) {
    this.skills[ch] = this.skills[ch] || [];
    if (!this.skills[ch].includes(sk)) this.skills[ch].push(sk);
  }
  // ───── 파티 레벨 ─────
  // 경험치를 얻음 → { xp0, lv0 } (오른 레벨은 this.lv와 견주어 봄)
  gainXp(n) {
    const r = { xp0: this.xp, lv0: this.lv };
    this.xp += n;
    while (this.lv < MAX_LV && this.xp >= XP_AT[this.lv + 1]) this.lv++;
    if (this.lv >= MAX_LV) this.xp = Math.min(this.xp, XP_AT[MAX_LV]);
    return r;
  }
  // 장마다 정해진 가장 낮은 레벨 (전투를 건너뛰었거나 예전 저장이어도 너무 약하지 않게)
  syncFloor() {
    const f = LV_FLOOR[Math.max(0, Math.min(LV_FLOOR.length - 1, Math.floor(this.chapter) || 0))] || 1;
    if (this.lv < f) this.lv = f;
    this.xp = Math.max(this.xp, XP_AT[this.lv]);
  }
  // 아직 고르지 않은 갈래 ([레벨, 가, 나])
  pending(id) {
    const P = this.picks[id] || {};
    return (TREE[id] || []).filter(([l]) => l <= this.lv && !P[l]);
  }
  // 고를 것이 남은 동료 (지금 일행 가운데)
  pendingHeroes(list = this.party) {
    return list.filter((id) => HEROES[id] && this.pending(id).length);
  }
  pick(id, l, choice) {
    const P = (this.picks[id] = this.picks[id] || {});
    if (P[l]) return;
    // 배우지 않은 기술을 강하게 하는 특성은 못 고름 → 다른 쪽
    const t = (TREE[id] || []).find((x) => x[0] === l);
    if (t && !canPick(id, choice, P)) choice = choice === t[1] ? t[2] : t[1];
    P[l] = choice;
  }
  snapshot() {
    return clone({ v: this.v, items: this.items, party: this.party, names: this.names, log: this.log, skills: this.skills, chapter: this.chapter, scene: this.scene, mode: this.mode, playtime: this.playtime, rested: this.rested, diff: this.diff, look: this.look, lv: this.lv, xp: this.xp, picks: this.picks });
  }
  restore(s) {
    this.reset();
    Object.assign(this, clone(s));
    this.syncFloor();
  }
}

// ───── 영구 저장 ─────
const KEY = 'ashnames-v1';
const KEY_READ = 'ashnames-read';
const mem = {};
const ls = {
  get(k) {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : mem[k] ?? null;
    } catch {
      return mem[k] ?? null;
    }
  },
  set(k, v) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(k, v);
      else mem[k] = v;
    } catch {
      mem[k] = v;
    }
  },
};

export const DEFAULT_SETTINGS = {
  textSpeed: 1, // 0 느림 1 보통 2 빠름 3 즉시
  autoDelay: 1.6,
  music: 0.8, // 배경음 (음악 · 환경음)
  sfx: 0.7,
  voice: 1, // 인물 목소리
  font: 'pixel',
  shake: true,
  skipUnread: false,
  diff: 'normal',
  fontSize: 1,
};

// 손으로 저장하는 칸 (자동 저장 칸 'auto'는 따로)
export const SAVE_SLOTS = ['s1', 's2', 's3', 's4', 's5'];

export class Meta {
  constructor() {
    let d = null;
    try {
      d = JSON.parse(ls.get(KEY) || 'null');
    } catch {}
    d = d || {};
    this.settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
    // 예전 기본값(효과음 90%)을 그대로 쓰던 경우 새 기본값(70%)으로 · 목소리 크기는 새로 생김
    if (d.settings && !d.settings.sv && d.settings.sfx === 0.9) this.settings.sfx = DEFAULT_SETTINGS.sfx;
    // 예전 기본값(글자 빠름 · 목소리 80%)을 그대로 쓰던 경우 새 기본값(보통 · 100%)으로
    if (d.settings && (d.settings.sv || 0) < 3) {
      if (d.settings.textSpeed === 2) this.settings.textSpeed = DEFAULT_SETTINGS.textSpeed;
      if (d.settings.voice === 0.8) this.settings.voice = DEFAULT_SETTINGS.voice;
    }
    this.settings.sv = 3;
    this.endings = d.endings || {};
    this.chapters = d.chapters || {};
    this.saves = d.saves || {};
    this.namesSeen = d.namesSeen || [];
    this.runs = d.runs || 0;
    this.seenTutorial = d.seenTutorial || {};
    this.choiceStats = d.choiceStats || {};
    let r = [];
    try {
      r = JSON.parse(ls.get(KEY_READ) || '[]');
    } catch {}
    this.read = new Set(r);
    this._readDirty = false;
  }
  save() {
    ls.set(KEY, JSON.stringify({ settings: this.settings, endings: this.endings, chapters: this.chapters, saves: this.saves, namesSeen: this.namesSeen, runs: this.runs, seenTutorial: this.seenTutorial, choiceStats: this.choiceStats }));
  }
  markRead(id) {
    if (!this.read.has(id)) {
      this.read.add(id);
      this._readDirty = true;
    }
  }
  flushRead() {
    if (!this._readDirty) return;
    this._readDirty = false;
    ls.set(KEY_READ, JSON.stringify([...this.read]));
  }
}
