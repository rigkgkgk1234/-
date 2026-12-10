// 게임 진행: 런 상태 · 전투 · 경험치/레벨업 · 보스 · 결과
import * as THREE from '../lib/three-bundle.js';
import { World } from './world.js';
import { FX } from './fx.js';
import { Projectiles } from './proj.js';
import { EnemyManager, Director, BOSSES } from './enemies.js';
import { Pickups } from './pickups.js';
import { Player } from './player.js';
import { makeWeapon, WEAPONS } from './weapons.js';
import { computeStats, rollCards, applyCard } from './abilities.js';
import { CHARACTERS, loadMeta, saveMeta } from './meta.js';
import { sfx, music } from './audio.js';
import { rand, TAU, dist2 } from './util.js';

const DEATH_COL = {
  slime: new THREE.Color('#5aff70').multiplyScalar(1.2),
  bat: new THREE.Color('#b070ff').multiplyScalar(1.2),
  skeleton: new THREE.Color('#d8d0c0').multiplyScalar(0.9),
  caster: new THREE.Color('#70ff90').multiplyScalar(1.3),
  bomber: new THREE.Color('#ff7a30').multiplyScalar(1.5),
  golem: new THREE.Color('#a89888').multiplyScalar(1),
  ghost: new THREE.Color('#a8c8ff').multiplyScalar(1.1),
  boss: new THREE.Color('#ffd060').multiplyScalar(2),
};
const tmp = [];

export function xpNeed(L) {
  return Math.floor(4 + L * 3 + Math.pow(L, 1.8) * 0.5);
}

export class Game {
  constructor(gfx) {
    this.gfx = gfx;
    this.world = new World(gfx);
    this.fx = new FX(gfx);
    this.proj = new Projectiles(gfx);
    this.enemyMgr = new EnemyManager(gfx);
    this.pickups = new Pickups(gfx);
    this.player = new Player(gfx);
    this.player.game = this;
    this.meta = loadMeta();
    this.state = 'title';
    this.time = 0;
    this.weapons = [];
    this.passives = {};
    this.legends = [];
    this.revivesUsed = 0;
    this.character = CHARACTERS[this.meta.lastChar] || CHARACTERS.knight;
    this.charId = this.meta.lastChar;
    this.recalc();
    this.player.setCharacter(this.charId);
    this.player.reset(this.stats);
  }

  recalc() {
    this.stats = computeStats(this);
  }

  // ───── 새 런 ─────
  start(charId) {
    this.charId = charId;
    this.character = CHARACTERS[charId];
    this.meta.lastChar = charId;
    saveMeta(this.meta);
    this.time = 0;
    this.kills = 0;
    this.gold = 0;
    this.level = 1;
    this.xp = 0;
    this.pending = 0;
    this.weapons.forEach((w) => w.dispose(this));
    this.weapons = [];
    this.passives = {};
    this.legends = [];
    this.revivesUsed = 0;
    this.rerolls = 1 + (this.meta.up.reroll || 0);
    this.bossesKilled = 0;
    this.victory = false;
    this.slowmo = 0;
    this.enemyMgr.clear();
    this.proj.clear();
    this.pickups.clear();
    this.fx.clear();
    this.director = new Director();
    this.recalc();
    this.player.setCharacter(charId);
    this.player.reset(this.stats);
    this.addWeapon(this.character.start);
    this.gfx.follow(0, 0, 1, true);
    this.state = 'play';
    music.playing = true;
    music.intensity = 0;
    this.ui.onRunStart();
  }

  addWeapon(id) {
    const w = makeWeapon(id);
    this.weapons.push(w);
    return w;
  }

  hpScale() {
    const t = this.time;
    return 1 + t / 100 + Math.pow(t / 300, 2);
  }

  // ───── 전투 ─────
  canHit(e, src, cd) {
    const t = e.hitT.get(src);
    if (t !== undefined && this.time - t < cd) return false;
    e.hitT.set(src, this.time);
    return true;
  }

