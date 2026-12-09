import {
  getCameraRenderOrigin,
  getVisibleWorldBounds,
  isCircleVisible,
  isRectVisible,
  VisibleWorldBounds,
  worldToScreen,
} from './camera';
import {
  buildLevelEnvironmentMeta,
  buildStaticEnvironmentLayer,
  drawEnvironmentAtmosphere,
  drawEnvironmentFloorAnimated,
  LevelEnvironmentMeta,
} from './environment';
import {
  BATTERY_TIERS,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  ConduitPath,
  DoorObj,
  ElectricFloorHazard,
  EnemyRobot,
  EnergyCell,
  FallingDebrisHazard,
  GameWorld,
  GeneratorObj,
  LaserHazard,
  MalfunctioningMachine,
  RepairKit,
  SwitchObj,
  TerminalObj,
  TILE_SIZE,
} from './types';

// Offscreen static floor/wall/props cache & ambient metadata per level for crisp 60fps performance
let cachedLevelId: number | null = null;
let staticLayerCanvas: HTMLCanvasElement | null = null;
let cachedEnvMeta: LevelEnvironmentMeta | null = null;

export function invalidateStaticLayerCache(): void {
  cachedLevelId = null;
  staticLayerCanvas = null;
  cachedEnvMeta = null;
}

// =========================================================================
// MAIN FRAME RENDERER
// =========================================================================

function isConduitVisible(bounds: VisibleWorldBounds, conduit: ConduitPath): boolean {
  if (conduit.points.length < 2) return false;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of conduit.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return isRectVisible(bounds, minX - 10, minY - 10, maxX - minX + 20, maxY - minY + 20);
}

