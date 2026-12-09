import { isCircleVisible, isRectVisible, VisibleWorldBounds } from './camera';
import { CANVAS_HEIGHT, CANVAS_WIDTH, GameWorld, GRID_COLS, GRID_ROWS, TILE_SIZE, TileType } from './types';

// Deterministic per-tile hash [0..1) so environment details are rich & stable across reloads
function tileHash(c: number, r: number, salt = 0): number {
  const n = Math.sin((c + salt * 13.7) * 127.1 + (r + salt * 7.3) * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function isSolidTile(tile: TileType): boolean {
  return tile === 'wall' || tile === 'glass' || tile === 'crate';
}

export interface NeonFixture {
  x: number;
  y: number;
  width: number;
  color: string;
  glowRgba: string;
  radius: number;
  flickerMode: 'steady' | 'subtle' | 'broken' | 'emergency';
  phase: number;
}

export interface FloorVent {
  x: number;
  y: number;
  size: number;
  speed: number;
  underGlow: string | null;
}

export interface SparkEmitter {
  x: number;
  y: number;
  color: string;
  period: number;
  phase: number;
}

export interface SmokeEmitter {
  x: number;
  y: number;
  color: string;
  rate: number;
  phase: number;
}

export interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  color: string;
  phase: number;
}

export interface LevelEnvironmentMeta {
  levelId: number;
  fixtures: NeonFixture[];
  vents: FloorVent[];
  sparkEmitters: SparkEmitter[];
  smokeEmitters: SmokeEmitter[];
  dustMotes: DustMote[];
}

interface LevelPalette {
  baseBg: string;
  floorA: string;
  floorB: string;
  floorSeam: string;
  labA: string;
  labB: string;
  labGrid: string;
  platformBase: string;
  platformTrim: string;
  wallTop: string;
  wallFace: string;
  wallBottom: string;
  pipeColor: string;
  pipeRust: string;
  primaryNeon: string;
  secondaryNeon: string;
  accentNeon: string;
}

function getLevelPalette(levelId: number): LevelPalette {
  if (levelId === 2) {
    // Sector 02: Deep Reactor Foundry — darker gunmetal, cryo-indigo labs, cyan + electric purple neon
    return {
      baseBg: '#0B0F17',
      floorA: '#131823',
      floorB: '#10151F',
      floorSeam: 'rgba(148, 163, 184, 0.065)',
      labA: '#13152A',
      labB: '#0F1224',
      labGrid: 'rgba(192, 132, 252, 0.085)',
      platformBase: '#1B2231',
      platformTrim: 'rgba(56, 189, 248, 0.28)',
      wallTop: '#2E394D',
      wallFace: '#1E2736',
      wallBottom: '#121822',
      pipeColor: '#6D4C3D',
      pipeRust: '#8C4327',
      primaryNeon: '#22D3EE',
      secondaryNeon: '#A855F7',
      accentNeon: '#3B82F6',
    };
  }

  // Sector 01: Awakening Wing — abandoned steel assembly facility, cold cyan/blue lab neon & subtle purple
  return {
    baseBg: '#0C1119',
    floorA: '#151D28',
    floorB: '#121923',
    floorSeam: 'rgba(148, 163, 184, 0.06)',
    labA: '#101A27',
    labB: '#0D1622',
    labGrid: 'rgba(56, 189, 248, 0.08)',
    platformBase: '#1D2836',
    platformTrim: 'rgba(232, 154, 44, 0.26)',
    wallTop: '#334155',
    wallFace: '#232F3F',
    wallBottom: '#151D28',
    pipeColor: '#785038',
    pipeRust: '#9A542C',
    primaryNeon: '#38BDF8',
    secondaryNeon: '#22D3EE',
    accentNeon: '#A855F7',
  };
}

/**
 * Computes deterministic architectural fixtures, floor vents, spark/smoke emitters,
 * and floating ambient dust motes aligned cleanly to the tile map without blocking walkways.
 */
export function buildLevelEnvironmentMeta(world: GameWorld): LevelEnvironmentMeta {
  const levelId = world.level.id;
  const tiles = world.tiles;
  const fixtures: NeonFixture[] = [];
  const vents: FloorVent[] = [];
  const sparkEmitters: SparkEmitter[] = [];
  const smokeEmitters: SmokeEmitter[] = [];

  const neonOptions =
    levelId === 2
      ? [
          { color: '#22D3EE', glowRgba: 'rgba(34, 211, 238,' },
          { color: '#C084FC', glowRgba: 'rgba(192, 132, 252,' },
          { color: '#38BDF8', glowRgba: 'rgba(56, 189, 248,' },
        ]
      : [
          { color: '#38BDF8', glowRgba: 'rgba(56, 189, 248,' },
          { color: '#22D3EE', glowRgba: 'rgba(34, 211, 238,' },
          { color: '#A855F7', glowRgba: 'rgba(168, 85, 247,' },
        ];

  // Scan south-facing walls for mounted neon strips, emergency lights, and electrical panels
  for (let r = 0; r < GRID_ROWS - 1; r++) {
    for (let c = 1; c < GRID_COLS - 1; c++) {
      if (tiles[r][c] === 'wall' && !isSolidTile(tiles[r + 1][c])) {
        const h = tileHash(c, r, levelId * 11);
        const cx = c * TILE_SIZE + TILE_SIZE / 2;
        const cy = r * TILE_SIZE + TILE_SIZE - 5;

        if ((c + r * 3) % 5 === 0) {
          const pick = neonOptions[(c + r + levelId) % neonOptions.length];
          const flickerMode =
            h > 0.72 ? 'broken' : h > 0.42 ? 'subtle' : 'steady';
          fixtures.push({
            x: cx,
            y: cy,
            width: 24,
            color: pick.color,
            glowRgba: pick.glowRgba,
            radius: 76,
            flickerMode,
            phase: h * 25,
          });
        } else if (h > 0.86) {
          // Emergency amber/red warning sconce on select bulkheads
          fixtures.push({
            x: cx,
            y: cy,
            width: 10,
            color: '#F59E0B',
            glowRgba: 'rgba(245, 158, 11,',
            radius: 56,
            flickerMode: 'emergency',
            phase: h * 18,
          });
        }

        // Damaged electrical panels occasionally spit tiny ambient sparks
        if (h > 0.78 && h < 0.86) {
          sparkEmitters.push({
            x: cx,
            y: cy + 3,
            color: levelId === 2 ? '#C084FC' : '#38BDF8',
            period: 2.8 + h * 2.4,
            phase: h * 11,
          });
        }
      }
    }
  }

  // Scan solid 'crate' (D) tiles — broken robots & ruined machinery emit subtle sparks/smoke
  for (let r = 1; r < GRID_ROWS - 1; r++) {
    for (let c = 1; c < GRID_COLS - 1; c++) {
      if (tiles[r][c] === 'crate') {
        const h = tileHash(c, r, levelId * 5);
        const cx = c * TILE_SIZE + TILE_SIZE / 2;
        const cy = r * TILE_SIZE + TILE_SIZE / 2;
        const variant = (c * 3 + r * 5 + levelId) % 4;
        if (variant === 0 || variant === 1) {
          // Broken robot or destroyed computer sparks softly
          sparkEmitters.push({
            x: cx + (h - 0.5) * 10,
            y: cy - 4,
            color: variant === 1 ? '#A855F7' : '#38BDF8',
            period: 3.1 + h * 2.2,
            phase: h * 17,
          });
        } else {
          // Rusted industrial pump vents soft rising steam/smoke
          smokeEmitters.push({
            x: cx,
            y: cy - 8,
            color: levelId === 2 ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.16)',
            rate: 1.4,
            phase: h * 12,
          });
        }
      }
    }
  }

  // Recessed floor ventilation grates on non-crowded floor/lab tiles
  const ventCandidates =
    levelId === 1
      ? [
          { c: 4, r: 10 },
          { c: 6, r: 3 },
          { c: 13, r: 3 },
          { c: 13, r: 12 },
          { c: 22, r: 6 },
          { c: 20, r: 13 },
        ]
      : [
          { c: 5, r: 10 },
          { c: 5, r: 4 },
          { c: 11, r: 5 },
          { c: 15, r: 12 },
          { c: 23, r: 4 },
          { c: 25, r: 10 },
        ];

  for (const vc of ventCandidates) {
    if (
      vc.r > 0 &&
      vc.r < GRID_ROWS - 1 &&
      vc.c > 0 &&
      vc.c < GRID_COLS - 1 &&
      !isSolidTile(tiles[vc.r][vc.c])
    ) {
      vents.push({
        x: vc.c * TILE_SIZE + TILE_SIZE / 2,
        y: vc.r * TILE_SIZE + TILE_SIZE / 2,
        size: 26,
        speed: 0.7 + tileHash(vc.c, vc.r, 9) * 0.9,
        underGlow: levelId === 2 ? 'rgba(56, 189, 248, 0.22)' : 'rgba(34, 211, 238, 0.12)',
      });
      if (levelId === 2 && vc.r >= 10) {
        smokeEmitters.push({
          x: vc.c * TILE_SIZE + TILE_SIZE / 2,
          y: vc.r * TILE_SIZE + TILE_SIZE / 2,
          color: 'rgba(125, 211, 252, 0.16)',
          rate: 1.1,
          phase: vc.c * 0.9,
        });
      }
    }
  }

  // Floating dust motes (fixed deterministic pool for zero runtime allocation)
  const dustCount = 46;
  const dustColors =
    levelId === 2
      ? ['#94A3B8', '#38BDF8', '#C084FC', '#22D3EE']
      : ['#94A3B8', '#7DD3FC', '#38BDF8', '#A855F7'];
  const dustMotes: DustMote[] = [];
  for (let i = 0; i < dustCount; i++) {
    const h1 = tileHash(i, 1, levelId);
    const h2 = tileHash(i, 2, levelId);
    const h3 = tileHash(i, 3, levelId);
    dustMotes.push({
      x: 40 + h1 * (CANVAS_WIDTH - 80),
      y: 40 + h2 * (CANVAS_HEIGHT - 80),
      vx: (h3 - 0.5) * 10,
      vy: -3 - h1 * 7,
      size: 1 + h2 * 1.5,
      alpha: 0.14 + h3 * 0.24,
      color: dustColors[i % dustColors.length],
      phase: h1 * Math.PI * 2,
    });
  }

  return {
    levelId,
    fixtures,
    vents,
    sparkEmitters,
    smokeEmitters,
    dustMotes,
  };
}

