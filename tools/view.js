#!/usr/bin/env node
/* Debug view: node tools/view.js <level#> <x> [width]
 * Prints the level around x as ASCII and overlays the furthest bot trajectory (*).
 */
const VP = require('../js/engine.js');
require('../js/builder.js');
require('../js/levels.js');
const { solve, trace } = require('./solver.js');

const li = +process.argv[2] - 1;
const X = +process.argv[3];
const W = +(process.argv[4] || 70);
const lvl = VP.LEVELS[li];
const CH = {
  block: '#', brick: '$', tile: '&', grid: '+', slab: '-', spike: '^', sspike: 'i', saw: 'z', bhole: 'H', d_block: ':',
  orb_y: 'o', orb_p: 'p', orb_r: 'r', orb_b: 'b', orb_g: 'g', orb_k: 'k', pad_y: 'y', pad_p: 'j', pad_r: 'e', pad_b: 'u',
};
const x0 = Math.floor(X - 15), x1 = x0 + W;
let yMax = 12;
const grid = {};
for (const o of lvl.objs) {
  if (o.x < x0 || o.x >= x1) continue;
  const t = VP.TYPES[o.t];
  if (t.cat === 'deco' || t.cat === 'trigger') continue;
  let c = CH[o.t] || (t.cat === 'portal' ? o.t.replace('p_', '')[0].toUpperCase() : '?');
  if (o.t === 'spike') c = { 0: '^', 90: '>', 180: 'v', 270: '<' }[VP.norm90(o.r)];
  const cx = Math.floor(o.x), cy = Math.floor(o.y);
  grid[cx + ',' + cy] = c;
  yMax = Math.max(yMax, cy + 1);
}
// trajectory of the furthest reaching state
const res = solve(lvl, { k: +(process.env.K || lvl.checkK || 6), keepBest: true });
const path = {};
for (const [px, py, h] of trace(res)) path[Math.floor(px) + ',' + Math.floor(py)] = h ? '+' : '*';
for (let y = yMax; y >= -1; y--) {
  let line = (y + '').padStart(3) + ' ';
  for (let x = x0; x < x1; x++) line += y < 0 ? '=' : grid[x + ',' + y] || (path[x + ',' + y] || '.');
  console.log(line);
}
let ruler = '    ';
for (let x = x0; x < x1; x++) ruler += x % 10 === 0 ? '|' : ' ';
console.log(ruler);
console.log('    x0=' + x0 + '  result: ' + (res.ok ? 'PASS' : 'stuck at ' + res.maxX.toFixed(1) + ' furthest death ' + (res.deathX || 0).toFixed(1)));
