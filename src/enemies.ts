// Enemy types: hit points, score, sprite and how each one moves and shoots.
import type { World } from './world';
import { aimed, aimAt, fan, ring, needles, shoot, flame, canFire } from './bullets';
import type { Aura } from './aura';
import { sfx } from './audio';
import { W, H } from './draw';

export type WeaponKind = 'vulcan' | 'laser' | 'plasma';
export type ItemKind = WeaponKind | 'missile' | 'bomb' | 'medal';
export const WEAPONS: WeaponKind[] = ['vulcan', 'laser', 'plasma'];
/** What a hit came from; a bomb or a blast has none, and gets through everything. */
export type HitBy = WeaponKind | 'missile';

export interface Enemy {
  def: EnemyDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  /** Frames alive. */
  t: number;
  /** Frames left of the white hit flash. */
  flash: number;
  dead: boolean;
  /** Turret aim, 0 = straight down. */
  aim: number;
  /** Behaviour parameters, per type. */
  p: number[];
  drop?: ItemKind;
  /** Hit radius, when not the type's own. */
  r?: number;
  /** Shots bounce off (boss armour). */
  armored?: boolean;
  /** Out of reach entirely (under the lava): shots and missiles pass it by. */
  hidden?: boolean;
  /** Has been on screen, so leaving it means it's gone. */
  seen: boolean;
  /** The other end of a laser fence; for a segment, the head it follows. */
  link?: Enemy;
  /** Health when it came in, for a health bar. */
  maxHp?: number;
  /** A head's recent path, as x, y, underground (1/0) triples, newest first: its segments follow it. */
  trail?: number[];
  /** A coloured shield round it. */
  aura?: Aura;
  /** Health left in each of its guns (see EnemyDef.guns). */
  guns?: number[];
  /** Frames left under a shield drone's cover: only a bomb hurts it. */
  cover?: number;
  /** The flight it came in with, and whether it leads it. */
  squad?: Squad;
  lead?: boolean;
}

/** A flight of fighters. Shoot down its leader and the rest scatter without firing. */
export interface Squad {
  broken: boolean;
}

export interface EnemyDef {
  name: string;
  sprite: string;
  hp: number;
  score: number;
  /** Hit radius. */
  r: number;
  /** On the ground: scrolls with the terrain, can't ram the player, leaves a wreck. */
  ground: boolean;
  /** Big ones get a big explosion. */
  big?: boolean;
  /** On water: goes down without leaving a wreck. */
  sinks?: boolean;
  update(e: Enemy, w: World): void;
  /** Called when shot down, after the blast and the drop. */
  onDeath?(e: Enemy, w: World): void;
  /** A mid-boss: its name for the caution card. It gets a health bar and stays until it leaves. */
  mid?: string;
  /** A shield: true if a player shot at (x, y) is stopped before it reaches the hull. */
  blocks?(e: Enemy, x: number, y: number): boolean;
  /** What it blocks bounces back: called with where it was struck. Plasma and missiles get past. */
  mirror?(e: Enemy, w: World, x: number, y: number): void;
  /** Enemy bullets that reach it break on it. */
  shelters?: boolean;
  /** Only this weapon can hurt it. */
  only?: WeaponKind;
  /** This weapon bites deeper into it, the others less. */
  weak?: WeaponKind;
  /** As tough on every loop as on the first, and fires nothing back when shot down. */
  steady?: boolean;
  /** Guns that can be shot off one by one: where they sit, from its centre. */
  guns?: [number, number][];
  /** Takes hits in its own way instead of losing health. */
  onHit?(e: Enemy, w: World, by: HitBy): void;
}

/** Extra shots in a volley: from stage 4 on, and on every later loop. */
const loopShots = (w: World) => (w.loop > 1 || w.stageIdx >= 3 ? 1 : 0);

/**
 * Small fighter. p[0] picks the flight path:
 * 0 dive straight down, curving toward the player; 1 sweep across from the side (p[1] = row);
 * 2 swoop: dive to p[1], turn and climb away; 3 loop the loop at row p[1]; 4 cross diagonally.
 * p[2] delays its one aimed shot.
 */
const fighter: EnemyDef = {
  name: 'fighter',
  sprite: 'enemies/fighter',
  hp: 2,
  score: 100,
  r: 9,
  ground: false,
  update(e, w) {
    const [path, row] = e.p;
    if (e.squad?.broken) {
      // Its leader is down: it breaks away to the nearer side and holds its fire.
      e.vx += (e.x < W / 2 ? -1 : 1) * 0.1;
      e.vy += (1.2 - e.vy) * 0.04;
      return;
    }
    if (path === 0) {
      if (e.t === 0) e.vy = 2.4;
      if (e.y > 70 && e.y < 200) e.vx += Math.sign(w.target(e.x, e.y).x - e.x) * 0.05;
      e.vx = Math.max(-1.6, Math.min(1.6, e.vx));
    } else if (path === 1) {
      if (e.t === 0) e.vx = e.x < W / 2 ? 2.2 : -2.2;
      e.vy = Math.cos(e.t / 14) * 0.9 + (row - e.y) * 0.02;
    } else if (path === 2) {
      if (e.t === 0) e.vy = 3.2;
      if (e.y > row || e.vy < 3) e.vy -= 0.1;
      e.vy = Math.max(-3.2, e.vy);
      e.vx += Math.sign(W / 2 - e.x) * 0.03 * (e.vy < 0 ? 1 : 0);
    } else if (path === 3) {
      // Loop the loop: down to the row, once round a circle turning away from the near edge, then
      // on down. p[3] is how far it has turned, p[4] which way.
      const side = (e.p[4] ??= e.x < W / 2 ? 1 : -1);
      const before = e.p[3] ?? 0;
      if ((e.y >= row || before > 0) && before < Math.PI * 2) {
        e.p[3] = Math.min(Math.PI * 2, before + 0.075);
        // Its shot comes at the top of the loop, upside down.
        if (before < Math.PI && e.p[3] >= Math.PI) aimed(w, e.x, e.y, 1 + loopShots(w) * 2, 0.25, 2.2);
      }
      const a = (e.p[3] ?? 0) * side;
      e.vx = Math.sin(a) * 2.4;
      e.vy = Math.cos(a) * 2.4;
    } else {
      // Crossing: straight across on a diagonal from a top corner.
      if (e.t === 0) {
        e.vx = e.x < W / 2 ? 1.7 : -1.7;
        e.vy = 1.7;
      }
    }
    if (e.t === 36 + (e.p[2] ?? 0)) aimed(w, e.x, e.y, 1 + loopShots(w) * 2, 0.25, 2.2);
  },
  onDeath(e) {
    if (e.lead && e.squad) e.squad.broken = true;
  },
};

