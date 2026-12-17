// === SNOWBALL ENTITY ===
// Supports:
// - LMB Single Quick-Throw: 15 HP, flat short-range toss, no knockback
// - LMB Triple-Click Shotgun Spray: 3 small slush balls (12 HP each) in a wider spread arc
// - RMB Parabolic Mortar Throw: up to 45 HP, high arc over obstacles, knockback + 1.5s frost-screen blinder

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
  public readonly isSlush: boolean;
  public readonly isGatlingMini: boolean;
  public readonly appliesFrostBlind: boolean;
  public readonly splashRadius: number;
  public readonly impactSplashRadius: number = 18; // 18px near-miss splash radius
  public windOffset: number = 0;

  // Velocity Balance Constant: 13.5 px/frame @ 60fps = 810 px/sec (~4.2x unit speed!)
  public static readonly BASE_SPEED_PX_PER_SEC: number = 810;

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
    isHighArc: boolean = false,
    isSlush: boolean = false,
    isGatlingMini: boolean = false
  ) {
    this.cx = sx;
    this.groundY = sy;
    this.cy = sy;
    this.isHighArc = isHighArc;
    this.isSlush = isSlush;
    this.isGatlingMini = isGatlingMini;
    this.appliesFrostBlind = isHighArc || isMega;
    this.radius = isMega ? 13.5 : isHighArc ? 10 : isGatlingMini ? 5.2 : isSlush ? 5.8 : 7;

    // Clamp range according to throw type
    const rawDx = targetX - sx;
    const rawDy = targetY - sy;
    const rawDist = Math.hypot(rawDx, rawDy) || 1;
    const maxRange = isHighArc || isMega
      ? 260 + Math.min(1, power) * 840   // Parabolic Mortar target moves outward dynamically with charge!
      : isGatlingMini
        ? 760                             // Stationary Snow-Gatling rapid stream range
        : isSlush
          ? 380                           // Close-combat slush shotgun spread
          : 540;                          // Crisp flat quick-throw

    const clampedDist = Math.min(rawDist, maxRange);
    this.ex = sx + (rawDx / rawDist) * clampedDist;
    this.ey = sy + (rawDy / rawDist) * clampedDist;

    if (isMega) {
      this.damage = 55;
      this.obstacleDamage = 3;
      this.knockback = 310;
      this.splashRadius = 56;
    } else if (isHighArc) {
      // RMB Parabolic Mortar: 45 HP at charged release, knockback, splash & 1.5s frost-screen blinder
      const p = Math.max(0.25, Math.min(1.0, power));
      this.damage = Math.round(25 + p * 20); // 30..45 HP
      this.obstacleDamage = p >= 0.6 ? 2 : 1;
      this.knockback = Math.round(160 + p * 150);
      this.splashRadius = Math.round(34 + p * 26);
    } else if (isGatlingMini) {
      // Upgraded Defensive Snow-Gatling mini-snowball (15/sec, 16 HP, knockback + 18px cluster splash!)
      this.damage = 16;
      this.obstacleDamage = 1;
      this.knockback = 125;
      this.splashRadius = 18;
    } else if (isSlush) {
      // Triple-click LMB Shotgun Slush Ball
      this.damage = 12;
      this.obstacleDamage = 1;
      this.knockback = 0;
      this.splashRadius = 0;
    } else {
      // LMB Single Quick-Throw: 15 HP, no knockback, flat trajectory
      this.damage = 15;
      this.obstacleDamage = 1;
      this.knockback = 0;
      this.splashRadius = 0;
    }

    const dist = Math.hypot(this.ex - sx, this.ey - sy);
    if (isHighArc || isMega) {
      const speedPxPerSec = Snowball.BASE_SPEED_PX_PER_SEC + Math.min(1, power) * 180;
      this.duration = Math.max(0.32, dist / speedPxPerSec);
      this.maxH = Math.min(210, Math.max(85, dist / 2.4) * (0.76 + Math.min(1, power) * 0.32));
    } else {
      const speedPxPerSec = isGatlingMini ? 1040 : Snowball.BASE_SPEED_PX_PER_SEC; // High-velocity 1040 px/s gatling!
      this.duration = Math.max(0.11, dist / speedPxPerSec);
      this.maxH = Math.min(26, dist / 11.0);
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

    return dist < u.radius + this.radius + 3 && this.cz < u.hitboxHeight;
  }
}
