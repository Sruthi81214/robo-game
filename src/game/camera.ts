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

export function triggerCameraShake(
  camera: CameraState,
  intensity: number,
  duration = 0.28,
): void {
  if (intensity >= camera.shakeIntensity || camera.shakeTimer <= 0.04) {
    camera.shakeIntensity = Math.max(camera.shakeIntensity, intensity);
    camera.shakeDuration = Math.max(camera.shakeDuration, duration);
    camera.shakeTimer = Math.max(camera.shakeTimer, duration);
    camera.shakeSeed += 1.618;
  }
}

/**
 * Updates camera tracking, area transition easing, boundary clamping, and smooth shake decay.
 * Never mutates any game world object positions.
 */
export function updateCamera(
  camera: CameraState,
  levelId: number,
  playerX: number,
  playerY: number,
  playerVx: number,
  playerVy: number,
  dt: number,
): void {
  const safeDt = Math.min(dt, 0.05);

  // 1. Smoothly interpolate zoom (for follow <-> overview transitions)
  const zoomAlpha = 1 - Math.exp(-7.5 * safeDt);
  camera.zoom += (camera.targetZoom - camera.zoom) * zoomAlpha;
  if (Math.abs(camera.targetZoom - camera.zoom) < 0.001) {
    camera.zoom = camera.targetZoom;
  }

  // 2. Detect facility room / area transitions
  const zone = findZoneAtWorldPos(levelId, playerX, playerY);
  if (zone && zone.id !== camera.currentZoneId) {
    camera.currentZoneId = zone.id;
    camera.currentZoneName = zone.name;
    camera.zoneBannerTimer = 2.6;
    camera.zoneTransitionTimer = 0.55;
  }
  if (camera.zoneBannerTimer > 0) {
    camera.zoneBannerTimer = Math.max(0, camera.zoneBannerTimer - safeDt);
  }
  if (camera.zoneTransitionTimer > 0) {
    camera.zoneTransitionTimer = Math.max(0, camera.zoneTransitionTimer - safeDt);
  }

  // 3. Smooth velocity look-ahead (gentle directional lead without overshoot or jitter)
  const maxLookAhead = camera.mode === 'follow' ? 28 : 0;
  const speedMag = Math.hypot(playerVx, playerVy);
  const desiredLookX = speedMag > 8 ? (playerVx / speedMag) * maxLookAhead : 0;
  const desiredLookY = speedMag > 8 ? (playerVy / speedMag) * maxLookAhead : 0;
  const lookAlpha = 1 - Math.exp(-4.2 * safeDt);
  camera.lookAheadX += (desiredLookX - camera.lookAheadX) * lookAlpha;
  camera.lookAheadY += (desiredLookY - camera.lookAheadY) * lookAlpha;

  // 4. Subtle focal blend toward room center during area transitions
  let focusX = playerX + camera.lookAheadX;
  let focusY = playerY + camera.lookAheadY;
  if (zone && camera.zoneTransitionTimer > 0 && camera.mode === 'follow') {
    const zoneCenterX = ((zone.minCol + zone.maxCol + 1) / 2) * TILE_SIZE;
    const zoneCenterY = ((zone.minRow + zone.maxRow + 1) / 2) * TILE_SIZE;
    const blend = (camera.zoneTransitionTimer / 0.55) * 0.14;
    focusX = focusX * (1 - blend) + zoneCenterX * blend;
    focusY = focusY * (1 - blend) + zoneCenterY * blend;
  }

  // 5. Compute clamped target origin (strictly inside world map boundaries)
  const desired = computeClampedCameraOrigin(
    focusX,
    focusY,
    camera.viewportWidth,
    camera.viewportHeight,
    camera.worldWidth,
    camera.worldHeight,
    camera.zoom,
  );
  camera.targetX = desired.x;
  camera.targetY = desired.y;

  // 6. Frame-rate independent exponential smoothing (softer glide during room transitions)
  const effectiveSpeed = camera.zoneTransitionTimer > 0 ? 4.6 : camera.followSpeed;
  const posAlpha = 1 - Math.exp(-effectiveSpeed * safeDt);
  camera.x += (camera.targetX - camera.x) * posAlpha;
  camera.y += (camera.targetY - camera.y) * posAlpha;

  // Eliminate micro sub-pixel creep when camera settles on target
  if (Math.abs(camera.targetX - camera.x) < 0.08) camera.x = camera.targetX;
  if (Math.abs(camera.targetY - camera.y) < 0.08) camera.y = camera.targetY;

  // Re-clamp final position strictly to map bounds
  const clampedFinal = computeClampedCameraOrigin(
    camera.x + camera.viewportWidth / (2 * camera.zoom),
    camera.y + camera.viewportHeight / (2 * camera.zoom),
    camera.viewportWidth,
    camera.viewportHeight,
    camera.worldWidth,
    camera.worldHeight,
    camera.zoom,
  );
  camera.x = clampedFinal.x;
  camera.y = clampedFinal.y;

  // 7. Smooth multi-frequency decaying camera shake (avoids harsh jagged noise)
  if (camera.shakeTimer > 0 && camera.shakeIntensity > 0.05) {
    camera.shakeTimer = Math.max(0, camera.shakeTimer - safeDt);
    const ratio = camera.shakeDuration > 0 ? camera.shakeTimer / camera.shakeDuration : 0;
    const mag = camera.shakeIntensity * ratio * ratio;
    const t = camera.shakeSeed * 19.7 + (camera.shakeDuration - camera.shakeTimer) * 48;
    const rawSx = Math.sin(t * 1.15) * mag + Math.cos(t * 2.31) * mag * 0.35;
    const rawSy = Math.cos(t * 1.37) * mag + Math.sin(t * 2.09) * mag * 0.35;

    // Keep shake safely bounded when zoomed in so no void outside map appears
    const viewW = camera.viewportWidth / camera.zoom;
    const viewH = camera.viewportHeight / camera.zoom;
    const maxCamX = Math.max(0, camera.worldWidth - viewW);
    const maxCamY = Math.max(0, camera.worldHeight - viewH);

    if (maxCamX > 0) {
      camera.shakeOffsetX = clamp(camera.x + rawSx, 0, maxCamX) - camera.x;
    } else {
      camera.shakeOffsetX = rawSx;
    }
    if (maxCamY > 0) {
      camera.shakeOffsetY = clamp(camera.y + rawSy, 0, maxCamY) - camera.y;
    } else {
      camera.shakeOffsetY = rawSy;
    }

    if (camera.shakeTimer <= 0) {
      camera.shakeIntensity = 0;
      camera.shakeDuration = 0;
      camera.shakeOffsetX = 0;
      camera.shakeOffsetY = 0;
    }
  } else {
    camera.shakeOffsetX = 0;
    camera.shakeOffsetY = 0;
  }
}

