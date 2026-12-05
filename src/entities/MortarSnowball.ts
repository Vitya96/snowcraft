// === MORTAR SNOWBALL (HEAVY CANNON SHELL) ===
// High-arc artillery projectile with high parabolic trajectory, expanding ground shadow warning,
// and 45-50px area-of-effect splash damage with knockback.

import { Team, Vector2D } from '../types';
import { Unit } from './Unit';
import { Obstacle } from './Obstacle';
import { SnowCannon } from './SnowCannon';

export class MortarSnowball {
  public t: number = 0;
  public cx: number;
  public cy: number;
  public cz: number = 0;
  public groundY: number;
  public dead: boolean = false;
  public duration: number;
  public maxH: number;
  public readonly radius: number = 18;
  public readonly splashRadius: number = 48;
  public readonly damage: number = 2;
  public windOffset: number = 0;

  constructor(
    public readonly id: number,
    public readonly sx: number,
    public readonly sy: number,
    public readonly ex: number,
    public readonly ey: number,
    public readonly ownerTeam: Team
  ) {
    this.cx = sx;
    this.groundY = sy;
    this.cy = sy;

    const dist = Math.hypot(ex - sx, ey - sy);
    // Slower, heavy, dramatic flight duration (approx 1.3 - 1.8 seconds)
    this.duration = Math.max(1.2, Math.min(2.1, 0.9 + (dist / 800) * 0.9));
    this.maxH = Math.min(240, 90 + dist / 3.0);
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
      this.windOffset += windSpeed * dt * Math.sin(t * Math.PI) * 0.4;
    }

    this.cx = this.sx + (this.ex - this.sx) * t + this.windOffset;
    this.groundY = this.sy + (this.ey - this.sy) * t;
    // Parabolic arc height
    this.cz = this.maxH * 4 * t * (1 - t);
    this.cy = this.groundY - this.cz;
  }

  /**
   * Applies 48px splash damage to all enemy units, neutral obstacles, and enemy cannon.
   * Returns list of affected units and obstacles for particle effects.
   */
  public triggerImpact(
    units: Unit[],
    obstacles: Obstacle[],
    cannons: SnowCannon[]
  ): {
    hitUnits: Unit[];
    hitObstacles: Obstacle[];
    hitCannons: SnowCannon[];
    epicenter: Vector2D;
  } {
    const hitUnits: Unit[] = [];
    const hitObstacles: Obstacle[] = [];
    const hitCannons: SnowCannon[] = [];
    const epic = { x: this.cx, y: this.groundY };

    // 1. Splash damage on Units
    for (const u of units) {
      if (!u.isAlive) continue;
      const dx = u.x - epic.x;
      const dy = u.y - epic.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= this.splashRadius + u.radius) {
        // Knockback vector
        const pushDist = Math.max(20, (1 - dist / (this.splashRadius + 20)) * 40);
        const angle = Math.atan2(dy, dx);
        u.vx += Math.cos(angle) * pushDist * 6;
        u.vy += Math.sin(angle) * pushDist * 6;

        u.takeHit(this.damage);
        hitUnits.push(u);
      }
    }

    // 2. Splash damage on Obstacles
    for (const obs of obstacles) {
      if (obs.destroyed) continue;
      let ox = 0;
      let oy = 0;
      const anyObs = obs as unknown as { x?: number; y?: number; width?: number; height?: number };
      if (typeof anyObs.x === 'number' && typeof anyObs.y === 'number') {
        ox = anyObs.x + (anyObs.width ? anyObs.width / 2 : 0);
        oy = anyObs.y + (anyObs.height ? anyObs.height / 2 : 0);
      }
      const d = Math.hypot(ox - epic.x, oy - epic.y);
      if (d <= this.splashRadius + 25) {
        obs.hit(this.damage);
        hitObstacles.push(obs);
      }
    }

    // 3. Splash damage on Cannons
    for (const cannon of cannons) {
      if (cannon.destroyed || cannon.team === this.ownerTeam) continue;
      const d = Math.hypot(cannon.x - epic.x, cannon.y - epic.y);
      if (d <= this.splashRadius + cannon.radius) {
        cannon.takeDamage(this.damage * 15); // Cannon takes heavier blast damage
        hitCannons.push(cannon);
      }
    }

    return { hitUnits, hitObstacles, hitCannons, epicenter: epic };
  }
}
