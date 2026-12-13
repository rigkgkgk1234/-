// 파티 레벨 화면: 전투 뒤 경험치 게이지 · 레벨 업 · 갈래 고르기 · 늦게 합류한 동료 따라잡기
import { HEROES, TREE, TRAITS, SKILLS, BRANCH, XP_AT, MAX_LV, statLvl, canPick, needsOf } from './data/battle.js';
import { portrait } from './art.js';
import { h, makeCanvas } from './util.js';
import { heroSkills } from './battle_core.js';
import { sfx } from './audio.js';

export const heroStats = (id, lv) => {
  const H = HEROES[id], l = statLvl(lv);
  return { hp: Math.round(H.hp[0] + H.hp[1] * l), atk: Math.round(H.atk[0] + H.atk[1] * l), def: Math.round(H.def[0] + H.def[1] * l) };
};
// 게이지: 처음과 끝은 천천히, 가운데는 빠르게
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

const isTrait = (k) => !!TRAITS[k];
const optName = (k) => (TRAITS[k] || SKILLS[k] || { name: k }).name;
const optDesc = (k) => (TRAITS[k] || SKILLS[k] || { desc: '' }).desc;
const optCost = (k) => {
  if (isTrait(k)) return '특성';
  const S = SKILLS[k];
  return S && S.cost ? `빛 ${S.cost}` : S && S.gain ? `빛 +${S.gain}` : '';
};
// 받침에 맞춰 을/를
const eul = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 && c % 28 ? '을' : '를'); };
// 기술을 강하게 하는 특성인데 그 기술을 배우지 않았으면: { never: 이제 배울 수 없음, text }
function lockInfo(id, k, P = {}) {
  if (canPick(id, k, P)) return null;
  const N = needsOf(k);
  const tiers = N.map((s) => (TREE[id] || []).find(([, a, b]) => a === s || b === s)).filter(Boolean);
  const never = tiers.length > 0 && tiers.every(([l]) => P[l]);
  const nm = eul(N.map((x) => (SKILLS[x] || { name: x }).name).join(' · '));
  return { never, text: never ? `${nm} 배우지 않아 고를 수 없어요` : `${nm} 배우면 고를 수 있어요` };
}
function face(G, id, size = 64) {
  const [c, g] = makeCanvas(size, size);
  g.drawImage(portrait(G.state.look[id] || id, 'neutral'), 0, 0, size, size);
  return c;
}
const gains = (id, a, b) => {
  const x = heroStats(id, a), y = heroStats(id, b);
  return [['체력', y.hp - x.hp], ['공격', y.atk - x.atk], ['방어', y.def - x.def]].filter(([, d]) => d > 0).map(([k, d]) => `${k} <b>+${d}</b>`).join(' · ');
};
// 고를 갈래가 기술인지 특성인지에 따라 단추 글
function pickLabel(S, ids) {
  const tiers = ids.flatMap((id) => S.pending(id));
  const t = tiers.filter(([l, a]) => isTrait(a)).length;
  const what = t === 0 ? '새 기술 고르기' : t === tiers.length ? '특성 고르기' : '기술 · 특성 고르기';
  return what + (ids.length > 1 ? ` (${ids.length}명)` : '');
}

