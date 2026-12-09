import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CameraMode,
  CameraState,
  FacilityZone,
  GRID_COLS,
  GRID_ROWS,
  TILE_SIZE,
  Vec2,
} from './types';

export const DEFAULT_FOLLOW_ZOOM = 1.24;
export const OVERVIEW_ZOOM = 1.0;

export interface VisibleWorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
}

/**
 * Named facility zones per level so the camera smoothly eases transitions
 * when the player explores new rooms and corridors.
 */
export const LEVEL_ZONES: Record<number, FacilityZone[]> = {
  1: [
    { id: 'l1_maint', name: 'Maintenance Bay', minCol: 1, minRow: 9, maxCol: 10, maxRow: 14 },
    { id: 'l1_relay', name: 'Relay Hall', minCol: 1, minRow: 1, maxCol: 10, maxRow: 8 },
    { id: 'l1_concourse', name: 'Central Concourse', minCol: 10, minRow: 1, maxCol: 18, maxRow: 14 },
    { id: 'l1_lab', name: 'Security Lab', minCol: 18, minRow: 1, maxCol: 26, maxRow: 8 },
    { id: 'l1_gen', name: 'Generator Chamber', minCol: 18, minRow: 8, maxCol: 26, maxRow: 14 },
  ],
  2: [
    { id: 'l2_airlock', name: 'Entry Airlock', minCol: 1, minRow: 8, maxCol: 8, maxRow: 14 },
    { id: 'l2_cryo', name: 'West Cryo-Corridor', minCol: 1, minRow: 1, maxCol: 8, maxRow: 8 },
    { id: 'l2_research', name: 'North Research Lab', minCol: 8, minRow: 1, maxCol: 19, maxRow: 8 },
    { id: 'l2_foundry', name: 'South Foundry Hall', minCol: 8, minRow: 8, maxCol: 19, maxRow: 14 },
    { id: 'l2_relay', name: 'East Relay Bay', minCol: 19, minRow: 1, maxCol: 26, maxRow: 8 },
    { id: 'l2_reactor', name: 'Reactor Core Chamber', minCol: 19, minRow: 8, maxCol: 26, maxRow: 14 },
  ],
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function findZoneAtWorldPos(levelId: number, wx: number, wy: number): FacilityZone | null {
  const zones = LEVEL_ZONES[levelId];
  if (!zones) return null;
  const col = wx / TILE_SIZE;
  const row = wy / TILE_SIZE;
  for (const zone of zones) {
    if (col >= zone.minCol && col <= zone.maxCol + 1 && row >= zone.minRow && row <= zone.maxRow + 1) {
      return zone;
    }
  }
  return null;
}

/**
 * Computes clamped top-left world coordinates for a camera centered on (focusX, focusY)
 * at a given zoom level so areas outside the facility map are never visible.
 */
export function computeClampedCameraOrigin(
  focusX: number,
  focusY: number,
  viewportWidth: number,
  viewportHeight: number,
  worldWidth: number,
  worldHeight: number,
  zoom: number,
): Vec2 {
  const safeZoom = Math.max(0.5, zoom);
  const viewW = viewportWidth / safeZoom;
  const viewH = viewportHeight / safeZoom;

  let x: number;
  if (viewW >= worldWidth) {
    x = (worldWidth - viewW) / 2;
  } else {
    x = clamp(focusX - viewW / 2, 0, worldWidth - viewW);
  }

  let y: number;
  if (viewH >= worldHeight) {
    y = (worldHeight - viewH) / 2;
  } else {
    y = clamp(focusY - viewH / 2, 0, worldHeight - viewH);
  }

  return { x, y };
}

export function createCamera(
  levelId: number,
  targetX: number,
  targetY: number,
  mode: CameraMode = 'follow',
  worldWidth = CANVAS_WIDTH,
  worldHeight = CANVAS_HEIGHT,
  viewportWidth = CANVAS_WIDTH,
  viewportHeight = CANVAS_HEIGHT,
): CameraState {
  const zoom = mode === 'follow' ? DEFAULT_FOLLOW_ZOOM : OVERVIEW_ZOOM;
  const origin = computeClampedCameraOrigin(
    targetX,
    targetY,
    viewportWidth,
    viewportHeight,
    worldWidth,
    worldHeight,
    zoom,
  );
  const initialZone = findZoneAtWorldPos(levelId, targetX, targetY);

  return {
    x: origin.x,
    y: origin.y,
    targetX: origin.x,
    targetY: origin.y,
    viewportWidth,
    viewportHeight,
    worldWidth,
    worldHeight,
    zoom,
    targetZoom: zoom,
    mode,
    followSpeed: 6.8,
    lookAheadX: 0,
    lookAheadY: 0,
    shakeIntensity: 0,
    shakeDuration: 0,
    shakeTimer: 0,
    shakeSeed: 0,
    shakeOffsetX: 0,
    shakeOffsetY: 0,
    currentZoneId: initialZone?.id ?? null,
    currentZoneName: initialZone?.name ?? null,
    zoneBannerTimer: initialZone ? 2.4 : 0,
    zoneTransitionTimer: 0,
  };
}

export function setCameraMode(camera: CameraState, mode: CameraMode): void {
  camera.mode = mode;
  camera.targetZoom = mode === 'follow' ? DEFAULT_FOLLOW_ZOOM : OVERVIEW_ZOOM;
}

export function toggleCameraMode(camera: CameraState): CameraMode {
  const next: CameraMode = camera.mode === 'follow' ? 'overview' : 'follow';
  setCameraMode(camera, next);
  return next;
}
