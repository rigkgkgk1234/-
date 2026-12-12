// 대본 실행기: 대사 · 선택 · 조건 · 명령을 차례로 실행합니다. 화면 표시는 host가 맡습니다.
import { evalCond } from './script.js';
import { TRUST } from './state.js';

const parseVal = (s) => (s === undefined ? true : s === 'true' ? true : s === 'false' ? false : /^-?\d+(\.\d+)?$/.test(s) ? parseFloat(s) : s);

export class VM {
  constructor(story, state, host) {
    this.story = story;
    this.state = state;
    this.host = host;
    this.stack = [];
    this.running = false;
    this.halt = false;
    // 실행 세대: 불러오기 · 타이틀로 가기 등으로 실행을 끊으면 올라감.
    // 기다리던 일이 늦게 끝나도 예전 실행은 더는 진행하지 않음.
    this.gen = 0;
    this.resolve = (id) => this.state.get(id);
  }
  cond(c) {
    return evalCond(c, this.resolve);
  }
  position() {
    return this.stack.map((f) => ({ b: f.b, i: f.i, call: !!f.call }));
  }
  hasLabel(l) {
    return !!this.story.labels[l];
  }
  // 라벨부터 실행하거나, 저장된 위치에서 이어 실행
  async run(label, pos = null) {
    const gen = ++this.gen;
    if (pos && pos.every((f) => this.story.blocks[f.b])) this.stack = pos.map((f) => ({ ...f }));
    else {
      if (!this.story.labels[label]) throw new Error('없는 라벨: ' + label);
      this.stack = [{ b: this.story.labels[label], i: 0 }];
    }
    this.halt = false;
    this.haltReason = 'end';
    this.running = true;
    this.label = label;
    try {
      while (this.stack.length && !this.halt && gen === this.gen) {
        const f = this.stack[this.stack.length - 1];
        const nodes = this.story.blocks[f.b];
        if (!nodes || f.i >= nodes.length) {
          this.stack.pop();
          continue;
        }
        const n = nodes[f.i++];
        this.cur = n;
        await this.exec(n, gen);
      }
    } finally {
      if (gen === this.gen) this.running = false;
    }
    return gen === this.gen ? this.haltReason : 'cancelled';
  }
  alive(gen) {
    return gen === this.gen;
  }
  stop(reason) {
    this.halt = true;
    this.haltReason = reason;
  }
  // 바깥에서 실행을 끊음 (진행 중이던 대기는 버려짐)
  cancel() {
    this.gen++;
    this.halt = true;
    this.haltReason = 'cancelled';
    this.running = false;
  }

  async exec(n, gen = this.gen) {
    const H = this.host;
    switch (n.t) {
      case 'say':
      case 'nar':
        await H.say(n);
        break;
      case 'note':
        await H.note(n);
        break;
      case 'if':
        for (const br of n.branches) {
          if (br.cond === null || this.cond(br.cond)) {
            this.stack.push({ b: br.b, i: 0 });
            break;
          }
        }
        break;
      case 'choice': {
        const opts = n.opts.map((o, k) => ({ ...o, k, ok: !o.cond || this.cond(o.cond) })).filter((o) => o.ok || (o.lock && (!o.vis || this.cond(o.vis))));
        if (!opts.some((o) => o.ok)) {
          console.warn('선택지가 모두 잠김:', n.at);
          break;
        }
        const k = await H.choose(n, opts);
        if (!this.alive(gen)) break;
        const o = n.opts[k];
        if (!o) break;
        if (H.choiceMade) H.choiceMade(n, o);
        this.applyFx(o.fx);
        this.stack.push({ b: o.b, i: 0 });
        break;
      }
      case 'cmd':
        await this.cmd(n, gen);
        break;
    }
  }

  trust(id, n) {
    const before = this.state.get(id);
    this.state.add(id, n);
    const after = this.state.get(id);
    if (this.host.toast && after !== before) this.host.toast({ type: 'trust', id, n });
  }

