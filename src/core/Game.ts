// === MAIN GAME ENGINE ===
// Coordinates 800x600 Canvas, MapManager, Destructible & Indestructible Obstacles,
// Special Power-Ups, Aerodynamic Wind Trajectories, High-Fidelity Audio & Visuals,
// Tactical Bot AI, and PeerJS P2P Serverless Multiplayer.

import { SoundManager } from '../audio/SoundManager';
import { AssetManager } from '../graphics/AssetManager';
import { InputHandler } from './Input';
import { TacticalBotAI } from '../ai/TacticalBotAI';
import { PeerNetwork } from '../network/PeerNetwork';
import { MatchStats } from '../network/LeaderboardService';
import { Unit } from '../entities/Unit';
import { Snowball } from '../entities/Snowball';
import { Obstacle, Snowbank, PineTree, StoneWall, Boulder } from '../entities/Obstacle';
import { PowerUp } from '../entities/PowerUp';
import { MAPS } from '../maps/MapManager';
import { HordeDirector } from '../horde/HordeDirector';
import { SnowCannon } from '../entities/SnowCannon';
import { MortarSnowball } from '../entities/MortarSnowball';
import { DefenseLineDirector } from '../defense/DefenseLineDirector';
import { SnowBarrier } from '../entities/SnowBarrier';
import { Barbwire } from '../entities/Barbwire';
import { MachineGunNest } from '../entities/MachineGunNest';
import { TrenchDirector } from '../trench/TrenchDirector';
import { AvalancheHazard } from '../entities/AvalancheBall';
import { AIDifficulty, AIRole, GameMode, GameStateSync, GuestInputAim, GuestInputKeys, MapDefinition, MatchPhase, NetworkMessage, PowerUpType, Team, UnitState } from '../types';

export class Game {
  public canvas: HTMLCanvasElement;
  public ctx: CanvasRenderingContext2D;

  public sound: SoundManager;
  public assets: AssetManager;
  public input: InputHandler;
  public botAI: TacticalBotAI;
  public network: PeerNetwork;

  public readonly width: number = 800;
  public readonly height: number = 600;

  public mode: GameMode = 'solo';
  public difficulty: AIDifficulty = 'normal';
  public currentMapId: number = 0;

  public playerUnits: Unit[] = [];
  public enemyUnits: Unit[] = [];
  public obstacles: Obstacle[] = [];
  public snowballs: Snowball[] = [];
  public powerups: PowerUp[] = [];

  private nextSnowballId: number = 1;
  private nextPowerUpId: number = 1;
  private powerupSpawnTimer: number = 9;
  private lastTime: number = 0;
  public isGameOver: boolean = false;
  private syncTimer: number = 0;

  // Horde Mode
  public hordeDirector: HordeDirector = new HordeDirector();
  private nextUnitId: number = 10; // start above static squad IDs
  public fallenUnits: Unit[] = []; // corpses for battlefield persistence

  // Defense Line Mode
  public playerCannon: SnowCannon | null = null;
  public enemyCannon: SnowCannon | null = null;
  public mortarSnowballs: MortarSnowball[] = [];
  public defenseDirector: DefenseLineDirector = new DefenseLineDirector();
  private nextMortarId: number = 1;
  public isCannonControlMode: boolean = false;

  // Trench Warfare Mode
  public trenchDirector: TrenchDirector = new TrenchDirector();
  public snowBarriers: SnowBarrier[] = [];
  public barbwires: Barbwire[] = [];
  public machineGunNests: MachineGunNest[] = [];
  public activeControlledNest: MachineGunNest | null = null;

  // Background snow particles
  private snowParticles: Array<{ x: number; y: number; r: number; speed: number; drift: number }> = [];

  // Wind streaks for Blizzard Ridge
  private windStreaks: Array<{ x: number; y: number; length: number; speed: number; alpha: number }> = [];

  // Continuous 5-second spawning timer
  public spawnTimer: number = 5.0;

  // Pre-Battle Placement Phase (10s) & Giant Rolling Snowball Hazard
  public matchPhase: MatchPhase = 'placement';
  public placementTimer: number = 10.0;
  public hostReady: boolean = false;
  public guestReady: boolean = false;
  public avalanche: AvalancheHazard = new AvalancheHazard();

  // Persistent Match Stats (for Firebase Firestore Leaderboard)
  public matchElapsedSec: number = 0;
  public matchKills: number = 0;
  public matchDeaths: number = 0;
  public matchHits: number = 0;
  public matchThrows: number = 0;
  private matchEndNotified: boolean = false;
  public onMatchEnd?: (victory: boolean, stats: MatchStats) => void;

  // P2P Guest Continuous Input State (Host authoritative + Guest sender)
  private guestInputSendTimer: number = 0;
  private guestPendingShoot: boolean = false;
  private guestWasAiming: boolean = false;
  private guestShotCooldown: number = 0;
  private guestControlledUnitId: number | null = null;
  private latestGuestInput: {
    selectedUnitId: number | null;
    keys: GuestInputKeys;
    aim: GuestInputAim;
  } | null = null;

  // DOM HUD references
  private playerCountEl: HTMLElement | null;
  private enemyCountEl: HTMLElement | null;
  private spawnTimerEl: HTMLElement | null;
  private spawnBadgeEl: HTMLElement | null;
  private btnReadyEl: HTMLElement | null;
  private statusBannerEl: HTMLElement | null;
  private bannerTitleEl: HTMLElement | null;
  private bannerDescEl: HTMLElement | null;
  private netBadgeEl: HTMLElement | null;
  // Horde HUD
  private hordeHUDEl: HTMLElement | null;
  private hordeTimerEl: HTMLElement | null;
  private hordeWaveEl: HTMLElement | null;
  private hordeScoreEl: HTMLElement | null;
  // Defense Line HUD
  private defenseHUDEl: HTMLElement | null;
  private cannonRedHpEl: HTMLElement | null;
  private cannonGreenHpEl: HTMLElement | null;
  private reinforceTimerEl: HTMLElement | null;
  // Trench Warfare HUD
  private trenchHUDEl: HTMLElement | null;
  private trenchRedTicketsEl: HTMLElement | null;
  private trenchGreenTicketsEl: HTMLElement | null;
  private trenchTimerEl: HTMLElement | null;
  private trenchSuddenDeathEl: HTMLElement | null;
  private btnMGControlEl: HTMLElement | null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not get 2D canvas context');
    this.ctx = context;

    this.sound = new SoundManager();
    this.assets = new AssetManager();
    this.input = new InputHandler(canvas);
    this.botAI = new TacticalBotAI(this.difficulty);
    this.network = new PeerNetwork();

    this.playerCountEl = document.getElementById('playerCount');
    this.enemyCountEl = document.getElementById('enemyCount');
    this.spawnTimerEl = document.getElementById('spawnTimer');
    this.spawnBadgeEl = document.getElementById('spawnBadge');
    this.btnReadyEl = document.getElementById('btnReady');
    (window as unknown as { __snowcraftGame?: Game }).__snowcraftGame = this;
    this.statusBannerEl = document.getElementById('statusBanner');
    this.bannerTitleEl = document.getElementById('bannerTitle');
    this.bannerDescEl = document.getElementById('bannerDesc');
    this.netBadgeEl = document.getElementById('netBadge');
    this.hordeHUDEl   = document.getElementById('hordeHUD');
    this.hordeTimerEl = document.getElementById('hordeTimer');
    this.hordeWaveEl  = document.getElementById('hordeWave');
    this.hordeScoreEl = document.getElementById('hordeScore');
    this.defenseHUDEl    = document.getElementById('defenseHUD');
    this.cannonRedHpEl   = document.getElementById('cannonRedHp');
    this.cannonGreenHpEl = document.getElementById('cannonGreenHp');
    this.reinforceTimerEl = document.getElementById('reinforceTimer');
    this.trenchHUDEl = document.getElementById('trenchHUD');
    this.trenchRedTicketsEl = document.getElementById('trenchRedTickets');
    this.trenchGreenTicketsEl = document.getElementById('trenchGreenTickets');
    this.trenchTimerEl = document.getElementById('trenchTimer');
    this.trenchSuddenDeathEl = document.getElementById('trenchSuddenDeath');
    this.btnMGControlEl = document.getElementById('btnMGControl');

    if (this.btnMGControlEl) {
      this.btnMGControlEl.addEventListener('click', () => {
        this.togglePlayerMGControl();
      });
    }

    this.setupInputCallbacks();
    this.setupNetworkCallbacks();
    this.initSnowParticles();
    this.initWindStreaks();
    this.resetGame();

    this.lastTime = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  public get currentMap(): MapDefinition {
    return MAPS[this.currentMapId] || MAPS[0];
  }

  public setMap(mapId: number): void {
    this.currentMapId = mapId;
    if (this.network.isConnected && this.network.isHost) {
      this.network.send({
        type: 'LOBBY_UPDATE',
        roomCode: this.network.roomCode || '',
        mode: this.mode,
        difficulty: this.difficulty,
        mapId: this.currentMapId,
        guestConnected: true
      });
    }
    this.resetGame();
  }

  public setDifficulty(diff: AIDifficulty): void {
    this.difficulty = diff;
    this.botAI.setDifficulty(diff);

    // Update difficulty on bot units
    [...this.playerUnits, ...this.enemyUnits].forEach(u => {
      if (u.isBot) u.difficulty = diff;
    });

    if (this.network.isConnected && this.network.isHost) {
      this.network.send({
        type: 'LOBBY_UPDATE',
        roomCode: this.network.roomCode || '',
        mode: this.mode,
        difficulty: this.difficulty,
        mapId: this.currentMapId,
        guestConnected: true
      });
    }
  }

  public toggleCannonControl(force?: boolean): void {
    if (this.mode !== 'defense_line' || !this.playerCannon || this.playerCannon.destroyed) {
      this.isCannonControlMode = false;
      return;
    }
    this.isCannonControlMode = force !== undefined ? force : !this.isCannonControlMode;
    const btn = document.getElementById('btnCannonControl');
    if (btn) {
      btn.textContent = this.isCannonControlMode ? '🎯 Exit Cannon' : '💣 Aim Cannon';
      btn.className = this.isCannonControlMode ? 'ui-btn success-btn' : 'ui-btn danger-btn';
    }
  }

  public togglePlayerMGControl(specificNest?: MachineGunNest | null): void {
    const assignGunnerToNest = (nest: MachineGunNest): boolean => {
      if (nest.mannedBy && nest.mannedBy.isAlive) return true;
      const gunner =
        (this.input.selectedUnit && this.input.selectedUnit.team === 'player' && this.input.selectedUnit.isAlive
          ? this.input.selectedUnit
          : this.playerUnits.find(u => u.isAlive && u.canAct && !u.isManningGun)) || null;
      if (!gunner) return false;
      const slot = nest.getGunnerSlot();
      gunner.setPosition(slot.x, slot.y);
      gunner.isManningGun = true;
      gunner.facing = 1;
      nest.mannedBy = gunner;
      return true;
    };

    if (specificNest === null) {
      if (this.activeControlledNest) {
        this.activeControlledNest.isPlayerControlled = false;
        this.activeControlledNest = null;
      }
    } else if (specificNest) {
      if (this.activeControlledNest === specificNest) {
        this.activeControlledNest.isPlayerControlled = false;
        this.activeControlledNest = null;
      } else if (assignGunnerToNest(specificNest)) {
        if (this.activeControlledNest) this.activeControlledNest.isPlayerControlled = false;
        this.activeControlledNest = specificNest;
        this.activeControlledNest.isPlayerControlled = true;
      }
    } else {
      const friendlyNests = this.machineGunNests.filter(n => n.team === 'player' && !n.destroyed);
      if (this.activeControlledNest) {
        this.activeControlledNest.isPlayerControlled = false;
        this.activeControlledNest = null;
      } else if (friendlyNests.length > 0 && assignGunnerToNest(friendlyNests[0])) {
        this.activeControlledNest = friendlyNests[0];
        this.activeControlledNest.isPlayerControlled = true;
      }
    }

    if (this.btnMGControlEl) {
      this.btnMGControlEl.textContent = this.activeControlledNest ? '🎯 Вийти з кулемета' : '🔫 Кулемет';
      this.btnMGControlEl.className = this.activeControlledNest ? 'ui-btn success-btn' : 'ui-btn primary-btn';
    }
  }

  public fireMachineGunShot(nest: MachineGunNest, targetPos: { x: number; y: number }): void {
    const muzzle = nest.getMuzzlePosition();
    const sb = new Snowball(
      this.nextSnowballId++,
      muzzle.x,
      muzzle.y,
      targetPos.x,
      targetPos.y,
      nest.id,
      nest.team,
      1.0,
      false
    );
    // Machine gun rounds fly flatter and 2.5x faster
    const dist = Math.hypot(targetPos.x - muzzle.x, targetPos.y - muzzle.y);
    sb.duration = Math.max(0.24, (dist / 700) * 0.42);
    sb.maxH = Math.min(28, dist / 9.0);
    this.snowballs.push(sb);
    this.sound.playWhoosh();
    this.assets.spawnSnowPuff(muzzle.x, muzzle.y, 4, false);
  }

  private spawnTrenchUnit(team: Team, role: AIRole, x: number, y: number): void {
    const uid = this.nextUnitId++;
    const u = new Unit(uid, team, x, y);
    u.isBot = true;
    u.difficulty = this.difficulty;
    u.role = role;

    if (role === 'raider') {
      u.speed = 165;
    } else if (role === 'engineer') {
      u.maxHp = 3;
      u.hp = 3;
    }

    const barks: Partial<Record<AIRole, string>> = {
      engineer: '🔨 Fortification team here!',
      rifleman: '🎯 Parapet manned!',
      raider:   '⚔️ Ready for the trench raid!'
    };
    if (barks[role]) u.say(barks[role]!, 1.5);

    if (team === 'player') {
      this.playerUnits.push(u);
    } else {
      this.enemyUnits.push(u);
    }
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
    if (this.network.isConnected && this.network.isHost) {
      this.network.send({
        type: 'LOBBY_UPDATE',
        roomCode: this.network.roomCode || '',
        mode: this.mode,
        difficulty: this.difficulty,
        mapId: this.currentMapId,
        guestConnected: true
      });
    }
    this.resetGame();
  }

