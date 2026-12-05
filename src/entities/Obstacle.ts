// === OBSTACLES: DESTRUCTIBLE SNOWBANK, WALL, BOULDER & INDESTRUCTIBLE PINE TREE ===

import { ObstacleType } from '../types';

export abstract class Obstacle {
  public abstract readonly type: ObstacleType;
  public destroyed: boolean = false;

  abstract checkSnowballHit(cx: number, cy: number, radius: number): boolean;
  abstract resolveUnitCollision(ux: number, uy: number, uradius: number): { x: number; y: number };
  abstract hit(damage?: number): void;
}

export class Snowbank extends Obstacle {
  public readonly type: ObstacleType = 'snowbank';
  public hp: number;
  public readonly maxHp: number;

  constructor(
    public readonly id: number,
    public readonly x: number,
    public readonly y: number,
    public readonly width: number,
    public readonly height: number,
    maxHp: number = 3
  ) {
    super();
    this.maxHp = maxHp;
    this.hp = maxHp;
  }

  public hit(damage: number = 1): void {
    if (this.destroyed) return;
    this.hp = Math.max(0, this.hp - damage);
    if (this.hp === 0) {
      this.destroyed = true;
    }
  }

  public checkSnowballHit(cx: number, cy: number, radius: number): boolean {
    if (this.destroyed) return false;
    const closestX = Math.max(this.x, Math.min(cx, this.x + this.width));
    const closestY = Math.max(this.y, Math.min(cy, this.y + this.height));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < radius * radius;
  }

  public resolveUnitCollision(ux: number, uy: number, uradius: number): { x: number; y: number } {
    if (this.destroyed) return { x: ux, y: uy };

    const left = this.x;
    const right = this.x + this.width;
    const top = this.y;
    const bottom = this.y + this.height;

    let resX = ux;
    let resY = uy;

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

      if (minOverlap === overlapL) resX = left - uradius;
      else if (minOverlap === overlapR) resX = right + uradius;
      else if (minOverlap === overlapT) resY = top - uradius;
      else resY = bottom + uradius;
    }

    return { x: resX, y: resY };
  }
}

export class StoneWall extends Obstacle {
  public readonly type: ObstacleType = 'wall';
  public hp: number;
  public readonly maxHp: number;

  constructor(
    public readonly id: number,
    public readonly x: number,
    public readonly y: number,
    public readonly width: number,
    public readonly height: number,
    maxHp: number = 5
  ) {
    super();
    this.maxHp = maxHp;
    this.hp = maxHp;
  }

  public hit(damage: number = 1): void {
    if (this.destroyed) return;
    this.hp = Math.max(0, this.hp - damage);
    if (this.hp === 0) {
      this.destroyed = true;
    }
  }

  public checkSnowballHit(cx: number, cy: number, radius: number): boolean {
    if (this.destroyed) return false;
    const closestX = Math.max(this.x, Math.min(cx, this.x + this.width));
    const closestY = Math.max(this.y, Math.min(cy, this.y + this.height));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < radius * radius;
  }

  public resolveUnitCollision(ux: number, uy: number, uradius: number): { x: number; y: number } {
    if (this.destroyed) return { x: ux, y: uy };
    const left = this.x, right = this.x + this.width;
    const top = this.y, bottom = this.y + this.height;
    if (ux + uradius > left && ux - uradius < right && uy + uradius > top && uy - uradius < bottom) {
      const overlapL = ux + uradius - left;
      const overlapR = right - (ux - uradius);
      const overlapT = uy + uradius - top;
      const overlapB = bottom - (uy - uradius);
      const min = Math.min(overlapL, overlapR, overlapT, overlapB);
      if (min === overlapL) return { x: left - uradius, y: uy };
      if (min === overlapR) return { x: right + uradius, y: uy };
      if (min === overlapT) return { x: ux, y: top - uradius };
      return { x: ux, y: bottom + uradius };
    }
    return { x: ux, y: uy };
  }
}

export class Boulder extends Obstacle {
  public readonly type: ObstacleType = 'rock';
  public readonly hp: number = -1; // Indestructible

  constructor(
    public readonly id: number,
    public readonly x: number,
    public readonly y: number,
    public readonly width: number,
    public readonly height: number
  ) {
    super();
  }

  public hit(): void {}

  public checkSnowballHit(cx: number, cy: number, radius: number): boolean {
    const closestX = Math.max(this.x, Math.min(cx, this.x + this.width));
    const closestY = Math.max(this.y, Math.min(cy, this.y + this.height));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < radius * radius;
  }

  public resolveUnitCollision(ux: number, uy: number, uradius: number): { x: number; y: number } {
    const left = this.x, right = this.x + this.width;
    const top = this.y, bottom = this.y + this.height;
    if (ux + uradius > left && ux - uradius < right && uy + uradius > top && uy - uradius < bottom) {
      const overlapL = ux + uradius - left;
      const overlapR = right - (ux - uradius);
      const overlapT = uy + uradius - top;
      const overlapB = bottom - (uy - uradius);
      const min = Math.min(overlapL, overlapR, overlapT, overlapB);
      if (min === overlapL) return { x: left - uradius, y: uy };
      if (min === overlapR) return { x: right + uradius, y: uy };
      if (min === overlapT) return { x: ux, y: top - uradius };
      return { x: ux, y: bottom + uradius };
    }
    return { x: ux, y: uy };
  }
}

export class PineTree extends Obstacle {
  public readonly type: ObstacleType = 'pinetree';
  public readonly hp: number = -1; // Indestructible

  constructor(
    public readonly id: number,
    public readonly x: number,
    public readonly y: number,
    public readonly radius: number = 28
  ) {
    super();
  }

  public hit(): void {}

  public checkSnowballHit(cx: number, cy: number, radius: number): boolean {
    const dx = cx - this.x;
    const dy = cy - this.y;
    const hitDist = this.radius * 0.9 + radius;
    return dx * dx + dy * dy < hitDist * hitDist;
  }

  public resolveUnitCollision(ux: number, uy: number, uradius: number): { x: number; y: number } {
    const dx = ux - this.x;
    const dy = uy - this.y;
    const dist = Math.hypot(dx, dy);
    const minDist = this.radius * 0.65 + uradius;

    if (dist < minDist && dist > 0.001) {
      const push = (minDist - dist) / dist;
      return {
        x: ux + dx * push,
        y: uy + dy * push
      };
    }
    return { x: ux, y: uy };
  }
}