// ───── 전투 뒤: 경험치 게이지 ─────
// o: { title, gain, xp0, lv0 } — 상태(S.xp · S.lv)는 이미 올라 있음
export function rewardScreen(G, o) {
  const S = G.state, ui = G.ui;
  const party = S.party.filter((id) => HEROES[id]);
  const xp1 = S.xp, lv1 = S.lv, ups = lv1 - o.lv0;
  return new Promise((done) => {
    const big = h('div', { class: 'big', text: `파티 레벨 ${o.lv0}` });
    const sub = h('div', { class: 'sm', text: ups ? '' : o.lv0 >= MAX_LV ? '최고 레벨' : '' });
    const fill = h('i');
    const bar = h('div', { class: 'xp' + (o.lv0 >= MAX_LV ? ' max' : '') }, fill);
    const left = h('span'), right = h('span');
    const rows = h('div', { class: 'lvrows' });
    const cta = h('button', { class: 'cta wait', text: '…' });
    const body = h('div', { class: 'lvup' }, h('div', { class: 'lvhead' }, big, sub), bar, h('div', { class: 'xpt' }, left, right), rows, h('div', { class: 'lvbtns' }, cta));
    const M = ui.openModal(o.title, body, { noClose: true });
    M.win.classList.add('lvwin');
    treeButton(G, M, { focus: S.pendingHeroes(party)[0] });
    // 동료 줄: 레벨이 처음 오를 때 나타남
    const rowEls = party.map((id) => {
      const up = h('div', { class: 'up' });
      const tag = h('span', { class: 'pick hidden' });
      const el = h('div', { class: 'who' + (ups ? ' ghost' : '') }, face(G, id), h('div', {}, h('div', { class: 'nm', text: HEROES[id].name }), up), tag);
      // 레벨이 오를 전투면 자리를 미리 잡아 둠 (나타날 때 창이 위로 튀지 않게)
      if (ups) {
        up.innerHTML = gains(id, o.lv0, lv1);
        rows.append(el);
      }
      return { id, el, up, tag };
    });
    let lvShown = o.lv0, t0 = null, finished = false, lastTick = 0, ticks = 0, raf = 0;
    const D = 1100 + Math.min(1200, o.gain * 8) + ups * 350; // ms
    const draw = (x) => {
      // x: 지금 보여 줄 경험치 (절대값)
      let l = lvShown;
      while (l < MAX_LV && x >= XP_AT[l + 1]) l++;
      if (l !== lvShown) levelUp(l);
      const lo = XP_AT[l], hi = l < MAX_LV ? XP_AT[l + 1] : lo;
      const f = l >= MAX_LV ? 1 : Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
      fill.style.width = (f * 100).toFixed(2) + '%';
      left.textContent = `경험치 +${Math.round(x - o.xp0)}`;
      right.textContent = l >= MAX_LV ? '최고 레벨' : `다음 레벨까지 ${Math.ceil(hi - x)}`;
    };
    const levelUp = (l) => {
      lvShown = l;
      big.textContent = `파티 레벨 ${l}`;
      big.classList.remove('pop');
      void big.offsetWidth;
      big.classList.add('pop');
      bar.classList.remove('flash');
      void bar.offsetWidth;
      bar.classList.add('flash');
      if (l >= MAX_LV) bar.classList.add('max');
      sub.textContent = '레벨 업!';
      sub.classList.add('on');
      sfx('levelUp');
      for (const r of rowEls) {
        if (!r.el.parentNode) rows.append(r.el);
        r.up.innerHTML = gains(r.id, o.lv0, l);
        r.el.classList.remove('ghost', 'pop');
        void r.el.offsetWidth;
        r.el.classList.add('pop');
      }
    };
    let readyAt = 0;
    const finish = () => {
      if (finished) return;
      finished = true;
      readyAt = performance.now() + 300; // 건너뛰려고 누른 손가락이 바로 '계속'까지 누르지 않게
      cancelAnimationFrame(raf);
      draw(xp1);
      const need = S.pendingHeroes(party);
      for (const r of rowEls) {
        if (!need.includes(r.id)) continue;
        const tr = S.pending(r.id).every(([l, a]) => isTrait(a));
        r.tag.textContent = tr ? '특성 고르기' : '기술 고르기';
        r.tag.classList.remove('hidden');
      }
      cta.classList.remove('wait');
      cta.textContent = need.length ? pickLabel(S, need) : '계속';
      let used = false;
      cta.onclick = async () => {
        if (used || performance.now() < readyAt) return;
        used = true;
        sfx('confirm');
        ui.modalKey = null;
        if (need.length) await pickFlow(G, need);
        else M.done();
        done();
      };
      ui.modalKey = (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'z') return cta.click(), true;
        return false;
      };
    };
    const frame = (now) => {
      if (finished) return;
      if (t0 === null) t0 = now + 350; // 창이 뜬 뒤 잠깐 멈췄다가 차오름
      const t = Math.max(0, Math.min(1, (now - t0) / D));
      const e = easeInOut(t);
      draw(o.xp0 + (xp1 - o.xp0) * e);
      // 차오르는 소리: 20칸마다 한 번 (가운데에서는 촘촘히, 끝에서는 드문드문)
      const k = Math.floor(e * 20);
      if (k > ticks && now - lastTick > 40) {
        ticks = k;
        lastTick = now;
        sfx('xp', e);
      }
      if (t >= 1) return finish();
      raf = requestAnimationFrame(frame);
    };
    draw(o.xp0);
    if (xp1 <= o.xp0) finish();
    else raf = requestAnimationFrame(frame);
    // 차오르는 중에 누르면 바로 끝까지
    M.win.addEventListener('pointerdown', () => !finished && finish());
    ui.modalKey = (e) => {
      if (!finished && (e.key === 'Enter' || e.key === ' ' || e.key === 'z')) return finish(), true;
      return false;
    };
  });
}

