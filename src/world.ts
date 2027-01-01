// The simulation: scrolling, the player, shots, enemies, bullets, items, bombs and the boss.
import { W, H } from './draw';
import { Enemy, EnemyDef, HitBy, ItemKind, WeaponKind, WEAPONS, ENEMIES, makeEnemy, gone } from './enemies';
import { Bullet, ring, stepNeedle, stepFrost, frost } from './bullets';
import { Boss } from './boss';
import { Aura, AURA_BITE, auraEdge, inAura } from './aura';
import { Terrain } from './terrain';
import { STAGES } from './stages';
import { loopToughness, revenge, wavesFor } from './hard';
import type { Stage, Wave } from './stage';
import { sfx } from './audio';
import { Rng } from 'arcade-kit/rng';

export type Weapon = WeaponKind;
export const MAX_LEVEL = 5;
export const MAX_MISSILES = 5;
/** Weapon pickups for the next power level: two at first, three from level 3 on. */
export const chargesFor = (level: number) => (level < 3 ? 2 : 3);
export const MAX_BOMBS = 7;
/** Extra lives at these scores. */
export const EXTENDS = [200000, 500000];
const START_BOMBS = 3;
/** Frames of the boss warning before the boss comes in. */
export const WARNING_FRAMES = 200;
/** Frames the caution card shows when a mid-boss comes in. */
export const MID_CARD = 150;
/** In a 2-player game, enemies and bosses have this much more health. */
export const DUO_TOUGHNESS = 1.5;
/** In a 2-player game, an extra carrier comes this far through each stage. */
const DUO_ORB_AT = 0.45;
/** Shells on their way down: frames from the marker to the blast, and the blast's reach. */
export const MORTAR_FUSE = 70;
export const MORTAR_R = 16;
/** A chilled ship: how much of its speed is left, and for how many frames after the beam has let go. */
const CHILL_SPEED = 0.5;
const CHILL_FRAMES = 70;
/** Easy mode: frames until a broken shield comes back. */
export const SHIELD_REGEN = 20 * 60;

export interface Player {
  /** 0 for player 1 (red), 1 for player 2 (blue). */
  id: number;
  /** Ships left in reserve. */
  lives: number;
  x: number;
  y: number;
  alive: boolean;
  /** Frames until respawn while dead; frames of fly-in after. */
  timer: number;
  /** Frames of blinking invulnerability. */
  invuln: number;
  /** The weapon in use, and the ones in the arsenal (in WEAPONS order). */
  weapon: Weapon;
  owned: Weapon[];
  /** Power level, shared by every weapon. */
  level: number;
  /** Weapon pickups toward the next level, of chargesFor(level). */
  charge: number;
  missiles: number;
  bombs: number;
  /** -1 banking left .. 1 banking right. */
  bank: number;
  cooldown: number;
  missileCooldown: number;
  /** Easy mode: the shield is up. */
  shield: boolean;
  /** Frames until a broken shield is back, 0 when up or not in this mode. */
  shieldT: number;
  /** Frames left chilled: it flies slower. */
  chill: number;
}

export interface Shot {
  kind: 'vulcan' | 'laser' | 'missile';
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  /** Lasers go through; this keeps them from hitting the same enemy twice. */
  hit?: Set<Enemy>;
  /** Laser width. */
  width?: number;
  /** Weapon level it was fired at, for how it looks. */
  level?: number;
  /** Which player fired it: a laser bends after its own ship. */
  owner?: number;
  t: number;
  dead: boolean;
}

export interface Item {
  kind: ItemKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  dead: boolean;
}

export interface Blast {
  x: number;
  y: number;
  big: boolean;
  t: number;
  /** Rides on the ground. */
  ground: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

export interface Wreck {
  x: number;
  y: number;
}

export interface Popup {
  x: number;
  y: number;
  text: string;
  t: number;
  /** Boxes under the text: how many are full, of how many. It stays up longer. */
  boxes?: [number, number];
}

export interface Controls {
  /** -1..1 each. */
  dx: number;
  dy: number;
  /** Pixels moved by a dragging finger since the last frame. */
  dragX: number;
  dragY: number;
  fire: boolean;
  bomb: boolean;
  /** Step to the next weapon in the arsenal. */
  swap: boolean;
  /** Straight to this weapon. */
  pick?: Weapon;
}

export type WorldState = 'play' | 'clear' | 'over';

/** Hands off the controls. */
export const NO_CONTROLS: Controls = { dx: 0, dy: 0, dragX: 0, dragY: 0, fire: false, bomb: false, swap: false };

/** Power for a game that begins at each stage: weapon level, missiles, and how many of WEAPONS. */
const START_POWER: [number, number, number][] = [[1, 0, 1], [2, 2, 2], [3, 3, 3], [4, 3, 3], [4, 4, 3], [4, 4, 3]];

const PLAYER_SPEED = 2;
const SCROLL = 0.5;
/** The weapon item swaps colour this often. */
/** Health of a gun on something that has guns of its own. */
const GUN_HP = 14;
/** Plasma: frames between zaps. */
const PLASMA_RATE = 6;
/** How much of a laser's damage gets through a boss's armour. */
const LASER_VS_BOSS = 0.65;
/** And of a plasma bolt's: its chain hits every part at once. */
const PLASMA_VS_BOSS = 0.6;
/** Plasma, per level: how far the first bolt reaches, and how far it jumps on. At MAX about half the screen. */
export const PLASMA_REACH = [130, 140, 150, 160, 170];
/** Bosses and mid-bosses draw the first bolt from this much further, so it strikes them from low on the screen too. */
export const PLASMA_BOSS_REACH = 70;
const PLASMA_JUMP = [50, 58, 66, 74, 82];
/** What is left of a bolt's bite after each jump. */
const PLASMA_FADE = 0.85;
/** Bolts leave enemies above this row alone, so they get to come on screen first. */
const PLASMA_TOP = 18;
/** Damage to something weak to the weapon, and to it from the other weapons. */
const WEAK_BITE = 1.5;
const DULL_BITE = 0.8;
/** The part of any shield a bomb takes with each of its 14 blasts. */
const BOMB_VS_AURA = 0.08;
/** Frames between supply carriers while nobody has the weapon a fight calls for. */
const SUPPLY_EVERY = 60 * 9;

/** A plasma bolt for the screen: the points it runs through, frames it has shown, and the weapon level. */
export interface Bolt {
  pts: number[];
  t: number;
  level: number;
}

export class World {
  rng: Rng;
  terrain: Terrain;
  /** Distance scrolled this stage, in pixels. */
  dist = 0;
  scroll = SCROLL;
  /** Index into STAGES. */
  stageIdx = 0;
  /** How many times round all the stages, from 1. */
  loop = 1;
  /** Bullet speed multiplier: faster every stage and every loop. */
  bulletSpeed = 1;
  state: WorldState = 'play';
  stateTimer = 0;
  frame = 0;

