// === HIGH-FIDELITY ASSET & VISUAL EFFECTS MANAGER ===
// Renders rich winter characters, obstacles, particles, abilities, speech bubbles, and maps

import { UnitState, AIDifficulty, PowerUpType, AIRole } from '../types';
import { Particle } from '../types';

export interface UnitRenderData {
  x: number;
  y: number;
  team: 'player' | 'enemy';
  state: UnitState;
  hp: number;
  maxHp: number;
  facing: number;
  stunTimer: number;
  chargePower: number;
  walkAnim: number;
  isBot?: boolean;
  difficulty?: AIDifficulty;
  role?: AIRole;
  shieldHp?: number;
  activePowerup?: PowerUpType | null;
  speechText?: string | null;
  onIce?: boolean;
  // Horde & Frontline archetype visuals
  archetypeRole?: 'guardian' | 'sniper' | 'rusher' | 'vanguard' | 'engineer' | 'rifleman' | 'raider';
  snowAccum?: number; // 0-1, for corpse snow overlay
  isRepairing?: boolean;
  hasHat?: boolean;
  bootsCount?: number;
  hasLeftArm?: boolean;
  hasRightArm?: boolean;
  isManningGun?: boolean;
  inTrenchBed?: boolean;
}

export interface CorpseRenderData {
  x: number;
  y: number;
  facing: number;
  team: 'player' | 'enemy';
  snowAccum: number; // 0-1
  archetypeRole?: 'guardian' | 'sniper' | 'rusher' | 'vanguard' | 'engineer' | 'rifleman' | 'raider';
}

export interface SnowballRenderData {
  cx: number;
  cy: number;
  cz: number;
  groundY: number;
  dead: boolean;
  isMega?: boolean;
}

export interface PowerUpRenderData {
  x: number;
  y: number;
  type: PowerUpType;
  radius: number;
  pulsePhase: number;
}

export interface FlyingItem {
  type: 'hat' | 'boot_left' | 'boot_right' | 'arm_left' | 'arm_right';
  x: number;
  y: number;
  z: number; // height above ground
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  vAngle: number;
  team: 'player' | 'enemy';
  hatColor: string;
  brimColor: string;
  pompomColor: string;
  groundY: number;
  bounces: number;
  life: number;
}

export class AssetManager {
  public particles: Particle[] = [];
  public flyingDebris: FlyingItem[] = [];

  constructor() {}

