// === UNIT ENTITY ===
// Implements Idle, Moving, Charging, Stunned (1.5s), Knocked Out (after 3 hits),
// Power-up Abilities, Ice Surface Sliding Physics, and Comic Speech Barks.

import { Team, UnitState, Vector2D, AIDifficulty, PowerUpType, AIRole } from '../types';
import { Obstacle } from './Obstacle';

export interface HitResult {
  stunned: boolean;
  knockedOut: boolean;
  absorbedByShield: boolean;
  lostHat: boolean;
  lostBootSide: 'left' | 'right' | null;
  lostArmSide: 'left' | 'right' | null;
}

export class Unit {
  public hp: number;
  public maxHp: number = 3;
  public state: UnitState = UnitState.Idle;
  public facing: number = 1; // 1 = right, -1 = left
  public isBot: boolean = false;
  public difficulty: AIDifficulty = 'normal';
  public role?: AIRole;

  // Equipment & Dismemberment States
  public hasHat: boolean = true;
  public bootsCount: number = 2; // 2 = both boots, 1 = missing one (hops/limps), 0 = bare socks
  public hasLeftArm: boolean = true;
  public hasRightArm: boolean = true;
  public isManningGun: boolean = false;
  public inTrenchBed: boolean = false;

  // Corpse persistence (horde mode)
  public corpseTimer: number = 0;
  public snowAccum: number = 0;

  // Position and Physics
  public targetX: number;
  public targetY: number;
  public vx: number = 0;
  public vy: number = 0;
  public speed: number = 140;
  public baseSpeed: number = 140;
  public onIce: boolean = false;

  // Stun
  public stunTimer: number = 0;
  public readonly stunDuration: number = 1.5; // 1.5s stun on hit

  // Throw Charging
  public chargePower: number = 0;
  public chargeDuration: number = 0.75;
  public aimTarget: Vector2D | null = null;

  // Power-ups & Special Abilities
  public activePowerup: PowerUpType | null = null;
  public shieldHp: number = 0;

  // Speech Barks
  public speechText: string | null = null;
  public speechTimer: number = 0;

  // Auto-fading HP bar timer (activates on hit) & footstep accumulator
  public hpBarTimer: number = 0;
  public stepDistAccum: number = 0;

  public walkAnim: number = 0;
  public readonly radius: number = 15;

  constructor(
    public readonly id: number,
    public readonly team: Team,
    public x: number,
    public y: number
  ) {
    this.hp = this.maxHp;
    this.targetX = x;
    this.targetY = y;
    this.facing = team === 'player' ? 1 : -1;
  }

  public get isAlive(): boolean {
    return this.hp > 0 && this.state !== UnitState.KnockedOut;
  }

  public get canAct(): boolean {
    return this.isAlive && this.state !== UnitState.Stunned;
  }

  public say(text: string, duration: number = 1.8): void {
    this.speechText = text;
    this.speechTimer = duration;
  }

  public applyPowerUp(type: PowerUpType): void {
    this.activePowerup = type;
    if (type === 'snow_shield') {
      this.shieldHp = 1;
      this.say('🛡️ Shield Active!', 2.0);
    } else if (type === 'mega_snowball') {
      this.say('💥 Mega Snowball ready!', 2.0);
    } else if (type === 'tri_shot') {
      this.say('🏹 Tri-Shot ready!', 2.0);
    }
  }

  public moveTo(tx: number, ty: number): void {
    if (!this.canAct) return;
    this.targetX = tx;
    this.targetY = ty;
    this.state = UnitState.Moving;
    if (tx > this.x + 2) this.facing = 1;
    else if (tx < this.x - 2) this.facing = -1;
  }

  public setPosition(px: number, py: number): void {
    if (!this.canAct) return;
    if (px > this.x + 2) this.facing = 1;
    else if (px < this.x - 2) this.facing = -1;
    this.x = px;
    this.y = py;
    this.targetX = px;
    this.targetY = py;
    this.vx = 0;
    this.vy = 0;
    this.state = UnitState.Moving;
  }

