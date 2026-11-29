/* VOID PULSE — decoration pass for the official levels.
 * Adds only non-colliding decoration objects (and recolours wall interiors), so
 * gameplay verified by tools/check-levels.js is untouched. Everything placed here is
 * an ordinary editor object: open a level in the editor to see / change it.
 */
(function (G) {
  'use strict';
  const VP = G.VP;
  const T = VP.TYPES;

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

  const THEMES = {
    nebula: {
      seed: 5, bg: ['d_planet', 'd_nebula', 'd_ring', 'd_star', 'd_moon', 'd_orbit'], bgCols: [4, 5, 6, 1], inner: ['d_diamond', 'd_star'],
      title: 'NEBULA DRIFT', sub: 'hold to jump · good luck',
    },
    horizon: {
      seed: 9, bg: ['d_bhole', 'd_nebula', 'd_ring', 'd_planet', 'd_orbit'], bgCols: [1, 4, 6, 5], inner: ['d_diamond', 'd_crystal'],
      title: 'EVENT HORIZON', sub: 'nothing escapes',
    },
    singularity: {
      seed: 13, bg: ['d_gear', 'd_ring', 'd_orbit', 'd_nebula', 'd_bhole', 'd_crystal'], bgCols: [1, 4, 5, 6], inner: ['d_gear', 'd_diamond'],
      title: 'SINGULARITY', sub: 'every mode · no mercy',
    },
    requiem: {
      seed: 21, bg: ['d_skull', 'd_bhole', 'd_shard', 'd_bolt', 'd_nebula', 'd_ring'], bgCols: [1, 6, 4, 8], inner: ['d_shard', 'd_skull'],
      title: 'REQUIEM', sub: 'for those who never made it',
    },
  };

  VP.decorate = function (L) {
    const th = THEMES[L.id];
    if (!th || L._decorated) return L;
    L._decorated = true;
    const r = rng(th.seed);
    const pick = (a) => a[Math.floor(r() * a.length)];
    const objs = L.objs;
    const add = (t, x, y, p) => { const o = Object.assign({ t, x, y, z: -1 }, p || {}); objs.push(o); return o; };
    const key = (x, y) => x + ',' + y;
    const solid = new Set();
    const busy = new Set();
    for (const o of objs) {
      const t = T[o.t];
      if (!t || t.cat === 'deco' || t.cat === 'trigger') continue;
      const cx = Math.floor(o.x), cy = Math.floor(o.y);
      if (o.t === 'block') solid.add(key(cx, cy));
      busy.add(key(cx, cy));
      if (t.cat === 'portal' || t.cat === 'orb') { busy.add(key(cx, cy + 1)); busy.add(key(cx, cy - 1)); }
      if (t.cat === 'hazard' && (o.s || 1) > 1) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) busy.add(key(cx + dx, cy + dy));
    }
    const isS = (x, y) => solid.has(key(x, y));
    const len = L.len || 600;

    // 1) wall interiors: darker channel + embedded pulsing lights
    let k = 0;
    for (const o of objs) {
      if (o.t !== 'block') continue;
      const cx = Math.floor(o.x), cy = Math.floor(o.y);
      if (isS(cx + 1, cy) && isS(cx - 1, cy) && isS(cx, cy + 1) && isS(cx, cy - 1)) {
        o.c = 3;
        const deep = isS(cx + 1, cy + 1) && isS(cx - 1, cy - 1) && isS(cx + 1, cy - 1) && isS(cx - 1, cy + 1) && isS(cx + 2, cy) && isS(cx - 2, cy);
        if (deep && ++k % 7 === 0) add(pick(th.inner), cx + 0.5, cy + 0.5, { z: 1, s: 0.55, c: 1, a: 'pulse', al: 0.85 });
        else if (deep && k % 11 === 3) o.t = 'grid';
      }
    }

    // 2) light pillars under floating platforms
    for (const o of objs) {
      if (o.t !== 'block' && o.t !== 'grid') continue;
      const cx = Math.floor(o.x), cy = Math.floor(o.y);
      if (cy < 1 || isS(cx, cy - 1) || busy.has(key(cx, cy - 1))) continue;
      if (cy > 6) continue;
      let y = cy - 1;
      let ok = true;
      for (; y >= 0; y--) if (busy.has(key(cx, y))) { ok = false; break; }
      if (!ok) continue; // only over open ground, never across corridors
      for (let yy = cy - 1; yy > y; yy--) add('d_pillar', cx + 0.5, yy + 0.5, { z: -1, c: 1, al: 0.55 });
    }

    // 3) hanging chains under ceilings (cube sections only: rows 5-7)
    for (const o of objs) {
      if (o.t !== 'block') continue;
      const cx = Math.floor(o.x), cy = Math.floor(o.y);
      if (cy < 5 || cy > 7 || isS(cx, cy - 1) || busy.has(key(cx, cy - 1)) || busy.has(key(cx, cy - 2))) continue;
      if (cx % 6 !== 0) continue;
      add('d_chain', cx + 0.5, cy - 0.5, { z: -1, c: 2, al: 0.6, a: 'sway', as: 0.6 });
    }

    // 4) background set pieces every ~22 blocks
    for (let x = 30; x < len - 10; x += 16 + r() * 14) {
      const t = pick(th.bg);
      const big = t === 'd_bhole' || t === 'd_planet' || t === 'd_nebula';
      const s = big ? 1.6 + r() * 2.6 : 1 + r() * 1.6;
      const y = 7 + r() * 7;
      const anim = t === 'd_gear' || t === 'd_ring' ? (r() < 0.5 ? 'spin' : 'spinr') : t === 'd_star' || t === 'd_skull' ? 'pulse' : t === 'd_shard' || t === 'd_crystal' ? 'float' : t === 'd_bolt' ? 'blink' : big ? 'breathe' : 'float';
      add(t, x, y, { z: -2, s, c: pick(th.bgCols), a: anim, as: 0.3 + r() * 0.6, al: t === 'd_bhole' ? 0.7 : 0.45 + r() * 0.3 });
      if (r() < 0.45) add('d_star', x + 3 + r() * 6, 4 + r() * 10, { z: -2, s: 0.35 + r() * 0.4, c: 2, a: 'blink', al: 0.5 });
    }

    // 5) ground sparks + equalizers in empty stretches
    for (let x = 20; x < len; x += 9) {
      const cx = Math.floor(x);
      let free = true;
      for (let dx = -1; dx <= 1; dx++) for (let dy = 0; dy <= 2; dy++) if (busy.has(key(cx + dx, dy)) || isS(cx + dx, dy)) free = false;
      if (!free) continue;
      if (r() < 0.35) add('d_eq', cx + 0.5, 0.5, { z: -1, s: 0.9, c: 4, al: 0.6 });
      else if (r() < 0.5) add('d_spark', cx + 0.5, 1.2, { z: -1, s: 1, c: pick(th.bgCols) });
    }

    // 6) title card + arrows at the start
    add('d_text', 17, 7.4, { z: -1, txt: th.title, s: 1.6, c: 1 });
    add('d_text', 17, 6.2, { z: -1, txt: th.sub, s: 0.7, c: 2, al: 0.8 });
    add('d_line', 17, 5.4, { z: -1, s: 1.2, c: 1 });
    for (let i = 0; i < 3; i++) add('d_arrow', 9 + i * 1.2, 1.5, { z: -1, c: 2, a: 'blink', s: 0.8 });

    // 7) per-level set pieces
    if (L.id === 'horizon') {
      add('d_bhole', 120, 9, { z: -2, s: 6, c: 1, al: 0.9 });
      add('d_bhole', 460, 11, { z: -2, s: 5, c: 6, al: 0.8 });
      add('d_text', 0.5 * len, 12, { z: -2, txt: 'POINT OF NO RETURN', s: 1.2, c: 4, al: 0.5 });
    }
    if (L.id === 'singularity') {
      add('d_bhole', len - 60, 10, { z: -2, s: 7, c: 4, al: 0.9 });
      for (let i = 0; i < 6; i++) add('d_orbit', 200 + i * 90, 11, { z: -2, s: 2.4, c: 1, a: 'spin', as: 0.3, al: 0.5 });
    }
    if (L.id === 'requiem') {
      add('d_bhole', len - 70, 9, { z: -2, s: 9, c: 1, al: 1 });
      add('d_skull', 60, 10, { z: -2, s: 3, c: 1, a: 'pulse', al: 0.6 });
      add('d_text', len - 70, 15.5, { z: -2, txt: 'R E Q U I E M', s: 1.6, c: 1, al: 0.6 });
      for (let x = 80; x < len; x += 37) add('d_bolt', x, 13, { z: -2, s: 2, c: 4, a: 'blink', al: 0.5 });
    }
    if (L.id === 'nebula') {
      add('d_planet', 90, 10, { z: -2, s: 3.2, c: 4, a: 'breathe', as: 0.3, al: 0.75 });
      add('d_moon', 330, 12, { z: -2, s: 2, c: 5, al: 0.7 });
    }
    return L;
  };

  (VP.LEVELS || []).forEach(VP.decorate);
})(typeof window !== 'undefined' ? window : globalThis);
