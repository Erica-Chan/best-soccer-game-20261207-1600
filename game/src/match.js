// Match flow: title, kickoff, live play, goal celebrations, restarts
// (throw-in / corner / goal-kick), golden-goal overtime, the full-time
// result, and the penalty-shootout mode. This is the state machine; the
// physics and the AI live in their own files and report events here.

import {
  COMMENTARY,
  DIFFICULTY,
  GOAL_PAUSE,
  KICKOFF_PAUSE,
  MATCH_SECONDS,
  OVERTIME_LABEL,
  PITCH,
  PITCH_CX,
  PITCH_CY,
  RESTART_PAUSE,
  TEAMS,
  TUNE,
} from './config.js';
import { makeRng, timeSeed } from './random.js';
import { makeBall, resetBall, stepBall } from './physics.js';
import {
  createSquads,
  distanceToBall,
  integratePlayer,
  isTired,
  moveDirection,
  nearestOutfield,
  playerSpeed,
  resetFormation,
  updateStamina,
} from './players.js';
import { aiShootAtGoal, attemptTackles, choosePassTarget, updateAI } from './ai.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function createMatch(seed, difficulty) {
  const rng = makeRng(seed == null ? timeSeed() : seed);
  const squads = createSquads();
  const state = {
    rng,
    difficulty: difficulty || 'pro',
    diff: DIFFICULTY[difficulty || 'pro'],
    mode: 'match', // 'match' or 'shootout'
    phase: 'title', // title | kickoff | play | goal | restart | fulltime | shootout
    prevPhase: null,
    paused: false,
    timeLeft: MATCH_SECONDS,
    overtime: false,
    score: [0, 0],
    squads,
    ball: makeBall(),
    carrier: null,
    controlled: null,
    charge: 0,
    charging: false,
    phaseTimer: 0,
    kickoffTeam: 0,
    lastShooter: null,
    passTarget: null,
    goalScorer: null,
    goalSide: null,
    restartKind: null, // 'throw-in' | 'corner' | 'goal-kick'
    restartTeam: 0,
    restartSpot: null,
    events: [],
    particles: [],
    crowd: 0.2,
    shake: 0,
    banner: null, // { text, sub, t }
    ticker: { current: 'Welcome to the Harbour Cup.', timer: 6 },
    stats: {
      shots: [0, 0],
      saves: [0, 0],
      passes: [0, 0],
      tackles: [0, 0],
      possession: [0, 0], // seconds with the ball
      scorers: {}, // name -> goals
    },
    shootout: null,
    result: null,
    looseTimer: 0,
    gkHoldTimer: 0,
    elapsed: 0,
  };
  resetFormation(squads, 0);
  resetBall(state.ball, PITCH_CX, PITCH_CY);
  return state;
}

export function setDifficulty(state, key) {
  if (!DIFFICULTY[key]) return;
  state.difficulty = key;
  state.diff = DIFFICULTY[key];
}

// ---- commentary + crowd feedback ------------------------------------------

export function say(state, line) {
  state.ticker.current = line;
  state.ticker.timer = 6;
}

export function sayRandom(state, list) {
  say(state, state.rng.pick(list));
}

export function spawnGoalBurst(state, x, y, color) {
  for (let i = 0; i < 170; i++) {
    const a = state.rng.range(0, Math.PI * 2);
    const sp = state.rng.range(60, 460);
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 140,
      life: state.rng.range(1.2, 1.6),
      maxLife: 1.6,
      size: state.rng.range(3, 7),
      color: state.rng.pick([color, '#ffffff', '#ffd94a', '#ff5a5a', '#7ee0ff']),
      gravity: 320,
    });
  }
  // A few rising sparks above the crowd, too.
  for (let i = 0; i < 40; i++) {
    state.particles.push({
      x: state.rng.range(PITCH.x, PITCH.x + PITCH.w),
      y: state.rng.range(PITCH.y + PITCH.h + 8, PITCH.y + PITCH.h + 60),
      vx: state.rng.range(-20, 20),
      vy: state.rng.range(-160, -60),
      life: state.rng.range(0.5, 1.1),
      maxLife: 1.1,
      size: state.rng.range(1.5, 3),
      color: '#ffd94a',
      gravity: 60,
    });
  }
}

function updateParticles(state, dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      state.particles.splice(i, 1);
      continue;
    }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 26);
  state.crowd += (0.2 - state.crowd) * Math.min(1, dt * 0.25);
}

