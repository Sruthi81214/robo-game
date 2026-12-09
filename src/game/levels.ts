import { LevelDefinition, TileType } from './types';

export function parseMapRows(rows: string[]): TileType[][] {
  return rows.map((row) =>
    row.split('').map((ch): TileType => {
      switch (ch) {
        case '#':
          return 'wall';
        case 'W':
          return 'glass';
        case 'P':
          return 'platform';
        case 'L':
          return 'lab';
        case 'D':
          return 'crate';
        default:
          return 'floor';
      }
    }),
  );
}

// Each map row MUST be exactly 28 characters wide, and 16 rows tall (28x16 = 1120x640 at 40px/tile).
// Legend:
// '#' = Solid damaged wall
// 'W' = Cracked observation glass (solid, translucent)
// '.' = Ruined metal floor
// 'P' = Elevated steel platform / catwalk
// 'L' = Dark laboratory floor
// 'D' = Broken machine / crate obstacle (solid)

export const LEVELS: LevelDefinition[] = [
  // =========================================================================
  // LEVEL 1 — SECTOR 01: AWAKENING WING (Tutorial Challenge)
  // =========================================================================
  {
    id: 1,
    name: 'Awakening Wing',
    sector: 'Sector 01',
    difficulty: 'Tutorial',
    description:
      'Learn movement, energy cell collection, switch puzzles, hazard timing, and restore the primary sector generator.',
    timeLimit: 180,
    mapRows: [
      //0123456789012345678901234567
      '############################', // 0
      '#LLLLLLLLL#.......#LLLLLLLL#', // 1
      '#L......LL........#L......L#', // 2  <- Door A at (10,2..3)
      '#L......LL........PL......L#', // 3  <- Open Lab entry at (18,3..4)
      '#LLLLLLLLL#..DD...PL..DD..L#', // 4
      '###...#####.......#L..DD..L#', // 5  <- Electric floor choke at (3..5, 5)
      '#.........#.......#L......L#', // 6
      '#..PP.....#.......#LLLLLLLL#', // 7
      '####PP#####.......###PP#####', // 8  <- Laser B across (21..22, 8)
      '#.........#.......W........#', // 9
      '#..D......#.......W..PPPP..#', // 10
      '#.........#...D...W..P..P..#', // 11
      '#....PPP..#.......W..P..P..#', // 12
      '#.........#.......W..PPPP..#', // 13
      '#.........#.......W........#', // 14
      '############################', // 15
    ],
    playerSpawn: { x: 2.5, y: 12.5 },
    cells: [
      { id: 'l1_c1', col: 6.5, row: 12.5, batteryType: 'small' },  // Maintenance Bay (+10 Energy)
      { id: 'l1_c2', col: 4.5, row: 6.5, batteryType: 'medium' },  // Lower Relay Approach (+25 Energy)
      { id: 'l1_c3', col: 2.5, row: 2.5, batteryType: 'medium' },  // Relay Hall NW (+25 Energy)
      { id: 'l1_c4', col: 14.5, row: 2.0, batteryType: 'large' },  // Central Concourse North (+50 Energy)
      { id: 'l1_c5', col: 15.5, row: 11.5, batteryType: 'small' }, // Central Concourse South (+10 Energy)
      { id: 'l1_c6', col: 25.5, row: 2.0, batteryType: 'medium' }, // Security Lab NE (+25 Energy)
    ],
    repairKits: [
      { id: 'l1_rk1', col: 16.5, row: 9.5, healAmount: 25 }, // Central Concourse mid-bay
    ],
    switches: [
      {
        id: 'l1_swA',
        code: 'A',
        label: 'Relay Switch A',
        col: 7.5,
        row: 2.5,
        toggleable: false,
        targetIds: ['l1_doorA'],
        color: '#E89A2C',
      },
      {
        id: 'l1_swB',
        code: 'B',
        label: 'Laser Cutoff B',
        col: 25.5,
        row: 6.5,
        toggleable: false,
        targetIds: ['l1_laserB'],
        color: '#38BDF8',
      },
    ],
    doors: [
      {
        id: 'l1_doorA',
        code: 'A',
        col: 10,
        row: 2,
        cols: 1,
        rows: 2,
        color: '#E89A2C',
      },
    ],
    generators: [
      {
        id: 'l1_gen1',
        label: 'Primary Generator 01',
        col: 23.0,
        row: 12.0,
        requiredEnergy: 100,
        unlockDoorIds: [],
        lightRadius: 380,
      },
    ],
    terminals: [
      {
        id: 'l1_term1',
        kind: 'info',
        label: 'Facility Terminal',
        message: 'Directive: Toggle Switch A north of the electric grate, bypass Lab Drone, disable Laser B, and deliver 100 Energy to Generator 01.',
        col: 8.5,
        row: 10.5,
        scoreBonus: 100,
      },
      {
        id: 'l1_repair1',
        kind: 'repair',
        label: 'Auto-Repair Bench',
        message: 'Hull integrity restored (+35 HP).',
        col: 11.8,
        row: 13.8,
        healAmount: 35,
        scoreBonus: 50,
      },
      {
        id: 'l1_salvage1',
        kind: 'salvage',
        label: 'Damaged Servo Unit',
        message: 'Recovered intact capacitor bank (+150 Score).',
        col: 16.5,
        row: 13.5,
        scoreBonus: 150,
      },
    ],
    electricFloors: [
      {
        id: 'l1_ef1',
        col: 3,
        row: 5,
        cols: 3,
        rows: 1,
        cycleDuration: 4.4,
        activeDuration: 1.4,
        warningDuration: 0.8,
        phaseOffset: 0.4,
      },
    ],
    lasers: [
      {
        id: 'l1_laserB',
        col1: 21,
        row1: 8.5,
        col2: 23,
        row2: 8.5,
        orientation: 'horizontal',
        timed: false,
        cycleDuration: 4,
        activeDuration: 4,
        warningDuration: 0,
        phaseOffset: 0,
        code: 'B',
        color: '#EF4444',
      },
    ],
    debrisZones: [
      {
        id: 'l1_deb1',
        col: 15.5,
        row: 6.5,
        radius: 34,
        cycleDuration: 5.0,
        warningDuration: 1.4,
        phaseOffset: 1.0,
      },
    ],
    malfunctioningMachines: [
      {
        id: 'l1_mal1',
        col: 11.6,
        row: 9.2,
        radius: 54,
        cycleDuration: 4.2,
        warningDuration: 1.0,
        burstDuration: 0.9,
        phaseOffset: 0.5,
      },
    ],
    enemies: [
      {
        id: 'l1_bot1',
        waypoints: [
          { col: 20.5, row: 2.2 },
          { col: 25.2, row: 2.2 },
          { col: 25.2, row: 6.6 },
          { col: 20.5, row: 6.6 },
        ],
        patrolSpeed: 74,
        chaseSpeed: 122,
        visionRange: 175,
        visionAngleDeg: 34,
      },
    ],
    conduits: [
      {
        id: 'l1_condA',
        sourceType: 'switch',
        sourceId: 'l1_swA',
        color: '#E89A2C',
        points: [
          { col: 7.5, row: 2.5 },
          { col: 10.5, row: 2.5 },
        ],
      },
      {
        id: 'l1_condB',
        sourceType: 'switch',
        sourceId: 'l1_swB',
        color: '#38BDF8',
        points: [
          { col: 25.5, row: 6.5 },
          { col: 25.5, row: 8.5 },
          { col: 22.0, row: 8.5 },
        ],
      },
      {
        id: 'l1_condG1',
        sourceType: 'generator',
        sourceId: 'l1_gen1',
        color: '#22C55E',
        points: [
          { col: 23.0, row: 12.0 },
          { col: 18.5, row: 12.0 },
          { col: 14.5, row: 12.0 },
          { col: 14.5, row: 5.5 },
          { col: 5.5, row: 5.5 },
          { col: 5.5, row: 12.5 },
        ],
      },
    ],
  },
];
