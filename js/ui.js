// 화면 UI: HUD · 카드 선택 · 메뉴 · 결과 · 상점 · 설정
import { icon } from './icons.js';
import { WEAPONS } from './weapons.js';
import { PASSIVES, LEGENDS, RARITY } from './abilities.js';
import { CHARACTERS, UPGRADES, upgradeCost, saveMeta } from './meta.js';
import { sfx, setSfx, setMusic, initAudio } from './audio.js';
import { xpNeed } from './game.js';
import { fmtTime } from './util.js';

const $ = (s) => document.querySelector(s);

export class UI {
  constructor(game, app) {
    this.g = game;
    this.app = app;
    game.ui = this;
    document.querySelectorAll('[data-ic]').forEach((el) => (el.innerHTML = icon(el.dataset.ic)));
    $('#btnPause').onclick = () => this.pause();
    const dash = $('#btnDash');
    dash.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      app.input.dash = true;
    });
    $('#btnReroll').onclick = () => {
      const o = this.g.reroll();
      if (o) this.renderCards(o, true);
    };
    window.addEventListener('keydown', (e) => {
      if (!$('#cards').classList.contains('hidden') && this.cardsReady) {
        const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code];
        if (n !== undefined) this.pickCard(n);
        if (e.code === 'KeyR') $('#btnReroll').click();
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (this.g.state === 'play') this.pause();
        else if (this.g.state === 'pause') this.resume();
      }
    });
    this._hp = -1;
  }

  // ───── HUD ─────
  onRunStart() {
    this.view = 'game';
    $('#hud').classList.remove('hidden');
    $('#screen').innerHTML = '';
    $('#screen').className = '';
    this.bossBar(null);
    this.refreshSlots();
    this.app.input.enabled = true;
    if (!this.g.meta.tutorial) {
      const t = $('#tutorial');
      t.innerHTML = '<b>화면 아무 곳이나 드래그</b>해서 이동하세요<br>공격은 <b>자동</b>! 오른쪽 아래 버튼은 <b>대시</b>(무적)<br>보석을 모아 레벨업하면 <b>카드 3장 중 하나</b>를 고릅니다';
      t.classList.remove('hidden');
      setTimeout(() => t.classList.add('hidden'), 7000);
      this.g.meta.tutorial = true;
      saveMeta(this.g.meta);
    }
  }

  updateHud() {
    const g = this.g;
    const need = xpNeed(g.level);
    $('#xpbar i').style.width = Math.min(100, (g.xp / need) * 100) + '%';
    $('#lv').textContent = 'Lv.' + g.level;
    const tt = fmtTime(g.time);
    if (this._t !== tt) $('#timer').textContent = this._t = tt;
    $('#kills').textContent = g.kills;
    $('#gold').textContent = g.gold;
    const p = g.player;
    const hp = Math.max(0, p.hp), mx = g.stats.maxHp;
    const r = (hp / mx) * 100;
    if (Math.abs(r - this._hp) > 0.2) {
      $('#hpbar i').style.width = r + '%';
      $('#hpbar em').style.width = r + '%';
      $('#hptext').textContent = `${Math.ceil(hp)}/${Math.round(mx)}`;
      this._hp = r;
      $('#vignette').classList.toggle('low', r < 30);
    }
    const d = $('#btnDash');
    const cd = p.dashCd / g.stats.dashCd;
    d.querySelector('circle').style.strokeDashoffset = 289 * cd;
    d.classList.toggle('cool', cd > 0);
    if (this.boss) $('#bossBar i').style.width = Math.max(0, (this.boss.hp / this.boss.maxHp) * 100) + '%';
  }

  refreshSlots() {
    const g = this.g;
    let h = '';
    for (const w of g.weapons) h += `<div class="slot ${w.evolved ? 'evo' : ''}">${icon(WEAPONS[w.id].icon)}<b>${w.evolved ? '★' : w.level}</b></div>`;
    for (const [id, lv] of Object.entries(g.passives)) h += `<div class="slot p">${icon(PASSIVES[id].icon)}<b>${lv}</b></div>`;
    for (const id of g.legends) h += `<div class="slot p lg">${icon(LEGENDS[id].icon)}</div>`;
    $('#slots').innerHTML = h;
  }

  hurt() {
    const v = $('#vignette');
    v.classList.add('hit');
    clearTimeout(this._vt);
    this._vt = setTimeout(() => v.classList.remove('hit'), 120);
  }

  banner(text, cls = '') {
    const b = $('#banner');
    b.className = '';
    void b.offsetWidth;
    b.textContent = text;
    b.className = 'show ' + cls;
  }

  bossBar(e) {
    this.boss = e;
    $('#bossBar').classList.toggle('hidden', !e);
    if (e) $('#bossName').textContent = e.B.name;
  }

  // ───── 카드 ─────
  showCards(cards, title, mode) {
    this.cardMode = mode;
    $('#tutorial').classList.add('hidden');
    this.app.input.reset();
    $('#cardTitle').textContent = title;
    $('#cards').classList.remove('hidden');
    this.renderCards(cards);
  }
  renderCards(cards, quick = false) {
    const row = $('#cardRow');
    row.innerHTML = '';
    this.cardsReady = false;
    cards.forEach((c, i) => {
      const el = document.createElement('button');
      el.className = `card ${c.rarity}`;
      let pips = '';
      if (c.max) {
        pips = '<div class="pips">';
        for (let k = 1; k <= c.max; k++) pips += `<i class="${k < c.lv ? 'on' : k === c.lv ? 'new' : ''}"></i>`;
        pips += '</div>';
      }
      el.innerHTML = `<span class="key">${i + 1}</span><div class="cic">${icon(c.icon)}</div><div class="body"><div class="head"><span class="rar">${RARITY[c.rarity].name}</span><span class="tag">${c.tag}</span></div><div class="nm">${c.name}</div><div class="ds">${c.desc}</div>${pips}</div>`;
      el.onclick = () => this.pickCard(i);
      row.appendChild(el);
      setTimeout(() => {
        el.classList.add('show');
        sfx.flip();
      }, (quick ? 40 : 120) + i * (quick ? 60 : 140));
    });
    // 이동 중 실수로 누르지 않도록 잠깐 대기
    setTimeout(() => (this.cardsReady = true), quick ? 250 : 650);
    $('#rerollN').textContent = `(${this.g.rerolls})`;
    $('#btnReroll').disabled = this.g.rerolls <= 0;
  }
  pickCard(i) {
    if (!this.cardsReady) return;
    this.cardsReady = false;
    const els = [...document.querySelectorAll('#cardRow .card')];
    els.forEach((el, k) => el.classList.add(k === i ? 'pick' : 'fade'));
    setTimeout(() => this.g.chooseCard(i), 260);
  }
  hideCards() {
    $('#cards').classList.add('hidden');
  }

  // ───── 화면들 ─────
  screen(html, dim = true) {
    const s = $('#screen');
    s.className = dim ? 'dim' : '';
    s.innerHTML = html;
    s.querySelectorAll('[data-ic]').forEach((el) => (el.innerHTML = icon(el.dataset.ic)));
    s.querySelectorAll('[data-a]').forEach((b) =>
      b.addEventListener('click', () => {
        initAudio();
        sfx.click();
        this.action(b.dataset.a, b.dataset);
      })
    );
  }

  title() {
    this.view = 'title';
    const m = this.g.meta;
    $('#hud').classList.add('hidden');
    this.app.input.enabled = false;
    this.screen(
      `<div class="title-wrap">
        <div class="logo"><div class="t1">룬 서바이버</div><div class="t2">심연의 카드</div></div>
        <div class="tspace"></div>
        <div class="goldline"><span class="ic" data-ic="gold"></span> ${m.gold.toLocaleString()} 골드</div>
        <button class="btn primary" data-a="select">출정하기</button>
        <div class="row"><button class="btn" data-a="shop">영구 강화</button><button class="btn" data-a="settings">설정</button></div>
        <button class="btn" data-a="help">게임 방법 · 기록</button>
        <p class="small">10분 동안 살아남아 심연의 군주를 쓰러뜨리세요</p>
      </div>`,
      false
    );
  }

  select() {
    this.view = 'select';
    const m = this.g.meta;
    this.selChar = this.selChar || m.lastChar;
    let h = '<div class="panel"><h2>영웅 선택</h2><div class="chars">';
    for (const [id, c] of Object.entries(CHARACTERS)) {
      const owned = m.chars.includes(id);
      const w = WEAPONS[c.start];
      h += `<button class="char ${this.selChar === id ? 'sel' : ''} ${owned ? '' : 'locked'}" data-a="pick" data-id="${id}">
        <div class="cn"><span class="dot" style="background:${c.color}"></span>${c.name}</div>
        <div>${c.desc}</div>
        <div class="st">체력 ${c.hp} · 속도 ${c.speed}<br><span class="ic" style="width:16px;height:16px">${icon(w.icon)}</span> ${w.name}</div>
        ${owned ? '' : `<div class="lock">🔒 ${c.cost} 골드</div>`}
      </button>`;
    }
    const c = CHARACTERS[this.selChar];
    const owned = m.chars.includes(this.selChar);
    h += `</div>
      ${owned ? '<button class="btn primary" data-a="go">시작!</button>' : `<button class="btn primary" data-a="unlock" ${m.gold < c.cost ? 'disabled' : ''}>${c.cost} 골드로 해금 (보유 ${m.gold})</button>`}
      <button class="btn" data-a="title">뒤로</button></div>`;
    this.screen(h);
  }

  shop() {
    this.view = 'shop';
    const m = this.g.meta;
    let h = `<div class="panel"><h2>영구 강화</h2><div class="goldline" style="text-align:center"><span class="ic" data-ic="gold"></span> ${m.gold.toLocaleString()} 골드</div><div class="uplist">`;
    for (const [id, u] of Object.entries(UPGRADES)) {
      const lv = m.up[id] || 0;
      const cost = upgradeCost(id, lv);
      let pp = '';
      for (let k = 0; k < u.max; k++) pp += `<i class="${k < lv ? 'on' : ''}"></i>`;
      h += `<div class="up"><span class="ic">${icon(u.icon)}</span><div class="ut"><b>${u.name}</b><br>${u.desc}<div class="pp">${pp}</div></div>
        ${lv >= u.max ? '<button class="btn" disabled>최대</button>' : `<button class="btn ${m.gold >= cost ? 'primary' : ''}" data-a="buy" data-id="${id}" ${m.gold >= cost ? '' : 'disabled'}>${cost}</button>`}</div>`;
    }
    h += `</div><button class="btn" data-a="title">뒤로</button></div>`;
    this.screen(h);
  }

  settings(from = 'title') {
    this.view = 'settings';
    this.setFrom = from;
    const s = this.g.meta.settings;
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${s[key] === v ? 'on' : ''}" data-a="set" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
    this.screen(`<div class="panel"><h2>설정</h2>
      <div class="set"><span>그래픽</span>${seg('quality', [['auto', '자동'], ['high', '높음'], ['medium', '보통'], ['low', '낮음']])}</div>
      <div class="set"><span>효과음</span>${seg('sfx', [[true, '켜기'], [false, '끄기']])}</div>
      <div class="set"><span>음악</span>${seg('music', [[true, '켜기'], [false, '끄기']])}</div>
      <div class="set"><span>화면 흔들림·진동</span>${seg('shake', [[true, '켜기'], [false, '끄기']])}</div>
      <div class="set"><span>피해 숫자</span>${seg('nums', [[true, '켜기'], [false, '끄기']])}</div>
      <p class="small">현재 그래픽: ${{ high: '높음', medium: '보통', low: '낮음' }[this.app.gfx.qualityName]} · 자동은 프레임에 맞춰 조절돼요</p>
      <button class="btn" data-a="${from === 'pause' ? 'pause' : 'title'}">뒤로</button></div>`);
  }

  help() {
    this.view = 'help';
    const b = this.g.meta.best;
    this.screen(`<div class="panel help"><h2>게임 방법</h2>
      <h4>이동 · 전투</h4><p>화면 아무 곳이나 드래그하면 조이스틱이 나타나요 (PC: WASD/방향키). 공격은 모두 자동! 대시(스페이스)는 잠깐 무적이 돼요.</p>
      <h4>카드 성장</h4><p>적이 떨어뜨린 보석을 모아 레벨업하면 카드 3장 중 하나를 골라요. 무기는 최대 6개, 패시브도 6개까지. 마음에 안 들면 [다시 뽑기].</p>
      <h4>무기 진화</h4><p>무기를 Lv.5까지 올리고 짝이 되는 패시브를 가지면 전설 <b>진화 카드</b>가 나와요. (예: 마력탄 + 시간의 모래 → 비전 폭풍)</p>
      <h4>엘리트 · 보스</h4><p>금빛 엘리트는 보물 상자를 떨어뜨려요. 3분 슬라임 왕, 6분 해골 기사단장, 10분 심연의 군주를 쓰러뜨리면 승리!</p>
      <h4>영구 강화</h4><p>모은 골드로 영구 강화를 사고 새 영웅을 해금하세요.</p>
      <h4>내 기록</h4><p>최장 생존 ${fmtTime(b.time)} · 최고 레벨 ${b.level} · 최다 처치 ${b.kills} · 승리 ${b.wins}회 / ${b.runs}판</p>
      <button class="btn" data-a="title">뒤로</button></div>`);
  }

  pause() {
    if (this.g.state !== 'play' && this.g.state !== 'pause') return;
    this.g.state = 'pause';
    this.view = 'pause';
    $('#tutorial').classList.add('hidden');
    this.app.input.reset();
    const g = this.g;
    let list = '';
    for (const w of g.weapons) list += `<div class="wd"><span class="ic">${icon(WEAPONS[w.id].icon)}</span><span style="flex:1">${w.evolved ? WEAPONS[w.id].evo.name : WEAPONS[w.id].name} ${w.evolved ? '(진화)' : 'Lv.' + w.level}</span></div>`;
    for (const [id, lv] of Object.entries(g.passives)) list += `<div class="wd"><span class="ic">${icon(PASSIVES[id].icon)}</span><span style="flex:1">${PASSIVES[id].name} Lv.${lv} — <span class="small">${PASSIVES[id].desc}</span></span></div>`;
    for (const id of g.legends) list += `<div class="wd"><span class="ic">${icon(LEGENDS[id].icon)}</span><span style="flex:1">${LEGENDS[id].name} — <span class="small">${LEGENDS[id].desc}</span></span></div>`;
    this.screen(`<div class="panel"><h2>일시 정지</h2>
      <button class="btn primary" data-a="resume">계속하기</button>
      <div class="row"><button class="btn" data-a="settingsP">설정</button><button class="btn" data-a="quit">포기하기</button></div>
      <div style="margin-top:10px">${list}</div></div>`);
  }
  resume() {
    this.view = 'game';
    $('#screen').innerHTML = '';
    this.g.state = 'play';
    this.app.input.enabled = true;
  }

  showResults(r) {
    this.view = 'results';
    $('#hud').classList.add('hidden');
    this.app.input.enabled = false;
    const max = Math.max(1, ...r.weapons.map((w) => w.dmg));
    const wl = r.weapons
      .sort((a, b) => b.dmg - a.dmg)
      .map((w) => `<div class="wd"><span class="ic">${icon(w.icon)}</span><span style="width:96px">${w.name} <span class="small">${w.lv}</span></span><div class="bar"><i style="width:${(w.dmg / max) * 100}%"></i></div><span style="width:56px;text-align:right">${w.dmg.toLocaleString()}</span></div>`)
      .join('');
    this.screen(`<div class="panel">
      <div class="res-title ${r.victory ? 'win' : 'lose'}">${r.victory ? '승리!' : '쓰러졌다…'}</div>
      <div class="stats">
        <div>생존 시간<b>${fmtTime(r.time)}</b></div><div>레벨<b>${r.level}</b></div>
        <div>처치<b>${r.kills.toLocaleString()}</b></div><div>모은 골드<b>${r.gold}</b></div>
      </div>
      ${wl}
      <div class="reward">모은 골드 ${r.gold} + 생존 보너스 ${r.timeBonus} + 처치 보너스 ${r.killBonus}${r.winBonus ? ' + 승리 보너스 ' + r.winBonus : ''}<br><span class="tot">+${r.total} 골드 획득</span> (보유 ${this.g.meta.gold.toLocaleString()})</div>
      <button class="btn primary" data-a="again">다시 도전</button>
      <div class="row"><button class="btn" data-a="shop">영구 강화</button><button class="btn" data-a="title">메인으로</button></div>
    </div>`);
  }

  action(a, d) {
    const m = this.g.meta;
    switch (a) {
      case 'title':
        this.app.toTitle();
        break;
      case 'select':
        this.select();
        break;
      case 'pick':
        this.selChar = d.id;
        this.app.showHero(d.id);
        this.select();
        break;
      case 'unlock': {
        const c = CHARACTERS[this.selChar];
        if (m.gold >= c.cost) {
          m.gold -= c.cost;
          m.chars.push(this.selChar);
          saveMeta(m);
          sfx.chest();
        }
        this.select();
        break;
      }
      case 'go':
      case 'again':
        this.g.start(a === 'again' ? this.g.charId : this.selChar);
        break;
      case 'shop':
        this.app.toTitle(false);
        this.shop();
        break;
      case 'buy': {
        const lv = m.up[d.id] || 0;
        const cost = upgradeCost(d.id, lv);
        if (m.gold >= cost && lv < UPGRADES[d.id].max) {
          m.gold -= cost;
          m.up[d.id] = lv + 1;
          saveMeta(m);
          sfx.levelup();
        }
        this.shop();
        break;
      }
      case 'settings':
        this.settings('title');
        break;
      case 'settingsP':
        this.settings('pause');
        break;
      case 'set': {
        let v = d.v;
        if (v === 'true') v = true;
        if (v === 'false') v = false;
        m.settings[d.k] = v;
        saveMeta(m);
        this.app.applySettings();
        this.settings(this.setFrom);
        break;
      }
      case 'help':
        this.help();
        break;
      case 'pause':
        this.g.state = 'play';
        this.pause();
        break;
      case 'resume':
        this.resume();
        break;
      case 'quit':
        $('#screen').innerHTML = '';
        this.g.state = 'play';
        this.g.quit();
        break;
    }
  }
}