// ---- passing and shooting --------------------------------------------------

function executePass(state, passer, target) {
  const ball = state.ball;
  const lead = TUNE.passLead;
  const tx = target.x + target.vx * lead;
  const ty = target.y + target.vy * lead;
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = clamp(TUNE.passSpeed, 380, 700);
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = 0;
  ball.lastTouch = passer.team;
  state.carrier = null;
  state.passTarget = target;
  state.stats.passes[passer.team] += 1;
}

export function humanPass(state, audio) {
  const passer = state.controlled;
  if (!passer || state.carrier !== passer) return false;
  const target = choosePassTarget(state, passer);
  if (!target) return false;
  executePass(state, passer, target);
  if (audio) audio.pass();
  if (state.rng.chance(0.3)) sayRandom(state, COMMENTARY.pass);
  return true;
}

export function humanShoot(state, audio, aimX, aimY) {
  const shooter = state.controlled;
  if (!shooter || state.carrier !== shooter) return false;
  const ball = state.ball;
  const team = shooter.team;
  const dir = TEAMS[team].attackDir;
  const gx = dir === 1 ? PITCH.x + PITCH.w : PITCH.x;
  // Aim: the mouse point clamped into the goal mouth, or the far corner
  // when the mouse is not near the goal.
  let tx;
  let ty;
  if (aimX != null && aimY != null) {
    const nearGoal = dir === 1 ? aimX > PITCH_CX : aimX < PITCH_CX;
    if (nearGoal) {
      tx = gx;
      ty = clamp(aimY, PITCH_CY - PITCH.goalHalf + 10, PITCH_CY + PITCH.goalHalf - 10);
    } else {
      tx = gx;
      ty = PITCH_CY + (aimY < PITCH_CY ? -1 : 1) * PITCH.goalHalf * 0.6;
    }
  } else {
    tx = gx;
    ty = PITCH_CY + (state.rng.chance(0.5) ? -1 : 1) * PITCH.goalHalf * 0.6;
  }
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const tired = isTired(shooter);
  const power = (0.35 + state.charge * 0.65) * (tired ? 0.78 : 1);
  const speed = TUNE.shotBase + TUNE.shotChargeMax * power;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = state.charge * TUNE.shotRise * (tired ? 0.7 : 1);
  ball.spin = state.rng.range(-8, 8);
  ball.lastTouch = team;
  state.carrier = null;
  state.lastShooter = shooter;
  state.stats.shots[team] += 1;
  state.charge = 0;
  state.charging = false;
  if (audio) audio.kick(power);
  return true;
}

// ---- restarts ---------------------------------------------------------------

function startKickoff(state, team, audio) {
  state.kickoffTeam = team;
  resetFormation(state.squads, team);
  resetBall(state.ball, PITCH_CX, PITCH_CY);
  state.carrier = state.squads[team].find((p) => p.role === 'FW');
  state.ball.x = state.carrier.x + TEAMS[team].attackDir * 12;
  state.ball.y = state.carrier.y;
  state.ball.lastTouch = team;
  state.controlled = nearestOutfield(state.squads, 0, state.ball);
  state.phase = 'kickoff';
  state.phaseTimer = KICKOFF_PAUSE;
  state.banner = null;
  if (audio) audio.whistle(1);
}

function startRestart(state, kind, team, spot, audio) {
  state.restartKind = kind;
  state.restartTeam = team;
  state.restartSpot = spot;
  // The taker steps to the ball; everyone else holds their ground.
  const taker = nearestOutfield(state.squads, team, { x: spot.x, y: spot.y });
  const gk = state.squads[team][0];
  const carrier = kind === 'goal-kick' ? gk : taker;
  carrier.x = spot.x;
  carrier.y = spot.y;
  carrier.vx = 0;
  carrier.vy = 0;
  resetBall(state.ball, spot.x, spot.y);
  state.ball.lastTouch = team;
  state.carrier = carrier;
  state.controlled = team === 0 ? carrier : nearestOutfield(state.squads, 0, state.ball);
  state.phase = 'restart';
  state.phaseTimer = RESTART_PAUSE;
  say(state, `${kind === 'throw-in' ? 'Throw-in' : kind === 'corner' ? 'Corner' : 'Goal-kick'} — ${TEAMS[team].name}.`);
  if (audio) audio.whistle(1);
}

