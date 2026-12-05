// === HEAVY SNOW-CANNON ENTITY (СНІГОВА ГАРМАТА) ===
// Stationary mortar structure on each team's base with 500 HP,
// auto-cluster targeting, recoil animations, and manual aim trigger support.

import { Team, Vector2D } from '../types';
import { Unit } from './Unit';

export class SnowCannon {
  public hp: number = 500;
  public readonly maxHp: number = 500;
  public readonly radius: number = 32;
  public destroyed: boolean = false;

  // Auto-fire interval: 6 to 8 seconds
  public fireCooldown: number = 4.0; // Initial delay before first cannon shot
  public recoil: number = 0; // 0 to 1 recoil spring animation
  public barrelAngle: number;
  public targetPos: Vector2D | null = null;

  constructor(
    public readonly id: number,
    public readonly team: Team,
    public readonly x: number,
    public readonly y: number
  ) {
    // Player cannon faces right (0 rad), Enemy cannon faces left (PI rad)
    this.barrelAngle = team === 'player' ? 0 : Math.PI;
  }

  public get isReadyToFire(): boolean {
    return !this.destroyed && this.fireCooldown <= 0;
  }

  public takeDamage(damage: number): boolean {
    if (this.destroyed) return false;
    this.hp -= damage;
    if (this.hp <= 0) {
      this.hp = 0;
      this.destroyed = true;
      return true; // Just destroyed
    }
    return false;
  }

  /**
   * Updates cannon cooldown, cluster targeting, and returns target coordinates if firing
   */
  public update(
    dt: number,
    enemyUnits: Unit[],
    onAutoFire?: (sx: number, sy: number, tx: number, ty: number) => void
  ): void {
    if (this.destroyed) return;

    // Recoil spring decay
    if (this.recoil > 0) {
      this.recoil = Math.max(0, this.recoil - dt * 3.0);
    }

    if (this.fireCooldown > 0) {
      this.fireCooldown -= dt;
    }

    // Auto-targeting: track densest cluster of living enemy units
    const livingEnemies = enemyUnits.filter(u => u.isAlive);
    if (livingEnemies.length === 0) return;

    const clusterTarget = this.findBestCluster(livingEnemies);
    if (clusterTarget) {
      this.targetPos = clusterTarget;
      // Smoothly rotate barrel toward target
      const targetAngle = Math.atan2(clusterTarget.y - this.y, clusterTarget.x - this.x);
      this.barrelAngle = targetAngle;

      // Auto-fire when cooldown expires
      if (this.fireCooldown <= 0 && onAutoFire) {
        this.fire(clusterTarget.x, clusterTarget.y);
        onAutoFire(this.x, this.y, clusterTarget.x, clusterTarget.y);
      }
    }
  }

  /**
   * Fires the cannon at target, resetting cooldown to 6-8 seconds and triggering recoil
   */
  public fire(targetX: number, targetY: number): void {
    this.fireCooldown = 6.0 + Math.random() * 2.0;
    this.recoil = 1.0;
    this.barrelAngle = Math.atan2(targetY - this.y, targetX - this.x);
    this.targetPos = { x: targetX, y: targetY };
  }

  /**
   * Checks if a player unit is standing adjacent to the cannon (< 50px) to enable manual firing
   */
  public isPlayerOperating(unit: Unit | null): boolean {
    if (!unit || !unit.isAlive || unit.team !== this.team || this.destroyed) return false;
    const dist = Math.hypot(unit.x - this.x, unit.y - this.y);
    return dist < 52;
  }

  /**
   * Finds the densest concentration of enemy units or falls back to frontmost enemy
   */
  private findBestCluster(enemies: Unit[]): Vector2D | null {
    if (enemies.length === 0) return null;

    let bestUnit: Unit = enemies[0];
    let maxClusterCount = -1;

    for (const candidate of enemies) {
      let count = 0;
      for (const other of enemies) {
        const d = Math.hypot(candidate.x - other.x, candidate.y - other.y);
        if (d <= 95) count++;
      }
      if (count > maxClusterCount) {
        maxClusterCount = count;
        bestUnit = candidate;
      }
    }

    // Add slight random spread within cluster so shots don't land at exact center point
    const spreadX = (Math.random() - 0.5) * 30;
    const spreadY = (Math.random() - 0.5) * 30;

    return {
      x: Math.max(120, Math.min(680, bestUnit.x + spreadX)),
      y: Math.max(80, Math.min(520, bestUnit.y + spreadY))
    };
  }
}
