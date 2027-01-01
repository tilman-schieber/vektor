// Stage bosses. Every boss has the same three acts: phase 1 its gun pods, phase 2 the opened
// core, phase 3 the core in a rage below half health. A BossDef gives the layout and the patterns.
import type { World, Player } from './world';
import { ENEMIES, Enemy, WeaponKind, WEAPONS } from './enemies';
import { Aura, makeAura } from './aura';
import { TRICKS, fireTorpedo, fireDarts, fireSparks, fireColour, rollBall, iceWall, throwCar, layFloes } from './tricks';
import { aimed, aimAt, fan, ring, shoot, canFire, lob, flame, needle, needles, frost, bomb } from './bullets';
import { sfx } from './audio';
import { W, H } from './draw';
import { spr } from './sprites';

export interface BossDef {
  /** Shown on the warning card. */
  name: string;
  sprite: string;
  /** The same picture with the core hatch open. */
  openSprite: string;
  /** Sits on the ground: no shadow, can't be rammed. */
  ground: boolean;
  /** Gun pod centres relative to the boss centre. */
  pods: [number, number][];
  /** Pods carry a gun barrel drawn in code that tracks the player: all of them, or these indices. */
  turrets: boolean | number[];
  /** Extra per-frame offset of pod i, for parts that move (a walker's legs). */
  podOffset?(b: Boss, i: number): [number, number];
  /** Parts of the sprite (from y down, in sprite pixels) that move with a pod's offset. */
  limbs?: Limb[];
  podHp: number;
  coreHp: number;
  coreY: number;
  /** The armoured hull that soaks up shots: centre y offset and radius. Keep it behind the core. */
  bodyY: number;
  bodyR: number;
  /** The weapon that bites deepest into it. */
  weak?: WeaponKind;
  /** Coloured shields it raises as phase 2 and phase 3 begin, one after another, and the health of each. */
  shields?: { 2?: WeaponKind[]; 3?: WeaponKind[]; hp: number };
  /** Where it settles after coming on screen. */
  hoverY: number;
  /** Movement and steady fire for one frame of phases 1-3. */
  act(b: Boss, w: World): void;
  /** The special attacks of each phase, played in an order nobody can learn by heart. */
  moves: Record<1 | 2 | 3, MoveSet>;
  /** The attack it only has when furious. */
  wrath: Move;
}

/** A special attack. A glow in its colour at `at` announces it. */
export interface Move {
  /** Frames it runs, once announced. */
  frames: number;
  color: string;
  /** Frames the glow gathers beforehand (default MOVE_TELL). */
  tell?: number;
  /** Where the glow gathers (default: the core). */
  at?(b: Boss): [number, number];
  /** Whether it can come now. */
  ok?(b: Boss, w: World): boolean;
  /** The boss does nothing else meanwhile: act isn't called. */
  alone?: boolean;
  step(b: Boss, w: World, k: number): void;
}

/** What to choose from, and how many frames pass between one and the next. */
export interface MoveSet {
  rest: number | ((b: Boss) => number);
  list: Move[];
}

export const MOVE_TELL = 30;
/** The lane a boss charges down: half its width. */
export const LANE_HALF = 42;
/** How far lava creeps in from each side of the screen. */
export const LAVA_REACH = 48;

export interface Limb {
  x: number;
  y: number;
  w: number;
  h: number;
  pod: number;
}

/** Relays: how long one stays down while others stand, and how long the boss reels once all are down. */
const RELAY_BACK = 170;
const RELAY_STUN = 120;
/** What the iron ball takes off the core (of its full health), or off a shield. */
const BALL_BITE = 0.1;
const BALL_VS_AURA = 0.5;
/** Shield health for bosses that only raise one when furious. */
const AURA_HP = 140;
/** A furious boss rests this much of the usual time between attacks. */
const FURY_REST = 0.6;

export class Boss {
  x = W / 2;
  y: number;
  t = 0;
  phase: 0 | 1 | 2 | 3 = 0;
  /** Frames since death, or -1 while alive. */
  dying = -1;
  pods: Enemy[];
  core: Enemy;
  body: Enemy;
  spin = 0;
  /** Special attacks, for the bosses that have them. A beam aims for BEAM_AIM frames, then fires. */
  beam: { t: number; ang: number; twin?: boolean } | null = null;
  /** A searchlight's heading (0 straight down), or null when off. */
  light: number | null = null;
  /** Frames the player has been in the searchlight. */
  spotted = 0;
  /** A big attack charging up: frames charged, and the core's health when it began. */
  charge: { t: number; hp: number } | null = null;
  /** Frames left of the all-out beam that follows a full charge. */
  mega = 0;
  /** Frames left stunned after its charge was broken: it holds fire. */
  stun = 0;
  /** The coloured shield up now, and the ones still to come behind it. */
  aura: Aura | null = null;
  layers: WeaponKind[] = [];
  /** Relays feeding the core, which can't be hurt while any stands. `down`: frames since it was shot. */
  relays: { e: Enemy; down: number }[] = [];
  /** The special attack under way (k below 0: still being announced), the one before, and frames till the next. */
  move: { m: Move; k: number } | null = null;
  private last: Move | null = null;
  private rest = 60;
  /** Where the gap is in what it is throwing: a column or an angle. */
  gap = 0;
  /** The lane it is about to charge down, and frames until it does. */
  lane: { x: number; hit: number } | null = null;
  /** Frames left overheated or stuck: hits anywhere on it count, and count double. */
  soft = 0;
  /** Lava along both edges: how wide it is, and whether it is about to rise. */
  lava = 0;
  lavaWarn = false;
  /** A shock wave: frames until it goes off, then how far it has spread. */
  wave: { wait: number; r: number } | null = null;
  /** It drags every ship toward it. */
  pull = false;
  /** The gun that was shot away last. */
  finalGun = 0;
  /**
   * From the second loop on it is in a rage from the start: its guns already mix in the attacks of its
   * rage and its wrath, and once they are gone it goes straight to phase 3, with all its shields.
   */
  readonly fury: boolean;
  /** Full health of one pod, and of the core: tougher every loop. */
  podMax: number;
  coreMax: number;

  constructor(w: World, readonly def: BossDef) {
    // Starts just above the screen, however tall it is.
    this.y = -spr(def.sprite).height / 2 - 8;
    const part = def.ground ? ENEMIES.groundPart : ENEMIES.part;
    const tough = w.toughness;
    this.fury = w.loop > 1;
    this.podMax = def.podHp * tough;
    this.coreMax = def.coreHp * tough;
    this.pods = def.pods.map(([dx, dy], i) => {
      const e = w.spawn(part, this.x + dx, this.y + dy, [i]);
      e.hp = this.podMax;
      e.r = 14;
      return e;
    });
    this.core = w.spawn(part, this.x, this.y + def.coreY, [-1]);
    this.core.hp = this.coreMax;
    this.core.armored = true;
    this.core.r = 14;
    // The hull: soaks up shots, never breaks.
    this.body = w.spawn(part, this.x, this.y + def.bodyY, [-2]);
    this.body.armored = true;
    this.body.hp = Infinity;
    this.body.r = def.bodyR;
    this.parts.forEach((e) => (e.seen = true));
    // Shots bounce off the guns until it has come in and the fight starts.
    this.pods.forEach((e) => (e.armored = true));
  }

  get parts() {
    return [...this.pods, this.core, this.body];
  }

  get open() {
    return this.phase >= 2;
  }

  /** Where pod i sits now. */
  podPos(i: number): [number, number] {
    const [dx, dy] = this.def.pods[i];
    const [ox, oy] = this.def.podOffset?.(this, i) ?? [0, 0];
    return [this.x + dx + ox, this.y + dy + oy];
  }

  /** Pod i has a gun barrel. */
  hasGun(i: number) {
    const t = this.def.turrets;
    return t === true || (Array.isArray(t) && t.includes(i));
  }

  get coreX() {
    return this.x;
  }

  get coreY() {
    return this.y + this.def.coreY;
  }

  /** The one gun still standing, or -1. */
  get lastGun() {
    const left = this.pods.filter((p) => !p.dead);
    return left.length === 1 ? this.pods.indexOf(left[0]) : -1;
  }

  /** Moves toward (x, y), without a jump if something has thrown it far off course. */
  glide(x: number, y: number) {
    this.x += Math.max(-2, Math.min(2, x - this.x));
    this.y += Math.max(-2, Math.min(2, y - this.y));
  }

  /** Runs over any ship in its lane between rows `top` and `bottom`. */
  runOver(w: World, top: number, bottom: number) {
    const x = this.lane?.x ?? this.x;
    for (const p of w.players) if (Math.abs(p.x - x) < LANE_HALF - 2 && p.y > top && p.y < bottom) w.hurt(p);
  }

