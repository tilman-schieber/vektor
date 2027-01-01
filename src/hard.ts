// What makes every loop after the first a hard one, besides the faster bullets: tougher enemies,
// shots fired back by whatever you bring down, and enemies from the later stages mixed in from the
// first stage on. (The bosses' share is in boss.ts: see Boss.fury.)
import type { World } from './world';
import type { Enemy } from './enemies';
import { ENEMIES } from './enemies';
import { Wave, dive, scramble, heavy, swarm, skim, coldGun, flamers, plated, medic, gun, both } from './stage';
import { mirrors, cloak, fence, guard, mines, raid, well } from './stage6';
import { aimAt, canFire, shoot } from './bullets';
import { sfx } from './audio';

/** How much more health enemies and bosses have on loop n: twice as much on the second, then thrice. */
export const loopToughness = (loop: number) => 1 + LOOP_TOUGHER * (loop - 1);
const LOOP_TOUGHER = 1;

// ---------- revenge shots ----------

/** Nothing fires back from closer than this: flying right up to an enemy is the answer to it. */
const REVENGE_NEAR = 56;
/** With this many bullets in the air, no more come. */
const REVENGE_CAP = 70;
const REVENGE_SPEED = 1.5;

/** An enemy shot down fires back at the nearest ship: one shot, and a fan from the bigger ones. */
export function revenge(e: Enemy, w: World) {
  if (w.loop < 2 || w.state !== 'play' || e.def.steady || w.bullets.length >= REVENGE_CAP || !canFire(w, e.x, e.y)) return;
  const p = w.target(e.x, e.y);
  if (Math.hypot(p.x - e.x, p.y - e.y) < REVENGE_NEAR) return;
  const size = e.def.mid ? 9 : e.def.big ? 5 : e.def.hp >= 10 ? 3 : 1;
  const n = size + (w.loop - 2) * (size > 1 ? 2 : 1), ang = aimAt(w, e.x, e.y);
  for (let k = 0; k < n; k++) {
    shoot(w, e.x, e.y, ang + (k - (n - 1) / 2) * 0.24, REVENGE_SPEED);
    w.bullets[w.bullets.length - 1].revenge = true;
  }
  sfx.enemyShot();
}

// ---------- enemies from later stages ----------

type Run = (w: World) => void;

/** Runs `f` at a column of dry, solid ground near the top edge; without any, `air` instead. */
const onLand = (f: (x: number) => Run, air: Run): Run => (w) => {
  const dry = [40, 70, 100, 140, 170, 200].filter((x) => [-10, 0, 10].every((dx) => w.terrain.levelAt(x + dx, -16, w.dist) > 0));
  (dry.length ? f(dry[Math.floor(w.rng() * dry.length)]) : air)(w);
};

/** Either way round, by chance. */
const either = (a: Run, b: Run): Run => (w) => (w.rng() < 0.5 ? a : b)(w);

/** What may turn up early, and the stage (from 0) it really belongs to. */
const GUESTS: { home: number; run: Run }[] = [
  { home: 1, run: scramble(4, 60) },
  { home: 1, run: skim(-1, 1) },
  { home: 1, run: both(heavy(120), medic()) },
  { home: 1, run: onLand((x) => plated(x), scramble(3)) },
  { home: 2, run: swarm(120, 8) },
  { home: 2, run: onLand((x) => coldGun(x, false), swarm(120, 8)) },
  { home: 3, run: onLand((x) => (w) => void w.spawn(ENEMIES.sniper, x, -16, [0]), scramble(3)) },
  { home: 4, run: onLand((x) => flamers(x), skim(-1, 1)) },
  { home: 5, run: both(cloak(60, 80), cloak(180, 110)) },
  { home: 5, run: mines(50, 190) },
  { home: 5, run: either(well(70), well(170)) },
  { home: 5, run: either(mirrors(70), mirrors(170)) },
  { home: 5, run: both(gun(120, 70), guard()) },
  { home: 5, run: fence(120, 70, 0.3, 0.01) },
  { home: 5, run: either(raid(50, 5), raid(190, 5)) },
  { home: 5, run: both(dive(60, 4), raid(180, 4)) },
];

/** Scroll distance before the first guests, between one lot and the next (less every loop), and kept free before the boss. */
const GUEST_FROM = 230;
const GUEST_GAP = 320;
const GUEST_UNTIL = 200;
/** And kept free once a mid-boss has come in. */
const GUEST_MID = 420;

/** The stage's own waves, and on later loops guests from the stages after it, in an order that changes every time. */
export function wavesFor(w: World): Wave[] {
  const { waves, length, mid } = w.stage;
  if (w.loop < 2) return waves;
  // The last stage has nothing after it, so it gets more of its own.
  const pool = GUESTS.filter((g) => g.home > w.stageIdx || g.home === 5);
  const gap = Math.max(160, GUEST_GAP - 40 * (w.loop - 2));
  const extra: Wave[] = [];
  let bag: typeof pool = [];
  for (let at = GUEST_FROM; at < length - GUEST_UNTIL; at += gap) {
    if (at > mid - 60 && at < mid + GUEST_MID) continue;
    if (!bag.length) bag = [...pool];
    extra.push({ at, run: bag.splice(Math.floor(w.rng() * bag.length), 1)[0].run });
  }
  return [...waves, ...extra].sort((a, b) => a.at - b.at);
}