// =========================================================================
// STATIC OFFSCREEN FACILITY LAYER (BUILT ONCE PER LEVEL FOR 60FPS SPEED)
// =========================================================================

export function buildStaticEnvironmentLayer(
  world: GameWorld,
  meta: LevelEnvironmentMeta,
): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = CANVAS_WIDTH;
  off.height = CANVAS_HEIGHT;
  const ctx = off.getContext('2d')!;
  const levelId = world.level.id;
  const palette = getLevelPalette(levelId);
  const tiles = world.tiles;

  ctx.fillStyle = palette.baseBg;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // PASS 1: Detailed ruined metallic floors, laboratories, platforms, walls, glass, and ruins set-pieces
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const tile = tiles[r][c];
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      const h = tileHash(c, r, levelId * 3);
      const h2 = tileHash(c, r, levelId * 7 + 2);

      if (tile === 'floor') {
        drawRuinedMetalFloorTile(ctx, x, y, c, r, h, h2, palette, levelId);
      } else if (tile === 'lab') {
        drawLaboratoryFloorTile(ctx, x, y, c, r, h, h2, palette, levelId);
      } else if (tile === 'platform') {
        drawCatwalkPlatformTile(ctx, x, y, c, r, palette);
      } else if (tile === 'wall') {
        drawIndustrialWallTile(ctx, tiles, x, y, c, r, h, h2, palette, levelId);
      } else if (tile === 'glass') {
        drawObservationGlassTile(ctx, x, y, h, palette);
      } else if (tile === 'crate') {
        drawRuinedMachinePropTile(ctx, x, y, c, r, h, palette, levelId);
      }
    }
  }

  // PASS 2: Subtle stenciled facility section markings & floor safety chevrons (non-blocking)
  drawFloorSectionMarkings(ctx, levelId);

  // PASS 3: Recessed floor cable bundles & rusty pipe runs along walls
  drawWallPipesAndCables(ctx, tiles, palette, levelId);

  // PASS 4: Wall-mounted electrical panels, warning signs & neon fixture housings
  drawWallPanelsAndFixturesStatic(ctx, tiles, meta, levelId);

  // PASS 5: Soft ambient occlusion & directional architectural shadows along wall bases & corners
  drawArchitecturalShadows(ctx, tiles);

  return off;
}

function drawRuinedMetalFloorTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  c: number,
  r: number,
  h: number,
  h2: number,
  palette: LevelPalette,
  levelId: number,
): void {
  // Alternating weathered steel deck plates
  ctx.fillStyle = (c + r) % 2 === 0 ? palette.floorA : palette.floorB;
  ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

  // Subtle metallic plate bevel
  ctx.fillStyle = 'rgba(255, 255, 255, 0.024)';
  ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.fillRect(x + 1, y + TILE_SIZE - 2, TILE_SIZE - 2, 2);

  // Seams
  ctx.strokeStyle = palette.floorSeam;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

  // Corner bolts / rivets
  ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.fillRect(x + 4, y + 4, 2, 2);
  ctx.fillRect(x + TILE_SIZE - 6, y + 4, 2, 2);
  ctx.fillRect(x + 4, y + TILE_SIZE - 6, 2, 2);
  ctx.fillRect(x + TILE_SIZE - 6, y + TILE_SIZE - 6, 2, 2);

  // Occasional welded patch plate
  if (h > 0.78 && h < 0.87) {
    ctx.fillStyle = levelId === 2 ? '#171E2C' : '#1A2432';
    ctx.fillRect(x + 8, y + 9, 22, 18);
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.22)';
    ctx.strokeRect(x + 8.5, y + 9.5, 21, 17);
  }

  // Cracked / damaged deck section revealing dark subfloor wiring
  if (h > 0.87) {
    ctx.strokeStyle = 'rgba(4, 7, 12, 0.78)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 6, y + 8);
    ctx.lineTo(x + 17, y + 16);
    ctx.lineTo(x + 25, y + 13);
    ctx.lineTo(x + 33, y + 24);
    ctx.stroke();

    // Branch fracture
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(x + 17, y + 16);
    ctx.lineTo(x + 14, y + 29);
    ctx.stroke();

    // Faint exposed copper wire in crack
    ctx.strokeStyle = 'rgba(180, 83, 9, 0.35)';
    ctx.beginPath();
    ctx.moveTo(x + 15, y + 15);
    ctx.lineTo(x + 21, y + 15);
    ctx.stroke();
  } else if (h < 0.14) {
    // Subtle dark oil spill / rust patina stain
    ctx.fillStyle = h2 > 0.5 ? 'rgba(6, 9, 14, 0.4)' : 'rgba(124, 58, 25, 0.12)';
    ctx.beginPath();
    ctx.ellipse(x + 19, y + 22, 11, 6.5, h2 * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Occasional recessed cable slit
  if (h2 > 0.88) {
    ctx.fillStyle = '#080C12';
    ctx.fillRect(x + 4, y + 19, TILE_SIZE - 8, 3);
    ctx.fillStyle = levelId === 2 ? 'rgba(168, 85, 247, 0.22)' : 'rgba(56, 189, 248, 0.2)';
    ctx.fillRect(x + 6, y + 20, TILE_SIZE - 12, 1);
  }
}

function drawLaboratoryFloorTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  c: number,
  r: number,
  h: number,
  h2: number,
  palette: LevelPalette,
  levelId: number,
): void {
  ctx.fillStyle = (c + r) % 2 === 0 ? palette.labA : palette.labB;
  ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

  // Precision sci-fi laboratory grid lines
  ctx.strokeStyle = palette.labGrid;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

  // Subtle inner clean-room tile bevel
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.02)';
  ctx.strokeRect(x + 4.5, y + 4.5, TILE_SIZE - 9, TILE_SIZE - 9);

  // Recessed laboratory drainage grate or cryo-sensor pad
  if (h > 0.84) {
    ctx.fillStyle = '#080C13';
    ctx.fillRect(x + 11, y + 11, 18, 18);
    ctx.strokeStyle = levelId === 2 ? 'rgba(192, 132, 252, 0.22)' : 'rgba(56, 189, 248, 0.22)';
    ctx.strokeRect(x + 11.5, y + 11.5, 17, 17);
    ctx.fillStyle = '#1E293B';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(x + 13, y + 13 + i * 3.8, 14, 1.6);
    }
  } else if (h < 0.14) {
    // Cracked lab tile with dark debris dust
    ctx.strokeStyle = 'rgba(3, 6, 12, 0.68)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 5, y + 32);
    ctx.lineTo(x + 18, y + 21);
    ctx.lineTo(x + 31, y + 16);
    ctx.stroke();
  } else if (h2 > 0.91) {
    // Tiny recessed diagnostic node LED in lab floor corner
    ctx.fillStyle = levelId === 2 ? 'rgba(192, 132, 252, 0.35)' : 'rgba(34, 211, 238, 0.32)';
    ctx.fillRect(x + 6, y + 6, 3, 3);
  }
}

function drawCatwalkPlatformTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  _c: number,
  _r: number,
  palette: LevelPalette,
): void {
  ctx.fillStyle = palette.platformBase;
  ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

  // Industrial diamond/slat metal grating
  ctx.fillStyle = '#101722';
  for (let gy = 5; gy < TILE_SIZE - 4; gy += 6) {
    ctx.fillRect(x + 4, y + gy, TILE_SIZE - 8, 2.2);
  }
  ctx.fillStyle = 'rgba(148, 163, 184, 0.1)';
  for (let gx = 8; gx < TILE_SIZE - 6; gx += 10) {
    ctx.fillRect(gx + x, y + 4, 1.5, TILE_SIZE - 8);
  }

  // Highlighted safety edge trim
  ctx.strokeStyle = palette.platformTrim;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x + 1.5, y + 1.5, TILE_SIZE - 3, TILE_SIZE - 3);
}

function drawIndustrialWallTile(
  ctx: CanvasRenderingContext2D,
  tiles: TileType[][],
  x: number,
  y: number,
  c: number,
  r: number,
  h: number,
  h2: number,
  palette: LevelPalette,
  levelId: number,
): void {
  const southOpen = r < GRID_ROWS - 1 && !isSolidTile(tiles[r + 1][c]);
  const northOpen = r > 0 && !isSolidTile(tiles[r - 1][c]);

  // Heavy bulkhead base
  ctx.fillStyle = palette.wallFace;
  ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

  // 2.5D top cornice & lower bulkhead face
  ctx.fillStyle = palette.wallTop;
  ctx.fillRect(x, y, TILE_SIZE, northOpen ? 8 : 6);

  // Subtle brushed metal highlight strip
  ctx.fillStyle = 'rgba(186, 230, 253, 0.08)';
  ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, 1.5);

  if (southOpen) {
    // Lower wall wainscoting visible to the player
    ctx.fillStyle = palette.wallBottom;
    ctx.fillRect(x, y + TILE_SIZE - 13, TILE_SIZE, 13);

    // Subtle metallic girder rib
    ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.fillRect(x + 2, y + TILE_SIZE - 14, TILE_SIZE - 4, 1.5);

    // Occasional hazard warning stripe band along lower bulkhead
    if (h < 0.24) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 3, y + TILE_SIZE - 5, TILE_SIZE - 6, 3.5);
      ctx.clip();
      ctx.fillStyle = 'rgba(232, 154, 44, 0.42)';
      ctx.fillRect(x + 3, y + TILE_SIZE - 5, TILE_SIZE - 6, 3.5);
      ctx.fillStyle = '#0F151E';
      for (let sx = -4; sx < TILE_SIZE + 4; sx += 8) {
        ctx.beginPath();
        ctx.moveTo(x + sx, y + TILE_SIZE - 1);
        ctx.lineTo(x + sx + 4, y + TILE_SIZE - 5);
        ctx.lineTo(x + sx + 7, y + TILE_SIZE - 5);
        ctx.lineTo(x + sx + 3, y + TILE_SIZE - 1);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  } else {
    ctx.fillStyle = palette.wallBottom;
    ctx.fillRect(x, y + TILE_SIZE - 6, TILE_SIZE, 6);
  }

  // Structural seam outline
  ctx.strokeStyle = '#0A0F16';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

  // Recessed armored bulkhead panel or wall vent louver
  if (h > 0.64 && h < 0.84) {
    ctx.fillStyle = '#141C27';
    ctx.fillRect(x + 7, y + 9, TILE_SIZE - 14, 14);
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
    ctx.strokeRect(x + 7.5, y + 9.5, TILE_SIZE - 15, 13);
    // Louver slats (ventilation duct)
    ctx.fillStyle = '#0B1018';
    for (let ly = 11; ly <= 19; ly += 3) {
      ctx.fillRect(x + 10, y + ly, TILE_SIZE - 20, 1.5);
    }
  } else if (h >= 0.84) {
    // Wall structural crack + rust streak
    ctx.strokeStyle = 'rgba(7, 10, 15, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + 7);
    ctx.lineTo(x + 18, y + 16);
    ctx.lineTo(x + 15, y + 25);
    ctx.stroke();

    ctx.fillStyle = 'rgba(138, 66, 30, 0.24)';
    ctx.fillRect(x + 14, y + 18, 4, 10);
  }

  // Level 2 darker scorch rivets
  if (levelId === 2 && h2 > 0.7) {
    ctx.fillStyle = 'rgba(192, 132, 252, 0.16)';
    ctx.fillRect(x + 5, y + 10, 2, 2);
    ctx.fillRect(x + TILE_SIZE - 7, y + 10, 2, 2);
  }
}

function drawObservationGlassTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  h: number,
  palette: LevelPalette,
): void {
  // Reinforced laboratory glass frame
  ctx.fillStyle = '#131D2A';
  ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

  // Translucent cyan-tinted armored pane
  const paneGrad = ctx.createLinearGradient(x, y, x + TILE_SIZE, y + TILE_SIZE);
  paneGrad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
  paneGrad.addColorStop(0.5, 'rgba(14, 165, 233, 0.1)');
  paneGrad.addColorStop(1, 'rgba(168, 85, 247, 0.16)');
  ctx.fillStyle = paneGrad;
  ctx.fillRect(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 6);

  // Steel mullion frame
  ctx.strokeStyle = '#3B4E63';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);

  // Diagonal reflection glint
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 7, y + 14);
  ctx.lineTo(x + 15, y + 6);
  ctx.stroke();

  // Cracked glass fracture lines
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.42)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 10, y + 7);
  ctx.lineTo(x + 21, y + 19);
  ctx.lineTo(x + 16, y + 31);
  if (h > 0.4) {
    ctx.moveTo(x + 21, y + 19);
    ctx.lineTo(x + 31, y + 22);
  }
  ctx.stroke();

  // Bottom neon trim dot
  ctx.fillStyle = palette.primaryNeon;
  ctx.fillRect(x + TILE_SIZE / 2 - 3, y + TILE_SIZE - 4, 6, 1.5);
}

/**
 * Renders rich abandoned robot-factory set-pieces directly on existing solid 'crate' (D) tiles
 * so visual storytelling aligns 100% with the tile collision system without blocking walkable paths.
 */
function drawRuinedMachinePropTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  c: number,
  r: number,
  h: number,
  palette: LevelPalette,
  levelId: number,
): void {
  // Base deck underneath prop
  ctx.fillStyle = palette.floorB;
  ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

  // Ground contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.roundRect(x + 5, y + 7, TILE_SIZE - 6, TILE_SIZE - 6, 4);
  ctx.fill();

  const variant = (c * 3 + r * 5 + levelId) % 4;

  if (variant === 0) {
    // 1. BROKEN ABANDONED ROBOT CHASSIS
    // Rusted metallic base pallet
    ctx.fillStyle = '#1C2532';
    ctx.fillRect(x + 3, y + 4, TILE_SIZE - 6, TILE_SIZE - 8);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x + 3.5, y + 4.5, TILE_SIZE - 7, TILE_SIZE - 9);

    // Slumped broken robot torso (tilted)
    ctx.save();
    ctx.translate(x + 20, y + 21);
    ctx.rotate(h > 0.5 ? -0.22 : 0.24);
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.roundRect(-10, -8, 20, 15, 3);
    ctx.fill();
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Rusted chest plate + exposed dark cavity
    ctx.fillStyle = '#7C4327';
    ctx.fillRect(-7, -2, 6, 6);
    ctx.fillStyle = '#0B1018';
    ctx.fillRect(0, -4, 7, 8);
    // Tiny severed cyan/purple wires
    ctx.strokeStyle = palette.primaryNeon;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(2, -1);
    ctx.lineTo(6, 3);
    ctx.stroke();

    // Cracked robot head resting off-center
    ctx.fillStyle = '#2B3646';
    ctx.beginPath();
    ctx.roundRect(-6, -15, 13, 8, 2);
    ctx.fill();
    // Dim broken visor light
    ctx.fillStyle = levelId === 2 ? '#C084FC' : '#38BDF8';
    ctx.fillRect(-3, -12, 4, 2);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(2, -12, 3, 2);
    ctx.restore();
  } else if (variant === 1) {
    // 2. DESTROYED COMPUTER MAINFRAME & SERVER CONSOLE
    ctx.fillStyle = '#1E2836';
    ctx.fillRect(x + 4, y + 3, TILE_SIZE - 8, TILE_SIZE - 6);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x + 4.5, y + 3.5, TILE_SIZE - 9, TILE_SIZE - 7);

    // Shattered monitor screen
    ctx.fillStyle = '#08101A';
    ctx.fillRect(x + 8, y + 7, TILE_SIZE - 16, 13);
    // Glitchy cyan/purple dead screen bars
    ctx.fillStyle = levelId === 2 ? 'rgba(192, 132, 252, 0.55)' : 'rgba(56, 189, 248, 0.55)';
    ctx.fillRect(x + 10, y + 10, 9, 1.5);
    ctx.fillStyle = 'rgba(34, 211, 238, 0.45)';
    ctx.fillRect(x + 10, y + 14, 15, 1.5);
    // Screen crack
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(x + 24, y + 7);
    ctx.lineTo(x + 19, y + 14);
    ctx.lineTo(x + 26, y + 19);
    ctx.stroke();

    // Server rack bays & blinking status LEDs
    ctx.fillStyle = '#111824';
    ctx.fillRect(x + 8, y + 23, TILE_SIZE - 16, 10);
    ctx.fillStyle = '#334155';
    ctx.fillRect(x + 10, y + 25, 14, 2);
    ctx.fillRect(x + 10, y + 29, 14, 2);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(x + 26, y + 25, 3, 2);
    ctx.fillStyle = palette.secondaryNeon;
    ctx.fillRect(x + 26, y + 29, 3, 2);
  } else if (variant === 2) {
    // 3. RUSTY INDUSTRIAL PIPE MANIFOLD & COOLANT PUMP
    ctx.fillStyle = '#232C3A';
    ctx.fillRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
    ctx.strokeStyle = '#3F4F63';
    ctx.lineWidth = 1.3;
    ctx.strokeRect(x + 4.5, y + 4.5, TILE_SIZE - 9, TILE_SIZE - 9);

    // Parallel corroded copper/rust pipes
    ctx.fillStyle = palette.pipeColor;
    ctx.fillRect(x + 8, y + 8, 24, 6);
    ctx.fillRect(x + 8, y + 24, 24, 6);
    ctx.fillStyle = palette.pipeRust;
    ctx.fillRect(x + 12, y + 9, 8, 4);
    ctx.fillRect(x + 20, y + 25, 9, 4);

    // Pipe collar flanges
    ctx.fillStyle = '#475569';
    ctx.fillRect(x + 11, y + 7, 3, 8);
    ctx.fillRect(x + 26, y + 7, 3, 8);
    ctx.fillRect(x + 11, y + 23, 3, 8);
    ctx.fillRect(x + 26, y + 23, 3, 8);

    // Center valve wheel
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x + 20, y + 19, 5.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(x + 20, y + 19, 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 4. ABANDONED INDUSTRIAL POWER CRATE / CAPACITOR BANK
    ctx.fillStyle = '#263141';
    ctx.fillRect(x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x + 4.5, y + 4.5, TILE_SIZE - 9, TILE_SIZE - 9);

    // Cooling heatsink fins
    ctx.fillStyle = '#121923';
    for (let fy = 8; fy <= 18; fy += 3.5) {
      ctx.fillRect(x + 8, y + fy, TILE_SIZE - 16, 2);
    }

    // Faded hazard warning strip
    ctx.fillStyle = '#B45309';
    ctx.fillRect(x + 8, y + 23, 12, 4);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(x + 11, y + 23, 3, 4);
    ctx.fillRect(x + 16, y + 23, 3, 4);

    // Dim cyan/purple capacitor tube
    ctx.fillStyle = '#0B131E';
    ctx.fillRect(x + 23, y + 22, 8, 9);
    ctx.fillStyle = palette.primaryNeon;
    ctx.globalAlpha = 0.65;
    ctx.fillRect(x + 25, y + 24, 4, 5);
    ctx.globalAlpha = 1;
  }
}

