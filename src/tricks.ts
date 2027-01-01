// The bosses' trick weapons: things that call for the right answer rather than just more shots.
// Rockets that only one weapon can shoot down, an iron ball the vulcan pushes back into the boss,
// walls of ice to shoot a hole through, and the relays that keep a core shut.
import type { World } from './world';
import type { EnemyDef, WeaponKind } from './enemies';
import { aimAt, ring } from './bullets';
import { sfx } from './audio';
import { W, H } from './draw';
import { MORTAR_FUSE } from './world';

const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

/** Heads for the nearest ship, turning at most `rate` a frame. */
function home(e: { x: number; y: number; aim: number }, w: World, rate: number) {
  if (w.anyAlive) e.aim += Math.max(-rate, Math.min(rate, wrap(aimAt(w, e.x, e.y) - e.aim)));
}

/** Blue: a heavy homing torpedo in a hull only the laser burns through. Runs out of fuel in the end. */
const torpedo: EnemyDef = {
  name: 'torpedo',
  sprite: '',
  only: 'laser',
  hp: 6,
  score: 1000,
  r: 8,
  ground: false,
  update(e, w) {
    if (e.t > 20 && e.t < 300) home(e, w, 0.024);
    const speed = Math.min(1.6, 0.4 + e.t * 0.02) * w.bulletSpeed;
    e.vx = Math.sin(e.aim) * speed;
    e.vy = Math.cos(e.aim) * speed;
  },
};

/** Red: a dart, one of a fan that curves in on you. Only the vulcan's hail brings them down. */
const dart: EnemyDef = {
  name: 'dart',
  sprite: '',
  only: 'vulcan',
  hp: 1,
  score: 300,
  r: 6,
  ground: false,
  update(e, w) {
    if (e.t > 25 && e.t < 130) home(e, w, 0.02);
    const speed = (e.t < 25 ? 1.6 : Math.min(2, 0.8 + (e.t - 25) * 0.02)) * w.bulletSpeed;
    e.vx = Math.sin(e.aim) * speed;
    e.vy = Math.cos(e.aim) * speed;
  },
};

/** Frames a ball of lightning lasts before it bursts. */
export const SPARK_LIFE = 330;

/** Violet: ball lightning that zigzags after you, hard to aim at. Plasma finds it; left alone it bursts. */
const spark: EnemyDef = {
  name: 'spark',
  sprite: '',
  only: 'plasma',
  hp: 3,
  score: 500,
  r: 7,
  ground: false,
  update(e, w) {
    if (e.t % 28 === 0) e.aim = aimAt(w, e.x, e.y) + (w.rng() < 0.5 ? -1 : 1) * (0.5 + w.rng() * 0.6);
    const speed = 1.3 * w.bulletSpeed;
    e.vx = Math.sin(e.aim) * speed;
    e.vy = Math.cos(e.aim) * speed;
    if (e.t >= SPARK_LIFE) {
      e.dead = true;
      ring(w, e.x, e.y, 6, 1.2, e.aim);
    }
  },
};

/** The fastest the ball falls, and how much a vulcan round slows it. */
const BALL_FALL = 1;
const BALL_PUSH = 0.2;

/** An iron ball rolled at you. Vulcan rounds shove it back; back at the boss, it hits hard. */
const ball: EnemyDef = {
  name: 'ball',
  sprite: '',
  hp: 1,
  score: 0,
  r: 12,
  ground: false,
  update(e, w) {
    e.vy = Math.min(BALL_FALL, e.vy + 0.02);
    const b = w.boss && w.boss.dying < 0 ? w.boss : null;
    // On its way down it leans toward you; going back, toward the boss.
    const tx = e.vy < 0 && b ? b.x : w.target(e.x, e.y).x;
    e.vx += (Math.max(-1, Math.min(1, (tx - e.x) * 0.03)) * (e.vy < 0 ? 1.2 : 0.5) - e.vx) * 0.08;
    if (e.y < 16) e.vy = Math.max(0, e.vy);
    if (b && e.vy < 0 && e.y < b.y + 34 && Math.abs(e.x - b.x) < 56) {
      e.dead = true;
      w.blast(e.x, e.y, true, false);
      w.debris(e.x, e.y, 20, '#a8a8b0');
      b.struck(w, e.x, e.y);
    }
  },
  onHit(e, w, by) {
    if (by === 'vulcan') {
      e.vy = Math.max(-2.6, e.vy - BALL_PUSH);
      e.flash = 2;
      sfx.hit();
    } else w.deflect(e.x, e.y + 12, 'vulcan', by);
  },
};

