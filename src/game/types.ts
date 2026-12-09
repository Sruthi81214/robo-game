export const TILE_SIZE = 40;
export const GRID_COLS = 28;
export const GRID_ROWS = 16;
export const CANVAS_WIDTH = GRID_COLS * TILE_SIZE; // 1120
export const CANVAS_HEIGHT = GRID_ROWS * TILE_SIZE; // 640

export type ScreenMode =
  | 'MENU'
  | 'LEVEL_SELECT'
  | 'INSTRUCTIONS'
  | 'PLAYING'
  | 'PAUSED'
  | 'LEVEL_COMPLETE'
  | 'VICTORY'
  | 'GAME_OVER';

export type TileType = 'wall' | 'glass' | 'floor' | 'platform' | 'lab' | 'crate';

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Vec2 {
  x: number;
  y: number;
}

export type CameraMode = 'follow' | 'overview';

export interface FacilityZone {
  id: string;
  name: string;
  minCol: number;
  minRow: number;
  maxCol: number;
  maxRow: number;
}

export interface CameraState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  viewportWidth: number;
  viewportHeight: number;
  worldWidth: number;
  worldHeight: number;
  zoom: number;
  targetZoom: number;
  mode: CameraMode;
  followSpeed: number;
  lookAheadX: number;
  lookAheadY: number;
  shakeIntensity: number;
  shakeDuration: number;
  shakeTimer: number;
  shakeSeed: number;
  shakeOffsetX: number;
  shakeOffsetY: number;
  currentZoneId: string | null;
  currentZoneName: string | null;
  zoneBannerTimer: number;
  zoneTransitionTimer: number;
}

export type BatteryType = 'small' | 'medium' | 'large';

export interface BatteryTierConfig {
  type: BatteryType;
  label: string;
  energyValue: number;
  scoreBonus: number;
  pickupRadius: number;
  primaryColor: string;
  glowColor: string;
  coreColor: string;
}

export const BATTERY_TIERS: Record<BatteryType, BatteryTierConfig> = {
  small: {
    type: 'small',
    label: 'Small Battery',
    energyValue: 10,
    scoreBonus: 100,
    pickupRadius: 24,
    primaryColor: '#38BDF8',
    glowColor: 'rgba(56, 189, 248,',
    coreColor: '#BAE6FD',
  },
  medium: {
    type: 'medium',
    label: 'Medium Battery',
    energyValue: 25,
    scoreBonus: 200,
    pickupRadius: 26,
    primaryColor: '#22D3EE',
    glowColor: 'rgba(34, 211, 238,',
    coreColor: '#CFFAFE',
  },
  large: {
    type: 'large',
    label: 'Large Battery',
    energyValue: 50,
    scoreBonus: 350,
    pickupRadius: 29,
    primaryColor: '#06B6D4',
    glowColor: 'rgba(6, 182, 212,',
    coreColor: '#E0F2FE',
  },
};

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  facing: Direction;
  facingAngle: number;
  walkCycle: number;
  idleTimer: number;
  moving: boolean;
  health: number;
  maxHealth: number;
  invincibleTimer: number;
  hitFlashTimer: number;
  damageRecoil: number;
  energy: number;
  energyCells: number;
  interactFlash: number;
  stepTimer: number;
  knockbackX: number;
  knockbackY: number;
}

export interface EnergyCell {
  id: string;
  x: number;
  y: number;
  batteryType: BatteryType;
  energyValue: number;
  scoreBonus: number;
  collected: boolean;
  bobOffset: number;
  spinPhase: number;
}

export interface RepairKit {
  id: string;
  x: number;
  y: number;
  healAmount: number;
  collected: boolean;
  bobOffset: number;
}

export interface SwitchObj {
  id: string;
  code: string; // 'A', 'B', 'C'
  label: string;
  x: number;
  y: number;
  activated: boolean;
  toggleable: boolean;
  targetIds: string[];
  color: string;
}

