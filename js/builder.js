/* VOID PULSE — level builder DSL used to author the official levels.
 * ASCII sections: rows top -> bottom, the last row sits on the ground line.
 */
(function (G) {
  'use strict';
  const VP = G.VP;
  const T = VP.TYPES;

  // ASCII legend: char -> [type, props]
  const LEG = {
    '#': ['block', { c: 1 }], '%': ['block', { c: 5 }], '$': ['brick', { c: 1 }], '&': ['tile', { c: 5 }], '+': ['grid', { c: 1 }],
    '-': ['slab', { c: 1 }], '_': ['slab', { c: 1, r: 180 }],
    ':': ['d_block', { c: 3, z: -1 }],
    '^': ['spike', {}], 'v': ['spike', { r: 180 }], '>': ['spike', { r: 90 }], '<': ['spike', { r: 270 }],
    'i': ['sspike', {}], '!': ['sspike', { r: 180 }],
    'o': ['orb_y'], 'p': ['orb_p'], 'r': ['orb_r'], 'b': ['orb_b'], 'g': ['orb_g'], 'k': ['orb_k'],
    'y': ['pad_y'], 'j': ['pad_p'], 'e': ['pad_r'], 'u': ['pad_b'], 'a': ['pad_y', { r: 180 }], 'n': ['pad_b', { r: 180 }], 'J': ['pad_p', { r: 180 }],
    'C': ['p_cube'], 'S': ['p_ship'], 'B': ['p_ball'], 'U': ['p_ufo'], 'W': ['p_wave'], 'R': ['p_robot'], 'P': ['p_spider'], 'G': ['p_swing'],
    'F': ['p_gup'], 'N': ['p_gdown'], 'm': ['p_mini'], 'M': ['p_big'],
    '1': ['p_spd0'], '2': ['p_spd1'], '3': ['p_spd2'], '4': ['p_spd3'], '5': ['p_spd4'],
    'z': ['saw', { s: 1 }], 'Z': ['saw', { s: 2 }], 'Q': ['saw', { s: 3 }],
    'h': ['bhole', { s: 1 }], 'H': ['bhole', { s: 1.6 }],
  };
  VP.ASCII_LEGEND = LEG;

  class Builder {
    constructor(meta) {
      this.L = Object.assign(VP.newLevel(meta.name), meta);
      this.L.ch = Object.assign({}, VP.DEFAULT_CH, meta.ch || {});
      this.L.objs = [];
      this.x = 0;
      this.portalH = null; // overrides for next mode portal bounds
    }
    o(t, x, y, p) {
      const o = { t, x, y };
      if (p) Object.assign(o, p);
      this.L.objs.push(o);
      return o;
    }
    cell(t, cx, cy, p) {
      const d = T[t];
      const r = (p && p.r) || 0;
      const off = d.off ? VP.rot(d.off[0], d.off[1], r) : [0, 0];
      return this.o(t, cx + 0.5 + off[0], cy + 0.5 + off[1], p);
    }
    // Place an ASCII section at the cursor. opt: {y, b:[b0,b1] for corridor portals, map:{char:[type,props]}}
    sec(str, opt) {
      opt = opt || {};
      const rows = str.split('\n').map((s) => s.trim()).filter((s) => s.length);
      const w = Math.max(...rows.map((r) => r.length));
      const y0 = opt.y || 0;
      const x0 = this.x;
      for (let ri = 0; ri < rows.length; ri++) {
        const cy = y0 + rows.length - 1 - ri;
        const row = rows[ri];
        for (let ci = 0; ci < row.length; ci++) {
          const ch = row[ci];
          const lg = (opt.map && opt.map[ch]) || LEG[ch];
          if (!lg) continue;
          const props = Object.assign({}, lg[1] || {});
          if (opt.c != null && props.c === 1) props.c = opt.c;
          const o = this.cell(lg[0], x0 + ci, cy, props);
          const mode = T[lg[0]].ptl && T[lg[0]].ptl.mode;
          if (mode && VP.BOUNDED[mode]) {
            const b = opt.b || [y0 + (opt.by || 0), y0 + (opt.by || 0) + VP.BOUNDED[mode]];
            o.b0 = b[0]; o.b1 = b[1];
          }
        }
      }
      this.x += w;
      return { x0, x1: this.x };
    }
    gap(n) { this.x += n; return this; }
    // Tall transition portal at the cursor. opt: {y, s, b0}
    tp(type, opt) {
      opt = opt || {};
      const t = T[type];
      const mode = t.ptl && t.ptl.mode;
      const s = opt.s != null ? opt.s : 10 / 3;
      const y = opt.y != null ? opt.y : 5;
      const o = this.o(type, this.x + 1.5, y, s !== 1 ? { s } : {});
      if (mode && VP.BOUNDED[mode]) {
        o.b0 = opt.b0 != null ? opt.b0 : 0;
        o.b1 = o.b0 + VP.BOUNDED[mode];
      }
      if (mode && opt.fg !== 0) o.fg = opt.fg || (VP.BOUNDED[mode] ? undefined : 1);
      if (o.fg === undefined) delete o.fg;
      this.x += opt.w || 3;
      return o;
    }

    // Fill a corridor from per-column open intervals. lo/hi are floats, quantised to 0.5.
    fillCorridor(x0, lo, hi, b0, b1, c, c2, skip) {
      for (let i = 0; i < lo.length; i++) {
        const cx = x0 + i;
        let l = Math.max(b0, Math.floor(lo[i] * 2) / 2);
        let h = Math.min(b1, Math.ceil(hi[i] * 2) / 2);
        const put = (t, y, p) => { if (!skip || !skip(cx + 0.5, y + 0.5)) this.cell(t, cx, y, p); };
        for (let y = b0; y + 1 <= l; y++) put('block', y, { c });
        if (l % 1 === 0.5) put('slab', Math.floor(l), { c, r: 180 });
        const hs = Math.ceil(h);
        if (h % 1 === 0.5) put('slab', Math.floor(h), { c: c2 || c });
        for (let y = hs; y < b1; y++) put('block', y, { c: c2 || c });
      }
    }
    // Corridor following a path function y(xLocal); half = half opening around the path.
    pathCorridor(len, yAt, half, opt) {
      opt = opt || {};
      const hw = opt.hw != null ? opt.hw : 0.4;
      const b0 = opt.b0 != null ? opt.b0 : 0, b1 = opt.b1 != null ? opt.b1 : 10;
      const lo = [], hi = [];
      for (let c = 0; c < len; c++) {
        let mn = Infinity, mx = -Infinity;
        for (let x = c - hw - 0.05; x <= c + 1 + hw + 0.05; x += 0.05) {
          const y = yAt(Math.max(0, Math.min(len, x)));
          if (y < mn) mn = y;
          if (y > mx) mx = y;
        }
        const hf = typeof half === 'function' ? half(c) : half;
        lo.push(mn - hf);
        hi.push(mx + hf);
      }
      if (opt.clearStart) for (let c = 0; c < opt.clearStart; c++) { lo[c] = b0; hi[c] = b1; }
      if (opt.clearEnd) for (let c = len - opt.clearEnd; c < len; c++) { lo[c] = b0; hi[c] = b1; }
      const x0 = this.x;
      // black holes sitting in cavities carved into the walls: [xLocal, side(+1 above/-1 below), scale]
      const holes = (opt.holes || []).map(([hx, side, s]) => {
        s = s || 1;
        const hf = typeof half === 'function' ? half(Math.floor(hx)) : half;
        const y = yAt(hx) + side * (hf + 0.55 + 0.7 * s);
        this.o('bhole', x0 + hx, y, { s });
        return [x0 + hx, y, 0.75 + 0.75 * s];
      });
      const skip = holes.length ? (x, y) => holes.some(([hx, hy, r]) => (x - hx) ** 2 + (y - hy) ** 2 < r * r) : null;
      this.fillCorridor(x0, lo, hi, b0, b1, opt.c || 1, opt.c2, skip);
      this.x += len;
      return { x0, x1: this.x, yAt: (x) => yAt(x - x0) };
    }
    // Smooth (cosine) path through control points [[x,y],...]
    static smooth(pts) {
      return (x) => {
        if (x <= pts[0][0]) return pts[0][1];
        for (let i = 1; i < pts.length; i++) {
          if (x <= pts[i][0]) {
            const a = pts[i - 1], b = pts[i];
            const u = (x - a[0]) / (b[0] - a[0]);
            return a[1] + (b[1] - a[1]) * (1 - Math.cos(Math.PI * u)) / 2;
          }
        }
        return pts[pts.length - 1][1];
      };
    }
    // Zig-zag path for the wave: segs [[len, dir], ...], dir in {1,-1,0}
    static zig(y0, segs, slope) {
      const pts = [[0, y0]];
      let x = 0, y = y0;
      for (const [n, d] of segs) { x += n; y += d * n * slope; pts.push([x, y]); }
      const f = (xx) => {
        if (xx <= 0) return y0;
        for (let i = 1; i < pts.length; i++) if (xx <= pts[i][0]) {
          const a = pts[i - 1], b = pts[i];
          return a[1] + ((b[1] - a[1]) * (xx - a[0])) / (b[0] - a[0]);
        }
        return pts[pts.length - 1][1];
      };
      f.len = x;
      return f;
    }

    // Build an ASCII row: len columns of '.', with ranges [[a,b),...] set to ch
    static line(len, ranges, ch) {
      const a = new Array(len).fill('.');
      for (const r of ranges) for (let i = r[0]; i < r[1]; i++) a[i] = r[2] || ch;
      return a.join('');
    }
    // Rows from a spec: {h, len, rows: {rowIndexFromBottom: [[a,b,ch],...]}}
    static grid(len, h, spec) {
      const out = [];
      for (let y = h - 1; y >= 0; y--) out.push(Builder.line(len, spec[y] || [], '#'));
      return out.join('\n');
    }
    trig(t, x, p) { return this.o(t, x, 12, p); }
    col(x, ch, to, d) { return this.trig('t_col', x, { ch: String(ch), to, d: d == null ? 0.6 : d }); }
    flash(x, to, d) { return this.trig('t_flash', x, { to: to || '#ffffff', d: d || 0.4 }); }
    shake(x, n, d) { return this.trig('t_shake', x, { n: n || 0.4, d: d || 0.5 }); }
    energy(x, n) { return this.trig('t_energy', x, { e: n }); }
    deco(t, x, y, p) { return this.o(t, x, y, Object.assign({ z: -1 }, p || {})); }
    done(extra) {
      this.L.len = Math.ceil(this.x + (extra || 14));
      return this.L;
    }
  }
  VP.Builder = Builder;
})(typeof window !== 'undefined' ? window : globalThis);