/**
 * Heavy gunship: flies in to row p[0], hovers firing spreads, then lumbers off the bottom. Its two
 * guns can be shot off: with one gone it fires less, with both gone it turns tail.
 */
const gunship: EnemyDef = {
  name: 'gunship',
  sprite: 'enemies/gunship',
  hp: 45,
  score: 2000,
  r: 20,
  ground: false,
  big: true,
  guns: [[-12, 10], [12, 10]],
  update(e, w) {
    const row = e.p[0] ?? 70;
    const live = e.guns!.filter((hp) => hp > 0).length;
    if (!live && e.t < 400) e.t = 400;
    if (e.t < 400) e.vy = Math.max(0, (row - e.y) * 0.04);
    else e.vy = Math.min(0.9, e.vy + 0.01);
    e.vx = Math.sin(e.t / 60) * 0.5;
    if (live < 2 && e.t % 8 === 0) e.guns!.forEach((hp, i) => hp <= 0 && w.particles.push({ x: e.x + (i ? 12 : -12), y: e.y + 8, vx: 0, vy: -0.8, life: 18, color: '#585858' }));
    if (e.y < 10 || e.t > 520 || !live) return;
    // An aimed spread with gaps wide enough to slip through, then one gun at a time lobs a pair
    // of big slow bullets.
    if (e.t % 100 === 30) aimed(w, e.x, e.y + 14, (live > 1 ? 3 : 1) + loopShots(w) * 2, 0.3, 1.8);
    if (e.t % 100 === 80) {
      const side = (e.t / 100) % 2 < 1 ? -1 : 1;
      if (e.guns![side < 0 ? 0 : 1] > 0) fan(w, e.x + side * 12, e.y + 10, 0, 2, 0.5, 1.4, true);
    }
  },
};

/** Power-up carrier: drifts down slowly and drops its cargo when shot down. */
const carrier: EnemyDef = {
  name: 'carrier',
  steady: true,
  sprite: 'enemies/carrier',
  hp: 12,
  score: 500,
  r: 12,
  ground: false,
  update(e) {
    e.vy = e.t < 60 ? 1.2 : 0.55;
    e.vx = Math.sin(e.t / 40) * 0.6;
  },
};

/** Tank: rolls along the ground in direction (p[0], p[1]) and aims its turret at the player. */
const tank: EnemyDef = {
  name: 'tank',
  sprite: 'enemies/tank',
  hp: 5,
  score: 300,
  r: 9,
  ground: true,
  update(e, w) {
    e.vx = e.p[0] ?? 0;
    e.vy = w.scroll + (e.p[1] ?? 0);
    turn(e, aimAt(w, e.x, e.y), 0.05);
    const period = w.loop > 1 ? 70 : 100;
    if (e.t % period === period - 1 && e.y > 16) fan(w, e.x, e.y, e.aim, 1 + loopShots(w), 0.2, 1.8);
  },
};

/** Bunker: a fixed gun emplacement. Aimed bursts, and on later loops rings. */
const bunker: EnemyDef = {
  name: 'bunker',
  sprite: 'enemies/bunker',
  hp: 18,
  score: 1000,
  r: 13,
  ground: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll;
    turn(e, aimAt(w, e.x, e.y), 0.04);
    if (e.y < 20) return;
    const k = e.t % 120;
    // On the first stage they go easy: two slower shots, not three.
    const easy = w.loop === 1 && w.stageIdx === 0;
    if (k === 60 || k === 70 || (k === 80 && !easy)) fan(w, e.x, e.y, e.aim, 1, 0, easy ? 1.9 : 2.4);
    if (w.loop > 1 && k === 110) ring(w, e.x, e.y, 10, 1.4, e.t / 50);
  },
};

/**
 * Interceptor: comes up from behind the player at column p[0], overshoots to row p[1],
 * turns, fires and dives back down.
 */
const interceptor: EnemyDef = {
  name: 'interceptor',
  sprite: 'enemies/interceptor',
  hp: 3,
  score: 300,
  r: 9,
  ground: false,
  update(e, w) {
    const row = e.p[1] ?? 70;
    if (e.t === 0) e.vy = -3.6;
    if (e.y < row || e.vy > -3.6) e.vy = Math.min(2.4, e.vy + 0.12);
    // Once turned it leans toward the player.
    if (e.vy > 0) e.vx += Math.sign(w.target(e.x, e.y).x - e.x) * 0.03;
    if (e.vy > 0 && !e.p[2]) {
      // It leaves needles behind as it turns: they hang a moment, then dart at you.
      e.p[2] = 1;
      needles(w, e.x, e.y, aimAt(w, e.x, e.y), 1 + loopShots(w) * 2, 0.4, 1.2, 24, 3.0);
    }
  },
};

/** Bomber: big and slow, straight down the screen, rings of slow bullets and aimed pairs. */
const bomber: EnemyDef = {
  name: 'bomber',
  sprite: 'enemies/bomber',
  hp: 90,
  score: 4000,
  r: 26,
  ground: false,
  big: true,
  update(e, w) {
    e.vy = e.t < 50 ? 1.1 : 0.42;
    e.vx = 0;
    if (e.y < 16) return;
    if (e.t % 120 === 60) ring(w, e.x, e.y + 8, 8 + loopShots(w) * 4, 1.1, e.t / 37, true);
    if (e.t % 120 === 0) aimed(w, e.x, e.y + 20, 2, 0.3, 1.9);
  },
};

/** Artillery: a long gun on a turntable. Slow to turn, fires bursts of three heavy shells. */
const artillery: EnemyDef = {
  name: 'artillery',
  sprite: 'enemies/artillery',
  hp: 24,
  score: 1200,
  r: 13,
  ground: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll;
    turn(e, aimAt(w, e.x, e.y), 0.03);
    if (e.y < 24) return;
    const k = e.t % 160;
    if (k === 80 || k === 92 || k === 104) fan(w, e.x + Math.sin(e.aim) * 13, e.y + Math.cos(e.aim) * 13, e.aim, 1, 0, 1.7, true);
  },
};

/** Where a destroyer's two gun turrets sit, from its centre. */
export const DESTROYER_GUNS = [-14, 14];

/**
 * Destroyer: sails the open water (p[0] its own speed up the screen, p[1] sideways) and fires
 * from its two turrets in turn.
 */
