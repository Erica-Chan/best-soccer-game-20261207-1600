// Everything the eye sees: the arena and its crowd, the striped pitch with
// its marked areas, the two kits, the ball with its trail and shadow, and
// every screen — scoreboard, ticker, title, banners and the full-time
// result. Pure drawing: it reads state and never changes it (except for
// the one-time crowd layout it caches on the state).

import {
  DIFFICULTY,
  MATCH_SECONDS,
  OVERTIME_LABEL,
  PITCH,
  PITCH_CX,
  PITCH_CY,
  TEAMS,
  TUNE,
  VIEW_H,
  VIEW_W,
} from './config.js';
import { isTired } from './players.js';

const GK_SHIRT = ['#8b5cf6', '#06b6d4'];
const BOARDS = ['HARBOUR CUP', 'PIER 9 BREWERY', 'LIGHTHOUSE SPORTS', 'NORTH PIER FERRY CO.', 'HARBOUR CUP', 'GULL & ANCHOR CAFE'];

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---- crowd ---------------------------------------------------------------

function crowdDots(state) {
  if (state._crowdDots) return state._crowdDots;
  const rng = state.rng;
  const dots = [];
  const palette = ['#e8e4d8', '#d8d2c0', '#c9b8a3', '#9fb4c7', '#e0a899', '#b9c4a3', '#d9c27a', '#8fa3b8', '#e6e6e6', '#c77b58'];
  const bands = [
    { x0: 8, y0: 8, x1: VIEW_W - 8, y1: PITCH.y - 34 }, // top stand
    { x0: 8, y0: PITCH.y + PITCH.h + 34, x1: VIEW_W - 8, y1: VIEW_H - 8 }, // bottom stand
    { x0: 8, y0: PITCH.y - 30, x1: PITCH.x - 34, y1: PITCH.y + PITCH.h + 30 }, // left stand
    { x0: PITCH.x + PITCH.w + 34, y0: PITCH.y - 30, x1: VIEW_W - 8, y1: PITCH.y + PITCH.h + 30 }, // right stand
  ];
  for (const b of bands) {
    for (let y = b.y0 + 4; y < b.y1 - 2; y += 11) {
      for (let x = b.x0 + 4; x < b.x1 - 2; x += 10) {
        if (rng.chance(0.16)) continue; // empty seats
        dots.push({
          x: x + rng.range(-2, 2),
          y: y + rng.range(-2, 2),
          r: rng.range(2.4, 3.6),
          color: rng.pick(palette),
          phase: rng.range(0, Math.PI * 2),
        });
      }
    }
  }
  state._crowdDots = dots;
  return dots;
}

