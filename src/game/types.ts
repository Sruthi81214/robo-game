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