// ───── 장이 바뀌며 레벨이 오름 (게이지 없이) ─────
export function growScreen(G, lv0) {
  const S = G.state, ui = G.ui;
  const party = S.party.filter((id) => HEROES[id]);
  return new Promise((done) => {
    const rows = h('div', { class: 'lvrows' });
    for (const id of party) rows.append(h('div', { class: 'who' }, face(G, id), h('div', {}, h('div', { class: 'nm', text: HEROES[id].name }), h('div', { class: 'up', html: gains(id, lv0, S.lv) }))));
    const need = S.pendingHeroes(party);
    const cta = h('button', { class: 'cta', text: need.length ? pickLabel(S, need) : '계속' });
    const body = h('div', { class: 'lvup' }, h('div', { class: 'lvhead' }, h('div', { class: 'big pop', text: `파티 레벨 ${S.lv}` }), h('div', { class: 'sm on', text: '먼 길을 오며 일행이 단단해졌다' })), rows, h('div', { class: 'lvbtns' }, cta));
    const M = ui.openModal('성장', body, { noClose: true });
    M.win.classList.add('lvwin');
    treeButton(G, M, { focus: need[0] });
    sfx('levelUp');
    let used = false;
    cta.onclick = async () => {
      if (used) return;
      used = true;
      sfx('confirm');
      ui.modalKey = null;
      if (need.length) await pickFlow(G, need);
      else M.done();
      done();
    };
    ui.modalKey = (e) => (e.key === 'Enter' || e.key === ' ' ? (cta.click(), true) : false);
  });
}

// ───── 늦게 합류한 동료: 파티 레벨에 맞춰 자라고 놓친 갈래를 고름 ─────
export function joinScreen(G, ids) {
  const S = G.state, ui = G.ui;
  ids = ids.filter((id) => HEROES[id] && S.pending(id).length);
  if (!ids.length) return Promise.resolve();
  return new Promise((done) => {
    const body = h('div', { class: 'lvup' });
    for (const id of ids) {
      const a = heroStats(id, 1), b = heroStats(id, S.lv);
      body.append(h('div', { class: 'ph' }, face(G, id), h('div', {},
        h('div', { class: 't1', text: `${HEROES[id].name} · Lv ${S.lv}` }),
        h('div', { class: 't2', html: S.lv > 1 ? `파티 레벨에 맞춰 성장했습니다.<br>체력 ${a.hp} → ${b.hp} · 공격 ${a.atk} → ${b.atk}` : '파티에 합류했습니다.' }))));
      if (ids.length === 1)
        for (const [l, x, y] of S.pending(id))
          body.append(h('div', { class: 'tier' }, h('span', { class: 'l', text: `Lv ${l}` }), h('span', { class: 'o', html: `${optName(x)} <i>또는</i> ${optName(y)}` }), h('span', { class: 'k', text: isTrait(x) ? '특성' : '기술' })));
    }
    const n = ids.reduce((s, id) => s + S.pending(id).length, 0);
    body.append(h('div', { class: 'note', text: `그동안 놓친 갈래 ${n}개를 고를 수 있어요. 한 번 고르면 바꿀 수 없어요.` }));
    const rec = recommend(S, ids);
    const one = h('button', { class: 'cta', text: '하나씩 고르기' });
    const auto = h('button', { class: 'cta dim', text: `추천대로 고르기${ids.length === 1 ? ` (${recText(ids[0], rec)})` : ''}` });
    body.append(h('div', { class: 'lvbtns' }, one, auto));
    const M = ui.openModal(ids.length === 1 ? `${HEROES[ids[0]].name} 합류` : '일행 합류', body, { noClose: true });
    M.win.classList.add('lvwin');
    treeButton(G, M, { focus: ids[0] });
    sfx('page');
    let used = false;
    one.onclick = async () => {
      if (used) return;
      used = true;
      sfx('confirm');
      ui.modalKey = null;
      await pickFlow(G, ids);
      done();
    };
    auto.onclick = () => {
      if (used) return;
      used = true;
      sfx('confirm');
      ui.modalKey = null;
      for (const [id, l, k] of rec) S.pick(id, l, k);
      M.done();
      done();
    };
    ui.modalKey = (e) => (e.key === 'Enter' ? (one.click(), true) : false);
  });
}
// 추천: 갈래를 번갈아 (기술은 앞쪽 갈래부터, 특성은 그 반대 → 한쪽에 치우치지 않게)
function recommend(S, ids) {
  const out = [];
  // Lv2 · 3 가 → Lv4 · 5 나 → Lv6 · 7 가 → Lv8 · 9 나 (배우지 않은 기술의 강화는 건너뜀)
  for (const id of ids) {
    const P = { ...(S.picks[id] || {}) };
    for (const [l, a, b] of S.pending(id)) {
      let k = Math.floor((l - 2) / 2) % 2 === 0 ? a : b;
      if (!canPick(id, k, P)) k = k === a ? b : a;
      P[l] = k;
      out.push([id, l, k]);
    }
  }
  return out;
}
function recText(id, rec) {
  const [A, B] = BRANCH[id];
  let a = 0, b = 0;
  for (const [who, l, k] of rec) if (who === id) (TREE[id].find((t) => t[0] === l)[1] === k ? a++ : b++);
  return [a && `${A} ${a}`, b && `${B} ${b}`].filter(Boolean).join(' · ');
}

