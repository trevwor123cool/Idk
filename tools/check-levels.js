#!/usr/bin/env node
/* Verifies every official level can be beaten with the game's real physics.
 *   node tools/check-levels.js            # all levels
 *   node tools/check-levels.js 2 --k 8    # only level 2, 33 ms decisions
 */
const VP = require('../js/engine.js');
require('../js/builder.js');
require('../js/levels.js');
require('../js/decor.js');
const { solve, jitterTest } = require('./solver.js');

const args = process.argv.slice(2);
const kIdx = args.indexOf('--k');
const K = kIdx >= 0 ? +args[kIdx + 1] : null;
const only = args.filter((a, i) => /^\d+$/.test(a) && args[i - 1] !== '--k').map(Number);
const jit = args.includes('--jitter');

let fail = 0;
VP.LEVELS.forEach((lvl, i) => {
  if (only.length && !only.includes(i + 1)) return;
  const k = K || lvl.checkK || 6;
  const t0 = Date.now();
  const res = solve(lvl, { k });
  const ms = Date.now() - t0;
  const n = lvl.objs.length;
  if (res.ok) {
    let extra = '';
    if (jit) {
      const j = jitterTest(lvl, res, 2, 40);
      extra = ` jitter±2t ok ${(j.rate * 100).toFixed(0)}% deaths@${j.deaths.slice(0, 8).join(',')}`;
    }
    console.log(`PASS ${i + 1}. ${lvl.name} (k=${k}, ${n} objs, len ${lvl.len}) tightest frontier ${res.minF} @x${res.minFx.toFixed(0)} [${ms}ms]${extra}`);
  } else {
    fail++;
    console.log(`FAIL ${i + 1}. ${lvl.name} (k=${k}) stuck at x=${res.maxX.toFixed(1)} furthest death ${res.deathX && res.deathX.toFixed(1)} [${ms}ms]`);
  }
});
process.exit(fail ? 1 : 0);
