// === TACTICAL BOT AI CONTROLLER (LIVING SQUAD & UTILITY AI) ===
// Features Dynamic Squad Roles (Distractor/Pusher, Flanker, Support/Artillery),
// Utility AI Action Selection, Humanized Imperfections (Reaction Delay 120ms-250ms & FOV Limits),
// Juking / Feints, Suppression & Crossfire Synchronization, Dynamic Panic / Low-HP Defensive Kiting,
// and Vector-Based Predictive Aiming with Wind Compensation.

import { AIDifficulty, AIDifficultyParams, AIState, AIRole, Vector2D, UnitState } from '../types';
import { Unit } from '../entities/Unit';
import { Obstacle, Snowbank, StoneWall, Boulder, PineTree } from '../entities/Obstacle';
import { Snowball } from '../entities/Snowball';
import { PowerUp } from '../entities/PowerUp';
import { SnowBarrier } from '../entities/SnowBarrier';
import { MachineGunNest } from '../entities/MachineGunNest';

export const DIFFICULTY_CONFIG: Record<AIDifficulty, AIDifficultyParams> = {
  easy: {
    aimSpreadDeg: 35,
    predictiveAim: false,
    chargeDuration: 1.6,
    dodgeChance: 0.0,
    dodgeDelayMin: 0.35,
    dodgeDelayMax: 0.55,
    fovDegrees: 120,
    jukeChance: 0.0,
    repositionIntervalMin: 4.0,
    repositionIntervalMax: 5.0,
    aggression: 0.25,
    seekCoverChance: 0.2,
    anticipationChance: 0.0,
    powerupDesire: 0.2
  },
  normal: {
    aimSpreadDeg: 12,
    predictiveAim: true,
    chargeDuration: 1.1,
    dodgeChance: 0.5,
    dodgeDelayMin: 0.18,
    dodgeDelayMax: 0.26, // Humanized 180ms - 260ms reaction delay
    fovDegrees: 150,
    jukeChance: 0.25,
    repositionIntervalMin: 2.0,
    repositionIntervalMax: 3.0,
    aggression: 0.55,
    seekCoverChance: 0.7,
    anticipationChance: 0.4,
    powerupDesire: 0.65
  },
  hard: {
    aimSpreadDeg: 3.5,
    predictiveAim: true,
    chargeDuration: 0.58,
    dodgeChance: 0.85,
    dodgeDelayMin: 0.12,
    dodgeDelayMax: 0.22, // Humanized 120ms - 220ms reaction delay (no robotic 0ms insta-dodge!)
    fovDegrees: 170,
    jukeChance: 0.55,
    repositionIntervalMin: 1.0,
    repositionIntervalMax: 1.8,
    aggression: 0.9,
    seekCoverChance: 0.95,
    anticipationChance: 0.85,
    powerupDesire: 0.95
  }
};

interface CrossfireCallout {
  targetId: number;
  initiatorId: number;
  timeRemaining: number;
}

interface BotContext {
  state: AIState;
  role: AIRole;
  stateTimer: number;
  repositionTimer: number;
  assignedCover: Obstacle | null;
  targetPowerUp: PowerUp | null;
  flankSide: 'top' | 'bottom';
  pendingDodge: { delay: number; perpVec: Vector2D } | null;
  lastAnticipationCheck: number;
  // Juke / Feint state
  jukeTimer: number;
  strafeDir: number; // 1 or -1
  // Low-HP panic snapshot flag
  isKiting: boolean;
}

export class TacticalBotAI {
  public difficulty: AIDifficulty = 'normal';
  private botContexts: Map<number, BotContext> = new Map();
  private pendingCrossfire: CrossfireCallout | null = null;

  constructor(difficulty: AIDifficulty = 'normal') {
    this.difficulty = difficulty;
  }

  public setDifficulty(diff: AIDifficulty): void {
    this.difficulty = diff;
  }

  public reset(): void {
    this.botContexts.clear();
    this.pendingCrossfire = null;
  }

  /**
   * Retrieves or initializes the context for a bot, assigning a starting role
   */
  private getContext(bot: Unit, initialRole: AIRole): BotContext {
    let ctx = this.botContexts.get(bot.id);
    if (!ctx) {
      ctx = {
        state: 'SEEK_COVER',
        role: initialRole,
        stateTimer: 0,
        repositionTimer: 0.4 + Math.random() * 1.2,
        assignedCover: null,
        targetPowerUp: null,
        flankSide: Math.random() < 0.5 ? 'top' : 'bottom',
        pendingDodge: null,
        lastAnticipationCheck: 0,
        jukeTimer: 0.8 + Math.random() * 1.2,
        strafeDir: Math.random() < 0.5 ? 1 : -1,
        isKiting: false
      };
      this.botContexts.set(bot.id, ctx);
    }
    return ctx;
  }