  score = 0;
  /** Lives lost this stage, for the no-miss bonus. */
  misses = 0;
  medalValue = 500;
  medals = 0;
  private extendsGiven = 0;

  /** One ship, or two in a 2-player game. They share the score. */
  players: Player[];
  shots: Shot[] = [];
  enemies: Enemy[] = [];
  bullets: Bullet[] = [];
  items: Item[] = [];
  blasts: Blast[] = [];
  particles: Particle[] = [];
  bolts: Bolt[] = [];
  wrecks: Wreck[] = [];
  /** Shells on their way down: where they land, and frames since launch. */
  marks: { x: number; y: number; t: number }[] = [];
  popups: Popup[] = [];
  boss: Boss | null = null;
  /** Frames left of the WARNING card before the boss. */
  warning = 0;
  /** An active bomb's age in frames, or -1. */
  bombT = -1;
  bombX = 0;
  bombY = 0;
  shake = 0;
  /** Frames of white screen flash. */
  whiteout = 0;

  /** This stage's waves, with the guests of later loops among them. */
  private waves: Wave[];
  private waveIdx = 0;
  /** This stage's extra 2-player carrier has come. */
  private duoOrb = false;
  /** Frames until another USE ... hint may show, and until the next supply carrier. */
  private hintT = 0;
  private supplyT = 60;
  private later: { at: number; fn: () => void }[] = [];

  /** Easy mode: ships carry a shield. */
  readonly shielded: boolean;
  /** Debug: nothing hurts the ship. */
  god = false;
  /** The mid-boss on screen, if any, and frames left of its caution card. */
  mid: Enemy | null = null;
  midCard = 0;

  constructor(rng: Rng, lives: number, shielded = false, players = 1) {
    this.rng = rng;
    this.shielded = shielded;
    this.terrain = new Terrain(1234, this.stage.ground);
    this.waves = wavesFor(this);
    this.players = Array.from({ length: players }, (_, i) => this.freshPlayer(i, lives));
    for (const p of this.players) p.x = this.homeX(p.id);
  }

  /** The first ship still flying (or the first ship): for whatever needs just one. */
  get player(): Player {
    return this.players.find((p) => p.alive) ?? this.players[0];
  }

  /** The ship nearest (x, y) that is still flying: what enemies aim at and chase. */
  target(x: number, y: number): Player {
    let best = this.player, bd = Infinity;
    for (const p of this.players) {
      if (!p.alive) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd) (bd = d), (best = p);
    }
    return best;
  }

  /** Some ship is flying. */
  get anyAlive() {
    return this.players.some((p) => p.alive);
  }

  /** Ships left in reserve, all players together. */
  get lives() {
    return this.players.reduce((n, p) => n + p.lives, 0);
  }

  /** Where ship i comes in: the middle, or side by side in a 2-player game. */
  private homeX(i: number) {
    return this.players.length > 1 ? W / 2 + (i ? 30 : -30) : W / 2;
  }

  get stage(): Stage {
    return STAGES[this.stageIdx];
  }

  private freshPlayer(id: number, lives: number): Player {
    return {
      id, lives, x: W / 2, y: H - 48, alive: true, timer: 0, invuln: 120, weapon: 'vulcan', owned: ['vulcan'], level: 1, charge: 0, missiles: 0,
      bombs: START_BOMBS, bank: 0, cooldown: 0, missileCooldown: 0, shield: this.shielded, shieldT: 0, chill: 0,
    };
  }

  /** Runs `fn` after `frames` frames. */
  after(frames: number, fn: () => void) {
    this.later.push({ at: this.frame + frames, fn });
  }

  /** How much tougher enemies are here: 12% more health per stage, and twice, thrice ... as much on later loops. */
  get toughness() {
    return this.baseToughness * this.loopToughness;
  }

  get loopToughness() {
    return loopToughness(this.loop);
  }

  /** The same without the loop. */
  private get baseToughness() {
    return (1 + 0.12 * this.stageIdx) * (this.duo ? DUO_TOUGHNESS : 1);
  }

  /** A 2-player game: enemies and bosses are tougher, and each stage has an extra orb. */
  get duo() {
    return this.players.length > 1;
  }

  spawn(def: EnemyDef, x: number, y: number, p: number[] = [], drop?: ItemKind) {
    const e = makeEnemy(def, x, y, p);
    // One-hit enemies stay one-hit.
    if (def.hp > 1) e.hp = def.hp * (def.steady ? this.baseToughness : this.toughness);
    e.maxHp = e.hp;
    if (def.guns) e.guns = def.guns.map(() => GUN_HP * this.toughness);
    e.drop = drop;
    this.enemies.push(e);
    if (def.mid) {
      this.mid = e;
      this.midCard = MID_CARD;
      sfx.spotted();
    }
    return e;
  }

  /** On to the next stage; after the last, round again from the first, faster and harder (see hard.ts). The player keeps everything. */
  nextStage() {
    this.goTo(this.stageIdx + 1);
  }

