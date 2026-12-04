// DOM UI: 상단바 · 팔레트 · 퀘스트 · 토스트 · 모달
import { CATS, itemsFor, LEVELS } from './items.js';
import { iconURL } from './sprites.js';
import { sfx, audioState, setSfx, setMusic, initAudio } from './audio.js';
import { residentSay } from './residents.js';

const $ = (s) => document.querySelector(s);

const SUPPORT_TXT = {
  floor: '바닥 위에 놓기',
  ground: '흙·잔디 위에 심기',
  ceiling: '천장에 달기',
  wall: '벽지 위에 걸기',
};

export class UI {
  constructor(game, app) {
    this.g = game;
    this.app = app;
    this.cat = 'struct';
    document.querySelectorAll('img[data-icon]').forEach((im) => (im.src = iconURL(im.dataset.icon, 0, 48)));
    this.buildCats();
    this.buildPalette();
    this.bind();
    game.events.toast = (m, t) => this.toast(m, t);
    game.events.coins = () => this.updateTop();
    game.events.level = (lv) => this.levelUp(lv);
    game.events.quests = () => this.updateQuests();
    game.events.sel = () => this.hideInfo();
    this.updateTop();
    this.updateQuests();
  }

  bind() {
    $('#tHand').onclick = () => this.setTool({ type: 'hand' });
    $('#tErase').onclick = () => this.setTool({ type: 'erase' });
    $('#btnUndo').onclick = () => this.g.undo() || this.toast('되돌릴 작업이 없어요');
    $('#btnRedo').onclick = () => this.g.redo();
    $('#btnRooms').onclick = () => {
      this.g.showRooms = !this.g.showRooms;
      $('#btnRooms').classList.toggle('on', this.g.showRooms);
      sfx.click();
      if (this.g.showRooms && !this.g.world.rooms.length) this.toast('아직 방이 없어요. 벽과 바닥/천장으로 공간을 둘러싸고 벽지를 칠해보세요!');
    };
    $('#btnShot').onclick = () => this.screenshot();
    $('#btnMenu').onclick = () => this.menu();
    $('#qHead').onclick = () => {
      $('#quests').classList.toggle('collapsed');
      sfx.click();
    };
    $('#pClock').onclick = () => {
      const s = this.app.speed;
      this.app.speed = s === 1 ? 2 : s === 2 ? 4 : s === 4 ? 0 : 1;
      this.updateTop();
      sfx.click();
      this.toast(this.app.speed === 0 ? '⏸ 시간 정지' : `시간 속도 x${this.app.speed}`);
    };
  }

  setTool(tool) {
    this.g.tool = tool;
    $('#tHand').classList.toggle('on', tool.type === 'hand');
    $('#tErase').classList.toggle('on', tool.type === 'erase');
    document.querySelectorAll('.item').forEach((el) => el.classList.toggle('on', tool.type === 'item' && el.dataset.id === tool.def.id));
    this.g.ghost = null;
    sfx.click();
    let h = '';
    if (tool.type === 'hand') h = '드래그: 화면 이동 · 두 손가락: 확대/축소 · 입주민/방을 눌러 정보 보기';
    else if (tool.type === 'erase') h = '눌러서 지우기 (물건 → 블록 → 벽지 순) · 지우면 코인 환불';
    else {
      const d = tool.def;
      const how = d.kind === 'back' ? '배경벽 칠하기 (드래그 가능)' : d.kind === 'block' ? '블록 놓기 (드래그로 연속 배치)' : SUPPORT_TXT[d.support] || '놓기';
      h = `${d.name} · ${this.g.mode === 'free' ? '무료' : d.cost + '코인'} · ${how}${d.kind === 'obj' ? ' · 손을 떼면 설치' : ''}`;
    }
    this.hint(h);
  }

  hint(t) {
    $('#hint').textContent = t;
    clearTimeout(this._ht);
    this._ht = setTimeout(() => ($('#hint').textContent = ''), 5000);
  }

  buildCats() {
    const el = $('#cats');
    el.innerHTML = '';
    for (const c of CATS) {
      const b = document.createElement('button');
      b.className = 'cat' + (c.id === this.cat ? ' on' : '');
      b.innerHTML = `<img src="${iconURL(c.icon, 0, 32)}" alt=""><span>${c.name}</span>`;
      b.onclick = () => {
        this.cat = c.id;
        el.querySelectorAll('.cat').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        this.buildPalette();
        $('#palette').scrollLeft = 0;
        sfx.click();
      };
      el.appendChild(b);
    }
  }

