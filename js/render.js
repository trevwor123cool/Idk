/* VOID PULSE — renderer: world, objects, player icons, background, particles. */
(function (G) {
  'use strict';
  const VP = G.VP;
  const T = VP.TYPES;
  const R = (VP.R = {});

  /* ---------------- colour helpers ---------------- */
  const cache = new Map();
  function hex2rgb(h) {
    let c = cache.get(h);
    if (c) return c;
    let s = String(h || '#ffffff').replace('#', '');
    if (s.length === 3) s = s.split('').map((x) => x + x).join('');
    const n = parseInt(s.slice(0, 6), 16) || 0;
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    cache.set(h, c);
    return c;
  }
  R.hex2rgb = hex2rgb;
  const rgb2hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  R.rgb2hex = rgb2hex;
  R.mix = (a, b, t) => {
    const A = hex2rgb(a), B = hex2rgb(b);
    return rgb2hex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
  };
  R.rgba = (h, a) => {
    const c = hex2rgb(h);
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  };
  const mix = R.mix, rgba = R.rgba;

  R.MODE_COL = { cube: '#39ff88', ship: '#ff4fd8', ball: '#ff4545', ufo: '#ffb020', wave: '#22d3ee', robot: '#f4f4ff', spider: '#a855ff', swing: '#ffe14d' };
  R.ORB_COL = { y: '#ffd400', p: '#ff5ec8', r: '#ff3a3a', b: '#36c6ff', g: '#39ff7a', k: '#1a1a1a' };
  R.SPD_COL = ['#ffb020', '#36c6ff', '#39ff7a', '#ff4fd8', '#ff3a3a'];

  /* ---------------- channel colours (with trigger fades) ---------------- */
  R.Colors = class {
    constructor(lvl) {
      this.base = Object.assign({}, VP.DEFAULT_CH, lvl.ch || {});
      this.reset();
    }
    reset() {
      this.cur = Object.assign({}, this.base);
      this.fades = {};
    }
    set(ch, to, d, now) {
      const from = this.get(ch);
      if (!d) { this.cur[ch] = to; delete this.fades[ch]; return; }
      this.fades[ch] = { from, to, t0: now, d };
    }
    update(now) {
      for (const k in this.fades) {
        const f = this.fades[k];
        const u = Math.min(1, (now - f.t0) / f.d);
        this.cur[k] = mix(f.from, f.to, u);
        if (u >= 1) delete this.fades[k];
      }
    }
    get(ch) {
      return this.cur[ch] || this.base[ch] || '#ffffff';
    }
  };

  /* ---------------- level pre-processing for drawing ---------------- */
  // Sort objects into draw layers + x-buckets, compute exposed block edges.
  R.prepare = function (lvl) {
    const objs = lvl.objs;
    const occ = new Map();
    const key = (x, y, z) => x + ',' + y + ',' + z;
    const isBlockLike = (o) => o.t === 'block' || o.t === 'brick' || o.t === 'tile' || o.t === 'grid' || o.t === 'd_block';
    for (const o of objs) {
      if (isBlockLike(o) && Math.abs(o.x - Math.floor(o.x) - 0.5) < 0.01 && Math.abs(o.y - Math.floor(o.y) - 0.5) < 0.01 && (o.s || 1) === 1) {
        occ.set(key(Math.floor(o.x), Math.floor(o.y), o.t === 'd_block' ? 'd' + (o.z || 0) : 's'), true);
      }
    }
    for (const o of objs) {
      o._e = 15;
      if (isBlockLike(o) && (o.s || 1) === 1) {
        const cx = Math.floor(o.x), cy = Math.floor(o.y), z = o.t === 'd_block' ? 'd' + (o.z || 0) : 's';
        let e = 0;
        if (!occ.has(key(cx, cy + 1, z))) e |= 1; // top
        if (!occ.has(key(cx + 1, cy, z))) e |= 2; // right
        if (!occ.has(key(cx, cy - 1, z))) e |= 4; // bottom
        if (!occ.has(key(cx - 1, cy, z))) e |= 8; // left
        o._e = e;
      }
    }
    const layers = { back2: [], back: [], mid: [], front: [] };
    for (const o of objs) {
      const t = T[o.t];
      if (!t || t.cat === 'trigger' || t.cat === 'start') continue;
      let L = 'mid';
      if (t.cat === 'deco') L = (o.z || -1) <= -2 ? 'back2' : (o.z || -1) < 0 ? 'back' : 'front';
      else if (o.t === 'd_block') L = 'back';
      layers[L].push(o);
    }
    const P = { layers, buckets: {} };
    for (const L in layers) {
      const B = (P.buckets[L] = new Map());
      for (const o of layers[L]) {
        const r = reach(o);
        const a = Math.floor((o.x - r) / 8), b = Math.floor((o.x + r) / 8);
        for (let c = a; c <= b; c++) {
          let arr = B.get(c);
          if (!arr) B.set(c, (arr = []));
          arr.push(o);
        }
      }
    }
    P.triggers = objs.filter((o) => T[o.t] && T[o.t].cat === 'trigger').sort((a, b) => a.x - b.x);
    return P;
  };
  function reach(o) {
    const s = o.s || 1;
    switch (o.t) {
      case 'bhole': return 2.4 * s;
      case 'd_bhole': return 3 * s;
      case 'd_nebula': return 4 * s;
      case 'd_planet': case 'd_moon': return 2 * s;
      case 'd_text': return 1 + (o.txt || '').length * 0.4 * s;
      case 'd_line': case 'd_wave': return 3 * s;
      case 'd_glow': return 2 * s;
      default:
        if (T[o.t] && T[o.t].cat === 'portal') return 1.5;
        return 1.6 * s;
    }
  }
  R.visible = function (P, L, x0, x1, out) {
    out.length = 0;
    const B = P.buckets[L];
    const seen = new Set();
    for (let c = Math.floor(x0 / 8); c <= Math.floor(x1 / 8); c++) {
      const arr = B.get(c);
      if (!arr) continue;
      for (const o of arr) if (!seen.has(o)) { seen.add(o); out.push(o); }
    }
    return out;
  };

  /* ---------------- animation helper ---------------- */
  R.animOf = function (o, t, beat) {
    const sp = o.as || 1;
    let dx = 0, dy = 0, rot = 0, sc = 1, al = 1;
    switch (o.a) {
      case 'spin': rot = t * 90 * sp; break;
      case 'spinr': rot = -t * 90 * sp; break;
      case 'pulse': sc = 1 + 0.22 * beat; break;
      case 'float': dy = Math.sin(t * 1.6 * sp + o.x * 0.7) * 0.35; break;
      case 'orbit': dx = Math.cos(t * 1.4 * sp + o.x) * 0.6; dy = Math.sin(t * 1.4 * sp + o.x) * 0.6; break;
      case 'blink': al = 0.25 + 0.75 * beat; break;
      case 'sway': rot = Math.sin(t * 1.5 * sp + o.x) * 18; break;
      case 'breathe': sc = 1 + Math.sin(t * 2 * sp + o.x) * 0.12; break;
    }
    return { dx, dy, rot, sc, al };
  };

  /* ---------------- object drawing ---------------- */
  // All draw functions work in object-local space where 1 unit = 1 block, y DOWN.
  const D = (R.draw = {});
  const TAU = Math.PI * 2;

  function blockBody(ctx, o, col, beat, style) {
    const fill = mix(col, '#000000', 0.8);
    ctx.fillStyle = fill;
    ctx.fillRect(-0.5, -0.5, 1, 1);
    // inner pattern
    ctx.strokeStyle = rgba(col, 0.22 + 0.1 * beat);
    ctx.lineWidth = 0.04;
    if (style === 'brick') {
      ctx.beginPath();
      ctx.moveTo(-0.5, 0); ctx.lineTo(0.5, 0);
      ctx.moveTo(0, -0.5); ctx.lineTo(0, 0);
      ctx.moveTo(-0.25, 0); ctx.lineTo(-0.25, 0.5);
      ctx.moveTo(0.25, 0); ctx.lineTo(0.25, 0.5);
      ctx.stroke();
    } else if (style === 'tile') {
      ctx.beginPath();
      ctx.moveTo(-0.5, -0.5); ctx.lineTo(0.5, 0.5);
      ctx.moveTo(0.5, -0.5); ctx.lineTo(-0.5, 0.5);
      ctx.stroke();
      ctx.fillStyle = rgba(col, 0.18);
      ctx.fillRect(-0.12, -0.12, 0.24, 0.24);
    } else if (style === 'grid') {
      ctx.beginPath();
      for (let i = -0.25; i <= 0.26; i += 0.25) { ctx.moveTo(i, -0.5); ctx.lineTo(i, 0.5); ctx.moveTo(-0.5, i); ctx.lineTo(0.5, i); }
      ctx.stroke();
    } else {
      ctx.strokeRect(-0.32, -0.32, 0.64, 0.64);
    }
    // exposed edges glow
    const e = o._e == null ? 15 : o._e;
    if (!e) return;
    ctx.lineCap = 'square';
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? mix(col, '#ffffff', 0.25 + 0.3 * beat) : rgba(col, 0.28);
      ctx.lineWidth = pass ? 0.07 : 0.22;
      ctx.beginPath();
      if (e & 1) { ctx.moveTo(-0.5, -0.5); ctx.lineTo(0.5, -0.5); }
      if (e & 2) { ctx.moveTo(0.5, -0.5); ctx.lineTo(0.5, 0.5); }
      if (e & 4) { ctx.moveTo(-0.5, 0.5); ctx.lineTo(0.5, 0.5); }
      if (e & 8) { ctx.moveTo(-0.5, -0.5); ctx.lineTo(-0.5, 0.5); }
      ctx.stroke();
    }
  }
  D.block = (ctx, o, c, t, b) => blockBody(ctx, o, c, b, 'block');
  D.brick = (ctx, o, c, t, b) => blockBody(ctx, o, c, b, 'brick');
  D.tile = (ctx, o, c, t, b) => blockBody(ctx, o, c, b, 'tile');
  D.grid = (ctx, o, c, t, b) => blockBody(ctx, o, c, b, 'grid');
  D.d_block = (ctx, o, c, t, b) => {
    ctx.globalAlpha *= o.al != null ? o.al : 0.55;
    blockBody(ctx, o, c, b, 'block');
  };
  D.slab = (ctx, o, c, t, b) => {
    ctx.fillStyle = mix(c, '#000000', 0.8);
    ctx.fillRect(-0.5, -0.25, 1, 0.5);
    ctx.strokeStyle = rgba(c, 0.28);
    ctx.lineWidth = 0.2;
    ctx.strokeRect(-0.5, -0.25, 1, 0.5);
    ctx.strokeStyle = mix(c, '#ffffff', 0.25 + 0.3 * b);
    ctx.lineWidth = 0.07;
    ctx.strokeRect(-0.5, -0.25, 1, 0.5);
  };
  function spikePath(ctx, h) {
    ctx.beginPath();
    ctx.moveTo(-0.5, 0.5);
    ctx.lineTo(0, 0.5 - h);
    ctx.lineTo(0.5, 0.5);
    ctx.closePath();
  }
  D.spike = (ctx, o, c, t, b) => {
    spikePath(ctx, 1);
    const g = ctx.createLinearGradient(0, -0.5, 0, 0.5);
    g.addColorStop(0, mix(c, '#000000', 0.55));
    g.addColorStop(1, '#030106');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = rgba(c, 0.25);
    ctx.lineWidth = 0.2;
    ctx.stroke();
    ctx.strokeStyle = mix(c, '#ffffff', 0.2 * b);
    ctx.lineWidth = 0.065;
    ctx.stroke();
  };
  D.sspike = (ctx, o, c, t, b) => {
    ctx.save();
    ctx.translate(0, -0.275);
    ctx.scale(1, 1);
    ctx.beginPath();
    ctx.moveTo(-0.5, 0.5); ctx.lineTo(0, 0.05); ctx.lineTo(0.5, 0.5); ctx.closePath();
    ctx.fillStyle = '#050208';
    ctx.fill();
    ctx.strokeStyle = mix(c, '#ffffff', 0.2 * b);
    ctx.lineWidth = 0.065;
    ctx.stroke();
    ctx.restore();
  };
  D.saw = (ctx, o, c, t, b) => {
    ctx.rotate(t * 7);
    const n = 12;
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * TAU;
      const r = i % 2 ? 0.36 : 0.5;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = '#07040c';
    ctx.fill();
    ctx.strokeStyle = mix(c, '#ffffff', 0.15 * b);
    ctx.lineWidth = 0.05;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 0.18, 0, TAU);
    ctx.strokeStyle = rgba(c, 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 0.06, 0, TAU);
    ctx.fillStyle = c;
    ctx.fill();
  };

  // Black hole: accretion disk, spiral arms, infalling particles, photon ring.
  function blackHole(ctx, t, beat, c, deadly, s) {
    const R0 = 0.5;
    // outer glow
    let g = ctx.createRadialGradient(0, 0, R0 * 0.3, 0, 0, R0 * 4.2);
    g.addColorStop(0, rgba(c, 0.55));
    g.addColorStop(0.35, rgba(c, 0.18));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R0 * 4.2, 0, TAU);
    ctx.fill();
    // spiral arms
    ctx.save();
    ctx.rotate(-t * 1.6);
    ctx.globalCompositeOperation = 'lighter';
    for (let arm = 0; arm < 3; arm++) {
      ctx.rotate(TAU / 3);
      ctx.beginPath();
      for (let k = 0; k <= 40; k++) {
        const u = k / 40;
        const r = R0 * (0.75 + u * 2.6);
        const a = u * 3.2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.strokeStyle = rgba(mix(c, '#ffffff', 0.35), 0.35);
      ctx.lineWidth = 0.11;
      ctx.stroke();
    }
    ctx.restore();
    // accretion disk (tilted ellipse)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.rotate(0.35);
    ctx.scale(1, 0.32);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, R0 * (1.5 + i * 0.45), 0, TAU);
      ctx.strokeStyle = rgba(i === 0 ? '#ffffff' : c, 0.5 - i * 0.12);
      ctx.lineWidth = 0.22 - i * 0.05;
      ctx.stroke();
    }
    ctx.restore();
    // infalling particles
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = mix(c, '#ffffff', 0.5);
    for (let i = 0; i < 18; i++) {
      const ph = (t * 0.45 + i * 0.6180339) % 1;
      const r = R0 * (3.4 * (1 - ph) + 0.6);
      const a = i * 2.39996 + ph * 5 + t * 0.8;
      const sz = 0.05 + 0.05 * (1 - ph);
      ctx.globalAlpha = Math.min(1, ph * 3) * 0.9;
      ctx.fillRect(Math.cos(a) * r - sz / 2, Math.sin(a) * r - sz / 2, sz, sz);
    }
    ctx.restore();
    // event horizon
    ctx.beginPath();
    ctx.arc(0, 0, R0 * (deadly ? 0.78 : 0.9), 0, TAU);
    ctx.fillStyle = '#000000';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, R0 * (deadly ? 0.82 : 0.94) + 0.04 * beat, 0, TAU);
    ctx.strokeStyle = rgba('#ffffff', 0.75 + 0.25 * beat);
    ctx.lineWidth = 0.05;
    ctx.stroke();
    if (deadly) {
      // lensing ring pulse
      ctx.beginPath();
      ctx.arc(0, 0, R0 * (1.05 + 0.25 * ((t * 0.8) % 1)), 0, TAU);
      ctx.strokeStyle = rgba(c, 0.5 * (1 - ((t * 0.8) % 1)));
      ctx.lineWidth = 0.04;
      ctx.stroke();
    }
  }
  D.bhole = (ctx, o, c, t, b) => blackHole(ctx, t, b, c, true);
  D.d_bhole = (ctx, o, c, t, b) => blackHole(ctx, t * 0.6, b, c, false);

  function orb(ctx, o, t, b) {
    const k = T[o.t].orb;
    const col = R.ORB_COL[k];
    const glow = k === 'k' ? '#ffffff' : col;
    let g = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 0.75);
    g.addColorStop(0, rgba(glow, 0.55));
    g.addColorStop(1, rgba(glow, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 0.75, 0, TAU); ctx.fill();
    ctx.save();
    ctx.rotate(t * 2.5);
    ctx.setLineDash([0.18, 0.12]);
    ctx.beginPath(); ctx.arc(0, 0, 0.47 + 0.04 * b, 0, TAU);
    ctx.strokeStyle = rgba(glow, 0.9);
    ctx.lineWidth = 0.06;
    ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.arc(0, 0, 0.3, 0, TAU);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.06;
    ctx.stroke();
    ctx.beginPath(); ctx.arc(-0.08, -0.09, 0.09, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fill();
    if (k === 'g' || k === 'b') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.05;
      ctx.beginPath(); ctx.moveTo(0, -0.14); ctx.lineTo(0, 0.14); ctx.moveTo(-0.08, -0.06); ctx.lineTo(0, -0.14); ctx.lineTo(0.08, -0.06); ctx.stroke();
    }
  }
  for (const k in R.ORB_COL) D['orb_' + k] = (ctx, o, c, t, b) => orb(ctx, o, t, b);

  function pad(ctx, o, t, b) {
    const k = T[o.t].pad;
    const col = R.ORB_COL[k];
    ctx.save();
    ctx.translate(0, 0.125);
    let g = ctx.createLinearGradient(0, 0, 0, -1);
    g.addColorStop(0, rgba(col, 0.45));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-0.42, -1, 0.84, 1);
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.45, 0.2 + 0.03 * b, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.04;
    ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = col;
    for (let i = 0; i < 5; i++) {
      const ph = (t * 1.3 + i * 0.37) % 1;
      ctx.globalAlpha = 1 - ph;
      ctx.fillRect(-0.35 + i * 0.17, -0.2 - ph * 0.8, 0.05, 0.05);
    }
    ctx.restore();
  }
  for (const k of ['y', 'p', 'r', 'b']) D['pad_' + k] = (ctx, o, c, t, b) => pad(ctx, o, t, b);

  function portal(ctx, o, t, b) {
    const p = T[o.t].ptl;
    let col, icon;
    if (p.mode) { col = R.MODE_COL[p.mode]; icon = p.mode; }
    else if (p.grav) { col = p.grav < 0 ? '#36c6ff' : '#ffd400'; icon = p.grav < 0 ? 'gup' : 'gdown'; }
    else if (p.mini != null) { col = p.mini ? '#ff5ec8' : '#39ff88'; icon = p.mini ? 'mini' : 'big'; }
    else { col = R.SPD_COL[p.speed]; icon = 'spd' + p.speed; }
    const ps = o.s || 1;
    const H = (T[o.t].h * ps) / 2;
    if (p.speed != null) {
      // chevrons
      const n = p.speed + 1;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 0.28;
        ctx.beginPath();
        ctx.moveTo(x - 0.15, -0.45 * ps);
        ctx.lineTo(x + 0.15, 0);
        ctx.lineTo(x - 0.15, 0.45 * ps);
        ctx.strokeStyle = rgba(col, 0.35);
        ctx.lineWidth = 0.22;
        ctx.stroke();
        ctx.strokeStyle = mix(col, '#ffffff', 0.4);
        ctx.lineWidth = 0.07;
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    let g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, H + 0.4);
    g.addColorStop(0, rgba(col, 0.25));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, 0.9, H + 0.4, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.42 - i * 0.08, H - i * 0.12, 0, 0, TAU);
      ctx.strokeStyle = rgba(i ? col : mix(col, '#ffffff', 0.4), 0.95 - i * 0.25);
      ctx.lineWidth = 0.12 - i * 0.03;
      ctx.stroke();
    }
    // flowing sparks
    ctx.fillStyle = mix(col, '#ffffff', 0.5);
    for (let i = 0; i < 10; i++) {
      const ph = (t * 0.7 + i / 10) % 1;
      const a = ph * TAU;
      ctx.globalAlpha = 0.8;
      ctx.fillRect(Math.cos(a) * 0.42 - 0.04, Math.sin(a) * H - 0.04, 0.08, 0.08);
    }
    ctx.restore();
    // icon in a small badge
    ctx.save();
    ctx.translate(0, 0);
    ctx.beginPath(); ctx.arc(0, 0, 0.26, 0, TAU);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fill();
    ctx.scale(0.36, 0.36);
    R.icon(ctx, icon, col, t);
    ctx.restore();
  }
  for (const k in T) if (T[k].cat === 'portal') D[k] = (ctx, o, c, t, b) => portal(ctx, o, t, b);

  // small glyphs used in portal badges / UI
  R.icon = function (ctx, icon, col, t) {
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = col;
    ctx.lineWidth = 0.12;
    ctx.lineJoin = 'round';
    switch (icon) {
      case 'cube': ctx.fillRect(-0.45, -0.45, 0.9, 0.9); ctx.strokeRect(-0.45, -0.45, 0.9, 0.9); break;
      case 'ship': ctx.beginPath(); ctx.moveTo(-0.6, 0.3); ctx.lineTo(0.6, 0.1); ctx.lineTo(-0.2, -0.4); ctx.closePath(); ctx.fill(); ctx.stroke(); break;
      case 'ball': ctx.beginPath(); ctx.arc(0, 0, 0.5, 0, TAU); ctx.fill(); ctx.stroke(); break;
      case 'ufo': ctx.beginPath(); ctx.ellipse(0, 0.1, 0.65, 0.25, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, -0.05, 0.3, Math.PI, 0); ctx.stroke(); break;
      case 'wave': ctx.beginPath(); ctx.moveTo(-0.5, 0.45); ctx.lineTo(0.5, 0); ctx.lineTo(-0.5, -0.45); ctx.lineTo(-0.25, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); break;
      case 'robot': ctx.fillRect(-0.4, -0.5, 0.8, 0.6); ctx.strokeRect(-0.4, -0.5, 0.8, 0.6); ctx.beginPath(); ctx.moveTo(-0.25, 0.1); ctx.lineTo(-0.35, 0.55); ctx.moveTo(0.25, 0.1); ctx.lineTo(0.35, 0.55); ctx.stroke(); break;
      case 'spider': ctx.beginPath(); ctx.arc(0, -0.1, 0.35, 0, TAU); ctx.fill(); ctx.stroke(); ctx.beginPath(); for (const s of [-1, 1]) { ctx.moveTo(0.2 * s, 0.1); ctx.lineTo(0.55 * s, 0.55); ctx.moveTo(0.3 * s, 0); ctx.lineTo(0.65 * s, 0.25); } ctx.stroke(); break;
      case 'swing': ctx.beginPath(); ctx.moveTo(0, -0.55); ctx.lineTo(0.4, 0); ctx.lineTo(0, 0.55); ctx.lineTo(-0.4, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-0.65, -0.3); ctx.lineTo(-0.4, 0); ctx.moveTo(0.65, -0.3); ctx.lineTo(0.4, 0); ctx.stroke(); break;
      case 'gup': case 'gdown': ctx.save(); if (icon === 'gdown') ctx.scale(1, -1); ctx.beginPath(); ctx.moveTo(0, -0.55); ctx.lineTo(0.45, 0); ctx.lineTo(0.15, 0); ctx.lineTo(0.15, 0.5); ctx.lineTo(-0.15, 0.5); ctx.lineTo(-0.15, 0); ctx.lineTo(-0.45, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); break;
      case 'mini': ctx.fillRect(-0.22, -0.22, 0.44, 0.44); ctx.strokeRect(-0.22, -0.22, 0.44, 0.44); break;
      case 'big': ctx.fillRect(-0.5, -0.5, 1, 1); ctx.strokeRect(-0.5, -0.5, 1, 1); break;
      default: ctx.beginPath(); ctx.arc(0, 0, 0.4, 0, TAU); ctx.fill();
    }
  };

  /* ---------------- decoration objects ---------------- */
  function glowDot(ctx, c, r, a) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, rgba(c, a));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  }
  D.d_glow = (ctx, o, c, t, b) => { ctx.globalCompositeOperation = 'lighter'; glowDot(ctx, c, 1.6, 0.45 + 0.25 * b); };
  D.d_ring = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath(); ctx.arc(0, 0, 0.9, 0, TAU);
    ctx.strokeStyle = rgba(c, 0.25); ctx.lineWidth = 0.3; ctx.stroke();
    ctx.strokeStyle = rgba(mix(c, '#ffffff', 0.3), 0.9); ctx.lineWidth = 0.07; ctx.stroke();
    ctx.setLineDash([0.3, 0.25]);
    ctx.beginPath(); ctx.arc(0, 0, 0.65, 0, TAU);
    ctx.strokeStyle = rgba(c, 0.6); ctx.lineWidth = 0.05; ctx.stroke();
    ctx.setLineDash([]);
  };
  D.d_star = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    glowDot(ctx, c, 0.9, 0.35 + 0.3 * b);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU - Math.PI / 2;
      const r = i % 2 ? 0.2 : 0.55;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = mix(c, '#ffffff', 0.5);
    ctx.fill();
  };
  D.d_diamond = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    glowDot(ctx, c, 0.9, 0.3 + 0.3 * b);
    ctx.beginPath(); ctx.moveTo(0, -0.55); ctx.lineTo(0.38, 0); ctx.lineTo(0, 0.55); ctx.lineTo(-0.38, 0); ctx.closePath();
    ctx.fillStyle = rgba(c, 0.35); ctx.fill();
    ctx.strokeStyle = mix(c, '#ffffff', 0.4); ctx.lineWidth = 0.06; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -0.55); ctx.lineTo(0, 0.55); ctx.moveTo(-0.38, 0); ctx.lineTo(0.38, 0);
    ctx.strokeStyle = rgba('#ffffff', 0.35); ctx.lineWidth = 0.03; ctx.stroke();
  };
  D.d_planet = (ctx, o, c, t, b) => {
    const g = ctx.createRadialGradient(-0.35, -0.35, 0.1, 0, 0, 1.1);
    g.addColorStop(0, mix(c, '#ffffff', 0.35));
    g.addColorStop(0.6, c);
    g.addColorStop(1, mix(c, '#000000', 0.8));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.clip();
    ctx.strokeStyle = rgba('#000000', 0.18); ctx.lineWidth = 0.14;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.ellipse(0, i * 0.38 + Math.sin(t * 0.3) * 0.05, 1.2, 0.12, 0, 0, TAU); ctx.stroke(); }
    ctx.restore();
    ctx.save();
    ctx.rotate(-0.3);
    ctx.scale(1, 0.28);
    ctx.beginPath(); ctx.arc(0, 0, 1.7, Math.PI * 1.02, Math.PI * 1.98);
    ctx.strokeStyle = rgba(mix(c, '#ffffff', 0.5), 0.75); ctx.lineWidth = 0.35; ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.rotate(-0.3); ctx.scale(1, 0.28);
    ctx.beginPath(); ctx.arc(0, 0, 1.7, 0.02 * Math.PI, 0.98 * Math.PI);
    ctx.strokeStyle = rgba(mix(c, '#ffffff', 0.5), 0.75); ctx.lineWidth = 0.35; ctx.stroke();
    ctx.restore();
  };
  D.d_moon = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    glowDot(ctx, c, 1.6, 0.25);
    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath(); ctx.arc(0, 0, 0.9, 0, TAU);
    ctx.fillStyle = mix(c, '#ffffff', 0.6); ctx.fill();
    ctx.beginPath(); ctx.arc(0.35, -0.2, 0.8, 0, TAU);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
  };
  D.d_nebula = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.translate(Math.cos(i * 2.1 + t * 0.1) * 1.2, Math.sin(i * 1.7 + t * 0.13) * 0.7);
      glowDot(ctx, i % 2 ? c : mix(c, '#ffffff', 0.25), 1.6 + (i % 3) * 0.5, 0.16);
      ctx.restore();
    }
  };
  D.d_gear = (ctx, o, c, t, b) => {
    const n = 10;
    ctx.beginPath();
    for (let i = 0; i < n * 4; i++) {
      const a = (i / (n * 4)) * TAU;
      const r = (i % 4) < 2 ? 0.95 : 0.75;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = mix(c, '#000000', 0.65);
    ctx.fill();
    ctx.strokeStyle = rgba(c, 0.9); ctx.lineWidth = 0.06; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 0.35, 0, TAU);
    ctx.strokeStyle = c; ctx.lineWidth = 0.08; ctx.stroke();
  };
  D.d_chain = (ctx, o, c, t, b) => {
    ctx.strokeStyle = rgba(c, 0.85); ctx.lineWidth = 0.07;
    for (let i = -2; i < 2; i++) {
      ctx.beginPath();
      if (i % 2) ctx.ellipse(0, i * 0.25 + 0.12, 0.05, 0.16, 0, 0, TAU);
      else ctx.ellipse(0, i * 0.25 + 0.12, 0.13, 0.16, 0, 0, TAU);
      ctx.stroke();
    }
  };
  D.d_arrow = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= 0.5 + 0.5 * b;
    ctx.beginPath(); ctx.moveTo(-0.4, -0.45); ctx.lineTo(0.2, 0); ctx.lineTo(-0.4, 0.45);
    ctx.strokeStyle = rgba(c, 0.4); ctx.lineWidth = 0.28; ctx.stroke();
    ctx.strokeStyle = mix(c, '#ffffff', 0.5); ctx.lineWidth = 0.09; ctx.stroke();
  };
  D.d_spark = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = mix(c, '#ffffff', 0.4);
    for (let i = 0; i < 12; i++) {
      const ph = (t * 0.35 + i * 0.137 + o.x * 0.01) % 1;
      const x = Math.sin(i * 12.9898 + o.x) * 1.2;
      const y = 1 - ph * 2.4;
      const s = 0.06 + 0.06 * Math.sin(i);
      ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.9;
      ctx.fillRect(x - s, y - s, s * 2, s * 2);
    }
  };
  D.d_bolt = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    const flick = (Math.sin(t * 23 + o.x) > 0.2 ? 1 : 0.35) * (0.5 + 0.5 * b);
    ctx.globalAlpha *= flick;
    ctx.beginPath(); ctx.moveTo(0.1, -0.7); ctx.lineTo(-0.25, 0.05); ctx.lineTo(0.08, 0.05); ctx.lineTo(-0.12, 0.7); ctx.lineTo(0.3, -0.12); ctx.lineTo(-0.02, -0.12); ctx.closePath();
    ctx.fillStyle = mix(c, '#ffffff', 0.5); ctx.fill();
    ctx.strokeStyle = rgba(c, 0.6); ctx.lineWidth = 0.12; ctx.stroke();
  };
  D.d_shard = (ctx, o, c, t, b) => {
    ctx.beginPath(); ctx.moveTo(0, -0.7); ctx.lineTo(0.3, 0.1); ctx.lineTo(0, 0.7); ctx.lineTo(-0.22, 0); ctx.closePath();
    const g = ctx.createLinearGradient(-0.3, -0.7, 0.3, 0.7);
    g.addColorStop(0, rgba(mix(c, '#ffffff', 0.4), 0.8)); g.addColorStop(1, rgba(c, 0.15));
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = rgba(c, 0.9); ctx.lineWidth = 0.04; ctx.stroke();
  };
  D.d_crystal = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    glowDot(ctx, c, 1.1, 0.2 + 0.25 * b);
    ctx.globalCompositeOperation = 'source-over';
    const pts = [[0, -0.8], [0.35, -0.3], [0.3, 0.6], [-0.3, 0.6], [-0.35, -0.3]];
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath();
    ctx.fillStyle = rgba(c, 0.4); ctx.fill();
    ctx.strokeStyle = mix(c, '#ffffff', 0.5); ctx.lineWidth = 0.05; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -0.8); ctx.lineTo(0, 0.6); ctx.moveTo(-0.35, -0.3); ctx.lineTo(0.35, -0.3);
    ctx.strokeStyle = rgba('#ffffff', 0.3); ctx.stroke();
  };
  D.d_line = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(-3, 0, 3, 0);
    g.addColorStop(0, rgba(c, 0)); g.addColorStop(0.5, rgba(c, 0.6 + 0.4 * b)); g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(-3, -0.06, 6, 0.12);
    ctx.globalAlpha *= 0.4;
    ctx.fillRect(-3, -0.2, 6, 0.4);
  };
  D.d_orbit = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU);
    ctx.strokeStyle = rgba(c, 0.3); ctx.lineWidth = 0.04; ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = t * (1 + i * 0.3) + (i * TAU) / 3;
      ctx.save(); ctx.translate(Math.cos(a), Math.sin(a)); glowDot(ctx, c, 0.3, 0.9); ctx.restore();
    }
    glowDot(ctx, mix(c, '#ffffff', 0.5), 0.35, 0.8);
  };
  D.d_pillar = (ctx, o, c, t, b) => {
    const g = ctx.createLinearGradient(-0.3, 0, 0.3, 0);
    g.addColorStop(0, rgba(c, 0.05)); g.addColorStop(0.5, rgba(c, 0.35)); g.addColorStop(1, rgba(c, 0.05));
    ctx.fillStyle = g;
    ctx.fillRect(-0.3, -0.5, 0.6, 1);
    ctx.fillStyle = rgba(mix(c, '#ffffff', 0.4), 0.5 + 0.4 * b);
    ctx.fillRect(-0.04, -0.5, 0.08, 1);
  };
  D.d_skull = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    glowDot(ctx, c, 1.4, 0.18 + 0.2 * b);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = rgba(mix(c, '#ffffff', 0.6), 0.9);
    ctx.beginPath(); ctx.arc(0, -0.15, 0.55, Math.PI * 0.9, Math.PI * 2.1); ctx.lineTo(0.35, 0.5); ctx.lineTo(-0.35, 0.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(-0.2, -0.1, 0.14, 0, TAU); ctx.arc(0.2, -0.1, 0.14, 0, TAU); ctx.fill();
    ctx.fillRect(-0.04, 0.12, 0.08, 0.12);
    ctx.fillStyle = rgba(c, 0.9 * b);
    ctx.beginPath(); ctx.arc(-0.2, -0.1, 0.06, 0, TAU); ctx.arc(0.2, -0.1, 0.06, 0, TAU); ctx.fill();
  };
  D.d_wave = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const x = -3 + i * 0.1;
      const y = Math.sin(x * 2 + t * 3) * (0.25 + 0.25 * b);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.strokeStyle = rgba(c, 0.8); ctx.lineWidth = 0.06; ctx.stroke();
  };
  D.d_eq = (ctx, o, c, t, b) => {
    ctx.globalCompositeOperation = 'lighter';
    const spec = R.spectrum || [];
    for (let i = 0; i < 6; i++) {
      const v = spec.length ? spec[(i * 3 + 2) % spec.length] : 0.3 + 0.3 * Math.abs(Math.sin(t * 3 + i));
      const h = 0.1 + v * 1.4;
      ctx.fillStyle = rgba(mix(c, '#ffffff', i / 10), 0.8);
      ctx.fillRect(-0.75 + i * 0.26, 0.5 - h, 0.18, h);
    }
  };
  D.d_text = (ctx, o, c, t, b) => {
    const txt = o.txt || 'Text';
    ctx.font = '800 0.7px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 0.14;
    ctx.strokeStyle = rgba('#000000', 0.6);
    ctx.strokeText(txt, 0, 0);
    ctx.fillStyle = c;
    ctx.fillText(txt, 0, 0);
  };
  D.startpos = (ctx, o, c, t) => {
    ctx.strokeStyle = '#39ff88'; ctx.lineWidth = 0.06;
    ctx.strokeRect(-0.45, -0.45, 0.9, 0.9);
    ctx.beginPath(); ctx.moveTo(-0.2, -0.25); ctx.lineTo(0.25, 0); ctx.lineTo(-0.2, 0.25); ctx.closePath();
    ctx.fillStyle = '#39ff88'; ctx.fill();
  };
  const TRIG_COL = { t_col: '#36c6ff', t_flash: '#ffffff', t_shake: '#ff9f40', t_energy: '#ff4fd8' };
  const TRIG_TXT = { t_col: 'COL', t_flash: 'FLASH', t_shake: 'SHAKE', t_energy: 'ENERGY' };
  for (const k in TRIG_COL) D[k] = (ctx, o) => {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath(); ctx.arc(0, 0, 0.42, 0, TAU); ctx.fill();
    ctx.strokeStyle = k === 't_col' ? o.to || TRIG_COL[k] : TRIG_COL[k]; ctx.lineWidth = 0.08; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '700 0.22px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(TRIG_TXT[k], 0, k === 't_col' ? -0.07 : 0);
    if (k === 't_col') { ctx.font = '700 0.2px sans-serif'; ctx.fillText(String(o.ch || '1').toUpperCase(), 0, 0.15); }
    if (k === 't_energy') { ctx.font = '700 0.2px sans-serif'; ctx.fillText(String(o.e || 0), 0, 0.2); }
  };
  R.TRIG_COL = TRIG_COL;

  // Default colour channel for each type
  R.defaultCh = function (t) {
    const c = T[t] ? T[t].cat : '';
    if (c === 'solid') return 1;
    if (c === 'hazard') return t === 'bhole' ? 4 : 2;
    if (t === 'd_block') return 3;
    if (c === 'deco') return 4;
    return 2;
  };

  // Resolve object colour (channel number/name or #hex)
  R.colorOf = function (o, colors) {
    let c = o.c;
    if (c == null) c = R.defaultCh(o.t);
    if (typeof c === 'string' && c[0] === '#') return c;
    return colors.get(String(c));
  };

  // Draw one object at its world position (ctx already in world space: 1 unit=1 block, y down)
  R.drawObj = function (ctx, o, colors, t, beat, mods) {
    const fn = D[o.t];
    if (!fn) return;
    const col = R.colorOf(o, colors);
    ctx.save();
    let x = o.x, y = -o.y, rot = o.r || 0, sc = (T[o.t].scalable ? o.s || 1 : 1);
    let al = o.al != null && o.t !== 'd_block' ? o.al : 1;
    if (o.a && T[o.t].cat === 'deco') {
      const a = R.animOf(o, t, beat);
      x += a.dx; y -= a.dy; rot += a.rot; sc *= a.sc; al *= a.al;
    }
    if (mods && mods.alpha != null) al *= mods.alpha;
    ctx.translate(x, y);
    if (rot) ctx.rotate((rot * Math.PI) / 180);
    if (T[o.t].cat === 'portal') { /* portals stretch themselves */ }
    else if (sc !== 1) ctx.scale(sc, sc);
    if (o.fx) ctx.scale(-1, 1);
    ctx.globalAlpha = al;
    fn(ctx, o, col, t, beat);
    ctx.restore();
  };

  /* ---------------- player icons ---------------- */
  R.ICONS = 6; // number of cube styles
  function cubeFace(ctx, p, s, style) {
    const c1 = p.c1, c2 = p.c2;
    ctx.fillStyle = c1;
    ctx.fillRect(-0.5 * s, -0.5 * s, s, s);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 0.08 * s;
    ctx.strokeRect(-0.5 * s, -0.5 * s, s, s);
    ctx.fillStyle = c2;
    switch (style % R.ICONS) {
      case 0:
        ctx.fillRect(-0.3 * s, -0.3 * s, 0.6 * s, 0.6 * s);
        ctx.fillStyle = c1; ctx.fillRect(-0.16 * s, -0.16 * s, 0.32 * s, 0.32 * s);
        break;
      case 1:
        ctx.fillRect(-0.32 * s, -0.25 * s, 0.22 * s, 0.22 * s);
        ctx.fillRect(0.1 * s, -0.25 * s, 0.22 * s, 0.22 * s);
        ctx.fillRect(-0.3 * s, 0.12 * s, 0.6 * s, 0.12 * s);
        break;
      case 2:
        ctx.beginPath(); ctx.moveTo(0, -0.35 * s); ctx.lineTo(0.35 * s, 0); ctx.lineTo(0, 0.35 * s); ctx.lineTo(-0.35 * s, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#000'; ctx.fillRect(-0.06 * s, -0.06 * s, 0.12 * s, 0.12 * s);
        break;
      case 3:
        ctx.fillRect(-0.5 * s, -0.5 * s, 0.5 * s, 0.5 * s);
        ctx.fillRect(0, 0, 0.5 * s, 0.5 * s);
        ctx.strokeRect(-0.5 * s, -0.5 * s, s, s);
        break;
      case 4:
        ctx.beginPath(); ctx.arc(0, 0, 0.3 * s, 0, TAU); ctx.fill();
        ctx.fillStyle = c1; ctx.beginPath(); ctx.arc(0.08 * s, -0.05 * s, 0.12 * s, 0, TAU); ctx.fill();
        break;
      case 5:
        for (let i = 0; i < 3; i++) ctx.fillRect(-0.4 * s, (-0.32 + i * 0.25) * s, 0.8 * s, 0.12 * s);
        break;
    }
  }
  R.cubeFace = cubeFace;

  // p: {mode, c1, c2, icon, rot(deg), mini, gs, t, onG, vy, legPh}
  R.drawPlayer = function (ctx, p) {
    const s = p.mini ? 0.6 : 1;
    ctx.save();
    ctx.translate(p.x, -p.y);
    // glow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    glowDot(ctx, p.c2, 1.1 * s, 0.35);
    ctx.restore();
    const flip = p.gs < 0 ? -1 : 1;
    switch (p.mode) {
      case 'cube':
        ctx.rotate((p.rot * Math.PI) / 180);
        cubeFace(ctx, p, s * 0.98, p.icon);
        break;
      case 'ship': {
        ctx.scale(1, flip);
        ctx.rotate((-p.rot * Math.PI) / 180 * flip);
        ctx.save(); ctx.translate(-0.05 * s, -0.2 * s); cubeFace(ctx, p, 0.5 * s, p.icon); ctx.restore();
        ctx.beginPath();
        ctx.moveTo(-0.65 * s, 0.05 * s); ctx.lineTo(0.7 * s, 0.12 * s); ctx.lineTo(0.35 * s, 0.38 * s); ctx.lineTo(-0.55 * s, 0.38 * s); ctx.closePath();
        ctx.fillStyle = p.c1; ctx.fill();
        ctx.strokeStyle = '#000'; ctx.lineWidth = 0.07 * s; ctx.stroke();
        ctx.fillStyle = p.c2; ctx.fillRect(-0.4 * s, 0.16 * s, 0.5 * s, 0.1 * s);
        break;
      }
      case 'ball': {
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.beginPath(); ctx.arc(0, 0, 0.46 * s, 0, TAU);
        ctx.fillStyle = p.c1; ctx.fill();
        ctx.strokeStyle = '#000'; ctx.lineWidth = 0.07 * s; ctx.stroke();
        ctx.fillStyle = p.c2;
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 0.36 * s, -0.35, 0.35); ctx.closePath(); ctx.fill();
        }
        ctx.beginPath(); ctx.arc(0, 0, 0.12 * s, 0, TAU); ctx.fillStyle = '#000'; ctx.fill();
        break;
      }
      case 'ufo': {
        ctx.scale(1, flip);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.beginPath(); ctx.arc(0, -0.05 * s, 0.32 * s, Math.PI, 0);
        ctx.fillStyle = 'rgba(180,240,255,0.35)'; ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.04 * s; ctx.stroke();
        ctx.save(); ctx.translate(0, -0.12 * s); cubeFace(ctx, p, 0.32 * s, p.icon); ctx.restore();
        ctx.beginPath(); ctx.ellipse(0, 0.12 * s, 0.6 * s, 0.2 * s, 0, 0, TAU);
        ctx.fillStyle = p.c1; ctx.fill();
        ctx.strokeStyle = '#000'; ctx.lineWidth = 0.06 * s; ctx.stroke();
        ctx.fillStyle = p.c2;
        for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.arc(i * 0.2 * s, 0.13 * s, 0.05 * s, 0, TAU); ctx.fill(); }
        break;
      }
      case 'wave': {
        ctx.rotate((-p.rot * Math.PI) / 180);
        const w = 0.48 * s;
        ctx.beginPath(); ctx.moveTo(-w, -w * 0.85); ctx.lineTo(w, 0); ctx.lineTo(-w, w * 0.85); ctx.lineTo(-w * 0.45, 0); ctx.closePath();
        ctx.fillStyle = p.c1; ctx.fill();
        ctx.strokeStyle = '#000'; ctx.lineWidth = 0.07 * s; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-w * 0.55, -w * 0.4); ctx.lineTo(w * 0.35, 0); ctx.lineTo(-w * 0.55, w * 0.4); ctx.closePath();
        ctx.fillStyle = p.c2; ctx.fill();
        break;
      }
      case 'robot': {
        ctx.scale(1, flip);
        const lp = p.onG ? Math.sin(p.legPh) * 0.18 : 0.12;
        ctx.strokeStyle = p.c2; ctx.lineWidth = 0.12 * s; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-0.18 * s, 0.1 * s); ctx.lineTo((-0.22 + lp) * s, 0.47 * s);
        ctx.moveTo(0.18 * s, 0.1 * s); ctx.lineTo((0.22 - lp) * s, 0.47 * s);
        ctx.stroke();
        ctx.save(); ctx.translate(0, -0.12 * s); cubeFace(ctx, p, 0.66 * s, p.icon); ctx.restore();
        ctx.fillStyle = '#fff'; ctx.fillRect(0.12 * s, -0.25 * s, 0.14 * s, 0.1 * s);
        break;
      }
      case 'spider': {
        ctx.scale(1, flip);
        ctx.strokeStyle = p.c2; ctx.lineWidth = 0.08 * s; ctx.lineCap = 'round';
        const lp = p.onG ? Math.sin(p.legPh) * 0.12 : 0.05;
        ctx.beginPath();
        for (const sd of [-1, 1]) {
          ctx.moveTo(0.12 * sd * s, 0.05 * s); ctx.lineTo(0.38 * sd * s, (0.05 + lp * sd) * s); ctx.lineTo(0.48 * sd * s, 0.46 * s);
          ctx.moveTo(0.05 * sd * s, 0.1 * s); ctx.lineTo(0.22 * sd * s, (0.25 - lp * sd) * s); ctx.lineTo(0.2 * sd * s, 0.46 * s);
        }
        ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, -0.08 * s, 0.38 * s, 0.26 * s, 0, 0, TAU);
        ctx.fillStyle = p.c1; ctx.fill();
        ctx.strokeStyle = '#000'; ctx.lineWidth = 0.06 * s; ctx.stroke();
        ctx.fillStyle = p.c2; ctx.fillRect(-0.18 * s, -0.16 * s, 0.36 * s, 0.1 * s);
        ctx.fillStyle = '#fff'; ctx.fillRect(0.14 * s, -0.12 * s, 0.1 * s, 0.08 * s);
        break;
      }
      case 'swing': {
        ctx.scale(1, flip);
        ctx.rotate((-p.rot * Math.PI) / 180);
        ctx.beginPath(); ctx.moveTo(0, -0.42 * s); ctx.lineTo(0.42 * s, 0); ctx.lineTo(0, 0.42 * s); ctx.lineTo(-0.42 * s, 0); ctx.closePath();
        ctx.fillStyle = p.c1; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 0.06 * s; ctx.stroke();
        ctx.fillStyle = p.c2;
        ctx.beginPath(); ctx.moveTo(-0.38 * s, -0.05 * s); ctx.lineTo(-0.62 * s, -0.36 * s); ctx.lineTo(-0.5 * s, 0.05 * s); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(0.38 * s, -0.05 * s); ctx.lineTo(0.62 * s, -0.36 * s); ctx.lineTo(0.5 * s, 0.05 * s); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(0, 0, 0.14 * s, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
        break;
      }
    }
    ctx.restore();
  };

  /* ---------------- background ---------------- */
  function hash(n) {
    const x = Math.sin(n * 127.1) * 43758.5453;
    return x - Math.floor(x);
  }
  // camX, camY: world coords of view bottom-left; W,H: view size in blocks; bs: px per block
  R.drawBackground = function (ctx, cw, ch, camX, camY, colors, t, beat, energy) {
    const bg = colors.get('bg');
    const g = ctx.createLinearGradient(0, 0, 0, ch);
    g.addColorStop(0, mix(bg, '#000000', 0.55));
    g.addColorStop(0.65, bg);
    g.addColorStop(1, mix(bg, '#ffffff', 0.08));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);
    // far stars
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sx = camX * 6;
    for (let layer = 0; layer < 2; layer++) {
      const par = layer ? 0.35 : 0.15;
      const span = cw + 200;
      for (let i = 0; i < 70; i++) {
        const bx = hash(i * 3.1 + layer * 91) * span;
        let x = (bx - sx * par) % span;
        if (x < 0) x += span;
        x -= 100;
        const y = hash(i * 7.7 + layer * 13) * ch * 0.85 + camY * 3 * par;
        const tw = 0.5 + 0.5 * Math.sin(t * (1 + hash(i) * 3) + i);
        const r = (layer ? 1.6 : 1) * (0.6 + hash(i * 5.3) * 1.2);
        ctx.fillStyle = rgba(mix(bg, '#ffffff', 0.75), 0.25 + 0.5 * tw);
        ctx.fillRect(x, y % ch, r, r);
      }
    }
    // nebula blobs
    const ac = colors.get('4');
    for (let i = 0; i < 5; i++) {
      const span = cw * 2.2;
      let x = (hash(i * 11.3) * span - camX * 8 * 0.08) % span;
      if (x < 0) x += span;
      x -= cw * 0.6;
      const y = ch * (0.2 + hash(i * 4.1) * 0.5);
      const r = ch * (0.35 + hash(i * 2.7) * 0.35);
      const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
      gg.addColorStop(0, rgba(i % 2 ? ac : mix(bg, '#ffffff', 0.25), 0.08 + 0.05 * beat * Math.min(1, energy)));
      gg.addColorStop(1, rgba(bg, 0));
      ctx.fillStyle = gg;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
    // big parallax outlines
    ctx.save();
    const par = 0.12;
    const unit = ch / 5;
    ctx.strokeStyle = rgba(mix(bg, '#ffffff', 0.4), 0.06 + 0.04 * beat);
    ctx.lineWidth = 2;
    const off = (camX * 48 * par) % (unit * 2.2);
    for (let i = -1; i < cw / (unit * 2.2) + 2; i++) {
      const x = i * unit * 2.2 - off;
      const k = Math.floor((camX * 48 * par) / (unit * 2.2)) + i;
      const h = 1 + hash(k) * 2.2;
      ctx.save();
      ctx.translate(x, ch - unit * h + camY * 4);
      ctx.rotate(hash(k * 3) * 0.6 - 0.3 + t * 0.03 * (hash(k) - 0.5));
      ctx.strokeRect(-unit * 0.6, -unit * 0.6, unit * 1.2, unit * 1.2);
      ctx.restore();
    }
    ctx.restore();
  };

  /* ---------------- ground / ceiling ---------------- */
  R.drawGround = function (ctx, x0, x1, y, colors, beat, flip, camX) {
    const gc = colors.get('g');
    const lc = colors.get('l');
    const depth = 20;
    ctx.save();
    const top = -y;
    const g = ctx.createLinearGradient(0, top, 0, top + depth * (flip ? -1 : 1) * 0.4);
    g.addColorStop(0, mix(gc, '#ffffff', 0.04));
    g.addColorStop(1, mix(gc, '#000000', 0.6));
    ctx.fillStyle = g;
    if (!flip) ctx.fillRect(x0, top, x1 - x0, depth);
    else ctx.fillRect(x0, top - depth, x1 - x0, depth);
    // tiles
    ctx.strokeStyle = rgba(mix(gc, '#ffffff', 0.3), 0.18);
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    const s = 4;
    for (let x = Math.floor(x0 / s) * s; x < x1 + s; x += s) {
      const d = flip ? -1 : 1;
      ctx.moveTo(x, top + 0.2 * d); ctx.lineTo(x, top + 4 * d);
      ctx.moveTo(x - 0.2, top + 2.4 * d); ctx.lineTo(x + s - 0.2, top + 2.4 * d);
    }
    ctx.stroke();
    // line glow
    const lg = ctx.createLinearGradient(x0, 0, x1, 0);
    lg.addColorStop(0, rgba(lc, 0));
    lg.addColorStop(0.15, rgba(lc, 0.95));
    lg.addColorStop(0.85, rgba(lc, 0.95));
    lg.addColorStop(1, rgba(lc, 0));
    ctx.fillStyle = lg;
    ctx.fillRect(x0, top - 0.04, x1 - x0, 0.08);
    ctx.globalAlpha = 0.25 + 0.25 * beat;
    ctx.fillRect(x0, top - 0.16, x1 - x0, 0.32);
    ctx.restore();
  };

  /* ---------------- particles ---------------- */
  R.Particles = class {
    constructor() { this.p = []; }
    add(x, y, vx, vy, life, size, col, opts) {
      if (this.p.length > 900) this.p.shift();
      this.p.push(Object.assign({ x, y, vx, vy, life, max: life, size, col, g: 0, sq: true, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8, add: true }, opts || {}));
    }
    burst(x, y, n, col, spd, life, size, opts) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = spd * (0.3 + Math.random() * 0.7);
        this.add(x, y, Math.cos(a) * v, Math.sin(a) * v, life * (0.5 + Math.random() * 0.5), size * (0.5 + Math.random()), col, opts);
      }
    }
    ring(x, y, col, r0, r1, life, width) {
      if (this.p.length > 900) this.p.shift();
      this.p.push({ ring: true, x, y, r0, r1, life, max: life, col, w: width || 0.12 });
    }
    update(dt) {
      const P = this.p;
      let w = 0;
      for (let i = 0; i < P.length; i++) {
        const q = P[i];
        q.life -= dt;
        if (q.life <= 0) continue;
        if (!q.ring) {
          q.x += q.vx * dt; q.y += q.vy * dt; q.vy -= q.g * dt; q.rot += q.vr * dt;
          if (q.drag) { q.vx *= 1 - q.drag * dt; q.vy *= 1 - q.drag * dt; }
        }
        P[w++] = q;
      }
      P.length = w;
    }
    draw(ctx) {
      ctx.save();
      for (const q of this.p) {
        const u = q.life / q.max;
        ctx.globalCompositeOperation = q.add === false ? 'source-over' : 'lighter';
        if (q.ring) {
          ctx.globalAlpha = u;
          ctx.strokeStyle = q.col;
          ctx.lineWidth = q.w * u;
          ctx.beginPath();
          ctx.arc(q.x, -q.y, q.r0 + (q.r1 - q.r0) * (1 - u) * (2 - (1 - u)), 0, TAU);
          ctx.stroke();
          continue;
        }
        ctx.globalAlpha = Math.min(1, u * 1.5);
        ctx.fillStyle = q.col;
        const s = q.size * (q.shrink === false ? 1 : 0.3 + 0.7 * u);
        if (q.sq) {
          ctx.save(); ctx.translate(q.x, -q.y); ctx.rotate(q.rot); ctx.fillRect(-s / 2, -s / 2, s, s); ctx.restore();
        } else {
          ctx.beginPath(); ctx.arc(q.x, -q.y, s / 2, 0, TAU); ctx.fill();
        }
      }
      ctx.restore();
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