  /** Its guard is down for `frames`: everything that hits it bites. */
  expose(w: World, frames: number, text: string) {
    this.soft = frames;
    w.popup(this.x, this.y + 62, text);
  }

  /** What a shot at piece e really hurts: while its guard is down the hull is no cover. */
  bared(e: Enemy) {
    if (this.soft <= 0 || e !== this.body) return e;
    if (this.open) return this.core;
    return this.pods.filter((p) => !p.dead).sort((a, b) => a.hp - b.hp)[0] ?? e;
  }

  /** What it has to choose from now. */
  private moveSet(): MoveSet {
    const { moves, wrath } = this.def, phase = this.phase as 1 | 2 | 3;
    if (!this.fury) return moves[phase];
    const { rest } = moves[phase];
    return {
      rest: (b) => FURY_REST * (typeof rest === 'number' ? rest : rest(b)),
      list: [...new Set([...moves[phase].list, ...moves[phase === 1 ? 3 : 2].list, wrath])],
    };
  }

  /** Plays the special attacks. True while one has the boss to itself. */
  private special(w: World) {
    const { rest, list } = this.moveSet();
    if (!this.move) {
      if (--this.rest > 0 || !w.anyAlive) return false;
      const can = list.filter((m) => !m.ok || m.ok(this, w));
      // Never the same one twice running, unless there is nothing else.
      const fresh = can.filter((m) => m !== this.last);
      const pool = fresh.length ? fresh : can;
      if (!pool.length) return false;
      const m = pool[Math.floor(w.rng() * pool.length)];
      this.last = m;
      this.move = { m, k: -(m.tell ?? MOVE_TELL) };
    }
    const { m } = this.move, k = this.move.k++;
    if (k < 0) return false;
    m.step(this, w, k);
    if (k >= m.frames - 1) {
      this.move = null;
      this.rest = typeof rest === 'number' ? rest : rest(this);
    }
    return !!m.alone;
  }

  /** A new phase cuts a special attack short, but not one that has carried it out of its place. */
  private cutMove() {
    if (this.move?.m.alone && this.move.k >= 0) return;
    this.move = null;
    this.beam = null;
    this.rest = 45;
  }

  update(w: World) {
    this.t++;
    if (this.dying >= 0) return this.updateDying(w);

    if (this.phase === 0) {
      this.y += (this.def.hoverY - this.y) * 0.025;
      if (this.t > 180) {
        this.phase = 1;
        this.t = 0;
        this.pods.forEach((e) => (e.armored = false));
      }
    } else {
      // Reeling, it holds still and holds fire.
      if (this.soft > 0) this.soft--;
      if (this.stun > 0) this.stun--;
      else if (!this.special(w)) this.def.act(this, w);
      this.stepRelays(w);
      if (this.aura) {
        this.aura.t++;
        if (this.aura.flash > 0) this.aura.flash--;
      }
      if (this.phase === 1 && this.pods.every((p) => p.dead)) {
        this.phase = this.fury ? 3 : 2;
        this.t = 0;
        this.cutMove();
        this.core.armored = false;
        this.raise(w);
        w.shake = 20;
        sfx.bigBoom();
      } else if (this.phase === 2 && this.core.hp < this.coreMax * 0.5) {
        this.phase = 3;
        this.t = 0;
        this.cutMove();
        this.raise(w);
        sfx.warning();
      }
    }
    // Furious, it trails sparks and smoke.
    if (this.fury && this.t % 3 === 0) w.particles.push({ x: this.x + (w.rng() - 0.5) * 80, y: this.y + (w.rng() - 0.5) * 50, vx: (w.rng() - 0.5) * 0.6, vy: -0.9, life: 22, color: w.rng() < 0.6 ? '#f83800' : '#f8a000' });
    this.place(w);
  }

  private place(w: World) {
    this.pods.forEach((pod, i) => ([pod.x, pod.y] = this.podPos(i)));
    // Pods track the player with their guns.
    for (const pod of this.pods) pod.aim = aimAt(w, pod.x, pod.y);
    this.core.x = this.coreX;
    this.core.y = this.coreY;
    this.body.x = this.x;
    this.body.y = this.y + this.def.bodyY;
  }

  /** Raises this phase's coloured shields; a furious boss those of both phases, and always one. */
  private raise(w: World) {
    const p = this.phase as 2 | 3;
    const s = this.def.shields;
    this.layers = this.fury ? [...(s?.[2] ?? []), ...(s?.[3] ?? [])] : [...(s?.[p] ?? [])];
    if (this.fury && !this.layers.length) this.layers = [WEAPONS[Math.floor(w.rng() * WEAPONS.length)]];
    this.nextLayer();
  }

  private nextLayer() {
    const k = this.layers.shift();
    const s = spr(this.def.sprite);
    this.aura = k ? makeAura(k, (this.def.shields?.hp ?? AURA_HP) * (this.coreMax / this.def.coreHp), s.width / 2 + 4, s.height / 2 + 6) : null;
    if (k) sfx.shieldUp();
  }

  auraBroken(w: World) {
    w.debris(this.x, this.y + 30, 40, '#fcfcfc');
    w.popup(this.x, this.y + 40, 'SHIELD DOWN');
    this.nextLayer();
    if (!this.aura) this.stun = Math.max(this.stun, 40);
  }

  /** Its own iron ball came back at (x, y). */
  struck(w: World, x: number, y: number) {
    w.shake = Math.max(w.shake, 20);
    w.addScore(5000);
    w.popup(x, y + 24, 'DIRECT HIT!');
    if (this.aura) w.hitAura(this.aura, x, y, this.aura.max * BALL_VS_AURA);
    else if (this.open) w.damage(this.core, this.coreMax * BALL_BITE);
  }

  /** Switches on n relays in an arc under the core. */
  relay(w: World, n: number) {
    if (this.relays.length) return;
    this.relays = Array.from({ length: n }, () => ({ e: w.spawn(TRICKS.relay, this.coreX, this.coreY), down: 0 }));
    this.core.armored = true;
    w.popup(this.x, this.coreY + 90, 'SHOOT THE RELAYS!');
    sfx.shieldUp();
  }

  private stepRelays(w: World) {
    const n = this.relays.length;
    if (!n) return;
    if (this.relays.every((r) => r.e.dead)) {
      // All down at once: the core is open, and the boss reels.
      this.relays = [];
      this.core.armored = false;
      this.beam = null;
      this.stun = RELAY_STUN;
      w.blast(this.coreX, this.coreY, true, true);
      w.popup(this.coreX, this.coreY + 40, 'OVERLOAD');
      w.addScore(5000);
      return;
    }
    this.relays.forEach((r, i) => {
      if (r.e.dead && ++r.down > RELAY_BACK) {
        r.e = w.spawn(TRICKS.relay, 0, 0);
        r.down = 0;
        sfx.shieldUp();
      }
      const a = (i - (n - 1) / 2) * 0.75 + Math.sin(this.t / 70) * 0.5;
      const d = Math.min(1, this.t / 40) * 66;
      r.e.x = this.coreX + Math.sin(a) * d;
      r.e.y = this.coreY + Math.cos(a) * d;
    });
  }

  /** The ground splits along `ang`, from the core or (x0, y0): marks run down the screen, then burst one by one. */
  crack(w: World, ang: number, x0 = this.coreX, y0 = this.coreY) {
    for (let k = 0; k < 11; k++) {
      const d = 46 + k * 25, x = x0 + Math.sin(ang) * d, y = y0 + Math.cos(ang) * d;
      if (x > 0 && x < W && y < H) w.after(k * 5, () => this.dying < 0 && w.mark(x, y));
    }
  }

  partDestroyed(w: World, e: Enemy) {
    w.blast(e.x, e.y, true, this.def.ground);
    w.debris(e.x, e.y, 20, this.def.ground ? '#8a7050' : '#bcbcbc');
    w.shake = Math.max(w.shake, 16);
    if (e !== this.core) this.finalGun = this.pods.indexOf(e);
    if (e === this.core) {
      this.dying = 0;
      this.move = this.lane = this.wave = null;
      this.lava = this.soft = 0;
      this.pull = false;
      this.lavaWarn = false;
      this.body.dead = true;
      this.aura = null;
      w.marks = [];
      // Whatever it had in the air goes with it.
      for (const o of w.enemies) if (o.def.only || o.def.onHit || o.def === TRICKS.relay || o.def === TRICKS.iceBlock || o.def === TRICKS.car || o.def === TRICKS.floe) (o.dead = true), w.blast(o.x, o.y, false, false);
      w.bullets = [];
      w.addScore(50000);
      w.popup(this.x, this.y + 30, '50000');
    }
  }

