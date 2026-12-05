// === SNOWBALL ENTITY ===
// Simulates fast parabolic flight trajectory with height (cz), ground coordinates,
// Mega Snowball mode, and wind drift aerodynamics.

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
  public windOffset: number = 0;

  constructor(
    public readonly id: number,
    public readonly sx: number,
    public readonly sy: number,
    public readonly ex: number,
    public readonly ey: number,
    public readonly ownerId: number,
    public readonly ownerTeam: Team,
    public readonly power: number = 1.0,
    public readonly isMega: boolean = false
  ) {
    this.cx = sx;
    this.groundY = sy;
    this.cy = sy;
    this.radius = isMega ? 13 : 7;
    this.damage = isMega ? 2 : 1;

    const dist = Math.hypot(ex - sx, ey - sy);
    const speedMult = 0.85 + Math.min(1.2, power * 0.95);
    this.duration = Math.max(0.42, (0.38 + (dist / 800) * 0.45) / speedMult);
    this.maxH = Math.min(130, dist / (isMega ? 3.0 : 3.4));
  }

  public update(dt: number, windSpeed: number = 0): void {
    if (this.dead) return;

    this.t += dt / this.duration;
    if (this.t >= 1) {
      this.t = 1;
      this.dead = true;
    }

    const t = this.t;
    // Apply wind drift on X axis
    if (windSpeed !== 0) {
      this.windOffset += windSpeed * dt * Math.sin(t * Math.PI);
    }

    this.cx = this.sx + (this.ex - this.sx) * t + this.windOffset;
    this.groundY = this.sy + (this.ey - this.sy) * t;
    // Parabolic arc height
    this.cz = this.maxH * 4 * t * (1 - t);
    this.cy = this.groundY - this.cz;
  }

  public checkUnitHit(u: Unit): boolean {
    if (this.dead || u.team === this.ownerTeam || u.hp <= 0) return false;

    const dx = this.cx - u.x;
    const dy = this.groundY - u.y;
    const hitR = this.radius + u.radius;

    if (dx * dx + dy * dy < hitR * hitR && this.cz < 38) {
      this.dead = true;
      return true;
    }
    return false;
  }
}
