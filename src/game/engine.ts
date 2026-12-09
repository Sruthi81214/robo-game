import { DamageAudioKind, soundEngine } from './audio';
import { createCamera, triggerCameraShake, updateCamera } from './camera';
import { LEVELS, parseMapRows } from './levels';
import {
  BATTERY_TIERS,
  CameraMode,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  Direction,
  EnemyRobot,
  GameWorld,
  GRID_COLS,
  GRID_ROWS,
  HudSnapshot,
  InteractPrompt,
  LevelDefinition,
  LevelResult,
  TILE_SIZE,
  TileType,
} from './types';

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

function isWalkableTileType(tile: TileType | undefined): boolean {
  return tile === 'floor' || tile === 'platform';
}

function resolveSafePickupPosition(
  tiles: TileType[][],
  col: number,
  row: number,
): { x: number; y: number } {
  const c = Math.max(1, Math.min(GRID_COLS - 2, Math.floor(col)));
  const r = Math.max(1, Math.min(GRID_ROWS - 2, Math.floor(row)));
  if (isWalkableTileType(tiles[r]?.[c])) {
    return { x: col * TILE_SIZE, y: row * TILE_SIZE };
  }

  for (let radius = 1; radius <= 3; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (Math.abs(dr) !== radius && Math.abs(dc) !== radius) continue;
        const nc = c + dc;
        const nr = r + dr;
        if (nc >= 1 && nc < GRID_COLS - 1 && nr >= 1 && nr < GRID_ROWS - 1) {
          if (isWalkableTileType(tiles[nr]?.[nc])) {
            return { x: (nc + 0.5) * TILE_SIZE, y: (nr + 0.5) * TILE_SIZE };
          }
        }
      }
    }
  }
  return { x: (c + 0.5) * TILE_SIZE, y: (r + 0.5) * TILE_SIZE };
}