/**
 * Returns the effective camera world-space top-left including shake offset,
 * snapped cleanly to avoid sub-pixel tile seam jitter.
 */
export function getCameraRenderOrigin(camera: CameraState): Vec2 {
  const rx = camera.x + camera.shakeOffsetX;
  const ry = camera.y + camera.shakeOffsetY;
  return {
    x: Math.round(rx * 2) / 2,
    y: Math.round(ry * 2) / 2,
  };
}

/**
 * Converts a world coordinate (px in facility space) to a screen coordinate (px in canvas viewport).
 */
export function worldToScreen(camera: CameraState, wx: number, wy: number): Vec2 {
  const origin = getCameraRenderOrigin(camera);
  return {
    x: (wx - origin.x) * camera.zoom,
    y: (wy - origin.y) * camera.zoom,
  };
}

/**
 * Converts a screen coordinate (px in canvas viewport) to a world coordinate (px in facility space).
 */
export function screenToWorld(camera: CameraState, sx: number, sy: number): Vec2 {
  const origin = getCameraRenderOrigin(camera);
  return {
    x: sx / camera.zoom + origin.x,
    y: sy / camera.zoom + origin.y,
  };
}

/**
 * Computes the currently visible world rectangle and tile index range for viewport culling.
 */
export function getVisibleWorldBounds(camera: CameraState, margin = 48): VisibleWorldBounds {
  const origin = getCameraRenderOrigin(camera);
  const viewW = camera.viewportWidth / camera.zoom;
  const viewH = camera.viewportHeight / camera.zoom;

  const minX = Math.max(0, origin.x - margin);
  const minY = Math.max(0, origin.y - margin);
  const maxX = Math.min(camera.worldWidth, origin.x + viewW + margin);
  const maxY = Math.min(camera.worldHeight, origin.y + viewH + margin);

  return {
    minX,
    minY,
    maxX,
    maxY,
    minCol: Math.max(0, Math.floor(minX / TILE_SIZE)),
    maxCol: Math.min(GRID_COLS - 1, Math.floor(maxX / TILE_SIZE)),
    minRow: Math.max(0, Math.floor(minY / TILE_SIZE)),
    maxRow: Math.min(GRID_ROWS - 1, Math.floor(maxY / TILE_SIZE)),
  };
}

export function isRectVisible(
  bounds: VisibleWorldBounds,
  x: number,
  y: number,
  w: number,
  h: number,
): boolean {
  return x + w >= bounds.minX && x <= bounds.maxX && y + h >= bounds.minY && y <= bounds.maxY;
}

export function isCircleVisible(
  bounds: VisibleWorldBounds,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  return (
    cx + radius >= bounds.minX &&
    cx - radius <= bounds.maxX &&
    cy + radius >= bounds.minY &&
    cy - radius <= bounds.maxY
  );
}
