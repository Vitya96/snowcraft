// === SNOW MACHINE GUN NEST (СНІГОВИЙ КУЛЕМЕТ) ===
// Stationary fortified mount positioned behind trench parapets.
// Fires rapid bursts of 6-8 high-velocity snowballs with 2.5s overheat cooldown.
// Automatically manned by nearby friendly infantry or manually by the player.
// Can be damaged (200 HP) and repaired/rebuilt by Engineers.

import { Team, Vector2D } from '../types';
import { Unit } from './Unit';

export class MachineGunNest {
  public hp: number = 200;
  public readonly maxHp: number = 200;
  public readonly radius: number = 24;
  public destroyed: boolean = false;

  // Firing mechanics
  public barrelAngle: number;
  public isPlayerControlled: boolean = false;
  public mannedBy: Unit | null = null;

  // Burst, Snow-Gatling Rapid Stream (10 shots/sec) & Heat Meter (0..100)
  public isGatlingTurret: boolean = false;
  public heat: number = 0;            // 0..100 heat meter
  public readonly maxHeat: number = 100;
  public readonly gatlingInterval: number = 0.1; // Exact 10 mini-snowballs/sec!
  public gatlingShotCooldown: number = 0;
  public readonly maxBurstShots: number = 7;
  public burstShotsRemaining: number = 0;
  public burstShotCooldown: number = 0;
  public readonly burstInterval: number = 0.1; // 10 shots/sec
  public overheatTimer: number = 0;
  public readonly overheatDuration: number = 2.5; // 2.5s overheat cooldown
  public targetPos: Vector2D | null = null;
  public muzzleFlashTimer: number = 0;
  public isFiringContinuous: boolean = false;

  constructor(
    public readonly id: number,
    public readonly team: Team,
    public readonly x: number,
    public readonly y: number
  ) {
    // Player/Allied nest aims right (0 rad), Enemy nest aims left (Math.PI rad)
    this.barrelAngle = team === 'player' ? 0 : Math.PI;
  }

  public get isOverheated(): boolean {
    return this.overheatTimer > 0;
  }

  public get isManned(): boolean {
    return this.mannedBy !== null && this.mannedBy.isAlive && this.mannedBy.stunTimer <= 0;
  }

  public get isReadyToBurst(): boolean {
    return !this.destroyed && this.overheatTimer <= 0 && this.burstShotsRemaining <= 0 && this.isManned;
  }

  /**
   * Gunner standing slot directly behind the gun mount inside the sunken trench bed
   */
  public getGunnerSlot(): Vector2D {
    return {
      x: this.team === 'player' ? this.x - 28 : this.x + 28,
      y: this.y
    };
  }

  /**
   * Muzzle coordinate at the very tip of the gun barrel (outside team's own wall hitbox)
   */
  public getMuzzlePosition(): Vector2D {
    const muzzleDist = this.radius + 16;
    return {
      x: this.x + Math.cos(this.barrelAngle) * muzzleDist,
      y: this.y + Math.sin(this.barrelAngle) * muzzleDist
    };
  }

  public takeDamage(damage: number = 1): boolean {
    if (this.destroyed) return false;
    this.hp = Math.max(0, this.hp - damage);
    if (this.hp === 0) {
      this.destroyed = true;
      this.burstShotsRemaining = 0;
      if (this.mannedBy) {
        this.mannedBy.isManningGun = false;
        this.mannedBy = null;
      }
      this.isPlayerControlled = false;
      return true;
    }
    return false;
  }

  public repair(amount: number): boolean {
    if (this.hp >= this.maxHp) return false;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    if (this.hp > 0) {
      this.destroyed = false;
    }
    return true;
  }

  /**
   * Triggers a burst barrage towards target coordinates
   */
  public triggerBurst(tx: number, ty: number): boolean {
    if (!this.isReadyToBurst) return false;
    this.targetPos = { x: tx, y: ty };
    this.barrelAngle = Math.atan2(ty - this.y, tx - this.x);
    this.burstShotsRemaining = this.maxBurstShots;
    this.burstShotCooldown = 0;
    return true;
  }

  /**
   * Continuous rapid-fire stream for Stationary Snow-Gatling (10 shots/sec, builds heat meter!)
   */
  public fireGatlingStream(
    dt: number,
    aimX: number,
    aimY: number,
    onFireShot: (nest: MachineGunNest, muzzlePos: Vector2D, targetPos: Vector2D) => void
  ): boolean {
    if (this.destroyed || !this.isManned || this.overheatTimer > 0) {
      this.isFiringContinuous = false;
      return false;
    }

    this.isFiringContinuous = true;
    this.barrelAngle = Math.atan2(aimY - this.y, aimX - this.x);
    this.targetPos = { x: aimX, y: aimY };

    this.gatlingShotCooldown -= dt;
    if (this.gatlingShotCooldown > 0) {
      return false;
    }

    // Fire 1 mini-snowball (exact 10 shots/sec) and build Heat Meter!
    this.gatlingShotCooldown = Math.max(0, this.gatlingShotCooldown + this.gatlingInterval);
    this.muzzleFlashTimer = 0.065;
    this.heat = Math.min(this.maxHeat, this.heat + 4.8);

    const jitter = (Math.random() - 0.5) * 0.11;
    const dist = Math.max(220, Math.hypot(aimX - this.x, aimY - this.y));
    const ang = this.barrelAngle + jitter;
    const muzzle = this.getMuzzlePosition();
    onFireShot(this, muzzle, {
      x: this.x + Math.cos(ang) * dist,
      y: this.y + Math.sin(ang) * dist
    });

    if (this.heat >= this.maxHeat) {
      this.overheatTimer = this.overheatDuration;
      this.isFiringContinuous = false;
    }
    return true;
  }