  hit(e, base, src, o = {}) {
    if (e.hp <= 0) return 0;
    const s = this.stats;
    let dmg = base * s.dmgMul;
    if (s.berserk) dmg *= 1 + 0.6 * (1 - this.player.hp / s.maxHp);
    const crit = Math.random() < s.crit;
    if (crit) dmg *= s.critMul;
    dmg *= rand(0.9, 1.1);
    e.hp -= dmg;
    e.flash = 0.09;
    if (src) src.dmgDone += dmg;
    if (o.knock && !e.boss) {
      let kx = o.kx, kz = o.kz;
      if (kx === undefined) {
        const dx = e.x - this.player.x, dz = e.z - this.player.z, l = Math.hypot(dx, dz) || 1;
        kx = dx / l;
        kz = dz / l;
      }
      const k = o.knock * (e.T.heavy ? 0.3 : 1) * (e.elite ? 0.35 : 1);
      e.kx += kx * k;
      e.kz += kz * k;
    }
    if (o.slow) {
      e.slow = Math.max(e.slow, o.slow * (e.boss ? 0.5 : 1));
      e.slowT = Math.max(e.slowT, o.slowT || 1);
    }
    if (!o.silent || crit || Math.random() < 0.2) this.fx.num(e.x, (e.boss ? 3.5 : 1.6) * (e.scale || 1), e.z, dmg, crit, o.poison ? 'poison' : o.frost ? 'frost' : '');
    if (!o.silent) sfx.hit();
    if (e.hp <= 0) this.kill(e);
    return dmg;
  }

  areaDamage(x, z, r, dmg, src, opts = {}) {
    for (const e of this.enemyMgr.query(x, z, r + 1.5, [])) {
      if (dist2(x, z, e.x, e.z) > (r + e.r * 0.5) ** 2) continue;
      this.hit(e, dmg, src, opts);
    }
  }

  explode(x, z, r, dmg, src, col, knock = 6) {
    this.fx.boom(x, 0.5, z, r, col, 0.35);
    this.fx.ring(x, z, r * 0.3, r * 1.1, 0.4, col);
    this.fx.burst(x, 0.5, z, col, 16, 7, 0.6, 0.18);
    this.gfx.addShake(0.25);
    sfx.boom();
    this._depth = (this._depth || 0) + 1;
    if (this._depth < 4)
      for (const e of this.enemyMgr.query(x, z, r + 1.5, [])) {
        if (dist2(x, z, e.x, e.z) > (r + e.r * 0.5) ** 2) continue;
        this.hit(e, dmg, src, { knock, silent: true });
      }
    this._depth--;
  }

  enemyExplode(e) {
    // 폭탄충 자폭: 플레이어와 주변 적 모두 피해
    e.hp = 0;
    const col = new THREE.Color('#ff7a30').multiplyScalar(2.2);
    this.fx.boom(e.x, 0.5, e.z, 2.6, col, 0.35);
    this.fx.burst(e.x, 0.5, e.z, col, 18, 7, 0.6, 0.18);
    sfx.boom();
    this.gfx.addShake(0.3);
    if (dist2(e.x, e.z, this.player.x, this.player.z) < 2.6 ** 2) this.hurtPlayer(e.dmg, e.x, e.z);
    for (const o of this.enemyMgr.query(e.x, e.z, 3.5, [])) if (o !== e && dist2(e.x, e.z, o.x, o.z) < 2.6 ** 2) this.hit(o, 30, null, { knock: 6, silent: true });
    this.pickups.drop('gem', e.x, e.z, e.xp);
    this.kills++;
  }

  kill(e) {
    this.kills++;
    const s = this.stats;
    const col = DEATH_COL[e.type] || DEATH_COL.boss;
    this.fx.burst(e.x, 0.6, e.z, col, e.boss ? 60 : e.elite ? 24 : 5, e.boss ? 12 : 5, e.boss ? 1.2 : 0.45, e.boss ? 0.3 : 0.13);
    sfx.kill();
    if (e.boss) return this.bossKilled(e);
    // 드롭
    this.pickups.drop('gem', e.x, e.z, e.xp);
    const lucky = 1 + s.luck;
    if (Math.random() < 0.035 * lucky) this.pickups.drop('coin', e.x, e.z, 1 + Math.floor(this.time / 120));
    if (Math.random() < 0.006) this.pickups.drop('heart', e.x, e.z);
    if (Math.random() < 0.0022) this.pickups.drop('magnet', e.x, e.z);
    if (e.elite) {
      this.pickups.drop('chest', e.x, e.z);
      for (let i = 0; i < 3; i++) this.pickups.drop('coin', e.x, e.z, 2 + Math.floor(this.time / 90));
      this.gfx.addShake(0.4);
    }
    if (s.vampChance && Math.random() < s.vampChance) this.player.heal(3);
    if (s.corpseBoom && Math.random() < 0.35) this.explode(e.x, e.z, 2.2, 14 + this.time / 15, null, new THREE.Color('#ff9040').multiplyScalar(2), 4);
  }

