// Harbour Cup — game loop and wiring. Builds the match, reads the URL
// (?shot=… for the deterministic screenshot scenes, ?fast=1 for a short
// test match), and runs the frame loop: update, draw, clear the input
// edges. The loop never advances a frozen shot scene.

import { VIEW_H, VIEW_W } from './config.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createMatch, updateMatch } from './match.js';
import { drawGame } from './render.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const params = new URLSearchParams(window.location.search);
const seedParam = params.get('seed');
const seed = seedParam == null ? null : Number(seedParam) || 1;
const shot = params.get('shot');
const fast = params.get('fast') === '1';

const state = createMatch(seed, 'pro');
const input = createInput(canvas);
const audio = createAudio();

if (fast) state.fastMatch = true; // short match for playtesting only
if (shot) applyShot(state, shot);

// Debug / playtest handle: the browser tests read the live state here.
window.__harbour = state;
window.__harbourReady = false;
window.__harbourErrors = [];
window.addEventListener('error', (e) => window.__harbourErrors.push(String(e.message)));

let last = performance.now();
let frames = 0;

function frame(now) {
  const dt = Math.min(0.033, Math.max(0.001, (now - last) / 1000));
  last = now;
  frames += 1;
  if (!state.frozen) {
    updateMatch(state, input, audio, dt);
  }
  drawGame(ctx, state);
  input.endFrame();
  if (frames === 2) window.__harbourReady = true;
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
