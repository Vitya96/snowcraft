// === SNOWBALL ENTITY ===
// Differentiated LMB vs RMB physics:
// - LMB (Quick Flat Throw): 15 HP, short-to-medium range, lower speed, flat arc, no knockback
// - RMB (Charged High-Arc Lob): up to 45 HP, long range, high parabolic arc over cover, strong knockback + snow-burst

import { Team } from '../types';
import { Unit } from './Unit';

export class Snowball {
  public t: number = 0;
  public cx: number;
  public cy: number;
  public cz: number = 0;
  public groundY: number;
  public dead: boolean = false;
  public duration: number;
  public maxH: number;
  public readonly ex: number;
  public readonly ey: number;
  public readonly radius: number;
  public readonly damage: number;
  public readonly obstacleDamage: number;
  public readonly knockback: number;
  public readonly isHighArc: boolean;
  public readonly splashRadius: number;
  public windOffset: number = 0;

  constructor(
    public readonly id: number,
    public readonly sx: number,
    public readonly sy: number,
    targetX: number,
    targetY: number,
    public readonly ownerId: number,
    public readonly ownerTeam: Team,
    public readonly power: number = 0.5,
    public readonly isMega: boolean = false,
    isHighArc: boolean = false
  ) {
    this.cx = sx;
    this.groundY = sy;
    this.cy = sy;
    this.isHighArc = isHighArc;
    this.radius = isMega ? 13.5 : isHighArc ? 10 : 7;

    // Clamp range according to throw type
    const rawDx = targetX - sx;
    const rawDy = targetY - sy;
    const rawDist = Math.hypot(rawDx, rawDy) || 1;
    const maxRange = isHighArc || isMega
      ? 420 + Math.min(1, power) * 620   // Long distance (420..1040px) for RMB charged high-arc
      : 410;                              // Short-to-medium distance for LMB flat quick-throw

    const clampedDist = Math.min(rawDist, maxRange);
    this.ex = sx + (rawDx / rawDist) * clampedDist;
    this.ey = sy + (rawDy / rawDist) * clampedDist;

    if (isMega) {
      this.damage = 55;
      this.obstacleDamage = 3;
      this.knockback = 310;
      this.splashRadius = 52;
    } else if (isHighArc) {
      // RMB Charged Lob: scales smoothly up to 45 HP at full 1.0s charge, with knockback & splash
      const p = Math.max(0.25, Math.min(1.0, power));
      this.damage = Math.round(25 + p * 20); // 30..45 HP (45 HP at full charge)
      this.obstacleDamage = p >= 0.65 ? 2 : 1;
      this.knockback = Math.round(150 + p * 150); // Strong knockback impulse
      this.splashRadius = Math.round(28 + p * 24);
    } else {
      // LMB Instant Quick-Throw: 15 HP, no knockback, flat trajectory
      this.damage = 15;
      this.obstacleDamage = 1;
      this.knockback = 0;
      this.splashRadius = 0;
    }

    const dist = Math.hypot(this.ex - sx, this.ey - sy);
    if (isHighArc || isMega) {
      // High parabolic arc that clears small obstacles & snowbanks
      const speedPxPerSec = 520 + Math.min(1, power) * 260;
      this.duration = Math.max(0.55, dist / speedPxPerSec);
      this.maxH = Math.min(220, Math.max(95, dist / 2.25) * (0.78 + Math.min(1, power) * 0.35));
    } else {
      // LMB lower projectile velocity, flat trajectory
      const speedPxPerSec = 430;
      this.duration = Math.max(0.28, dist / speedPxPerSec);
      this.maxH = Math.min(34, dist / 9.0);
    }
  }

  public update(dt: number, windSpeed: number = 0): void {
    if (this.dead) return;

    this.t += dt / this.duration;
    if (this.t >= 1) {
      this.t = 1;
      this.dead = true;
    }

    const t = this.t;
    if (windSpeed !== 0) {
      this.windOffset += windSpeed * dt * Math.sin(t * Math.PI);
    }

    this.cx = this.sx + (this.ex - this.sx) * t + this.windOffset;
    this.groundY = this.sy + (this.ey - this.sy) * t;
    this.cz = this.maxH * 4 * t * (1 - t);
    this.cy = this.groundY - this.cz;
  }

  public getKnockbackVector(): { vx: number; vy: number } {
    if (this.knockback <= 0) return { vx: 0, vy: 0 };
    const dx = this.ex - this.sx;
    const dy = this.ey - this.sy;
    const len = Math.hypot(dx, dy) || 1;
    return {
      vx: (dx / len) * this.knockback,
      vy: (dy / len) * this.knockback
    };
  }

  public checkUnitHit(u: Unit): boolean {
    if (this.dead || u.team === this.ownerTeam || u.hp <= 0 || u.flightZ > 36) return false;

    const dx = this.cx - u.x;
    const dy = this.groundY - u.y;
    const dist = Math.hypot(dx, dy);

    return dist < u.radius + this.radius + 3 && this.cz < 44;
  }
}