  private updateDying(w: World) {
    this.dying++;
    this.y += this.def.ground ? w.scroll : 0.3;
    if (this.dying % 6 === 0) {
      w.blast(this.x + (w.rng() - 0.5) * 110, this.y + (w.rng() - 0.5) * 70, w.rng() < 0.4, this.def.ground);
      w.shake = 6;
    }
    if (this.dying === 150) {
      for (let k = 0; k < 6; k++) w.blast(this.x + (w.rng() - 0.5) * 60, this.y + (w.rng() - 0.5) * 40, true, this.def.ground);
      w.debris(this.x, this.y, 60, '#bcbcbc');
      w.whiteout = 10;
      w.shake = 40;
    }
    if (this.dying === 160) w.stageClear();
  }

  get gone() {
    return this.dying >= 150;
  }
}

/** Where the last gun stands, and the mouth of its barrel. */
const lastPos = (b: Boss): [number, number] => b.podPos(Math.max(0, b.lastGun));
const muzzle = (pod: Enemy): [number, number] => [pod.x + Math.sin(pod.aim) * 10, pod.y + Math.cos(pod.aim) * 10];

/** The last gun's own attack. The gun may be shot away in the middle of it. */
const lastStand = (frames: number, color: string, step: (b: Boss, w: World, k: number, pod: Enemy, i: number) => void): Move => ({
  frames,
  color,
  at: lastPos,
  ok: (b) => b.phase === 1 && b.lastGun >= 0,
  step: (b, w, k) => b.lastGun >= 0 && step(b, w, k, b.pods[b.lastGun], b.lastGun),
});

/** A beam from the core that aims at a ship, locks, then fires and swings slowly after it. */
const BEAM: Move = {
  get frames() {
    return BEAM_AIM + BEAM_FIRE;
  },
  color: '#f878f8',
  tell: 10,
  step(b, w, k) {
    const c = b.core, want = aimAt(w, c.x, c.y + 8);
    if (k === 0) b.beam = { t: 0, ang: want };
    const beam = b.beam;
    if (!beam) return;
    // It tracks you while it aims, locks when the line turns white, and swings slowly once it burns.
    const turn = beam.t < BEAM_AIM - BEAM_LOCK ? 0.03 : beam.t < BEAM_AIM ? 0 : 0.0045;
    beam.ang += Math.max(-turn, Math.min(turn, want - beam.ang));
    if (beam.t === BEAM_AIM) sfx.beam();
    if (beam.t >= BEAM_AIM) {
      w.shake = Math.max(w.shake, 2);
      for (const p of w.players) if (beamHits(p, c.x, c.y + 8, beam.ang)) w.hurt(p);
    }
    if (++beam.t >= BEAM_AIM + BEAM_FIRE) b.beam = null;
  },
};

const RED_GLOW = '#f84830', BLUE_GLOW = '#58b0f8', VIOLET_GLOW = '#c070f8', GOLD_GLOW = '#f8d038', FIRE_GLOW = '#f88020', ICE_GLOW = '#a8f0f8', GREEN_GLOW = '#80f880';

// Trick weapons several bosses fire.
const DARTS: Move = { frames: 20, color: RED_GLOW, step: (b, w, k) => void (k === 0 && fireDarts(w, b.core.x, b.core.y + 20)) };
const SPARKS: Move = { frames: 20, color: VIOLET_GLOW, step: (b, w, k) => void (k === 0 && fireSparks(w, b.core.x, b.core.y + 24)) };
const BALL: Move = { frames: 60, color: GOLD_GLOW, step: (b, w, k) => void (k === 0 && rollBall(w, b.core.x, b.core.y + 34)) };
/** Every gun that still stands fires a spread at you, one after another. */
const VOLLEY: Move = {
  frames: 40,
  color: RED_GLOW,
  ok: (b) => b.pods.some((p, i) => !p.dead && b.hasGun(i)),
  step: (b, w, k) => b.pods.forEach((pod, i) => k === i * 10 && !pod.dead && b.hasGun(i) && aimed(w, ...muzzle(pod), 3, 0.18, 2.1)),
};
// ---------- the wrath of furious bosses: one attack each, never seen on the first loop ----------

const clampX = (x: number, edge: number) => Math.max(edge, Math.min(W - edge, x));

/** Carpet bombing: shells march across the lower screen in columns, all but one gap. Twice, the gap elsewhere. */
const CARPET_COLS = 8;
const CARPET_TIME = 130;
const CARPET: Move = {
  frames: CARPET_TIME * 2 + 20,
  color: '#fcfcfc',
  tell: 40,
  alone: true,
  step(b, w, k) {
    const n = k % CARPET_TIME, col = n / 4;
    if (k >= CARPET_TIME * 2) return;
    if (n === 0) {
      // The gap is always near enough to reach: within three columns of a ship.
      const at = Math.floor((w.target(b.x, H).x / W) * CARPET_COLS) + (w.rng() < 0.5 ? -1 : 1) * (1 + Math.floor(w.rng() * 2));
      b.gap = at < 0 ? 2 : at > CARPET_COLS - 2 ? CARPET_COLS - 4 : at;
      sfx.mortar();
    }
    if (col >= CARPET_COLS || n % 4) return;
    const c = k < CARPET_TIME ? col : CARPET_COLS - 1 - col;
    if (c === b.gap || c === b.gap + 1) return;
    for (let y = 150; y < H; y += 30) w.mark((c + 0.5) * (W / CARPET_COLS), y);
  },
};

/** Needles rise out of the sand along both edges and cross the screen: get between two rows. Each time the rows shift. */
const SANDTRAP: Move = {
  frames: 190,
  color: GOLD_GLOW,
  tell: 35,
  alone: true,
  step(b, w, k) {
    if (k % 55 || k > 110 || !w.anyAlive) return;
    for (let i = 0, y = 128 + (k / 55) * 11; y < H - 2; y += 22, i++) {
      const side = i % 2 ? 1 : -1;
      w.bullets.push({ x: W / 2 + side * (W / 2 - 7), y, vx: 0, vy: 0, r: 2, big: false, t: 0, dead: false, hang: 50, ang: (-side * Math.PI) / 2, dash: 2.6 * w.bulletSpeed, track: false });
    }
    aimed(w, b.core.x, b.core.y + 14, 3, 0.3, 1.7, true);
    sfx.enemyShot();
  },
};

/** A ring of ice needles closes round every ship, with one way out. Three times. */
const ICE_CAGE: Move = {
  frames: 225,
  color: ICE_GLOW,
  tell: 35,
  alone: true,
  step(_b, w, k) {
    if (k % 70 || k > 140) return;
    const n = 18;
    for (const p of w.players) {
      if (!p.alive) continue;
      // The way out points up or to the middle, never at a wall.
      const out = Math.atan2(W / 2 - p.x, -60) + (w.rng() - 0.5) * 1.2;
      for (let i = 2; i <= n - 2; i++) {
        const a = out + (i / n) * Math.PI * 2, x = p.x + Math.sin(a) * 76, y = p.y + Math.cos(a) * 76;
        if (x < 3 || x > W - 3 || y < 3 || y > H - 3) continue;
        w.bullets.push({ x, y, vx: 0, vy: 0, r: 2, big: false, t: 0, dead: false, hang: 54, ang: a + Math.PI, dash: 2.2 * w.bulletSpeed, track: false, icy: true });
      }
    }
    sfx.needle();
  },
};

/** It stamps: walls of shells roll out, each with a gap a little further along than the last. */
const STAMP: Move = {
  frames: 230,
  color: RED_GLOW,
  tell: 35,
  alone: true,
  at: (b) => [b.x, b.y + 34],
  step(b, w, k) {
    if (k === 0) b.gap = aimAt(w, b.x, b.y + 30);
    if (k % 46 || k > 184) return;
    b.gap = Math.max(-0.55, Math.min(0.55, b.gap + (w.rng() < 0.5 ? -1 : 1) * (0.22 + w.rng() * 0.12)));
    w.shake = Math.max(w.shake, 14);
    sfx.bigBoom();
    for (let a = -1.25; a <= 1.25; a += 0.085) if (Math.abs(a - b.gap) > 0.17) shoot(w, b.x, b.y + 30, a, 1.7);
  },
};

