// === BOT SQUAD CONTROLLER ===
// Autonomous enemy squad AI for testing combat, positioning behind cover, charging, and throwing

import { Unit } from '../entities/Unit';
import { Obstacle } from '../entities/Obstacle';
import { Snowball } from '../entities/Snowball';
import { UnitState } from '../types';

export class BotSquad {
  private decisionTimers: Map<number, number> = new Map();

  constructor() {}

  public update(
    dt: number,
    bots: Unit[],
    playerUnits: Unit[],
    obstacles: Obstacle[],
    snowballs: Snowball[],
    onThrow: (shooter: Unit, targetX: number, targetY: number, power: number) => void
  ): void {
    const aliveTargets = playerUnits.filter(u => u.isAlive);
    if (aliveTargets.length === 0) return;

    for (const bot of bots) {
      if (!bot.canAct) continue;

      // Handle ongoing charge
      if (bot.state === UnitState.Charging) {
        if (!bot.aimTarget) {
          bot.state = UnitState.Idle;
        } else {
          // Increase charge power
          bot.updateCharge(bot.aimTarget, dt);

          // Once sufficiently charged, release throw!
          if (bot.chargePower >= 0.75) {
            const release = bot.releaseCharge();
            if (release) {
              onThrow(bot, release.targetPos.x, release.targetPos.y, release.power);
              this.decisionTimers.set(bot.id, 0.8 + Math.random() * 0.9);
            }
          }
        }
        continue;
      }

      // Check incoming snowballs to dodge
      this.checkDodgeIncoming(bot, snowballs);

      // Cooldown timer between tactical decisions
      let timer = this.decisionTimers.get(bot.id) || (0.2 + Math.random() * 0.5);
      timer -= dt;
      this.decisionTimers.set(bot.id, timer);

      if (timer <= 0 && bot.state === UnitState.Idle) {
        this.makeDecision(bot, aliveTargets, obstacles);
      }
    }
  }

  private checkDodgeIncoming(bot: Unit, snowballs: Snowball[]): void {
    if (bot.state === UnitState.Charging || bot.state === UnitState.Moving) return;

    for (const sb of snowballs) {
      if (sb.dead || sb.ownerTeam === bot.team) continue;

      const distToLanding = Math.hypot(sb.ex - bot.x, sb.ey - bot.y);
      if (distToLanding < 55 && Math.random() < 0.45) {
        // Dodge perpendicular to snowball flight
        const dx = sb.ex - sb.sx;
        const dy = sb.ey - sb.sy;
        const len = Math.hypot(dx, dy) + 0.001;
        const perpX = -dy / len;
        const perpY =  dx / len;
        const side = Math.random() < 0.5 ? 1 : -1;
        const dodgeDist = 40 + Math.random() * 20;

        bot.moveTo(bot.x + perpX * dodgeDist * side, bot.y + perpY * dodgeDist * side);
        break;
      }
    }
  }

  private makeDecision(bot: Unit, targets: Unit[], obstacles: Obstacle[]): void {
    // Pick closest or lowest HP player target
    let target = targets[0];
    let bestDist = Infinity;
    for (const t of targets) {
      const d = Math.hypot(t.x - bot.x, t.y - bot.y);
      if (d < bestDist) {
        bestDist = d;
        target = t;
      }
    }

    const roll = Math.random();

    if (roll < 0.6) {
      // Aim and start charging throw at target with slight randomized noise
      const spread = (Math.random() - 0.5) * 30;
      bot.startCharge({
        x: target.x + spread,
        y: target.y + spread
      });
      this.decisionTimers.set(bot.id, 0.9 + Math.random() * 0.5);
    } else if (roll < 0.85) {
      // Seek cover or reposition within enemy territory (x: 480 - 750, y: 100 - 500)
      const cover = this.findNearestCover(bot, obstacles);
      if (cover && Math.random() < 0.5) {
        const offset = (Math.random() - 0.5) * 30;
        bot.moveTo(cover.x + 35, cover.y + offset);
      } else {
        const randomX = 520 + Math.random() * 220;
        const randomY = 120 + Math.random() * 360;
        bot.moveTo(randomX, randomY);
      }
      this.decisionTimers.set(bot.id, 1.2 + Math.random() * 0.8);
    } else {
      // Small patrol reposition
      const shiftX = (Math.random() - 0.5) * 50;
      const shiftY = (Math.random() - 0.5) * 60;
      bot.moveTo(bot.x + shiftX, bot.y + shiftY);
      this.decisionTimers.set(bot.id, 0.8 + Math.random() * 0.6);
    }
  }

  private findNearestCover(bot: Unit, obstacles: Obstacle[]): { x: number; y: number } | null {
    let closest: { x: number; y: number } | null = null;
    let minD = Infinity;

    for (const obs of obstacles) {
      if (obs.destroyed) continue;
      let ox = 0, oy = 0;
      if ('radius' in obs) {
        ox = (obs as unknown as { x: number; y: number }).x;
        oy = (obs as unknown as { x: number; y: number }).y;
      } else if ('width' in obs) {
        const sb = obs as unknown as { x: number; y: number; width: number; height: number };
        ox = sb.x + sb.width / 2;
        oy = sb.y + sb.height / 2;
      }
      const d = Math.hypot(ox - bot.x, oy - bot.y);
      if (d < minD && ox > 350) {
        minD = d;
        closest = { x: ox, y: oy };
      }
    }
    return closest;
  }
}
