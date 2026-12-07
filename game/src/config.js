// Harbour Cup — pitch, teams, timings and tuning.
// One place for every number the rest of the game reads, so balancing
// the match never means hunting through the simulation code.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// The pitch rectangle on the 1280x720 canvas. Stands ring it on all sides.
export const PITCH = {
  x: 96,
  y: 128,
  w: 1088,
  h: 512,
  goalHalf: 82, // half the height of the goal mouth, centred on mid-y
  goalDepth: 30,
  lineWidth: 3,
};

export const PITCH_CX = PITCH.x + PITCH.w / 2;
export const PITCH_CY = PITCH.y + PITCH.h / 2;

// Match timings (seconds).
export const MATCH_SECONDS = 180; // 3:00 regulation
export const GOAL_PAUSE = 2.6; // celebration freeze after a goal
export const RESTART_PAUSE = 1.1; // throw-in / corner / goal-kick setup
export const KICKOFF_PAUSE = 0.9;
export const OVERTIME_LABEL = 'GOLDEN GOAL';

// How many players a side fields (goalkeeper + outfield).
export const SQUAD = 5;

export const TEAMS = [
  {
    id: 'home',
    name: 'Harbour Lights',
    short: 'HAR',
    full: 'Harbour Lights FC',
    shirt: '#0fb5a3',
    shirtDark: '#0a8a7c',
    trim: '#f4feff',
    shorts: '#ffffff',
    socks: '#0fb5a3',
    attackDir: 1, // attacks the right-hand goal
    skin: ['#f2c89b', '#c98d5f', '#8a5a34', '#f2c89b', '#e8b07d'],
    numbers: [1, 4, 2, 8, 9],
    names: ['Marsh', 'Quay', 'Dolan', 'Ferry', 'Beacon'],
  },
  {
    id: 'away',
    name: 'North Pier',
    short: 'NPI',
    full: 'North Pier United',
    shirt: '#f5a623',
    shirtDark: '#c47f0e',
    trim: '#1c1c22',
    shorts: '#1c1c22',
    socks: '#f5a623',
    attackDir: -1, // attacks the left-hand goal
    skin: ['#e8b07d', '#f2c89b', '#8a5a34', '#c98d5f', '#f2c89b'],
    numbers: [1, 3, 5, 7, 10],
    names: ['Slater', 'Holt', 'Rook', 'Vane', 'Cutter'],
  },
];

// Formation anchors, as fractions of pitch length from the team's own goal
// line (x) and of pitch height (y). Index 0 is the goalkeeper.
export const FORMATION = [
  { x: 0.045, y: 0.5 },
  { x: 0.26, y: 0.24 },
  { x: 0.26, y: 0.76 },
  { x: 0.48, y: 0.5 },
  { x: 0.7, y: 0.5 },
];

// Movement and stamina tuning (pixels per second, stamina points).
export const TUNE = {
  walkSpeed: 168,
  sprintSpeed: 238,
  tiredSpeed: 132,
  accel: 1500,
  staminaMax: 100,
  sprintDrain: 26, // per second while sprinting
  staminaRegen: 13, // per second while not sprinting
  tiredBelow: 25, // below this the player is tired
  controlRadius: 15, // picking up the ball
  dribblePush: 26, // ball sits this far ahead of the carrier
  tackleRange: 20,
  tackleCooldown: 0.9,
  passSpeed: 560,
  passLead: 0.55, // seconds of target motion led by a pass
  shotBase: 620,
  shotChargeMax: 520, // extra speed at full charge
  shotRise: 260, // vertical (z) speed at full charge
  ballFriction: 1.35, // exponential damping per second
  ballStop: 12, // below this speed the ball is at rest
  ballRadius: 8,
  playerRadius: 14,
  postRadius: 5,
  aiReaction: 0.22, // seconds before AI reacts to a loose ball
  gkDiveSpeed: 430,
  gkSaveRange: 34,
  shootoutRounds: 5,
};

export const DIFFICULTY = {
  amateur: { label: 'AMATEUR', aiSpeed: 0.82, aiPress: 0.55, gkSkill: 0.55, oppShot: 0.55 },
  pro: { label: 'PRO', aiSpeed: 0.95, aiPress: 0.8, gkSkill: 0.75, oppShot: 0.8 },
  world: { label: 'WORLD CLASS', aiSpeed: 1.08, aiPress: 1.0, gkSkill: 0.92, oppShot: 1.0 },
};

export const COMMENTARY = {
  kickoff: [
    'Harbour Lights get us under way at the Harbour Cup.',
    'North Pier kick off — the harbour air is buzzing.',
    'And we are off! Five-a-side, three minutes, winner takes the Cup.',
  ],
  goalHome: [
    'GOAL! Harbour Lights break the deadlock!',
    'GOAL! Beacon smashes it home — the home crowd erupts!',
    'GOAL! A thunderbolt from Harbour Lights!',
  ],
  goalAway: [
    'GOAL! North Pier strike back!',
    'GOAL! Cutter finds the corner — the away end goes wild!',
    'GOAL! North Pier punish the defence!',
  ],
  save: [
    'What a save! Marsh gets a strong hand to it.',
    'Slater dives full stretch — kept out!',
    'The keeper reads it beautifully and parries clear.',
  ],
  pass: [
    'Harbour Lights knock it around nicely.',
    'North Pier work it down the left.',
    'A crisp pass splits the press.',
  ],
  nearMiss: [
    'Inches wide! The crowd gasps.',
    'Off the woodwork! So close.',
    'Just over the bar — hearts in mouths.',
  ],
  tackle: [
    'A crunching tackle wins it back.',
    'Dolan steps in and steals it.',
    'Rook nicks the ball away.',
  ],
  overtime: [
    'Full time — we go to GOLDEN GOAL. Next goal wins the Cup!',
  ],
  shootout: [
    'Nothing between them — it is a penalty shootout!',
  ],
};
