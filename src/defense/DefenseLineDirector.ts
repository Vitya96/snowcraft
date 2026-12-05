// === DEFENSE LINE & FRONTLINE WARFARE DIRECTOR ===
// Manages the 10-second reinforcement wave ticks, squad population caps,
// territory frontline calculations, and battle status.

import { AIRole, Team } from '../types';
import { Unit } from '../entities/Unit';

export class DefenseLineDirector {
  public reinforcementTimer: number = 7.0;
  public readonly reinforcementInterval: number = 7.0;
  public readonly maxLivingUnitsPerTeam: number = 22;

  // Frontline territory anchors on 800x600 canvas
  public readonly alliedTrenchX: number = 260;
  public readonly noMansLandCenterX: number = 400;
  public readonly enemyTrenchX: number = 540;

  public playerFrontlineX: number = 320;
  public enemyFrontlineX: number = 480;

  constructor() {}

  public update(
    dt: number,
    playerUnits: Unit[],
    enemyUnits: Unit[],
    onSpawnReinforcement: (team: Team, role: AIRole, x: number, y: number) => void
  ): void {
    // 1. Tick 10-second reinforcement countdown
    this.reinforcementTimer -= dt;
    if (this.reinforcementTimer <= 0) {
      this.reinforcementTimer = this.reinforcementInterval;

      // Spawn Player reinforcement if under population cap
      const livingPlayers = playerUnits.filter(u => u.isAlive).length;
      if (livingPlayers < this.maxLivingUnitsPerTeam) {
        const role = this.rollArchetype();
        const spawnY = 180 + Math.random() * 240;
        onSpawnReinforcement('player', role, 45, spawnY);
      }

      // Spawn Enemy reinforcement if under population cap
      const livingEnemies = enemyUnits.filter(u => u.isAlive).length;
      if (livingEnemies < this.maxLivingUnitsPerTeam) {
        const role = this.rollArchetype();
        const spawnY = 180 + Math.random() * 240;
        onSpawnReinforcement('enemy', role, 755, spawnY);
      }
    }

    // 2. Compute dynamic frontline clash X coordinate based on active units
    this.updateFrontlineBounds(playerUnits, enemyUnits);
  }

  /**
   * Randomly rolls an archetype for reinforcements:
   * 45% Vanguard (Frontline push / medium range)
   * 30% Rusher (Aggressive flanker / close quarters)
   * 25% Sniper (Long-range artillery)
   */
  private rollArchetype(): AIRole {
    const roll = Math.random();
    if (roll < 0.45) return 'vanguard';
    if (roll < 0.75) return 'rusher';
    return 'sniper';
  }

  private updateFrontlineBounds(playerUnits: Unit[], enemyUnits: Unit[]): void {
    const alivePlayers = playerUnits.filter(u => u.isAlive);
    const aliveEnemies = enemyUnits.filter(u => u.isAlive);

    if (alivePlayers.length > 0) {
      // Foremost player unit pushed rightward
      let maxX = 0;
      for (const p of alivePlayers) {
        if (p.x > maxX) maxX = p.x;
      }
      this.playerFrontlineX = Math.min(680, Math.max(160, maxX));
    }

    if (aliveEnemies.length > 0) {
      // Foremost enemy unit pushed leftward
      let minX = 800;
      for (const e of aliveEnemies) {
        if (e.x < minX) minX = e.x;
      }
      this.enemyFrontlineX = Math.max(120, Math.min(640, minX));
    }
  }

  public reset(): void {
    this.reinforcementTimer = this.reinforcementInterval;
    this.playerFrontlineX = 320;
    this.enemyFrontlineX = 480;
  }

  public get formattedReinforcementCountdown(): string {
    const t = Math.max(0, Math.ceil(this.reinforcementTimer));
    return `00:${t.toString().padStart(2, '0')}`;
  }
}