function handleBallOut(state, side, overBar, audio) {
  const ball = state.ball;
  const last = ball.lastTouch;
  if (side === 'top' || side === 'bottom') {
    const team = 1 - last;
    const y = side === 'top' ? PITCH.y + 10 : PITCH.y + PITCH.h - 10;
    startRestart(state, 'throw-in', team, { x: clamp(ball.x, PITCH.x + 30, PITCH.x + PITCH.w - 30), y }, audio);
    return;
  }
  // Goal line. Which end, and who defends it?
  const leftEnd = side === 'left';
  const defending = leftEnd ? 0 : 1; // home defends left, away defends right
  const attacking = 1 - defending;
  if (overBar || last === attacking) {
    // Over the bar, or the attacker touched it last: goal-kick.
    const gx = leftEnd ? PITCH.x + 96 : PITCH.x + PITCH.w - 96;
    startRestart(state, 'goal-kick', defending, { x: gx, y: PITCH_CY }, audio);
    if (overBar) sayRandom(state, COMMENTARY.nearMiss);
  } else {
    // Defender touched it last: corner for the attackers.
    const cx = leftEnd ? PITCH.x + 14 : PITCH.x + PITCH.w - 14;
    const cy = ball.y < PITCH_CY ? PITCH.y + 14 : PITCH.y + PITCH.h - 14;
    startRestart(state, 'corner', attacking, { x: cx, y: cy }, audio);
  }
}

// ---- goals and the end of the match -----------------------------------------

function handleGoal(state, side, audio) {
  const scoring = side === 'right' ? 0 : 1; // right goal is home's target
  state.score[scoring] += 1;
  state.goalSide = side;
  const shooter = state.lastShooter && state.lastShooter.team === scoring
    ? state.lastShooter
    : state.squads[scoring].find((p) => p.role === 'FW');
  state.goalScorer = shooter;
  state.stats.scorers[shooter.name] = (state.stats.scorers[shooter.name] || 0) + 1;
  const gx = side === 'left' ? PITCH.x : PITCH.x + PITCH.w;
  spawnGoalBurst(state, gx, PITCH_CY, TEAMS[scoring].shirt);
  state.crowd = 1;
  state.shake = 13;
  state.banner = {
    text: 'GOAL!',
    sub: `${shooter.name} scores for ${TEAMS[scoring].name} — ${state.score[0]} : ${state.score[1]}`,
    t: GOAL_PAUSE,
  };
  sayRandom(state, scoring === 0 ? COMMENTARY.goalHome : COMMENTARY.goalAway);
  if (audio) {
    audio.horn();
    audio.cheer(true);
  }
  state.carrier = null;
  state.events.length = 0; // a goal wipes any pass/tackle still queued
  state.phase = 'goal';
  state.phaseTimer = GOAL_PAUSE;
  state.lastShooter = null;
}

function finishMatch(state, audio, reason) {
  state.phase = 'fulltime';
  state.phaseTimer = 0;
  state.banner = null;
  const [h, a] = state.score;
  let winner = null;
  if (h > a) winner = 0;
  else if (a > h) winner = 1;
  // Best player: most goals, then most shots by their team.
  let best = null;
  let bestGoals = -1;
  for (const [name, goals] of Object.entries(state.stats.scorers)) {
    if (goals > bestGoals) {
      bestGoals = goals;
      best = name;
    }
  }
  const possessionTotal = Math.max(1, state.stats.possession[0] + state.stats.possession[1]);
  state.result = {
    winner,
    score: [...state.score],
    reason, // 'time' | 'golden-goal' | 'shootout'
    bestPlayer: best || '—',
    bestGoals: Math.max(0, bestGoals),
    shots: [...state.stats.shots],
    saves: [...state.stats.saves],
    possession: [
      Math.round((state.stats.possession[0] / possessionTotal) * 100),
      Math.round((state.stats.possession[1] / possessionTotal) * 100),
    ],
    shootout: state.shootout
      ? { home: state.shootout.homeScored, away: state.shootout.awayScored }
      : null,
  };
  say(state, winner === 0
    ? 'Full time — Harbour Lights take the Harbour Cup!'
    : winner === 1
      ? 'Full time — North Pier United take the Harbour Cup!'
      : 'Full time — all square after a thriller.');
  if (audio) audio.whistle(3);
}