  /**
   * Spawns an explosion of snow particles on hit or impact
   */
  public spawnSnowPuff(x: number, y: number, count: number = 12, isMega: boolean = false): void {
    const colors = isMega
      ? ['#fef08a', '#fde047', '#38bdf8', '#ffffff']
      : ['#ffffff', '#e2f0fc', '#cbe5fb', '#93c5fd'];

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * (isMega ? 160 : 100);
      const life = 0.35 + Math.random() * 0.35;

      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        size: 2.5 + Math.random() * (isMega ? 5 : 3.5),
        alpha: 1,
        color: colors[Math.floor(Math.random() * colors.length)],
        life,
        maxLife: life
      });
    }
  }

  /**
   * Spawns flying beanie hat popping off unit with inherited snowball momentum
   */
  public spawnFlyingHat(
    x: number,
    y: number,
    team: 'player' | 'enemy',
    impVx: number = 0,
    impVy: number = 0,
    archetypeRole?: AIRole
  ): void {
    const isPlayer = team === 'player';
    const hatColor = isPlayer
      ? (archetypeRole === 'guardian' ? '#b91c1c' : archetypeRole === 'sniper' ? '#991b1b' : '#dc2626')
      : (archetypeRole === 'guardian' ? '#065f46' : archetypeRole === 'sniper' ? '#047857' : '#10b981');
    const brimColor = isPlayer ? '#fee2e2' : '#d1fae5';
    const pompomColor = isPlayer ? '#fef08a' : '#ffffff';

    this.flyingDebris.push({
      type: 'hat',
      x,
      y: y - 14,
      z: 16,
      vx: impVx * 0.45 + (Math.random() - 0.5) * 60,
      vy: impVy * 0.45 + (Math.random() - 0.5) * 35,
      vz: 175 + Math.random() * 65,
      angle: (Math.random() - 0.5) * 0.5,
      vAngle: (Math.random() - 0.5) * 16,
      team,
      hatColor,
      brimColor,
      pompomColor,
      groundY: y + 10,
      bounces: 2,
      life: 60 // 60 seconds persistence on battlefield
    });
  }

  /**
   * Spawns flying boot (left or right valenok) tumbling sideways
   */
  public spawnFlyingBoot(
    x: number,
    y: number,
    team: 'player' | 'enemy',
    side: 'left' | 'right',
    impVx: number = 0,
    impVy: number = 0
  ): void {
    const sideDir = side === 'left' ? -1 : 1;
    this.flyingDebris.push({
      type: side === 'left' ? 'boot_left' : 'boot_right',
      x: x + sideDir * 6,
      y: y + 10,
      z: 6,
      vx: sideDir * (55 + Math.random() * 35) + impVx * 0.35,
      vy: (Math.random() - 0.5) * 30 + impVy * 0.35,
      vz: 110 + Math.random() * 45,
      angle: 0,
      vAngle: sideDir * 12,
      team,
      hatColor: '#1e293b',
      brimColor: '#e2e8f0',
      pompomColor: '#ffffff',
      groundY: y + 14,
      bounces: 2,
      life: 60
    });
  }

  /**
   * Spawns comical cartoon/snowman stick & mitten arm popping off
   */
  public spawnFlyingArm(
    x: number,
    y: number,
    team: 'player' | 'enemy',
    side: 'left' | 'right',
    impVx: number = 0,
    impVy: number = 0
  ): void {
    const isPlayer = team === 'player';
    const sideDir = side === 'left' ? -1 : 1;
    const sleeveColor = isPlayer ? '#dc2626' : '#10b981';
    const mittenColor = isPlayer ? '#fee2e2' : '#d1fae5';

    this.flyingDebris.push({
      type: side === 'left' ? 'arm_left' : 'arm_right',
      x: x + sideDir * 10,
      y: y - 2,
      z: 10,
      vx: sideDir * (60 + Math.random() * 45) + impVx * 0.45,
      vy: (Math.random() - 0.5) * 40 + impVy * 0.45,
      vz: 135 + Math.random() * 50,
      angle: (Math.random() - 0.5) * 0.6,
      vAngle: sideDir * 15,
      team,
      hatColor: sleeveColor,
      brimColor: mittenColor,
      pompomColor: '#78350f', // stick twig color
      groundY: y + 12,
      bounces: 2,
      life: 60
    });
  }

  /**
   * Spawns flying beanie hat and left/right boots popping off unit upon death!
   */
  public spawnDeathFlyingItems(
    x: number,
    y: number,
    team: 'player' | 'enemy',
    archetypeRole?: 'guardian' | 'sniper' | 'rusher' | 'vanguard' | 'engineer' | 'rifleman' | 'raider',
    impVx: number = 0,
    impVy: number = 0
  ): void {
    this.spawnFlyingHat(x, y, team, impVx, impVy, archetypeRole);
    this.spawnFlyingBoot(x, y, team, 'left', impVx, impVy);
    this.spawnFlyingBoot(x, y, team, 'right', impVx, impVy);
    // 50% chance of comical arm detachment on death
    if (Math.random() < 0.5) {
      this.spawnFlyingArm(x, y, team, Math.random() < 0.5 ? 'right' : 'left', impVx, impVy);
    }
  }

  public updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt; // gravity
      p.alpha = p.life / p.maxLife;
    }

    // Update Flying Debris (Hats and Boots with Arc Physics)
    for (let i = this.flyingDebris.length - 1; i >= 0; i--) {
      const item = this.flyingDebris[i];
      item.life -= dt;
      if (item.life <= 0) {
        this.flyingDebris.splice(i, 1);
        continue;
      }
      if (item.z > 0) {
        item.z += item.vz * dt;
        item.vz -= 360 * dt; // gravity
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        item.angle += item.vAngle * dt;
        if (item.z <= 0) {
          item.z = 0;
          if (item.bounces > 0) {
            item.bounces--;
            item.vz = -item.vz * 0.35;
            item.vx *= 0.5;
            item.vy *= 0.5;
            item.vAngle *= 0.5;
            this.spawnSnowPuff(item.x, item.groundY, 4, false);
          } else {
            item.vz = 0;
            item.vx = 0;
            item.vy = 0;
            item.vAngle = 0;
          }
        }
      }
    }
  }

  public drawParticles(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const p of this.particles) {
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Render Flying and Fallen Hats, Boots, and Cartoon Arms
    for (const item of this.flyingDebris) {
      ctx.save();
      const drawY = item.y - item.z;
      ctx.translate(item.x, drawY);
      ctx.rotate(item.angle);

      // Shadow on ground while flying in air
      if (item.z > 2) {
        ctx.save();
        ctx.globalAlpha = Math.max(0.1, 0.35 - item.z / 200);
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.ellipse(0, item.z, 9, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (item.type === 'hat') {
        // Flying Beanie Hat
        ctx.fillStyle = item.hatColor;
        ctx.beginPath();
        ctx.arc(0, 0, 8, Math.PI, 0);
        ctx.fill();

        // Brim
        ctx.fillStyle = item.brimColor;
        ctx.beginPath();
        ctx.roundRect(-9, -2, 18, 4, 2);
        ctx.fill();

        // Pompom
        ctx.fillStyle = item.pompomColor;
        ctx.beginPath();
        ctx.arc(0, -9, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.type === 'boot_left' || item.type === 'boot_right') {
        // Flying Boot (Valenok)
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.roundRect(-4, -6, 8, 12, 2);
        ctx.fill();

        // Boot sole
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(-5, 4, 10, 2);
      } else if (item.type === 'arm_left' || item.type === 'arm_right') {
        // Cartoon/Snowman Stick & Mitten Arm
        // Bundled cloth sleeve
        ctx.fillStyle = item.hatColor;
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(-4, -4, 14, 8, 3);
        ctx.fill();
        ctx.stroke();

        // Fluffy cuff
        ctx.fillStyle = item.brimColor;
        ctx.fillRect(-5, -5, 4, 10);

        // Round mitten hand
        ctx.fillStyle = item.brimColor;
        ctx.beginPath();
        ctx.arc(12, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
        // Mitten thumb
        ctx.beginPath();
        ctx.arc(10, -3.5, 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Wooden twig stick popping out of the shoulder joint
        ctx.fillStyle = '#78350f';
        ctx.fillRect(-10, -2, 6, 4);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Draws a Unit with rich winter gear, expressions, speech barks, and shield halos
   */
  public drawUnit(ctx: CanvasRenderingContext2D, u: UnitRenderData, isSelected: boolean): void {
    ctx.save();
    ctx.translate(u.x, u.y);

    const isKnockedOut = u.state === UnitState.KnockedOut;
    const isStunned = u.state === UnitState.Stunned;
    const isHardBot = !!(u.isBot && u.difficulty === 'hard');

    if (isKnockedOut) {
      ctx.globalAlpha = 0.55;
      ctx.rotate(u.facing * Math.PI * 0.45);
    }

    // 1. Selection Ring
    if (isSelected && !isKnockedOut) {
      ctx.save();
      ctx.strokeStyle = '#258cfb';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 16, 18, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Soft ground shadow & Team Color Base Glow
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#102a45';
    ctx.beginPath();
    ctx.ellipse(0, 16, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Vibrant Team Foot Under-Glow (Instant Red vs Green identification!)
    if (!isKnockedOut) {
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = u.team === 'player' ? '#ef4444' : '#10b981';
      ctx.beginPath();
      ctx.ellipse(0, 16, 16, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Ice Slide Trail
    if (u.onIce && u.state === UnitState.Moving) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-u.facing * 8, 14);
      ctx.lineTo(-u.facing * 20, 14);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Boots (or Woolen Socks if Knocked Out / lost boots!)
    const bootsCount = u.bootsCount !== undefined ? u.bootsCount : (isKnockedOut ? 0 : 2);
    const isLimping = bootsCount === 1 && !isKnockedOut;
    const limpSpeed = isLimping ? 14 : 10;
    const legOffset = u.state === UnitState.Moving ? Math.sin(u.walkAnim * limpSpeed) * 5 : 0;
    const hopY = (isLimping && u.state === UnitState.Moving) ? -Math.abs(Math.sin(u.walkAnim * limpSpeed)) * 4.5 : 0;

    // Draw Left Foot
    if (bootsCount >= 2 && !isKnockedOut) {
      ctx.fillStyle = '#222730';
      ctx.beginPath();
      ctx.roundRect(-7 + legOffset, 10 + hopY, 6, 8, 2);
      ctx.fill();
      ctx.fillStyle = '#e2f0fc'; // snow on soles
      ctx.fillRect(-7 + legOffset, 16 + hopY, 6, 2);
    } else {
      // Left bare foot in woolen sock
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(-6 + legOffset, 11 + hopY, 5, 7, 2);
      ctx.fill();
      ctx.fillStyle = u.team === 'player' ? '#dc2626' : '#16a34a';
      ctx.fillRect(-6 + legOffset, 13 + hopY, 5, 2);
    }

    // Draw Right Foot
    if (bootsCount >= 1 && !isKnockedOut) {
      ctx.fillStyle = '#222730';
      ctx.beginPath();
      ctx.roundRect(1 - legOffset, 10 + hopY, 6, 8, 2);
      ctx.fill();
      ctx.fillStyle = '#e2f0fc';
      ctx.fillRect(1 - legOffset, 16 + hopY, 6, 2);
    } else {
      // Right bare foot in woolen sock
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(1 - legOffset, 11 + hopY, 5, 7, 2);
      ctx.fill();
      ctx.fillStyle = u.team === 'player' ? '#dc2626' : '#16a34a';
      ctx.fillRect(1 - legOffset, 13 + hopY, 5, 2);
    }

    // 5. Puffer Winter Jacket (CRYSTAL-CLEAR RED vs GREEN TEAMS)
    const isPlayer = u.team === 'player';
    const archetypeRole = u.archetypeRole;
    let jacketColor: string;
    let darkTrim: string;

    if (isPlayer) {
      // === VIBRANT RED TEAM (ALLIES / PLAYER) ===
      if (archetypeRole === 'guardian')      { jacketColor = '#b91c1c'; darkTrim = '#fee2e2'; }
      else if (archetypeRole === 'sniper')   { jacketColor = '#991b1b'; darkTrim = '#fca5a5'; }
      else if (archetypeRole === 'rusher')   { jacketColor = '#ef4444'; darkTrim = '#7f1d1d'; }
      else if (archetypeRole === 'vanguard') { jacketColor = '#c1121f'; darkTrim = '#fde047'; }
      else { jacketColor = '#dc2626'; darkTrim = '#991b1b'; }
    } else {
      // === VIBRANT GREEN TEAM (ENEMIES) ===
      if (archetypeRole === 'guardian')      { jacketColor = '#065f46'; darkTrim = '#d1fae5'; }
      else if (archetypeRole === 'sniper')   { jacketColor = '#047857'; darkTrim = '#a7f3d0'; }
      else if (archetypeRole === 'rusher')   { jacketColor = '#16a34a'; darkTrim = '#064e3b'; }
      else if (archetypeRole === 'vanguard') { jacketColor = '#15803d'; darkTrim = '#fde047'; }
      else { jacketColor = '#10b981'; darkTrim = '#064e3b'; }
    }

    ctx.fillStyle = jacketColor;
    ctx.strokeStyle = darkTrim;
    ctx.lineWidth = isHardBot ? 2.5 : 2;
    ctx.beginPath();
    ctx.roundRect(-12, -8, 24, 20, 6);
    ctx.fill();
    ctx.stroke();

    // 5b. Arms & Mittens (or Comical Missing Arm Stitch Patches / Gunner Stance)
    const mittenColor = isPlayer ? '#fee2e2' : '#d1fae5';
    if (u.isManningGun && !isKnockedOut) {
      // Both arms thrust forward holding machine gun swivel handles
      ctx.fillStyle = jacketColor;
      ctx.strokeStyle = darkTrim;
      ctx.lineWidth = 1.5;
      const reachX = u.facing * 12;
      ctx.beginPath();
      ctx.roundRect(reachX - 3, -4, 10 * u.facing, 6, 2);
      ctx.fill();
      ctx.stroke();

      // Gripping Mittens
      ctx.fillStyle = mittenColor;
      ctx.beginPath();
      ctx.arc(reachX + u.facing * 8, -2, 3.5, 0, Math.PI * 2);
      ctx.arc(reachX + u.facing * 8, 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Left Arm / Sleeve
      if (u.hasLeftArm !== false && !isKnockedOut) {
        ctx.fillStyle = jacketColor;
        ctx.strokeStyle = darkTrim;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-15, -4, 5, 10, 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = mittenColor;
        ctx.beginPath();
        ctx.arc(-13, 7, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (!isKnockedOut) {
        // Comical stitch patch 'X' where left arm detached
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-15, -2); ctx.lineTo(-11, 2);
        ctx.moveTo(-11, -2); ctx.lineTo(-15, 2);
        ctx.stroke();
        // Tiny cotton fluff
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-13, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Right Arm / Sleeve
      if (u.hasRightArm !== false && !isKnockedOut) {
        ctx.fillStyle = jacketColor;
        ctx.strokeStyle = darkTrim;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(10, -4, 5, 10, 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = mittenColor;
        ctx.beginPath();
        ctx.arc(13, 7, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (!isKnockedOut) {
        // Comical stitch patch 'X' where right arm detached
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(11, -2); ctx.lineTo(15, 2);
        ctx.moveTo(15, -2); ctx.lineTo(11, 2);
        ctx.stroke();
        // Tiny cotton fluff
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(13, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Jacket quilt lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-11, -1); ctx.lineTo(11, -1);
    ctx.moveTo(-11, 5);  ctx.lineTo(11, 5);
    ctx.stroke();

    // Fur trim at bottom
    ctx.fillStyle = isHardBot ? '#fef08a' : '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(-12, 8, 24, 4, 2);
    ctx.fill();

    // 6. Scarf with trailing tail (matches team accents)
    ctx.fillStyle = isPlayer ? '#fee2e2' : '#d1fae5';
    ctx.strokeStyle = isPlayer ? '#991b1b' : '#065f46';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-11, -11, 22, 6, 3);
    ctx.fill();
    ctx.stroke();

    // Scarf tail hanging
    ctx.beginPath();
    ctx.moveTo(-u.facing * 4, -8);
    ctx.lineTo(-u.facing * 8, 3);
    ctx.lineTo(-u.facing * 4, 4);
    ctx.lineTo(-u.facing * 1, -8);
    ctx.fill();
    ctx.stroke();

    // 7. Head & Rosy Cheeks
    ctx.fillStyle = '#ffd6a5';
    ctx.strokeStyle = '#382b26';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, -14, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rosy cheeks
    ctx.fillStyle = 'rgba(244, 63, 94, 0.45)';
    ctx.beginPath();
    ctx.arc(u.facing * 4, -12, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#1e293b';
    if (isKnockedOut) {
      // X X eyes
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-4, -16); ctx.lineTo(-1, -13);
      ctx.moveTo(-1, -16); ctx.lineTo(-4, -13);
      ctx.moveTo(1, -16);  ctx.lineTo(4, -13);
      ctx.moveTo(4, -16);  ctx.lineTo(1, -13);
      ctx.stroke();
    } else if (isStunned) {
      // Spiral / swirly eyes
      ctx.beginPath();
      ctx.arc(-3, -14, 2, 0, Math.PI * 2);
      ctx.arc(3, -14, 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Normal cute eyes looking in facing direction
      const eyeDir = u.facing * 2;
      ctx.beginPath();
      ctx.arc(-2 + eyeDir, -14, 1.8, 0, Math.PI * 2);
      ctx.arc(3 + eyeDir, -14, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Beanie Hat (OR Funny Messy Hair if Hat flew off / Knocked Out!)
    const showBareHead = u.hasHat === false || isKnockedOut;
    if (showBareHead) {
      // Hat popped off! Bare head with cute messy hair tufts
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(-4, -20, 2.8, 0, Math.PI * 2);
      ctx.arc(0, -22, 3.2, 0, Math.PI * 2);
      ctx.arc(4, -20, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const hatColor = isPlayer
        ? (archetypeRole === 'guardian' ? '#991b1b' : archetypeRole === 'sniper' ? '#7f1d1d' : '#b91c1c')
        : (archetypeRole === 'guardian' ? '#064e3b' : archetypeRole === 'sniper' ? '#047857' : '#065f46');

      // Sniper: taller hat arc
      const hatTopY = archetypeRole === 'sniper' ? -24 : -18;
      ctx.fillStyle = hatColor;
      ctx.beginPath();
      ctx.arc(0, hatTopY, 9, Math.PI, 0);
      ctx.fill();
      if (archetypeRole === 'sniper') {
        // Extend the tall hat cylinder
        ctx.fillRect(-9, hatTopY, 18, 6);
      }

      // Beanie Brim
      ctx.fillStyle = isPlayer ? '#fee2e2' : '#d1fae5';
      ctx.beginPath();
      ctx.roundRect(-10, -19, 20, 4, 2);
      ctx.fill();

      // Rusher: headband across brim
      if (archetypeRole === 'rusher') {
        ctx.fillStyle = isPlayer ? '#fca5a5' : '#34d399';
        ctx.beginPath();
        ctx.roundRect(-10, -20, 20, 3, 2);
        ctx.fill();
      }

      // Pompom
      ctx.fillStyle = isPlayer ? '#fef08a' : '#ffffff';
      ctx.strokeStyle = '#b0c4de';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, archetypeRole === 'sniper' ? -34 : -28, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Snowball in hand while charging
    if (u.state === UnitState.Charging) {
      const chargeScale = 0.5 + u.chargePower * 0.7;
      const isMega = u.activePowerup === 'mega_snowball';

      ctx.fillStyle = isMega ? '#fef08a' : '#ffffff';
      ctx.strokeStyle = isMega ? '#eab308' : '#2b78dc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(u.facing * 14, -2, (isMega ? 10 : 6) * chargeScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 8. Snow Shield Bubble
    if (u.shieldHp && u.shieldHp > 0 && !isKnockedOut) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.fillStyle = 'rgba(186, 230, 253, 0.3)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 9. Stunned Visual: Orbiting Stars
    if (isStunned && !isKnockedOut) {
      this.drawStunStars(ctx, u.stunTimer);
    }

    // 10. HP Dots
    this.drawHP(ctx, u.hp, u.maxHp, jacketColor, darkTrim);

    // 11. Tactical Role & Veteran Badges for Bots
    if (u.isBot && !isKnockedOut) {
      ctx.save();
      ctx.font = 'bold 8.5px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';

      let yOffset = -42;
      if (isHardBot) {
        ctx.fillStyle = '#f59e0b';
        ctx.shadowColor = 'rgba(245, 158, 11, 0.6)';
        ctx.shadowBlur = 6;
        ctx.fillText('★ VETERAN', 0, yOffset);
        ctx.shadowBlur = 0;
        yOffset -= 9;
      }

      if (u.role) {
        const roleLabels: Record<AIRole, { text: string; color: string }> = {
          distractor: { text: '⚡ PUSHER',    color: '#ea580c' },
          flanker:    { text: '🗡️ FLANKER',   color: '#0284c7' },
          artillery:  { text: '🎯 ARTILLERY', color: '#7c3aed' },
          guardian:   { text: '🛡️ GUARDIAN',  color: '#1d4ed8' },
          sniper:     { text: '🎯 SNIPER',    color: '#6d28d9' },
          rusher:     { text: '⚡ RUSHER',    color: '#dc2626' },
          vanguard:   { text: '⚔️ VANGUARD',  color: '#b45309' },
          engineer:   { text: '🔨 ENGINEER',  color: '#0284c7' },
          rifleman:   { text: '🎯 RIFLEMAN',  color: '#6366f1' },
          raider:     { text: '⚔️ RAIDER',    color: '#e11d48' }
        };
        const info = roleLabels[u.role];
        if (info) {
          ctx.fillStyle = info.color;
          ctx.fillText(info.text, 0, yOffset);
        }
      }
      ctx.restore();
    }

    // 11b. Engineer Repairing Animation
    if (u.isRepairing && !isKnockedOut) {
      ctx.save();
      const swing = Math.sin(Date.now() * 0.015) * 0.45;
      ctx.translate(u.facing * 14, -6);
      ctx.rotate(swing);
      // Draw shovel / hammer
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-2, -14, 4, 18);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-7, -18, 14, 6);
      // Sparkle
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 9px sans-serif';
      ctx.fillText('✨', 4, -12);
      ctx.restore();

      // "REPAIRING" mini banner
      ctx.save();
      ctx.font = 'bold 8px monospace';
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'center';
      ctx.fillText('🛠️ REPAIRING', 0, -52);
      ctx.restore();
    }

    // 12. Comic Speech Bubble
    if (u.speechText) {
      this.drawSpeechBubble(ctx, u.speechText, 0, -38);
    }

    ctx.restore();
  }

  private drawSpeechBubble(ctx: CanvasRenderingContext2D, text: string, bx: number, by: number): void {
    ctx.save();
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    const textW = ctx.measureText(text).width;
    const bubbleW = textW + 14;
    const bubbleH = 18;
    const bubbleX = bx - bubbleW / 2;
    const bubbleY = by - bubbleH;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.strokeStyle = '#258cfb';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bubbleX, bubbleY, bubbleW, bubbleH, 7);
    ctx.fill();
    ctx.stroke();

    // Tail
    ctx.beginPath();
    ctx.moveTo(bx - 3, bubbleY + bubbleH);
    ctx.lineTo(bx, bubbleY + bubbleH + 4);
    ctx.lineTo(bx + 3, bubbleY + bubbleH);
    ctx.fill();

    ctx.fillStyle = '#1e3a8a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx, bubbleY + bubbleH / 2 + 0.5);
    ctx.restore();
  }

  private drawStunStars(ctx: CanvasRenderingContext2D, timer: number): void {
    const starCount = 3;
    const radius = 14;
    const speed = timer * 10;
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 1;

    for (let i = 0; i < starCount; i++) {
      const angle = speed + (i * (Math.PI * 2 / starCount));
      const sx = Math.cos(angle) * radius;
      const sy = -32 + Math.sin(angle) * 4;

      ctx.beginPath();
      ctx.arc(sx, sy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawHP(
    ctx: CanvasRenderingContext2D,
    hp: number,
    maxHp: number,
    fullColor: string,
    darkTrim: string
  ): void {
    const dotR = 3.5;
    const spacing = 9;
    const totalW = maxHp * spacing - (spacing - dotR * 2);
    const startX = -totalW / 2;
    const y = -34;

    for (let i = 0; i < maxHp; i++) {
      const isFull = i < hp;
      ctx.fillStyle = isFull ? fullColor : 'rgba(180, 200, 220, 0.4)';
      ctx.strokeStyle = isFull ? darkTrim : 'rgba(100, 120, 140, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(startX + i * spacing, y, dotR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  /**
   * Draws a Snowball with parabolic height offset and shadow
   */
  public drawSnowball(ctx: CanvasRenderingContext2D, sb: SnowballRenderData): void {
    if (sb.dead) return;

    const isMega = !!sb.isMega;
    const r = isMega ? 13 : 7;
    const shadowScale = Math.max(0.2, 1 - sb.cz / 130);

    // Ground Shadow
    ctx.save();
    ctx.globalAlpha = 0.35 * shadowScale;
    ctx.fillStyle = '#1c3450';
    ctx.beginPath();
    ctx.ellipse(sb.cx, sb.groundY, (r + 2) * shadowScale, ((r + 2) / 2) * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Snowball Body at (cx, cy)
    ctx.save();
    if (isMega) {
      // Golden/Fiery aura
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(sb.cx, sb.cy, r + 7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = 'rgba(210, 235, 255, 0.6)';
      ctx.beginPath();
      ctx.arc(sb.cx, sb.cy, r + 5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.fillStyle = isMega ? '#fef08a' : '#ffffff';
    ctx.strokeStyle = isMega ? '#ca8a04' : '#2b78dc';
    ctx.lineWidth = isMega ? 3 : 2;
    ctx.beginPath();
    ctx.arc(sb.cx, sb.cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(sb.cx - r * 0.3, sb.cy - r * 0.3, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Draws a PowerUp pickup item with pulsing hover animation
   */
  public drawPowerUp(ctx: CanvasRenderingContext2D, pu: PowerUpRenderData): void {
    const bob = Math.sin(pu.pulsePhase) * 4;
    const y = pu.y + bob;

    ctx.save();
    // Shadow
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#102a45';
    ctx.beginPath();
    ctx.ellipse(pu.x, pu.y + 16, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pulsing aura
    ctx.globalAlpha = 0.35 + Math.sin(pu.pulsePhase * 2) * 0.15;
    const auraColors: Record<PowerUpType, string> = {
      mega_snowball: '#facc15',
      tri_shot: '#38bdf8',
      snow_shield: '#4ade80'
    };
    ctx.fillStyle = auraColors[pu.type];
    ctx.beginPath();
    ctx.arc(pu.x, y, pu.radius + 6, 0, Math.PI * 2);
    ctx.fill();

    // Inner orb
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = auraColors[pu.type];
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(pu.x, y, pu.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Icon
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const icons: Record<PowerUpType, string> = {
      mega_snowball: '💥',
      tri_shot: '🏹',
      snow_shield: '🛡️'
    };
    ctx.fillText(icons[pu.type], pu.x, y + 1);
    ctx.restore();
  }

  /**
   * Visual Aiming Indicator
   */
  public drawAimIndicator(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    powerRatio: number
  ): void {
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#258cfb';
    ctx.lineWidth = 2.5;

    const dist = Math.hypot(tx - sx, ty - sy);
    const maxH = Math.min(120, dist / 3.5);
    const steps = 24;

    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = sx + (tx - sx) * t;
      const groundY = sy + (ty - sy) * t;
      const z = maxH * 4 * t * (1 - t);
      const y = groundY - z;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Landing target reticle
    ctx.strokeStyle = `rgba(230, 40, 60, ${0.4 + powerRatio * 0.6})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(tx, ty, 14, 8, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(tx - 6, ty); ctx.lineTo(tx + 6, ty);
    ctx.moveTo(tx, ty - 4); ctx.lineTo(tx, ty + 4);
    ctx.stroke();

    // Power gauge ring
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * powerRatio);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Destructible Snowbank
   */
  public drawSnowbank(ctx: CanvasRenderingContext2D, sb: { x: number; y: number; width: number; height: number; hp: number; maxHp: number; destroyed: boolean }): void {
    if (sb.destroyed) return;
    const hpRatio = sb.hp / sb.maxHp;
    const x = sb.x, y = sb.y, w = sb.width, h = sb.height;
    const cx = x + w / 2, cy = y + h / 2;
    const rx = w / 2, ry = h / 2;

    ctx.save();
    ctx.fillStyle = 'rgba(50, 110, 180, 0.16)';
    ctx.beginPath();
    ctx.ellipse(cx + 4, cy + ry * 0.5 + 4, rx * 1.05, ry * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, cy + ry * 0.6);
    ctx.bezierCurveTo(x, y + h * 0.1, cx - rx * 0.4, y, cx, y);
    ctx.bezierCurveTo(cx + rx * 0.4, y, x + w, y + h * 0.1, x + w, cy + ry * 0.6);
    ctx.closePath();

    const grad = ctx.createRadialGradient(cx - rx * 0.2, cy - ry * 0.3, rx * 0.1, cx, cy, rx * 1.2);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.6, '#e2f0fc');
    grad.addColorStop(1, '#c1def8');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(110, 175, 235, 0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Cracks
    if (hpRatio < 1) {
      ctx.strokeStyle = '#7aa8d2';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 2); ctx.lineTo(cx + 2, cy + 6); ctx.lineTo(cx - 3, cy + 12);
      ctx.stroke();
    }
    if (hpRatio <= 0.35) {
      ctx.strokeStyle = '#5a90c2';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx + 12, cy - 6); ctx.lineTo(cx + 6, cy + 3); ctx.lineTo(cx + 14, cy + 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Stone Wall (Fortress)
   */
  public drawWall(ctx: CanvasRenderingContext2D, wall: { x: number; y: number; width: number; height: number; hp: number; maxHp: number; destroyed: boolean }): void {
    if (wall.destroyed) return;
    const { x, y, width: w, height: h } = wall;

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(x + 4, y + 4, w, h);

    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, '#cbd5e1');
    grad.addColorStop(0.5, '#94a3b8');
    grad.addColorStop(1, '#64748b');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 3);
    ctx.fill();
    ctx.stroke();

    // Snow cap
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(x, y, w, 5);
    ctx.restore();
  }

  /**
   * Boulder (Blizzard Ridge)
   */
  public drawBoulder(ctx: CanvasRenderingContext2D, rock: { x: number; y: number; width: number; height: number }): void {
    const { x, y, width: w, height: h } = rock;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(x + w / 2 + 3, y + h / 2 + 4, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();

    // Snow on top
    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + 6, w * 0.45, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Pine Tree
   */
  public drawPineTree(ctx: CanvasRenderingContext2D, tree: { x: number; y: number; radius: number }): void {
    const px = tree.x, py = tree.y, r = tree.radius;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.beginPath();
    ctx.ellipse(px + 4, py + r * 0.4 + 4, r * 0.7, r * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();

    const trunkW = r * 0.22, trunkH = r * 0.6;
    ctx.fillStyle = '#4c2d15';
    ctx.strokeStyle = '#2b1706';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(px - trunkW / 2, py + r * 0.1, trunkW, trunkH);
    ctx.fill();
    ctx.stroke();

    const layers = [
      { scale: 1.0,  yOff: r * 0.15 },
      { scale: 0.75, yOff: -r * 0.22 },
      { scale: 0.5,  yOff: -r * 0.58 },
    ];

    for (const layer of layers) {
      const lr = r * layer.scale;
      const ly = py + layer.yOff;
      ctx.fillStyle = '#166534';
      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, ly - lr);
      ctx.lineTo(px + lr * 0.9, ly + lr * 0.55);
      ctx.lineTo(px - lr * 0.9, ly + lr * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const snowR = lr * 0.42;
      ctx.fillStyle = '#f1f8fe';
      ctx.beginPath();
      ctx.moveTo(px, ly - lr);
      ctx.lineTo(px + snowR * 0.8, ly - lr + snowR * 0.9);
      ctx.lineTo(px - snowR * 0.8, ly - lr + snowR * 0.9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Draws the glistening Frozen Ice Lake ellipse
   */
  public drawIceSurface(ctx: CanvasRenderingContext2D, bounds: { cx: number; cy: number; rx: number; ry: number }): void {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(bounds.cx, bounds.cy, bounds.rx, bounds.ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 3;
    ctx.fill();
    ctx.stroke();

    // Ice cracks / scratches
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bounds.cx - bounds.rx * 0.5, bounds.cy - 10);
    ctx.lineTo(bounds.cx - bounds.rx * 0.2, bounds.cy + 15);
    ctx.lineTo(bounds.cx + bounds.rx * 0.3, bounds.cy - 5);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Spawns a larger knockout snow puff (used for fallen unit removal)
   */
  public spawnKnockoutPuff(x: number, y: number): void {
    this.spawnSnowPuff(x, y, 20, false);
  }

  /**
   * Draws a knocked-out / fallen unit lying flat on the ground layer
   * with an accumulating snow overlay (snowAccum 0→1 over 300 seconds).
   */
  public drawCorpse(ctx: CanvasRenderingContext2D, c: CorpseRenderData): void {
    ctx.save();
    ctx.translate(c.x, c.y);

    // Lying flat: rotate 90° in facing direction
    ctx.rotate(c.facing * (Math.PI / 2));
    ctx.globalAlpha = 0.50;

    // Soft ground shadow
    ctx.save();
    ctx.fillStyle = '#102a45';
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    ctx.ellipse(0, 16, 20, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Boots flew off on fatal hit! Feet in woolen socks
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.roundRect(-6, 11, 5, 7, 2);
    ctx.roundRect(1, 11, 5, 7, 2);
    ctx.fill();
    ctx.fillStyle = c.team === 'player' ? '#dc2626' : '#16a34a';
    ctx.fillRect(-6, 13, 5, 2);
    ctx.fillRect(1, 13, 5, 2);

    // Jacket (Vibrant RED for player, Vibrant GREEN for enemy)
    const isPlayer = c.team === 'player';
    const jacketColor = isPlayer
      ? (c.archetypeRole === 'guardian' ? '#b91c1c' : c.archetypeRole === 'sniper' ? '#991b1b' : '#dc2626')
      : (c.archetypeRole === 'guardian' ? '#065f46' : c.archetypeRole === 'sniper' ? '#047857' : '#10b981');

    ctx.fillStyle = jacketColor;
    ctx.beginPath();
    ctx.roundRect(-12, -8, 24, 20, 6);
    ctx.fill();

    // Head (Hat flew off on fatal hit!)
    ctx.fillStyle = '#ffd6a5';
    ctx.strokeStyle = '#382b26';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, -14, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute messy hair tufts (no hat)
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(-4, -20, 2.5, 0, Math.PI * 2);
    ctx.arc(0, -22, 3, 0, Math.PI * 2);
    ctx.arc(4, -20, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // X eyes (knocked out)
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-4, -16); ctx.lineTo(-1, -13);
    ctx.moveTo(-1, -16); ctx.lineTo(-4, -13);
    ctx.moveTo(1, -16);  ctx.lineTo(4, -13);
    ctx.moveTo(4, -16);  ctx.lineTo(1, -13);
    ctx.stroke();

    ctx.globalAlpha = 0.50;

    // Snow accumulation white overlay — fades in over time
    if (c.snowAccum > 0) {
      ctx.fillStyle = '#e2f0fc';
      ctx.globalAlpha = c.snowAccum * 0.65;
      ctx.beginPath();
      ctx.roundRect(-13, -18, 26, 32, 8);
      ctx.fill();

      // Snow drift dots
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = c.snowAccum * 0.5;
      for (let i = -10; i <= 10; i += 5) {
        ctx.beginPath();
        ctx.arc(i, -5 + (i % 3) * 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  /**
   * Spawns a massive mortar blast explosion with shockwave and snow debris
   */
  public spawnMortarExplosion(x: number, y: number): void {
    this.spawnSnowPuff(x, y, 35, true);

    // Additional dark dirt / wood splinter particles
    const debrisColors = ['#451a03', '#78350f', '#0284c7', '#ffffff', '#e0f2fe'];
    for (let i = 0; i < 22; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 140;
      const life = 0.4 + Math.random() * 0.4;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 35,
        size: 3 + Math.random() * 4,
        alpha: 1,
        color: debrisColors[Math.floor(Math.random() * debrisColors.length)],
        life,
        maxLife: life
      });
    }
  }

  /**
   * Draws the stationary Heavy Snow-Cannon (Снігова гармата)
   */
  public drawSnowCannon(
    ctx: CanvasRenderingContext2D,
    cannon: {
      team: 'player' | 'enemy';
      x: number;
      y: number;
      hp: number;
      maxHp: number;
      destroyed: boolean;
      barrelAngle: number;
      recoil: number;
      isReadyToFire: boolean;
    },
    isPlayerControlling: boolean = false
  ): void {
    ctx.save();
    ctx.translate(cannon.x, cannon.y);

    const isPlayerTeam = cannon.team === 'player';
    const primaryColor = isPlayerTeam ? '#e63946' : '#10b981';
    const darkColor    = isPlayerTeam ? '#991b1b' : '#047857';

    // 1. Ground Shadow
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, 18, 36, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (cannon.destroyed) {
      // Destroyed / Wrecked Cannon
      ctx.globalAlpha = 0.65;
      // Broken carriage
      ctx.fillStyle = '#451a03';
      ctx.fillRect(-22, 2, 44, 14);
      // Collapsed barrel
      ctx.save();
      ctx.rotate(0.3);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-12, -8, 38, 16);
      ctx.restore();
      // Smoke puff
      ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.beginPath();
      ctx.arc(0, -6, 12, 0, Math.PI * 2);
      ctx.fill();

      // "WRECKED" text
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('WRECKED', 0, -24);
      ctx.restore();
      return;
    }

    // 2. Wooden Mortar Carriage / Base
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-24, 0, 48, 20, 4);
    ctx.fill();
    ctx.stroke();

    // Snow banked on chassis
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(-22, 14, 44, 6, 2);
    ctx.fill();

    // Wheels / Reinforcements
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-18, 14, 9, 0, Math.PI * 2);
    ctx.arc(18, 14, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Wheel spokes
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(-18, 14, 3, 0, Math.PI * 2);
    ctx.arc(18, 14, 3, 0, Math.PI * 2);
    ctx.fill();

    // 3. Mortar Barrel (with Recoil offset)
    ctx.save();
    // Pivot at center of carriage
    ctx.translate(0, -2);
    ctx.rotate(cannon.barrelAngle);

    const recoilOffset = -cannon.recoil * 9;

    // Mortar Barrel Body
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-10 + recoilOffset, -11, 40, 22, 4);
    ctx.fill();
    ctx.stroke();

    // Brass Reinforcing Rings
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(4 + recoilOffset, -12, 5, 24);
    ctx.fillRect(18 + recoilOffset, -12, 5, 24);

    // Muzzle Rim
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(30 + recoilOffset, 0, 4, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // 4. Team Banner / Heraldry
    ctx.fillStyle = primaryColor;
    ctx.strokeStyle = darkColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-12, -18, 24, 14, 3);
    ctx.fill();
    ctx.stroke();

    ctx.font = 'bold 9px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('💣', 0, -11);

    // 5. Cannon Health Bar
    const barW = 54;
    const barH = 6;
    const barX = -barW / 2;
    const barY = -36;
    const hpRatio = Math.max(0, cannon.hp / cannon.maxHp);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);

    const hpColor = hpRatio > 0.5 ? '#22c55e' : (hpRatio > 0.25 ? '#eab308' : '#ef4444');
    ctx.fillStyle = hpColor;
    ctx.fillRect(barX, barY, barW * hpRatio, barH);

    ctx.font = 'bold 8px monospace';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(`${cannon.hp}/${cannon.maxHp}`, 0, barY - 4);

    // 6. Manual Player Operation Badge
    if (isPlayerControlling) {
      ctx.save();
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 9px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🎯 CANNON OPERATOR READY!', 0, -48);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Draws a Mortar projectile with expanding ground warning reticle
   */
  public drawMortarSnowball(
    ctx: CanvasRenderingContext2D,
    mortar: {
      cx: number;
      cy: number;
      cz: number;
      groundY: number;
      t: number;
      dead: boolean;
      radius: number;
      splashRadius: number;
    }
  ): void {
    if (mortar.dead) return;

    // 1. Ground Impact Warning Reticle & Shadow
    // Shadow expands and turns into an intense red/orange hazard reticle as it nears impact
    const progress = mortar.t; // 0 to 1
    const reticleScale = 0.35 + progress * 0.65;
    const shadowAlpha = 0.2 + progress * 0.5;

    ctx.save();
    // Inner dark shadow
    ctx.globalAlpha = shadowAlpha;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(
      mortar.cx,
      mortar.groundY,
      (mortar.radius + 6) * reticleScale,
      ((mortar.radius + 6) / 2) * reticleScale,
      0, 0, Math.PI * 2
    );
    ctx.fill();

    // Outer hazard splash warning ring
    ctx.strokeStyle = progress > 0.65 ? 'rgba(239, 68, 68, 0.85)' : 'rgba(245, 158, 11, 0.65)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.ellipse(
      mortar.cx,
      mortar.groundY,
      mortar.splashRadius * reticleScale,
      (mortar.splashRadius / 2) * reticleScale,
      0, 0, Math.PI * 2
    );
    ctx.stroke();

    // Crosshair on ground
    if (progress > 0.5) {
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
      ctx.lineWidth = 1.5;
      const chSize = 8;
      ctx.beginPath();
      ctx.moveTo(mortar.cx - chSize, mortar.groundY);
      ctx.lineTo(mortar.cx + chSize, mortar.groundY);
      ctx.moveTo(mortar.cx, mortar.groundY - chSize / 2);
      ctx.lineTo(mortar.cx, mortar.groundY + chSize / 2);
      ctx.stroke();
    }
    ctx.restore();

    // 2. High-Flying Giant Snowball Body
    ctx.save();
    const r = mortar.radius;

    // Glowing mortar fiery/frost aura
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(mortar.cx, mortar.cy, r + 7, 0, Math.PI * 2);
    ctx.fill();

    // Giant Snowball core
    ctx.globalAlpha = 1.0;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(mortar.cx, mortar.cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(mortar.cx - r * 0.3, mortar.cy - r * 0.3, r * 0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Draws Segmented Snow Barrier along the trench parapet
   * 3 Stages: Full -> Cracked -> Crumbling -> Low Snow Pile
   */
  public drawSnowBarrier(
    ctx: CanvasRenderingContext2D,
    barrier: {
      x: number;
      y: number;
      width: number;
      height: number;
      hp: number;
      maxHp: number;
      stage: 'full' | 'cracked' | 'crumbling' | 'destroyed';
      destroyed: boolean;
      team: 'player' | 'enemy';
    }
  ): void {
    const { x, y, width: w, height: h, hp, maxHp, stage } = barrier;
    const isPlayerTeam = barrier.team === 'player';
    const accentColor = isPlayerTeam ? '#ef4444' : '#10b981';

    ctx.save();

    // 1. Destroyed Stage: Low snow rubble pile
    if (stage === 'destroyed') {
      ctx.globalAlpha = 0.55;
      // Shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2 + 4, w * 0.9, h * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();

      // Flat snow rubble
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, w * 0.75, h * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // "REBUILD" marker badge
      ctx.font = 'bold 8px monospace';
      ctx.fillStyle = accentColor;
      ctx.textAlign = 'center';
      ctx.fillText('🔨 REBUILD', x + w / 2, y + h / 2 - 8);

      ctx.restore();
      return;
    }

    // 2. Intact / Damaged Stages (Full, Cracked, Crumbling)
    // Ground Shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.fillRect(x + 3, y + 4, w, h);

    // Wall main snow mass
    const grad = ctx.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, '#f8fafc');
    grad.addColorStop(0.5, '#e2e8f0');
    grad.addColorStop(1, '#cbd5e1');

    ctx.fillStyle = grad;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.fill();
    ctx.stroke();

    // Wooden reinforcement logs / sandbags
    ctx.fillStyle = '#78350f';
    ctx.fillRect(x - 2, y + 6, 4, h - 12);
    ctx.fillRect(x + w - 2, y + 6, 4, h - 12);

    // Stage-specific details
    if (stage === 'cracked' || stage === 'crumbling') {
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.8;
      // Mid crack
      ctx.beginPath();
      ctx.moveTo(x + 4, y + h * 0.3);
      ctx.lineTo(x + w * 0.6, y + h * 0.45);
      ctx.lineTo(x + 6, y + h * 0.6);
      ctx.stroke();
    }

    if (stage === 'crumbling') {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.2;
      // Second deep fissure
      ctx.beginPath();
      ctx.moveTo(x + w - 4, y + h * 0.2);
      ctx.lineTo(x + w * 0.35, y + h * 0.35);
      ctx.lineTo(x + w - 6, y + h * 0.7);
      ctx.stroke();
    }

    // Mini Health dots / bar
    const barW = w - 4;
    const barH = 3.5;
    const barX = x + 2;
    const barY = y - 7;
    const hpRatio = hp / maxHp;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = hpRatio > 0.6 ? '#22c55e' : hpRatio > 0.3 ? '#eab308' : '#ef4444';
    ctx.fillRect(barX, barY, barW * hpRatio, barH);

    ctx.restore();
  }

  /**
   * Draws Barbwire entanglement in No Man's Land
   */
  public drawBarbwire(
    ctx: CanvasRenderingContext2D,
    wire: { x: number; y: number; width: number; height: number }
  ): void {
    const { x, y, width: w, height: h } = wire;
    ctx.save();

    // Wooden X-Stakes at top and bottom
    ctx.strokeStyle = '#5c2b0c';
    ctx.lineWidth = 3;

    // Top X
    ctx.beginPath();
    ctx.moveTo(x + 2, y + 2);
    ctx.lineTo(x + w - 2, y + 18);
    ctx.moveTo(x + w - 2, y + 2);
    ctx.lineTo(x + 2, y + 18);
    ctx.stroke();

    // Bottom X
    ctx.beginPath();
    ctx.moveTo(x + 2, y + h - 18);
    ctx.lineTo(x + w - 2, y + h - 2);
    ctx.moveTo(x + w - 2, y + h - 18);
    ctx.lineTo(x + 2, y + h - 2);
    ctx.stroke();

    // Coiled Barbwire spirals
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.6;
    const coils = 5;
    for (let i = 0; i < coils; i++) {
      const cy = y + 10 + (i * (h - 20) / (coils - 1));
      ctx.beginPath();
      ctx.ellipse(x + w / 2, cy, w * 0.45, 6, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Barb thorns
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(x + w / 2 - 2, cy - 4, 4, 8);
    }

    // Frosted icicle glints
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + 4, y + 8, 2, 2);
    ctx.fillRect(x + w - 6, y + h * 0.5, 2, 2);

    ctx.restore();
  }

  /**
   * Draws Stationary Snow Machine Gun Nest
   */
  public drawMachineGunNest(
    ctx: CanvasRenderingContext2D,
    nest: {
      team: 'player' | 'enemy';
      x: number;
      y: number;
      hp: number;
      maxHp: number;
      barrelAngle: number;
      destroyed: boolean;
      isOverheated: boolean;
      overheatTimer: number;
      muzzleFlashTimer: number;
      mannedBy: any;
    },
    isPlayerControlling: boolean = false
  ): void {
    ctx.save();
    ctx.translate(nest.x, nest.y);

    const isPlayer = nest.team === 'player';
    const primaryColor = isPlayer ? '#ef4444' : '#10b981';

    // 1. Ground Shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 16, 26, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    if (nest.destroyed) {
      // Wrecked Machine Gun Nest
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('💥 WRECKED', 0, -22);
      ctx.restore();
      return;
    }

    // 2. Sandbag / Snow Crescent Fortification
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 4, 20, 0, Math.PI);
    ctx.fill();
    ctx.stroke();

    // 3. Tripod & Swivel Mount
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 2); ctx.lineTo(-12, 14);
    ctx.moveTo(0, 2); ctx.lineTo(12, 14);
    ctx.stroke();

    // 4. Machine Gun Barrel & Cooling Shroud
    ctx.save();
    ctx.rotate(nest.barrelAngle);

    // Gun body
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-8, -5, 24, 10, 2);
    ctx.fill();
    ctx.stroke();

    // Perforated barrel jacket
    ctx.fillStyle = '#334155';
    ctx.fillRect(8, -3.5, 16, 7);

    // Snowball feed hopper
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-2, -7, 4, 0, Math.PI * 2);
    ctx.fill();

    // Muzzle Flash
    if (nest.muzzleFlashTimer > 0) {
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(26, 0, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(26, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // 5. Overheat Steam Venting
    if (nest.isOverheated) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.arc(-4, -14, 5, 0, Math.PI * 2);
      ctx.arc(4, -18, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = 'bold 8px monospace';
      ctx.fillStyle = '#f97316';
      ctx.textAlign = 'center';
      ctx.fillText(`♨️ ${nest.overheatTimer.toFixed(1)}s`, 0, -28);
      ctx.restore();
    }

    // 6. Health & Status
    const barW = 34;
    const barH = 4;
    const barX = -barW / 2;
    const barY = -34;
    const hpRatio = nest.hp / nest.maxHp;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
    ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#eab308' : '#ef4444';
    ctx.fillRect(barX, barY, barW * hpRatio, barH);

    // Operator Badge & Gunner Trench Slot Indicator
    const slotRelX = isPlayer ? -28 : 28;
    if (isPlayerControlling) {
      ctx.font = 'bold 8.5px "Segoe UI", sans-serif';
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'center';
      ctx.fillText('🎯 PLAYER GUNNER', 0, -42);

      // Manned slot ring
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(slotRelX, 0, 13, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (nest.mannedBy) {
      ctx.font = 'bold 7.5px "Segoe UI", sans-serif';
      ctx.fillStyle = primaryColor;
      ctx.textAlign = 'center';
      ctx.fillText('🔫 MANNED', 0, -42);

      // Manned slot ring
      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(slotRelX, 0, 13, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Unmanned / Idle: highlight empty gunner trigger zone in trench
      ctx.font = 'bold 7.5px "Segoe UI", sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'center';
      ctx.fillText('⚪ UNMANNED', 0, -42);

      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(slotRelX, 0, 13, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = 'bold 7px monospace';
      ctx.fillStyle = '#fde047';
      ctx.textAlign = 'center';
      ctx.fillText('⚡ STEP TO MAN', slotRelX, 13);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Draws Trench Dugout depressions & No Man's Land shell craters
   */
  public drawTrenchField(ctx: CanvasRenderingContext2D, _width: number, height: number): void {
    ctx.save();

    // 1. Allied Trench Dugout (Left: x ~ 95-195)
    // Layer 1: Sunken Depth Gradient
    const allyTrenchGrad = ctx.createLinearGradient(95, 0, 195, 0);
    allyTrenchGrad.addColorStop(0, 'rgba(71, 85, 105, 0.45)');   // Deep rear wall
    allyTrenchGrad.addColorStop(0.65, 'rgba(100, 116, 139, 0.32)'); // Trench bed
    allyTrenchGrad.addColorStop(1, 'rgba(148, 163, 184, 0.22)');   // Firing banquette
    ctx.fillStyle = allyTrenchGrad;
    ctx.fillRect(95, 60, 100, height - 120);

    // Layer 2: Rear Wooden Revetment Wall along x = 95
    ctx.fillStyle = '#5c2b0c';
    ctx.fillRect(94, 60, 4, height - 120);
    ctx.fillStyle = '#78350f';
    for (let y = 65; y < height - 65; y += 22) {
      ctx.fillRect(92, y, 6, 4); // revetment anchor posts
    }

    // Layer 3: Wooden Duckboards along central walkway (x ~ 125-155)
    ctx.fillStyle = 'rgba(120, 53, 15, 0.4)';
    ctx.fillRect(125, 65, 30, height - 130);
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.6)';
    ctx.lineWidth = 1.5;
    for (let y = 70; y < height - 70; y += 14) {
      ctx.beginPath();
      ctx.moveTo(125, y);
      ctx.lineTo(155, y);
      ctx.stroke();
    }

    // Layer 4: Raised Firing Banquette Step along x ~ 170-195
    ctx.fillStyle = 'rgba(226, 232, 240, 0.18)';
    ctx.fillRect(170, 60, 25, height - 120);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(170, 60); ctx.lineTo(170, height - 60);
    ctx.stroke();

    // Layer 5: Parapet Lip Ridge along x = 195 facing No Man's Land
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(195, 60); ctx.lineTo(195, height - 60);
    ctx.stroke();

    // 2. Enemy Trench Dugout (Right: x ~ 605-705)
    // Layer 1: Sunken Depth Gradient
    const enemyTrenchGrad = ctx.createLinearGradient(705, 0, 605, 0);
    enemyTrenchGrad.addColorStop(0, 'rgba(71, 85, 105, 0.45)');   // Deep rear wall
    enemyTrenchGrad.addColorStop(0.65, 'rgba(100, 116, 139, 0.32)'); // Trench bed
    enemyTrenchGrad.addColorStop(1, 'rgba(148, 163, 184, 0.22)');   // Firing banquette
    ctx.fillStyle = enemyTrenchGrad;
    ctx.fillRect(605, 60, 100, height - 120);

    // Layer 2: Rear Wooden Revetment Wall along x = 705
    ctx.fillStyle = '#5c2b0c';
    ctx.fillRect(702, 60, 4, height - 120);
    ctx.fillStyle = '#78350f';
    for (let y = 65; y < height - 65; y += 22) {
      ctx.fillRect(702, y, 6, 4);
    }

    // Layer 3: Wooden Duckboards along walkway (x ~ 645-675)
    ctx.fillStyle = 'rgba(120, 53, 15, 0.4)';
    ctx.fillRect(645, 65, 30, height - 130);
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.6)';
    ctx.lineWidth = 1.5;
    for (let y = 70; y < height - 70; y += 14) {
      ctx.beginPath();
      ctx.moveTo(645, y);
      ctx.lineTo(675, y);
      ctx.stroke();
    }

    // Layer 4: Raised Firing Banquette Step along x ~ 605-630
    ctx.fillStyle = 'rgba(226, 232, 240, 0.18)';
    ctx.fillRect(605, 60, 25, height - 120);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(630, 60); ctx.lineTo(630, height - 60);
    ctx.stroke();

    // Layer 5: Parapet Lip Ridge along x = 605
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(605, 60); ctx.lineTo(605, height - 60);
    ctx.stroke();

    // 3. No Man's Land Shell Craters (Center: x ~ 260-540)
    const craters = [
      { x: 330, y: 170, rx: 28, ry: 16 },
      { x: 470, y: 210, rx: 32, ry: 18 },
      { x: 360, y: 390, rx: 30, ry: 17 },
      { x: 440, y: 470, rx: 26, ry: 15 }
    ];

    for (const c of craters) {
      // Crater rim shadow
      ctx.fillStyle = 'rgba(71, 85, 105, 0.35)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.rx + 2, c.ry + 2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crater sunken frozen puddle
      ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }
}