  /**
   * Dynamic Squad Role Assignment:
   * When 2+ bots spawn or during combat, balances:
   * - 1 Distractor/Pusher: aggressive frontline presence, baits throws
   * - 1 Flanker: takes wide perimeter angles to shoot behind cover
   * - 1 Support/Artillery: backline high-arc predictive barrage
   * Dynamically reassigns if a distractor falls or takes critical damage (<30% HP)
   */
  private updateSquadRoles(bots: Unit[]): void {
    const aliveBots = bots.filter(b => b.isAlive);
    if (aliveBots.length === 0) return;

    // Preserve archetype roles (guardian, sniper, rusher, vanguard, engineer, rifleman, raider, medic)
    const isArchetype = (r?: AIRole) =>
      r === 'guardian' || r === 'sniper' || r === 'rusher' || r === 'vanguard' ||
      r === 'engineer' || r === 'rifleman' || r === 'raider' || r === 'medic';
    aliveBots.forEach(b => {
      if (b.role && isArchetype(b.role)) {
        const ctx = this.getContext(b, b.role);
        ctx.role = b.role;
      }
    });

    const tacticalBots = aliveBots.filter(b => !isArchetype(b.role));
    if (tacticalBots.length === 0) return;

    if (tacticalBots.length === 1) {
      const sole = tacticalBots[0];
      const ctx = this.getContext(sole, 'distractor');
      ctx.role = sole.hp <= sole.maxHp * 0.35 ? 'artillery' : 'distractor';
      sole.role = ctx.role;
      return;
    }

    // Sort alive bots: healthiest first, then by X position (frontmost to backmost)
    const sorted = [...tacticalBots].sort((a, b) => {
      if (b.hp !== a.hp) return b.hp - a.hp; // Healthy bots take frontline pusher role
      return a.team === 'enemy' ? a.x - b.x : b.x - a.x; // Closer to frontline
    });

    // Desired roles:
    // Bot 0 (healthiest / front): distractor
    // Bot 1: flanker
    // Bot 2 (or more): artillery
    const rolePlan: AIRole[] = ['distractor', 'flanker', 'artillery'];

    sorted.forEach((bot, idx) => {
      let desiredRole = rolePlan[Math.min(idx, rolePlan.length - 1)];

      // Injured bot (<35% HP) must NOT be distractor, should fall back to artillery/support
      if (bot.hp <= bot.maxHp * 0.35) {
        desiredRole = 'artillery';
      }

      const ctx = this.getContext(bot, desiredRole);
      if (ctx.role !== desiredRole) {
        // Role transition bark
        if (desiredRole === 'distractor' && ctx.role !== 'distractor') {
          bot.say('⚡ Taking the lead!', 1.4);
        } else if (desiredRole === 'flanker' && ctx.role !== 'flanker') {
          bot.say('🗡️ Moving to flank!', 1.4);
        } else if (bot.hp <= bot.maxHp * 0.35 && ctx.role !== 'artillery') {
          bot.say('🛡️ Falling back!', 1.4);
        }
        ctx.role = desiredRole;
      }
      bot.role = ctx.role;
    });
  }