  public startCharge(aimPos: Vector2D): void {
    if (!this.canAct) return;
    this.state = UnitState.Charging;
    this.chargePower = 0.2;
    this.aimTarget = aimPos;
    this.facing = aimPos.x >= this.x ? 1 : -1;
  }

  public updateCharge(aimPos: Vector2D, dt: number): void {
    if (this.state !== UnitState.Charging) return;
    this.aimTarget = aimPos;
    this.facing = aimPos.x >= this.x ? 1 : -1;
    this.chargePower = Math.min(1.0, this.chargePower + dt / this.chargeDuration);
  }

  public releaseCharge(): { targetPos: Vector2D; power: number; powerup: PowerUpType | null } | null {
    if (this.state !== UnitState.Charging || !this.aimTarget) {
      if (this.state === UnitState.Charging) this.state = UnitState.Idle;
      return null;
    }

    const power = Math.max(0.4, this.chargePower);
    const targetPos = { ...this.aimTarget };
    const powerup = this.activePowerup;

    // Consume offensive powerup on release
    if (this.activePowerup === 'mega_snowball' || this.activePowerup === 'tri_shot') {
      this.activePowerup = null;
    }

    this.state = UnitState.Idle;
    this.chargePower = 0;
    this.aimTarget = null;

    return { targetPos, power, powerup };
  }

  public takeHit(damage: number = 1): HitResult {
    const emptyRes: HitResult = {
      stunned: false,
      knockedOut: false,
      absorbedByShield: false,
      lostHat: false,
      lostBootSide: null,
      lostArmSide: null
    };

    if (!this.isAlive) return emptyRes;

    // 1. Snow Shield absorption
    if (this.shieldHp > 0) {
      this.shieldHp = 0;
      this.activePowerup = null;
      this.say('🛡️ Shield Broke!', 1.4);
      return { ...emptyRes, absorbedByShield: true };
    }

    this.hp -= damage;
    this.hpBarTimer = 3.2; // Show auto-fading HP bar after hit
    this.chargePower = 0;
    this.aimTarget = null;

    let lostHat = false;
    let lostBootSide: 'left' | 'right' | null = null;
    let lostArmSide: 'left' | 'right' | null = null;

    const isKnockout = this.hp <= 0;
    const isHeavyHit = damage >= 2;

    // 2. Chance-based Hat Detachment (High ~35% on hit, 100% on heavy hit or knockout)
    if (this.hasHat) {
      if (isKnockout || isHeavyHit || Math.random() < 0.38) {
        this.hasHat = false;
        lostHat = true;
      }
    }

    // 3. Chance-based Boot Detachment (~20% on hit, ~65% on heavy/knockout)
    if (this.bootsCount > 0) {
      if (isKnockout || (isHeavyHit && Math.random() < 0.65) || Math.random() < 0.22) {
        lostBootSide = this.bootsCount === 2 ? 'right' : 'left';
        this.bootsCount--;
        // Update speed penalty: 25% slower if missing 1 boot, 42% if missing both
        this.speed = this.bootsCount === 1 ? this.baseSpeed * 0.75 : this.baseSpeed * 0.58;
      }
    }

    // 4. Detachable Arm (Cartoon / Snowman Stick/Mitten Style)
    // Only on knockout or ultra-heavy hit (cannon blast / close-range burst)
    if (isKnockout || (isHeavyHit && Math.random() < 0.35)) {
      if (this.hasRightArm && (isKnockout ? Math.random() < 0.8 : Math.random() < 0.4)) {
        this.hasRightArm = false;
        lostArmSide = 'right';
        this.chargeDuration = 1.05; // slower one-handed throw
      } else if (this.hasLeftArm && isKnockout && Math.random() < 0.5) {
        this.hasLeftArm = false;
        lostArmSide = 'left';
        this.chargeDuration = 1.05;
      }
    }

    if (isKnockout) {
      this.hp = 0;
      this.state = UnitState.KnockedOut;
      this.isManningGun = false;
      this.say('💀 Frozen!', 1.6);
      return {
        stunned: false,
        knockedOut: true,
        absorbedByShield: false,
        lostHat,
        lostBootSide,
        lostArmSide
      };
    }

    // 1.5s stun on hit
    this.state = UnitState.Stunned;
    this.stunTimer = this.stunDuration;
    this.isManningGun = false;
    return {
      stunned: true,
      knockedOut: false,
      absorbedByShield: false,
      lostHat,
      lostBootSide,
      lostArmSide
    };
  }

