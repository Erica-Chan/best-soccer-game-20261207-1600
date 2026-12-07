// Team AI: teammates hold shape and make runs, opponents press the ball
// carrier and track back, and goalkeepers position on their line and dive
// at shots. The human's controlled player is never steered here — the
// match layer skips them when it calls updateAI.

import { DIFFICULTY, PITCH, PITCH_CX, PITCH_CY, TEAMS, TUNE } from './config.js';
import { distanceToBall, integratePlayer, moveToward, updateStamina } from './players.js';
import { goalMouth } from './physics.js';

function goalXFor(team) {
  return TEAMS[team].attackDir === 1 ? PITCH.x + PITCH.w : PITCH.x;
}

function ownGoalXFor(team) {
  return TEAMS[team].attackDir === 1 ? PITCH.x : PITCH.x + PITCH.w;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Where a supporting player should be: their formation anchor, pushed
// toward the attack by how far up the pitch the ball is, plus a run into
// space when their side has the ball.
function supportSpot(p, state) {
  const ball = state.ball;
  const dir = TEAMS[p.team].attackDir;
  const progress = clamp(((ball.x - PITCH.x) / PITCH.w - 0.5) * dir, -0.5, 0.5);
  let x = p.home.x + dir * progress * PITCH.w * 0.45;
  let y = p.home.y + (ball.y - PITCH_CY) * 0.22;
  if (state.carrier && state.carrier.team === p.team && p.role === 'FW') {
    // The forward makes a run beyond the last defender.
    x += dir * 130;
    y = clamp(y + (p.idx % 2 === 0 ? -70 : 70), PITCH.y + 40, PITCH.y + PITCH.h - 40);
  }
  return {
    x: clamp(x, PITCH.x + 24, PITCH.x + PITCH.w - 24),
    y: clamp(y, PITCH.y + 24, PITCH.y + PITCH.h - 24),
  };
}

// Where a defender should be when the other side has the ball: goal-side
// of their anchor, between the ball and their own goal.
function markingSpot(p, state) {
  const ball = state.ball;
  const ownX = ownGoalXFor(p.team);
  const x = clamp(p.home.x * 0.6 + ball.x * 0.25 + ownX * 0.15, PITCH.x + 24, PITCH.x + PITCH.w - 24);
  const y = clamp(p.home.y * 0.55 + ball.y * 0.45, PITCH.y + 24, PITCH.y + PITCH.h - 24);
  return { x, y };
}

// Pick the best teammate to pass to: forward progress, openness and
// distance all count, so passes go up the pitch into space.
export function choosePassTarget(state, passer) {
  const dir = TEAMS[passer.team].attackDir;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.squads[passer.team]) {
    if (mate === passer || mate.role === 'GK') continue;
    const dx = mate.x - passer.x;
    const dy = mate.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 30) continue;
    let nearestOpp = Infinity;
    for (const opp of state.squads[1 - passer.team]) {
      nearestOpp = Math.min(nearestOpp, Math.hypot(opp.x - mate.x, opp.y - mate.y));
    }
    const forward = dir * dx;
    const score = forward * 1.4 + Math.min(nearestOpp, 220) * 1.1 - dist * 0.55;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

// Shoot at the opponent's goal from where `shooter` stands. Returns true
// when a shot was taken. Aim favours the far corner, with an error that
// shrinks as the difficulty rises.
export function aiShootAtGoal(state, shooter) {
  const ball = state.ball;
  const gx = goalXFor(shooter.team);
  const dir = TEAMS[shooter.team].attackDir;
  const dist = Math.hypot(gx - ball.x, PITCH_CY - ball.y);
  const diff = state.diff;
  const corner = state.rng.pick([-1, 1]);
  const aimY = PITCH_CY + corner * PITCH.goalHalf * state.rng.range(0.45, 0.8);
  const err = (1 - diff.gkSkill) * 46;
  const tx = gx;
  const ty = clamp(aimY + state.rng.range(-err, err), PITCH_CY - PITCH.goalHalf + 8, PITCH_CY + PITCH.goalHalf - 8);
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const power = clamp(0.55 + dist / 700, 0.55, 1);
  const speed = (TUNE.shotBase + TUNE.shotChargeMax * 0.6 * power) * (0.9 + diff.oppShot * 0.2);
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = state.rng.chance(0.35) ? TUNE.shotRise * 0.45 : 0;
  ball.spin = state.rng.range(-6, 6);
  ball.lastTouch = shooter.team;
  state.carrier = null;
  state.stats.shots[shooter.team] += 1;
  state.events.push({ type: 'shot', team: shooter.team, power, dir });
  return true;
}

// A defender standing on the carrier tries to win the ball. The human's
// controlled player tackles too — pressing is automatic when close, so the
// game never needs a separate tackle button.
export function attemptTackles(state, dt) {
  const carrier = state.carrier;
  if (!carrier) return;
  for (const opp of state.squads[1 - carrier.team]) {
    if (opp.tackleCd > 0) continue;
    const d = Math.hypot(opp.x - state.ball.x, opp.y - state.ball.y);
    if (d > TUNE.tackleRange + 6) continue;
    opp.tackleCd = TUNE.tackleCooldown;
    const controlled = opp === state.controlled;
    const chance = (controlled ? 0.55 : 0.34 * state.diff.aiPress) * dt * 4;
    if (state.rng.chance(chance)) {
      const ball = state.ball;
      const ang = Math.atan2(ball.y - opp.y, ball.x - opp.x) + state.rng.range(-0.5, 0.5);
      ball.vx = Math.cos(ang) * state.rng.range(140, 260);
      ball.vy = Math.sin(ang) * state.rng.range(140, 260);
      ball.vz = 0;
      ball.lastTouch = opp.team;
      state.carrier = null;
      state.stats.tackles[opp.team] += 1;
      state.events.push({ type: 'tackle', team: opp.team });
      break;
    }
  }
}

// Goalkeeper: hold the line between the ball and the goal centre, and dive
// at a fast ball heading for the goal. Returns 'save' when a shot is parried.
function updateGoalkeeper(state, gk, dt) {
  const ball = state.ball;
  const ownX = ownGoalXFor(gk.team);
  const dir = TEAMS[gk.team].attackDir; // +1 defends the left goal
  const lineX = ownX + (dir === 1 ? 14 : -14);
  const mouth = goalMouth(dir === 1 ? 'left' : 'right');
  const ballComing = (dir === 1 && ball.vx < -260) || (dir === -1 && ball.vx > 260);
  const threat = ballComing
    && Math.abs(ball.x - ownX) < 340
    && ball.y > mouth.top - 60 && ball.y < mouth.bottom + 60
    && ball.z < 60;

  if (threat && gk.dive <= 0) {
    // Dive at where the ball will cross the line.
    const t = Math.abs((ownX - ball.x) / (ball.vx || 1));
    const crossY = clamp(ball.y + ball.vy * t, mouth.top + 6, mouth.bottom - 6);
    gk.dive = 0.55;
    gk.diveVx = (lineX - gk.x) * 2.2;
    gk.diveVy = (crossY - gk.y) * 2.6;
  }
  if (gk.dive > 0) {
    gk.dive -= dt;
    gk.x += gk.diveVx * dt;
    gk.y += gk.diveVy * dt;
    gk.x = clamp(gk.x, PITCH.x - PITCH.goalDepth, PITCH.x + PITCH.w + PITCH.goalDepth);
    gk.y = clamp(gk.y, PITCH.y, PITCH.y + PITCH.h);
    // A diving keeper who meets the ball parries it away from goal.
    const d = Math.hypot(gk.x - ball.x, gk.y - ball.y);
    if (d < TUNE.gkSaveRange + 8 && Math.abs(ball.x - ownX) < 70) {
      const away = dir === 1 ? 1 : -1;
      const ang = state.rng.range(-0.9, 0.9) + (away > 0 ? 0 : Math.PI);
      ball.vx = Math.cos(ang) * state.rng.range(260, 420);
      ball.vy = Math.sin(ang) * state.rng.range(180, 320);
      ball.vz = state.rng.range(0, 90);
      ball.lastTouch = gk.team;
      state.carrier = null;
      state.stats.saves[gk.team] += 1;
      state.events.push({ type: 'save', team: gk.team });
      gk.dive = 0.1;
      return 'save';
    }
    return null;
  }
  // Ordinary positioning: on the line, shading toward the ball.
  const targetY = clamp(
    PITCH_CY + (ball.y - PITCH_CY) * 0.42,
    mouth.top + 10,
    mouth.bottom - 10,
  );
  const targetX = lineX + (ball.x - ownX) * 0.04 * dir;
  moveToward(gk, targetX, targetY, TUNE.walkSpeed * 1.15, dt);
  integratePlayer(gk, dt);
  return null;
}

export function updateAI(state, dt) {
  const ball = state.ball;
  const diff = state.diff;
  const carrier = state.carrier;
  const ballSpeed = Math.hypot(ball.vx, ball.vy);

  for (let t = 0; t < 2; t++) {
    for (const p of state.squads[t]) {
      if (p === state.controlled) continue;
      if (p.role === 'GK') {
        updateGoalkeeper(state, p, dt);
        continue;
      }
      if (p.react > 0) p.react -= dt;

      const myBall = carrier && carrier.team === t;
      const loose = !carrier;
      let speed = TUNE.walkSpeed * diff.aiSpeed;
      let tx;
      let ty;

      if (carrier === p) {
        // I have the ball: dribble at the goal, shoot when in range, pass
        // when pressed.
        const gx = goalXFor(t);
        const distGoal = Math.hypot(gx - ball.x, PITCH_CY - ball.y);
        const nearestOpp = Math.min(...state.squads[1 - t].map((o) => Math.hypot(o.x - p.x, o.y - p.y)));
        if (distGoal < 360 && p.react <= 0) {
          const shootRate = (0.5 + (1 - distGoal / 420) * 1.6) * diff.oppShot;
          if (state.rng.chance(shootRate * dt)) {
            aiShootAtGoal(state, p);
            p.react = 0.4;
            continue;
          }
        }
        if (nearestOpp < 30 && p.react <= 0) {
          const target = choosePassTarget(state, p);
          if (target) {
            state.events.push({ type: 'pass', from: p, to: target });
            p.react = 0.5;
            continue;
          }
        }
        // Dribble: head for the goal, steering around the nearest defender.
        const opp = state.squads[1 - t].reduce((a, b) =>
          (Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? a : b));
        let gx2 = gx;
        let gy2 = PITCH_CY + (p.y < PITCH_CY ? -40 : 40);
        const od = Math.hypot(opp.x - p.x, opp.y - p.y);
        if (od < 70) {
          gy2 = p.y + (opp.y > p.y ? -90 : 90);
          gx2 = p.x + TEAMS[t].attackDir * 120;
        }
        tx = gx2;
        ty = clamp(gy2, PITCH.y + 30, PITCH.y + PITCH.h - 30);
        speed = TUNE.walkSpeed * 1.05 * diff.aiSpeed;
      } else if (myBall) {
        const spot = supportSpot(p, state);
        tx = spot.x;
        ty = spot.y;
      } else if (loose) {
        // Loose ball: the two nearest chase it, the rest hold shape.
        const d = distanceToBall(p, ball);
        const rank = state.squads[t]
          .filter((q) => q.role !== 'GK')
          .map((q) => ({ q, d: distanceToBall(q, ball) }))
          .sort((a, b) => a.d - b.d)
          .findIndex((e) => e.q === p);
        if (rank < 2 && ballSpeed < 620) {
          tx = ball.x + ball.vx * 0.12;
          ty = ball.y + ball.vy * 0.12;
          speed = TUNE.sprintSpeed * 0.92 * diff.aiSpeed;
        } else {
          const spot = markingSpot(p, state);
          tx = spot.x;
          ty = spot.y;
        }
      } else {
        // Defending: the nearest presses, the next covers, the rest mark.
        const d = distanceToBall(p, ball);
        const rank = state.squads[t]
          .filter((q) => q.role !== 'GK')
          .map((q) => ({ q, d: distanceToBall(q, ball) }))
          .sort((a, b) => a.d - b.d)
          .findIndex((e) => e.q === p);
        if (rank === 0) {
          tx = ball.x + ball.vx * 0.1;
          ty = ball.y + ball.vy * 0.1;
          speed = TUNE.sprintSpeed * 0.95 * diff.aiSpeed;
        } else if (rank === 1) {
          tx = (ball.x + ownGoalXFor(t)) / 2;
          ty = clamp((ball.y + PITCH_CY) / 2, PITCH.y + 30, PITCH.y + PITCH.h - 30);
        } else {
          const spot = markingSpot(p, state);
          tx = spot.x;
          ty = spot.y;
        }
      }

      moveToward(p, tx, ty, speed, dt);
      integratePlayer(p, dt);
      updateStamina(p, false, dt);
    }
  }
}
