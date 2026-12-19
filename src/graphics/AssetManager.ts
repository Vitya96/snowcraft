// === HIGH-FIDELITY ASSET & VISUAL EFFECTS MANAGER ===
// Renders rich winter characters, obstacles, particles, abilities, speech bubbles, and maps

import { UnitState, AIDifficulty, PowerUpType, AIRole, SnowDriftZone, DroppedBootItem, SnowCatapultData, ThermosSyncData, CampfireData, PlayerSnowWall, MovableSledShield, SlipperyIcePatch, IceBoulderData } from '../types';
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
  archetypeRole?: 'guardian' | 'sniper' | 'rusher' | 'vanguard' | 'engineer' | 'rifleman' | 'raider' | 'medic';
  snowAccum?: number; // 0-1, for corpse snow overlay
  isRepairing?: boolean;
  hasHat?: boolean;
  bootsCount?: number;
  hasLeftArm?: boolean;
  hasRightArm?: boolean;
  isManningGun?: boolean;
  inTrenchBed?: boolean;
  hpBarTimer?: number;
  isCrawling?: boolean;
  isTripped?: boolean;
  flightZ?: number;
  flightAngle?: number;
  // Defensive & Tactical Visuals
  isShielding?: boolean;
  isCrouching?: boolean;
  shieldAimAngle?: number;
  sledShieldHp?: number;
  buildWallProgress?: number;
  isSlipping?: boolean;
  hasEarmuffBuff?: boolean;
  legInjuryTimer?: number;
  armInjuryTimer?: number;
  faceWashTimer?: number;
  frostBlindTimer?: number;
  playerSlot?: 1 | 2 | 3;
  playerNick?: string;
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
  sx?: number;
  sy?: number;
  ex?: number;
  ey?: number;
  maxH?: number;
  t?: number;
  windOffset?: number;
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

export interface FootstepMark {
  x: number;
  y: number;
  angle: number;
  strideSide: number; // -1 or 1 for alternating dual-footstep stagger
  life: number;
  maxLife: number;
}

export interface SnowSplash {
  x: number;
  y: number;
  blobs: Array<{ dx: number; dy: number; r: number }>;
  life: number;
  maxLife: number;
}

export class AssetManager {
  public particles: Particle[] = [];
  public flyingDebris: FlyingItem[] = [];
  public footsteps: FootstepMark[] = [];
  public snowSplashes: SnowSplash[] = [];
  private footstepToggle: number = 1;

  constructor() {}

  /**
   * Adds a fading dual-footstep trail pair in the snow along a unit's movement vector
   */
  public addFootstep(x: number, y: number, angle: number): void {
    this.footstepToggle *= -1;
    this.footsteps.push({
      x,
      y,
      angle,
      strideSide: this.footstepToggle,
      life: 9.0,
      maxLife: 9.0
    });
    if (this.footsteps.length > 200) {
      this.footsteps.shift();
    }
  }