  /** Starts stage i (counting on past the last into the next loop). */
  goTo(i: number) {
    this.loop += Math.floor(i / STAGES.length);
    this.stageIdx = i % STAGES.length;
    // Bullets speed up 20% a loop, and 7% a stage within it.
    this.bulletSpeed = (1 + 0.2 * (this.loop - 1)) * (1 + 0.07 * this.stageIdx);
    this.terrain = new Terrain(1234 + this.stageIdx * 77, this.stage.ground);
    this.dist = 0;
    this.warning = 0;
    // The ships left over the top at stage clear; they fly back in from the bottom.
    for (const p of this.players) if (p.alive) Object.assign(p, { x: this.homeX(p.id), y: H + 24, timer: 50, invuln: Math.max(p.invuln, 60), bank: 0 });
    this.waves = wavesFor(this);
    this.waveIdx = 0;
    this.duoOrb = false;
    this.enemies = [];
    this.bullets = [];
    this.items = [];
    this.wrecks = [];
    this.marks = [];
    this.later = [];
    this.boss = null;
    this.mid = null;
    this.midCard = 0;
    this.supplyT = 60;
    this.misses = 0;
    this.state = 'play';
    this.stateTimer = 0;
  }

  /** A game that begins at stage i rather than the first: with about the power a player gets there with. */
  startAt(i: number) {
    this.goTo(i);
    const [level, missiles, weapons] = START_POWER[i];
    for (const p of this.players) Object.assign(p, { level, missiles, owned: WEAPONS.slice(0, weapons) });
  }

  /** Jumps to scroll distance d, skipping the waves before it (dev). */
  skipTo(d: number) {
    this.dist = d;
    this.waveIdx = this.waves.findIndex((wv) => wv.at >= d);
    if (this.waveIdx < 0) this.waveIdx = this.waves.length;
    this.enemies = this.enemies.filter((e) => e.def.name === 'part');
    this.bullets = [];
  }

  addScore(n: number) {
    this.score += n;
    if (this.extendsGiven < EXTENDS.length && this.score >= EXTENDS[this.extendsGiven]) {
      this.extendsGiven++;
      for (const p of this.players) p.lives++;
      sfx.oneUp();
    }
  }

  /** One frame; controls per player (a missing one is hands off). */
  update(cs: Controls[]) {
    this.frame++;
    this.stateTimer++;
    if (this.state === 'over') return;
    this.dist += this.scroll;
    if (this.shake > 0) this.shake--;
    if (this.whiteout > 0) this.whiteout--;

    if (this.state === 'play') this.runTimeline();
    for (let i = 0; i < this.later.length; i++) {
      const l = this.later[i];
      if (l.at > this.frame) continue;
      l.fn();
      this.later.splice(i--, 1);
    }

    this.players.forEach((p, i) => this.updatePlayer(p, cs[i] ?? NO_CONTROLS));
    this.updateShots();
    if (this.boss) this.boss.update(this);
    this.updateEnemies();
    this.updateMarks();
    this.supply();
    this.updateBullets();
    this.updateItems();
    this.updateBomb();
    this.updateFx();
    this.collide();

    if (this.state === 'clear' && this.stateTimer > 60 * 6) this.stateTimer = 60 * 6;
  }

  // ---------- stage ----------

  private runTimeline() {
    while (this.waveIdx < this.waves.length && this.dist >= this.waves[this.waveIdx].at) this.waves[this.waveIdx++].run(this);
    // Two ships share the orbs, so a 2-player game gets one more per stage: weapon and missiles in turn.
    if (this.duo && !this.duoOrb && this.dist >= this.stage.length * DUO_ORB_AT) {
      this.duoOrb = true;
      // A weapon the nearer ship hasn't got yet, if there is one.
      const near = this.target(W / 2, H);
      const k = WEAPONS.find((x) => !near.owned.includes(x)) ?? WEAPONS[this.stageIdx % WEAPONS.length];
      this.spawn(ENEMIES.carrier, W / 2, -20, [], this.stageIdx % 2 ? 'missile' : k);
    }
    if (!this.boss && this.warning === 0 && this.dist >= this.stage.length) {
      this.warning = WARNING_FRAMES;
      sfx.warning();
    }
    if (this.warning > 0 && --this.warning === 0) this.boss = new Boss(this, this.stage.boss);
  }

  /**
   * A boss that calls for a weapon nobody has must not be a dead end: a carrier brings it, again and
   * again until someone picks it up.
   */
  private supply() {
    if (this.hintT > 0) this.hintT--;
    if (this.state !== 'play') return;
    const b = this.boss && this.boss.dying < 0 ? this.boss : null;
    const need = b?.aura?.weapon ?? this.mid?.aura?.weapon ?? (b ? this.enemies.find((e) => e.def.only && !this.owned(e.def.only))?.def.only : undefined);
    if (!need || this.owned(need)) return;
    if (this.supplyT > 0) return void this.supplyT--;
    if (this.items.some((it) => it.kind === need) || this.enemies.some((e) => e.def === ENEMIES.carrier && e.drop === need)) return;
    this.supplyT = SUPPLY_EVERY;
    this.spawn(ENEMIES.carrier, this.target(W / 2, H).x < W / 2 ? 30 : W - 30, -20, [], need);
  }

  /** Some ship still in the game has weapon k. */
  private owned(k: Weapon) {
    return this.players.some((p) => (p.alive || p.lives > 0) && p.owned.includes(k));
  }

  /** The boss is down: everything still flying turns into points. */
  stageClear() {
    this.addScore(this.bullets.length * 10);
    this.bullets = [];
    this.marks = [];
    this.state = 'clear';
    this.stateTimer = 0;
    sfx.cleared();
  }

  // ---------- player ----------

