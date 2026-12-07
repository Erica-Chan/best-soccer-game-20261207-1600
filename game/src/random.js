// Seeded random numbers (mulberry32) so screenshot scenes and the crowd
// layout are reproducible from a single seed, while live play can seed
// from the clock. Every helper lives here; nothing else calls Math.random
// for gameplay.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  const next = mulberry32(seed);
  return {
    next,
    // Float in [min, max).
    range(min, max) {
      return min + next() * (max - min);
    },
    // Integer in [min, max] inclusive.
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
    // Pick one element of an array.
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    // True with probability p.
    chance(p) {
      return next() < p;
    },
    // -1 or 1.
    sign() {
      return next() < 0.5 ? -1 : 1;
    },
  };
}

// A time-based seed for live matches (not used by the deterministic shots).
export function timeSeed() {
  return (Date.now() % 2147483647) >>> 0;
}