  /**
   * Draws soft dual-footstep trails left by moving characters in the snow
   */
  public drawFootsteps(ctx: CanvasRenderingContext2D): void {
    if (this.footsteps.length === 0) return;
    ctx.save();
    for (const f of this.footsteps) {
      const a = Math.max(0, f.life / f.maxLife);
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.angle);

      // Dual-boot tracks (left and right prints slightly staggered along stride)
      const prints = [
        { ox: f.strideSide * 2.2, oy: -3.2 },
        { ox: -f.strideSide * 2.2, oy: 3.2 }
      ];
      for (const p of prints) {
        ctx.globalAlpha = a * 0.42;
        ctx.fillStyle = '#ADC7DC';
        ctx.beginPath();
        ctx.ellipse(p.ox, p.oy, 3.2, 1.9, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = a * 0.34;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(p.ox + 0.5, p.oy + 0.6, 1.9, 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /**
   * Leaves a soft white snow splash mark on the ground at snowball impact coordinates
   */
  public addSnowSplash(x: number, y: number, isMega: boolean = false): void {
    const blobCount = isMega ? 7 : 4;
    const blobs: Array<{ dx: number; dy: number; r: number }> = [];
    for (let i = 0; i < blobCount; i++) {
      const a = (Math.PI * 2 * i) / blobCount + Math.random() * 0.8;
      const d = i === 0 ? 0 : (isMega ? 5 + Math.random() * 10 : 3 + Math.random() * 6);
      blobs.push({
        dx: Math.cos(a) * d,
        dy: Math.sin(a) * d * 0.65,
        r: i === 0 ? (isMega ? 9 : 5.2) : (isMega ? 3.5 + Math.random() * 4 : 2.2 + Math.random() * 2.5)
      });
    }
    this.snowSplashes.push({
      x,
      y,
      blobs,
      life: 12.0,
      maxLife: 12.0
    });
    if (this.snowSplashes.length > 80) {
      this.snowSplashes.shift();
    }
  }

  /**
   * Draws soft powdery white impact splashes on the snow terrain
   */
  public drawSnowSplashes(ctx: CanvasRenderingContext2D): void {
    if (this.snowSplashes.length === 0) return;
    ctx.save();
    for (const s of this.snowSplashes) {
      const a = Math.min(1, s.life / 3.0) * 0.78;
      // Soft sky-blue outer rim
      ctx.globalAlpha = a * 0.4;
      ctx.fillStyle = '#ADC7DC';
      for (const b of s.blobs) {
        ctx.beginPath();
        ctx.ellipse(s.x + b.dx, s.y + b.dy + 1, b.r + 0.8, (b.r + 0.8) * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Bright powdery white splash
      ctx.globalAlpha = a;
      ctx.fillStyle = '#FFFFFF';
      for (const b of s.blobs) {
        ctx.beginPath();
        ctx.ellipse(s.x + b.dx, s.y + b.dy, b.r, b.r * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /**
   * Draws the winding frozen blue creek through No Man's Land + soft ambient snow mounds
   */
  public drawFrozenStreamAndMounds(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    ctx.save();

    // 1. Natural Soft Snow Mounds / Drifts scattered proportionally in No Man's Land
    const mounds = [
      { x: width * 0.28, y: height * 0.16, rx: 48, ry: 19 },
      { x: width * 0.72, y: height * 0.17, rx: 44, ry: 18 },
      { x: width * 0.26, y: height * 0.50, rx: 42, ry: 17 },
      { x: width * 0.74, y: height * 0.49, rx: 46, ry: 18 },
      { x: width * 0.29, y: height * 0.85, rx: 50, ry: 19 },
      { x: width * 0.71, y: height * 0.86, rx: 48, ry: 18 }
    ];
    for (const m of mounds) {
      // Underside shadow
      ctx.fillStyle = 'rgba(173, 199, 220, 0.42)';
      ctx.beginPath();
      ctx.ellipse(m.x + 2, m.y + 3, m.rx, m.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Pillowy top snowdrift
      const mGrad = ctx.createRadialGradient(m.x - m.rx * 0.2, m.y - m.ry * 0.3, 4, m.x, m.y, m.rx);
      mGrad.addColorStop(0, '#FFFFFF');
      mGrad.addColorStop(0.7, '#F4F9FD');
      mGrad.addColorStop(1, 'rgba(227, 238, 248, 0.2)');
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, m.rx, m.ry * 0.88, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Winding Frozen Blue Creek running through center/lower No Man's Land
    const traceStream = (c: CanvasRenderingContext2D): void => {
      c.beginPath();
      c.moveTo(width * 0.56, height + 20);
      c.bezierCurveTo(
        width * 0.53, height * 0.78,
        width * 0.43, height * 0.70,
        width * 0.48, height * 0.52
      );
      c.bezierCurveTo(
        width * 0.53, height * 0.35,
        width * 0.42, height * 0.20,
        width * 0.47, -20
      );
    };

    // Outer recessed snow bank rim
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    traceStream(ctx);
    ctx.strokeStyle = 'rgba(173, 199, 220, 0.55)';
    ctx.lineWidth = 48;
    ctx.stroke();

    // Inner bright snow lip highlight
    traceStream(ctx);
    ctx.strokeStyle = '#E9F2F9';
    ctx.lineWidth = 42;
    ctx.stroke();

    // Frozen Creek Base Ice (#71B8DC edge -> #98D2EB luminous center)
    const iceGrad = ctx.createLinearGradient(width * 0.40, 0, width * 0.60, height);
    iceGrad.addColorStop(0, '#98D2EB');
    iceGrad.addColorStop(0.5, '#71B8DC');
    iceGrad.addColorStop(1, '#98D2EB');
    traceStream(ctx);
    ctx.strokeStyle = iceGrad;
    ctx.lineWidth = 34;
    ctx.stroke();

    // Soft bright ice center sheen
    traceStream(ctx);
    ctx.strokeStyle = 'rgba(205, 238, 252, 0.45)';
    ctx.lineWidth = 18;
    ctx.stroke();

    // Diagonal Glossy Specular Highlights on ice (proportional to viewport width/height)
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 4;
    const shines = [
      { x: width * 0.468, y: height * 0.158 },
      { x: width * 0.478, y: height * 0.34 },
      { x: width * 0.482, y: height * 0.56 },
      { x: width * 0.476, y: height * 0.74 },
      { x: width * 0.528, y: height * 0.89 }
    ];
    for (const s of shines) {
      ctx.beginPath();
      ctx.moveTo(s.x - 10, s.y - 6);
      ctx.lineTo(s.x + 10, s.y + 6);
      ctx.stroke();
    }

    // Crisp White Ice Fracture Lines (#FFFFFF)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 1.4;
    const sx = width / 800;
    const sy = height / 600;
    const cracks = [
      [[365 * sx, 80 * sy], [376 * sx, 92 * sy], [369 * sx, 106 * sy]],
      [[380 * sx, 185 * sy], [392 * sx, 198 * sy], [385 * sx, 212 * sy], [395 * sx, 220 * sy]],
      [[375 * sx, 325 * sy], [390 * sx, 336 * sy], [382 * sx, 352 * sy]],
      [[372 * sx, 428 * sy], [386 * sx, 440 * sy], [378 * sx, 456 * sy], [392 * sx, 464 * sy]],
      [[412 * sx, 515 * sy], [426 * sx, 528 * sy], [418 * sx, 545 * sy]]
    ];
    for (const segs of cracks) {
      ctx.beginPath();
      ctx.moveTo(segs[0][0], segs[0][1]);
      for (let i = 1; i < segs.length; i++) {
        ctx.lineTo(segs[i][0], segs[i][1]);
      }
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  }

  /**
   * Spawns a cozy snow powder burst on hit or impact (4-6 soft white circles + terrain splash)
   */
  public spawnSnowPuff(x: number, y: number, count: number = 5, isMega: boolean = false): void {
    const actualCount = isMega ? Math.max(count, 10) : Math.max(4, Math.min(count, 6));
    const colors = isMega
      ? ['#fef08a', '#ffffff', '#e9f2f9', '#adc7dc']
      : ['#ffffff', '#ffffff', '#f4f9fd', '#e9f2f9'];

    this.addSnowSplash(x, y, isMega);

    for (let i = 0; i < actualCount; i++) {
      const angle = (Math.PI * 2 * i) / actualCount + (Math.random() - 0.5) * 0.55;
      const speed = 28 + Math.random() * (isMega ? 115 : 56);
      const life = 0.34 + Math.random() * 0.24;

      this.particles.push({
        x: x + (Math.random() - 0.5) * 6,
        y: y + (Math.random() - 0.5) * 4,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        size: isMega ? 4.5 + Math.random() * 4.2 : 4.2 + Math.random() * 3.6,
        alpha: 0.94,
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
    for (let i = this.footsteps.length - 1; i >= 0; i--) {
      this.footsteps[i].life -= dt;
      if (this.footsteps[i].life <= 0) {
        this.footsteps.splice(i, 1);
      }
    }

    for (let i = this.snowSplashes.length - 1; i >= 0; i--) {
      this.snowSplashes[i].life -= dt;
      if (this.snowSplashes[i].life <= 0) {
        this.snowSplashes.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy += 85 * dt; // soft snow powder settle
      p.size += dt * 3.5; // gentle puff expansion
      p.alpha = (p.life / p.maxLife) * 0.9;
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
    const isCrawling = !!(u.isCrawling || u.state === UnitState.Crawling) && !isKnockedOut;
    const isTripped = !!(u.isTripped && isStunned) && !isKnockedOut;
    const isMedic = u.role === 'medic' || u.archetypeRole === 'medic';
    const flightZ = u.flightZ || 0;
    const isHardBot = !!(u.isBot && u.difficulty === 'hard');

    if (isKnockedOut) {
      ctx.globalAlpha = 0.55;
      ctx.rotate(u.facing * Math.PI * 0.45);
    } else if (u.isCrouching && !isCrawling) {
      // Tactical Crouch behind snowbank/wall: visibly ducked down (-40% hitbox height!)
      ctx.translate(0, 6);
      ctx.scale(1.06, 0.72);
    }

    // 1. Co-op Distinct Hero Ring (P1 Gold, P2 Cyan, P3 Lime) OR Standard Controlled Unit Halo
    if (!isKnockedOut && (isSelected || u.playerSlot)) {
      const now = Date.now();
      const pulse = 0.84 + Math.sin(now * 0.008) * 0.16;
      const ringScale = isSelected ? 1 + Math.sin(now * 0.008) * 0.07 : 1;
      const isRedTeam = u.team === 'player';

      const slotColor = u.playerSlot === 1
        ? '#facc15' // P1 Gold
        : u.playerSlot === 2
          ? '#38bdf8' // P2 Cyan
          : u.playerSlot === 3
            ? '#84cc16' // P3 Lime
            : isRedTeam ? '#FFD700' : '#00FFC8';

      ctx.save();

      if (isSelected) {
        // Soft radial ambient halo on the snow beneath feet
        const haloGrad = ctx.createRadialGradient(0, 16, 4, 0, 16, 28 * ringScale);
        if (u.playerSlot === 2) {
          haloGrad.addColorStop(0, 'rgba(56, 189, 248, 0.65)');
          haloGrad.addColorStop(0.55, 'rgba(125, 211, 252, 0.3)');
          haloGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        } else if (u.playerSlot === 3) {
          haloGrad.addColorStop(0, 'rgba(132, 204, 22, 0.65)');
          haloGrad.addColorStop(0.55, 'rgba(190, 242, 100, 0.3)');
          haloGrad.addColorStop(1, 'rgba(132, 204, 22, 0)');
        } else if (isRedTeam) {
          haloGrad.addColorStop(0, 'rgba(255, 215, 0, 0.6)');
          haloGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.35)');
          haloGrad.addColorStop(1, 'rgba(255, 215, 0, 0)');
        } else {
          haloGrad.addColorStop(0, 'rgba(0, 255, 200, 0.7)');
          haloGrad.addColorStop(0.55, 'rgba(132, 255, 92, 0.35)');
          haloGrad.addColorStop(1, 'rgba(0, 255, 200, 0)');
        }
        ctx.fillStyle = haloGrad;
        ctx.beginPath();
        ctx.ellipse(0, 16, 27 * ringScale, 12.5 * ringScale, 0, 0, Math.PI * 2);
        ctx.fill();

        // Animated pulsing outer ring
        ctx.globalAlpha = 0.65 * pulse;
        ctx.strokeStyle = slotColor;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, 16, 22 * ringScale, 10 * ringScale, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Crisp inner colored hero ring (always visible for P1/P2/P3 Co-op heroes!)
      ctx.globalAlpha = isSelected ? 1 : 0.88;
      ctx.strokeStyle = slotColor;
      ctx.lineWidth = isSelected ? 2.8 : 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 16, 18, 8, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }

    // 2. Soft ground shadow & Team Color Base Glow
    ctx.save();
    const shadowScale = Math.max(0.45, 1 - flightZ / 300);
    ctx.globalAlpha = 0.22 * shadowScale;
    ctx.fillStyle = '#1c3a56';
    ctx.beginPath();
    ctx.ellipse(0, 16, 14 * shadowScale, 5.5 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle Team Foot Under-Glow (Red #D33636 vs Green #2E8B57)
    if (!isKnockedOut && flightZ < 10) {
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = u.team === 'player' ? '#D33636' : '#2E8B57';
      ctx.beginPath();
      ctx.ellipse(0, 16, 15, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Apply Catapult Airborne Elevation + Cartoon Tumble, OR Tripped Faceplant, OR Wounded Crawl Posture
    ctx.save();
    if (flightZ > 0) {
      ctx.translate(0, -flightZ);
      ctx.rotate(u.flightAngle || 0);
    } else if (isTripped) {
      ctx.translate(0, 9);
      ctx.rotate(u.facing * 1.05);
    } else if (isCrawling) {
      const crawlRock = Math.sin(u.walkAnim * 8) * 0.1;
      ctx.translate(0, 8);
      ctx.rotate(-u.facing * 0.62 + crawlRock);
    }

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

    // 4. Boots (or Woolen Socks / Bandaged Limping Foot on Leg Injury!)
    const bootsCount = u.bootsCount !== undefined ? u.bootsCount : (isKnockedOut ? 0 : 2);
    const hasLegInjury = (u.legInjuryTimer ?? 0) > 0 && !isKnockedOut;
    const hasArmInjury = (u.armInjuryTimer ?? 0) > 0 && !isKnockedOut;
    const isLimping = (bootsCount === 1 || hasLegInjury) && !isKnockedOut;
    const isMovingVisual = u.state === UnitState.Moving || isCrawling;
    const limpSpeed = isLimping ? 13.5 : 10;
    const legOffset = isMovingVisual ? Math.sin(u.walkAnim * limpSpeed) * 5 : 0;
    const hopY = (isLimping && isMovingVisual) ? -Math.abs(Math.sin(u.walkAnim * limpSpeed)) * (hasLegInjury ? 7.2 : 8.5) : 0;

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

    // 5. Warm Cozy Chibi Parka / Coat (Red #C93030 vs Green #278B4E)
    const isPlayer = u.team === 'player';
    const archetypeRole = u.archetypeRole;
    let jacketColor: string;
    let darkTrim: string;

    if (isPlayer) {
      // === DEEP CRIMSON RED TEAM (#C93030) ===
      if (archetypeRole === 'guardian')      { jacketColor = '#B02525'; darkTrim = '#751515'; }
      else if (archetypeRole === 'sniper')   { jacketColor = '#BA2A2A'; darkTrim = '#7E1818'; }
      else if (archetypeRole === 'rusher')   { jacketColor = '#D93B3B'; darkTrim = '#8B1E1E'; }
      else { jacketColor = '#C93030'; darkTrim = '#871B1B'; }
    } else {
      // === EMERALD / FOREST GREEN TEAM (#278B4E) ===
      if (archetypeRole === 'guardian')      { jacketColor = '#1E703E'; darkTrim = '#124727'; }
      else if (archetypeRole === 'sniper')   { jacketColor = '#227D46'; darkTrim = '#144F2C'; }
      else if (archetypeRole === 'rusher')   { jacketColor = '#2FA15C'; darkTrim = '#1A5E35'; }
      else { jacketColor = '#278B4E'; darkTrim = '#165730'; }
    }

    ctx.fillStyle = jacketColor;
    ctx.strokeStyle = darkTrim;
    ctx.lineWidth = isHardBot ? 2.2 : 1.8;
    ctx.beginPath();
    ctx.roundRect(-11.5, -7, 23, 18, 7);
    ctx.fill();
    ctx.stroke();

    // Combat Medic White Armband & Red Cross Medkit Emblem
    if (isMedic && !isKnockedOut) {
      // White armband on side of parka
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-14.8, -2.5, 6.2, 6.2, 1.5);
      ctx.fill();
      ctx.stroke();
      // Crisp Red Cross on armband
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(-12.5, -1.5, 1.8, 4.4);
      ctx.fillRect(-13.8, -0.2, 4.4, 1.8);

      // Small white medkit pouch on chest
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-4.5, -2.5, 9, 8, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(-1, -1.1, 2, 5.2);
      ctx.fillRect(-2.6, 0.5, 5.2, 2);
    }

    // 5b. Arms & Chunky Mittens (or Helpless Waving Arms on Arm Injury / Gunner Stance)
    const mittenColor = isPlayer ? '#FDE4E4' : '#DCFCE7';
    const mittenStroke = isPlayer ? '#871B1B' : '#165730';
    if (hasArmInjury) {
      // Helplessly waving frozen/dislocated arms!
      const wave = Math.sin(Date.now() * 0.02 + u.x * 0.05) * 0.45;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 12, -2);
        ctx.rotate(side * (-2.1 + wave));
        ctx.fillStyle = jacketColor;
        ctx.strokeStyle = darkTrim;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(-2.5, 0, 5.2, 10, 2.5);
        ctx.fill();
        ctx.stroke();
        // Icy-blue chilled mitten waving helplessly
        ctx.fillStyle = '#bae6fd';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(0, 11, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else if (u.isManningGun && !isKnockedOut) {
      ctx.fillStyle = jacketColor;
      ctx.strokeStyle = darkTrim;
      ctx.lineWidth = 1.5;
      const reachX = u.facing * 12;
      ctx.beginPath();
      ctx.roundRect(reachX - 3, -4, 10 * u.facing, 6, 2);
      ctx.fill();
      ctx.stroke();

      // Chunky Gripping Mittens
      ctx.fillStyle = mittenColor;
      ctx.strokeStyle = mittenStroke;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(reachX + u.facing * 8, -2.5, 4.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(reachX + u.facing * 8, 2.5, 4.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Left Arm / Sleeve + Chunky Mitten
      if (u.hasLeftArm !== false && !isKnockedOut) {
        ctx.fillStyle = jacketColor;
        ctx.strokeStyle = darkTrim;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(-15.5, -4, 5.5, 10, 2.5);
        ctx.fill();
        ctx.stroke();

        // Cozy cuff
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-15.5, 3.5, 5.5, 2.2);

        // Chunky mitten + thumb
        ctx.fillStyle = mittenColor;
        ctx.strokeStyle = mittenStroke;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(-13, 8, 4.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-10, 6.8, 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (!isKnockedOut) {
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-15, -2); ctx.lineTo(-11, 2);
        ctx.moveTo(-11, -2); ctx.lineTo(-15, 2);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-13, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Right Arm / Sleeve + Chunky Mitten
      if (u.hasRightArm !== false && !isKnockedOut) {
        ctx.fillStyle = jacketColor;
        ctx.strokeStyle = darkTrim;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(10, -4, 5.5, 10, 2.5);
        ctx.fill();
        ctx.stroke();

        // Cozy cuff
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(10, 3.5, 5.5, 2.2);

        // Chunky mitten + thumb
        ctx.fillStyle = mittenColor;
        ctx.strokeStyle = mittenStroke;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(13, 8, 4.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(10, 6.8, 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (!isKnockedOut) {
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(11, -2); ctx.lineTo(15, 2);
        ctx.moveTo(15, -2); ctx.lineTo(11, 2);
        ctx.stroke();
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

    // 7. Large Chibi Head & Rosy Cheeks
    ctx.fillStyle = '#ffe0bd';
    ctx.strokeStyle = '#5c3c28';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, -15.5, 10.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rosy winter cheeks
    ctx.fillStyle = 'rgba(235, 92, 110, 0.42)';
    ctx.beginPath();
    ctx.ellipse(-4.5 + u.facing * 1.5, -13, 2.6, 1.8, 0, 0, Math.PI * 2);
    ctx.ellipse(4.5 + u.facing * 1.5, -13, 2.6, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Expressive Chibi Eyes
    ctx.fillStyle = '#1e293b';
    if (isKnockedOut) {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-5, -17); ctx.lineTo(-1.5, -13.5);
      ctx.moveTo(-1.5, -17); ctx.lineTo(-5, -13.5);
      ctx.moveTo(1.5, -17); ctx.lineTo(5, -13.5);
      ctx.moveTo(5, -17); ctx.lineTo(1.5, -13.5);
      ctx.stroke();
    } else if (isStunned) {
      ctx.beginPath();
      ctx.arc(-3.2, -15, 2.1, 0, Math.PI * 2);
      ctx.arc(3.2, -15, 2.1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const eyeDir = u.facing * 2.1;
      ctx.beginPath();
      ctx.arc(-3 + eyeDir, -15, 2.0, 0, Math.PI * 2);
      ctx.arc(3 + eyeDir, -15, 2.0, 0, Math.PI * 2);
      ctx.fill();
      // Tiny eye shine
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-3.6 + eyeDir, -15.7, 0.7, 0, Math.PI * 2);
      ctx.arc(2.4 + eyeDir, -15.7, 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cozy Pom-Pom Beanie & Ski Goggles (OR messy hair tufts when hat popped off)
    const showBareHead = u.hasHat === false || isKnockedOut;
    if (showBareHead) {
      ctx.fillStyle = '#6b3e1e';
      ctx.beginPath();
      ctx.arc(-4.5, -24, 3.0, 0, Math.PI * 2);
      ctx.arc(0, -26, 3.6, 0, Math.PI * 2);
      ctx.arc(4.5, -24, 3.0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const hatColor = isMedic ? '#FFFFFF' : isPlayer ? '#C93030' : '#278B4E';
      const hatOutline = isMedic ? '#94A3B8' : isPlayer ? '#871B1B' : '#165730';

      // Sniper: taller beanie crown
      const hatTopY = archetypeRole === 'sniper' ? -25.5 : -20.5;
      ctx.fillStyle = hatColor;
      ctx.strokeStyle = hatOutline;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, hatTopY, 10.6, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (archetypeRole === 'sniper') {
        ctx.fillRect(-10.2, hatTopY, 20.4, 5.5);
      }

      // Medic Red Cross emblem right on the white beanie crown!
      if (isMedic) {
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(-1.4, -29.2, 2.8, 7.2);
        ctx.fillRect(-3.6, -27.0, 7.2, 2.8);
      }

      // Soft Knitted Beanie Brim
      ctx.fillStyle = '#F7FBFE';
      ctx.strokeStyle = '#B9D3E6';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(-11.2, -22, 22.4, 4.6, 2.3);
      ctx.fill();
      ctx.stroke();

      // Winter Ski Goggles resting on beanie brim
      const gX = u.facing * 1.4;
      ctx.fillStyle = '#2C3E50';
      ctx.fillRect(-10.5, -23.5, 21, 2.2); // goggle strap
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(-6.8 + gX, -25.2, 6.2, 4.8, 2);
      ctx.roundRect(0.6 + gX, -25.2, 6.2, 4.8, 2);
      ctx.fill();
      // Reflective cyan-ice goggle lenses
      ctx.fillStyle = '#7DD3FC';
      ctx.beginPath();
      ctx.roundRect(-5.8 + gX, -24.3, 4.2, 3.0, 1.3);
      ctx.roundRect(1.6 + gX, -24.3, 4.2, 3.0, 1.3);
      ctx.fill();
      // Lens specular glint
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-5.2 + gX, -23.8, 1.4, 1.2);
      ctx.fillRect(2.2 + gX, -23.8, 1.4, 1.2);

      // Fluffy Oversized Pom-Pom
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#B9D3E6';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, archetypeRole === 'sniper' ? -37 : -32, 4.6, 0, Math.PI * 2);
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

    // 8. Snow Shield Bubble OR Cozy Earmuff 1-Hit Buff from Medic Thermos
    if (u.hasEarmuffBuff && !isKnockedOut) {
      ctx.save();
      // Cozy golden-red earmuffs on head sides + faint warm protection halo
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, -18, 12.5, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(-11.5, -16, 4.2, 0, Math.PI * 2);
      ctx.arc(11.5, -16, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (u.shieldHp && u.shieldHp > 0 && !isKnockedOut) {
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

    // 8a. Improvised Ice / Wooden Sled Shield held toward cursor (Spacebar / Shift)
    if (u.isShielding && !isKnockedOut) {
      const ang = u.shieldAimAngle ?? (u.facing >= 0 ? 0 : Math.PI);
      const hpLeft = u.sledShieldHp ?? 2;
      ctx.save();
      ctx.rotate(ang);
      ctx.translate(18, 0);

      // Frosted wooden sled body + glowing ice rim
      ctx.shadowBlur = 8;
      ctx.shadowColor = '#38bdf8';
      ctx.fillStyle = hpLeft >= 2 ? '#7dd3fc' : '#bae6fd';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-4, -17, 9, 34, 4);
      ctx.fill();
      ctx.stroke();

      // Wooden sled runners on back
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-5, -13, 3, 26);
      // Ice crack visual if down to 1 hit left
      if (hpLeft === 1) {
        ctx.strokeStyle = '#0c4a6e';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-2, -6); ctx.lineTo(3, 0); ctx.lineTo(-1, 7);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 8a2. Uncontrollable Slipping Ice Speed Lines
    if (u.isSlipping && !isKnockedOut) {
      ctx.save();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-u.facing * 12, 8); ctx.lineTo(-u.facing * 26, 8);
      ctx.moveTo(-u.facing * 10, 14); ctx.lineTo(-u.facing * 24, 14);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore(); // end posture/flight transform so stars, HP bar & "ТИ" badge always stay upright!

    // 8a3. Snow Wall Digging Cast Progress Ring (C key, 1.5s)
    if (u.buildWallProgress && u.buildWallProgress > 0 && !isKnockedOut) {
      ctx.save();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -40, 11, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, -40, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * u.buildWallProgress);
      ctx.stroke();
      ctx.restore();
    }

    // 8b. Wounded Crawl Sweat / Distress Droplets
    if (isCrawling) {
      const drip = (Date.now() * 0.006) % 1;
      ctx.save();
      ctx.fillStyle = '#38bdf8';
      ctx.globalAlpha = 1 - drip;
      ctx.beginPath();
      ctx.arc(u.facing * 11, -6 + drip * 9, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8c. Localized Limb Injury Icons Above Head (Leg Limp = bandaged foot, Arm Injury = cold blue snowflake/sling)
    if ((hasLegInjury || hasArmInjury) && !isKnockedOut) {
      const bob = Math.sin(Date.now() * 0.009) * 2.2;
      const baseY = isSelected ? -82 + bob : -48 + bob;
      const both = hasLegInjury && hasArmInjury;

      if (hasLegInjury) {
        const ix = both ? -11 : 0;
        const ratio = Math.min(1, (u.legInjuryTimer ?? 0) / 4.0);
        ctx.save();
        ctx.translate(ix, baseY);
        // Circular warm bandage badge + draining timer ring
        ctx.fillStyle = 'rgba(255, 250, 235, 0.96)';
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Wrapped/bandaged foot icon
        ctx.fillStyle = '#fef3c7';
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(-3.5, -5, 4.5, 7, 1.5);
        ctx.roundRect(-3.5, 0, 8.5, 4, 1.5);
        ctx.fill();
        ctx.stroke();
        // Red bandage cross-wrap
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-3, -2); ctx.lineTo(1, 1);
        ctx.moveTo(1, -2); ctx.lineTo(-3, 1);
        ctx.stroke();

        // Draining progress arc
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 11.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.stroke();
        ctx.restore();
      }

      if (hasArmInjury) {
        const ix = both ? 11 : 0;
        const ratio = Math.min(1, (u.armInjuryTimer ?? 0) / 3.5);
        ctx.save();
        ctx.translate(ix, baseY);
        // Cold icy-blue snowflake / arm sling badge
        ctx.fillStyle = 'rgba(224, 242, 254, 0.96)';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Crisp 6-spoke cold blue snowflake
        ctx.strokeStyle = '#0369a1';
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * -5.2, Math.sin(a) * -5.2);
          ctx.lineTo(Math.cos(a) * 5.2, Math.sin(a) * 5.2);
          ctx.stroke();
        }
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(0, 0, 2, 0, Math.PI * 2);
        ctx.fill();

        // Draining progress arc
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 11.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 9. Stunned Visual: Orbiting Stars (e.g. catapult landing or deep-snow trip!)
    if (isStunned && !isKnockedOut) {
      this.drawStunStars(ctx, u.stunTimer);
    }

    // 9b. Snow Face-Wash 1.0s Takedown Scrub Animation & 2.0s Frost Blindness Eyes!
    if ((u.faceWashTimer ?? 0) > 0 && !isKnockedOut) {
      const spin = Date.now() * 0.018;
      ctx.save();
      ctx.translate(0, -14);
      for (let k = 0; k < 5; k++) {
        const a = spin + (k * Math.PI * 2) / 5;
        ctx.fillStyle = k % 2 === 0 ? 'rgba(255, 255, 255, 0.94)' : 'rgba(186, 236, 255, 0.9)';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 11, Math.sin(a) * 7, 5.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if ((u.frostBlindTimer ?? 0) > 0 && !isKnockedOut) {
      ctx.save();
      ctx.fillStyle = 'rgba(186, 236, 255, 0.85)';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-8, -21, 16, 6.5, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 10. Auto-fading HP Bar on Hit (or always shown when wounded/crawling)
    const hpFade = u.hpBarTimer ?? 0;
    if (!isKnockedOut && (hpFade > 0 || isCrawling || (isSelected && u.hp < u.maxHp))) {
      const alpha = (hpFade > 0 || isCrawling) ? Math.min(1, isCrawling ? 0.95 : hpFade / 0.75) : 0.85;
      this.drawHP(ctx, u.hp, u.maxHp, jacketColor, alpha);
    }

    // 11. Subtle 12px Role Icon (no giant text labels or chat bubbles)
    if (u.isBot && !isKnockedOut && u.role) {
      const roleIcons: Record<AIRole, string> = {
        distractor: '⚡',
        flanker:    '🗡️',
        artillery:  '🎯',
        guardian:   '🛡️',
        sniper:     '🎯',
        rusher:     '⚡',
        vanguard:   '⚔️',
        engineer:   '🔨',
        rifleman:   '🎯',
        raider:     '⚔️',
        medic:      '➕'
      };
      const icon = roleIcons[u.role];
      if (icon) {
        ctx.save();
        ctx.globalAlpha = 0.88;
        ctx.font = '12px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(icon, 0, -43);
        ctx.restore();
      }
    }

    // 11b. Engineer Repairing Animation (tool swing only, no giant banner)
    if (u.isRepairing && !isKnockedOut) {
      ctx.save();
      const swing = Math.sin(Date.now() * 0.015) * 0.45;
      ctx.translate(u.facing * 14, -6);
      ctx.rotate(swing);
      ctx.fillStyle = '#4A2E1B';
      ctx.fillRect(-2, -14, 4, 18);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-7, -18, 14, 6);
      ctx.restore();
    }

    // 11c. Co-op Hero Nickname Badge & High-Visibility Overhead Pointer Arrow ("ТИ")
    if (!isKnockedOut && (isSelected || u.playerSlot)) {
      const bob = isSelected ? Math.sin(Date.now() * 0.0085) * 3.2 : 0;
      const isRedTeam = u.team === 'player';
      const tipY = (archetypeRole === 'sniper' ? -44 : -39) + bob;
      const slotBorder = u.playerSlot === 1
        ? '#facc15'
        : u.playerSlot === 2
          ? '#38bdf8'
          : u.playerSlot === 3
            ? '#84cc16'
            : isRedTeam ? '#FFD700' : '#00FFC8';

      ctx.save();

      if (isSelected) {
        // Crisp downward pointer triangle just above the pom-pom hat
        ctx.fillStyle = slotBorder;
        ctx.strokeStyle = isRedTeam ? '#7C2D12' : '#064E3B';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, tipY);
        ctx.lineTo(-6.5, tipY - 8.5);
        ctx.lineTo(6.5, tipY - 8.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      const labelText = u.playerSlot
        ? (u.playerNick ? `P${u.playerSlot} ${u.playerNick.slice(0, 10)}` : `P${u.playerSlot}${isSelected ? ' • ТИ' : ''}`)
        : 'ТИ';

      ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
      const textW = ctx.measureText(labelText).width;
      const pillW = Math.max(30, Math.ceil(textW + 14));
      const pillH = 15;
      const pillX = -pillW / 2;
      const pillY = isSelected ? tipY - 25.5 : tipY - 17;

      ctx.fillStyle = u.playerSlot
        ? 'rgba(12, 26, 52, 0.88)'
        : isRedTeam ? 'rgba(201, 48, 48, 0.94)' : 'rgba(20, 128, 72, 0.94)';
      ctx.strokeStyle = slotBorder;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 7.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, 0, pillY + pillH / 2 + 0.5);

      ctx.restore();
    }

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
      const sy = -36 + Math.sin(angle) * 4;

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
    fillColor: string,
    alpha: number = 1
  ): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    const barW = 26;
    const barH = 4.5;
    const x = -barW / 2;
    const y = -39;
    const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));

    // Soft frosted pill track
    ctx.fillStyle = 'rgba(20, 40, 62, 0.55)';
    ctx.beginPath();
    ctx.roundRect(x - 1, y - 1, barW + 2, barH + 2, 3);
    ctx.fill();

    // Fill bar
    ctx.fillStyle = fillColor;
    if (ratio > 0) {
      ctx.beginPath();
      ctx.roundRect(x, y, barW * ratio, barH, 2.2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Draws a Snowball with elegant dashed parabolic arc, ground shadow, and landing shadow
   */
  public drawSnowball(ctx: CanvasRenderingContext2D, sb: SnowballRenderData): void {
    if (sb.dead) return;

    const isMega = !!sb.isMega;
    const r = isMega ? 13 : 7;
    const shadowScale = Math.max(0.24, 1 - sb.cz / 135);

    // 1. Elegant Dashed Parabolic Trajectory Arc & Landing Shadow on Ground
    if (
      sb.sx !== undefined && sb.sy !== undefined &&
      sb.ex !== undefined && sb.ey !== undefined &&
      sb.maxH !== undefined && sb.t !== undefined
    ) {
      const wind = sb.windOffset || 0;
      const landX = sb.ex + wind;
      const landY = sb.ey;

      ctx.save();
      // Subtle dashed arc from current snowball position to landing point
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = isMega ? 'rgba(234, 179, 8, 0.55)' : 'rgba(113, 184, 220, 0.55)';
      ctx.lineWidth = isMega ? 2.2 : 1.6;
      ctx.beginPath();
      const steps = 12;
      const tStart = Math.max(0, sb.t - 0.18);
      for (let i = 0; i <= steps; i++) {
        const pt = tStart + (1 - tStart) * (i / steps);
        const px = sb.sx + (sb.ex - sb.sx) * pt + wind * pt;
        const py = sb.sy + (sb.ey - sb.sy) * pt - sb.maxH * 4 * pt * (1 - pt);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Soft landing shadow on ground at target destination
      ctx.globalAlpha = 0.22 + sb.t * 0.18;
      ctx.fillStyle = '#335A7E';
      ctx.beginPath();
      ctx.ellipse(landX, landY, (r + 1.5) * (0.55 + sb.t * 0.45), (r * 0.52) * (0.55 + sb.t * 0.45), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Ground Shadow directly under flying snowball
    ctx.save();
    ctx.globalAlpha = 0.34 * shadowScale;
    ctx.fillStyle = '#244564';
    ctx.beginPath();
    ctx.ellipse(sb.cx, sb.groundY, (r + 2) * shadowScale, ((r + 2) / 2) * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. Snowball Body at (cx, cy)
    ctx.save();
    if (isMega) {
      ctx.globalAlpha = 0.48;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(sb.cx, sb.cy, r + 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.globalAlpha = 0.38;
      ctx.fillStyle = 'rgba(233, 242, 249, 0.85)';
      ctx.beginPath();
      ctx.arc(sb.cx, sb.cy, r + 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.fillStyle = isMega ? '#fef08a' : '#FFFFFF';
    ctx.strokeStyle = isMega ? '#ca8a04' : '#71B8DC';
    ctx.lineWidth = isMega ? 2.8 : 1.8;
    ctx.beginPath();
    ctx.arc(sb.cx, sb.cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.beginPath();
    ctx.arc(sb.cx - r * 0.28, sb.cy - r * 0.28, r * 0.32, 0, Math.PI * 2);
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
   * Visual Aiming Indicator for RMB Charged High-Arc Throw
   * Displays expanding dynamic parabolic arc, target landing reticle, and splash ring
   */
  public drawAimIndicator(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    rawTx: number,
    rawTy: number,
    powerRatio: number
  ): void {
    ctx.save();

    // Dynamic Mortar Reticle moves outward along the aiming ray based on charge time (0..1s)!
    const rawDx = rawTx - sx;
    const rawDy = rawTy - sy;
    const rawDist = Math.hypot(rawDx, rawDy) || 1;
    const maxRange = 240 + Math.min(1, powerRatio) * 800;
    const dist = Math.min(rawDist, maxRange);
    const tx = sx + (rawDx / rawDist) * dist;
    const ty = sy + (rawDy / rawDist) * dist;

    const maxH = Math.min(230, Math.max(95, dist / 2.2) * (0.78 + powerRatio * 0.35));
    const splashR = 34 + powerRatio * 26;
    const steps = 28;

    // 1. Ground projection dashed guide
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(113, 184, 220, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    // 2. Dynamic Expanding High-Arc Parabolic Trajectory Line
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = powerRatio >= 0.45 ? '#f59e0b' : '#258cfb';
    ctx.lineWidth = 2.5 + powerRatio * 1.4;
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

    // 3. Expanding Splash Impact Area on Ground
    ctx.fillStyle = `rgba(245, 158, 11, ${0.09 + powerRatio * 0.12})`;
    ctx.strokeStyle = `rgba(245, 158, 11, ${0.35 + powerRatio * 0.45})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(tx, ty, splashR, splashR * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 4. Landing Ground Shadow + Crisp Reticle
    ctx.fillStyle = `rgba(36, 69, 100, ${0.2 + powerRatio * 0.18})`;
    ctx.beginPath();
    ctx.ellipse(tx, ty + 2, 13, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(201, 48, 48, ${0.55 + powerRatio * 0.45})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(tx, ty, 13, 7, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(tx - 7, ty); ctx.lineTo(tx + 7, ty);
    ctx.moveTo(tx, ty - 4); ctx.lineTo(tx, ty + 4);
    ctx.stroke();

    // 5. Power Gauge Ring around throwing unit
    ctx.strokeStyle = powerRatio >= 0.75 ? '#ef4444' : powerRatio >= 0.45 ? '#f59e0b' : '#278B4E';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(sx, sy, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * powerRatio);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Destructible Cozy Rounded Snow Igloo (3 hits to break)
   */
  public drawSnowbank(ctx: CanvasRenderingContext2D, sb: { x: number; y: number; width: number; height: number; hp: number; maxHp: number; destroyed: boolean }): void {
    if (sb.destroyed) return;
    const hpRatio = sb.hp / sb.maxHp;
    const x = sb.x, y = sb.y, w = sb.width, h = sb.height;
    const cx = x + w / 2;
    const rx = w / 2, ry = h / 2;

    ctx.save();

    // 1. Soft Sky-Blue Ground Shadow
    ctx.fillStyle = 'rgba(130, 172, 208, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx + 3, y + h - 2, rx * 1.04, ry * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Rounded Igloo Dome Body
    const baseY = y + h - 5;
    const domeR = Math.min(rx * 0.94, h * 0.88);
    ctx.beginPath();
    ctx.arc(cx, baseY, domeR, Math.PI, 0, false);
    ctx.quadraticCurveTo(cx + domeR, baseY + 8, cx, baseY + 8);
    ctx.quadraticCurveTo(cx - domeR, baseY + 8, cx - domeR, baseY);
    ctx.closePath();

    const grad = ctx.createRadialGradient(cx - domeR * 0.28, baseY - domeR * 0.55, domeR * 0.12, cx, baseY - domeR * 0.1, domeR * 1.15);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.58, '#F4F9FD');
    grad.addColorStop(0.84, '#DCEBF7');
    grad.addColorStop(1, '#B9D3E6');
    ctx.fillStyle = grad;
    ctx.fill();

    // Soft cozy outline
    ctx.strokeStyle = '#97BBD6';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 3. Curved Snow-Block Seams (clipped inside dome)
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(151, 187, 214, 0.45)';
    ctx.lineWidth = 1.2;
    // Horizontal block courses
    for (const rowOff of [0.32, 0.62]) {
      const rowY = baseY - domeR * rowOff;
      ctx.beginPath();
      ctx.ellipse(cx, rowY + 6, domeR * 0.98, domeR * 0.22, 0, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    }
    // Vertical block dividers
    ctx.beginPath();
    ctx.moveTo(cx - domeR * 0.35, baseY - domeR * 0.9);
    ctx.lineTo(cx - domeR * 0.42, baseY - domeR * 0.3);
    ctx.moveTo(cx + domeR * 0.35, baseY - domeR * 0.9);
    ctx.lineTo(cx + domeR * 0.42, baseY - domeR * 0.3);
    ctx.moveTo(cx, baseY - domeR * 0.6);
    ctx.lineTo(cx, baseY - domeR * 0.98);
    ctx.stroke();

    // Bottom pillowy sky-blue underside shading
    ctx.fillStyle = 'rgba(185, 211, 230, 0.45)';
    ctx.fillRect(cx - domeR, baseY - 2, domeR * 2, 12);
    ctx.restore();

    // 4. Cozy Arched Igloo Entrance Tunnel with Warm Glowing Interior (#FFB347)
    const doorW = Math.min(22, domeR * 0.50);

    // Warm yellow-orange light spill on snow outside doorway
    const glowGrad = ctx.createRadialGradient(cx, baseY + 5, 2, cx, baseY + 6, doorW * 1.45);
    glowGrad.addColorStop(0, 'rgba(255, 179, 71, 0.42)');
    glowGrad.addColorStop(0.55, 'rgba(255, 190, 70, 0.16)');
    glowGrad.addColorStop(1, 'rgba(255, 190, 70, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 7, doorW * 1.4, doorW * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tunnel snow rim (#E9F2F9 top, #ADC7DC shading)
    ctx.fillStyle = '#E9F2F9';
    ctx.strokeStyle = '#97BBD6';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, baseY + 2, doorW * 0.68, Math.PI, 0, false);
    ctx.lineTo(cx + doorW * 0.68, baseY + 6);
    ctx.lineTo(cx - doorW * 0.68, baseY + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Warm glowing yellow-orange arched entrance (#FFB347)
    const doorGrad = ctx.createRadialGradient(cx, baseY + 1, 1, cx, baseY + 2, doorW * 0.55);
    doorGrad.addColorStop(0, '#FFE49E');
    doorGrad.addColorStop(0.55, '#FFB347');
    doorGrad.addColorStop(1, '#D97724');
    ctx.fillStyle = doorGrad;
    ctx.beginPath();
    ctx.arc(cx, baseY + 3, doorW * 0.48, Math.PI, 0, false);
    ctx.lineTo(cx + doorW * 0.48, baseY + 6);
    ctx.lineTo(cx - doorW * 0.48, baseY + 6);
    ctx.closePath();
    ctx.fill();

    // 5. Progressive Damage Cracks
    if (hpRatio < 1) {
      ctx.strokeStyle = '#6D96B8';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(cx - domeR * 0.45, baseY - domeR * 0.65);
      ctx.lineTo(cx - domeR * 0.22, baseY - domeR * 0.42);
      ctx.lineTo(cx - domeR * 0.34, baseY - domeR * 0.18);
      ctx.stroke();
    }
    if (hpRatio <= 0.4) {
      ctx.strokeStyle = '#4B7294';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + domeR * 0.42, baseY - domeR * 0.7);
      ctx.lineTo(cx + domeR * 0.18, baseY - domeR * 0.45);
      ctx.lineTo(cx + domeR * 0.38, baseY - domeR * 0.15);
      ctx.stroke();
      // Chipped snow chunks
      ctx.fillStyle = '#E3EEF8';
      ctx.beginPath();
      ctx.arc(cx + domeR * 0.6, baseY + 4, 3.5, 0, Math.PI * 2);
      ctx.arc(cx - domeR * 0.65, baseY + 5, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle snow glint on dome top
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.ellipse(cx - domeR * 0.26, baseY - domeR * 0.66, domeR * 0.2, domeR * 0.09, -0.4, 0, Math.PI * 2);
    ctx.fill();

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
   * Cozy Rounded Snowy Boulder (Indestructible)
   */
  public drawBoulder(ctx: CanvasRenderingContext2D, rock: { x: number; y: number; width: number; height: number }): void {
    const { x, y, width: w, height: h } = rock;
    const cx = x + w / 2;
    const cy = y + h / 2;
    ctx.save();

    // Soft sky-blue snow shadow
    ctx.fillStyle = 'rgba(130, 172, 208, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx + 3, y + h - 2, w * 0.54, h * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rounded cartoon boulder body
    const grad = ctx.createRadialGradient(cx - w * 0.18, cy - h * 0.2, 4, cx, cy, Math.max(w, h) * 0.72);
    grad.addColorStop(0, '#78889A');
    grad.addColorStop(0.65, '#586778');
    grad.addColorStop(1, '#3D4B5C');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#2B3644';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.36);
    ctx.fill();
    ctx.stroke();

    // Pillowy snow cap resting on top of boulder
    ctx.fillStyle = '#B9D3E6';
    ctx.beginPath();
    ctx.ellipse(cx, y + 9, w * 0.44, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(cx, y + 6.5, w * 0.42, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Cozy Round Cartoon Pine Tree with Layered Snow Caps (Indestructible)
   */
  public drawPineTree(ctx: CanvasRenderingContext2D, tree: { x: number; y: number; radius: number }): void {
    const px = tree.x, py = tree.y, r = tree.radius;

    ctx.save();

    // 1. Soft Winter Ground Shadow
    ctx.fillStyle = 'rgba(110, 152, 188, 0.28)';
    ctx.beginPath();
    ctx.ellipse(px + 4, py + r * 0.56, r * 0.82, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Warm Cozy Trunk
    const trunkW = r * 0.28, trunkH = r * 0.56;
    ctx.fillStyle = '#5A3720';
    ctx.strokeStyle = '#2C180C';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(px - trunkW / 2, py + r * 0.14, trunkW, trunkH, 3);
    ctx.fill();
    ctx.stroke();

    // 3. Round Pillowy Layered Pine Boughs + Thick Snow Caps
    const layers = [
      { rx: r * 0.96, ry: r * 0.48, yOff: r * 0.14, fill: '#22593B', stroke: '#153A26' },
      { rx: r * 0.74, ry: r * 0.42, yOff: -r * 0.22, fill: '#2A6B47', stroke: '#17402A' },
      { rx: r * 0.50, ry: r * 0.36, yOff: -r * 0.56, fill: '#337D54', stroke: '#1B4A30' }
    ];

    for (const layer of layers) {
      const ly = py + layer.yOff;

      // Fluffy rounded foliage cluster (3 overlapping soft lobes)
      ctx.fillStyle = layer.fill;
      ctx.strokeStyle = layer.stroke;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px - layer.rx * 0.42, ly + layer.ry * 0.14, layer.ry * 0.74, 0, Math.PI * 2);
      ctx.arc(px + layer.rx * 0.42, ly + layer.ry * 0.14, layer.ry * 0.74, 0, Math.PI * 2);
      ctx.arc(px, ly - layer.ry * 0.18, layer.ry * 0.88, 0, Math.PI * 2);
      ctx.fill();

      // Clean rounded outer contour
      ctx.beginPath();
      ctx.ellipse(px, ly + 1, layer.rx * 0.92, layer.ry * 0.86, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Thick Pillowy Snow Cap with Sky-Blue Underside Shading
      ctx.fillStyle = '#B9D3E6';
      ctx.beginPath();
      ctx.ellipse(px, ly - layer.ry * 0.12, layer.rx * 0.74, layer.ry * 0.46, 0, Math.PI * 1.02, Math.PI * 1.98);
      ctx.quadraticCurveTo(px + layer.rx * 0.35, ly + layer.ry * 0.12, px, ly - layer.ry * 0.02);
      ctx.quadraticCurveTo(px - layer.rx * 0.35, ly + layer.ry * 0.12, px - layer.rx * 0.74, ly - layer.ry * 0.12);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(px, ly - layer.ry * 0.24, layer.rx * 0.68, layer.ry * 0.40, 0, Math.PI * 1.02, Math.PI * 1.98);
      ctx.quadraticCurveTo(px + layer.rx * 0.3, ly - layer.ry * 0.02, px, ly - layer.ry * 0.12);
      ctx.quadraticCurveTo(px - layer.rx * 0.3, ly - layer.ry * 0.02, px - layer.rx * 0.68, ly - layer.ry * 0.24);
      ctx.fill();
    }

    // Little fluffy snow puff on the very crown
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#B9D3E6';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(px, py - r * 0.88, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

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
   * Draws Pillowy Rounded Snowblock Parapet Barriers along the trench front edge
   * 3 Stages: Full -> Cracked -> Crumbling -> Low Snow Mound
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

    ctx.save();

    // 1. Destroyed Stage: Soft flat snow rubble mound
    if (stage === 'destroyed') {
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = '#B9D3E6';
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2 + 2, w * 0.65, h * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F4F9FD';
      ctx.strokeStyle = '#97BBD6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2 - 1, w * 0.55, h * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Subtle repair icon
      ctx.globalAlpha = 0.85;
      ctx.font = '11px "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔨', x + w / 2, y + h / 2);

      ctx.restore();
      return;
    }

    // 2. Intact / Damaged Stacked Rounded Snow Sandbags (#E9F2F9 highlights, #ADC7DC shading)
    const shadowOffX = isPlayerTeam ? 4 : -4;
    ctx.fillStyle = 'rgba(130, 172, 208, 0.34)';
    ctx.beginPath();
    ctx.roundRect(x + shadowOffX, y + 4, w, h, 11);
    ctx.fill();

    // Plump overlapping snow sandbag cushions along the parapet
    const blockCount = Math.max(2, Math.round(h / 24));
    const blockH = h / blockCount;

    for (let i = 0; i < blockCount; i++) {
      const by = y + i * blockH;
      const staggerX = (i % 2 === 0 ? -1 : 1) * 1.2;
      const bh = blockH + 1.5;

      // Soft underside snow shading (#ADC7DC)
      ctx.fillStyle = '#ADC7DC';
      ctx.beginPath();
      ctx.roundRect(x - 1.5 + staggerX, by + 2.2, w + 3, bh - 1.5, 10);
      ctx.fill();

      // Plump rounded snow sandbag top (#E9F2F9 -> #FFFFFF)
      const grad = ctx.createLinearGradient(x, by, x + w, by + bh);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.45, '#E9F2F9');
      grad.addColorStop(1, '#ADC7DC');

      ctx.fillStyle = grad;
      ctx.strokeStyle = '#8FB2CE';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x - 1.5 + staggerX, by, w + 3, bh - 2.5, 10);
      ctx.fill();
      ctx.stroke();

      // Bright snow highlight ridge on pillow top
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.roundRect(x + 2.5 + staggerX, by + 2.5, w - 5, Math.max(3, bh * 0.24), 4);
      ctx.fill();
    }

    // Stage-specific cozy snow cracks
    if (stage === 'cracked' || stage === 'crumbling') {
      ctx.strokeStyle = '#6D96B8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + 3, y + h * 0.3);
      ctx.lineTo(x + w * 0.65, y + h * 0.44);
      ctx.lineTo(x + 5, y + h * 0.58);
      ctx.stroke();
    }

    if (stage === 'crumbling') {
      ctx.strokeStyle = '#4B7294';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + w - 3, y + h * 0.2);
      ctx.lineTo(x + w * 0.35, y + h * 0.36);
      ctx.lineTo(x + w - 4, y + h * 0.72);
      ctx.stroke();
    }

    // Show slim rounded HP bar ONLY when barrier is damaged
    if (hp < maxHp) {
      const barW = w;
      const barH = 3.5;
      const barX = x;
      const barY = y - 7;
      const hpRatio = Math.max(0, hp / maxHp);

      ctx.fillStyle = 'rgba(25, 50, 75, 0.55)';
      ctx.beginPath();
      ctx.roundRect(barX - 1, barY - 1, barW + 2, barH + 2, 2);
      ctx.fill();
      ctx.fillStyle = hpRatio > 0.55 ? '#2E8B57' : hpRatio > 0.28 ? '#eab308' : '#D33636';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW * hpRatio, barH, 1.5);
      ctx.fill();
    }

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
   * Draws Stationary Snow Machine Gun Nest inside a rounded parapet cutout facing outward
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
      heat?: number;
      maxHeat?: number;
      isGatlingTurret?: boolean;
      barrelToggle?: number;
      muzzleFlashTimer: number;
      mannedBy: any;
    },
    isPlayerControlling: boolean = false
  ): void {
    ctx.save();
    ctx.translate(nest.x, nest.y);

    const isPlayer = nest.team === 'player';
    const primaryColor = isPlayer ? '#D33636' : '#2E8B57';
    const outDir = isPlayer ? 1 : -1;

    // 1. Soft Ground Shadow
    ctx.fillStyle = 'rgba(100, 140, 175, 0.28)';
    ctx.beginPath();
    ctx.ellipse(outDir * 2, 12, 22, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    if (nest.destroyed) {
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '13px "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('💥', 0, -14);
      ctx.restore();
      return;
    }

    // 2. Pillowy Snow Sandbag Parapet Cutout Embrasure (curved shield facing No Man's Land)
    const startA = isPlayer ? -Math.PI * 0.42 : Math.PI * 0.58;
    const endA   = isPlayer ? Math.PI * 0.42  : Math.PI * 1.42;

    // Sky-blue underside shadow
    ctx.strokeStyle = '#B9D3E6';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 3, 18, startA, endA);
    ctx.stroke();

    // Bright pillowy snow crescent
    ctx.strokeStyle = '#F4F9FD';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, 18, startA, endA);
    ctx.stroke();

    ctx.strokeStyle = '#97BBD6';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 22, startA, endA);
    ctx.stroke();

    // 3. Wooden Timber Mount Base
    ctx.fillStyle = '#4A2E1B';
    ctx.strokeStyle = '#2C180C';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 1, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 4. Snow Machine Gun Barrel facing outward into No Man's Land
    ctx.save();
    ctx.rotate(nest.barrelAngle);

    // Breech & receiver
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-8, -5.5, 22, 11, 3);
    ctx.fill();
    ctx.stroke();

    // Team color trim band
    ctx.fillStyle = primaryColor;
    ctx.fillRect(-3, -5, 4.5, 10);

    // Barrel cooling shroud (crisp twin parallel barrels for Snow-Gatling!)
    if (nest.isGatlingTurret) {
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      // Upper barrel
      ctx.beginPath();
      ctx.roundRect(9, -6.2, 18, 4.4, 1.8);
      ctx.fill();
      ctx.stroke();
      // Lower barrel
      ctx.beginPath();
      ctx.roundRect(9, 1.8, 18, 4.4, 1.8);
      ctx.fill();
      ctx.stroke();
      // Frosty steel barrel clamps
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(15, -6.5, 2.6, 13);
      ctx.fillRect(22, -6.5, 2.2, 13);
    } else {
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(10, -3.5, 15, 7, 2);
      ctx.fill();
      ctx.stroke();
    }

    // Cozy snowball hopper on top
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#97BBD6';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(-1, -7.5, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Twin-Barrel Alternating Crisp Muzzle Flash
    if (nest.muzzleFlashTimer > 0) {
      const flashY = nest.isGatlingTurret ? (nest.barrelToggle ?? 1) * 4.0 : 0;
      const flashX = nest.isGatlingTurret ? 29 : 27;
      // Outer icy-white blast cone
      ctx.fillStyle = 'rgba(224, 242, 254, 0.94)';
      ctx.beginPath();
      ctx.moveTo(flashX - 2, flashY);
      ctx.lineTo(flashX + 12, flashY - 5.5);
      ctx.lineTo(flashX + 9, flashY);
      ctx.lineTo(flashX + 12, flashY + 5.5);
      ctx.closePath();
      ctx.fill();
      // Crisp bright golden star core
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(flashX + 2, flashY, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(flashX + 1.5, flashY, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 5. Overheat Steam Puffs & Clear Snow-Gatling Heat Gauge
    if (nest.isOverheated) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.beginPath();
      ctx.arc(-4, -15, 5.5, 0, Math.PI * 2);
      ctx.arc(4, -20, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if ((nest.heat ?? 0) > 1 || nest.isGatlingTurret) {
      const heatRatio = Math.max(0, Math.min(1, (nest.heat ?? 0) / (nest.maxHeat || 100)));
      const hW = 40;
      const hH = 6;
      const gx = -hW / 2;
      const gy = -39;
      ctx.fillStyle = 'rgba(10, 22, 44, 0.82)';
      ctx.strokeStyle = nest.isOverheated ? '#f87171' : 'rgba(148, 210, 255, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(gx - 1.5, gy - 1.5, hW + 3, hH + 3, 3.5);
      ctx.fill();
      ctx.stroke();
      if (heatRatio > 0.01) {
        ctx.fillStyle = nest.isOverheated || heatRatio > 0.8 ? '#ef4444' : heatRatio > 0.5 ? '#f59e0b' : '#38bdf8';
        ctx.beginPath();
        ctx.roundRect(gx, gy, hW * heatRatio, hH, 2.2);
        ctx.fill();
      }
      if (nest.isOverheated) {
        ctx.font = 'bold 9px "Segoe UI", sans-serif';
        ctx.fillStyle = '#fca5a5';
        ctx.textAlign = 'center';
        ctx.fillText('♨️', 0, gy - 4);
      }
    }

    // 6. Auto-show Health Bar only when damaged
    if (nest.hp < nest.maxHp) {
      const barW = 28;
      const barH = 4;
      const hpRatio = Math.max(0, nest.hp / nest.maxHp);
      ctx.fillStyle = 'rgba(20, 40, 62, 0.6)';
      ctx.beginPath();
      ctx.roundRect(-barW / 2 - 1, -29, barW + 2, barH + 2, 2);
      ctx.fill();
      ctx.fillStyle = hpRatio > 0.5 ? '#2E8B57' : hpRatio > 0.25 ? '#eab308' : '#D33636';
      ctx.beginPath();
      ctx.roundRect(-barW / 2, -28, barW * hpRatio, barH, 1.5);
      ctx.fill();
    }

    // 7. Gunner Trench Slot Indicator (clean, subtle — no giant stacked labels)
    const slotRelX = isPlayer ? -28 : 28;
    if (isPlayerControlling || nest.mannedBy) {
      ctx.strokeStyle = isPlayerControlling ? '#38bdf8' : primaryColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(slotRelX, 2, 12, 6.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(slotRelX, 2, 12, 6.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Draws Naturally Curving Organic Wooden Trenches (#3A2414 planks, #24150B grooves),
   * Stepped Duckboards, Deep Inner Wall Shadows (rgba(0,0,0,0.45)), Snow Sandbags,
   * Timber Retaining Posts, and Hanging Warm Lanterns (rgba(255, 190, 70, 0.25))
   */
  public drawTrenchField(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    ctx.save();

    const trenchTop = 58;
    const trenchBot = height - 58;
    const midY = height / 2;
    const pulse = 0.94 + Math.sin(Date.now() * 0.004) * 0.06;

    // Helper: organic curved horizontal offset along Y so trenches meander naturally
    const curveOffset = (y: number, isLeft: boolean): number => {
      const norm = (y - trenchTop) / (trenchBot - trenchTop); // 0..1
      const wave = Math.sin(norm * Math.PI * 2) * 9 - Math.sin(norm * Math.PI) * 7;
      return isLeft ? wave : -wave;
    };

    const traceOrganicTrench = (
      c: CanvasRenderingContext2D,
      baseX: number,
      baseW: number,
      isLeft: boolean,
      expand: number = 0
    ): void => {
      const steps = 20;
      const leftPts: Array<{ x: number; y: number }> = [];
      const rightPts: Array<{ x: number; y: number }> = [];

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = (trenchTop - expand) + (trenchBot - trenchTop + expand * 2) * t;
        const off = curveOffset(y, isLeft);
        // Slightly widen gently around middle & taper softly at caps for organic dugout silhouette
        const widthTaper = Math.sin(t * Math.PI) * 6;
        const lx = baseX + off - expand - widthTaper * 0.5;
        const rx = baseX + baseW + off + expand + widthTaper * 0.5;
        leftPts.push({ x: lx, y });
        rightPts.push({ x: rx, y });
      }

      c.beginPath();
      // Start at top-left rounded corner
      c.moveTo(leftPts[0].x + 14, leftPts[0].y);
      c.lineTo(rightPts[0].x - 14, rightPts[0].y);
      c.quadraticCurveTo(rightPts[0].x, rightPts[0].y, rightPts[1].x, rightPts[1].y);

      for (let i = 2; i < rightPts.length - 1; i++) {
        c.lineTo(rightPts[i].x, rightPts[i].y);
      }

      const lastR = rightPts[rightPts.length - 1];
      const lastL = leftPts[leftPts.length - 1];
      c.quadraticCurveTo(lastR.x, lastR.y, lastR.x - 14, lastR.y);
      c.lineTo(lastL.x + 14, lastL.y);
      c.quadraticCurveTo(lastL.x, lastL.y, leftPts[leftPts.length - 2].x, leftPts[leftPts.length - 2].y);

      for (let i = leftPts.length - 3; i >= 1; i--) {
        c.lineTo(leftPts[i].x, leftPts[i].y);
      }

      c.quadraticCurveTo(leftPts[0].x, leftPts[0].y, leftPts[0].x + 14, leftPts[0].y);
      c.closePath();
    };

    const drawHangingLantern = (lx: number, ly: number, dir: number): void => {
      ctx.save();
      // 1. Soft Warm Radial Ambient Light (rgba(255, 190, 70, 0.25))
      const rad = 52 * pulse;
      const glow = ctx.createRadialGradient(lx + dir * 6, ly, 2, lx + dir * 6, ly, rad);
      glow.addColorStop(0, 'rgba(255, 200, 85, 0.38)');
      glow.addColorStop(0.45, 'rgba(255, 190, 70, 0.25)');
      glow.addColorStop(1, 'rgba(255, 190, 70, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lx + dir * 6, ly, rad, 0, Math.PI * 2);
      ctx.fill();

      // 2. Sturdy Wooden Corner Lantern Post & Arm Bracket
      ctx.fillStyle = '#3A2414';
      ctx.strokeStyle = '#24150B';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(lx - 4, ly - 7, 8, 12, 2);
      ctx.fill();
      ctx.stroke();

      // Snow cap on top of post
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(lx, ly - 6.5, 4.2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Hanging bracket arm
      ctx.strokeStyle = '#24150B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(lx, ly - 2);
      ctx.lineTo(lx + dir * 9, ly - 2);
      ctx.lineTo(lx + dir * 9, ly + 2);
      ctx.stroke();

      // 3. Tiny Cozy Iron Lantern Housing with Glowing Amber Flame
      const bx = lx + dir * 9;
      const by = ly + 5;
      ctx.fillStyle = '#24150B';
      ctx.beginPath();
      ctx.roundRect(bx - 3.5, by - 4, 7, 8.5, 2);
      ctx.fill();

      ctx.fillStyle = '#FFB347';
      ctx.beginPath();
      ctx.roundRect(bx - 2.3, by - 2.6, 4.6, 5.5, 1.2);
      ctx.fill();

      ctx.fillStyle = '#FFF3B0';
      ctx.beginPath();
      ctx.arc(bx, by, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawCurvedSnowSandbag = (sx: number, sy: number, rw: number, rh: number): void => {
      ctx.save();
      // Underside shading (#ADC7DC)
      ctx.fillStyle = '#ADC7DC';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 2.2, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();

      // Top highlight (#E9F2F9 -> #FFFFFF)
      const g = ctx.createRadialGradient(sx - rw * 0.2, sy - rh * 0.25, 1, sx, sy, rw);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.65, '#E9F2F9');
      g.addColorStop(1, '#ADC7DC');
      ctx.fillStyle = g;
      ctx.strokeStyle = '#8FB2CE';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rw, rh * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const drawOrganicWoodenTrench = (baseX: number, baseW: number, isLeft: boolean): void => {
      ctx.save();

      // 1. Soft Outer Snow Berm Lip around organic curve
      traceOrganicTrench(ctx, baseX, baseW, isLeft, 9);
      ctx.fillStyle = '#DCEBF7';
      ctx.fill();
      ctx.strokeStyle = '#ADC7DC';
      ctx.lineWidth = 2;
      ctx.stroke();

      // 2. Clipped Interior: Weathered Timber Planks + Stepped Duckboards + Deep Inner Shadows
      ctx.save();
      traceOrganicTrench(ctx, baseX, baseW, isLeft, 0);
      ctx.clip();

      // Base weathered timber floor (#3A2414)
      ctx.fillStyle = '#3A2414';
      ctx.fillRect(baseX - 30, trenchTop - 10, baseW + 60, trenchBot - trenchTop + 20);

      // Alternating weathered timber planks with #24150B groove lines
      const plankH = 13;
      for (let py = trenchTop - 6; py < trenchBot + 10; py += plankH) {
        const idx = Math.floor((py - trenchTop) / plankH);
        ctx.fillStyle = idx % 3 === 0 ? '#422A18' : idx % 2 === 0 ? '#3A2414' : '#321E10';
        ctx.fillRect(baseX - 30, py, baseW + 60, plankH);

        // Deep plank groove (#24150B)
        ctx.fillStyle = '#24150B';
        ctx.fillRect(baseX - 30, py + plankH - 1.8, baseW + 60, 1.8);

        // Subtle plank knot/grain sheen
        ctx.fillStyle = 'rgba(255, 224, 185, 0.045)';
        ctx.fillRect(baseX - 18, py + 2, baseW + 36, 1.8);
      }

      // Stepped Wooden Duckboards meandering along the trench center floor
      for (let py = trenchTop + 8; py < trenchBot - 8; py += 16) {
        const off = curveOffset(py, isLeft);
        const duckX = isLeft ? baseX + 22 + off : baseX + baseW - 60 + off;
        // Duckboard slat shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
        ctx.fillRect(duckX + 2, py + 2, 38, 10);
        // Duckboard slat wood
        ctx.fillStyle = '#4E321D';
        ctx.strokeStyle = '#24150B';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(duckX, py, 38, 9.5, 2);
        ctx.fill();
        ctx.stroke();
      }

      // Raised Firing Banquette Step along the curved front parapet side
      ctx.save();
      ctx.beginPath();
      for (let py = trenchTop; py <= trenchBot; py += 12) {
        const off = curveOffset(py, isLeft);
        const edgeX = isLeft ? baseX + baseW - 24 + off : baseX + 24 + off;
        if (py === trenchTop) ctx.moveTo(edgeX, py);
        else ctx.lineTo(edgeX, py);
      }
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = '#563720';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();

      // Deep Inner Wall Drop-Shadows (rgba(0, 0, 0, 0.45)) along the entire curved perimeter
      traceOrganicTrench(ctx, baseX, baseW, isLeft, 0);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = 22;
      ctx.stroke();

      traceOrganicTrench(ctx, baseX, baseW, isLeft, 0);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 10;
      ctx.stroke();

      ctx.restore(); // end trench clip

      // 3. Heavy Weathered Timber Retaining Border (#24150B / #3A2414)
      traceOrganicTrench(ctx, baseX, baseW, isLeft, 0);
      ctx.strokeStyle = '#24150B';
      ctx.lineWidth = 4.2;
      ctx.stroke();

      traceOrganicTrench(ctx, baseX, baseW, isLeft, -1.5);
      ctx.strokeStyle = '#4B301C';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // 4. Visible Timber Retaining Posts along Outer Corners & Curves
      const postYs = [trenchTop + 6, trenchTop + 72, trenchTop + 150, midY, trenchBot - 150, trenchBot - 72, trenchBot - 6];
      for (const py of postYs) {
        const off = curveOffset(py, isLeft);
        const norm = (py - trenchTop) / (trenchBot - trenchTop);
        const taper = Math.sin(norm * Math.PI) * 6;
        const px = isLeft ? (baseX + off - taper * 0.5 - 3) : (baseX + baseW + off + taper * 0.5 - 4);

        ctx.fillStyle = '#3A2414';
        ctx.strokeStyle = '#24150B';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(px, py - 4, 7.5, 9, 2);
        ctx.fill();
        ctx.stroke();

        // Snow cap on timber post
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(px + 3.7, py - 3.2, 3.6, 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Rounded Snow Sandbags tucking along Top & Bottom Trench Rim Corners
      const capTopOff = curveOffset(trenchTop, isLeft);
      const capBotOff = curveOffset(trenchBot, isLeft);
      drawCurvedSnowSandbag(baseX + baseW * 0.32 + capTopOff, trenchTop - 4, 15, 6.5);
      drawCurvedSnowSandbag(baseX + baseW * 0.68 + capTopOff, trenchTop - 4, 15, 6.5);
      drawCurvedSnowSandbag(baseX + baseW * 0.32 + capBotOff, trenchBot + 4, 15, 6.5);
      drawCurvedSnowSandbag(baseX + baseW * 0.68 + capBotOff, trenchBot + 4, 15, 6.5);

      // 6. Hanging Warm Lanterns on Corner Posts (top, middle, bottom corners)
      const lanternDir = isLeft ? 1 : -1;
      const topPostX = isLeft ? baseX + capTopOff + 4 : baseX + baseW + capTopOff - 4;
      const midPostX = isLeft ? baseX + curveOffset(midY, isLeft) - 2 : baseX + baseW + curveOffset(midY, isLeft) + 2;
      const botPostX = isLeft ? baseX + capBotOff + 4 : baseX + baseW + capBotOff - 4;

      drawHangingLantern(topPostX, trenchTop + 14, lanternDir);
      drawHangingLantern(midPostX, midY, lanternDir);
      drawHangingLantern(botPostX, trenchBot - 14, lanternDir);

      ctx.restore();
    };

    // Allied Left Curved Organic Trench & Enemy Right Curved Organic Trench (scaled for 1280x720)
    const trenchW = 106;
    const leftX = 112;
    const rightX = width - leftX - trenchW;
    drawOrganicWoodenTrench(leftX, trenchW, true);
    drawOrganicWoodenTrench(rightX, trenchW, false);

    ctx.restore();
  }

  /**
   * Draws the visual valid placement boundary during Pre-Battle Placement Phase
   */
  public drawPlacementZone(
    ctx: CanvasRenderingContext2D,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    team: 'player' | 'enemy',
    timer: number
  ): void {
    const isRed = team === 'player';
    const w = bounds.maxX - bounds.minX;
    const h = bounds.maxY - bounds.minY;
    const pulse = 0.65 + Math.sin(Date.now() * 0.006) * 0.35;

    ctx.save();
    // Soft translucent zone tint
    ctx.fillStyle = isRed
      ? `rgba(201, 48, 48, ${0.08 + pulse * 0.05})`
      : `rgba(39, 139, 78, ${0.08 + pulse * 0.05})`;
    ctx.beginPath();
    ctx.roundRect(bounds.minX, bounds.minY, w, h, 16);
    ctx.fill();

    // Animated dashed valid boundary border
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -(Date.now() * 0.025);
    ctx.strokeStyle = isRed ? 'rgba(201, 48, 48, 0.78)' : 'rgba(39, 139, 78, 0.78)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(bounds.minX, bounds.minY, w, h, 16);
    ctx.stroke();
    ctx.setLineDash([]);

    // Floating cozy hint pill at bottom center of canvas (auto-sized to text)
    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;
    const hintText = `📍 ФАЗА РОЗСТАНОВКИ (${Math.ceil(timer)}с): перетягніть бійців у своїй зоні та тисніть «Готовий!»`;
    ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
    const pillW = Math.min(cw - 40, Math.ceil(ctx.measureText(hintText).width) + 34);
    const pillH = 36;
    const px = cw / 2 - pillW / 2;
    const py = ch - 52;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.strokeStyle = isRed ? 'rgba(201, 48, 48, 0.55)' : 'rgba(39, 139, 78, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1a456e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(hintText, cw / 2, py + pillH / 2);

    ctx.restore();
  }

  /**
   * Spawns broken snow chunk trail behind the giant rolling snowball
   */
  public spawnAvalancheChunks(x: number, y: number, radius: number, shatter: boolean = false): void {
    const count = shatter ? 26 : 5;
    this.addSnowSplash(x, y, true);

    for (let i = 0; i < count; i++) {
      const a = shatter ? Math.random() * Math.PI * 2 : -Math.PI * 0.5 + (Math.random() - 0.5) * 1.4;
      const spd = shatter ? 70 + Math.random() * 170 : 25 + Math.random() * 65;
      const life = shatter ? 0.55 + Math.random() * 0.45 : 0.4 + Math.random() * 0.35;
      this.particles.push({
        x: x + (Math.random() - 0.5) * radius * 1.1,
        y: y + (Math.random() - 0.5) * (shatter ? 24 : 12),
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - (shatter ? 50 : 15),
        size: shatter ? 5 + Math.random() * 7 : 3.5 + Math.random() * 4.5,
        alpha: 0.96,
        color: i % 3 === 0 ? '#ADC7DC' : '#FFFFFF',
        life,
        maxLife: life
      });
    }
  }

  /**
   * Draws 2-second rumbling warning banner and danger corridor at top center of No Man's Land
   */
  public drawAvalancheWarning(
    ctx: CanvasRenderingContext2D,
    laneX: number,
    mapHeight: number,
    warningTimer: number
  ): void {
    const flash = 0.55 + Math.sin(Date.now() * 0.022) * 0.45;
    ctx.save();

    // Subtle danger lane corridor down No Man's Land
    const laneGrad = ctx.createLinearGradient(laneX - 48, 0, laneX + 48, 0);
    laneGrad.addColorStop(0, 'rgba(201, 48, 48, 0)');
    laneGrad.addColorStop(0.5, `rgba(201, 48, 48, ${0.11 + flash * 0.08})`);
    laneGrad.addColorStop(1, 'rgba(201, 48, 48, 0)');
    ctx.fillStyle = laneGrad;
    ctx.fillRect(laneX - 48, 52, 96, mapHeight - 62);

    // Warning exclamation pill at top center of No Man's Land
    const pillW = 228;
    const pillH = 34;
    const px = laneX - pillW / 2;
    const py = 58;

    ctx.fillStyle = `rgba(201, 48, 48, ${0.86 + flash * 0.12})`;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 17);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`⚠️ УВАГА! ЛАВИНА (${warningTimer.toFixed(1)}s)`, laneX, py + pillH / 2 + 0.5);

    // Downward animated chevrons
    const chY = py + pillH + 14 + Math.sin(Date.now() * 0.015) * 4;
    ctx.strokeStyle = '#C93030';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(laneX - 12, chY - 6);
    ctx.lineTo(laneX, chY + 4);
    ctx.lineTo(laneX + 12, chY - 6);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Draws the massive rolling snowball hazard with ground shadow, rolling texture ridges, and speed dust
   */
  public drawAvalancheBall(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    angle: number
  ): void {
    ctx.save();

    // 1. Massive soft ground shadow beneath boulder
    ctx.fillStyle = 'rgba(32, 68, 108, 0.34)';
    ctx.beginPath();
    ctx.ellipse(x + 5, y + radius * 0.72, radius * 1.08, radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Rotating Massive Packed Snowball Body
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Outer packed snow gradient (#FFFFFF -> #E9F2F9 -> #ADC7DC)
    const grad = ctx.createRadialGradient(-radius * 0.25, -radius * 0.25, radius * 0.12, 0, 0, radius);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.58, '#E9F2F9');
    grad.addColorStop(0.86, '#C4DAEC');
    grad.addColorStop(1, '#8EB0CE');

    ctx.fillStyle = grad;
    ctx.strokeStyle = '#7398B8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rotating snow ridge arcs & tiny embedded winter twigs/pebbles to sell fast rolling motion
    ctx.strokeStyle = 'rgba(130, 172, 208, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.65, 0.2, 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.45, 2.5, 4.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.75, 4.3, 5.5);
    ctx.stroke();

    // Tiny tumbling snow lumps & pine needles stuck in the snowball
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(radius * 0.35, -radius * 0.3, 5.5, 0, Math.PI * 2);
    ctx.arc(-radius * 0.4, radius * 0.25, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#3A2414';
    ctx.fillRect(-radius * 0.5, -radius * 0.18, 8, 2.6);
    ctx.fillStyle = '#278B4E';
    ctx.beginPath();
    ctx.arc(radius * 0.25, radius * 0.42, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Animated Festive Christmas Tree in the Center Neutral Zone
   * Twinkling red, gold, cyan, and magenta fairy lights with sinusoidal oscillation & soft glow halos
   */
  public drawChristmasTree(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number = 34): void {
    const now = Date.now();
    ctx.save();
    ctx.translate(x, y);

    // 1. Soft snowy ground shadow
    ctx.fillStyle = 'rgba(110, 154, 192, 0.34)';
    ctx.beginPath();
    ctx.ellipse(4, 14, radius * 1.18, radius * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Sturdy wooden trunk
    ctx.fillStyle = '#5c3419';
    ctx.strokeStyle = '#361d0c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-6, 4, 12, 14, 3);
    ctx.fill();
    ctx.stroke();

    // 3. Layered Evergreen Boughs with Lush Snow Caps (bottom -> middle -> top)
    const tiers = [
      { ty: 6,   w: radius * 1.12, h: 24, col: '#176636', snow: '#EAF4FC' },
      { ty: -12, w: radius * 0.90, h: 22, col: '#1E7E44', snow: '#F3F9FE' },
      { ty: -29, w: radius * 0.66, h: 20, col: '#259652', snow: '#FFFFFF' }
    ];

    for (const tier of tiers) {
      ctx.fillStyle = tier.col;
      ctx.strokeStyle = '#114A27';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, tier.ty - tier.h);
      ctx.lineTo(tier.w, tier.ty + 4);
      ctx.quadraticCurveTo(0, tier.ty + 11, -tier.w, tier.ty + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cozy snowy scallop cap resting on bough tips
      ctx.fillStyle = tier.snow;
      ctx.beginPath();
      ctx.moveTo(0, tier.ty - tier.h);
      ctx.lineTo(tier.w * 0.52, tier.ty - tier.h * 0.35);
      ctx.quadraticCurveTo(tier.w * 0.25, tier.ty - tier.h * 0.12, 0, tier.ty - tier.h * 0.3);
      ctx.quadraticCurveTo(-tier.w * 0.25, tier.ty - tier.h * 0.12, -tier.w * 0.52, tier.ty - tier.h * 0.35);
      ctx.closePath();
      ctx.fill();
    }

    // 4. Draped subtle garland string across boughs
    ctx.strokeStyle = 'rgba(255, 226, 130, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-24, 3); ctx.quadraticCurveTo(0, 10, 24, 2);
    ctx.moveTo(-18, -14); ctx.quadraticCurveTo(0, -8, 18, -15);
    ctx.moveTo(-11, -30); ctx.quadraticCurveTo(0, -25, 11, -30);
    ctx.stroke();

    // 5. Twinkling Colorful Fairy Lights (Red, Gold, Cyan, Magenta) with sinusoidal oscillation & shadowBlur halo
    const lights: Array<{ lx: number; ly: number; color: string; phase: number }> = [
      { lx: -22, ly: 4,   color: '#ff3b3b', phase: 0.0 },
      { lx: -8,  ly: 7,   color: '#ffd700', phase: 1.1 },
      { lx: 8,   ly: 6,   color: '#00f5ff', phase: 2.2 },
      { lx: 22,  ly: 3,   color: '#ff4fd8', phase: 3.3 },
      { lx: -17, ly: -12, color: '#00f5ff', phase: 4.1 },
      { lx: -5,  ly: -9,  color: '#ff4fd8', phase: 5.0 },
      { lx: 7,   ly: -10, color: '#ff3b3b', phase: 0.8 },
      { lx: 17,  ly: -13, color: '#ffd700', phase: 1.9 },
      { lx: -10, ly: -28, color: '#ffd700', phase: 2.9 },
      { lx: 0,   ly: -25, color: '#ff3b3b', phase: 3.8 },
      { lx: 10,  ly: -28, color: '#00f5ff', phase: 4.9 },
      { lx: 0,   ly: -38, color: '#ff4fd8', phase: 5.7 }
    ];

    for (const l of lights) {
      const osc = Math.sin(now * 0.005 + l.phase); // Smooth sinusoidal twinkle
      const intensity = 0.45 + 0.55 * ((osc + 1) * 0.5);
      ctx.save();
      ctx.shadowBlur = 10;
      ctx.shadowColor = l.color;
      ctx.globalAlpha = intensity;
      ctx.fillStyle = l.color;
      ctx.beginPath();
      ctx.arc(l.lx, l.ly, 2.7 + intensity * 1.4, 0, Math.PI * 2);
      ctx.fill();

      // Bright white bulb core
      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = 0.65 + intensity * 0.35;
      ctx.beginPath();
      ctx.arc(l.lx - 0.5, l.ly - 0.5, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Glowing Golden Star Topper
    const starPulse = 0.8 + 0.2 * Math.sin(now * 0.005);
    ctx.save();
    ctx.translate(0, -52);
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#ffd700';
    ctx.fillStyle = '#ffe066';
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = (i % 2 === 0 ? 9.5 : 4.2) * starPulse;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  /**
   * Deep Snow Drift Hazard Patch (slows units + 5% trip or lost-boot chance)
   */
  public drawSnowDrift(ctx: CanvasRenderingContext2D, drift: SnowDriftZone): void {
    ctx.save();
    ctx.translate(drift.x, drift.y);

    // Outer recessed deep snow shadow rim
    const outerGrad = ctx.createRadialGradient(0, 0, drift.rx * 0.15, 0, 0, drift.rx);
    outerGrad.addColorStop(0, 'rgba(182, 211, 235, 0.72)');
    outerGrad.addColorStop(0.65, 'rgba(216, 235, 250, 0.52)');
    outerGrad.addColorStop(1, 'rgba(227, 238, 248, 0)');
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, drift.rx, drift.ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sculpted deep snow wave ridges
    ctx.strokeStyle = 'rgba(145, 184, 214, 0.65)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      const ryOff = i * (drift.ry * 0.34);
      const rw = drift.rx * (0.58 - Math.abs(i) * 0.12);
      ctx.beginPath();
      ctx.moveTo(-rw, ryOff);
      ctx.quadraticCurveTo(-rw * 0.3, ryOff - 5, 0, ryOff);
      ctx.quadraticCurveTo(rw * 0.3, ryOff + 5, rw, ryOff);
      ctx.stroke();
    }

    // Bright fluffy snow crests
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.ellipse(-drift.rx * 0.25, -drift.ry * 0.2, drift.rx * 0.26, drift.ry * 0.16, -0.15, 0, Math.PI * 2);
    ctx.ellipse(drift.rx * 0.22, drift.ry * 0.18, drift.rx * 0.24, drift.ry * 0.15, 0.12, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Collectible Dropped Winter Boot on the Snow (restores hopping unit to full speed!)
   */
  public drawDroppedBoot(ctx: CanvasRenderingContext2D, boot: DroppedBootItem): void {
    if (boot.collected) return;
    const bob = Math.sin(Date.now() * 0.007 + boot.id) * 2.5;
    ctx.save();
    ctx.translate(boot.x, boot.y);

    // Subtle pulsing pickup ring
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
    ctx.fillStyle = 'rgba(254, 249, 195, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 4, 15, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Cute Cartoon Valenok Boot
    ctx.translate(0, bob);
    ctx.rotate(-0.22);
    ctx.fillStyle = '#252B36';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-5, -9, 9, 13, 3);
    ctx.roundRect(-5, 0, 14, 6, 3);
    ctx.fill();
    ctx.stroke();

    // Cozy white fur cuff
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-5.5, -10, 10, 3.5);
    // Team trim stripe
    ctx.fillStyle = boot.team === 'player' ? '#C93030' : '#278B4E';
    ctx.fillRect(-5, -6, 9, 2);

    ctx.restore();
  }

  /**
   * Wooden Snow Catapult Gadget (launches fighters across the battlefield!)
   */
  public drawSnowCatapult(ctx: CanvasRenderingContext2D, cat: SnowCatapultData): void {
    const dir = cat.team === 'player' ? 1 : -1;
    const isReady = cat.cooldown <= 0;
    const pulse = 0.65 + 0.35 * Math.sin(Date.now() * 0.007);

    ctx.save();
    ctx.translate(cat.x, cat.y);

    // Ground shadow
    ctx.fillStyle = 'rgba(55, 92, 128, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 28, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ready launch pad glow ring
    if (isReady) {
      ctx.strokeStyle = cat.team === 'player'
        ? `rgba(201, 48, 48, ${0.45 + pulse * 0.4})`
        : `rgba(39, 139, 78, ${0.45 + pulse * 0.4})`;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.ellipse(0, 2, 28, 15, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Wooden base skids
    ctx.fillStyle = '#5c3419';
    ctx.strokeStyle = '#2c1709';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-22, 3, 44, 7, 3);
    ctx.fill();
    ctx.stroke();

    // Upright torsion frame
    ctx.fillStyle = '#7c4824';
    ctx.beginPath();
    ctx.roundRect(dir * 6 - 4, -12, 8, 18, 2);
    ctx.fill();
    ctx.stroke();

    // Coiled hemp rope spring
    ctx.strokeStyle = '#d4a373';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(dir * 6, -2, 5, 0, Math.PI * 2);
    ctx.stroke();

    // Pivoting Wooden Throwing Spoon Arm
    ctx.save();
    ctx.translate(dir * 6, -2);
    ctx.rotate(dir * (-0.35 + cat.armAngle));
    ctx.fillStyle = '#8d5524';
    ctx.strokeStyle = '#3b210e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-dir * 26, -3, dir * 28, 6, 2);
    ctx.fill();
    ctx.stroke();

    // Spoon bucket seat (team colored!)
    ctx.fillStyle = cat.team === 'player' ? '#C93030' : '#278B4E';
    ctx.beginPath();
    ctx.arc(-dir * 24, -1, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Direction launch arrow indicator when ready
    if (isReady) {
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(dir * 28, -14);
      ctx.lineTo(dir * 18, -19);
      ctx.lineTo(dir * 18, -9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Medic's Hot Thermos / Steaming Tea Cup Healing Projectile
   */
  public drawThermosProjectile(ctx: CanvasRenderingContext2D, th: ThermosSyncData): void {
    if (th.dead) return;
    ctx.save();

    // Ground shadow
    ctx.fillStyle = 'rgba(36, 69, 100, 0.24)';
    ctx.beginPath();
    ctx.ellipse(th.cx, th.groundY, 8, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm rising steam glow trail
    ctx.fillStyle = 'rgba(255, 235, 165, 0.55)';
    ctx.beginPath();
    ctx.arc(th.cx - 3, th.cy - 4, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Tumbling Red & Silver Hot Thermos Flask
    ctx.translate(th.cx, th.cy);
    ctx.rotate(Date.now() * 0.015);
    ctx.fillStyle = '#ef4444';
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-4.5, -7, 9, 14, 3);
    ctx.fill();
    ctx.stroke();

    // Silver cap + white cross band
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-4, -9.5, 8, 3.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-4.2, -1.5, 8.4, 3);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-0.9, -1.3, 1.8, 2.6);

    ctx.restore();
  }

  /**
   * Medic's Deployable Warming Campfire (heals allies in radius!)
   */
  public drawCampfire(ctx: CanvasRenderingContext2D, fire: CampfireData): void {
    const now = Date.now();
    const flicker = 0.85 + Math.sin(now * 0.016 + fire.id) * 0.15;
    const lifeRatio = Math.max(0, Math.min(1, fire.life / fire.maxLife));

    ctx.save();
    ctx.translate(fire.x, fire.y);

    // 1. Warm Radial Healing Aura Ring
    const aura = ctx.createRadialGradient(0, 0, 8, 0, 0, fire.radius);
    aura.addColorStop(0, `rgba(255, 180, 60, ${0.32 * lifeRatio})`);
    aura.addColorStop(0.7, `rgba(255, 140, 40, ${0.14 * lifeRatio})`);
    aura.addColorStop(1, 'rgba(255, 140, 40, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, fire.radius, 0, Math.PI * 2);
    ctx.fill();

    // Subtle dashed healing zone boundary
    ctx.strokeStyle = fire.team === 'player'
      ? `rgba(251, 146, 60, ${0.42 * lifeRatio})`
      : `rgba(52, 211, 153, ${0.42 * lifeRatio})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.ellipse(0, 2, fire.radius, fire.radius * 0.62, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. Circle of Snow-Dusted Stones
    ctx.fillStyle = '#64748b';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * 11, Math.sin(a) * 6 + 3, 4.2, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 3. Crossed Campfire Logs
    ctx.fillStyle = '#4A2E1B';
    ctx.save();
    ctx.rotate(0.42);
    ctx.fillRect(-10, -2, 20, 4);
    ctx.rotate(-0.84);
    ctx.fillRect(-10, -2, 20, 4);
    ctx.restore();

    // 4. Flickering Layered Flames, Warm Embers & Rising Cozy Smoke Puffs
    ctx.save();
    ctx.shadowBlur = 12;
    ctx.shadowColor = '#f97316';
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(-8, 2);
    ctx.quadraticCurveTo(-6, -14 * flicker, 0, -21 * flicker);
    ctx.quadraticCurveTo(6, -14 * flicker, 8, 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(-4.5, 2);
    ctx.quadraticCurveTo(-2.5, -9 * flicker, 0, -14 * flicker);
    ctx.quadraticCurveTo(2.5, -9 * flicker, 4.5, 2);
    ctx.closePath();
    ctx.fill();

    // Floating warm embers
    for (let e = 0; e < 3; e++) {
      const phase = ((now * 0.0014 + e * 0.33 + fire.id * 0.2) % 1);
      const ex = Math.sin(phase * Math.PI * 3 + e) * 7;
      const ey = -12 - phase * 22;
      ctx.globalAlpha = (1 - phase) * 0.9;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(ex, ey, 1.8 * (1 - phase * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Soft rising smoke puffs
    ctx.save();
    for (let s = 0; s < 2; s++) {
      const sp = ((now * 0.0007 + s * 0.5 + fire.id * 0.17) % 1);
      const sx = Math.sin(sp * Math.PI * 2 + s) * 6;
      const sy = -20 - sp * 28;
      ctx.globalAlpha = (1 - sp) * 0.28;
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(sx, sy, 4 + sp * 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.restore();
  }

  /**
   * Warm Healing Sparkles & Steam Burst when Medic heals a teammate
   */
  public spawnHealBurst(x: number, y: number): void {
    const colors = ['#4ade80', '#fde047', '#ffffff', '#fb923c'];
    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.4;
      const speed = 22 + Math.random() * 44;
      const life = 0.45 + Math.random() * 0.3;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 12,
        y: y - 4 + (Math.random() - 0.5) * 8,
        vx: Math.cos(angle) * speed,
        vy: -32 - Math.random() * 28,
        size: 3.5 + Math.random() * 2.5,
        alpha: 0.95,
        color: colors[Math.floor(Math.random() * colors.length)],
        life,
        maxLife: life
      });
    }
  }

  /**
   * Crisp Shattering Ice Shard Particles (when Sled/Ice Shield breaks or Ice Boulder shatters!)
   */
  public spawnIceShatter(x: number, y: number): void {
    const colors = ['#e0f2fe', '#7dd3fc', '#38bdf8', '#ffffff'];
    for (let i = 0; i < 16; i++) {
      const angle = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.4;
      const speed = 55 + Math.random() * 115;
      const life = 0.35 + Math.random() * 0.3;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 24,
        size: 3 + Math.random() * 3.8,
        alpha: 0.95,
        color: colors[Math.floor(Math.random() * colors.length)],
        life,
        maxLife: life
      });
    }
  }

  /**
   * Player-Built Snow Wall (C key, 45 HP, progressive cracking)
   */
  public drawPlayerSnowWall(ctx: CanvasRenderingContext2D, wall: PlayerSnowWall): void {
    if (wall.destroyed) return;
    const hpRatio = Math.max(0, wall.hp / wall.maxHp);
    const { x, y, width: w, height: h } = wall;

    ctx.save();
    // Ground shadow
    ctx.fillStyle = 'rgba(110, 154, 192, 0.34)';
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 4, w, h, 8);
    ctx.fill();

    // Packed snow wall body
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.6, '#E4F1FA');
    g.addColorStop(1, '#B3CFE4');
    ctx.fillStyle = g;
    ctx.strokeStyle = wall.team === 'player' ? 'rgba(201, 48, 48, 0.72)' : 'rgba(39, 139, 78, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();

    // Snow block joints
    ctx.strokeStyle = 'rgba(145, 180, 208, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 3, y + h * 0.33); ctx.lineTo(x + w - 3, y + h * 0.33);
    ctx.moveTo(x + 3, y + h * 0.66); ctx.lineTo(x + w - 3, y + h * 0.66);
    ctx.stroke();

    // Progressive cracks when damaged
    if (hpRatio < 0.75) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.3, y + h * 0.25);
      ctx.lineTo(x + w * 0.65, y + h * 0.45);
      ctx.lineTo(x + w * 0.4, y + h * 0.65);
      if (hpRatio < 0.4) {
        ctx.moveTo(x + w * 0.7, y + h * 0.6);
        ctx.lineTo(x + w * 0.25, y + h * 0.82);
      }
      ctx.stroke();
    }

    // Mini HP bar when damaged
    if (wall.hp < wall.maxHp) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.fillRect(x, y - 7, w, 4);
      ctx.fillStyle = hpRatio > 0.5 ? '#278B4E' : hpRatio > 0.25 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(x, y - 7, w * hpRatio, 4);
    }

    ctx.restore();
  }

  /**
   * Glassy Slippery Ice Patch (X key / Medic ability — enemies slide uncontrollably!)
   */
  public drawSlipperyIcePatch(ctx: CanvasRenderingContext2D, patch: SlipperyIcePatch): void {
    const fade = Math.min(1, patch.life / 2.5);
    ctx.save();
    ctx.translate(patch.x, patch.y);
    ctx.globalAlpha = 0.88 * fade;

    // Glossy translucent blue-cyan ice puddle
    const g = ctx.createRadialGradient(-patch.radius * 0.2, -patch.radius * 0.2, 4, 0, 0, patch.radius);
    g.addColorStop(0, 'rgba(224, 247, 255, 0.92)');
    g.addColorStop(0.55, 'rgba(125, 211, 252, 0.78)');
    g.addColorStop(1, 'rgba(56, 189, 248, 0.42)');
    ctx.fillStyle = g;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, patch.radius, patch.radius * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Specular glassy glint streaks
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-patch.radius * 0.45, -patch.radius * 0.18);
    ctx.lineTo(-patch.radius * 0.12, -patch.radius * 0.34);
    ctx.moveTo(patch.radius * 0.08, patch.radius * 0.22);
    ctx.lineTo(patch.radius * 0.38, patch.radius * 0.08);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Heavy Rolling Ice Boulder (Q key — rolls straight, bowls over & trips every enemy in path!)
   */
  public drawIceBoulder(ctx: CanvasRenderingContext2D, b: IceBoulderData): void {
    if (b.dead) return;
    ctx.save();
    ctx.translate(b.x, b.y);

    // Shadow
    ctx.fillStyle = 'rgba(30, 64, 102, 0.32)';
    ctx.beginPath();
    ctx.ellipse(2, b.radius * 0.65, b.radius * 1.05, b.radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rotating dense icy bowling boulder
    ctx.rotate(b.angle);
    const g = ctx.createRadialGradient(-b.radius * 0.3, -b.radius * 0.3, 2, 0, 0, b.radius);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.45, '#bae6fd');
    g.addColorStop(0.82, '#38bdf8');
    g.addColorStop(1, '#0369a1');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#0c4a6e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crystalline ice facets to emphasize fast bowling rotation
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-b.radius * 0.55, -b.radius * 0.25);
    ctx.lineTo(b.radius * 0.35, -b.radius * 0.45);
    ctx.lineTo(b.radius * 0.45, b.radius * 0.35);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Temporary 1.5s Frost-Screen Blinder Overlay when local player is hit by enemy RMB Mortar!
   */
  public drawFrostScreenBlinder(ctx: CanvasRenderingContext2D, width: number, height: number, timer: number): void {
    if (timer <= 0) return;
    const alpha = Math.min(1, timer / 0.65);
    ctx.save();
    const grad = ctx.createRadialGradient(
      width / 2, height / 2, Math.min(width, height) * 0.22,
      width / 2, height / 2, Math.max(width, height) * 0.62
    );
    grad.addColorStop(0, `rgba(215, 242, 255, ${0.12 * alpha})`);
    grad.addColorStop(0.65, `rgba(186, 230, 253, ${0.48 * alpha})`);
    grad.addColorStop(1, `rgba(240, 249, 255, ${0.86 * alpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle frosted ice crystal border shards
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.75 * alpha})`;
    ctx.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const x = (i / 11) * width;
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.lineTo(x + 12, 26);
      ctx.moveTo(x, height); ctx.lineTo(x - 12, height - 26);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Movable Assault Sled-Shield (Mobile wooden sled + reinforced snow armor pushed forward by attackers!)
   */
  public drawMovableSledShield(ctx: CanvasRenderingContext2D, s: MovableSledShield): void {
    if (s.destroyed) return;
    ctx.save();
    ctx.translate(s.x, s.y);

    const isRed = s.team === 'player';

    // Ground sled shadow
    ctx.fillStyle = 'rgba(72, 114, 152, 0.34)';
    ctx.beginPath();
    ctx.roundRect(-4, 6, s.width + 10, s.height - 4, 8);
    ctx.fill();

    // Wooden sled runners protruding front & back
    ctx.strokeStyle = '#6b3a1a';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-8, 12); ctx.lineTo(s.width + 8, 12);
    ctx.moveTo(-8, s.height - 12); ctx.lineTo(s.width + 8, s.height - 12);
    ctx.stroke();

    // Curved metal sled tips
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(s.width + 8, 9, 3.5, 0, Math.PI * 0.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s.width + 8, s.height - 15, 3.5, 0, Math.PI * 0.6);
    ctx.stroke();

    // Reinforced snow-armored upright shield slab
    const grad = ctx.createLinearGradient(0, 0, s.width, 0);
    grad.addColorStop(0, '#c8e4f7');
    grad.addColorStop(0.5, '#f4fbff');
    grad.addColorStop(1, '#d9eefc');
    ctx.fillStyle = grad;
    ctx.strokeStyle = isRed ? '#2563eb' : '#059669';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(0, 0, s.width, s.height, 7);
    ctx.fill();
    ctx.stroke();

    // Wooden cross-straps + push chevron
    ctx.fillStyle = '#854d0e';
    ctx.fillRect(3, 18, s.width - 6, 4);
    ctx.fillRect(3, s.height - 22, s.width - 6, 4);

    ctx.fillStyle = isRed ? '#0284c7' : '#10b981';
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isRed ? '▶' : '◀', s.width / 2, s.height / 2);

    // HP bar above movable sled-shield
    const ratio = Math.max(0, s.hp / s.maxHp);
    const barW = 36;
    ctx.fillStyle = 'rgba(15, 32, 54, 0.72)';
    ctx.beginPath();
    ctx.roundRect(s.width / 2 - barW / 2 - 1, -13, barW + 2, 6, 3);
    ctx.fill();
    ctx.fillStyle = ratio > 0.5 ? '#38bdf8' : ratio > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.beginPath();
    ctx.roundRect(s.width / 2 - barW / 2, -12, barW * ratio, 4, 2);
    ctx.fill();

    ctx.restore();
  }
}