function checkTimeUp(state, audio) {
  if (state.timeLeft > 0) return false;
  const [h, a] = state.score;
  if (h === a && !state.overtime) {
    state.overtime = true;
    sayRandom(state, COMMENTARY.overtime);
    startKickoff(state, 1, audio);
    return true;
  }
  finishMatch(state, audio, 'time');
  return true;
}

// ---- penalty shootout ---------------------------------------------------------

function startShootout(state, audio) {
  state.mode = 'shootout';
  state.phase = 'shootout';
  state.shootout = {
    round: 1,
    turn: 0, // 0 = home kicks, 1 = away kicks
    homeScored: 0,
    awayScored: 0,
    homeTaken: 0,
    awayTaken: 0,
    stage: 'aim', // aim | flight | done
    stageTimer: 0,
    kicker: null,
    keeper: null,
    diveDir: 0,
    outcome: null,
  };
  setupShootoutKick(state);
  sayRandom(state, COMMENTARY.shootout);
  if (audio) audio.whistle(1);
}

function setupShootoutKick(state) {
  const so = state.shootout;
  const kicking = so.turn;
  const defending = 1 - kicking;
  resetFormation(state.squads, kicking);
  const spotX = PITCH_CX + (kicking === 0 ? -170 : 170);
  const spot = { x: spotX, y: PITCH_CY };
  const kicker = state.squads[kicking].find((p) => p.role === 'FW');
  kicker.x = spot.x - TEAMS[kicking].attackDir * 26;
  kicker.y = spot.y;
  const keeper = state.squads[defending][0];
  const goalX = kicking === 0 ? PITCH.x + PITCH.w : PITCH.x;
  keeper.x = goalX + (kicking === 0 ? -16 : 16);
  keeper.y = PITCH_CY;
  resetBall(state.ball, spot.x, spot.y);
  state.ball.lastTouch = kicking;
  state.carrier = kicker;
  state.controlled = kicking === 0 ? kicker : keeper;
  so.kicker = kicker;
  so.keeper = keeper;
  so.stage = 'aim';
  so.stageTimer = 0;
  so.outcome = null;
  so.diveDir = 0;
}

function shootoutKickResult(state, scored, audio) {
  const so = state.shootout;
  if (so.turn === 0) {
    so.homeTaken += 1;
    if (scored) so.homeScored += 1;
  } else {
    so.awayTaken += 1;
    if (scored) so.awayScored += 1;
  }
  so.outcome = scored ? 'GOAL' : 'SAVED';
  state.score = [so.homeScored, so.awayScored];
  if (scored) {
    const gx = so.turn === 0 ? PITCH.x + PITCH.w : PITCH.x;
    spawnGoalBurst(state, gx, PITCH_CY, TEAMS[so.turn].shirt);
    state.crowd = 1;
    state.shake = 10;
    if (audio) {
      audio.horn();
      audio.cheer(true);
    }
  } else {
    state.stats.saves[1 - so.turn] += 1;
    sayRandom(state, COMMENTARY.save);
    if (audio) audio.cheer(false);
  }
  so.stage = 'done';
  so.stageTimer = 1.6;
}

function shootoutDecided(state) {
  const so = state.shootout;
  const rounds = 5;
  if (so.homeTaken < rounds || so.awayTaken < rounds) {
    // Early decision: one side cannot catch up.
    const homeLeft = rounds - so.homeTaken;
    const awayLeft = rounds - so.awayTaken;
    if (so.homeScored > so.awayScored + awayLeft) return true;
    if (so.awayScored > so.homeScored + homeLeft) return true;
    return false;
  }
  return so.homeScored !== so.awayScored;
}

function shootoutNext(state, audio) {
  const so = state.shootout;
  if (shootoutDecided(state)) {
    const winner = so.homeScored > so.awayScored ? 0 : 1;
    state.score = [so.homeScored, so.awayScored];
    finishMatch(state, audio, 'shootout');
    state.result.winner = winner;
    return;
  }
  if (so.homeTaken >= 5 && so.awayTaken >= 5 && so.homeScored === so.awayScored) {
    // Sudden death: keep going one kick each.
    so.round += 1;
  } else if (so.turn === 0) {
    so.turn = 1;
  } else {
    so.turn = 0;
    so.round += 1;
  }
  setupShootoutKick(state);
}