const destroyer: EnemyDef = {
  name: 'destroyer',
  sprite: 'enemies/destroyer',
  hp: 40,
  score: 2500,
  r: 16,
  ground: true,
  big: true,
  sinks: true,
  update(e, w) {
    e.vx = e.p[1] ?? 0;
    e.vy = w.scroll - (e.p[0] ?? 0.25);
    turn(e, aimAt(w, e.x, e.y), 0.04);
    if (e.y < 10) return;
    const k = e.t % 70;
    if (k === 0 || k === 35) {
      const gy = e.y + DESTROYER_GUNS[k ? 1 : 0];
      fan(w, e.x + Math.sin(e.aim) * 8, gy + Math.cos(e.aim) * 8, aimAt(w, e.x, gy), 1 + loopShots(w), 0.2, 2.0);
    }
  },
};

/**
 * Drone: flies in as one of a ring around (p[0], p[1]) at angle p[2] and radius p[3], circles,
 * and at frame p[4] breaks off and darts at where the player is.
 */
const drone: EnemyDef = {
  name: 'drone',
  sprite: 'enemies/drone',
  hp: 1,
  score: 150,
  r: 6,
  ground: false,
  update(e, w) {
    const [cx, cy0, a0, radius, leave] = e.p;
    if (e.t < leave) {
      const cy = cy0 + Math.min(e.t, 70) * 1.6;
      const a = a0 + e.t * 0.05;
      e.vx = cx + Math.cos(a) * radius - e.x;
      e.vy = cy + Math.sin(a) * radius - e.y;
    } else if (e.t === leave) {
      const p = w.target(e.x, e.y);
      const d = Math.hypot(p.x - e.x, p.y - e.y) || 1;
      e.vx = ((p.x - e.x) / d) * 3;
      e.vy = ((p.y - e.y) / d) * 3;
    }
  },
};

/**
 * Helicopter: drops in to row p[0], then strafes across the screen in direction p[1],
 * firing single aimed shots as it goes. Stay right under it for long and it jinks aside; p[2] counts
 * the frames it has been in your sights, p[3] those left of the jink (its sign the way), p[4] those
 * until it may do it again.
 */
const heli: EnemyDef = {
  name: 'heli',
  sprite: 'enemies/heli',
  hp: 10,
  score: 600,
  r: 12,
  ground: false,
  update(e, w) {
    const row = e.p[0] ?? 80;
    const dir = e.p[1] ?? 1;
    if (e.t < 60) {
      e.vy = Math.max(0.2, (row - e.y) * 0.05);
      e.vx = 0;
    } else {
      e.vy = Math.sin(e.t / 20) * 0.3;
      e.vx = Math.min(1.3, (e.t - 60) * 0.03) * dir;
      if (e.t % 26 === 0) aimed(w, e.x, e.y + 10, 1 + loopShots(w), 0.2, 2.4);
    }
    const p = w.target(e.x, e.y);
    const sighted = e.t > 40 && p.alive && p.y > e.y && Math.abs(p.x - e.x) < 12;
    e.p[2] = sighted ? (e.p[2] ?? 0) + 1 : 0;
    e.p[4] = Math.max(0, (e.p[4] ?? 0) - 1);
    if (e.p[2] > 14 && !e.p[4]) {
      // Away from the ship, but not off the screen.
      const away = e.x < 50 ? 1 : e.x > W - 50 ? -1 : e.x < p.x ? -1 : 1;
      e.p[3] = away * 16;
      e.p[4] = 110;
    }
    if (e.p[3]) {
      e.vx = Math.sign(e.p[3]) * 2.6;
      e.p[3] -= Math.sign(e.p[3]);
    }
  },
};

/** Frames a pop-up turret's cycle lasts, and when within it the hatch is open. */
export const POPUP_CYCLE = 160;
export const popupOpen = (e: Enemy) => {
  const k = (e.t + (e.p[0] ?? 0)) % POPUP_CYCLE;
  return k >= 70 && k < 140;
};

/** Pop-up turret: an armoured hatch in a rooftop. Opens, fires a ring and an aimed burst, closes. */
const popup: EnemyDef = {
  name: 'popup',
  sprite: 'enemies/popup_closed',
  hp: 14,
  score: 800,
  r: 10,
  ground: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll;
    e.armored = !popupOpen(e);
    if (e.y < 20) return;
    const k = (e.t + (e.p[0] ?? 0)) % POPUP_CYCLE;
    if (k === 90) ring(w, e.x, e.y, 8 + loopShots(w) * 4, 1.4, e.t / 30);
    if (k === 115) aimed(w, e.x, e.y, 3, 0.2, 2.2);
  },
};

/** An armoured train runs down the rails at x: the engine, then gun cars, all at speed p[0]. */
const trainEngine: EnemyDef = {
  name: 'trainEngine',
  sprite: 'enemies/train_engine',
  hp: 30,
  score: 1500,
  r: 12,
  ground: true,
  big: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll + (e.p[0] ?? 0.4);
  },
};

const trainCar: EnemyDef = {
  name: 'trainCar',
  sprite: 'enemies/train_car',
  hp: 18,
  score: 800,
  r: 12,
  ground: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll + (e.p[0] ?? 0.4);
    turn(e, aimAt(w, e.x, e.y), 0.05);
    if (e.y > 16 && (e.t + (e.p[1] ?? 0) * 30) % 90 === 0) fan(w, e.x + Math.sin(e.aim) * 9, e.y + Math.cos(e.aim) * 9, e.aim, 1 + loopShots(w), 0.2, 2.0);
  },
};

/** Where a lava boat's gun sits, below its centre. */
export const LAVABOAT_GUN = -2;

/**
 * The middle of the lava channel at screen row y nearest to x, looking up to `span` px either way;
 * null if there's no lava there.
 */
function channel(w: World, x: number, y: number, span = 24) {
  const lava = (px: number) => px > 0 && px < W && w.terrain.levelAt(px, y, w.dist) === 0;
  let at: number | null = null;
  for (let d = 0; d <= span && at === null; d += 3) at = lava(x - d) ? x - d : lava(x + d) ? x + d : null;
  if (at === null) return null;
  let lo = at, hi = at;
  while (lo - 3 > at - span && lava(lo - 3)) lo -= 3;
  while (hi + 3 < at + span && lava(hi + 3)) hi += 3;
  return (lo + hi) / 2;
}