  public update(
    dt: number,
    bots: Unit[],
    enemyUnits: Unit[],
    obstacles: Obstacle[],
    snowballs: Snowball[],
    mapW: number,
    mapH: number,
    onThrow: (shooter: Unit, targetX: number, targetY: number, power: number) => void,
    powerups: PowerUp[] = [],
    windSpeed: number = 0,
    barriers: SnowBarrier[] = [],
    nests: MachineGunNest[] = [],
    allies: Unit[] = [],
    onMedicHeal?: (medic: Unit, targetX: number, targetY: number) => void,
    onMedicIcePatch?: (medic: Unit) => void
  ): void {
    // Disguised enemies hiding inside hollow snowmen are completely hidden from line-of-sight!
    const aliveTargets = enemyUnits.filter(u => u.isAlive && !u.isDisguised);
    if (aliveTargets.length === 0) return;

    const params = DIFFICULTY_CONFIG[this.difficulty];

    // 1. Maintain Dynamic Squad Roles
    this.updateSquadRoles(bots);

    // 2. Update crossfire timer
    if (this.pendingCrossfire) {
      this.pendingCrossfire.timeRemaining -= dt;
      if (this.pendingCrossfire.timeRemaining <= 0) {
        this.pendingCrossfire = null;
      }
    }

    // 3. Shared Squad Focus Target (e.g. low-HP or stunned enemy)
    const squadFocusTarget = this.selectSquadFocusTarget(bots, aliveTargets);

    bots.forEach((bot) => {
      if (!bot.canAct) return;

      const ctx = this.getContext(bot, bot.role || 'distractor');
      ctx.stateTimer += dt;
      ctx.repositionTimer -= dt;
      ctx.lastAnticipationCheck += dt;
      ctx.jukeTimer -= dt;

      // 3b. Wounded Crawl (< 20% HP): Slowly crawl backwards toward friendly cover!
      if (bot.isCrawling) {
        ctx.state = 'CRAWL_BACK';
        const safeX = bot.team === 'player' ? 165 : mapW - 165;
        const safeY = Math.max(90, Math.min(mapH - 90, bot.y));
        bot.targetX = safeX;
        bot.targetY = safeY;
        bot.state = UnitState.Crawling;
        // Keep facing toward enemies while crawling backwards!
        bot.facing = bot.team === 'player' ? 1 : -1;
        return;
      }

      // 3c. Combat Medic AI: Approach wounded/crawling teammates & toss hot thermoses (+35 HP + Earmuff shield)
      // Also drops defensive Slippery Ice Patches when enemies push close!
      if (ctx.role === 'medic' && onMedicHeal) {
        if (onMedicIcePatch && bot.icePatchCooldown <= 0) {
          const closeEnemy = aliveTargets.find(e => Math.hypot(e.x - bot.x, e.y - bot.y) < 210);
          if (closeEnemy) {
            bot.icePatchCooldown = 11.0;
            onMedicIcePatch(bot);
          }
        }

        const friendlySquad = (allies.length > 0 ? allies : bots).filter(a => a.isAlive && a.team === bot.team);
        const wounded = friendlySquad
          .filter(a => a.id !== bot.id && (a.hp < a.maxHp * 0.92 || a.hasLegInjury || a.hasArmInjury))
          .sort((a, b) => {
            if (a.isCrawling !== b.isCrawling) return a.isCrawling ? -1 : 1;
            const aInj = a.hasLegInjury || a.hasArmInjury ? 1 : 0;
            const bInj = b.hasLegInjury || b.hasArmInjury ? 1 : 0;
            if (aInj !== bInj) return bInj - aInj;
            return (a.hp / a.maxHp) - (b.hp / b.maxHp);
          });

        if (wounded.length > 0) {
          const patient = wounded[0];
          const dist = Math.hypot(patient.x - bot.x, patient.y - bot.y);
          ctx.state = 'HEAL_ALLY';

          if (dist > 255) {
            bot.moveTo(
              patient.x + (bot.team === 'player' ? -60 : 60),
              patient.y
            );
          } else {
            bot.facing = patient.x >= bot.x ? 1 : -1;
            if (bot.medicHealCooldown <= 0) {
              bot.medicHealCooldown = 2.8;
              onMedicHeal(bot, patient.x, patient.y);
              bot.say('☕ Гарячий термос!', 1.3);
            } else if (dist > 140) {
              bot.moveTo(patient.x + (bot.team === 'player' ? -45 : 45), patient.y);
            }
          }
          return;
        }
      }

      // 4. Juking / Feint System (Direction Reversal or Sidestep Tap)
      this.evaluateJuking(dt, bot, ctx, params);

      // 5. Humanized Reactive Dodge (with 120ms-250ms reaction delay & FOV check)
      this.evaluateDodge(dt, bot, ctx, snowballs, params);

      // If actively dodging, bot is executing quick evasion movement
      if (ctx.state === 'DODGE') {
        if (ctx.stateTimer > 0.42) {
          ctx.state = 'SEEK_COVER';
          ctx.stateTimer = 0;
        }
        return;
      }

      // 6. Threat Anticipation: detect when an enemy aims at this bot
      if (ctx.lastAnticipationCheck > 0.22) {
        ctx.lastAnticipationCheck = 0;
        this.evaluateAnticipation(bot, ctx, aliveTargets, params);
      }

      // 7. Unit Charging / Throw State (immediately cancelled if unit has localized Arm Injury!)
      if (bot.state === UnitState.Charging) {
        if (!bot.canThrow) {
          bot.chargePower = 0;
          bot.aimTarget = null;
          bot.state = UnitState.Idle;
        } else {
          this.handleChargingState(dt, bot, ctx, params, onThrow);
          return;
        }
      }

      // 8. Low-HP Panic & Kiting (<35% HP)
      if (bot.hp <= bot.maxHp * 0.35) {
        ctx.isKiting = true;
        if (ctx.state !== 'RETREAT' && ctx.state !== 'GET_POWERUP') {
          ctx.state = 'RETREAT';
          ctx.stateTimer = 0;
          if (Math.random() < 0.25) bot.say('Falling back to cover!', 1.3);
        }
      } else {
        ctx.isKiting = false;
      }

      // 9. Cover Health Check (if assigned cover broken, immediately relocate)
      if (ctx.assignedCover && ctx.assignedCover.destroyed) {
        ctx.assignedCover = null;
        if (Math.random() < 0.5) bot.say('🏃 Cover lost!', 1.3);
        ctx.state = 'RETREAT';
        ctx.stateTimer = 0;
      }

      // 9b. Engineer Role: Active barrier & machine gun maintenance in trench
      if (ctx.role === 'engineer') {
        const repairableBarriers = barriers.filter(b => b.team === bot.team && b.isRepairable);
        const repairableNests = nests.filter(n => n.team === bot.team && n.hp < n.maxHp);

        const repairTarget = repairableBarriers.length > 0
          ? repairableBarriers[0]
          : repairableNests.length > 0 ? repairableNests[0] : null;

        if (repairTarget) {
          const targetX = repairTarget.x + (bot.team === 'player' ? -22 : 22);
          const targetY = repairTarget.y;
          const dist = Math.hypot(targetX - bot.x, targetY - bot.y);

          if (dist > 34) {
            (bot as any).isRepairing = false;
            bot.moveTo(targetX, targetY);
          } else {
            bot.setPosition(bot.x, bot.y);
            bot.facing = repairTarget.x >= bot.x ? 1 : -1;
            (bot as any).isRepairing = true;
            repairTarget.repair(dt * 3.2);
            if (Math.random() < 0.02 && !bot.speechText) {
              bot.say('Repairing fortifications! 🔨', 1.2);
            }
          }
          return;
        } else {
          (bot as any).isRepairing = false;
        }
      }

      // 9c. Rifleman Role: "Pop Up & Shoot", duck back down into trench, and man unmanned machine guns
      if (ctx.role === 'rifleman' || ctx.role === 'vanguard') {
        if (bot.isManningGun) {
          // Dedicated gunner actively holding the mount
          return;
        }

        // Evaluate unmanned friendly machine guns
        const freeNest = nests.find(n => n.team === bot.team && !n.destroyed && !n.isManned);
        if (freeNest) {
          const slot = freeNest.getGunnerSlot();
          const dist = Math.hypot(slot.x - bot.x, slot.y - bot.y);
          if (dist > 18) {
            bot.moveTo(slot.x, slot.y);
            if (Math.random() < 0.02 && !bot.speechText) {
              bot.say('Manning machine gun! 🔫', 1.2);
            }
            return;
          } else {
            freeNest.mannedBy = bot;
            bot.isManningGun = true;
            bot.facing = bot.team === 'player' ? 1 : -1;
            bot.setPosition(slot.x, slot.y);
            return;
          }
        }

        if (ctx.state === 'TRENCH_DUCK') {
          // Wait in safe trench cover
          if (ctx.stateTimer > 1.3) {
            ctx.state = 'PEEK_AND_AIM';
            ctx.stateTimer = 0;
            // Pop up to parapet position
            const parapetX = bot.team === 'player' ? 185 : 615;
            bot.moveTo(parapetX, bot.y);
          }
          return;
        }
      }

      // 10. Utility AI Decision Cycle
      this.runUtilityAIDecision(
        dt,
        bot,
        ctx,
        squadFocusTarget,
        aliveTargets,
        obstacles,
        powerups,
        params,
        windSpeed,
        mapW,
        mapH
      );
    });
  }

  /**
   * Juking / Feint Mechanics:
   * During movement or while in player sightline, occasionally reverse direction
   * or tap sideways to bait player throws and create misses.
   */
  private evaluateJuking(_dt: number, bot: Unit, ctx: BotContext, params: AIDifficultyParams): void {
    if (params.jukeChance <= 0) return;

    if (ctx.jukeTimer <= 0) {
      ctx.jukeTimer = 0.8 + Math.random() * 1.4;

      if (Math.random() < params.jukeChance) {
        // Reverse strafe direction
        ctx.strafeDir = -ctx.strafeDir;

        // If moving, apply a quick lateral twitch
        if (bot.state === UnitState.Moving) {
          const lateralY = bot.y + ctx.strafeDir * 24;
          bot.moveTo(bot.targetX, lateralY);
          if (Math.random() < 0.2) bot.say('⚡ Juke!', 0.8);
        }
      }
    }
  }