function drawCrowd(ctx, state) {
  const dots = crowdDots(state);
  const wave = state.crowd;
  const t = state.elapsed;
  for (const d of dots) {
    const jump = Math.max(0, Math.sin(t * 5 + d.x * 0.02 + d.phase)) * wave * 4;
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.arc(d.x, d.y - jump, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBoards(ctx) {
  const texts = BOARDS;
  const yTop = PITCH.y - 26;
  const yBot = PITCH.y + PITCH.h + 8;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < texts.length; i++) {
    const x = PITCH.x + (i + 0.5) * (PITCH.w / texts.length);
    ctx.fillStyle = i % 2 === 0 ? '#123a4d' : '#0d2f3f';
    ctx.fillRect(x - PITCH.w / texts.length / 2 + 2, yTop, PITCH.w / texts.length - 4, 16);
    ctx.fillRect(x - PITCH.w / texts.length / 2 + 2, yBot, PITCH.w / texts.length - 4, 16);
    ctx.fillStyle = '#cfe8ef';
    ctx.fillText(texts[i], x, yTop + 8);
    ctx.fillText(texts[i], x, yBot + 8);
  }
}

// ---- pitch -----------------------------------------------------------------

function drawPitch(ctx) {
  // Stripes.
  const stripes = 11;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e4f' : '#2a8f47';
    ctx.fillRect(PITCH.x + (i * PITCH.w) / stripes, PITCH.y, PITCH.w / stripes + 1, PITCH.h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = PITCH.lineWidth;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  // Halfway line and centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(PITCH_CX, PITCH.y);
  ctx.lineTo(PITCH_CX, PITCH.y + PITCH.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes and six-yard boxes, both ends.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(x0, x0 + dir * 168), PITCH_CY - 132, 168, 264);
    ctx.strokeRect(Math.min(x0, x0 + dir * 68), PITCH_CY - 76, 68, 152);
    // Penalty spot.
    ctx.beginPath();
    ctx.arc(x0 + dir * 118, PITCH_CY, 4, 0, Math.PI * 2);
    ctx.fill();
    // Corner arcs.
    for (const cy of [PITCH.y, PITCH.y + PITCH.h]) {
      ctx.beginPath();
      ctx.arc(x0, cy, 18, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawGoals(ctx) {
  for (const side of ['left', 'right']) {
    const gx = side === 'left' ? PITCH.x : PITCH.x + PITCH.w;
    const dir = side === 'left' ? -1 : 1;
    const top = PITCH_CY - PITCH.goalHalf;
    const h = PITCH.goalHalf * 2;
    // Net box.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(Math.min(gx, gx + dir * PITCH.goalDepth), top, PITCH.goalDepth, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(gx + dir * ((i * PITCH.goalDepth) / 5), top);
      ctx.lineTo(gx + dir * ((i * PITCH.goalDepth) / 5), top + h);
      ctx.stroke();
    }
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(Math.min(gx, gx + dir * PITCH.goalDepth), top + (i * h) / 6);
      ctx.lineTo(Math.max(gx, gx + dir * PITCH.goalDepth), top + (i * h) / 6);
      ctx.stroke();
    }
    // Frame and posts.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(gx, top);
    ctx.lineTo(gx + dir * PITCH.goalDepth, top);
    ctx.lineTo(gx + dir * PITCH.goalDepth, top + h);
    ctx.lineTo(gx, top + h);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(gx, top, 5, 0, Math.PI * 2);
    ctx.arc(gx, top + h, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---- players and ball ---------------------------------------------------------

function drawPlayer(ctx, state, p) {
  const team = TEAMS[p.team];
  const shirt = p.role === 'GK' ? GK_SHIRT[p.team] : team.shirt;
  const controlled = state.controlled === p;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 12, 12, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Controlled-player ring and arrow.
  if (controlled && (state.phase === 'play' || state.phase === 'kickoff' || state.phase === 'restart')) {
    ctx.strokeStyle = '#ffd94a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, TUNE.playerRadius + 5, 0, Math.PI * 2);
    ctx.stroke();
    const bob = Math.sin(state.elapsed * 6) * 3;
    ctx.fillStyle = '#ffd94a';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 30 + bob);
    ctx.lineTo(p.x - 7, p.y - 40 + bob);
    ctx.lineTo(p.x + 7, p.y - 40 + bob);
    ctx.closePath();
    ctx.fill();
  }
  // Body: shirt with trim, head, number.
  const stretch = p.dive > 0 ? 1.5 : 1;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.dive > 0) ctx.rotate(p.diveVx !== 0 || p.diveVy !== 0 ? Math.atan2(p.diveVy, p.diveVx) : 0);
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.arc(0, 0, TUNE.playerRadius * stretch, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, TUNE.playerRadius * stretch, 0, Math.PI * 2);
  ctx.stroke();
  // Head.
  ctx.fillStyle = team.skin[p.idx];
  ctx.beginPath();
  ctx.arc(p.face * 4, -4, 6.5, 0, Math.PI * 2);
  ctx.fill();
  // Shirt number.
  ctx.fillStyle = p.role === 'GK' ? '#ffffff' : team.trim;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.number), 0, 3);
  ctx.restore();
  // Stamina bar under the controlled player.
  if (controlled && (state.phase === 'play' || state.phase === 'kickoff' || state.phase === 'restart')) {
    const w = 34;
    const frac = p.stamina / TUNE.staminaMax;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(ctx, p.x - w / 2, p.y + 20, w, 5, 2.5);
    ctx.fill();
    ctx.fillStyle = isTired(p) ? '#ff5a5a' : frac < 0.5 ? '#ffd94a' : '#7ee787';
    roundRect(ctx, p.x - w / 2, p.y + 20, w * frac, 5, 2.5);
    ctx.fill();
  }
}

function drawBall(ctx, state) {
  const ball = state.ball;
  // Motion trail.
  for (let i = 0; i < ball.trail.length; i++) {
    const t = ball.trail[i];
    const f = i / ball.trail.length;
    ctx.fillStyle = `rgba(255,255,255,${0.05 + f * 0.3})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y, 3 + f * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Shadow shrinks as the ball rises; the ball itself grows.
  const z = ball.z;
  const scale = 1 + z * 0.004;
  ctx.fillStyle = `rgba(0,0,0,${Math.max(0.1, 0.3 - z * 0.003)})`;
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 6, 9, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  const r = TUNE.ballRadius * scale;
  const by = ball.y - z * 0.55;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ball.x, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#22303a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(ball.x, by, r, 0, Math.PI * 2);
  ctx.stroke();
  // Pentagon marks, rotating with the ball's spin.
  ctx.fillStyle = '#22303a';
  for (let i = 0; i < 5; i++) {
    const a = ball.spin + (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.arc(ball.x + Math.cos(a) * r * 0.55, by + Math.sin(a) * r * 0.55, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(ball.x, by, 2.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
}

// ---- HUD ---------------------------------------------------------------------

function drawScoreboard(ctx, state) {
  const w = 470;
  const x = (VIEW_W - w) / 2;
  const y = 10;
  ctx.fillStyle = 'rgba(8,20,28,0.88)';
  roundRect(ctx, x, y, w, 52, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, 52, 10);
  ctx.stroke();
  ctx.textBaseline = 'middle';
  // Team colours.
  ctx.fillStyle = TEAMS[0].shirt;
  ctx.fillRect(x + 12, y + 10, 10, 32);
  ctx.fillStyle = TEAMS[1].shirt;
  ctx.fillRect(x + w - 22, y + 10, 10, 32);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${TEAMS[0].short}  ${state.score[0]}  —  ${state.score[1]}  ${TEAMS[1].short}`, VIEW_W / 2, y + 20);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = state.overtime ? '#ff8a7a' : '#cfe8ef';
  const clockText = state.mode === 'shootout'
    ? `PENALTIES · ROUND ${state.shootout ? state.shootout.round : 1}`
    : state.overtime
      ? `${OVERTIME_LABEL} · ${formatClock(state.timeLeft)}`
      : `${formatClock(state.timeLeft)} · ${TEAMS[0].name} vs ${TEAMS[1].name}`;
  ctx.fillText(clockText, VIEW_W / 2, y + 42);
}

function drawTicker(ctx, state) {
  const y = VIEW_H - 26;
  ctx.fillStyle = 'rgba(8,20,28,0.85)';
  ctx.fillRect(0, y - 14, VIEW_W, 30);
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('▸ COMMENTARY', 16, y);
  ctx.fillStyle = '#eaf6fa';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(state.ticker.current, 140, y);
}

function drawHints(ctx, state) {
  const hints = 'WASD move · SPACE shoot (hold to charge) · X pass · SHIFT sprint · P pause · R restart · M mute';
  ctx.font = '12px system-ui, sans-serif';
  const w = ctx.measureText(hints).width + 20;
  const y = VIEW_H - 52;
  ctx.fillStyle = 'rgba(8,20,28,0.72)';
  roundRect(ctx, VIEW_W - 14 - w, y - 11, w, 22, 8);
  ctx.fill();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(234,246,250,0.85)';
  ctx.fillText(hints, VIEW_W - 24, y);
  // Charge bar while winding up a shot.
  if (state.charging && state.carrier === state.controlled) {
    const w = 220;
    const x = (VIEW_W - w) / 2;
    const y = VIEW_H - 92;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    roundRect(ctx, x - 6, y - 6, w + 12, 26, 8);
    ctx.fill();
    ctx.fillStyle = '#22303a';
    roundRect(ctx, x, y, w, 14, 7);
    ctx.fill();
    const frac = state.charge;
    ctx.fillStyle = frac > 0.66 ? '#ff5a5a' : frac > 0.33 ? '#ffd94a' : '#7ee787';
    roundRect(ctx, x, y, w * frac, 14, 7);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SHOT POWER', VIEW_W / 2, y + 7);
  }
}

function drawBanner(ctx, state) {
  if (!state.banner) return;
  const b = state.banner;
  const cx = VIEW_W / 2;
  const cy = 300;
  ctx.save();
  ctx.globalAlpha = Math.min(1, b.t * 2);
  ctx.fillStyle = 'rgba(8,20,28,0.82)';
  roundRect(ctx, cx - 330, cy - 64, 660, 128, 16);
  ctx.fill();
  ctx.strokeStyle = '#ffd94a';
  ctx.lineWidth = 3;
  roundRect(ctx, cx - 330, cy - 64, 660, 128, 16);
  ctx.stroke();
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(b.text, cx, cy - 16);
  ctx.fillStyle = '#ffffff';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText(b.sub, cx, cy + 34);
  ctx.restore();
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(4,10,14,0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 10);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('Press P to resume · R to restart the match', VIEW_W / 2, VIEW_H / 2 + 30);
}

// ---- title and result screens ------------------------------------------------

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(4,12,18,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const cx = VIEW_W / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('★  THE 5-A-SIDE ARCADE CUP  ★', cx, 108);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillText('HARBOUR CUP', cx, 178);
  ctx.fillStyle = '#9fd8e8';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Harbour Lights FC  vs  North Pier United', cx, 232);
  // Difficulty selector.
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8ef';
  ctx.fillText('DIFFICULTY — press 1 / 2 / 3', cx, 292);
  const keys = ['amateur', 'pro', 'world'];
  keys.forEach((k, i) => {
    const w = 190;
    const x = cx - 300 + i * 205;
    const y = 312;
    const active = state.difficulty === k;
    ctx.fillStyle = active ? '#ffd94a' : 'rgba(255,255,255,0.1)';
    roundRect(ctx, x, y, w, 44, 10);
    ctx.fill();
    ctx.strokeStyle = active ? '#ffd94a' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, 44, 10);
    ctx.stroke();
    ctx.fillStyle = active ? '#1a2b33' : '#ffffff';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(`${i + 1} · ${DIFFICULTY[k].label}`, x + w / 2, y + 22);
  });
  // Controls.
  ctx.fillStyle = '#eaf6fa';
  ctx.font = '16px system-ui, sans-serif';
  const lines = [
    'WASD / Arrows — move your player (auto-switches to the one nearest the ball)',
    'SPACE — hold to charge a shot, release to shoot (aim with the mouse)',
    'X — pass to the best teammate · Click — shoot at the cursor · SHIFT — sprint (uses stamina)',
    'P — pause · R — restart · M — mute',
  ];
  lines.forEach((line, i) => ctx.fillText(line, cx, 408 + i * 26));
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('ENTER — Kick off (3:00 match)      S — Penalty shootout', cx, 556);
  ctx.fillStyle = 'rgba(234,246,250,0.65)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('Golden-goal overtime if it is level at full time · Original teams, art and sounds', cx, 606);
}

function drawResult(ctx, state) {
  const r = state.result;
  ctx.fillStyle = 'rgba(4,12,18,0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const cx = VIEW_W / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const title = r.winner === 0
    ? 'HARBOUR LIGHTS WIN THE CUP!'
    : r.winner === 1
      ? 'NORTH PIER WIN THE CUP!'
      : 'ALL SQUARE — HONOURS SHARED';
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(title, cx, 130);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText(`${TEAMS[0].short} ${r.score[0]} — ${r.score[1]} ${TEAMS[1].short}`, cx, 205);
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillStyle = '#9fd8e8';
  ctx.fillText(
    r.reason === 'golden-goal' ? 'Decided by a golden goal in overtime'
      : r.reason === 'shootout' ? `Decided on penalties — ${r.shootout.home} : ${r.shootout.away}`
        : `Full time after ${Math.floor(MATCH_SECONDS / 60)}:00 of Harbour Cup football`,
    cx, 258,
  );
  // Stats panel.
  const px = cx - 300;
  const py = 300;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  roundRect(ctx, px, py, 600, 190, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  roundRect(ctx, px, py, 600, 190, 14);
  ctx.stroke();
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8ef';
  ctx.fillText('MATCH STATS', cx, py + 24);
  const rows = [
    ['Best player', `${r.bestPlayer}  (${r.bestGoals} goal${r.bestGoals === 1 ? '' : 's'})`],
    ['Shots', `${r.shots[0]}  —  ${r.shots[1]}`],
    ['Saves', `${r.saves[0]}  —  ${r.saves[1]}`],
    ['Possession', `${r.possession[0]}%  —  ${r.possession[1]}%`],
  ];
  ctx.font = '17px system-ui, sans-serif';
  rows.forEach((row, i) => {
    const y = py + 58 + i * 32;
    ctx.fillStyle = '#9fd8e8';
    ctx.textAlign = 'left';
    ctx.fillText(row[0], px + 36, y);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'right';
    ctx.fillText(row[1], px + 564, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('ENTER — Play again      T — Back to title', cx, 540);
}

function drawShootoutHud(ctx, state) {
  const so = state.shootout;
  if (!so) return;
  const cx = VIEW_W / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(8,20,28,0.85)';
  roundRect(ctx, cx - 260, 76, 520, 44, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px system-ui, sans-serif';
  const turnText = so.stage === 'aim'
    ? so.turn === 0
      ? 'YOUR KICK — aim with the mouse, hold SPACE, release to shoot'
      : 'THEIR KICK — move the mouse to place your keeper, then watch'
    : so.stage === 'flight'
      ? '...'
      : so.outcome === 'GOAL'
        ? 'GOAL!'
        : 'SAVED!';
  ctx.fillText(turnText, cx, 98);
  // Kick tally: five dots a side.
  for (let t = 0; t < 2; t++) {
    const taken = t === 0 ? so.homeTaken : so.awayTaken;
    const scored = t === 0 ? so.homeScored : so.awayScored;
    const x0 = cx + (t === 0 ? -240 : 120);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i < taken ? (i < scored ? '#7ee787' : '#ff5a5a') : 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.arc(x0 + i * 22, 140, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---- the frame ------------------------------------------------------------------

export function drawGame(ctx, state) {
  ctx.save();
  if (state.shake > 0) {
    ctx.translate(
      (Math.random() - 0.5) * state.shake,
      (Math.random() - 0.5) * state.shake,
    );
  }
  // Arena background.
  ctx.fillStyle = '#0b1c26';
  ctx.fillRect(-20, -20, VIEW_W + 40, VIEW_H + 40);
  drawCrowd(ctx, state);
  drawBoards(ctx);
  drawPitch(ctx);
  drawGoals(ctx);
  // Players, deepest first.
  const all = [...state.squads[0], ...state.squads[1]].sort((a, b) => a.y - b.y);
  for (const p of all) drawPlayer(ctx, state, p);
  drawBall(ctx, state);
  drawParticles(ctx, state);
  ctx.restore();

  drawScoreboard(ctx, state);
  if (state.mode === 'shootout' && state.phase === 'shootout') drawShootoutHud(ctx, state);
  drawTicker(ctx, state);
  if (state.phase !== 'title' && state.phase !== 'fulltime') drawHints(ctx, state);
  if (state.banner) drawBanner(ctx, state);
  if (state.phase === 'title') drawTitle(ctx, state);
  if (state.phase === 'fulltime' && state.result) drawResult(ctx, state);
  if (state.paused) drawPaused(ctx);
}
