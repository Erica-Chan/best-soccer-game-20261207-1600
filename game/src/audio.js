// All sound is synthesised with WebAudio — no audio files, no network.
// Kick thump, referee whistle, crowd noise and the goal horn are each a
// small node graph built on the fly. Everything is guarded so the game
// plays fine before the first user gesture (context resumes on input).

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let crowdSrc = null;
  let muted = false;
  let crowdLevel = 0; // 0 quiet .. 1 roaring

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
      startCrowdBed();
      return true;
    } catch {
      return false;
    }
  }

  // A looped, filtered noise bed that stands in for the crowd murmur.
  function startCrowdBed() {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    crowdSrc = ctx.createBufferSource();
    crowdSrc.buffer = buf;
    crowdSrc.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 480;
    filter.Q.value = 0.6;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.0;
    crowdSrc.connect(filter);
    filter.connect(crowdGain);
    crowdGain.connect(master);
    crowdSrc.start();
  }

  function setCrowd(level, dt) {
    crowdLevel = Math.max(0, Math.min(1, level));
    if (!ctx || !crowdGain) return;
    const target = muted ? 0 : 0.015 + crowdLevel * 0.11;
    crowdGain.gain.setTargetAtTime(target, ctx.currentTime, Math.max(0.05, dt));
  }

  function thump(freq, dur, vol, type) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.35), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noiseBurst(dur, vol, freq) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq || 900;
    filter.Q.value = 0.5;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t);
  }

  function tone(freq, dur, vol, type, when) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + (when || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'square';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    unlock() {
      ensure();
    },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.55;
      if (crowdGain) crowdGain.gain.value = m ? 0 : 0.015 + crowdLevel * 0.11;
    },
    isMuted() {
      return muted;
    },
    setCrowd,
    // A boot hitting the ball: low thump, harder when struck firmly.
    kick(power) {
      thump(150 + power * 60, 0.12, 0.25 + power * 0.45);
      noiseBurst(0.05, 0.08 + power * 0.1, 1400);
    },
    // A soft pass tick.
    pass() {
      thump(190, 0.07, 0.16);
    },
    // Bounce off a post.
    post() {
      tone(1240, 0.16, 0.14, 'triangle');
      tone(830, 0.2, 0.1, 'triangle', 0.02);
    },
    // Referee whistle: one blast, or three for full time.
    whistle(blasts) {
      const n = blasts || 1;
      for (let i = 0; i < n; i++) {
        tone(2350, 0.28, 0.16, 'square', i * 0.38);
        tone(2480, 0.28, 0.1, 'square', i * 0.38);
      }
    },
    // Goal horn: three rising sawtooth notes over the crowd roar.
    horn() {
      if (!ensure() || muted) return;
      [392, 523, 659].forEach((f, i) => tone(f, 0.5, 0.16, 'sawtooth', i * 0.14));
      noiseBurst(1.4, 0.5, 700);
    },
    // Crowd swell on a goal or a big save.
    cheer(big) {
      noiseBurst(big ? 1.8 : 0.9, big ? 0.55 : 0.3, 650);
      if (big) setCrowd(1, 0.1);
    },
    click() {
      thump(660, 0.05, 0.1, 'triangle');
    },
  };
}
