/* Breadth-first "bot" that proves a level can be completed with the real physics.
 * Usage (Node):  const { solve } = require('./solver'); solve(level, { k: 6 })
 * It tries hold / release every `k` ticks (k=6 -> 25 ms decisions) and keeps
 * a de-duplicated frontier of reachable player states.
 */
const VP = require('../js/engine.js');

function keyOf(s) {
  return (
    s.mode + '|' + s.gs + '|' + s.speed + '|' + (s.mini ? 1 : 0) + '|' + (s.onG ? 1 : 0) + '|' + (s.buf ? 1 : 0) + '|' + (s.ph ? 1 : 0) +
    '|' + Math.round(s.y * 30) + '|' + Math.round(s.vy * 3) + '|' + Math.round(s.x * 8) + '|' + (s.rh > 0 ? Math.round(s.rh * 60) : 0) +
    '|' + s.b0 + '|' + (isFinite(s.b1) ? s.b1 : 'i') + '|' + (s.used.length ? s.used[s.used.length - 1] : -1)
  );
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function thin(nodes, cap, r) {
  // keep diversity: one node per coarse cell first, then random fill
  const seen = new Map();
  const rest = [];
  for (const n of nodes) {
    const s = n.st;
    const k = s.mode + s.gs + '|' + Math.round(s.y * 6) + '|' + Math.round(s.vy) + '|' + (s.onG ? 1 : 0) + (s.ph ? 1 : 0);
    if (!seen.has(k)) seen.set(k, n);
    else rest.push(n);
  }
  let out = [...seen.values()];
  if (out.length > cap) {
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out.slice(0, cap);
  }
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return out.concat(rest.slice(0, cap - out.length));
}

function solve(lvl, opt = {}) {
  const C = VP.compile(lvl);
  const K = opt.k || 6;
  const CAP = opt.cap || 1500;
  const r = rng(opt.seed || 7);
  let frontier = [{ st: VP.newState(C, opt.start), par: null, h: 0 }];
  let maxX = frontier[0].st.x;
  let minF = Infinity, minFx = 0;
  let deathX = null;
  let best = frontier[0];
  while (frontier.length) {
    const next = new Map();
    for (const n of frontier) {
      for (let h = 0; h < 2; h++) {
        const s = VP.clone(n.st);
        let dead = false;
        for (let t = 0; t < K; t++) {
          VP.step(s, h === 1, C);
          if (s.dead) { dead = true; break; }
          if (s.won) break;
        }
        if (dead) { if (deathX === null || s.x > deathX) deathX = s.x; continue; }
        const node = { st: s, par: n, h };
        if (s.won) return { ok: true, node, K, C, minF, minFx };
        const key = keyOf(s);
        if (!next.has(key)) next.set(key, node);
      }
    }
    frontier = [...next.values()];
    if (frontier.length > CAP) frontier = thin(frontier, CAP, r);
    let fx = -Infinity;
    for (const n of frontier) if (n.st.x > fx) { fx = n.st.x; if (fx > best.st.x) best = n; }
    if (frontier.length && fx > maxX) maxX = fx;
    if (frontier.length && frontier.length < minF && fx > 20) { minF = frontier.length; minFx = fx; }
  }
  return { ok: false, maxX, K, C, deathX, node: best };
}

// Turn a solution into a list of hold flags per decision.
function pathOf(res) {
  const hs = [];
  for (let n = res.node; n && n.par; n = n.par) hs.push(n.h);
  return hs.reverse();
}

// Replay a decision path with random timing jitter (ticks) and report survival rate.
function jitterTest(lvl, res, jit, trials, seed) {
  const C = res.C;
  const hs = pathOf(res);
  const K = res.K;
  // toggle ticks
  const toggles = [];
  let prev = 0;
  hs.forEach((h, i) => { if (h !== prev) { toggles.push(i * K); prev = h; } });
  const r = rng(seed || 3);
  let ok = 0;
  const deaths = [];
  for (let t = 0; t < trials; t++) {
    const tg = toggles.map((x) => x + Math.round((r() * 2 - 1) * jit));
    for (let i = 1; i < tg.length; i++) if (tg[i] <= tg[i - 1]) tg[i] = tg[i - 1] + 1;
    const st = VP.newState(C);
    let hold = false, ti = 0;
    for (let tick = 0; tick < 200000; tick++) {
      while (ti < tg.length && tg[ti] <= tick) { hold = !hold; ti++; }
      VP.step(st, hold, C);
      if (st.dead) { deaths.push(Math.round(st.x)); break; }
      if (st.won) { ok++; break; }
    }
  }
  return { rate: ok / trials, deaths };
}

// Replay a decision path and return [x, y] samples (one per tick).
function trace(res, start) {
  const hs = pathOf(res);
  const st = VP.newState(res.C, start);
  const pts = [];
  for (const h of hs) for (let t = 0; t < res.K; t++) { VP.step(st, h === 1, res.C); pts.push([st.x, st.y, h]); if (st.dead || st.won) return pts; }
  return pts;
}

module.exports = { solve, pathOf, jitterTest, trace };