  /**
   * Updates manning detection, burst shooting, and overheat cooling
   */
  public update(
    dt: number,
    friendlyUnits: Unit[],
    enemyUnits: Unit[],
    onFireShot: (nest: MachineGunNest, muzzlePos: Vector2D, targetPos: Vector2D) => void
  ): void {
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
    }
    if (this.gatlingShotCooldown > 0 && !this.isFiringContinuous) {
      this.gatlingShotCooldown = Math.max(0, this.gatlingShotCooldown - dt);
    }

    if (this.destroyed) {
      if (this.mannedBy) {
        this.mannedBy.isManningGun = false;
        this.mannedBy = null;
      }
      this.isPlayerControlled = false;
      this.isFiringContinuous = false;
      this.heat = 0;
      return;
    }

    // Overheat countdown & smooth heat dissipation when not firing
    if (this.overheatTimer > 0) {
      this.overheatTimer = Math.max(0, this.overheatTimer - dt);
      this.heat = Math.max(0, (this.overheatTimer / this.overheatDuration) * this.maxHeat);
    } else if (!this.isFiringContinuous && this.burstShotsRemaining <= 0 && this.heat > 0) {
      this.heat = Math.max(0, this.heat - 28 * dt);
    }
    this.isFiringContinuous = false;

    // Gunner occupancy validation: ensure gunner is still in trigger zone
    const slot = this.getGunnerSlot();
    if (this.mannedBy) {
      const distToSlot = Math.hypot(this.mannedBy.x - slot.x, this.mannedBy.y - slot.y);
      if (!this.mannedBy.isAlive || distToSlot > 34 || this.mannedBy.stunTimer > 0) {
        this.mannedBy.isManningGun = false;
        this.mannedBy = null;
        this.isPlayerControlled = false;
        this.burstShotsRemaining = 0; // Immediately stop firing if gunner leaves or dies!
      } else {
        // Keep gunner anchored at weapon controls
        this.mannedBy.isManningGun = true;
        this.mannedBy.facing = this.team === 'player' ? 1 : -1;
      }
    } else if (this.isPlayerControlled) {
      // No active unit occupying the slot — drop manual control
      this.isPlayerControlled = false;
    }

    // Check if an available friendly unit has stepped into the gunner slot trigger zone (< 26px)
    if (!this.mannedBy && !this.isPlayerControlled) {
      const candidate = friendlyUnits.find(
        u => u.isAlive && u.canAct && !u.isManningGun && Math.hypot(u.x - slot.x, u.y - slot.y) < 26
      );
      if (candidate) {
        this.mannedBy = candidate;
        candidate.isManningGun = true;
        candidate.facing = this.team === 'player' ? 1 : -1;
        candidate.setPosition(slot.x, slot.y);
      }
    }

    // Unmanned machine guns remain idle. NEVER fire if empty!
    if (!this.isManned) {
      this.burstShotsRemaining = 0;
      return;
    }

    // Burst firing loop from muzzle coordinate
    if (this.burstShotsRemaining > 0) {
      this.burstShotCooldown -= dt;
      if (this.burstShotCooldown <= 0 && this.targetPos) {
        this.burstShotsRemaining--;
        this.burstShotCooldown = this.burstInterval;
        this.muzzleFlashTimer = 0.08;

        // Slight spread jitter for high-velocity machine gun fire
        const jitterAngle = (Math.random() - 0.5) * 0.14;
        const dist = Math.hypot(this.targetPos.x - this.x, this.targetPos.y - this.y);
        const currentAngle = this.barrelAngle + jitterAngle;
        const shotTarget = {
          x: this.x + Math.cos(currentAngle) * dist,
          y: this.y + Math.sin(currentAngle) * dist
        };

        const muzzle = this.getMuzzlePosition();
        onFireShot(this, muzzle, shotTarget);

        // When burst completes, trigger 2.5s overheat cooldown!
        if (this.burstShotsRemaining <= 0) {
          this.overheatTimer = this.overheatDuration;
        }
      }
      return;
    }

    // Auto-targeting & firing (approx 120° forward cone toward No Man's Land)
    if (this.mannedBy && !this.isPlayerControlled && this.isReadyToBurst) {
      const isPlayerTeam = this.team === 'player';
      const maxAngleDeviation = Math.PI / 3; // 60° on either side = 120° cone

      const livingEnemies = enemyUnits.filter(u => {
        if (!u.isAlive) return false;
        // Direction angle toward enemy
        const angleToTarget = Math.atan2(u.y - this.y, u.x - this.x);
        const baseAngle = isPlayerTeam ? 0 : Math.PI;
        let diff = Math.abs(angleToTarget - baseAngle);
        if (diff > Math.PI) diff = 2 * Math.PI - diff;

        // Must be in forward cone and past parapet rim
        if (diff > maxAngleDeviation) return false;
        return isPlayerTeam ? u.x > this.x + 20 : u.x < this.x - 20;
      });

      if (livingEnemies.length > 0) {
        // Prioritize enemy engineers or closest enemy
        livingEnemies.sort((a, b) => {
          if (a.role === 'engineer' && b.role !== 'engineer') return -1;
          if (b.role === 'engineer' && a.role !== 'engineer') return 1;
          const da = Math.hypot(a.x - this.x, a.y - this.y);
          const db = Math.hypot(b.x - this.x, b.y - this.y);
          return da - db;
        });

        const target = livingEnemies[0];
        this.triggerBurst(target.x, target.y);
      }
    }
  }

  public checkSnowballHit(cx: number, cy: number, radius: number): boolean {
    if (this.destroyed) return false;
    const dx = cx - this.x;
    const dy = cy - this.y;
    return dx * dx + dy * dy < (this.radius + radius) * (this.radius + radius);
  }
}