function drawFloorSectionMarkings(ctx: CanvasRenderingContext2D, levelId: number): void {
  ctx.save();
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const stencils =
    levelId === 1
      ? [
          { x: 64, y: 564, text: 'BAY-01 // ASSEMBLY', color: 'rgba(148, 163, 184, 0.24)' },
          { x: 64, y: 62, text: 'LAB-A // RELAY', color: 'rgba(56, 189, 248, 0.24)' },
          { x: 462, y: 564, text: 'CONCOURSE-01', color: 'rgba(148, 163, 184, 0.22)' },
          { x: 774, y: 294, text: 'SEC-LAB', color: 'rgba(168, 85, 247, 0.24)' },
          { x: 786, y: 564, text: 'GEN-01 // HIGH VOLTAGE', color: 'rgba(232, 154, 44, 0.26)' },
        ]
      : [
          { x: 56, y: 564, text: 'AIRLOCK-02', color: 'rgba(148, 163, 184, 0.24)' },
          { x: 56, y: 62, text: 'CRYO-WING', color: 'rgba(192, 132, 252, 0.26)' },
          { x: 382, y: 62, text: 'R&D MAINFRAME', color: 'rgba(56, 189, 248, 0.24)' },
          { x: 386, y: 564, text: 'FOUNDRY-02', color: 'rgba(232, 154, 44, 0.24)' },
          { x: 826, y: 564, text: 'REACTOR CORE // DANGER', color: 'rgba(248, 113, 113, 0.28)' },
        ];

  for (const s of stencils) {
    ctx.fillStyle = s.color;
    ctx.fillText(s.text, s.x, s.y);
  }
  ctx.restore();
}

function drawWallPipesAndCables(
  ctx: CanvasRenderingContext2D,
  tiles: TileType[][],
  palette: LevelPalette,
  levelId: number,
): void {
  ctx.save();
  // Horizontal rusty industrial pipe segments along continuous horizontal walls
  for (let r = 0; r < GRID_ROWS; r++) {
    let runStart = -1;
    for (let c = 0; c <= GRID_COLS; c++) {
      const isWall = c < GRID_COLS && tiles[r][c] === 'wall';
      if (isWall && runStart === -1) {
        runStart = c;
      } else if (!isWall && runStart !== -1) {
        const len = c - runStart;
        if (len >= 3) {
          const px = runStart * TILE_SIZE + 8;
          const py = r * TILE_SIZE + 14;
          const pw = len * TILE_SIZE - 16;

          // Pipe drop shadow
          ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
          ctx.fillRect(px, py + 4, pw, 4);

          // Pipe cylinder body
          ctx.fillStyle = palette.pipeColor;
          ctx.fillRect(px, py, pw, 4.5);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.fillRect(px, py, pw, 1.2);

          // Coupling collars & subtle rust joints
          for (let jx = px + 26; jx < px + pw - 16; jx += 48) {
            ctx.fillStyle = '#334155';
            ctx.fillRect(jx, py - 1.5, 4, 7.5);
            ctx.fillStyle = palette.pipeRust;
            ctx.fillRect(jx + 5, py + 1, 7, 3);
          }

          // Parallel thin neon-blue / purple data cable alongside pipe
          ctx.fillStyle =
            levelId === 2 ? 'rgba(168, 85, 247, 0.34)' : 'rgba(56, 189, 248, 0.3)';
          ctx.fillRect(px + 6, py + 7, pw - 12, 1.5);
        }
        runStart = -1;
      }
    }
  }
  ctx.restore();
}