  buildPalette() {
    const el = $('#palette');
    el.innerHTML = '';
    const coinIc = iconURL('coin', 0, 16);
    for (const d of itemsFor(this.cat)) {
      const b = document.createElement('button');
      const locked = !this.g.unlocked(d);
      b.className = 'item' + (locked ? ' locked' : '') + (this.g.tool && this.g.tool.def === d ? ' on' : '');
      b.dataset.id = d.id;
      b.dataset.lv = 'Lv.' + d.lvl;
      const icon = d.roof ? d.sprite + '_L' : d.sprite;
      b.innerHTML = `<div class="ic"><img src="${iconURL(icon, 0, 48)}" alt=""></div><div class="nm">${d.name}</div><div class="pr">${this.g.mode === 'free' ? '무료' : d.cost ? `<img src="${coinIc}" alt="">${d.cost}` : '무료'}</div>`;
      b.onclick = () => {
        if (!this.g.unlocked(d)) {
          sfx.error();
          this.toast(`🔒 집 등급 Lv.${d.lvl}에 열려요`, 'warn');
          return;
        }
        this.setTool({ type: 'item', def: d });
      };
      el.appendChild(b);
    }
    this.markAffordable();
  }

  markAffordable() {
    document.querySelectorAll('.item').forEach((b) => {
      const d = itemsFor(this.cat).find((x) => x.id === b.dataset.id);
      if (d) b.classList.toggle('poor', !this.g.canAfford(d.cost));
    });
  }

  updateTop() {
    const g = this.g;
    $('#coins').textContent = g.mode === 'free' ? '∞' : Math.floor(g.coins).toLocaleString();
    $('#lv').textContent = `Lv.${g.maxLevel}  ${g.maxLevel >= LEVELS.length ? 'MAX' : ''}`;
    $('#lvbar').style.width = g.levelProgress() * 100 + '%';
    $('#resN').textContent = g.people() + (g.cats() ? `+🐱${g.cats()}` : '');
    const s = this.app.speed;
    $('#spd').textContent = s === 1 ? '' : s === 0 ? '⏸' : 'x' + s;
    this.markAffordable();
  }