  private setupInputCallbacks(): void {
    // 0. Intercept Canvas Down for Cannon or Machine Gun Selection / Firing
    this.input.onCanvasDown = (pos, button) => {
      if (this.getLocalTeam() !== 'player') return false;

      // Trench Warfare: Machine Gun Control
      if (this.mode === 'trench_warfare') {
        // Check if user clicked on a friendly machine gun nest
        const friendlyNests = this.machineGunNests.filter(n => n.team === 'player' && !n.destroyed);
        for (const nest of friendlyNests) {
          const dNest = Math.hypot(pos.x - nest.x, pos.y - nest.y);
          if (dNest <= nest.radius + 15) {
            this.togglePlayerMGControl(nest);
            return true;
          }
        }

        // If Machine Gun is actively controlled by player
        if (this.activeControlledNest && !this.activeControlledNest.destroyed) {
          if (button === 2) {
            // Right-click exits machine gun control
            this.togglePlayerMGControl(null);
            return true;
          }

          // Left-click triggers rapid snowball burst!
          if (this.activeControlledNest.isReadyToBurst) {
            this.activeControlledNest.triggerBurst(pos.x, pos.y);
            if (this.input.selectedUnit) {
              this.input.selectedUnit.say('🔫 MG BARRAGE!', 1.0);
            }
          } else if (this.activeControlledNest.isOverheated) {
            this.sound.playWhoosh();
            if (this.input.selectedUnit) {
              this.input.selectedUnit.say(`♨️ Overheated! (${this.activeControlledNest.overheatTimer.toFixed(1)}s)`, 0.9);
            }
          }
          return true;
        }
      }

      // Defense Line: Heavy Cannon Control
      if (this.mode === 'defense_line' && this.playerCannon && !this.playerCannon.destroyed) {
        // Check if user clicked on the friendly player cannon itself
        const dCannon = Math.hypot(pos.x - this.playerCannon.x, pos.y - this.playerCannon.y);
        if (dCannon <= this.playerCannon.radius + 15) {
          this.toggleCannonControl();
          return true;
        }

        // If Cannon Control Mode is active:
        if (this.isCannonControlMode) {
          if (button === 2) {
            // Right-click exits cannon control
            this.toggleCannonControl(false);
            return true;
          }

          // Left-click fires mortar shell to (pos.x, pos.y)!
          if (this.playerCannon.isReadyToFire) {
            this.playerCannon.fire(pos.x, pos.y);
            this.fireMortar(this.playerCannon.x, this.playerCannon.y, pos.x, pos.y, 'player');
            if (this.input.selectedUnit) {
              this.input.selectedUnit.say('💣 MORTAR FIRED!', 1.3);
            }
          } else {
            // Cannon on cooldown
            const sec = Math.ceil(this.playerCannon.fireCooldown);
            this.sound.playWhoosh();
            if (this.input.selectedUnit) {
              this.input.selectedUnit.say(`⏳ Cannon reloading (${sec}s)`, 1.0);
            }
          }
          return true;
        }
      }

      return false;
    };

    // 0b. Unit Hit-Testing & Selection / Cycling / Placement Callbacks
    this.input.getUnitAtPos = (pos) => this.getUnitAt(pos);

    this.input.onSelectUnit = (unit) => {
      this.selectControlledUnit(unit);
    };

    this.input.onCycleUnit = () => {
      this.cycleControlledUnit();
    };

    // Placement Phase only: click/drag reposition inside valid team zone
    this.input.onPlaceUnit = (unit, x, y) => {
      if (this.matchPhase !== 'placement') return;
      const clamped = this.clampToPlacementBounds(unit.team, x, y);
      unit.setPosition(clamped.x, clamped.y);
      if (this.network.isConnected && !this.network.isHost) {
        this.network.send({
          type: 'INPUT_PLACE_UNIT',
          unitId: unit.id,
          x: clamped.x,
          y: clamped.y
        });
      }
    };

    // 1. LMB Instant Quick-Throw (flat trajectory toward mouse cursor)
    this.input.onQuickThrow = (unit, targetPos) => {
      if (this.matchPhase !== 'combat') return;
      if (unit.team !== this.getLocalTeam()) return;
      unit.facing = targetPos.x >= unit.x ? 1 : -1;
      if (this.network.isConnected && !this.network.isHost) {
        this.matchThrows++;
        this.guestPendingShoot = true;
        this.sendGuestInputPacket(targetPos.x, targetPos.y, false, true);
        return;
      }
      this.executeThrow(unit, targetPos.x, targetPos.y, 0.55, unit.activePowerup, false);
    };

    // 2. RMB Start Charge (high-arc, high-power throw)
    this.input.onStartCharge = (unit, aimPos) => {
      if (this.matchPhase !== 'combat') return;
      if (unit.team !== this.getLocalTeam()) return;
      unit.startCharge(aimPos);
      if (this.network.isConnected && !this.network.isHost) {
        this.sendGuestInputPacket(aimPos.x, aimPos.y, true, false);
      }
    };

    // 3. RMB Update Charge
    this.input.onUpdateCharge = (unit, aimPos, dt) => {
      if (this.matchPhase !== 'combat') return;
      if (unit.team !== this.getLocalTeam()) return;
      unit.updateCharge(aimPos, dt);
    };

    // 4. RMB Release High-Arc Throw (bypasses low cover + increased impact/splash damage)
    this.input.onReleaseThrow = (unit) => {
      if (this.matchPhase !== 'combat') return;
      if (unit.team !== this.getLocalTeam()) return;
      if (this.network.isConnected && !this.network.isHost) {
        this.matchThrows++;
        unit.releaseCharge();
        this.sendGuestInputPacket(this.input.mousePos.x, this.input.mousePos.y, false, false);
        return;
      }
      const release = unit.releaseCharge();
      if (release) {
        // Manual Cannon Trigger if player unit is operating cannon
        if (
          this.mode === 'defense_line' &&
          this.playerCannon &&
          this.playerCannon.isPlayerOperating(unit) &&
          this.playerCannon.isReadyToFire
        ) {
          this.playerCannon.fire(release.targetPos.x, release.targetPos.y);
          this.fireMortar(
            this.playerCannon.x,
            this.playerCannon.y,
            release.targetPos.x,
            release.targetPos.y,
            'player'
          );
          return;
        }

        this.executeThrow(unit, release.targetPos.x, release.targetPos.y, release.power, release.powerup, true);
      }
    };
  }

  /**
   * Strict Team Binding: Host/Solo always controls Team Red ('player'); Guest always controls Team Green ('enemy')
   */
  public getLocalTeam(): Team {
    return (this.network.isConnected && !this.network.isHost) ? 'enemy' : 'player';
  }

  /**
   * Sends a unified GUEST_INPUT packet from Guest to Host over WebRTC DataChannel
   */
  public sendGuestInputPacket(
    aimX: number = this.input.mousePos.x,
    aimY: number = this.input.mousePos.y,
    isAiming: boolean = this.input.isChargingRMB,
    isShooting: boolean = this.guestPendingShoot
  ): void {
    if (!this.network.isConnected || this.network.isHost) return;
    const selectedId =
      this.input.selectedUnit && this.input.selectedUnit.team === 'enemy' && this.input.selectedUnit.isAlive
        ? this.input.selectedUnit.id
        : null;

    this.network.send({
      type: 'GUEST_INPUT',
      selectedUnitId: selectedId,
      keys: this.input.getKeyState(),
      aim: {
        x: Math.round(aimX),
        y: Math.round(aimY),
        isAiming,
        isShooting
      }
    });
    this.guestPendingShoot = false;
  }

  public getPlacementBounds(team: Team): { minX: number; maxX: number; minY: number; maxY: number } {
    if (team === 'player') {
      return { minX: 28, maxX: 202, minY: 56, maxY: this.height - 56 };
    }
    return { minX: this.width - 202, maxX: this.width - 28, minY: 56, maxY: this.height - 56 };
  }

  public clampToPlacementBounds(team: Team, x: number, y: number): { x: number; y: number } {
    const b = this.getPlacementBounds(team);
    return {
      x: Math.max(b.minX + 14, Math.min(b.maxX - 14, x)),
      y: Math.max(b.minY + 14, Math.min(b.maxY - 14, y))
    };
  }

  public confirmReady(): void {
    if (this.matchPhase !== 'placement') return;

    if (this.network.isConnected && !this.network.isHost) {
      this.guestReady = true;
      this.network.send({ type: 'PLAYER_READY' });
      this.updateHUD();
      return;
    }

    this.hostReady = true;
    // In offline/solo OR when both P2P sides are ready -> lock positions and start combat!
    if (!this.network.isConnected || this.guestReady) {
      this.startCombatPhase();
    } else {
      this.updateHUD();
    }
  }

  public startCombatPhase(): void {
    if (this.matchPhase === 'combat') return;
    this.matchPhase = 'combat';
    this.placementTimer = 0;
    this.input.matchPhase = 'combat';
    this.input.cancelPlacementDrag();
    this.sound.playWhoosh();
    this.updateHUD();
  }

  public selectControlledUnit(target: Unit): void {
    const myTeam = this.getLocalTeam();
    if (!target.isAlive || target.team !== myTeam) return;

    const mySquad = myTeam === 'player' ? this.playerUnits : this.enemyUnits;
    for (const u of mySquad) {
      u.isBot = u !== target;
      if (u.isBot) u.difficulty = this.difficulty;
    }
    this.input.selectedUnit = target;

    if (this.network.isConnected && !this.network.isHost) {
      this.network.send({ type: 'INPUT_SELECT_UNIT', unitId: target.id });
      this.sendGuestInputPacket();
    }
  }

  public cycleControlledUnit(): void {
    const myTeam = this.getLocalTeam();
    const mySquad = (myTeam === 'player' ? this.playerUnits : this.enemyUnits).filter(u => u.isAlive);
    if (mySquad.length === 0) return;

    const currentIdx = this.input.selectedUnit ? mySquad.indexOf(this.input.selectedUnit) : -1;
    const nextUnit = mySquad[(currentIdx + 1) % mySquad.length];
    this.selectControlledUnit(nextUnit);
  }

  private setupNetworkCallbacks(): void {
    this.network.onConnected = (role) => {
      this.updateNetworkBadge(`${role === 'host' ? '👑 Host (Червоні)' : '🟢 Guest (Зелені)'}`);
      if (role === 'guest') {
        // Strict Team Binding: Guest strictly controls Team Green ('enemy')
        this.input.allowedTeam = 'enemy';
        const greenUnit = this.enemyUnits.find(u => u.isAlive && !u.isBot) || this.enemyUnits.find(u => u.isAlive) || null;
        if (greenUnit) {
          this.selectControlledUnit(greenUnit);
        }
      } else {
        // Strict Team Binding: Host strictly controls Team Red ('player')
        this.input.allowedTeam = 'player';
        const redUnit = this.playerUnits.find(u => u.isAlive && !u.isBot) || this.playerUnits.find(u => u.isAlive) || null;
        if (redUnit) {
          this.selectControlledUnit(redUnit);
        }

        // Assign one living Green unit to Guest human control immediately
        const guestGreen = this.enemyUnits.find(u => u.isAlive) || null;
        if (guestGreen) {
          this.guestControlledUnitId = guestGreen.id;
          for (const eu of this.enemyUnits) {
            eu.isBot = eu !== guestGreen;
          }
        }

        this.network.send({
          type: 'LOBBY_UPDATE',
          roomCode: this.network.roomCode || '',
          mode: this.mode,
          difficulty: this.difficulty,
          mapId: this.currentMapId,
          guestConnected: true
        });
        this.broadcastStateSync();
      }
    };

    this.network.onDisconnected = () => {
      this.input.allowedTeam = 'player';
      this.latestGuestInput = null;
      this.guestWasAiming = false;
      this.guestControlledUnitId = null;
      for (const eu of this.enemyUnits) {
        eu.isBot = true;
        eu.difficulty = this.difficulty;
      }
      const redUnit = this.playerUnits.find(u => u.isAlive) || null;
      if (redUnit) this.selectControlledUnit(redUnit);
      this.updateNetworkBadge('Solo');
    };

    this.network.onMessage = (msg: NetworkMessage) => {
      this.handleNetworkMessage(msg);
    };
  }

