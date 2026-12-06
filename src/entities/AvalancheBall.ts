// === GIANT ROLLING SNOWBALL HAZARD (ЛАВИНА) ===
// Periodically (every 25-40s) warns for 2s with screen rumble, then rolls down No Man's Land,
// smashing igloos/barriers and knocking down any unit caught in its path before shattering at the bottom.

import { AvalancheSyncData } from '../types';

export class AvalancheHazard {
  public state: 'idle' | 'warning' | 'rolling' = 'idle';
  public cooldownTimer: number = 28; // First hazard after ~25-40s of active combat
  public warningTimer: number = 0;
  public readonly warningDuration: number = 2.0;

  public laneX: number = 640;
  public x: number = 640;
  public y: number = -50;
  public radius: number = 38;
  public angle: number = 0;
  public speedY: number = 225;

  public hitUnitIds: Set<number> = new Set();
  public trailAccum: number = 0;

  constructor() {
    this.reset();
  }

  public reset(): void {
    this.state = 'idle';
    this.cooldownTimer = 25 + Math.random() * 15; // 25-40s
    this.warningTimer = 0;
    this.laneX = 640;
    this.x = 640;
    this.y = -50;
    this.radius = 38;
    this.angle = 0;
    this.hitUnitIds.clear();
    this.trailAccum = 0;
  }

  /**
   * Manually triggers the warning immediately (useful for testing or dramatic moments)
   */
  public triggerNow(laneX?: number): void {
    this.state = 'warning';
    this.warningTimer = this.warningDuration;
    this.laneX = laneX ?? (555 + Math.random() * 170); // Strictly inside neutral No Man's Land (1280px wide)
    this.x = this.laneX;
    this.y = -50;
    this.radius = 36;
    this.angle = 0;
    this.hitUnitIds.clear();
    this.trailAccum = 0;
  }

  public get shakeIntensity(): number {
    if (this.state === 'warning') {
      const progress = 1 - this.warningTimer / this.warningDuration;
      return 1.5 + progress * 2.5;
    }
    if (this.state === 'rolling') {
      return 2.2;
    }
    return 0;
  }

  public update(
    dt: number,
    mapHeight: number,
    callbacks: {
      onWarningStart?: () => void;
      onTrailChunk?: (x: number, y: number, radius: number) => void;
      onShatter?: (x: number, y: number) => void;
    }
  ): void {
    if (this.state === 'idle') {
      this.cooldownTimer -= dt;
      if (this.cooldownTimer <= 0) {
        this.triggerNow();
        callbacks.onWarningStart?.();
      }
      return;
    }

    if (this.state === 'warning') {
      this.warningTimer -= dt;
      if (this.warningTimer <= 0) {
        this.warningTimer = 0;
        this.state = 'rolling';
        this.x = this.laneX;
        this.y = -46;
        this.radius = 35;
        this.hitUnitIds.clear();
      }
      return;
    }

    if (this.state === 'rolling') {
      const prevY = this.y;
      this.y += this.speedY * dt;
      // Gentle organic weave down the neutral creek/meadow (1280px map)
      this.x = Math.max(480, Math.min(800, this.laneX + Math.sin(this.y * 0.014) * 32));
      this.angle += dt * 5.2;
      // Snowball picks up snow as it rolls!
      this.radius = Math.min(44, 35 + Math.max(0, this.y / mapHeight) * 9);

      this.trailAccum += Math.abs(this.y - prevY);
      if (this.trailAccum >= 22) {
        this.trailAccum = 0;
        callbacks.onTrailChunk?.(this.x, this.y, this.radius);
      }

      // Shatter upon reaching bottom map border
      if (this.y >= mapHeight + 18) {
        callbacks.onShatter?.(this.x, mapHeight - 10);
        this.state = 'idle';
        this.cooldownTimer = 25 + Math.random() * 15; // Next avalanche in 25-40s
        this.hitUnitIds.clear();
      }
    }
  }

  public toSyncData(): AvalancheSyncData {
    return {
      state: this.state,
      x: Math.round(this.x * 10) / 10,
      y: Math.round(this.y * 10) / 10,
      radius: Math.round(this.radius * 10) / 10,
      angle: Math.round(this.angle * 100) / 100,
      warningTimer: Math.round(this.warningTimer * 100) / 100,
      laneX: Math.round(this.laneX)
    };
  }

  public applySyncData(data?: AvalancheSyncData): void {
    if (!data) return;
    this.state = data.state;
    this.x = data.x;
    this.y = data.y;
    this.radius = data.radius;
    this.angle = data.angle;
    this.warningTimer = data.warningTimer;
    this.laneX = data.laneX;
  }
}