function drawWallPanelsAndFixturesStatic(
  ctx: CanvasRenderingContext2D,
  tiles: TileType[][],
  meta: LevelEnvironmentMeta,
  levelId: number,
): void {
  ctx.save();

  // Wall-mounted electrical breaker panels & danger warning signs on south-facing walls
  for (let r = 0; r < GRID_ROWS - 1; r++) {
    for (let c = 1; c < GRID_COLS - 1; c++) {
      if (tiles[r][c] === 'wall' && !isSolidTile(tiles[r + 1][c])) {
        const h = tileHash(c, r, levelId * 11);
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;

        if (h > 0.78 && h < 0.86) {
          // Damaged electrical breaker box mounted on wall
          ctx.fillStyle = '#141C27';
          ctx.fillRect(x + 11, y + 18, 18, 16);
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 11.5, y + 18.5, 17, 15);
          // Interior circuit lines & tiny amber/cyan diodes
          ctx.fillStyle = '#090D14';
          ctx.fillRect(x + 14, y + 21, 12, 9);
          ctx.fillStyle = '#F59E0B';
          ctx.fillRect(x + 15, y + 22, 3, 2);
          ctx.fillStyle = levelId === 2 ? '#C084FC' : '#38BDF8';
          ctx.fillRect(x + 21, y + 22, 3, 2);
        } else if (h > 0.25 && h < 0.34) {
          // High-voltage yellow/black warning placard
          ctx.fillStyle = '#D97706';
          ctx.beginPath();
          ctx.moveTo(x + 20, y + 20);
          ctx.lineTo(x + 27, y + 32);
          ctx.lineTo(x + 13, y + 32);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(x + 19.3, y + 24, 1.5, 4);
          ctx.fillRect(x + 19.3, y + 29, 1.5, 1.5);
        }
      }
    }
  }

  // Metal light fixture brackets (glow tubes drawn dynamically so they can flicker!)
  for (const fx of meta.fixtures) {
    ctx.fillStyle = '#0D131D';
    ctx.fillRect(fx.x - fx.width / 2 - 2, fx.y - 2.5, fx.width + 4, 5);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(fx.x - fx.width / 2 - 2, fx.y - 2.5, fx.width + 4, 5);
  }

  ctx.restore();
}

function drawArchitecturalShadows(ctx: CanvasRenderingContext2D, tiles: TileType[][]): void {
  // Deep ambient shadow cast southward from walls onto floors for crisp 2.5D depth
  for (let r = 1; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const tile = tiles[r][c];
      if (!isSolidTile(tile)) {
        if (tiles[r - 1][c] === 'wall') {
          const grad = ctx.createLinearGradient(0, r * TILE_SIZE, 0, r * TILE_SIZE + 16);
          grad.addColorStop(0, 'rgba(3, 6, 12, 0.52)');
          grad.addColorStop(1, 'rgba(3, 6, 12, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, 16);
        }
        // Subtle east shadow from west walls
        if (c > 0 && tiles[r][c - 1] === 'wall') {
          const gradX = ctx.createLinearGradient(c * TILE_SIZE, 0, c * TILE_SIZE + 10, 0);
          gradX.addColorStop(0, 'rgba(3, 6, 12, 0.34)');
          gradX.addColorStop(1, 'rgba(3, 6, 12, 0)');
          ctx.fillStyle = gradX;
          ctx.fillRect(c * TILE_SIZE, r * TILE_SIZE, 10, TILE_SIZE);
        }
      }
    }
  }
}

// =========================================================================
// DYNAMIC CULLED ENVIRONMENT EFFECTS (VENTS, FLICKERING NEON, SPARKS, DUST)
// =========================================================================

function computeFixtureBrightness(fx: NeonFixture, elapsed: number, powerRatio: number): number {
  if (fx.flickerMode === 'steady') {
    return 0.78 + 0.14 * Math.sin(elapsed * 2.2 + fx.phase) + powerRatio * 0.15;
  }
  if (fx.flickerMode === 'subtle') {
    const hum = 0.72 + 0.16 * Math.sin(elapsed * 4.1 + fx.phase);
    const dip = Math.sin(elapsed * 19.3 + fx.phase * 3) > 0.92 ? 0.32 : 1;
    return Math.min(1, (hum * dip) + powerRatio * 0.18);
  }
  if (fx.flickerMode === 'emergency') {
    // Emergency amber strobes calm down as facility power is restored
    const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 3.8 + fx.phase), 2);
    return pulse * (1 - powerRatio * 0.45);
  }
  // 'broken': authentic abandoned facility fluorescent stutter (stabilizes partly when power rises)
  const wave =
    Math.sin(elapsed * 11.7 + fx.phase) *
    Math.sin(elapsed * 29.3 + fx.phase * 1.7) *
    Math.cos(elapsed * 5.1 + fx.phase * 0.6);
  if (powerRatio > 0.85) {
    return 0.8 + 0.15 * Math.sin(elapsed * 3 + fx.phase);
  }
  return wave > 0.18 ? 0.92 : wave > -0.15 ? 0.14 : 0.45;
}

/**
 * Draws animated recessed floor ventilation fans beneath floor grates (below entities).
 */
