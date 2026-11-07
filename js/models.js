/* BLACKTOP BRAWL - procedural 3D models: sport bike, rider (IK posed), box truck + wooden ramp
 * Model space: +Z = forward, +Y = up, +X = the vehicle's LEFT side. Ground contact at y = 0.
 */
'use strict';
(function (BB) {
  const THREE = window.THREE;
  const V = BB.V;

  BB.WHEEL_R = 0.33;
  const RAKE = 0.42;

  // ------------------------------------------------------------------ decals
  BB.makeNumberTexture = function (num, fg, bg) {
    const c = BB.canvas(128, 128), g = c.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = bg;
    g.beginPath(); g.ellipse(64, 64, 60, 60, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 6; g.strokeStyle = fg; g.stroke();
    g.fillStyle = fg;
    g.font = `48px ${BB.FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(num), 66, 70);
    return BB.texture(c, { clamp: true });
  };

  // ------------------------------------------------------------------ wheel
  function buildWheel(rimMat, front) {
    const M = BB.mats;
    const B = new BB.PartBuilder();
    const wide = front ? 1.0 : 1.28;
    // tire (torus around the X axle)
    B.add(new THREE.TorusGeometry(0.243, 0.088, 16, 44), M.vRubber, 0, 0, 0, 0, Math.PI / 2, 0, 1, 1, wide);
    // rim lip + barrel
    B.add(new THREE.TorusGeometry(0.232, 0.016, 8, 40), rimMat, 0.045 * wide, 0, 0, 0, Math.PI / 2, 0);
    B.add(new THREE.TorusGeometry(0.232, 0.016, 8, 40), rimMat, -0.045 * wide, 0, 0, 0, Math.PI / 2, 0);
    B.add(new THREE.CylinderGeometry(0.228, 0.228, 0.09 * wide, 40, 1, true), rimMat, 0, 0, 0, 0, 0, Math.PI / 2);
    // split 5-spoke
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      for (const off of [-0.07, 0.07]) {
        const aa = a + off;
        B.add(BB.box(0.022, 0.17, 0.02), rimMat, 0, Math.cos(aa) * 0.135, Math.sin(aa) * 0.135, aa, 0, 0);
      }
    }
    // hub
    B.add(BB.cyl(0.055, 0.055, 0.15 * wide, 18), M.vAlu, 0, 0, 0, 0, 0, Math.PI / 2);
    B.add(BB.cyl(0.025, 0.025, 0.17 * wide, 10), M.vSteel, 0, 0, 0, 0, 0, Math.PI / 2);
    if (front) {
      for (const sx of [-1, 1]) {
        B.add(BB.cyl(0.158, 0.158, 0.008, 36), M.vSteel, sx * 0.068, 0, 0, 0, 0, Math.PI / 2);
        B.add(BB.cyl(0.095, 0.095, 0.012, 24), M.vAlu, sx * 0.068, 0, 0, 0, 0, Math.PI / 2);
      }
    } else {
      B.add(BB.cyl(0.11, 0.11, 0.008, 30), M.vSteel, -0.075, 0, 0, 0, 0, Math.PI / 2);
      B.add(BB.cyl(0.105, 0.105, 0.012, 30), M.vSteel, 0.085, 0, 0, 0, 0, Math.PI / 2); // sprocket
      B.add(BB.cyl(0.06, 0.06, 0.016, 16), M.vAlu, 0.085, 0, 0, 0, 0, Math.PI / 2);
    }
    const g = new THREE.Group();
    g.add(B.build(true, false));
    return g;
  }

  // ------------------------------------------------------------------ sport bike
  BB.buildBike = function (cfg) {
    const M = BB.mats;
    const P = BB.paint(cfg.paint);
    const A = BB.paint(cfg.accent);
    const root = new THREE.Group();
    const B = new BB.PartBuilder();

    // ---- frame (twin aluminium spars)
    for (const sx of [-1, 1]) {
      B.addGeo(BB.boxBetween(V(sx * 0.1, 0.98, 0.43), V(sx * 0.155, 0.8, 0.05), 0.05, 0.14), M.vAlu);
      B.addGeo(BB.boxBetween(V(sx * 0.155, 0.8, 0.05), V(sx * 0.13, 0.49, -0.2), 0.05, 0.12), M.vAlu);
      // swingarm
      B.addGeo(BB.boxBetween(V(sx * 0.12, 0.48, -0.2), V(sx * 0.11, 0.33, -0.72), 0.045, 0.09), M.vAlu);
      // footpegs + rearset plates
      B.addGeo(BB.cylBetween(V(sx * 0.15, 0.46, -0.24), V(sx * 0.24, 0.46, -0.24), 0.014, 0.014, 8), M.chrome);
      B.addGeo(BB.boxBetween(V(sx * 0.15, 0.6, -0.16), V(sx * 0.15, 0.44, -0.26), 0.01, 0.06), M.vAlu);
    }
    B.add(BB.cyl(0.048, 0.048, 0.22, 14), M.vDark, 0, 0.97, 0.44, -RAKE, 0, 0);
    B.add(BB.box(0.24, 0.05, 0.06), M.vAlu, 0, 0.44, -0.33);
    B.add(BB.cyl(0.026, 0.026, 0.33, 10), M.chrome, 0, 0.48, -0.2, 0, 0, Math.PI / 2);

    // ---- engine
    B.add(BB.box(0.3, 0.24, 0.4), M.vDark, 0, 0.47, 0.06);
    B.add(BB.box(0.24, 0.06, 0.28), M.vDark, 0, 0.33, 0.05);
    const tilt = 0.35;
    const ax = V(0, Math.cos(tilt), Math.sin(tilt));
    B.add(BB.box(0.26, 0.22, 0.2), M.vDark, 0, 0.66, 0.2, tilt, 0, 0);
    for (let i = 0; i < 6; i++) {
      const c = V(0, 0.57, 0.17).addScaledVector(ax, i * 0.038);
      B.add(BB.box(0.31, 0.012, 0.23), M.vAlu, c.x, c.y, c.z, tilt, 0, 0);
    }
    B.add(BB.box(0.25, 0.06, 0.19), A, 0, 0.8, 0.25, tilt, 0, 0); // valve cover
    B.add(BB.cyl(0.11, 0.11, 0.035, 26), M.chrome, 0.168, 0.45, 0.03, 0, 0, Math.PI / 2);
    B.add(BB.cyl(0.085, 0.085, 0.035, 22), M.chrome, -0.168, 0.46, 0.12, 0, 0, Math.PI / 2);
    // radiator
    B.add(BB.box(0.38, 0.3, 0.05), M.vDark, 0, 0.77, 0.4, -0.22, 0, 0);
    // chain + front sprocket
    B.addGeo(BB.boxBetween(V(0.13, 0.5, -0.02), V(0.13, 0.43, -0.72), 0.018, 0.018), M.vDark);
    B.addGeo(BB.boxBetween(V(0.13, 0.4, -0.02), V(0.13, 0.23, -0.72), 0.018, 0.018), M.vDark);
    B.add(BB.cyl(0.05, 0.05, 0.02, 14), M.vDark, 0.13, 0.45, -0.02, 0, 0, Math.PI / 2);
    // rear shock
    B.addGeo(BB.cylBetween(V(0, 0.48, -0.36), V(0, 0.82, -0.18), 0.045, 0.045, 12), A);
    B.addGeo(BB.cylBetween(V(0, 0.47, -0.37), V(0, 0.84, -0.17), 0.018, 0.018, 8), M.chrome);

    // ---- exhaust (header + carbon can on the right side)
    const header = new THREE.CatmullRomCurve3([
      V(0.07, 0.62, 0.3), V(0.08, 0.44, 0.41), V(0.02, 0.27, 0.25), V(-0.08, 0.27, -0.05), V(-0.16, 0.37, -0.37),
    ]);
    B.addGeo(new THREE.TubeGeometry(header, 40, 0.028, 8, false), M.chrome);
    B.addGeo(BB.cylBetween(V(-0.16, 0.38, -0.36), V(-0.22, 0.56, -0.82), 0.072, 0.062, 18), M.vDark);
    B.addGeo(BB.cylBetween(V(-0.22, 0.56, -0.82), V(-0.225, 0.575, -0.86), 0.062, 0.048, 18), M.chrome);
    B.addGeo(BB.cylBetween(V(-0.155, 0.37, -0.34), V(-0.17, 0.4, -0.4), 0.075, 0.075, 18), M.chrome);

    // ---- fuel tank (sculpted)
    const tank = new THREE.Shape();
    tank.moveTo(-0.08, 0.9);
    tank.lineTo(0.3, 0.88);
    tank.quadraticCurveTo(0.4, 0.9, 0.39, 0.99);
    tank.quadraticCurveTo(0.36, 1.06, 0.2, 1.07);
    tank.quadraticCurveTo(0.02, 1.07, -0.06, 1.0);
    tank.lineTo(-0.08, 0.9);
    let g = BB.extrudeSide(tank, 0.22, 0.06, 14, 5);
    BB.taperX(g, -0.14, 0.45, 0.72, 1.0);
    B.addGeo(BB.smooth(g), P);
    g = BB.extrudeSide(tank, 0.03, 0.06, 14, 5);
    BB.taperX(g, -0.14, 0.45, 0.72, 1.0);
    g.translate(0, 0.006, 0);
    B.addGeo(BB.smooth(g), A);
    B.add(BB.cyl(0.035, 0.035, 0.02, 16), M.vAlu, 0.075, 1.12, 0.14, -0.08, 0, 0); // fuel cap

    // ---- seat
    const seat = new THREE.Shape();
    seat.moveTo(-0.06, 0.92);
    seat.quadraticCurveTo(-0.1, 0.99, -0.2, 0.97);
    seat.quadraticCurveTo(-0.38, 0.95, -0.5, 0.99);
    seat.lineTo(-0.54, 0.95);
    seat.lineTo(-0.48, 0.9);
    seat.lineTo(-0.06, 0.92);
    g = BB.extrudeSide(seat, 0.18, 0.035, 10, 3);
    BB.taperX(g, -0.56, -0.1, 0.75, 1.0);
    B.addGeo(BB.smooth(g), M.vLeather);

    // ---- tail section
    const tail = new THREE.Shape();
    tail.moveTo(-0.1, 0.8);
    tail.lineTo(-0.8, 0.98);
    tail.quadraticCurveTo(-0.93, 1.02, -0.9, 1.08);
    tail.lineTo(-0.8, 1.11);
    tail.quadraticCurveTo(-0.62, 1.1, -0.54, 1.0);
    tail.lineTo(-0.3, 0.92);
    tail.lineTo(-0.1, 0.88);
    tail.lineTo(-0.1, 0.8);
    g = BB.extrudeSide(tail, 0.16, 0.04, 10, 4);
    BB.taperX(g, -0.95, -0.1, 0.5, 1.0);
    B.addGeo(BB.smooth(g), P);
    B.add(BB.box(0.13, 0.035, 0.03), M.taillight, 0, 1.045, -0.95, 0.5, 0, 0);
    B.addGeo(BB.boxBetween(V(0, 0.95, -0.8), V(0, 0.8, -0.96), 0.05, 0.02), M.vBlack);

    // ---- rear hugger (carbon)
    const hug = new THREE.Shape();
    hug.absarc(0, 0, 0.385, Math.PI * 0.42, Math.PI * 0.8, false);
    hug.absarc(0, 0, 0.36, Math.PI * 0.8, Math.PI * 0.42, true);
    g = BB.extrudeSide(hug, 0.12, 0.012, 10, 2);
    g.translate(0, 0.33, -0.72);
    B.addGeo(g, M.vDark);

    // ---- side panels with vents
    const side = new THREE.Shape();
    side.moveTo(0.42, 0.86);
    side.lineTo(0.12, 0.87);
    side.quadraticCurveTo(0.03, 0.75, 0.05, 0.6);
    side.quadraticCurveTo(0.22, 0.55, 0.42, 0.62);
    side.lineTo(0.42, 0.86);
    g = BB.extrudeSide(side, 0.36, 0.03, 10, 3);
    BB.taperX(g, 0.0, 0.45, 1.0, 0.86);
    B.addGeo(BB.smooth(g), P);
    const sst = new THREE.Shape();
    sst.moveTo(0.1, 0.62); sst.lineTo(0.42, 0.66); sst.lineTo(0.42, 0.7); sst.lineTo(0.09, 0.66); sst.lineTo(0.1, 0.62);
    g = BB.extrudeSide(sst, 0.385, 0.012, 4, 2);
    BB.taperX(g, 0.0, 0.45, 1.0, 0.86);
    B.addGeo(g, A);
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) B.add(BB.box(0.012, 0.018, 0.13), M.vBlack, sx * 0.197, 0.74 + i * 0.035, 0.33);
    }

    // ---- belly pan (accent)
    const belly = new THREE.Shape();
    belly.moveTo(0.38, 0.6);
    belly.quadraticCurveTo(0.38, 0.36, 0.2, 0.28);
    belly.lineTo(-0.1, 0.3);
    belly.lineTo(-0.08, 0.4);
    belly.lineTo(0.24, 0.43);
    belly.lineTo(0.38, 0.6);
    g = BB.extrudeSide(belly, 0.28, 0.03, 10, 3);
    BB.taperX(g, -0.1, 0.4, 0.85, 1.0);
    B.addGeo(BB.smooth(g), A);

    // ---- upper fairing (nose)
    const nose = new THREE.Shape();
    nose.moveTo(0.36, 0.84);
    nose.lineTo(0.62, 0.79);
    nose.quadraticCurveTo(0.86, 0.8, 0.95, 0.93);
    nose.quadraticCurveTo(0.97, 0.97, 0.9, 1.0);
    nose.lineTo(0.64, 1.16);
    nose.lineTo(0.46, 1.15);
    nose.quadraticCurveTo(0.4, 1.05, 0.36, 0.84);
    g = BB.extrudeSide(nose, 0.34, 0.05, 14, 5);
    BB.taperX(g, 0.36, 1.0, 1.0, 0.36);
    B.addGeo(BB.smooth(g), P);
    // accent nose stripe
    const stripe = new THREE.Shape();
    stripe.moveTo(0.5, 1.12); stripe.lineTo(0.86, 0.975); stripe.lineTo(0.88, 1.0); stripe.lineTo(0.55, 1.155); stripe.lineTo(0.5, 1.12);
    g = BB.extrudeSide(stripe, 0.36, 0.03, 4, 2);
    BB.taperX(g, 0.4, 1.0, 1.05, 0.4);
    B.addGeo(BB.smooth(g), A);
    // windscreen
    const ws = new THREE.Shape();
    ws.moveTo(0.66, 1.14); ws.lineTo(0.5, 1.31); ws.lineTo(0.43, 1.3); ws.lineTo(0.46, 1.15); ws.lineTo(0.66, 1.14);
    g = BB.extrudeSide(ws, 0.26, 0.012, 4, 2);
    BB.taperX(g, 0.43, 0.67, 1.0, 0.55);
    B.addGeo(BB.smooth(g), M.glass);
    // twin headlights
    for (const sx of [-1, 1]) {
      B.add(BB.sphere(1, 16, 10), M.darkGlass, sx * 0.05, 0.955, 0.955, 0, sx * 0.25, 0, 0.06, 0.035, 0.05);
      B.add(BB.sphere(1, 12, 8), M.headlight, sx * 0.05, 0.955, 0.985, 0, sx * 0.25, 0, 0.042, 0.024, 0.025);
      // mirrors
      B.addGeo(BB.cylBetween(V(sx * 0.18, 1.1, 0.6), V(sx * 0.27, 1.15, 0.57), 0.008, 0.008, 6), M.vBlack);
      B.add(BB.box(0.1, 0.05, 0.035), P, sx * 0.29, 1.15, 0.56);
    }

    B.add(BB.box(0.03, 0.08, 0.06), M.vGold, -0.08, 0.45, -0.72); // rear caliper
    const body = B.build(true, false);
    root.add(body);

    // ---- number decals
    const numTex = BB.makeNumberTexture(cfg.number, '#111', '#fafafa');
    const decalMat = new THREE.MeshStandardMaterial({ map: numTex, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const sx of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), decalMat);
      d.position.set(sx * 0.213, 0.74, 0.26);
      d.rotation.y = sx * Math.PI / 2;
      root.add(d);
    }
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), decalMat);
    plate.position.set(0, 0.75, -0.965);
    plate.rotation.set(0.25, Math.PI, 0);
    root.add(plate);

    // ---- rear wheel
    const wheelR = buildWheel(A, false);
    wheelR.position.set(0, BB.WHEEL_R, -0.72);
    root.add(wheelR);

    // ---- front end (steers around the raked axis)
    const forkPivot = new THREE.Group();
    forkPivot.position.set(0, BB.WHEEL_R, 0.74);
    forkPivot.rotation.x = -RAKE;
    root.add(forkPivot);
    const steer = new THREE.Group();
    forkPivot.add(steer);
    const F = new BB.PartBuilder();
    for (const sx of [-1, 1]) {
      F.add(BB.cyl(0.036, 0.036, 0.4, 14), M.vGold, sx * 0.095, 0.17, 0);
      F.add(BB.cyl(0.028, 0.028, 0.48, 14), M.chrome, sx * 0.095, 0.58, 0);
      F.addGeo(BB.cylBetween(V(sx * 0.1, 0.74, 0.0), V(sx * 0.31, 0.72, -0.07), 0.014, 0.014, 8), M.vBlack);
      F.addGeo(BB.cylBetween(V(sx * 0.22, 0.728, -0.045), V(sx * 0.33, 0.718, -0.075), 0.022, 0.022, 10), M.vBlack);
      F.addGeo(BB.boxBetween(V(sx * 0.2, 0.75, 0.01), V(sx * 0.32, 0.745, 0.03), 0.012, 0.012), M.vAlu);
      F.add(BB.box(0.035, 0.11, 0.06), M.vGold, sx * 0.075, 0.1, -0.11, 0.8, 0, 0);
    }
    F.add(BB.box(0.27, 0.05, 0.09), M.vAlu, 0, 0.6, -0.01);
    F.add(BB.box(0.25, 0.04, 0.1), M.vAlu, 0, 0.79, -0.01);
    const fend = new THREE.Shape();
    fend.absarc(0, 0, 0.375, 0.19, 2.2, false);
    fend.absarc(0, 0, 0.35, 2.2, 0.19, true);
    g = BB.extrudeSide(fend, 0.11, 0.015, 16, 2);
    F.addGeo(g, P);
    steer.add(F.build(true, false));
    const wheelF = buildWheel(A, true);
    steer.add(wheelF);

    const noShadow = new Set([M.glass, M.darkGlass, M.headlight, M.taillight, decalMat]);
    root.traverse((o) => { if (o.isMesh) o.castShadow = !noShadow.has(o.material); });
    return { root, wheelF, wheelR, steer };
  };

  // ------------------------------------------------------------------ rider
  const _d = new THREE.Vector3(), _pd = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
  const _mb = new THREE.Matrix4();
  function ik(root, target, l1, l2, pole, outMid, outEnd) {
    _d.subVectors(target, root);
    let dist = _d.length();
    if (dist < 1e-5) { _d.set(0, -1, 0); dist = 1e-5; } else _d.divideScalar(dist);
    dist = BB.clamp(dist, Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.999);
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
    _pd.copy(pole).addScaledVector(_d, -pole.dot(_d));
    if (_pd.lengthSq() < 1e-8) _pd.set(0, 0, 1);
    _pd.normalize();
    outMid.copy(root).addScaledVector(_d, a).addScaledVector(_pd, h);
    outEnd.copy(root).addScaledVector(_d, dist);
  }
  function placeSeg(grp, a, b, ref) {
    grp.position.copy(a);
    _y.subVectors(b, a).normalize();
    _z.copy(ref).addScaledVector(_y, -ref.dot(_y));
    if (_z.lengthSq() < 1e-6) _z.set(1, 0, 0).addScaledVector(_y, -_y.x);
    _z.normalize();
    _x.crossVectors(_y, _z);
    _mb.makeBasis(_x, _y, _z);
    grp.quaternion.setFromRotationMatrix(_mb);
  }

  BB.buildRider = function (cfg) {
    const M = BB.mats;
    const suit = BB.cloth(cfg.suit);
    const acc = BB.cloth(cfg.accent);
    const hel = BB.paint(cfg.helmet);
    const helA = BB.paint(cfg.helmetAccent);
    const root = new THREE.Group();

    // torso (pivot at hips, +Y along spine, +Z chest)
    const torso = new THREE.Group();
    torso.rotation.order = 'ZXY';
    root.add(torso);
    const TB = new BB.PartBuilder();
    TB.add(new THREE.CapsuleGeometry(0.165, 0.25, 8, 18), suit, 0, 0.3, 0, 0, 0, 0, 1.3, 1, 0.85);
    TB.add(BB.sphere(1, 16, 12), suit, 0, 0.42, 0.02, 0, 0, 0, 0.2, 0.15, 0.14); // chest
    TB.add(BB.sphere(1, 16, 12), acc, 0, 0.4, -0.105, 0, 0, 0, 0.13, 0.17, 0.075); // aero hump
    for (const sx of [-1, 1]) {
      TB.add(BB.sphere(0.095, 14, 10), acc, sx * 0.205, 0.47, 0, 0, 0, 0, 1, 0.8, 1.05);
      TB.add(new THREE.CapsuleGeometry(0.03, 0.3, 3, 8), acc, sx * 0.2, 0.27, 0.0);
      TB.add(new THREE.CapsuleGeometry(0.02, 0.2, 3, 8), acc, sx * 0.075, 0.3, 0.135, 0, 0, 0);
    }
    const gear = BB.cloth(0x18181c); // belts, boots and gloves share the leathers' material -> fewer draw calls
    TB.add(BB.cyl(0.175, 0.165, 0.08, 18), gear, 0, 0.06, 0, 0, 0, 0, 1.15, 1, 0.85);
    TB.add(BB.cyl(0.07, 0.085, 0.09, 14), gear, 0, 0.56, 0.01);
    torso.add(TB.build(true, false));

    // head / helmet
    const head = new THREE.Group();
    head.position.set(0, 0.6, 0.02);
    head.rotation.order = 'YXZ';
    torso.add(head);
    const HB = new BB.PartBuilder();
    HB.add(BB.sphere(0.16, 28, 20), hel, 0, 0.09, 0, 0, 0, 0, 0.94, 1, 1.08);
    HB.add(new THREE.SphereGeometry(0.163, 24, 10, Math.PI / 2 - 0.95, 1.9, 1.12, 0.56), M.visor, 0, 0.09, 0.004, 0, 0, 0, 0.95, 1, 1.08);
    for (const sx of [-1, 1]) {
      HB.add(new THREE.TorusGeometry(0.162, 0.012, 6, 30, Math.PI), helA, sx * 0.035, 0.09, 0, 0, Math.PI / 2, 0, 1.08, 1, 1);
    }
    HB.add(BB.box(0.13, 0.03, 0.07), helA, 0, 0.2, -0.155, -0.45, 0, 0);
    HB.add(BB.box(0.1, 0.035, 0.03), BB.paint(0x151515), 0, -0.02, 0.15, 0, 0, 0); // chin vent
    head.add(HB.build(true, false));

    // pelvis
    const PB = new BB.PartBuilder();
    PB.add(new THREE.CapsuleGeometry(0.135, 0.1, 4, 12), suit, 0, 0, 0, 0, 0, Math.PI / 2);
    const pelvis = PB.build(true, false);
    root.add(pelvis);

    const LEN = { thigh: 0.44, shin: 0.46, upper: 0.29, fore: 0.3 };
    const blk = gear, sole = BB.cloth(0x101010);
    // one merged mesh per limb segment (+Y runs from the joint toward the next joint)
    function seg(len, r, extra) {
      const grp = new THREE.Group();
      const SB = new BB.PartBuilder();
      SB.add(new THREE.CapsuleGeometry(r, Math.max(0.01, len - 2 * r), 4, 12), suit, 0, len / 2, 0);
      if (extra) extra(SB);
      grp.add(SB.build(true, false));
      root.add(grp);
      return grp;
    }
    const limbs = {};
    for (const s of [1, -1]) {
      // accent stripes run down the outside of the limbs (local +X faces the bike's right for forward limbs)
      const thigh = seg(LEN.thigh, 0.094, (B) => B.add(new THREE.CapsuleGeometry(0.022, LEN.thigh * 0.6, 3, 6), acc, -s * 0.087, LEN.thigh / 2, 0));
      const shin = seg(LEN.shin, 0.074, (B) => {
        const y = LEN.shin;
        B.add(BB.sphere(0.085, 12, 8), acc, 0, 0.01, 0, 0, 0, 0, 1, 0.8, 1); // knee armour
        B.add(BB.box(0.115, 0.14, 0.27), blk, 0, y - 0.03, 0.06); // boot
        B.add(BB.box(0.12, 0.03, 0.28), sole, 0, y - 0.105, 0.06);
        B.add(BB.box(0.125, 0.05, 0.06), acc, 0, y + 0.01, -0.05);
        B.add(BB.cyl(0.085, 0.08, 0.16, 12), blk, 0, y - 0.06, -0.01);
      });
      const upper = seg(LEN.upper, 0.07, (B) => B.add(new THREE.CapsuleGeometry(0.022, LEN.upper * 0.6, 3, 6), acc, -s * 0.064, LEN.upper / 2, 0));
      const fore = seg(LEN.fore, 0.06, (B) => {
        B.add(BB.sphere(0.066, 12, 10), blk, 0, LEN.fore + 0.02, 0, 0, 0, 0, 0.9, 1.25, 1.0); // glove
        B.add(BB.cyl(0.068, 0.068, 0.07, 12), acc, 0, LEN.fore - 0.05, 0); // cuff
      });
      limbs[s] = { thigh, shin, upper, fore };
    }

    const v = {
      hip: V(0, 1.0, -0.3), sh: V(), elbow: V(), hand: V(), hipJ: V(), knee: V(), foot: V(),
      grip: V(), peg: V(), kickT: V(), pole: V(), tmp: V(),
    };
    const REF_FWD = V(0, 0, 1), REF_UP = V(0, 1, 0);

    // o: { tuck 0..1, kick 0..1, kickSide (+1 = right), lean, look, hit 0..1, flail (time) or null }
    function pose(o) {
      const tuckA = 0.5 + o.tuck * 0.48;
      pelvis.position.copy(v.hip);
      torso.position.copy(v.hip);
      const flail = o.flail != null;
      torso.rotation.x = flail ? 0.25 + Math.sin(o.flail * 7) * 0.3 : tuckA - o.hit * 0.55;
      torso.rotation.z = flail ? Math.sin(o.flail * 5) * 0.4 : -0.38 * o.kick * o.kickSide + o.lean * 0.4;
      torso.rotation.y = flail ? 0 : -0.25 * o.kick * o.kickSide;
      head.rotation.x = flail ? -0.2 : -tuckA * 0.85 + o.hit * 0.3;
      head.rotation.y = o.look || 0;
      torso.updateMatrix();
      for (const s of [1, -1]) {
        const L = limbs[s];
        // ---- arm
        v.sh.set(s * 0.21, 0.46, 0.0).applyMatrix4(torso.matrix);
        if (flail) v.grip.set(s * 0.65, 1.35 + Math.sin(o.flail * 9 + s) * 0.35, 0.05 + Math.cos(o.flail * 8) * 0.3);
        else v.grip.set(s * 0.29, 0.965, 0.39);
        v.pole.set(s * 0.8, -0.55, -0.35);
        ik(v.sh, v.grip, LEN.upper, LEN.fore, v.pole, v.elbow, v.hand);
        placeSeg(L.upper, v.sh, v.elbow, REF_UP);
        placeSeg(L.fore, v.elbow, v.hand, REF_UP);
        // ---- leg ( kickSide +1 = right = -X )
        v.hipJ.set(s * 0.11, v.hip.y, v.hip.z);
        v.peg.set(s * 0.2, 0.5, -0.22);
        let k = 0;
        if (flail) {
          v.peg.set(s * 0.45, 0.25 + Math.cos(o.flail * 8 + s * 2) * 0.25, -0.15 + Math.sin(o.flail * 6) * 0.3);
        } else if (s === -o.kickSide) k = o.kick;
        if (k > 0) {
          v.kickT.set(s * 1.1, 0.9, -0.02);
          v.peg.lerp(v.kickT, k);
        }
        v.pole.set(s * 0.4, 0.25, 1).lerp(v.tmp.set(s * 0.15, 1, 0.3), k);
        ik(v.hipJ, v.peg, LEN.thigh, LEN.shin, v.pole, v.knee, v.foot);
        placeSeg(L.thigh, v.hipJ, v.knee, REF_UP);
        placeSeg(L.shin, v.knee, v.foot, REF_FWD);
      }
    }
    pose({ tuck: 0.5, kick: 0, kickSide: 1, lean: 0, look: 0, hit: 0 });
    return { root, torso, head, pose };
  };

  // ------------------------------------------------------------------ truck + wooden ramp
  // Footprint (truck-local z measured from the bottom of the ramp)
  BB.RAMP = { len: 8.0, top: 3.55, hw: 1.7 };
  BB.TRUCK = {
    boxStart: 8.0, boxEnd: 14.6, boxHW: 1.3, boxTop: 3.3,
    cabStart: 14.85, cabEnd: 17.0, cabHW: 1.25, cabTop: 2.9,
    hoodEnd: 18.35, hoodTop: 1.8, length: 18.4,
  };
  BB.RAMP.slope = BB.RAMP.top / BB.RAMP.len;

  let woodMats = null;
  function getWoodMats() {
    if (!woodMats) {
      woodMats = ['#b98a55', '#a5763f', '#c79b62'].map((c) => new THREE.MeshStandardMaterial({ map: BB.makeWoodTexture(c), roughness: 0.85 }));
      woodMats.beam = new THREE.MeshStandardMaterial({ map: BB.makeWoodTexture('#8a6235'), roughness: 0.9 });
      const hz = BB.canvas(256, 64), g = hz.getContext('2d');
      g.fillStyle = '#ffcc00'; g.fillRect(0, 0, 256, 64);
      g.fillStyle = '#111';
      for (let i = -2; i < 12; i++) { g.beginPath(); g.moveTo(i * 32, 64); g.lineTo(i * 32 + 16, 64); g.lineTo(i * 32 + 48, 0); g.lineTo(i * 32 + 32, 0); g.fill(); }
      woodMats.hazard = new THREE.MeshStandardMaterial({ map: BB.texture(hz, { clamp: true }), roughness: 0.6 });
      woodMats.sign = new THREE.MeshStandardMaterial({
        map: BB.makeSignTexture({ w: 256, h: 128, bg: '#ffcc00', border: '#111', borderW: 10, lines: [{ text: 'JUMP', size: 38, y: 0.42, color: '#111' }, { text: '>>>>', size: 22, y: 0.75, color: '#d01010' }] }),
        roughness: 0.7,
      });
    }
    return woodMats;
  }

  BB.buildTruck = function (paintHex, logo) {
    const M = BB.mats;
    const T = BB.TRUCK, R = BB.RAMP;
    const P = BB.paint(paintHex);
    const group = new THREE.Group();
    const B = new BB.PartBuilder();

    // chassis
    for (const sx of [-1, 1]) B.add(BB.box(0.16, 0.24, 10.6), M.vDark, sx * 0.5, 0.72, (T.boxStart + T.hoodEnd) / 2);
    B.add(BB.box(2.3, 0.12, 0.12), M.vDark, 0, 0.55, T.boxStart + 0.12); // rear underride bar
    // cargo box frame details
    const boxH = T.boxTop - 1.0;
    const bz = (T.boxStart + T.boxEnd) / 2, bl = T.boxEnd - T.boxStart;
    B.add(BB.box(2 * T.boxHW + 0.06, 0.12, bl + 0.06), M.vAlu, 0, 1.0, bz); // floor rail
    B.add(BB.box(2 * T.boxHW + 0.05, 0.08, bl + 0.05), M.vAlu, 0, T.boxTop - 0.03, bz); // roof rail
    for (const sx of [-1, 1]) {
      for (const z of [T.boxStart, T.boxEnd]) B.add(BB.box(0.09, boxH, 0.09), M.vAlu, sx * (T.boxHW + 0.005), 1.0 + boxH / 2, z);
    }
    // rear door details (seam, latch bars, hinges)
    B.add(BB.box(0.03, boxH - 0.15, 0.02), M.vDark, 0, 1.0 + boxH / 2, T.boxStart - 0.012);
    for (const sx of [-0.55, -0.35, 0.35, 0.55]) B.add(BB.cyl(0.02, 0.02, boxH - 0.2, 8), M.chrome, sx, 1.0 + boxH / 2, T.boxStart - 0.03);
    for (const sx of [-1, 1]) for (const y of [1.4, 2.1, 2.8]) B.add(BB.box(0.12, 0.06, 0.05), M.chrome, sx * 1.22, y, T.boxStart - 0.03);
    // tail + hazard lights
    const hz = new BB.PartBuilder();
    for (const sx of [-1, 1]) {
      B.add(BB.box(0.26, 0.12, 0.05), M.taillight, sx * 0.95, 0.72, T.boxStart - 0.02);
      hz.add(BB.box(0.16, 0.1, 0.05), M.hazard, sx * 1.12, T.boxTop - 0.15, T.boxStart - 0.04);
      hz.add(BB.box(0.1, 0.1, 0.08), M.hazard, sx * 0.9, T.cabTop + 0.06, T.cabEnd - 0.4);
      // mud flaps
      B.add(BB.box(0.5, 0.55, 0.02), M.vRubber, sx * 0.9, 0.5, 11.6);
      B.add(BB.box(0.5, 0.45, 0.02), M.vRubber, sx * 0.95, 0.45, 16.5);
    }
    // cab (sculpted profile)
    const cab = new THREE.Shape();
    cab.moveTo(T.cabStart, 0.95);
    cab.lineTo(T.cabStart, T.cabTop - 0.05);
    cab.quadraticCurveTo(T.cabStart, T.cabTop, T.cabStart + 0.2, T.cabTop);
    cab.lineTo(16.45, T.cabTop);
    cab.lineTo(17.0, 1.92);
    cab.quadraticCurveTo(17.05, 1.8, 17.3, 1.78);
    cab.lineTo(18.15, 1.72);
    cab.quadraticCurveTo(18.3, 1.7, 18.3, 1.5);
    cab.lineTo(18.3, 0.95);
    cab.lineTo(T.cabStart, 0.95);
    let g = BB.extrudeSide(cab, 2 * T.cabHW - 0.16, 0.08, 10, 4);
    B.addGeo(BB.smooth(g), P);
    // windshield + side windows
    B.addGeo(BB.boxBetween(V(0, 2.05, 17.06), V(0, 2.83, 16.62), 2.2, 0.03), M.darkGlass);
    for (const sx of [-1, 1]) {
      B.add(BB.box(0.03, 0.62, 0.95), M.darkGlass, sx * (T.cabHW + 0.005), 2.33, 16.0);
      // mirrors
      B.addGeo(BB.cylBetween(V(sx * 1.25, 2.1, 16.6), V(sx * 1.55, 2.2, 16.75), 0.025, 0.025, 6), M.chrome);
      B.add(BB.box(0.08, 0.42, 0.2), M.vBlack, sx * 1.58, 2.25, 16.75);
      // fuel tanks + steps
      B.add(BB.cyl(0.3, 0.3, 1.1, 20), M.chrome, sx * 1.02, 0.72, 15.6, Math.PI / 2, 0, 0);
      // exhaust stacks
      B.add(BB.cyl(0.085, 0.085, 2.9, 14), M.chrome, sx * 1.05, 2.2, T.cabStart - 0.15);
      B.add(BB.cyl(0.095, 0.085, 0.12, 14), M.vDark, sx * 1.05, 3.68, T.cabStart - 0.15);
      // headlights
      B.add(BB.box(0.32, 0.18, 0.05), M.headlight, sx * 0.85, 1.42, 18.38);
      // door handle
      B.add(BB.box(0.03, 0.04, 0.18), M.chrome, sx * (T.cabHW + 0.02), 1.85, 15.55);
    }
    // grille + bumper
    B.add(BB.box(1.25, 0.62, 0.06), M.chrome, 0, 1.3, 18.37);
    for (let i = 0; i < 6; i++) B.add(BB.box(1.15, 0.035, 0.05), M.vBlack, 0, 1.06 + i * 0.1, 18.4);
    B.add(BB.box(2.55, 0.3, 0.3), M.chrome, 0, 0.72, 18.42);
    // roof marker lights + sun visor
    for (let i = -2; i <= 2; i++) B.add(BB.box(0.12, 0.06, 0.08), M.amber, i * 0.4, T.cabTop + 0.03, 16.4);
    B.add(BB.box(2.3, 0.05, 0.35), P, 0, T.cabTop - 0.05, 16.62, 0.25, 0, 0);
    // wheels
    const wheelGeo = BB.cyl(0.5, 0.5, 0.32, 26);
    const hubGeo = BB.cyl(0.27, 0.27, 0.34, 18);
    const wheels = [[9.7, [1.05, 0.72]], [11.05, [1.05, 0.72]], [17.4, [1.02]]];
    for (const [z, xs] of wheels) {
      for (const sx of [-1, 1]) for (const x of xs) {
        B.add(wheelGeo, M.vRubber, sx * x, 0.5, z, 0, 0, Math.PI / 2);
        B.add(hubGeo, x > 0.9 ? M.chrome : M.vDark, sx * x, 0.5, z, 0, 0, Math.PI / 2);
      }
    }
    group.add(B.build(true, true));
    const hazards = hz.build(false, false);
    group.add(hazards);

    // cargo box with painted logo
    const logoTex = BB.makeSignTexture({
      w: 1024, h: 384, gradient: ['#f7f4ea', '#e6e1d2'],
      stripes: [BB.hexCss(paintHex), '#ff9a1f', '#ffd400'],
      lines: [
        { text: logo[0], size: 92, y: 0.3, color: BB.hexCss(paintHex), shadow: '#222', sd: 6 },
        { text: logo[1], size: 30, y: 0.52, color: '#333' },
      ],
    });
    const sideMat = new THREE.MeshStandardMaterial({ map: logoTex, roughness: 0.55, metalness: 0.1 });
    const plainMat = new THREE.MeshStandardMaterial({ color: 0xe9e5d8, roughness: 0.6 });
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2 * T.boxHW, boxH, bl), [sideMat, sideMat, plainMat, plainMat, plainMat, plainMat]);
    cargo.position.set(0, 1.0 + boxH / 2, bz);
    cargo.castShadow = true; cargo.receiveShadow = true;
    group.add(cargo);

    // ---------------- wooden ramp
    const W = getWoodMats();
    const RB = new BB.PartBuilder();
    const ang = Math.atan2(R.top, R.len);
    const slopeLen = Math.hypot(R.top, R.len);
    const nPl = 24;
    for (let i = 0; i < nPl; i++) {
      const t = (i + 0.5) / nPl;
      const z = t * R.len, y = t * R.top;
      const mat = i === 0 ? W.hazard : W[(i * 7 + 3) % 3];
      RB.add(BB.box(2 * R.hw, 0.07, (slopeLen / nPl) * 0.93), mat, 0, y - 0.035, z, -ang, 0, 0);
    }
    // stringers
    for (const sx of [-1, 1]) {
      RB.addGeo(BB.boxBetween(V(sx * (R.hw - 0.22), -0.12, 0.1), V(sx * (R.hw - 0.22), R.top - 0.18, R.len), 0.16, 0.22), W.beam);
      // edge rails
      RB.addGeo(BB.boxBetween(V(sx * (R.hw + 0.04), 0.04, 0.0), V(sx * (R.hw + 0.04), R.top + 0.04, R.len), 0.08, 0.12), W.beam);
      // posts and braces
      let prev = null;
      for (const z of [1.6, 3.3, 5.0, 6.6, 7.9]) {
        const h = (z / R.len) * R.top - 0.2;
        RB.add(BB.box(0.14, h, 0.14), W.beam, sx * (R.hw - 0.22), h / 2, z);
        if (prev) RB.addGeo(BB.boxBetween(V(sx * (R.hw - 0.12), 0.1, prev.z), V(sx * (R.hw - 0.12), h - 0.05, z), 0.06, 0.12), W.beam);
        prev = { z, h };
      }
    }
    // cross ties under the deck
    for (const z of [3.3, 6.6]) RB.add(BB.box(2 * R.hw - 0.3, 0.12, 0.12), W.beam, 0, (z / R.len) * R.top - 0.32, z);
    // steel lip at the top + shims on the roof
    RB.add(BB.box(2 * R.hw, 0.04, 0.5), M.vSteel, 0, R.top + 0.01, R.len + 0.15, -0.05, 0, 0);
    RB.add(BB.box(2 * R.hw - 0.4, 0.24, 0.4), W.beam, 0, T.boxTop + 0.1, R.len + 0.2);
    // steel toe plate
    RB.add(BB.box(2 * R.hw, 0.03, 0.4), M.vSteel, 0, 0.02, -0.12, -0.08, 0, 0);
    // JUMP sign
    for (const sx of [-1, 1]) RB.add(BB.box(0.1, 1.6, 0.1), W.beam, sx * 0.7 + (R.hw + 1.2), 0.8, -1.5);
    const ramp = RB.build(true, true);
    group.add(ramp);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), W.sign);
    sign.position.set(R.hw + 1.2, 1.6, -1.56);
    sign.rotation.y = Math.PI;
    sign.castShadow = true;
    group.add(sign);
    // traffic cones
    const CB = new BB.PartBuilder();
    for (const [cx, cz] of [[-(R.hw + 0.7), -1.2], [R.hw + 0.4, -3.2], [-(R.hw + 0.6), -4.4], [T.boxHW + 0.6, 12.5]]) {
      CB.add(BB.cyl(0.03, 0.2, 0.7, 16), M.orange, cx, 0.4, cz);
      CB.add(BB.cyl(0.1, 0.135, 0.12, 16), M.white, cx, 0.45, cz);
      CB.add(BB.box(0.48, 0.05, 0.48), M.vBlack, cx, 0.025, cz);
    }
    group.add(CB.build(true, false));
    return { group, hazards };
  };
})(window.BB);
