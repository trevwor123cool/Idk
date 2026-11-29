/* VOID PULSE — core simulation.
 * Shared by the browser game and the Node level checker (tools/check-levels.js),
 * so it must stay free of DOM access and must be fully deterministic.
 * World units: 1 = one grid block. Y points UP. Ground surface is y = 0.
 */
(function (G) {
  'use strict';
  const VP = (G.VP = G.VP || {});

  const DT = (VP.DT = 1 / 240);
  VP.SPEEDS = [8.4, 10.4, 12.9, 15.6, 19.2];
  VP.SPEED_NAMES = ['Slow', 'Normal', 'Fast', 'Faster', 'Fastest'];
  VP.MODES = ['cube', 'ship', 'ball', 'ufo', 'wave', 'robot', 'spider', 'swing'];
  // Modes that live inside a corridor (floor + ceiling), with corridor height.
  const BOUNDED = (VP.BOUNDED = { ship: 10, ball: 8, ufo: 10, wave: 10, spider: 9, swing: 10 });
  // Player outer hitbox half-size per mode (times 0.6 when mini).
  const HALF = (VP.HALF = { cube: 0.5, ship: 0.4, ball: 0.45, ufo: 0.42, wave: 0.22, robot: 0.5, spider: 0.45, swing: 0.42 });
  const INNER = 0.16; // inner "crash" hitbox half-size
  const CAN_CEIL = { ship: 1, ball: 1, ufo: 1, wave: 1, spider: 1, swing: 1 };

  const P = (VP.PHYS = {
    cubeG: 96, cubeJ: 20.5, maxFall: 26,
    robotJ: 13, robotHold: 0.2,
    shipUp: 50, shipDown: 42, shipMaxUp: 9.5, shipMaxDown: 10.5,
    ufoG: 62, ufoJ: 13.2, ufoMaxF: 15,
    ballG: 74, ballPush: 5, ballMaxF: 22,
    swingG: 38, swingMax: 9.5,
    padY: 27.5, padP: 18, padR: 34, padB: 15,
    orbY: 20.5, orbP: 15, orbR: 27, orbB: 10, orbK: 28,
  });
  // How strongly pads / orbs push each mode.
  const IMP = { cube: 1, robot: 1, spider: 1, ship: 0.5, swing: 0.55, ufo: 0.72, ball: 0.7, wave: 0 };

  /* ------------------------------------------------------------------ */
  /* Object type registry                                                */
  /* ------------------------------------------------------------------ */
  const T = (VP.TYPES = {});
  function def(name, o) {
    T[name] = Object.assign({ name, w: 1, h: 1, cat: 'deco' }, o);
  }
  // Solids
  def('block', { cat: 'solid', label: 'Block' });
  def('brick', { cat: 'solid', label: 'Brick' });
  def('tile', { cat: 'solid', label: 'Tile' });
  def('grid', { cat: 'solid', label: 'Grid' });
  def('slab', { cat: 'solid', h: 0.5, off: [0, 0.25], label: 'Slab' });
  // Hazards
  def('spike', { cat: 'hazard', hb: { k: 'r', x: 0, y: -0.1, w: 0.2, h: 0.4 }, label: 'Spike' });
  def('sspike', { cat: 'hazard', h: 0.45, off: [0, -0.275], hb: { k: 'r', x: 0, y: -0.04, w: 0.2, h: 0.2 }, label: 'Small spike' });
  def('saw', { cat: 'hazard', hb: { k: 'c', r: 0.36 }, scalable: true, label: 'Saw' });
  def('bhole', { cat: 'hazard', hb: { k: 'c', r: 0.3 }, pull: { r: 3.6, k: 40 }, scalable: true, label: 'Black hole' });
  // Orbs (activated by clicking while touching)
  const ORBS = { y: 'Yellow orb', p: 'Pink orb', r: 'Red orb', b: 'Blue orb', g: 'Green orb', k: 'Black orb' };
  for (const k in ORBS) def('orb_' + k, { cat: 'orb', orb: k, ib: { w: 1.2, h: 1.2 }, label: ORBS[k] });
  // Pads (activated by touching)
  const PADS = { y: 'Yellow pad', p: 'Pink pad', r: 'Red pad', b: 'Blue pad' };
  for (const k in PADS) def('pad_' + k, { cat: 'pad', pad: k, h: 0.25, off: [0, -0.375], ib: { w: 0.9, h: 0.4 }, label: PADS[k] });
  // Portals
  const MODE_LABEL = { cube: 'Cube', ship: 'Ship', ball: 'Ball', ufo: 'UFO', wave: 'Wave', robot: 'Robot', spider: 'Spider', swing: 'Swing' };
  for (const m of VP.MODES) def('p_' + m, { cat: 'portal', h: 3, ptl: { mode: m }, ib: { w: 1, h: 3 }, label: MODE_LABEL[m] + ' portal' });
  def('p_gup', { cat: 'portal', h: 3, ptl: { grav: -1 }, ib: { w: 1, h: 3 }, label: 'Gravity up' });
  def('p_gdown', { cat: 'portal', h: 3, ptl: { grav: 1 }, ib: { w: 1, h: 3 }, label: 'Gravity down' });
  def('p_mini', { cat: 'portal', h: 3, ptl: { mini: true }, ib: { w: 1, h: 3 }, label: 'Mini portal' });
  def('p_big', { cat: 'portal', h: 3, ptl: { mini: false }, ib: { w: 1, h: 3 }, label: 'Normal size' });
  for (let i = 0; i < 5; i++) def('p_spd' + i, { cat: 'portal', h: 2, ptl: { speed: i }, ib: { w: 1, h: 2 }, label: VP.SPEED_NAMES[i] + ' speed' });
  // Decoration (no gameplay). Drawing lives in render.js
  const DECO = {
    d_block: 'Deco block', d_glow: 'Glow', d_ring: 'Ring', d_star: 'Star', d_diamond: 'Diamond', d_planet: 'Planet',
    d_nebula: 'Nebula', d_gear: 'Gear', d_chain: 'Chain', d_arrow: 'Arrow', d_spark: 'Sparks', d_bolt: 'Bolt',
    d_text: 'Text', d_bhole: 'Deco black hole', d_shard: 'Shard', d_eq: 'Equalizer', d_crystal: 'Crystal',
    d_line: 'Light bar', d_orbit: 'Orbit', d_pillar: 'Pillar', d_moon: 'Moon', d_skull: 'Skull', d_wave: 'Sine wave',
  };
  for (const k in DECO) def(k, { cat: 'deco', label: DECO[k], scalable: true });
  // Triggers
  def('t_col', { cat: 'trigger', label: 'Color trigger' });
  def('t_flash', { cat: 'trigger', label: 'Flash trigger' });
  def('t_shake', { cat: 'trigger', label: 'Shake trigger' });
  def('t_energy', { cat: 'trigger', label: 'Music energy' });
  def('startpos', { cat: 'start', label: 'Start position' });

  /* ------------------------------------------------------------------ */
  /* Geometry helpers                                                    */
  /* ------------------------------------------------------------------ */
  // Clockwise rotation (visual) of a local vector, for r a multiple of 90.
  function rot(x, y, r) {
    r = ((r % 360) + 360) % 360;
    if (r === 0) return [x, y];
    if (r === 90) return [y, -x];
    if (r === 180) return [-x, -y];
    if (r === 270) return [-y, x];
    const a = (r * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    return [x * c + y * s, -x * s + y * c];
  }
  VP.rot = rot;
  const norm90 = (r) => {
    r = ((Math.round((r || 0) / 90) * 90) % 360 + 360) % 360;
    return r;
  };
  VP.norm90 = norm90;

  // Corridor bounds a portal / start position gives a bounded mode.
  VP.portalBounds = function (o, mode) {
    const H = BOUNDED[mode];
    if (!H) return [0, Infinity];
    if (o.b0 != null && o.b1 != null) return [o.b0, o.b1];
    const b0 = Math.max(0, Math.round(o.y - H / 2));
    return [b0, b0 + H];
  };

  /* ------------------------------------------------------------------ */
  /* Compile: build collision entities + spatial buckets                 */
  /* ------------------------------------------------------------------ */
  const COL_OFF = 64;
  VP.compile = function (lvl) {
    const objs = lvl.objs || [];
    const C = { lvl, objs, solids: [], haz: [], inter: [], pulls: [], cols: [], endX: 0, maxX: 0 };
    let maxX = 0;
    const bucket = (c) => C.cols[c] || (C.cols[c] = { s: [], h: [], i: [], p: [] });
    const put = (key, e, x0, x1) => {
      const a = Math.max(0, Math.floor(x0) + COL_OFF), b = Math.max(0, Math.floor(x1) + COL_OFF);
      for (let c = a; c <= b; c++) bucket(c)[key].push(e);
    };
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      const t = T[o.t];
      if (!t) continue;
      if (t.cat !== 'trigger') maxX = Math.max(maxX, o.x);
      if (t.cat === 'deco' || t.cat === 'trigger' || t.cat === 'start') continue;
      if (o.nc) continue; // non-colliding (decorative copy)
      const r = norm90(o.r);
      const sw = r === 90 || r === 270;
      const sc = t.scalable ? o.s || 1 : 1;
      const hw = ((sw ? t.h : t.w) / 2) * sc, hh = ((sw ? t.w : t.h) / 2) * sc;
      const e = { i, o, t, r, sc, x: o.x, y: o.y, x0: o.x - hw, x1: o.x + hw, y0: o.y - hh, y1: o.y + hh, st: 0 };
      if (t.cat === 'solid') {
        C.solids.push(e);
        put('s', e, e.x0, e.x1);
      } else if (t.cat === 'hazard') {
        const hb = t.hb;
        if (hb.k === 'r') {
          const c = rot(hb.x, hb.y, r);
          const w = (sw ? hb.h : hb.w) / 2, h = (sw ? hb.w : hb.h) / 2;
          e.k = 'r';
          e.hx0 = o.x + c[0] - w; e.hx1 = o.x + c[0] + w;
          e.hy0 = o.y + c[1] - h; e.hy1 = o.y + c[1] + h;
        } else {
          e.k = 'c';
          e.hr = hb.r * sc;
          e.hx0 = o.x - e.hr; e.hx1 = o.x + e.hr; e.hy0 = o.y - e.hr; e.hy1 = o.y + e.hr;
        }
        C.haz.push(e);
        put('h', e, e.hx0, e.hx1);
        if (t.pull && !o.np) {
          e.pr = t.pull.r * sc;
          e.pk = t.pull.k * sc * (o.pk != null ? o.pk : 1);
          C.pulls.push(e);
          put('p', e, o.x - e.pr, o.x + e.pr);
        }
      } else {
        const ib = t.ib;
        // portals stretch along their long axis with s (tall "portal walls")
        const ps = t.cat === 'portal' ? o.s || 1 : 1;
        const iw = ((sw ? ib.h * ps : ib.w) / 2), ih = ((sw ? ib.w : ib.h * ps) / 2);
        e.ix0 = o.x - iw; e.ix1 = o.x + iw; e.iy0 = o.y - ih; e.iy1 = o.y + ih;
        C.inter.push(e);
        put('i', e, e.ix0, e.ix1);
      }
    }
    C.maxX = maxX;
    C.endX = lvl.len || Math.ceil(maxX + 12);
    return C;
  };

  let STAMP = 1;
  const TMP = [];
  function gather(C, x0, x1, key, out) {
    out.length = 0;
    const s = ++STAMP;
    const a = Math.max(0, Math.floor(x0) + COL_OFF), b = Math.max(0, Math.floor(x1) + COL_OFF);
    for (let c = a; c <= b; c++) {
      const B = C.cols[c];
      if (!B) continue;
      const L = B[key];
      for (let k = 0; k < L.length; k++) {
        const e = L[k];
        if (e.st !== s) { e.st = s; out.push(e); }
      }
    }
    return out;
  }
  VP.gather = gather;

  /* ------------------------------------------------------------------ */
  /* Player state                                                        */
  /* ------------------------------------------------------------------ */
  VP.halfOf = (st) => HALF[st.mode] * (st.mini ? 0.6 : 1);

  VP.newState = function (C, sp) {
    const L = C.lvl;
    sp = sp || {};
    const mode = sp.mode || L.mode || 'cube';
    const st = {
      x: sp.x != null ? sp.x : 0, y: 0, vy: 0,
      gs: sp.gs || 1, mode,
      speed: sp.speed != null ? sp.speed : L.speed != null ? L.speed : 1,
      mini: !!sp.mini, onG: false, buf: false, ph: false, rh: 0,
      b0: 0, b1: Infinity, used: [], dead: false, won: false, ev: null,
    };
    if (BOUNDED[mode]) {
      const b = sp.y != null ? VP.portalBounds(sp, mode) : [0, BOUNDED[mode]];
      st.b0 = b[0]; st.b1 = b[1];
    }
    const hh = VP.halfOf(st);
    if (sp.y != null) st.y = Math.max(st.b0 + hh, Math.min(st.b1 - hh, sp.y));
    else st.y = st.gs > 0 ? st.b0 + hh : (isFinite(st.b1) ? st.b1 - hh : st.b0 + hh);
    return st;
  };

  VP.clone = function (st) {
    const c = Object.assign({}, st);
    c.used = st.used.slice();
    c.ev = null;
    return c;
  };

  function isUsed(st, i) {
    const u = st.used;
    for (let k = 0; k < u.length; k++) if (u[k] === i) return true;
    return false;
  }
  function markUsed(st, i, C) {
    // forget objects we have already left behind to keep states small
    const u = st.used;
    let w = 0;
    for (let k = 0; k < u.length; k++) {
      const o = C.objs[u[k]];
      if (o && o.x > st.x - 4) u[w++] = u[k];
    }
    u.length = w;
    u.push(i);
  }
  const emit = (st, a, b) => { if (st.ev) st.ev.push([a, b]); };

  function applyOrb(st, kind, m, jm) {
    const imp = IMP[m];
    if (m === 'wave' && kind !== 'b' && kind !== 'g') return false;
    switch (kind) {
      case 'y': st.vy = st.gs * P.orbY * imp * jm; break;
      case 'p': st.vy = st.gs * P.orbP * imp * jm; break;
      case 'r': st.vy = st.gs * P.orbR * imp * jm; break;
      case 'b': st.gs = -st.gs; st.vy = -st.gs * P.orbB * (imp || 1); break;
      case 'g': st.gs = -st.gs; st.vy = st.gs * P.orbY * (imp || 0) * jm; break;
      case 'k': st.vy = -st.gs * P.orbK * Math.max(imp, 0.6); break;
    }
    st.onG = false;
    st.rh = 0;
    return true;
  }
  function applyPad(st, kind, m, jm) {
    const imp = IMP[m];
    if (m === 'wave' && kind !== 'b') return false;
    switch (kind) {
      case 'y': st.vy = st.gs * P.padY * imp * jm; break;
      case 'p': st.vy = st.gs * P.padP * imp * jm; break;
      case 'r': st.vy = st.gs * P.padR * imp * jm; break;
      case 'b': st.gs = -st.gs; st.vy = -st.gs * P.padB * (imp || 1); break;
    }
    st.onG = false;
    st.rh = 0;
    return true;
  }

  function spiderTeleport(st, C, hh) {
    const ng = -st.gs;
    const L = gather(C, st.x - hh, st.x + hh, 's', TMP);
    const fromY = st.y;
    if (ng > 0) {
      let target = st.b0;
      const bot = st.y - hh + 0.02;
      for (const e of L) if (e.x0 < st.x + hh && e.x1 > st.x - hh && e.y1 <= bot && e.y1 > target) target = e.y1;
      st.y = target + hh;
    } else {
      let target = st.b1;
      const top = st.y + hh - 0.02;
      for (const e of L) if (e.x0 < st.x + hh && e.x1 > st.x - hh && e.y0 >= top && e.y0 < target) target = e.y0;
      if (!isFinite(target)) { st.gs = ng; st.vy = 0; return; }
      st.y = target - hh;
    }
    st.gs = ng;
    st.vy = 0;
    st.onG = true;
    emit(st, 'tp', [fromY, st.y]);
  }

  /* ------------------------------------------------------------------ */
  /* One fixed simulation tick                                           */
  /* ------------------------------------------------------------------ */
  VP.step = function (st, hold, C) {
    if (st.dead || st.won) return;
    const press = hold && !st.ph;
    st.ph = hold;
    if (press) st.buf = true;
    if (!hold) st.buf = false;

    let m = st.mode;
    const sz = st.mini ? 0.6 : 1;
    let hh = HALF[m] * sz;
    const spd = VP.SPEEDS[st.speed];
    const jm = st.mini ? 0.8 : 1;

    // 1) orbs consume a buffered click
    if (st.buf) {
      const L = gather(C, st.x - hh, st.x + hh, 'i', TMP);
      for (let k = 0; k < L.length; k++) {
        const e = L[k];
        if (e.t.cat !== 'orb') continue;
        if (st.x + hh <= e.ix0 || st.x - hh >= e.ix1 || st.y + hh <= e.iy0 || st.y - hh >= e.iy1) continue;
        if (isUsed(st, e.i)) continue;
        if (applyOrb(st, e.t.orb, m, jm)) {
          st.buf = false;
          markUsed(st, e.i, C);
          emit(st, 'orb', e);
          break;
        }
      }
    }

    // 2) mode actions
    switch (m) {
      case 'cube':
        if (st.onG && hold) { st.vy = st.gs * P.cubeJ * jm; st.onG = false; st.buf = false; emit(st, 'jump'); }
        break;
      case 'robot':
        if (st.onG && hold) { st.vy = st.gs * P.robotJ * jm; st.rh = P.robotHold; st.onG = false; st.buf = false; emit(st, 'jump'); }
        else if (st.rh > 0) {
          if (hold) { st.vy = st.gs * P.robotJ * jm; st.rh -= DT; } else st.rh = 0;
        }
        break;
      case 'ufo':
        if (st.buf) { st.vy = st.gs * P.ufoJ * jm; st.buf = false; st.onG = false; emit(st, 'jump'); }
        break;
      case 'ball':
        if (st.buf && st.onG) { st.gs = -st.gs; st.vy = -st.gs * P.ballPush; st.buf = false; st.onG = false; emit(st, 'flip'); }
        break;
      case 'spider':
        if (st.buf && st.onG) { st.buf = false; spiderTeleport(st, C, hh); }
        break;
      case 'swing':
        if (st.buf) { st.gs = -st.gs; st.buf = false; emit(st, 'flip'); }
        break;
    }

    // 3) velocity
    const gs = st.gs;
    let vy = st.vy;
    switch (m) {
      case 'cube': case 'spider':
        vy -= gs * P.cubeG * DT;
        if (vy * gs < -P.maxFall) vy = -P.maxFall * gs;
        break;
      case 'robot':
        if (st.rh <= 0) {
          vy -= gs * P.cubeG * DT;
          if (vy * gs < -P.maxFall) vy = -P.maxFall * gs;
        }
        break;
      case 'ship': {
        vy += (hold ? gs * P.shipUp : -gs * P.shipDown) * DT;
        const rel = vy * gs;
        if (rel > P.shipMaxUp) vy = P.shipMaxUp * gs;
        else if (rel < -P.shipMaxDown) vy = -P.shipMaxDown * gs;
        break;
      }
      case 'ufo':
        vy -= gs * P.ufoG * DT;
        if (vy * gs < -P.ufoMaxF) vy = -P.ufoMaxF * gs;
        break;
      case 'ball':
        vy -= gs * P.ballG * DT;
        if (vy * gs < -P.ballMaxF) vy = -P.ballMaxF * gs;
        break;
      case 'swing':
        vy -= gs * P.swingG * DT;
        if (vy > P.swingMax) vy = P.swingMax;
        else if (vy < -P.swingMax) vy = -P.swingMax;
        break;
      case 'wave':
        vy = (hold ? 1 : -1) * gs * spd * (st.mini ? 2 : 1);
        break;
    }

    // black hole pull
    let pullDy = 0;
    if (C.pulls.length) {
      const L = gather(C, st.x, st.x, 'p', TMP);
      let ay = 0;
      for (let k = 0; k < L.length; k++) {
        const e = L[k];
        const dx = e.x - st.x, dy = e.y - st.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < e.pr * e.pr) {
          const d = Math.sqrt(d2) || 0.001;
          ay += ((e.pk * (1 - d / e.pr)) / Math.max(d2, 0.3)) * (dy / d);
        }
      }
      if (m === 'wave') pullDy = ay * 0.1 * DT;
      else vy += ay * DT;
    }
    st.vy = vy;

    // 4) move
    st.x += spd * DT;
    st.y += vy * DT + pullDy;

    // 5) resolve against corridor + solids
    st.onG = false;
    if (st.y - hh < st.b0) {
      st.y = st.b0 + hh;
      if (st.vy < 0) st.vy = 0;
      if (gs > 0) st.onG = true;
    }
    if (st.y + hh > st.b1) {
      st.y = st.b1 - hh;
      if (st.vy > 0) st.vy = 0;
      if (gs < 0) st.onG = true;
    }
    const canCeil = !!CAN_CEIL[m];
    const tolBase = m === 'wave' ? 0.1 * sz : 0.3 * sz;
    let L = gather(C, st.x - hh, st.x + hh, 's', TMP);
    for (let k = 0; k < L.length; k++) {
      const e = L[k];
      if (st.x + hh <= e.x0 || st.x - hh >= e.x1 || st.y + hh <= e.y0 || st.y - hh >= e.y1) continue;
      const pt = e.y1 - (st.y - hh); // penetration through block top
      const pb = st.y + hh - e.y0; // penetration through block bottom
      const tol = tolBase + Math.abs(st.vy) * DT;
      if (gs > 0) {
        if (st.vy <= 0 && pt <= tol) { st.y = e.y1 + hh; st.vy = 0; st.onG = true; }
        else if (canCeil && st.vy >= 0 && pb <= tol) { st.y = e.y0 - hh; st.vy = 0; }
      } else {
        if (st.vy >= 0 && pb <= tol) { st.y = e.y0 - hh; st.vy = 0; st.onG = true; }
        else if (canCeil && st.vy <= 0 && pt <= tol) { st.y = e.y1 + hh; st.vy = 0; }
      }
    }

    // 6) portals + pads
    L = gather(C, st.x - hh, st.x + hh, 'i', TMP);
    for (let k = 0; k < L.length; k++) {
      const e = L[k];
      const cat = e.t.cat;
      if (cat === 'orb') continue;
      if (st.x + hh <= e.ix0 || st.x - hh >= e.ix1 || st.y + hh <= e.iy0 || st.y - hh >= e.iy1) continue;
      if (cat === 'pad') {
        if (isUsed(st, e.i)) continue;
        if (applyPad(st, e.t.pad, st.mode, jm)) { markUsed(st, e.i, C); emit(st, 'pad', e); }
      } else if (cat === 'portal') {
        const p = e.t.ptl;
        if (p.mode) {
          const b = VP.portalBounds(e.o, p.mode);
          if (p.mode !== st.mode) {
            const prev = st.mode;
            st.mode = p.mode;
            st.rh = 0;
            if (p.mode === 'ship' || p.mode === 'ufo' || p.mode === 'ball' || p.mode === 'swing') st.vy *= 0.5;
            if (prev === 'wave') st.vy *= 0.4;
            emit(st, 'portal', e);
          }
          st.b0 = b[0]; st.b1 = b[1];
          // optional forced gravity on a mode portal
          if (e.o.fg && st.gs !== e.o.fg) { st.gs = e.o.fg; st.vy *= 0.5; st.onG = false; }
        } else if (p.grav) {
          if (st.gs !== p.grav) { st.gs = p.grav; st.vy *= 0.5; st.onG = false; emit(st, 'portal', e); }
        } else if (p.mini != null) {
          if (st.mini !== p.mini) { st.mini = p.mini; emit(st, 'portal', e); }
        } else if (p.speed != null) {
          if (st.speed !== p.speed) { st.speed = p.speed; emit(st, 'portal', e); }
        }
      }
    }
    m = st.mode;
    hh = HALF[m] * (st.mini ? 0.6 : 1);

    // 7) death checks
    const inn = Math.min(INNER * (st.mini ? 0.6 : 1), hh * 0.8);
    L = gather(C, st.x - hh, st.x + hh, 's', TMP);
    for (let k = 0; k < L.length; k++) {
      const e = L[k];
      if (st.x + inn > e.x0 && st.x - inn < e.x1 && st.y + inn > e.y0 && st.y - inn < e.y1) {
        st.dead = true; emit(st, 'die', e); return;
      }
    }
    L = gather(C, st.x - hh, st.x + hh, 'h', TMP);
    for (let k = 0; k < L.length; k++) {
      const e = L[k];
      if (st.x + hh <= e.hx0 || st.x - hh >= e.hx1 || st.y + hh <= e.hy0 || st.y - hh >= e.hy1) continue;
      if (e.k === 'r') { st.dead = true; emit(st, 'die', e); return; }
      // circle vs box
      const cx = Math.max(st.x - hh, Math.min(e.x, st.x + hh));
      const cy = Math.max(st.y - hh, Math.min(e.y, st.y + hh));
      const dx = e.x - cx, dy = e.y - cy;
      if (dx * dx + dy * dy < e.hr * e.hr) { st.dead = true; emit(st, 'die', e); return; }
    }
    if (st.y > 60 || st.y < -4) { st.dead = true; emit(st, 'die', null); return; }
    if (st.x >= C.endX) st.won = true;
  };

  /* ------------------------------------------------------------------ */
  /* Level serialisation                                                 */
  /* ------------------------------------------------------------------ */
  VP.DEFAULT_CH = {
    bg: '#1a0f3a', g: '#2a1460', l: '#c9a8ff',
    1: '#7a5cff', 2: '#ffffff', 3: '#3d2a8a', 4: '#ff4fd8', 5: '#22d3ee', 6: '#ffb020', 7: '#39ff88', 8: '#ff3355',
  };
  VP.newLevel = function (name) {
    return { v: 1, name: name || 'My Level', author: 'You', song: 0, mode: 'cube', speed: 1, ch: Object.assign({}, VP.DEFAULT_CH), objs: [] };
  };
  const KEYS = ['t', 'x', 'y', 'r', 's', 'c', 'a', 'as', 'z', 'nc', 'np', 'pk', 'b0', 'b1', 'gl', 'al', 'txt', 'ch', 'to', 'd', 'n', 'mode', 'speed', 'gs', 'mini', 'e', 'fl', 'tk', 'fg'];
  VP.serialize = function (lvl) {
    const objs = lvl.objs.map((o) => {
      const r = {};
      for (const k of KEYS) if (o[k] !== undefined && o[k] !== null && o[k] !== '') {
        r[k] = typeof o[k] === 'number' ? Math.round(o[k] * 1000) / 1000 : o[k];
      }
      return r;
    });
    return JSON.stringify(Object.assign({}, lvl, { objs }));
  };
  VP.exportCode = function (lvl) {
    const s = VP.serialize(lvl);
    try {
      return 'VP1:' + (typeof btoa !== 'undefined' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64'));
    } catch (e) {
      return s;
    }
  };
  VP.importCode = function (code) {
    code = (code || '').trim();
    let json = code;
    if (code.startsWith('VP1:')) {
      const b = code.slice(4);
      json = typeof atob !== 'undefined' ? decodeURIComponent(escape(atob(b))) : Buffer.from(b, 'base64').toString('utf8');
    }
    const lvl = JSON.parse(json);
    if (!lvl || !Array.isArray(lvl.objs)) throw new Error('Not a level');
    lvl.objs = lvl.objs.filter((o) => o && T[o.t] && isFinite(o.x) && isFinite(o.y));
    lvl.ch = Object.assign({}, VP.DEFAULT_CH, lvl.ch || {});
    return lvl;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = VP;
})(typeof window !== 'undefined' ? window : globalThis);