/** Lava boat: sails a lava river like a destroyer, one gun amidships. */
const lavaboat: EnemyDef = {
  name: 'lavaboat',
  sprite: 'enemies/lavaboat',
  hp: 22,
  score: 1200,
  r: 12,
  ground: true,
  sinks: true,
  update(e, w) {
    // Up the river against the flow, keeping to the middle of the channel just ahead; with no lava
    // ahead it lies still.
    // Where two rivers run together it keeps to its own, and it never steers sideways onto rock.
    const mid = channel(w, e.x, e.y - 14);
    e.vx = mid === null ? 0 : Math.max(-0.8, Math.min(0.8, (mid - e.x) * 0.08));
    if (e.vx && w.terrain.levelAt(e.x + Math.sign(e.vx) * 8, e.y, w.dist) !== 0) e.vx = 0;
    e.vy = w.scroll - (mid === null ? 0 : (e.p[0] ?? 0.2));
    turn(e, aimAt(w, e.x, e.y), 0.05);
    if (e.y > 12 && e.t % 60 === 30) fan(w, e.x + Math.sin(e.aim) * 9, e.y + LAVABOAT_GUN + Math.cos(e.aim) * 9, e.aim, 2 + loopShots(w), 0.18, 2.0);
  },
};

/** Frames a magma turret's cycle lasts; within it, when it is up out of the lava. */
export const MAGMA_CYCLE = 200;
/** How far a magma turret has risen, 0 (under the lava) to 1 (up). */
export function magmaRise(e: Enemy) {
  const k = (e.t + (e.p[0] ?? 0)) % MAGMA_CYCLE;
  if (k < 60) return 0;
  if (k < 80) return (k - 60) / 20;
  if (k < 160) return 1;
  if (k < 180) return 1 - (k - 160) / 20;
  return 0;
}

/** Magma turret: rises out of the lava, fires a spread and a ring, sinks again. Safe under the lava. */
const magmaTurret: EnemyDef = {
  name: 'magmaTurret',
  sprite: 'enemies/magma_turret',
  hp: 12,
  score: 900,
  r: 10,
  ground: true,
  sinks: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll;
    e.armored = magmaRise(e) < 1;
    e.hidden = magmaRise(e) === 0;
    turn(e, aimAt(w, e.x, e.y), 0.08);
    if (e.y < 16) return;
    const k = (e.t + (e.p[0] ?? 0)) % MAGMA_CYCLE;
    if (k === 95) fan(w, e.x, e.y, e.aim, 5, 0.2, 1.9);
    if (k === 130) ring(w, e.x, e.y, 10 + loopShots(w) * 4, 1.3, e.t / 25);
  },
};

/** Frames a silo's cycle lasts; within it, when its doors are open. */
export const SILO_CYCLE = 240;
export const siloOpen = (e: Enemy) => {
  const k = (e.t + (e.p[0] ?? 0)) % SILO_CYCLE;
  return k >= 120 && k < 200;
};

/** Missile silo: opens its doors and launches a homing rocket. Only hurt while open. */
const silo: EnemyDef = {
  name: 'silo',
  sprite: 'enemies/silo_closed',
  hp: 20,
  score: 1500,
  r: 13,
  ground: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll;
    e.armored = !siloOpen(e);
    const k = (e.t + (e.p[0] ?? 0)) % SILO_CYCLE;
    if (k === 150 && e.y > 10 && e.y < 220 && w.anyAlive) {
      const r = w.spawn(rocket, e.x, e.y, []);
      r.aim = aimAt(w, e.x, e.y);
      r.seen = true;
    }
  },
};

/** Homing rocket: launched by silos and bosses. Slow, turns toward the player, can be shot down. */
const rocket: EnemyDef = {
  name: 'rocket',
  sprite: 'enemies/rocket',
  hp: 1,
  score: 200,
  r: 5,
  ground: false,
  update(e, w) {
    if (e.t < 210 && w.anyAlive) turn(e, aimAt(w, e.x, e.y), e.t < 20 ? 0 : 0.028);
    const speed = Math.min(1.9, 0.4 + e.t * 0.03) * w.bulletSpeed;
    e.vx = Math.sin(e.aim) * speed;
    e.vy = Math.cos(e.aim) * speed;
  },
};

/** A piece of a boss: positioned by the boss, never moves by itself. */
const part: EnemyDef = {
  name: 'part',
  sprite: '',
  hp: 1,
  score: 5000,
  r: 12,
  ground: false,
  big: true,
  update() {},
};

/** A piece of a boss on the ground: the player can fly over it. */
const groundPart: EnemyDef = { ...part, ground: true };

/** Turns the turret toward `want` by at most `rate` radians. */
function turn(e: Enemy, want: number, rate: number) {
  let d = want - e.aim;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  e.aim += Math.max(-rate, Math.min(rate, d));
}

// ---------- stage 6: orbit ----------

/** Asteroid: drifts at (p[0], p[1]) and tumbles. Shot down, it splits into two of the next size. */
function asteroid(size: 'big' | 'mid' | 'small', hp: number, r: number, score: number, into?: () => EnemyDef): EnemyDef {
  return {
    name: 'asteroid',
    sprite: `enemies/asteroid_${size}`,
    hp,
    score,
    r,
    ground: false,
    big: size === 'big',
    update(e) {
      e.vx = e.p[0] ?? 0;
      e.vy = e.p[1] ?? 0.8;
    },
    onDeath(e, w) {
      if (!into) return;
      for (const side of [-1, 1]) {
        const k = w.spawn(into(), e.x + side * r * 0.5, e.y, [(e.p[0] ?? 0) + side * (0.5 + w.rng() * 0.4), (e.p[1] ?? 0.8) + w.rng() * 0.4]);
        k.seen = true;
      }
    },
  };
}
const asteroidSmall = asteroid('small', 2, 6, 100);
const asteroidMid = asteroid('mid', 8, 11, 300, () => asteroidSmall);
const asteroidBig = asteroid('big', 26, 18, 600, () => asteroidMid);

/** How close the player may come to a laser fence before it burns. */
export const FENCE_R = 3;

/**
 * Satellite: one end of a laser fence. A pair turns slowly round its middle while it drifts down;
 * p = [centre x, centre y, radius, angle, turn speed]. The fence burns while both ends are alive.
 */
const satellite: EnemyDef = {
  name: 'satellite',
  sprite: 'enemies/satellite',
  hp: 16,
  score: 800,
  r: 11,
  ground: false,
  update(e, w) {
    const [cx, , radius, a0, spin] = e.p;
    e.p[1] += 0.55;
    const a = a0 + e.t * spin;
    e.vx = cx + Math.cos(a) * radius - e.x;
    e.vy = e.p[1] + Math.sin(a) * radius - e.y;
    if (e.y > 10 && e.t % 150 === 75) aimed(w, e.x, e.y, 1 + loopShots(w), 0.2, 2.0);
    // The pair's first satellite checks the fence against the ships.
    const o = e.link;
    if (!o || o.dead || a0 > Math.PI / 2) return;
    const dx = o.x - e.x, dy = o.y - e.y, len2 = dx * dx + dy * dy || 1;
    for (const p of w.players) {
      const k = Math.max(0, Math.min(1, ((p.x - e.x) * dx + (p.y - e.y) * dy) / len2));
      if (Math.hypot(e.x + dx * k - p.x, e.y + dy * k - p.y) < FENCE_R) w.hurt(p);
    }
  },
};