export function drawEnvironmentFloorAnimated(
  ctx: CanvasRenderingContext2D,
  meta: LevelEnvironmentMeta,
  bounds: VisibleWorldBounds,
  elapsed: number,
): void {
  ctx.save();
  for (const vent of meta.vents) {
    if (!isCircleVisible(bounds, vent.x, vent.y, vent.size)) continue;
    const half = vent.size / 2;

    // Deep shaft opening
    ctx.fillStyle = '#060A10';
    ctx.fillRect(vent.x - half, vent.y - half, vent.size, vent.size);

    // Subtle glowing under-floor coolant plasma (stronger in Level 2 Reactor Foundry)
    if (vent.underGlow) {
      const pulse = 0.65 + 0.35 * Math.sin(elapsed * 2.4 + vent.x * 0.05);
      ctx.fillStyle = vent.underGlow;
      ctx.globalAlpha = pulse;
      ctx.fillRect(vent.x - half + 2, vent.y - half + 2, vent.size - 4, vent.size - 4);
      ctx.globalAlpha = 1;
    }

    // Slowly spinning rusty ventilation fan blades
    ctx.save();
    ctx.translate(vent.x, vent.y);
    ctx.rotate(elapsed * vent.speed);
    ctx.fillStyle = '#1E293B';
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillRect(-2, -half + 3, 4, half - 4);
    }
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Protective dark steel grate bars over shaft
    ctx.fillStyle = '#1A2433';
    for (let gy = -half + 3; gy <= half - 4; gy += 5) {
      ctx.fillRect(vent.x - half + 1, vent.y + gy, vent.size - 2, 1.8);
    }
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(vent.x - half + 0.5, vent.y - half + 0.5, vent.size - 1, vent.size - 1);
  }
  ctx.restore();
}

/**
 * Draws flickering neon blue/cyan/purple wall lights, emergency beacons, ambient sparks,
 * rising steam/smoke wisps, and floating dust motes (culled strictly to visible viewport).
 */
export function drawEnvironmentAtmosphere(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  meta: LevelEnvironmentMeta,
  bounds: VisibleWorldBounds,
): void {
  const elapsed = world.elapsed;
  const restored = world.generators.filter((g) => g.activated).length;
  const powerRatio = restored / Math.max(1, world.generators.length);

  ctx.save();

  // 1. Animated & flickering neon wall lights + soft floor light wash
  for (const fx of meta.fixtures) {
    if (!isCircleVisible(bounds, fx.x, fx.y + 18, fx.radius)) continue;
    const brightness = computeFixtureBrightness(fx, elapsed, powerRatio);
    if (brightness <= 0.04) continue;

    // Soft additive light cone cast downward onto walkable floor
    const grad = ctx.createRadialGradient(fx.x, fx.y + 14, 4, fx.x, fx.y + 18, fx.radius);
    grad.addColorStop(0, `${fx.glowRgba}${(0.19 * brightness).toFixed(3)})`);
    grad.addColorStop(0.55, `${fx.glowRgba}${(0.07 * brightness).toFixed(3)})`);
    grad.addColorStop(1, `${fx.glowRgba}0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(fx.x, fx.y + 18, fx.radius, 0, Math.PI * 2);
    ctx.fill();

    // Glowing neon light bar tube itself
    ctx.globalAlpha = Math.min(1, 0.35 + brightness * 0.65);
    ctx.fillStyle = fx.color;
    ctx.shadowColor = fx.color;
    ctx.shadowBlur = 8 * brightness;
    ctx.fillRect(fx.x - fx.width / 2, fx.y - 1.5, fx.width, 3);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }

  // 2. Periodic environmental electrical sparks from damaged breaker boxes & broken robots
  for (const sp of meta.sparkEmitters) {
    if (!isCircleVisible(bounds, sp.x, sp.y, 28)) continue;
    const localT = (elapsed + sp.phase) % sp.period;
    if (localT < 0.34) {
      const p = localT / 0.34;
      const alpha = 1 - p;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sp.color;
      ctx.shadowColor = sp.color;
      ctx.shadowBlur = 6;
      for (let i = 0; i < 4; i++) {
        const ang = (i * 1.4 + sp.phase) % Math.PI;
        const dist = (6 + i * 3.5) * p;
        const sx = sp.x + Math.cos(ang) * dist * (i % 2 === 0 ? 1 : -1);
        const sy = sp.y + Math.sin(ang) * dist + p * p * 10;
        ctx.fillRect(sx - 1, sy - 1, 2.2, 2.2);
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
  }

  // 3. Soft drifting steam / smoke wisps from rusted pipes and foundry grates
  for (const sm of meta.smokeEmitters) {
    if (!isCircleVisible(bounds, sm.x, sm.y - 16, 36)) continue;
    for (let i = 0; i < 3; i++) {
      const cycle = ((elapsed * 0.42 * sm.rate + sm.phase + i * 0.33) % 1);
      const sx = sm.x + Math.sin(elapsed * 1.6 + i * 2.1 + sm.phase) * 7 * cycle;
      const sy = sm.y - cycle * 26;
      const r = 4 + cycle * 9;
      const alpha = Math.sin(cycle * Math.PI) * 0.55;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sm.color;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 4. Subtle floating environmental dust motes catching neon blue/cyan/purple light
  for (const mote of meta.dustMotes) {
    const mx = ((mote.x + elapsed * mote.vx) % (CANVAS_WIDTH - 80) + (CANVAS_WIDTH - 80)) % (CANVAS_WIDTH - 80) + 40;
    const my = ((mote.y + elapsed * mote.vy) % (CANVAS_HEIGHT - 80) + (CANVAS_HEIGHT - 80)) % (CANVAS_HEIGHT - 80) + 40;
    if (!isRectVisible(bounds, mx - 4, my - 4, 8, 8)) continue;

    const shimmer = 0.55 + 0.45 * Math.sin(elapsed * 2.1 + mote.phase);
    ctx.globalAlpha = mote.alpha * shimmer;
    ctx.fillStyle = mote.color;
    ctx.beginPath();
    ctx.arc(mx, my, mote.size, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
