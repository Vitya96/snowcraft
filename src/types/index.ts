// === CORE TYPES & ENUMS ===

export interface Vector2D {
  x: number;
  y: number;
}

export type Team = 'player' | 'enemy';

export enum UnitState {
  Idle = 'idle',
  Moving = 'moving',
  Charging = 'charging',
  Crawling = 'crawling',
  Airborne = 'airborne',
  Stunned = 'stunned',
  KnockedOut = 'knockedOut'
}

export type ObstacleType = 'snowbank' | 'pinetree' | 'wall' | 'rock';

export type GameMode = 'solo' | 'fortress_defense' | 'assault' | 'coop2' | 'coop3' | 'duel' | 'team' | 'horde' | 'defense_line' | 'trench_warfare';

export type CoopStyle = 'squad' | 'waves';

export interface CoopLobbyPlayer {
  slot: 1 | 2 | 3;
  peerId: string;
  nick: string;
  team: Team;
  unitId: number | null;
  ready: boolean;
}

export type BattleSizePreset = 'classic' | 'platoon' | 'custom';

export type MatchPhase = 'placement' | 'combat';

export interface AvalancheSyncData {
  state: 'idle' | 'warning' | 'rolling';
  x: number;
  y: number;
  radius: number;
  angle: number;
  warningTimer: number;
  laneX: number;
}

export type AIDifficulty = 'easy' | 'normal' | 'hard';

export type AIState = 'SEEK_COVER' | 'PEEK_AND_AIM' | 'FLANK' | 'DODGE' | 'RETREAT' | 'GET_POWERUP' | 'BAIT_STRAFE' | 'CROSSFIRE_SYNC' | 'REPAIR_BARRIER' | 'TRENCH_DUCK' | 'RAID_RUSH' | 'HEAL_ALLY' | 'CRAWL_BACK';

export type AIRole = 'distractor' | 'flanker' | 'artillery' | 'guardian' | 'sniper' | 'rusher' | 'vanguard' | 'engineer' | 'rifleman' | 'raider' | 'medic';

export type PowerUpType = 'mega_snowball' | 'tri_shot' | 'snow_shield';

export interface PowerUpItem {
  id: number;
  type: PowerUpType;
  x: number;
  y: number;
  radius: number;
  collected: boolean;
  pulsePhase: number;
}

export interface MapDefinition {
  id: number;
  name: string;
  nameUk: string;
  surface: 'normal' | 'ice' | 'blizzard';
  bgTop: string;
  bgBottom: string;
  windSpeed: number; // Horizontal drift in px/sec
  hasIce: boolean;
  iceBounds?: { cx: number; cy: number; rx: number; ry: number };
  obstacles: Array<{
    id: number;
    type: ObstacleType;
    x: number;
    y: number;
    w?: number;
    h?: number;
    r?: number;
    maxHp?: number;
  }>;
}

export interface AIDifficultyParams {
  aimSpreadDeg: number;       // Accuracy error in degrees
  predictiveAim: boolean;     // Whether bot leads moving targets
  chargeDuration: number;     // Throw charge speed
  dodgeChance: number;        // 0 to 1
  dodgeDelayMin: number;      // Humanized reaction delay min in seconds (0.12s - 0.25s)
  dodgeDelayMax: number;      // Humanized reaction delay max in seconds
  fovDegrees: number;         // Field of view in degrees (e.g. 150)
  jukeChance: number;         // Probability to juke/feint
  repositionIntervalMin: number;
  repositionIntervalMax: number;
  aggression: number;         // 0 to 1 push aggressiveness
  seekCoverChance: number;    // Probability to prioritize cover
  anticipationChance: number; // Dodges when player starts aiming at them
  powerupDesire: number;      // 0 to 1 willingness to fetch powerups
}

// Particle effect
export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  color: string;
  life: number;
  maxLife: number;
}

// Network P2P synchronization types
export interface UnitSyncData {
  id: number;
  team: Team;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  state: UnitState;
  facing: number;
  chargePower: number;
  stunTimer: number;
  isBot: boolean;
  difficulty?: AIDifficulty;
  role?: AIRole;
  activePowerup?: PowerUpType | null;
  speechText?: string | null;
  hasHat?: boolean;
  bootsCount?: number;
  isCrawling?: boolean;
  isTripped?: boolean;
  flightZ?: number;
  flightAngle?: number;
  // Defensive & Tactical States
  isShielding?: boolean;
  isCrouching?: boolean;
  shieldAimAngle?: number;
  sledShieldHp?: number;
  sledShieldCooldown?: number;
  buildWallProgress?: number; // 0..1 while digging wall (C)
  isSlipping?: boolean;
  frostBlindTimer?: number;
  faceWashTimer?: number;
  hasEarmuffBuff?: boolean;
  boulderCooldown?: number;
  icePatchCooldown?: number;
  thermosCooldown?: number;
  // Localized Limb Injuries (Leg 4s -60% speed, Arm 3.5s no throwing)
  legInjuryTimer?: number;
  armInjuryTimer?: number;
  // Co-op Human Hero Slot (1=Gold, 2=Cyan, 3=Lime) & Nickname
  playerSlot?: 1 | 2 | 3;
  playerNick?: string;
}

