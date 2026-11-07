/* BLACKTOP BRAWL - AI riders.
 * Each AI races, but picks a fight with whoever happens to be CLOSEST to it - another AI or you -
 * pulls alongside and kicks. It also decides per truck whether to hit the ramp or ride around.
 */
'use strict';
(function (BB) {
  class AIController {
    constructor(racer, game, prof) {
      this.r = racer;
      this.game = game;
      this.skill = prof.skill;
      this.aggro = prof.aggro;
      this.autopilot = !!prof.autopilot; // used for the player's bike after the finish
      this.base = prof.base || 47; // reference top speed (m/s) the skill factor scales
      this.laneBias = BB.rand(-4, 4);
      this.phase = Math.random() * 10;
      this.kickWait = 0;
      this.reaction = BB.rand(0.2, 0.5);
      this.plans = new Map();
      this.retarget = 0;
    }

    update(dt) {
      const r = this.r, g = this.game, T = g.track;
      const inp = r.input;
      if (r.state !== 'race') { inp.throttle = 0; inp.brake = 0; inp.steer = 0; return; }
      const s = r.s;
      this.phase += dt;
      this.retarget -= dt;
      if (this.retarget <= 0) { this.laneBias = BB.clamp(this.laneBias + BB.rand(-2.5, 2.5), -4.5, 4.5); this.retarget = BB.rand(3, 7); }

      // racing line: wander + cut to the inside of upcoming corners
      let targetD = this.laneBias + Math.sin(this.phase * 0.35) * 1.6;
      targetD += BB.clamp(T.curvAt(s + 35) * 150, -3.5, 3.5);
      let tSpeed = this.base * this.skill;

      // light rubber band so the pack stays in reach of the player (who starts last)
      const P = g.player;
      if (P && !this.autopilot && P !== r) {
        const gap = r.p - P.p;
        if (gap > 70) tSpeed *= BB.clamp(1 - (gap - 70) / 900, 0.85, 1);
        else if (gap < -40) tSpeed *= BB.clamp(1 + (-gap - 40) / 700, 1, 1.09);
      }

      // ---- combat: go after whoever is closest - AI or player, doesn't matter
      if (!this.autopilot) {
        const tgt = g.closestRacer(r, 30);
        if (tgt) {
          const ds = T.wrapDiff(tgt.s - s), dd = tgt.d - r.d, dy = tgt.y - r.y;
          if (Math.abs(ds) < 22 && this.aggro > 0.1) {
            const side = dd >= 0 ? 1 : -1;
            const want = tgt.d - side * 1.45;
            targetD = BB.lerp(targetD, want, BB.clamp(this.aggro * 1.15, 0, 1));
            if (ds > 0.8) tSpeed = Math.max(tSpeed, Math.min(tgt.speed + 2.5 + ds * 0.3, this.base * Math.max(1.0, this.skill * 1.05)));
            else if (ds < -1.5 && ds > -9 && this.aggro > 0.55) tSpeed = Math.min(tSpeed, Math.max(tgt.speed - 1, tSpeed * 0.88)); // ease off a little so they draw level
          }
          if (Math.abs(ds) < 1.7 && Math.abs(dd) > 0.4 && Math.abs(dd) < 2.5 && Math.abs(dy) < 1 && tgt.invuln <= 0) {
            this.kickWait += dt;
            if (this.kickWait > this.reaction && r.startKick(Math.sign(dd))) {
              this.kickWait = 0;
              this.reaction = BB.rand(0.12, 0.6) / Math.max(0.35, this.aggro);
            }
          } else this.kickWait = Math.max(0, this.kickWait - dt * 0.5);
        }
      }

      // ---- don't plough into the back of slower riders
      for (const o of g.racers) {
        if (o === r || o.state !== 'race' || Math.abs(o.y - r.y) > 1) continue;
        const ds = T.wrapDiff(o.s - s), dd = o.d - r.d;
        if (ds > 0 && ds < 9 && Math.abs(dd) < 1.3 && o.speed < r.speed - 1) {
          let td = o.d + (dd > 0 ? -2.2 : 2.2);
          if (Math.abs(td) > BB.ROAD_HW - 1) td = o.d + (dd > 0 ? 2.2 : -2.2);
          targetD = td;
        }
      }

      // ---- trucks: launch off the ramp or ride around
      for (const tr of T.trucks) {
        const rel = T.wrapDiff(tr.s0 - s);
        if (rel < -BB.TRUCK.length - 1.5 || rel > 100) continue;
        const key = Math.round(r.p + rel);
        let plan = this.plans.get(key);
        if (!plan) {
          plan = Math.random() < (this.autopilot ? 0.9 : 0.35 + this.skill * 0.3) ? 'ramp' : 'around';
          this.plans.set(key, plan);
          if (this.plans.size > 12) this.plans.delete(this.plans.keys().next().value);
        }
        if (plan === 'ramp' && rel > 0 && rel < 14 && Math.abs(r.d - tr.d) > 1.0) { plan = 'around'; this.plans.set(key, plan); }
        if (plan === 'ramp') {
          targetD = tr.d;
          tSpeed = Math.max(tSpeed, 32);
        } else {
          const hw = BB.RAMP.hw + 1.6;
          const left = tr.d - hw, right = tr.d + hw;
          let side = r.d < tr.d ? left : right;
          if (side < -BB.ROAD_HW + 0.8) side = right;
          if (side > BB.ROAD_HW - 0.8) side = left;
          if (rel < 60 || Math.abs(r.d - tr.d) < hw) targetD = side;
        }
        break;
      }

      // ---- steering controller (feed-forward against the corner drift)
      targetD = BB.clamp(targetD, -BB.ROAD_HW + 0.6, BB.ROAD_HW - 0.6);
      const desiredVd = BB.clamp((targetD - r.d) * 1.7, -9, 9);
      const latMax = 3 + Math.min(r.speed, 40) * 0.2;
      const drift = -T.curvAt(s) * r.speed * r.speed * 0.1;
      inp.steer = BB.clamp((desiredVd - r.vdKnock - drift) / latMax, -1, 1);
      inp.throttle = r.speed < tSpeed ? 1 : 0;
      inp.brake = r.speed > tSpeed + 3 ? BB.clamp((r.speed - tSpeed) / 10, 0, 1) : 0;
    }
  }
  BB.AIController = AIController;
})(window.BB);