export function createGameWorld(levelId: number, cameraMode: CameraMode = 'follow'): GameWorld {
  const level: LevelDefinition = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0];
  const tiles = parseMapRows(level.mapRows);
  const spawnX = level.playerSpawn.x * TILE_SIZE;
  const spawnY = level.playerSpawn.y * TILE_SIZE;

  const world: GameWorld = {
    level,
    tiles,
    player: {
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: 0,
      width: 24,
      height: 24,
      facing: 'right',
      facingAngle: 0,
      walkCycle: 0,
      idleTimer: 0,
      moving: false,
      health: 100,
      maxHealth: 100,
      invincibleTimer: 0,
      hitFlashTimer: 0,
      damageRecoil: 0,
      energy: 0,
      energyCells: 0,
      interactFlash: 0,
      stepTimer: 0,
      knockbackX: 0,
      knockbackY: 0,
    },
    cells: level.cells.map((c, idx) => {
      const tier = BATTERY_TIERS[c.batteryType];
      const safePos = resolveSafePickupPosition(tiles, c.col, c.row);
      return {
        id: c.id,
        x: safePos.x,
        y: safePos.y,
        batteryType: c.batteryType,
        energyValue: tier.energyValue,
        scoreBonus: tier.scoreBonus,
        collected: false,
        bobOffset: idx * 1.35,
        spinPhase: idx * 0.95,
      };
    }),
    repairKits: level.repairKits.map((rk, idx) => ({
      id: rk.id,
      x: rk.col * TILE_SIZE,
      y: rk.row * TILE_SIZE,
      healAmount: rk.healAmount ?? 25,
      collected: false,
      bobOffset: idx * 2.1 + 0.6,
    })),
    switches: level.switches.map((s) => ({
      id: s.id,
      code: s.code,
      label: s.label,
      x: s.col * TILE_SIZE,
      y: s.row * TILE_SIZE,
      activated: false,
      toggleable: Boolean(s.toggleable),
      targetIds: [...s.targetIds],
      color: s.color,
    })),
    doors: level.doors.map((d) => ({
      id: d.id,
      code: d.code,
      col: d.col,
      row: d.row,
      cols: d.cols,
      rows: d.rows,
      open: false,
      openProgress: 0,
      color: d.color,
      requiresGeneratorId: d.requiresGeneratorId,
    })),
    generators: level.generators.map((g) => ({
      id: g.id,
      label: g.label,
      x: g.col * TILE_SIZE,
      y: g.row * TILE_SIZE,
      requiredEnergy: g.requiredEnergy,
      insertedEnergy: 0,
      activated: false,
      spinAngle: 0,
      powerPulse: 0,
      unlockDoorIds: [...g.unlockDoorIds],
      lightRadius: g.lightRadius,
    })),
    terminals: level.terminals.map((t) => ({
      id: t.id,
      kind: t.kind,
      label: t.label,
      message: t.message,
      x: t.col * TILE_SIZE,
      y: t.row * TILE_SIZE,
      used: false,
      healAmount: t.healAmount,
      scoreBonus: t.scoreBonus,
    })),
    electricFloors: level.electricFloors.map((ef) => ({
      id: ef.id,
      col: ef.col,
      row: ef.row,
      cols: ef.cols,
      rows: ef.rows,
      cycleDuration: ef.cycleDuration,
      activeDuration: ef.activeDuration,
      warningDuration: ef.warningDuration,
      phaseOffset: ef.phaseOffset,
      state: 'safe',
      timer: 0,
      damage: 15,
    })),
    lasers: level.lasers.map((l) => ({
      id: l.id,
      x1: l.col1 * TILE_SIZE,
      y1: l.row1 * TILE_SIZE,
      x2: l.col2 * TILE_SIZE,
      y2: l.row2 * TILE_SIZE,
      orientation: l.orientation,
      enabled: true,
      timed: l.timed,
      cycleDuration: l.cycleDuration,
      activeDuration: l.activeDuration,
      warningDuration: l.warningDuration,
      phaseOffset: l.phaseOffset,
      state: 'active',
      code: l.code,
      color: l.color,
      damage: 30,
    })),
    debrisZones: level.debrisZones.map((dz) => ({
      id: dz.id,
      x: dz.col * TILE_SIZE,
      y: dz.row * TILE_SIZE,
      radius: dz.radius,
      cycleDuration: dz.cycleDuration,
      warningDuration: dz.warningDuration,
      phaseOffset: dz.phaseOffset,
      state: 'idle',
      progress: 0,
      fallY: 0,
      impactTimer: 0,
      damage: 22,
      hasHitCurrentDrop: false,
    })),
    malfunctioningMachines: level.malfunctioningMachines.map((mm) => ({
      id: mm.id,
      x: mm.col * TILE_SIZE,
      y: mm.row * TILE_SIZE,
      radius: mm.radius,
      cycleDuration: mm.cycleDuration,
      warningDuration: mm.warningDuration,
      burstDuration: mm.burstDuration,
      phaseOffset: mm.phaseOffset,
      state: 'idle',
      timer: 0,
      damage: 18,
    })),
    enemies: level.enemies.map((e) => {
      const wps = e.waypoints.map((w) => ({ x: w.col * TILE_SIZE, y: w.row * TILE_SIZE }));
      const nextWp = wps[1] ?? wps[0];
      const angle = Math.atan2(nextWp.y - wps[0].y, nextWp.x - wps[0].x);
      return {
        id: e.id,
        x: wps[0].x,
        y: wps[0].y,
        width: 26,
        height: 26,
        waypoints: wps,
        currentWaypoint: 1 % wps.length,
        patrolSpeed: e.patrolSpeed,
        chaseSpeed: e.chaseSpeed,
        visionRange: e.visionRange,
        visionAngle: (e.visionAngleDeg * Math.PI) / 180,
        facingAngle: angle,
        state: 'patrol',
        alertTimer: 0,
        loseSightTimer: 0,
        lastKnownPlayerPos: null,
        wheelPhase: 0,
        damage: 25,
      };
    }),
    conduits: level.conduits.map((c) => ({
      id: c.id,
      sourceType: c.sourceType,
      sourceId: c.sourceId,
      color: c.color,
      points: c.points.map((p) => ({ x: p.col * TILE_SIZE, y: p.row * TILE_SIZE })),
    })),
    particles: [],
    floatingTexts: [],
    activePrompt: null,
    score: 0,
    timeRemaining: level.timeLimit,
    elapsed: 0,
    totalCellsCollected: 0,
    totalEnergyCollected: 0,
    totalEnergyInLevel: level.cells.reduce((sum, c) => sum + BATTERY_TIERS[c.batteryType].energyValue, 0),
    screenShake: 0,
    damageFlashTimer: 0,
    powerSurgeTimer: 0,
    fadeAlpha: 1,
    toastText: level.id === 1 ? 'Sector 01 Online — Use WASD or Arrow Keys to explore.' : 'Sector 02 — Restore Sub-Generator 01, then Core Generator 02.',
    toastTimer: 4.5,
    tutorialFlags: {
      moved: false,
      collectedCell: false,
      usedTerminal: false,
      usedSwitch: false,
    },
    status: 'active',
    camera: createCamera(level.id, spawnX, spawnY, cameraMode, CANVAS_WIDTH, CANVAS_HEIGHT),
  };

  soundEngine.setPowerLevel(0);
  return world;
}

// =========================================================================
// COLLISION & LINE OF SIGHT HELPERS
// =========================================================================

function isTileSolid(tile: TileType): boolean {
  return tile === 'wall' || tile === 'glass' || tile === 'crate';
}

function isTileOpaque(tile: TileType): boolean {
  return tile === 'wall' || tile === 'crate';
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function collidesWithWorld(world: GameWorld, cx: number, cy: number, w: number, h: number): boolean {
  const left = cx - w / 2;
  const top = cy - h / 2;
  const right = cx + w / 2;
  const bottom = cy + h / 2;

  if (left < 0 || top < 0 || right > CANVAS_WIDTH || bottom > CANVAS_HEIGHT) {
    return true;
  }

  const minCol = Math.floor(left / TILE_SIZE);
  const maxCol = Math.floor((right - 0.01) / TILE_SIZE);
  const minRow = Math.floor(top / TILE_SIZE);
  const maxRow = Math.floor((bottom - 0.01) / TILE_SIZE);

  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      if (r < 0 || r >= GRID_ROWS || c < 0 || c >= GRID_COLS) return true;
      if (isTileSolid(world.tiles[r][c])) return true;
    }
  }

  // Closed doors block movement
  for (const door of world.doors) {
    if (door.openProgress < 0.75) {
      const dx = door.col * TILE_SIZE;
      const dy = door.row * TILE_SIZE;
      const dw = door.cols * TILE_SIZE;
      const dh = door.rows * TILE_SIZE;
      if (rectsOverlap(left, top, w, h, dx, dy, dw, dh)) {
        return true;
      }
    }
  }

  // Solid generators & malfunctioning machines have small core hitboxes
  for (const gen of world.generators) {
    if (rectsOverlap(left, top, w, h, gen.x - 18, gen.y - 18, 36, 36)) {
      return true;
    }
  }

  for (const mm of world.malfunctioningMachines) {
    if (rectsOverlap(left, top, w, h, mm.x - 14, mm.y - 14, 28, 28)) {
      return true;
    }
  }

  return false;
}