// A human kick in the shootout: aim with the mouse, charge with Space.
function shootoutHumanKick(state, audio, input) {
  const so = state.shootout;
  const goalX = PITCH.x + PITCH.w;
  const aimY = clamp(input.mouse.y, PITCH_CY - PITCH.goalHalf + 8, PITCH_CY + PITCH.goalHalf - 8);
  const power = 0.45 + state.charge * 0.55;
  const ball = state.ball;
  const dx = goalX - ball.x;
  const dy = aimY - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = 640 + 420 * power;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = state.charge * 170;
  ball.lastTouch = 0;
  state.carrier = null;
  state.lastShooter = so.kicker;
  state.stats.shots[0] += 1;
  state.charge = 0;
  state.charging = false;
  // The keeper dives: right side with probability = gkSkill, else wrong.
  const correct = state.rng.chance(state.diff.gkSkill);
  const side = correct ? Math.sign(aimY - PITCH_CY) || 1 : -Math.sign(aimY - PITCH_CY) || 1;
  so.diveDir = side;
  so.keeper.dive = 0.6;
  so.keeper.diveVx = 0;
  so.keeper.diveVy = side * 520;
  so.stage = 'flight';
  so.stageTimer = 0;
  if (audio) audio.kick(power);
}

// An AI kick: pick a corner, the human positions the keeper with the mouse.
function shootoutAiKick(state, audio) {
  const so = state.shootout;
  const goalX = PITCH.x;
  const corner = state.rng.pick([-1, 1]);
  const aimY = PITCH_CY + corner * PITCH.goalHalf * state.rng.range(0.5, 0.85);
  const ball = state.ball;
  const dx = goalX - ball.x;
  const dy = aimY - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = 660 + state.rng.range(0, 260);
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = state.rng.chance(0.3) ? 120 : 0;
  ball.lastTouch = 1;
  state.carrier = null;
  state.lastShooter = so.kicker;
  state.stats.shots[1] += 1;
  so.diveDir = Math.sign(so.keeper.y - PITCH_CY) || corner;
  so.keeper.dive = 0.6;
  so.keeper.diveVx = 0;
  so.keeper.diveVy = (aimY > so.keeper.y ? 1 : -1) * 420;
  so.stage = 'flight';
  so.stageTimer = 0;
  if (audio) audio.kick(0.8);
}

// ---- the per-frame update -------------------------------------------------------

export function startMatch(state, audio) {
  state.mode = 'match';
  state.score = [0, 0];
  state.timeLeft = state.fastMatch ? 20 : MATCH_SECONDS;
  state.overtime = false;
  state.stats = {
    shots: [0, 0],
    saves: [0, 0],
    passes: [0, 0],
    tackles: [0, 0],
    possession: [0, 0],
    scorers: {},
  };
  state.shootout = null;
  state.result = null;
  state.particles.length = 0;
  startKickoff(state, 0, audio);
  sayRandom(state, COMMENTARY.kickoff);
}