export function renderGameWorld(ctx: CanvasRenderingContext2D, world: GameWorld): void {
  if (cachedLevelId !== world.level.id || !staticLayerCanvas || !cachedEnvMeta) {
    cachedEnvMeta = buildLevelEnvironmentMeta(world);
    staticLayerCanvas = buildStaticEnvironmentLayer(world, cachedEnvMeta);
    cachedLevelId = world.level.id;
  }

  // Crisp HiDPI desktop scaling into exact logical viewport space (1120x640)
  const scaleX = ctx.canvas.width / CANVAS_WIDTH;
  const scaleY = ctx.canvas.height / CANVAS_HEIGHT;
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

  // Dark steel base clear (prevents any seam flash during overview shake)
  ctx.fillStyle = '#090D12';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  const camera = world.camera;
  const camOrigin = getCameraRenderOrigin(camera);
  const visibleBounds = getVisibleWorldBounds(camera, 56);

  // =========================================================================
  // WORLD-SPACE CAMERA PASS (all world object coordinates stay unmodified)
  // =========================================================================
  ctx.save();
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camOrigin.x, -camOrigin.y);

  // 1. Static industrial environment layer (viewport-sliced blit for optimal rendering)
  const srcX = Math.max(0, Math.floor(visibleBounds.minX));
  const srcY = Math.max(0, Math.floor(visibleBounds.minY));
  const srcW = Math.min(CANVAS_WIDTH - srcX, Math.ceil(visibleBounds.maxX - srcX));
  const srcH = Math.min(CANVAS_HEIGHT - srcY, Math.ceil(visibleBounds.maxY - srcY));
  if (srcW > 0 && srcH > 0) {
    ctx.drawImage(staticLayerCanvas, srcX, srcY, srcW, srcH, srcX, srcY, srcW, srcH);
  }

  // 1b. Animated recessed floor ventilation turbines beneath floor grates
  drawEnvironmentFloorAnimated(ctx, cachedEnvMeta, visibleBounds, world.elapsed);

  // 2. Floor power conduits (culled to visible viewport)
  for (const conduit of world.conduits) {
    if (isConduitVisible(visibleBounds, conduit)) {
      drawConduit(ctx, world, conduit);
    }
  }

  // 3. Electric Floor hazards (culled)
  for (const ef of world.electricFloors) {
    if (
      isRectVisible(
        visibleBounds,
        ef.col * TILE_SIZE,
        ef.row * TILE_SIZE,
        ef.cols * TILE_SIZE,
        ef.rows * TILE_SIZE,
      )
    ) {
      drawElectricFloor(ctx, ef, world.elapsed);
    }
  }

  // 4. Falling Debris floor reticles (culled)
  for (const dz of world.debrisZones) {
    if (isCircleVisible(visibleBounds, dz.x, dz.y, dz.radius + 16)) {
      drawDebrisZoneBase(ctx, dz);
    }
  }

  // 5. Security Doors (culled)
  for (const door of world.doors) {
    if (
      isRectVisible(
        visibleBounds,
        door.col * TILE_SIZE,
        door.row * TILE_SIZE,
        door.cols * TILE_SIZE,
        door.rows * TILE_SIZE,
      )
    ) {
      drawDoor(ctx, door);
    }
  }

  // 6. Terminals / Repair Benches / Salvage Machines (culled)
  for (const term of world.terminals) {
    if (isCircleVisible(visibleBounds, term.x, term.y, 32)) {
      drawTerminal(ctx, term, world.elapsed);
    }
  }

  // 7. Switches (culled)
  for (const sw of world.switches) {
    if (isCircleVisible(visibleBounds, sw.x, sw.y, 28)) {
      drawSwitch(ctx, sw, world.elapsed);
    }
  }

  // 8. Malfunctioning Robot Machines (culled)
  for (const mm of world.malfunctioningMachines) {
    if (isCircleVisible(visibleBounds, mm.x, mm.y, mm.radius + 16)) {
      drawMalfunctioningMachine(ctx, mm, world.elapsed);
    }
  }

  // 9. Power Generators (culled)
  for (const gen of world.generators) {
    if (isCircleVisible(visibleBounds, gen.x, gen.y, 64)) {
      drawGenerator(ctx, gen, world.elapsed);
    }
  }

  // 10. Collectible Energy Cells & Repair Kits (culled)
  for (const cell of world.cells) {
    if (!cell.collected && isCircleVisible(visibleBounds, cell.x, cell.y, 26)) {
      drawEnergyCell(ctx, cell, world.elapsed);
    }
  }
  for (const kit of world.repairKits) {
    if (!kit.collected && isCircleVisible(visibleBounds, kit.x, kit.y, 28)) {
      drawRepairKit(ctx, kit, world.elapsed, world.player.health < world.player.maxHealth);
    }
  }

  // 11. Laser Barriers (culled)
  for (const laser of world.lasers) {
    const lx = Math.min(laser.x1, laser.x2) - 16;
    const ly = Math.min(laser.y1, laser.y2) - 16;
    const lw = Math.abs(laser.x2 - laser.x1) + 32;
    const lh = Math.abs(laser.y2 - laser.y1) + 32;
    if (isRectVisible(visibleBounds, lx, ly, lw, lh)) {
      drawLaser(ctx, laser, world.elapsed);
    }
  }

  // 12. Enemy Security Robots & Vision Cones (culled with vision cone margin)
  for (const bot of world.enemies) {
    if (isCircleVisible(visibleBounds, bot.x, bot.y, bot.visionRange + 28)) {
      drawEnemyRobot(ctx, bot, world.elapsed);
    }
  }

  // 13. Player Exploration Robot
  drawPlayerRobot(ctx, world);

  // 14. Falling Debris airborne girders (drawn above player, culled with drop height margin)
  for (const dz of world.debrisZones) {
    if (isCircleVisible(visibleBounds, dz.x, dz.y - dz.fallY * 0.5, dz.radius + 160)) {
      drawDebrisFallingBlock(ctx, dz);
    }
  }

  // 15. Atmospheric Facility Lighting (dark forgotten lab that brightens as generators power up!)
  drawLightingOverlay(ctx, world, visibleBounds);

  // 15b. Flickering neon blue/cyan/purple lights, emergency beacons, sparks, steam & dust motes
  drawEnvironmentAtmosphere(ctx, world, cachedEnvMeta, visibleBounds);

  // 16. Particles (sparks, dust, shockwaves — culled)
  drawParticles(ctx, world, visibleBounds);

  // 17. Floating feedback text (culled)
  drawFloatingTexts(ctx, world, visibleBounds);

  ctx.restore();

  // =========================================================================
  // SCREEN-SPACE OVERLAY PASS (fixed to viewport, independent of camera pan)
  // =========================================================================

  // 18. Active [E] Interaction Prompt projected from world space -> screen space
  if (world.activePrompt && world.status === 'active') {
    const screenPos = worldToScreen(camera, world.activePrompt.x, world.activePrompt.y);
    drawInteractPrompt(
      ctx,
      screenPos.x,
      screenPos.y,
      world.activePrompt.label,
      world.activePrompt.canAct,
    );
  }

  // 19. Subtle non-blocking facility area entry indicator on camera zone transition
  if (world.status === 'active' && camera.currentZoneName && camera.zoneBannerTimer > 0) {
    drawZoneEntryBanner(ctx, world.level.sector, camera.currentZoneName, camera.zoneBannerTimer);
  }

  // 20. Screen-space feedback flashes (red damage hit flash, <25% low-health pulse, generator surge, fade-in)
  if (world.damageFlashTimer > 0) {
    const a = (world.damageFlashTimer / 0.38) * 0.44;
    const grad = ctx.createRadialGradient(
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      CANVAS_HEIGHT * 0.22,
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      CANVAS_WIDTH * 0.65,
    );
    grad.addColorStop(0, 'rgba(239, 68, 68, 0.04)');
    grad.addColorStop(1, `rgba(239, 68, 68, ${a})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  // Non-blocking pulsing crimson edge warning when HP drops below 25%
  if (
    world.status === 'active' &&
    world.player.health > 0 &&
    world.player.health < world.player.maxHealth * 0.25
  ) {
    const pulse = 0.1 + 0.14 * (0.5 + 0.5 * Math.sin(world.elapsed * 6.5));
    const grad = ctx.createRadialGradient(
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      CANVAS_HEIGHT * 0.35,
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      CANVAS_WIDTH * 0.68,
    );
    grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
    grad.addColorStop(1, `rgba(239, 68, 68, ${pulse})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  if (world.powerSurgeTimer > 0) {
    const a = (world.powerSurgeTimer / 0.8) * 0.24;
    ctx.fillStyle = `rgba(34, 197, 94, ${a})`;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  if (world.fadeAlpha > 0.01) {
    const easedFade = world.fadeAlpha * world.fadeAlpha;
    ctx.fillStyle = `rgba(6, 10, 16, ${easedFade})`;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }
}

// =========================================================================
// ENTITY DRAWING ROUTINES
// =========================================================================

function drawConduit(ctx: CanvasRenderingContext2D, world: GameWorld, conduit: ConduitPath): void {
  if (conduit.points.length < 2) return;
  let powered = false;
  if (conduit.sourceType === 'switch') {
    const sw = world.switches.find((s) => s.id === conduit.sourceId);
    powered = Boolean(sw?.activated);
  } else {
    const gen = world.generators.find((g) => g.id === conduit.sourceId);
    powered = Boolean(gen?.activated);
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Conduit channel recess
  ctx.beginPath();
  ctx.moveTo(conduit.points[0].x, conduit.points[0].y);
  for (let i = 1; i < conduit.points.length; i++) {
    ctx.lineTo(conduit.points[i].x, conduit.points[i].y);
  }
  ctx.strokeStyle = 'rgba(10, 14, 20, 0.85)';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Inner cable
  ctx.strokeStyle = powered ? conduit.color : 'rgba(100, 116, 139, 0.28)';
  ctx.lineWidth = powered ? 2.5 : 1.5;
  if (powered) {
    ctx.shadowColor = conduit.color;
    ctx.shadowBlur = 8;
  }
  ctx.stroke();

  // Animated energy pulse dashes when active
  if (powered) {
    ctx.setLineDash([8, 16]);
    ctx.lineDashOffset = -world.elapsed * 48;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.restore();
}

function drawElectricFloor(ctx: CanvasRenderingContext2D, ef: ElectricFloorHazard, elapsed: number): void {
  const x = ef.col * TILE_SIZE;
  const y = ef.row * TILE_SIZE;
  const w = ef.cols * TILE_SIZE;
  const h = ef.rows * TILE_SIZE;

  ctx.save();
  // Copper/iron coil plate
  ctx.fillStyle = ef.state === 'active' ? '#172E46' : ef.state === 'warning' ? '#2B2214' : '#18202B';
  ctx.fillRect(x + 2, y + 2, w - 4, h - 4);

  // Diagonal hazard border stripes
  ctx.strokeStyle =
    ef.state === 'active' ? '#38BDF8' : ef.state === 'warning' ? '#F59E0B' : 'rgba(232, 154, 44, 0.35)';
  ctx.lineWidth = ef.state === 'safe' ? 1.5 : 2.5;
  ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);

  // Conductive grid bars
  ctx.fillStyle = ef.state === 'active' ? '#7DD3FC' : '#334155';
  for (let gx = x + 8; gx < x + w - 6; gx += 12) {
    ctx.fillRect(gx, y + 6, 3, h - 12);
  }

  if (ef.state === 'warning') {
    const pulse = 0.25 + 0.35 * Math.abs(Math.sin(elapsed * 16));
    ctx.fillStyle = `rgba(245, 158, 11, ${pulse})`;
    ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
  } else if (ef.state === 'active') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.26)';
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);

    // Jagged electric arcs
    ctx.strokeStyle = '#E0F2FE';
    ctx.lineWidth = 1.8;
    ctx.shadowColor = '#38BDF8';
    ctx.shadowBlur = 10;
    for (let arc = 0; arc < 2; arc++) {
      ctx.beginPath();
      const sy = y + 8 + ((arc + 0.5) / 2) * (h - 16);
      ctx.moveTo(x + 4, sy);
      const segments = Math.max(4, ef.cols * 3);
      for (let i = 1; i <= segments; i++) {
        const px = x + 4 + (i / segments) * (w - 8);
        const py = sy + (Math.sin(elapsed * 45 + i * 2.7 + arc * 5) * 6);
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawDoor(ctx: CanvasRenderingContext2D, door: DoorObj): void {
  const x = door.col * TILE_SIZE;
  const y = door.row * TILE_SIZE;
  const w = door.cols * TILE_SIZE;
  const h = door.rows * TILE_SIZE;

  ctx.save();
  // Recessed futuristic blast threshold frame
  ctx.fillStyle = '#0B1018';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#3B4D63';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);

  // Threshold chevron guide rails
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.fillRect(x + 3, y + 3, 2.5, h - 6);
  ctx.fillRect(x + w - 5.5, y + 3, 2.5, h - 6);

  // Sliding armored blast leaves
  const closedRatio = Math.max(0, 1 - door.openProgress);
  if (closedRatio > 0.04) {
    const isVertical = h >= w;
    if (isVertical) {
      const leafH = (h / 2) * closedRatio;
      // Metallic dual-tone blast panels
      ctx.fillStyle = '#253244';
      ctx.fillRect(x + 4, y + 2, w - 8, leafH);
      ctx.fillRect(x + 4, y + h - 2 - leafH, w - 8, leafH);

      // Armor reinforcement ribs
      ctx.fillStyle = '#182230';
      if (leafH > 10) {
        ctx.fillRect(x + 8, y + 6, w - 16, Math.max(2, leafH - 10));
        ctx.fillRect(x + 8, y + h - leafH + 4, w - 16, Math.max(2, leafH - 10));
      }

      // Glowing neon lock perimeter
      ctx.strokeStyle = door.color;
      ctx.shadowColor = door.color;
      ctx.shadowBlur = 6;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(x + 5, y + 3, w - 10, Math.max(2, leafH - 2));
      ctx.strokeRect(x + 5, y + h - 1 - leafH, w - 10, Math.max(2, leafH - 2));
      ctx.shadowBlur = 0;
    } else {
      const leafW = (w / 2) * closedRatio;
      ctx.fillStyle = '#253244';
      ctx.fillRect(x + 2, y + 4, leafW, h - 8);
      ctx.fillRect(x + w - 2 - leafW, y + 4, leafW, h - 8);
      ctx.strokeStyle = door.color;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(x + 3, y + 5, Math.max(2, leafW - 2), h - 10);
      ctx.strokeRect(x + w - 1 - leafW, y + 5, Math.max(2, leafW - 2), h - 10);
    }

    // Lock code security core in center
    if (closedRatio > 0.5) {
      const cx = x + w / 2;
      const cy = y + h / 2;
      ctx.fillStyle = '#090E16';
      ctx.beginPath();
      ctx.arc(cx, cy, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = door.color;
      ctx.shadowColor = door.color;
      ctx.shadowBlur = 8;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.fillStyle = door.color;
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(door.code, cx, cy + 0.5);
    }
  } else {
    // Active emerald open indicator strips along floor edges
    ctx.fillStyle = 'rgba(52, 211, 153, 0.5)';
    ctx.shadowColor = '#22C55E';
    ctx.shadowBlur = 6;
    ctx.fillRect(x + 2, y + 2, 3.5, h - 4);
    ctx.fillRect(x + w - 5.5, y + 2, 3.5, h - 4);
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function drawSwitch(ctx: CanvasRenderingContext2D, sw: SwitchObj, elapsed: number): void {
  ctx.save();
  ctx.translate(sw.x, sw.y);

  // Subtle floor shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.roundRect(-14, -12, 28, 28, 4);
  ctx.fill();

  // Metallic control pedestal
  ctx.fillStyle = '#182332';
  ctx.beginPath();
  ctx.roundRect(-13, -13, 26, 26, 4);
  ctx.fill();
  ctx.strokeStyle = sw.activated ? '#34D399' : sw.color;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Inner metallic bezel
  ctx.fillStyle = '#0E1622';
  ctx.fillRect(-10, -10, 20, 20);

  // Glowing power lever indicator
  const glow = sw.activated ? '#34D399' : sw.color;
  ctx.fillStyle = glow;
  ctx.shadowColor = glow;
  ctx.shadowBlur = 9;
  if (!sw.activated) {
    ctx.globalAlpha = 0.68 + 0.32 * Math.sin(elapsed * 5);
  }
  ctx.beginPath();
  ctx.arc(0, -3.5, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;

  // Circuit letter for crisp non-color-only clarity
  ctx.fillStyle = '#F1F5F9';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sw.code, 0, 7);

  ctx.restore();
}

function drawTerminal(ctx: CanvasRenderingContext2D, term: TerminalObj, elapsed: number): void {
  ctx.save();
  ctx.translate(term.x, term.y);

  const accent =
    term.kind === 'repair' ? '#34D399' : term.kind === 'salvage' ? '#F59E0B' : '#38BDF8';
  const dim = term.used && term.kind !== 'info';

  // Ground contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  ctx.beginPath();
  ctx.roundRect(-15, -10, 30, 26, 4);
  ctx.fill();

  // Console metallic chassis
  ctx.fillStyle = '#1A2535';
  ctx.beginPath();
  ctx.roundRect(-15, -13, 30, 25, 4);
  ctx.fill();
  ctx.strokeStyle = dim ? '#334155' : accent;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Dark glass display monitor
  ctx.fillStyle = dim ? '#0C121B' : '#081523';
  ctx.fillRect(-11, -9, 22, 13);

  if (!dim) {
    const flicker = 0.78 + 0.22 * Math.sin(elapsed * 8.5);
    // Soft holographic screen projection aura
    ctx.fillStyle = accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.globalAlpha = flicker;
    if (term.kind === 'repair') {
      ctx.fillRect(-2, -6.5, 4, 8);
      ctx.fillRect(-4, -4.5, 8, 4);
    } else if (term.kind === 'salvage') {
      ctx.fillRect(-8, -6, 7, 2);
      ctx.fillRect(-8, -2, 14, 2);
      ctx.fillRect(-8, 1.5, 9, 1.5);
    } else {
      ctx.fillRect(-8, -6.5, 16, 1.5);
      ctx.fillRect(-8, -3, 11, 1.5);
      ctx.fillRect(-8, 0.5, 14, 1.5);
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }

  // Angled backlit keypad deck
  ctx.fillStyle = '#2A374A';
  ctx.fillRect(-10, 6, 20, 3.5);
  ctx.fillStyle = dim ? '#475569' : accent;
  ctx.fillRect(6, 7, 3, 1.5);
  ctx.restore();
}

function drawGenerator(ctx: CanvasRenderingContext2D, gen: GeneratorObj, elapsed: number): void {
  ctx.save();
  ctx.translate(gen.x, gen.y);

  // Heavy base shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.beginPath();
  ctx.roundRect(-25, -22, 50, 50, 6);
  ctx.fill();

  // Outer armored metallic power station housing
  ctx.fillStyle = '#182231';
  ctx.beginPath();
  ctx.roundRect(-24, -24, 48, 48, 5);
  ctx.fill();

  // Subtle top highlight bevel
  ctx.fillStyle = 'rgba(186, 230, 253, 0.08)';
  ctx.fillRect(-22, -23, 44, 3);

  ctx.strokeStyle = gen.activated ? '#34D399' : '#38BDF8';
  ctx.shadowColor = gen.activated ? '#22C55E' : '#38BDF8';
  ctx.shadowBlur = gen.activated ? 12 : 4;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Heavy corner clamp bolts
  ctx.fillStyle = '#64748B';
  for (const bx of [-20, 17]) {
    for (const by of [-20, 17]) {
      ctx.fillRect(bx, by, 3, 3);
    }
  }

  // Turbine reactor ring
  ctx.beginPath();
  ctx.arc(0, -1, 15.5, 0, Math.PI * 2);
  ctx.fillStyle = gen.activated ? '#063E31' : '#0B131F';
  ctx.fill();
  ctx.strokeStyle = gen.activated ? '#4ADE80' : '#E89A2C';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Spinning metallic/plasma turbine blades
  ctx.save();
  ctx.translate(0, -1);
  ctx.rotate(gen.spinAngle);
  ctx.strokeStyle = gen.activated ? '#6EE7B7' : '#64748B';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(11.5, 0);
    ctx.stroke();
  }
  ctx.restore();

  // Center power core plasma orb
  ctx.beginPath();
  ctx.arc(0, -1, 5.2, 0, Math.PI * 2);
  if (gen.activated) {
    ctx.fillStyle = '#6EE7B7';
    ctx.shadowColor = '#22C55E';
    ctx.shadowBlur = 16;
  } else {
    const blink = 0.45 + 0.5 * Math.abs(Math.sin(elapsed * 3.5));
    ctx.fillStyle = `rgba(245, 158, 11, ${blink})`;
    ctx.shadowColor = '#F59E0B';
    ctx.shadowBlur = 8;
  }
  ctx.fill();
  ctx.shadowBlur = 0;

  // Energy charge gauge bar along lower bevel
  const chargeRatio = gen.activated
    ? 1
    : Math.max(0, Math.min(1, gen.insertedEnergy / Math.max(1, gen.requiredEnergy)));
  const barW = 36;
  const barH = 5;
  ctx.fillStyle = '#090E15';
  ctx.fillRect(-barW / 2, 16, barW, barH);
  if (chargeRatio > 0) {
    ctx.fillStyle = gen.activated ? '#34D399' : '#22D3EE';
    ctx.shadowColor = gen.activated ? '#22C55E' : '#38BDF8';
    ctx.shadowBlur = 6;
    ctx.fillRect(-barW / 2, 16, barW * chargeRatio, barH);
    ctx.shadowBlur = 0;
  }
  ctx.strokeStyle = gen.activated ? '#6EE7B7' : '#38BDF8';
  ctx.lineWidth = 1;
  ctx.strokeRect(-barW / 2, 16, barW, barH);

  // Required energy readout pill beneath generator housing
  const energyLabel = gen.activated
    ? 'ONLINE'
    : `${gen.insertedEnergy}/${gen.requiredEnergy} E`;
  ctx.font = '700 9.5px "JetBrains Mono", monospace';
  const tw = ctx.measureText(energyLabel).width + 10;
  ctx.fillStyle = 'rgba(8, 13, 21, 0.88)';
  ctx.beginPath();
  ctx.roundRect(-tw / 2, 26, tw, 14, 3);
  ctx.fill();
  ctx.strokeStyle = gen.activated ? 'rgba(52, 211, 153, 0.65)' : 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = gen.activated ? '#6EE7B7' : '#7DD3FC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(energyLabel, 0, 33.5);

  ctx.restore();
}

function drawEnergyCell(ctx: CanvasRenderingContext2D, cell: EnergyCell, elapsed: number): void {
  const tier = BATTERY_TIERS[cell.batteryType];
  const bob = Math.sin(elapsed * 4.0 + cell.bobOffset) * 3.4;
  const pulse = 0.68 + 0.32 * Math.sin(elapsed * 5.2 + cell.bobOffset);
  const spin = elapsed * (cell.batteryType === 'large' ? 2.4 : cell.batteryType === 'medium' ? 2.0 : 1.7) + cell.spinPhase;

  const isSmall = cell.batteryType === 'small';
  const isLarge = cell.batteryType === 'large';
  const bodyW = isSmall ? 12 : isLarge ? 18 : 15;
  const bodyH = isSmall ? 16 : isLarge ? 23 : 20;
  const auraR = isSmall ? 18 : isLarge ? 26 : 22;

  ctx.save();
  ctx.translate(cell.x, cell.y);

  // Ground reflection shadow (scales inversely with float height)
  const shadowScale = 1 - bob * 0.04;
  ctx.fillStyle = `${tier.glowColor}${(0.18 * pulse).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(0, bodyH / 2 + 5, (bodyW * 0.72) * shadowScale, 4 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Floating vertical offset
  ctx.translate(0, bob);

  // Pulsing radial neon blue/cyan aura
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, auraR);
  grad.addColorStop(0, `${tier.glowColor}${(0.44 * pulse).toFixed(3)})`);
  grad.addColorStop(0.55, `${tier.glowColor}${(0.16 * pulse).toFixed(3)})`);
  grad.addColorStop(1, `${tier.glowColor}0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();

  // Rotating holographic neon orbit ring
  ctx.save();
  ctx.rotate(spin);
  ctx.strokeStyle = tier.primaryColor;
  ctx.globalAlpha = 0.48 + 0.28 * pulse;
  ctx.lineWidth = isLarge ? 1.8 : 1.3;
  ctx.beginPath();
  ctx.arc(0, 0, auraR * 0.66, 0, Math.PI * 0.72);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, auraR * 0.66, Math.PI, Math.PI * 1.72);
  ctx.stroke();

  // Orbiting glowing plasma mote(s)
  const orbCount = isLarge ? 3 : isSmall ? 1 : 2;
  ctx.fillStyle = tier.coreColor;
  for (let i = 0; i < orbCount; i++) {
    const a = (i * Math.PI * 2) / orbCount;
    const ox = Math.cos(a) * auraR * 0.66;
    const oy = Math.sin(a) * auraR * 0.66;
    ctx.beginPath();
    ctx.arc(ox, oy, isLarge ? 2.1 : 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Slight animated 3D rock rotation on the battery canister
  ctx.save();
  ctx.rotate(Math.sin(elapsed * 2.6 + cell.spinPhase) * 0.14);

  // Futuristic metallic battery canister housing
  ctx.fillStyle = '#0E1A2B';
  ctx.beginPath();
  ctx.roundRect(-bodyW / 2, -bodyH / 2, bodyW, bodyH, 3.5);
  ctx.fill();

  ctx.strokeStyle = tier.primaryColor;
  ctx.shadowColor = tier.primaryColor;
  ctx.shadowBlur = isLarge ? 12 : 8;
  ctx.lineWidth = isLarge ? 1.9 : 1.5;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Metallic terminal caps (top & bottom)
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(-bodyW * 0.26, -bodyH / 2 - 3, bodyW * 0.52, 3);
  ctx.fillStyle = '#475569';
  ctx.fillRect(-bodyW * 0.34, bodyH / 2, bodyW * 0.68, 2);

  // Glowing neon blue / cyan internal energy bars (1 for Small, 2 for Medium, 3 for Large)
  const segments = isSmall ? 1 : isLarge ? 3 : 2;
  const innerPad = 3;
  const innerW = bodyW - innerPad * 2;
  const innerH = bodyH - 6;
  const segGap = 2;
  const segH = (innerH - segGap * (segments - 1)) / segments;

  for (let s = 0; s < segments; s++) {
    const sy = -innerH / 2 + s * (segH + segGap);
    ctx.fillStyle = s === 0 ? tier.coreColor : tier.primaryColor;
    ctx.globalAlpha = 0.78 + 0.22 * Math.sin(elapsed * 7 + s * 1.1 + cell.bobOffset);
    ctx.fillRect(-innerW / 2, sy, innerW, segH);
  }
  ctx.globalAlpha = 1;

  // Subtle side specular glint
  ctx.fillStyle = 'rgba(224, 242, 254, 0.35)';
  ctx.fillRect(-bodyW / 2 + 1.5, -bodyH / 2 + 2, 1.5, bodyH - 4);
  ctx.restore();

  // Clean energy capacity value tag beneath floating battery (10 / 25 / 50)
  ctx.font = '700 8.5px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(6, 12, 20, 0.85)';
  ctx.fillText(`${cell.energyValue}`, 0.8, bodyH / 2 + 4.8);
  ctx.fillStyle = tier.coreColor;
  ctx.fillText(`${cell.energyValue}`, 0, bodyH / 2 + 4);

  ctx.restore();
}

function drawLaser(ctx: CanvasRenderingContext2D, laser: LaserHazard, elapsed: number): void {
  ctx.save();
  // Emitter nodes at endpoints
  const drawEmitter = (ex: number, ey: number) => {
    ctx.fillStyle = '#2B3544';
    ctx.beginPath();
    ctx.arc(ex, ey, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = laser.enabled ? laser.color : '#475569';
    ctx.lineWidth = 2;
    ctx.stroke();
  };
  drawEmitter(laser.x1, laser.y1);
  drawEmitter(laser.x2, laser.y2);

  if (laser.state === 'warning') {
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(laser.x1, laser.y1);
    ctx.lineTo(laser.x2, laser.y2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (laser.state === 'active') {
    const flicker = 0.82 + 0.18 * Math.sin(elapsed * 42);
    ctx.strokeStyle = laser.color;
    ctx.globalAlpha = flicker;
    ctx.lineWidth = 6;
    ctx.shadowColor = laser.color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(laser.x1, laser.y1);
    ctx.lineTo(laser.x2, laser.y2);
    ctx.stroke();

    // Hot white center beam
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(laser.x1, laser.y1);
    ctx.lineTo(laser.x2, laser.y2);
    ctx.stroke();
  }

  // Code tag if linked to switch
  if (laser.code && laser.enabled) {
    const mx = (laser.x1 + laser.x2) / 2;
    const my = (laser.y1 + laser.y2) / 2;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0B0F14';
    ctx.beginPath();
    ctx.arc(mx, my, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = laser.color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(laser.code, mx, my + 0.5);
  }
  ctx.restore();
}

function drawDebrisZoneBase(ctx: CanvasRenderingContext2D, dz: FallingDebrisHazard): void {
  ctx.save();
  ctx.translate(dz.x, dz.y);

  // Subtle floor crack indicating overhead instability
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, dz.radius, 0, Math.PI * 2);
  ctx.stroke();

  if (dz.state === 'warning' || dz.state === 'falling') {
    const r = dz.state === 'warning' ? dz.radius * (0.25 + dz.progress * 0.75) : dz.radius;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, dz.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (dz.state === 'impact') {
    const alpha = Math.max(0, 1 - dz.progress);
    ctx.fillStyle = `rgba(148, 163, 184, ${alpha * 0.4})`;
    ctx.beginPath();
    ctx.arc(0, 0, dz.radius * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDebrisFallingBlock(ctx: CanvasRenderingContext2D, dz: FallingDebrisHazard): void {
  if (dz.state !== 'falling' && dz.state !== 'impact') return;
  ctx.save();
  const alpha = dz.state === 'impact' ? Math.max(0, 1 - dz.progress) : 1;
  ctx.globalAlpha = alpha;
  const yOff = dz.state === 'falling' ? -dz.fallY : 0;
  ctx.translate(dz.x, dz.y + yOff);

  // Broken steel girder chunk
  ctx.fillStyle = '#475569';
  ctx.fillRect(-16, -10, 32, 20);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.strokeRect(-16, -10, 32, 20);
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(-10, -4, 20, 8);
  ctx.restore();
}

function drawMalfunctioningMachine(ctx: CanvasRenderingContext2D, mm: MalfunctioningMachine, elapsed: number): void {
  ctx.save();
  ctx.translate(mm.x, mm.y);

  // Telegraph / burst danger ring
  if (mm.state === 'warning') {
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, mm.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (mm.state === 'burst') {
    const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, mm.radius);
    grad.addColorStop(0, 'rgba(249, 115, 22, 0.52)');
    grad.addColorStop(0.7, 'rgba(239, 68, 68, 0.25)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, mm.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FB923C';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, mm.radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Damaged robotic welder body
  const jitter = mm.state === 'idle' ? 0 : (Math.random() - 0.5) * 2.5;
  ctx.translate(jitter, jitter);
  ctx.fillStyle = '#2B3544';
  ctx.fillRect(-14, -14, 28, 28);
  ctx.strokeStyle = mm.state === 'burst' ? '#F97316' : '#64748B';
  ctx.lineWidth = 2;
  ctx.strokeRect(-14, -14, 28, 28);

  // Rotating broken arm
  ctx.rotate(elapsed * (mm.state === 'burst' ? 10 : 1.5));
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(-3, -12, 6, 24);
  ctx.fillStyle = mm.state === 'burst' ? '#FBBF24' : '#EF4444';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawEnemyRobot(ctx: CanvasRenderingContext2D, bot: EnemyRobot, elapsed: number): void {
  ctx.save();
  ctx.translate(bot.x, bot.y);

  // Vision cone
  const isChasing = bot.state === 'chase';
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, bot.visionRange, bot.facingAngle - bot.visionAngle, bot.facingAngle + bot.visionAngle);
  ctx.closePath();
  const coneGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, bot.visionRange);
  if (isChasing) {
    coneGrad.addColorStop(0, 'rgba(239, 68, 68, 0.32)');
    coneGrad.addColorStop(1, 'rgba(239, 68, 68, 0.02)');
  } else {
    coneGrad.addColorStop(0, 'rgba(245, 158, 11, 0.22)');
    coneGrad.addColorStop(1, 'rgba(245, 158, 11, 0.01)');
  }
  ctx.fillStyle = coneGrad;
  ctx.fill();
  ctx.restore();

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 13, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Chassis rotated along facing angle
  ctx.save();
  ctx.rotate(bot.facingAngle);

  // Side treads
  const treadShift = Math.sin(bot.wheelPhase) * 1.5;
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(-12, -14, 24, 5);
  ctx.fillRect(-12, 9, 24, 5);
  ctx.fillStyle = '#475569';
  ctx.fillRect(-8 + treadShift, -13, 4, 3);
  ctx.fillRect(2 + treadShift, -13, 4, 3);
  ctx.fillRect(-8 + treadShift, 10, 4, 3);
  ctx.fillRect(2 + treadShift, 10, 4, 3);

  // Heavy security hull
  ctx.fillStyle = isChasing ? '#451A1A' : '#26303D';
  ctx.beginPath();
  ctx.roundRect(-12, -10, 24, 20, 4);
  ctx.fill();
  ctx.strokeStyle = isChasing ? '#EF4444' : '#94A3B8';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Forward optical scanner visor
  ctx.fillStyle = isChasing ? '#FF4D4D' : '#F59E0B';
  ctx.shadowColor = isChasing ? '#EF4444' : '#F59E0B';
  ctx.shadowBlur = 8;
  ctx.fillRect(7, -6, 5, 12);
  ctx.shadowBlur = 0;
  ctx.restore();

  // Alert exclamation indicator above sentry when chasing
  if (isChasing) {
    const bounce = Math.sin(elapsed * 16) * 2;
    ctx.fillStyle = '#EF4444';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, -22 + bounce);
  }

  ctx.restore();
}

function drawRepairKit(
  ctx: CanvasRenderingContext2D,
  kit: RepairKit,
  elapsed: number,
  needed: boolean,
): void {
  const bob = Math.sin(elapsed * 3.8 + kit.bobOffset) * 2.5;
  ctx.save();
  ctx.translate(kit.x, kit.y + bob);

  // Soft neon green healing aura
  const auraAlpha = needed ? 0.42 : 0.22;
  const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 19);
  grad.addColorStop(0, `rgba(34, 197, 94, ${auraAlpha})`);
  grad.addColorStop(1, 'rgba(34, 197, 94, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 19, 0, Math.PI * 2);
  ctx.fill();

  // Metallic med-pack case
  ctx.fillStyle = '#18242E';
  ctx.beginPath();
  ctx.roundRect(-10, -8, 20, 16, 3);
  ctx.fill();
  ctx.strokeStyle = needed ? '#4ADE80' : '#22C55E';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Top carry handle
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-4, -11, 8, 3);

  // Neon green cross
  ctx.fillStyle = '#4ADE80';
  ctx.shadowColor = '#22C55E';
  ctx.shadowBlur = needed ? 8 : 4;
  ctx.fillRect(-2, -5.5, 4, 11);
  ctx.fillRect(-5.5, -2, 11, 4);
  ctx.shadowBlur = 0;

  ctx.restore();
}

function drawPlayerRobot(ctx: CanvasRenderingContext2D, world: GameWorld): void {
  const p = world.player;
  const isHitFlashing = p.hitFlashTimer > 0 && Math.floor(p.hitFlashTimer * 28) % 2 === 0;
  const isInvincible = p.invincibleTimer > 0;

  ctx.save();
  ctx.translate(p.x, p.y);

  // Invincibility translucent flicker (keeps robot visible while signaling active i-frames)
  if (isInvincible && !isHitFlashing) {
    ctx.globalAlpha = Math.floor(p.invincibleTimer * 18) % 2 === 0 ? 0.48 : 0.92;
  }

  const bob = p.moving ? Math.abs(Math.sin(p.walkCycle)) * -2.5 : Math.sin(p.idleTimer * 3.2) * 1.2;

  // Soft shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 12, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Temporary invincibility protective shimmer ring
  if (isInvincible) {
    ctx.strokeStyle = isHitFlashing ? 'rgba(239, 68, 68, 0.85)' : 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = isHitFlashing ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 21 + Math.sin(world.elapsed * 22) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Damage recoil jolt & slight tilt animation when hit
  if (p.damageRecoil > 0.01) {
    const jolt = Math.sin(p.damageRecoil * Math.PI * 3) * 0.22 * p.damageRecoil;
    ctx.rotate(jolt);
    ctx.scale(1 + p.damageRecoil * 0.14, 1 - p.damageRecoil * 0.12);
  }

  // Articulated legs / wheels walking animation
  const legSwing = p.moving ? Math.sin(p.walkCycle) * 4 : 0;
  ctx.fillStyle = isHitFlashing ? '#991B1B' : '#334155';
  ctx.fillRect(-9, 6 + legSwing * 0.4, 6, 7);
  ctx.fillRect(3, 6 - legSwing * 0.4, 6, 7);

  // Main robot torso (compact exploration droid)
  ctx.translate(0, bob);

  // Interaction glow ring when pressing E
  if (p.interactFlash > 0) {
    ctx.strokeStyle = 'rgba(232, 154, 44, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Shoulders / body (flashes bright red on hit)
  ctx.fillStyle = isHitFlashing ? '#F87171' : '#D9E2EC';
  ctx.beginPath();
  ctx.roundRect(-11, -9, 22, 18, 5);
  ctx.fill();
  ctx.strokeStyle = isHitFlashing ? '#EF4444' : '#475569';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Industrial amber chest trim
  ctx.fillStyle = isHitFlashing ? '#FCA5A5' : '#E89A2C';
  ctx.fillRect(-8, 2, 16, 4);

  // Head / Visor directional detail
  ctx.fillStyle = isHitFlashing ? '#7F1D1D' : '#1E293B';
  ctx.beginPath();
  ctx.roundRect(-9, -15, 18, 11, 4);
  ctx.fill();
  ctx.strokeStyle = isHitFlashing ? '#F87171' : '#94A3B8';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Directional glowing eyes/visor
  let eyeX = 0;
  let eyeY = -10;
  if (p.facing === 'left') eyeX = -3.5;
  else if (p.facing === 'right') eyeX = 3.5;
  else if (p.facing === 'up') eyeY = -12.5;
  else if (p.facing === 'down') eyeY = -8.5;

  const visorColor = isHitFlashing
    ? '#FFFFFF'
    : p.health < p.maxHealth * 0.25
      ? '#EF4444'
      : '#38BDF8';
  ctx.fillStyle = visorColor;
  ctx.shadowColor = visorColor;
  ctx.shadowBlur = 8;
  ctx.fillRect(eyeX - 4.5, eyeY - 1.5, 9, 3.2);
  ctx.shadowBlur = 0;

  // Antenna on head
  ctx.strokeStyle = isHitFlashing ? '#FCA5A5' : '#94A3B8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -15);
  ctx.lineTo(0, -21);
  ctx.stroke();
  const antennaColor = isHitFlashing ? '#EF4444' : p.energy > 0 ? '#22D3EE' : '#38BDF8';
  ctx.fillStyle = antennaColor;
  if (p.energy > 0 && !isHitFlashing) {
    ctx.shadowColor = '#22D3EE';
    ctx.shadowBlur = 7;
  }
  ctx.beginPath();
  ctx.arc(0, -21.5, p.energy > 0 ? 2.6 : 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.restore();
}

function drawLightingOverlay(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  bounds: VisibleWorldBounds,
): void {
  const restored = world.generators.filter((g) => g.activated).length;
  const powerRatio = restored / Math.max(1, world.generators.length);

  // Ambient darkness lifts substantially as generators are restored!
  const darkness = Math.max(0.08, 0.42 - powerRatio * 0.32);

  ctx.save();
  // Subtle directional player headlamp cone + soft ambient pool
  const p = world.player;
  const lampGrad = ctx.createRadialGradient(p.x, p.y, 18, p.x, p.y, 210);
  lampGrad.addColorStop(0, 'rgba(255, 244, 214, 0.14)');
  lampGrad.addColorStop(1, 'rgba(255, 244, 214, 0)');
  ctx.fillStyle = lampGrad;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 210, 0, Math.PI * 2);
  ctx.fill();

  // Warm green/amber glow from active generators (culled by light radius)
  for (const gen of world.generators) {
    if (gen.activated && isCircleVisible(bounds, gen.x, gen.y, gen.lightRadius)) {
      const gg = ctx.createRadialGradient(gen.x, gen.y, 16, gen.x, gen.y, gen.lightRadius);
      gg.addColorStop(0, 'rgba(74, 222, 128, 0.22)');
      gg.addColorStop(0.5, 'rgba(34, 197, 94, 0.08)');
      gg.addColorStop(1, 'rgba(34, 197, 94, 0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(gen.x, gen.y, gen.lightRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Vignette darkening around facility edges when unpowered (drawn only over visible viewport rect)
  const vig = ctx.createRadialGradient(p.x, p.y, 130, p.x, p.y, 680);
  vig.addColorStop(0, 'rgba(7, 10, 15, 0)');
  vig.addColorStop(1, `rgba(7, 10, 15, ${darkness})`);
  ctx.fillStyle = vig;
  ctx.fillRect(
    bounds.minX,
    bounds.minY,
    bounds.maxX - bounds.minX,
    bounds.maxY - bounds.minY,
  );
  ctx.restore();
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  bounds: VisibleWorldBounds,
): void {
  ctx.save();
  for (const pt of world.particles) {
    if (!isCircleVisible(bounds, pt.x, pt.y, pt.size + 10)) continue;
    ctx.globalAlpha = Math.max(0, pt.alpha);
    if (pt.kind === 'ring') {
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawInteractPrompt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  canAct: boolean,
): void {
  ctx.save();
  ctx.font = '600 12px "DM Sans", sans-serif';
  const textW = ctx.measureText(label).width;
  const boxW = textW + 40;
  const boxH = 26;

  // Keep prompt cleanly inside screen viewport bounds
  const bx = Math.max(8, Math.min(CANVAS_WIDTH - boxW - 8, x - boxW / 2));
  const by = Math.max(8, Math.min(CANVAS_HEIGHT - boxH - 8, y - boxH));

  ctx.fillStyle = 'rgba(11, 15, 20, 0.92)';
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 5);
  ctx.fill();

  ctx.strokeStyle = canAct ? '#E89A2C' : '#64748B';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Key cap [E]
  ctx.fillStyle = canAct ? '#E89A2C' : '#334155';
  ctx.beginPath();
  ctx.roundRect(bx + 6, by + 4, 18, 18, 3);
  ctx.fill();

  ctx.fillStyle = canAct ? '#0B0F14' : '#CBD5E1';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('E', bx + 15, by + 13.5);

  ctx.fillStyle = '#F1F5F9';
  ctx.font = '600 12px "DM Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, bx + 30, by + 13.5);
  ctx.restore();
}

function drawZoneEntryBanner(
  ctx: CanvasRenderingContext2D,
  sector: string,
  zoneName: string,
  timer: number,
): void {
  // Smooth fade-in (first 0.35s) and fade-out (last 0.65s)
  const fadeIn = Math.min(1, (2.6 - timer) / 0.35);
  const fadeOut = Math.min(1, timer / 0.65);
  const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha * 0.92;
  const slideX = (1 - fadeIn) * -10;
  const bx = 14 + slideX;
  const by = 12;

  ctx.font = '600 11px "JetBrains Mono", monospace';
  const sectorW = ctx.measureText(sector.toUpperCase()).width;
  ctx.font = '600 13px "DM Sans", sans-serif';
  const nameW = ctx.measureText(zoneName).width;
  const boxW = Math.max(sectorW, nameW) + 28;
  const boxH = 38;

  ctx.fillStyle = 'rgba(9, 14, 22, 0.82)';
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 6);
  ctx.fill();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Left cyan accent notch
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(bx + 6, by + 7, 2.5, boxH - 14);

  ctx.font = '600 9.5px "JetBrains Mono", monospace';
  ctx.fillStyle = '#7DD3FC';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(sector.toUpperCase(), bx + 15, by + 6);

  ctx.font = '600 12.5px "DM Sans", sans-serif';
  ctx.fillStyle = '#F1F5F9';
  ctx.fillText(zoneName, bx + 15, by + 19);
  ctx.restore();
}

function drawFloatingTexts(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  bounds: VisibleWorldBounds,
): void {
  ctx.save();
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const ft of world.floatingTexts) {
    if (!isCircleVisible(bounds, ft.x, ft.y, 96)) continue;
    const alpha = Math.min(1, ft.life / (ft.maxLife * 0.45));
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = 'rgba(7, 10, 15, 0.85)';
    ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.restore();
}