function hasLineOfSight(world: GameWorld, x1: number, y1: number, x2: number, y2: number): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(4, Math.ceil(dist / 12));

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = x1 + dx * t;
    const py = y1 + dy * t;
    const c = Math.floor(px / TILE_SIZE);
    const r = Math.floor(py / TILE_SIZE);
    if (r < 0 || r >= GRID_ROWS || c < 0 || c >= GRID_COLS) return false;
    if (isTileOpaque(world.tiles[r][c])) return false;

    for (const door of world.doors) {
      if (door.openProgress < 0.6) {
        const rx = door.col * TILE_SIZE;
        const ry = door.row * TILE_SIZE;
        const rw = door.cols * TILE_SIZE;
        const rh = door.rows * TILE_SIZE;
        if (px >= rx && px <= rx + rw && py >= ry && py <= ry + rh) return false;
      }
    }
  }
  return true;
}

// =========================================================================
// PARTICLE & FX HELPERS
// =========================================================================

export function spawnParticles(
  world: GameWorld,
  x: number,
  y: number,
  count: number,
  color: string,
  kind: 'spark' | 'dust' | 'energy' = 'spark',
  speed = 110,
): void {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const mag = (0.35 + Math.random() * 0.75) * speed;
    const maxLife = 0.25 + Math.random() * 0.45;
    world.particles.push({
      x,
      y,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag,
      size: kind === 'dust' ? 3 + Math.random() * 4 : 2 + Math.random() * 2.5,
      alpha: 1,
      life: maxLife,
      maxLife,
      color,
      kind,
    });
  }
}

export function spawnRing(world: GameWorld, x: number, y: number, color: string, size = 18): void {
  world.particles.push({
    x,
    y,
    vx: 0,
    vy: 0,
    size,
    alpha: 0.9,
    life: 0.55,
    maxLife: 0.55,
    color,
    kind: 'ring',
  });
}

export function addFloatingText(world: GameWorld, x: number, y: number, text: string, color: string): void {
  world.floatingTexts.push({
    x,
    y,
    vy: -32,
    text,
    color,
    life: 1.35,
    maxLife: 1.35,
  });
}

function showToast(world: GameWorld, message: string, duration = 3.8): void {
  world.toastText = message;
  world.toastTimer = duration;
}

function applyDamage(
  world: GameWorld,
  amount: number,
  sourceX: number,
  sourceY: number,
  label: string,
  audioKind: DamageAudioKind = 'generic',
): void {
  const p = world.player;
  if (p.invincibleTimer > 0 || world.status !== 'active') return;

  p.health = Math.max(0, Math.min(p.maxHealth, p.health - amount));
  p.invincibleTimer = 1.25;
  p.hitFlashTimer = 0.32;
  p.damageRecoil = 1;
  world.damageFlashTimer = 0.38;
  world.screenShake = Math.max(world.screenShake, 10);
  triggerCameraShake(world.camera, 7.5, 0.32);

  // Brief pushback away from hazard/enemy
  const dx = p.x - sourceX;
  const dy = p.y - sourceY;
  const dist = Math.hypot(dx, dy) || 1;
  p.knockbackX = (dx / dist) * 185;
  p.knockbackY = (dy / dist) * 185;

  soundEngine.playDamage(audioKind);
  spawnParticles(world, p.x, p.y, 16, '#EF4444', 'spark', 150);
  spawnParticles(world, p.x, p.y, 8, '#F59E0B', 'spark', 100);
  addFloatingText(world, p.x, p.y - 18, `-${amount} HP · ${label}`, '#F87171');

  if (p.health <= 0) {
    world.status = 'lost';
    world.loseReason = 'health';
    triggerCameraShake(world.camera, 12.5, 0.55);
    soundEngine.playExplosion(1);
    soundEngine.playDefeat();
    spawnParticles(world, p.x, p.y, 32, '#EF4444', 'spark', 200);
    spawnRing(world, p.x, p.y, '#EF4444', 24);
  } else if (p.health < p.maxHealth * 0.25) {
    showToast(world, 'Low Health Warning — Locate a Repair Kit or Repair Station!', 4.0);
  }
}

