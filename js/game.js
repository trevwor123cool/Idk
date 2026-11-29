/* VOID PULSE — play session (loop, input, camera, effects, practice mode). */
(function (G) {
  'use strict';
  const VP = G.VP;
  const R = VP.R;
  const A = VP.Audio;
  const DTMS = VP.DT * 1000;

  /* ---------------- input (timestamped, sub-frame accurate) ---------------- */
  const Input = (VP.Input = { hold: false, q: [], listeners: [], keys: new Set(), enabled: true });
  const JUMP_KEYS = new Set(['Space', 'ArrowUp', 'KeyW', 'Enter', 'NumpadEnter']);
  function push(down, t) {
    if (!Input.enabled) return;
    Input.q.push({ t: t || performance.now(), down });
  }
  Input.press = (t) => { if (!Input.down) { Input.down = true; push(true, t); } };
  Input.release = (t) => { if (Input.down && !Input.pointers.size && !Input.keyHeld()) { Input.down = false; push(false, t); } };
  Input.pointers = new Set();
  Input.keyHeld = () => { for (const k of Input.keys) if (JUMP_KEYS.has(k)) return true; return false; };
  Input.reset = () => { Input.q.length = 0; Input.down = false; Input.pointers.clear(); Input.keys.clear(); };
  Input.on = (fn) => Input.listeners.push(fn);
  Input.off = (fn) => { const i = Input.listeners.indexOf(fn); if (i >= 0) Input.listeners.splice(i, 1); };
  Input.bind = function (el) {
    const now = (e) => (e && e.timeStamp && e.timeStamp > 1e5 ? e.timeStamp : performance.now());
    window.addEventListener('keydown', (e) => {
      for (const fn of Input.listeners.slice()) if (fn(e) === false) return;
      if (JUMP_KEYS.has(e.code) && Input.active) {
        e.preventDefault();
        if (!e.repeat) { Input.keys.add(e.code); Input.press(now(e)); }
      }
    });
    window.addEventListener('keyup', (e) => {
      Input.keys.delete(e.code);
      if (JUMP_KEYS.has(e.code)) Input.release(now(e));
    });
    el.addEventListener('pointerdown', (e) => {
      if (!Input.active) return;
      if (e.button !== undefined && e.button > 0) return;
      e.preventDefault();
      Input.pointers.add(e.pointerId);
      Input.press(now(e));
    });
    const up = (e) => { if (Input.pointers.delete(e.pointerId)) Input.release(now(e)); };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', () => { Input.keys.clear(); Input.pointers.clear(); Input.release(); });
  };

  /* ---------------- game session ---------------- */
  class Game {
    // opts: {level, practice, startPos, fromEditor, onEnd(result), onPause(game), onProgress(pct, practice), icon}
    constructor(canvas, opts) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.o = opts;
      this.lvl = opts.level;
      this.C = VP.compile(this.lvl);
      this.P = R.prepare(this.lvl);
      this.colors = new R.Colors(this.lvl);
      this.parts = new R.Particles();
      this.practice = !!opts.practice;
      this.attempt = 0;
      this.jumps = 0;
      this.totalTime = 0;
      this.cps = [];
      this.paused = false;
      this.running = false;
      this.icon = opts.icon || { c1: '#39ff88', c2: '#22d3ee', icon: 0 };
      this.startSp = opts.startPos || null;
      this.startX = this.startSp ? this.startSp.x : 0;
      this.best = 0;
      this.tmp = [];
      this.raf = 0;
      this.loop = this.loop.bind(this);
      this.newBest = 0;
    }
    start() {
      this.running = true;
      Input.active = true;
      Input.reset();
      this.restart(true);
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
    destroy() {
      this.running = false;
      Input.active = false;
      cancelAnimationFrame(this.raf);
      A.stop(0.1);
    }
    // ---------- (re)spawning ----------
    restart(fresh) {
      const cp = this.practice && this.cps.length ? this.cps[this.cps.length - 1] : null;
      this.attempt++;
      this.dead = false;
      this.deathT = 0;
      this.won = false;
      this.winT = 0;
      this.flash = null;
      this.shakeAmt = 0; this.shakeEnd = 0;
      this.parts.p.length = 0;
      this.trail = [];
      this.waveTrail = [];
      this.t = 0;
      if (cp) {
        this.st = VP.clone(cp.st);
        this.colors.cur = Object.assign({}, cp.colors);
        this.colors.fades = {};
        this.trigIdx = cp.trigIdx;
        this.energy = cp.energy;
        this.songT = cp.songT;
        this.vis = Object.assign({}, cp.vis);
      } else {
        this.st = VP.newState(this.C, this.startSp || undefined);
        this.colors.reset();
        this.trigIdx = 0;
        this.energy = 1;
        // apply triggers before the start point instantly
        const T = this.P.triggers;
        while (this.trigIdx < T.length && T[this.trigIdx].x <= this.st.x) { this.fire(T[this.trigIdx], true); this.trigIdx++; }
        this.songT = this.st.x > 1 ? this.st.x / VP.SPEEDS[this.st.speed] : 0;
        this.vis = { rot: 0, camY: null, b0: this.st.b0, b1: isFinite(this.st.b1) ? this.st.b1 : null, legPh: 0 };
      }
      this.st.ev = [];
      this.simWall = performance.now();
      Input.q.length = 0;
      // keep hold state continuous (holding through a respawn = holding)
      this.hold = !!Input.down;
      this.nextAuto = this.st.x + 30;
      A.play(this.lvl.song || 0, this.songT, this.energy);
      this.camX = this.st.x - this.viewW() * 0.3;
      this.camY = null;
    }
    viewBS() {
      const w = this.cv.width, h = this.cv.height;
      return Math.min(h / 14.5, w / 22);
    }
    viewW() { return this.cv.width / this.viewBS(); }
    viewH() { return this.cv.height / this.viewBS(); }

    // ---------- triggers ----------
    fire(tr, instant) {
      switch (tr.t) {
        case 't_col': this.colors.set(String(tr.ch || 'bg'), tr.to || '#ffffff', instant ? 0 : tr.d || 0, this.t); break;
        case 't_flash': if (!instant) this.flash = { col: tr.to || '#ffffff', t0: this.t, d: tr.d || 0.4 }; break;
        case 't_shake': if (!instant) { this.shakeAmt = tr.n || 0.4; this.shakeEnd = this.t + (tr.d || 0.5); this.shakeD = tr.d || 0.5; } break;
        case 't_energy': this.energy = tr.e | 0; A.setEnergy(this.energy); break;
      }
    }

    // ---------- checkpoints ----------
    addCheckpoint(auto) {
      if (!this.practice || this.dead || this.won) return;
      const st = this.st;
      this.cps.push({
        st: VP.clone(st), colors: Object.assign({}, this.colors.cur), trigIdx: this.trigIdx, energy: this.energy,
        songT: this.songT, vis: Object.assign({}, this.vis), x: st.x, y: st.y, auto,
      });
      if (!auto) A.sfx('checkpoint');
    }
    removeCheckpoint() {
      if (this.cps.length) this.cps.pop();
    }

    // ---------- main loop ----------
    loop(now) {
      if (!this.running) return;
      this.raf = requestAnimationFrame(this.loop);
      const fdt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      if (this.paused) {
        this.simWall = now;
        this.render(0);
        return;
      }
      this.update(now, fdt);
      this.render(fdt);
    }
    update(now, fdt) {
      this.t += fdt;
      this.colors.update(this.t);
      this.parts.update(fdt);
      if (this.dead) {
        this.deathT += fdt;
        this.simWall = now;
        Input.q.length = 0;
        if (this.deathT > 1.0) this.restart(false);
        return;
      }
      if (this.won) {
        this.winT += fdt;
        this.simWall = now;
        this.st.x += VP.SPEEDS[this.st.speed] * fdt * (1 + this.winT * 2);
        if (Math.random() < 0.5) this.firework();
        if (this.winT > 2.2 && !this.endSent) {
          this.endSent = true;
          A.stop(1.5);
          if (this.o.onEnd) this.o.onEnd({ won: true, attempts: this.attempt, jumps: this.jumps, time: this.totalTime, practice: this.practice });
        }
        return;
      }
      if (now - this.simWall > 200) this.simWall = now - 200;
      const st = this.st;
      let steps = 0;
      while (this.simWall + DTMS <= now) {
        const tickEnd = this.simWall + DTMS;
        while (Input.q.length && Input.q[0].t <= tickEnd) this.hold = Input.q.shift().down;
        const pmode = st.mode, pg = st.onG;
        VP.step(st, this.hold, this.C);
        this.simWall = tickEnd;
        this.totalTime += VP.DT;
        this.songT += VP.DT;
        steps++;
        this.tickVisual(VP.DT, pmode, pg);
        // events
        for (const ev of st.ev) this.onEvent(ev);
        st.ev.length = 0;
        // triggers
        const T = this.P.triggers;
        while (this.trigIdx < T.length && T[this.trigIdx].x <= st.x) { this.fire(T[this.trigIdx], false); this.trigIdx++; }
        if (st.dead) { this.die(); break; }
        if (st.won) { this.win(); break; }
        // auto checkpoints in practice
        if (this.practice && st.x >= this.nextAuto && (st.onG || VP.BOUNDED[st.mode]) && !this.nearHazard()) {
          this.addCheckpoint(true);
          this.nextAuto = st.x + VP.SPEEDS[st.speed] * 2.5;
        }
      }
      if (this.o.onTick) this.o.onTick(this);
    }
    nearHazard() {
      const st = this.st;
      const L = VP.gather(this.C, st.x - 1.5, st.x + 3, 'h', this.tmp);
      for (const e of L) if (Math.abs(e.y - st.y) < 2.5) return true;
      return false;
    }
    tickVisual(dt, pmode, pg) {
      const st = this.st, v = this.vis;
      const spd = VP.SPEEDS[st.speed];
      switch (st.mode) {
        case 'cube':
          if (st.onG) {
            const tgt = Math.round(v.rot / 90) * 90;
            v.rot += (tgt - v.rot) * Math.min(1, dt * 30);
          } else v.rot += 415 * dt * st.gs * (st.mini ? 1.2 : 1);
          break;
        case 'ship': case 'swing': {
          const a = (Math.atan2(st.vy, spd) * 180) / Math.PI;
          v.rot += (a * (st.mode === 'swing' ? 0.6 : 1) - v.rot) * Math.min(1, dt * 18);
          break;
        }
        case 'wave': v.rot = st.onG ? 0 : (st.vy > 0 ? 1 : -1) * (st.mini ? 63.4 : 45); break;
        case 'ball': v.rot += ((spd * dt) / 0.45) * (180 / Math.PI) * st.gs; break;
        case 'ufo': v.rot += (Math.max(-20, Math.min(20, -st.vy * 1.2)) - v.rot) * Math.min(1, dt * 10); break;
        default: v.rot = 0;
      }
      if (st.mode !== pmode) {
        v.rot = 0;
        this.waveTrail = [];
      }
      v.legPh += dt * spd * 2.2;
      // corridor animation targets
      const tb0 = st.b0, tb1 = isFinite(st.b1) ? st.b1 : null;
      if (tb1 == null) { v.b1 = null; }
      else if (v.b1 == null) v.b1 = tb1 + 6;
      if (v.b1 != null) v.b1 += (tb1 - v.b1) * Math.min(1, dt * 9);
      v.b0 += (tb0 - v.b0) * Math.min(1, dt * 9);
      // trails
      if (st.mode === 'wave') {
        this.waveTrail.push(st.x, st.y);
        if (this.waveTrail.length > 2400) this.waveTrail.splice(0, 2);
      }
      if (Math.random() < dt * 60) {
        const half = VP.halfOf(st);
        if (st.onG && (st.mode === 'cube' || st.mode === 'robot' || st.mode === 'ball' || st.mode === 'spider')) {
          this.parts.add(st.x - half, st.y - half * st.gs, -2 - Math.random() * 2, (Math.random() * 2) * st.gs, 0.35, 0.12, this.icon.c2);
        } else if (st.mode === 'ship' || st.mode === 'ufo' || st.mode === 'swing') {
          this.parts.add(st.x - 0.5, st.y - 0.15 * st.gs, -4 - Math.random() * 3, (Math.random() - 0.5) * 2, 0.4, 0.16, Math.random() < 0.5 ? this.icon.c1 : '#ffb36b');
        } else if (!st.onG && st.mode !== 'wave') {
          this.parts.add(st.x - 0.3, st.y, -1, 0, 0.25, 0.14, this.icon.c1);
        }
      }
    }
    onEvent(ev) {
      const [k, e] = ev;
      const st = this.st;
      switch (k) {
        case 'jump': this.jumps++; break;
        case 'orb': {
          const col = R.ORB_COL[e.t.orb];
          this.parts.ring(e.x, e.y, col === '#1a1a1a' ? '#ffffff' : col, 0.3, 1.4, 0.35, 0.12);
          this.jumps++;
          break;
        }
        case 'pad': {
          const col = R.ORB_COL[e.t.pad];
          this.parts.burst(e.x, e.y, 12, col, 6, 0.4, 0.14);
          break;
        }
        case 'portal': {
          const p = e.t.ptl;
          const col = p.mode ? R.MODE_COL[p.mode] : p.grav ? (p.grav < 0 ? '#36c6ff' : '#ffd400') : p.mini != null ? '#ff5ec8' : R.SPD_COL[p.speed || 0];
          this.parts.ring(st.x, st.y, col, 0.4, 2.2, 0.45, 0.16);
          break;
        }
        case 'tp': {
          const [y0, y1] = e;
          for (let i = 0; i < 14; i++) {
            const y = y0 + ((y1 - y0) * i) / 13;
            this.parts.add(st.x + (Math.random() - 0.5) * 0.4, y, -1, 0, 0.3, 0.18, this.icon.c2);
          }
          this.jumps++;
          break;
        }
        case 'flip': this.jumps++; break;
      }
    }
    die() {
      this.dead = true;
      this.deathT = 0;
      const st = this.st;
      A.stop(0.08);
      A.sfx('die');
      this.parts.burst(st.x, st.y, 40, this.icon.c1, 14, 0.9, 0.22, { drag: 2.5 });
      this.parts.burst(st.x, st.y, 24, this.icon.c2, 9, 0.7, 0.16, { drag: 2 });
      this.parts.ring(st.x, st.y, '#ffffff', 0.3, 2.6, 0.5, 0.2);
      this.shakeAmt = 0.35; this.shakeEnd = this.t + 0.35; this.shakeD = 0.35;
      const pct = this.percent();
      const prevBest = this.best;
      this.best = Math.max(this.best, pct);
      this.newBest = !this.practice && pct > prevBest && pct >= 1 ? pct : 0;
      if (this.o.onProgress) this.o.onProgress(pct, this.practice);
    }
    win() {
      this.won = true;
      this.winT = 0;
      this.endSent = false;
      A.sfx('win');
      this.best = 100;
      if (this.o.onProgress) this.o.onProgress(100, this.practice);
      for (let i = 0; i < 6; i++) this.firework();
    }
    firework() {
      const x = this.camX + this.viewW() * (0.4 + Math.random() * 0.55);
      const y = (this.camY || 0) + this.viewH() * (0.35 + Math.random() * 0.5);
      const cols = ['#ffd400', '#ff4fd8', '#22d3ee', '#39ff88', '#ffffff', this.icon.c1];
      const col = cols[(Math.random() * cols.length) | 0];
      this.parts.burst(x, y, 26, col, 8, 1.2, 0.14, { g: 6, drag: 1.2 });
      this.parts.ring(x, y, col, 0.2, 2, 0.6, 0.1);
    }
    percent() {
      const span = this.C.endX - this.startX;
      return Math.max(0, Math.min(100, ((this.st.x - this.startX) / span) * 100));
    }

    // ---------- rendering ----------
    beat() {
      const at = A.time();
      const bpm = A.SONGS[(this.lvl.song || 0) % A.SONGS.length].bpm;
      const t = at != null ? at : this.songT;
      const ph = ((t * bpm) / 60) % 1;
      return Math.exp(-ph * 5);
    }
    render(fdt) {
      const ctx = this.ctx, cv = this.cv;
      const cw = cv.width, ch = cv.height;
      const bs = this.viewBS();
      const VW = cw / bs, VH = ch / bs;
      const st = this.st, v = this.vis;
      const beat = this.beat() * Math.min(1, 0.35 + this.energy * 0.25);
      // camera
      const targetX = st.x - VW * 0.3;
      if (!this.won) this.camX = targetX;
      let ty;
      if (v.b1 != null && VP.BOUNDED[st.mode]) ty = (st.b0 + st.b1) / 2 - VH / 2;
      else {
        const base = -VH * 0.24;
        ty = this.camY == null ? base : this.camY;
        if (st.y > ty + VH * 0.62) ty = st.y - VH * 0.62;
        if (st.y < ty + VH * 0.32) ty = Math.max(base, st.y - VH * 0.32);
        if (ty > base && st.y < ty + VH * 0.45 && st.onG) ty += (Math.max(base, st.y - VH * 0.45) - ty) * 0.5;
      }
      if (this.camY == null) this.camY = ty;
      else this.camY += (ty - this.camY) * Math.min(1, (fdt || 0.016) * 6);
      let sx = 0, sy = 0;
      if (this.t < this.shakeEnd) {
        const k = this.shakeAmt * ((this.shakeEnd - this.t) / (this.shakeD || 0.5));
        sx = (Math.random() - 0.5) * k; sy = (Math.random() - 0.5) * k;
      }
      const camX = this.camX + sx, camY = this.camY + sy;
      const spec = A.spectrum();
      R.spectrum = spec;
      // background
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      R.drawBackground(ctx, cw, ch, camX, camY, this.colors, this.t, beat, this.energy);
      // world
      ctx.setTransform(bs, 0, 0, bs, -camX * bs, (camY + VH) * bs);
      const x0 = camX - 3, x1 = camX + VW + 3;
      const vis = this.tmp;
      for (const L of ['back2', 'back']) {
        R.visible(this.P, L, x0, x1, vis);
        for (const o of vis) R.drawObj(ctx, o, this.colors, this.t, beat);
      }
      // ground & ceiling
      const gy = v.b1 != null ? v.b0 : 0;
      R.drawGround(ctx, x0, x1, gy, this.colors, beat, false, camX);
      if (v.b1 != null) R.drawGround(ctx, x0, x1, v.b1, this.colors, beat, true, camX);
      R.visible(this.P, 'mid', x0, x1, vis);
      // draw solids first, then everything else
      for (const o of vis) if (VP.TYPES[o.t].cat === 'solid') R.drawObj(ctx, o, this.colors, this.t, beat);
      for (const o of vis) if (VP.TYPES[o.t].cat !== 'solid') R.drawObj(ctx, o, this.colors, this.t, beat);
      // checkpoints
      if (this.practice) {
        for (const cp of this.cps) {
          if (cp.x < x0 || cp.x > x1) continue;
          ctx.save(); ctx.translate(cp.x, -cp.y); ctx.rotate(Math.PI / 4);
          ctx.fillStyle = cp.auto ? 'rgba(57,255,136,0.35)' : 'rgba(57,255,136,0.85)';
          ctx.fillRect(-0.22, -0.22, 0.44, 0.44);
          ctx.restore();
        }
      }
      // wave trail
      if (this.waveTrail.length > 3) {
        const W = this.waveTrail;
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        for (let pass = 0; pass < 2; pass++) {
          ctx.beginPath();
          for (let i = 0; i < W.length; i += 2) {
            if (W[i] < x0 - 2) continue;
            ctx.lineTo(W[i], -W[i + 1]);
          }
          ctx.strokeStyle = pass ? '#ffffff' : R.rgba(this.icon.c2, 0.45);
          ctx.lineWidth = pass ? 0.07 : 0.3 * (st.mini ? 0.6 : 1);
          ctx.stroke();
        }
        ctx.restore();
      }
      this.parts.draw(ctx);
      // player
      if (!this.dead) {
        R.drawPlayer(ctx, {
          x: st.x, y: st.y, mode: st.mode, c1: this.icon.c1, c2: this.icon.c2, icon: this.icon.icon,
          rot: v.rot, mini: st.mini, gs: st.gs, onG: st.onG, legPh: v.legPh,
        });
        if (this.o.showHitbox) {
          const h = VP.halfOf(st);
          ctx.strokeStyle = '#ff2b5a'; ctx.lineWidth = 0.04;
          ctx.strokeRect(st.x - h, -st.y - h, h * 2, h * 2);
        }
      }
      R.visible(this.P, 'front', x0, x1, vis);
      for (const o of vis) R.drawObj(ctx, o, this.colors, this.t, beat);
      // attempt text in world
      ctx.save();
      ctx.font = '900 1.1px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 0.15;
      const label = this.practice ? 'Practice' : 'Attempt ' + this.attempt;
      const ax = this.startX + 3;
      ctx.strokeText(label, ax, -4.2);
      ctx.fillText(label, ax, -4.2);
      ctx.restore();
      // screen-space overlays
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (this.flash) {
        const u = (this.t - this.flash.t0) / this.flash.d;
        if (u >= 1) this.flash = null;
        else { ctx.fillStyle = R.rgba(this.flash.col, 0.7 * (1 - u)); ctx.fillRect(0, 0, cw, ch); }
      }
      // vignette
      const vg = ctx.createRadialGradient(cw / 2, ch / 2, ch * 0.4, cw / 2, ch / 2, ch * 0.95);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, cw, ch);
      this.drawHUD(ctx, cw, ch);
    }
    drawHUD(ctx, cw, ch) {
      const dpr = window.devicePixelRatio || 1;
      const pct = this.won ? 100 : this.percent();
      const bw = Math.min(cw * 0.5, 520 * dpr), bh = 10 * dpr;
      const bx = (cw - bw) / 2, by = 16 * dpr;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      roundRect(ctx, bx - 3 * dpr, by - 3 * dpr, bw + 6 * dpr, bh + 6 * dpr, 8 * dpr); ctx.fill();
      const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      g.addColorStop(0, this.icon.c2); g.addColorStop(1, this.icon.c1);
      ctx.fillStyle = g;
      roundRect(ctx, bx, by, Math.max(bh, (bw * pct) / 100), bh, 5 * dpr); ctx.fill();
      ctx.font = `800 ${15 * dpr}px "Trebuchet MS", "Segoe UI", sans-serif`;
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(pct.toFixed(0) + '%', bx + bw + 12 * dpr, by + bh / 2);
      if (this.practice) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#39ff88';
        ctx.fillText('PRACTICE', bx - 12 * dpr, by + bh / 2);
      }
      if (this.dead && this.newBest) {
        ctx.textAlign = 'center';
        ctx.font = `900 ${34 * dpr}px "Trebuchet MS", "Segoe UI", sans-serif`;
        const u = Math.min(1, this.deathT * 4);
        ctx.globalAlpha = u;
        ctx.fillStyle = '#ffd400';
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 6 * dpr;
        ctx.strokeText('NEW BEST!  ' + this.newBest.toFixed(0) + '%', cw / 2, ch * 0.35);
        ctx.fillText('NEW BEST!  ' + this.newBest.toFixed(0) + '%', cw / 2, ch * 0.35);
        ctx.globalAlpha = 1;
      }
      if (this.won && this.winT > 0.2) {
        ctx.textAlign = 'center';
        const u = Math.min(1, (this.winT - 0.2) * 3);
        ctx.font = `900 ${Math.round((40 + 20 * u) * dpr)}px "Trebuchet MS", "Segoe UI", sans-serif`;
        ctx.globalAlpha = u;
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = this.icon.c1;
        ctx.lineWidth = 5 * dpr;
        ctx.strokeText('LEVEL COMPLETE!', cw / 2, ch * 0.4);
        ctx.fillText('LEVEL COMPLETE!', cw / 2, ch * 0.4);
        ctx.globalAlpha = 1;
      }
    }
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  VP.roundRect = roundRect;
  VP.Game = Game;
})(typeof window !== 'undefined' ? window : globalThis);