  private handleNetworkMessage(msg: NetworkMessage): void {
    if (this.network.isHost) {
      // Host receives guest input commands (strictly scoped to Team Green 'enemy')
      const guestTeam = 'enemy';
      switch (msg.type) {
        case 'GUEST_INPUT': {
          this.latestGuestInput = {
            selectedUnitId: msg.selectedUnitId,
            keys: msg.keys,
            aim: msg.aim
          };
          if (msg.selectedUnitId !== null) {
            this.guestControlledUnitId = msg.selectedUnitId;
          }
          if (msg.aim.isShooting) {
            this.guestPendingShoot = true;
          }
          break;
        }
        case 'INPUT_MOVE': {
          if (this.matchPhase !== 'combat') break;
          const u = this.enemyUnits.find(unit => unit.id === msg.unitId && unit.team === guestTeam);
          if (u) u.moveTo(msg.tx, msg.ty);
          break;
        }
        case 'INPUT_PLACE_UNIT': {
          if (this.matchPhase !== 'placement') break;
          const u = this.enemyUnits.find(unit => unit.id === msg.unitId && unit.team === guestTeam);
          if (u) {
            const clamped = this.clampToPlacementBounds('enemy', msg.x, msg.y);
            u.setPosition(clamped.x, clamped.y);
          }
          break;
        }
        case 'INPUT_SELECT_UNIT': {
          const target = this.enemyUnits.find(unit => unit.id === msg.unitId && unit.team === guestTeam && unit.isAlive);
          if (target) {
            this.guestControlledUnitId = target.id;
            for (const u of this.enemyUnits) {
              u.isBot = u !== target;
              if (u.isBot) u.difficulty = this.difficulty;
            }
          }
          break;
        }
        case 'INPUT_QUICK_THROW': {
          if (this.matchPhase !== 'combat') break;
          const u = this.enemyUnits.find(unit => unit.id === msg.unitId && unit.team === guestTeam);
          if (u && u.canAct) {
            this.executeThrow(u, msg.aimX, msg.aimY, 0.55, u.activePowerup, false);
          }
          break;
        }
        case 'INPUT_START_CHARGE': {
          if (this.matchPhase !== 'combat') break;
          const u = this.enemyUnits.find(unit => unit.id === msg.unitId && unit.team === guestTeam);
          if (u) u.startCharge({ x: msg.aimX, y: msg.aimY });
          break;
        }
        case 'INPUT_UPDATE_CHARGE': {
          if (this.matchPhase !== 'combat') break;
          const u = this.enemyUnits.find(unit => unit.id === msg.unitId && unit.team === guestTeam);
          if (u) u.updateCharge({ x: msg.aimX, y: msg.aimY }, 0.016);
          break;
        }
        case 'INPUT_RELEASE_THROW': {
          if (this.matchPhase !== 'combat') break;
          const u = this.enemyUnits.find(unit => unit.id === msg.unitId && unit.team === guestTeam);
          if (u) {
            const release = u.releaseCharge();
            if (release) {
              this.executeThrow(u, release.targetPos.x, release.targetPos.y, release.power, release.powerup, true);
            }
          }
          break;
        }
        case 'PLAYER_READY': {
          this.guestReady = true;
          if (this.hostReady && this.matchPhase === 'placement') {
            this.startCombatPhase();
          }
          break;
        }
        case 'RESTART_MATCH': {
          this.resetGame();
          this.network.send({ type: 'RESTART_MATCH' });
          break;
        }
      }
    } else {
      // Guest receives authoritative state sync from Host
      switch (msg.type) {
        case 'STATE_SYNC': {
          this.applyStateSync(msg.state);
          break;
        }
        case 'START_MATCH': {
          this.mode = msg.mode;
          this.difficulty = msg.difficulty;
          this.currentMapId = msg.mapId;
          this.syncDropdowns();
          this.botAI.setDifficulty(this.difficulty);
          this.resetGame();
          break;
        }
        case 'RESTART_MATCH': {
          this.resetGame();
          break;
        }
        case 'LOBBY_UPDATE': {
          const mapChanged = this.currentMapId !== msg.mapId || this.mode !== msg.mode;
          this.mode = msg.mode;
          this.difficulty = msg.difficulty;
          this.currentMapId = msg.mapId;
          this.syncDropdowns();
          this.botAI.setDifficulty(this.difficulty);
          if (mapChanged) {
            this.resetGame();
          }
          break;
        }
      }
    }
  }

  private applyStateSync(state: GameStateSync): void {
    this.mode = state.mode;
    this.difficulty = state.difficulty;
    this.currentMapId = state.mapId;
    this.isGameOver = state.gameOver;
    this.input.allowedTeam = 'enemy';

    if (state.matchPhase) {
      this.matchPhase = state.matchPhase;
      this.input.matchPhase = state.matchPhase;
    }
    if (state.placementTimer !== undefined) this.placementTimer = state.placementTimer;
    if (state.hostReady !== undefined) this.hostReady = state.hostReady;
    if (state.guestReady !== undefined) this.guestReady = state.guestReady;
    if (state.avalanche) {
      const prevState = this.avalanche.state;
      this.avalanche.applySyncData(state.avalanche);
      if (this.avalanche.state === 'rolling' && Math.random() < 0.35) {
        this.assets.spawnAvalancheChunks(this.avalanche.x, this.avalanche.y, this.avalanche.radius, false);
      } else if (prevState === 'rolling' && this.avalanche.state === 'idle') {
        this.assets.spawnAvalancheChunks(this.avalanche.x, this.height - 10, this.avalanche.radius, true);
      }
    }

    // Synchronize units
    const remoteIds = new Set(state.units.map(u => u.id));
    for (const removedRed of this.playerUnits) {
      if (!remoteIds.has(removedRed.id) && removedRed.isAlive) this.matchKills++;
    }
    for (const removedGreen of this.enemyUnits) {
      if (!remoteIds.has(removedGreen.id) && removedGreen.isAlive) this.matchDeaths++;
    }
    this.playerUnits = this.playerUnits.filter(u => remoteIds.has(u.id));
    this.enemyUnits = this.enemyUnits.filter(u => remoteIds.has(u.id));

    for (const uData of state.units) {
      let u = [...this.playerUnits, ...this.enemyUnits].find(unit => unit.id === uData.id);
      if (!u) {
        u = new Unit(uData.id, uData.team, uData.x, uData.y);
        if (uData.team === 'player') this.playerUnits.push(u);
        else this.enemyUnits.push(u);
      }
      if (uData.hp < u.hp) {
        u.hpBarTimer = 3.2;
        if (uData.team === 'player') this.matchHits++;
      }
      u.x = uData.x;
      u.y = uData.y;
      u.hp = uData.hp;
      u.maxHp = uData.maxHp;
      u.stunTimer = uData.stunTimer;
      u.isBot = uData.isBot;
      u.difficulty = uData.difficulty || this.difficulty;
      u.role = uData.role;
      u.activePowerup = uData.activePowerup || null;
      u.speechText = uData.speechText || null;

      // Preserve smooth local RMB charging arc on Guest's own controlled Green unit
      const preserveLocalAim =
        u === this.input.selectedUnit &&
        u.team === 'enemy' &&
        this.input.isChargingRMB &&
        u.isAlive &&
        u.stunTimer <= 0;

      if (!preserveLocalAim) {
        u.state = uData.state;
        u.facing = uData.facing;
        u.chargePower = uData.chargePower;
      }
    }

    // Strictly guarantee Guest always has a living Team Green ('enemy') unit selected
    const curSel = this.input.selectedUnit;
    if (
      !curSel ||
      !curSel.isAlive ||
      curSel.team !== 'enemy' ||
      !this.enemyUnits.includes(curSel)
    ) {
      const nextGreen =
        this.enemyUnits.find(u => u.isAlive && !u.isBot) ||
        this.enemyUnits.find(u => u.isAlive) ||
        null;
      this.input.selectedUnit = nextGreen;
      if (nextGreen) {
        this.sendGuestInputPacket();
      }
    }

    // Synchronize obstacles
    for (const oData of state.obstacles) {
      const obs = this.obstacles.find(o => 'id' in o && (o as unknown as { id: number }).id === oData.id);
      if (obs) {
        obs.destroyed = oData.destroyed;
        if (obs instanceof Snowbank || obs instanceof StoneWall) {
          obs.hp = oData.hp;
        }
      }
    }

    // Synchronize snowballs
    this.snowballs = state.snowballs.map(sbData => {
      const sb = new Snowball(
        sbData.id,
        sbData.cx,
        sbData.groundY,
        sbData.cx,
        sbData.groundY,
        0,
        sbData.ownerTeam,
        1.0,
        sbData.isMega ?? false,
        sbData.isHighArc ?? false
      );
      sb.cx = sbData.cx;
      sb.cy = sbData.cy;
      sb.cz = sbData.cz;
      sb.groundY = sbData.groundY;
      sb.dead = sbData.dead;
      return sb;
    });

    // Synchronize power-ups
    this.powerups = state.powerups.map(puData => {
      let pu = this.powerups.find(p => p.id === puData.id);
      if (!pu) {
        pu = new PowerUp(puData.id, puData.type, puData.x, puData.y);
      }
      pu.collected = puData.collected;
      return pu;
    });

    // Check game over banner on guest
    if (state.gameOver) {
      const isVictory = state.winner === 'enemy'; // Guest is 'enemy' (Green) team
      this.showStatusBanner(
        isVictory,
        isVictory ? 'VICTORY!' : 'DEFEAT!',
        isVictory ? 'You knocked out the Host squad!' : 'Your squad was knocked out!'
      );
    }

    this.updateHUD();
  }