/** The volcano erupts: rock after rock comes down right where you are. Keep moving, and don't get cornered. */
const ERUPTION: Move = {
  frames: 250,
  color: FIRE_GLOW,
  tell: 35,
  alone: true,
  step(b, w, k) {
    w.shake = Math.max(w.shake, 3);
    if (k % 2 === 0) w.particles.push({ x: b.coreX, y: b.coreY, vx: (w.rng() - 0.5) * 5, vy: -3 - w.rng() * 3, life: 30, color: w.rng() < 0.5 ? '#f85800' : '#f8d838' });
    if (k > 190) return;
    if (k % 9 === 0) for (const p of w.players) if (p.alive) w.mark(p.x, p.y);
    // And some beside you, so that the way is not always clear.
    if (k % 27 === 13) {
      const p = w.target(b.x, H);
      w.mark(clampX(p.x + (w.rng() < 0.5 ? -1 : 1) * 52, 12), Math.min(H - 16, p.y + (w.rng() - 0.5) * 30));
      sfx.mortar();
    }
    if (k % 60 === 40) aimed(w, b.coreX, b.coreY + 10, 3, 0.35, 1.7, true);
  },
};

/** How hard the mothership pulls, in pixels a frame. */
const PULL = 1.05;

/** A gravity well in its core drags every ship up toward it, through the rings it sends out. */
const MAELSTROM: Move = {
  frames: 230,
  color: VIOLET_GLOW,
  tell: 40,
  alone: true,
  ok: (b) => !b.charge && !b.mega,
  step(b, w, k) {
    b.pull = k < 210;
    if (!b.pull) return;
    const x = b.coreX, y = b.coreY + 20;
    // Dust streaming in from all sides shows the pull.
    for (let i = 0; i < 3; i++) {
      const q = w.rng() * Math.PI * 2, d = 80 + w.rng() * 130;
      w.particles.push({ x: x + Math.cos(q) * d, y: y + Math.sin(q) * d, vx: -Math.cos(q) * 5, vy: -Math.sin(q) * 5, life: 28, color: w.rng() < 0.6 ? '#c070f8' : '#f8d8fc' });
    }
    for (const p of w.players) {
      const d = Math.hypot(x - p.x, y - p.y) || 1;
      if (!p.alive || p.timer > 0 || d < 20) continue;
      const f = PULL * Math.min(1, k / 30);
      p.x += ((x - p.x) / d) * f;
      p.y += ((y - p.y) / d) * f;
    }
    if (k % 42 === 20) ring(w, x, y, 20, 1.35, b.t / 9);
    if (k % 42 === 41) aimed(w, x, y, 2, 0.3, 1.6, true);
  },
};

/** Relays feed the core: they come back one by one unless all three go down together. */
const RELAYS: Move = { frames: 30, color: GREEN_GLOW, ok: (b) => b.fury && b.phase === 3 && !b.aura && !b.relays.length, step: (b, w, k) => void (k === 0 && b.relay(w, 3)) };

const ballOut = (w: World) => w.enemies.some((e) => e.def === TRICKS.ball && !e.dead);

// ---------- stage 1: the flying fortress ----------

/** The dive: frames climbing away, the lane's warning after that, and the row it comes back to. */
const DIVE_UP = 50;
const DIVE_WARN = 70;
const DIVE_DOWN = 60;

/** Climbs out of sight, dives down a marked lane, and comes back with its engines overheated. */
const DIVE: Move = {
  frames: DIVE_UP + DIVE_WARN + DIVE_DOWN + 180,
  color: '#fcfcfc',
  alone: true,
  // Its pods would stick out of the lane.
  ok: (b) => b.open,
  step(b, w, k) {
    const top = -70, down = DIVE_UP + DIVE_WARN, back = down + DIVE_DOWN;
    if (k < down) {
      b.y = Math.max(top, b.y - 0.1 * k);
      if (k < DIVE_UP) return;
      // The lane follows a ship for a moment, then stays put.
      const x = Math.max(LANE_HALF, Math.min(W - LANE_HALF, w.target(W / 2, H).x));
      b.lane ??= { x, hit: 0 };
      if (k < DIVE_UP + 22) b.lane.x += Math.max(-3, Math.min(3, x - b.lane.x));
      b.lane.hit = down - k;
      b.x = b.lane.x;
      if (k % 20 === 0) sfx.warning();
    } else if (k < back) {
      if (k === down) sfx.beam();
      b.y = top + ((H + 150) * (k - down)) / DIVE_DOWN;
      w.shake = Math.max(w.shake, 5);
      b.runOver(w, b.y - 44, b.y + 44);
    } else {
      b.lane = null;
      if (k === back) b.y = top;
      b.glide(b.x, b.def.hoverY);
      if (k === back + 60) b.expose(w, 170, 'ENGINES HOT!');
    }
  },
};

/** Escort fighters launch in pairs off the rear deck and swoop down at you. */
const ESCORT: Move = {
  frames: 20,
  color: GREEN_GLOW,
  at: (b) => [b.x, b.y - 30],
  step(b, w, k) {
    if (k === 0) for (const side of [-1, 1]) w.spawn(ENEMIES.fighter, b.x + side * 20, b.y - 30, [2, 190 + side * 10, 20]).seen = true;
  },
};

export const FORTRESS: BossDef = {
  name: 'SKY FORTRESS',
  sprite: 'boss/boss',
  openSprite: 'boss/boss_open',
  ground: false,
  pods: [
    [-38, 18],
    [38, 18],
  ],
  turrets: false,
  podHp: 160,
  coreHp: 560,
  weak: 'vulcan',
  shields: { 2: ['vulcan'], hp: 110 },
  coreY: 2,
  bodyY: -24,
  bodyR: 32,
  hoverY: 74,
  act(b, w) {
    const c = b.core;
    if (b.phase === 1) {
      b.glide(W / 2 + Math.sin(b.t / 90) * 34, 74);
      b.pods.forEach((pod, i) => {
        if (pod.dead) return;
        const side = i ? 1 : -1;
        const k = (b.t + (side > 0 ? 40 : 0)) % 100;
        if (k === 0) aimed(w, pod.x, pod.y + 10, 3, 0.2, 2.2);
      });
    } else if (b.phase === 2) {
      b.glide(b.x + (W / 2 - b.x) * 0.02, 74);
      if (b.t % 100 === 90) aimed(w, b.x, b.y + 20, 3, 0.12, 2.6, true);
    } else {
      b.glide(W / 2 + Math.sin(b.t / 50) * 60, 74);
      if (b.t % 5 === 0 && canFire(w, b.x, b.y)) {
        b.spin += 0.27;
        for (let k = 0; k < 3; k++) shoot(w, c.x, c.y, b.spin + (k * Math.PI * 2) / 3, 1.5);
        sfx.enemyShot();
      }
      if (b.t % 90 === 45) aimed(w, b.x, b.y + 20, 3, 0.2, 2.4, true);
    }
  },
  wrath: CARPET,
  moves: {
    1: {
      rest: 60,
      list: [
        {
          // Both pods throw a wide fan of heavy shells across the middle.
          frames: 45,
          color: RED_GLOW,
          step: (b, w, k) =>
            b.pods.forEach((pod, i) => {
              const side = i ? 1 : -1;
              if (!pod.dead && k === i * 30) fan(w, pod.x, pod.y + 10, side * -0.2, 5, 0.26, 1.5, true);
            }),
        },
        ESCORT,
        DARTS,
        // The last pod hoses the screen from side to side.
        lastStand(96, GOLD_GLOW, (_b, w, k, pod) => {
          if (k % 6 === 0) fan(w, pod.x, pod.y + 10, Math.sin(k / 15) * 0.9, 1, 0, 2.1);
        }),
      ],
    },
    2: {
      rest: 50,
      list: [
        {
          // The bomb bay opens: rows of bombs fall and burst into crosses. Stand between them.
          frames: 30,
          color: FIRE_GLOW,
          step(b, w, k) {
            if (k === 0) for (let j = -2; j <= 2; j++) bomb(w, b.core.x + j * 22, b.core.y + 14, 30 + Math.abs(j) * 6 + Math.floor(w.rng() * 20));
          },
        },
        DARTS,
        DIVE,
      ],
    },
    3: {
      rest: 70,
      list: [
        // A blue torpedo: burn it down with the laser, or outrun it.
        { frames: 20, color: BLUE_GLOW, step: (b, w, k) => void (k === 0 && fireTorpedo(w, b.x + (w.rng() < 0.5 ? -30 : 30), b.y + 16)) },
        ESCORT,
        DIVE,
      ],
    },
  },
};

// ---------- stage 2: the desert crawler ----------

/** The ram: frames it backs up, and how long it is stuck afterwards. */
const RAM_BACK = 85;
const RAM_STUCK = 130;
const RAM_ROW = 200;

