// Ball physics: rolling friction, rise and fall on charged shots, bounces
// off the posts, and the goal-line / touchline decisions. The ball knows
// nothing about teams — it reports what happened and match.js decides
// what it means (goal, corner, throw-in, goal-kick).

import { PITCH, PITCH_CX, PITCH_CY, TUNE } from './config.js';

const GRAVITY_Z = 520; // pull on a rising (charged) shot, px/s^2
const CROSSBAR_Z = 46; // a ball higher than this at the line sails over

// Where the two goal mouths sit: left goal (x = PITCH.x) and right goal.
export function goalMouth(side) {
  const x = side === 'left' ? PITCH.x : PITCH.x + PITCH.w;
  return {
    x,
    top: PITCH_CY - PITCH.goalHalf,
    bottom: PITCH_CY + PITCH.goalHalf,
    posts: [
      { x, y: PITCH_CY - PITCH.goalHalf },
      { x, y: PITCH_CY + PITCH.goalHalf },
    ],
  };
}

export function makeBall() {
  return {
    x: PITCH_CX,
    y: PITCH_CY,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    trail: [], // recent {x, y} points, for the motion trail
    lastTouch: 0, // team index that last touched the ball
    rolling: false,
  };
}

export function resetBall(ball, x, y) {
  ball.x = x;
  ball.y = y;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spin = 0;
  ball.trail.length = 0;
  ball.rolling = false;
}

// Step a free ball one frame. Returns events the match layer acts on:
// { goal: 'left'|'right'|null, out: 'top'|'bottom'|'left'|'right'|null,
//   post: true when a post was struck, overBar: true when it cleared the bar }
export function stepBall(ball, dt) {
  const events = { goal: null, out: null, post: false, overBar: false };
  const speed = Math.hypot(ball.vx, ball.vy);

  // Rolling friction and the rising shot's arc.
  const damp = Math.exp(-TUNE.ballFriction * dt);
  ball.vx *= damp;
  ball.vy *= damp;
  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= GRAVITY_Z * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }
  if (speed < TUNE.ballStop) {
    ball.vx = 0;
    ball.vy = 0;
  }

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.spin += speed * dt * 0.02;

  // Motion trail (only while moving, so a still ball leaves no smear).
  if (speed > 60) {
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 14) ball.trail.shift();
  } else if (ball.trail.length > 0) {
    ball.trail.shift();
  }

  const r = TUNE.ballRadius;
  const left = PITCH.x;
  const right = PITCH.x + PITCH.w;
  const top = PITCH.y;
  const bottom = PITCH.y + PITCH.h;

  // Post collisions: the two posts of each goal are small circles.
  for (const side of ['left', 'right']) {
    for (const post of goalMouth(side).posts) {
      const dx = ball.x - post.x;
      const dy = ball.y - post.y;
      const d = Math.hypot(dx, dy);
      const min = r + TUNE.postRadius;
      if (d > 0.01 && d < min && ball.z < CROSSBAR_Z) {
        const nx = dx / d;
        const ny = dy / d;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
          ball.vx *= 0.82;
          ball.vy *= 0.82;
          ball.x = post.x + nx * min;
          ball.y = post.y + ny * min;
          events.post = true;
        }
      }
    }
  }

  // Goal lines: inside the mouth and under the bar is a goal; over the bar
  // is a miss. Outside the mouth the line is a wall, unless the ball is
  // already past it (then it is out).
  const inMouth = ball.y > PITCH_CY - PITCH.goalHalf && ball.y < PITCH_CY + PITCH.goalHalf;
  if (ball.x < left - r) {
    if (inMouth && ball.z < CROSSBAR_Z) events.goal = 'left';
    else if (inMouth && ball.z >= CROSSBAR_Z) events.overBar = true;
    else events.out = 'left';
    if (events.goal) return events;
    if (events.out) {
      ball.x = left - r;
      ball.vx = Math.abs(ball.vx) * 0.4;
      return events;
    }
    if (events.overBar) {
      ball.x = left - r;
      ball.vx = Math.abs(ball.vx) * 0.3;
      events.out = 'left';
      return events;
    }
  }
  if (ball.x > right + r) {
    if (inMouth && ball.z < CROSSBAR_Z) events.goal = 'right';
    else if (inMouth && ball.z >= CROSSBAR_Z) events.overBar = true;
    else events.out = 'right';
    if (events.goal) return events;
    if (events.out) {
      ball.x = right + r;
      ball.vx = -Math.abs(ball.vx) * 0.4;
      return events;
    }
    if (events.overBar) {
      ball.x = right + r;
      ball.vx = -Math.abs(ball.vx) * 0.3;
      events.out = 'right';
      return events;
    }
  }

  // Touchlines: bounce back with a little energy kept, then report out so
  // the match layer can award the throw-in from the crossing point.
  if (ball.y < top + r) {
    ball.y = top + r;
    if (ball.vy < 0) ball.vy = -ball.vy * 0.45;
    if (Math.abs(ball.vy) < 30) events.out = 'top';
  }
  if (ball.y > bottom - r) {
    ball.y = bottom - r;
    if (ball.vy > 0) ball.vy = -ball.vy * 0.45;
    if (Math.abs(ball.vy) < 30) events.out = 'bottom';
  }
  return events;
}

// A ball is loose when no one carries it and it is barely moving.
export function ballIsSettled(ball) {
  return Math.hypot(ball.vx, ball.vy) < 25 && ball.z === 0;
}
