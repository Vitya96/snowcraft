// === MEDIC HOT THERMOS / STEAMING MUG PROJECTILE ===
// Restores +35 HP on landing near an ally, instantly revives crawling/stunned units,
// and applies an earmuff/beanie buff granting a temporary 1-hit shield!
// (Stationary bonfires are permanently placed at bases; thermoses never spawn bonfires.)

import { Team } from '../types';

export class ThermosProjectile {
  public t: number = 0;
  public cx: number;
  public cy: number;
  public cz: number = 0;
  public groundY: number;
  public dead: boolean = false;
  public readonly duration: number;
  public readonly maxH: number;
  public readonly healAmount: number = 35;
  public readonly healRadius: number = 58;

  constructor(
    public readonly id: number,
    public readonly sx: number,
    public readonly sy: number,
    public readonly ex: number,
    public readonly ey: number,
    public readonly ownerId: number,
    public readonly ownerTeam: Team
  ) {
    this.cx = sx;
    this.groundY = sy;
    this.cy = sy;

    const dist = Math.hypot(ex - sx, ey - sy);
    this.duration = Math.max(0.36, Math.min(0.88, dist / 540));
    this.maxH = Math.min(130, Math.max(52, dist / 3.2));
  }

  public update(dt: number): boolean {
    if (this.dead) return false;
    this.t += dt / this.duration;
    let landedNow = false;
    if (this.t >= 1) {
      this.t = 1;
      this.dead = true;
      landedNow = true;
    }
    const t = this.t;
    this.cx = this.sx + (this.ex - this.sx) * t;
    this.groundY = this.sy + (this.ey - this.sy) * t;
    this.cz = this.maxH * 4 * t * (1 - t);
    this.cy = this.groundY - this.cz;
    return landedNow;
  }
}