  hurtPlayer(dmg, sx, sz) {
    const p = this.player;
    if (!p.alive || p.inv > 0 || p.dashT > 0 || this.state !== 'play') return;
    if (p.shield) {
      p.shield = false;
      p.shieldT = 0;
      p.inv = 0.6;
      sfx.shield();
      this.fx.ring(p.x, p.z, 0.5, 3, 0.4, new THREE.Color('#60c0ff').multiplyScalar(2));
      return;
    }
    dmg = Math.max(1, dmg - this.stats.armor);
    p.hp -= dmg;
    p.inv = 0.55;
    p.hurtFlash = 0.3;
    this.gfx.addShake(0.35);
    sfx.hurt();
    this.ui.hurt();
    if (navigator.vibrate && this.meta.settings.shake) navigator.vibrate(30);
    const dx = p.x - sx, dz = p.z - sz, l = Math.hypot(dx, dz) || 1;
    p.vx += (dx / l) * 6;
    p.vz += (dz / l) * 6;
    if (p.hp <= 0) {
      if (this.stats.revive > 0) {
        this.revivesUsed++;
        this.recalc();
        p.hp = this.stats.maxHp * 0.5;
        p.inv = 2.5;
        sfx.revive();
        this.ui.banner('부활!', 'gold');
        this.explode(p.x, p.z, 7, 200 + this.time, null, new THREE.Color('#ffb040').multiplyScalar(2.5), 14);
        return;
      }
      p.hp = 0;
      p.alive = false;
      this.endRun(false);
    }
  }

  // ───── 성장 ─────
  addXp(v) {
    this.xp += v * this.stats.xpMul;
    let need = xpNeed(this.level);
    while (this.xp >= need) {
      this.xp -= need;
      this.level++;
      this.pending++;
      need = xpNeed(this.level);
    }
  }
  addGold(v, raw = false) {
    this.gold += raw ? v : Math.max(1, Math.round(v * this.stats.goldMul));
  }

  openLevelUp() {
    this.state = 'levelup';
    sfx.levelup();
    this.fx.ring(this.player.x, this.player.z, 0.5, 4, 0.5, new THREE.Color('#ffe070').multiplyScalar(2.2));
    this.offer = rollCards(this, 3);
    this.ui.showCards(this.offer, `레벨 ${this.level - this.pending + 1} 달성!`, 'level');
  }
  openChest() {
    if (this.state !== 'play') {
      this.pendingChest = (this.pendingChest || 0) + 1;
      return;
    }
    this.state = 'levelup';
    sfx.chest();
    const g = 10 + Math.floor(this.time / 20);
    this.addGold(g);
    this.offer = rollCards(this, 3, 1.5);
    this.ui.showCards(this.offer, `보물 상자! (+${g} 골드)`, 'chest');
  }
  reroll() {
    if (this.rerolls <= 0) return false;
    this.rerolls--;
    this.offer = rollCards(this, 3, this.ui.cardMode === 'chest' ? 1.5 : 0);
    sfx.flip();
    return this.offer;
  }
  chooseCard(i) {
    const c = this.offer[i];
    applyCard(this, c);
    sfx.card();
    if (this.ui.cardMode === 'level') this.pending--;
    this.ui.hideCards();
    this.ui.refreshSlots();
    this.state = 'play';
  }