function healPlayer(world: GameWorld, amount: number, x: number, y: number, label: string): number {
  const p = world.player;
  const before = p.health;
  p.health = Math.max(0, Math.min(p.maxHealth, p.health + amount));
  const actual = p.health - before;
  spawnParticles(world, p.x, p.y, 18, '#22C55E', 'energy', 95);
  spawnRing(world, x, y, '#4ADE80', 14);
  addFloatingText(
    world,
    x,
    y - 20,
    actual > 0 ? `+${actual} HP · ${label}` : 'HULL AT 100%',
    '#4ADE80',
  );
  return actual;
}

// =========================================================================
// INTERACTION SYSTEM (E KEY)
// =========================================================================

function findNearestInteractable(world: GameWorld): {
  prompt: InteractPrompt | null;
  action: (() => void) | null;
} {
  const p = world.player;
  const maxDist = 56;
  let bestDist = maxDist;
  let bestPrompt: InteractPrompt | null = null;
  let bestAction: (() => void) | null = null;

  // 1. Generators
  for (const gen of world.generators) {
    const d = Math.hypot(p.x - gen.x, p.y - gen.y);
    if (d < bestDist && !gen.activated) {
      bestDist = d;
      const needed = gen.requiredEnergy - gen.insertedEnergy;
      const canDeposit = p.energy > 0;
      const depositPreview = Math.min(p.energy, needed);
      const label =
        p.energy >= needed
          ? `Restore ${gen.label} (${needed} Energy)`
          : p.energy > 0
            ? `Transfer +${depositPreview} Energy (${gen.insertedEnergy + depositPreview}/${gen.requiredEnergy})`
            : `Needs ${needed} Energy (${gen.insertedEnergy}/${gen.requiredEnergy})`;

      bestPrompt = {
        id: gen.id,
        x: gen.x,
        y: gen.y - 32,
        label,
        canAct: canDeposit,
      };
      bestAction = () => interactWithGenerator(world, gen.id);
    }
  }

  // 2. Switches
  for (const sw of world.switches) {
    const d = Math.hypot(p.x - sw.x, p.y - sw.y);
    if (d < bestDist && (!sw.activated || sw.toggleable)) {
      bestDist = d;
      bestPrompt = {
        id: sw.id,
        x: sw.x,
        y: sw.y - 24,
        label: sw.activated ? `Reset ${sw.label}` : `Activate ${sw.label}`,
        canAct: true,
      };
      bestAction = () => interactWithSwitch(world, sw.id);
    }
  }

  // 3. Terminals / Repair Stations / Damaged Machines
  for (const term of world.terminals) {
    const d = Math.hypot(p.x - term.x, p.y - term.y);
    const usable = term.kind === 'info' || !term.used;
    if (d < bestDist && usable) {
      bestDist = d;
      const label =
        term.kind === 'info'
          ? `Read ${term.label}`
          : term.kind === 'repair'
            ? `Use ${term.label} (+${term.healAmount ?? 35} HP)`
            : `Salvage ${term.label}`;
      bestPrompt = {
        id: term.id,
        x: term.x,
        y: term.y - 24,
        label,
        canAct: true,
      };
      bestAction = () => interactWithTerminal(world, term.id);
    }
  }

  // 4. Locked Security Doors (provides interactive locked feedback when tested)
  if (!bestPrompt) {
    for (const door of world.doors) {
      if (door.open || door.openProgress >= 0.75) continue;
      const cx = (door.col + door.cols / 2) * TILE_SIZE;
      const cy = (door.row + door.rows / 2) * TILE_SIZE;
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d < 62) {
        const hint = door.requiresGeneratorId
          ? `Door ${door.code} Sealed · Restore Generator 01`
          : `Door ${door.code} Locked · Toggle Switch ${door.code}`;
        bestPrompt = {
          id: door.id,
          x: cx,
          y: cy - 26,
          label: hint,
          canAct: false,
        };
        bestAction = () => {
          soundEngine.playLockedDoor();
          addFloatingText(world, cx, cy - 18, `DOOR ${door.code} LOCKED`, door.color);
          showToast(world, hint, 3.2);
        };
        break;
      }
    }
  }

  return { prompt: bestPrompt, action: bestAction };
}

function interactWithSwitch(world: GameWorld, switchId: string): void {
  const sw = world.switches.find((s) => s.id === switchId);
  if (!sw) return;

  sw.activated = sw.toggleable ? !sw.activated : true;
  world.tutorialFlags.usedSwitch = true;
  world.player.interactFlash = 0.25;
  world.score += 100;
  soundEngine.playSwitch();
  spawnParticles(world, sw.x, sw.y, 14, sw.color, 'spark', 110);
  spawnRing(world, sw.x, sw.y, sw.color, 12);

  let openedDoor = false;
  let toggledLaser = false;

  for (const targetId of sw.targetIds) {
    const door = world.doors.find((d) => d.id === targetId);
    if (door) {
      door.open = sw.activated;
      openedDoor = true;
      const cx = (door.col + door.cols / 2) * TILE_SIZE;
      const cy = (door.row + door.rows / 2) * TILE_SIZE;
      spawnParticles(world, cx, cy, 16, door.color, 'spark', 120);
      addFloatingText(world, cx, cy - 16, `DOOR ${door.code} UNLOCKED`, door.color);
    }
    const laser = world.lasers.find((l) => l.id === targetId);
    if (laser) {
      laser.enabled = !sw.activated;
      if (!laser.enabled) laser.state = 'off';
      toggledLaser = true;
      const lx = (laser.x1 + laser.x2) / 2;
      const ly = (laser.y1 + laser.y2) / 2;
      spawnParticles(world, lx, ly, 16, laser.color, 'spark', 120);
      addFloatingText(world, lx, ly - 16, `LASER ${laser.code ?? ''} DISABLED`, '#38BDF8');
    }
  }

  if (openedDoor) soundEngine.playDoorOpen();
  addFloatingText(world, sw.x, sw.y - 20, `${sw.label} ON +100`, sw.color);
  showToast(
    world,
    openedDoor && toggledLaser
      ? `${sw.label} activated — Security Door unlocked & Laser disabled.`
      : openedDoor
        ? `${sw.label} activated — Security Door ${sw.code} unsealed.`
        : `${sw.label} activated — Laser Barrier ${sw.code} offline.`,
  );
}