/** Backs up with its tracks spinning, rams down the marked lane, and digs itself in. */
const RAM: Move = {
  frames: RAM_BACK + RAM_STUCK + 85,
  color: '#fcfcfc',
  alone: true,
  ok: (_b, w) => !ballOut(w),
  step(b, w, k) {
    if (k < RAM_BACK) {
      const x = Math.max(LANE_HALF, Math.min(W - LANE_HALF, w.target(b.x, b.y).x));
      b.lane ??= { x: b.x, hit: 0 };
      if (k < 28) b.lane.x += Math.max(-3, Math.min(3, x - b.lane.x));
      b.lane.hit = RAM_BACK - k;
      b.glide(b.lane.x, 62);
      w.shake = Math.max(w.shake, 2);
      if (k % 20 === 0) sfx.warning();
      if (k % 2) w.particles.push({ x: b.x + (w.rng() < 0.5 ? -40 : 40), y: b.y + 34, vx: (w.rng() - 0.5) * 2, vy: 1.5, life: 20, color: '#d8b070' });
    } else if (b.lane) {
      b.x = b.lane.x;
      b.y = Math.min(RAM_ROW, b.y + 5.5);
      w.shake = Math.max(w.shake, 4);
      b.runOver(w, b.y - 40, b.y + 48);
      if (b.y < RAM_ROW) return;
      // The shock runs on down the lane.
      b.runOver(w, b.y, H + 20);
      b.lane = null;
      w.shake = 24;
      w.debris(b.x, b.y + 44, 40, '#d8b070');
      sfx.bigBoom();
      b.expose(w, RAM_STUCK, 'STUCK!');
    } else if (b.soft <= 0) b.glide(b.x, 90);
  },
};

export const CRAWLER: BossDef = {
  name: 'DESERT CRAWLER',
  sprite: 'boss/boss2',
  openSprite: 'boss/boss2_open',
  ground: true,
  pods: [
    [-28, 20],
    [27, 20],
    [-28, -18],
    [27, -18],
  ],
  turrets: true,
  podHp: 90,
  coreHp: 560,
  weak: 'plasma',
  shields: { 2: ['plasma'], hp: 130 },
  coreY: -1,
  // The hull sits behind the core, so shots from below reach the core first.
  bodyY: -30,
  bodyR: 34,
  hoverY: 90,
  act(b, w) {
    const c = b.core;
    // It grinds back and forth on its tracks; once open it turns to follow you, faster in a rage.
    const x = b.phase === 1 ? W / 2 + Math.sin(b.t / 140) * 22 : b.x + Math.max(-1, Math.min(1, (w.target(b.x, b.y).x - b.x) * 0.01)) * (b.phase === 3 ? 0.7 : 0.35);
    b.glide(Math.max(W / 2 - 60, Math.min(W / 2 + 60, x)), 90 + Math.sin(b.t / 70) * 8);
    if (b.phase === 1) {
      // Front turrets throw needles that lock on; rear turrets fire plain pairs.
      b.pods.forEach((pod, i) => {
        if (pod.dead) return;
        const gx = pod.x + Math.sin(pod.aim) * 10, gy = pod.y + Math.cos(pod.aim) * 10;
        if (i < 2 && (b.t + i * 55) % 110 === 0) needles(w, gx, gy, pod.aim, 3, 0.35, 1.6, 30, 3.2);
        if (i >= 2 && (b.t + i * 23) % 92 === 0) fan(w, gx, gy, pod.aim, 2, 0.14, 2.0);
      });
    } else if (b.phase === 2) {
      // A trio that locks on.
      if (b.t % 90 === 50) needles(w, c.x, c.y + 10, aimAt(w, c.x, c.y), 3, 0.3, 1.4, 26, 3.2);
    } else {
      // A spiral of needles that freeze in place and then fly on, and a fan of locks every so often.
      if (b.t % 8 === 0 && canFire(w, c.x, c.y)) {
        b.spin += 0.5;
        needle(w, c.x, c.y, b.spin, 2, 26, 2.2, false);
        needle(w, c.x, c.y, b.spin + Math.PI, 2, 26, 2.2, false);
      }
      if (b.t % 120 === 60) needles(w, c.x, c.y + 10, aimAt(w, c.x, c.y), 5, 0.3, 1.6, 30, 3.0);
    }
  },
  wrath: SANDTRAP,
  moves: {
    1: {
      rest: 130,
      list: [
        // A curtain of needles thrown wide across the screen, all turning on you at once.
        { frames: 50, color: GOLD_GLOW, step: (b, w, k) => void (k === 0 && needles(w, b.core.x, b.core.y + 10, 0, 9, 0.28, 4.5, 44, 3.0)) },
        RAM,
        VOLLEY,
        // The last turret hangs two rings of needles round itself, one inside the other.
        lastStand(70, RED_GLOW, (_b, w, k, pod) => {
          if (k % 40 === 0) needles(w, pod.x, pod.y, k / 60, 10, Math.PI / 5, k ? 2 : 3, 40, 2.4, false);
        }),
      ],
    },
    2: {
      rest: 50,
      list: [
        {
          // Rings of needles that hang round the hull, then burst outward.
          frames: 100,
          color: GOLD_GLOW,
          step(b, w, k) {
            const n = 12 + w.loop * 2;
            if (k % 80 === 0) needles(w, b.core.x, b.core.y, b.t / 50, n, (Math.PI * 2) / n, 3, 34, 2.4, false);
          },
        },
        SPARKS,
        RAM,
      ],
    },
    // An iron ball rolls off its bow: the vulcan drives it back.
    3: { rest: 130, list: [BALL, RAM, DARTS] },
  },
};

// ---------- stage 3: the battleship ----------

/** Broadsides of frost from both beams, snaking out to the sides. */
const BROADSIDE: Move = {
  frames: 20,
  color: ICE_GLOW,
  step(b, w, k) {
    if (k > 0) return;
    for (let j = 0; j < 5; j++) {
      frost(w, b.x - 20, b.y + (j - 2) * 12, 0.9, 1.5, 0.35, j * 0.4);
      frost(w, b.x + 20, b.y + (j - 2) * 12, -0.9, 1.5, 0.35, j * 0.4);
    }
  },
};

/** A wall of ice from shore to shore: shoot a hole in it. */
const ICE_WALL: Move = { frames: 170, color: '#fcfcfc', step: (_b, w, k) => void (k === 0 && iceWall(w)) };

/** The shock wave: frames it builds up, how fast it spreads, and how far until it has left the screen. */
export const WAVE_WAIT = 170;
export const WAVE_SPEED = 5;
const WAVE_END = 350;

/** Floes break the surface, then a shock wave from the core takes every ship that isn't behind one. */
const SHOCKWAVE: Move = {
  frames: WAVE_WAIT + WAVE_END / WAVE_SPEED,
  color: '#fcfcfc',
  alone: true,
  step(b, w, k) {
    if (k === 0) {
      layFloes(w);
      // The air clears, so that all eyes are on the floes.
      w.bullets = [];
      for (const e of w.enemies) if (!e.dead && (e.def.only || e.def === TRICKS.iceBlock)) (e.dead = true), w.blast(e.x, e.y, false, false);
      w.popup(W / 2, 200, 'GET BEHIND THE ICE!');
    }
    if (k < WAVE_WAIT) {
      b.wave = { wait: WAVE_WAIT - k, r: 0 };
      if (k % 30 === 0) sfx.warning();
      return;
    }
    if (k === WAVE_WAIT) {
      sfx.bigBoom();
      w.shake = 30;
      w.whiteout = 5;
    }
    const r = (k - WAVE_WAIT + 1) * WAVE_SPEED;
    b.wave = { wait: 0, r };
    w.shake = Math.max(w.shake, 6);
    for (const p of w.players) {
      const d = Math.hypot(p.x - b.coreX, p.y - b.coreY);
      if (d <= r && d > r - WAVE_SPEED * 2 && !sheltered(b, w, p.x, p.y)) w.hurt(p);
    }
    if (k < this.frames - 1) return;
    b.wave = null;
    for (const e of w.enemies) if (e.def === TRICKS.floe && !e.dead) w.kill(e);
  },
};

/** How wide a floe's shelter is, half of it, at the floe. */
const SHELTER_R = 20;

/** The half-angle of a floe's shelter as seen from the core. */
export const shelterAngle = (b: Boss, e: Enemy) => Math.asin(Math.min(1, SHELTER_R / Math.hypot(e.x - b.coreX, e.y - b.coreY)));