  applyFx(list) {
    const S = this.state;
    for (const fx of list || []) {
      let m;
      if ((m = fx.match(/^item:(\w+)([+-]\d+)$/))) {
        S.item(m[1], +m[2]);
        this.host.toast && this.host.toast({ type: 'item', id: m[1], n: +m[2] });
      } else if ((m = fx.match(/^name:(\w+)$/))) {
        if (S.addName(m[1])) this.host.toast && this.host.toast({ type: 'name', id: m[1] });
      } else if ((m = fx.match(/^(\w+)([+-]\d+)$/))) {
        if (TRUST[m[1]]) this.trust(m[1], +m[2]);
        else S.add(m[1], +m[2]);
      } else if ((m = fx.match(/^!(\w+)$/))) S.unset(m[1]);
      else if ((m = fx.match(/^(\w+)=(.+)$/))) S.set(m[1], parseVal(m[2]));
      else if ((m = fx.match(/^(\w+)$/))) S.set(m[1], true);
      else console.warn('알 수 없는 효과', fx);
    }
  }

  async cmd(n, gen = this.gen) {
    const S = this.state, H = this.host, a = n.argv;
    switch (n.name) {
      case 'set':
        S.set(a[0], parseVal(a[1]));
        break;
      case 'unset':
        S.unset(a[0]);
        break;
      case 'add':
        S.add(a[0], parseFloat(a[1]) || 0);
        break;
      case 'fx':
        this.applyFx(n.args.split(',').map((x) => x.trim()));
        break;
      case 'trust':
        this.trust(a[0], parseFloat(a[1]) || 0);
        break;
      case 'item': {
        const k = a[1] ? parseFloat(a[1]) : 1;
        S.item(a[0], k);
        H.toast && H.toast({ type: 'item', id: a[0], n: k });
        break;
      }
      case 'name':
        if (S.addName(a[0])) {
          H.toast && H.toast({ type: 'name', id: a[0] });
          if (H.nameGained) await H.nameGained(a[0]);
        }
        break;
      case 'party': {
        // 새로 들어온 동료는 파티 레벨에 맞춰 자라고, 놓친 갈래를 고름
        const added = a.filter((p) => p[0] === '+' && !S.party.includes(p.slice(1))).map((p) => p.slice(1));
        for (const p of a) {
          if (p[0] === '+') S.partyAdd(p.slice(1));
          else if (p[0] === '-') S.partyRemove(p.slice(1));
        }
        H.partyChanged && (await H.partyChanged(added));
        break;
      }
      case 'log':
        S.addLog(n.args);
        break;
      case 'skill':
        S.unlockSkill(a[0], a[1]);
        // quiet: 알림 없이 조용히 익힘
        if (a[2] !== 'quiet') H.toast && H.toast({ type: 'skill', id: a[0], skill: a[1] });
        break;
      case 'look':
        S.look[a[0]] = a[1];
        H.lookChanged && H.lookChanged(a[0]);
        break;
      case 'rested':
        S.rested += parseFloat(a[0]) || 0;
        break;
      case 'goto':
        if (!this.story.labels[a[0]]) throw new Error('없는 라벨: ' + a[0] + ' @' + n.at);
        this.stack = [{ b: this.story.labels[a[0]], i: 0 }];
        this.label = a[0];
        break;
      case 'call':
        this.stack.push({ b: this.story.labels[a[0]], i: 0, call: true });
        break;
      case 'return':
        while (this.stack.length) {
          const f = this.stack.pop();
          if (f.call) break;
        }
        break;
      case 'end':
        this.stop('end');
        break;
      case 'chapter':
        S.chapter = parseFloat(a[0]);
        {
          const lv0 = S.lv;
          S.syncFloor();
          H.chapter && (await H.chapter(S.chapter, this.position(), lv0));
        }
        break;
      case 'checkpoint':
        H.checkpoint && H.checkpoint(this.position(), this.label);
        break;
      case 'battle': {
        const pos = this.position();
        pos[pos.length - 1].i -= 1;
        const lose = a.find((x) => x.startsWith('lose='));
        const res = await H.battle(a[0], { pos, snap: S.snapshot(), label: this.label });
        if (!this.alive(gen) || res === 'cancelled') break;
        S.set('last_battle', res);
        if (res === 'win' || res === 'end') break;
        if (lose) {
          const l = lose.slice(5);
          this.stack = [{ b: this.story.labels[l], i: 0 }];
        } else this.stop('gameover');
        break;
      }
      case 'explore':
        await H.cmd(n);
        if (this.alive(gen)) this.stop('explore');
        break;
      case 'ending':
        await H.cmd(n);
        if (this.alive(gen)) this.stop('ending');
        break;
      default:
        await H.cmd(n);
    }
  }
}
