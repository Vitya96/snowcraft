// === SNOW BARRIER SEGMENT (СНІГОВИЙ БРУСТВЕР) ===
// Segmented defensive wall along the trench parapet with 3 degradation stages:
// Full -> Cracked -> Crumbling -> Destroyed (Low snow pile).
// Can absorb snowballs & machine gun fire, and can be repaired/rebuilt by Engineers.

import { Team } from '../types';

export type SnowBarrierStage = 'full' | 'cracked' | 'crumbling' | 'destroyed';

export class SnowBarrier {
  public hp: number;
  public readonly maxHp: number;
  public destroyed: boolean = false;

  constructor(
    public readonly id: number,
    public readonly team: Team,
    public readonly x: number,
    public readonly y: number,
    public readonly width: number = 24,
    public readonly height: number = 68,
    maxHp: number = 8
  ) {
    this.maxHp = maxHp;
    this.hp = maxHp;
  }

  public get stage(): SnowBarrierStage {
    if (this.hp <= 0) return 'destroyed';
    if (this.hp >= this.maxHp * 0.75) return 'full';
    if (this.hp >= this.maxHp * 0.35) return 'cracked';
    return 'crumbling';
  }

  public get isRepairable(): boolean {
    return this.hp < this.maxHp;
  }

  public hit(damage: number = 1): void {
    if (this.destroyed) return;
    this.hp = Math.max(0, this.hp - damage);
    if (this.hp === 0) {
      this.destroyed = true;
    }
  }

  public repair(amount: number): boolean {
    if (this.hp >= this.maxHp) return false;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    if (this.hp > 0) {
      this.destroyed = false;
    }
    return true;
  }

  public checkSnowballHit(cx: number, cy: number, cz: number, radius: number): boolean {
    const closestX = Math.max(this.x, Math.min(cx, this.x + this.width));
    const closestY = Math.max(this.y, Math.min(cy, this.y + this.height));
    const dx = cx - closestX;
    const dy = cy - closestY;
    const hitBox = (dx * dx + dy * dy) < (radius + 2) * (radius + 2);

    if (!hitBox) return false;

    // Intact barrier blocks all snowballs below 32px height
    if (!this.destroyed) {
      return cz < 34;
    }

    // Destroyed barrier is a low snow pile, blocks only very low snowballs (<10px) with 35% chance
    if (cz < 12 && Math.random() < 0.35) {
      return true;
    }

    return false;
  }

  public resolveUnitCollision(ux: number, uy: number, uradius: number): { x: number; y: number } {
    // If destroyed, units can step over the low rubble pile
    if (this.destroyed) return { x: ux, y: uy };

    const left = this.x;
    const right = this.x + this.width;
    const top = this.y;
    const bottom = this.y + this.height;

    if (
      ux + uradius > left &&
      ux - uradius < right &&
      uy + uradius > top &&
      uy - uradius < bottom
    ) {
      const overlapL = ux + uradius - left;
      const overlapR = right - (ux - uradius);
      const overlapT = uy + uradius - top;
      const overlapB = bottom - (uy - uradius);
      const minOverlap = Math.min(overlapL, overlapR, overlapT, overlapB);

      if (minOverlap === overlapL) return { x: left - uradius, y: uy };
      if (minOverlap === overlapR) return { x: right + uradius, y: uy };
      if (minOverlap === overlapT) return { x: ux, y: top - uradius };
      return { x: ux, y: bottom + uradius };
    }

    return { x: ux, y: uy };
  }
}