  updateClock() {
    const g = this.g;
    const h = g.hour();
    const hh = Math.floor(h), mm = Math.floor((h - hh) * 6) * 10;
    $('#clock').textContent = `${g.day}일 ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    $('#wx').textContent = g.weather === 'snow' ? '❄' : g.weather === 'rain' ? '☂' : h >= 6 && h < 19 ? '☀' : '☾';
  }

  updateQuests() {
    const list = $('#qList');
    const qs = this.g.activeQuests(window.innerHeight < 760 ? 2 : 3);
    const done = Object.keys(this.g.quests).length;
    $('#qCount').textContent = `${done}개 완료`;
    const s = this.g._stats;
    const html = qs
      .map((q) => {
        let pg = '';
        if (q.prog && s) {
          const [a, b] = q.prog(this.g, s);
          pg = `<span class="pg"><i style="width:${Math.min(100, (a / b) * 100)}%"></i></span>`;
        }
        return `<li>${q.text} <span class="rw">+${q.reward}</span>${pg}</li>`;
      })
      .join('');
    const out = html || '<li>모든 할 일을 끝냈어요! 자유롭게 꾸며보세요 ✨</li>';
    if (list.innerHTML !== out) list.innerHTML = out;
  }

  levelUp(lv) {
    this.toast(`⭐ 집 등급 상승! Lv.${lv} — 새 아이템이 열렸어요`, 'level');
    this.buildPalette();
  }

  toast(msg, type = '') {
    const box = $('#toasts');
    const t = document.createElement('div');
    t.className = 'toast ' + type;
    t.textContent = msg;
    box.appendChild(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => t.classList.add('out'), type === 'warn' ? 1600 : 2800);
    setTimeout(() => t.remove(), type === 'warn' ? 2000 : 3200);
  }

  // ── 정보 카드 ──
  showResident(r) {
    const g = this.g;
    const el = $('#info');
    const rm = g.roomOf(r);
    const img = r.spr.idle[0].toDataURL();
    const cat = r.kind === 'cat';
    el.innerHTML = `<button class="x">✕</button>
      <h3><img src="${img}" alt="">${r.name} ${cat ? '<small>(고양이)</small>' : ''}</h3>
      ${cat ? '' : `<div>행복도 ${r.happy}%</div><div class="hb"><i style="width:${r.happy}%"></i></div>`}
      <div>${r.homeless ? '살 곳을 찾고 있어요' : rm ? `사는 곳: ${rm.type} (★${rm.comfort})` : '집으로 가는 중'}</div>
      ${cat ? '' : `<div>하루 월세: ${g.rentOf(r)} 코인 · 거주 ${r.days}일째</div>`}
      <div class="say">“${residentSay(r)}”</div>`;
    el.classList.remove('hidden');
    el.querySelector('.x').onclick = () => this.hideInfo();
  }
  showRoom(rm) {
    const el = $('#info');
    const lines = [];
    lines.push(`크기 ${rm.size}칸 · 창문 ${rm.windows} · 조명 ${rm.lights} · 출입구 ${rm.doors}`);
    if (rm.beds) lines.push(`침대 ${rm.beds} (입주 가능 ${rm.valid ? rm.beds : 0}명)`);
    const tips = [];
    if (!rm.valid) tips.push(...rm.issues);
    if (rm.valid && !rm.windows) tips.push('창문을 달면 안락도가 올라가요');
    if (rm.valid && !rm.beds && rm.type === '빈 방') tips.push('가구를 놓아 방의 용도를 정해보세요');
    if (rm.valid && rm.comfort < 8) tips.push('장식·가구를 더하면 안락도(★)가 올라가요');
    el.innerHTML = `<button class="x">✕</button>
      <h3><img src="${iconURL('rooms', 0, 32)}" alt="">${rm.type} <span style="color:#b07a0a">★${rm.comfort}</span> ${rm.valid ? '<small style="color:#2a8a3a">완성된 방</small>' : '<small style="color:#b04a2a">미완성</small>'}</h3>
      <div>${lines.join('<br>')}</div>
      ${tips.length ? `<ul>${tips.map((t) => `<li>${t}</li>`).join('')}</ul>` : ''}`;
    el.classList.remove('hidden');
    el.querySelector('.x').onclick = () => this.hideInfo();
  }
  hideInfo() {
    $('#info').classList.add('hidden');
    this.g.selected = null;
  }

  // ── 모달 ──
  modal(html) {
    $('#modalBox').innerHTML = html;
    $('#modal').classList.remove('hidden');
    $('#modalBox').scrollTop = 0;
  }
  closeModal() {
    $('#modal').classList.add('hidden');
  }

  title(hasSave) {
    this.modal(`
      <img class="logo" src="${iconURL('home', 0, 96)}" alt="">
      <h2>도트 하우스</h2>
      <p style="text-align:center">블록을 쌓고 방을 꾸며<br>입주민이 살고 싶은 집을 지어보세요!</p>
      ${hasSave ? '<button class="mbtn primary" data-a="continue">이어하기</button>' : ''}
      <button class="mbtn ${hasSave ? '' : 'primary'}" data-a="new">새로 시작 (일반 모드)</button>
      <div class="row2">
        <button class="mbtn" data-a="example">예시 집으로 시작</button>
        <button class="mbtn" data-a="free">자유 모드</button>
      </div>
      <button class="mbtn" data-a="help">게임 방법</button>
      <p class="small" style="text-align:center">자유 모드: 코인 무한 · 모든 아이템 해금</p>
    `);
    this.wireModal();
  }

  menu() {
    sfx.click();
    this.modal(`
      <h2>메뉴</h2>
      <button class="mbtn primary" data-a="close">계속하기</button>
      <div class="row2">
        <button class="mbtn" data-a="sfx">효과음: ${audioState.sfx ? '켜짐' : '꺼짐'}</button>
        <button class="mbtn" data-a="music">음악: ${audioState.music ? '켜짐' : '꺼짐'}</button>
      </div>
      <button class="mbtn" data-a="help">게임 방법</button>
      <button class="mbtn" data-a="install">휴대폰에 설치하기</button>
      <button class="mbtn" data-a="save">지금 저장</button>
      <button class="mbtn" data-a="newask">새 게임…</button>
      <p class="small">모드: ${this.g.mode === 'free' ? '자유' : '일반'} · ${this.g.day}일차 · 번 돈 ${this.g.stats.earned || 0}코인 · 집 점수 ${this.g.score}</p>
    `);
    this.wireModal();
  }

  wireModal() {
    $('#modalBox').querySelectorAll('[data-a]').forEach((b) => {
      b.onclick = () => {
        initAudio();
        sfx.click();
        this.action(b.dataset.a);
      };
    });
  }

  action(a) {
    const g = this.g;
    switch (a) {
      case 'continue':
        this.closeModal();
        this.app.afterStart();
        break;
      case 'new':
      case 'free':
      case 'example':
        g.newGame(a === 'free' ? 'free' : 'normal', a === 'example');
        this.buildPalette();
        this.updateTop();
        this.updateQuests();
        this.closeModal();
        this.app.afterStart(true);
        g.save();
        break;
      case 'newask':
        this.modal(`<h2>새 게임</h2><p>지금 집은 사라져요. 정말 새로 시작할까요?</p>
          <button class="mbtn primary" data-a="new">일반 모드</button>
          <button class="mbtn" data-a="example">예시 집으로 시작</button>
          <button class="mbtn" data-a="free">자유 모드 (코인 무한)</button>
          <button class="mbtn" data-a="close">취소</button>`);
        this.wireModal();
        break;
      case 'close':
        this.closeModal();
        break;
      case 'sfx':
        setSfx(!audioState.sfx);
        this.app.savePrefs();
        this.menu();
        break;
      case 'music':
        setMusic(!audioState.music);
        this.app.savePrefs();
        this.menu();
        break;
      case 'save':
        this.toast(g.save() ? '저장했어요 💾' : '저장 실패', g.save() ? 'good' : 'warn');
        this.closeModal();
        break;
      case 'help':
        this.help();
        break;
      case 'install':
        this.install();
        break;
    }
  }

  help() {
    this.modal(`
      <h2>게임 방법</h2>
      <h4>🧱 짓기</h4>
      <p>아래 팔레트에서 아이템을 고르고 화면을 누르세요. 블록과 벽지는 <b>드래그</b>로 연속 배치, 가구는 <b>손을 뗄 때</b> 설치돼요.</p>
      <h4>✋ 조작</h4>
      <p>두 손가락: 이동·확대/축소 · [이동] 도구: 한 손가락으로 화면 이동 · [지우개]: 지우면 코인 100% 환불 · [취소/다시]로 실수 복구</p>
      <h4>🏠 방 만들기</h4>
      <p>벽·바닥·천장(블록)으로 공간을 <b>완전히 둘러싸고</b>, 안쪽을 모두 <b>벽지</b>로 칠한 뒤 <b>문(또는 사다리)</b>과 <b>조명</b>을 달면 방이 완성돼요. 오른쪽 [방] 버튼으로 확인!</p>
      <h4>🛏 입주민</h4>
      <p>완성된 방에 <b>침대</b>를 놓으면 입주민이 이사 와요. 매일 아침 7시에 <b>월세</b>를 내고, 기분 좋을 땐 머리 위 <b>동전</b>을 눌러 팁을 받을 수 있어요. 2층은 <b>사다리</b>로 연결하세요.</p>
      <h4>⭐ 안락도 & 등급</h4>
      <p>가구·장식·창문이 많을수록 방의 ★안락도가 오르고, 주방·욕실·거실이 있으면 입주민이 더 행복해져요. 집 점수가 오르면 등급이 올라 새 아이템이 열려요.</p>
      <h4>🌙 하루</h4>
      <p>하루는 6분. 밤엔 창문에 불이 켜지고 입주민은 침대로 가요. 시계를 누르면 시간 속도를 바꿀 수 있어요. 눈 오는 날엔 지붕에 눈이 쌓여요 ❄</p>
      <button class="mbtn primary" data-a="close">알겠어요!</button>
    `);
    this.wireModal();
  }

  install() {
    const canPrompt = !!this.app.installPrompt;
    this.modal(`
      <h2>휴대폰에 설치하기</h2>
      ${canPrompt ? '<button class="mbtn primary" data-a="doinstall">홈 화면에 바로 설치</button>' : ''}
      <h4>안드로이드 (크롬)</h4>
      <p>오른쪽 위 ⋮ 메뉴 → <b>“홈 화면에 추가”</b> 또는 <b>“앱 설치”</b>를 누르면 앱처럼 전체 화면으로 실행되고, 인터넷 없이도 플레이할 수 있어요.</p>
      <h4>APK 파일</h4>
      <p class="small">저장소의 GitHub Actions에서 빌드된 <b>dot-house-debug.apk</b>를 내려받아 설치할 수도 있어요 (README 참고).</p>
      <button class="mbtn" data-a="close">닫기</button>
    `);
    this.wireModal();
    const b = $('#modalBox').querySelector('[data-a="doinstall"]');
    if (b)
      b.onclick = async () => {
        const p = this.app.installPrompt;
        p.prompt();
        await p.userChoice.catch(() => {});
        this.app.installPrompt = null;
        this.closeModal();
      };
  }

  async screenshot() {
    sfx.click();
    const cv = this.app.renderer.snapshot();
    const url = cv.toDataURL('image/png');
    this.modal(`
      <h2>📸 우리 집 사진</h2>
      <img id="shotImg" src="${url}" alt="집 사진">
      <div class="row2">
        <button class="mbtn primary" id="shotSave">저장 / 공유</button>
        <button class="mbtn" data-a="close">닫기</button>
      </div>
    `);
    this.wireModal();
    $('#shotSave').onclick = async () => {
      const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
      const file = new File([blob], `dot-house-${Date.now()}.png`, { type: 'image/png' });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: '도트 하우스' });
          return;
        }
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      this.toast('사진을 저장했어요', 'good');
    };
  }
}