/** Whether (x, y) lies behind a floe as seen from the core. */
export function sheltered(b: Boss, w: World, x: number, y: number) {
  const dx = x - b.coreX, dy = y - b.coreY;
  return w.enemies.some((e) => {
    if (e.def !== TRICKS.floe || e.dead) return false;
    const ex = e.x - b.coreX, ey = e.y - b.coreY;
    return Math.hypot(dx, dy) > Math.hypot(ex, ey) - 4 && Math.abs(Math.atan2(dx, dy) - Math.atan2(ex, ey)) < shelterAngle(b, e);
  });
}

/** Sways at anchor; once open it steams forward toward you and back again. */
function sail(b: Boss) {
  const toY = b.phase === 1 ? 98 : 98 + (1 - Math.cos(b.t / 110)) * 22;
  b.glide(W / 2 + Math.sin(b.t / 160) * 18, b.y + (toY - b.y) * 0.05);
}

export const BATTLESHIP: BossDef = {
  name: 'FROST BATTLESHIP',
  sprite: 'boss/boss3',
  openSprite: 'boss/boss3_open',
  ground: true,
  pods: [
    [0, 57],
    [0, 30],
    [0, -38],
    [0, -65],
  ],
  turrets: true,
  podHp: 95,
  coreHp: 660,
  weak: 'laser',
  shields: { 2: ['laser'], hp: 140 },
  coreY: -5,
  bodyY: -52,
  bodyR: 26,
  hoverY: 98,
  act(b, w) {
    const c = b.core;
    sail(b);
    if (b.phase === 1) {
      b.pods.forEach((pod, i) => {
        if (pod.dead) return;
        // The bow gun sends a snake of frost shards slithering after you.
        if (i === 0 && b.t % 170 === 80) {
          const a = pod.aim;
          for (let k = 0; k < 6; k++) w.after(k * 6, () => !pod.dead && frost(w, pod.x, pod.y + 10, a, 1.9, 0.45));
        } else if (i > 0 && (b.t + i * 27) % 110 === 0) fan(w, pod.x + Math.sin(pod.aim) * 10, pod.y + Math.cos(pod.aim) * 10, pod.aim, 3, 0.12, 2.0);
      });
    } else if (b.phase === 2) {
      // A curtain of frost straight down across the beam, swaying together; aimed shots between.
      if (b.t % 64 === 0) for (let k = -3; k <= 3; k++) frost(w, c.x + k * 18, c.y + 10, 0, 1.4, 0.4);
      if (b.t % 64 === 32) aimed(w, c.x, c.y + 12, 3, 0.16, 2.2);
    } else {
      // A snowflake: six arms of frost, each burst turned a little further, and aimed shells.
      if (b.t % 22 === 0) {
        b.spin += 0.19;
        for (let k = 0; k < 6; k++) frost(w, c.x, c.y, b.spin + (k * Math.PI) / 3, 1.3, 0.3);
      }
      if (b.t % 70 === 35) aimed(w, c.x, c.y + 12, 1, 0, 2.6, true);
    }
  },
  wrath: ICE_CAGE,
  moves: {
    1: {
      rest: 90,
      list: [
        BROADSIDE,
        {
          // A torpedo from its tubes, port or starboard.
          frames: 20,
          color: BLUE_GLOW,
          step(b, w, k) {
            const side = w.rng() < 0.5 ? -1 : 1;
            if (k === 0) fireTorpedo(w, b.x + side * 22, b.y + 20, side * 0.8);
          },
        },
        VOLLEY,
        // The last gun sends out two snakes of frost, one to each side of you.
        lastStand(60, ICE_GLOW, (_b, w, k, pod) => {
          if (k < 48 && k % 6 === 0) for (const off of [-0.32, 0.32]) frost(w, pod.x, pod.y + 10, pod.aim + off, 1.9, 0.3);
        }),
      ],
    },
    2: { rest: 80, list: [ICE_WALL, SHOCKWAVE, BROADSIDE] },
    3: {
      rest: 110,
      list: [
        ICE_WALL,
        SHOCKWAVE,
        {
          frames: 20,
          color: GOLD_GLOW,
          step(b, w, k) {
            if (k === 0) for (const side of [-1, 1]) fireTorpedo(w, b.x + side * 22, b.y + 20, side * 0.9);
          },
        },
      ],
    },
  },
};

// ---------- stage 4: the walker ----------

/** The walker's stride: a leg's swing, 0..2π. Leg 0 and leg 1 are half a stride apart. */
const stride = (b: Boss, leg: number) => b.t / 30 + leg * Math.PI;

/** Picks wrecked cars off the street and throws them. They can be shot down on the way. */
const CARS: Move = {
  frames: 90,
  color: GOLD_GLOW,
  at: (b) => [b.x, b.y + 8],
  step(b, w, k) {
    if (k % 30 === 0) throwCar(w, b.x + (k % 60 ? 42 : -42), b.y - 10);
  },
};

export const WALKER: BossDef = {
  name: 'GIANT WALKER',
  sprite: 'boss/boss4',
  openSprite: 'boss/boss4_open',
  ground: true,
  // Shoulder cannons, then the legs.
  pods: [
    [-42, -22],
    [42, -22],
    [-22, 12],
    [21, 12],
  ],
  turrets: [0, 1],
  podOffset: (b, i) => (i < 2 ? [0, 0] : [0, Math.round(Math.sin(stride(b, i - 2)) * 4)]),
  limbs: [
    { x: 30, y: 78, w: 26, h: 42, pod: 2 },
    { x: 72, y: 78, w: 28, h: 42, pod: 3 },
  ],
  podHp: 110,
  coreHp: 620,
  weak: 'plasma',
  shields: { 3: ['vulcan'], hp: 130 },
  coreY: -16,
  bodyY: -40,
  bodyR: 20,
  hoverY: 92,
  act(b, w) {
    const c = b.core;
    // With both legs shot away it sinks to its knees and stops walking.
    const kneel = b.pods[2].dead && b.pods[3].dead;
    if (kneel) b.glide(b.x, b.y + (104 - b.y) * 0.05);
    else {
      b.glide(W / 2 + Math.sin(b.t / 200) * 20, 92 + Math.abs(Math.sin(b.t / 30)) * 2);
      // Each time a foot comes down the ground shakes, and a live leg sends out a ring.
      for (const leg of [0, 1]) {
        const now = Math.sin(stride(b, leg)), before = Math.sin(stride(b, leg) - 1 / 30);
        if (!(before > 0 && now <= 0)) continue;
        const pod = b.pods[2 + leg];
        w.shake = Math.max(w.shake, pod.dead ? 2 : 5);
        if (!pod.dead && b.phase === 1) ring(w, pod.x, pod.y + 8, 8 + w.loop * 2, 1.1, b.t / 20, true);
      }
    }
    if (b.phase === 1) {
      // A searchlight on its head sweeps the street. Caught in it, the cannons open up.
      b.light = Math.sin(b.t / 75) * 0.75;
      const [hx, hy] = walkerHead(b);
      const lit = w.players.some((p) => p.alive && p.y > hy && Math.abs(Math.atan2(p.x - hx, p.y - hy) - b.light!) < LIGHT_SPREAD);
      b.spotted = lit ? b.spotted + 1 : Math.max(0, b.spotted - 2);
      if (b.spotted === SPOTTED) sfx.spotted();
      [0, 1].forEach((i) => {
        const pod = b.pods[i];
        if (pod.dead) return;
        const gx = pod.x + Math.sin(pod.aim) * 10, gy = pod.y + Math.cos(pod.aim) * 10;
        if (b.spotted >= SPOTTED) {
          if ((b.t + i * 6) % 12 === 0) aimed(w, gx, gy, 1, 0, 2.8);
        } else if ((b.t + i * 60) % 120 === 0) fan(w, gx, gy, pod.aim, 3, 0.2, 1.9);
      });
      return;
    }
    b.light = null;
    if (b.phase === 2) {
      // Relays feed the core: they come back one by one unless all three go down together.
      if (b.t % 1100 === 30) b.relay(w, 3);
      // Between beams, a stream of shots hosed side to side.
      if (!b.beam && b.t % 7 === 0) shoot(w, c.x, c.y + 8, Math.sin(b.t / 40) * 0.9, 2.2);
      if (b.t % 120 === 60) ring(w, c.x, c.y, 12 + w.loop * 2, 1.3, b.t / 30);
    } else {
      // In a rage it also calls down mortars: a marker where each shell will land, then the blast.
      if (b.t % 40 === 20) mortar(w, Math.floor(b.t / 40));
    }
  },
  wrath: STAMP,
  moves: {
    1: {
      rest: 170,
      list: [
        CARS,
        VOLLEY,
        {
          // Three mortar shells round a ship.
          frames: 60,
          color: '#fcfcfc',
          step(_b, w, k) {
            if (k % 20 === 0) mortar(w, k / 20);
          },
        },
        // The last cannon fans its fire from side to side; the last leg stamps cracks into the street.
        lastStand(80, RED_GLOW, (b, w, k, pod, i) => {
          if (i < 2) {
            if (k % 13 === 0) fan(w, ...muzzle(pod), Math.sin(k / 13) * 0.6, 3, 0.35, 2);
          } else if (k === 0) {
            w.shake = 16;
            for (const off of [-0.3, 0.3]) b.crack(w, aimAt(w, pod.x, pod.y) + off, pod.x, pod.y);
          }
        }),
      ],
    },
    2: { rest: 60, list: [BEAM, CARS, DARTS, RELAYS] },
    3: { rest: 45, list: [BEAM, CARS, DARTS] },
  },
};

