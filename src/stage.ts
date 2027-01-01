// What makes a stage, and the building blocks of its waves.
// Waves fire when the scroll distance passes `at`; the screen is 320 pixels tall and scrolls 30 a second.
import type { World } from './world';
import type { Ground } from './terrain';
import type { BossDef } from './boss';
import { ENEMIES, ItemKind, Squad, WeaponKind } from './enemies';
import { makeAura } from './aura';
import { W, H } from './draw';

export interface Wave {
  at: number;
  run(w: World): void;
}

export interface Stage {
  name: string;
  /** Scroll distance at which the boss is called in. */
  length: number;
  /** And at which the mid-boss comes in. */
  mid: number;
  waves: Wave[];
  ground: Ground;
  boss: BossDef;
  /** Semitones to move the music by; every stage has a tune in its own key, so 0. */
  key: number;
}

type Run = (w: World) => void;
const { fighter, gunship, carrier, tank, bunker, interceptor, bomber, artillery, destroyer, drone, heli, popup, speedboat, rocketTruck, shieldTank, skimmer, cryo, repair, flameTank } = ENEMIES;

/** Puts a fighter of flight s in at (x, y); the first of a flight leads it. */
export function wing(w: World, s: Squad, k: number, x: number, y: number, p: number[], def = fighter) {
  const e = w.spawn(def, x, y, p);
  e.squad = s;
  e.lead = k === 0;
  // The leader takes a little more.
  if (e.lead) e.maxHp = e.hp *= 1.5;
}
export const flight = (): Squad => ({ broken: false });

/** n fighters diving one after another down column x. */
export const dive = (x: number, n = 5, gap = 12): Run => (w) => {
  const s = flight();
  for (let k = 0; k < n; k++) w.after(k * gap, () => wing(w, s, k, x, -12, [0, 0, k * 4]));
};

/** A line of fighters sweeping in from one side at height y. */
export const sweep = (fromLeft: boolean, y: number, n = 6): Run => (w) => {
  const s = flight();
  for (let k = 0; k < n; k++) w.after(k * 10, () => wing(w, s, k, fromLeft ? -12 : W + 12, y, [1, y, k * 3]));
};

/** A V of fighters that dive to row `turn` and climb away again. */
export const swoop = (cx: number, turn: number): Run => (w) => {
  const offs = [0, -18, 18, -36, 36];
  const s = flight();
  offs.forEach((dx, k) => w.after(k * 6, () => wing(w, s, k, cx + dx, -12, [2, turn, k * 5])));
};

export const gun = (x: number, row = 70, drop?: ItemKind): Run => (w) => void w.spawn(gunship, x, -30, [row], drop);
/** A gunship behind a coloured shield. */
export const shielded = (k: WeaponKind, x: number, row = 70): Run => (w) => {
  w.spawn(gunship, x, -30, [row]).aura = makeAura(k, 30 * w.toughness, 31, 31);
};
export const cargo = (x: number, drop: ItemKind = 'vulcan'): Run => (w) => void w.spawn(carrier, x, -20, [], drop);

/** Tanks rolling in a column from the top, or across from a side when vx is set. */
export const tanks = (x: number, n: number, vx = 0, vy = 0.3, y = -14): Run => (w) => {
  for (let k = 0; k < n; k++) w.after(k * 30, () => w.spawn(tank, x, y, [vx, vy]));
};

/** A bunker with a medal in it. */
export const pillbox = (x: number, medal = true): Run => (w) => void w.spawn(bunker, x, -16, [], medal ? 'medal' : undefined);

/** An artillery gun with a medal in it. */
export const battery = (x: number, medal = true): Run => (w) => void w.spawn(artillery, x, -16, [], medal ? 'medal' : undefined);

/**
 * n interceptors up from behind, one after another, turning at row `turn`. They come up the side
 * away from the player, so they never appear underneath the ship.
 */