function updatePlay(state, input, audio, dt) {
  const ball = state.ball;
  const controlled = state.controlled;

  // Human control: move, sprint, charge a shot, pass.
  if (controlled && controlled.team === 0) {
    const mv = input.moveVector();
    const sprinting = input.sprinting() && (mv.x !== 0 || mv.y !== 0);
    updateStamina(controlled, sprinting, dt);
    let speed = playerSpeed(controlled, sprinting);
    if (state.charging) speed *= 0.55;
    moveDirection(controlled, mv.x, mv.y, speed, dt);
    integratePlayer(controlled, dt);

    if (state.carrier === controlled) {
      if (input.justPressed('Space')) state.charging = true;
      if (state.charging && input.charging()) {
        state.charge = Math.min(1, state.charge + dt / 0.85);
      }
      if (state.charging && !input.charging()) {
        humanShoot(state, audio, input.mouse.x, input.mouse.y);
      }
      if (input.justPressed('KeyX') || input.justPressed('KeyZ')) {
        humanPass(state, audio);
      }
      if (input.mouse.clicked) {
        humanShoot(state, audio, input.mouse.clickX, input.mouse.clickY);
      }
    } else {
      state.charging = false;
      state.charge = 0;
      if (input.justPressed('Space')) {
        // Pressing space off the ball: call for it (nearest mate passes).
        const mate = state.carrier;
        if (mate && mate.team === 0 && mate !== controlled) {
          executePass(state, mate, controlled);
          if (audio) audio.pass();
        }
      }
    }
  }

  // AI for everyone else (and for the whole away side).
  updateAI(state, dt);

  // The ball follows its carrier; otherwise it rolls free.
  if (state.carrier) {
    const c = state.carrier;
    const dirX = Math.abs(c.vx) > 20 ? c.vx / Math.hypot(c.vx, c.vy || 1) : c.face;
    const dirY = Math.abs(c.vx) > 20 ? c.vy / Math.hypot(c.vx, c.vy || 1) : 0;
    ball.x = c.x + dirX * 17;
    ball.y = c.y + dirY * 17;
    ball.z = 0;
    ball.vx = c.vx;
    ball.vy = c.vy;
    ball.lastTouch = c.team;
    state.stats.possession[c.team] += dt;
    state.looseTimer = 0;
    // A goalkeeper holding the ball passes it out quickly.
    if (c.role === 'GK') {
      state.gkHoldTimer += dt;
      if (state.gkHoldTimer > 0.8) {
        const target = choosePassTarget(state, c);
        if (target) {
          executePass(state, c, target);
          if (audio) audio.pass();
        }
        state.gkHoldTimer = 0;
      }
    } else {
      state.gkHoldTimer = 0;
    }
  } else {
    state.gkHoldTimer = 0;
    const events = stepBall(ball, dt);
    if (events.post && audio) audio.post();
    if (events.goal) {
      handleGoal(state, events.goal, audio);
      return;
    }
    if (events.out) {
      handleBallOut(state, events.out, events.overBar, audio);
      return;
    }
    // Pickups: a player meeting a slow-enough ball takes control.
    if (ball.z < 30) {
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed < 640) {
        let best = null;
        let bestD = Infinity;
        for (let t = 0; t < 2; t++) {
          for (const p of state.squads[t]) {
            const d = distanceToBall(p, ball);
            const reach = p.role === 'GK' ? TUNE.controlRadius + 14 : TUNE.controlRadius + 6;
            if (d < reach && d < bestD) {
              bestD = d;
              best = p;
            }
          }
        }
        if (best) {
          // A fast pass is only taken by its intended receiver or a
          // defender stepping in — otherwise it runs through.
          if (speed < 300 || best === state.passTarget || best.team !== ball.lastTouch) {
            state.carrier = best;
            state.passTarget = null;
            ball.vx = 0;
            ball.vy = 0;
          }
        }
      }
    }
  }

  attemptTackles(state, dt);

  // Auto-switch: the human always controls the outfield player nearest
  // the ball on their side (unless they are carrying it already).
  if (state.carrier && state.carrier.team === 0) {
    state.controlled = state.carrier;
  } else if (!state.carrier || state.carrier.team === 1) {
    const near = nearestOutfield(state.squads, 0, ball);
    if (near) state.controlled = near;
  }

  // Clock. In golden-goal overtime the clock stays at 0:00 — the match
  // ends only when someone scores, never on time.
  if (!state.overtime) {
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      if (checkTimeUp(state, audio)) return;
    }
  }

  drainEvents(state, audio);
}

function drainEvents(state, audio) {
  for (const ev of state.events) {
    if (ev.type === 'shot' && audio) audio.kick(ev.power || 0.7);
    if (ev.type === 'pass') {
      executePass(state, ev.from, ev.to);
      if (audio) audio.pass();
    }
    if (ev.type === 'tackle') {
      state.crowd = Math.min(1, state.crowd + 0.25);
      if (state.rng.chance(0.4)) sayRandom(state, COMMENTARY.tackle);
    }
    if (ev.type === 'save') {
      state.crowd = Math.min(1, state.crowd + 0.5);
      sayRandom(state, COMMENTARY.save);
      if (audio) audio.cheer(false);
    }
  }
  state.events.length = 0;
}

