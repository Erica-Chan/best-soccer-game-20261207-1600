// Players: who they are, where they stand, how they move, and stamina.
// A player is a plain object; movement is acceleration toward a desired
// velocity so turns feel weighty, and sprinting drains the stamina that
// charged shots and sprints both draw on.

import { FORMATION, PITCH, PITCH_CX, PITCH_CY, TEAMS, TUNE } from './config.js';

export const ROLES = ['GK', 'DF', 'DF', 'MF', 'FW'];

// Build both squads: team 0 (home, attacks right) and team 1 (away).
export function createSquads() {
  const squads = [];
  for (let t = 0; t < 2; t++) {
    const team = TEAMS[t];
    const players = [];
    for (let i = 0; i < 5; i++) {
      players.push({
        team: t,
        idx: i,
        role: ROLES[i],
        number: team.numbers[i],
        name: team.names[i],
        x: PITCH_CX,
        y: PITCH_CY,
        vx: 0,
        vy: 0,
        face: team.attackDir, // -1 facing left, 1 facing right
        stamina: TUNE.staminaMax,
        sprinting: false,
        tackleCd: 0,
        react: 0, // AI reaction delay timer
        dive: 0, // goalkeeper dive timer (0 = not diving)
        diveVx: 0,
        diveVy: 0,
        home: { x: PITCH_CX, y: PITCH_CY }, // formation anchor
        target: null, // AI movement target {x, y} or null
      });
    }
    squads.push(players);
  }
  return squads;
}

// Formation anchor for a player, in pitch coordinates. `attackingRight`
// mirrors the shape for the team defending the left goal.
function anchorFor(team, idx) {
  const f = FORMATION[idx];
  const x = team.attackDir === 1
    ? PITCH.x + f.x * PITCH.w
    : PITCH.x + (1 - f.x) * PITCH.w;
  const y = PITCH.y + f.y * PITCH.h;
  return { x, y };
}

// Place every player on their formation spot, facing the way they attack.
export function resetFormation(squads, kickoffTeam) {
  for (let t = 0; t < 2; t++) {
    for (const p of squads[t]) {
      const a = anchorFor(TEAMS[t], p.idx);
      // The kicking-off side pulls its forward onto the centre spot.
      const spot = kickoffTeam === t && p.role === 'FW'
        ? { x: PITCH_CX - TEAMS[t].attackDir * 26, y: PITCH_CY }
        : a;
      p.x = spot.x;
      p.y = spot.y;
      p.home = { x: a.x, y: a.y };
      p.vx = 0;
      p.vy = 0;
      p.face = TEAMS[t].attackDir;
      p.tackleCd = 0;
      p.dive = 0;
      p.target = null;
    }
  }
}

// Move a player toward a point at up to `speed`, with acceleration.
export function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) {
    p.vx *= Math.exp(-8 * dt);
    p.vy *= Math.exp(-8 * dt);
    return;
  }
  const wantX = (dx / d) * speed;
  const wantY = (dy / d) * speed;
  const k = Math.min(1, (TUNE.accel * dt) / Math.max(1, Math.hypot(wantX - p.vx, wantY - p.vy)));
  p.vx += (wantX - p.vx) * k;
  p.vy += (wantY - p.vy) * k;
  if (Math.abs(p.vx) > 12) p.face = p.vx > 0 ? 1 : -1;
}

// Move a player along a raw direction vector (keyboard control).
export function moveDirection(p, dx, dy, speed, dt) {
  const wantX = dx * speed;
  const wantY = dy * speed;
  const k = Math.min(1, (TUNE.accel * dt) / Math.max(1, Math.hypot(wantX - p.vx, wantY - p.vy)));
  p.vx += (wantX - p.vx) * k;
  p.vy += (wantY - p.vy) * k;
  if (Math.abs(p.vx) > 12) p.face = p.vx > 0 ? 1 : -1;
}

// Integrate position and keep players inside the pitch (goalkeepers may
// step a little behind their line inside the goal mouth).
export function integratePlayer(p, dt) {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  const margin = p.role === 'GK' ? PITCH.goalDepth : 0;
  p.x = Math.max(PITCH.x - margin, Math.min(PITCH.x + PITCH.w + margin, p.x));
  p.y = Math.max(PITCH.y, Math.min(PITCH.y + PITCH.h, p.y));
  if (p.tackleCd > 0) p.tackleCd -= dt;
  if (p.dive > 0) p.dive -= dt;
}

// Stamina: sprinting drains, everything else regains. A tired player runs
// slower and shoots weaker — the numbers live in config.js.
export function updateStamina(p, sprinting, dt) {
  p.sprinting = sprinting && p.stamina > 1;
  if (p.sprinting) {
    p.stamina = Math.max(0, p.stamina - TUNE.sprintDrain * dt);
  } else {
    p.stamina = Math.min(TUNE.staminaMax, p.stamina + TUNE.staminaRegen * dt);
  }
}

export function playerSpeed(p, sprinting) {
  if (p.stamina < TUNE.tiredBelow) return TUNE.tiredSpeed;
  return sprinting ? TUNE.sprintSpeed : TUNE.walkSpeed;
}

export function isTired(p) {
  return p.stamina < TUNE.tiredBelow;
}

// The outfield player of `team` closest to the ball — the one the human
// controls when the ball is loose or theirs.
export function nearestOutfield(squads, team, ball) {
  let best = null;
  let bestD = Infinity;
  for (const p of squads[team]) {
    if (p.role === 'GK') continue;
    const d = Math.hypot(p.x - ball.x, p.y - ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

export function distanceToBall(p, ball) {
  return Math.hypot(p.x - ball.x, p.y - ball.y);
}
