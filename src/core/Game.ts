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
import { ThermosProjectile } from '../entities/ThermosProjectile';
import { AIDifficulty, AIRole, BattleSizePreset, CampfireData, CoopLobbyPlayer, CoopStyle, DroppedBootItem, GameMode, GameStateSync, GuestAbilityInputs, GuestInputAim, GuestInputKeys, IceBoulderData, MapDefinition, MatchPhase, MovableSledShield, NetworkMessage, PlayerSnowWall, PowerUpType, SlipperyIcePatch, SnowCatapultData, SnowDriftZone, Team, UnitState } from '../types';

export class Game {
  public canvas: HTMLCanvasElement;
  public ctx: CanvasRenderingContext2D;

  public sound: SoundManager;
  public assets: AssetManager;
  public input: InputHandler;
  public botAI: TacticalBotAI;
  public network: PeerNetwork;

  public readonly width: number = 1280;
  public readonly height: number = 720;

  public mode: GameMode = 'solo';
  public difficulty: AIDifficulty = 'normal';
  public currentMapId: number = 0;

  // Configurable Battle Size / Horde Mode Selector
  public battleSizePreset: BattleSizePreset = 'classic';
  public customAlliesCount: number = 10;
  public customEnemiesCount: number = 30;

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
  public isPaused: boolean = false;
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

  // Animated Center Christmas Tree, Funny Hazards & Defensive/Tactical Entities
  public readonly christmasTree = { x: 640, y: 360, radius: 34 };
  public snowDrifts: SnowDriftZone[] = [];
  public droppedBoots: DroppedBootItem[] = [];
  public catapults: SnowCatapultData[] = [];
  public thermoses: ThermosProjectile[] = [];
  public campfires: CampfireData[] = [];
  public playerWalls: PlayerSnowWall[] = [];
  public movableShields: MovableSledShield[] = [];
  public icePatches: SlipperyIcePatch[] = [];
  public iceBoulders: Array<IceBoulderData & { hitUnitIds: Set<number> }> = [];
  // Global Hard Unit Cap (60 active living units simultaneously across all modes)
  public static readonly MAX_GLOBAL_UNITS: number = 60;

  // Fortress Defense Wave & Snow Reserve Reinforcement State
  public fortressWave: number = 1;
  private fortressWaveTimer: number = 0;
  public fortressReserveCharge: number = 0;
  private readonly FORTRESS_RESERVE_PER_KILL: number = 18; // ~5-6 knockouts = 100%
  private readonly FORTRESS_MAX_DEFENDERS: number = 10;    // Max living allied defenders
  private readonly FORTRESS_GLOBAL_UNIT_CAP: number = Game.MAX_GLOBAL_UNITS;
  private fortressReserveTooltipTimer: number = 0;
  private fortressGateFlashTimer: number = 0;
  private turretMicroShake: number = 0;
  private nextBootId: number = 1;
  private nextThermosId: number = 1;
  private nextWallId: number = 1;
  private nextIcePatchId: number = 1;
  private nextBoulderId: number = 1;

  // Persistent Match Stats (for Firebase Firestore Leaderboard)
  public matchElapsedSec: number = 0;
  public matchKills: number = 0;
  public matchDeaths: number = 0;
  public matchHits: number = 0;
  public matchThrows: number = 0;
  private matchEndNotified: boolean = false;
  public onMatchEnd?: (victory: boolean, stats: MatchStats) => void;

  // P2P Multi-Peer & Co-op vs Bots State (Host P1 + up to 2 Remote Peers P2 & P3!)
  public coopBotCount: number = 10;
  public coopStyle: CoopStyle = 'squad';
  public localPlayerSlot: 1 | 2 | 3 = 1;
  public localPlayerNick: string = 'Сніговик';
  public coopLobbyPlayers: CoopLobbyPlayer[] = [];
  public onLobbyPlayersChange?: (players: CoopLobbyPlayer[]) => void;

  private peerGuests: Map<string, {
    slot: 2 | 3;
    nick: string;
    team: Team;
    unitId: number | null;
    ready: boolean;
    latestInput: {
      selectedUnitId: number | null;
      keys: GuestInputKeys;
      aim: GuestInputAim;
      abilities?: GuestAbilityInputs;
    } | null;
    pendingShoot: boolean;
    wasAiming: boolean;
    shotCooldown: number;
    pendingAbilities: Omit<GuestAbilityInputs, 'shield'>;
  }> = new Map();

  private guestInputSendTimer: number = 0;
  private guestPendingShoot: boolean = false;
  private guestShotCooldown: number = 0;
  private guestPendingAbilities: Omit<GuestAbilityInputs, 'shield'> = {
    buildWall: false,
    icePatch: false,
    boulder: false,
    thermos: false,
    burstShot: false
  };

  // DOM HUD references
  private playerCountEl: HTMLElement | null;
  private enemyCountEl: HTMLElement | null;
  private spawnTimerEl: HTMLElement | null;
  private spawnBadgeEl: HTMLElement | null;
  private btnReadyEl: HTMLElement | null;
  private btnPauseEl: HTMLElement | null;
  private pauseOverlayEl: HTMLElement | null;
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
  // Fortress Defense Snow Reserve HUD & Mobile Touch Button
  private fortressReserveWrapEl: HTMLElement | null;
  private btnFortressReserveEl: HTMLElement | null;
  private fortressReserveFillEl: HTMLElement | null;
  private fortressReserveLabelEl: HTMLElement | null;
  private fortressReserveTooltipEl: HTMLElement | null;
  private touchReserveBtnEl: HTMLElement | null;
  private touchReserveLblEl: HTMLElement | null;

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
    this.btnPauseEl = document.getElementById('btnPause');
    this.pauseOverlayEl = document.getElementById('pauseOverlay');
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
    this.fortressReserveWrapEl = document.getElementById('fortressReserveWrap');
    this.btnFortressReserveEl = document.getElementById('btnFortressReserve');
    this.fortressReserveFillEl = document.getElementById('fortressReserveFill');
    this.fortressReserveLabelEl = document.getElementById('fortressReserveLabel');
    this.fortressReserveTooltipEl = document.getElementById('fortressReserveTooltip');
    this.touchReserveBtnEl = document.getElementById('touchReserveBtn');
    this.touchReserveLblEl = document.getElementById('touchReserveLbl');

    if (this.btnMGControlEl) {
      this.btnMGControlEl.addEventListener('click', () => {
        this.togglePlayerMGControl();
      });
    }