/** Mine: drifts down, then creeps toward the ship. Close by, or shot, it bursts into a ring. */
const mine: EnemyDef = {
  name: 'mine',
  sprite: 'enemies/mine',
  hp: 4,
  score: 300,
  r: 7,
  ground: false,
  update(e, w) {
    const p = w.target(e.x, e.y);
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    if (e.t < 40 || !p.alive) {
      e.vx = 0;
      e.vy = 0.9;
    } else {
      e.vx += ((dx / d) * 0.55 - e.vx) * 0.05;
      e.vy += ((dy / d) * 0.55 - e.vy) * 0.05;
    }
    if (d < 30 && p.alive) {
      e.dead = true;
      w.blast(e.x, e.y, false, false);
      ring(w, e.x, e.y, 8, 1.2, e.t / 10);
    }
  },
  onDeath(e, w) {
    ring(w, e.x, e.y, 6, 1.1, e.t / 10);
  },
};

/** Stealth fighter: cloaked (and out of reach) on the way in, shows itself to fire, then cloaks and leaves. */
export const STEALTH_SHOW: [number, number] = [50, 120];
const stealth: EnemyDef = {
  name: 'stealth',
  sprite: 'enemies/stealth',
  hp: 6,
  score: 700,
  r: 9,
  ground: false,
  update(e, w) {
    const row = e.p[0] ?? 90;
    e.hidden = e.t < STEALTH_SHOW[0] || e.t > STEALTH_SHOW[1];
    if (e.t <= STEALTH_SHOW[1]) {
      e.vy = Math.max(0, (row - e.y) * 0.06);
      e.vx = Math.sin(e.t / 20) * 0.4;
    } else {
      e.vy = Math.min(2.4, e.vy + 0.05);
      e.vx = e.p[1] ?? 0.8;
    }
    if (e.t === 70 || e.t === 100) aimed(w, e.x, e.y + 6, 3 + loopShots(w) * 2, 0.18, 2.4);
  },
};

/** How far a gravity drone's pull reaches, and how hard it pulls. */
export const GRAVITY_R = 110;
const GRAVITY_PULL = 0.5;

/** Gravity drone: hovers at row p[0], drags the ship toward it, and sends out slow rings. */
const gravity: EnemyDef = {
  name: 'gravity',
  sprite: 'enemies/gravity',
  hp: 30,
  score: 2000,
  r: 13,
  ground: false,
  update(e, w) {
    const row = e.p[0] ?? 80;
    if (e.t < 420) {
      e.vy = (row - e.y) * 0.04;
      e.vx = Math.sin(e.t / 50) * 0.5;
    } else e.vy = Math.min(1.2, e.vy + 0.02);
    for (const p of w.players) {
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (p.alive && d < GRAVITY_R && d > 24 && e.y > 0) {
        const f = GRAVITY_PULL * (1 - d / GRAVITY_R);
        p.x += (dx / d) * f;
        p.y += (dy / d) * f;
      }
    }
    if (e.y > 10 && e.t % 140 === 60) ring(w, e.x, e.y, 10 + loopShots(w) * 4, 1.0, e.t / 20);
  },
};

/** Raider: the space fighter. Flies the fighter's paths (see `fighter`). */
const raider: EnemyDef = { ...fighter, name: 'raider', sprite: 'enemies/raider', hp: 3 };

/** Frames a hangar's cycle lasts; within it, when its doors are open. */
export const HANGAR_CYCLE = 220;
export const hangarOpen = (e: Enemy) => {
  const k = (e.t + (e.p[0] ?? 0)) % HANGAR_CYCLE;
  return k >= 80 && k < 170;
};

/** Hangar: a launch hatch in the station hull. Armoured shut; opens to launch a raider, and can be hurt then. */
const hangar: EnemyDef = {
  name: 'hangar',
  sprite: 'enemies/hangar_closed',
  hp: 20,
  score: 1500,
  r: 12,
  ground: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll;
    e.armored = !hangarOpen(e);
    if (e.y < 10 || e.y > H - 60) return;
    const k = (e.t + (e.p[0] ?? 0)) % HANGAR_CYCLE;
    if (k === 100 && w.anyAlive) {
      const r = w.spawn(raider, e.x, e.y, [2, 180 + (w.rng() - 0.5) * 60, 10]);
      r.seen = true;
    }
    if (k === 140) aimed(w, e.x, e.y, 3, 0.25, 2.0);
  },
};

// ---------- specialists: each stage has two of its own ----------

/** Frames a sea mine floats before it bursts; for the last of them it blinks. */
export const SEAMINE_FUSE = 130;
export const SEAMINE_BLINK = 45;

/** Sea mine: dropped by a speedboat. Shot in time it is harmless; left alone it bursts into a ring. */
const seaMine: EnemyDef = {
  name: 'seaMine',
  sprite: 'enemies/mine',
  hp: 2,
  score: 200,
  r: 7,
  ground: true,
  sinks: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll;
    if (e.t < SEAMINE_FUSE) return;
    e.dead = true;
    w.blast(e.x, e.y, false, true);
    ring(w, e.x, e.y, 8 + loopShots(w) * 2, 1.2, e.x);
  },
};

/** Speedboat: tacks from side to side down the water, dropping mines astern. p[0] is the way it heads first. */
const speedboat: EnemyDef = {
  name: 'speedboat',
  sprite: 'enemies/speedboat',
  hp: 7,
  score: 500,
  r: 9,
  ground: true,
  sinks: true,
  update(e, w) {
    const wet = (dx: number) => e.x + dx > 8 && e.x + dx < W - 8 && w.terrain.levelAt(e.x + dx, e.y + 8, w.dist) === 0;
    let dir = e.p[0] || 1;
    // About every second, or at the shore, it goes about.
    if (e.t % 64 === 63 || !wet(dir * 14)) dir = wet(-dir * 14) ? -dir : 0;
    if (dir) e.p[0] = dir;
    e.vx += (dir * 1.5 - e.vx) * 0.12;
    e.vy = w.scroll + 0.35;
    if (e.y > 10 && e.y < H - 90 && e.t % 75 === 50) w.spawn(seaMine, e.x, e.y - 12).seen = true;
    if (e.y > 16 && e.t % 100 === 90) aimed(w, e.x, e.y, 1 + loopShots(w), 0.2, 1.9);
  },
};