export interface DoorObj {
  id: string;
  code: string;
  col: number;
  row: number;
  cols: number;
  rows: number;
  open: boolean;
  openProgress: number; // 0 = closed, 1 = open
  color: string;
  requiresGeneratorId?: string;
}

export interface GeneratorObj {
  id: string;
  label: string;
  x: number;
  y: number;
  requiredEnergy: number;
  insertedEnergy: number;
  activated: boolean;
  spinAngle: number;
  powerPulse: number;
  unlockDoorIds: string[];
  lightRadius: number;
}

export interface TerminalObj {
  id: string;
  kind: 'info' | 'repair' | 'salvage';
  label: string;
  message: string;
  x: number;
  y: number;
  used: boolean;
  healAmount?: number;
  scoreBonus?: number;
}

export interface ElectricFloorHazard {
  id: string;
  col: number;
  row: number;
  cols: number;
  rows: number;
  cycleDuration: number;
  activeDuration: number;
  warningDuration: number;
  phaseOffset: number;
  state: 'safe' | 'warning' | 'active';
  timer: number;
  damage: number;
}

export interface LaserHazard {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  orientation: 'horizontal' | 'vertical';
  enabled: boolean; // disabled permanently/toggled by switch
  timed: boolean;
  cycleDuration: number;
  activeDuration: number;
  warningDuration: number;
  phaseOffset: number;
  state: 'off' | 'warning' | 'active';
  code?: string;
  color: string;
  damage: number;
}

export interface FallingDebrisHazard {
  id: string;
  x: number;
  y: number;
  radius: number;
  cycleDuration: number;
  warningDuration: number;
  phaseOffset: number;
  state: 'idle' | 'warning' | 'falling' | 'impact';
  progress: number; // 0..1 within current phase
  fallY: number;
  impactTimer: number;
  damage: number;
  hasHitCurrentDrop: boolean;
}

export interface MalfunctioningMachine {
  id: string;
  x: number;
  y: number;
  radius: number;
  cycleDuration: number;
  warningDuration: number;
  burstDuration: number;
  phaseOffset: number;
  state: 'idle' | 'warning' | 'burst';
  timer: number;
  damage: number;
}

export interface EnemyRobot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  waypoints: Vec2[];
  currentWaypoint: number;
  patrolSpeed: number;
  chaseSpeed: number;
  visionRange: number;
  visionAngle: number; // half-angle in radians
  facingAngle: number;
  state: 'patrol' | 'alert' | 'chase' | 'return';
  alertTimer: number;
  loseSightTimer: number;
  lastKnownPlayerPos: Vec2 | null;
  wheelPhase: number;
  damage: number;
}

