import { describe, expect, it } from 'vitest';
import {
  checkHitboxes,
  computeZeroingPitch,
  predictDropMeters,
  segmentSphereHit,
  stepProjectile,
  type BulletState
} from '../src/physics/Ballistics';

describe('Ballistics Physics', () => {
  it('computes positive zeroing pitch that scales with distance', () => {
    const p100 = computeZeroingPitch(100, 790, 9.81);
    const p500 = computeZeroingPitch(500, 790, 9.81);
    expect(p100).toBeGreaterThan(0);
    expect(p500).toBeGreaterThan(p100);
  });

  it('predicts near-zero vertical offset exactly at the zeroed distance', () => {
    const dropAt200 = predictDropMeters(200, 790, 200, 9.81);
    expect(Math.abs(dropAt200)).toBeLessThan(0.05);

    const dropAt500 = predictDropMeters(500, 790, 200, 9.81);
    expect(dropAt500).toBeLessThan(-1.0);
  });

  it('applies gravity drop and wind drift during projectile stepping', () => {
    const bullet: BulletState = {
      id: 1,
      ownerId: 'player',
      position: { x: 0, y: 10, z: 0 },
      velocity: { x: 0, y: 0, z: -790 },
      muzzleOrigin: { x: 0, y: 10, z: 0 },
      age: 0,
      maxLifetime: 5,
      headDamage: 100,
      torsoDamage: 92,
      limbDamage: 56,
      isPlayerOwned: true,
      alive: true
    };
    const { prev, next } = stepProjectile(bullet, 0.25, { x: 3, y: 0, z: 0 }, 9.81, 0);
    expect(prev.y).toBe(10);
    expect(next.y).toBeLessThan(10);
    expect(next.x).toBeGreaterThan(0);
    expect(next.z).toBeLessThan(-100);
  });

  it('detects swept segment-sphere intersections and prioritizes headshots', () => {
    expect(
      segmentSphereHit({ x: 0, y: 1, z: 5 }, { x: 0, y: 1, z: -5 }, { x: 0, y: 1, z: 0 }, 0.3)
    ).toBeCloseTo(0.47, 2);

    expect(
      segmentSphereHit({ x: 2, y: 1, z: 5 }, { x: 2, y: 1, z: -5 }, { x: 0, y: 1, z: 0 }, 0.3)
    ).toBeNull();

    const res = checkHitboxes(
      { x: 0, y: 1.56, z: 5 },
      { x: 0, y: 1.56, z: -5 },
      [
        { part: 'head', center: { x: 0, y: 1.56, z: 0 }, radius: 0.24 },
        { part: 'torso', center: { x: 0, y: 1.12, z: 0 }, radius: 0.34 }
      ]
    );
    expect(res?.part).toBe('head');
  });
});