export const scramble = (n = 3, turn = 70): Run => (w) => {
  const x = w.target(W / 2, H).x < W / 2 ? W - 36 : 36;
  for (let k = 0; k < n; k++) w.after(k * 14, () => w.spawn(interceptor, x + (x < W / 2 ? k : -k) * 14, H + 14, [0, turn + k * 12]));
};

export const heavy = (x: number, drop?: ItemKind): Run => (w) => void w.spawn(bomber, x, -36, [], drop);

/** A ring of n drones that flies in around (cx, top), circles, then breaks off one by one. */
export const swarm = (cx: number, n = 8, radius = 30): Run => (w) => {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    w.spawn(drone, cx + Math.cos(a) * radius, -40 + Math.sin(a) * radius, [cx, -40, a, radius, 170 + k * 10]);
  }
};

/** A destroyer coming down column x, sailing up at `speed` (so slower than the ground) and drifting by vx. */
export const ship = (x: number, speed = 0.25, vx = 0): Run => (w) => void w.spawn(destroyer, x, -34, [speed, vx]);

/** Fighters that come down column x one after another and loop the loop at row `row`. */
export const loops = (x: number, n = 4, row = 120): Run => (w) => {
  const s = flight();
  for (let k = 0; k < n; k++) w.after(k * 14, () => wing(w, s, k, x, -12, [3, row, 999]));
};

/** Pairs of fighters crossing on diagonals from both top corners. */
export const cross = (pairs = 3): Run => (w) => {
  for (let k = 0; k < pairs; k++)
    w.after(k * 22, () => {
      w.spawn(fighter, -12, -12, [4, 0, 10]);
      w.spawn(fighter, W + 12, -12, [4, 0, 30]);
    });
};

/** A helicopter dropping in at column x to row `row`, then strafing toward the far side. */
export const chopper = (x: number, row = 80, drop?: ItemKind): Run => (w) => void w.spawn(heli, x, -18, [row, x < W / 2 ? 1 : -1], drop);

/** Pop-up turrets at these columns, each a little out of step with the last. */
export const hatch = (...xs: number[]): Run => (w) => xs.forEach((x, k) => void w.spawn(popup, x, -18, [k * 37]));

/** Speedboats on the water nearest these columns; none where there is no water. */
export const boats = (...xs: number[]): Run => (w) => {
  const wet = (x: number) => x > 14 && x < W - 14 && w.terrain.levelAt(x, -16, w.dist) === 0;
  xs.forEach((x, k) => {
    for (let d = 0; d < W; d += 8) {
      const at = wet(x - d) ? x - d : wet(x + d) ? x + d : null;
      if (at !== null) return void w.spawn(speedboat, at, -16, [k % 2 ? -1 : 1]);
    }
  });
};

/** A rocket truck coming down column x. */
export const truck = (x: number, drop?: ItemKind): Run => (w) => void w.spawn(rocketTruck, x, -18, [0, 0.2], drop);

/** Shield tanks rolling down these columns. */
export const plated = (...xs: number[]): Run => (w) => xs.forEach((x, k) => w.after(k * 24, () => w.spawn(shieldTank, x, -18, [0, 0.15])));

/** Sand skimmers down the left edge (-1), the right (1), or both. */
export const skim = (...sides: number[]): Run => (w) => sides.forEach((s, k) => w.after(k * 20, () => w.spawn(skimmer, s < 0 ? 18 : W - 18, -14, [s, k * 14])));

/** A cold gun at column x. */
export const coldGun = (x: number, medal = true): Run => (w) => void w.spawn(cryo, x, -16, [], medal ? 'medal' : undefined);

/** A repair drone, a little after whatever it is to look after. */
export const medic = (x = W / 2, delay = 60): Run => (w) => w.after(delay, () => w.spawn(repair, x, -14));

/** Flame tanks rolling down from these columns. */
export const flamers = (...xs: number[]): Run => (w) => xs.forEach((x, k) => w.after(k * 40, () => w.spawn(flameTank, x, -18)));

export const both = (...fns: Run[]): Run => (w) => fns.forEach((f) => f(w));
