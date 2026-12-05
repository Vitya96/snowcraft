// === TRENCH WARFARE & ATTRITION DIRECTOR ===
// Manages the ticket reserve pools (75 vs 75), 8-10s reinforcement waves,
// Sudden Death transition, Raider raid squad coordination, and Attrition victory rules.

import { AIRole, Team } from '../types';
import { Unit } from '../entities/Unit';
import { SnowBarrier } from '../entities/SnowBarrier';
import { MachineGunNest } from '../entities/MachineGunNest';

export class TrenchDirector {
  public alliedTickets: number = 75;
  public enemyTickets: number = 75;
  public readonly startingTickets: number = 75;

  public reinforcementTimer: number = 8.0;
  public readonly reinforcementInterval: number = 8.0;
  public readonly maxLivingUnitsPerTeam: number = 14;

  // Raid squad coordination timer (groups 2-3 raiders every 18 seconds)
  public alliedRaidTimer: number = 12.0;
  public enemyRaidTimer: number = 16.0;

  constructor() {}

  public get suddenDeathAllied(): boolean {
    return this.alliedTickets <= 0;
  }

  public get suddenDeathEnemy(): boolean {
    return this.enemyTickets <= 0;
  }

  public update(
    dt: number,
    playerUnits: Unit[],
    enemyUnits: Unit[],
    _barriers: SnowBarrier[],
    _nests: MachineGunNest[],
    onSpawnReinforcement: (team: Team, role: AIRole, x: number, y: number) => void,
    onTriggerRaid?: (team: Team, raiders: Unit[]) => void
  ): void {
    // 1. Tick reinforcement countdown
    this.reinforcementTimer -= dt;
    if (this.reinforcementTimer <= 0) {
      this.reinforcementTimer = this.reinforcementInterval;

      // Allied Reinforcement
      if (this.alliedTickets > 0) {
        const livingPlayers = playerUnits.filter(u => u.isAlive).length;
        if (livingPlayers < this.maxLivingUnitsPerTeam) {
          this.alliedTickets--;
          const role = this.rollRole();
          // Spawn inside Allied trench (x: 50-90, y: 160-440)
          const spawnY = 160 + Math.random() * 280;
          onSpawnReinforcement('player', role, 65, spawnY);
        }
      }

      // Enemy Reinforcement
      if (this.enemyTickets > 0) {
        const livingEnemies = enemyUnits.filter(u => u.isAlive).length;
        if (livingEnemies < this.maxLivingUnitsPerTeam) {
          this.enemyTickets--;
          const role = this.rollRole();
          // Spawn inside Enemy trench (x: 710-750, y: 160-440)
          const spawnY = 160 + Math.random() * 280;
          onSpawnReinforcement('enemy', role, 735, spawnY);
        }
      }
    }

    // 2. Coordinate Raider Attack Squads
    this.alliedRaidTimer -= dt;
    if (this.alliedRaidTimer <= 0) {
      this.alliedRaidTimer = 16.0 + Math.random() * 8.0;
      const aliveRaiders = playerUnits.filter(u => u.isAlive && u.role === 'raider');
      if (aliveRaiders.length >= 2 && onTriggerRaid) {
        onTriggerRaid('player', aliveRaiders.slice(0, 3));
      }
    }

    this.enemyRaidTimer -= dt;
    if (this.enemyRaidTimer <= 0) {
      this.enemyRaidTimer = 16.0 + Math.random() * 8.0;
      const aliveRaiders = enemyUnits.filter(u => u.isAlive && u.role === 'raider');
      if (aliveRaiders.length >= 2 && onTriggerRaid) {
        onTriggerRaid('enemy', aliveRaiders.slice(0, 3));
      }
    }
  }

  /**
   * Archetype distribution for trench warfare:
   * ~30% Builders / Engineers (Будівельники / Інженери)
   * ~45% Riflemen / Trench Infantry (Окопні стрільці)
   * ~25% Stormtroopers / Raiders (Штурмовики)
   */
  public rollRole(): AIRole {
    const roll = Math.random();
    if (roll < 0.30) return 'engineer';
    if (roll < 0.75) return 'rifleman';
    return 'raider';
  }

  public reset(): void {
    this.alliedTickets = this.startingTickets;
    this.enemyTickets = this.startingTickets;
    this.reinforcementTimer = this.reinforcementInterval;
    this.alliedRaidTimer = 12.0;
    this.enemyRaidTimer = 16.0;
  }

  public get formattedCountdown(): string {
    const t = Math.max(0, Math.ceil(this.reinforcementTimer));
    return `00:${t.toString().padStart(2, '0')}`;
  }
}
