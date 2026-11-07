/* BLACKTOP BRAWL - a rider + bike: arcade physics in track space, kicking, crashing, animation */
'use strict';
(function (BB) {
  const THREE = window.THREE;
  const GRAV = 26;
  const _surf = { h: 0, type: 'road' };
  const _v = new THREE.Vector3();
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();

  function makeTag(cfg) {
    const c = BB.canvas(256, 64), g = c.getContext('2d');
    g.fillStyle = 'rgba(10,4,24,0.75)';
    g.fillRect(0, 8, 256, 48);
    g.fillStyle = BB.hexCss(cfg.paint);
    g.fillRect(0, 50, 256, 6);
    g.fillRect(0, 8, 6, 48); g.fillRect(250, 8, 6, 48);
    g.font = `22px ${BB.FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.fillText(cfg.name, 128, 32);
    const mat = new THREE.SpriteMaterial({ map: BB.texture(c, { clamp: true }), transparent: true, depthWrite: false });
    const s = new THREE.Sprite(mat);
    s.scale.set(1.9, 0.475, 1);
    s.position.set(0, 2.15, -0.2);
    s.renderOrder = 5;
    return s;
  }

  class Racer {
    constructor(game, cfg, index) {
      this.game = game;
      this.cfg = cfg;
      this.index = index;
      this.name = cfg.name;
      this.isPlayer = !!cfg.isPlayer;
      this.number = cfg.number;
      this.maxSpeed = cfg.maxSpeed;
      this.accel = cfg.accel;
      this.color = cfg.paint;

      this.root = new THREE.Group();
      this.root.matrixAutoUpdate = false;
      this.yawG = new THREE.Group();
      this.yawG.rotation.order = 'YXZ';
      this.root.add(this.yawG);
      this.leanG = new THREE.Group();
      this.yawG.add(this.leanG);
      this.bike = BB.buildBike({ paint: cfg.paint, accent: cfg.accent, number: cfg.number });
      this.leanG.add(this.bike.root);
      this.rider = BB.buildRider({ suit: cfg.suit, accent: cfg.paint, helmet: cfg.helmet, helmetAccent: cfg.accent });
      this.leanG.add(this.rider.root);
      this.crashPivot = new THREE.Group();
      this.crashPivot.visible = false;
      game.scene.add(this.root);
      game.scene.add(this.crashPivot);
      if (!this.isPlayer) {
        this.tag = makeTag(cfg);
        this.yawG.add(this.tag);
      }
      this.input = { throttle: 0, brake: 0, steer: 0 };
      this.reset(0, 0);
    }

    dispose() {
      this.game.scene.remove(this.root);
      this.game.scene.remove(this.crashPivot);
      const seen = new Set();
      const free = (o) => o.traverse((n) => {
        if (n.isMesh && n.geometry && !seen.has(n.geometry)) { seen.add(n.geometry); n.geometry.dispose(); }
      });
      free(this.root); free(this.crashPivot);
    }

    get s() { return this.game.track.wrap(this.p); }

    reset(p, d) {
      Object.assign(this, {
        p, d, y: 0, vy: 0, speed: 0, vdSteer: 0, vdKnock: 0, vd: 0, grounded: true, surface: 'road', groundVy: 0,
        health: 100, state: 'race', lean: 0, pitch: 0, heading: 0, invuln: 0, kos: 0, falls: 0,
        finished: false, finishTime: Infinity, hitFlash: 0, wobble: 0, boost: 0, airTime: 0, lastDamageT: 99,
        crashT: 0, lapStart: 0, bestLap: Infinity, maxAir: 0, look: 0, lastLap: 1, crashBy: null, lastHitBy: null,
      });
      this.kick = { t: -1, side: 1, hit: false, cool: 0 };
      this.attachRider();
      this.root.visible = true;
    }

    attachRider() {
      if (this.rider.root.parent !== this.leanG) this.leanG.add(this.rider.root);
      this.rider.root.position.set(0, 0, 0);
      this.rider.root.rotation.set(0, 0, 0);
      this.crashPivot.visible = false;
      this.leanG.rotation.set(0, 0, 0);
      this.yawG.rotation.set(0, 0, 0);
    }

    // ------------------------------------------------------------------ kicking
    startKick(side) {
      if (this.state !== 'race' || this.kick.cool > 0 || this.kick.t >= 0) return false;
      this.kick.t = 0;
      this.kick.side = side;
      this.kick.hit = false;
      this.kick.cool = 0.62;
      this.game.sfxAt('whoosh', this, 0.9);
      return true;
    }
    kickAmount() {
      const t = this.kick.t;
      if (t < 0) return 0;
      if (t < 0.1) return BB.smoothstep(0, 0.1, t);
      if (t < 0.26) return 1;
      return 1 - BB.smoothstep(0.26, 0.42, t);
    }
    updateKick(dt) {
      this.kick.cool = Math.max(0, this.kick.cool - dt);
      if (this.kick.t < 0) return;
      this.kick.t += dt;
      if (!this.kick.hit && this.kick.t >= 0.07 && this.kick.t <= 0.28) this.game.tryKickHit(this);
      if (this.kick.t > 0.42) this.kick.t = -1;
    }

    // ------------------------------------------------------------------ physics
    physics(dt) {
      if (this.state === 'crashed') { this.updateCrash(dt); return; }
      const game = this.game, T = game.track, inp = this.input;
      this.invuln = Math.max(0, this.invuln - dt);
      this.boost = Math.max(0, this.boost - dt);
      this.hitFlash = Math.max(0, this.hitFlash - dt * 3);
      this.wobble = Math.max(0, this.wobble - dt * 1.6);
      this.lastDamageT += dt;
      if (this.lastDamageT > 5 && this.health < 100) this.health = Math.min(100, this.health + 2.5 * dt);
      this.updateKick(dt);

      const s = this.s;
      const offroad = this.grounded && this.y < 0.3 && Math.abs(this.d) > BB.ROAD_HW + 0.9;
      const vmax = this.maxSpeed * (offroad ? 0.62 : 1) * (this.boost > 0 ? 1.16 : 1);
      if (this.grounded) {
        if (inp.throttle > 0 && this.speed < vmax) this.speed += this.accel * (1 - 0.72 * this.speed / vmax) * inp.throttle * dt;
        else if (this.speed > vmax) this.speed = Math.max(vmax, this.speed - (offroad ? 16 : 7) * dt);
        if (inp.brake > 0) this.speed -= 30 * inp.brake * dt;
        if (inp.throttle <= 0) this.speed -= (1.8 + this.speed * 0.03) * dt;
      } else {
        this.speed -= this.speed * 0.015 * dt;
      }
      this.speed = Math.max(0, this.speed);

      // lateral motion
      const latMax = 3 + Math.min(this.speed, 40) * 0.2;
      const steerT = inp.steer * latMax * (this.grounded ? 1 : 0.45);
      this.vdSteer = BB.damp(this.vdSteer, steerT, this.grounded ? 7 : 2.5, dt);
      this.vdKnock = BB.damp(this.vdKnock, 0, 2.6, dt);
      const curv = T.curvAt(s);
      const drift = this.grounded ? -curv * this.speed * this.speed * 0.1 : 0;
      this.vd = this.vdSteer + this.vdKnock + drift;
      this.p += this.speed * dt;
      this.d += this.vd * dt;

      // guard rails
      if (Math.abs(this.d) > BB.WALL) {
        const sg = Math.sign(this.d);
        this.d = sg * BB.WALL;
        const imp = this.vd * sg;
        if (imp > 0) {
          this.vdKnock = -sg * Math.min(1.5 + imp * 0.45, 7);
          this.vdSteer *= 0.15;
          this.speed *= imp > 5 ? 0.9 : 0.99;
          if (imp > 3) game.onWallHit(this, sg, imp);
        }
      }

      // vertical: ramps, truck roofs, flight
      const surf = T.surfaceAt(this.s, this.d, _surf);
      if (this.grounded) {
        if (surf.h > this.y + 0.55) { game.knockOff(this, null, 'truck'); return; }
        if (surf.h < this.y - 0.08) {
          this.grounded = false;
          this.airTime = 0;
          if (this.surface === 'ramp') {
            this.vy = this.speed * BB.RAMP.slope * 0.8 + 4;
            this.speed += 5;
            this.boost = 2.2;
            game.onLaunch(this);
          } else this.vy = Math.max(0, this.groundVy);
        } else {
          this.groundVy = (surf.h - this.y) / dt;
          this.y = surf.h;
          this.surface = surf.type;
        }
      }
      if (!this.grounded) {
        this.airTime += dt;
        this.vy -= GRAV * dt;
        this.y += this.vy * dt;
        if (this.y <= surf.h) {
          if (surf.h - this.y > 0.75) { game.knockOff(this, null, 'truck'); return; }
          const impact = -this.vy;
          this.y = surf.h;
          this.vy = 0;
          this.grounded = true;
          this.surface = surf.type;
          this.groundVy = 0;
          game.onLand(this, impact, this.airTime);
        }
      }
    }

    // ------------------------------------------------------------------ crashing
    crash(by) {
      this.state = 'crashed';
      this.crashT = 0;
      this.falls++;
      this.crashBy = by;
      this.kick.t = -1;
      const side = by ? Math.sign(this.d - by.d) || 1 : (Math.random() < 0.5 ? -1 : 1);
      const s = this.s;
      this.crashS = s;
      this.rb = {
        s, d: this.d, y: this.y + 1.0,
        vs: this.speed * 0.75, vd: this.vd * 0.5 + side * BB.rand(3, 6), vy: BB.rand(4, 7),
        rx: 0, ry: 0, rz: 0, wx: BB.rand(-9, 9), wy: BB.rand(-4, 4), wz: BB.rand(-9, 9),
      };
      this.bb = {
        s, d: this.d, y: this.y, vs: this.speed * 0.9, vd: this.vd * 0.6 + side * 2, vy: this.grounded ? 0 : this.vy,
        roll: 0, rollT: side * 1.35, spin: 0, wspin: BB.rand(-2.5, 2.5) * Math.min(1, this.speed / 30),
      };
      // detach rider into its own tumbling pivot
      this.crashPivot.add(this.rider.root);
      this.rider.root.position.set(0, -1.0, 0.3);
      this.rider.root.rotation.set(0, 0, 0);
      this.crashPivot.visible = true;
      this.speed = 0;
    }

    updateCrash(dt) {
      const T = this.game.track;
      this.crashT += dt;
      const r = this.rb, b = this.bb;
      // rider body
      r.vy -= GRAV * dt;
      r.s += r.vs * dt; r.d += r.vd * dt; r.y += r.vy * dt;
      r.rx += r.wx * dt; r.ry += r.wy * dt; r.rz += r.wz * dt;
      const floor = Math.max(0.25, T.surfaceAt(r.s, r.d, _surf).h + 0.25);
      if (r.y < floor) {
        r.y = floor;
        if (r.vy < -2) this.game.onBodyBounce(this, -r.vy);
        r.vy = Math.abs(r.vy) > 2 ? -r.vy * 0.35 : 0;
        r.vs *= 0.6; r.vd *= 0.6; r.wx *= 0.6; r.wy *= 0.6; r.wz *= 0.6;
      }
      if (r.y <= floor + 0.01) { r.vs = Math.max(0, r.vs - 14 * dt); r.vd = BB.damp(r.vd, 0, 3, dt); }
      if (Math.abs(r.d) > BB.WALL + 0.6) { r.d = Math.sign(r.d) * (BB.WALL + 0.6); r.vd *= -0.3; }
      // bike sliding on its side
      b.s += b.vs * dt; b.d += b.vd * dt;
      b.vy -= GRAV * dt; b.y += b.vy * dt;
      const bf = T.surfaceAt(b.s, b.d, _surf).h;
      if (b.y < bf) { b.y = bf; b.vy = Math.abs(b.vy) > 3 ? -b.vy * 0.3 : 0; }
      if (b.y <= bf + 0.01) {
        b.vs = Math.max(0, b.vs - 13 * dt);
        b.vd = BB.damp(b.vd, 0, 2, dt);
        if (b.vs > 6) this.game.sparksAt(this, b);
      }
      if (Math.abs(b.d) > BB.WALL) { b.d = Math.sign(b.d) * BB.WALL; b.vd *= -0.3; }
      b.roll = BB.damp(b.roll, b.rollT, 6, dt);
      b.spin += b.wspin * dt;
      b.wspin = BB.damp(b.wspin, 0, 1.2, dt);
      if (this.crashT > 3.0) this.respawn();
    }

    respawn() {
      const T = this.game.track;
      const b = this.bb;
      this.p += T.wrapDiff(b.s - this.crashS); // progress moves to where the bike stopped sliding
      this.d = BB.clamp(b.d, -BB.ROAD_HW + 1, BB.ROAD_HW - 1);
      // never respawn inside a truck or on a ramp
      for (let i = 0; i < 40 && T.surfaceAt(this.s, this.d, _surf).h > 0.01; i++) this.p += 1.5;
      Object.assign(this, { y: 0, vy: 0, speed: 0, vdSteer: 0, vdKnock: 0, vd: 0, grounded: true, surface: 'road', health: 100, state: 'race', invuln: 2.2, lastDamageT: 99, lean: 0, pitch: 0, heading: 0 });
      this.kick.t = -1;
      this.attachRider();
      this.game.onRespawn(this);
    }

    // ------------------------------------------------------------------ visuals
    updateVisual(dt, t) {
      const T = this.game.track;
      if (this.state === 'crashed') {
        const b = this.bb, r = this.rb;
        T.frame(b.s, b.d, b.y, this.root.matrix);
        this.root.matrixWorldNeedsUpdate = true;
        this.yawG.rotation.set(0, b.spin, 0);
        this.leanG.rotation.z = b.roll;
        this.bike.wheelF.rotation.x += b.vs / BB.WHEEL_R * dt;
        this.bike.wheelR.rotation.x += b.vs / BB.WHEEL_R * dt;
        T.frame(r.s, r.d, r.y, _m);
        _e.set(r.rx, r.ry, r.rz);
        _q.setFromEuler(_e);
        this.crashPivot.position.setFromMatrixPosition(_m);
        this.crashPivot.quaternion.setFromRotationMatrix(_m).multiply(_q);
        this.rider.pose({ tuck: 0, kick: 0, kickSide: 1, lean: 0, look: 0, hit: 0, flail: r.y > 0.4 || r.vs > 3 ? this.crashT : this.crashT * 0.15 });
        this.root.visible = true;
        if (this.tag) this.tag.visible = false;
        return;
      }
      T.frame(this.s, this.d, this.y, this.root.matrix);
      this.root.matrixWorldNeedsUpdate = true;
      const head = Math.atan2(this.vd, Math.max(this.speed, 4));
      this.heading = BB.damp(this.heading, BB.clamp(head, -0.6, 0.6), 10, dt);
      let pitchT = 0;
      if (this.grounded) pitchT = this.surface === 'ramp' ? -Math.atan(BB.RAMP.slope) : 0;
      else pitchT = -Math.atan2(this.vy, Math.max(this.speed, 6)) * 0.75;
      this.pitch = BB.damp(this.pitch, pitchT, this.grounded ? 14 : 4, dt);
      this.yawG.rotation.set(this.pitch, -this.heading, 0);
      const curv = T.curvAt(this.s);
      const leanT = BB.clamp(this.vdSteer * 0.06 + (this.grounded ? curv * this.speed * this.speed * 0.012 : 0), -0.8, 0.8);
      this.lean = BB.damp(this.lean, leanT, 6, dt);
      this.leanG.rotation.z = this.lean + Math.sin(t * 26) * this.wobble * 0.18;
      const spin = (this.speed / BB.WHEEL_R) * dt;
      this.bike.wheelF.rotation.x += spin;
      this.bike.wheelR.rotation.x += spin;
      this.bike.steer.rotation.y = -BB.clamp(this.vdSteer * 0.025, -0.3, 0.3) + Math.sin(t * 30) * this.wobble * 0.1;
      this.root.visible = !(this.invuln > 0 && Math.floor(t * 14) % 2 === 0);
      if (this.tag) {
        const dist = this.game.camera.position.distanceTo(_v.setFromMatrixPosition(this.root.matrix));
        this.tag.visible = this.game.state !== 'menu' && dist > 5 && dist < 70;
      }
      // head tracks the closest rival
      const tgt = this.game.closestRacer(this, 12);
      let lookT = 0;
      if (tgt) lookT = BB.clamp(Math.atan2(-(tgt.d - this.d), Math.max(1, this.game.track.wrapDiff(tgt.s - this.s) + 2)), -1.1, 1.1);
      this.look = BB.damp(this.look, lookT, 6, dt);
      this.rider.pose({
        tuck: BB.clamp(this.speed / this.maxSpeed, 0, 1), kick: this.kickAmount(), kickSide: this.kick.side,
        lean: this.lean, look: this.look, hit: this.hitFlash, flail: null,
      });
    }

    // world position of the rider's hips (for camera / effects)
    worldPos(out) {
      if (this.state === 'crashed') return out.copy(this.crashPivot.position);
      return this.game.track.toWorld(this.s, this.d, this.y + 1.0, out);
    }
  }
  BB.Racer = Racer;
})(window.BB);
