// === TACTICAL BOT AI CONTROLLER (FLOCKING, 3-ZONE COMBAT, PREDICTIVE LEAD AIM & FLANKING) ===
// Features:
// 1. Spatial Separation Steering (< 50px inverse-distance repulsion) & Dynamic Angular Offsets
// 2. Proactive 3-Zone Combat Movement (Long > 380px advance, Mid 180-380px strafe/cover, Close < 140px kite)
//    + Low-HP (< 30%) Base Campfire Healing Retreat
// 3. Predictive Lead Targeting (time = dist / snowballSpeed, targetPos + vel * time)
//    + Balanced Gaussian Inaccuracy (±15-25px) + Teammate Line-of-Fire Guard
// 4. Dedicated Flanker Role (top/bottom map edges) + Medic, Engineer, Rifleman & Horde Archetypes

import {
  AIDifficulty,
  AIDifficultyParams,
  AIState,
  AIRole,
  CampfireData,
  PlayerSnowWall,
  SnowDriftZone,
  Vector2D,
  UnitState
} from '../types';
import { Unit } from '../entities/Unit';
import { Obstacle, Snowbank, StoneWall, Boulder, PineTree } from '../entities/Obstacle';
import { Snowball } from '../entities/Snowball';
import { PowerUp } from '../entities/PowerUp';
import { SnowBarrier } from '../entities/SnowBarrier';
import { MachineGunNest } from '../entities/MachineGunNest';