/** Frames a rocket truck takes from one salvo to the next. */
const TRUCK_CYCLE = 190;

/** Rocket truck: rolls along at (p[0], p[1]) and stops to fire salvos that come down on markers round the ship. */
const rocketTruck: EnemyDef = {
  name: 'rocketTruck',
  sprite: 'enemies/rocket_truck',
  hp: 14,
  score: 900,
  r: 12,
  ground: true,
  update(e, w) {
    const k = e.t % TRUCK_CYCLE;
    const still = k > 60 && k < 130;
    e.vx = still ? 0 : (e.p[0] ?? 0);
    e.vy = w.scroll + (still ? 0 : (e.p[1] ?? 0.2));
    if (e.y < 14 || e.y > H - 80 || !w.anyAlive || (k !== 80 && k !== 94 && k !== 108)) return;
    // The first where the ship is, the next two either side of where it has got to.
    const p = w.target(e.x, e.y);
    const off = k === 80 ? 0 : k === 94 ? -30 : 30;
    w.mark(Math.max(14, Math.min(W - 14, p.x + off)), Math.max(40, Math.min(H - 16, p.y + (w.rng() - 0.5) * 24)));
    for (let i = 0; i < 6; i++) w.particles.push({ x: e.x + (w.rng() - 0.5) * 8, y: e.y - 6, vx: (w.rng() - 0.5) * 0.8, vy: -3 + w.rng() * 2, life: 16, color: i % 2 ? '#f8d838' : '#d8d8d8' });
    sfx.mortar();
  },
};

/** The shield tank's plate: how far ahead of its middle it starts and ends, and half its width. */
const PLATE: [number, number, number] = [7, 18, 12];

/**
 * Shield tank: a plate across its front stops everything. It turns to keep the plate toward you, but
 * slowly: draw it to one side, then slip across and hit it in the flank.
 */
const shieldTank: EnemyDef = {
  name: 'shieldTank',
  sprite: 'enemies/shield_tank',
  hp: 12,
  score: 1200,
  r: 10,
  ground: true,
  blocks(e, x, y) {
    const dx = x - e.x, dy = y - e.y, sin = Math.sin(e.aim), cos = Math.cos(e.aim);
    const ahead = dx * sin + dy * cos;
    return ahead > PLATE[0] && ahead < PLATE[1] && Math.abs(dx * cos - dy * sin) < PLATE[2];
  },
  update(e, w) {
    e.vx = e.p[0] ?? 0;
    e.vy = w.scroll + (e.p[1] ?? 0.15);
    const p = w.target(e.x, e.y);
    // It overdoes it: a ship off to one side draws the plate well round.
    turn(e, Math.max(-1.1, Math.min(1.1, Math.atan2((p.x - e.x) * 2.5, Math.max(20, p.y - e.y)))), 0.007);
    if (e.y > 20 && e.t % 130 === 80 && Math.hypot(p.x - e.x, p.y - e.y) > 80) for (const side of [-1, 1]) fan(w, e.x + Math.cos(e.aim) * 9 * side + Math.sin(e.aim) * 14, e.y - Math.sin(e.aim) * 9 * side + Math.cos(e.aim) * 14, e.aim, 1 + loopShots(w), 0.2, 1.7);
  },
};

/** Sand skimmer: races along the edge of the screen just ahead of the ship and fires in from the side. p[0]: -1 left, 1 right. */
const skimmer: EnemyDef = {
  name: 'skimmer',
  sprite: 'enemies/skimmer',
  hp: 5,
  score: 600,
  r: 9,
  ground: false,
  update(e, w) {
    const side = e.p[0] || 1;
    if (e.t > 260) {
      // Had enough: off ahead.
      e.vy = Math.max(-3.4, e.vy - 0.12);
      e.vx = -side * 0.3;
      return;
    }
    const p = w.target(e.x, e.y);
    const row = Math.max(60, Math.min(H - 90, p.y - 52)) + (e.p[1] ?? 0);
    e.vy = Math.max(-1.7, Math.min(2.6, (row - e.y) * 0.06));
    e.vx = ((side < 0 ? 18 : W - 18) + Math.sin(e.t / 12) * 4 - e.x) * 0.1;
    if (e.t % 3 === 0) w.particles.push({ x: e.x + (w.rng() - 0.5) * 8, y: e.y - 10, vx: 0, vy: -0.6, life: 16, color: '#d8b880' });
    if (e.t > 60 && e.t % 58 === 0) aimed(w, e.x, e.y, 2 + loopShots(w), 0.22, 1.9);
  },
};

/** A cold gun's cycle: the beam's line shows from AIM, stands still from LOCK, and it burns from FIRE to STOP. */
export const CRYO_CYCLE = 250;
export const CRYO_AIM = 60;
const CRYO_LOCK = 105;
export const CRYO_FIRE = 125;
export const CRYO_STOP = 195;
const CRYO_HALF = 7;

/** Cold gun: its beam does no harm but chills the ship, which then flies slower, just as the shots come. */
const cryo: EnemyDef = {
  name: 'cryo',
  sprite: 'enemies/cryo',
  hp: 20,
  score: 1300,
  r: 13,
  ground: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll;
    const k = e.t % CRYO_CYCLE;
    if (k < CRYO_LOCK) turn(e, aimAt(w, e.x, e.y), 0.05);
    if (e.y < 16) return;
    if (k === CRYO_FIRE) sfx.shieldUp();
    if (k >= CRYO_FIRE && k < CRYO_STOP) {
      turn(e, aimAt(w, e.x, e.y), 0.005);
      const sin = Math.sin(e.aim), cos = Math.cos(e.aim);
      for (const p of w.players) {
        const dx = p.x - e.x, dy = p.y - e.y;
        if (dx * sin + dy * cos > 0 && Math.abs(dx * cos - dy * sin) < CRYO_HALF) w.chill(p);
      }
    }
    if (k === CRYO_FIRE + 40 || k === CRYO_STOP + 10) aimed(w, e.x, e.y, 3 + loopShots(w), 0.3, 1.6);
  },
};

/** What a repair drone looks after: the bigger enemies. And how much it mends a frame. */
const MENDED = ['gunship', 'bomber', 'tank', 'bunker', 'artillery', 'destroyer', 'heli', 'cryo', 'shieldTank', 'rocketTruck', 'sniper', 'transport', 'flameTank'];
const MEND = 0.14;