  // ───── 보스 ─────
  bossArrive(key) {
    const e = this.enemyMgr.spawnBoss(key, this);
    this.boss = e;
    sfx.boss();
    this.gfx.addShake(1);
    this.ui.banner(`${BOSSES[key].name} 등장!`, 'boss');
    this.ui.bossBar(e);
    music.intensity = 2;
  }
  bossKilled(e) {
    this.bossesKilled++;
    this.gfx.addShake(1.2);
    this.slowmo = 1.2;
    // 다른 보스가 아직 살아 있으면 그 보스의 체력바로 전환
    const other = this.enemyMgr.list.find((o) => o.boss && o !== e && o.hp > 0) || null;
    this.boss = other;
    this.ui.bossBar(other);
    music.intensity = other ? 2 : 1;
    for (let i = 0; i < 25; i++) this.pickups.drop('gem', e.x + rand(-2, 2), e.z + rand(-2, 2), 10 + Math.floor(this.time / 30));
    for (let i = 0; i < 12; i++) this.pickups.drop('coin', e.x + rand(-2, 2), e.z + rand(-2, 2), 5);
    this.explode(e.x, e.z, 5, 0, null, new THREE.Color('#ffd060').multiplyScalar(2.5));
    if (e.B.final) {
      this.victory = true;
      this.ui.banner('심연의 군주를 물리쳤다!', 'gold');
      setTimeout(() => this.endRun(true), 2200);
    } else {
      this.pickups.drop('chest', e.x, e.z);
      this.ui.banner(`${e.B.name} 처치!`, 'gold');
    }
  }

  // ───── 루프 ─────
  update(rawDt, input) {
    if (this.state !== 'play') return;
    let dt = rawDt;
    if (this.slowmo > 0) {
      this.slowmo -= rawDt;
      dt *= 0.35;
    }
    this.time += dt;
    const p = this.player;
    if (input.dash) p.tryDash(this);
    input.dash = false;
    this.director.update(dt, this);
    p.update(dt, this, input);
    this.proj.begin();
    for (const w of this.weapons) w.update(dt, this);
    this.enemyMgr.update(dt, this);
    this.proj.update(dt, this);
    this.proj.end();
    this.pickups.update(dt, this);
    this.fx.update(dt);
    this.enemyMgr.render(this.time);
    this.gfx.follow(p.x, p.z, rawDt);
    if (music.intensity < 1 && this.time > 60) music.intensity = 1;
    if (this.state === 'play' && this.pending > 0) this.openLevelUp();
    else if (this.state === 'play' && this.pendingChest > 0) {
      this.pendingChest--;
      this.openChest();
    }
  }

  // 전투가 멈춘 상태(타이틀·결과)에서 화면 정리
  idle(dt) {
    this.proj.begin();
    this.proj.end();
    this.pickups.update(0, this);
    this.fx.update(dt);
    this.enemyMgr.render(this.time);
  }

  // 무기가 직접 그리는 것 (검, 정령)
  draw(kind, x, y, z, ry, s, col) {
    this.proj.draw(kind, x, y, z, ry, s, col);
  }

  endRun(victory) {
    if (this.state === 'over') return;
    this.state = 'over';
    music.playing = false;
    const m = this.meta;
    const timeBonus = Math.floor(this.time / 10);
    const killBonus = Math.floor(this.kills / 40);
    const winBonus = victory ? 300 : 0;
    const total = this.gold + timeBonus + killBonus + winBonus;
    m.gold += total;
    m.best.runs++;
    if (victory) m.best.wins++;
    m.best.time = Math.max(m.best.time, Math.floor(this.time));
    m.best.level = Math.max(m.best.level, this.level);
    m.best.kills = Math.max(m.best.kills, this.kills);
    saveMeta(m);
    if (victory) sfx.victory();
    else sfx.gameover();
    const weapons = this.weapons.map((w) => ({ id: w.id, name: w.evolved ? WEAPONS[w.id].evo.name : WEAPONS[w.id].name, icon: WEAPONS[w.id].icon, lv: w.evolved ? '진화' : 'Lv.' + w.level, dmg: Math.round(w.dmgDone) }));
    setTimeout(() => this.ui.showResults({ victory, time: this.time, level: this.level, kills: this.kills, gold: this.gold, timeBonus, killBonus, winBonus, total, weapons }), victory ? 0 : 900);
  }

  quit() {
    this.endRun(false);
  }
}