export const DIFFICULTY_CONFIG: Record<AIDifficulty, AIDifficultyParams> = {
  easy: {
    aimSpreadDeg: 18,
    predictiveAim: true,
    chargeDuration: 1.35,
    dodgeChance: 0.12,
    dodgeDelayMin: 0.3,
    dodgeDelayMax: 0.48,
    fovDegrees: 130,
    jukeChance: 0.1,
    repositionIntervalMin: 2.2,
    repositionIntervalMax: 3.2,
    aggression: 0.45,
    seekCoverChance: 0.35,
    anticipationChance: 0.1,
    powerupDesire: 0.35
  },
  normal: {
    aimSpreadDeg: 10,
    predictiveAim: true,
    chargeDuration: 0.92,
    dodgeChance: 0.48,
    dodgeDelayMin: 0.18,
    dodgeDelayMax: 0.26, // Humanized 180ms - 260ms reaction delay
    fovDegrees: 155,
    jukeChance: 0.32,
    repositionIntervalMin: 1.1,
    repositionIntervalMax: 2.0,
    aggression: 0.72,
    seekCoverChance: 0.72,
    anticipationChance: 0.42,
    powerupDesire: 0.68
  },
  hard: {
    aimSpreadDeg: 5,
    predictiveAim: true,
    chargeDuration: 0.56,
    dodgeChance: 0.82,
    dodgeDelayMin: 0.12,
    dodgeDelayMax: 0.22, // Humanized 120ms - 220ms reaction delay
    fovDegrees: 172,
    jukeChance: 0.55,
    repositionIntervalMin: 0.9,
    repositionIntervalMax: 1.6,
    aggression: 0.92,
    seekCoverChance: 0.9,
    anticipationChance: 0.82,
    powerupDesire: 0.92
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
  strafeTimer: number;
  throwCooldown: number;
  assignedCover: Obstacle | null;
  targetPowerUp: PowerUp | null;
  flankSide: 'top' | 'bottom';
  pendingDodge: { delay: number; perpVec: Vector2D } | null;
  lastAnticipationCheck: number;
  // Juke / Strafe & Dynamic Target Offset
  jukeTimer: number;
  strafeDir: number; // 1 or -1
  orbitAngle: number; // Dynamic angular spread so teammates never converge on one point
  // Campfire retreat state (< 30% HP until healed >= 65% HP)
  isHealingRetreat: boolean;
  // Low-HP snapshot kiting flag
  isKiting: boolean;
  // Tactical Cover-Seeking & Crouch Hold (1.5-2.0s behind snowbank/wall)
  crouchTimer: number;
  coverCooldown: number;
  coverPoint: Vector2D | null;
}

interface CoverCandidate {
  x: number;
  y: number;
  offset: number;
  obstacle: Obstacle | null;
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
   * Standard normal Gaussian random value N(0, 1) via Box-Muller transform, clamped to [-2.2, 2.2]
   */
  private gaussianRandom(): number {
    let u = 0;
    let v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    return Math.max(-2.2, Math.min(2.2, z));
  }

  /**
   * Retrieves or initializes the per-bot steering/tactical context with a unique angular offset
   */
  private getContext(bot: Unit, initialRole: AIRole): BotContext {
    let ctx = this.botContexts.get(bot.id);
    if (!ctx) {
      const side: 'top' | 'bottom' = bot.id % 2 === 0 ? 'top' : 'bottom';
      ctx = {
        state: 'BAIT_STRAFE',
        role: initialRole,
        stateTimer: 0,
        repositionTimer: 0.6 + Math.random() * 1.0,
        strafeTimer: 1.0 + Math.random() * 1.0,
        throwCooldown: 0.25 + Math.random() * 0.55,
        assignedCover: null,
        targetPowerUp: null,
        flankSide: side,
        pendingDodge: null,
        lastAnticipationCheck: 0,
        jukeTimer: 1.0 + Math.random() * 1.2,
        strafeDir: side === 'top' ? -1 : 1,
        orbitAngle: ((bot.id * 137.5) % 120 - 60) * (Math.PI / 180),
        isHealingRetreat: false,
        isKiting: false,
        crouchTimer: 0,
        coverCooldown: 0,
        coverPoint: null
      };
      this.botContexts.set(bot.id, ctx);
    }
    return ctx;
  }

  /**
   * 1. Spatial Flocking Separation Force (< 50px):
   * Computes an inverse-distance repulsion vector pushing teammates apart whenever dist < 50px.
   */
  public computeSeparationVector(bot: Unit, teammates: Unit[]): Vector2D {
    const minSep = 50;
    let pushX = 0;
    let pushY = 0;

    for (const ally of teammates) {
      if (!ally.isAlive || ally.id === bot.id) continue;
      const dx = bot.x - ally.x;
      const dy = bot.y - ally.y;
      const dist = Math.hypot(dx, dy);

      if (dist < minSep) {
        if (dist < 0.01) {
          // Deterministic break-out angle if overlapping on the exact same pixel
          const ang = ((bot.id - ally.id) * 1.618) % (Math.PI * 2);
          pushX += Math.cos(ang) * 75;
          pushY += Math.sin(ang) * 75;
        } else {
          // Inverse-distance repulsion: stronger the closer teammates get
          const strength = ((minSep - dist) / Math.max(dist, 8)) * 52;
          pushX += (dx / dist) * strength;
          pushY += (dy / dist) * strength;
        }
      }
    }

    // Cap repulsion spike to keep movement smooth and organic
    const mag = Math.hypot(pushX, pushY);
    if (mag > 110) {
      pushX = (pushX / mag) * 110;
      pushY = (pushY / mag) * 110;
    }

    return { x: pushX, y: pushY };
  }

  /**
   * Moves bot toward (destX, destY) blended with anti-clumping separation force and smooth
   * obstacle/trench-parapet gap steering so bots never snag nose-first on snow barriers!
   */
  private moveBotWithSeparation(
    bot: Unit,
    destX: number,
    destY: number,
    teammates: Unit[],
    mapW: number,
    mapH: number,
    barriers: SnowBarrier[] = [],
    obstacles: Obstacle[] = []
  ): void {
    const sep = this.computeSeparationVector(bot, teammates);
    let targetX = destX + sep.x;
    let targetY = destY + sep.y;

    // Steer cleanly through trench parapet gaps whenever moving across a snow barrier
    for (const bar of barriers) {
      if (bar.destroyed) continue;
      const barLeft = bar.x - 18;
      const barRight = bar.x + bar.width + 18;
      const barTop = bar.y - 22;
      const barBottom = bar.y + bar.height + 22;

      const crossingFromLeft = bot.x <= barLeft + 8 && targetX > barLeft && Math.abs(bot.x - barLeft) < 52;
      const crossingFromRight = bot.x >= barRight - 8 && targetX < barRight && Math.abs(bot.x - barRight) < 52;
      if ((crossingFromLeft || crossingFromRight) && bot.y >= barTop && bot.y <= barBottom) {
        const distTop = Math.abs(bot.y - (bar.y - 28));
        const distBot = Math.abs(bot.y - (bar.y + bar.height + 28));
        const exitY = distTop <= distBot
          ? Math.max(46, bar.y - 28)
          : Math.min(mapH - 46, bar.y + bar.height + 28);
        targetX = bot.x;
        targetY = exitY;
        break;
      }
    }

    // Light sidestep around close rectangular obstacles blocking direct approach
    for (const obs of obstacles) {
      if (obs.destroyed || obs instanceof PineTree) continue;
      const o = obs as Snowbank | StoneWall | Boulder;
      const ox = o.x + o.width / 2;
      const oy = o.y + o.height / 2;
      const dx = ox - bot.x;
      const dy = oy - bot.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 5 && dist < Math.max(o.width, o.height) * 0.65 + 24) {
        const toDestX = targetX - bot.x;
        const toDestY = targetY - bot.y;
        if (dx * toDestX + dy * toDestY > 0) {
          targetY += bot.y <= oy ? -38 : 38;
        }
      }
    }

    const fx = Math.max(46, Math.min(mapW - 46, targetX));
    const fy = Math.max(46, Math.min(mapH - 46, targetY));
    bot.moveTo(fx, fy);
  }

  /**
   * 3b. Friendly-Fire Line-of-Sight Check:
   * Returns true if any living teammate stands directly along the firing line between bot and aimPos.
   */
  public hasTeammateBlockingLineOfFire(bot: Unit, aimPos: Vector2D, teammates: Unit[]): boolean {
    const shotDx = aimPos.x - bot.x;
    const shotDy = aimPos.y - bot.y;
    const shotDist = Math.hypot(shotDx, shotDy);
    if (shotDist < 24) return false;

    const dirX = shotDx / shotDist;
    const dirY = shotDy / shotDist;
    const corridorRadius = 24; // Unit radius (15px) + snowball clearance

    for (const ally of teammates) {
      if (!ally.isAlive || ally.id === bot.id) continue;
      const toAllyX = ally.x - bot.x;
      const toAllyY = ally.y - bot.y;
      const proj = toAllyX * dirX + toAllyY * dirY;

      // Only care about teammates strictly in front of us and before the target
      if (proj > 10 && proj < shotDist - 12) {
        const perpDist = Math.abs(toAllyX * -dirY + toAllyY * dirX);
        if (perpDist < corridorRadius) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Safe Throw Initiator:
   * Checks Arm Injury, cooldown, and teammate line-of-fire before starting a throw.
   * If a teammate is directly in front, sidesteps laterally instead of hitting them in the back!
   */
  private tryInitiateThrow(
    bot: Unit,
    ctx: BotContext,
    target: Unit,
    teammates: Unit[],
    params: AIDifficultyParams,
    windSpeed: number,
    mapW: number,
    mapH: number,
    preferHighArc: boolean = false
  ): boolean {
    if (!bot.canThrow || bot.state === UnitState.Charging || ctx.throwCooldown > 0) {
      return false;
    }

    const dist = Math.hypot(target.x - bot.x, target.y - bot.y);
    const willHighArc = preferHighArc || dist > 370;
    const aimPos = this.calculateAimPoint(bot, target, params, windSpeed, willHighArc);

    // Do not fire flat/low throws into the back of a teammate; sidestep to clear the firing lane!
    if (!willHighArc && this.hasTeammateBlockingLineOfFire(bot, aimPos, teammates)) {
      const dx = aimPos.x - bot.x;
      const dy = aimPos.y - bot.y;
      const len = Math.hypot(dx, dy) || 1;
      const perpX = (-dy / len) * ctx.strafeDir * 48;
      const perpY = (dx / len) * ctx.strafeDir * 48;
      this.moveBotWithSeparation(bot, bot.x + perpX, bot.y + perpY, teammates, mapW, mapH);
      return false;
    }

    bot.startCharge(aimPos);
    return true;
  }

  /**
   * 4. Dynamic Squad Role Assignment:
   * In 3v3 & squad modes, guarantees at least one dedicated 'flanker' pushing top/bottom edges
   * while balancing frontline 'distractor' pushers and 'artillery' support.
   */
  private updateSquadRoles(bots: Unit[]): void {
    const aliveBots = bots.filter(b => b.isAlive);
    if (aliveBots.length === 0) return;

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
      const ctx = this.getContext(sole, 'flanker');
      ctx.role = sole.hp <= sole.maxHp * 0.3 ? 'artillery' : 'flanker';
      sole.role = ctx.role;
      return;
    }

    // Sort healthiest first, then closest to midline
    const sorted = [...tacticalBots].sort((a, b) => {
      if (b.hp !== a.hp) return b.hp - a.hp;
      return a.team === 'enemy' ? a.x - b.x : b.x - a.x;
    });

    // Ensure at least 1 Flanker (index 1 in 2+ combat squads; index 0 & 3 in bigger squads)
    sorted.forEach((bot, idx) => {
      let desiredRole: AIRole;
      if (bot.hp < bot.maxHp * 0.3) {
        desiredRole = 'artillery';
      } else if (idx === 1 || (idx > 2 && idx % 3 === 1)) {
        desiredRole = 'flanker';
      } else if (idx % 3 === 0) {
        desiredRole = 'distractor';
      } else {
        desiredRole = 'artillery';
      }

      const ctx = this.getContext(bot, desiredRole);
      if (ctx.role !== desiredRole) {
        if (desiredRole === 'flanker') {
          ctx.flankSide = idx % 2 === 1 ? 'top' : 'bottom';
          bot.say('🗡️ Заходжу з флангу!', 1.3);
        } else if (desiredRole === 'distractor' && ctx.role !== 'distractor') {
          bot.say('⚡ Уперед!', 1.2);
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
    onMedicIcePatch?: (medic: Unit) => void,
    campfires: CampfireData[] = [],
    playerWalls: PlayerSnowWall[] = [],
    snowDrifts: SnowDriftZone[] = []
  ): void {
    const aliveTargets = enemyUnits.filter(u => u.isAlive);
    if (aliveTargets.length === 0) return;

    const params = DIFFICULTY_CONFIG[this.difficulty];
    const teamAllies = (allies.length > 0 ? allies : bots).filter(a => a.isAlive);

    // 1. Dynamic Squad Roles (guarantees a Flanker in 3v3 / squad battles)
    this.updateSquadRoles(bots);

    // 2. Update crossfire timer
    if (this.pendingCrossfire) {
      this.pendingCrossfire.timeRemaining -= dt;
      if (this.pendingCrossfire.timeRemaining <= 0) {
        this.pendingCrossfire = null;
      }
    }

    // Track claimed cover spots this tick so teammates never stack behind the same obstacle
    const claimedCoverCenters: Vector2D[] = [];

    bots.forEach((bot) => {
      if (!bot.canAct) return;

      const ctx = this.getContext(bot, bot.role || 'distractor');
      ctx.stateTimer += dt;
      ctx.repositionTimer -= dt;
      ctx.strafeTimer -= dt;
      ctx.throwCooldown = Math.max(0, ctx.throwCooldown - dt);
      ctx.coverCooldown = Math.max(0, ctx.coverCooldown - dt);
      ctx.lastAnticipationCheck += dt;
      ctx.jukeTimer -= dt;

      // Gently drift bot's angular offset over time so formations stay fluid
      ctx.orbitAngle += dt * 0.14 * ctx.strafeDir;
      if (Math.abs(ctx.orbitAngle) > 1.15) {
        ctx.orbitAngle = Math.sign(ctx.orbitAngle) * 1.15;
      }

      // 3a. Wounded Crawl (< 20% HP): Crawl toward nearest friendly base campfire!
      if (bot.isCrawling) {
        ctx.state = 'CRAWL_BACK';
        const fire = this.findNearestFriendlyCampfire(bot, campfires);
        const safeX = fire ? fire.x : (bot.team === 'player' ? 105 : mapW - 105);
        const safeY = fire ? fire.y : Math.max(90, Math.min(mapH - 90, bot.y));
        bot.targetX = safeX;
        bot.targetY = safeY;
        bot.state = UnitState.Crawling;
        bot.facing = bot.team === 'player' ? 1 : -1;
        return;
      }

      // 3b. Combat Medic AI: Heal wounded/injured allies & keep separation
      if (ctx.role === 'medic' && onMedicHeal) {
        if (onMedicIcePatch && bot.icePatchCooldown <= 0) {
          const closeEnemy = aliveTargets.find(e => Math.hypot(e.x - bot.x, e.y - bot.y) < 210);
          if (closeEnemy) {
            bot.icePatchCooldown = 11.0;
            onMedicIcePatch(bot);
          }
        }

        const wounded = teamAllies
          .filter(a => a.team === bot.team && a.id !== bot.id && (a.hp < a.maxHp * 0.92 || a.hasLegInjury || a.hasArmInjury))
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

          if (dist > 250) {
            this.moveBotWithSeparation(
              bot,
              patient.x + (bot.team === 'player' ? -68 : 68),
              patient.y,
              teamAllies,
              mapW,
              mapH
            );
          } else {
            bot.facing = patient.x >= bot.x ? 1 : -1;
            if (bot.medicHealCooldown <= 0) {
              bot.medicHealCooldown = 2.6;
              onMedicHeal(bot, patient.x, patient.y);
              bot.say('☕ Гарячий термос!', 1.2);
            } else {
              // Keep safe spacing while waiting on heal cooldown
              this.moveBotWithSeparation(
                bot,
                patient.x + (bot.team === 'player' ? -78 : 78),
                patient.y + ctx.strafeDir * 35,
                teamAllies,
                mapW,
                mapH
              );
            }
          }
          return;
        }
      }

      // 4. Active Tactical Crouch Hold Behind Cover (1.5-2.0s stationary crouch, -40% hitbox height!)
      if (bot.isCrouching) {
        if (ctx.assignedCover && ctx.assignedCover.destroyed) {
          bot.isCrouching = false;
          ctx.crouchTimer = 0;
          ctx.coverPoint = null;
          ctx.assignedCover = null;
        } else if (ctx.crouchTimer > 0) {
          ctx.crouchTimer -= dt;
          bot.vx = 0;
          bot.vy = 0;
          bot.targetX = bot.x;
          bot.targetY = bot.y;
          bot.state = UnitState.Idle;
          const threatNow = this.findNearestTarget(bot, aliveTargets);
          if (threatNow) bot.facing = threatNow.x >= bot.x ? 1 : -1;
          return;
        } else {
          // Crouch duration finished: stand up, peek & throw next snowball!
          bot.isCrouching = false;
          ctx.coverPoint = null;
          ctx.coverCooldown = 2.2;
          ctx.state = 'BAIT_STRAFE';
          ctx.stateTimer = 0;
          const peekTarget = this.selectPriorityTarget(bot, aliveTargets);
          if (peekTarget) {
            const distPeek = Math.hypot(peekTarget.x - bot.x, peekTarget.y - bot.y);
            this.tryInitiateThrow(bot, ctx, peekTarget, teamAllies, params, windSpeed, mapW, mapH, distPeek > 360);
          }
          return;
        }
      }

      // 4b. Reactive Dodge & Juking
      this.evaluateJuking(dt, bot, ctx, params, teamAllies, mapW, mapH);
      this.evaluateDodge(dt, bot, ctx, snowballs, params, teamAllies, mapW, mapH);

      if (ctx.state === 'DODGE') {
        if (ctx.stateTimer > 0.38) {
          ctx.state = 'BAIT_STRAFE';
          ctx.stateTimer = 0;
        }
        return;
      }

      // 5. Threat Anticipation
      if (ctx.lastAnticipationCheck > 0.22) {
        ctx.lastAnticipationCheck = 0;
        this.evaluateAnticipation(bot, ctx, aliveTargets, params, teamAllies, mapW, mapH);
      }

      // 6. Active Charging State (aborts on Arm Injury or teammate stepping into firing lane)
      if (bot.state === UnitState.Charging) {
        if (!bot.canThrow) {
          bot.chargePower = 0;
          bot.aimTarget = null;
          bot.state = UnitState.Idle;
        } else {
          this.handleChargingState(dt, bot, ctx, params, teamAllies, onThrow);
          return;
        }
      }

      // 7. Low-HP Campfire Healing Retreat (< 30% HP -> retreat to nearest friendly base campfire!)
      const hpRatio = bot.hp / Math.max(1, bot.maxHp);
      if (hpRatio < 0.3) {
        if (!ctx.isHealingRetreat) {
          ctx.isHealingRetreat = true;
          ctx.isKiting = true;
          ctx.state = 'RETREAT';
          ctx.stateTimer = 0;
          bot.say('🔥 До багаття!', 1.3);
        }
      } else if (ctx.isHealingRetreat && hpRatio >= 0.65) {
        // Healed up sufficiently — rejoin the battle!
        ctx.isHealingRetreat = false;
        ctx.isKiting = false;
        ctx.state = ctx.role === 'flanker' ? 'FLANK' : 'BAIT_STRAFE';
        ctx.stateTimer = 0;
      } else if (!ctx.isHealingRetreat) {
        ctx.isKiting = hpRatio < 0.45;
      }

      // 8. Cover Health Check
      if (ctx.assignedCover && ctx.assignedCover.destroyed) {
        ctx.assignedCover = null;
      }

      // 9. Engineer Role (Trench Warfare)
      if (ctx.role === 'engineer') {
        const repairableBarriers = barriers.filter(b => b.team === bot.team && b.isRepairable);
        const repairableNests = nests.filter(n => n.team === bot.team && n.hp < n.maxHp);
        const repairTarget = repairableBarriers.length > 0
          ? repairableBarriers[0]
          : repairableNests.length > 0 ? repairableNests[0] : null;

        if (repairTarget) {
          const targetX = repairTarget.x + (bot.team === 'player' ? -24 : 24);
          const targetY = repairTarget.y;
          const dist = Math.hypot(targetX - bot.x, targetY - bot.y);

          if (dist > 34) {
            (bot as any).isRepairing = false;
            this.moveBotWithSeparation(bot, targetX, targetY, teamAllies, mapW, mapH);
          } else {
            bot.setPosition(bot.x, bot.y);
            bot.facing = repairTarget.x >= bot.x ? 1 : -1;
            (bot as any).isRepairing = true;
            repairTarget.repair(dt * 3.2);
          }
          return;
        } else {
          (bot as any).isRepairing = false;
        }
      }

      // 9b. Rifleman / Vanguard MG Nest Manning (Trench Warfare)
      if (ctx.role === 'rifleman' || ctx.role === 'vanguard') {
        if (bot.isManningGun) return;
        const freeNest = nests.find(n => n.team === bot.team && !n.destroyed && !n.isManned);
        if (freeNest) {
          const slot = freeNest.getGunnerSlot();
          if (Math.hypot(slot.x - bot.x, slot.y - bot.y) > 18) {
            this.moveBotWithSeparation(bot, slot.x, slot.y, teamAllies, mapW, mapH);
          } else {
            freeNest.mannedBy = bot;
            bot.isManningGun = true;
            bot.facing = bot.team === 'player' ? 1 : -1;
            bot.setPosition(slot.x, slot.y);
          }
          return;
        }
      }

      // 10. Core Proactive 3-Zone & Tactical Cover-Seeking Decision Engine
      this.runProactiveTacticalAI(
        bot,
        ctx,
        aliveTargets,
        teamAllies,
        obstacles,
        barriers,
        snowballs,
        playerWalls,
        snowDrifts,
        campfires,
        powerups,
        claimedCoverCenters,
        params,
        windSpeed,
        mapW,
        mapH
      );
    });
  }

  /**
   * Core Proactive Combat & Tactical Cover Engine:
   * - Tactical Cover-Seeking behind snowdrifts/walls if HP < 40% OR snowball incoming on trajectory
   *   -> upon arrival, activates `isCrouching = true` (-40% hitbox height) and holds 1.5-2.0s before next throw
   * - Fallback if no cover within 350px: retreat backward/campfire if low HP, else standard 3-zone combat
   */
  private runProactiveTacticalAI(
    bot: Unit,
    ctx: BotContext,
    targets: Unit[],
    teammates: Unit[],
    obstacles: Obstacle[],
    barriers: SnowBarrier[],
    snowballs: Snowball[],
    playerWalls: PlayerSnowWall[],
    snowDrifts: SnowDriftZone[],
    campfires: CampfireData[],
    powerups: PowerUp[],
    claimedCoverCenters: Vector2D[],
    params: AIDifficultyParams,
    windSpeed: number,
    mapW: number,
    mapH: number
  ): void {
    // Nearest enemy determines combat range zone; priority target used for firing
    const nearestEnemy = this.findNearestTarget(bot, targets);
    const primaryTarget = this.selectPriorityTarget(bot, targets) || nearestEnemy;
    if (!nearestEnemy || !primaryTarget) return;

    const distToNearest = Math.hypot(nearestEnemy.x - bot.x, nearestEnemy.y - bot.y);
    const hpRatio = bot.hp / Math.max(1, bot.maxHp);

    // 0. Tactical Cover-Seeking Trigger: HP < 40% OR enemy snowball flying along trajectory toward bot
    const incomingSnowball = this.hasIncomingSnowballOnTrajectory(bot, snowballs);
    const wantsCover = (hpRatio < 0.4 || incomingSnowball) && ctx.coverCooldown <= 0;

    if (wantsCover || (ctx.state === 'SEEK_COVER' && ctx.coverPoint)) {
      const coverResult = this.findBestCoverPoint(
        bot,
        nearestEnemy,
        obstacles,
        playerWalls,
        snowDrifts,
        mapW,
        mapH,
        claimedCoverCenters
      );

      if (coverResult) {
        ctx.state = 'SEEK_COVER';
        ctx.assignedCover = coverResult.obstacle;
        ctx.coverPoint = { x: coverResult.x, y: coverResult.y };
        claimedCoverCenters.push({ x: coverResult.x, y: coverResult.y });

        const distToCover = Math.hypot(bot.x - coverResult.x, bot.y - coverResult.y);
        if (distToCover <= 22) {
          // Arrived at cover point behind obstacle: crouch (-40% hitbox height) & hold 1.5-2.0s!
          bot.isCrouching = true;
          bot.vx = 0;
          bot.vy = 0;
          bot.targetX = bot.x;
          bot.targetY = bot.y;
          bot.state = UnitState.Idle;
          bot.facing = nearestEnemy.x >= bot.x ? 1 : -1;
          ctx.crouchTimer = 1.5 + Math.random() * 0.5;
          ctx.stateTimer = 0;
          return;
        }

        this.moveBotWithSeparation(bot, coverResult.x, coverResult.y, teammates, mapW, mapH, barriers, obstacles);
        return;
      }

      // No cover within 350px: clear stale cover target and fall back to retreat (if low HP) or normal combat!
      ctx.coverPoint = null;
      ctx.assignedCover = null;
      if (hpRatio < 0.4) {
        this.executeCampfireRetreat(bot, ctx, nearestEnemy, campfires, obstacles, barriers, teammates, params, windSpeed, mapW, mapH);
        return;
      }
      ctx.state = 'BAIT_STRAFE';
    }

    // A. Low-HP Campfire Healing Retreat (< 30% HP until healed >= 65% HP)
    if (ctx.isHealingRetreat) {
      this.executeCampfireRetreat(bot, ctx, nearestEnemy, campfires, obstacles, barriers, teammates, params, windSpeed, mapW, mapH);
      return;
    }

    // B. High-value Power-Up Pickup
    const powerUpUtility = this.calculatePowerUpUtility(bot, powerups, params);
    if (powerUpUtility.powerup && powerUpUtility.score > 70) {
      ctx.state = 'GET_POWERUP';
      ctx.targetPowerUp = powerUpUtility.powerup;
      this.moveBotWithSeparation(bot, powerUpUtility.powerup.x, powerUpUtility.powerup.y, teammates, mapW, mapH, barriers, obstacles);
      return;
    }

    // ZONE 1 — CLOSE RANGE (< 140px): Step back while firing if health is low (applies to ALL roles!)
    if (distToNearest < 140) {
      const shouldStepBack = hpRatio < 0.65 || ctx.role === 'sniper' || ctx.role === 'artillery' || ctx.role !== 'rusher';
      if (shouldStepBack) {
        ctx.state = 'RETREAT';
        const awayDx = bot.x - nearestEnemy.x;
        const awayDy = bot.y - nearestEnemy.y;
        const awayLen = Math.hypot(awayDx, awayDy) || 1;
        // Backpedal + slight lateral strafe so bot doesn't walk straight into a wall
        const stepX = bot.x + (awayDx / awayLen) * 115 + (-awayDy / awayLen) * ctx.strafeDir * 42;
        const stepY = bot.y + (awayDy / awayLen) * 115 + (awayDx / awayLen) * ctx.strafeDir * 42;
        this.moveBotWithSeparation(bot, stepX, stepY, teammates, mapW, mapH, barriers, obstacles);
      } else {
        // Full-HP rusher keeps lateral pressure
        const strafeY = Math.max(70, Math.min(mapH - 70, bot.y + ctx.strafeDir * 60));
        this.moveBotWithSeparation(bot, bot.x, strafeY, teammates, mapW, mapH, barriers, obstacles);
      }

      // Fire rapidly while stepping back!
      this.tryInitiateThrow(bot, ctx, nearestEnemy, teammates, params, windSpeed, mapW, mapH, false);
      return;
    }

    // C. Dedicated Flanker Role (moves along top or bottom edges to attack from flank angles!)
    if (ctx.role === 'flanker') {
      this.executeFlank(bot, ctx, primaryTarget, teammates, barriers, obstacles, params, windSpeed, mapW, mapH);
      return;
    }

    // D. Crossfire Synchronization if a flanker opened an angle
    if (this.pendingCrossfire && this.pendingCrossfire.initiatorId !== bot.id) {
      const cfTarget = targets.find(t => t.id === this.pendingCrossfire?.targetId && t.isAlive);
      if (cfTarget) {
        const cfDist = Math.hypot(cfTarget.x - bot.x, cfTarget.y - bot.y);
        if (cfDist <= 560 && this.tryInitiateThrow(bot, ctx, cfTarget, teammates, params, windSpeed, mapW, mapH, cfDist > 380)) {
          ctx.state = 'CROSSFIRE_SYNC';
          ctx.stateTimer = 0;
          return;
        }
      }
    }

    // ZONE 2 — LONG RANGE (> 380px): Aggressive advance forward toward the frontline!
    if (distToNearest > 380) {
      ctx.state = 'BAIT_STRAFE';
      const toEnemyAngle = Math.atan2(nearestEnemy.y - bot.y, nearestEnemy.x - bot.x);
      // Dynamic offset angle around target prevents bots converging on the exact same coordinate!
      const approachAngle = toEnemyAngle + ctx.orbitAngle * 0.45;
      const desiredRange = ctx.role === 'sniper' || ctx.role === 'artillery' ? 330 : 255;
      const destX = nearestEnemy.x - Math.cos(approachAngle) * desiredRange;
      const destY = nearestEnemy.y - Math.sin(approachAngle) * desiredRange;

      this.moveBotWithSeparation(bot, destX, destY, teammates, mapW, mapH, barriers, obstacles);

      // Take opportunistic long-range high-arc throws while advancing if within lob range
      if (distToNearest < 640 && ctx.throwCooldown <= 0 && Math.random() < 0.08 + params.aggression * 0.08) {
        this.tryInitiateThrow(bot, ctx, primaryTarget, teammates, params, windSpeed, mapW, mapH, true);
      }
      return;
    }

    // ZONE 3 — MID RANGE (180–380px) & Tight Combat (140–180px):
    // Short 1-2s lateral combat strafing between throws + seeking nearby cover behind snowdrifts/walls!
    if (ctx.strafeTimer <= 0) {
      ctx.strafeTimer = 1.0 + Math.random() * 1.0; // Short 1-2s lateral combat movements
      ctx.strafeDir = -ctx.strafeDir;
      if (Math.random() < params.seekCoverChance * 0.55 && ctx.role !== 'rusher') {
        ctx.state = 'SEEK_COVER';
      } else {
        ctx.state = 'BAIT_STRAFE';
      }
      ctx.stateTimer = 0;
    }

    if (ctx.state === 'SEEK_COVER') {
      const cover = this.findBestMidrangeCover(bot, nearestEnemy, obstacles, playerWalls, snowDrifts, claimedCoverCenters, mapW);
      if (cover) {
        ctx.assignedCover = cover.obstacle;
        claimedCoverCenters.push({ x: cover.x, y: cover.y });
        const coverPos = this.computeCoverSpot(cover, nearestEnemy, ctx.orbitAngle);
        this.moveBotWithSeparation(bot, coverPos.x, coverPos.y, teammates, mapW, mapH, barriers, obstacles);

        const distToCover = Math.hypot(bot.x - coverPos.x, bot.y - coverPos.y);
        if (distToCover < 30 || ctx.stateTimer > 1.2) {
          this.tryInitiateThrow(bot, ctx, primaryTarget, teammates, params, windSpeed, mapW, mapH, distToNearest > 320);
        }
        return;
      }
      ctx.state = 'BAIT_STRAFE';
    }

    // Active Mid-Range Combat Strafing (perpendicular to enemy + gentle range maintenance around ~265px)
    const dx = nearestEnemy.x - bot.x;
    const dy = nearestEnemy.y - bot.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist;
    const ny = dy / dist;
    const perpX = -ny * ctx.strafeDir;
    const perpY = nx * ctx.strafeDir;

    const idealRange = ctx.role === 'rusher' ? 185 : ctx.role === 'artillery' || ctx.role === 'sniper' ? 330 : 255;
    const radialPush = Math.max(-75, Math.min(75, dist - idealRange));
    const strafeStep = 78;

    const destX = bot.x + perpX * strafeStep + nx * radialPush;
    const destY = bot.y + perpY * strafeStep + ny * radialPush;
    this.moveBotWithSeparation(bot, destX, destY, teammates, mapW, mapH, barriers, obstacles);

    // Fire proactively between strafe movements!
    this.tryInitiateThrow(bot, ctx, primaryTarget, teammates, params, windSpeed, mapW, mapH, distToNearest > 335);
  }

  /**
   * 4. Flanker Role:
   * Navigates along the top or bottom battlefield edge to attack enemy fighters from wide flanking angles.
   */
  private executeFlank(
    bot: Unit,
    ctx: BotContext,
    target: Unit,
    teammates: Unit[],
    barriers: SnowBarrier[],
    obstacles: Obstacle[],
    params: AIDifficultyParams,
    windSpeed: number,
    mapW: number,
    mapH: number
  ): void {
    if (ctx.repositionTimer <= 0) {
      ctx.repositionTimer = 4.5 + Math.random() * 2.5;
      if (Math.random() < 0.35) {
        ctx.flankSide = ctx.flankSide === 'top' ? 'bottom' : 'top';
      }
    }

    // Top or bottom edge lane (far from center head-on line!)
    const edgeY = ctx.flankSide === 'top'
      ? 62 + (bot.id % 3) * 14
      : mapH - 62 - (bot.id % 3) * 14;

    // Push dynamically past midline toward enemy's flank X position
    const pushDir = bot.team === 'enemy' ? -1 : 1;
    const desiredFlankX = Math.max(
      150,
      Math.min(mapW - 150, target.x - pushDir * 175)
    );

    const distToEdgeY = Math.abs(bot.y - edgeY);
    let destX: number;
    let destY: number;

    if (distToEdgeY > 85) {
      destX = bot.x + pushDir * 130;
      destY = edgeY;
    } else {
      destX = desiredFlankX;
      destY = edgeY + Math.sin(ctx.stateTimer * 2.1) * 24;
    }

    this.moveBotWithSeparation(bot, destX, destY, teammates, mapW, mapH, barriers, obstacles);

    const distToTarget = Math.hypot(target.x - bot.x, target.y - bot.y);
    if (distToTarget < 460) {
      if (this.tryInitiateThrow(bot, ctx, target, teammates, params, windSpeed, mapW, mapH, distToTarget > 350)) {
        this.pendingCrossfire = {
          targetId: target.id,
          initiatorId: bot.id,
          timeRemaining: 1.5
        };
      }
    }
  }

  /**
   * 2b. Low-HP Campfire Retreat (< 30% HP):
   * Sprints back to the nearest friendly base campfire for +4 HP/sec aura healing while firing defensive snapshots.
   */
  private executeCampfireRetreat(
    bot: Unit,
    ctx: BotContext,
    threat: Unit,
    campfires: CampfireData[],
    obstacles: Obstacle[],
    barriers: SnowBarrier[],
    teammates: Unit[],
    params: AIDifficultyParams,
    windSpeed: number,
    mapW: number,
    mapH: number
  ): void {
    const fire = this.findNearestFriendlyCampfire(bot, campfires);
    if (fire) {
      const angle = ctx.orbitAngle;
      const goalX = fire.x + Math.cos(angle) * 26;
      const goalY = fire.y + Math.sin(angle) * 26;
      this.moveBotWithSeparation(bot, goalX, goalY, teammates, mapW, mapH, barriers, obstacles);
    } else {
      const durableCover = obstacles.filter(
        o => !o.destroyed && (o instanceof PineTree || o instanceof Boulder || o instanceof StoneWall)
      );
      const best = this.findBestObstacle(bot, durableCover);
      if (best) {
        const pos = this.computeCoverSpot(best, threat, ctx.orbitAngle);
        this.moveBotWithSeparation(bot, pos.x, pos.y, teammates, mapW, mapH, barriers, obstacles);
      } else {
        const backX = bot.team === 'enemy' ? mapW - 110 : 110;
        const backY = Math.max(90, Math.min(mapH - 90, bot.y + ctx.strafeDir * 35));
        this.moveBotWithSeparation(bot, backX, backY, teammates, mapW, mapH, barriers, obstacles);
      }
    }

    const distToThreat = Math.hypot(threat.x - bot.x, threat.y - bot.y);
    if (distToThreat < 310) {
      this.tryInitiateThrow(bot, ctx, threat, teammates, params, windSpeed, mapW, mapH, false);
    }
  }

  private findNearestFriendlyCampfire(bot: Unit, campfires: CampfireData[]): CampfireData | null {
    let best: CampfireData | null = null;
    let bestDist = Infinity;
    for (const f of campfires) {
      if (f.team !== bot.team || f.life <= 0) continue;
      const d = Math.hypot(f.x - bot.x, f.y - bot.y);
      if (d < bestDist) {
        bestDist = d;
        best = f;
      }
    }
    return best;
  }

  /**
   * 3. Predictive Lead Aiming (time = distance / snowballSpeed, targetPos + velocity * time)
   * + Wind Compensation + Balanced Gaussian Inaccuracy (±15-25px typical offset).
   */
  public calculateAimPoint(
    bot: Unit,
    target: Unit,
    params: AIDifficultyParams,
    windSpeed: number = 0,
    isHighArc: boolean = false
  ): Vector2D {
    const dist = Math.hypot(target.x - bot.x, target.y - bot.y);
    const snowballSpeed = isHighArc ? 920 : 810; // Matches 13.5 px/frame @ 60fps!
    const travelTime = Math.max(0.14, Math.min(1.2, dist / snowballSpeed));

    let aimX = target.x;
    let aimY = target.y;

    // Predictive Lead Targeting: targetPos + velocity * travelTime
    if (params.predictiveAim) {
      let vx = target.vx;
      let vy = target.vy;

      // Fallback to movement vector if unit just started moving before vx/vy integrated
      if (Math.hypot(vx, vy) < 8 && target.state === UnitState.Moving) {
        const mdx = target.targetX - target.x;
        const mdy = target.targetY - target.y;
        const mdist = Math.hypot(mdx, mdy);
        if (mdist > 2) {
          const spd = target.effectiveSpeed || 150;
          vx = (mdx / mdist) * spd;
          vy = (mdy / mdist) * spd;
        }
      }

      const leadFactor = this.difficulty === 'hard' ? 1.0 : this.difficulty === 'normal' ? 0.88 : 0.65;
      aimX += vx * travelTime * leadFactor;
      aimY += vy * travelTime * leadFactor;
    }

    // Wind drift compensation
    if (windSpeed !== 0 && this.difficulty !== 'easy') {
      const compFactor = this.difficulty === 'hard' ? 0.92 : 0.7;
      aimX -= windSpeed * travelTime * 0.64 * compFactor;
    }

    // Balanced Gaussian Inaccuracy Offset (±15-25px typical radius; blinded bots scatter wildly!)
    const blindPenalty = bot.frostBlindTimer > 0 ? 115 : 0;
    const sigmaPx = (this.difficulty === 'hard' ? 14 : this.difficulty === 'normal' ? 19 : 26) + blindPenalty;
    const offsetX = this.gaussianRandom() * sigmaPx;
    const offsetY = this.gaussianRandom() * sigmaPx;

    return {
      x: aimX + offsetX,
      y: aimY + offsetY
    };
  }

  /**
   * Handles active throw charging and release (including final ally friendly-fire guard)
   */
  private handleChargingState(
    dt: number,
    bot: Unit,
    ctx: BotContext,
    params: AIDifficultyParams,
    teammates: Unit[],
    onThrow: (shooter: Unit, targetX: number, targetY: number, power: number) => void
  ): void {
    if (!bot.aimTarget) {
      bot.state = UnitState.Idle;
      return;
    }

    bot.chargeDuration = params.chargeDuration;
    bot.updateCharge(bot.aimTarget, dt);

    const aimDist = Math.hypot(bot.aimTarget.x - bot.x, bot.aimTarget.y - bot.y);
    let targetChargeThreshold: number;
    if (ctx.isKiting || ctx.isHealingRetreat || aimDist < 170) {
      targetChargeThreshold = 0.36; // Fast snap throw in close quarters or retreat
    } else if (aimDist > 360 || ctx.role === 'sniper' || ctx.role === 'artillery') {
      targetChargeThreshold = 0.82; // High-arc long-range lob
    } else if (ctx.role === 'rusher' || ctx.role === 'raider') {
      targetChargeThreshold = 0.44;
    } else {
      targetChargeThreshold = 0.54; // Crisp mid-range throw
    }

    if (bot.chargePower >= targetChargeThreshold) {
      const isFlatShot = targetChargeThreshold <= 0.72;
      // Final check: abort throw if an ally just stepped directly in front of us!
      if (isFlatShot && this.hasTeammateBlockingLineOfFire(bot, bot.aimTarget, teammates)) {
        bot.releaseCharge();
        ctx.throwCooldown = 0.25;
        ctx.strafeDir = -ctx.strafeDir;
        return;
      }

      const release = bot.releaseCharge();
      if (release) {
        onThrow(bot, release.targetPos.x, release.targetPos.y, release.power);
        ctx.stateTimer = 0;
        ctx.throwCooldown = this.difficulty === 'hard'
          ? 0.48 + Math.random() * 0.35
          : this.difficulty === 'normal'
            ? 0.68 + Math.random() * 0.48
            : 1.0 + Math.random() * 0.65;
        ctx.strafeTimer = 1.0 + Math.random() * 1.0; // Strafe for 1-2s before next reposition
        ctx.strafeDir = -ctx.strafeDir;
      }
    }
  }

  /**
   * Juking / Lateral Feint while moving
   */
  private evaluateJuking(
    _dt: number,
    bot: Unit,
    ctx: BotContext,
    params: AIDifficultyParams,
    teammates: Unit[],
    mapW: number,
    mapH: number
  ): void {
    if (params.jukeChance <= 0) return;

    if (ctx.jukeTimer <= 0) {
      ctx.jukeTimer = 1.0 + Math.random() * 1.2;
      if (Math.random() < params.jukeChance) {
        ctx.strafeDir = -ctx.strafeDir;
        if (bot.state === UnitState.Moving) {
          this.moveBotWithSeparation(bot, bot.targetX, bot.y + ctx.strafeDir * 30, teammates, mapW, mapH);
        }
      }
    }
  }

  private isInFieldOfView(bot: Unit, targetX: number, targetY: number, fovDeg: number): boolean {
    const dx = targetX - bot.x;
    const dy = targetY - bot.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.001) return true;
    const facingX = bot.facing >= 0 ? 1 : -1;
    const dot = (dx / dist) * facingX;
    return dot >= Math.cos(((fovDeg / 2) * Math.PI) / 180);
  }

  /**
   * Humanized Reactive Dodge (120ms-260ms reaction delay + FOV check + separation-aware evasion)
   */
  private evaluateDodge(
    dt: number,
    bot: Unit,
    ctx: BotContext,
    snowballs: Snowball[],
    params: AIDifficultyParams,
    teammates: Unit[],
    mapW: number,
    mapH: number
  ): void {
    if (ctx.pendingDodge) {
      ctx.pendingDodge.delay -= dt;
      if (ctx.pendingDodge.delay <= 0) {
        const perp = ctx.pendingDodge.perpVec;
        const dodgeDist = this.difficulty === 'hard' ? 56 : 42;
        this.moveBotWithSeparation(bot, bot.x + perp.x * dodgeDist, bot.y + perp.y * dodgeDist, teammates, mapW, mapH);
        ctx.state = 'DODGE';
        ctx.stateTimer = 0;
        ctx.pendingDodge = null;
      }
      return;
    }

    if (params.dodgeChance <= 0) return;

    for (const sb of snowballs) {
      if (sb.dead || sb.ownerTeam === bot.team) continue;

      const distToLanding = Math.hypot(sb.ex - bot.x, sb.ey - bot.y);
      if (distToLanding < 50) {
        const canSee = this.isInFieldOfView(bot, sb.cx, sb.groundY, params.fovDegrees);
        const distToBall = Math.hypot(sb.cx - bot.x, sb.groundY - bot.y);
        if (!canSee && distToBall > 52) continue;

        if (Math.random() < params.dodgeChance) {
          const dx = sb.ex - sb.sx;
          const dy = sb.ey - sb.sy;
          const len = Math.hypot(dx, dy) + 0.001;
          const side = ctx.strafeDir;
          const perpVec = { x: (-dy / len) * side, y: (dx / len) * side };
          let reactionDelay = params.dodgeDelayMin + Math.random() * (params.dodgeDelayMax - params.dodgeDelayMin);
          if (!canSee) reactionDelay += 0.12;
          ctx.pendingDodge = { delay: reactionDelay, perpVec };
          break;
        }
      }
    }
  }

  /**
   * Threat Anticipation when an enemy aims directly at this bot
   */
  private evaluateAnticipation(
    bot: Unit,
    ctx: BotContext,
    targets: Unit[],
    params: AIDifficultyParams,
    teammates: Unit[],
    mapW: number,
    mapH: number
  ): void {
    if (params.anticipationChance <= 0 || ctx.pendingDodge) return;

    for (const enemy of targets) {
      if (enemy.state === UnitState.Charging && enemy.aimTarget) {
        if (!this.isInFieldOfView(bot, enemy.x, enemy.y, params.fovDegrees)) continue;
        if (Math.hypot(enemy.aimTarget.x - bot.x, enemy.aimTarget.y - bot.y) < 48) {
          if (Math.random() < params.anticipationChance) {
            const dirX = bot.x - enemy.x;
            const dirY = bot.y - enemy.y;
            const len = Math.hypot(dirX, dirY) + 0.001;
            const shiftX = (-dirY / len) * 48 * ctx.strafeDir;
            const shiftY = (dirX / len) * 48 * ctx.strafeDir;
            this.moveBotWithSeparation(bot, bot.x + shiftX, bot.y + shiftY, teammates, mapW, mapH);
            ctx.state = 'DODGE';
            ctx.stateTimer = 0;
            break;
          }
        }
      }
    }
  }

  private calculatePowerUpUtility(
    bot: Unit,
    powerups: PowerUp[],
    params: AIDifficultyParams
  ): { powerup: PowerUp | null; score: number } {
    if (bot.activePowerup || powerups.length === 0 || params.powerupDesire < 0.3) {
      return { powerup: null, score: 0 };
    }

    let bestPU: PowerUp | null = null;
    let highestScore = -Infinity;

    for (const pu of powerups) {
      if (pu.collected) continue;
      const dist = Math.hypot(pu.x - bot.x, pu.y - bot.y);
      let score = (360 - dist) * params.powerupDesire;
      if (bot.hp <= bot.maxHp * 0.45 && pu.type === 'snow_shield') score += 85;
      if (bot.role === 'artillery' && pu.type === 'mega_snowball') score += 60;
      if (score > highestScore) {
        highestScore = score;
        bestPU = pu;
      }
    }

    return { powerup: bestPU, score: highestScore };
  }

  private findNearestTarget(bot: Unit, targets: Unit[]): Unit | null {
    let closest: Unit | null = null;
    let minDist = Infinity;
    for (const t of targets) {
      if (!t.isAlive) continue;
      const d = Math.hypot(t.x - bot.x, t.y - bot.y);
      if (d < minDist) {
        minDist = d;
        closest = t;
      }
    }
    return closest;
  }

  public selectPriorityTarget(bot: Unit, targets: Unit[]): Unit | null {
    if (targets.length === 0) return null;

    let bestTarget: Unit | null = null;
    let highestScore = -Infinity;

    for (const t of targets) {
      if (!t.isAlive) continue;
      const dist = Math.hypot(t.x - bot.x, t.y - bot.y);
      let score = 1200 / (dist + 30);

      // Prefer finishing wounded enemies (scaled for 100 HP units)
      score += ((t.maxHp - t.hp) / Math.max(1, t.maxHp)) * 45;
      if (t.state === UnitState.Charging) score += 28;
      if (t.state === UnitState.Stunned) score += 35;
      if (t.shieldHp > 0 || t.isShielding) score -= 18;

      if (score > highestScore) {
        highestScore = score;
        bestTarget = t;
      }
    }

    return bestTarget;
  }

  /**
   * Checks if any live enemy snowball is flying along a trajectory line passing directly toward this bot.
   */
  public hasIncomingSnowballOnTrajectory(bot: Unit, snowballs: Snowball[]): boolean {
    for (const sb of snowballs) {
      if (sb.dead || sb.ownerTeam === bot.team) continue;

      const segDx = sb.ex - sb.cx;
      const segDy = sb.ey - sb.groundY;
      const segLen = Math.hypot(segDx, segDy);
      if (segLen < 4) continue;

      const dirX = segDx / segLen;
      const dirY = segDy / segLen;
      const toBotX = bot.x - sb.cx;
      const toBotY = bot.y - sb.groundY;
      const proj = toBotX * dirX + toBotY * dirY;

      // Bot lies ahead along the snowball's flight line (or right at its impact spot)
      if (proj >= -10 && proj <= segLen + 36) {
        const perpDist = Math.abs(toBotX * -dirY + toBotY * dirX);
        if (perpDist < 42) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * 1. Tactical Cover Point Finder:
   * - Searches for the nearest non-destroyed snowdrift/snowbank or wall within 350px.
   * - Computes the hiding spot on the exact opposite side from the enemy along vector:
   *   "Threat -> Obstacle -> Point behind obstacle", offset by (obstacleRadius + bot.radius + 8px).
   */
  public findBestCoverPoint(
    bot: Unit,
    threat: Unit,
    obstacles: Obstacle[],
    playerWalls: PlayerSnowWall[] = [],
    snowDrifts: SnowDriftZone[] = [],
    mapW: number = 1280,
    mapH: number = 720,
    claimedCoverCenters: Vector2D[] = []
  ): { x: number; y: number; obstacle: Obstacle | null } | null {
    const maxSearchRadius = 350;
    let best: { x: number; y: number; radius: number; dist: number; obstacle: Obstacle | null } | null = null;

    const consider = (cx: number, cy: number, radius: number, obstacle: Obstacle | null): void => {
      const dist = Math.hypot(cx - bot.x, cy - bot.y);
      if (dist > maxSearchRadius) return;
      if (claimedCoverCenters.some(cl => Math.hypot(cl.x - cx, cl.y - cy) < 52)) return;
      if (!best || dist < best.dist) {
        best = { x: cx, y: cy, radius, dist, obstacle };
      }
    };

    // Non-destroyed Snowbanks (сугробы) & Stone Walls (стены)
    for (const obs of obstacles) {
      if (obs.destroyed) continue;
      if (obs instanceof Snowbank || obs instanceof StoneWall) {
        const cx = obs.x + obs.width / 2;
        const cy = obs.y + obs.height / 2;
        const radius = Math.max(obs.width, obs.height) / 2;
        consider(cx, cy, radius, obs);
      }
    }

    // Player-built Snow Walls (стены)
    for (const w of playerWalls) {
      if (w.destroyed) continue;
      const cx = w.x + w.width / 2;
      const cy = w.y + w.height / 2;
      const radius = Math.max(w.width, w.height) / 2;
      consider(cx, cy, radius, null);
    }

    // Deep Snowdrifts (сугробы)
    for (const d of snowDrifts) {
      const radius = Math.max(d.rx, d.ry) * 0.7;
      consider(d.x, d.y, radius, null);
    }

    if (!best) return null;

    const chosen: { x: number; y: number; radius: number; dist: number; obstacle: Obstacle | null } = best;
    // Vector: Threat -> Obstacle -> Point behind obstacle
    const dx = chosen.x - threat.x;
    const dy = chosen.y - threat.y;
    const len = Math.hypot(dx, dy) || 1;
    const offset = chosen.radius + bot.radius + 8;

    return {
      x: Math.max(46, Math.min(mapW - 46, chosen.x + (dx / len) * offset)),
      y: Math.max(46, Math.min(mapH - 46, chosen.y + (dy / len) * offset)),
      obstacle: chosen.obstacle
    };
  }

  /**
   * Finds nearby unclaimed cover (obstacles, player snow walls, or snowdrifts) in mid-range combat
   */
  private findBestMidrangeCover(
    bot: Unit,
    threat: Unit,
    obstacles: Obstacle[],
    playerWalls: PlayerSnowWall[],
    snowDrifts: SnowDriftZone[],
    claimedCoverCenters: Vector2D[],
    _mapW: number
  ): CoverCandidate | null {
    const candidates: CoverCandidate[] = [];

    for (const obs of obstacles) {
      if (obs.destroyed) continue;
      if (obs instanceof PineTree) {
        candidates.push({ x: obs.x, y: obs.y, offset: obs.radius + 20, obstacle: obs });
      } else if (obs instanceof Snowbank || obs instanceof StoneWall || obs instanceof Boulder) {
        candidates.push({
          x: obs.x + obs.width / 2,
          y: obs.y + obs.height / 2,
          offset: Math.max(obs.width, obs.height) / 2 + 18,
          obstacle: obs
        });
      }
    }

    for (const w of playerWalls) {
      if (w.destroyed) continue;
      candidates.push({
        x: w.x + w.width / 2,
        y: w.y + w.height / 2,
        offset: Math.max(w.width, w.height) / 2 + 18,
        obstacle: null
      });
    }

    for (const d of snowDrifts) {
      candidates.push({ x: d.x, y: d.y, offset: d.rx * 0.72, obstacle: null });
    }

    let best: CoverCandidate | null = null;
    let bestScore = -Infinity;

    for (const c of candidates) {
      // Skip cover already claimed by a teammate this tick to prevent clumping!
      const alreadyClaimed = claimedCoverCenters.some(cl => Math.hypot(cl.x - c.x, cl.y - c.y) < 55);
      if (alreadyClaimed) continue;

      const distToBot = Math.hypot(c.x - bot.x, c.y - bot.y);
      const distToThreat = Math.hypot(c.x - threat.x, c.y - threat.y);
      if (distToBot > 290 || distToThreat < 140 || distToThreat > 430) continue;

      const score = 320 - distToBot - Math.abs(distToThreat - 260) * 0.55;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }

    return best;
  }

  private findBestObstacle(bot: Unit, obstacles: Obstacle[]): CoverCandidate | null {
    let best: CoverCandidate | null = null;
    let bestDist = Infinity;
    for (const obs of obstacles) {
      if (obs.destroyed) continue;
      let ox = 0, oy = 0, offset = 32;
      if (obs instanceof PineTree) {
        ox = obs.x; oy = obs.y; offset = obs.radius + 20;
      } else if (obs instanceof Snowbank || obs instanceof StoneWall || obs instanceof Boulder) {
        ox = obs.x + obs.width / 2; oy = obs.y + obs.height / 2; offset = obs.width / 2 + 18;
      }
      const d = Math.hypot(ox - bot.x, oy - bot.y);
      if (d < bestDist && d > 16) {
        bestDist = d;
        best = { x: ox, y: oy, offset, obstacle: obs };
      }
    }
    return best;
  }

  /**
   * Computes a safe spot behind cover relative to threat with a dynamic angular offset
   */
  private computeCoverSpot(cover: CoverCandidate, threat: Unit, orbitAngle: number): Vector2D {
    const dx = cover.x - threat.x;
    const dy = cover.y - threat.y;
    const baseAngle = Math.atan2(dy, dx) + orbitAngle * 0.25;
    return {
      x: cover.x + Math.cos(baseAngle) * cover.offset,
      y: cover.y + Math.sin(baseAngle) * cover.offset
    };
  }
}
