// Coloured energy shields: a bubble round a boss, a mid-boss or a gunship that only one weapon gets
// through. Red gives way to the vulcan, blue to the laser, violet to the plasma; a bomb breaks any.
import type { WeaponKind } from './enemies';

export interface Aura {
  weapon: WeaponKind;
  hp: number;
  max: number;
  /** Half its width and height. */
  rx: number;
  ry: number;
  /** Frames it has been up, and frames left of the flash when hit. */
  t: number;
  flash: number;
}

export const makeAura = (weapon: WeaponKind, hp: number, rx: number, ry: number): Aura => ({ weapon, hp, max: hp, rx, ry, t: 0, flash: 0 });

/** How hard each weapon bites into its own shield: plasma strikes it only once a zap, so harder. */
export const AURA_BITE: Record<WeaponKind, number> = { vulcan: 1, laser: 1, plasma: 2.2 };

/** True if (x, y) is inside the shield round (cx, cy). */
export const inAura = (a: Aura, cx: number, cy: number, x: number, y: number) => ((x - cx) / a.rx) ** 2 + ((y - cy) / a.ry) ** 2 < 1;

/** Where a bolt from (x, y) meets the shield round (cx, cy). */
export function auraEdge(a: Aura, cx: number, cy: number, x: number, y: number): [number, number] {
  const k = Math.hypot((x - cx) / a.rx, (y - cy) / a.ry);
  return k <= 1 ? [x, y] : [cx + (x - cx) / k, cy + (y - cy) / k];
}