  private updatePlayer(p: Player, c: Controls) {
    if (p.invuln > 0) p.invuln--;
    if (p.shieldT > 0 && --p.shieldT === 0) {
      p.shield = true;
      sfx.shieldUp();
    }
    if (!p.alive) {
      if (--p.timer > 0 || p.lives <= 0) {
        // Game over once every ship is gone.
        const out = this.players.every((q) => !q.alive && q.lives <= 0 && q.timer < -90);
        if (out && this.state !== 'over') {
          this.state = 'over';
          this.stateTimer = 0;
        }
        return;
      }
      // Back in from the bottom edge.
      Object.assign(p, { alive: true, x: this.homeX(p.id), y: H + 24, timer: 50, invuln: 180, bank: 0, shield: this.shielded, shieldT: 0, chill: 0 });
      return;
    }
    if (p.timer > 0) {
      // Flying in: no control yet.
      p.timer--;
      p.y += (H - 48 - p.y) * 0.08;
      return;
    }
    if (this.state === 'clear') {
      // The ship heads off the top of the screen.
      p.y -= Math.min(4, this.stateTimer * 0.05);
      p.bank *= 0.9;
      return;
    }

    let dx = c.dx, dy = c.dy;
    if (dx && dy) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }
    let k = 1;
    if (p.chill > 0) {
      p.chill--;
      k = CHILL_SPEED;
      if (p.chill % 6 === 0) this.particles.push({ x: p.x + (this.rng() - 0.5) * 20, y: p.y + (this.rng() - 0.5) * 16, vx: 0, vy: 0.4, life: 14, color: '#b8f0fc' });
    }
    p.x += (dx * PLAYER_SPEED + c.dragX) * k;
    p.y += (dy * PLAYER_SPEED + c.dragY) * k;
    p.x = Math.max(10, Math.min(W - 10, p.x));
    p.y = Math.max(16, Math.min(H - 14, p.y));
    const bankTo = Math.max(-1, Math.min(1, dx + c.dragX * 0.5));
    p.bank += (bankTo - p.bank) * 0.2;