export interface ConduitPath {
  id: string;
  points: Vec2[];
  sourceType: 'switch' | 'generator';
  sourceId: string;
  color: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'spark' | 'dust' | 'ring' | 'energy';
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface InteractPrompt {
  id: string;
  x: number;
  y: number;
  label: string;
  canAct: boolean;
}

export interface LevelDefinition {
  id: number;
  name: string;
  sector: string;
  difficulty: 'Tutorial' | 'Advanced';
  description: string;
  timeLimit: number;
  mapRows: string[];
  playerSpawn: Vec2;
  cells: Array<{ id: string; col: number; row: number; batteryType: BatteryType }>;
  repairKits: Array<{ id: string; col: number; row: number; healAmount?: number }>;
  switches: Array<{
    id: string;
    code: string;
    label: string;
    col: number;
    row: number;
    toggleable?: boolean;
    targetIds: string[];
    color: string;
  }>;
  doors: Array<{
    id: string;
    code: string;
    col: number;
    row: number;
    cols: number;
    rows: number;
    color: string;
    requiresGeneratorId?: string;
  }>;
  generators: Array<{
    id: string;
    label: string;
    col: number;
    row: number;
    requiredEnergy: number;
    unlockDoorIds: string[];
    lightRadius: number;
  }>;
  terminals: Array<{
    id: string;
    kind: 'info' | 'repair' | 'salvage';
    label: string;
    message: string;
    col: number;
    row: number;
    healAmount?: number;
    scoreBonus?: number;
  }>;
  electricFloors: Array<{
    id: string;
    col: number;
    row: number;
    cols: number;
    rows: number;
    cycleDuration: number;
    activeDuration: number;
    warningDuration: number;
    phaseOffset: number;
  }>;
  lasers: Array<{
    id: string;
    col1: number;
    row1: number;
    col2: number;
    row2: number;
    orientation: 'horizontal' | 'vertical';
    timed: boolean;
    cycleDuration: number;
    activeDuration: number;
    warningDuration: number;
    phaseOffset: number;
    code?: string;
    color: string;
  }>;
  debrisZones: Array<{
    id: string;
    col: number;
    row: number;
    radius: number;
    cycleDuration: number;
    warningDuration: number;
    phaseOffset: number;
  }>;
  malfunctioningMachines: Array<{
    id: string;
    col: number;
    row: number;
    radius: number;
    cycleDuration: number;
    warningDuration: number;
    burstDuration: number;
    phaseOffset: number;
  }>;
  enemies: Array<{
    id: string;
    waypoints: Array<{ col: number; row: number }>;
    patrolSpeed: number;
    chaseSpeed: number;
    visionRange: number;
    visionAngleDeg: number;
  }>;
  conduits: Array<{
    id: string;
    points: Array<{ col: number; row: number }>;
    sourceType: 'switch' | 'generator';
    sourceId: string;
    color: string;
  }>;
}

export interface HudSnapshot {
  levelId: number;
  levelName: string;
  sector: string;
  score: number;
  timeRemaining: number;
  timeLimit: number;
  health: number;
  maxHealth: number;
  energy: number;
  energyCells: number;
  energyDeposited: number;
  totalEnergyRequired: number;
  energyRequiredRemaining: number;
  totalEnergyCollected: number;
  totalEnergyInLevel: number;
  totalCellsCollected: number;
  totalCellsInLevel: number;
  generatorsRestored: number;
  totalGenerators: number;
  objectiveText: string;
  toastText: string | null;
  enemiesAlerted: number;
  damageFlash: boolean;
  lowHealthWarning: boolean;
  invincible: boolean;
  powerSurgeActive: boolean;
  cameraMode: CameraMode;
  currentZoneName: string | null;
}

export interface LevelResult {
  levelId: number;
  levelName: string;
  sector: string;
  baseScore: number;
  score: number;
  completionTime: number;
  timeRemaining: number;
  timeLimit: number;
  timeBonus: number;
  healthRemaining: number;
  maxHealth: number;
  healthBonus: number;
  cellsCollected: number;
  totalCells: number;
  energyCollected: number;
  totalEnergyInLevel: number;
  generatorsRestored: number;
  totalGenerators: number;
  reason?: 'health' | 'time';
  isNewRecord?: boolean;
}

export interface GameWorld {
  level: LevelDefinition;
  tiles: TileType[][];
  player: PlayerState;
  cells: EnergyCell[];
  repairKits: RepairKit[];
  switches: SwitchObj[];
  doors: DoorObj[];
  generators: GeneratorObj[];
  terminals: TerminalObj[];
  electricFloors: ElectricFloorHazard[];
  lasers: LaserHazard[];
  debrisZones: FallingDebrisHazard[];
  malfunctioningMachines: MalfunctioningMachine[];
  enemies: EnemyRobot[];
  conduits: ConduitPath[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  activePrompt: InteractPrompt | null;
  score: number;
  timeRemaining: number;
  elapsed: number;
  totalCellsCollected: number;
  totalEnergyCollected: number;
  totalEnergyInLevel: number;
  screenShake: number;
  damageFlashTimer: number;
  powerSurgeTimer: number;
  fadeAlpha: number;
  toastText: string | null;
  toastTimer: number;
  tutorialFlags: {
    moved: boolean;
    collectedCell: boolean;
    usedTerminal: boolean;
    usedSwitch: boolean;
  };
  status: 'active' | 'won' | 'lost';
  loseReason?: 'health' | 'time';
  camera: CameraState;
}
