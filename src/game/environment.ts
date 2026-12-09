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
