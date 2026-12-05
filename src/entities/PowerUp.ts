// === POWER-UPS & SPECIAL ABILITIES ===
// Mega Snowball, Tri-Shot, Snow Shield spawnable items for players & smart bots

import { PowerUpType } from '../types';
import { Unit } from './Unit';

export class PowerUp {
  public collected: boolean = false;
  public pulsePhase: number = Math.random() * Math.PI * 2;
  public readonly radius: number = 16;

  constructor(
    public readonly id: number,
    public readonly type: PowerUpType,
    public x: number,
    public y: number
  ) {}

  public update(dt: number): void {
    this.pulsePhase += dt * 4;
  }

  public checkUnitPickup(u: Unit): boolean {
    if (this.collected || !u.isAlive) return false;
    const dx = this.x - u.x;
    const dy = this.y - u.y;
    const pickupR = this.radius + u.radius;

    if (dx * dx + dy * dy < pickupR * pickupR) {
      this.collected = true;
      u.applyPowerUp(this.type);
      return true;
    }
    return false;
  }
}