  public resetGame(): void {
    this.isGameOver = false;
    this.snowballs = [];
    this.powerups = [];
    this.fallenUnits = [];
    this.assets.footsteps = [];
    this.assets.snowSplashes = [];
    this.assets.flyingDebris = [];
    this.powerupSpawnTimer = 8;
    this.botAI.reset();
    this.avalanche.reset();

    // Start in 10-second Pre-Battle Placement Phase
    this.matchPhase = 'placement';
    this.placementTimer = 10.0;
    this.hostReady = false;
    this.guestReady = false;
    this.matchElapsedSec = 0;
    this.matchKills = 0;
    this.matchDeaths = 0;
    this.matchHits = 0;
    this.matchThrows = 0;
    this.matchEndNotified = false;
    this.latestGuestInput = null;
    this.guestPendingShoot = false;
    this.guestWasAiming = false;
    this.guestShotCooldown = 0;
    this.input.matchPhase = 'placement';
    this.input.cancelPlacementDrag();

    if (this.statusBannerEl) this.statusBannerEl.classList.add('hidden');

    // 1. Build map obstacles from active MapDefinition
    if (this.mode === 'trench_warfare') {
      this.currentMapId = 5;
    } else if (this.mode === 'defense_line') {
      this.currentMapId = 4;
    }
    const mapDef = this.currentMap;
    this.obstacles = mapDef.obstacles.map(o => {
      if (o.type === 'snowbank') {
        return new Snowbank(o.id, o.x, o.y, o.w || 95, o.h || 55, o.maxHp || 3);
      } else if (o.type === 'wall') {
        return new StoneWall(o.id, o.x, o.y, o.w || 30, o.h || 110, o.maxHp || 5);
      } else if (o.type === 'rock') {
        return new Boulder(o.id, o.x, o.y, o.w || 60, o.h || 90);
      } else {
        return new PineTree(o.id, o.x, o.y, o.r || 28);
      }
    });

    // 2. Setup Squads based on GameMode
    if (this.mode === 'trench_warfare') {
      // === TRENCH WARFARE: 10 vs 10 ATTRITION + BARRIERS + MACHINE GUNS ===
      this.playerCannon = null;
      this.enemyCannon = null;
      this.mortarSnowballs = [];
      this.trenchDirector.reset();
      this.fallenUnits = [];
      this.nextUnitId = 30;
      this.activeControlledNest = null;

      // 10 vs 10 Squads: 3 Engineers, 5 Riflemen, 2 Raiders
      this.playerUnits = [
        // 3 Engineers (trench constructors)
        new Unit(1, 'player', 125, 160),
        new Unit(2, 'player', 125, 300),
        new Unit(3, 'player', 125, 440),
        // 5 Riflemen (parapet edge shooters)
        new Unit(4, 'player', 165, 120),
        new Unit(5, 'player', 165, 210),
        new Unit(6, 'player', 165, 300),
        new Unit(7, 'player', 165, 390),
        new Unit(8, 'player', 165, 480),
        // 2 Raiders (flank / raid rushers)
        new Unit(9, 'player', 135, 230),
        new Unit(10, 'player', 135, 370)
      ];

      this.playerUnits.forEach((u, i) => {
        u.isBot = (i !== 5); // Unit 6 (index 5) is human player!
        u.difficulty = this.difficulty;
        if (i < 3) {
          u.role = 'engineer';
          u.maxHp = 3;
          u.hp = 3;
        } else if (i < 8) {
          u.role = 'rifleman';
        } else {
          u.role = 'raider';
          u.speed = 165;
        }
      });

      this.enemyUnits = [
        // 3 Engineers
        new Unit(11, 'enemy', 675, 160),
        new Unit(12, 'enemy', 675, 300),
        new Unit(13, 'enemy', 675, 440),
        // 5 Riflemen
        new Unit(14, 'enemy', 635, 120),
        new Unit(15, 'enemy', 635, 210),
        new Unit(16, 'enemy', 635, 300),
        new Unit(17, 'enemy', 635, 390),
        new Unit(18, 'enemy', 635, 480),
        // 2 Raiders
        new Unit(19, 'enemy', 665, 230),
        new Unit(20, 'enemy', 665, 370)
      ];

      this.enemyUnits.forEach((u, i) => {
        u.isBot = true;
        u.difficulty = this.difficulty;
        if (i < 3) {
          u.role = 'engineer';
          u.maxHp = 3;
          u.hp = 3;
        } else if (i < 8) {
          u.role = 'rifleman';
        } else {
          u.role = 'raider';
          u.speed = 165;
        }
      });

      // Segmented Snow Barriers along parapets (with gaps for mounted machine guns)
      // Allies at x = 184 (MG at y = 175 and y = 425)
      this.snowBarriers = [
        new SnowBarrier(1, 'player', 184, 80, 22, 75, 8),    // y: 80 to 155
        new SnowBarrier(2, 'player', 184, 195, 22, 130, 8),  // y: 195 to 325
        new SnowBarrier(3, 'player', 184, 330, 22, 75, 8),   // y: 330 to 405
        new SnowBarrier(4, 'player', 184, 445, 22, 75, 8),   // y: 445 to 520

        // Enemies at x = 594 (MG at y = 175 and y = 425)
        new SnowBarrier(5, 'enemy', 594, 80, 22, 75, 8),     // y: 80 to 155
        new SnowBarrier(6, 'enemy', 594, 195, 22, 130, 8),   // y: 195 to 325
        new SnowBarrier(7, 'enemy', 594, 330, 22, 75, 8),    // y: 330 to 405
        new SnowBarrier(8, 'enemy', 594, 445, 22, 75, 8)     // y: 445 to 520
      ];

      // Barbwire in No Man's Land
      this.barbwires = [
        new Barbwire(1, 310, 100, 24, 110),
        new Barbwire(2, 310, 390, 24, 110),
        new Barbwire(3, 466, 100, 24, 110),
        new Barbwire(4, 466, 390, 24, 110)
      ];

      // Machine Gun Nests mounted directly on parapet rims (clean line of fire facing No Man's Land)
      this.machineGunNests = [
        new MachineGunNest(1, 'player', 195, 175),
        new MachineGunNest(2, 'player', 195, 425),
        new MachineGunNest(3, 'enemy',  605, 175),
        new MachineGunNest(4, 'enemy',  605, 425)
      ];

      if (this.hordeHUDEl) this.hordeHUDEl.classList.add('hidden');
      if (this.defenseHUDEl) this.defenseHUDEl.classList.add('hidden');
      if (this.trenchHUDEl) this.trenchHUDEl.classList.remove('hidden');
    } else if (this.mode === 'defense_line') {
      this.snowBarriers = [];
      this.barbwires = [];
      this.machineGunNests = [];
      if (this.trenchHUDEl) this.trenchHUDEl.classList.add('hidden');

      // === DEFENSE LINE: 10 vs 10 SQUADS + SNOW CANNONS ===
      this.playerCannon = new SnowCannon(1, 'player', 65, 300);
      this.enemyCannon  = new SnowCannon(2, 'enemy', 735, 300);
      this.defenseDirector.reset();
      this.mortarSnowballs = [];
      this.nextMortarId = 1;
      this.nextUnitId = 25;

      // Allied Squad (10 units)
      this.playerUnits = [
        // 4 Frontline Vanguards
        new Unit(1, 'player', 290, 160),
        new Unit(2, 'player', 310, 240),
        new Unit(3, 'player', 310, 360),
        new Unit(4, 'player', 290, 440),
        // 4 Defenders (Guardians: 4 HP)
        new Unit(5, 'player', 200, 140),
        new Unit(6, 'player', 200, 240),
        new Unit(7, 'player', 200, 360),
        new Unit(8, 'player', 200, 460),
        // 2 Snipers (Base wall defence)
        new Unit(9, 'player', 90, 210),
        new Unit(10, 'player', 90, 390)
      ];

      // Assign roles & bots for player side
      this.playerUnits.forEach((u, i) => {
        u.isBot = (i !== 1); // Unit 2 is human player
        u.difficulty = this.difficulty;
        if (i < 4) {
          u.role = 'vanguard';
        } else if (i < 8) {
          u.role = 'guardian';
          u.maxHp = 4;
          u.hp = 4;
        } else {
          u.role = 'sniper';
        }
      });

      // Enemy Squad (10 units)
      this.enemyUnits = [
        // 4 Frontline Vanguards
        new Unit(11, 'enemy', 510, 160),
        new Unit(12, 'enemy', 490, 240),
        new Unit(13, 'enemy', 490, 360),
        new Unit(14, 'enemy', 510, 440),
        // 4 Defenders (Guardians: 4 HP)
        new Unit(15, 'enemy', 600, 140),
        new Unit(16, 'enemy', 600, 240),
        new Unit(17, 'enemy', 600, 360),
        new Unit(18, 'enemy', 600, 460),
        // 2 Snipers (Base wall defence)
        new Unit(19, 'enemy', 710, 210),
        new Unit(20, 'enemy', 710, 390)
      ];

      this.enemyUnits.forEach((u, i) => {
        u.isBot = true;
        u.difficulty = this.difficulty;
        if (i < 4) {
          u.role = 'vanguard';
        } else if (i < 8) {
          u.role = 'guardian';
          u.maxHp = 4;
          u.hp = 4;
        } else {
          u.role = 'sniper';
        }
      });

      if (this.hordeHUDEl) this.hordeHUDEl.classList.add('hidden');
      if (this.defenseHUDEl) this.defenseHUDEl.classList.remove('hidden');
    } else if (this.mode === 'horde') {
      this.snowBarriers = [];
      this.barbwires = [];
      this.machineGunNests = [];
      this.playerCannon = null;
      this.enemyCannon = null;
      this.mortarSnowballs = [];
      if (this.defenseHUDEl) this.defenseHUDEl.classList.add('hidden');
      if (this.trenchHUDEl) this.trenchHUDEl.classList.add('hidden');
      // Horde: player squad only; enemies spawn dynamically via HordeDirector
      this.hordeDirector.reset();
      this.nextUnitId = 10;
      this.playerUnits = [
        new Unit(1, 'player', 90, 190),
        new Unit(2, 'player', 90, 300),
        new Unit(3, 'player', 90, 410)
      ];
      this.playerUnits[0].isBot = true;
      this.playerUnits[0].difficulty = this.difficulty;
      this.playerUnits[1].isBot = false;
      this.playerUnits[2].isBot = true;
      this.playerUnits[2].difficulty = this.difficulty;
      this.enemyUnits = [];

      // Show horde HUD
      if (this.hordeHUDEl) this.hordeHUDEl.classList.remove('hidden');
    } else if (this.mode === 'duel') {
      this.snowBarriers = [];
      this.barbwires = [];
      this.machineGunNests = [];
      // 1 vs 1 Duel
      this.playerUnits = [new Unit(1, 'player', 120, 300)];
      this.enemyUnits  = [new Unit(2, 'enemy', 680, 300)];

      this.playerUnits[0].isBot = false;
      this.enemyUnits[0].isBot = !(this.network.isConnected);
      this.enemyUnits[0].difficulty = this.difficulty;
      if (this.hordeHUDEl) this.hordeHUDEl.classList.add('hidden');
      if (this.defenseHUDEl) this.defenseHUDEl.classList.add('hidden');
      if (this.trenchHUDEl) this.trenchHUDEl.classList.add('hidden');
    } else {
      // === CLASSIC SNOWCRAFT + TRENCH ON EACH SIDE + 5-SECOND REINFORCEMENTS ===
      this.playerCannon = null;
      this.enemyCannon = null;
      this.mortarSnowballs = [];
      this.barbwires = [];
      this.machineGunNests = [];
      this.fallenUnits = [];
      this.spawnTimer = 5.0;

      // Parapets / Snow Barriers along the trenches on both sides:
      // Red Trench at x: 95-195, front snow parapet at x = 184
      // Green Trench at x: 605-705, front snow parapet at x = 596
      this.snowBarriers = [
        // Left Red trench parapet segments
        new SnowBarrier(1, 'player', 184, 80, 20, 85, 6),
        new SnowBarrier(2, 'player', 184, 195, 20, 110, 6),
        new SnowBarrier(3, 'player', 184, 335, 20, 85, 6),
        new SnowBarrier(4, 'player', 184, 450, 20, 80, 6),

        // Right Green trench parapet segments
        new SnowBarrier(5, 'enemy', 596, 80, 20, 85, 6),
        new SnowBarrier(6, 'enemy', 596, 195, 20, 110, 6),
        new SnowBarrier(7, 'enemy', 596, 335, 20, 85, 6),
        new SnowBarrier(8, 'enemy', 596, 450, 20, 80, 6)
      ];

      // Starting classic 3v3 Snowcraft boys inside the trenches:
      this.playerUnits = [
        new Unit(1, 'player', 135, 180),
        new Unit(2, 'player', 135, 300),
        new Unit(3, 'player', 135, 420)
      ];
      this.enemyUnits = [
        new Unit(4, 'enemy', 665, 180),
        new Unit(5, 'enemy', 665, 300),
        new Unit(6, 'enemy', 665, 420)
      ];

      // Player controls unit 2; units 1 & 3 are friendly tactical bots
      this.playerUnits[0].isBot = true;
      this.playerUnits[0].difficulty = this.difficulty;
      this.playerUnits[1].isBot = false;
      this.playerUnits[2].isBot = true;
      this.playerUnits[2].difficulty = this.difficulty;

      // Enemy side: unit 5 is human guest (if connected) or bot; units 4 & 6 are enemy tactical bots
      this.enemyUnits[0].isBot = true;
      this.enemyUnits[0].difficulty = this.difficulty;
      this.enemyUnits[1].isBot = !(this.network.isConnected);
      this.enemyUnits[1].difficulty = this.difficulty;
      this.enemyUnits[2].isBot = true;
      this.enemyUnits[2].difficulty = this.difficulty;

      if (this.hordeHUDEl) this.hordeHUDEl.classList.add('hidden');
      if (this.defenseHUDEl) this.defenseHUDEl.classList.add('hidden');
      if (this.trenchHUDEl) this.trenchHUDEl.classList.add('hidden');
    }

    // Default Selection
    if (this.network.isConnected && !this.network.isHost) {
      this.input.allowedTeam = 'enemy';
      const humanGreen = this.enemyUnits.find(u => !u.isBot) || this.enemyUnits[0];
      this.input.selectedUnit = humanGreen;
    } else {
      this.input.allowedTeam = 'player';
      const humanRed = this.playerUnits.find(u => !u.isBot) || this.playerUnits[0];
      this.input.selectedUnit = humanRed;

      // If Host is in a P2P match, ensure Guest owns a living Green unit
      if (this.network.isConnected && this.network.isHost) {
        const guestGreen = this.enemyUnits.find(u => u.isAlive && !u.isBot) || this.enemyUnits.find(u => u.isAlive) || null;
        if (guestGreen) {
          this.guestControlledUnitId = guestGreen.id;
          for (const eu of this.enemyUnits) {
            eu.isBot = eu !== guestGreen;
          }
        }
      }
    }

    this.updateHUD();
    this.syncDropdowns();
  }