/** A mortar shell near a ship still flying, each in turn. */
function mortar(w: World, turn: number) {
  if (!w.anyAlive) return;
  const alive = w.players.filter((p) => p.alive);
  const p = alive[turn % alive.length];
  w.mark(Math.max(16, Math.min(W - 16, p.x + (w.rng() - 0.5) * 70)), Math.max(140, Math.min(H - 30, p.y + (w.rng() - 0.5) * 50)));
  sfx.mortar();
}

/** Searchlight: the cone's half-width, and how many frames in it before the cannons open up. */
export const LIGHT_SPREAD = 0.17;
const SPOTTED = 12;
/** Beam: frames aiming, frames firing, and how wide it hurts. */
export const BEAM_AIM = 55;
/** Frames before firing that the aim locks (the line turns white). */
export const BEAM_LOCK = 15;
const BEAM_FIRE = 55;
const BEAM_HALF = 5;

/** Where the walker's searchlight sits. */
export const walkerHead = (b: Boss): [number, number] => [b.x, b.y - 24];

function beamHits(p: Player, x: number, y: number, ang: number) {
  const dx = p.x - x, dy = p.y - y;
  const along = dx * Math.sin(ang) + dy * Math.cos(ang);
  return along > 0 && Math.abs(dx * Math.cos(ang) - dy * Math.sin(ang)) < BEAM_HALF;
}

// ---------- stage 5: the crater fortress ----------

/** Lava: frames the edges glow, rise, stand and sink. */
const LAVA_WARN = 80;
const LAVA_RISE = 40;
const LAVA_HOLD = 170;

/** Lava wells up along both edges, and there is only the middle left to fly in for a while. */
const LAVA: Move = {
  frames: LAVA_WARN + LAVA_RISE * 2 + LAVA_HOLD,
  color: FIRE_GLOW,
  alone: true,
  step(b, w, k) {
    const c = b.core;
    b.lavaWarn = k < LAVA_WARN;
    const up = k - LAVA_WARN, down = LAVA_WARN + LAVA_RISE * 2 + LAVA_HOLD - 1 - k;
    b.lava = LAVA_REACH * Math.max(0, Math.min(1, up / LAVA_RISE, down / LAVA_RISE));
    if (k % 25 === 0 && b.lavaWarn) sfx.warning();
    for (const p of w.players) if (b.lava > 8 && (p.x < b.lava - 2 || p.x > W - b.lava + 2)) w.hurt(p);
    if (k % 3 === 0 && b.lava > 8) w.particles.push({ x: w.rng() < 0.5 ? w.rng() * b.lava : W - w.rng() * b.lava, y: w.rng() * H, vx: 0, vy: -0.8, life: 16, color: '#f8d838' });
    // Narrow as it is, it fires little.
    if (up > 0 && up % 60 === 30) aimed(w, c.x, c.y + 10, 1, 0, 2.2, true);
    if (up > 0 && up % 60 === 0) aimed(w, c.x, c.y + 10, 2, 0.5, 1.8);
  },
};

export const CRATER: BossDef = {
  name: 'CRATER FORTRESS',
  sprite: 'boss/boss5',
  openSprite: 'boss/boss5_open',
  ground: true,
  // Flame cannons on the flanks, then the missile racks.
  pods: [
    [-45, -12],
    [45, -12],
    [-32, 33],
    [32, 33],
  ],
  turrets: [0, 1],
  podHp: 100,
  coreHp: 520,
  weak: 'vulcan',
  shields: { 2: ['plasma'], hp: 130 },
  coreY: -6,
  bodyY: -42,
  bodyR: 20,
  hoverY: 96,
  act(b, w) {
    const c = b.core;
    b.glide(W / 2 + Math.sin(b.t / 240) * 12, b.y);
    if (b.phase === 1) {
      // The flame cannons spray in bursts; they reach only so far, so keep your distance.
      [0, 1].forEach((i) => {
        const pod = b.pods[i];
        const k = (b.t + i * 75) % 150;
        if (!pod.dead && k < 45 && k % 4 === 0) flame(w, pod.x + Math.sin(pod.aim) * 12, pod.y + Math.cos(pod.aim) * 12, pod.aim);
        if (!pod.dead && k === 60) aimed(w, pod.x, pod.y, 3, 0.22, 2.0);
      });
    } else if (b.phase === 2) {
      // Lava bombs that burst into rings, between aimed shots.
      if (b.t % 70 === 0) lob(w, c.x, c.y + 10, aimAt(w, c.x, c.y) + (w.rng() - 0.5) * 0.6, 1.7, 46);
      if (b.t % 70 === 35) aimed(w, c.x, c.y + 10, 3, 0.16, 2.4);
    } else {
      if (b.t % 6 === 0 && canFire(w, c.x, c.y)) {
        b.spin += 0.31;
        shoot(w, c.x, c.y, b.spin, 1.6);
        shoot(w, c.x, c.y, b.spin + Math.PI, 1.6);
      }
      if (b.t % 55 === 0) lob(w, c.x, c.y + 10, aimAt(w, c.x, c.y), 1.9, 38);
    }
  },
  wrath: ERUPTION,
  moves: {
    1: {
      rest: 45,
      list: [
        {
          // The left rack: a homing rocket.
          frames: 15,
          color: FIRE_GLOW,
          at: (b) => b.podPos(2),
          ok: (b) => !b.pods[2].dead,
          step(b, w, k) {
            const pod = b.pods[2];
            if (k === 0 && !pod.dead) launch(w, pod.x, pod.y + 10, aimAt(w, pod.x, pod.y));
          },
        },
        {
          // The right rack: an armoured torpedo.
          frames: 15,
          color: BLUE_GLOW,
          at: (b) => b.podPos(3),
          ok: (b) => !b.pods[3].dead,
          step: (b, w, k) => void (k === 0 && !b.pods[3].dead && fireTorpedo(w, b.pods[3].x, b.pods[3].y + 10)),
        },
        VOLLEY,
        // The last flame cannon sweeps its fire across; the last rack empties itself.
        lastStand(90, RED_GLOW, (_b, w, k, pod, i) => {
          if (i >= 2) {
            if (k % 40 === 0) launch(w, pod.x, pod.y + 10, (k / 40 - 1) * 0.7);
          } else if (k % 4 === 0) flame(w, pod.x, pod.y + 12, Math.sin(k / 14) * 1.1);
        }),
      ],
    },
    2: {
      rest: 80,
      list: [
        SPARKS,
        LAVA,
        {
          // Three lava bombs at once, spread wide.
          frames: 30,
          color: RED_GLOW,
          step(b, w, k) {
            if (k === 0) for (const off of [-0.7, 0, 0.7]) lob(w, b.core.x, b.core.y + 10, aimAt(w, b.core.x, b.core.y) + off, 1.7, 46);
          },
        },
      ],
    },
    3: {
      rest: 70,
      list: [
        {
          // The crater floor cracks open toward you.
          frames: 90,
          color: RED_GLOW,
          step(b, w, k) {
            if (k === 0) for (const off of [-0.5, 0, 0.5]) b.crack(w, aimAt(w, b.core.x, b.core.y) + off);
          },
        },
        BALL,
        LAVA,
      ],
    },
  },
};

/** One homing rocket, set off along `ang`. */
function launch(w: World, x: number, y: number, ang: number) {
  if (!w.anyAlive) return;
  const r = w.spawn(ENEMIES.rocket, x, y, []);
  r.aim = ang;
  r.seen = true;
}

// ---------- stage 6: the mothership ----------

/** Charging: frames to a full charge, and the damage to the core (of its full health on the first loop) that breaks it. */
export const CHARGE_FRAMES = 240;
const CHARGE_BREAK = 0.07;
const MEGA_FRAMES = 80;