function interactWithTerminal(world: GameWorld, termId: string): void {
  const term = world.terminals.find((t) => t.id === termId);
  if (!term) return;

  world.player.interactFlash = 0.25;
  soundEngine.playTerminal(term.kind);

  if (term.kind === 'info') {
    world.tutorialFlags.usedTerminal = true;
    if (!term.used && term.scoreBonus) {
      world.score += term.scoreBonus;
      addFloatingText(world, term.x, term.y - 20, `LOG READ +${term.scoreBonus}`, '#38BDF8');
    }
    term.used = true;
    showToast(world, term.message, 6.0);
    spawnRing(world, term.x, term.y, '#38BDF8', 12);
    return;
  }

  if (term.kind === 'repair' && !term.used) {
    const heal = term.healAmount ?? 35;
    healPlayer(world, heal, term.x, term.y, 'REPAIR STATION');
    term.used = true;
    if (term.scoreBonus) world.score += term.scoreBonus;
    showToast(world, term.message);
    return;
  }

  if (term.kind === 'salvage' && !term.used) {
    term.used = true;
    const bonus = term.scoreBonus ?? 150;
    world.score += bonus;
    spawnParticles(world, term.x, term.y, 16, '#E89A2C', 'spark', 120);
    addFloatingText(world, term.x, term.y - 20, `SALVAGED +${bonus}`, '#E89A2C');
    showToast(world, term.message);
  }
}

function interactWithGenerator(world: GameWorld, genId: string): void {
  const gen = world.generators.find((g) => g.id === genId);
  if (!gen || gen.activated) return;

  const needed = gen.requiredEnergy - gen.insertedEnergy;
  if (world.player.energy <= 0) {
    soundEngine.playDenied();
    addFloatingText(world, gen.x, gen.y - 28, `NEED ${needed} ENERGY`, '#38BDF8');
    showToast(world, `Collect ${needed} more Energy from facility batteries to power ${gen.label}.`);
    return;
  }

  const toInsert = Math.min(world.player.energy, needed);
  world.player.energy -= toInsert;
  if (world.player.energy <= 0) {
    world.player.energyCells = 0;
  }
  gen.insertedEnergy += toInsert;
  world.player.interactFlash = 0.35;

  if (gen.insertedEnergy < gen.requiredEnergy) {
    soundEngine.playGeneratorCharge();
    const chargeScore = Math.round(toInsert * 4);
    world.score += chargeScore;
    spawnParticles(world, gen.x, gen.y, 16, '#22D3EE', 'energy', 120);
    spawnRing(world, gen.x, gen.y, '#38BDF8', 16);
    const rem = gen.requiredEnergy - gen.insertedEnergy;
    addFloatingText(
      world,
      gen.x,
      gen.y - 26,
      `+${toInsert} ENERGY (${gen.insertedEnergy}/${gen.requiredEnergy})`,
      '#22D3EE',
    );
    showToast(world, `${gen.label}: ${rem} more Energy required.`);
    return;
  }

  // GENERATOR ONLINE!
  gen.activated = true;
  gen.powerPulse = 1;
  world.score += 500;
  world.powerSurgeTimer = 0.8;
  world.screenShake = Math.max(world.screenShake, 7);
  triggerCameraShake(world.camera, 6.2, 0.42);

  soundEngine.playGeneratorRestore();
  spawnParticles(world, gen.x, gen.y, 34, '#22C55E', 'energy', 180);
  spawnParticles(world, gen.x, gen.y, 20, '#F59E0B', 'spark', 150);
  spawnRing(world, gen.x, gen.y, '#22C55E', 24);
  addFloatingText(world, gen.x, gen.y - 28, `${gen.label} ONLINE +500`, '#4ADE80');

  // Unlock sequence doors if any
  for (const doorId of gen.unlockDoorIds) {
    const door = world.doors.find((d) => d.id === doorId);
    if (door) {
      door.open = true;
      soundEngine.playDoorOpen();
      triggerCameraShake(world.camera, 3.0, 0.22);
      const cx = (door.col + door.cols / 2) * TILE_SIZE;
      const cy = (door.row + door.rows / 2) * TILE_SIZE;
      spawnParticles(world, cx, cy, 24, '#22C55E', 'energy', 140);
      addFloatingText(world, cx, cy - 18, `REACTOR DOOR ${door.code} UNSEALED`, '#4ADE80');
    }
  }

  // Update adaptive music brightness
  const restoredCount = world.generators.filter((g) => g.activated).length;
  soundEngine.setPowerLevel(restoredCount / world.generators.length);

  // Check victory
  if (restoredCount === world.generators.length) {
    world.status = 'won';
    const hasNext = LEVELS.some((l) => l.id === world.level.id + 1);
    if (hasNext) {
      soundEngine.playLevelComplete();
    } else {
      soundEngine.playVictory();
    }
    showToast(world, `${world.level.sector} power fully restored!`);
  } else {
    showToast(world, `${gen.label} online — Reactor Blast Door unsealed!`, 5.0);
  }
}