// ───── 갈래 고르기: 동료마다 · 레벨마다 차례로 ─────
export async function pickFlow(G, ids) {
  const S = G.state;
  const steps = ids.flatMap((id) => S.pending(id).map(([l]) => [id, l]));
  let M = null;
  for (let i = 0; i < steps.length; i++) {
    const [id, l] = steps[i];
    const tier = (TREE[id] || []).find((t) => t[0] === l);
    if (!tier || (S.picks[id] || {})[l]) continue;
    const r = await pickOne(G, id, tier, steps, i);
    M = r.M;
    S.pick(id, l, r.k);
  }
  G.ui.modalKey = null;
  if (M) M.done();
}
function pickOne(G, id, [l, a, b], steps, i) {
  const ui = G.ui;
  return new Promise((done) => {
    const trait = isTrait(a);
    const [A, B] = BRANCH[id] || ['', ''];
    const P = G.state.picks[id] || {};
    // 배우지 않은 기술을 강하게 하는 특성은 고를 수 없음 (다른 쪽이 정해짐)
    const why = { [a]: lockInfo(id, a, P), [b]: lockInfo(id, b, P) };
    let sel = null;
    const cta = h('button', { class: 'cta off', text: trait ? '고를 특성을 누르세요' : '고를 기술을 누르세요' });
    const opt = (k, tag, cls) => {
      const el = h('div', { class: 'lvopt' + (why[k] ? ' locked' : ''), role: 'button' },
        h('span', { class: 'tag ' + cls, text: tag }), h('span', { class: 'n', text: optName(k) }), h('span', { class: 'c', text: optCost(k) }),
        h('div', { class: 'd', text: optDesc(k) }),
        why[k] ? h('div', { class: 'why', text: '잠김 · ' + why[k].text }) : '');
      el.addEventListener('click', () => choose(k, el));
      return el;
    };
    const oa = opt(a, A, 'a'), ob = opt(b, B, 'b');
    const choose = (k, el, quiet) => {
      if (why[k]) {
        sfx('deny');
        el.classList.remove('nope');
        void el.offsetWidth;
        el.classList.add('nope');
        return;
      }
      if (sel === k) return;
      if (!quiet) sfx('move');
      sel = k;
      oa.classList.toggle('sel', el === oa);
      ob.classList.toggle('sel', el === ob);
      cta.classList.remove('off');
      cta.textContent = `${optName(k)} ${trait ? '익히기' : '배우기'}`;
    };
    const forced = why[a] ? b : why[b] ? a : null;
    if (forced) choose(forced, forced === a ? oa : ob, true);
    const multi = new Set(steps.map(([x]) => x)).size < steps.length;
    const stepEls = steps.length > 1 ? h('div', { class: 'steps' }, ...steps.map(([x, lx], j) => h('span', { class: j < i ? 'done' : j === i ? 'cur' : '', text: HEROES[x].name + (multi ? ` ${lx}` : '') + (j < i ? ' ✓' : '') }))) : '';
    const body = h('div', { class: 'lvup' },
      h('div', { class: 'ph' }, face(G, id), h('div', {}, h('div', { class: 't1', text: HEROES[id].name }), h('div', { class: 't2', html: forced ? '배우지 않은 기술의 강화는 고를 수 없어<br>이번엔 이 갈래로 정해집니다.' : '둘 가운데 하나를 고릅니다.<br>한 번 고르면 바꿀 수 없어요.' }))),
      oa, ob, h('div', { class: 'lvbtns' }, cta, stepEls));
    const M = ui.openModal(`Lv ${l} · ${trait ? '특성' : '기술'} 고르기`, body, { noClose: true });
    M.win.classList.add('lvwin');
    treeButton(G, M, { focus: id, now: { id, l } });
    cta.onclick = () => {
      if (!sel) return sfx('deny');
      sfx('confirm');
      done({ k: sel, M });
    };
    ui.modalKey = (e) => {
      if (e.key === '1' || e.key === 'ArrowUp') return choose(a, oa), true;
      if (e.key === '2' || e.key === 'ArrowDown') return choose(b, ob), true;
      if (e.key === 'Enter' || e.key === ' ') return cta.click(), true;
      return false;
    };
  });
}

