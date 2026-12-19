import type { HitboxSphere, Vec3 } from '../types/game';

export interface BulletState {
  id: number;
  ownerId: string;
  position: Vec3;
  velocity: Vec3;
  muzzleOrigin: Vec3;
  age: number;
  maxLifetime: number;
  headDamage: number;
  torsoDamage: number;
  limbDamage: number;
  isPlayerOwned: boolean;
  alive: boolean;
}

/**
 * Exact elevation pitch angle (radians) required so a ballistic projectile
 * fired with `muzzleVelocity` under `gravity` lands on target at `zeroDistance` meters.
 */
export function computeZeroingPitch(
  zeroDistanceMeters: number,
  muzzleVelocity: number,
  gravity = 9.81
): number {
  const d = Math.max(10, zeroDistanceMeters);
  const v = Math.max(100, muzzleVelocity);
  const sin2Theta = Math.min(0.999, (d * gravity) / (v * v));
  return 0.5 * Math.asin(sin2Theta);
}

/**
 * Predicts vertical bullet offset (in meters, negative = drop below crosshair)
 * at a given horizontal distance when scoped with `zeroDistanceMeters`.
 */
export function predictDropMeters(
  distanceMeters: number,
  muzzleVelocity: number,
  zeroDistanceMeters: number,
  gravity = 9.81
): number {
  const d = Math.max(0, distanceMeters);
  const pitch = computeZeroingPitch(zeroDistanceMeters, muzzleVelocity, gravity);
  const vx = muzzleVelocity * Math.cos(pitch);
  const vy = muzzleVelocity * Math.sin(pitch);
  const t = d / vx;
  return vy * t - 0.5 * gravity * t * t;
}

/**
 * Predicts horizontal wind drift (in meters) at a given distance.
 */
export function predictWindDriftMeters(
  distanceMeters: number,
  muzzleVelocity: number,
  crosswindSpeedMs: number,
  airDrag = 0.00018
): number {
  const t = distanceMeters / Math.max(100, muzzleVelocity);
  // Subtle realistic wind coupling scaled so crosswinds matter noticeably past 250m
  const dragScale = 1 + airDrag * distanceMeters;
  return 0.055 * crosswindSpeedMs * t * t * dragScale * 10;
}

/**
 * Steps a projectile forward by `dt` seconds with gravity, mild aerodynamic drag, and wind.
 * Returns previous and new position segment for swept collision testing.
 */
export function stepProjectile(
  bullet: BulletState,
  dt: number,
  windVec: Vec3,
  gravity = 9.81,
  airDrag = 0.00018
): { prev: Vec3; next: Vec3 } {
  const prev: Vec3 = {
    x: bullet.position.x,
    y: bullet.position.y,
    z: bullet.position.z
  };

  // Relative air velocity for drag & wind drift
  const relVx = bullet.velocity.x - windVec.x * 2.4;
  const relVy = bullet.velocity.y;
  const relVz = bullet.velocity.z - windVec.z * 2.4;
  const relSpeed = Math.sqrt(relVx * relVx + relVy * relVy + relVz * relVz);

  const ax = -airDrag * relSpeed * relVx + windVec.x * 0.55;
  const ay = -gravity - airDrag * relSpeed * relVy;
  const az = -airDrag * relSpeed * relVz + windVec.z * 0.55;

  bullet.velocity.x += ax * dt;
  bullet.velocity.y += ay * dt;
  bullet.velocity.z += az * dt;

  bullet.position.x += bullet.velocity.x * dt;
  bullet.position.y += bullet.velocity.y * dt;
  bullet.position.z += bullet.velocity.z * dt;
  bullet.age += dt;

  if (bullet.age >= bullet.maxLifetime) {
    bullet.alive = false;
  }

  return {
    prev,
    next: {
      x: bullet.position.x,
      y: bullet.position.y,
      z: bullet.position.z
    }
  };
}

/**
 * Swept line-segment vs sphere intersection test.
 * Returns earliest normalized hit parameter t in [0, 1], or null if missed.
 */
export function segmentSphereHit(
  a: Vec3,
  b: Vec3,
  center: Vec3,
  radius: number
): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const fx = a.x - center.x;
  const fy = a.y - center.y;
  const fz = a.z - center.z;

  const aa = dx * dx + dy * dy + dz * dz;
  if (aa < 1e-9) {
    return fx * fx + fy * fy + fz * fz <= radius * radius ? 0 : null;
  }

  const bb = 2 * (fx * dx + fy * dy + fz * dz);
  const cc = fx * fx + fy * fy + fz * fz - radius * radius;
  const disc = bb * bb - 4 * aa * cc;
  if (disc < 0) return null;

  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-bb - sqrtDisc) / (2 * aa);
  if (t1 >= 0 && t1 <= 1) return t1;
  const t2 = (-bb + sqrtDisc) / (2 * aa);
  if (t2 >= 0 && t2 <= 1) return t2;
  return null;
}

/**
 * Tests a bullet segment against an array of hitbox spheres, prioritizing headshots
 * and returning the closest valid impact.
 */
export function checkHitboxes(
  prev: Vec3,
  next: Vec3,
  hitboxes: HitboxSphere[]
): { part: 'head' | 'torso' | 'limb'; t: number; point: Vec3 } | null {
  let best: { part: 'head' | 'torso' | 'limb'; t: number } | null = null;
  for (const hb of hitboxes) {
    const t = segmentSphereHit(prev, next, hb.center, hb.radius);
    if (t === null) continue;
    if (
      !best ||
      t < best.t - 0.002 ||
      (Math.abs(t - best.t) <= 0.002 && hb.part === 'head')
    ) {
      best = { part: hb.part, t };
    }
  }
  if (!best) return null;
  return {
    part: best.part,
    t: best.t,
    point: {
      x: prev.x + (next.x - prev.x) * best.t,
      y: prev.y + (next.y - prev.y) * best.t,
      z: prev.z + (next.z - prev.z) * best.t
    }
  };
}

export function distance3D(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
