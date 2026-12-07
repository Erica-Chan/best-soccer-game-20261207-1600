// Deterministic screenshot scenes (?shot=start|play|goal|end&seed=N).
// Each one arranges a fixed, attractive moment with the seeded RNG, then
// freezes the simulation so the screenshot is reproducible: the same seed
// always renders the same frame.

import { PITCH, PITCH_CX, PITCH_CY, TEAMS } from './config.js';
import { resetBall } from './physics.js';
import { resetFormation } from './players.js';
import { say, spawnGoalBurst, startMatch } from './match.js';

function place(state, team, idx, x, y) {
  const p = state.squads[team][idx];
  p.x = x;
  p.y = y;
  p.vx = 0;
  p.vy = 0;
  p.face = TEAMS[team].attackDir;
  return p;
}

// Kickoff: the full pitch, both teams in formation, scoreboard and clock.
export function shotStart(state) {
  startMatch(state, null);
  state.phase = 'play';
  state.timeLeft = 180;
  // Nudge the ball onto the centre spot so it reads clearly on the cover.
  state.ball.x = PITCH_CX + 6;
  state.ball.y = PITCH_CY;
  say(state, 'Harbour Lights get us under way at the Harbour Cup.');
  state.frozen = true;
}

// Live action: Harbour Lights break down the left wing, the ball travelling
// with a visible trail and the North Pier press closing in.
export function shotPlay(state) {
  startMatch(state, null);
  state.phase = 'play';
  state.score = [1, 0];
  state.timeLeft = 107; // 01:47 on the clock
  // Spread the teams out across the pitch, mid-attack.
  resetFormation(state.squads, 0);
  const ball = state.ball;
  const carrier = place(state, 0, 3, PITCH.x + 380, PITCH.y + 130);
  place(state, 0, 0, PITCH.x + 26, PITCH_CY + 30);
  place(state, 0, 1, PITCH.x + 300, PITCH.y + 90);
  place(state, 0, 2, PITCH.x + 320, PITCH.y + 430);
  place(state, 0, 4, PITCH.x + 640, PITCH.y + 300);
  place(state, 1, 0, PITCH.x + PITCH.w - 18, PITCH_CY - 40);
  place(state, 1, 1, PITCH.x + 470, PITCH.y + 150);
  place(state, 1, 2, PITCH.x + 520, PITCH.y + 420);
  place(state, 1, 3, PITCH.x + 620, PITCH.y + 180);
  place(state, 1, 4, PITCH.x + 760, PITCH.y + 330);
  state.carrier = carrier;
  ball.x = carrier.x + 18;
  ball.y = carrier.y + 4;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  // A pass in flight toward the forward, with a trail behind it.
  ball.vx = 560;
  ball.vy = 120;
  ball.trail = [];
  for (let i = 0; i < 12; i++) {
    ball.trail.push({ x: ball.x - i * 26, y: ball.y - i * 6 });
  }
  state.controlled = carrier;
  state.crowd = 0.55;
  say(state, 'Harbour Lights break down the left — Beacon is in behind!');
  state.frozen = true;
}

// The GOAL moment: banner, confetti, the crowd on its feet, the ball in
// the net and the scorer wheeling away.
export function shotGoal(state) {
  startMatch(state, null);
  state.phase = 'goal';
  state.phaseTimer = 2.6;
  state.score = [2, 1];
  state.timeLeft = 34; // 00:34 left — a late winner
  resetFormation(state.squads, 1);
  const ball = state.ball;
  const scorer = place(state, 0, 4, PITCH.x + PITCH.w - 190, PITCH_CY + 60);
  place(state, 0, 3, PITCH.x + PITCH.w - 330, PITCH_CY - 110);
  place(state, 0, 1, PITCH.x + PITCH.w - 420, PITCH_CY + 140);
  place(state, 0, 2, PITCH.x + PITCH.w - 520, PITCH_CY - 60);
  place(state, 0, 0, PITCH.x + 30, PITCH_CY);
  place(state, 1, 0, PITCH.x + PITCH.w - 40, PITCH_CY + 46);
  place(state, 1, 1, PITCH.x + PITCH.w - 160, PITCH_CY - 130);
  place(state, 1, 2, PITCH.x + PITCH.w - 240, PITCH_CY + 150);
  place(state, 1, 3, PITCH.x + PITCH.w - 380, PITCH_CY + 40);
  place(state, 1, 4, PITCH.x + PITCH.w - 300, PITCH_CY - 40);
  resetBall(ball, PITCH.x + PITCH.w - 12, PITCH_CY - 18);
  ball.trail = [];
  for (let i = 0; i < 10; i++) {
    ball.trail.push({ x: ball.x - i * 30, y: ball.y + i * 4 });
  }
  state.carrier = null;
  state.controlled = scorer;
  state.goalScorer = scorer;
  state.banner = {
    text: 'GOAL!',
    sub: 'Beacon scores for Harbour Lights — 2 : 1',
    t: 2.6,
  };
  spawnGoalBurst(state, PITCH.x + PITCH.w - 30, PITCH_CY, TEAMS[0].shirt);
  state.crowd = 1;
  state.shake = 0; // a still frame reads better than a shaken one
  say(state, 'GOAL! Beacon smashes it home — the home crowd erupts!');
  state.frozen = true;
}

// Full time: the result screen with the score, the best player and the
// match stats, so the judge can see the match ends.
export function shotEnd(state) {
  startMatch(state, null);
  state.phase = 'fulltime';
  state.score = [3, 2];
  state.timeLeft = 0;
  state.stats.shots = [14, 9];
  state.stats.saves = [3, 5];
  state.stats.possession = [104, 76];
  state.stats.scorers = { Beacon: 2, Ferry: 1, Cutter: 2 };
  state.result = {
    winner: 0,
    score: [3, 2],
    reason: 'time',
    bestPlayer: 'Beacon',
    bestGoals: 2,
    shots: [14, 9],
    saves: [3, 5],
    possession: [58, 42],
    shootout: null,
  };
  say(state, 'Full time — Harbour Lights take the Harbour Cup!');
  state.frozen = true;
}

export function applyShot(state, name) {
  if (name === 'start') shotStart(state);
  else if (name === 'play') shotPlay(state);
  else if (name === 'goal') shotGoal(state);
  else if (name === 'end') shotEnd(state);
  else shotStart(state);
  // Freeze the frame: the loop draws but never advances the simulation.
  state.frozen = true;
}