function updateShootout(state, input, audio, dt) {
  const so = state.shootout;
  const ball = state.ball;
  if (so.stage === 'aim') {
    if (so.turn === 0) {
      // Human kicks: charge with Space, release to shoot at the mouse.
      const kicker = so.kicker;
      if (input.justPressed('Space')) state.charging = true;
      if (state.charging && input.charging()) {
        state.charge = Math.min(1, state.charge + dt / 0.85);
      }
      if (state.charging && !input.charging()) {
        shootoutHumanKick(state, audio, input);
      }
      if (input.mouse.clicked) shootoutHumanKick(state, audio, input);
      // Keeper shuffles on the line while the human aims.
      so.keeper.y += Math.sin(state.elapsed * 3) * 12 * dt;
    } else {
      // Human is the keeper: the mouse places them on the line.
      so.keeper.y = clamp(input.mouse.y, PITCH_CY - PITCH.goalHalf + 6, PITCH_CY + PITCH.goalHalf - 6);
      so.keeper.x = PITCH.x + 16;
      so.stageTimer += dt;
      if (so.stageTimer > 1.4) shootoutAiKick(state, audio);
    }
    return;
  }
  if (so.stage === 'flight') {
    // The keeper's dive carries them across the mouth.
    if (so.keeper.dive > 0) {
      so.keeper.y += so.keeper.diveVy * dt;
      so.keeper.dive -= dt;
    }
    const events = stepBall(ball, dt);
    const goalX = so.turn === 0 ? PITCH.x + PITCH.w : PITCH.x;
    const nearLine = so.turn === 0 ? ball.x > goalX - 26 : ball.x < goalX + 26;
    if (events.goal) {
      shootoutKickResult(state, true, audio);
      return;
    }
    if (events.out || (nearLine && Math.abs(ball.y - so.keeper.y) < 30 && ball.z < 40)) {
      // Saved by the keeper, or wide / over the bar.
      if (nearLine && Math.abs(ball.y - so.keeper.y) < 30 && !events.goal) {
        shootoutKickResult(state, false, audio);
        return;
      }
      if (events.out) {
        shootoutKickResult(state, false, audio);
        return;
      }
    }
    so.stageTimer += dt;
    if (so.stageTimer > 1.6) {
      shootoutKickResult(state, false, audio);
    }
    return;
  }
  // stage 'done': pause, then the next kick or the result.
  so.stageTimer -= dt;
  if (so.stageTimer <= 0) shootoutNext(state, audio);
}

// ---- top-level update ---------------------------------------------------------

export function updateMatch(state, input, audio, dt) {
  state.elapsed += dt;
  updateParticles(state, dt);
  if (state.ticker.timer > 0) state.ticker.timer -= dt;
  if (audio) audio.setCrowd(state.crowd, dt);

  if (input.justPressed('KeyM')) {
    if (audio) audio.setMuted(!audio.isMuted());
  }

  if (state.paused) {
    if (input.justPressed('KeyP')) state.paused = false;
    return;
  }
  if (input.justPressed('KeyP') && (state.phase === 'play' || state.phase === 'kickoff')) {
    state.paused = true;
    return;
  }
  if (input.justPressed('KeyR') && state.phase !== 'title') {
    startMatch(state, audio);
    return;
  }

  switch (state.phase) {
    case 'title': {
      if (input.justPressed('Digit1')) setDifficulty(state, 'amateur');
      if (input.justPressed('Digit2')) setDifficulty(state, 'pro');
      if (input.justPressed('Digit3')) setDifficulty(state, 'world');
      if (input.justPressed('Enter')) {
        startMatch(state, audio);
        if (audio) audio.unlock();
      }
      if (input.justPressed('KeyS')) {
        startShootout(state, audio);
        if (audio) audio.unlock();
      }
      break;
    }
    case 'kickoff':
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) state.phase = 'play';
      break;
    case 'play':
      updatePlay(state, input, audio, dt);
      break;
    case 'goal':
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        if (state.overtime) {
          finishMatch(state, audio, 'golden-goal');
        } else if (state.timeLeft <= 0) {
          checkTimeUp(state, audio);
        } else {
          // The conceding side kicks off.
          startKickoff(state, state.goalSide === 'right' ? 1 : 0, audio);
        }
      }
      break;
    case 'restart':
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) state.phase = 'play';
      break;
    case 'shootout':
      updateShootout(state, input, audio, dt);
      break;
    case 'fulltime':
      if (input.justPressed('Enter')) startMatch(state, audio);
      if (input.justPressed('KeyT')) {
        state.phase = 'title';
        state.mode = 'match';
        state.shootout = null;
        state.result = null;
        resetFormation(state.squads, 0);
        resetBall(state.ball, PITCH_CX, PITCH_CY);
      }
      break;
    default:
      break;
  }
}