/** Every battery has its own weapon: lobbed bombs, big spreads, locking needles, frost snakes. `all`: everything it has. */
function battery(w: World, pod: Enemy, i: number, all = false) {
  const [x, y] = muzzle(pod), a = pod.aim;
  if (i === 0) for (const off of all ? [-0.5, 0, 0.5] : [0]) lob(w, x, y, a + off, 1.6, 50);
  else if (i === 1) fan(w, x, y, a, all ? 9 : 5, 0.2, 1.8, true);
  else if (i === 2) needles(w, x, y, a, all ? 7 : 3, 0.3, all ? 2.2 : 1.6, all ? 40 : 28, 3.2);
  else for (let k = 0; k < 5; k++) for (const off of all ? [-0.35, 0.35] : [0]) w.after(k * 6, () => !pod.dead && frost(w, pod.x, pod.y + 10, a + off, 1.9, all ? 0.3 : 0.45));
}

const BATTERY_GLOW = [FIRE_GLOW, RED_GLOW, GOLD_GLOW, ICE_GLOW];

/** Twin beams that close like scissors toward the middle, then open again: under it is safe, until the aimed shots come. */
const SCISSORS: Move = {
  get frames() {
    return BEAM_AIM + SCISSOR_FRAMES;
  },
  color: '#f878f8',
  tell: 15,
  step(b, w, k) {
    const c = b.core;
    if (k === 0) b.beam = { t: 0, ang: SCISSOR_OPEN, twin: true };
    const beam = b.beam;
    if (!beam) return;
    if (beam.t >= BEAM_AIM) {
      const f = (beam.t - BEAM_AIM) / SCISSOR_FRAMES;
      beam.ang = SCISSOR_OPEN - (SCISSOR_OPEN - SCISSOR_SHUT) * Math.sin(Math.PI * f);
      if (beam.t === BEAM_AIM) sfx.beam();
      w.shake = Math.max(w.shake, 2);
      for (const p of w.players) if (beamHits(p, c.x, c.y + 8, beam.ang) || beamHits(p, c.x, c.y + 8, -beam.ang)) w.hurt(p);
    }
    if (++beam.t >= BEAM_AIM + SCISSOR_FRAMES) b.beam = null;
    if (beam.t > BEAM_AIM && beam.t % 40 === 0) aimed(w, c.x, c.y + 10, 1, 0, 2.2);
  },
};

/** It gathers an all-out beam: hurt the core enough while it charges to break it, or have a bomb ready. */
const CHARGE: Move = {
  frames: 26 + CHARGE_FRAMES + MEGA_FRAMES,
  color: '#fcfcfc',
  ok: (b) => b.phase === 3 && !b.aura,
  step(b, w, k) {
    // Thrown back while it charges, the ball breaks the charge.
    if (k === 0) rollBall(w, b.core.x, b.core.y + 40);
    if (k !== 25 || b.aura) return;
    b.charge = { t: 0, hp: b.core.hp };
    w.bullets = w.bullets.filter((x) => x.y > b.core.y + 60);
  },
};

export const MOTHERSHIP: BossDef = {
  name: 'MOTHERSHIP',
  sprite: 'boss/boss6',
  openSprite: 'boss/boss6_open',
  // In space nothing casts a shadow; it can't be rammed either.
  ground: true,
  // Rear batteries, then front batteries.
  pods: [
    [-62, -20],
    [62, -20],
    [-40, 24],
    [40, 24],
  ],
  turrets: true,
  podHp: 130,
  coreHp: 780,
  // Three shields, one inside the other: every weapon gets its turn.
  shields: { 2: ['vulcan', 'laser', 'plasma'], hp: 90 },
  coreY: -6,
  bodyY: -40,
  bodyR: 30,
  hoverY: 86,
  act(b, w) {
    const c = b.core;
    b.glide(W / 2 + Math.sin(b.t / 130) * 26, b.y);
    if (b.phase === 1) {
      // It launches raiders from its flanks; its batteries fire one after another (see moves).
      if (b.t % 300 === 299 && w.anyAlive)
        for (const side of [-1, 1]) w.spawn(ENEMIES.raider, b.x + side * 70, b.y, [2, 200, 15]).seen = true;
    } else if (b.phase === 2) {
      // Rings of frost, except while the beams cut.
      if (!b.beam && b.t % 30 === 0) {
        b.spin += 0.23;
        for (let k = 0; k < 6; k++) frost(w, c.x, c.y, b.spin + (k * Math.PI) / 3, 1.3, 0.3);
      }
    } else {
      // Last stand: every so often it charges an all-out beam (see CHARGE).
      if (b.mega > 0) {
        if (--b.mega % 4 === 0) w.shake = Math.max(w.shake, 6);
        for (const p of w.players) w.hurt(p);
        return;
      }
      if (b.charge) {
        const ch = b.charge;
        if (c.hp < ch.hp - (b.coreMax * CHARGE_BREAK) / w.loopToughness) {
          b.charge = null;
          b.stun = 100;
          w.blast(c.x, c.y, true, true);
          w.popup(c.x, c.y + 24, 'BROKEN');
          w.addScore(20000);
          return;
        }
        if (++ch.t % 30 === 0) sfx.warning();
        if (ch.t >= CHARGE_FRAMES) {
          b.charge = null;
          b.mega = MEGA_FRAMES;
          w.whiteout = 8;
          sfx.beam();
        }
        return;
      }
      // Between charges it fights on with the weapon of the battery that held out longest.
      if (!b.beam && !b.pull) finale(b, w);
      // Fewer of these when its own weapon is heavy shells already.
      if (b.t % 80 === 40) aimed(w, c.x, c.y + 10, b.finalGun < 2 ? 1 : 3, 0.16, 2.4, true);
    }
  },
  wrath: MAELSTROM,
  moves: {
    1: {
      // As fast as four batteries would fire, slower with every one gone.
      rest: (b) => 160 / Math.max(1, b.pods.filter((p) => !p.dead).length) - 16,
      list: [
        ...[0, 1, 2, 3].map(
          (i): Move => ({
            frames: 2,
            tell: 14,
            color: BATTERY_GLOW[i],
            at: (b) => b.podPos(i),
            ok: (b) => !b.pods[i].dead,
            step: (b, w, k) => void (k === 0 && !b.pods[i].dead && battery(w, b.pods[i], i)),
          }),
        ),
        // The last battery fires everything it has at once.
        lastStand(30, '#fcfcfc', (_b, w, k, pod, i) => {
          if (k === 0) battery(w, pod, i, true);
        }),
      ],
    },
    2: {
      rest: 25,
      list: [
        SCISSORS,
        { frames: 40, color: GOLD_GLOW, step: (b, w, k) => void (k === 0 && needles(w, b.core.x, b.core.y + 10, 0, 7, 0.3, 3, 40, 2.8)) },
        SPARKS,
      ],
    },
    3: {
      rest: 45,
      list: [
        CHARGE,
        ...WEAPONS.map((weapon): Move => ({
          frames: 40,
          color: { vulcan: RED_GLOW, laser: BLUE_GLOW, plasma: VIOLET_GLOW }[weapon],
          step: (b, w, k) => void (k === 0 && fireColour(w, weapon, b.core.x, b.core.y + 24)),
        })),
      ],
    },
  },
};

/** The mothership's last fight, by the battery shot away last: bombs, spreads, needles or frost, all about as thick. */
function finale(b: Boss, w: World) {
  const { x, y } = b.core;
  if (!canFire(w, x, y)) return;
  if (b.finalGun === 0) {
    if (b.t % 60 === 0) for (const off of [-0.45, 0.45]) lob(w, x, y + 10, aimAt(w, x, y) + off, 1.7, 46);
  } else if (b.finalGun === 1) {
    if (b.t % 48 === 0) fan(w, x, y + 10, Math.sin(b.t / 60) * 0.7, 5, 0.3, 1.7, true);
  } else if (b.finalGun === 2) {
    if (b.t % 9 === 0) {
      b.spin += 0.37;
      for (const off of [0, Math.PI]) needle(w, x, y, b.spin + off, 2, 24, 2.3, false);
    }
  } else if (b.t % 27 === 0) {
    b.spin += 0.23;
    for (let k = 0; k < 6; k++) frost(w, x, y, b.spin + (k * Math.PI) / 3, 1.4, 0.35);
  }
}

/** The scissor beams: how wide they start, how close they close, and for how long they burn. */
const SCISSOR_OPEN = 1.0;
const SCISSOR_SHUT = 0.16;
const SCISSOR_FRAMES = 130;