/** Repair drone: hangs over the most battered enemy near it (its link) and mends it. Harmless, but shoot it first. */
const repair: EnemyDef = {
  name: 'repair',
  sprite: 'enemies/repair',
  hp: 7,
  score: 800,
  r: 8,
  ground: false,
  update(e, w) {
    const hurt = (o: Enemy) => 1 - o.hp / (o.maxHp || 1);
    if (!e.link || e.link.dead || e.t % 40 === 0) {
      let best: Enemy | undefined, rank = -1;
      for (const o of w.enemies) {
        if (o.dead || !MENDED.includes(o.def.name) || o.y < 0 || o.y > H * 0.6) continue;
        const r = hurt(o) * 2 + (o === e.link ? 0.3 : 0) + (o.def.big ? 0.2 : 0);
        if (r > rank) (rank = r), (best = o);
      }
      e.link = best;
    }
    const o = e.link;
    if (e.t > 700 || (!o && e.t > 90)) {
      e.link = undefined;
      e.vy = Math.max(-2, e.vy - 0.05);
      e.vx *= 0.95;
      return;
    }
    // Beside its patient, on the side away from the edge, where it can be reached.
    const tx = o ? o.x + (o.x < W / 2 ? 1 : -1) * (o.def.r + 14) : W / 2, ty = o ? o.y - 4 : 50;
    e.vx += (Math.max(-1.6, Math.min(1.6, (tx - e.x) * 0.06)) - e.vx) * 0.15;
    e.vy += (Math.max(-1.6, Math.min(1.8, (ty - e.y) * 0.06)) - e.vy) * 0.15;
    if (o && mending(e)) o.hp = Math.min(o.maxHp!, o.hp + MEND * w.toughness);
  },
};

/** A repair drone is close enough to its patient to mend it, and there is something to mend. */
export const mending = (e: Enemy) => !!e.link && !e.link.dead && e.link.hp < e.link.maxHp! && Math.hypot(e.link.x - e.x, e.link.y - e.y) < e.link.def.r + 34;

/** A sniper's cycle: its line shows from AIM, stands still from LOCK, and the shot comes at FIRE. */
export const SNIPER_CYCLE = 180;
export const SNIPER_AIM = 50;
export const SNIPER_LOCK = 95;
export const SNIPER_FIRE = 118;

/** Sniper: a rooftop nest. A red line follows the ship, stops, and a very fast shot comes down it. p[0] sets it out of step. */
const sniper: EnemyDef = {
  name: 'sniper',
  sprite: 'enemies/sniper',
  hp: 10,
  score: 1000,
  r: 10,
  ground: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll;
    const k = (e.t + (e.p[0] ?? 0)) % SNIPER_CYCLE;
    if (k < SNIPER_LOCK) turn(e, aimAt(w, e.x, e.y), 0.06);
    if (k !== SNIPER_FIRE || !canFire(w, e.x, e.y)) return;
    for (let i = 0; i <= loopShots(w) && i < w.loop; i++) shoot(w, e.x + Math.sin(e.aim) * (12 - i * 10), e.y + Math.cos(e.aim) * (12 - i * 10), e.aim, 4.6);
    sfx.needle();
  },
};

/** Frames until a transport starts setting down its tanks, between one and the next, and how many it has. */
const TRANSPORT_WAIT = 170;
const TRANSPORT_GAP = 55;
const TRANSPORT_LOAD = 3;

/** Transport helicopter: hovers at row p[0] and sets down tanks. Shot down early, they never arrive. */
const transport: EnemyDef = {
  name: 'transport',
  sprite: 'enemies/transport',
  hp: 42,
  score: 2500,
  r: 19,
  ground: false,
  big: true,
  update(e, w) {
    const k = e.t - TRANSPORT_WAIT;
    if (k > TRANSPORT_GAP * TRANSPORT_LOAD) {
      // Empty: off home.
      e.vy = Math.max(-1.6, e.vy - 0.03);
      e.vx *= 0.96;
      return;
    }
    e.vy = ((e.p[0] ?? 70) - e.y) * 0.03;
    e.vx = Math.sin(e.t / 45) * 0.25;
    if (k >= 0 && k % TRANSPORT_GAP === 0 && k / TRANSPORT_GAP < TRANSPORT_LOAD) {
      w.spawn(tank, e.x, e.y + 8, [0, 0.3 + (k / TRANSPORT_GAP) * 0.05]).seen = true;
      for (let i = 0; i < 8; i++) w.particles.push({ x: e.x, y: e.y + 10, vx: (w.rng() - 0.5) * 3, vy: (w.rng() - 0.5) * 2, life: 18, color: '#989898' });
    }
  },
};

/** Frames a lava hopper sits between leaps, and frames a leap takes. */
const HOP_REST = 55;
const HOP_AIR = 58;
/** How high a lava hopper is, 0 (in the lava) to 1 (top of its leap). */
export const hopHeight = (e: Enemy) => (e.p[0] < HOP_REST ? 0 : Math.sin(((e.p[0] - HOP_REST) / HOP_AIR) * Math.PI));

/** Lava hopper: sits in the lava, then leaps over to another stretch of it, shedding fire. p[0] counts through rest and leap, p[1], p[2] its speed in the air. */
const lavaHopper: EnemyDef = {
  name: 'lavaHopper',
  sprite: 'enemies/lava_hopper',
  hp: 10,
  score: 900,
  r: 10,
  ground: true,
  sinks: true,
  update(e, w) {
    e.vx = 0;
    e.vy = w.scroll;
    e.p[0] = (e.p[0] ?? 0) + 1;
    if (e.y < 12) return void (e.p[0] = Math.min(e.p[0], HOP_REST - 20));
    if (e.p[0] === HOP_REST) {
      // Where to: of the lava it can reach, the spot nearest the ship's column that isn't where it is.
      const ship = w.target(e.x, e.y);
      let to: [number, number] | null = null, best = Infinity;
      for (const dy of [0, 30, 60])
        for (let x = 12; x < W - 8; x += 8) {
          // The ground scrolls on by while it is in the air.
          if (Math.abs(x - e.x) < 30 || Math.abs(x - e.x) > 150 || w.terrain.levelAt(x, e.y + dy, w.dist) !== 0) continue;
          const rank = Math.abs(x - ship.x) + dy * 0.3;
          if (rank < best) (best = rank), (to = [x, e.y + dy]);
        }
      if (!to) return void (e.p[0] = 0);
      e.p[1] = (to[0] - e.x) / HOP_AIR;
      e.p[2] = (to[1] - e.y) / HOP_AIR;
      w.debris(e.x, e.y, 8, '#f85800');
    }
    if (e.p[0] < HOP_REST) return;
    e.vx = e.p[1];
    e.vy += e.p[2];
    if (e.p[0] % 12 === 0 && canFire(w, e.x, e.y)) {
      shoot(w, e.x, e.y, (w.rng() - 0.5) * 0.5, 1.2);
      w.bullets[w.bullets.length - 1].life = 90;
    }
    if (e.p[0] >= HOP_REST + HOP_AIR) {
      e.p[0] = 0;
      w.debris(e.x, e.y, 8, '#f85800');
      if (loopShots(w)) ring(w, e.x, e.y, 6, 1.1, e.t / 9);
    }
  },
};