export function triggerInteraction(world: GameWorld): void {
  if (world.status !== 'active') return;
  const { action } = findNearestInteractable(world);
  if (action) {
    action();
  }
}
function updatePlayer(world: GameWorld, input: InputState, dt: number): void {
  const p = world.player;
  if (p.invincibleTimer > 0) p.invincibleTimer = Math.max(0, p.invincibleTimer - dt);
  if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
  if (p.damageRecoil > 0) p.damageRecoil = Math.max(0, p.damageRecoil - dt * 5.5);
  if (p.interactFlash > 0) p.interactFlash = Math.max(0, p.interactFlash - dt);

  let ix = 0;
  let iy = 0;
  if (input.left) ix -= 1;
  if (input.right) ix += 1;
  if (input.up) iy -= 1;
  if (input.down) iy += 1;

  if (ix !== 0 && iy !== 0) {
    const inv = 1 / Math.SQRT2;
    ix *= inv;
    iy *= inv;
  }

  const moveSpeed = 178;
  const targetVx = ix * moveSpeed + p.knockbackX;
  const targetVy = iy * moveSpeed + p.knockbackY;

  // Decay knockback smoothly
  p.knockbackX *= Math.pow(0.001, dt);
  p.knockbackY *= Math.pow(0.001, dt);

  // Smooth velocity response
  const accel = Math.min(1, dt * 18);
  p.vx += (targetVx - p.vx) * accel;
  p.vy += (targetVy - p.vy) * accel;

  let hitBlocked = false;

  // X movement with gentle corner-assist sliding
  const nextX = p.x + p.vx * dt;
  if (!collidesWithWorld(world, nextX, p.y, p.width, p.height)) {
    p.x = nextX;
  } else if (Math.abs(ix) > 0 && Math.abs(iy) === 0) {
    hitBlocked = true;
    // Corner slide nudge vertically
    for (const nudge of [-5, 5, -10, 10]) {
      if (!collidesWithWorld(world, nextX, p.y + nudge, p.width, p.height)) {
        p.y += Math.sign(nudge) * 90 * dt;
        break;
      }
    }
    p.vx = 0;
  } else {
    hitBlocked = true;
    p.vx = 0;
  }

  // Y movement with gentle corner-assist sliding
  const nextY = p.y + p.vy * dt;
  if (!collidesWithWorld(world, p.x, nextY, p.width, p.height)) {
    p.y = nextY;
  } else if (Math.abs(iy) > 0 && Math.abs(ix) === 0) {
    hitBlocked = true;
    for (const nudge of [-5, 5, -10, 10]) {
      if (!collidesWithWorld(world, p.x + nudge, nextY, p.width, p.height)) {
        p.x += Math.sign(nudge) * 90 * dt;
        break;
      }
    }
    p.vy = 0;
  } else {
    hitBlocked = true;
    p.vy = 0;
  }

  // Play locked-door audio cue if player pushes directly against a closed security door
  if (hitBlocked && (Math.abs(ix) > 0 || Math.abs(iy) > 0)) {
    const probeX = p.x + ix * 4;
    const probeY = p.y + iy * 4;
    for (const door of world.doors) {
      if (door.openProgress >= 0.75) continue;
      if (
        rectsOverlap(
          probeX - p.width / 2,
          probeY - p.height / 2,
          p.width,
          p.height,
          door.col * TILE_SIZE,
          door.row * TILE_SIZE,
          door.cols * TILE_SIZE,
          door.rows * TILE_SIZE,
        )
      ) {
        soundEngine.playLockedDoor();
        break;
      }
    }
  }

  const speed = Math.hypot(ix, iy);
  p.moving = speed > 0.05;

  if (p.moving) {
    world.tutorialFlags.moved = true;
    p.walkCycle += dt * 12;
    p.stepTimer -= dt;
    if (p.stepTimer <= 0) {
      soundEngine.playStep();
      p.stepTimer = 0.27;
    }

    const desiredAngle = Math.atan2(iy, ix);
    let diff = desiredAngle - p.facingAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.facingAngle += diff * Math.min(1, dt * 16);

    if (Math.abs(ix) >= Math.abs(iy)) {
      p.facing = ix > 0 ? 'right' : 'left';
    } else {
      p.facing = iy > 0 ? 'down' : 'up';
    }
  } else {
    p.idleTimer += dt;
  }

  // Subtle low-health sparks & warning audio pulse when HP drops below 25%
  if (p.health > 0 && p.health < p.maxHealth * 0.25) {
    if (Math.random() < dt * 6) {
      spawnParticles(world, p.x, p.y, 1, '#EF4444', 'spark', 65);
    }
    soundEngine.playLowHealthWarning();
  } else if (p.health <= 35 && Math.random() < dt * 3.5) {
    spawnParticles(world, p.x, p.y, 1, '#F59E0B', 'spark', 55);
  }
}