  public update(dt: number, obstacles: Obstacle[], mapW: number, mapH: number, iceBounds?: { cx: number; cy: number; rx: number; ry: number }): void {
    if (this.state === UnitState.KnockedOut) return;

    // Check Ice Surface
    if (iceBounds) {
      const dx = (this.x - iceBounds.cx) / iceBounds.rx;
      const dy = (this.y - iceBounds.cy) / iceBounds.ry;
      this.onIce = dx * dx + dy * dy < 1;
    } else {
      this.onIce = false;
    }

    // Speech timer countdown
    if (this.speechTimer > 0) {
      this.speechTimer -= dt;
      if (this.speechTimer <= 0) this.speechText = null;
    }

    // Auto-fading HP bar countdown
    if (this.hpBarTimer > 0) {
      this.hpBarTimer = Math.max(0, this.hpBarTimer - dt);
    }

    // Stun countdown
    if (this.state === UnitState.Stunned) {
      this.stunTimer -= dt;
      this.vx *= 0.85;
      this.vy *= 0.85;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (this.stunTimer <= 0) {
        this.stunTimer = 0;
        this.state = UnitState.Idle;
      }
      return;
    }

    // Moving with surface physics
    const friction = this.onIce ? 0.96 : 0.82;
    const maxSpeed = this.onIce ? 190 : this.speed;

    if (this.state === UnitState.Moving) {
      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 4) {
        if (!this.onIce) {
          this.x = this.targetX;
          this.y = this.targetY;
          this.vx = 0;
          this.vy = 0;
          this.state = UnitState.Idle;
        } else {
          // Slow slide to a stop on ice
          this.vx *= friction;
          this.vy *= friction;
          if (Math.hypot(this.vx, this.vy) < 8) {
            this.state = UnitState.Idle;
          }
        }
      } else {
        const nx = dx / dist;
        const ny = dy / dist;
        if (this.onIce) {
          // Glide momentum acceleration
          this.vx += nx * maxSpeed * 2.5 * dt;
          this.vy += ny * maxSpeed * 2.5 * dt;
          const v = Math.hypot(this.vx, this.vy);
          if (v > maxSpeed) {
            this.vx = (this.vx / v) * maxSpeed;
            this.vy = (this.vy / v) * maxSpeed;
          }
        } else {
          this.vx = nx * maxSpeed;
          this.vy = ny * maxSpeed;
        }

        this.walkAnim += dt;
        if (dx > 2) this.facing = 1;
        else if (dx < -2) this.facing = -1;
      }
    } else {
      // Idle friction decay
      this.vx *= friction;
      this.vy *= friction;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Resolve Obstacle Collisions
    for (const obs of obstacles) {
      if (obs.destroyed) continue;
      const resolved = obs.resolveUnitCollision(this.x, this.y, this.radius);
      if (resolved.x !== this.x || resolved.y !== this.y) {
        this.x = resolved.x;
        this.y = resolved.y;
        this.vx *= 0.3;
        this.vy *= 0.3;
      }
    }

    // Keep inside map bounds
    this.x = Math.max(this.radius + 4, Math.min(mapW - this.radius - 4, this.x));
    this.y = Math.max(this.radius + 4, Math.min(mapH - this.radius - 4, this.y));
  }
}