  /**
   * Field of View (FOV) Limit Check:
   * Returns true if (targetX, targetY) is within the bot's front vision cone.
   */
  private isInFieldOfView(bot: Unit, targetX: number, targetY: number, fovDeg: number): boolean {
    const dx = targetX - bot.x;
    const dy = targetY - bot.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.001) return true;

    // Facing vector: (bot.facing, 0)
    const facingX = bot.facing >= 0 ? 1 : -1;
    const dot = (dx / dist) * facingX; // dot product with horizontal facing vector

    const halfFovRad = ((fovDeg / 2) * Math.PI) / 180;
    const minDot = Math.cos(halfFovRad);

    return dot >= minDot;
  }

  /**
   * Humanized Reactive Dodge:
   * - Checks incoming trajectory intersection.
   * - Checks Field-of-View: if snowball is in blind spot behind bot, bot only detects
   *   it when it is within close proximity (< 48px) or after a surprise hearing delay.
   * - Enforces artificial reaction delay (120ms – 250ms), preventing robotic 0ms insta-dodges.
   */
  private evaluateDodge(
    dt: number,
    bot: Unit,
    ctx: BotContext,
    snowballs: Snowball[],
    params: AIDifficultyParams
  ): void {
    // If pending dodge delay is counting down
    if (ctx.pendingDodge) {
      ctx.pendingDodge.delay -= dt;
      if (ctx.pendingDodge.delay <= 0) {
        const perp = ctx.pendingDodge.perpVec;
        const dodgeDist = this.difficulty === 'hard' ? 52 : 36;
        bot.moveTo(bot.x + perp.x * dodgeDist, bot.y + perp.y * dodgeDist);
        ctx.state = 'DODGE';
        ctx.stateTimer = 0;
        ctx.pendingDodge = null;

        const taunts = ['💨 Too slow!', '⚡ Dodged!', 'Nice try!'];
        if (Math.random() < 0.4) bot.say(taunts[Math.floor(Math.random() * taunts.length)], 1.0);
      }
      return;
    }

    if (params.dodgeChance <= 0) return;

    for (const sb of snowballs) {
      if (sb.dead || sb.ownerTeam === bot.team) continue;

      const dx = sb.ex - sb.sx;
      const dy = sb.ey - sb.sy;
      const len = Math.hypot(dx, dy) + 0.001;

      // Distance from bot to projected landing spot
      const distToLanding = Math.hypot(sb.ex - bot.x, sb.ey - bot.y);
      if (distToLanding < 52) {
        // Field of View Check: Is snowball approaching from within bot's front view?
        const canSee = this.isInFieldOfView(bot, sb.cx, sb.groundY, params.fovDegrees);
        const distToBall = Math.hypot(sb.cx - bot.x, sb.groundY - bot.y);

        // If in rear blind spot and far away, bot hasn't noticed it yet!
        if (!canSee && distToBall > 50) {
          continue;
        }

        // Roll dodge success
        if (Math.random() < params.dodgeChance) {
          const perpX = -dy / len;
          const perpY =  dx / len;
          const side = Math.random() < 0.5 ? 1 : -1;
          const perpVec = { x: perpX * side, y: perpY * side };

          // Humanized Reaction Delay: 120ms to 250ms
          let reactionDelay = params.dodgeDelayMin + Math.random() * (params.dodgeDelayMax - params.dodgeDelayMin);

          // If coming from blind spot, add surprise lag (+120ms)
          if (!canSee) {
            reactionDelay += 0.12;
            if (Math.random() < 0.3) bot.say('Hear something?!', 0.8);
          }

          ctx.pendingDodge = { delay: reactionDelay, perpVec };
          break;
        }
      }
    }
  }

  /**
   * Threat Anticipation:
   * When an enemy is charging a throw aimed in this bot's direction,
   * smart bots begin evasive maneuvers before the snowball is released.
   */
  private evaluateAnticipation(
    bot: Unit,
    ctx: BotContext,
    targets: Unit[],
    params: AIDifficultyParams
  ): void {
    if (params.anticipationChance <= 0 || ctx.pendingDodge) return;

    for (const enemy of targets) {
      if (enemy.state === UnitState.Charging && enemy.aimTarget) {
        const canSeeThreat = this.isInFieldOfView(bot, enemy.x, enemy.y, params.fovDegrees);
        if (!canSeeThreat) continue;

        const aimDist = Math.hypot(enemy.aimTarget.x - bot.x, enemy.aimTarget.y - bot.y);
        if (aimDist < 48) {
          if (Math.random() < params.anticipationChance) {
            // Evasive repositioning
            const dirX = bot.x - enemy.x;
            const dirY = bot.y - enemy.y;
            const len = Math.hypot(dirX, dirY) + 0.001;
            const side = Math.random() < 0.5 ? 1 : -1;
            const shiftX = (-dirY / len) * 45 * side;
            const shiftY = (dirX / len) * 45 * side;

            bot.moveTo(bot.x + shiftX, bot.y + shiftY);
            ctx.state = 'DODGE';
            ctx.stateTimer = 0;
            if (Math.random() < 0.35) bot.say('👀 Incoming aim!', 1.0);
            break;
          }
        }
      }
    }
  }

  /**
   * Handles charging throw updates and releases:
   * Low-HP bots execute rapid snapshots (~0.35-0.45 power) instead of long stationary charges!
   */
  private handleChargingState(
    dt: number,
    bot: Unit,
    ctx: BotContext,
    params: AIDifficultyParams,
    onThrow: (shooter: Unit, targetX: number, targetY: number, power: number) => void
  ): void {
    if (!bot.aimTarget) {
      bot.state = UnitState.Idle;
      return;
    }

    bot.chargeDuration = params.chargeDuration;
    bot.updateCharge(bot.aimTarget, dt);

    // If bot is in panic/kiting mode (<30% HP), release fast defensive snapshot throw!
    // Horde & Trench Archetype specific charge thresholds:
    let targetChargeThreshold: number;
    if (ctx.isKiting) {
      targetChargeThreshold = 0.38; // Fast snapshot
    } else if (ctx.role === 'rusher' || ctx.role === 'raider') {
      targetChargeThreshold = 0.42; // Fast close-quarters throw
    } else if (ctx.role === 'sniper') {
      targetChargeThreshold = 0.95; // Maximum power high-arc snipe
    } else if (ctx.role === 'guardian') {
      targetChargeThreshold = 0.65; // Short-range suppressive throw
    } else if (ctx.role === 'vanguard' || ctx.role === 'rifleman') {
      targetChargeThreshold = 0.72; // Balanced frontline throw
    } else if (ctx.role === 'engineer') {
      targetChargeThreshold = 0.45; // Quick emergency snapshot
    } else {
      targetChargeThreshold = this.difficulty === 'hard' ? 0.78 : 0.85;
    }

    if (bot.chargePower >= targetChargeThreshold) {
      const release = bot.releaseCharge();
      if (release) {
        onThrow(bot, release.targetPos.x, release.targetPos.y, release.power);

        // After throwing:
        // Rusher pushes, Sniper falls back, Guardian holds cover, Rifleman ducks, Engineer returns to repair
        if (ctx.isKiting) {
          ctx.state = 'RETREAT';
        } else if (ctx.role === 'rusher' || ctx.role === 'distractor' || ctx.role === 'raider') {
          ctx.state = 'BAIT_STRAFE';
        } else if (ctx.role === 'rifleman') {
          ctx.state = 'TRENCH_DUCK';
        } else if (ctx.role === 'engineer') {
          ctx.state = 'REPAIR_BARRIER';
        } else if (ctx.role === 'sniper') {
          ctx.state = 'RETREAT';
        } else {
          ctx.state = 'SEEK_COVER';
        }

        ctx.stateTimer = 0;
        ctx.repositionTimer = params.repositionIntervalMin + Math.random() * (params.repositionIntervalMax - params.repositionIntervalMin);
      }
    }
  }

  /**
   * Utility AI Decision Engine:
   * Evaluates scores for candidate behaviors:
   * - BAIT_STRAFE (Distractor/Pusher)
   * - FLANK (Flanker perimeter attack)
   * - CROSSFIRE_SYNC (Coordinated pincer barrage)
   * - PEEK_AND_AIM (Safe cover peek & shoot)
   * - SEEK_COVER (Defensive shelter)
   * - RETREAT (Kiting / backline reposition)
   * - GET_POWERUP (Snatching powerups)
   */
  private runUtilityAIDecision(
    _dt: number,
    bot: Unit,
    ctx: BotContext,
    squadTarget: Unit | null,
    targets: Unit[],
    obstacles: Obstacle[],
    powerups: PowerUp[],
    params: AIDifficultyParams,
    windSpeed: number,
    mapW: number,
    mapH: number
  ): void {
    const primaryTarget = squadTarget || this.selectPriorityTarget(bot, targets);
    if (!primaryTarget) return;

    // 1. Power-Up Utility Evaluation
    const powerUpUtility = this.calculatePowerUpUtility(bot, powerups, params);
    if (powerUpUtility.powerup && powerUpUtility.score > 75) {
      ctx.state = 'GET_POWERUP';
      ctx.targetPowerUp = powerUpUtility.powerup;
      ctx.stateTimer = 0;
      bot.moveTo(powerUpUtility.powerup.x, powerUpUtility.powerup.y);
      if (Math.random() < 0.3) bot.say('⭐ Grabbing item!', 1.1);
      return;
    }

    // 2. Crossfire Suppression Coordination:
    // If a teammate announced crossfire or if this bot has a great crossfire opportunity:
    if (this.pendingCrossfire && this.pendingCrossfire.initiatorId !== bot.id) {
      const crossfireTarget = targets.find(t => t.id === this.pendingCrossfire?.targetId && t.isAlive);
      if (crossfireTarget && ctx.state !== 'CROSSFIRE_SYNC' && ctx.state !== 'DODGE') {
        ctx.state = 'CROSSFIRE_SYNC';
        ctx.stateTimer = 0;
        if (Math.random() < 0.5) bot.say('🎯 Crossfire now!', 1.3);
      }
    }

    // 3. Archetype-specific state pre-checks (Horde Mode)
    if (ctx.role === 'sniper') {
      const dist = Math.hypot(primaryTarget.x - bot.x, primaryTarget.y - bot.y);
      if (dist < 220 && ctx.state !== 'DODGE' && ctx.state !== 'RETREAT') {
        ctx.state = 'RETREAT';
        ctx.stateTimer = 0;
        if (Math.random() < 0.3) bot.say('🎯 Repositioning!', 1.0);
      }
    } else if (ctx.role === 'rusher') {
      // Rushers hate hiding in cover, they constantly push forward
      if (ctx.state === 'SEEK_COVER' && ctx.stateTimer > 0.4) {
        ctx.state = 'BAIT_STRAFE';
        ctx.stateTimer = 0;
      }
    }

    // Execute state logic based on current state & role
    switch (ctx.state) {
      case 'GET_POWERUP': {
        this.executeGetPowerup(bot, ctx);
        break;
      }

      case 'BAIT_STRAFE': {
        this.executeBaitStrafe(bot, ctx, primaryTarget, params, windSpeed, mapH);
        break;
      }

      case 'FLANK': {
        this.executeFlank(bot, ctx, primaryTarget, params, windSpeed, mapW, mapH);
        break;
      }

      case 'CROSSFIRE_SYNC': {
        this.executeCrossfireSync(bot, ctx, primaryTarget, params, windSpeed);
        break;
      }

      case 'SEEK_COVER': {
        this.executeSeekCover(bot, ctx, primaryTarget, obstacles, params);
        break;
      }

      case 'PEEK_AND_AIM': {
        this.executePeekAndAim(bot, ctx, primaryTarget, params, windSpeed);
        break;
      }

      case 'RETREAT': {
        this.executeRetreatKite(bot, ctx, primaryTarget, obstacles, params, windSpeed, mapW, mapH);
        break;
      }

      default: {
        ctx.state = 'SEEK_COVER';
        ctx.stateTimer = 0;
      }
    }
  }

  // --- Execution Handlers for Utility AI States ---

  /**
   * Distractor / Pusher: BAIT_STRAFE
   * Aggressively patrols player's sightline, strafes laterally, feints to draw fire,
   * then quickly charges and fires or dips into cover.
   */
  private executeBaitStrafe(
    bot: Unit,
    ctx: BotContext,
    target: Unit,
    params: AIDifficultyParams,
    windSpeed: number,
    mapH: number
  ): void {
    const isRusher = ctx.role === 'rusher';

    // Rushers close in to tight melee distance (~120-180px); distractors hold ~320-420px
    const targetX = isRusher
      ? (bot.team === 'enemy' ? Math.max(160, target.x + 110) : Math.min(640, target.x - 110))
      : (bot.team === 'enemy' ? Math.max(430, bot.x - 20) : Math.min(370, bot.x + 20));

    const strafeDist = isRusher ? 60 : 45;
    const targetY = Math.max(90, Math.min(mapH - 90, bot.y + ctx.strafeDir * strafeDist));

    bot.moveTo(targetX, targetY);

    // Periodically reverse strafe to bait misses
    const timerThreshold = isRusher ? 0.5 : 0.8;
    if (ctx.stateTimer > timerThreshold) {
      ctx.strafeDir = -ctx.strafeDir;
      ctx.stateTimer = 0;

      // Opportunity to launch a quick offensive throw while strafing
      const throwChance = isRusher ? 0.85 : 0.65;
      if (Math.random() < throwChance && bot.state !== UnitState.Charging) {
        const aimPos = this.calculateAimPoint(bot, target, params, windSpeed);
        bot.startCharge(aimPos);
      }
    }

    // Role-specific bark
    if (Math.random() < 0.08 && !bot.speechText) {
      const barks = isRusher
        ? ['⚡ CHARGE!', '🔥 Brawler attack!', 'Surround them!']
        : ['⚡ Try and hit me!', 'Over here!', 'Look at me!'];
      bot.say(barks[Math.floor(Math.random() * barks.length)], 1.2);
    }
  }

  /**
   * Flanker: FLANK
   * Navigates wide top or bottom perimeter angles to attack player behind front cover
   */
  private executeFlank(
    bot: Unit,
    ctx: BotContext,
    target: Unit,
    params: AIDifficultyParams,
    windSpeed: number,
    _mapW: number,
    mapH: number
  ): void {
    const laneY = ctx.flankSide === 'top' ? 85 + Math.random() * 60 : mapH - 120 + Math.random() * 50;
    const laneX = bot.team === 'enemy'
      ? Math.max(380, target.x + 120)
      : Math.min(420, target.x - 120);

    bot.moveTo(laneX, laneY);

    const distToFlankPos = Math.hypot(bot.x - laneX, bot.y - laneY);
    if (distToFlankPos < 35 || ctx.stateTimer > 2.0) {
      // Flank position achieved! Fire from unshielded angle
      if (bot.state !== UnitState.Charging) {
        const aimPos = this.calculateAimPoint(bot, target, params, windSpeed);
        bot.startCharge(aimPos);

        // Announce crossfire opportunity to squad
        this.pendingCrossfire = {
          targetId: target.id,
          initiatorId: bot.id,
          timeRemaining: 1.4
        };

        if (Math.random() < 0.45) bot.say('🗡️ Flank angle open!', 1.3);
      }
    }
  }

  /**
   * Suppression & Crossfire Synchronization:
   * Coordinates throw timing with a teammate to launch simultaneous snowballs
   */
  private executeCrossfireSync(
    bot: Unit,
    ctx: BotContext,
    target: Unit,
    params: AIDifficultyParams,
    windSpeed: number
  ): void {
    if (bot.state !== UnitState.Charging) {
      const aimPos = this.calculateAimPoint(bot, target, params, windSpeed);
      bot.startCharge(aimPos);
    }

    if (ctx.stateTimer > 1.8) {
      ctx.state = 'SEEK_COVER';
      ctx.stateTimer = 0;
    }
  }

  /**
   * SEEK_COVER: Finds nearest safe obstacle relative to primary target
   */
  private executeSeekCover(
    bot: Unit,
    ctx: BotContext,
    target: Unit,
    obstacles: Obstacle[],
    _params: AIDifficultyParams
  ): void {
    const cover = this.findBestCover(bot, target, obstacles);
    if (cover) {
      ctx.assignedCover = cover;
      const coverPos = this.getCoverPosition(cover, target, bot.team);
      bot.moveTo(coverPos.x, coverPos.y);

      const dist = Math.hypot(bot.x - coverPos.x, bot.y - coverPos.y);
      if (dist < 18 || ctx.stateTimer > 1.8) {
        // Transition to role appropriate follow-up
        if (ctx.role === 'rusher') {
          ctx.state = 'BAIT_STRAFE';
        } else if (ctx.role === 'vanguard') {
          ctx.state = Math.random() < 0.6 ? 'PEEK_AND_AIM' : 'BAIT_STRAFE';
        } else if (ctx.role === 'distractor') {
          ctx.state = Math.random() < 0.5 ? 'BAIT_STRAFE' : 'PEEK_AND_AIM';
        } else if (ctx.role === 'flanker') {
          ctx.state = Math.random() < 0.6 ? 'FLANK' : 'PEEK_AND_AIM';
        } else {
          ctx.state = 'PEEK_AND_AIM'; // Guardian, Sniper, Artillery stay in cover
        }
        ctx.stateTimer = 0;
      }
    } else {
      ctx.state = (ctx.role === 'flanker' || ctx.role === 'rusher') ? 'FLANK' : 'PEEK_AND_AIM';
      ctx.stateTimer = 0;
    }
  }

  /**
   * PEEK_AND_AIM:
   * Support/Artillery or tactical bots peek out from behind obstacle, charge, and fire
   */
  private executePeekAndAim(
    bot: Unit,
    ctx: BotContext,
    target: Unit,
    params: AIDifficultyParams,
    windSpeed: number
  ): void {
    // Micro-peek outward
    if (ctx.stateTimer < 0.22 && bot.state === UnitState.Idle) {
      const peekOffset = ctx.flankSide === 'top' ? -20 : 20;
      bot.moveTo(bot.x, bot.y + peekOffset);
    } else if (ctx.stateTimer >= 0.32 && bot.state !== UnitState.Charging) {
      const aimPos = this.calculateAimPoint(bot, target, params, windSpeed);
      bot.startCharge(aimPos);

      // Support / Artillery / Archetype callouts
      if (ctx.role === 'artillery' && Math.random() < 0.35 && !bot.speechText) {
        bot.say('🎯 Long-range barrage!', 1.2);
      } else if (ctx.role === 'sniper' && Math.random() < 0.4 && !bot.speechText) {
        bot.say('🎯 Target locked!', 1.2);
      } else if (ctx.role === 'guardian' && Math.random() < 0.4 && !bot.speechText) {
        bot.say('🛡️ Suppressing!', 1.2);
      } else if (ctx.role === 'vanguard' && Math.random() < 0.4 && !bot.speechText) {
        bot.say('⚔️ Hold the line!', 1.2);
      }
    }

    if (ctx.stateTimer > 2.5) {
      ctx.state = 'SEEK_COVER';
      ctx.stateTimer = 0;
    }
  }

  /**
   * Panic / Defensive Kiting (<30% HP / hp <= 1):
   * Sprints to backline impenetrable cover (pine trees, boulders, stone walls),
   * kites away from approaching enemies, and uses quick defensive snapshot throws.
   */
  private executeRetreatKite(
    bot: Unit,
    ctx: BotContext,
    target: Unit,
    obstacles: Obstacle[],
    params: AIDifficultyParams,
    windSpeed: number,
    mapW: number,
    mapH: number
  ): void {
    // 1. Backline target zone
    const backX = bot.team === 'enemy' ? mapW - 100 - Math.random() * 50 : 90 + Math.random() * 50;
    const backY = Math.max(90, Math.min(mapH - 90, bot.y + ctx.strafeDir * 35));

    // Find impenetrable backline cover (Trees, Boulders, durable walls)
    const durableCover = obstacles.filter(o => !o.destroyed && (o instanceof PineTree || o instanceof Boulder || o instanceof StoneWall));
    const nearestDurable = this.findBestCover(bot, target, durableCover);

    if (nearestDurable) {
      const coverPos = this.getCoverPosition(nearestDurable, target, bot.team);
      bot.moveTo(coverPos.x, coverPos.y);
    } else {
      bot.moveTo(backX, backY);
    }

    // Defensive Snapshot Throw: If target is pressing forward, fire quick jab
    const distToTarget = Math.hypot(target.x - bot.x, target.y - bot.y);
    if (distToTarget < 260 && bot.state !== UnitState.Charging && ctx.stateTimer > 0.4) {
      const aimPos = this.calculateAimPoint(bot, target, params, windSpeed);
      bot.startCharge(aimPos); // handleChargingState will release at 0.38 charge!
    }

    if (ctx.stateTimer > 2.0 && bot.state !== UnitState.Charging) {
      ctx.state = 'SEEK_COVER';
      ctx.stateTimer = 0;
    }
  }

  /**
   * Power-up pickup execution
   */
  private executeGetPowerup(bot: Unit, ctx: BotContext): void {
    if (!ctx.targetPowerUp || ctx.targetPowerUp.collected || ctx.stateTimer > 3.2) {
      ctx.targetPowerUp = null;
      ctx.state = 'SEEK_COVER';
      ctx.stateTimer = 0;
      return;
    }

    bot.moveTo(ctx.targetPowerUp.x, ctx.targetPowerUp.y);
    const d = Math.hypot(bot.x - ctx.targetPowerUp.x, bot.y - ctx.targetPowerUp.y);
    if (d < 18 || ctx.targetPowerUp.collected) {
      ctx.targetPowerUp = null;
      ctx.state = ctx.role === 'distractor' ? 'BAIT_STRAFE' : 'PEEK_AND_AIM';
      ctx.stateTimer = 0;
    }
  }

  /**
   * Evaluates available power-ups and returns a utility score
   */
  private calculatePowerUpUtility(
    bot: Unit,
    powerups: PowerUp[],
    params: AIDifficultyParams
  ): { powerup: PowerUp | null; score: number } {
    if (bot.activePowerup || powerups.length === 0 || params.powerupDesire < 0.3) {
      return { powerup: null, score: 0 };
    }

    const available = powerups.filter(p => !p.collected);
    if (available.length === 0) return { powerup: null, score: 0 };

    let bestPU: PowerUp | null = null;
    let highestScore = -Infinity;

    for (const pu of available) {
      const dist = Math.hypot(pu.x - bot.x, pu.y - bot.y);
      let score = (350 - dist) * params.powerupDesire;

      // Low-HP bots prioritize snow shield heavily
      if (bot.hp <= bot.maxHp * 0.35 && pu.type === 'snow_shield') {
        score += 80;
      }
      // Artillery bots love mega snowballs
      if (bot.role === 'artillery' && pu.type === 'mega_snowball') {
        score += 60;
      }

      if (score > highestScore) {
        highestScore = score;
        bestPU = pu;
      }
    }

    return { powerup: bestPU, score: highestScore };
  }

  /**
   * Target Prioritization:
   * 1. Low HP enemies (finish off weakened foes)
   * 2. Charging enemies (interrupt attacks)
   * 3. Stunned targets (capitalize on vulnerability)
   */
  public selectPriorityTarget(bot: Unit, targets: Unit[]): Unit | null {
    if (targets.length === 0) return null;

    let bestTarget: Unit | null = null;
    let highestScore = -Infinity;

    for (const t of targets) {
      if (!t.isAlive) continue;

      const dist = Math.hypot(t.x - bot.x, t.y - bot.y);
      let score = 1000 / (dist + 15);

      // Low HP priority (+90 per missing HP)
      score += (t.maxHp - t.hp) * 90;

      // Charging enemy interrupt priority (+130)
      if (t.state === UnitState.Charging) {
        score += 130;
      }

      // Stunned enemy priority (+75)
      if (t.state === UnitState.Stunned) {
        score += 75;
      }

      // Shield penalty (-30)
      if (t.shieldHp > 0) {
        score -= 30;
      }

      if (score > highestScore) {
        highestScore = score;
        bestTarget = t;
      }
    }

    return bestTarget;
  }

  /**
   * Squad Target Focus: chooses a shared primary target for the whole squad
   */
  private selectSquadFocusTarget(bots: Unit[], targets: Unit[]): Unit | null {
    if (targets.length === 0) return null;

    // Prioritize enemy engineers actively repairing defensive barriers
    const repairingEngineer = targets.find(t => t.role === 'engineer' && (t as any).isRepairing);
    if (repairingEngineer && Math.random() < 0.75) return repairingEngineer;

    const stunnedTarget = targets.find(t => t.state === UnitState.Stunned);
    if (stunnedTarget) return stunnedTarget;

    const lowHpTarget = targets.find(t => t.hp === 1);
    if (lowHpTarget) return lowHpTarget;

    let avgX = 0, avgY = 0;
    bots.forEach(b => { avgX += b.x; avgY += b.y; });
    avgX /= (bots.length || 1);
    avgY /= (bots.length || 1);

    let closest: Unit = targets[0];
    let minDist = Infinity;
    for (const t of targets) {
      const d = Math.hypot(t.x - avgX, t.y - avgY);
      if (d < minDist) {
        minDist = d;
        closest = t;
      }
    }
    return closest;
  }

  /**
   * Vector-Based Predictive Aiming:
   * Calculates future coordinates based on current movement vector, speed,
   * parabolic snowball flight time, and aerodynamic wind drift.
   */
  private calculateAimPoint(
    bot: Unit,
    target: Unit,
    params: AIDifficultyParams,
    windSpeed: number = 0
  ): Vector2D {
    let aimX = target.x;
    let aimY = target.y;

    const dist = Math.hypot(target.x - bot.x, target.y - bot.y);
    const speedMult = 1.35;
    const flightTime = Math.max(0.42, (0.38 + (dist / 800) * 0.45) / speedMult);

    // Predictive Aiming: Leads target movement vector
    if (params.predictiveAim && target.state === UnitState.Moving) {
      const moveDx = target.targetX - target.x;
      const moveDy = target.targetY - target.y;
      const moveDist = Math.hypot(moveDx, moveDy);

      if (moveDist > 2) {
        const nx = moveDx / moveDist;
        const ny = moveDy / moveDist;
        const targetSpeed = target.speed || 140;

        // Lead multiplier (Hard leads accurately, Normal leads moderately)
        const leadRatio = this.difficulty === 'hard' ? 0.95 : 0.65;
        aimX += nx * targetSpeed * flightTime * leadRatio;
        aimY += ny * targetSpeed * flightTime * leadRatio;
      }
    }

    // Aerodynamic Wind Drift Compensation
    if (windSpeed !== 0 && this.difficulty !== 'easy') {
      const compFactor = this.difficulty === 'hard' ? 0.95 : 0.65;
      const windDrift = windSpeed * flightTime * 0.65;
      aimX -= windDrift * compFactor;
    }

    // Apply error spread in degrees
    const spreadRad = (params.aimSpreadDeg * Math.PI) / 180;
    const errorAngle = (Math.random() - 0.5) * 2 * spreadRad;
    const finalDist = Math.hypot(aimX - bot.x, aimY - bot.y);

    const baseAngle = Math.atan2(aimY - bot.y, aimX - bot.x);
    const finalAngle = baseAngle + errorAngle;

    return {
      x: bot.x + Math.cos(finalAngle) * finalDist,
      y: bot.y + Math.sin(finalAngle) * finalDist
    };
  }

  /**
   * Finds best cover obstacle relative to enemy threat, supporting Snowbanks, Walls, Boulders, Trees
   */
  private findBestCover(bot: Unit, _threat: Unit, obstacles: Obstacle[]): Obstacle | null {
    let bestCover: Obstacle | null = null;
    let bestDist = Infinity;

    for (const obs of obstacles) {
      if (obs.destroyed) continue;

      let ox = 0, oy = 0;
      if (obs instanceof PineTree) {
        ox = obs.x;
        oy = obs.y;
      } else if (obs instanceof Snowbank || obs instanceof StoneWall || obs instanceof Boulder) {
        ox = obs.x + obs.width / 2;
        oy = obs.y + obs.height / 2;
      }

      const dist = Math.hypot(ox - bot.x, oy - bot.y);
      if (dist < bestDist && dist > 15) {
        bestDist = dist;
        bestCover = obs;
      }
    }

    return bestCover;
  }

  /**
   * Calculates safe position directly behind cover relative to threat
   */
  private getCoverPosition(cover: Obstacle, threat: Unit, botTeam: 'player' | 'enemy'): Vector2D {
    let cx = 0, cy = 0, offset = 32;

    if (cover instanceof PineTree) {
      cx = cover.x;
      cy = cover.y;
      offset = cover.radius + 18;
    } else if (cover instanceof Snowbank || cover instanceof StoneWall || cover instanceof Boulder) {
      cx = cover.x + cover.width / 2;
      cy = cover.y + cover.height / 2;
      offset = cover.width / 2 + 18;
    }

    // Position behind cover relative to threat direction
    const dx = cx - threat.x;
    const dy = cy - threat.y;
    const len = Math.hypot(dx, dy) + 0.001;

    let posX = cx + (dx / len) * offset;
    let posY = cy + (dy / len) * offset;

    // Constrain team boundaries
    if (botTeam === 'enemy' && posX < 420) posX = 440;
    if (botTeam === 'player' && posX > 380) posX = 360;

    return { x: posX, y: posY };
  }
}