/** Flame tank: rolls down on you and sprays wide bursts of fire that don't reach far. It turns slowly. */
const flameTank: EnemyDef = {
  name: 'flameTank',
  sprite: 'enemies/flame_tank',
  hp: 17,
  score: 1400,
  r: 12,
  ground: true,
  update(e, w) {
    const p = w.target(e.x, e.y), k = e.t % 150;
    // Not from right underneath: there would be no getting out of it. p[0] holds that for the burst.
    if (k === 45) e.p[0] = Math.hypot(p.x - e.x, p.y - e.y) > 70 && e.y < H * 0.6 ? 1 : 0;
    const firing = !!e.p[0] && k >= 70 && k < 102;
    e.vx = firing ? 0 : Math.max(-0.35, Math.min(0.35, (p.x - e.x) * 0.02));
    e.vy = w.scroll + (firing ? 0 : 0.3);
    turn(e, aimAt(w, e.x, e.y), firing ? 0.008 : 0.03);
    const x = e.x + Math.sin(e.aim) * 14, y = e.y + Math.cos(e.aim) * 14;
    // A pilot flame shows before it lets go.
    if (e.p[0] && k > 45 && k < 70 && k % 3 === 0) w.particles.push({ x, y, vx: Math.sin(e.aim) * 0.6, vy: Math.cos(e.aim) * 0.6, life: 10, color: '#f8d838' });
    if (firing && k % 6 === 0) {
      const from = w.bullets.length;
      for (const off of [-0.22, 0.22]) flame(w, x, y, e.aim + off);
      for (const b of w.bullets.slice(from)) b.life! -= 6;
    }
  },
};

/** How far a shield drone's cover reaches, and what it won't cover. */
export const COVER_R = 58;
const UNCOVERED = ['part', 'groundPart', 'shieldDrone', 'mirror', 'mine', 'asteroid', 'rocket', 'carrier', 'repair'];

/** Shield drone: whatever is near it can't be hurt while it lives. Itself it can. It keeps close to its link. */
const shieldDrone: EnemyDef = {
  name: 'shieldDrone',
  sprite: 'enemies/shield_drone',
  hp: 12,
  score: 1200,
  r: 9,
  ground: false,
  update(e, w) {
    const near = w.enemies.filter((o) => !o.dead && o.def.sprite && !o.def.mid && !UNCOVERED.includes(o.def.name));
    for (const o of near) if (Math.hypot(o.x - e.x, o.y - e.y) < COVER_R) o.cover = 2;
    if (!e.link || e.link.dead || e.link.y > H * 0.55) e.link = near.filter((o) => o.y > -20 && o.y < H * 0.5).sort((a, b) => b.hp - a.hp)[0];
    if (e.t > 620) {
      e.vy = Math.max(-2, e.vy - 0.04);
      return;
    }
    const o = e.link;
    const tx = o ? o.x + (o.x < W / 2 ? 1 : -1) * 32 : W / 2 + Math.sin(e.t / 50) * 60, ty = o ? Math.max(30, o.y) : 70;
    e.vx += (Math.max(-1.5, Math.min(1.5, (tx - e.x) * 0.05)) - e.vx) * 0.1;
    e.vy += (Math.max(-1.5, Math.min(1.5, (ty - e.y) * 0.05)) - e.vy) * 0.1;
  },
};

/**
 * Mirror probe: a curved mirror turns slowly round it and throws back what strikes it. Lightning and
 * missiles get past; everything else has to wait until its back is turned. p[1]: frames until it can
 * throw the next one back.
 */
const mirror: EnemyDef = {
  name: 'mirror',
  sprite: 'enemies/mirror',
  hp: 18,
  score: 1500,
  r: 10,
  ground: false,
  blocks(e, x, y) {
    const dx = x - e.x, dy = y - e.y, sin = Math.sin(e.aim), cos = Math.cos(e.aim);
    const ahead = dx * sin + dy * cos;
    return ahead > 5 && ahead < 18 && Math.abs(dx * cos - dy * sin) < 14;
  },
  mirror(e, w, x, y) {
    if ((e.p[1] ?? 0) > 0 || !canFire(w, x, y)) return;
    e.p[1] = 14;
    shoot(w, x, y + 2, e.aim + (w.rng() - 0.5) * 0.7, 1.9);
    sfx.deflect();
  },
  update(e, w) {
    if (e.t === 0) e.aim = e.p[2] ?? 0;
    e.aim += 0.014;
    e.p[1] = Math.max(0, (e.p[1] ?? 0) - 1);
    if (e.t < 520) {
      e.vy = ((e.p[0] ?? 80) - e.y) * 0.03;
      e.vx = Math.sin(e.t / 70) * 0.5;
    } else e.vy = Math.min(1.4, e.vy + 0.02);
    if (e.y > 10 && e.t % 130 === 90) aimed(w, e.x, e.y, 2 + loopShots(w), 0.3, 1.9);
  },
};

export const ENEMIES = {
  sniper, transport, lavaHopper, flameTank, shieldDrone, mirror,
  speedboat, seaMine, rocketTruck, shieldTank, skimmer, cryo, repair,
  fighter, gunship, carrier, tank, bunker, interceptor, bomber, artillery, destroyer, drone, heli, popup, trainEngine, trainCar, lavaboat, magmaTurret, silo, rocket, part, groundPart,
  asteroidBig, asteroidMid, asteroidSmall, satellite, mine, stealth, gravity, raider, hangar,
};
export type EnemyName = keyof typeof ENEMIES;

export function makeEnemy(def: EnemyDef, x: number, y: number, p: number[] = []): Enemy {
  return { def, x, y, vx: 0, vy: 0, hp: def.hp, t: 0, flash: 0, dead: false, aim: 0, p, seen: false };
}

/** Off screen for good: it has been seen and has left, or it never arrived. */
export function gone(e: Enemy) {
  const m = 40;
  const out = e.x < -m || e.x > W + m || e.y < -m - 40 || e.y > H + m;
  return (e.seen && out) || (e.t > 60 * 30 && !e.def.mid);
}
