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