  private initSnowParticles(): void {
    this.snowParticles = [];
    for (let i = 0; i < 55; i++) {
      this.snowParticles.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        r: 1.2 + Math.random() * 2.4,
        speed: 30 + Math.random() * 50,
        drift: (Math.random() - 0.5) * 20
      });
    }
  }

  private initWindStreaks(): void {
    this.windStreaks = [];
    for (let i = 0; i < 18; i++) {
      this.windStreaks.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        length: 40 + Math.random() * 70,
        speed: 280 + Math.random() * 220,
        alpha: 0.15 + Math.random() * 0.25
      });
    }
  }

  public executeThrow(
    shooter: Unit,
    targetX: number,
    targetY: number,
    power: number,
    powerup: PowerUpType | null = null,
    isHighArc: boolean = false
  ): void {
    if (powerup === 'mega_snowball') {
      this.fireSnowball(shooter, targetX, targetY, power, true, isHighArc);
      this.sound.playMegaWhoosh();
    } else if (powerup === 'tri_shot') {
      this.fireSnowball(shooter, targetX, targetY, power, false, isHighArc);
      this.fireSnowball(shooter, targetX, targetY - 38, power * 0.95, false, isHighArc);
      this.fireSnowball(shooter, targetX, targetY + 38, power * 0.95, false, isHighArc);
      this.sound.playWhoosh();
    } else {
      this.fireSnowball(shooter, targetX, targetY, power, false, isHighArc);
      if (isHighArc) this.sound.playMegaWhoosh();
      else this.sound.playWhoosh();
    }
  }

  public fireSnowball(
    shooter: Unit,
    targetX: number,
    targetY: number,
    power: number,
    isMega: boolean = false,
    isHighArc: boolean = false
  ): void {
    const sb = new Snowball(
      this.nextSnowballId++,
      shooter.x,
      shooter.y,
      targetX,
      targetY,
      shooter.id,
      shooter.team,
      power,
      isMega,
      isHighArc
    );
    this.snowballs.push(sb);
    if (shooter.team === this.getLocalTeam()) {
      this.matchThrows++;
    }
  }

  /**
   * Spawns a new horde enemy bot with the given archetype role.
   */
  private spawnHordeBot(role: AIRole): void {
    const { x, y } = this.hordeDirector.getSpawnEdgePosition(this.width, this.height);
    const uid = this.nextUnitId++;
    const bot = new Unit(uid, 'enemy', x, y);
    bot.isBot = true;
    bot.difficulty = this.difficulty;
    bot.role = role;

    // Apply archetype stat modifiers
    if (role === 'guardian') {
      bot.maxHp = 4;
      bot.hp = 4;
    } else if (role === 'rusher') {
      bot.speed = 168; // 20% faster
    }

    // Speech bark on spawn
    const barks: Partial<Record<AIRole, string>> = {
      rusher:    '⚡ CHARGE!',
      guardian:  '🛡️ HOLD!',
      sniper:    '🎯 TARGET!',
      distractor:'⚡ PUSH!',
      flanker:   '🗡️ FLANK!',
      artillery: '💥 FIRE!'
    };
    bot.say(barks[role] || '❄️', 1.4);

    this.enemyUnits.push(bot);
    this.assets.spawnSnowPuff(x, y, 10, false);
  }

  /**
   * Fires a heavy artillery mortar shell from a cannon
   */
  public fireMortar(fromX: number, fromY: number, toX: number, toY: number, ownerTeam: Team): void {
    const mortar = new MortarSnowball(
      this.nextMortarId++,
      fromX,
      fromY,
      toX,
      toY,
      ownerTeam
    );
    this.mortarSnowballs.push(mortar);
    this.sound.playCannonFire();
  }

  /**
   * Spawns a scheduled reinforcement unit on the team's base edge (10s wave tick)
   */
  private spawnDefenseReinforcement(team: Team, role: AIRole, x: number, y: number): void {
    const uid = this.nextUnitId++;
    const bot = new Unit(uid, team, x, y);
    bot.isBot = true;
    bot.difficulty = this.difficulty;
    bot.role = role;

    if (role === 'guardian') {
      bot.maxHp = 4;
      bot.hp = 4;
    } else if (role === 'rusher') {
      bot.speed = 168;
    }

    // Direct newly arrived reinforcements forward toward the active frontline clash
    const targetX = team === 'player'
      ? Math.min(420, this.defenseDirector.playerFrontlineX + 30)
      : Math.max(380, this.defenseDirector.enemyFrontlineX - 30);
    const targetY = 140 + Math.random() * 320;
    bot.moveTo(targetX, targetY);

    const barks: Partial<Record<AIRole, string>> = {
      vanguard: '⚔️ Reinforcements here!',
      rusher:   '⚡ Charging forward!',
      sniper:   '🎯 Covering the line!',
      guardian: '🛡️ Reinforcing trenches!'
    };
    bot.say(barks[role] || '❄️ Forward!', 1.4);

    if (team === 'player') {
      this.playerUnits.push(bot);
    } else {
      this.enemyUnits.push(bot);
    }
    this.assets.spawnSnowPuff(x, y, 14, false);
  }

  private getUnitAt(pos: { x: number; y: number }): Unit | null {
    const isGuest = this.network.isConnected && !this.network.isHost;
    const selectableSquad = isGuest ? this.enemyUnits : this.playerUnits;

    for (const u of selectableSquad) {
      if (u.isAlive) {
        const dx = pos.x - u.x;
        const dy = pos.y - u.y;
        if (dx * dx + dy * dy < (u.radius + 14) * (u.radius + 14)) return u;
      }
    }
    return null;
  }

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    this.update(dt);
    this.render();
  }

  private update(dt: number): void {
    // 1. Update Input Handler (RMB charge hold & cooldowns)
    this.input.update(dt);

    // 2. Update Visual Effects & Particles
    this.assets.updateParticles(dt);

    for (const p of this.snowParticles) {
      p.y += p.speed * dt;
      p.x += (p.drift + this.currentMap.windSpeed * 0.6) * dt;
      if (p.y > this.height + 10) {
        p.y = -5;
        p.x = Math.random() * this.width;
      }
      if (p.x > this.width + 10) p.x = -10;
      if (p.x < -10) p.x = this.width + 10;
    }

    if (this.currentMap.windSpeed !== 0) {
      for (const w of this.windStreaks) {
        w.x += w.speed * dt;
        if (w.x > this.width + 80) {
          w.x = -100;
          w.y = Math.random() * this.height;
        }
      }
    }

    if (this.isGameOver) return;

    // Only Host (or Solo) simulates authoritative physics, collisions, and Bot AI!
    const isAuthoritative = !this.network.isConnected || this.network.isHost;

    // 2b. Pre-Battle Placement Phase (10 seconds): allow repositioning inside zone, pause combat
    if (this.matchPhase === 'placement') {
      if (isAuthoritative) {
        this.placementTimer -= dt;
        if (this.placementTimer <= 0) {
          this.startCombatPhase();
        }
        this.updateHUD();
        if (this.network.isConnected && this.network.isHost) {
          this.syncTimer += dt;
          if (this.syncTimer >= 0.033) {
            this.syncTimer = 0;
            this.broadcastStateSync();
          }
        }
      } else {
        this.updateHUD();
      }
      return;
    }

    // 2c. Direct WASD / Arrow Keyboard Movement & P2P Guest Input Routing
    this.matchElapsedSec += dt;
    if (this.guestShotCooldown > 0) {
      this.guestShotCooldown = Math.max(0, this.guestShotCooldown - dt);
    }

    if (this.network.isConnected && !this.network.isHost) {
      // Guest client: continuously stream unified GUEST_INPUT (WASD + mouse aim + LMB/RMB) to Host at ~30Hz
      const controlled = this.input.selectedUnit;
      if (controlled && controlled.isAlive && controlled.team === 'enemy' && controlled.canAct) {
        if (this.input.isChargingRMB) {
          controlled.facing = this.input.mousePos.x >= controlled.x ? 1 : -1;
        }
      }
      this.guestInputSendTimer += dt;
      if (this.guestInputSendTimer >= 0.033) {
        this.guestInputSendTimer = 0;
        this.sendGuestInputPacket();
      }
    } else {
      // Host / Solo: directly drive Team Red ('player') controlled unit via WASD / Arrow Keys
      const controlled = this.input.selectedUnit;
      if (controlled && controlled.isAlive && controlled.team === 'player' && controlled.canAct) {
        const moveVec = this.input.getMoveVector();
        if (moveVec.x !== 0 || moveVec.y !== 0) {
          const moveScale = controlled.state === UnitState.Charging ? 0.68 : 1.0;
          const stepDist = Math.max(16, controlled.speed * moveScale * 0.14);
          const tx = Math.max(20, Math.min(this.width - 20, controlled.x + moveVec.x * stepDist));
          const ty = Math.max(20, Math.min(this.height - 20, controlled.y + moveVec.y * stepDist));

          if (controlled.state !== UnitState.Charging) {
            controlled.moveTo(tx, ty);
          } else {
            // Smooth sidestep while charging RMB throw
            controlled.x = Math.max(20, Math.min(this.width - 20, controlled.x + moveVec.x * controlled.speed * moveScale * dt));
            controlled.y = Math.max(20, Math.min(this.height - 20, controlled.y + moveVec.y * controlled.speed * moveScale * dt));
            controlled.targetX = controlled.x;
            controlled.targetY = controlled.y;
            controlled.walkAnim += dt;
          }
        } else if (controlled.state === UnitState.Moving && !controlled.isBot) {
          // Stop cleanly when WASD / Arrow keys are released
          controlled.targetX = controlled.x;
          controlled.targetY = controlled.y;
          if (!controlled.onIce) {
            controlled.vx = 0;
            controlled.vy = 0;
            controlled.state = UnitState.Idle;
          }
        }
      }
    }

    if (isAuthoritative) {
      // 2d. Authoritative Host Processing of Remote Guest P2P Input (strictly Team Green 'enemy')
      if (this.network.isConnected && this.network.isHost && this.latestGuestInput) {
        const gInput = this.latestGuestInput;
        let guestUnit: Unit | null = null;
        if (gInput.selectedUnitId !== null) {
          guestUnit = this.enemyUnits.find(u => u.id === gInput.selectedUnitId && u.isAlive) || null;
        }
        if (!guestUnit && this.guestControlledUnitId !== null) {
          guestUnit = this.enemyUnits.find(u => u.id === this.guestControlledUnitId && u.isAlive) || null;
        }
        if (!guestUnit) {
          guestUnit = this.enemyUnits.find(u => u.isAlive) || null;
        }

        if (guestUnit) {
          this.guestControlledUnitId = guestUnit.id;
          for (const eu of this.enemyUnits) {
            eu.isBot = eu !== guestUnit;
            if (eu.isBot) eu.difficulty = this.difficulty;
          }

          if (guestUnit.isAlive && guestUnit.canAct) {
            // Movement from Guest WASD / Arrow keys
            let gdx = 0;
            let gdy = 0;
            if (gInput.keys.left) gdx -= 1;
            if (gInput.keys.right) gdx += 1;
            if (gInput.keys.up) gdy -= 1;
            if (gInput.keys.down) gdy += 1;
            if (gdx !== 0 && gdy !== 0) {
              const inv = 1 / Math.SQRT2;
              gdx *= inv;
              gdy *= inv;
            }

            if (gdx !== 0 || gdy !== 0) {
              const moveScale = guestUnit.state === UnitState.Charging ? 0.68 : 1.0;
              const stepDist = Math.max(16, guestUnit.speed * moveScale * 0.14);
              const tx = Math.max(20, Math.min(this.width - 20, guestUnit.x + gdx * stepDist));
              const ty = Math.max(20, Math.min(this.height - 20, guestUnit.y + gdy * stepDist));

              if (guestUnit.state !== UnitState.Charging) {
                guestUnit.moveTo(tx, ty);
              } else {
                guestUnit.x = Math.max(20, Math.min(this.width - 20, guestUnit.x + gdx * guestUnit.speed * moveScale * dt));
                guestUnit.y = Math.max(20, Math.min(this.height - 20, guestUnit.y + gdy * guestUnit.speed * moveScale * dt));
                guestUnit.targetX = guestUnit.x;
                guestUnit.targetY = guestUnit.y;
                guestUnit.walkAnim += dt;
              }
            } else if (guestUnit.state === UnitState.Moving && !guestUnit.isBot) {
              guestUnit.targetX = guestUnit.x;
              guestUnit.targetY = guestUnit.y;
              if (!guestUnit.onIce) {
                guestUnit.vx = 0;
                guestUnit.vy = 0;
                guestUnit.state = UnitState.Idle;
              }
            }

            // LMB Instant Quick-Throw from Guest
            if (this.guestPendingShoot) {
              this.guestPendingShoot = false;
              if (this.guestShotCooldown <= 0) {
                this.guestShotCooldown = 0.30;
                guestUnit.facing = gInput.aim.x >= guestUnit.x ? 1 : -1;
                this.executeThrow(guestUnit, gInput.aim.x, gInput.aim.y, 0.55, guestUnit.activePowerup, false);
              }
            }

            // RMB Hold-to-Charge & Release High-Arc Throw from Guest
            if (gInput.aim.isAiming) {
              if (!this.guestWasAiming || guestUnit.state !== UnitState.Charging) {
                guestUnit.startCharge({ x: gInput.aim.x, y: gInput.aim.y });
              } else {
                guestUnit.updateCharge({ x: gInput.aim.x, y: gInput.aim.y }, dt);
              }
              this.guestWasAiming = true;
            } else if (this.guestWasAiming) {
              this.guestWasAiming = false;
              const release = guestUnit.releaseCharge();
              if (release) {
                this.executeThrow(guestUnit, gInput.aim.x, gInput.aim.y, release.power, release.powerup, true);
              }
            }
          } else {
            this.guestWasAiming = false;
            this.guestPendingShoot = false;
          }
        } else {
          this.guestWasAiming = false;
          this.guestPendingShoot = false;
        }
      }

      const iceBounds = this.currentMap.hasIce ? this.currentMap.iceBounds : undefined;

      // 3. Update Units
      const updateUnitWithFootsteps = (u: Unit, isPlayerSide: boolean): void => {
        const prevX = u.x;
        const prevY = u.y;
        u.inTrenchBed = isPlayerSide ? (u.x >= 90 && u.x <= 195) : (u.x >= 605 && u.x <= 710);
        if (this.mode === 'trench_warfare') {
          u.isManningGun = isPlayerSide
            ? this.machineGunNests.some(n => n.mannedBy === u || (n.isPlayerControlled && u === this.input.selectedUnit && Math.hypot(u.x - n.x, u.y - n.y) < 38))
            : this.machineGunNests.some(n => n.mannedBy === u);
          const inWire = this.barbwires.some(w => w.containsUnit(u.x, u.y, u.radius));
          let spd = u.role === 'raider' ? 165 : 140;
          if (u.bootsCount === 1) spd *= 0.75;
          else if (u.bootsCount === 0) spd *= 0.58;
          u.speed = inWire ? Math.min(spd, 70) : spd;
        }
        u.update(dt, this.obstacles, this.width, this.height, iceBounds);
        for (const b of this.snowBarriers) {
          const res = b.resolveUnitCollision(u.x, u.y, u.radius);
          u.x = res.x;
          u.y = res.y;
        }
        // Leave subtle footsteps in the snow outside wooden trenches and ice
        if (u.isAlive && !u.inTrenchBed && !u.onIce) {
          const moved = Math.hypot(u.x - prevX, u.y - prevY);
          if (moved > 0.2) {
            u.stepDistAccum += moved;
            if (u.stepDistAccum >= 18) {
              u.stepDistAccum = 0;
              const angle = Math.atan2(u.y - prevY, u.x - prevX);
              this.assets.addFootstep(u.x, u.y + 13, angle);
            }
          }
        }
      };

      for (const u of this.playerUnits) updateUnitWithFootsteps(u, true);
      for (const u of this.enemyUnits) updateUnitWithFootsteps(u, false);

      // 4. Power-Up Spawning & Collection
      this.powerupSpawnTimer -= dt;
      const uncollectedPUs = this.powerups.filter(p => !p.collected);
      if (this.powerupSpawnTimer <= 0 && uncollectedPUs.length < 2) {
        this.powerupSpawnTimer = 13 + Math.random() * 8;
        const types: PowerUpType[] = ['mega_snowball', 'tri_shot', 'snow_shield'];
        const pType = types[Math.floor(Math.random() * types.length)];
        const puX = 220 + Math.random() * 360;
        const puY = 150 + Math.random() * 300;
        this.powerups.push(new PowerUp(this.nextPowerUpId++, pType, puX, puY));
      }

      for (const pu of this.powerups) {
        pu.update(dt);
        if (!pu.collected) {
          const allLiving = [...this.playerUnits, ...this.enemyUnits].filter(u => u.isAlive);
          for (const u of allLiving) {
            if (pu.checkUnitPickup(u)) {
              this.sound.playPowerUp();
              this.assets.spawnSnowPuff(pu.x, pu.y, 18, true);
              break;
            }
          }
        }
      }
      // Clean up collected power-ups after delay
      this.powerups = this.powerups.filter(p => !p.collected);

      // 5. Update Tactical Bot AI with Power-ups and Wind Compensation!
      // A) Enemy Bots (attacking player squad)
      const enemyBots = this.enemyUnits.filter(u => u.isBot);
      this.botAI.update(
        dt,
        enemyBots,
        this.playerUnits,
        this.obstacles,
        this.snowballs,
        this.width,
        this.height,
        (shooter, tx, ty, power) => {
          this.executeThrow(shooter, tx, ty, power, shooter.activePowerup);
        },
        this.powerups,
        this.currentMap.windSpeed,
        this.snowBarriers,
        this.machineGunNests
      );

      // B) Friendly Bots (in Team mode, attacking enemy squad)
      const friendlyBots = this.playerUnits.filter(u => u.isBot);
      if (friendlyBots.length > 0) {
        this.botAI.update(
          dt,
          friendlyBots,
          this.enemyUnits,
          this.obstacles,
          this.snowballs,
          this.width,
          this.height,
          (shooter, tx, ty, power) => {
            this.executeThrow(shooter, tx, ty, power, shooter.activePowerup);
          },
          this.powerups,
          this.currentMap.windSpeed,
          this.snowBarriers,
          this.machineGunNests
        );
      }

      // 6. Update Snowballs and Collisions
      const applyHighArcSplash = (sb: Snowball, directUnit?: Unit): void => {
        if (sb.splashRadius <= 0) return;
        const enemies = sb.ownerTeam === 'player' ? this.enemyUnits : this.playerUnits;
        for (const eu of enemies) {
          if (!eu.isAlive || eu === directUnit) continue;
          const d = Math.hypot(eu.x - sb.cx, eu.y - sb.groundY);
          if (d <= sb.splashRadius + eu.radius) {
            const splashRes = eu.takeHit(1);
            const dx = eu.x - sb.cx;
            const dy = eu.y - sb.groundY;
            const dist = Math.hypot(dx, dy) || 1;
            const impVx = (dx / dist) * 120;
            const impVy = (dy / dist) * 120;
            if (splashRes.lostHat) this.assets.spawnFlyingHat(eu.x, eu.y, eu.team, impVx, impVy, eu.role as any);
            if (splashRes.lostBootSide) this.assets.spawnFlyingBoot(eu.x, eu.y, eu.team, splashRes.lostBootSide, impVx, impVy);
            if (splashRes.knockedOut) {
              this.handleUnitKnockout(eu, impVx, impVy);
            }
          }
        }
      };

      for (const sb of this.snowballs) {
        if (sb.dead) continue;
        sb.update(dt, this.currentMap.windSpeed);
        if (sb.dead) {
          // Snowball landed on snow terrain -> soft white splash + 4-6 powdery particles (+ splash if RMB charged)
          this.assets.spawnSnowPuff(sb.cx, sb.groundY, sb.isHighArc ? 8 : 5, sb.isMega || sb.isHighArc);
          if (sb.isHighArc || sb.isMega) {
            applyHighArcSplash(sb);
          }
          continue;
        }

        // Check Obstacle Collisions (High-arc RMB shots fly over intermediate low igloos/walls while high!)
        for (const obs of this.obstacles) {
          if (obs.destroyed) continue;
          if (sb.isHighArc && sb.cz > 42 && !(obs instanceof PineTree)) continue;
          if (obs.checkSnowballHit(sb.cx, sb.groundY, sb.radius)) {
            sb.dead = true;
            obs.hit(sb.damage);
            if (sb.isMega || sb.isHighArc) {
              this.sound.playMegaHit();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 10, true);
              applyHighArcSplash(sb);
            } else {
              this.sound.playCrumble();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 5, false);
            }
            break;
          }
        }

        if (sb.dead) continue;

        // Check Unit Hits
        const allUnits = [...this.playerUnits, ...this.enemyUnits];
        for (const u of allUnits) {
          if (sb.checkUnitHit(u)) {
            // Trench bed cover protection (flat trajectory snowballs absorbed by parapet berm)
            if (this.mode === 'trench_warfare' && u.inTrenchBed) {
              const shooterInSameTrench = Math.abs(sb.sx - u.x) < 110;
              const isExposed = u.isManningGun || u.state === UnitState.Charging || shooterInSameTrench || sb.cz > 55 || sb.isMega;
              if (!isExposed) {
                sb.dead = true;
                this.sound.playCrumble();
                this.assets.spawnSnowPuff(sb.cx, sb.groundY, 10, false);
                break;
              }
            }

            const hitRes = u.takeHit(sb.damage);
            if (sb.ownerTeam === this.getLocalTeam()) {
              this.matchHits++;
            }
            const hitVx = (sb.ex - sb.sx) / (sb.duration || 1);
            const hitVy = (sb.ey - sb.sy) / (sb.duration || 1);

            if (sb.isMega || sb.isHighArc) {
              this.sound.playMegaHit();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 10, true);
              applyHighArcSplash(sb, u);
            } else {
              this.sound.playHit();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 5, false);
            }

            if (hitRes.stunned) {
              this.sound.playStun();
            }

            // Comedic Gear Fly-off Pseudo-Physics (Hat, Boots, Snowman Twig/Mitten Arm)
            if (hitRes.lostHat) {
              this.assets.spawnFlyingHat(u.x, u.y, u.team, hitVx, hitVy, u.role as any);
            }
            if (hitRes.lostBootSide) {
              this.assets.spawnFlyingBoot(u.x, u.y, u.team, hitRes.lostBootSide, hitVx, hitVy);
            }
            if (hitRes.lostArmSide) {
              this.assets.spawnFlyingArm(u.x, u.y, u.team, hitRes.lostArmSide, hitVx, hitVy);
            }

            // Knocked Out: Hat and Boots pop off and fly through the air!
            if (hitRes.knockedOut) {
              this.handleUnitKnockout(u, hitVx, hitVy);
            }

            break;
          }
        }

        // Check Snowball Hits on Segmented Snow Barriers
        // Outgoing friendly fire ignores team's own barriers completely; high-arc RMB shots fly over!
        if (!sb.dead && this.snowBarriers.length > 0) {
          for (const barrier of this.snowBarriers) {
            if (barrier.team === sb.ownerTeam) continue;
            if (sb.isHighArc && sb.cz > 42) continue;
            if (barrier.checkSnowballHit(sb.cx, sb.groundY, sb.cz, sb.radius)) {
              sb.dead = true;
              barrier.hit(sb.damage);
              if (sb.isMega || sb.isHighArc) {
                this.sound.playMegaHit();
                this.assets.spawnSnowPuff(sb.cx, sb.groundY, 10, true);
                applyHighArcSplash(sb);
              } else {
                this.sound.playCrumble();
                this.assets.spawnSnowPuff(sb.cx, sb.groundY, 5, false);
              }
              break;
            }
          }
        }

        // Check Snowball Hits on Stationary Machine Gun Nests (Trench Warfare)
        // Outgoing friendly fire ignores team's own gun mount!
        if (!sb.dead && this.mode === 'trench_warfare') {
          for (const nest of this.machineGunNests) {
            if (nest.team === sb.ownerTeam) continue;
            if (nest.checkSnowballHit(sb.cx, sb.groundY, sb.radius)) {
              sb.dead = true;
              nest.takeDamage(sb.damage * 6);
              this.sound.playHit();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 14, sb.isMega);
              break;
            }
          }
        }

        // Check Snowball Hits on Stationary Heavy Cannons (Defense Line)
        if (!sb.dead && this.mode === 'defense_line') {
          const targetCannon = sb.ownerTeam === 'player' ? this.enemyCannon : this.playerCannon;
          if (targetCannon && !targetCannon.destroyed) {
            const dx = sb.cx - targetCannon.x;
            const dy = sb.groundY - targetCannon.y;
            const hitDist = targetCannon.radius + sb.radius;
            if (dx * dx + dy * dy < hitDist * hitDist && sb.cz < 45) {
              sb.dead = true;
              targetCannon.takeDamage(sb.damage * 8);
              this.sound.playMegaHit();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 18, true);
            }
          }
        }
      }

      // Filter dead snowballs
      this.snowballs = this.snowballs.filter((s) => !s.dead);

      // 6b. Horde-only systems
      if (this.mode === 'horde') {
        // Update HordeDirector — drives wave spawning
        const aliveEnemies = this.enemyUnits.filter(u => u.isAlive).length;
        this.hordeDirector.update(dt, aliveEnemies, (role) => this.spawnHordeBot(role));

        // Update fallen unit corpse timers & snow accumulation
        for (let i = this.fallenUnits.length - 1; i >= 0; i--) {
          const fu = this.fallenUnits[i];
          fu.corpseTimer -= dt;
          fu.snowAccum = Math.min(1, (300 - fu.corpseTimer) / 60);
          if (fu.corpseTimer <= 0) {
            this.fallenUnits.splice(i, 1);
          }
        }
      }

      // 6c. Defense Line Warfare systems
      if (this.mode === 'defense_line') {
        // 1. Update Player Heavy Cannon (Auto-aims/fires unless in manual cannon mode or operated)
        if (this.playerCannon && !this.playerCannon.destroyed) {
          const isPlayerNear = this.playerCannon.isPlayerOperating(this.input.selectedUnit);

          if (this.isCannonControlMode) {
            // Barrel tracks mouse cursor in manual aiming mode
            this.playerCannon.barrelAngle = Math.atan2(
              this.input.mousePos.y - this.playerCannon.y,
              this.input.mousePos.x - this.playerCannon.x
            );
          }

          this.playerCannon.update(dt, this.enemyUnits, (sx, sy, tx, ty) => {
            if (!this.isCannonControlMode && !isPlayerNear) {
              this.fireMortar(sx, sy, tx, ty, 'player');
            }
          });
        }

        // 2. Update Enemy Heavy Cannon (Auto-targets clusters of players)
        if (this.enemyCannon && !this.enemyCannon.destroyed) {
          this.enemyCannon.update(dt, this.playerUnits, (sx, sy, tx, ty) => {
            this.fireMortar(sx, sy, tx, ty, 'enemy');
          });
        }

        // 3. Update Mortar Snowball Projectiles & Splash Damage
        for (const mortar of this.mortarSnowballs) {
          mortar.update(dt, this.currentMap.windSpeed);
          if (mortar.dead) {
            const allLiving = [...this.playerUnits, ...this.enemyUnits];
            const cannons = [this.playerCannon, this.enemyCannon].filter(Boolean) as SnowCannon[];
            const impact = mortar.triggerImpact(allLiving, this.obstacles, cannons);

            // Flying hats & boots for units knocked out by mortar blast!
            for (const u of impact.hitUnits) {
              if (u.state === UnitState.KnockedOut) {
                const bDx = u.x - mortar.cx;
                const bDy = u.y - mortar.groundY;
                const bDist = Math.hypot(bDx, bDy) || 1;
                const impVx = (bDx / bDist) * 140;
                const impVy = (bDy / bDist) * 140;
                this.assets.spawnDeathFlyingItems(u.x, u.y, u.team, u.role as any, impVx, impVy);
                this.assets.spawnSnowPuff(u.x, u.y, 24, false);
                u.corpseTimer = 300;
                u.snowAccum   = 0;
                this.fallenUnits.push(u);
                if (u.team === 'player') {
                  this.playerUnits = this.playerUnits.filter(p => p !== u);
                } else {
                  this.enemyUnits = this.enemyUnits.filter(e => e !== u);
                }
              }
            }

            this.sound.playCannonExplosion();
            this.assets.spawnMortarExplosion(mortar.cx, mortar.groundY);
          }
        }
        this.mortarSnowballs = this.mortarSnowballs.filter(m => !m.dead);

        // 4. Update fallen unit corpse timers & snow accumulation
        for (let i = this.fallenUnits.length - 1; i >= 0; i--) {
          const fu = this.fallenUnits[i];
          fu.corpseTimer -= dt;
          fu.snowAccum = Math.min(1, (300 - fu.corpseTimer) / 60);
          if (fu.corpseTimer <= 0) {
            this.fallenUnits.splice(i, 1);
          }
        }

        // 5. Tick 7-Second Reinforcement Waves
        this.defenseDirector.update(dt, this.playerUnits, this.enemyUnits, (team, role, x, y) => {
          this.spawnDefenseReinforcement(team, role, x, y);
        });
      }

      // 6d. Trench Warfare systems
      if (this.mode === 'trench_warfare') {
        // 1. Update player machine gun manual aim if active
        if (this.activeControlledNest && !this.activeControlledNest.destroyed) {
          this.activeControlledNest.barrelAngle = Math.atan2(
            this.input.mousePos.y - this.activeControlledNest.y,
            this.input.mousePos.x - this.activeControlledNest.x
          );
        }

        // 2. Update machine gun nests (burst firing & automatic aiming)
        for (const nest of this.machineGunNests) {
          const friendly = nest.team === 'player' ? this.playerUnits : this.enemyUnits;
          const enemy = nest.team === 'player' ? this.enemyUnits : this.playerUnits;
          nest.update(dt, friendly, enemy, (mNest, _muzzlePos, targetPos) => {
            this.fireMachineGunShot(mNest, targetPos);
          });
        }
        if (this.activeControlledNest && !this.activeControlledNest.isPlayerControlled) {
          this.togglePlayerMGControl(null);
        }

        // 3. Update TrenchDirector (reserve ticket countdown, 8s waves, coordinated raids)
        this.trenchDirector.update(
          dt,
          this.playerUnits,
          this.enemyUnits,
          this.snowBarriers,
          this.machineGunNests,
          (team, role, x, y) => this.spawnTrenchUnit(team, role, x, y),
          (team, raiders) => {
            // Coordinate raid push across No Man's Land
            raiders.forEach(r => {
              const targetX = team === 'player' ? 620 : 170;
              const targetY = 140 + Math.random() * 320;
              r.moveTo(targetX, targetY);
              r.say('⚔️ CHARGE THE TRENCH!', 1.6);
            });
          }
        );

        // 4. Update fallen unit corpse timers
        for (let i = this.fallenUnits.length - 1; i >= 0; i--) {
          const fu = this.fallenUnits[i];
          fu.corpseTimer -= dt;
          fu.snowAccum = Math.min(1, (300 - fu.corpseTimer) / 60);
          if (fu.corpseTimer <= 0) {
            this.fallenUnits.splice(i, 1);
          }
        }
      }

      // 6e. Classic Snowcraft + Trenches Continuous 5-Second Spawning (1 boy per team every 5s)
      if (this.mode === 'solo' || this.mode === 'team') {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          this.spawnTimer = 5.0;

          const maxLivingPerTeam = 12;
          const livingPlayers = this.playerUnits.filter(u => u.isAlive).length;
          const livingEnemies = this.enemyUnits.filter(u => u.isAlive).length;

          // Spawn 1 Red Boy if under cap
          if (livingPlayers < maxLivingPerTeam) {
            const spawnY = 110 + Math.random() * 380;
            const uRed = new Unit(this.nextUnitId++, 'player', 65, spawnY);
            uRed.isBot = true;
            uRed.difficulty = this.difficulty;
            const targetX = 115 + Math.random() * 50;
            const targetY = 110 + Math.random() * 380;
            uRed.moveTo(targetX, targetY);
            this.playerUnits.push(uRed);
            this.assets.spawnSnowPuff(uRed.x, uRed.y, 18, false);
          }

          // Spawn 1 Green Boy if under cap
          if (livingEnemies < maxLivingPerTeam) {
            const spawnY = 110 + Math.random() * 380;
            const uGreen = new Unit(this.nextUnitId++, 'enemy', 735, spawnY);
            uGreen.isBot = true;
            uGreen.difficulty = this.difficulty;
            const targetX = 635 + Math.random() * 50;
            const targetY = 110 + Math.random() * 380;
            uGreen.moveTo(targetX, targetY);
            this.enemyUnits.push(uGreen);
            this.assets.spawnSnowPuff(uGreen.x, uGreen.y, 18, false);
          }

          this.sound.playWhoosh();
        }

        // Update fallen unit corpse timers
        for (let i = this.fallenUnits.length - 1; i >= 0; i--) {
          const fu = this.fallenUnits[i];
          fu.corpseTimer -= dt;
          fu.snowAccum = Math.min(1, (60 - fu.corpseTimer) / 20);
          if (fu.corpseTimer <= 0) {
            this.fallenUnits.splice(i, 1);
          }
        }
      }

      // 6f. Interactive Hazard: Giant Rolling Snowball (Лавина — every 25-40s down No Man's Land)
      this.avalanche.update(dt, this.height, {
        onWarningStart: () => {
          this.sound.playCannonFire();
        },
        onTrailChunk: (ax, ay, ar) => {
          this.assets.spawnAvalancheChunks(ax, ay, ar, false);
        },
        onShatter: (ax, ay) => {
          this.sound.playCannonExplosion();
          this.assets.spawnAvalancheChunks(ax, ay, this.avalanche.radius, true);
        }
      });

      if (this.avalanche.state === 'rolling') {
        const ax = this.avalanche.x;
        const ay = this.avalanche.y;
        const ar = this.avalanche.radius;

        // 1. Crush any unit (ally, enemy, or bot) caught in its path!
        const allLiving = [...this.playerUnits, ...this.enemyUnits];
        for (const u of allLiving) {
          if (!u.isAlive || this.avalanche.hitUnitIds.has(u.id)) continue;
          const dist = Math.hypot(u.x - ax, u.y - ay);
          if (dist < ar + u.radius) {
            this.avalanche.hitUnitIds.add(u.id);
            const dx = u.x - ax;
            const dy = u.y - ay + 40;
            const dNorm = Math.hypot(dx, dy) || 1;
            const impVx = (dx / dNorm) * 190;
            const impVy = (dy / dNorm) * 190;

            const hitRes = u.takeHit(3);
            this.sound.playMegaHit();
            this.assets.spawnSnowPuff(u.x, u.y, 10, true);
            if (hitRes.lostHat) this.assets.spawnFlyingHat(u.x, u.y, u.team, impVx, impVy, u.role as any);
            if (hitRes.lostBootSide) this.assets.spawnFlyingBoot(u.x, u.y, u.team, hitRes.lostBootSide, impVx, impVy);
            if (hitRes.lostArmSide) this.assets.spawnFlyingArm(u.x, u.y, u.team, hitRes.lostArmSide, impVx, impVy);
            if (hitRes.knockedOut) {
              this.handleUnitKnockout(u, impVx, impVy);
            }
          }
        }

        // 2. Break any destructible igloo (Snowbank) or SnowBarrier it rolls over!
        for (const obs of this.obstacles) {
          if (obs.destroyed || !(obs instanceof Snowbank)) continue;
          const cx = Math.max(obs.x, Math.min(ax, obs.x + obs.width));
          const cy = Math.max(obs.y, Math.min(ay, obs.y + obs.height));
          if (Math.hypot(ax - cx, ay - cy) < ar) {
            obs.hit(99);
            this.sound.playCrumble();
            this.assets.spawnAvalancheChunks(obs.x + obs.width / 2, obs.y + obs.height / 2, 24, false);
          }
        }
        for (const barrier of this.snowBarriers) {
          if (barrier.destroyed) continue;
          const cx = Math.max(barrier.x, Math.min(ax, barrier.x + barrier.width));
          const cy = Math.max(barrier.y, Math.min(ay, barrier.y + barrier.height));
          if (Math.hypot(ax - cx, ay - cy) < ar) {
            barrier.hit(99);
            this.sound.playCrumble();
            this.assets.spawnAvalancheChunks(barrier.x + barrier.width / 2, barrier.y + barrier.height / 2, 20, false);
          }
        }
      }

      // 7. Check Win/Loss Condition
      this.checkEndCondition();
      this.updateHUD();

      // 8. Broadcast state sync to guest if connected (~30 Hz)
      if (this.network.isConnected && this.network.isHost) {
        this.syncTimer += dt;
        if (this.syncTimer >= 0.033) {
          this.syncTimer = 0;
          this.broadcastStateSync();
        }
      }
    }
  }

  private handleUnitKnockout(u: Unit, hitVx: number, hitVy: number): void {
    this.assets.spawnDeathFlyingItems(u.x, u.y, u.team, u.role as any, hitVx, hitVy);
    this.assets.spawnSnowPuff(u.x, u.y, 12, false);

    u.corpseTimer = 60;
    u.snowAccum = 0;
    this.fallenUnits.push(u);
    if (u.team === 'player') {
      this.playerUnits = this.playerUnits.filter(p => p !== u);
    } else {
      this.enemyUnits = this.enemyUnits.filter(e => e !== u);
    }

    if (u.team !== this.getLocalTeam()) {
      this.matchKills++;
    } else {
      this.matchDeaths++;
    }

    if (this.mode === 'horde' && u.team === 'enemy') {
      this.hordeDirector.incrementScore();
    }

    // Auto-switch control to another living ally if player-controlled unit was knocked out
    if (!this.input.selectedUnit || !this.input.selectedUnit.isAlive) {
      const myTeam = this.network.isConnected && !this.network.isHost ? 'enemy' : 'player';
      const mySquad = (myTeam === 'player' ? this.playerUnits : this.enemyUnits).filter(p => p.isAlive);
      if (mySquad.length > 0) {
        this.selectControlledUnit(mySquad[0]);
      } else {
        this.input.selectedUnit = null;
      }
    }
  }

  private broadcastStateSync(): void {
    const pAlive = this.playerUnits.filter(u => u.isAlive).length;
    const eAlive = this.enemyUnits.filter(u => u.isAlive).length;
    let winner: string | null = null;
    if (this.isGameOver) {
      winner = eAlive === 0 ? 'player' : 'enemy';
    }

    const syncData: GameStateSync = {
      units: [...this.playerUnits, ...this.enemyUnits].map(u => ({
        id: u.id,
        team: u.team,
        x: Math.round(u.x * 10) / 10,
        y: Math.round(u.y * 10) / 10,
        hp: u.hp,
        maxHp: u.maxHp,
        state: u.state,
        facing: u.facing,
        chargePower: Math.round(u.chargePower * 100) / 100,
        stunTimer: Math.round(u.stunTimer * 100) / 100,
        isBot: u.isBot,
        difficulty: u.difficulty,
        role: u.role,
        activePowerup: u.activePowerup,
        speechText: u.speechText
      })),
      snowballs: this.snowballs.map(sb => ({
        id: sb.id,
        cx: Math.round(sb.cx * 10) / 10,
        cy: Math.round(sb.cy * 10) / 10,
        cz: Math.round(sb.cz * 10) / 10,
        groundY: Math.round(sb.groundY * 10) / 10,
        dead: sb.dead,
        ownerTeam: sb.ownerTeam,
        isMega: sb.isMega,
        isHighArc: sb.isHighArc
      })),
      obstacles: this.obstacles.map(o => {
        const isTree = o instanceof PineTree;
        return {
          id: (o as unknown as { id: number }).id,
          type: o.type,
          x: isTree ? (o as PineTree).x : (o as Snowbank).x,
          y: isTree ? (o as PineTree).y : (o as Snowbank).y,
          hp: o instanceof Snowbank || o instanceof StoneWall ? o.hp : -1,
          maxHp: (o as Snowbank).maxHp || 3,
          destroyed: o.destroyed,
          radius: isTree ? (o as PineTree).radius : undefined,
          width: !isTree ? (o as Snowbank).width : undefined,
          height: !isTree ? (o as Snowbank).height : undefined
        };
      }),
      powerups: this.powerups.map(pu => ({
        id: pu.id,
        type: pu.type,
        x: Math.round(pu.x),
        y: Math.round(pu.y),
        collected: pu.collected
      })),
      playersAlive: pAlive,
      enemiesAlive: eAlive,
      gameOver: this.isGameOver,
      winner,
      mode: this.mode,
      difficulty: this.difficulty,
      mapId: this.currentMapId,
      windSpeed: this.currentMap.windSpeed,
      waveNumber: this.hordeDirector.waveNumber,
      survivalTime: Math.round(this.hordeDirector.survivalTime),
      hordeScore: this.hordeDirector.score,
      isHordeMode: this.mode === 'horde',
      cannonRedHp: this.playerCannon ? this.playerCannon.hp : undefined,
      cannonGreenHp: this.enemyCannon ? this.enemyCannon.hp : undefined,
      nextReinforcementTimer: this.mode === 'defense_line' ? Math.ceil(this.defenseDirector.reinforcementTimer) : undefined,
      matchPhase: this.matchPhase,
      placementTimer: Math.round(this.placementTimer * 10) / 10,
      hostReady: this.hostReady,
      guestReady: this.guestReady,
      avalanche: this.avalanche.toSyncData()
    };

    this.network.send({
      type: 'STATE_SYNC',
      state: syncData
    });
  }

  private checkEndCondition(): void {
    const playersAlive = this.playerUnits.filter((u) => u.isAlive).length;
    const enemiesAlive = this.enemyUnits.filter((u) => u.isAlive).length;

    if (this.mode === 'trench_warfare') {
      const alliedOut = this.trenchDirector.alliedTickets <= 0 && playersAlive === 0;
      const enemyOut = this.trenchDirector.enemyTickets <= 0 && enemiesAlive === 0;

      if (enemyOut && !this.isGameOver) {
        this.isGameOver = true;
        this.sound.playVictory();
        this.showStatusBanner(
          true,
          'VICTORY IN THE TRENCHES!',
          'Enemy ticket reserves exhausted and all enemy units eliminated!'
        );
      } else if (alliedOut && !this.isGameOver) {
        this.isGameOver = true;
        this.sound.playDefeat();
        this.showStatusBanner(
          false,
          'DEFEAT!',
          'Allied reserves depleted and your trench line has fallen.'
        );
      }
      return;
    }

    if (this.mode === 'defense_line') {
      const enemyCannonDead = this.enemyCannon ? this.enemyCannon.destroyed : false;
      const playerCannonDead = this.playerCannon ? this.playerCannon.destroyed : false;

      if ((enemyCannonDead || enemiesAlive === 0) && !this.isGameOver) {
        this.isGameOver = true;
        this.sound.playVictory();
        this.showStatusBanner(
          true,
          'VICTORY!',
          enemyCannonDead ? 'Enemy Heavy Snow-Cannon has been destroyed!' : 'All enemy defense line forces wiped out!'
        );
      } else if ((playerCannonDead || playersAlive === 0) && !this.isGameOver) {
        this.isGameOver = true;
        this.sound.playDefeat();
        this.showStatusBanner(
          false,
          'DEFEAT!',
          playerCannonDead ? 'Your Heavy Snow-Cannon was demolished!' : 'Your defense line has been broken.'
        );
      }
      return;
    }

    if (this.mode === 'horde') {
      // Horde never ends on enemy death; only on full player squad wipeout
      if (playersAlive === 0 && !this.isGameOver) {
        this.isGameOver = true;
        this.sound.playDefeat();
        this.showStatusBanner(
          false,
          'GAME OVER!',
          `Survived ${this.hordeDirector.formattedTime} | Wave ${this.hordeDirector.waveNumber} | Score: ${this.hordeDirector.score}`
        );
      }
      return;
    }

    if (this.mode === 'solo' || this.mode === 'team') {
      // Endless Snowcraft Trench Battle: 1 unit spawns for each team every 5s!
      return;
    }

    if (enemiesAlive === 0 && !this.isGameOver) {
      this.isGameOver = true;
      this.sound.playVictory();
      this.showStatusBanner(true, 'VICTORY!', 'All enemy snow-fighters have been knocked out!');
    } else if (playersAlive === 0 && !this.isGameOver) {
      this.isGameOver = true;
      this.sound.playDefeat();
      this.showStatusBanner(false, 'DEFEAT!', 'Your entire squad has been knocked out.');
    }
  }

  private updateHUD(): void {
    const pCount = this.playerUnits.filter((u) => u.isAlive).length;
    const eCount = this.enemyUnits.filter((u) => u.isAlive).length;
    if (this.playerCountEl) this.playerCountEl.textContent = pCount.toString();
    if (this.enemyCountEl) this.enemyCountEl.textContent = eCount.toString();

    // Placement Phase Ready Button & Countdown
    const isGuest = this.network.isConnected && !this.network.isHost;
    const myReady = isGuest ? this.guestReady : this.hostReady;
    if (this.btnReadyEl) {
      if (this.matchPhase === 'placement') {
        this.btnReadyEl.classList.remove('hidden');
        this.btnReadyEl.classList.toggle('confirmed', myReady);
        this.btnReadyEl.textContent = myReady ? '⏳ Очікування...' : '✅ Готовий!';
      } else {
        this.btnReadyEl.classList.add('hidden');
      }
    }

    // Floating Capsule Center Pill (Placement countdown OR mode-aware timer/reserves)
    if (this.spawnBadgeEl && this.spawnTimerEl) {
      this.spawnBadgeEl.classList.remove('hidden');
      if (this.matchPhase === 'placement') {
        const sec = Math.max(0, Math.ceil(this.placementTimer));
        this.spawnTimerEl.textContent = `00:${sec.toString().padStart(2, '0')}`;
      } else if (this.mode === 'solo' || this.mode === 'team') {
        this.spawnTimerEl.textContent = `${Math.max(0, this.spawnTimer).toFixed(1)}s`;
      } else if (this.mode === 'trench_warfare') {
        this.spawnTimerEl.textContent = `${this.trenchDirector.alliedTickets} | ${this.trenchDirector.formattedCountdown} | ${this.trenchDirector.enemyTickets}`;
      } else if (this.mode === 'defense_line') {
        this.spawnTimerEl.textContent = this.defenseDirector.formattedReinforcementCountdown;
      } else if (this.mode === 'horde') {
        this.spawnTimerEl.textContent = `${this.hordeDirector.formattedTime} • W${this.hordeDirector.waveNumber}`;
      } else {
        this.spawnTimerEl.textContent = 'VS';
      }
    }

    if (this.mode === 'horde') {
      if (this.hordeTimerEl) this.hordeTimerEl.textContent = this.hordeDirector.formattedTime;
      if (this.hordeWaveEl)  this.hordeWaveEl.textContent  = this.hordeDirector.waveNumber.toString();
      if (this.hordeScoreEl) this.hordeScoreEl.textContent = this.hordeDirector.score.toString();
    }

    if (this.mode === 'defense_line') {
      if (this.cannonRedHpEl && this.playerCannon) {
        this.cannonRedHpEl.textContent = `${this.playerCannon.hp}`;
      }
      if (this.cannonGreenHpEl && this.enemyCannon) {
        this.cannonGreenHpEl.textContent = `${this.enemyCannon.hp}`;
      }
      if (this.reinforceTimerEl) {
        this.reinforceTimerEl.textContent = this.defenseDirector.formattedReinforcementCountdown;
      }
    }

    if (this.mode === 'trench_warfare') {
      if (this.trenchRedTicketsEl) {
        this.trenchRedTicketsEl.textContent = `${this.trenchDirector.alliedTickets}`;
      }
      if (this.trenchGreenTicketsEl) {
        this.trenchGreenTicketsEl.textContent = `${this.trenchDirector.enemyTickets}`;
      }
      if (this.trenchTimerEl) {
        this.trenchTimerEl.textContent = this.trenchDirector.formattedCountdown;
      }
      if (this.trenchSuddenDeathEl) {
        const suddenDeath = this.trenchDirector.suddenDeathAllied || this.trenchDirector.suddenDeathEnemy;
        if (suddenDeath) {
          this.trenchSuddenDeathEl.classList.remove('hidden');
        } else {
          this.trenchSuddenDeathEl.classList.add('hidden');
        }
      }
    }
  }

  private syncDropdowns(): void {
    const dSelect = document.getElementById('difficultySelect') as HTMLSelectElement | null;
    if (dSelect) dSelect.value = this.difficulty;
    const mSelect = document.getElementById('modeSelect') as HTMLSelectElement | null;
    if (mSelect) mSelect.value = this.mode;
    const mapSelect = document.getElementById('mapSelect') as HTMLSelectElement | null;
    if (mapSelect) mapSelect.value = this.currentMapId.toString();
  }

  private updateNetworkBadge(text: string): void {
    if (this.netBadgeEl) {
      this.netBadgeEl.textContent = text;
    }
  }

  public getMatchStats(result: 'victory' | 'defeat' | 'session' = 'session'): MatchStats {
    const accuracy =
      this.matchThrows > 0
        ? Math.min(100, Math.round((this.matchHits / this.matchThrows) * 100))
        : 0;
    const diffMult = this.difficulty === 'hard' ? 1.5 : this.difficulty === 'normal' ? 1.2 : 1.0;
    const hordeBonus = this.mode === 'horde' ? this.hordeDirector.score * 40 : 0;
    const victoryBonus = result === 'victory' ? 300 : 0;
    const rawScore = this.matchKills * 100 + this.matchHits * 15 + accuracy * 2 + hordeBonus + victoryBonus;
    const score = Math.round(rawScore * diffMult);

    return {
      kills: this.matchKills,
      deaths: this.matchDeaths,
      hits: this.matchHits,
      throws: this.matchThrows,
      accuracy,
      durationSec: Math.round(this.matchElapsedSec),
      score,
      mode: this.mode,
      difficulty: this.difficulty,
      result
    };
  }

  private showStatusBanner(victory: boolean, title: string, desc: string): void {
    if (!this.statusBannerEl || !this.bannerTitleEl || !this.bannerDescEl) return;
    this.bannerTitleEl.textContent = title;
    this.bannerDescEl.textContent = desc;
    this.statusBannerEl.className = victory ? 'status-banner' : 'status-banner defeat';
    this.statusBannerEl.classList.remove('hidden');

    if (!this.matchEndNotified) {
      this.matchEndNotified = true;
      this.onMatchEnd?.(victory, this.getMatchStats(victory ? 'victory' : 'defeat'));
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const map = this.currentMap;

    // Apply Avalanche Rumble Screen Shake
    const shake = this.avalanche.shakeIntensity;
    ctx.save();
    if (shake > 0) {
      const sx = (Math.random() - 0.5) * shake * 2;
      const sy = (Math.random() - 0.5) * shake * 2;
      ctx.translate(sx, sy);
    }

    // 1. Soft Cozy Snow Surface Gradient (#E3EEF8 to #F4F9FD)
    const grad = ctx.createLinearGradient(0, 0, 0, this.height);
    grad.addColorStop(0, map.bgTop);
    grad.addColorStop(1, map.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    // 1b. Winding Frozen Blue Creek & Soft Snow Mounds in No Man's Land
    if (!map.hasIce) {
      this.assets.drawFrozenStreamAndMounds(ctx, this.width, this.height);
    }

    // 1c. Subtle Snow Impact Splashes & Dual-Footstep Trails
    this.assets.drawSnowSplashes(ctx);
    this.assets.drawFootsteps(ctx);

    // 2. Frozen Ice Lake Surface
    if (map.hasIce && map.iceBounds) {
      this.assets.drawIceSurface(ctx, map.iceBounds);
    }

    // 2b. Trench Dugout Terrain & Snow Parapets
    if (this.mode === 'trench_warfare' || this.mode === 'solo' || this.mode === 'team') {
      this.assets.drawTrenchField(ctx, this.width, this.height);

      // Barbwire lines across No Man's Land (only in trench_warfare)
      if (this.mode === 'trench_warfare') {
        for (const wire of this.barbwires) {
          this.assets.drawBarbwire(ctx, wire);
        }
      }

      // Segmented Snow Barrier Walls along parapets
      for (const barrier of this.snowBarriers) {
        this.assets.drawSnowBarrier(ctx, barrier);
      }

      // Stationary Machine Gun Nests (only in trench_warfare)
      if (this.mode === 'trench_warfare') {
        for (const nest of this.machineGunNests) {
          this.assets.drawMachineGunNest(ctx, nest, nest === this.activeControlledNest);
        }
      }
    }

    // 3. Obstacles (Snowbanks, Stone Walls, Boulders, Pine Trees)
    for (const obs of this.obstacles) {
      if (obs instanceof Snowbank) {
        this.assets.drawSnowbank(ctx, {
          x: obs.x,
          y: obs.y,
          width: obs.width,
          height: obs.height,
          hp: obs.hp,
          maxHp: obs.maxHp,
          destroyed: obs.destroyed
        });
      } else if (obs instanceof StoneWall) {
        this.assets.drawWall(ctx, {
          x: obs.x,
          y: obs.y,
          width: obs.width,
          height: obs.height,
          hp: obs.hp,
          maxHp: obs.maxHp,
          destroyed: obs.destroyed
        });
      } else if (obs instanceof Boulder) {
        this.assets.drawBoulder(ctx, {
          x: obs.x,
          y: obs.y,
          width: obs.width,
          height: obs.height
        });
      } else if (obs instanceof PineTree) {
        this.assets.drawPineTree(ctx, {
          x: obs.x,
          y: obs.y,
          radius: obs.radius
        });
      }
    }

    // 4. Power-Up Pickup Items
    for (const pu of this.powerups) {
      if (!pu.collected) {
        this.assets.drawPowerUp(ctx, {
          x: pu.x,
          y: pu.y,
          type: pu.type,
          radius: pu.radius,
          pulsePhase: pu.pulsePhase
        });
      }
    }

    // 4b. Stationary Heavy Snow-Cannons (Defense Line Mode)
    if (this.mode === 'defense_line') {
      const isPlayerOperating = this.playerCannon
        ? this.playerCannon.isPlayerOperating(this.input.selectedUnit)
        : false;
      if (this.playerCannon) {
        this.assets.drawSnowCannon(ctx, this.playerCannon, isPlayerOperating);
      }
      if (this.enemyCannon) {
        this.assets.drawSnowCannon(ctx, this.enemyCannon, false);
      }
    }

    // 5. Snowballs (with dashed parabolic arcs & ground landing shadows)
    for (const sb of this.snowballs) {
      this.assets.drawSnowball(ctx, {
        cx: sb.cx,
        cy: sb.cy,
        cz: sb.cz,
        groundY: sb.groundY,
        dead: sb.dead,
        isMega: sb.isMega,
        sx: sb.sx,
        sy: sb.sy,
        ex: sb.ex,
        ey: sb.ey,
        maxH: sb.maxH,
        t: sb.t,
        windOffset: sb.windOffset
      });
    }

    // 5b. Heavy Mortar Artillery Shells
    for (const mortar of this.mortarSnowballs) {
      this.assets.drawMortarSnowball(ctx, mortar);
    }

    // 6. Units (Y-sorted for proper isometric visual depth)
    // 6a. Draw fallen units (corpses) on the ground layer FIRST
    for (const fu of this.fallenUnits) {
      this.assets.drawCorpse(ctx, {
        x: fu.x,
        y: fu.y,
        facing: fu.facing,
        team: fu.team,
        snowAccum: fu.snowAccum,
        archetypeRole: (fu.role === 'guardian' || fu.role === 'sniper' || fu.role === 'rusher' || fu.role === 'vanguard' || fu.role === 'engineer' || fu.role === 'rifleman' || fu.role === 'raider') ? fu.role : undefined
      });
    }

    // 6b. Living units Y-sorted
    // Strict visibility rule: ONLY render the "ТИ" badge & control halo on the local player's own controlled unit
    const myLocalTeam = this.getLocalTeam();
    const allUnits = [...this.playerUnits, ...this.enemyUnits].sort((a, b) => a.y - b.y);
    for (const u of allUnits) {
      const isSelected = u === this.input.selectedUnit && u.team === myLocalTeam;
      this.assets.drawUnit(
        ctx,
        {
          x: u.x,
          y: u.y,
          team: u.team,
          state: u.state,
          hp: u.hp,
          maxHp: u.maxHp,
          facing: u.facing,
          stunTimer: u.stunTimer,
          chargePower: u.chargePower,
          walkAnim: u.walkAnim,
          isBot: u.isBot,
          difficulty: u.difficulty,
          role: u.role,
          shieldHp: u.shieldHp,
          activePowerup: u.activePowerup,
          speechText: null,
          onIce: u.onIce,
          archetypeRole: (u.role === 'guardian' || u.role === 'sniper' || u.role === 'rusher' || u.role === 'vanguard' || u.role === 'engineer' || u.role === 'rifleman' || u.role === 'raider') ? u.role : undefined,
          isRepairing: !!(u as any).isRepairing,
          hasHat: u.hasHat,
          bootsCount: u.bootsCount,
          hasLeftArm: u.hasLeftArm,
          hasRightArm: u.hasRightArm,
          isManningGun: u.isManningGun,
          inTrenchBed: u.inTrenchBed,
          hpBarTimer: u.hpBarTimer
        },
        isSelected
      );
    }

    // 7. Visual Aiming Indicator Preview
    if (
      this.input.selectedUnit &&
      this.input.selectedUnit.team === myLocalTeam &&
      this.input.selectedUnit.state === UnitState.Charging &&
      this.input.selectedUnit.aimTarget
    ) {
      const u = this.input.selectedUnit;
      const target = u.aimTarget;
      if (target) {
        this.assets.drawAimIndicator(ctx, u.x, u.y, target.x, target.y, u.chargePower);
      }
    }

    // 7b. Manual Cannon Targeting Reticle Preview
    if (this.mode === 'defense_line' && this.isCannonControlMode && this.playerCannon && !this.playerCannon.destroyed) {
      const mouse = this.input.mousePos;
      const cannon = this.playerCannon;

      ctx.save();
      // Dashed mortar trajectory arc from cannon to mouse
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = cannon.isReadyToFire ? '#ef4444' : '#94a3b8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cannon.x, cannon.y);
      const midX = (cannon.x + mouse.x) / 2;
      const midY = Math.min(cannon.y, mouse.y) - 90;
      ctx.quadraticCurveTo(midX, midY, mouse.x, mouse.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // 48px splash radius ring on ground
      ctx.strokeStyle = cannon.isReadyToFire ? 'rgba(239, 68, 68, 0.9)' : 'rgba(148, 163, 184, 0.6)';
      ctx.fillStyle   = cannon.isReadyToFire ? 'rgba(239, 68, 68, 0.15)' : 'rgba(148, 163, 184, 0.1)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(mouse.x, mouse.y, 48, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Crosshair
      const chSize = 12;
      ctx.beginPath();
      ctx.moveTo(mouse.x - chSize, mouse.y);
      ctx.lineTo(mouse.x + chSize, mouse.y);
      ctx.moveTo(mouse.x, mouse.y - chSize / 2);
      ctx.lineTo(mouse.x, mouse.y + chSize / 2);
      ctx.stroke();

      // Top banner indicator
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(this.width / 2 - 170, 14, 340, 26, 6);
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (cannon.isReadyToFire) {
        ctx.fillStyle = '#fef08a';
        ctx.fillText('💣 CANNON READY: Click to fire mortar! (R-Click to exit)', this.width / 2, 27);
      } else {
        const cd = cannon.fireCooldown.toFixed(1);
        ctx.fillStyle = '#fca5a5';
        ctx.fillText(`⏳ CANNON RELOADING: Ready in ${cd}s...`, this.width / 2, 27);
      }

      ctx.restore();
    }

    // 7c. Manual Machine Gun Targeting Reticle Preview
    if (this.mode === 'trench_warfare' && this.activeControlledNest && !this.activeControlledNest.destroyed) {
      const mouse = this.input.mousePos;
      const nest = this.activeControlledNest;

      ctx.save();
      // Dashed tracer line from gun nest to mouse
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = nest.isReadyToBurst ? '#38bdf8' : '#f97316';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nest.x, nest.y);
      ctx.lineTo(mouse.x, mouse.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target reticle
      ctx.fillStyle = nest.isReadyToBurst ? '#38bdf8' : '#f97316';
      ctx.beginPath();
      ctx.arc(mouse.x, mouse.y, 5, 0, Math.PI * 2);
      ctx.fill();

      // Top banner indicator
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(this.width / 2 - 180, 14, 360, 26, 6);
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (nest.isReadyToBurst) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('🔫 MG READY: Click to fire rapid burst! (R-Click to exit)', this.width / 2, 27);
      } else {
        const cd = nest.overheatTimer.toFixed(1);
        ctx.fillStyle = '#f97316';
        ctx.fillText(`♨️ MG OVERHEATED: Cooling down (${cd}s)...`, this.width / 2, 27);
      }

      ctx.restore();
    }

    // 8. Snow Particles & Explosion Puffs
    this.assets.drawParticles(ctx);

    // 8b. Interactive Hazard: Giant Rolling Snowball & Warning Banner
    if (this.avalanche.state === 'warning') {
      this.assets.drawAvalancheWarning(ctx, this.avalanche.laneX, this.height, this.avalanche.warningTimer);
    } else if (this.avalanche.state === 'rolling') {
      this.assets.drawAvalancheBall(
        ctx,
        this.avalanche.x,
        this.avalanche.y,
        this.avalanche.radius,
        this.avalanche.angle
      );
    }

    // 8c. Pre-Battle Placement Zone Boundary & Hint
    if (this.matchPhase === 'placement') {
      const myTeam = this.network.isConnected && !this.network.isHost ? 'enemy' : 'player';
      const bounds = this.getPlacementBounds(myTeam);
      this.assets.drawPlacementZone(ctx, bounds, myTeam, this.placementTimer);
    }

    // 9. Ambient Falling Snowflakes
    ctx.save();
    ctx.fillStyle = '#ffffff';
    for (const p of this.snowParticles) {
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 10. Wind Streaks (Blizzard Ridge)
    if (map.windSpeed !== 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1.5;
      for (const w of this.windStreaks) {
        ctx.beginPath();
        ctx.moveTo(w.x, w.y);
        ctx.lineTo(w.x + w.length, w.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore(); // end camera shake transform
  }
}
