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
  public maxHp: number = 100;
  public state: UnitState = UnitState.Idle;
  public facing: number = 1; // 1 = right, -1 = left
  public isBot: boolean = false;
  public difficulty: AIDifficulty = 'normal';
  public role?: AIRole;

  // Equipment & Funny Hazard States
  public hasHat: boolean = true;
  public bootsCount: number = 2; // 2 = both boots, 1 = missing one (hops at half speed!), 0 = bare socks
  public hasLeftArm: boolean = true;
  public hasRightArm: boolean = true;
  public isManningGun: boolean = false;
  public inTrenchBed: boolean = false;
  public inSnowDrift: boolean = false;
  public driftCheckTimer: number = 0;
  public isTripped: boolean = false;
  public isCrawling: boolean = false;

  // Catapult Airborne Launch State
  public flight: {
    sx: number;
    sy: number;
    ex: number;
    ey: number;
    t: number;
    duration: number;
    maxH: number;
  } | null = null;
  public flightZ: number = 0;
  public flightAngle: number = 0;
  public justLandedCatapult: boolean = false;
  public catapultCooldown: number = 0;

  // Medic Ability Cooldowns
  public medicHealCooldown: number = 0;
  public medicCampfireCooldown: number = 0;

  // Corpse persistence (horde mode)
  public corpseTimer: number = 0;
  public snowAccum: number = 0;

  // Position and Physics
  public targetX: number;
  public targetY: number;
  public vx: number = 0;
  public vy: number = 0;
  public speed: number = 155;
  public baseSpeed: number = 155;
  public onIce: boolean = false;

  // Stun
  public stunTimer: number = 0;
  public readonly stunDuration: number = 0.85;

  // Throw Charging (1.0s full charge for RMB high-arc throw)
  public chargePower: number = 0;
  public chargeDuration: number = 1.0;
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
    return this.isAlive && this.state !== UnitState.Stunned && this.state !== UnitState.Airborne;
  }

  public get effectiveSpeed(): number {
    let spd = this.baseSpeed;
    if (this.bootsCount === 1) spd *= 0.5;       // Hopping on one foot at half speed!
    else if (this.bootsCount === 0) spd *= 0.42;
    if (this.inSnowDrift) spd *= 0.62;           // Deep snow drift drag
    if (this.isCrawling) spd *= 0.42;            // Wounded crawl speed
    return spd;
  }

  public syncCrawlingState(): void {
    if (!this.isAlive) {
      this.isCrawling = false;
      return;
    }
    this.isCrawling = this.hp > 0 && this.hp < this.maxHp * 0.2;
    if (this.isCrawling && this.state === UnitState.Idle) {
      this.state = UnitState.Crawling;
    } else if (!this.isCrawling && this.state === UnitState.Crawling) {
      this.state = UnitState.Idle;
    }
  }

  public heal(amount: number): number {
    if (!this.isAlive) return 0;
    const prev = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.hpBarTimer = 3.2;
    this.isTripped = false;
    // Immediately end crawling & freezing/stunned states if healed!
    if (this.state === UnitState.Stunned) {
      this.stunTimer = 0;
      this.state = UnitState.Idle;
    }
    this.syncCrawlingState();
    return Math.round(this.hp - prev);
  }

  public trip(duration: number = 1.2): void {
    if (!this.isAlive || this.state === UnitState.Airborne) return;
    this.state = UnitState.Stunned;
    this.stunTimer = duration;
    this.isTripped = true;
    this.chargePower = 0;
    this.aimTarget = null;
    this.vx *= 0.35;
    this.vy *= 0.35;
    this.say('Ой! Спіткнувся!', 1.3);
  }

  public loseBoot(): boolean {
    if (this.bootsCount <= 1) return false;
    this.bootsCount = 1;
    this.speed = this.effectiveSpeed;
    this.say('👢 Загубив чобіт!', 1.5);
    return true;
  }

  public pickupBoot(): void {
    if (this.bootsCount >= 2) return;
    this.bootsCount = 2;
    this.speed = this.effectiveSpeed;
    this.say('👢 Чобіт знайдено!', 1.4);
  }

  public launchViaCatapult(targetX: number, targetY: number): void {
    if (!this.isAlive || this.state === UnitState.Airborne) return;
    this.state = UnitState.Airborne;
    this.isTripped = false;
    this.chargePower = 0;
    this.aimTarget = null;
    this.facing = targetX >= this.x ? 1 : -1;
    this.flight = {
      sx: this.x,
      sy: this.y,
      ex: targetX,
      ey: targetY,
      t: 0,
      duration: 1.05,
      maxH: 235
    };
    this.flightZ = 0;
    this.flightAngle = 0;
    this.catapultCooldown = 3.5;
    this.say('🚀 ПОЛЕТІЛИ!!', 1.4);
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
    this.chargePower = 0.05;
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
      if (this.state === UnitState.Charging) this.state = this.isCrawling ? UnitState.Crawling : UnitState.Idle;
      return null;
    }

    const power = Math.max(0.25, this.chargePower);
    const targetPos = { ...this.aimTarget };
    const powerup = this.activePowerup;

    // Consume offensive powerup on release
    if (this.activePowerup === 'mega_snowball' || this.activePowerup === 'tri_shot') {
      this.activePowerup = null;
    }

    this.state = this.isCrawling ? UnitState.Crawling : UnitState.Idle;
    this.chargePower = 0;
    this.aimTarget = null;

    return { targetPos, power, powerup };
  }

  public takeHit(damage: number = 15, knockVx: number = 0, knockVy: number = 0): HitResult {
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
      this.say('🛡️ Щит розбито!', 1.4);
      return { ...emptyRes, absorbedByShield: true };
    }

    this.hp -= damage;
    this.hpBarTimer = 3.5; // Show auto-fading HP bar after hit

    let lostHat = false;
    let lostBootSide: 'left' | 'right' | null = null;
    let lostArmSide: 'left' | 'right' | null = null;

    const isKnockout = this.hp <= 0;
    const isHeavyHit = damage >= 35;

    // 2. Chance-based Hat Detachment
    if (this.hasHat) {
      if (isKnockout || (isHeavyHit && Math.random() < 0.75) || Math.random() < 0.16) {
        this.hasHat = false;
        lostHat = true;
      }
    }

    // 3. Chance-based Boot Detachment on heavy hit or knockout
    if (this.bootsCount > 0) {
      if (isKnockout || (isHeavyHit && Math.random() < 0.35)) {
        lostBootSide = this.bootsCount === 2 ? 'right' : 'left';
        this.bootsCount--;
        this.speed = this.effectiveSpeed;
      }
    }

    // 4. Detachable Arm on knockout
    if (isKnockout) {
      if (this.hasRightArm && Math.random() < 0.7) {
        this.hasRightArm = false;
        lostArmSide = 'right';
      } else if (this.hasLeftArm && Math.random() < 0.4) {
        this.hasLeftArm = false;
        lostArmSide = 'left';
      }
    }

    if (isKnockout) {
      this.hp = 0;
      this.isCrawling = false;
      this.isTripped = false;
      this.state = UnitState.KnockedOut;
      this.isManningGun = false;
      this.chargePower = 0;
      this.aimTarget = null;
      this.say('❄️ Нокаут!', 1.6);
      return {
        stunned: false,
        knockedOut: true,
        absorbedByShield: false,
        lostHat,
        lostBootSide,
        lostArmSide
      };
    }

    this.syncCrawlingState();

    // Heavy RMB hit: strong knockback + brief stun (0.75s)
    // Light LMB hit: NO knockback, NO stun interruption (keeps gameplay snappy!)
    if (isHeavyHit || Math.hypot(knockVx, knockVy) > 10) {
      this.chargePower = 0;
      this.aimTarget = null;
      this.vx = knockVx;
      this.vy = knockVy;
      this.state = UnitState.Stunned;
      this.stunTimer = 0.75;
      this.isTripped = false;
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

    return {
      stunned: false,
      knockedOut: false,
      absorbedByShield: false,
      lostHat,
      lostBootSide,
      lostArmSide
    };
  }

  public update(dt: number, obstacles: Obstacle[], mapW: number, mapH: number, iceBounds?: { cx: number; cy: number; rx: number; ry: number }): void {
    if (this.state === UnitState.KnockedOut) return;

    this.justLandedCatapult = false;
    if (this.catapultCooldown > 0) this.catapultCooldown = Math.max(0, this.catapultCooldown - dt);
    if (this.medicHealCooldown > 0) this.medicHealCooldown = Math.max(0, this.medicHealCooldown - dt);
    if (this.medicCampfireCooldown > 0) this.medicCampfireCooldown = Math.max(0, this.medicCampfireCooldown - dt);

    // Speech timer countdown
    if (this.speechTimer > 0) {
      this.speechTimer -= dt;
      if (this.speechTimer <= 0) this.speechText = null;
    }

    // Auto-fading HP bar countdown
    if (this.hpBarTimer > 0) {
      this.hpBarTimer = Math.max(0, this.hpBarTimer - dt);
    }

    // Catapult Airborne Cartoon Parabolic Flight
    if (this.state === UnitState.Airborne && this.flight) {
      this.flight.t += dt / this.flight.duration;
      const t = Math.min(1, this.flight.t);
      this.x = this.flight.sx + (this.flight.ex - this.flight.sx) * t;
      this.y = this.flight.sy + (this.flight.ey - this.flight.sy) * t;
      this.flightZ = this.flight.maxH * 4 * t * (1 - t);
      this.flightAngle += dt * 11 * this.facing;
      this.targetX = this.x;
      this.targetY = this.y;

      if (this.flight.t >= 1) {
        this.flight = null;
        this.flightZ = 0;
        this.flightAngle = 0;
        this.vx = 0;
        this.vy = 0;
        this.state = UnitState.Stunned;
        this.stunTimer = 1.0; // 1.0s dizzy stars upon landing in snow mound!
        this.isTripped = true;
        this.justLandedCatapult = true;
        this.say('⭐ Ого посадка!', 1.2);
      }
      return;
    }

    // Check Ice Surface
    if (iceBounds) {
      const dx = (this.x - iceBounds.cx) / iceBounds.rx;
      const dy = (this.y - iceBounds.cy) / iceBounds.ry;
      this.onIce = dx * dx + dy * dy < 1;
    } else {
      this.onIce = false;
    }

    this.syncCrawlingState();
    this.speed = this.effectiveSpeed;

    // Stun / Knockback / Tripped countdown
    if (this.state === UnitState.Stunned) {
      this.stunTimer -= dt;
      this.vx *= 0.86;
      this.vy *= 0.86;
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      for (const obs of obstacles) {
        if (obs.destroyed) continue;
        const resolved = obs.resolveUnitCollision(this.x, this.y, this.radius);
        this.x = resolved.x;
        this.y = resolved.y;
      }
      this.x = Math.max(this.radius + 4, Math.min(mapW - this.radius - 4, this.x));
      this.y = Math.max(this.radius + 4, Math.min(mapH - this.radius - 4, this.y));

      if (this.stunTimer <= 0) {
        this.stunTimer = 0;
        this.isTripped = false;
        this.state = this.isCrawling ? UnitState.Crawling : UnitState.Idle;
      }
      return;
    }

    // Moving with surface physics
    const friction = this.onIce ? 0.96 : 0.82;
    const maxSpeed = this.onIce ? Math.max(this.speed * 1.15, 130) : this.speed;

    if (this.state === UnitState.Moving || this.state === UnitState.Crawling) {
      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 4) {
        if (!this.onIce) {
          this.x = this.targetX;
          this.y = this.targetY;
          this.vx = 0;
          this.vy = 0;
          if (!this.isCrawling) this.state = UnitState.Idle;
        } else {
          this.vx *= friction;
          this.vy *= friction;
          if (Math.hypot(this.vx, this.vy) < 8 && !this.isCrawling) {
            this.state = UnitState.Idle;
          }
        }
      } else {
        const nx = dx / dist;
        const ny = dy / dist;
        if (this.onIce) {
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
        // When crawling backwards toward friendly cover, keep facing enemies!
        if (!this.isCrawling) {
          if (dx > 2) this.facing = 1;
          else if (dx < -2) this.facing = -1;
        }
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