function updateEnergyCells(world: GameWorld): void {
  const p = world.player;
  for (const cell of world.cells) {
    if (cell.collected) continue;
    const tier = BATTERY_TIERS[cell.batteryType];
    const d = Math.hypot(p.x - cell.x, p.y - cell.y);
    if (d < tier.pickupRadius) {
      // Strictly mark collected immediately to prevent duplicate collection
      cell.collected = true;
      p.energy += cell.energyValue;
      p.energyCells += 1;
      world.totalCellsCollected += 1;
      world.totalEnergyCollected += cell.energyValue;
      world.score += cell.scoreBonus;
      world.tutorialFlags.collectedCell = true;

      soundEngine.playCellPickup(cell.batteryType);

      // Glowing neon blue & cyan energy particle burst scaled by battery tier
      const burstCount = cell.batteryType === 'large' ? 28 : cell.batteryType === 'medium' ? 20 : 14;
      const burstSpeed = cell.batteryType === 'large' ? 165 : cell.batteryType === 'medium' ? 135 : 110;
      spawnParticles(world, cell.x, cell.y, burstCount, tier.primaryColor, 'energy', burstSpeed);
      spawnParticles(world, cell.x, cell.y, Math.ceil(burstCount * 0.5), '#BAE6FD', 'spark', burstSpeed * 0.75);
      spawnRing(world, cell.x, cell.y, tier.primaryColor, cell.batteryType === 'large' ? 22 : 15);
      if (cell.batteryType === 'large') {
        spawnRing(world, cell.x, cell.y, '#67E8F9', 10);
      }

      addFloatingText(world, cell.x, cell.y - 16, `+${cell.energyValue} Energy`, tier.coreColor);
      showToast(
        world,
        `${tier.label} collected (+${cell.energyValue} Energy · +${cell.scoreBonus} Score).`,
        2.8,
      );
    }
  }
}

function updateRepairKits(world: GameWorld): void {
  const p = world.player;
  if (p.health >= p.maxHealth) return;
  for (const kit of world.repairKits) {
    if (kit.collected) continue;
    const d = Math.hypot(p.x - kit.x, p.y - kit.y);
    if (d < 26) {
      kit.collected = true;
      world.score += 50;
      soundEngine.playTerminal('repair');
      const gained = healPlayer(world, kit.healAmount, kit.x, kit.y, 'REPAIR KIT');
      showToast(world, `Repair Kit collected (+${gained} HP).`, 3.0);
    }
  }
}