    if (this.btnFortressReserveEl) {
      this.btnFortressReserveEl.addEventListener('click', () => {
        this.callFortressReinforcements();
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

  /** Total active living fighters currently on the battlefield across both teams */
  public get totalLivingUnits(): number {
    let count = 0;
    for (const u of this.playerUnits) if (u.isAlive) count++;
    for (const u of this.enemyUnits) if (u.isAlive) count++;
    return count;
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
    const isGatling = nest.isGatlingTurret;
    const sb = new Snowball(
      this.nextSnowballId++,
      muzzle.x,
      muzzle.y,
      targetPos.x,
      targetPos.y,
      nest.id,
      nest.team,
      isGatling ? 0.45 : 1.0,
      false,
      false,
      false,
      isGatling
    );
    this.snowballs.push(sb);
    if (isGatling) {
      this.sound.playGatlingPop();
      if (nest.isPlayerControlled) {
        this.turretMicroShake = Math.max(this.turretMicroShake, 1.75);
      }
    } else {
      this.sound.playWhoosh();
    }
    this.assets.spawnSnowPuff(muzzle.x, muzzle.y, isGatling ? 5 : 4, false);
  }

  private spawnTrenchUnit(team: Team, role: AIRole, x: number, y: number): void {
    if (this.totalLivingUnits >= Game.MAX_GLOBAL_UNITS) return;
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

      // Trench Warfare / Fortress Defense / Assault: Stationary Snow-Gatling & Machine Gun Control
      if (this.machineGunNests.length > 0) {
        const friendlyNests = this.machineGunNests.filter(n => n.team === 'player' && !n.destroyed);
        for (const nest of friendlyNests) {
          const dNest = Math.hypot(pos.x - nest.x, pos.y - nest.y);
          if (dNest <= nest.radius + 18) {
            this.togglePlayerMGControl(nest);
            return true;
          }
        }

        if (this.activeControlledNest && !this.activeControlledNest.destroyed) {
          if (button === 2) {
            this.togglePlayerMGControl(null);
            return true;
          }

          if (this.activeControlledNest.isGatlingTurret) {
            // Continuous 10/sec Snow-Gatling fires on click AND while holding LMB in update(dt)!
            if (this.activeControlledNest.isOverheated) {
              this.sound.playWhoosh();
              this.input.selectedUnit?.say(`♨️ Перегрів! (${this.activeControlledNest.overheatTimer.toFixed(1)}s)`, 0.9);
            } else {
              this.activeControlledNest.fireGatlingStream(0.11, pos.x, pos.y, (mNest, _m, tPos) => {
                this.fireMachineGunShot(mNest, tPos);
              });
            }
            return true;
          }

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

    // 1. LMB Instant Quick-Throw (15 HP flat trajectory — disabled on Arm Injury!)
    this.input.onQuickThrow = (unit, targetPos) => {
      if (this.isPaused || this.matchPhase !== 'combat') return;
      if (unit.team !== this.getLocalTeam()) return;
      if (unit.isShielding || !unit.canThrow) return;
      unit.facing = targetPos.x >= unit.x ? 1 : -1;
      if (this.network.isConnected && !this.network.isHost) {
        this.matchThrows++;
        this.guestPendingShoot = true;
        this.sendGuestInputPacket(targetPos.x, targetPos.y, false, true);
        return;
      }
      this.executeThrow(unit, targetPos.x, targetPos.y, 0.55, unit.activePowerup, false);
    };

    // 1b. LMB Triple Rapid-Click: Comedic Shotgun Burst Spray of 3 Small Slush Balls!
    this.input.onBurstThrow = (unit, targetPos) => {
      if (this.isPaused || this.matchPhase !== 'combat') return;
      if (unit.team !== this.getLocalTeam()) return;
      if (unit.isShielding || !unit.canThrow) return;
      unit.facing = targetPos.x >= unit.x ? 1 : -1;
      if (this.network.isConnected && !this.network.isHost) {
        this.matchThrows += 3;
        this.guestPendingAbilities.burstShot = true;
        this.sendGuestInputPacket(targetPos.x, targetPos.y, false, false);
        return;
      }
      this.triggerBurstSpray(unit, targetPos.x, targetPos.y);
    };

    // 2. RMB Start Charge (Parabolic Mortar Throw — disabled on Arm Injury!)
    this.input.onStartCharge = (unit, aimPos) => {
      if (this.isPaused || this.matchPhase !== 'combat') return;
      if (unit.team !== this.getLocalTeam()) return;
      if (unit.isShielding || !unit.canThrow) return;
      unit.startCharge(aimPos);
      if (this.network.isConnected && !this.network.isHost) {
        this.sendGuestInputPacket(aimPos.x, aimPos.y, true, false);
      }
    };

    // 3. RMB Update Charge
    this.input.onUpdateCharge = (unit, aimPos, dt) => {
      if (this.isPaused || this.matchPhase !== 'combat') return;
      if (unit.team !== this.getLocalTeam()) return;
      unit.updateCharge(aimPos, dt);
    };

    // 4. RMB Release Parabolic Mortar Throw (45 HP + knockback + 1.5s frost-screen blinder)
    this.input.onReleaseThrow = (unit) => {
      if (this.isPaused || this.matchPhase !== 'combat') return;
      if (unit.team !== this.getLocalTeam()) return;
      if (this.network.isConnected && !this.network.isHost) {
        this.matchThrows++;
        unit.releaseCharge();
        this.sendGuestInputPacket(this.input.mousePos.x, this.input.mousePos.y, false, false);
        return;
      }
      const release = unit.releaseCharge();
      if (release) {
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

    // 5. Tactical Defense & Offense Hotkey Callbacks (C, X, Q, F, G) + Solo Pause (Esc / P)
    this.input.onTogglePause = () => {
      this.togglePause();
    };

    this.input.onToggleTurret = () => {
      if (this.isPaused || this.matchPhase !== 'combat') return;
      if (this.machineGunNests.some(n => n.team === 'player' && !n.destroyed)) {
        this.togglePlayerMGControl();
      }
    };

    this.input.onCallReserve = () => {
      this.callFortressReinforcements();
    };

    this.input.onBuildWall = () => {
      if (this.isPaused) return;
      const u = this.input.selectedUnit;
      if (!u || !u.isAlive || u.team !== this.getLocalTeam()) return;
      if (this.network.isConnected && !this.network.isHost) {
        this.guestPendingAbilities.buildWall = true;
        this.sendGuestInputPacket();
        return;
      }
      this.triggerBuildWall(u, this.input.mousePos.x, this.input.mousePos.y);
    };

    this.input.onIcePatch = () => {
      if (this.isPaused) return;
      const u = this.input.selectedUnit;
      if (!u || !u.isAlive || u.team !== this.getLocalTeam()) return;
      if (this.network.isConnected && !this.network.isHost) {
        this.guestPendingAbilities.icePatch = true;
        this.sendGuestInputPacket();
        return;
      }
      this.triggerIcePatch(u, this.input.mousePos.x, this.input.mousePos.y);
    };

    this.input.onIceBoulder = () => {
      if (this.isPaused) return;
      const u = this.input.selectedUnit;
      if (!u || !u.isAlive || u.team !== this.getLocalTeam()) return;
      if (this.network.isConnected && !this.network.isHost) {
        this.guestPendingAbilities.boulder = true;
        this.sendGuestInputPacket();
        return;
      }
      this.triggerIceBoulder(u, this.input.mousePos.x, this.input.mousePos.y);
    };

    this.input.onMedicThermos = (explicitPos) => {
      if (this.isPaused) return;
      const u = this.input.selectedUnit;
      if (!u || !u.isAlive || u.team !== this.getLocalTeam()) return;

      // F Key Close-Combat Priority: Shove / Tackle (<= 48px) or Snow Face-Wash (< 20px) when enemy is right beside you!
      if (!explicitPos && (!this.network.isConnected || this.network.isHost)) {
        const enemies = (u.team === 'player' ? this.enemyUnits : this.playerUnits).filter(e => e.isAlive);
        let closestEnemy: Unit | null = null;
        let closestDist = Infinity;
        for (const e of enemies) {
          const d = Math.hypot(e.x - u.x, e.y - u.y);
          if (d < closestDist) {
            closestDist = d;
            closestEnemy = e;
          }
        }
        if (closestEnemy && closestDist <= 48) {
          if (this.triggerCloseCombat(u, closestEnemy, closestDist < 22)) {
            return;
          }
        }
      }

      const tx = explicitPos ? explicitPos.x : this.input.mousePos.x;
      const ty = explicitPos ? explicitPos.y : this.input.mousePos.y;
      if (this.network.isConnected && !this.network.isHost) {
        this.guestPendingAbilities.thermos = true;
        this.sendGuestInputPacket(tx, ty, false, false);
        return;
      }
      this.triggerMedicThermosAbility(u, explicitPos);
    };
  }

  /**
   * Singleplayer Pause System — strictly Solo / Bot matches (disabled in P2P multiplayer to prevent desync)
   */
  public canPause(): boolean {
    return !this.network.isConnected && !this.isGameOver;
  }

  public setPaused(paused: boolean): void {
    if (paused && !this.canPause()) {
      this.isPaused = false;
      this.input.isPaused = false;
      this.syncPauseUI();
      return;
    }
    this.isPaused = paused;
    this.input.isPaused = paused;
    if (paused) {
      this.input.clearAllInputs();
    } else {
      this.lastTime = performance.now();
    }
    this.syncPauseUI();
  }

  public togglePause(): void {
    if (!this.isPaused && !this.canPause()) return;
    this.setPaused(!this.isPaused);
  }

  public returnToMainMenu(): void {
    this.setPaused(false);
    this.mode = 'solo';
    this.battleSizePreset = 'classic';
    const customBar = document.getElementById('customSquadBar');
    if (customBar) customBar.classList.add('hidden');
    const bSelect = document.getElementById('battleSizeSelect') as HTMLSelectElement | null;
    if (bSelect) bSelect.value = 'classic';
    this.resetGame();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  public syncPauseUI(): void {
    const isP2P = this.network.isConnected;
    if (this.btnPauseEl) {
      this.btnPauseEl.classList.toggle('hidden', isP2P);
      this.btnPauseEl.textContent = this.isPaused ? '▶' : '⏸';
    }
    if (this.pauseOverlayEl) {
      this.pauseOverlayEl.classList.toggle('hidden', !this.isPaused || isP2P);
    }
  }

  /**
   * Smart Aim Target for Mobile Touch Action Buttons (aims at nearest living enemy, or forward in unit's facing direction)
   */
  public getTouchAimTarget(): { x: number; y: number } {
    const u = this.input.selectedUnit;
    if (!u || !u.isAlive) return { x: this.width / 2, y: this.height / 2 };

    const enemies = (u.team === 'player' ? this.enemyUnits : this.playerUnits).filter(e => e.isAlive);
    if (enemies.length > 0) {
      let nearest = enemies[0];
      let bestDistSq = Infinity;
      for (const e of enemies) {
        const dx = e.x - u.x;
        const dy = e.y - u.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          nearest = e;
        }
      }
      return { x: nearest.x, y: nearest.y };
    }

    const dir = u.team === 'player' ? 1 : -1;
    return {
      x: Math.max(40, Math.min(this.width - 40, u.x + dir * 280)),
      y: u.y
    };
  }

  public isCoopMode(mode: GameMode = this.mode): boolean {
    return mode === 'coop2' || mode === 'coop3';
  }

  public getModeDisplayLabel(): string {
    if ((this.mode === 'solo' || this.mode === 'team') && this.battleSizePreset === 'custom') {
      return 'Свій бій';
    }
    switch (this.mode) {
      case 'fortress_defense': return 'Оборона фортеці';
      case 'assault': return 'Штурм фортеці';
      case 'defense_line': return 'Лінія оборони';
      case 'coop2': return 'Кооп 2 vs Боти';
      case 'coop3': return 'Кооп 3 vs Боти';
      case 'duel': return '1 vs 1 Duel';
      case 'team': return 'Командний P2P';
      case 'horde': return 'Endless Horde';
      case 'trench_warfare': return 'Окопна війна';
      default: return 'Класичний бій';
    }
  }

  public setLocalNickname(nick: string): void {
    const clean = (nick || 'Сніговик').trim().slice(0, 18) || 'Сніговик';
    this.localPlayerNick = clean;
    if (!this.network.isConnected || this.network.isHost) {
      const p1 = this.playerUnits.find(u => u.playerSlot === 1);
      if (p1) p1.playerNick = clean;
      this.rebuildCoopLobbyPlayers();
    } else {
      this.network.send({ type: 'PLAYER_HELLO', nick: clean });
    }
  }

  public setCoopConfig(botCount: number, style: CoopStyle): void {
    this.coopBotCount = Math.max(3, Math.min(55, Math.round(botCount)));
    this.coopStyle = style;
    if (this.isCoopMode()) {
      this.resetGame();
      if (this.network.isConnected && this.network.isHost) {
        this.network.send({
          type: 'LOBBY_UPDATE',
          roomCode: this.network.roomCode || '',
          mode: this.mode,
          difficulty: this.difficulty,
          mapId: this.currentMapId,
          guestConnected: this.network.isConnected,
          coopPlayers: this.coopLobbyPlayers,
          coopBotCount: this.coopBotCount,
          coopStyle: this.coopStyle
        });
        this.broadcastStateSync();
      }
    }
  }

  public getLobbyPlayers(): CoopLobbyPlayer[] {
    return this.coopLobbyPlayers;
  }

  private rebuildCoopLobbyPlayers(): void {
    const p1Unit = this.playerUnits.find(u => u.playerSlot === 1) || this.input.selectedUnit || this.playerUnits[0] || null;
    const list: CoopLobbyPlayer[] = [
      {
        slot: 1,
        peerId: 'host',
        nick: this.localPlayerNick || 'Host',
        team: 'player',
        unitId: p1Unit ? p1Unit.id : null,
        ready: this.hostReady
      }
    ];
    for (const [peerId, peer] of this.peerGuests.entries()) {
      list.push({
        slot: peer.slot,
        peerId,
        nick: peer.nick,
        team: peer.team,
        unitId: peer.unitId,
        ready: peer.ready
      });
    }
    list.sort((a, b) => a.slot - b.slot);
    this.coopLobbyPlayers = list;
    this.onLobbyPlayersChange?.(list);
  }

  /**
   * Strict Team Binding:
   * - Solo / Host / Co-op (2 or 3 players) -> Team Red ('player')
   * - Competitive P2P Guest (Duel / Team) -> Team Green ('enemy')
   */
  public getLocalTeam(): Team {
    if (this.isCoopMode()) return 'player';
    return (this.network.isConnected && !this.network.isHost) ? 'enemy' : 'player';
  }

  /**
   * Sends a unified GUEST_INPUT packet (movement + aim + tactical abilities) from Guest to Host over WebRTC
   */
  public sendGuestInputPacket(
    aimX: number = this.input.mousePos.x,
    aimY: number = this.input.mousePos.y,
    isAiming: boolean = this.input.isChargingRMB,
    isShooting: boolean = this.guestPendingShoot
  ): void {
    if (!this.network.isConnected || this.network.isHost) return;
    const myTeam = this.getLocalTeam();
    const selectedId =
      this.input.selectedUnit && this.input.selectedUnit.team === myTeam && this.input.selectedUnit.isAlive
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
      },
      abilities: {
        shield: this.input.isShieldHeld(),
        buildWall: this.guestPendingAbilities.buildWall,
        icePatch: this.guestPendingAbilities.icePatch,
        boulder: this.guestPendingAbilities.boulder,
        thermos: this.guestPendingAbilities.thermos,
        burstShot: this.guestPendingAbilities.burstShot
      }
    });
    this.guestPendingShoot = false;
    this.guestPendingAbilities = {
      buildWall: false,
      icePatch: false,
      boulder: false,
      thermos: false,
      burstShot: false
    };
  }

  public getPlacementBounds(team: Team): { minX: number; maxX: number; minY: number; maxY: number } {
    if (team === 'player') {
      return { minX: 30, maxX: 255, minY: 54, maxY: this.height - 54 };
    }
    return { minX: this.width - 255, maxX: this.width - 30, minY: 54, maxY: this.height - 54 };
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
    const allPeersReady = !this.network.isConnected
      || (this.peerGuests.size > 0
        ? Array.from(this.peerGuests.values()).every(p => p.ready)
        : this.guestReady);
    this.rebuildCoopLobbyPlayers();
    // In offline/solo OR when all connected P2P players are ready -> lock positions and start combat!
    if (!this.network.isConnected || allPeersReady) {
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

    // In Co-op mode, keep human peers' assigned hero slots strictly independent!
    const peerUnitIds = new Set<number>();
    if (this.isCoopMode()) {
      for (const peer of this.peerGuests.values()) {
        if (peer.unitId !== null) peerUnitIds.add(peer.unitId);
      }
      if (this.network.isConnected && this.network.isHost && peerUnitIds.has(target.id)) {
        return; // Don't hijack a connected teammate's hero!
      }
    }

    const mySquad = myTeam === 'player' ? this.playerUnits : this.enemyUnits;
    for (const u of mySquad) {
      if (peerUnitIds.has(u.id)) {
        u.isBot = false;
        continue;
      }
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

  private bindPeerHeroUnits(): void {
    if (!this.network.isHost) return;
    const isCoop = this.isCoopMode();

    // Always keep Host on P1 hero (Team Red)
    const p1 = this.playerUnits.find(u => u.playerSlot === 1 && u.isAlive)
      || this.playerUnits.find(u => u.isAlive)
      || null;
    if (p1) {
      if (isCoop) {
        p1.playerSlot = 1;
        p1.playerNick = this.localPlayerNick;
      }
      p1.isBot = false;
      this.input.selectedUnit = p1;
    }

    const humanRedIds = new Set<number>();
    if (p1) humanRedIds.add(p1.id);

    for (const [peerId, peer] of this.peerGuests.entries()) {
      peer.team = isCoop ? 'player' : 'enemy';
      if (isCoop) {
        let hero = this.playerUnits.find(u => u.playerSlot === peer.slot && u.isAlive)
          || this.playerUnits.find(u => u.isAlive && !humanRedIds.has(u.id))
          || null;
        if (!hero && this.totalLivingUnits < Game.MAX_GLOBAL_UNITS) {
          const spawnY = peer.slot === 2 ? 360 : 495;
          hero = new Unit(this.nextUnitId++, 'player', 210, spawnY);
          this.playerUnits.push(hero);
        }
        if (hero) {
          hero.playerSlot = peer.slot;
          hero.playerNick = peer.nick;
          hero.isBot = false;
          peer.unitId = hero.id;
          humanRedIds.add(hero.id);
        } else {
          peer.unitId = null;
        }
      } else {
        const guestGreen = this.enemyUnits.find(u => u.id === peer.unitId && u.isAlive)
          || this.enemyUnits.find(u => u.isAlive)
          || null;
        if (guestGreen) {
          peer.unitId = guestGreen.id;
          for (const eu of this.enemyUnits) {
            eu.isBot = eu !== guestGreen;
          }
        }
      }
      this.network.sendTo(peerId, {
        type: 'ASSIGN_SLOT',
        slot: peer.slot,
        team: peer.team,
        unitId: peer.unitId,
        players: this.coopLobbyPlayers
      });
    }

    // Any remaining allied Red bots stay AI-controlled
    for (const pu of this.playerUnits) {
      if (!humanRedIds.has(pu.id)) {
        pu.isBot = true;
        pu.difficulty = this.difficulty;
      }
    }

    this.rebuildCoopLobbyPlayers();

    // Send fresh ASSIGN_SLOT with full up-to-date lobby roster
    for (const [peerId, peer] of this.peerGuests.entries()) {
      this.network.sendTo(peerId, {
        type: 'ASSIGN_SLOT',
        slot: peer.slot,
        team: peer.team,
        unitId: peer.unitId,
        players: this.coopLobbyPlayers
      });
    }
  }

  private setupNetworkCallbacks(): void {
    this.network.onPeerConnected = (peerId: string) => {
      if (!this.network.isHost) return;
      const usedSlots = new Set(Array.from(this.peerGuests.values()).map(p => p.slot));
      const slot: 2 | 3 = usedSlots.has(2) ? 3 : 2;
      const team: Team = this.isCoopMode() ? 'player' : 'enemy';
      this.peerGuests.set(peerId, {
        slot,
        nick: `Гравець ${slot}`,
        team,
        unitId: null,
        ready: false,
        latestInput: null,
        pendingShoot: false,
        wasAiming: false,
        shotCooldown: 0,
        pendingAbilities: { buildWall: false, icePatch: false, boulder: false, thermos: false, burstShot: false }
      });

      this.bindPeerHeroUnits();
      this.network.send({
        type: 'LOBBY_UPDATE',
        roomCode: this.network.roomCode || '',
        mode: this.mode,
        difficulty: this.difficulty,
        mapId: this.currentMapId,
        guestConnected: true,
        coopPlayers: this.coopLobbyPlayers,
        coopBotCount: this.coopBotCount,
        coopStyle: this.coopStyle
      });
      this.broadcastStateSync();
    };

    this.network.onPeerDisconnected = (peerId: string) => {
      if (!this.network.isHost) return;
      const peer = this.peerGuests.get(peerId);
      if (peer && peer.unitId !== null) {
        const u = [...this.playerUnits, ...this.enemyUnits].find(unit => unit.id === peer.unitId);
        if (u) {
          u.isBot = true;
          u.difficulty = this.difficulty;
        }
      }
      this.peerGuests.delete(peerId);
      this.rebuildCoopLobbyPlayers();
      if (this.network.isConnected) {
        this.network.send({
          type: 'LOBBY_UPDATE',
          roomCode: this.network.roomCode || '',
          mode: this.mode,
          difficulty: this.difficulty,
          mapId: this.currentMapId,
          guestConnected: true,
          coopPlayers: this.coopLobbyPlayers,
          coopBotCount: this.coopBotCount,
          coopStyle: this.coopStyle
        });
        this.broadcastStateSync();
      }
    };

    this.network.onConnected = (role) => {
      // Strictly disable/hide Singleplayer Pause during P2P multiplayer to prevent desync
      this.setPaused(false);
      if (role === 'guest') {
        this.updateNetworkBadge('🤝 P2P Guest');
        this.input.allowedTeam = this.getLocalTeam();
        // Announce our nickname to Host immediately so Host labels our Co-op hero!
        this.network.send({ type: 'PLAYER_HELLO', nick: this.localPlayerNick });
      } else {
        this.localPlayerSlot = 1;
        this.input.allowedTeam = 'player';
        const totalPlayers = 1 + this.peerGuests.size;
        this.updateNetworkBadge(`👑 Host (${totalPlayers}P)`);
        this.bindPeerHeroUnits();
        this.broadcastStateSync();
      }
      this.updateHUD();
    };

    this.network.onDisconnected = () => {
      this.localPlayerSlot = 1;
      this.input.allowedTeam = 'player';
      this.peerGuests.clear();
      for (const eu of this.enemyUnits) {
        eu.isBot = true;
        eu.difficulty = this.difficulty;
      }
      const redUnit = this.playerUnits.find(u => u.isAlive) || null;
      if (redUnit) this.selectControlledUnit(redUnit);
      this.rebuildCoopLobbyPlayers();
      this.updateNetworkBadge('Solo');
      this.syncPauseUI();
      this.updateHUD();
    };

    this.network.onMessage = (msg: NetworkMessage, peerId: string) => {
      this.handleNetworkMessage(msg, peerId);
    };
  }

  private handleNetworkMessage(msg: NetworkMessage, peerId: string = 'guest-0'): void {
    if (this.network.isHost) {
      let peer = this.peerGuests.get(peerId);
      if (!peer) {
        const usedSlots = new Set(Array.from(this.peerGuests.values()).map(p => p.slot));
        const slot: 2 | 3 = usedSlots.has(2) ? 3 : 2;
        peer = {
          slot,
          nick: `Гравець ${slot}`,
          team: this.isCoopMode() ? 'player' : 'enemy',
          unitId: null,
          ready: false,
          latestInput: null,
          pendingShoot: false,
          wasAiming: false,
          shotCooldown: 0,
          pendingAbilities: { buildWall: false, icePatch: false, boulder: false, thermos: false, burstShot: false }
        };
        this.peerGuests.set(peerId, peer);
      }

      const peerTeam: Team = this.isCoopMode() ? 'player' : 'enemy';
      peer.team = peerTeam;
      const peerSquad = peerTeam === 'player' ? this.playerUnits : this.enemyUnits;

      switch (msg.type) {
        case 'PLAYER_HELLO': {
          const cleanNick = (msg.nick || `Гравець ${peer.slot}`).trim().slice(0, 18) || `Гравець ${peer.slot}`;
          peer.nick = cleanNick;
          if (peer.unitId !== null) {
            const hero = this.playerUnits.find(u => u.id === peer.unitId);
            if (hero) hero.playerNick = cleanNick;
          }
          this.bindPeerHeroUnits();
          this.network.send({
            type: 'LOBBY_UPDATE',
            roomCode: this.network.roomCode || '',
            mode: this.mode,
            difficulty: this.difficulty,
            mapId: this.currentMapId,
            guestConnected: true,
            coopPlayers: this.coopLobbyPlayers,
            coopBotCount: this.coopBotCount,
            coopStyle: this.coopStyle
          });
          this.broadcastStateSync();
          break;
        }
        case 'GUEST_INPUT': {
          peer.latestInput = {
            selectedUnitId: msg.selectedUnitId,
            keys: msg.keys,
            aim: msg.aim,
            abilities: msg.abilities
          };
          if (!this.isCoopMode() && msg.selectedUnitId !== null) {
            peer.unitId = msg.selectedUnitId;
          }
          if (msg.aim.isShooting) {
            peer.pendingShoot = true;
          }
          if (msg.abilities) {
            if (msg.abilities.buildWall) peer.pendingAbilities.buildWall = true;
            if (msg.abilities.icePatch) peer.pendingAbilities.icePatch = true;
            if (msg.abilities.boulder) peer.pendingAbilities.boulder = true;
            if (msg.abilities.thermos) peer.pendingAbilities.thermos = true;
            if (msg.abilities.burstShot) peer.pendingAbilities.burstShot = true;
          }
          break;
        }
        case 'INPUT_MOVE': {
          if (this.matchPhase !== 'combat') break;
          const u = peerSquad.find(unit => unit.id === msg.unitId && unit.team === peerTeam);
          if (u) u.moveTo(msg.tx, msg.ty);
          break;
        }
        case 'INPUT_PLACE_UNIT': {
          if (this.matchPhase !== 'placement') break;
          const u = peerSquad.find(unit => unit.id === msg.unitId && unit.team === peerTeam);
          if (u) {
            const clamped = this.clampToPlacementBounds(peerTeam, msg.x, msg.y);
            u.setPosition(clamped.x, clamped.y);
          }
          break;
        }
        case 'INPUT_SELECT_UNIT': {
          if (this.isCoopMode()) break; // In Co-op each player owns their dedicated colored hero slot!
          const target = peerSquad.find(unit => unit.id === msg.unitId && unit.team === peerTeam && unit.isAlive);
          if (target) {
            peer.unitId = target.id;
            for (const u of peerSquad) {
              u.isBot = u !== target;
              if (u.isBot) u.difficulty = this.difficulty;
            }
          }
          break;
        }
        case 'INPUT_QUICK_THROW': {
          if (this.matchPhase !== 'combat') break;
          const u = peerSquad.find(unit => unit.id === msg.unitId && unit.team === peerTeam);
          if (u && u.canAct) {
            this.executeThrow(u, msg.aimX, msg.aimY, 0.55, u.activePowerup, false);
          }
          break;
        }
        case 'INPUT_START_CHARGE': {
          if (this.matchPhase !== 'combat') break;
          const u = peerSquad.find(unit => unit.id === msg.unitId && unit.team === peerTeam);
          if (u) u.startCharge({ x: msg.aimX, y: msg.aimY });
          break;
        }
        case 'INPUT_UPDATE_CHARGE': {
          if (this.matchPhase !== 'combat') break;
          const u = peerSquad.find(unit => unit.id === msg.unitId && unit.team === peerTeam);
          if (u) u.updateCharge({ x: msg.aimX, y: msg.aimY }, 0.016);
          break;
        }
        case 'INPUT_RELEASE_THROW': {
          if (this.matchPhase !== 'combat') break;
          const u = peerSquad.find(unit => unit.id === msg.unitId && unit.team === peerTeam);
          if (u) {
            const release = u.releaseCharge();
            if (release) {
              this.executeThrow(u, release.targetPos.x, release.targetPos.y, release.power, release.powerup, true);
            }
          }
          break;
        }
        case 'PLAYER_READY': {
          peer.ready = true;
          this.guestReady = Array.from(this.peerGuests.values()).every(p => p.ready);
          this.rebuildCoopLobbyPlayers();
          if (this.hostReady && this.guestReady && this.matchPhase === 'placement') {
            this.startCombatPhase();
          }
          this.broadcastStateSync();
          break;
        }
        case 'RESTART_MATCH': {
          this.resetGame();
          this.network.send({ type: 'RESTART_MATCH' });
          break;
        }
      }
    } else {
      // Guest receives authoritative state sync & slot assignments from Host
      switch (msg.type) {
        case 'ASSIGN_SLOT': {
          this.localPlayerSlot = msg.slot;
          this.input.allowedTeam = msg.team;
          this.coopLobbyPlayers = msg.players;
          this.onLobbyPlayersChange?.(msg.players);
          if (msg.unitId !== null) {
            const squad = msg.team === 'player' ? this.playerUnits : this.enemyUnits;
            const assigned = squad.find(u => u.id === msg.unitId && u.isAlive);
            if (assigned) this.input.selectedUnit = assigned;
          }
          this.updateNetworkBadge(msg.team === 'player' ? `🤝 P${msg.slot} (Кооп)` : '🟢 Guest');
          break;
        }
        case 'STATE_SYNC': {
          this.applyStateSync(msg.state);
          break;
        }
        case 'START_MATCH': {
          this.mode = msg.mode;
          this.difficulty = msg.difficulty;
          this.currentMapId = msg.mapId;
          if (msg.coopBotCount) this.coopBotCount = msg.coopBotCount;
          if (msg.coopStyle) this.coopStyle = msg.coopStyle;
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
          if (msg.coopBotCount) this.coopBotCount = msg.coopBotCount;
          if (msg.coopStyle) this.coopStyle = msg.coopStyle;
          if (msg.coopPlayers) {
            this.coopLobbyPlayers = msg.coopPlayers;
            this.onLobbyPlayersChange?.(msg.coopPlayers);
          }
          this.input.allowedTeam = this.getLocalTeam();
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
    this.input.allowedTeam = this.getLocalTeam();
    if (state.coopBotCount !== undefined) this.coopBotCount = state.coopBotCount;
    if (state.coopStyle !== undefined) this.coopStyle = state.coopStyle;
    if (state.fortressWave !== undefined) this.fortressWave = state.fortressWave;
    if (state.fortressReserveCharge !== undefined) this.fortressReserveCharge = state.fortressReserveCharge;
    if (state.coopPlayers) {
      this.coopLobbyPlayers = state.coopPlayers;
      this.onLobbyPlayersChange?.(state.coopPlayers);
    }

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
      if (uData.hasHat !== undefined) u.hasHat = uData.hasHat;
      if (uData.bootsCount !== undefined) u.bootsCount = uData.bootsCount;
      if (uData.isCrawling !== undefined) u.isCrawling = uData.isCrawling;
      if (uData.isTripped !== undefined) u.isTripped = uData.isTripped;
      if (uData.flightZ !== undefined) u.flightZ = uData.flightZ;
      if (uData.flightAngle !== undefined) u.flightAngle = uData.flightAngle;
      if (uData.isShielding !== undefined) u.isShielding = uData.isShielding;
      if (uData.isCrouching !== undefined) u.isCrouching = uData.isCrouching;
      if (uData.shieldAimAngle !== undefined) u.shieldAimAngle = uData.shieldAimAngle;
      if (uData.sledShieldHp !== undefined) u.sledShieldHp = uData.sledShieldHp;
      if (uData.sledShieldCooldown !== undefined) u.sledShieldCooldown = uData.sledShieldCooldown;
      if (uData.buildWallProgress !== undefined) {
        u.buildWallTimer = uData.buildWallProgress > 0 ? u.buildWallDuration * (1 - uData.buildWallProgress) : 0;
      }
      if (uData.isSlipping !== undefined) u.slipTimer = uData.isSlipping ? 0.5 : 0;
      if (uData.frostBlindTimer !== undefined) u.frostBlindTimer = uData.frostBlindTimer;
      if (uData.faceWashTimer !== undefined) u.faceWashTimer = uData.faceWashTimer;
      if (uData.hasEarmuffBuff !== undefined) u.hasEarmuffBuff = uData.hasEarmuffBuff;
      if (uData.boulderCooldown !== undefined) u.boulderCooldown = uData.boulderCooldown;
      if (uData.icePatchCooldown !== undefined) u.icePatchCooldown = uData.icePatchCooldown;
      if (uData.thermosCooldown !== undefined) u.thermosCooldown = uData.thermosCooldown;
      if (uData.legInjuryTimer !== undefined) u.legInjuryTimer = uData.legInjuryTimer;
      if (uData.armInjuryTimer !== undefined) u.armInjuryTimer = uData.armInjuryTimer;
      u.playerSlot = uData.playerSlot;
      u.playerNick = uData.playerNick;

      // Preserve smooth local RMB charging arc on Guest's own controlled unit (Team Red in Co-op, Team Green in Vs)
      const myTeam = this.getLocalTeam();
      const preserveLocalAim =
        u === this.input.selectedUnit &&
        u.team === myTeam &&
        this.input.isChargingRMB &&
        u.isAlive &&
        u.stunTimer <= 0;

      if (!preserveLocalAim) {
        u.state = uData.state;
        u.facing = uData.facing;
        u.chargePower = uData.chargePower;
      }
    }

    // Strictly guarantee Guest always stays locked to their own team/hero slot!
    const myLocalTeam = this.getLocalTeam();
    const mySquad = myLocalTeam === 'player' ? this.playerUnits : this.enemyUnits;
    const curSel = this.input.selectedUnit;
    if (this.isCoopMode()) {
      const slotHero = this.playerUnits.find(u => u.playerSlot === this.localPlayerSlot && u.isAlive);
      if (slotHero && curSel !== slotHero) {
        this.input.selectedUnit = slotHero;
        this.sendGuestInputPacket();
      } else if (!slotHero && (!curSel || !curSel.isAlive || curSel.team !== 'player')) {
        this.input.selectedUnit = this.playerUnits.find(u => u.isAlive) || null;
      }
    } else if (
      !curSel ||
      !curSel.isAlive ||
      curSel.team !== myLocalTeam ||
      !mySquad.includes(curSel)
    ) {
      const nextUnit =
        mySquad.find(u => u.isAlive && !u.isBot) ||
        mySquad.find(u => u.isAlive) ||
        null;
      this.input.selectedUnit = nextUnit;
      if (nextUnit) {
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

    // Synchronize Funny Hazards & Medic Entities
    if (state.droppedBoots) this.droppedBoots = state.droppedBoots.map(b => ({ ...b }));
    if (state.campfires) this.campfires = state.campfires.map(c => ({ ...c }));
    if (state.catapults) this.catapults = state.catapults.map(c => ({ ...c }));
    if (state.snowDrifts) this.snowDrifts = state.snowDrifts.map(d => ({ ...d }));
    if (state.thermoses) {
      this.thermoses = state.thermoses.map(thData => {
        const th = new ThermosProjectile(thData.id, thData.cx, thData.groundY, thData.cx, thData.groundY, 0, thData.ownerTeam);
        th.cx = thData.cx;
        th.cy = thData.cy;
        th.cz = thData.cz;
        th.groundY = thData.groundY;
        th.dead = thData.dead;
        return th;
      });
    }

    // Synchronize Defensive Structures, Movable Sled-Shields, Ice Patches & Rolling Boulders
    if (state.playerWalls) this.playerWalls = state.playerWalls.map(w => ({ ...w }));
    if (state.movableShields) this.movableShields = state.movableShields.map(s => ({ ...s }));
    if (state.icePatches) this.icePatches = state.icePatches.map(p => ({ ...p }));
    if (state.iceBoulders) {
      this.iceBoulders = state.iceBoulders.map(b => ({ ...b, hitUnitIds: new Set<number>() }));
    }

    // Check game over banner on guest
    if (state.gameOver) {
      const winnerTeam = state.winner === 'player' ? 'player' : 'enemy';
      const isVictory = winnerTeam === 'enemy'; // Guest is 'enemy' (Green) team
      const title = winnerTeam === 'player' ? 'Червоні Перемогли!' : 'Зелені Перемогли!';
      const desc = isVictory
        ? 'Ваша команда Зелених перемогла команду Хоста!'
        : 'Команда Червоних перемогла у цьому бою.';
      this.showStatusBanner(isVictory, title, desc);
    }

    this.updateHUD();
  }

  public resetGame(): void {
    this.isGameOver = false;
    this.isPaused = false;
    this.input.isPaused = false;
    this.syncPauseUI();
    this.snowballs = [];
    this.powerups = [];
    this.fallenUnits = [];
    this.droppedBoots = [];
    this.thermoses = [];
    this.playerWalls = [];
    this.movableShields = [];
    this.icePatches = [];
    this.iceBoulders = [];
    this.activeControlledNest = null;
    this.fortressWave = 1;
    this.fortressWaveTimer = 14.0;
    this.fortressReserveCharge = 0;
    this.fortressReserveTooltipTimer = 0;
    this.fortressGateFlashTimer = 0;
    this.turretMicroShake = 0;
    this.assets.footsteps = [];
    this.assets.snowSplashes = [];
    this.assets.flyingDebris = [];
    this.powerupSpawnTimer = 8;
    this.botAI.reset();
    this.avalanche.reset();

    // Permanent Stationary Base Bonfires (2 per team base: +4 HP/sec aura + instant warmth/boot recovery)
    // Projectile bonfires are completely removed!
    this.campfires = [
      { id: 1, x: 74,   y: 215, team: 'player', life: 9999, maxLife: 9999, radius: 98, isPermanent: true },
      { id: 2, x: 74,   y: 505, team: 'player', life: 9999, maxLife: 9999, radius: 98, isPermanent: true },
      { id: 3, x: 1206, y: 215, team: 'enemy',  life: 9999, maxLife: 9999, radius: 98, isPermanent: true },
      { id: 4, x: 1206, y: 505, team: 'enemy',  life: 9999, maxLife: 9999, radius: 98, isPermanent: true }
    ];

    // 4 Deep Snow Drift hazard patches in No Man's Land (slows speed + 5% trip or lost-boot chance!)
    this.snowDrifts = [
      { id: 1, x: 475, y: 275, rx: 64, ry: 34 },
      { id: 2, x: 805, y: 275, rx: 64, ry: 34 },
      { id: 3, x: 475, y: 455, rx: 64, ry: 34 },
      { id: 4, x: 805, y: 455, rx: 64, ry: 34 }
    ];

    // 2 Wooden Snow Catapults (1 on each team's side, launches fighters across the battlefield!)
    this.catapults = [
      { id: 1, team: 'player', x: 278, y: 618, targetX: 930, targetY: 245, cooldown: 0, armAngle: 0 },
      { id: 2, team: 'enemy',  x: 1002, y: 618, targetX: 350, targetY: 245, cooldown: 0, armAngle: 0 }
    ];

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
    this.guestPendingShoot = false;
    this.guestShotCooldown = 0;
    for (const peer of this.peerGuests.values()) {
      peer.ready = false;
      peer.latestInput = null;
      peer.pendingShoot = false;
      peer.wasAiming = false;
    }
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

      // 10 vs 10 Squads: 2 Engineers, 1 Combat Medic, 5 Riflemen, 2 Raiders (scaled for 1280x720)
      this.playerUnits = [
        new Unit(1, 'player', 142, 165),
        new Unit(2, 'player', 142, 360),
        new Unit(3, 'player', 142, 555),
        new Unit(4, 'player', 192, 120),
        new Unit(5, 'player', 192, 235),
        new Unit(6, 'player', 192, 360),
        new Unit(7, 'player', 192, 485),
        new Unit(8, 'player', 192, 600),
        new Unit(9, 'player', 155, 275),
        new Unit(10, 'player', 155, 445)
      ];

      this.playerUnits.forEach((u, i) => {
        u.isBot = (i !== 5); // Unit 6 (index 5) is human player!
        u.difficulty = this.difficulty;
        if (i === 2) {
          u.role = 'medic';
        } else if (i < 3) {
          u.role = 'engineer';
        } else if (i < 8) {
          u.role = 'rifleman';
        } else {
          u.role = 'raider';
          u.baseSpeed = 175;
          u.speed = 175;
        }
      });

      this.enemyUnits = [
        new Unit(11, 'enemy', 1138, 165),
        new Unit(12, 'enemy', 1138, 360),
        new Unit(13, 'enemy', 1138, 555),
        new Unit(14, 'enemy', 1088, 120),
        new Unit(15, 'enemy', 1088, 235),
        new Unit(16, 'enemy', 1088, 360),
        new Unit(17, 'enemy', 1088, 485),
        new Unit(18, 'enemy', 1088, 600),
        new Unit(19, 'enemy', 1125, 275),
        new Unit(20, 'enemy', 1125, 445)
      ];

      this.enemyUnits.forEach((u, i) => {
        u.isBot = true;
        u.difficulty = this.difficulty;
        if (i === 2) {
          u.role = 'medic';
        } else if (i < 3) {
          u.role = 'engineer';
        } else if (i < 8) {
          u.role = 'rifleman';
        } else {
          u.role = 'raider';
          u.baseSpeed = 175;
          u.speed = 175;
        }
      });

      // Segmented Snow Barriers along parapets (wide >=65px gaps for smooth pathfinding & MG mounts)
      this.snowBarriers = [
        new SnowBarrier(1, 'player', 218, 72, 22, 95, 8),
        new SnowBarrier(2, 'player', 218, 242, 22, 115, 8),
        new SnowBarrier(3, 'player', 218, 385, 22, 100, 8),
        new SnowBarrier(4, 'player', 218, 560, 22, 95, 8),

        new SnowBarrier(5, 'enemy', 1040, 72, 22, 95, 8),
        new SnowBarrier(6, 'enemy', 1040, 242, 22, 115, 8),
        new SnowBarrier(7, 'enemy', 1040, 385, 22, 100, 8),
        new SnowBarrier(8, 'enemy', 1040, 560, 22, 95, 8)
      ];

      // Barbwire in No Man's Land
      this.barbwires = [
        new Barbwire(1, 395, 110, 24, 120),
        new Barbwire(2, 395, 490, 24, 120),
        new Barbwire(3, 861, 110, 24, 120),
        new Barbwire(4, 861, 490, 24, 120)
      ];

      // Machine Gun Nests mounted directly on parapet rims
      this.machineGunNests = [
        new MachineGunNest(1, 'player', 232, 205),
        new MachineGunNest(2, 'player', 232, 520),
        new MachineGunNest(3, 'enemy',  1048, 205),
        new MachineGunNest(4, 'enemy',  1048, 520)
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
      this.playerCannon = new SnowCannon(1, 'player', 85, 360);
      this.enemyCannon  = new SnowCannon(2, 'enemy', 1195, 360);
      this.defenseDirector.reset();
      this.mortarSnowballs = [];
      this.nextMortarId = 1;
      this.nextUnitId = 25;

      this.playerUnits = [
        new Unit(1, 'player', 415, 170),
        new Unit(2, 'player', 440, 290),
        new Unit(3, 'player', 440, 430),
        new Unit(4, 'player', 415, 550),
        new Unit(5, 'player', 290, 155),
        new Unit(6, 'player', 290, 290),
        new Unit(7, 'player', 290, 430),
        new Unit(8, 'player', 290, 565),
        new Unit(9, 'player', 145, 250),
        new Unit(10, 'player', 145, 470)
      ];

      this.playerUnits.forEach((u, i) => {
        u.isBot = (i !== 1);
        u.difficulty = this.difficulty;
        if (i === 9) {
          u.role = 'medic';
        } else if (i < 4) {
          u.role = 'vanguard';
        } else if (i < 8) {
          u.role = 'guardian';
          u.maxHp = 130;
          u.hp = 130;
        } else {
          u.role = 'sniper';
        }
      });

      this.enemyUnits = [
        new Unit(11, 'enemy', 865, 170),
        new Unit(12, 'enemy', 840, 290),
        new Unit(13, 'enemy', 840, 430),
        new Unit(14, 'enemy', 865, 550),
        new Unit(15, 'enemy', 990, 155),
        new Unit(16, 'enemy', 990, 290),
        new Unit(17, 'enemy', 990, 430),
        new Unit(18, 'enemy', 990, 565),
        new Unit(19, 'enemy', 1135, 250),
        new Unit(20, 'enemy', 1135, 470)
      ];

      this.enemyUnits.forEach((u, i) => {
        u.isBot = true;
        u.difficulty = this.difficulty;
        if (i === 9) {
          u.role = 'medic';
        } else if (i < 4) {
          u.role = 'vanguard';
        } else if (i < 8) {
          u.role = 'guardian';
          u.maxHp = 130;
          u.hp = 130;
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
      this.hordeDirector.reset();
      this.nextUnitId = 10;
      this.playerUnits = [
        new Unit(1, 'player', 155, 210),
        new Unit(2, 'player', 155, 360),
        new Unit(3, 'player', 155, 510)
      ];
      this.playerUnits[0].isBot = true;
      this.playerUnits[0].difficulty = this.difficulty;
      this.playerUnits[1].isBot = false;
      this.playerUnits[2].isBot = true;
      this.playerUnits[2].role = 'medic';
      this.playerUnits[2].difficulty = this.difficulty;
      this.enemyUnits = [];

      if (this.hordeHUDEl) this.hordeHUDEl.classList.remove('hidden');
    } else if (this.mode === 'fortress_defense') {
      // === ОБОРОНА ФОРТЕЦІ (DEFENSE): Snow Fortress + 2 Mountable Snow-Gatling Turrets vs Enemy Waves ===
      this.playerCannon = null;
      this.enemyCannon = null;
      this.mortarSnowballs = [];
      this.barbwires = [];
      this.fallenUnits = [];
      this.fortressWave = 1;
      this.fortressWaveTimer = 13.0;
      this.nextUnitId = 40;

      // Fortified Snow Fortress Wall Ramparts on Left Side
      this.snowBarriers = [
        new SnowBarrier(1, 'player', 310, 72, 24, 118, 12),
        new SnowBarrier(2, 'player', 310, 260, 24, 198, 14),
        new SnowBarrier(3, 'player', 310, 528, 24, 120, 12)
      ];

      // 2 Mountable Stationary Snow-Gatling Turrets (10 mini-snowballs/sec + Heat Meter!)
      const g1 = new MachineGunNest(1, 'player', 342, 224);
      g1.isGatlingTurret = true;
      const g2 = new MachineGunNest(2, 'player', 342, 496);
      g2.isGatlingTurret = true;
      this.machineGunNests = [g1, g2];

      // 4 Defenders inside the fortress (Player + Guardian + Smart Auto-Turret Gunner on g2 + Medic)
      const g2Slot = g2.getGunnerSlot();
      this.playerUnits = [
        new Unit(1, 'player', 240, 224),
        new Unit(2, 'player', 210, 360),
        new Unit(3, 'player', g2Slot.x, g2Slot.y),
        new Unit(4, 'player', 148, 360)
      ];
      this.playerUnits[0].isBot = false;
      this.playerUnits[1].isBot = true;
      this.playerUnits[1].difficulty = this.difficulty;
      this.playerUnits[1].role = 'guardian';
      this.playerUnits[2].isBot = true;
      this.playerUnits[2].difficulty = this.difficulty;
      this.playerUnits[2].role = 'rifleman';
      this.playerUnits[3].isBot = true;
      this.playerUnits[3].difficulty = this.difficulty;
      this.playerUnits[3].role = 'medic';

      // Initial Wave 1 of Attacking Bots
      this.enemyUnits = [];
      this.spawnFortressWave(1);

      if (this.hordeHUDEl) this.hordeHUDEl.classList.add('hidden');
      if (this.defenseHUDEl) this.defenseHUDEl.classList.add('hidden');
      if (this.trenchHUDEl) this.trenchHUDEl.classList.remove('hidden');
      if (this.btnMGControlEl) {
        this.btnMGControlEl.textContent = '🔫 Кулемет [G]';
        this.btnMGControlEl.className = 'ui-btn primary-btn';
      }
    } else if (this.mode === 'assault') {
      // === ШТУРМ (ASSAULT): Attackers with Movable Sled-Shields vs Fortified Bot Bunkers ===
      this.playerCannon = null;
      this.enemyCannon = null;
      this.mortarSnowballs = [];
      this.barbwires = [];
      this.fallenUnits = [];
      this.nextUnitId = 40;

      // Fortified Enemy Bot Bunkers on Right Side
      this.snowBarriers = [
        new SnowBarrier(1, 'enemy', 920, 88, 26, 132, 10),
        new SnowBarrier(2, 'enemy', 920, 294, 26, 132, 10),
        new SnowBarrier(3, 'enemy', 920, 500, 26, 132, 10)
      ];
      const enemyGatling = new MachineGunNest(10, 'enemy', 900, 360);
      enemyGatling.isGatlingTurret = true;
      this.machineGunNests = [enemyGatling];

      // 2 Heavy Movable Sled-Shields (Mobile Cover pushed forward by advancing attackers!)
      this.movableShields = [
        { id: 1, team: 'player', x: 280, y: 205, width: 26, height: 84, hp: 140, maxHp: 140, destroyed: false },
        { id: 2, team: 'player', x: 280, y: 430, width: 26, height: 84, hp: 140, maxHp: 140, destroyed: false }
      ];

      // 5 Attackers (Player + 3 Raiders/Flankers + 1 Medic)
      this.playerUnits = [
        new Unit(1, 'player', 210, 245),
        new Unit(2, 'player', 195, 360),
        new Unit(3, 'player', 210, 475),
        new Unit(4, 'player', 145, 295),
        new Unit(5, 'player', 145, 425)
      ];
      this.playerUnits.forEach((u, i) => {
        u.isBot = i !== 0;
        u.difficulty = this.difficulty;
        if (i === 4) u.role = 'medic';
        else if (i > 0) u.role = i === 2 ? 'flanker' : 'rusher';
      });

      // 5 Fortified Bot Bunker Defenders
      this.enemyUnits = [
        new Unit(11, 'enemy', 990, 155),
        new Unit(12, 'enemy', 990, 360),
        new Unit(13, 'enemy', 990, 565),
        new Unit(14, 'enemy', 1070, 260),
        new Unit(15, 'enemy', 1070, 460)
      ];
      this.enemyUnits.forEach((u, i) => {
        u.isBot = true;
        u.difficulty = this.difficulty;
        if (i === 4) u.role = 'medic';
        else if (i < 3) { u.role = 'guardian'; u.maxHp = 115; u.hp = 115; }
        else u.role = 'sniper';
      });

      if (this.hordeHUDEl) this.hordeHUDEl.classList.add('hidden');
      if (this.defenseHUDEl) this.defenseHUDEl.classList.add('hidden');
      if (this.trenchHUDEl) this.trenchHUDEl.classList.add('hidden');
    } else if (this.mode === 'coop2' || this.mode === 'coop3') {
      // === КООП 2 / 3 ПРОТИ БОТІВ (CO-OP VS BOTS): 2-3 Human Heroes (Team Red) vs Enemy Bot Squad or Waves ===
      this.playerCannon = null;
      this.enemyCannon = null;
      this.mortarSnowballs = [];
      this.barbwires = [];
      this.machineGunNests = [];
      this.fallenUnits = [];
      this.fortressWave = 1;
      this.fortressWaveTimer = 14.0;
      this.nextUnitId = 40;

      // Snow cover ramparts along the allied line
      this.snowBarriers = this.coopStyle === 'waves'
        ? [
            new SnowBarrier(1, 'player', 295, 76, 22, 120, 12),
            new SnowBarrier(2, 'player', 295, 265, 22, 190, 14),
            new SnowBarrier(3, 'player', 295, 524, 22, 120, 12)
          ]
        : [
            new SnowBarrier(1, 'player', 228, 120, 20, 110, 8),
            new SnowBarrier(2, 'player', 228, 310, 20, 110, 8),
            new SnowBarrier(3, 'player', 228, 495, 20, 110, 8)
          ];

      const is3p = this.mode === 'coop3';
      const p1 = new Unit(1, 'player', 190, is3p ? 205 : 260);
      p1.playerSlot = 1;
      p1.playerNick = this.localPlayerNick;
      p1.isBot = false;

      const p2 = new Unit(2, 'player', 190, is3p ? 360 : 460);
      p2.playerSlot = 2;
      p2.playerNick = 'Гравець 2';
      p2.isBot = true;
      p2.difficulty = this.difficulty;

      if (is3p) {
        const p3 = new Unit(3, 'player', 190, 515);
        p3.playerSlot = 3;
        p3.playerNick = 'Гравець 3';
        p3.isBot = true;
        p3.difficulty = this.difficulty;
        this.playerUnits = [p1, p2, p3];
      } else {
        const allyMedic = new Unit(3, 'player', 128, 360);
        allyMedic.isBot = true;
        allyMedic.role = 'medic';
        allyMedic.difficulty = this.difficulty;
        this.playerUnits = [p1, p2, allyMedic];
      }

      // Enemy bots: either escalating Waves (5 waves) OR configurable Bot Squad (6 / 10 / 15, capped at 60 total)
      this.enemyUnits = [];
      if (this.coopStyle === 'waves') {
        this.spawnFortressWave(1);
      } else {
        const maxEnemies = Math.max(1, Game.MAX_GLOBAL_UNITS - this.playerUnits.length);
        const enemyTotal = Math.min(this.coopBotCount, maxEnemies);
        this.enemyUnits = this.spawnSquadFormation('enemy', enemyTotal, 11);
      }

      if (this.network.isConnected && this.network.isHost) {
        this.bindPeerHeroUnits();
      } else {
        this.rebuildCoopLobbyPlayers();
      }

      if (this.hordeHUDEl) this.hordeHUDEl.classList.add('hidden');
      if (this.defenseHUDEl) this.defenseHUDEl.classList.add('hidden');
      if (this.trenchHUDEl) this.trenchHUDEl.classList.add('hidden');
    } else if (this.mode === 'duel') {
      this.snowBarriers = [];
      this.barbwires = [];
      this.machineGunNests = [];
      this.playerUnits = [new Unit(1, 'player', 165, 360)];
      this.enemyUnits  = [new Unit(2, 'enemy', 1115, 360)];

      this.playerUnits[0].isBot = false;
      this.enemyUnits[0].isBot = !(this.network.isConnected);
      this.enemyUnits[0].difficulty = this.difficulty;
      if (this.hordeHUDEl) this.hordeHUDEl.classList.add('hidden');
      if (this.defenseHUDEl) this.defenseHUDEl.classList.add('hidden');
      if (this.trenchHUDEl) this.trenchHUDEl.classList.add('hidden');
    } else {
      // === CONFIGURABLE SQUAD BATTLE + TRENCHES + COMBAT MEDICS (1280x720) ===
      this.playerCannon = null;
      this.enemyCannon = null;
      this.mortarSnowballs = [];
      this.barbwires = [];
      this.machineGunNests = [];
      this.fallenUnits = [];
      this.spawnTimer = 8.0;

      // Parapets / Snow Barriers along trenches with >= 68px gaps
      this.snowBarriers = [
        new SnowBarrier(1, 'player', 222, 82, 20, 96, 6),
        new SnowBarrier(2, 'player', 222, 248, 20, 108, 6),
        new SnowBarrier(3, 'player', 222, 426, 20, 96, 6),
        new SnowBarrier(4, 'player', 222, 590, 20, 72, 6),

        new SnowBarrier(5, 'enemy', 1038, 82, 20, 96, 6),
        new SnowBarrier(6, 'enemy', 1038, 248, 20, 108, 6),
        new SnowBarrier(7, 'enemy', 1038, 426, 20, 96, 6),
        new SnowBarrier(8, 'enemy', 1038, 590, 20, 72, 6)
      ];

      const { allies: alliesCount, enemies: enemiesCount } = this.getSquadCounts();
      this.playerUnits = this.spawnSquadFormation('player', alliesCount, 1);
      this.enemyUnits = this.spawnSquadFormation('enemy', enemiesCount, alliesCount + 1);
      this.nextUnitId = alliesCount + enemiesCount + 10;

      // Select human-controlled Red unit (middle of first column) & Medics
      const humanRedIdx = Math.min(Math.floor(alliesCount / 2), this.playerUnits.length - 1);
      const redMedicStep = alliesCount <= 5 ? alliesCount : Math.max(6, Math.floor(alliesCount / 3));
      this.playerUnits.forEach((u, i) => {
        u.isBot = i !== humanRedIdx;
        u.difficulty = this.difficulty;
        u.swarmThrowTimer = 0.5 + Math.random() * 2.0; // Staggered jitter
        if (i !== humanRedIdx && (i === this.playerUnits.length - 1 || (alliesCount >= 10 && i % redMedicStep === 0))) {
          u.role = 'medic';
        }
      });

      // Green squad: human guest unit if connected, plus Combat Medics & staggered swarm timers
      const humanGreenIdx = Math.min(Math.floor(enemiesCount / 2), this.enemyUnits.length - 1);
      const greenMedicStep = enemiesCount <= 5 ? enemiesCount : Math.max(12, Math.floor(enemiesCount / 4));
      this.enemyUnits.forEach((u, i) => {
        u.isBot = !(this.network.isConnected && i === humanGreenIdx);
        u.difficulty = this.difficulty;
        u.swarmThrowTimer = 0.5 + Math.random() * 2.0; // Stagger large-squad throws to prevent simultaneous barrage!
        if (i !== humanGreenIdx && (i === this.enemyUnits.length - 1 || (enemiesCount >= 10 && i % greenMedicStep === 0))) {
          u.role = 'medic';
        }
      });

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

      // If Host is in a P2P match, re-bind connected Co-op / Vs peer heroes cleanly
      if (this.network.isConnected && this.network.isHost) {
        this.bindPeerHeroUnits();
      }
    }

    this.updateHUD();
    this.syncDropdowns();

    // Immediately sync new squad layout & placement phase to Guest in P2P
    if (this.network.isConnected && this.network.isHost) {
      this.broadcastStateSync();
    }
  }

  /**
   * Returns active squad sizes based on Battle Size Preset (Classic 3v3, Platoon 10v10, Custom capped at 60 total units)
   */
  public getSquadCounts(): { allies: number; enemies: number } {
    switch (this.battleSizePreset) {
      case 'classic':
        return { allies: 3, enemies: 3 };
      case 'platoon':
        return { allies: 10, enemies: 10 };
      case 'custom': {
        const allies = Math.max(1, Math.min(30, Math.round(this.customAlliesCount)));
        const maxEnemies = Math.max(1, Game.MAX_GLOBAL_UNITS - allies);
        const enemies = Math.max(1, Math.min(maxEnemies, Math.round(this.customEnemiesCount)));
        return { allies, enemies };
      }
    }
  }

  public setBattleSize(preset: BattleSizePreset, allies?: number, enemies?: number): void {
    this.battleSizePreset = preset;
    if (allies !== undefined) this.customAlliesCount = Math.max(1, Math.min(30, Math.round(allies)));
    if (enemies !== undefined) {
      const maxEnemies = Math.max(1, Game.MAX_GLOBAL_UNITS - this.customAlliesCount);
      this.customEnemiesCount = Math.max(1, Math.min(maxEnemies, Math.round(enemies)));
    }
    if (this.mode !== 'solo' && this.mode !== 'team') {
      this.mode = 'solo';
    }
    this.resetGame();
  }

  /**
   * Spawns squad counts (up to global 60-unit cap) in neat staggered multi-column formations without clumping
   */
  private spawnSquadFormation(team: Team, count: number, startId: number): Unit[] {
    const units: Unit[] = [];
    const isRed = team === 'player';
    const rowsPerCol = count <= 6 ? count : count <= 24 ? 8 : Math.min(18, Math.ceil(Math.sqrt(count * 1.45)));
    const cols = Math.ceil(count / rowsPerCol);

    const minY = 82;
    const maxY = this.height - 82;
    const rowSpan = maxY - minY;

    const baseX = isRed ? 165 : this.width - 165;
    const colDir = isRed ? 1 : -1;
    const colSpacing = count > 80 ? 32 : count > 20 ? 38 : 44;

    for (let i = 0; i < count; i++) {
      const col = Math.floor(i / rowsPerCol);
      const row = i % rowsPerCol;
      const inThisCol = Math.min(rowsPerCol, count - col * rowsPerCol);
      const yFrac = inThisCol === 1 ? 0.5 : row / (inThisCol - 1);
      const y = minY + yFrac * rowSpan + ((col % 2) * 10 - 5);

      // Keep small squads nicely inside the trenches; spread massive swarms cleanly across their half!
      let x: number;
      if (cols === 1) {
        x = baseX;
      } else {
        const startOffset = isRed ? -Math.min(95, (cols - 1) * colSpacing * 0.35) : Math.min(95, (cols - 1) * colSpacing * 0.35);
        x = baseX + startOffset + colDir * col * colSpacing;
        x = Math.max(48, Math.min(this.width - 48, x));
      }

      const u = new Unit(startId + i, team, x, Math.max(56, Math.min(this.height - 56, y)));
      units.push(u);
    }

    return units;
  }

  /**
   * High-Performance 60 FPS Swarm AI (activated automatically when total living units > 50)
   * Uses O(N) spatial-grid separation + direct linear vector targeting + 0.5-2.0s staggered throw jitter!
   */
  private updateSwarmAI(dt: number): void {
    const allLiving: Unit[] = [];
    const livingRed: Unit[] = [];
    const livingGreen: Unit[] = [];

    for (const u of this.playerUnits) {
      if (u.isAlive) {
        allLiving.push(u);
        livingRed.push(u);
      }
    }
    for (const u of this.enemyUnits) {
      if (u.isAlive) {
        allLiving.push(u);
        livingGreen.push(u);
      }
    }

    if (livingRed.length === 0 || livingGreen.length === 0) return;

    // 1. Build O(N) spatial hash grid (cellSize = 52px) for fast local separation (< 50px)
    const cellSize = 52;
    const grid = new Map<number, Unit[]>();
    for (const u of allLiving) {
      const cx = Math.floor(u.x / cellSize);
      const cy = Math.floor(u.y / cellSize);
      const key = cx * 1000 + cy;
      let cell = grid.get(key);
      if (!cell) {
        cell = [];
        grid.set(key, cell);
      }
      cell.push(u);
    }

    const visibleRed = livingRed;
    const visibleGreen = livingGreen;
    const maxActiveSnowballs = 145;

    for (const bot of allLiving) {
      if (!bot.isBot || !bot.canAct) continue;

      // Wounded Crawl (<20% HP): retreat slowly toward friendly base
      if (bot.isCrawling) {
        bot.targetX = bot.team === 'player' ? 105 : this.width - 105;
        bot.targetY = Math.max(80, Math.min(this.height - 80, bot.y));
        bot.state = UnitState.Crawling;
        bot.facing = bot.team === 'player' ? 1 : -1;
        continue;
      }

      const allies = bot.team === 'player' ? livingRed : livingGreen;
      const enemies = bot.team === 'player' ? visibleGreen : visibleRed;
      if (enemies.length === 0) continue;

      // Medic Swarm AI: approach nearest injured/wounded ally and throw hot thermos
      if (bot.role === 'medic') {
        let patient: Unit | null = null;
        let bestDist = Infinity;
        for (let i = 0; i < allies.length; i++) {
          const a = allies[i];
          if (a === bot) continue;
          if (a.hp < a.maxHp * 0.85 || a.hasLegInjury || a.hasArmInjury) {
            const d = Math.hypot(a.x - bot.x, a.y - bot.y);
            if (d < bestDist) {
              bestDist = d;
              patient = a;
            }
          }
        }
        if (patient) {
          if (bestDist > 210) {
            bot.moveTo(patient.x + (bot.team === 'player' ? -40 : 40), patient.y);
          } else if (bot.medicHealCooldown <= 0) {
            bot.medicHealCooldown = 2.6 + Math.random() * 0.6;
            this.throwMedicThermos(bot, patient.x, patient.y);
          }
          continue;
        }
      }

      // Fast nearest enemy selection (sample up to 16 enemies if enemy list is huge to guarantee O(1) cost!)
      let target: Unit = enemies[0];
      let bestDistSq = Infinity;
      const step = enemies.length > 20 ? Math.max(1, Math.floor(enemies.length / 16)) : 1;
      const offset = bot.id % step;
      for (let i = offset; i < enemies.length; i += step) {
        const e = enemies[i];
        const dx = e.x - bot.x;
        const dy = e.y - bot.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          target = e;
        }
      }

      const dxT = target.x - bot.x;
      const dyT = target.y - bot.y;
      const distT = Math.sqrt(bestDistSq) || 1;

      // Direct linear vector toward target (hold engagement range ~220-340px)
      let moveX = 0;
      let moveY = 0;
      const desiredRange = 230 + (bot.id % 5) * 28;
      if (distT > desiredRange) {
        moveX = dxT / distT;
        moveY = dyT / distT;
      } else if (distT < 135) {
        moveX = -(dxT / distT) * 0.65;
        moveY = -(dyT / distT) * 0.65;
      }

      // Local spatial-grid separation force so 200 units never stack into a blob!
      const cx = Math.floor(bot.x / cellSize);
      const cy = Math.floor(bot.y / cellSize);
      let sepX = 0;
      let sepY = 0;
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gy = cy - 1; gy <= cy + 1; gy++) {
          const bucket = grid.get(gx * 1000 + gy);
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const other = bucket[k];
            if (other === bot) continue;
            const sx = bot.x - other.x;
            const sy = bot.y - other.y;
            const dSq = sx * sx + sy * sy;
            if (dSq > 0.1 && dSq < 2500) { // < 50px inverse-distance separation force
              const d = Math.sqrt(dSq);
              const push = (50 - d) / Math.max(d, 10);
              sepX += (sx / d) * push * 0.95;
              sepY += (sy / d) * push * 0.95;
            }
          }
        }
      }

      const fx = moveX + sepX;
      const fy = moveY + sepY;
      const fLen = Math.hypot(fx, fy);
      if (fLen > 0.15) {
        const tx = Math.max(24, Math.min(this.width - 24, bot.x + (fx / fLen) * 58));
        const ty = Math.max(24, Math.min(this.height - 24, bot.y + (fy / fLen) * 58));
        bot.moveTo(tx, ty);
      }

      // Staggered Throw Cooldowns (0.5 - 2.0s random jitter so 200 enemies don't fire on same frame!)
      bot.swarmThrowTimer -= dt;
      if (bot.swarmThrowTimer <= 0) {
        bot.swarmThrowTimer = 0.85 + 0.5 + Math.random() * 1.5; // 1.35s..2.85s staggered cadence
        if (bot.canThrow && distT <= 480 && this.snowballs.length < maxActiveSnowballs) {
          const spread = (Math.random() - 0.5) * 44;
          const spreadY = (Math.random() - 0.5) * 44;
          bot.facing = dxT >= 0 ? 1 : -1;
          this.fireSnowball(bot, target.x + spread, target.y + spreadY, 0.55, false, false, false);
        }
      }
    }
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
    // Combat Medic throws hot thermoses (+35 HP + Earmuff 1-hit shield buff; no bonfires!)
    if (shooter.role === 'medic') {
      this.throwMedicThermos(shooter, targetX, targetY);
      return;
    }

    if (powerup === 'mega_snowball') {
      this.fireSnowball(shooter, targetX, targetY, power, true, isHighArc, false);
      this.sound.playMegaWhoosh();
    } else if (powerup === 'tri_shot') {
      this.fireSnowball(shooter, targetX, targetY, power, false, isHighArc, false);
      this.fireSnowball(shooter, targetX, targetY - 38, power * 0.95, false, isHighArc, false);
      this.fireSnowball(shooter, targetX, targetY + 38, power * 0.95, false, isHighArc, false);
      this.sound.playWhoosh();
    } else {
      this.fireSnowball(shooter, targetX, targetY, power, false, isHighArc, false);
      if (isHighArc) this.sound.playMegaWhoosh();
      else this.sound.playWhoosh();
    }
  }

  /**
   * LMB Triple Rapid-Click: Comedic Shotgun Burst Spray of 3 small slush balls in a wider arc!
   */
  public triggerBurstSpray(shooter: Unit, targetX: number, targetY: number): void {
    const baseAngle = Math.atan2(targetY - shooter.y, targetX - shooter.x);
    const spreadAngles = [-0.26, 0, 0.26]; // ~ -15 deg, 0 deg, +15 deg
    const range = 320;
    for (const offset of spreadAngles) {
      const ang = baseAngle + offset;
      const tx = shooter.x + Math.cos(ang) * range;
      const ty = shooter.y + Math.sin(ang) * range;
      this.fireSnowball(shooter, tx, ty, 0.5, false, false, true);
    }
    this.sound.playWhoosh();
    this.assets.spawnSnowPuff(shooter.x + Math.cos(baseAngle) * 16, shooter.y + Math.sin(baseAngle) * 16, 6, false);
  }

  /**
   * C Key: Start 1.5s Snow Wall Construction right in front of the unit (45 HP, max 2 per team)
   */
  public triggerBuildWall(u: Unit, aimX: number, aimY: number): void {
    const ang = Math.atan2(aimY - u.y, aimX - u.x);
    const wx = Math.max(40, Math.min(this.width - 64, u.x + Math.cos(ang) * 44 - 12));
    const wy = Math.max(40, Math.min(this.height - 96, u.y + Math.sin(ang) * 44 - 34));
    if (u.startBuildWall(wx, wy)) {
      this.sound.playCrumble();
    }
  }

  /**
   * X Key / Medic Ability: Drop a puddle that freezes instantly into a glassy Slippery Ice Patch!
   */
  public triggerIcePatch(u: Unit, aimX: number, aimY: number): void {
    if (!u.canAct || u.icePatchCooldown > 0) return;
    u.icePatchCooldown = 8.0;
    const ang = Math.atan2(aimY - u.y, aimX - u.x);
    const px = Math.max(60, Math.min(this.width - 60, u.x + Math.cos(ang) * 58));
    const py = Math.max(60, Math.min(this.height - 60, u.y + Math.sin(ang) * 58));

    // Keep max 3 patches per team
    const teamPatches = this.icePatches.filter(p => p.team === u.team);
    if (teamPatches.length >= 3) {
      const oldest = teamPatches[0];
      this.icePatches = this.icePatches.filter(p => p !== oldest);
    }

    this.icePatches.push({
      id: this.nextIcePatchId++,
      team: u.team,
      x: px,
      y: py,
      radius: 44,
      life: 16.0,
      maxLife: 16.0
    });
    this.sound.playIceFreeze();
    this.assets.spawnIceShatter(px, py);
    u.say('🧊 Ковзанка!', 1.2);
  }

  /**
   * Q Key (12s Cooldown): Compress snow into a dense bowling-ball-sized Heavy Ice Boulder!
   */
  public triggerIceBoulder(u: Unit, aimX: number, aimY: number): void {
    if (!u.canAct || u.boulderCooldown > 0 || u.isShielding) return;
    u.boulderCooldown = 12.0;
    const dx = aimX - u.x;
    const dy = aimY - u.y;
    const dist = Math.hypot(dx, dy) || 1;
    const speed = 390;
    const vx = (dx / dist) * speed;
    const vy = (dy / dist) * speed;
    u.facing = dx >= 0 ? 1 : -1;

    this.iceBoulders.push({
      id: this.nextBoulderId++,
      ownerTeam: u.team,
      x: u.x + (dx / dist) * 24,
      y: u.y + (dy / dist) * 24,
      vx,
      vy,
      radius: 18,
      angle: 0,
      life: 2.8,
      dead: false,
      hitUnitIds: new Set<number>()
    });
    this.sound.playCannonFire();
    this.assets.spawnIceShatter(u.x + (dx / dist) * 22, u.y + (dy / dist) * 22);
    u.say('🎳 Крижана брила!', 1.3);
  }

  /**
   * F Key (or click near wounded ally): Throw Medic Hot Thermos (+35 HP, revive crawl + earmuff 1-hit shield)
   */
  public triggerMedicThermosAbility(u: Unit, explicitPos?: { x: number; y: number }): void {
    if (!u.canAct || u.thermosCooldown > 0) return;
    u.thermosCooldown = 5.0;

    let tx = explicitPos ? explicitPos.x : this.input.mousePos.x;
    let ty = explicitPos ? explicitPos.y : this.input.mousePos.y;

    // Auto-target nearest crawling or low-HP ally if invoked via F key!
    if (!explicitPos) {
      const allies = (u.team === 'player' ? this.playerUnits : this.enemyUnits)
        .filter(a => a.isAlive && a.id !== u.id && a.hp < a.maxHp)
        .sort((a, b) => {
          if (a.isCrawling !== b.isCrawling) return a.isCrawling ? -1 : 1;
          return a.hp - b.hp;
        });
      if (allies.length > 0) {
        tx = allies[0].x;
        ty = allies[0].y;
      }
    }

    this.throwMedicThermos(u, tx, ty);
    u.say('☕ Гарячий термос!', 1.3);
  }

  /**
   * Medic throws a steaming hot thermos mug (+35 HP, revives crawling + grants 1-hit earmuff shield)
   */
  public throwMedicThermos(
    medic: Unit,
    targetX: number,
    targetY: number
  ): void {
    const th = new ThermosProjectile(
      this.nextThermosId++,
      medic.x,
      medic.y,
      targetX,
      targetY,
      medic.id,
      medic.team
    );
    this.thermoses.push(th);
    this.sound.playWhoosh();
  }

  public fireSnowball(
    shooter: Unit,
    targetX: number,
    targetY: number,
    power: number,
    isMega: boolean = false,
    isHighArc: boolean = false,
    isSlush: boolean = false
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
      isHighArc,
      isSlush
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
    if (this.totalLivingUnits >= Game.MAX_GLOBAL_UNITS) return;
    const { x, y } = this.hordeDirector.getSpawnEdgePosition(this.width, this.height);
    const uid = this.nextUnitId++;
    const bot = new Unit(uid, 'enemy', x, y);
    bot.isBot = true;
    bot.difficulty = this.difficulty;
    bot.role = role;

    // Apply archetype stat modifiers
    if (role === 'guardian') {
      bot.maxHp = 130;
      bot.hp = 130;
    } else if (role === 'rusher') {
      bot.baseSpeed = 178;
      bot.speed = 178;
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
    if (this.totalLivingUnits >= Game.MAX_GLOBAL_UNITS) return;
    const uid = this.nextUnitId++;
    const bot = new Unit(uid, team, x, y);
    bot.isBot = true;
    bot.difficulty = this.difficulty;
    bot.role = role;

    if (role === 'guardian') {
      bot.maxHp = 130;
      bot.hp = 130;
    } else if (role === 'rusher') {
      bot.baseSpeed = 178;
      bot.speed = 178;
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
    // 0. Singleplayer Pause: completely freeze physics, timers, AI, and projectiles!
    if (this.isPaused && !this.network.isConnected) {
      return;
    }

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
      const myTeam = this.getLocalTeam();
      const controlled = this.input.selectedUnit;
      if (controlled && controlled.isAlive && controlled.team === myTeam && controlled.canAct) {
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
      // Host / Solo: directly drive Team Red ('player') controlled unit via WASD / Arrow Keys + Space/Shift Shield
      const controlled = this.input.selectedUnit;
      if (controlled && controlled.isAlive && controlled.team === 'player' && controlled.canAct) {
        // Spacebar / Shift: Hold Ice/Sled Shield toward cursor (50% speed drop)
        controlled.setShieldState(this.input.isShieldHeld(), this.input.mousePos.x, this.input.mousePos.y);

        const moveVec = this.input.getMoveVector();
        if (moveVec.x !== 0 || moveVec.y !== 0) {
          const moveScale = controlled.state === UnitState.Charging ? 0.68 : 1.0;
          const stepDist = Math.max(16, controlled.effectiveSpeed * moveScale * 0.14);
          const tx = Math.max(20, Math.min(this.width - 20, controlled.x + moveVec.x * stepDist));
          const ty = Math.max(20, Math.min(this.height - 20, controlled.y + moveVec.y * stepDist));

          if (controlled.state !== UnitState.Charging) {
            controlled.moveTo(tx, ty);
          } else {
            controlled.x = Math.max(20, Math.min(this.width - 20, controlled.x + moveVec.x * controlled.effectiveSpeed * moveScale * dt));
            controlled.y = Math.max(20, Math.min(this.height - 20, controlled.y + moveVec.y * controlled.effectiveSpeed * moveScale * dt));
            controlled.targetX = controlled.x;
            controlled.targetY = controlled.y;
            controlled.walkAnim += dt;
          }
        } else if (controlled.state === UnitState.Moving && !controlled.isBot) {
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
      // 2d. Authoritative Host Processing of ALL Remote Guest P2P Inputs (Co-op P2 & P3 on Red OR Vs Guest on Green!)
      if (this.network.isConnected && this.network.isHost && this.peerGuests.size > 0) {
        for (const peer of this.peerGuests.values()) {
          if (peer.shotCooldown > 0) peer.shotCooldown = Math.max(0, peer.shotCooldown - dt);
          const gInput = peer.latestInput;
          if (!gInput) continue;

          const peerSquad = peer.team === 'player' ? this.playerUnits : this.enemyUnits;
          let guestUnit: Unit | null = null;
          if (peer.team === 'player' && this.isCoopMode()) {
            guestUnit = peerSquad.find(u => u.playerSlot === peer.slot && u.isAlive)
              || (peer.unitId !== null ? peerSquad.find(u => u.id === peer.unitId && u.isAlive) || null : null);
          } else {
            if (gInput.selectedUnitId !== null) {
              guestUnit = peerSquad.find(u => u.id === gInput.selectedUnitId && u.isAlive) || null;
            }
            if (!guestUnit && peer.unitId !== null) {
              guestUnit = peerSquad.find(u => u.id === peer.unitId && u.isAlive) || null;
            }
            if (!guestUnit) {
              guestUnit = peerSquad.find(u => u.isAlive) || null;
            }
          }

          if (guestUnit) {
            peer.unitId = guestUnit.id;
            guestUnit.isBot = false;
            if (peer.team === 'enemy') {
              for (const eu of this.enemyUnits) {
                eu.isBot = eu !== guestUnit;
                if (eu.isBot) eu.difficulty = this.difficulty;
              }
            }

            if (guestUnit.isAlive && guestUnit.canAct) {
              guestUnit.setShieldState(Boolean(gInput.abilities?.shield), gInput.aim.x, gInput.aim.y);

              if (peer.pendingAbilities.buildWall) {
                peer.pendingAbilities.buildWall = false;
                this.triggerBuildWall(guestUnit, gInput.aim.x, gInput.aim.y);
              }
              if (peer.pendingAbilities.icePatch) {
                peer.pendingAbilities.icePatch = false;
                this.triggerIcePatch(guestUnit, gInput.aim.x, gInput.aim.y);
              }
              if (peer.pendingAbilities.boulder) {
                peer.pendingAbilities.boulder = false;
                this.triggerIceBoulder(guestUnit, gInput.aim.x, gInput.aim.y);
              }
              if (peer.pendingAbilities.thermos) {
                peer.pendingAbilities.thermos = false;
                this.triggerMedicThermosAbility(guestUnit, { x: gInput.aim.x, y: gInput.aim.y });
              }
              if (peer.pendingAbilities.burstShot) {
                peer.pendingAbilities.burstShot = false;
                if (!guestUnit.isShielding) {
                  this.triggerBurstSpray(guestUnit, gInput.aim.x, gInput.aim.y);
                }
              }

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
                const stepDist = Math.max(16, guestUnit.effectiveSpeed * moveScale * 0.14);
                const tx = Math.max(20, Math.min(this.width - 20, guestUnit.x + gdx * stepDist));
                const ty = Math.max(20, Math.min(this.height - 20, guestUnit.y + gdy * stepDist));

                if (guestUnit.state !== UnitState.Charging) {
                  guestUnit.moveTo(tx, ty);
                } else {
                  guestUnit.x = Math.max(20, Math.min(this.width - 20, guestUnit.x + gdx * guestUnit.effectiveSpeed * moveScale * dt));
                  guestUnit.y = Math.max(20, Math.min(this.height - 20, guestUnit.y + gdy * guestUnit.effectiveSpeed * moveScale * dt));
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

              if (peer.pendingShoot) {
                peer.pendingShoot = false;
                if (peer.shotCooldown <= 0 && !guestUnit.isShielding && guestUnit.canThrow) {
                  peer.shotCooldown = 0.22;
                  guestUnit.facing = gInput.aim.x >= guestUnit.x ? 1 : -1;
                  this.executeThrow(guestUnit, gInput.aim.x, gInput.aim.y, 0.55, guestUnit.activePowerup, false);
                }
              }

              if (gInput.aim.isAiming && !guestUnit.isShielding && guestUnit.canThrow) {
                if (!peer.wasAiming || guestUnit.state !== UnitState.Charging) {
                  guestUnit.startCharge({ x: gInput.aim.x, y: gInput.aim.y });
                } else {
                  guestUnit.updateCharge({ x: gInput.aim.x, y: gInput.aim.y }, dt);
                }
                peer.wasAiming = true;
              } else if (peer.wasAiming) {
                peer.wasAiming = false;
                const release = guestUnit.releaseCharge();
                if (release) {
                  this.executeThrow(guestUnit, gInput.aim.x, gInput.aim.y, release.power, release.powerup, true);
                }
              }
            } else {
              peer.wasAiming = false;
              peer.pendingShoot = false;
            }
          } else {
            peer.wasAiming = false;
            peer.pendingShoot = false;
          }
        }
      }

      const iceBounds = this.currentMap.hasIce ? this.currentMap.iceBounds : undefined;

      const isSwarmPerfMode = (this.playerUnits.length + this.enemyUnits.length) > 50;

      // 3. Update Units + Snow Drifts + Catapults + Christmas Tree Trunk Collision
      const updateUnitWithFootsteps = (u: Unit, isPlayerSide: boolean): void => {
        const prevX = u.x;
        const prevY = u.y;
        u.inTrenchBed = isPlayerSide ? (u.x >= 108 && u.x <= 228) : (u.x >= this.width - 228 && u.x <= this.width - 108);

        // Deep Snow Drifts check (reduces speed + 5% trip or lost-boot chance while running!)
        u.inSnowDrift = u.flightZ <= 0 && this.snowDrifts.some(d => {
          const dx = (u.x - d.x) / d.rx;
          const dy = (u.y - d.y) / d.ry;
          return dx * dx + dy * dy <= 1;
        });

        if (u.inSnowDrift && u.canAct && u.flightZ <= 0 && !u.isCrawling) {
          const movingFast = Math.hypot(u.vx, u.vy) > 18;
          if (movingFast) {
            u.driftCheckTimer += dt;
            if (u.driftCheckTimer >= 0.45) {
              u.driftCheckTimer = 0;
              if (Math.random() < 0.05) {
                // 5% chance to trip (1.2s stun + comic fall) OR lose a boot (hops at half speed!)
                if (u.bootsCount >= 2 && Math.random() < 0.5) {
                  if (u.loseBoot()) {
                    this.droppedBoots.push({
                      id: this.nextBootId++,
                      x: u.x - u.facing * 8,
                      y: u.y + 8,
                      team: u.team,
                      collected: false
                    });
                    this.assets.spawnSnowPuff(u.x, u.y + 10, 6, false);
                    this.sound.playCrumble();
                  }
                } else {
                  u.trip(1.2);
                  this.assets.spawnSnowPuff(u.x, u.y + 6, 8, false);
                  this.sound.playStun();
                }
              }
            }
          }
        } else {
          u.driftCheckTimer = 0;
        }

        if (this.mode === 'trench_warfare') {
          u.isManningGun = isPlayerSide
            ? this.machineGunNests.some(n => n.mannedBy === u || (n.isPlayerControlled && u === this.input.selectedUnit && Math.hypot(u.x - n.x, u.y - n.y) < 38))
            : this.machineGunNests.some(n => n.mannedBy === u);
          const inWire = this.barbwires.some(w => w.containsUnit(u.x, u.y, u.radius));
          if (inWire) u.speed = Math.min(u.effectiveSpeed, 70);
        }

        u.update(dt, this.obstacles, this.width, this.height, iceBounds);

        // Finished digging a Player-Built Snow Wall (C key, 1.5s cast, 45 HP, max 2 per team!)
        if (u.justFinishedWall) {
          const teamWalls = this.playerWalls.filter(w => !w.destroyed && w.team === u.team);
          if (teamWalls.length >= 2) {
            teamWalls[0].destroyed = true;
          }
          this.playerWalls.push({
            id: this.nextWallId++,
            team: u.team,
            x: u.justFinishedWall.x,
            y: u.justFinishedWall.y,
            width: 24,
            height: 68,
            hp: 45,
            maxHp: 45,
            destroyed: false
          });
          this.sound.playPowerUp();
          this.assets.spawnSnowPuff(u.justFinishedWall.x + 12, u.justFinishedWall.y + 34, 12, false);
          u.say('🧱 Стіну збудовано!', 1.2);
        }

        // Crashed while sliding uncontrollably on Slippery Ice Patch -> 1.0s stun!
        if (u.justCrashedSlip) {
          this.sound.playStun();
          this.assets.spawnSnowPuff(u.x, u.y, 10, false);
        }

        // Catapult landing snow mound splash!
        if (u.justLandedCatapult) {
          this.assets.spawnSnowPuff(u.x, u.y, 14, true);
          this.sound.playCrumble();
        }

        if (u.flightZ <= 0) {
          for (const b of this.snowBarriers) {
            const res = b.resolveUnitCollision(u.x, u.y, u.radius);
            if (u.isSlipping && (res.x !== u.x || res.y !== u.y)) {
              u.slipTimer = 0;
              u.trip(1.0);
              this.sound.playStun();
            }
            u.x = res.x;
            u.y = res.y;
          }

          // Collide with Player-Built Snow Walls (45 HP)
          for (const pw of this.playerWalls) {
            if (pw.destroyed) continue;
            const cx = Math.max(pw.x, Math.min(u.x, pw.x + pw.width));
            const cy = Math.max(pw.y, Math.min(u.y, pw.y + pw.height));
            const dx = u.x - cx;
            const dy = u.y - cy;
            const d = Math.hypot(dx, dy);
            if (d < u.radius && d > 0.001) {
              u.x = cx + (dx / d) * u.radius;
              u.y = cy + (dy / d) * u.radius;
              if (u.isSlipping) {
                u.slipTimer = 0;
                u.trip(1.0);
                this.sound.playStun();
              }
            }
          }

          // Center Christmas Tree trunk soft circular collision
          const ctDx = u.x - this.christmasTree.x;
          const ctDy = u.y - this.christmasTree.y;
          const ctDist = Math.hypot(ctDx, ctDy);
          const minDist = this.christmasTree.radius * 0.72 + u.radius;
          if (ctDist < minDist && ctDist > 0.01) {
            u.x = this.christmasTree.x + (ctDx / ctDist) * minDist;
            u.y = this.christmasTree.y + (ctDy / ctDist) * minDist;
            if (u.isSlipping) {
              u.slipTimer = 0;
              u.trip(1.0);
              this.sound.playStun();
            }
          }

          // Slippery Ice Patch check: enemies stepping on opponent ice slide uncontrollably!
          if (u.isAlive && !u.isSlipping && u.state !== UnitState.Stunned) {
            for (const patch of this.icePatches) {
              if (patch.team === u.team) continue;
              if (Math.hypot(u.x - patch.x, u.y - patch.y) <= patch.radius + u.radius * 0.45) {
                const dirX = Math.abs(u.vx) > 5 ? u.vx : u.facing;
                const dirY = Math.abs(u.vy) > 5 ? u.vy : (u.y - patch.y) * 0.02;
                u.startSlip(dirX, dirY);
                this.sound.playIceFreeze();
                break;
              }
            }
          }

          // Collectible Dropped Boot pickup (restores hopping unit back to full speed!)
          if (u.isAlive && u.bootsCount < 2) {
            for (const boot of this.droppedBoots) {
              if (!boot.collected && Math.hypot(u.x - boot.x, u.y - boot.y) < 30) {
                boot.collected = true;
                u.pickupBoot();
                this.sound.playPowerUp();
                this.assets.spawnSnowPuff(boot.x, boot.y, 6, false);
                break;
              }
            }
          }

          // Stepping onto a ready Wooden Snow Catapult launches fighter across the battlefield!
          if (u.isAlive && u.canAct && u.catapultCooldown <= 0) {
            for (const cat of this.catapults) {
              if (cat.cooldown <= 0 && Math.hypot(u.x - cat.x, u.y - cat.y) < 28) {
                const jx = (Math.random() - 0.5) * 90;
                const jy = (Math.random() - 0.5) * 90;
                u.launchViaCatapult(
                  Math.max(120, Math.min(this.width - 120, cat.targetX + jx)),
                  Math.max(90, Math.min(this.height - 90, cat.targetY + jy))
                );
                cat.cooldown = 4.0;
                cat.armAngle = 1.15;
                this.sound.playMegaWhoosh();
                this.assets.spawnSnowPuff(cat.x, cat.y, 10, true);
                break;
              }
            }
          }
        }

        // Leave subtle footsteps in the snow outside wooden trenches, ice, flight, and massive >50 swarm mode
        if (!isSwarmPerfMode && u.isAlive && !u.inTrenchBed && !u.onIce && u.flightZ <= 0) {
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

      // Clean up collected boots & animate catapult spring cooldowns
      this.droppedBoots = this.droppedBoots.filter(b => !b.collected);
      for (const cat of this.catapults) {
        if (cat.cooldown > 0) cat.cooldown = Math.max(0, cat.cooldown - dt);
        if (cat.armAngle > 0) cat.armAngle = Math.max(0, cat.armAngle - dt * 3.2);
      }

      // 3b. Update Medic Hot Thermos Projectiles (+35 HP + instant crawl revive + Earmuff 1-hit shield buff!)
      for (const th of this.thermoses) {
        if (th.dead) continue;
        const landed = th.update(dt);
        if (landed) {
          const allies = th.ownerTeam === 'player' ? this.playerUnits : this.enemyUnits;
          let healedAny = false;
          for (const ally of allies) {
            if (!ally.isAlive) continue;
            if (Math.hypot(ally.x - th.cx, ally.y - th.groundY) <= th.healRadius + ally.radius) {
              const gained = ally.heal(th.healAmount);
              ally.applyEarmuffBuff(); // Grants temporary 1-hit shield earmuff/beanie buff!
              if (gained > 0 || !ally.isCrawling) {
                healedAny = true;
                this.assets.spawnHealBurst(ally.x, ally.y);
              }
            }
          }
          if (!healedAny) {
            const enemies = th.ownerTeam === 'player' ? this.enemyUnits : this.playerUnits;
            for (const en of enemies) {
              if (en.isAlive && Math.hypot(en.x - th.cx, en.y - th.groundY) <= 36) {
                const res = en.takeHit(12);
                if (th.ownerTeam === this.getLocalTeam()) this.matchHits++;
                if (res.knockedOut) this.handleUnitKnockout(en, 0, 0);
                break;
              }
            }
          }
          this.assets.spawnHealBurst(th.cx, th.groundY);
          this.sound.playPowerUp();
        }
      }
      this.thermoses = this.thermoses.filter(th => !th.dead);

      // 3c. Permanent Stationary Base Bonfires (+4 HP/sec + instant cure of leg/arm injuries, snow slow, frost, lost boot!)
      for (const fire of this.campfires) {
        if (!fire.isPermanent) fire.life -= dt;
        const allies = fire.team === 'player' ? this.playerUnits : this.enemyUnits;
        for (const ally of allies) {
          if (ally.isAlive && Math.hypot(ally.x - fire.x, ally.y - fire.y) <= fire.radius) {
            if (ally.hp < ally.maxHp) ally.heal(4.0 * dt);
            else ally.cureInjuries();
            ally.inSnowDrift = false;
            ally.frostBlindTimer = 0;
            if (ally.bootsCount < 2) ally.pickupBoot();
          }
        }
      }
      this.campfires = this.campfires.filter(f => f.isPermanent || f.life > 0);

      // 3d. Update Slippery Ice Patches, Player-Built Snow Walls & Rolling Heavy Ice Boulders (Q key)
      for (const patch of this.icePatches) {
        patch.life -= dt;
      }
      this.icePatches = this.icePatches.filter(p => p.life > 0);
      this.playerWalls = this.playerWalls.filter(w => !w.destroyed);

      for (const b of this.iceBoulders) {
        if (b.dead) continue;
        b.life -= dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.angle += dt * 11 * (b.vx >= 0 ? 1 : -1);

        if (b.life <= 0 || b.x < 18 || b.x > this.width - 18 || b.y < 18 || b.y > this.height - 18) {
          b.dead = true;
          this.sound.playIceShatter();
          this.assets.spawnIceShatter(b.x, b.y);
          continue;
        }

        // Knock down & trip every enemy unit in its straight-line bowling path!
        const enemies = b.ownerTeam === 'player' ? this.enemyUnits : this.playerUnits;
        for (const en of enemies) {
          if (!en.isAlive || b.hitUnitIds.has(en.id) || en.flightZ > 24) continue;
          if (Math.hypot(en.x - b.x, en.y - b.y) <= b.radius + en.radius + 3) {
            b.hitUnitIds.add(en.id);
            const kbLen = Math.hypot(b.vx, b.vy) || 1;
            const res = en.takeHit(22, (b.vx / kbLen) * 200, (b.vy / kbLen) * 200);
            if (b.ownerTeam === this.getLocalTeam()) this.matchHits++;
            if (!res.knockedOut && !res.absorbedByShield) {
              en.trip(1.2);
            }
            this.sound.playHit();
            this.assets.spawnIceShatter(en.x, en.y);
            if (res.knockedOut) this.handleUnitKnockout(en, b.vx * 0.4, b.vy * 0.4);
          }
        }

        // Break on solid obstacles/rocks/trees
        for (const obs of this.obstacles) {
          if (obs.destroyed) continue;
          if (obs.checkSnowballHit(b.x, b.y, b.radius)) {
            obs.hit(2);
            b.dead = true;
            this.sound.playIceShatter();
            this.assets.spawnIceShatter(b.x, b.y);
            break;
          }
        }
      }
      this.iceBoulders = this.iceBoulders.filter(b => !b.dead);

      // 4. Power-Up Spawning & Collection
      this.powerupSpawnTimer -= dt;
      const uncollectedPUs = this.powerups.filter(p => !p.collected);
      if (this.powerupSpawnTimer <= 0 && uncollectedPUs.length < 2) {
        this.powerupSpawnTimer = 13 + Math.random() * 8;
        const types: PowerUpType[] = ['mega_snowball', 'tri_shot', 'snow_shield'];
        const pType = types[Math.floor(Math.random() * types.length)];
        const puX = 330 + Math.random() * 620;
        const puY = 120 + Math.random() * 480;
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

      // 5. Update AI: High-Performance O(N) Swarm AI when >50 units, Tactical Utility AI otherwise!
      if (isSwarmPerfMode) {
        this.updateSwarmAI(dt);
      } else {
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
            this.executeThrow(shooter, tx, ty, power, shooter.activePowerup, power > 0.72);
          },
          this.powerups,
          this.currentMap.windSpeed,
          this.snowBarriers,
          this.machineGunNests,
          this.enemyUnits,
          (medic, tx, ty) => {
            this.throwMedicThermos(medic, tx, ty);
          },
          (medic) => {
            this.triggerIcePatch(medic, medic.x - 60, medic.y);
          },
          this.campfires,
          this.playerWalls,
          this.snowDrifts
        );

        // B) Friendly Bots (including friendly Medic)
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
              this.executeThrow(shooter, tx, ty, power, shooter.activePowerup, power > 0.72);
            },
            this.powerups,
            this.currentMap.windSpeed,
            this.snowBarriers,
            this.machineGunNests,
            this.playerUnits,
            (medic, tx, ty) => {
              this.throwMedicThermos(medic, tx, ty);
            },
            (medic) => {
              this.triggerIcePatch(medic, medic.x + 60, medic.y);
            },
            this.campfires,
            this.playerWalls,
            this.snowDrifts
          );
        }
      }

      // 6. Update Snowballs and Collisions (with 18px near-miss splash partial damage + slowdown!)
      const applyImpactSplash = (sb: Snowball, directUnit?: Unit): void => {
        const radius = Math.max(sb.splashRadius, sb.impactSplashRadius);
        const enemies = sb.ownerTeam === 'player' ? this.enemyUnits : this.playerUnits;
        for (const eu of enemies) {
          if (!eu.isAlive || eu === directUnit) continue;
          const d = Math.hypot(eu.x - sb.cx, eu.y - sb.groundY);
          if (d <= radius + eu.radius) {
            const isHighSplash = sb.isHighArc || sb.isMega;
            const isGatlingSplash = sb.isGatlingMini;
            const partialDmg = isHighSplash
              ? 18
              : isGatlingSplash
                ? Math.round(sb.damage * 0.55)
                : Math.max(4, Math.round(sb.damage * 0.45));
            const dx = eu.x - sb.cx;
            const dy = eu.y - sb.groundY;
            const dist = Math.hypot(dx, dy) || 1;
            const pushForce = isHighSplash ? 160 : isGatlingSplash ? 95 : 0;
            const impVx = pushForce > 0 ? (dx / dist) * pushForce : 0;
            const impVy = pushForce > 0 ? (dy / dist) * pushForce : 0;
            const splashRes = eu.takeHit(partialDmg, impVx, impVy);
            eu.splashSlowTimer = Math.max(eu.splashSlowTimer, isGatlingSplash ? 0.85 : 0.7); // Snow splash slowdown!
            if (sb.ownerTeam === this.getLocalTeam()) this.matchHits++;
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
          this.assets.spawnSnowPuff(sb.cx, sb.groundY, sb.isHighArc ? 12 : 5, sb.isMega || sb.isHighArc);
          applyImpactSplash(sb);
          continue;
        }

        // Center Christmas Tree collision (blocks flat shots; high-arc RMB shots lob over!)
        if (!(sb.isHighArc && sb.cz > 50)) {
          if (Math.hypot(sb.cx - this.christmasTree.x, sb.groundY - this.christmasTree.y) < this.christmasTree.radius * 0.72 + sb.radius) {
            sb.dead = true;
            this.sound.playCrumble();
            this.assets.spawnSnowPuff(sb.cx, sb.groundY, 8, false);
            continue;
          }
        }

        // Check Obstacle Collisions (High-arc RMB shots fly over intermediate low igloos/walls while high!)
        for (const obs of this.obstacles) {
          if (obs.destroyed) continue;
          if (sb.isHighArc && sb.cz > 42 && !(obs instanceof PineTree)) continue;
          if (obs.checkSnowballHit(sb.cx, sb.groundY, sb.radius)) {
            sb.dead = true;
            obs.hit(sb.obstacleDamage);
            if (sb.isMega || sb.isHighArc) {
              this.sound.playMegaHit();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 12, true);
              applyImpactSplash(sb);
            } else {
              this.sound.playCrumble();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 5, false);
            }
            break;
          }
        }

        if (sb.dead) continue;

        // Check Player-Built Snow Walls (45 HP; block incoming flat direct enemy snowballs!)
        if (!sb.dead && !(sb.isHighArc && sb.cz > 42)) {
          for (const pw of this.playerWalls) {
            if (pw.destroyed || pw.team === sb.ownerTeam) continue;
            const cx = Math.max(pw.x, Math.min(sb.cx, pw.x + pw.width));
            const cy = Math.max(pw.y, Math.min(sb.groundY, pw.y + pw.height));
            if (Math.hypot(sb.cx - cx, sb.groundY - cy) <= sb.radius) {
              sb.dead = true;
              pw.hp -= sb.damage;
              if (pw.hp <= 0) {
                pw.hp = 0;
                pw.destroyed = true;
              }
              this.sound.playCrumble();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 8, false);
              break;
            }
          }
        }

        if (sb.dead) continue;

    // Check snowball hit on team's own / enemy's Movable Sled-Shields (Assault Mobile Cover!)
        if (!sb.dead && !(sb.isHighArc && sb.cz > 48)) {
          for (const ms of this.movableShields) {
            if (ms.destroyed || ms.team === sb.ownerTeam) continue;
            const cx = Math.max(ms.x, Math.min(sb.cx, ms.x + ms.width));
            const cy = Math.max(ms.y, Math.min(sb.groundY, ms.y + ms.height));
            if (Math.hypot(sb.cx - cx, sb.groundY - cy) <= sb.radius + 2) {
              sb.dead = true;
              ms.hp -= sb.damage;
              if (ms.hp <= 0) {
                ms.hp = 0;
                ms.destroyed = true;
                this.sound.playIceShatter();
                this.assets.spawnIceShatter(ms.x + ms.width / 2, ms.y + ms.height / 2);
              } else {
                this.sound.playHit();
                this.assets.spawnSnowPuff(sb.cx, sb.groundY, 7, false);
              }
              break;
            }
          }
        }

        if (sb.dead) continue;

        // Check Unit Hits (First checks Ice/Sled Shield -> then HP damage + knockback + 1.5s Frost Blinder!)
        const allUnits = [...this.playerUnits, ...this.enemyUnits];
        for (const u of allUnits) {
          if (sb.checkUnitHit(u)) {
            if (this.mode === 'trench_warfare' && u.inTrenchBed) {
              const shooterInSameTrench = Math.abs(sb.sx - u.x) < 120;
              const isExposed = u.isManningGun || u.state === UnitState.Charging || shooterInSameTrench || sb.cz > 55 || sb.isMega;
              if (!isExposed) {
                sb.dead = true;
                this.sound.playCrumble();
                this.assets.spawnSnowPuff(sb.cx, sb.groundY, 10, false);
                break;
              }
            }

            // Ice / Sled Shield (Space/Shift): absorbs up to 2 direct hits, then shatters (10s cooldown)!
            const sledRes = u.tryAbsorbWithSledShield();
            if (sledRes === 'blocked') {
              sb.dead = true;
              this.sound.playHit();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 8, false);
              break;
            } else if (sledRes === 'shattered') {
              sb.dead = true;
              this.sound.playIceShatter();
              this.assets.spawnIceShatter(u.x, u.y);
              break;
            }

            sb.dead = true;
            const kb = sb.getKnockbackVector();
            const hitRes = u.takeHit(sb.damage, kb.vx, kb.vy);
            if (!hitRes.absorbedByShield && sb.appliesFrostBlind) {
              u.frostBlindTimer = 1.5; // 1.5s frost-screen blinder from RMB Parabolic Mortar!
            }
            if (sb.ownerTeam === this.getLocalTeam()) {
              this.matchHits++;
            }
            const hitVx = (sb.ex - sb.sx) / (sb.duration || 1);
            const hitVy = (sb.ey - sb.sy) / (sb.duration || 1);

            if (sb.isMega || sb.isHighArc) {
              this.sound.playMegaHit();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 14, true);
              applyImpactSplash(sb, u);
            } else if (sb.isGatlingMini) {
              u.splashSlowTimer = Math.max(u.splashSlowTimer, 0.75);
              this.sound.playHit();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 7, false);
              applyImpactSplash(sb, u);
            } else {
              this.sound.playHit();
              this.assets.spawnSnowPuff(sb.cx, sb.groundY, 5, false);
            }

            if (hitRes.stunned) {
              this.sound.playStun();
            }

            if (hitRes.lostHat) {
              this.assets.spawnFlyingHat(u.x, u.y, u.team, hitVx, hitVy, u.role as any);
            }
            if (hitRes.lostBootSide) {
              this.assets.spawnFlyingBoot(u.x, u.y, u.team, hitRes.lostBootSide, hitVx, hitVy);
            }
            if (hitRes.lostArmSide) {
              this.assets.spawnFlyingArm(u.x, u.y, u.team, hitRes.lostArmSide, hitVx, hitVy);
            }

            if (hitRes.knockedOut) {
              this.handleUnitKnockout(u, hitVx, hitVy);
            }

            break;
          }
        }

        // Check Snowball Hits on Segmented Snow Barriers
        if (!sb.dead && this.snowBarriers.length > 0) {
          for (const barrier of this.snowBarriers) {
            if (barrier.team === sb.ownerTeam) continue;
            if (sb.isHighArc && sb.cz > 42) continue;
            if (barrier.checkSnowballHit(sb.cx, sb.groundY, sb.cz, sb.radius)) {
              sb.dead = true;
              barrier.hit(sb.obstacleDamage);
              if (sb.isMega || sb.isHighArc) {
                this.sound.playMegaHit();
                this.assets.spawnSnowPuff(sb.cx, sb.groundY, 12, true);
                applyImpactSplash(sb);
              } else {
                this.sound.playCrumble();
                this.assets.spawnSnowPuff(sb.cx, sb.groundY, 5, false);
              }
              break;
            }
          }
        }

        // Check Snowball Hits on Stationary Machine Gun Nests / Snow-Gatling Turrets
        // Outgoing friendly fire ignores team's own gun mount!
        if (!sb.dead && (this.mode === 'trench_warfare' || this.mode === 'fortress_defense' || this.mode === 'assault')) {
          for (const nest of this.machineGunNests) {
            if (nest.team === sb.ownerTeam) continue;
            if (nest.checkSnowballHit(sb.cx, sb.groundY, sb.radius)) {
              sb.dead = true;
              nest.takeDamage(nest.isGatlingTurret ? Math.max(8, sb.damage) : sb.damage * 6);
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

      // 6c-bis. Close-Combat Mechanics (Shove/Tackle + Snow Face-Wash) & Movable Sled-Shield Pushing
      this.updateCloseCombatAndShields(dt);

      // 6c-ter. Fortress Defense & Assault Turrets (Twin-Barrel Snow-Gatling 15/sec + Smart Auto-AI + Waves)
      if (this.turretMicroShake > 0) {
        this.turretMicroShake = Math.max(0, this.turretMicroShake - 20 * dt);
      }
      if (this.mode === 'fortress_defense' || this.mode === 'assault') {
        if (this.activeControlledNest && !this.activeControlledNest.destroyed) {
          this.activeControlledNest.barrelAngle = Math.atan2(
            this.input.mousePos.y - this.activeControlledNest.y,
            this.input.mousePos.x - this.activeControlledNest.x
          );
          if (this.input.isLMBHeld && this.activeControlledNest.isGatlingTurret) {
            this.activeControlledNest.fireGatlingStream(
              dt,
              this.input.mousePos.x,
              this.input.mousePos.y,
              (mNest, _m, tPos) => this.fireMachineGunShot(mNest, tPos)
            );
          }
        }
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

        // Fortress Defense escalating enemy waves (5 waves total; surviving all wins!)
        if (this.mode === 'fortress_defense') {
          if (this.fortressReserveTooltipTimer > 0) {
            this.fortressReserveTooltipTimer = Math.max(0, this.fortressReserveTooltipTimer - dt);
          }
          if (this.fortressGateFlashTimer > 0) {
            this.fortressGateFlashTimer = Math.max(0, this.fortressGateFlashTimer - dt);
          }
          const livingEnemies = this.enemyUnits.filter(u => u.isAlive).length;
          if (this.fortressWave < 5) {
            this.fortressWaveTimer -= dt;
            if (livingEnemies === 0 || this.fortressWaveTimer <= 0) {
              if (this.totalLivingUnits >= Game.MAX_GLOBAL_UNITS) {
                // Global 60-unit cap reached — delay wave spawn until space opens up
                this.fortressWaveTimer = 1.0;
              } else {
                this.fortressWave++;
                this.fortressWaveTimer = 14.0;
                this.spawnFortressWave(this.fortressWave);
              }
            }
          }
        }
      }

      // 6c-quater. Co-op Wave Spawner (when coopStyle === 'waves')
      if (this.isCoopMode() && this.coopStyle === 'waves') {
        const livingEnemies = this.enemyUnits.filter(u => u.isAlive).length;
        if (this.fortressWave < 5) {
          this.fortressWaveTimer -= dt;
          if (livingEnemies === 0 || this.fortressWaveTimer <= 0) {
            if (this.totalLivingUnits >= Game.MAX_GLOBAL_UNITS) {
              this.fortressWaveTimer = 1.0;
            } else {
              this.fortressWave++;
              this.fortressWaveTimer = 14.0;
              this.spawnFortressWave(this.fortressWave);
            }
          }
        }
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

      // 6e. Classic 3v3 Reinforcements (respects global 60-unit hard cap!)
      if (this.mode === 'solo' || this.mode === 'team') {
        const livingPlayers = this.playerUnits.filter(u => u.isAlive).length;
        const livingEnemies = this.enemyUnits.filter(u => u.isAlive).length;

        if (this.battleSizePreset === 'classic' && livingPlayers > 0 && livingEnemies > 0) {
          this.spawnTimer -= dt;
          if (this.spawnTimer <= 0) {
            this.spawnTimer = 8.0;
            const maxLivingPerTeam = 6;

            if (livingPlayers < maxLivingPerTeam && this.totalLivingUnits < Game.MAX_GLOBAL_UNITS) {
              const spawnY = 120 + Math.random() * 480;
              const uRed = new Unit(this.nextUnitId++, 'player', 72, spawnY);
              uRed.isBot = true;
              uRed.difficulty = this.difficulty;
              if (!this.playerUnits.some(u => u.isAlive && u.role === 'medic')) uRed.role = 'medic';
              uRed.moveTo(140 + Math.random() * 60, 120 + Math.random() * 480);
              this.playerUnits.push(uRed);
              this.assets.spawnSnowPuff(uRed.x, uRed.y, 12, false);
            }

            if (livingEnemies < maxLivingPerTeam && this.totalLivingUnits < Game.MAX_GLOBAL_UNITS) {
              const spawnY = 120 + Math.random() * 480;
              const uGreen = new Unit(this.nextUnitId++, 'enemy', this.width - 72, spawnY);
              uGreen.isBot = true;
              uGreen.difficulty = this.difficulty;
              if (!this.enemyUnits.some(u => u.isAlive && u.role === 'medic')) uGreen.role = 'medic';
              uGreen.moveTo(this.width - 200 + Math.random() * 60, 120 + Math.random() * 480);
              this.enemyUnits.push(uGreen);
              this.assets.spawnSnowPuff(uGreen.x, uGreen.y, 12, false);
            }

            this.sound.playWhoosh();
          }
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

            const hitRes = u.takeHit(50, impVx, impVy);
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

      // 8. Broadcast state sync to guest if connected (~30 Hz normal, ~15 Hz in >50 unit swarm)
      if (this.network.isConnected && this.network.isHost) {
        this.syncTimer += dt;
        const syncInterval = isSwarmPerfMode ? 0.066 : 0.033;
        if (this.syncTimer >= syncInterval) {
          this.syncTimer = 0;
          this.broadcastStateSync();
        }
      }
    }
  }

  /**
   * Spawns an attacking enemy wave for Fortress Defense mode (Waves 1-5)
   */
  public spawnFortressWave(waveNum: number): void {
    const desiredCount = 3 + waveNum * 2; // Wave 1: 5, Wave 2: 7, Wave 3: 9, Wave 4: 11, Wave 5: 13
    const freeSlots = Math.max(0, Game.MAX_GLOBAL_UNITS - this.totalLivingUnits);
    const count = Math.min(desiredCount, freeSlots);
    if (count <= 0) return;
    for (let i = 0; i < count; i++) {
      const y = 80 + ((i + 0.5) / count) * (this.height - 160);
      const x = this.width - 70 - (i % 2) * 34;
      const u = new Unit(this.nextUnitId++, 'enemy', x, y);
      u.isBot = true;
      u.difficulty = this.difficulty;
      u.role = i === count - 1 ? 'medic' : i % 3 === 1 ? 'flanker' : 'rusher';
      if (i === 0) u.say(`⚔️ Хвиля ${waveNum}!`, 1.8);
      this.enemyUnits.push(u);
      this.assets.spawnSnowPuff(x, y, 8, false);
    }
  }

  /**
   * Snow Reserve (Сніговий резерв) Call-in Action [R / HUD Button / Mobile Touch Button]
   * At 100% charge, spawns a rapid-response squad (2 Riflemen + 1 Medic) from the fortress back gate,
   * respecting allied defender cap (10) and global unit cap (60).
   */
  public callFortressReinforcements(): boolean {
    if (this.mode !== 'fortress_defense' || this.isGameOver || this.isPaused || this.matchPhase !== 'combat') {
      return false;
    }
    if (this.fortressReserveCharge < 100) {
      return false;
    }

    const livingAllies = this.playerUnits.filter(u => u.isAlive).length;
    const livingEnemies = this.enemyUnits.filter(u => u.isAlive).length;
    const availableAllySlots = this.FORTRESS_MAX_DEFENDERS - livingAllies;
    const availableGlobalSlots = this.FORTRESS_GLOBAL_UNIT_CAP - (livingAllies + livingEnemies);
    const spawnSlots = Math.min(3, availableAllySlots, availableGlobalSlots);

    if (spawnSlots <= 0) {
      // Keep reserve at 100% and alert the player with a brief tooltip
      this.fortressReserveCharge = 100;
      this.fortressReserveTooltipTimer = 2.6;
      this.input.selectedUnit?.say('⚠️ Макс. загін на полі', 1.8);
      this.updateHUD();
      return false;
    }

    // Consume full charge and trigger fortress back-gate spawn flash + fanfare!
    this.fortressReserveCharge = 0;
    this.fortressReserveTooltipTimer = 0;
    this.fortressGateFlashTimer = 0.95;
    this.sound.playReinforcementCall();

    const gateX = 72;
    const spawnYs = [295, 425, 360];
    const squadRoles: Array<'rifleman' | 'medic'> = ['rifleman', 'rifleman', 'medic'];

    // Find breaching attackers near fortress OR open parapet cover slots behind snow barriers
    const breachingAttackers = this.enemyUnits
      .filter(e => e.isAlive && e.x < 520)
      .sort((a, b) => a.x - b.x);

    const parapetCovers = [
      { x: 268, y: 132 },
      { x: 268, y: 360 },
      { x: 268, y: 586 },
      { x: 242, y: 245 },
      { x: 242, y: 475 }
    ];

    const usedCoverIndices = new Set<number>();
    const pickOpenCover = (): { x: number; y: number } => {
      let bestIdx = 0;
      let bestMinDist = -1;
      for (let idx = 0; idx < parapetCovers.length; idx++) {
        if (usedCoverIndices.has(idx)) continue;
        const spot = parapetCovers[idx];
        let nearestAlly = 9999;
        for (const a of this.playerUnits) {
          if (!a.isAlive) continue;
          const d = Math.hypot(a.x - spot.x, a.y - spot.y);
          if (d < nearestAlly) nearestAlly = d;
        }
        if (nearestAlly > bestMinDist) {
          bestMinDist = nearestAlly;
          bestIdx = idx;
        }
      }
      usedCoverIndices.add(bestIdx);
      return parapetCovers[bestIdx];
    };

    for (let i = 0; i < spawnSlots; i++) {
      const role = squadRoles[i];
      const sy = spawnYs[i];
      const u = new Unit(this.nextUnitId++, 'player', gateX, sy);
      u.isBot = true;
      u.difficulty = this.difficulty;
      u.role = role;

      if (role === 'medic') {
        // Medic rallies behind central rampart to patch up frontline defenders
        u.moveTo(212, 360);
      } else if (breachingAttackers.length > 0) {
        // Riflemen intercept attackers nearing the fortress / capture zone
        const threat = breachingAttackers[i % breachingAttackers.length];
        u.moveTo(Math.max(180, Math.min(360, threat.x - 75)), threat.y);
      } else {
        // Otherwise advance into open parapet cover positions
        const cover = pickOpenCover();
        u.moveTo(cover.x, cover.y);
      }

      if (i === 0) {
        u.say('⭐ Підкріплення прибуло!', 1.8);
      }

      this.playerUnits.push(u);
      this.assets.spawnSnowPuff(gateX + 8, sy, 14, true);
    }

    this.updateHUD();
    return true;
  }

  /**
   * Close-Combat Mechanics:
   * - Snow Face-Wash (< 20px point-blank / sneak): 1.0s takedown scrub -> 2.0s frost blindness!
   * - Shove / Tackle (F key <= 48px or auto-run < 25px): 60px knockback + 0.8s stun if slammed into wall/obstacle!
   */
  public triggerCloseCombat(attacker: Unit, target: Unit, allowFaceWash: boolean): boolean {
    if (!attacker.canAct || !target.isAlive || target.state === UnitState.Airborne) return false;
    const dx = target.x - attacker.x;
    const dy = target.y - attacker.y;
    const dist = Math.hypot(dx, dy);

    // 1. Snow Face-Wash (point-blank < 20px / sneaking behind enemy)
    if (allowFaceWash && dist < 22 && attacker.faceWashCooldown <= 0 && target.faceWashTimer <= 0) {
      attacker.faceWashCooldown = 4.5;
      attacker.shoveCooldown = 1.6;
      target.faceWashTimer = 1.0; // 1.0s takedown animation -> 2.0s frost blindness!
      target.vx = 0;
      target.vy = 0;
      target.state = UnitState.Idle;
      attacker.say('❄️ Умив снігом!', 1.4);
      target.say('🥶 Умивання!', 1.1);
      this.sound.playFaceWash();
      this.assets.spawnSnowPuff(target.x, target.y, 14, true);
      return true;
    }

    // 2. Shove / Tackle: 60px knockback + comedic bonk + 0.8s stun on wall/obstacle slam!
    if (attacker.shoveCooldown > 0) return false;
    attacker.shoveCooldown = 1.6;

    const len = dist || 1;
    const nx = dx / len;
    const ny = dy / len;
    const knockDist = 60;
    const desiredX = Math.max(target.radius + 6, Math.min(this.width - target.radius - 6, target.x + nx * knockDist));
    const desiredY = Math.max(target.radius + 6, Math.min(this.height - target.radius - 6, target.y + ny * knockDist));

    let slammedWall = false;
    let finalX = target.x;
    let finalY = target.y;
    const steps = 6;
    for (let s = 1; s <= steps; s++) {
      const px = target.x + ((desiredX - target.x) * s) / steps;
      const py = target.y + ((desiredY - target.y) * s) / steps;

      // Check obstacles
      for (const obs of this.obstacles) {
        if (obs.destroyed) continue;
        const r = obs.resolveUnitCollision(px, py, target.radius);
        if (r.x !== px || r.y !== py) {
          finalX = r.x; finalY = r.y; slammedWall = true; break;
        }
      }
      if (slammedWall) break;

      // Check player-built snow walls
      for (const pw of this.playerWalls) {
        if (pw.destroyed) continue;
        const cx = Math.max(pw.x, Math.min(px, pw.x + pw.width));
        const cy = Math.max(pw.y, Math.min(py, pw.y + pw.height));
        if (Math.hypot(px - cx, py - cy) < target.radius) {
          slammedWall = true; break;
        }
      }
      if (slammedWall) break;

      // Check trench snow barriers
      for (const bar of this.snowBarriers) {
        if (bar.destroyed) continue;
        const r = bar.resolveUnitCollision(px, py, target.radius);
        if (r.x !== px || r.y !== py) {
          finalX = r.x; finalY = r.y; slammedWall = true; break;
        }
      }
      if (slammedWall) break;

      finalX = px;
      finalY = py;
    }

    target.x = finalX;
    target.y = finalY;
    target.targetX = finalX;
    target.targetY = finalY;
    target.vx = nx * 95;
    target.vy = ny * 95;

    this.sound.playShoveBonk();
    this.assets.spawnSnowPuff(target.x, target.y, 10, false);
    attacker.say('💥 Поштовх!', 1.0);

    if (slammedWall) {
      target.trip(0.8); // 0.8s stun if knocked into snow wall or obstacle!
      this.sound.playStun();
      target.say('💫 Бах об стіну!', 1.2);
    }
    return true;
  }

  /**
   * Automatic Close-Combat Check (< 20px Face-Wash / < 25px Shove) & Movable Sled-Shield Pushing (Assault)
   */
  private updateCloseCombatAndShields(dt: number): void {
    // 1. Movable Sled-Shield Pushing (Assault Mode)
    for (const ms of this.movableShields) {
      if (ms.destroyed) continue;
      const allies = ms.team === 'player' ? this.playerUnits : this.enemyUnits;
      const enemies = ms.team === 'player' ? this.enemyUnits : this.playerUnits;
      const pushDir = ms.team === 'player' ? 1 : -1;

      for (const u of allies) {
        if (!u.isAlive || !u.canAct) continue;
        const cx = Math.max(ms.x, Math.min(u.x, ms.x + ms.width));
        const cy = Math.max(ms.y, Math.min(u.y, ms.y + ms.height));
        const d = Math.hypot(u.x - cx, u.y - cy);
        if (d < u.radius + 8) {
          // Friendly attacker pushing the sled-shield forward!
          const pushingForward = pushDir > 0 ? (u.vx > 15 || u.targetX > u.x + 8) : (u.vx < -15 || u.targetX < u.x - 8);
          if (pushingForward) {
            const pushSpd = Math.min(115, Math.max(70, Math.abs(u.vx) * 0.85));
            ms.x = Math.max(120, Math.min(this.width - 210, ms.x + pushDir * pushSpd * dt));
            ms.y = Math.max(52, Math.min(this.height - ms.height - 52, ms.y + u.vy * 0.35 * dt));
          }
          // Keep unit cleanly behind the sled-shield
          if (pushDir > 0 && u.x > ms.x - u.radius && u.x < ms.x + ms.width * 0.6) {
            u.x = ms.x - u.radius;
          }
        }
      }

      // Block enemies from walking straight through movable sled-shields
      for (const e of enemies) {
        if (!e.isAlive) continue;
        const cx = Math.max(ms.x, Math.min(e.x, ms.x + ms.width));
        const cy = Math.max(ms.y, Math.min(e.y, ms.y + ms.height));
        const d = Math.hypot(e.x - cx, e.y - cy);
        if (d < e.radius) {
          const dx = e.x - cx || (pushDir > 0 ? 1 : -1);
          const dy = e.y - cy;
          const len = Math.hypot(dx, dy) || 1;
          e.x = cx + (dx / len) * e.radius;
          e.y = cy + (dy / len) * e.radius;
        }
      }
    }

    // 2. Automatic Close-Combat Collision (< 20px Snow Face-Wash / < 25px Shove & Tackle)
    for (const p of this.playerUnits) {
      if (!p.isAlive || !p.canAct) continue;
      for (const e of this.enemyUnits) {
        if (!e.isAlive) continue;
        const dist = Math.hypot(e.x - p.x, e.y - p.y);
        if (dist >= 25) continue;

        const pSpeed = Math.hypot(p.vx, p.vy);
        const eSpeed = Math.hypot(e.vx, e.vy);
        const pBehindE = (e.facing >= 0 && p.x < e.x) || (e.facing < 0 && p.x > e.x);

        // Point-blank < 20px sneak/flank triggers Snow Face-Wash!
        if (dist < 20 && (pBehindE || !p.isBot) && p.faceWashCooldown <= 0 && e.faceWashTimer <= 0) {
          this.triggerCloseCombat(p, e, true);
          break;
        }
        // Running into enemy within < 25px triggers automatic Shove / Tackle!
        if (pSpeed >= eSpeed && p.shoveCooldown <= 0) {
          this.triggerCloseCombat(p, e, false);
          break;
        } else if (e.canAct && e.shoveCooldown <= 0) {
          this.triggerCloseCombat(e, p, false);
          break;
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

    // Fortress Defense: Snow Reserve charges +18% per knocked-out attacker (~5-6 kills = 100%)
    if (this.mode === 'fortress_defense' && u.team === 'enemy') {
      const prevCharge = this.fortressReserveCharge;
      this.fortressReserveCharge = Math.min(100, this.fortressReserveCharge + this.FORTRESS_RESERVE_PER_KILL);
      if (prevCharge < 100 && this.fortressReserveCharge >= 100) {
        this.sound.playPowerUp();
        this.input.selectedUnit?.say('⭐ Резерв 100%! [R]', 2.0);
      }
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
        speechText: u.speechText,
        hasHat: u.hasHat,
        bootsCount: u.bootsCount,
        isCrawling: u.isCrawling,
        isTripped: u.isTripped,
        flightZ: Math.round(u.flightZ),
        flightAngle: Math.round(u.flightAngle * 100) / 100,
        isShielding: u.isShielding,
        isCrouching: u.isCrouching,
        shieldAimAngle: Math.round(u.shieldAimAngle * 100) / 100,
        sledShieldHp: u.sledShieldHp,
        sledShieldCooldown: Math.round(u.sledShieldCooldown * 10) / 10,
        buildWallProgress: Math.round(u.buildWallProgress * 100) / 100,
        isSlipping: u.isSlipping,
        frostBlindTimer: Math.round(u.frostBlindTimer * 10) / 10,
        faceWashTimer: Math.round(u.faceWashTimer * 10) / 10,
        hasEarmuffBuff: u.hasEarmuffBuff,
        boulderCooldown: Math.round(u.boulderCooldown * 10) / 10,
        icePatchCooldown: Math.round(u.icePatchCooldown * 10) / 10,
        thermosCooldown: Math.round(u.thermosCooldown * 10) / 10,
        legInjuryTimer: Math.round(u.legInjuryTimer * 10) / 10,
        armInjuryTimer: Math.round(u.armInjuryTimer * 10) / 10,
        playerSlot: u.playerSlot,
        playerNick: u.playerNick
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
      avalanche: this.avalanche.toSyncData(),
      droppedBoots: this.droppedBoots.map(b => ({ ...b })),
      thermoses: this.thermoses.map(th => ({
        id: th.id,
        cx: Math.round(th.cx * 10) / 10,
        cy: Math.round(th.cy * 10) / 10,
        cz: Math.round(th.cz * 10) / 10,
        groundY: Math.round(th.groundY * 10) / 10,
        ownerTeam: th.ownerTeam,
        dead: th.dead
      })),
      campfires: this.campfires.map(c => ({
        ...c,
        life: Math.round(c.life * 10) / 10
      })),
      catapults: this.catapults.map(c => ({
        ...c,
        cooldown: Math.round(c.cooldown * 10) / 10,
        armAngle: Math.round(c.armAngle * 100) / 100
      })),
      snowDrifts: this.snowDrifts.map(d => ({ ...d })),
      playerWalls: this.playerWalls.map(w => ({ ...w })),
      movableShields: this.movableShields.map(s => ({ ...s })),
      icePatches: this.icePatches.map(p => ({ ...p, life: Math.round(p.life * 10) / 10 })),
      iceBoulders: this.iceBoulders.map(b => ({
        id: b.id,
        ownerTeam: b.ownerTeam,
        x: Math.round(b.x * 10) / 10,
        y: Math.round(b.y * 10) / 10,
        vx: b.vx,
        vy: b.vy,
        radius: b.radius,
        angle: Math.round(b.angle * 100) / 100,
        life: Math.round(b.life * 10) / 10,
        dead: b.dead
      })),
      coopPlayers: this.coopLobbyPlayers,
      coopBotCount: this.coopBotCount,
      coopStyle: this.coopStyle,
      fortressWave: this.fortressWave,
      fortressReserveCharge: this.fortressReserveCharge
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

    if (this.mode === 'fortress_defense') {
      if (playersAlive === 0 && !this.isGameOver) {
        this.isGameOver = true;
        this.sound.playDefeat();
        this.showStatusBanner(false, 'ФОРТЕЦЯ ВПАЛА!', `Захисники трималися до Хвилі ${this.fortressWave}/5.`);
      } else if (this.fortressWave >= 5 && enemiesAlive === 0 && !this.isGameOver) {
        this.isGameOver = true;
        this.sound.playVictory();
        this.showStatusBanner(true, 'ФОРТЕЦЮ ВРЯТОВАНО!', 'Усі 5 хвиль штурму відбито сніговим кулеметом!');
      }
      return;
    }

    if (this.mode === 'assault') {
      if (enemiesAlive === 0 && !this.isGameOver) {
        this.isGameOver = true;
        this.sound.playVictory();
        this.showStatusBanner(true, 'ШТУРМ УСПІШНИЙ!', 'Ворожі снігові бункери прорвано та захоплено!');
      } else if (playersAlive === 0 && !this.isGameOver) {
        this.isGameOver = true;
        this.sound.playDefeat();
        this.showStatusBanner(false, 'ШТУРМ ЗІРВАНО!', 'Штурмовий загін зазнав поразки перед бункерами.');
      }
      return;
    }

    if (this.isCoopMode()) {
      const won = this.coopStyle === 'waves'
        ? (this.fortressWave >= 5 && enemiesAlive === 0)
        : (enemiesAlive === 0);
      if (won && !this.isGameOver) {
        this.isGameOver = true;
        this.sound.playVictory();
        this.showStatusBanner(
          true,
          'КООП ПЕРЕМОГА!',
          this.coopStyle === 'waves'
            ? 'Команда друзів відбила всі 5 хвиль ворожих ботів!'
            : 'Команда друзів повністю розгромила загін ботів!'
        );
        if (this.network.isConnected && this.network.isHost) this.broadcastStateSync();
      } else if (playersAlive === 0 && !this.isGameOver) {
        this.isGameOver = true;
        this.sound.playDefeat();
        this.showStatusBanner(false, 'КООП ПОРАЗКА!', 'Боти здолали ваш загін — спробуйте ще раз!');
        if (this.network.isConnected && this.network.isHost) this.broadcastStateSync();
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

    if (enemiesAlive === 0 && !this.isGameOver) {
      this.isGameOver = true;
      this.snowballs = [];
      this.thermoses = [];
      this.sound.playVictory();
      this.showStatusBanner(
        true,
        'Червоні Перемогли!',
        'Усі бійці команди Зелених переможені!'
      );
      if (this.network.isConnected && this.network.isHost) {
        this.broadcastStateSync();
      }
    } else if (playersAlive === 0 && !this.isGameOver) {
      this.isGameOver = true;
      this.snowballs = [];
      this.thermoses = [];
      this.sound.playDefeat();
      this.showStatusBanner(
        false,
        'Зелені Перемогли!',
        'Усі бійці команди Червоних переможені!'
      );
      if (this.network.isConnected && this.network.isHost) {
        this.broadcastStateSync();
      }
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
      } else if (this.mode === 'fortress_defense') {
        this.spawnTimerEl.textContent = `🏰 Хвиля ${this.fortressWave}/5`;
      } else if (this.mode === 'assault') {
        this.spawnTimerEl.textContent = '⚔️ Штурм';
      } else if (this.isCoopMode()) {
        this.spawnTimerEl.textContent = this.coopStyle === 'waves'
          ? `🤝 Хвиля ${this.fortressWave}/5`
          : `🤝 ${this.mode === 'coop3' ? '3P' : '2P'} Кооп`;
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

    // Update Compact Tactical Ability Cooldown Strip in Top HUD Shell
    const sel = this.input.selectedUnit;
    if (sel) {
      const abShield = document.getElementById('abShield');
      const abWall = document.getElementById('abWall');
      const abIce = document.getElementById('abIce');
      const abBoulder = document.getElementById('abBoulder');
      const abThermos = document.getElementById('abThermos');

      if (abShield) {
        abShield.textContent = sel.sledShieldCooldown > 0
          ? `🛡️ ${Math.ceil(sel.sledShieldCooldown)}s`
          : `🛡️ ${sel.sledShieldHp}/2`;
        abShield.classList.toggle('active-ab', sel.isShielding);
        abShield.classList.toggle('cd-ab', sel.sledShieldCooldown > 0);
      }
      if (abWall) {
        const myWalls = this.playerWalls.filter(w => !w.destroyed && w.team === sel.team).length;
        abWall.textContent = sel.buildWallTimer > 0
          ? `🧱 ${Math.round(sel.buildWallProgress * 100)}%`
          : `🧱 ${myWalls}/2`;
        abWall.classList.toggle('active-ab', sel.buildWallTimer > 0);
      }
      if (abIce) {
        abIce.textContent = sel.icePatchCooldown > 0 ? `🧊 ${Math.ceil(sel.icePatchCooldown)}s` : '🧊 Лід';
        abIce.classList.toggle('cd-ab', sel.icePatchCooldown > 0);
      }
      if (abBoulder) {
        abBoulder.textContent = sel.boulderCooldown > 0 ? `🎳 ${Math.ceil(sel.boulderCooldown)}s` : '🎳 Брила';
        abBoulder.classList.toggle('cd-ab', sel.boulderCooldown > 0);
      }
      if (abThermos) {
        abThermos.textContent = sel.thermosCooldown > 0 ? `☕ ${Math.ceil(sel.thermosCooldown)}s` : '☕ Термос';
        abThermos.classList.toggle('cd-ab', sel.thermosCooldown > 0);
      }
    }
    // Update Fortress Defense Snow Reserve HUD Bar & Mobile Touch Button
    const showReserve = this.mode === 'fortress_defense';
    if (this.fortressReserveWrapEl) {
      this.fortressReserveWrapEl.classList.toggle('hidden', !showReserve);
    }
    if (this.touchReserveBtnEl) {
      this.touchReserveBtnEl.classList.toggle('hidden', !showReserve);
    }
    if (showReserve) {
      const pct = Math.max(0, Math.min(100, Math.round(this.fortressReserveCharge)));
      const isReady = pct >= 100;
      if (this.fortressReserveFillEl) {
        this.fortressReserveFillEl.style.width = `${pct}%`;
      }
      if (this.fortressReserveLabelEl) {
        this.fortressReserveLabelEl.textContent = isReady ? '⭐ [R] Підкріплення!' : `⭐ Резерв: ${pct}%`;
      }
      if (this.btnFortressReserveEl) {
        this.btnFortressReserveEl.classList.toggle('ready', isReady);
      }
      if (this.fortressReserveTooltipEl) {
        this.fortressReserveTooltipEl.classList.toggle('hidden', this.fortressReserveTooltipTimer <= 0);
      }
      if (this.touchReserveBtnEl) {
        this.touchReserveBtnEl.classList.toggle('ready', isReady);
      }
      if (this.touchReserveLblEl) {
        this.touchReserveLblEl.textContent = isReady ? 'Резерв!' : `${pct}%`;
      }
    }

    this.syncPauseUI();
  }

  private syncDropdowns(): void {
    const dSelect = document.getElementById('difficultySelect') as HTMLSelectElement | null;
    if (dSelect) dSelect.value = this.difficulty;
    const mSelect = document.getElementById('modeSelect') as HTMLSelectElement | null;
    if (mSelect) mSelect.value = this.mode;
    const bSelect = document.getElementById('battleSizeSelect') as HTMLSelectElement | null;
    if (bSelect) bSelect.value = this.battleSizePreset;
    const mapSelect = document.getElementById('mapSelect') as HTMLSelectElement | null;
    if (mapSelect) mapSelect.value = this.currentMapId.toString();

    const customBar = document.getElementById('customSquadBar');
    const isCustomActive = (this.mode === 'solo' || this.mode === 'team') && this.battleSizePreset === 'custom';
    if (customBar) {
      customBar.classList.toggle('hidden', !isCustomActive);
    }

    const headerModeLabel = document.getElementById('headerModeLabel');
    if (headerModeLabel) {
      headerModeLabel.textContent = this.getModeDisplayLabel();
    }
    const p2pHeaderCount = document.getElementById('p2pHeaderCount');
    if (p2pHeaderCount) {
      const total = this.network.isConnected ? Math.max(2, this.coopLobbyPlayers.length || (1 + this.network.connectedGuestCount)) : 0;
      p2pHeaderCount.textContent = total > 0 ? `${total}P` : '';
      p2pHeaderCount.classList.toggle('hidden', total === 0);
    }

    // Sync active highlight across the Mode Selection Cards (inside Mode Modal)
    const activeCardKey = isCustomActive ? 'custom' : this.mode;
    const cards = document.querySelectorAll<HTMLButtonElement>('.mode-card[data-card-mode]');
    cards.forEach((card) => {
      const isActive = card.dataset.cardMode === activeCardKey;
      card.classList.toggle('active', isActive);
      card.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });

    const coopSettingsBar = document.getElementById('coopSettingsBar');
    if (coopSettingsBar) {
      coopSettingsBar.classList.toggle('hidden', !this.isCoopMode());
    }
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

    // Apply Avalanche Rumble & Sustained Twin-Barrel Turret Micro-Shake
    const shake = Math.max(this.avalanche.shakeIntensity, this.turretMicroShake);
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

    // 1c. Deep Snow Drifts (slow + trip/boot hazard), Impact Splashes & Footsteps
    for (const drift of this.snowDrifts) {
      this.assets.drawSnowDrift(ctx, drift);
    }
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
    }

    // Segmented Snow Barrier Walls (Trench Warfare, Fortress Defense, Assault, Solo/Team)
    for (const barrier of this.snowBarriers) {
      this.assets.drawSnowBarrier(ctx, barrier);
    }

    // Stationary Machine Gun Nests & Snow-Gatling Turrets
    for (const nest of this.machineGunNests) {
      this.assets.drawMachineGunNest(ctx, nest, nest === this.activeControlledNest);
    }

    // 2c. Slippery Ice Patches, Wooden Snow Catapults, Permanent Base Bonfires & Collectible Boots
    for (const patch of this.icePatches) {
      this.assets.drawSlipperyIcePatch(ctx, patch);
    }
    for (const cat of this.catapults) {
      this.assets.drawSnowCatapult(ctx, cat);
    }
    for (const fire of this.campfires) {
      this.assets.drawCampfire(ctx, fire);
    }
    for (const boot of this.droppedBoots) {
      this.assets.drawDroppedBoot(ctx, boot);
    }
    for (const pw of this.playerWalls) {
      this.assets.drawPlayerSnowWall(ctx, pw);
    }
    for (const ms of this.movableShields) {
      this.assets.drawMovableSledShield(ctx, ms);
    }
    for (const b of this.iceBoulders) {
      this.assets.drawIceBoulder(ctx, b);
    }

    // 3. Obstacles (Snowbanks, Stone Walls, Boulders, Pine Trees) + Center Animated Christmas Tree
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

    // 3b. Center Animated Christmas Tree with Twinkling Fairy Lights!
    this.assets.drawChristmasTree(ctx, this.christmasTree.x, this.christmasTree.y, this.christmasTree.radius);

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

    // 5b. Medic Hot Thermos Healing Projectiles
    for (const th of this.thermoses) {
      this.assets.drawThermosProjectile(ctx, {
        id: th.id,
        cx: th.cx,
        cy: th.cy,
        cz: th.cz,
        groundY: th.groundY,
        ownerTeam: th.ownerTeam,
        dead: th.dead
      });
    }

    // 5c. Heavy Mortar Artillery Shells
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
          archetypeRole: (u.role === 'guardian' || u.role === 'sniper' || u.role === 'rusher' || u.role === 'vanguard' || u.role === 'engineer' || u.role === 'rifleman' || u.role === 'raider' || u.role === 'medic') ? u.role : undefined,
          isRepairing: !!(u as any).isRepairing,
          hasHat: u.hasHat,
          bootsCount: u.bootsCount,
          hasLeftArm: u.hasLeftArm,
          hasRightArm: u.hasRightArm,
          isManningGun: u.isManningGun,
          inTrenchBed: u.inTrenchBed,
          hpBarTimer: u.hpBarTimer,
          isCrawling: u.isCrawling,
          isTripped: u.isTripped,
          flightZ: u.flightZ,
          flightAngle: u.flightAngle,
          isShielding: u.isShielding,
          isCrouching: u.isCrouching,
          shieldAimAngle: u.shieldAimAngle,
          sledShieldHp: u.sledShieldHp,
          buildWallProgress: u.buildWallProgress,
          isSlipping: u.isSlipping,
          hasEarmuffBuff: u.hasEarmuffBuff,
          legInjuryTimer: u.legInjuryTimer,
          armInjuryTimer: u.armInjuryTimer,
          faceWashTimer: u.faceWashTimer,
          frostBlindTimer: u.frostBlindTimer,
          playerSlot: u.playerSlot,
          playerNick: u.playerNick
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

    // 7c. Manual Machine Gun / Snow-Gatling Targeting Reticle Preview
    if ((this.mode === 'trench_warfare' || this.mode === 'fortress_defense' || this.mode === 'assault') && this.activeControlledNest && !this.activeControlledNest.destroyed) {
      const mouse = this.input.mousePos;
      const nest = this.activeControlledNest;
      const canFire = nest.isGatlingTurret ? !nest.isOverheated : nest.isReadyToBurst;

      ctx.save();
      // Dashed tracer line from gun nest to mouse
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = canFire ? '#38bdf8' : '#f97316';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(nest.x, nest.y);
      ctx.lineTo(mouse.x, mouse.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target reticle
      ctx.fillStyle = canFire ? '#38bdf8' : '#f97316';
      ctx.beginPath();
      ctx.arc(mouse.x, mouse.y, 5, 0, Math.PI * 2);
      ctx.fill();

      // Top banner indicator
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = canFire ? '#38bdf8' : '#f97316';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(this.width / 2 - 210, 14, 420, 26, 6);
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (nest.isGatlingTurret) {
        if (!nest.isOverheated) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillText(`🔫 СНІГОВИЙ КУЛЕМЕТ: Утримуй ЛКМ (15/с) • Нагрів ${Math.round(nest.heat)}% (ПКМ/G — вихід)`, this.width / 2, 27);
        } else {
          const cd = nest.overheatTimer.toFixed(1);
          ctx.fillStyle = '#f97316';
          ctx.fillText(`♨️ КУЛЕМЕТ ПЕРЕГРІТИЙ: Охолодження (${cd}с)...`, this.width / 2, 27);
        }
      } else if (nest.isReadyToBurst) {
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

    // 8a. Fortress Defense Back-Gate Reinforcement Spawn Flash
    if (this.mode === 'fortress_defense' && this.fortressGateFlashTimer > 0) {
      const progress = 1 - this.fortressGateFlashTimer / 0.95;
      const alpha = Math.max(0, 1 - progress);
      const gx = 72;
      const gy = 360;
      ctx.save();
      const grad = ctx.createRadialGradient(gx, gy, 10, gx, gy, 54 + progress * 95);
      grad.addColorStop(0, `rgba(253, 224, 71, ${(alpha * 0.72).toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(56, 189, 248, ${(alpha * 0.42).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(gx, gy, 54 + progress * 95, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(254, 240, 138, ${(alpha * 0.92).toFixed(3)})`;
      ctx.lineWidth = 3 * (1 - progress * 0.5);
      ctx.beginPath();
      ctx.arc(gx, gy, 24 + progress * 86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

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

    // 10b. Temporary 1.5s Frost-Screen Blinder Overlay when local player's controlled unit is hit by RMB Mortar!
    if (
      this.input.selectedUnit &&
      this.input.selectedUnit.team === this.getLocalTeam() &&
      this.input.selectedUnit.frostBlindTimer > 0
    ) {
      this.assets.drawFrostScreenBlinder(ctx, this.width, this.height, this.input.selectedUnit.frostBlindTimer);
    }

    ctx.restore(); // end camera shake transform
  }
}