export interface PlayerSnowWall {
  id: number;
  team: Team;
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export interface MovableSledShield {
  id: number;
  team: Team;
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export interface SlipperyIcePatch {
  id: number;
  team: Team;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
}

export interface IceBoulderData {
  id: number;
  ownerTeam: Team;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  life: number;
  dead: boolean;
}

export interface SnowDriftZone {
  id: number;
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export interface DroppedBootItem {
  id: number;
  x: number;
  y: number;
  team: Team;
  collected: boolean;
}

export interface SnowCatapultData {
  id: number;
  team: Team;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  cooldown: number;
  armAngle: number;
}

export interface ThermosSyncData {
  id: number;
  cx: number;
  cy: number;
  cz: number;
  groundY: number;
  ownerTeam: Team;
  dead: boolean;
}

export interface CampfireData {
  id: number;
  x: number;
  y: number;
  team: Team;
  life: number;
  maxLife: number;
  radius: number;
  isPermanent?: boolean;
}

export interface SnowballSyncData {
  id: number;
  cx: number;
  cy: number;
  cz: number;
  groundY: number;
  dead: boolean;
  ownerTeam: Team;
  isMega?: boolean;
  isHighArc?: boolean;
  isSlush?: boolean;
}

export interface ObstacleSyncData {
  id: number;
  type: ObstacleType;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  radius?: number;
  width?: number;
  height?: number;
}

export interface GameStateSync {
  units: UnitSyncData[];
  snowballs: SnowballSyncData[];
  obstacles: ObstacleSyncData[];
  powerups: Array<{ id: number; type: PowerUpType; x: number; y: number; collected: boolean }>;
  playersAlive: number;
  enemiesAlive: number;
  gameOver: boolean;
  winner: string | null;
  mode: GameMode;
  difficulty: AIDifficulty;
  mapId: number;
  windSpeed: number;
  // Horde Mode extras
  waveNumber?: number;
  survivalTime?: number;
  hordeScore?: number;
  isHordeMode?: boolean;
  // Defense Line extras
  cannonRedHp?: number;
  cannonGreenHp?: number;
  nextReinforcementTimer?: number;
  // Trench Warfare extras
  alliedTickets?: number;
  enemyTickets?: number;
  suddenDeath?: boolean;
  // Placement Phase & Interactive Rolling Snowball Hazard
  matchPhase?: MatchPhase;
  placementTimer?: number;
  hostReady?: boolean;
  guestReady?: boolean;
  avalanche?: AvalancheSyncData;
  // Funny Hazards & Medic Mechanics
  droppedBoots?: DroppedBootItem[];
  thermoses?: ThermosSyncData[];
  campfires?: CampfireData[];
  catapults?: SnowCatapultData[];
  snowDrifts?: SnowDriftZone[];
  // Defensive Structures, Ice Patches, Movable Sled-Shields & Boulders
  playerWalls?: PlayerSnowWall[];
  movableShields?: MovableSledShield[];
  icePatches?: SlipperyIcePatch[];
  iceBoulders?: IceBoulderData[];
  // Co-op Multiplayer State (up to 3 human heroes on Team Red)
  coopPlayers?: CoopLobbyPlayer[];
  coopBotCount?: number;
  coopStyle?: CoopStyle;
  fortressWave?: number;
  fortressReserveCharge?: number;
}

export interface GuestAbilityInputs {
  shield: boolean;
  buildWall: boolean;
  icePatch: boolean;
  boulder: boolean;
  thermos: boolean;
  burstShot: boolean;
}

export interface GuestInputKeys {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export interface GuestInputAim {
  x: number;
  y: number;
  isAiming: boolean;
  isShooting: boolean;
}

export type NetworkMessage =
  | { type: 'LOBBY_UPDATE'; roomCode: string; mode: GameMode; difficulty: AIDifficulty; mapId: number; guestConnected: boolean; coopPlayers?: CoopLobbyPlayer[]; coopBotCount?: number; coopStyle?: CoopStyle }
  | { type: 'START_MATCH'; mode: GameMode; difficulty: AIDifficulty; mapId: number; coopBotCount?: number; coopStyle?: CoopStyle }
  | { type: 'STATE_SYNC'; state: GameStateSync }
  | { type: 'PLAYER_HELLO'; nick: string }
  | { type: 'ASSIGN_SLOT'; slot: 1 | 2 | 3; team: Team; unitId: number | null; players: CoopLobbyPlayer[] }
  | { type: 'GUEST_INPUT'; selectedUnitId: number | null; keys: GuestInputKeys; aim: GuestInputAim; abilities?: GuestAbilityInputs }
  | { type: 'INPUT_MOVE'; unitId: number; tx: number; ty: number }
  | { type: 'INPUT_PLACE_UNIT'; unitId: number; x: number; y: number }
  | { type: 'INPUT_SELECT_UNIT'; unitId: number }
  | { type: 'INPUT_QUICK_THROW'; unitId: number; aimX: number; aimY: number }
  | { type: 'INPUT_START_CHARGE'; unitId: number; aimX: number; aimY: number }
  | { type: 'INPUT_UPDATE_CHARGE'; unitId: number; aimX: number; aimY: number }
  | { type: 'INPUT_RELEASE_THROW'; unitId: number }
  | { type: 'PLAYER_READY' }
  | { type: 'ACTIVATE_POWERUP'; unitId: number; powerup: PowerUpType }
  | { type: 'RESTART_MATCH' };