// ───── 기술 · 특성 보기 (여정의 기록 > 기술 · 레벨 창의 단추) ─────
// o: { focus: 처음 보여 줄 동료, now: { id, l } 지금 고르는 칸 }
export function treeView(G, o = {}) {
  const S = G.state;
  const party = S.party.filter((id) => HEROES[id] && TREE[id]);
  const box = h('div', { class: 'lvup tv' });
  box.append(h('div', { class: 'logline', html: `파티 레벨 <b style="color:var(--amber)">${S.lv}</b>` + (S.lv < MAX_LV ? ` · 다음 레벨까지 ${XP_AT[S.lv + 1] - S.xp}` : ' · 최고 레벨') }));
  if (!party.length) return box;
  const pane = h('div');
  const chips = [];
  const show = (id) => {
    for (const [cid, el] of chips) el.classList.toggle('on', cid === id);
    pane.innerHTML = '';
    pane.append(heroTree(G, id, o.now));
  };
  // 동료가 여럿이면 위에 고르는 칸 (아직 고를 것이 남은 동료엔 점)
  if (party.length > 1) {
    const row = h('div', { class: 'tvchips' });
    for (const id of party) {
      const el = h('button', { class: 'tvchip' }, face(G, id, 32), h('span', { text: HEROES[id].name }), S.pending(id).length ? h('i', { class: 'dot' }) : '');
      el.addEventListener('click', () => {
        if (el.classList.contains('on')) return;
        sfx('move');
        show(id);
      });
      chips.push([id, el]);
      row.append(el);
    }
    box.append(row);
  }
  box.append(pane);
  show(party.includes(o.focus) ? o.focus : party[0]);
  box.append(h('div', { class: 'note', html: '· 칸을 누르면 설명이 나와요.<br>· 고른 갈래는 바꿀 수 없어요.' + (o.inLevel ? '' : ' 아직 고르지 않은 것은 다음 전투 전에 고릅니다.') }));
  return box;
}
function heroTree(G, id, now) {
  const S = G.state, P = S.picks[id] || {};
  const [A, B] = BRANCH[id];
  const st = heroStats(id, S.lv);
  const left = S.pending(id).length;
  const wrap = h('div', { class: 'tvh' },
    h('div', { class: 'ph' }, face(G, id), h('div', {},
      h('div', { class: 't1', text: `${HEROES[id].name} · Lv ${S.lv}` }),
      h('div', { class: 't2', html: `체력 ${st.hp} · 공격 ${st.atk} · 방어 ${st.def}` + (left ? `<br><span class="left">고를 갈래 ${left}개</span>` : '') }))));
  const tree = h('div', { class: 'tree' }, h('div', { class: 'hd' }, h('span'), h('span', { text: A }), h('span', { text: B })));
  // 칸을 누르면 그 줄 아래에 설명 (한 번에 하나)
  let openEl = null, dsc = null;
  const tell = (k, el, row, q) => {
    const same = openEl === el;
    if (openEl) openEl.classList.remove('sel');
    if (dsc) dsc.remove();
    openEl = dsc = null;
    sfx('move');
    if (same) return;
    openEl = el;
    el.classList.add('sel');
    const c = optCost(k);
    dsc = h('div', { class: 'dsc' }, h('b', { text: optName(k) }), c ? h('span', { class: 'c', text: c }) : '', h('div', { text: optDesc(k) }), q ? h('div', { class: 'why', text: (q.never ? '잠김 · ' : '') + q.text }) : '');
    row.after(dsc);
  };
  const cell = (k, cls, row, q) => {
    const el = h('div', { class: 'o' + cls, role: 'button', text: optName(k), title: optDesc(k) + (q ? ` (${q.text})` : '') });
    el.addEventListener('click', () => tell(k, el, row, q));
    return el;
  };
  // Lv1: 처음부터 가진 기술 (+ 이야기 속에서 얻은 기술)
  const base = heroSkills(id, S.chapter, (S.skills || {})[id] || []);
  const r1 = h('div', { class: 'r base' });
  r1.append(h('div', { class: 'lv', html: 'Lv1<br>기본' }), h('div', { class: 'bs' }, ...base.map((k) => cell(k, ' on', r1))));
  tree.append(r1);
  for (const [l, a, b] of TREE[id]) {
    const lock = l > S.lv, c = P[l], open = !lock && !c;
    const isNow = now && now.id === id && now.l === l;
    const r = h('div', { class: 'r' + (isNow ? ' now' : open ? ' open' : '') });
    // 아직 정하지 않은 줄: 배우지 않은 기술의 강화면 막힘(이제 못 배움) · 조건(배우면 열림)
    const info = (k) => (c ? null : lockInfo(id, k, P));
    const cls = (k) => {
      const q = info(k);
      return (c === k ? ' on' : '') + (lock || (c && c !== k) || (q && q.never) ? ' lock' : '') + (q ? (q.never ? ' no' : ' cond') : '');
    };
    r.append(h('div', { class: 'lv' + (isTrait(a) ? ' t' : ''), html: `Lv${l}` + (isTrait(a) ? '<br>특성' : '') }), cell(a, cls(a), r, info(a)), cell(b, cls(b), r, info(b)));
    tree.append(r);
  }
  wrap.append(tree);
  return wrap;
}