function updateHazards(world: GameWorld, dt: number): void {
  const p = world.player;
  const px = p.x - p.width / 2;
  const py = p.y - p.height / 2;

  // 1. Electric Floors
  for (const ef of world.electricFloors) {
    const prevState = ef.state;
    const cyclePos = (world.elapsed + ef.phaseOffset) % ef.cycleDuration;
    const safeDuration = ef.cycleDuration - ef.activeDuration - ef.warningDuration;
    const cx = (ef.col + ef.cols / 2) * TILE_SIZE;
    const cy = (ef.row + ef.rows / 2) * TILE_SIZE;
    const playerDist = Math.hypot(p.x - cx, p.y - cy);

    if (cyclePos < safeDuration) {
      ef.state = 'safe';
    } else if (cyclePos < safeDuration + ef.warningDuration) {
      ef.state = 'warning';
      if (prevState !== 'warning' && playerDist < 200) {
        soundEngine.playHazardWarning(1 - playerDist / 200);
      }
    } else {
      ef.state = 'active';
      if (prevState !== 'active' && playerDist < 185) {
        soundEngine.playElectricShock((1 - playerDist / 185) * 0.42);
      }
      if (Math.random() < dt * 8) {
        const rx = (ef.col + Math.random() * ef.cols) * TILE_SIZE;
        const ry = (ef.row + Math.random() * ef.rows) * TILE_SIZE;
        spawnParticles(world, rx, ry, 1, '#38BDF8', 'spark', 55);
      }
      if (
        rectsOverlap(
          px,
          py,
          p.width,
          p.height,
          ef.col * TILE_SIZE + 3,
          ef.row * TILE_SIZE + 3,
          ef.cols * TILE_SIZE - 6,
          ef.rows * TILE_SIZE - 6,
        )
      ) {
        applyDamage(world, ef.damage, cx, cy, 'SHOCK', 'shock');
      }
    }
  }

  // 2. Laser Barriers
  for (const laser of world.lasers) {
    if (!laser.enabled) {
      laser.state = 'off';
      continue;
    }

    const prevState = laser.state;
    const lx = (laser.x1 + laser.x2) / 2;
    const ly = (laser.y1 + laser.y2) / 2;
    const playerDist = Math.hypot(p.x - lx, p.y - ly);

    if (laser.timed) {
      const cyclePos = (world.elapsed + laser.phaseOffset) % laser.cycleDuration;
      const offDuration = laser.cycleDuration - laser.activeDuration - laser.warningDuration;
      if (cyclePos < offDuration) {
        laser.state = 'off';
      } else if (cyclePos < offDuration + laser.warningDuration) {
        laser.state = 'warning';
        if (prevState !== 'warning' && playerDist < 220) {
          soundEngine.playHazardWarning(1 - playerDist / 220);
        }
      } else {
        laser.state = 'active';
        if (prevState !== 'active' && playerDist < 210) {
          soundEngine.playLaserZap((1 - playerDist / 210) * 0.45);
        }
      }
    } else {
      laser.state = 'active';
    }

    if (laser.state === 'active') {
      const bx = Math.min(laser.x1, laser.x2) - (laser.orientation === 'vertical' ? 6 : 0);
      const by = Math.min(laser.y1, laser.y2) - (laser.orientation === 'horizontal' ? 6 : 0);
      const bw = laser.orientation === 'horizontal' ? Math.abs(laser.x2 - laser.x1) : 12;
      const bh = laser.orientation === 'vertical' ? Math.abs(laser.y2 - laser.y1) : 12;
      if (rectsOverlap(px, py, p.width, p.height, bx, by, bw, bh)) {
        applyDamage(world, laser.damage, lx, ly, 'LASER', 'laser');
      }
    }
  }

  // 3. Falling Debris
  for (const dz of world.debrisZones) {
    const prevState = dz.state;
    const cyclePos = (world.elapsed + dz.phaseOffset) % dz.cycleDuration;
    const fallDuration = 0.28;
    const impactDuration = 0.55;
    const idleDuration = dz.cycleDuration - dz.warningDuration - fallDuration - impactDuration;
    const playerDist = Math.hypot(p.x - dz.x, p.y - dz.y);

    if (cyclePos < idleDuration) {
      dz.state = 'idle';
      dz.progress = 0;
      dz.hasHitCurrentDrop = false;
    } else if (cyclePos < idleDuration + dz.warningDuration) {
      dz.state = 'warning';
      dz.progress = (cyclePos - idleDuration) / dz.warningDuration;
      dz.hasHitCurrentDrop = false;
      if (prevState !== 'warning' && playerDist < 220) {
        soundEngine.playHazardWarning(1 - playerDist / 220);
      }
    } else if (cyclePos < idleDuration + dz.warningDuration + fallDuration) {
      dz.state = 'falling';
      dz.progress = (cyclePos - idleDuration - dz.warningDuration) / fallDuration;
      dz.fallY = (1 - dz.progress) * 140;
    } else {
      if (dz.state !== 'impact') {
        dz.state = 'impact';
        dz.impactTimer = impactDuration;
        const distScale = Math.max(0.25, 1 - playerDist / 520);
        soundEngine.playDebrisImpact(distScale);
        world.screenShake = Math.max(world.screenShake, 4.5);
        triggerCameraShake(world.camera, 4.4 * distScale, 0.26);
        spawnParticles(world, dz.x, dz.y, 14, '#94A3B8', 'dust', 95);
        spawnRing(world, dz.x, dz.y, '#CBD5E1', dz.radius * 0.4);
      }
      dz.progress = (cyclePos - idleDuration - dz.warningDuration - fallDuration) / impactDuration;
      if (!dz.hasHitCurrentDrop && dz.progress < 0.35) {
        if (playerDist < dz.radius + 8) {
          dz.hasHitCurrentDrop = true;
          applyDamage(world, dz.damage, dz.x, dz.y, 'DEBRIS', 'debris');
        }
      }
    }
  }

  // 4. Malfunctioning Robot Machines (periodic arc pulse)
  for (const mm of world.malfunctioningMachines) {
    const prevState = mm.state;
    const cyclePos = (world.elapsed + mm.phaseOffset) % mm.cycleDuration;
    const idleDuration = mm.cycleDuration - mm.warningDuration - mm.burstDuration;
    const playerDist = Math.hypot(p.x - mm.x, p.y - mm.y);

    if (cyclePos < idleDuration) {
      mm.state = 'idle';
      mm.timer = 0;
    } else if (cyclePos < idleDuration + mm.warningDuration) {
      mm.state = 'warning';
      mm.timer = (cyclePos - idleDuration) / mm.warningDuration;
      if (prevState !== 'warning' && playerDist < 200) {
        soundEngine.playHazardWarning(1 - playerDist / 200);
      }
      if (Math.random() < dt * 10) {
        spawnParticles(world, mm.x, mm.y, 1, '#F59E0B', 'spark', 70);
      }
    } else {
      mm.state = 'burst';
      mm.timer = (cyclePos - idleDuration - mm.warningDuration) / mm.burstDuration;
      if (prevState !== 'burst' && playerDist < 210) {
        soundEngine.playElectricShock((1 - playerDist / 210) * 0.48);
      }
      if (Math.random() < dt * 24) {
        spawnParticles(world, mm.x, mm.y, 1, '#F97316', 'spark', 130);
      }
      if (playerDist < mm.radius + 8) {
        applyDamage(world, mm.damage, mm.x, mm.y, 'ARC SURGE', 'arc');
      }
    }
  }
}
