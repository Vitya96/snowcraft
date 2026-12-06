// === SNOWBALL ENTITY ===
// Supports instant flat LMB quick-throws and high-power, high-arc RMB charged throws
// that bypass intermediate low covers and deal splash damage upon landing.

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
  public readonly radius: number;
  public readonly damage: number;
  public readonly isHighArc: boolean;
  public readonly splashRadius: number;
  public windOffset: number = 0;

  constructor(
    public readonly id: number,
    public readonly sx: number,
    public readonly sy: number,
    public readonly ex: number,
    public readonly ey: number,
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
    this.radius = isMega ? 13 : isHighArc ? 9.5 : 7;

    if (isMega) {
      this.damage = 2;
      this.splashRadius = 46;
    } else if (isHighArc) {
      this.damage = power >= 0.45 ? 2 : 1;
      this.splashRadius = Math.round(28 + power * 24);
    } else {
      this.damage = 1;
      this.splashRadius = 0;
    }

    const dist = Math.hypot(ex - sx, ey - sy);
    if (isHighArc) {
      // High-power high-arc lob that sails over intermediate low covers
      const speedMult = 0.85 + Math.min(0.9, power * 0.75);
      this.duration = Math.max(0.55, (0.48 + (dist / 780) * 0.52) / speedMult);
      this.maxH = Math.min(185, Math.max(85, dist / 2.25) * (0.78 + power * 0.35));
    } else {
      // Instant flat LMB quick-throw
      const speedMult = 1.05 + Math.min(0.85, power * 0.6);
      this.duration = Math.max(0.32, (0.30 + (dist / 850) * 0.42) / speedMult);
      this.maxH = Math.min(52, dist / 6.0);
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

  public checkUnitHit(u: Unit): boolean {
    if (this.dead || u.team === this.ownerTeam || u.hp <= 0) return false;

    const dx = this.cx - u.x;
    const dy = this.groundY - u.y;
    const hitR = this.radius + u.radius;

    // High-arc shots fly over heads until descending near target
    if (dx * dx + dy * dy < hitR * hitR && this.cz < 38) {
      this.dead = true;
      return true;
    }
    return false;
  }
}