// 레벨 창 머리의 '기술 · 특성' 단추: 같은 창 안에서 보기로 바꿨다가 돌아옴
// o: treeView 에 넘길 것 ({ focus, now })
export function treeButton(G, M, o = {}) {
  const ui = G.ui;
  const h2 = M.win.querySelector('h2'), title = h2.firstChild;
  const main = M.body.firstChild;
  const btn = h('button', { class: 'tvbtn', text: '기술 · 특성' });
  h2.insertBefore(btn, title.nextSibling);
  let view = null, keep = null, t0 = '', y0 = 0;
  const back = () => {
    if (!view) return;
    sfx('cancel');
    view.remove();
    view = null;
    main.classList.remove('hidden');
    btn.classList.remove('hidden');
    title.textContent = t0;
    M.body.scrollTop = y0;
    ui.modalKey = keep;
  };
  btn.addEventListener('click', () => {
    if (view) return;
    sfx('page');
    t0 = title.textContent;
    y0 = M.body.scrollTop;
    keep = ui.modalKey;
    view = treeView(G, { ...o, inLevel: true });
    view.append(h('div', { class: 'lvbtns' }, h('button', { class: 'cta dim back', text: '← 돌아가기', onclick: back })));
    main.classList.add('hidden');
    btn.classList.add('hidden');
    title.textContent = '기술 · 특성';
    M.body.append(view);
    M.body.scrollTop = 0;
    // 보는 동안엔 뒤 창의 단축키가 먹지 않게
    ui.modalKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'x' || e.key === 'Enter' || e.key === ' ' || e.key === 'z') back();
      return true;
    };
  });
  return btn;
}
