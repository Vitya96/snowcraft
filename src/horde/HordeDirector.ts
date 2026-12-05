// === HORDE DIRECTOR ===
// Manages the endless wave system: spawning, difficulty scaling,
// spawn-edge positioning, and scoring for Horde Mode.

import { AIRole } from '../types';

export interface WaveComposition {
  guardian: number;
  sniper: number;
  rusher: number;
}

export interface WaveConfig {
  waveNumber: number;
  botCount: number;
  composition: WaveComposition;
  spawnDelay: number; // seconds between individual bot spawns
}

export class HordeDirector {
  public waveNumber: number = 0;
  public survivalTime: number = 0;
  public score: number = 0;

  public nextWaveTimer: number = 5; // first wave after 5 seconds
  public maxActiveBots: number = 16;

  private spawnQueue: Array<{ role: AIRole; delay: number }> = [];
  private spawnQueueTimer: number = 0;

  public update(
    dt: number,
    activeEnemies: number,
    spawnBot: (role: AIRole) => void
  ): void {
    this.survivalTime += dt;

    // Count down to next wave
    this.nextWaveTimer -= dt;
    if (this.nextWaveTimer <= 0) {
      const cfg = this.computeNextWave(activeEnemies);
      this.enqueueWave(cfg);
      this.nextWaveTimer = 20 + Math.random() * 10;
    }

    // Drain spawn queue one bot at a time with per-bot delay
    if (this.spawnQueue.length > 0) {
      this.spawnQueueTimer -= dt;
      if (this.spawnQueueTimer <= 0) {
        const entry = this.spawnQueue.shift()!;
        spawnBot(entry.role);
        this.spawnQueueTimer = entry.delay;
      }
    }
  }

  private computeNextWave(activeEnemies: number): WaveConfig {
    this.waveNumber++;
    const wave = this.waveNumber;

    // Scale bots: start at 3, grow over time, never exceed cap
    const rawCount = 3 + Math.floor(wave * 0.9);
    const available = Math.max(0, this.maxActiveBots - activeEnemies);
    const botCount = Math.min(rawCount, available, 8); // max 8 per wave

    // Role composition shifts with wave number
    // Early: mostly rushers; later: more snipers/guardians
    const rushRatio   = Math.max(0.25, 0.65 - wave * 0.04);
    const sniperRatio = Math.min(0.40,  0.10 + wave * 0.025);

    const rushers   = Math.round(botCount * rushRatio);
    const snipers   = Math.round(botCount * sniperRatio);
    const guardians = Math.max(0, botCount - rushers - snipers);

    return {
      waveNumber: wave,
      botCount,
      composition: { guardian: guardians, sniper: snipers, rusher: rushers },
      spawnDelay: Math.max(0.3, 0.8 - wave * 0.025)
    };
  }

  private enqueueWave(cfg: WaveConfig): void {
    const roles: AIRole[] = [];
    for (let i = 0; i < cfg.composition.rusher; i++)   roles.push('rusher');
    for (let i = 0; i < cfg.composition.guardian; i++) roles.push('guardian');
    for (let i = 0; i < cfg.composition.sniper; i++)   roles.push('sniper');

    // Shuffle for variety
    for (let i = roles.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [roles[i], roles[j]] = [roles[j], roles[i]];
    }

    for (const role of roles) {
      this.spawnQueue.push({ role, delay: cfg.spawnDelay });
    }
  }

  /**
   * Returns a spawn position on a random map edge, biased toward the enemy side.
   */
  public getSpawnEdgePosition(mapW: number, mapH: number): { x: number; y: number } {
    const edge = Math.floor(Math.random() * 3); // top, right, bottom
    const margin = 30;
    switch (edge) {
      case 0: // top
        return { x: mapW * 0.4 + Math.random() * mapW * 0.5, y: margin };
      case 1: // right
        return { x: mapW - margin, y: margin + Math.random() * (mapH - margin * 2) };
      default: // bottom
        return { x: mapW * 0.4 + Math.random() * mapW * 0.5, y: mapH - margin };
    }
  }

  public incrementScore(): void {
    this.score++;
  }

  public reset(): void {
    this.waveNumber  = 0;
    this.survivalTime = 0;
    this.score       = 0;
    this.nextWaveTimer = 5;
    this.spawnQueue  = [];
    this.spawnQueueTimer = 0;
  }

  /** Format seconds as MM:SS */
  public get formattedTime(): string {
    const total = Math.floor(this.survivalTime);
    const m = Math.floor(total / 60).toString().padStart(2, '0');
    const s = (total % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  }
}