/** A block of an ice wall: comes down across the whole screen, so shoot a hole and slip through. */
const iceBlock: EnemyDef = {
  name: 'iceBlock',
  sprite: '',
  hp: 8,
  score: 100,
  r: 13,
  ground: false,
  update(e) {
    e.vy = 1.05;
  },
  onDeath(e, w) {
    w.debris(e.x, e.y, 6, '#a8e0f8');
  },
};

/** A relay: feeds the boss's core while it lasts. Placed by the boss. */
const relay: EnemyDef = {
  name: 'relay',
  sprite: '',
  hp: 11,
  score: 500,
  r: 9,
  ground: true,
  sinks: true,
  update() {},
};

/** A wrecked car flying from (p[0], p[1]) to (p[2], p[3]), where a marker waits for it. Shot down, it never lands. */
const car: EnemyDef = {
  name: 'car',
  sprite: '',
  hp: 6,
  score: 800,
  r: 10,
  ground: false,
  update(e, w) {
    const [x0, y0, x1, y1] = e.p, k = (e.t + 1) / MORTAR_FUSE;
    e.vx = x0 + (x1 - x0) * k - e.x;
    e.vy = y0 + (y1 - y0) * k - e.y;
    e.aim += 0.09;
    if (k < 1) return;
    e.dead = true;
    ring(w, x1, y1, 5, 1.1, e.aim);
  },
  onDeath(e, w) {
    w.marks = w.marks.filter((m) => m.x !== e.p[2] || m.y !== e.p[3]);
    w.debris(e.x, e.y, 10, '#c0c0c8');
  },
};

/** An ice floe: shelter from the battleship's shock wave, and from its shots. Yours pass over. The wave breaks it in the end. */
const floe: EnemyDef = {
  name: 'floe',
  sprite: '',
  hp: 1,
  score: 0,
  r: 17,
  ground: true,
  sinks: true,
  shelters: true,
  update() {},
  onDeath(e, w) {
    w.debris(e.x, e.y, 14, '#c8ecfc');
  },
};

export const TRICKS = { torpedo, dart, spark, ball, iceBlock, relay, car, floe };
// They are tests of skill, not of firepower: no tougher on later loops.
for (const d of Object.values(TRICKS)) d.steady = true;

/** Throws a car from (x, y) at a ship. */
export function throwCar(w: World, x: number, y: number) {
  if (!w.anyAlive) return;
  const p = w.target(x, H), clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const tx = clamp(p.x + (w.rng() - 0.5) * 50, 16, W - 16), ty = clamp(p.y + (w.rng() - 0.5) * 20, 150, H - 30);
  w.mark(tx, ty);
  w.spawn(car, x, y, [x, y, tx, ty]).seen = true;
  sfx.mortar();
}

/** Three floes across the lower half. */
export function layFloes(w: World) {
  for (let k = 0; k < 3; k++) {
    const e = w.spawn(floe, 45 + k * 75 + (w.rng() - 0.5) * 24, 242 + (w.rng() - 0.5) * 14);
    // Nothing of the player's hits it or homes in on it.
    e.hidden = true;
  }
}

export function fireTorpedo(w: World, x: number, y: number, ang = 0) {
  if (!w.anyAlive) return;
  const e = w.spawn(torpedo, x, y);
  e.aim = ang;
  e.seen = true;
  sfx.missile();
}

/** n darts in a fan, straight down and out. */
export function fireDarts(w: World, x: number, y: number, n = 5) {
  if (!w.anyAlive) return;
  for (let k = 0; k < n; k++) {
    const e = w.spawn(dart, x, y);
    e.aim = (k - (n - 1) / 2) * 0.45;
    e.seen = true;
  }
  sfx.missile();
}

export function fireSparks(w: World, x: number, y: number, n = 2) {
  if (!w.anyAlive) return;
  for (let k = 0; k < n; k++) w.spawn(spark, x + (k - (n - 1) / 2) * 24, y).seen = true;
  sfx.needle();
}

/** One rocket (or salvo) of the colour that weapon `k` answers. */
export function fireColour(w: World, k: WeaponKind, x: number, y: number) {
  if (k === 'laser') fireTorpedo(w, x, y);
  else if (k === 'vulcan') fireDarts(w, x, y, 4);
  else fireSparks(w, x, y);
}

export function rollBall(w: World, x: number, y: number) {
  if (!w.anyAlive || w.enemies.some((e) => e.def === ball && !e.dead)) return;
  const e = w.spawn(ball, x, y);
  e.vy = 0.6;
  e.seen = true;
  w.popup(x, y + 26, 'SHOOT IT BACK!');
  sfx.mortar();
}

/** A wall of ice across the screen, from the top. */
export function iceWall(w: World) {
  if (!w.anyAlive) return;
  const n = 9;
  for (let k = 0; k < n; k++) w.spawn(iceBlock, ((k + 0.5) * W) / n, -14);
}