    if (c.pick) this.pick(p, c.pick);
    else if (c.swap) this.swap(p);
    if (c.bomb && p.bombs > 0 && this.bombT < 0) this.dropBomb(p);
    if (c.fire) this.fire(p);
    if (p.cooldown > 0) p.cooldown--;
    if (p.missileCooldown > 0) p.missileCooldown--;
  }

  /** On to the next weapon in the arsenal. */
  private swap(p: Player) {
    if (p.owned.length < 2) return;
    const i = WEAPONS.indexOf(p.weapon);
    for (let k = 1; k <= WEAPONS.length; k++) {
      const next = WEAPONS[(i + k) % WEAPONS.length];
      if (p.owned.includes(next)) return this.pick(p, next);
    }
  }

  /** Straight to weapon `k`, or a word that it isn't in the arsenal yet. */
  private pick(p: Player, k: Weapon) {
    if (p.weapon === k) return;
    if (!p.owned.includes(k)) {
      sfx.deflect();
      return this.popup(p.x, p.y - 22, `NO ${k.toUpperCase()} YET`);
    }
    p.weapon = k;
    p.cooldown = 0;
    sfx.swap();
    this.popup(p.x, p.y - 22, `${k.toUpperCase()} ${p.level >= MAX_LEVEL ? 'MAX' : p.level}`);
  }

  /** Gives ship p weapon `k`, if it hasn't got it yet. True if it is new. */
  arm(p: Player, k: Weapon) {
    if (p.owned.includes(k)) return false;
    p.owned = WEAPONS.filter((x) => x === k || p.owned.includes(x));
    return true;
  }

  /** What ship p's plasma would strike first from where it is, and where; null with nothing in reach. */
  plasmaLock(p: Player) {
    return this.plasmaTarget(p, p.x, p.y - 12, PLASMA_REACH[p.level - 1], new Set());
  }

  /** The bolt's next target from (x, y), of those not hit yet; `dull` if plasma can't hurt it. */
  private plasmaTarget(p: Player, x: number, y: number, reach: number, hit: Set<Enemy>) {
    const first = !hit.size;
    let best: { e: Enemy; x: number; y: number; dull: boolean } | null = null, bd = Infinity;
    for (const e of this.enemies) {
      if (hit.has(e) || e.dead || e.hidden || e.hp <= 0) continue;
      const a = this.auraOf(e);
      // A shielded boss is struck once, on its shield.
      if (a ? e.def.name === 'part' && e !== this.boss?.core : e.armored) continue;
      const [ax, ay] = a ? auraEdge(a, ...this.auraAt(e), x, y) : [e.x, e.y];
      if (ax <= 0 || ax >= W || ay <= PLASMA_TOP || ay >= H || this.behindShield(e, x, y)) continue;
      const d = Math.hypot(ax - x, ay - y);
      const drawn = first && (e.def.name === 'part' || e.def.mid) ? PLASMA_BOSS_REACH : 0;
      if (d >= reach + drawn) continue;
      // What it can't hurt comes last, and never as a stepping stone. Ahead of the ship counts as nearer.
      const dull = !this.bites(e, 'plasma');
      if (dull && !first) continue;
      const rank = d + (dull ? 1000 : 0) + (first && ay > p.y ? 40 : 0);
      if (rank < bd) (bd = rank), (best = { e, x: ax, y: ay, dull });
    }
    return best;
  }

  /**
   * Plasma: a bolt to the nearest enemy in reach, then on from each to the nearest not yet hit,
   * level + 1 in all, a little weaker with every jump. Strong on many small ones, and needs no
   * aiming; but it only reaches so far.
   */
  private zap(p: Player) {
    let dmg = 1.2 + p.level * 0.3;
    const pts = [p.x, p.y - 12];
    const hit = new Set<Enemy>();
    let x = p.x, y = p.y - 12, reach = PLASMA_REACH[p.level - 1];
    for (let n = 0; n <= p.level; n++) {
      const next = this.plasmaTarget(p, x, y, reach, hit);
      if (!next) break;
      const { e: best, x: bx, y: by, dull } = next;
      hit.add(best);
      pts.push((x = bx), (y = by));
      this.damage(best, best.def.name === 'part' && !this.boss?.aura ? dmg * PLASMA_VS_BOSS : dmg, 'plasma', bx, by);
      if (dull) break;
      dmg *= PLASMA_FADE;
      reach = PLASMA_JUMP[p.level - 1];
    }
    // Nothing in reach: a short crackle off the nose.
    if (!hit.size) pts.push(p.x + (this.rng() - 0.5) * 16, p.y - 30 - this.rng() * 10);
    this.bolts.push({ pts, t: 0, level: p.level });
  }

  // ---------- coloured shields ----------

  /** The shield that covers e: its own, or for a piece of the boss, the boss's. */
  private auraOf(e: Enemy): Aura | null | undefined {
    return e.def.name === 'part' ? this.boss?.aura : e.aura;
  }

  /** The middle of the shield that covers e. */
  private auraAt(e: Enemy): [number, number] {
    return e.def.name === 'part' && this.boss ? [this.boss.x, this.boss.y] : [e.x, e.y];
  }

  /** Weapon `by` can do something to e, as it is now. */
  private bites(e: Enemy, by: HitBy) {
    const a = this.auraOf(e);
    if (a) return a.weapon === by;
    if (e.cover) return false;
    if (e.def.onHit) return by === 'vulcan';
    return !e.def.only || e.def.only === by;
  }

  /** A shot that does nothing: a spark, and now and then a word on what would. */
  deflect(x: number, y: number, need: Weapon, by?: HitBy) {
    sfx.deflect();
    this.particles.push({ x, y, vx: (this.rng() - 0.5) * 2, vy: 0.8, life: 8, color: '#c8c8c8' });
    if (by === 'missile' || this.hintT > 0) return;
    this.hintT = 100;
    this.popup(x, y + 14, `USE ${need.toUpperCase()}!`);
  }

  /** A hit on a coloured shield, at (x, y). Without `by` it is a blast, which any shield feels. */
  hitAura(a: Aura, x: number, y: number, dmg: number, by?: HitBy) {
    if (by && by !== a.weapon) return this.deflect(x, y, a.weapon, by);
    a.hp -= by ? dmg * AURA_BITE[a.weapon] : dmg;
    a.flash = 3;
    sfx.hit();
    if (a.hp > 0) return;
    this.addScore(3000);
    this.shake = Math.max(this.shake, 12);
    sfx.shieldDown();
    if (this.boss?.aura === a) this.boss.auraBroken(this);
    for (const e of this.enemies)
      if (e.aura === a) {
        e.aura = undefined;
        this.debris(e.x, e.y, 24, '#fcfcfc');
        this.popup(e.x, e.y + 20, 'SHIELD DOWN');
      }
  }

  /** True if a shield (the frigate's) stands between (x, y) and e: a bolt only gets in through its gap. */
  private behindShield(e: Enemy, x: number, y: number) {
    if (!e.def.blocks || e.def.mirror) return false;
    const d = Math.hypot(e.x - x, e.y - y);
    for (let s = 0; s < d; s += 4) if (e.def.blocks(e, x + ((e.x - x) * s) / d, y + ((e.y - y) * s) / d)) return true;
    return false;
  }

  private fire(p: Player) {
    if (p.missiles > 0 && p.missileCooldown <= 0) {
      // A full rack of five also reloads faster.
      p.missileCooldown = p.missiles >= MAX_MISSILES ? 28 : 36;
      for (let k = 0; k < p.missiles; k++) {
        const side = k % 2 ? 1 : -1;
        const x = p.x + side * (8 + (k >> 1) * 4);
        this.shots.push({ kind: 'missile', x, y: p.y + 4, vx: side * (0.8 + (k >> 1) * 0.6), vy: -1.5, dmg: 2.5, t: 0, dead: false });
      }
      sfx.missile();
    }
    if (p.cooldown > 0) return;
    if (p.weapon === 'plasma') {
      p.cooldown = PLASMA_RATE;
      this.zap(p);
      sfx.plasma();
    } else if (p.weapon === 'vulcan') {
      p.cooldown = 6;
      // Streams, and how far apart they fan, per level.
      const n = [2, 3, 5, 7, 9][p.level - 1];
      const spread = [0, 0.1, 0.1, 0.11, 0.12][p.level - 1];
      for (let k = 0; k < n; k++) {
        const off = k - (n - 1) / 2;
        const a = n === 2 ? 0 : off * spread;
        const x = p.x + (n === 2 ? (k ? 4 : -4) : off * 2);
        this.shots.push({ kind: 'vulcan', x, y: p.y - 12, vx: Math.sin(a) * 8, vy: -Math.cos(a) * 8, dmg: 1, level: p.level, t: 0, dead: false });
      }
      sfx.vulcan();
    } else {
      p.cooldown = 2;
      const width = 3 + p.level * 2;
      this.shots.push({ kind: 'laser', x: p.x, y: p.y - 14, vx: 0, vy: -10, dmg: 0.6 + p.level * 0.3, hit: new Set(), width, level: p.level, owner: p.id, t: 0, dead: false });
      sfx.laser();
    }
  }

  private dropBomb(p: Player) {
    p.bombs--;
    this.bombT = 0;
    this.bombX = p.x;
    this.bombY = p.y - 60;
    p.invuln = Math.max(p.invuln, 150);
    this.whiteout = 6;
    this.shake = 40;
    sfx.bomb();
  }

  /** A cold beam has ship p: it flies slower for a while. */
  chill(p: Player) {
    if (!p.alive || p.invuln > 0 || p.timer > 0 || this.state !== 'play' || this.god) return;
    if (!p.chill) sfx.shieldDown();
    p.chill = CHILL_FRAMES;
  }

  /** Hurts ship p as a bullet would: for bosses' beams and blasts. */
  hurt(p: Player) {
    if (!p.alive || p.invuln > 0 || p.timer > 0 || this.state !== 'play' || this.god) return;
    this.hitPlayer(p);
  }

  /** A hit: the shield takes it if it's up, otherwise the ship is lost. */
  private hitPlayer(p: Player) {
    if (!p.shield) return this.killPlayer(p);
    p.shield = false;
    p.shieldT = SHIELD_REGEN;
    p.invuln = 90;
    this.debris(p.x, p.y, 12, '#78d8f8');
    this.shake = 8;
    sfx.shieldDown();
  }

  private killPlayer(p: Player) {
    p.alive = false;
    p.timer = 120;
    p.lives--;
    this.misses++;
    this.blast(p.x, p.y, true, false);
    this.debris(p.x, p.y, 24, '#f8d838');
    this.shake = 20;
    sfx.die();
    // A lost ship costs one level, weapon and missiles alike. Some of the weapon's charges drift out
    // of the wreck for the next ship to catch, but never as many as the level took.
    if (p.level > 1) {
      p.level--;
      const need = chargesFor(p.level);
      p.charge = Math.min(p.charge, need - 1);
      const n = p.lives > 0 ? 1 + Math.floor(this.rng() * (need - 1)) : 0;
      for (let k = 0; k < n; k++) {
        this.dropItem(p.weapon, p.x, Math.min(p.y, H - 40));
        // Two fly apart.
        if (n > 1) this.items[this.items.length - 1].vx = k ? 0.7 : -0.7;
      }
    }
    p.missiles = Math.max(0, p.missiles - 1);
    p.bombs = Math.max(p.bombs, START_BOMBS);
    this.bullets = [];
  }

  // ---------- shots ----------

  private updateShots() {
    for (const s of this.shots) {
      s.t++;
      if (s.kind === 'missile') this.steer(s);
      const p = this.players[s.owner ?? 0];
      if (s.kind === 'laser' && p.alive) {
        // The beam bends after the ship.
        s.x += (p.x - s.x) * 0.25;
      }
      s.x += s.vx;
      s.y += s.vy;
      if (s.y < -20 || s.x < -10 || s.x > W + 10 || s.t > 120) s.dead = true;
    }
    this.shots = this.shots.filter((s) => !s.dead);
  }

  private steer(s: Shot) {
    if (s.t < 8) {
      s.vy -= 0.4;
      return;
    }
    let best: Enemy | null = null, bd = Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.armored || e.hidden || e.y < -10 || !this.bites(e, 'missile')) continue;
      const d = Math.hypot(e.x - s.x, e.y - s.y);
      if (d < bd) (bd = d), (best = e);
    }
    const speed = 5;
    const want = best ? Math.atan2(best.x - s.x, -(best.y - s.y)) : 0;
    const cur = Math.atan2(s.vx, -s.vy);
    let d = want - cur;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const a = cur + Math.max(-0.12, Math.min(0.12, d));
    s.vx = Math.sin(a) * speed;
    s.vy = -Math.cos(a) * speed;
  }

  // ---------- enemies ----------

  private updateEnemies() {
    if (this.midCard > 0) this.midCard--;
    if (this.mid?.dead) this.mid = null;
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.def.update(e, this);
      e.x += e.vx;
      e.y += e.vy;
      e.t++;
      if (e.flash > 0) e.flash--;
      if (e.cover) e.cover--;
      if (e.aura) {
        e.aura.t++;
        if (e.aura.flash > 0) e.aura.flash--;
      }
      if (e.x > -8 && e.x < W + 8 && e.y > -8 && e.y < H + 8) e.seen = true;
      if (e.def.name !== 'part' && gone(e)) e.dead = true;
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
  }

  /** Calls a shell down on (x, y): a marker, and MORTAR_FUSE frames later the blast. */
  mark(x: number, y: number) {
    this.marks.push({ x, y, t: 0 });
  }

  private updateMarks() {
    for (const m of this.marks) {
      if (++m.t < MORTAR_FUSE) continue;
      this.blast(m.x, m.y, false, true);
      this.debris(m.x, m.y, 8, '#8a7050');
      for (const p of this.players) if (Math.hypot(p.x - m.x, p.y - m.y) < MORTAR_R) this.hurt(p);
    }
    this.marks = this.marks.filter((m) => m.t < MORTAR_FUSE);
  }

  /** A hit at x on something with guns of its own: the live gun there takes it too, and may break. */
  private hitGun(e: Enemy, dmg: number, by: HitBy, x: number) {
    const at = e.def.guns!;
    // Plasma strikes the middle, so it takes the guns one after the other.
    const i = at.findIndex(([dx], k) => e.guns![k] > 0 && (by === 'plasma' || Math.abs(x - e.x - dx) < 8));
    if (i < 0 || (e.guns![i] -= dmg) > 0) return;
    const [dx, dy] = at[i];
    this.blast(e.x + dx, e.y + dy, false, false);
    this.debris(e.x + dx, e.y + dy, 8, '#bcbcbc');
    this.addScore(300);
  }

  /** Hurts e with `by` (nothing: a bomb or a blast, which gets through everything), striking it at (x, y). */
  damage(e: Enemy, dmg: number, by?: HitBy, x = e.x, y = e.y) {
    if (e.dead) return;
    if (e.def.name === 'part' && this.boss && this.boss.soft > 0) {
      e = this.boss.bared(e);
      dmg *= 2;
    }
    const a = this.auraOf(e);
    if (a) return this.hitAura(a, x, y, dmg, by);
    if (by && e.cover) {
      // A shield drone looks after it.
      sfx.deflect();
      this.particles.push({ x, y, vx: (this.rng() - 0.5) * 2, vy: 0.8, life: 8, color: '#78f8f8' });
      return;
    }
    if (by && e.def.onHit) return e.def.onHit(e, this, by);
    if (by && e.def.only && e.def.only !== by) return this.deflect(x, y, e.def.only, by);
    if (e.armored) {
      sfx.hit();
      return;
    }
    const weak = e.def.name === 'part' ? this.boss?.def.weak : e.def.weak;
    if (weak && by && by !== 'missile') dmg *= by === weak ? WEAK_BITE : DULL_BITE;
    if (by && e.guns) this.hitGun(e, dmg, by, x);
    e.hp -= dmg;
    e.flash = 3;
    sfx.hit();
    if (e.hp <= 0) this.kill(e);
  }

  kill(e: Enemy) {
    e.dead = true;
    this.addScore(e.def.score);
    if (e.def.name === 'part') return this.boss?.partDestroyed(this, e);
    this.blast(e.x, e.y, !!e.def.big, e.def.ground);
    this.debris(e.x, e.y, e.def.big ? 18 : 8, e.def.ground ? '#8a7050' : '#bcbcbc');
    if (e.def.ground && !e.def.sinks) this.wrecks.push({ x: e.x, y: e.y });
    if (e.def.big) this.shake = Math.max(this.shake, 12);
    if (e.drop) this.dropItem(e.drop, e.x, e.y);
    e.def.onDeath?.(e, this);
    revenge(e, this);
  }

  dropItem(kind: ItemKind, x: number, y: number) {
    const ground = kind === 'medal';
    this.items.push({
      kind, x, y, t: 0, dead: false,
      vx: ground ? 0 : this.rng() < 0.5 ? -0.7 : 0.7,
      vy: ground ? this.scroll : -1.2,
    });
  }

  // ---------- bullets ----------

  private updateBullets() {
    const bursting: Bullet[] = [];
    const covers = this.enemies.filter((e) => e.def.shelters && !e.dead);
    for (const b of this.bullets) {
      if (b.hang !== undefined) stepNeedle(this, b);
      if (b.weave !== undefined) stepFrost(b);
      b.x += b.vx;
      b.y += b.vy;
      b.t++;
      if (b.x < -8 || b.x > W + 8 || b.y < -8 || b.y > H + 8) b.dead = true;
      if (b.life !== undefined && b.t >= b.life) b.dead = true;
      for (const e of covers) {
        if (b.dead || Math.hypot(b.x - e.x, b.y - e.y) > e.def.r + b.r) continue;
        b.dead = true;
        e.flash = 2;
      }
      if (b.burst !== undefined && b.t >= b.burst && !b.dead) {
        b.dead = true;
        bursting.push(b);
      }
    }
    this.bullets = this.bullets.filter((b) => !b.dead);
    for (const b of bursting) {
      if (b.frosty) for (let k = 0; k < 6 + this.loop * 2; k++) frost(this, b.x, b.y, (k / (6 + this.loop * 2)) * Math.PI * 2 + b.t / 9, 1.2, 0.35);
      else if (b.burstN) ring(this, b.x, b.y, b.burstN + (this.loop - 1) * 4, 1.5);
      else ring(this, b.x, b.y, 8 + this.loop * 2, 1.2, b.t / 9);
      this.particles.push({ x: b.x, y: b.y, vx: 0, vy: 0, life: 8, color: '#f8d838' });
    }
  }

  // ---------- items ----------

  private updateItems() {
    for (const it of this.items) {
      it.t++;
      if (it.kind === 'medal') {
        it.vy = this.scroll;
      } else {
        // Power-ups drift and bounce around for a while, then sink away.
        it.vy = Math.min(0.5, it.vy + 0.05);
        const free = it.t > 60 * 12;
        if (!free && (it.x < 8 || it.x > W - 8)) it.vx = -it.vx;
        if (!free && it.y > H - 20 && it.vy > 0) it.vy = -0.9;
      }
      it.x += it.vx;
      it.y += it.vy;
      if (it.y > H + 12) {
        it.dead = true;
        if (it.kind === 'medal') this.medalValue = 500;
      }
      // Whoever touches it first gets it.
      const p = this.players.find((q) => q.alive && Math.abs(it.x - q.x) < 12 && Math.abs(it.y - q.y) < 12);
      if (p && !it.dead) {
        it.dead = true;
        this.collect(it, p);
      }
    }
    this.items = this.items.filter((it) => !it.dead);
  }

  private collect(it: Item, p: Player) {
    const bonus = (label: string) => {
      this.addScore(5000);
      this.popup(it.x, it.y, label);
    };
    if (it.kind === 'medal') {
      this.addScore(this.medalValue);
      this.popup(it.x, it.y, String(this.medalValue));
      this.medals++;
      sfx.medal(this.medalValue / 500);
      this.medalValue = Math.min(10000, this.medalValue + 500);
      return;
    }
    sfx.power();
    // Say what it did, over the ship.
    const said = (text: string) => this.popup(p.x, p.y - 22, text);
    const lv = (n: number, max: number) => (n >= max ? 'MAX' : String(n));
    if ((WEAPONS as ItemKind[]).includes(it.kind)) {
      // Every weapon is put in your hands and powers up; one you haven't got joins the arsenal. A
      // new level takes chargesFor(level) of them.
      const k = it.kind as WeaponKind;
      const fresh = this.arm(p, k);
      const switched = p.weapon !== k;
      if (switched) (p.weapon = k), (p.cooldown = 0);
      const name = fresh ? `NEW ${k.toUpperCase()}` : k.toUpperCase();
      const need = chargesFor(p.level);
      if (p.level >= MAX_LEVEL) {
        if (!switched) return bonus('5000');
        said(`${name} MAX`);
      } else if (++p.charge >= need) {
        p.level++;
        p.charge = 0;
        this.popup(p.x, p.y - 22, `${k.toUpperCase()} LEVEL ${lv(p.level, MAX_LEVEL)}!`, [need, need]);
      } else this.popup(p.x, p.y - 22, name, [p.charge, need]);
    } else if (it.kind === 'missile') {
      if (p.missiles < MAX_MISSILES) p.missiles++;
      else return bonus('5000');
      said(`MISSILES ${lv(p.missiles, MAX_MISSILES)}`);
    } else if (it.kind === 'bomb') {
      if (p.bombs < MAX_BOMBS) p.bombs++;
      else return bonus('5000');
      said('BOMB');
    }
  }

  // ---------- bomb ----------

  private updateBomb() {
    if (this.bombT < 0) return;
    this.bombT++;
    if (this.bombT < 100) {
      for (const b of this.bullets) this.particles.push({ x: b.x, y: b.y, vx: 0, vy: -0.5, life: 10, color: '#f8d838' });
      this.bullets = [];
    }
    if (this.bombT < 90 && this.bombT % 6 === 0) {
      // Shields first, each once; what they cover is safe until they break.
      if (this.boss?.aura) this.hitAura(this.boss.aura, this.boss.x, this.boss.y, this.boss.aura.max * BOMB_VS_AURA);
      else for (const e of this.enemies) if (e.def.name === 'part' && e.y > -8) this.damage(e, 2);
      for (const e of this.enemies) if (e.def.name !== 'part' && e.y > -8 && e.y < H + 8) this.damage(e, e.aura ? e.aura.max * BOMB_VS_AURA : 6);
      this.blast(this.bombX + (this.rng() - 0.5) * 140, this.bombY + (this.rng() - 0.5) * 140, this.rng() < 0.3, false);
    }
    if (this.bombT > 120) this.bombT = -1;
  }

  // ---------- effects ----------

  blast(x: number, y: number, big: boolean, ground: boolean) {
    this.blasts.push({ x, y, big, t: 0, ground });
    if (big) sfx.bigBoom();
    else sfx.boom();
  }

  debris(x: number, y: number, n: number, color: string) {
    for (let k = 0; k < n; k++) {
      const a = this.rng() * Math.PI * 2, s = 0.5 + this.rng() * 2.5;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 20 + this.rng() * 25, color: this.rng() < 0.5 ? color : '#f89838' });
    }
  }

  popup(x: number, y: number, text: string, boxes?: [number, number]) {
    if (text) this.popups.push({ x, y, text, t: 0, boxes });
  }

  private updateFx() {
    for (const b of this.bolts) b.t++;
    this.bolts = this.bolts.filter((b) => b.t < 4);
    for (const b of this.blasts) {
      b.t++;
      if (b.ground) b.y += this.scroll;
    }
    this.blasts = this.blasts.filter((b) => b.t < (b.big ? 48 : 30));
    for (const q of this.particles) {
      q.x += q.vx;
      q.y += q.vy;
      q.vx *= 0.94;
      q.vy *= 0.94;
      q.life--;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    for (const wr of this.wrecks) wr.y += this.scroll;
    this.wrecks = this.wrecks.filter((wr) => wr.y < H + 20);
    for (const pu of this.popups) {
      pu.t++;
      pu.y -= pu.boxes ? 0.2 : 0.4;
    }
    this.popups = this.popups.filter((pu) => pu.t < (pu.boxes ? 100 : 50));
  }

  // ---------- collisions ----------

  private collide() {
    for (const s of this.shots) {
      const b = this.boss;
      if (b?.aura && inAura(b.aura, b.x, b.y, s.x, s.y)) {
        s.dead = true;
        this.hitAura(b.aura, s.x, s.y, s.dmg, s.kind);
        continue;
      }
      for (const e of this.enemies) {
        if (e.dead || s.dead || e.hidden) continue;
        if (e.aura) {
          if (!inAura(e.aura, e.x, e.y, s.x, s.y)) continue;
          s.dead = true;
          this.hitAura(e.aura, s.x, s.y, s.dmg, s.kind);
          continue;
        }
        // A shield stops the shot where it meets it.
        if (e.def.blocks?.(e, s.x, s.y) && !(e.def.mirror && s.kind === 'missile')) {
          s.dead = true;
          e.def.mirror?.(e, this, s.x, s.y);
          this.particles.push({ x: s.x, y: s.y, vx: 0, vy: -0.5, life: 6, color: '#78f8f8' });
          continue;
        }
        const half = s.kind === 'laser' ? s.width! / 2 : 2;
        const r = e.r ?? e.def.r;
        // Armour stops only what is really inside it; targets get a generous box.
        if (e.armored ? Math.hypot(e.x - s.x, e.y - s.y) > r : Math.abs(e.x - s.x) > r + half || Math.abs(e.y - s.y) > r + 6) continue;
        // A boss's armour lets through a shot lined up with one of its live guns further on.
        if (e.armored && this.boss?.parts.some((q) => !q.armored && !q.dead && q.y < s.y && Math.abs(q.x - s.x) < (q.r ?? q.def.r) + half)) continue;
        if (s.kind === 'laser') {
          if (s.hit!.has(e)) continue;
          s.hit!.add(e);
          if (e.armored || !this.bites(e, 'laser')) s.dead = true;
        } else s.dead = true;
        // Boss armour takes the edge off a laser, so it isn't the only weapon worth having there.
        this.damage(e, s.kind === 'laser' && e.def.name === 'part' ? s.dmg * LASER_VS_BOSS : s.dmg, s.kind, s.x, s.y);
        if (s.dead) this.particles.push({ x: s.x, y: s.y, vx: 0, vy: 0, life: 4, color: '#fcfcfc' });
      }
    }

    for (const p of this.players) this.collidePlayer(p);
  }

  private collidePlayer(p: Player) {
    if (!p.alive || p.invuln > 0 || p.timer > 0 || this.state !== 'play' || this.god) return;
    for (const b of this.bullets) {
      const dx = b.x - p.x, dy = b.y - p.y;
      if (dx * dx + dy * dy < (b.r + 2) ** 2) return this.hitPlayer(p);
    }
    for (const e of this.enemies) {
      // Cloaked ships pass through you; they only show when they fire.
      if (e.def.ground || e.dead || e.hidden) continue;
      const r = (e.r ?? e.def.r) * 0.6 + 2;
      if (Math.abs(e.x - p.x) < r && Math.abs(e.y - p.y) < r) return this.hitPlayer(p);
    }
  }

  /** How far through the stage, 0..1, for the music. */
  get progress() {
    return Math.min(1, this.dist / this.stage.length);
  }
}
