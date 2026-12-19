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
  injury?: 'leg' | 'arm' | null;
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

  // Defensive Mechanics: Ice/Sled Shield (Space/Shift), Snow Wall (C), Slippery Ice (X), Tactical Cover Crouch
  public isShielding: boolean = false;
  public isCrouching: boolean = false;
  public shieldAimAngle: number = 0;
  public sledShieldHp: number = 2;
  public sledShieldCooldown: number = 0;

  public buildWallTimer: number = 0;
  public readonly buildWallDuration: number = 1.5;
  public buildWallTarget: Vector2D | null = null;
  public justFinishedWall: Vector2D | null = null;

  public slipTimer: number = 0;
  public slipVx: number = 0;
  public slipVy: number = 0;
  public justCrashedSlip: boolean = false;

  // Frost-Screen Blinder (RMB Mortar hit 1.5s / Face-Wash 2.0s) & Earmuff 1-Hit Shield Buff
  public frostBlindTimer: number = 0;
  public hasEarmuffBuff: boolean = false;

  // Close-Combat Mechanics (Shove/Tackle & Snow Face-Wash) + Near-Miss Splash Slowdown
  public shoveCooldown: number = 0;
  public faceWashTimer: number = 0;
  public faceWashCooldown: number = 0;
  public splashSlowTimer: number = 0;

  // Velocity Balance Constant: strictly clamped to 3.2 px/frame @ 60fps = 192 px/sec
  public static readonly MAX_SPEED_PX_PER_SEC: number = 192;

  // Active Tactical Ability Cooldowns
  public boulderCooldown: number = 0;   // Q key (12s)
  public icePatchCooldown: number = 0;  // X key (8s)
  public thermosCooldown: number = 0;   // F key (5s)

  // Localized Limb Injuries (28% chance on hit):
  // - Leg Injury: -60% movement speed for 4.0s
  // - Arm Injury: cannot throw snowballs for 3.5s
  public legInjuryTimer: number = 0;
  public armInjuryTimer: number = 0;

  // Staggered Swarm AI throw timer (0.5-2.0s jitter for large battles)
  public swarmThrowTimer: number = 0.5 + Math.random() * 1.8;

  // Co-op Human Hero Slot (1=Gold, 2=Cyan, 3=Lime) & Display Nickname
  public playerSlot?: 1 | 2 | 3;
  public playerNick?: string;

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
    return (
      this.isAlive &&
      this.state !== UnitState.Stunned &&
      this.state !== UnitState.Airborne &&
      this.slipTimer <= 0 &&
      this.faceWashTimer <= 0
    );
  }

  public get isSlipping(): boolean {
    return this.slipTimer > 0;
  }

  public get buildWallProgress(): number {
    if (this.buildWallTimer <= 0) return 0;
    return Math.max(0, Math.min(1, 1 - this.buildWallTimer / this.buildWallDuration));
  }

  public get hasLegInjury(): boolean {
    return this.legInjuryTimer > 0;
  }

  public get hasArmInjury(): boolean {
    return this.armInjuryTimer > 0;
  }

  public get canThrow(): boolean {
    return this.canAct && !this.hasArmInjury;
  }

  /**
   * Effective vertical hitbox height against incoming snowballs.
   * Crouching behind cover reduces hitbox height by 40% (44px -> 26.4px).
   */
  public get hitboxHeight(): number {
    return this.isCrouching ? 44 * 0.6 : 44;
  }

  public inflictLegInjury(duration: number = 4.0): void {
    this.legInjuryTimer = Math.max(this.legInjuryTimer, duration);
    this.speed = this.effectiveSpeed;
    this.say('🦶 Нога підвернулась!', 1.4);
  }

  public inflictArmInjury(duration: number = 3.5): void {
    this.armInjuryTimer = Math.max(this.armInjuryTimer, duration);
    if (this.state === UnitState.Charging) {
      this.chargePower = 0;
      this.aimTarget = null;
      this.state = this.isCrawling ? UnitState.Crawling : UnitState.Idle;
    }
    this.say('❄️ Рука замерзла!', 1.4);
  }

  public cureInjuries(): void {
    this.legInjuryTimer = 0;
    this.armInjuryTimer = 0;
    this.speed = this.effectiveSpeed;
  }

  public get effectiveSpeed(): number {
    let spd = Math.min(this.baseSpeed, Unit.MAX_SPEED_PX_PER_SEC);
    if (this.bootsCount === 1) spd *= 0.5;       // Hopping on one foot at half speed!
    else if (this.bootsCount === 0) spd *= 0.42;
    if (this.hasLegInjury) spd *= 0.4;           // Localized Leg Injury: -60% speed for 4s!
    if (this.splashSlowTimer > 0) spd *= 0.72;   // Snowball near-miss splash slowdown!
    if (this.inSnowDrift) spd *= 0.62;           // Deep snow drift drag
    if (this.isCrawling) spd *= 0.42;            // Wounded crawl speed
    if (this.isShielding) spd *= 0.5;            // 50% speed drop while holding Ice/Sled Shield
    if (this.buildWallTimer > 0) spd *= 0.15;    // Nearly stationary while digging snow wall
    return Math.min(Unit.MAX_SPEED_PX_PER_SEC, spd);
  }

  public setShieldState(active: boolean, aimX: number, aimY: number): void {
    if (!active || !this.canAct || this.sledShieldCooldown > 0 || this.sledShieldHp <= 0 || this.buildWallTimer > 0) {
      this.isShielding = false;
      return;
    }
    this.isShielding = true;
    this.shieldAimAngle = Math.atan2(aimY - this.y, aimX - this.x);
    this.facing = aimX >= this.x ? 1 : -1;
  }

  public tryAbsorbWithSledShield(): 'none' | 'blocked' | 'shattered' {
    if (!this.isShielding || this.sledShieldCooldown > 0 || this.sledShieldHp <= 0) {
      return 'none';
    }
    this.sledShieldHp--;
    if (this.sledShieldHp <= 0) {
      this.sledShieldHp = 0;
      this.isShielding = false;
      this.sledShieldCooldown = 10.0; // 10-second cooldown after shattering!
      this.say('💥 Щит розбито!', 1.4);
      return 'shattered';
    }
    this.say('🛡️ Заблоковано! (1/2)', 1.1);
    return 'blocked';
  }

  public startBuildWall(targetX: number, targetY: number): boolean {
    if (!this.canAct || this.buildWallTimer > 0 || this.isCrawling) return false;
    this.isShielding = false;
    this.buildWallTimer = this.buildWallDuration;
    this.buildWallTarget = { x: targetX, y: targetY };
    this.vx = 0;
    this.vy = 0;
    this.targetX = this.x;
    this.targetY = this.y;
    this.facing = targetX >= this.x ? 1 : -1;
    this.say('🧱 Будую стіну...', 1.4);
    return true;
  }

  public startSlip(dirX: number, dirY: number): void {
    if (!this.isAlive || this.state === UnitState.Airborne || this.slipTimer > 0) return;
    this.isShielding = false;
    this.buildWallTimer = 0;
    this.buildWallTarget = null;
    const len = Math.hypot(dirX, dirY) || 1;
    const slipSpeed = 295;
    this.slipVx = (dirX / len) * slipSpeed;
    this.slipVy = (dirY / len) * slipSpeed;
    this.slipTimer = 1.35;
    this.say('🧊 Ковзаю!!', 1.2);
  }

  public applyEarmuffBuff(): void {
    this.hasEarmuffBuff = true;
    this.shieldHp = Math.max(this.shieldHp, 1);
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
    // Medic thermos & campfire heal immediately cures active leg/arm injuries!
    this.cureInjuries();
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
    this.isCrouching = false;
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
    if (!this.canThrow) return;
    this.isCrouching = false;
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

    // 1. Snow Shield / Medic Earmuff 1-Hit Shield absorption
    if (this.shieldHp > 0 || this.hasEarmuffBuff) {
      this.shieldHp = 0;
      const wasEarmuff = this.hasEarmuffBuff;
      this.hasEarmuffBuff = false;
      if (this.activePowerup === 'snow_shield') this.activePowerup = null;
      this.say(wasEarmuff ? '🎧 Навушники врятували!' : '🛡️ Щит розбито!', 1.4);
      return { ...emptyRes, absorbedByShield: true };
    }

    // Taking a hit interrupts wall digging cast
    this.buildWallTimer = 0;
    this.buildWallTarget = null;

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

    // 28% chance on non-fatal snowball hit to trigger Localized Limb Injury (Leg 4s -60% speed OR Arm 3.5s no throw)
    let injury: 'leg' | 'arm' | null = null;
    if (Math.random() < 0.28) {
      if (Math.random() < 0.5) {
        this.inflictLegInjury(4.0);
        injury = 'leg';
      } else {
        this.inflictArmInjury(3.5);
        injury = 'arm';
      }
    }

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
        lostArmSide,
        injury
      };
    }

    return {
      stunned: false,
      knockedOut: false,
      absorbedByShield: false,
      lostHat,
      lostBootSide,
      lostArmSide,
      injury
    };
  }

  public update(dt: number, obstacles: Obstacle[], mapW: number, mapH: number, iceBounds?: { cx: number; cy: number; rx: number; ry: number }): void {
    if (this.state === UnitState.KnockedOut) return;

    this.justLandedCatapult = false;
    this.justFinishedWall = null;
    this.justCrashedSlip = false;
    if (this.catapultCooldown > 0) this.catapultCooldown = Math.max(0, this.catapultCooldown - dt);
    if (this.medicHealCooldown > 0) this.medicHealCooldown = Math.max(0, this.medicHealCooldown - dt);
    if (this.medicCampfireCooldown > 0) this.medicCampfireCooldown = Math.max(0, this.medicCampfireCooldown - dt);
    if (this.frostBlindTimer > 0) this.frostBlindTimer = Math.max(0, this.frostBlindTimer - dt);
    if (this.boulderCooldown > 0) this.boulderCooldown = Math.max(0, this.boulderCooldown - dt);
    if (this.icePatchCooldown > 0) this.icePatchCooldown = Math.max(0, this.icePatchCooldown - dt);
    if (this.thermosCooldown > 0) this.thermosCooldown = Math.max(0, this.thermosCooldown - dt);
    if (this.legInjuryTimer > 0) this.legInjuryTimer = Math.max(0, this.legInjuryTimer - dt);
    if (this.armInjuryTimer > 0) this.armInjuryTimer = Math.max(0, this.armInjuryTimer - dt);
    if (this.shoveCooldown > 0) this.shoveCooldown = Math.max(0, this.shoveCooldown - dt);
    if (this.faceWashCooldown > 0) this.faceWashCooldown = Math.max(0, this.faceWashCooldown - dt);
    if (this.splashSlowTimer > 0) this.splashSlowTimer = Math.max(0, this.splashSlowTimer - dt);

    // Snow Face-Wash 1.0s Takedown Animation -> blinds victim with frost for 2.0s!
    if (this.faceWashTimer > 0) {
      this.faceWashTimer = Math.max(0, this.faceWashTimer - dt);
      this.vx *= 0.78;
      this.vy *= 0.78;
      if (this.faceWashTimer <= 0) {
        this.frostBlindTimer = Math.max(this.frostBlindTimer, 2.0);
        this.say('🥶 Нічого не бачу!', 1.5);
      }
      return;
    }

    // Sled/Ice Shield 10s recharge timer
    if (this.sledShieldCooldown > 0) {
      this.sledShieldCooldown = Math.max(0, this.sledShieldCooldown - dt);
      if (this.sledShieldCooldown === 0) {
        this.sledShieldHp = 2;
      }
    }

    // Snow Wall Construction 1.5s cast timer (C key)
    if (this.buildWallTimer > 0) {
      this.buildWallTimer -= dt;
      if (this.buildWallTimer <= 0) {
        this.buildWallTimer = 0;
        if (this.buildWallTarget) {
          this.justFinishedWall = { ...this.buildWallTarget };
          this.buildWallTarget = null;
        }
      }
    }

    // Uncontrollable Slippery Ice Slide -> 1.0s Stun on hitting any obstacle or border!
    if (this.slipTimer > 0) {
      this.slipTimer -= dt;
      this.x += this.slipVx * dt;
      this.y += this.slipVy * dt;
      this.targetX = this.x;
      this.targetY = this.y;

      let crashed = false;
      for (const obs of obstacles) {
        if (obs.destroyed) continue;
        const resolved = obs.resolveUnitCollision(this.x, this.y, this.radius);
        if (resolved.x !== this.x || resolved.y !== this.y) {
          this.x = resolved.x;
          this.y = resolved.y;
          crashed = true;
        }
      }
      if (
        this.x <= this.radius + 6 ||
        this.x >= mapW - this.radius - 6 ||
        this.y <= this.radius + 6 ||
        this.y >= mapH - this.radius - 6
      ) {
        this.x = Math.max(this.radius + 6, Math.min(mapW - this.radius - 6, this.x));
        this.y = Math.max(this.radius + 6, Math.min(mapH - this.radius - 6, this.y));
        crashed = true;
      }

      if (crashed) {
        this.slipTimer = 0;
        this.slipVx = 0;
        this.slipVy = 0;
        this.justCrashedSlip = true;
        this.trip(1.0); // 1.0s stun upon crashing while slipping!
        this.say('💫 Бах об лід!', 1.2);
      } else if (this.slipTimer <= 0) {
        this.slipTimer = 0;
        this.slipVx = 0;
        this.slipVy = 0;
      }
      return;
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

    // Moving with Momentum / Inertia (0.25s friction curve prevents instant zig-zag dodging!)
    const friction = this.onIce ? 0.96 : Math.pow(0.08, dt / 0.25);
    const maxSpeed = Math.min(Unit.MAX_SPEED_PX_PER_SEC, this.onIce ? Math.max(this.speed * 1.1, 130) : this.speed);
    const inertiaRate = this.onIce ? Math.min(1, dt * 2.6) : Math.min(1, dt / 0.25);

    if (this.state === UnitState.Moving || this.state === UnitState.Crawling) {
      const dx = this.targetX - this.x;
      const dy = this.targetY - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 4) {
        this.vx *= friction;
        this.vy *= friction;
        if (Math.hypot(this.vx, this.vy) < 10) {
          this.vx = 0;
          this.vy = 0;
          if (!this.isCrawling) this.state = UnitState.Idle;
        }
      } else {
        const nx = dx / dist;
        const ny = dy / dist;
        const desiredVx = nx * maxSpeed;
        const desiredVy = ny * maxSpeed;

        // Smooth 0.25s momentum curve when accelerating or reversing direction
        this.vx += (desiredVx - this.vx) * inertiaRate;
        this.vy += (desiredVy - this.vy) * inertiaRate;

        const v = Math.hypot(this.vx, this.vy);
        if (v > maxSpeed) {
          this.vx = (this.vx / v) * maxSpeed;
          this.vy = (this.vy / v) * maxSpeed;
        }

        this.walkAnim += dt;
        // When crawling backwards toward friendly cover, keep facing enemies!
        if (!this.isCrawling) {
          if (dx > 2) this.facing = 1;
          else if (dx < -2) this.facing = -1;
        }
      }
    } else {
      // Smooth idle momentum decay (~0.25s slide to stop)
      this.vx *= friction;
      this.vy *= friction;
      if (Math.hypot(this.vx, this.vy) < 4) {
        this.vx = 0;
        this.vy = 0;
      }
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
