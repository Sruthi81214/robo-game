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

  // =========================================================================
  // LEVEL 2 — SECTOR 02: REACTOR FOUNDRY (Advanced Challenge)
  // =========================================================================
  {
    id: 2,
    name: 'Reactor Foundry',
    sector: 'Sector 02',
    difficulty: 'Advanced',
    description:
      'Navigate competing hazard cycles and three patrol drones. Restore Sub-Generator 1 to unseal the East Reactor, then power Core Generator 2.',
    timeLimit: 210,
    mapRows: [
      //0123456789012345678901234567
      '############################', // 0
      '#LLLLLLL#LLLLLLLLLL#LLLLLLL#', // 1
      '#L.....L............L.....L#', // 2  <- Door A at (8,2..3), Door B at (19,2..3)
      '#L..D..L............L.....L#', // 3
      '#L.....L#....DD....#L.....L#', // 4
      '#L.....L#..........#L.....L#', // 5
      '#.......#..PP..PP..#L.....L#', // 6  <- Timed Laser 1 across (1..7, 6)
      '#.......#..........#LLLLLLL#', // 7
      '###PP########PP#####WWWWW###', // 8  <- Laser B across (13..14, 8), Observation glass (20..24, 8)
      '#.......#..........#.......#', // 9
      '#.......#..........#.......#', // 10
      '#.......#....D.........P...#', // 11 <- Reactor Door R at (19,11..12)
      '#..PP...P..............P...#', // 12 <- Phase Electric Floors at (9,12..13) & (10,12..13)
      '#.......P..........#...P...#', // 13 <- Laser C vertical at col 23.5, rows 9..14
      '#.......#..........#.......#', // 14
      '############################', // 15
    ],
    playerSpawn: { x: 2.5, y: 12.5 },
    cells: [
      { id: 'l2_c1', col: 2.5, row: 10.0, batteryType: 'small' },  // Entry Airlock (+10 Energy)
      { id: 'l2_c2', col: 6.2, row: 2.0, batteryType: 'medium' },  // West Cryo-Corridor (+25 Energy)
      { id: 'l2_c3', col: 17.2, row: 2.0, batteryType: 'large' },  // North Research Lab (+50 Energy)
      { id: 'l2_c4', col: 11.5, row: 9.8, batteryType: 'small' },  // South Foundry NW (+10 Energy)
      { id: 'l2_c5', col: 17.2, row: 13.8, batteryType: 'medium' }, // South Foundry Hall (+25 Energy)
      { id: 'l2_c6', col: 25.5, row: 2.0, batteryType: 'large' },  // North-East Relay Bay (+50 Energy)
      { id: 'l2_c7', col: 21.0, row: 9.8, batteryType: 'medium' }, // East Reactor Anteroom (+25 Energy)
      { id: 'l2_c8', col: 25.5, row: 9.5, batteryType: 'medium' }, // Reactor Core North (+25 Energy)
    ],
    repairKits: [
      { id: 'l2_rk1', col: 11.2, row: 2.2, healAmount: 25 },  // North Research Lab
      { id: 'l2_rk2', col: 21.0, row: 13.8, healAmount: 30 }, // East Reactor Anteroom
    ],
    switches: [
      {
        id: 'l2_swA',
        code: 'A',
        label: 'Lab Bulkhead A',
        col: 2.2,
        row: 1.8,
        toggleable: false,
        targetIds: ['l2_doorA'],
        color: '#E89A2C',
      },
      {
        id: 'l2_swB',
        code: 'B',
        label: 'Relay Override B',
        col: 17.2,
        row: 6.8,
        toggleable: false,
        targetIds: ['l2_laserB', 'l2_doorB'],
        color: '#38BDF8',
      },
      {
        id: 'l2_swC',
        code: 'C',
        label: 'Reactor Shield C',
        col: 25.5,
        row: 6.2,
        toggleable: false,
        targetIds: ['l2_laserC'],
        color: '#A78BFA',
      },
    ],
    doors: [
      {
        id: 'l2_doorA',
        code: 'A',
        col: 8,
        row: 2,
        cols: 1,
        rows: 2,
        color: '#E89A2C',
      },
      {
        id: 'l2_doorB',
        code: 'B',
        col: 19,
        row: 2,
        cols: 1,
        rows: 2,
        color: '#38BDF8',
      },
      {
        id: 'l2_doorR',
        code: 'R',
        col: 19,
        row: 11,
        cols: 1,
        rows: 2,
        color: '#22C55E',
        requiresGeneratorId: 'l2_gen1',
      },
    ],
    generators: [
      {
        id: 'l2_gen1',
        label: 'Sub-Generator 01',
        col: 11.2,
        row: 6.2,
        requiredEnergy: 75,
        unlockDoorIds: ['l2_doorR'],
        lightRadius: 340,
      },
      {
        id: 'l2_gen2',
        label: 'Core Generator 02',
        col: 25.5,
        row: 12.0,
        requiredEnergy: 100,
        unlockDoorIds: [],
        lightRadius: 420,
      },
    ],
    terminals: [
      {
        id: 'l2_term1',
        kind: 'info',
        label: 'Foundry Control',
        message: 'Sequence Required: Power Sub-Generator 01 (75 Energy) to unseal Reactor Door R, disable Shield C in NE Relay, then restore Core Generator 02 (100 Energy).',
        col: 6.2,
        row: 13.8,
        scoreBonus: 100,
      },
      {
        id: 'l2_repair1',
        kind: 'repair',
        label: 'Med-Bay Repair Rig',
        message: 'Chassis repaired (+40 HP).',
        col: 11.5,
        row: 13.8,
        healAmount: 40,
        scoreBonus: 50,
      },
      {
        id: 'l2_salvage1',
        kind: 'salvage',
        label: 'Damaged Core Monitor',
        message: 'Extracted diagnostic telemetry (+200 Score).',
        col: 14.5,
        row: 13.8,
        scoreBonus: 200,
      },
    ],
    electricFloors: [
      // Phase-shifted alternating corridor from Airlock -> Foundry
      {
        id: 'l2_ef1',
        col: 9,
        row: 12,
        cols: 1,
        rows: 2,
        cycleDuration: 3.6,
        activeDuration: 1.3,
        warningDuration: 0.6,
        phaseOffset: 0.0,
      },
      {
        id: 'l2_ef2',
        col: 10,
        row: 12,
        cols: 1,
        rows: 2,
        cycleDuration: 3.6,
        activeDuration: 1.3,
        warningDuration: 0.6,
        phaseOffset: 1.8,
      },
      // Phase-shifted alternating pads in NE Relay Bay
      {
        id: 'l2_ef3',
        col: 22,
        row: 2,
        cols: 1,
        rows: 3,
        cycleDuration: 3.4,
        activeDuration: 1.2,
        warningDuration: 0.6,
        phaseOffset: 0.3,
      },
      {
        id: 'l2_ef4',
        col: 23,
        row: 2,
        cols: 1,
        rows: 3,
        cycleDuration: 3.4,
        activeDuration: 1.2,
        warningDuration: 0.6,
        phaseOffset: 2.0,
      },
    ],
    lasers: [
      // Timed autonomous laser in West Cryo-Corridor
      {
        id: 'l2_laser1',
        col1: 1,
        row1: 6.5,
        col2: 8,
        row2: 6.5,
        orientation: 'horizontal',
        timed: true,
        cycleDuration: 4.0,
        activeDuration: 1.5,
        warningDuration: 0.7,
        phaseOffset: 0.2,
        color: '#EF4444',
      },
      // Switch B controlled shortcut laser between North Lab & South Foundry
      {
        id: 'l2_laserB',
        col1: 13,
        row1: 8.5,
        col2: 15,
        row2: 8.5,
        orientation: 'horizontal',
        timed: false,
        cycleDuration: 4,
        activeDuration: 4,
        warningDuration: 0,
        phaseOffset: 0,
        code: 'B',
        color: '#38BDF8',
      },
      // Switch C controlled Reactor Shield laser guarding Core Generator 2
      {
        id: 'l2_laserC',
        col1: 23.5,
        row1: 9,
        col2: 23.5,
        row2: 15,
        orientation: 'vertical',
        timed: false,
        cycleDuration: 4,
        activeDuration: 4,
        warningDuration: 0,
        phaseOffset: 0,
        code: 'C',
        color: '#A78BFA',
      },
    ],
    debrisZones: [
      {
        id: 'l2_deb1',
        col: 13.5,
        row: 10.2,
        radius: 34,
        cycleDuration: 4.4,
        warningDuration: 1.3,
        phaseOffset: 0.6,
      },
      {
        id: 'l2_deb2',
        col: 16.5,
        row: 11.2,
        radius: 34,
        cycleDuration: 4.4,
        warningDuration: 1.3,
        phaseOffset: 2.8,
      },
    ],
    malfunctioningMachines: [
      {
        id: 'l2_mal1',
        col: 2.0,
        row: 4.5,
        radius: 48,
        cycleDuration: 3.8,
        warningDuration: 0.9,
        burstDuration: 0.85,
        phaseOffset: 1.1,
      },
      {
        id: 'l2_mal2',
        col: 21.0,
        row: 6.2,
        radius: 48,
        cycleDuration: 3.6,
        warningDuration: 0.9,
        burstDuration: 0.85,
        phaseOffset: 2.2,
      },
    ],
    enemies: [
      // Sentry 1: North Research Lab
      {
        id: 'l2_bot1',
        waypoints: [
          { col: 10.5, row: 2.2 },
          { col: 17.5, row: 2.2 },
          { col: 17.5, row: 5.5 },
          { col: 10.5, row: 5.5 },
        ],
        patrolSpeed: 84,
        chaseSpeed: 136,
        visionRange: 180,
        visionAngleDeg: 35,
      },
      // Sentry 2: South Foundry Hall
      {
        id: 'l2_bot2',
        waypoints: [
          { col: 11.5, row: 9.8 },
          { col: 17.5, row: 9.8 },
          { col: 17.5, row: 12.6 },
          { col: 11.5, row: 12.6 },
        ],
        patrolSpeed: 86,
        chaseSpeed: 138,
        visionRange: 175,
        visionAngleDeg: 34,
      },
      // Sentry 3: East Reactor Anteroom
      {
        id: 'l2_bot3',
        waypoints: [
          { col: 21.0, row: 10.0 },
          { col: 22.3, row: 10.0 },
          { col: 22.3, row: 13.8 },
          { col: 21.0, row: 13.8 },
        ],
        patrolSpeed: 76,
        chaseSpeed: 132,
        visionRange: 155,
        visionAngleDeg: 36,
      },
    ],
    conduits: [
      {
        id: 'l2_condA',
        sourceType: 'switch',
        sourceId: 'l2_swA',
        color: '#E89A2C',
        points: [
          { col: 2.2, row: 1.8 },
          { col: 8.5, row: 1.8 },
          { col: 8.5, row: 2.5 },
        ],
      },
      {
        id: 'l2_condB1',
        sourceType: 'switch',
        sourceId: 'l2_swB',
        color: '#38BDF8',
        points: [
          { col: 17.2, row: 6.8 },
          { col: 17.2, row: 8.5 },
          { col: 14.0, row: 8.5 },
        ],
      },
      {
        id: 'l2_condB2',
        sourceType: 'switch',
        sourceId: 'l2_swB',
        color: '#38BDF8',
        points: [
          { col: 17.2, row: 6.8 },
          { col: 18.2, row: 6.8 },
          { col: 18.2, row: 3.0 },
          { col: 19.5, row: 3.0 },
        ],
      },
      {
        id: 'l2_condC',
        sourceType: 'switch',
        sourceId: 'l2_swC',
        color: '#A78BFA',
        points: [
          { col: 25.5, row: 6.2 },
          { col: 23.5, row: 6.2 },
          { col: 23.5, row: 9.2 },
        ],
      },
      {
        id: 'l2_condG1',
        sourceType: 'generator',
        sourceId: 'l2_gen1',
        color: '#22C55E',
        points: [
          { col: 11.2, row: 6.2 },
          { col: 11.2, row: 11.8 },
          { col: 19.5, row: 11.8 },
        ],
      },
      {
        id: 'l2_condG2',
        sourceType: 'generator',
        sourceId: 'l2_gen2',
        color: '#22C55E',
        points: [
          { col: 25.5, row: 12.0 },
          { col: 20.5, row: 12.0 },
          { col: 14.5, row: 12.0 },
          { col: 4.5, row: 12.0 },
        ],
      },
    ],
  },
];
