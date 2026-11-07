/* BLACKTOP BRAWL - circuit geometry, scenery and the "track space" coordinate system.
 * Everything that races lives in track space: s = distance along the centre line, d = lateral
 * offset (+ = right), h = height above the road surface.
 */
'use strict';
(function (BB) {
  const THREE = window.THREE;
  BB.ROAD_HW = 7.0;
  BB.WALL = 10.5;
  const RAIL_D = 11.5;

  // control points (x, y, z) - start/finish straight runs along +X
  const RAW = [
    [0, 0, 0], [150, 0, 0], [300, 2, 20], [420, 5, 90], [470, 8, 220], [410, 10, 340],
    [290, 7, 390], [190, 3, 330], [90, 1, 335], [-10, -1, 420], [-160, 3, 465], [-300, 9, 410],
    [-385, 11, 285], [-365, 6, 150], [-285, 2, 60], [-150, 0, 0],
  ];

  const _f = {};
  const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3();

  class Track {
    constructor() {
      const S = 1.25;
      const pts = RAW.map((p) => new THREE.Vector3(p[0] * S, p[1] * 2.4, p[2] * S));
      this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
      this.curve.arcLengthDivisions = 6000;
      this.length = this.curve.getLength();
      const N = (this.N = Math.round(this.length / 2));
      this.ds = this.length / N;
      const sp = this.curve.getSpacedPoints(N);
      const A = () => new Float32Array(N);
      Object.assign(this, { px: A(), py: A(), pz: A(), tx: A(), ty: A(), tz: A(), rx: A(), rz: A(), ux: A(), uy: A(), uz: A(), curv: A() });
      for (let i = 0; i < N; i++) {
        this.px[i] = sp[i].x; this.py[i] = sp[i].y; this.pz[i] = sp[i].z;
      }
      for (let i = 0; i < N; i++) {
        const a = (i - 1 + N) % N, b = (i + 1) % N;
        let tx = this.px[b] - this.px[a], ty = this.py[b] - this.py[a], tz = this.pz[b] - this.pz[a];
        const tl = Math.hypot(tx, ty, tz);
        tx /= tl; ty /= tl; tz /= tl;
        this.tx[i] = tx; this.ty[i] = ty; this.tz[i] = tz;
        const hl = Math.hypot(tx, tz);
        const rx = -tz / hl, rz = tx / hl; // right = tangent x worldUp
        this.rx[i] = rx; this.rz[i] = rz;
        // up = right x tangent
        this.ux[i] = -rz * ty; this.uy[i] = rz * tx - rx * tz; this.uz[i] = rx * ty;
      }
      // signed curvature (+ = turning right), smoothed
      const raw = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const a = (i - 1 + N) % N, b = (i + 1) % N;
        raw[i] = ((this.tx[b] - this.tx[a]) * this.rx[i] + (this.tz[b] - this.tz[a]) * this.rz[i]) / (2 * this.ds);
      }
      for (let i = 0; i < N; i++) {
        let sum = 0;
        for (let k = -5; k <= 5; k++) sum += raw[(i + k + N) % N];
        this.curv[i] = sum / 11;
      }
      // bounds / centre
      let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
      for (let i = 0; i < N; i++) {
        minX = Math.min(minX, this.px[i]); maxX = Math.max(maxX, this.px[i]);
        minZ = Math.min(minZ, this.pz[i]); maxZ = Math.max(maxZ, this.pz[i]);
      }
      this.bounds = { minX, maxX, minZ, maxZ };
      this.cx = (minX + maxX) / 2; this.cz = (minZ + maxZ) / 2;
      this.buildHash();
      this.trucks = [];
    }

    wrap(s) { const L = this.length; return ((s % L) + L) % L; }
    wrapDiff(ds) { const L = this.length; ds = ((ds % L) + L) % L; return ds > L / 2 ? ds - L : ds; }

    sample(s, o = _f) {
      const L = this.length;
      s = ((s % L) + L) % L;
      const fi = s / this.ds;
      const i = Math.floor(fi) % this.N, j = (i + 1) % this.N, t = fi - Math.floor(fi);
      const l = (arr) => arr[i] + (arr[j] - arr[i]) * t;
      o.x = l(this.px); o.y = l(this.py); o.z = l(this.pz);
      o.tx = l(this.tx); o.ty = l(this.ty); o.tz = l(this.tz);
      o.rx = l(this.rx); o.rz = l(this.rz);
      o.ux = l(this.ux); o.uy = l(this.uy); o.uz = l(this.uz);
      o.curv = l(this.curv);
      return o;
    }
    curvAt(s) { return this.sample(s).curv; }
    toWorld(s, d, h, out) {
      const f = this.sample(s);
      return out.set(f.x + f.rx * d + f.ux * h, f.y + f.uy * h, f.z + f.rz * d + f.uz * h);
    }
    // object frame: local +X = left, +Y = up, +Z = forward along the track
    frame(s, d, h, m) {
      const f = this.sample(s);
      _X.set(-f.rx, 0, -f.rz); _Y.set(f.ux, f.uy, f.uz); _Z.set(f.tx, f.ty, f.tz);
      m.makeBasis(_X, _Y, _Z);
      m.setPosition(f.x + f.rx * d + f.ux * h, f.y + f.uy * h, f.z + f.rz * d + f.uz * h);
      return m;
    }

    // ---------------------------------------------------------- spatial lookup
    buildHash() {
      this.cell = 40;
      this.hash = new Map();
      for (let i = 0; i < this.N; i += 2) {
        const k = this.key(Math.floor(this.px[i] / this.cell), Math.floor(this.pz[i] / this.cell));
        if (!this.hash.has(k)) this.hash.set(k, []);
        this.hash.get(k).push(i);
      }
      this.idw = [];
      for (let i = 0; i < this.N; i += 15) this.idw.push([this.px[i], this.pz[i], this.py[i]]);
    }
    key(cx, cz) { return (cx + 5000) * 100000 + (cz + 5000); }
    nearest(x, z, R = 3) {
      const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
      let best = Infinity, bi = -1;
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) {
        const list = this.hash.get(this.key(cx + a, cz + b));
        if (!list) continue;
        for (const i of list) {
          const dx = this.px[i] - x, dz = this.pz[i] - z, d2 = dx * dx + dz * dz;
          if (d2 < best) { best = d2; bi = i; }
        }
      }
      return { dist: Math.sqrt(best), i: bi };
    }
    baseHeight(x, z) {
      let sw = 0, sh = 0;
      for (const p of this.idw) {
        const dx = p[0] - x, dz = p[1] - z, w = 1 / (dx * dx + dz * dz + 400);
        sw += w; sh += w * p[2];
      }
      return sh / sw;
    }
    hills(x, z) {
      const r = Math.hypot(x - this.cx, z - this.cz);
      return 13 * Math.sin(x * 0.0045 + 1.3) * Math.cos(z * 0.0052 - 0.7)
        + 7 * Math.sin(x * 0.011 + z * 0.008 + 2) + 3 * Math.sin(x * 0.027 - z * 0.021)
        + 8 + 150 * BB.smoothstep(760, 1400, r);
    }
    terrainHeight(x, z) {
      const n = this.nearest(x, z, 3);
      const base = this.baseHeight(x, z);
      const hills = this.hills(x, z);
      if (n.i < 0) return base - 0.7 + hills;
      const w = BB.smoothstep(24, 130, n.dist);
      return BB.lerp(this.py[n.i], base, w) - 0.7 + hills * w;
    }

    // ---------------------------------------------------------- mesh helpers
    ribbon({ s0 = 0, s1 = this.length, step = this.ds, dA, dB, hA = 0, hB = 0, uA = 0, uB = 1, vLen = 10, mat, receive = true, cast = false }) {
      const n = Math.max(1, Math.round((s1 - s0) / step));
      const pos = new Float32Array((n + 1) * 6), uv = new Float32Array((n + 1) * 4), idx = [];
      for (let k = 0; k <= n; k++) {
        const s = s0 + ((s1 - s0) * k) / n;
        const f = this.sample(s);
        pos.set([
          f.x + f.rx * dA + f.ux * hA, f.y + f.uy * hA, f.z + f.rz * dA + f.uz * hA,
          f.x + f.rx * dB + f.ux * hB, f.y + f.uy * hB, f.z + f.rz * dB + f.uz * hB,
        ], k * 6);
        const v = (s - s0) / vLen;
        uv.set([uA, v, uB, v], k * 4);
        if (k < n) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = receive; m.castShadow = cast;
      return m;
    }

    // ---------------------------------------------------------- world building
    build(scene) {
      const L = this.length;
      const M = BB.mats;
      const seamless = (len) => L / Math.max(1, Math.round(L / len));

      const asphalt = new THREE.MeshStandardMaterial({ map: BB.makeAsphaltTexture(), roughness: 0.88, metalness: 0.0 });
      scene.add(this.ribbon({ dA: -BB.ROAD_HW, dB: BB.ROAD_HW, vLen: seamless(20), mat: asphalt }));

      const curbMat = new THREE.MeshStandardMaterial({ map: BB.makeCurbTexture(), roughness: 0.7 });
      scene.add(this.ribbon({ dA: BB.ROAD_HW, dB: BB.ROAD_HW + 1.0, hA: 0.0, hB: 0.06, vLen: seamless(4), mat: curbMat }));
      scene.add(this.ribbon({ dA: -BB.ROAD_HW - 1.0, dB: -BB.ROAD_HW, hA: 0.06, hB: 0.0, vLen: seamless(4), mat: curbMat }));

      const gTex = BB.makeGravelTexture();
      gTex.repeat.set(1, 1);
      const gravel = new THREE.MeshStandardMaterial({ map: gTex, roughness: 1 });
      scene.add(this.ribbon({ dA: BB.ROAD_HW + 1.0, dB: 12.2, hA: 0.06, hB: -0.02, uA: 0, uB: 1.3, vLen: 6, mat: gravel }));
      scene.add(this.ribbon({ dA: -12.2, dB: -BB.ROAD_HW - 1.0, hA: -0.02, hB: 0.06, uA: 0, uB: 1.3, vLen: 6, mat: gravel }));
      // embankment skirts down into the terrain
      const grassTexS = BB.makeGrassTexture();
      const skirtMat = new THREE.MeshStandardMaterial({ map: grassTexS, roughness: 1, color: 0xb8b48a });
      scene.add(this.ribbon({ dA: 12.2, dB: 16, hA: -0.02, hB: -1.2, uA: 0, uB: 1, vLen: 6, mat: skirtMat }));
      scene.add(this.ribbon({ dA: -16, dB: -12.2, hA: -1.2, hB: -0.02, uA: 0, uB: 1, vLen: 6, mat: skirtMat }));

      // start / finish checker line
      const chk = new THREE.MeshStandardMaterial({ map: BB.makeCheckerTexture(16, 2), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
      scene.add(this.ribbon({ s0: -1.0, s1: 1.0, step: 0.5, dA: -BB.ROAD_HW, dB: BB.ROAD_HW, vLen: 2, mat: chk }));

      this.buildRails(scene);
      this.buildTerrain(scene);
      this.buildVegetation(scene);
      this.buildBackdrop(scene);
      this.buildGantry(scene);
      this.buildGrandstand(scene);
      this.buildBillboards(scene);
    }

    buildRails(scene) {
      const railMat = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide });
      for (const sd of [-1, 1]) {
        scene.add(this.ribbon({ dA: sd * RAIL_D, dB: sd * RAIL_D, hA: sd > 0 ? 0.48 : 0.82, hB: sd > 0 ? 0.82 : 0.48, vLen: 4, mat: railMat, cast: true }));
      }
      const spacing = 4;
      const n = Math.floor(this.length / spacing);
      const post = new THREE.InstancedMesh(BB.box(0.14, 0.95, 0.12), BB.mats.darkMetal, n * 2);
      const m = new THREE.Matrix4();
      let k = 0;
      for (let i = 0; i < n; i++) {
        for (const sd of [-1, 1]) {
          this.frame(i * spacing, sd * (RAIL_D + 0.12), 0.32, m);
          post.setMatrixAt(k++, m);
        }
      }
      post.castShadow = true;
      scene.add(post);
    }

    buildTerrain(scene) {
      const size = 2900, seg = BB.MOBILE ? 170 : 250;
      const geo = new THREE.PlaneGeometry(size, size, seg, seg);
      geo.rotateX(-Math.PI / 2);
      geo.translate(this.cx, 0, this.cz);
      const pos = geo.attributes.position;
      const col = new Float32Array(pos.count * 3);
      const c = new THREE.Color();
      const lush = new THREE.Color(0x6f9a45), dry = new THREE.Color(0xb7a35f), dirt = new THREE.Color(0x9b8259), dark = new THREE.Color(0x4e7a3a);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const n = this.nearest(x, z, 3);
        const y = this.terrainHeight(x, z);
        pos.setY(i, y);
        const nz = 0.5 + 0.5 * Math.sin(x * 0.013 + Math.cos(z * 0.011) * 2) * Math.cos(z * 0.009 - x * 0.004);
        c.copy(lush).lerp(dry, nz * 0.7).lerp(dark, Math.max(0, Math.sin(x * 0.03 + z * 0.02)) * 0.3);
        if (n.i >= 0 && n.dist < 30) c.lerp(dirt, (1 - BB.smoothstep(14, 30, n.dist)) * 0.55);
        const snow = BB.smoothstep(90, 140, y);
        c.lerp(new THREE.Color(0x8f8f86), BB.smoothstep(40, 90, y) * 0.5).lerp(new THREE.Color(0xf4f4f4), snow);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      const tex = BB.makeGrassTexture();
      tex.repeat.set(size / 7, size / 7);
      const mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.97 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      scene.add(mesh);
    }

    buildVegetation(scene) {
      const rnd = BB.mulberry32(1337);
      const R = (a, b) => a + rnd() * (b - a);
      const part = (geo, hex, x, y, z, sx = 1, sy = 1, sz = 1) => {
        const g = geo.clone(); g.scale(sx, sy, sz); g.translate(x, y, z);
        return BB.colorize(g, hex);
      };
      const jitter = (geo, amt) => {
        const g = geo.index ? geo.toNonIndexed() : geo;
        const p = g.attributes.position, map = new Map();
        for (let i = 0; i < p.count; i++) {
          const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
          if (!map.has(k)) map.set(k, [R(-amt, amt), R(-amt, amt), R(-amt, amt)]);
          const j = map.get(k);
          p.setXYZ(i, p.getX(i) + j[0], p.getY(i) + j[1], p.getZ(i) + j[2]);
        }
        g.computeVertexNormals();
        return g;
      };
      const pine = BB.mergeGeos([
        part(BB.cyl(0.22, 0.35, 2.4, 7), 0x5a3b22, 0, 1.2, 0),
        part(new THREE.ConeGeometry(2.4, 4.2, 8), 0x2f5d2a, 0, 3.6, 0),
        part(new THREE.ConeGeometry(1.85, 3.5, 8), 0x376b30, 0, 5.4, 0),
        part(new THREE.ConeGeometry(1.2, 2.8, 8), 0x3f7a36, 0, 7.1, 0),
      ]);
      const round = BB.mergeGeos([
        part(BB.cyl(0.25, 0.4, 3.2, 7), 0x6a4528, 0, 1.6, 0),
        BB.colorize(jitter(new THREE.IcosahedronGeometry(2.7, 1).translate(0, 4.6, 0), 0.35), 0x5d8f3a),
        BB.colorize(jitter(new THREE.IcosahedronGeometry(1.8, 1).translate(1.2, 5.8, 0.6), 0.25), 0x6fa244),
      ]);
      const rock = BB.colorize(jitter(new THREE.DodecahedronGeometry(1.2, 1), 0.25), 0x8a8780);
      const bush = BB.colorize(jitter(new THREE.IcosahedronGeometry(1.0, 1), 0.18), 0x4f7f34);
      const vegMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
      const specs = [
        { geo: pine, n: 1100, minD: 26, scale: [0.8, 1.6], tint: 0.18 },
        { geo: round, n: 650, minD: 26, scale: [0.8, 1.4], tint: 0.22 },
        { geo: rock, n: 260, minD: 18, scale: [0.4, 2.2], tint: 0.12, sink: 0.3 },
        { geo: bush, n: 700, minD: 15, scale: [0.6, 1.5], tint: 0.2, near: true },
      ];
      if (BB.MOBILE) specs.forEach((sp) => { sp.n = Math.round(sp.n * 0.55); });
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), cc = new THREE.Color();
      for (const sp of specs) {
        const inst = new THREE.InstancedMesh(sp.geo, vegMat, sp.n);
        let k = 0, tries = 0;
        while (k < sp.n && tries < sp.n * 20) {
          tries++;
          let x, z;
          if (sp.near || rnd() < 0.6) {
            const i = Math.floor(rnd() * this.N);
            const side = rnd() < 0.5 ? -1 : 1;
            const off = side * (sp.near ? R(14, 40) : R(26, 170));
            x = this.px[i] + this.rx[i] * off; z = this.pz[i] + this.rz[i] * off;
          } else {
            const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 1250;
            x = this.cx + Math.cos(a) * r; z = this.cz + Math.sin(a) * r;
          }
          const n = this.nearest(x, z, 3);
          if (n.i >= 0 && n.dist < sp.minD) continue;
          if (this.inStandArea(x, z)) continue;
          const y = this.terrainHeight(x, z);
          if (y > 110) continue;
          const s = R(sp.scale[0], sp.scale[1]);
          e.set(sp.sink ? R(0, 3) : 0, R(0, Math.PI * 2), sp.sink ? R(0, 3) : 0);
          q.setFromEuler(e);
          p.set(x, y - (sp.sink || 0) * s, z);
          sc.set(s, s * R(0.85, 1.2), s);
          m.compose(p, q, sc);
          inst.setMatrixAt(k, m);
          const t = 1 + R(-sp.tint, sp.tint);
          cc.setRGB(t, t * R(0.95, 1.05), t * R(0.9, 1.0));
          inst.setColorAt(k, cc);
          k++;
        }
        inst.count = k;
        inst.castShadow = true;
        inst.receiveShadow = true;
        scene.add(inst);
      }
    }

    inStandArea(x, z) {
      return x > -150 && x < 60 && z > 8 && z < 50;
    }

    buildBackdrop(scene) {
      const rnd = BB.mulberry32(99);
      const mat = new THREE.MeshStandardMaterial({ color: 0x7b7fae, flatShading: true, roughness: 1 });
      const snowMat = new THREE.MeshStandardMaterial({ color: 0xf2f4ff, flatShading: true, roughness: 0.9 });
      for (let i = 0; i < 34; i++) {
        const a = (i / 34) * Math.PI * 2 + rnd() * 0.15;
        const r = 1650 + rnd() * 450;
        const h = 260 + rnd() * 340, rad = 260 + rnd() * 260;
        const g = new THREE.ConeGeometry(rad, h, 7, 3);
        const p = g.attributes.position;
        for (let k = 0; k < p.count; k++) {
          if (p.getY(k) < h / 2 - 1) {
            p.setX(k, p.getX(k) * (0.8 + rnd() * 0.4));
            p.setZ(k, p.getZ(k) * (0.8 + rnd() * 0.4));
            p.setY(k, p.getY(k) + (rnd() - 0.5) * h * 0.12);
          }
        }
        g.computeVertexNormals();
        const x = this.cx + Math.cos(a) * r, z = this.cz + Math.sin(a) * r;
        const mesh = new THREE.Mesh(g, mat);
        mesh.position.set(x, h / 2 + 60, z);
        mesh.rotation.y = rnd() * 3;
        scene.add(mesh);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.3, h * 0.3, 7, 1), snowMat);
        cap.position.set(x, 60 + h - h * 0.15 + 1, z);
        cap.rotation.y = mesh.rotation.y;
        scene.add(cap);
      }
      // clouds
      const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffe8d8, emissiveIntensity: 0.35, flatShading: true, fog: false });
      const cg = [];
      for (let i = 0; i < 6; i++) {
        cg.push(new THREE.IcosahedronGeometry(1, 1).scale(1 + rnd(), 0.6 + rnd() * 0.4, 1 + rnd()).translate((rnd() - 0.5) * 3, rnd() * 0.6, (rnd() - 0.5) * 2));
      }
      const cloudGeo = BB.mergeGeos(cg);
      const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, 40);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
      for (let i = 0; i < 40; i++) {
        const a = rnd() * Math.PI * 2, r = 500 + rnd() * 1300;
        p.set(this.cx + Math.cos(a) * r, 320 + rnd() * 260, this.cz + Math.sin(a) * r);
        q.setFromAxisAngle(_Y.set(0, 1, 0), rnd() * 3);
        const k = 28 + rnd() * 40;
        s.set(k, k * 0.8, k);
        clouds.setMatrixAt(i, m.compose(p, q, s));
      }
      scene.add(clouds);
    }

    buildGantry(scene) {
      const M = BB.mats;
      const B = new BB.PartBuilder();
      const span = RAIL_D + 1.2;
      for (const sd of [-1, 1]) {
        B.add(BB.box(0.9, 8.6, 0.9), M.darkMetal, sd * span, 4.3, 0);
        B.add(BB.box(1.4, 0.4, 1.4), M.concrete, sd * span, 0.2, 0);
      }
      B.add(BB.box(2 * span + 0.9, 0.35, 0.9), M.darkMetal, 0, 8.4, 0);
      B.add(BB.box(2 * span + 0.9, 0.35, 0.9), M.darkMetal, 0, 6.2, 0);
      // light pod housing (faces approaching riders, i.e. -Z)
      B.add(BB.box(5.4, 1.1, 0.5), M.black, 0, 5.4, -0.6);
      const g = B.build(true, false);
      const banner = new THREE.Mesh(new THREE.BoxGeometry(2 * span - 1.2, 1.85, 0.25), new THREE.MeshStandardMaterial({
        map: BB.makeSignTexture({ w: 1024, h: 128, bg: '#111', lines: [{ text: 'START = FINISH', size: 64, y: 0.55, color: '#ffe14d', shadow: '#ff2d95', sd: 5 }] }),
        roughness: 0.6,
      }));
      banner.position.set(0, 7.3, 0);
      g.add(banner);
      this.startLamps = [];
      for (let i = 0; i < 5; i++) {
        const mat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0x000000, roughness: 0.3 });
        const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.2, 20), mat);
        lamp.rotation.x = Math.PI / 2;
        lamp.position.set((i - 2) * 1.0, 5.4, -0.9);
        g.add(lamp);
        this.startLamps.push(mat);
      }
      const m = new THREE.Matrix4();
      this.frame(0, 0, 0, m);
      g.applyMatrix4(m);
      scene.add(g);
    }

    setLamps(n, green) {
      this.startLamps.forEach((mat, i) => {
        if (green) { mat.color.set(0x003300); mat.emissive.set(0x22ff44); mat.emissiveIntensity = 3; }
        else if (i < n) { mat.color.set(0x330000); mat.emissive.set(0xff1010); mat.emissiveIntensity = 3; }
        else { mat.color.set(0x220000); mat.emissive.set(0x000000); mat.emissiveIntensity = 0; }
      });
    }

    buildGrandstand(scene) {
      const M = BB.mats;
      // stand sits on the right of the start straight (which runs along +X at z = 0)
      const g = new THREE.Group();
      const B = new BB.PartBuilder();
      const x0 = -140, x1 = 40, len = x1 - x0, xm = (x0 + x1) / 2;
      const tiers = 7;
      for (let t = 0; t < tiers; t++) {
        B.add(BB.box(len, 0.7 * (t + 1), 1.8), M.concrete, xm, 0.35 * (t + 1) - 0.7, 17 + t * 1.8);
      }
      B.add(BB.box(len, 1.2, 0.3), M.white, xm, 0.0, 16.0); // front wall
      for (let x = x0; x <= x1; x += 15) {
        B.add(BB.box(0.35, 10, 0.35), M.darkMetal, x, 4.5, 29.4);
        B.add(BB.box(0.25, 9.6, 0.25), M.darkMetal, x, 4.3, 16.3);
      }
      B.add(BB.box(len + 2, 0.3, 15), BB.paint(0xd8202a), xm, 9.4, 22.5, -0.12, 0, 0);
      g.add(B.build(true, true));
      const sign = new THREE.Mesh(new THREE.BoxGeometry(60, 2.6, 0.3), new THREE.MeshStandardMaterial({
        map: BB.makeSignTexture({ w: 1024, h: 96, gradient: ['#ff2d95', '#7a1cff'], lines: [{ text: 'BLACKTOP BRAWL GRAND PRIX', size: 50, y: 0.55, color: '#fff', shadow: '#000', sd: 4 }] }),
        roughness: 0.5,
      }));
      sign.position.set(xm, 10.8, 15.6);
      g.add(sign);
      // crowd
      const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.24, 0.5, 3, 8), new THREE.MeshStandardMaterial({ roughness: 0.8 }), 520);
      const heads = new THREE.InstancedMesh(BB.sphere(0.17, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.7 }), 520);
      const rnd = BB.mulberry32(7);
      const shirt = [0xff2d95, 0x22e6ff, 0xffe14d, 0xffffff, 0xff5a10, 0x3dff7a, 0x1e5bff, 0xd8202a, 0x222222];
      const skin = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
      const c = new THREE.Color(), m = new THREE.Matrix4();
      this.crowd = [];
      let k = 0;
      for (let t = 0; t < tiers && k < 520; t++) {
        for (let x = x0 + 1; x < x1 - 1 && k < 520; x += BB.lerp(0.8, 2.2, rnd())) {
          if (rnd() < 0.25) continue;
          const px = x + (rnd() - 0.5) * 0.3, py = 0.7 * (t + 1) - 0.7 + 0.5, pz = 17 + t * 1.8 + (rnd() - 0.5) * 0.4;
          this.crowd.push({ x: px, y: py, z: pz, ph: rnd() * 6.28, amp: 0.05 + rnd() * 0.25 });
          bodies.setColorAt(k, c.setHex(shirt[Math.floor(rnd() * shirt.length)]));
          heads.setColorAt(k, c.setHex(skin[Math.floor(rnd() * skin.length)]));
          k++;
        }
      }
      bodies.count = heads.count = k;
      this.crowdBodies = bodies; this.crowdHeads = heads;
      g.add(bodies); g.add(heads);
      this.updateCrowd(0, 0);
      // pit wall on the other side of the straight
      const pit = new THREE.Mesh(new THREE.BoxGeometry(len, 2.1, 0.5), new THREE.MeshStandardMaterial({
        map: BB.makeSignTexture({ w: 2048, h: 64, bg: '#101018', lines: [{ text: 'TURBO CHILI DOGS  /  RAD MOTO OIL  /  KICK HARD  /  NITRO COLA  /  TURBO CHILI DOGS  /  RAD MOTO OIL', size: 34, y: 0.55, color: '#22e6ff' }] }),
        roughness: 0.6,
      }));
      pit.position.set(xm, 0.35, -14);
      pit.castShadow = true;
      g.add(pit);
      scene.add(g);
    }

    updateCrowd(t, excite) {
      if (!this.crowd) return;
      const m = new THREE.Matrix4();
      for (let i = 0; i < this.crowd.length; i++) {
        const p = this.crowd[i];
        const j = Math.max(0, Math.sin(t * (6 + excite * 4) + p.ph)) * p.amp * (0.3 + excite);
        m.makeTranslation(p.x, p.y + j, p.z);
        this.crowdBodies.setMatrixAt(i, m);
        m.makeTranslation(p.x, p.y + j + 0.6, p.z);
        this.crowdHeads.setMatrixAt(i, m);
      }
      this.crowdBodies.instanceMatrix.needsUpdate = true;
      this.crowdHeads.instanceMatrix.needsUpdate = true;
    }

    buildBillboards(scene) {
      const ads = [
        { gradient: ['#1a0b2e', '#7a1cff'], lines: [{ text: 'KICK HARD', size: 64, y: 0.4, color: '#ffe14d', shadow: '#ff2d95' }, { text: 'RIDE HARDER', size: 30, y: 0.72, color: '#22e6ff' }] },
        { gradient: ['#ff9a1f', '#ff2d95'], lines: [{ text: 'RAD MOTO', size: 60, y: 0.38, color: '#fff', shadow: '#1a0b2e' }, { text: 'OIL', size: 60, y: 0.7, color: '#1a0b2e' }] },
        { gradient: ['#0b3d2e', '#22c55e'], lines: [{ text: 'NITRO COLA', size: 52, y: 0.42, color: '#fff', shadow: '#000' }, { text: 'TASTE THE SPEED', size: 22, y: 0.72, color: '#ffe14d' }] },
        { gradient: ['#111', '#333'], stripes: ['#ff2d95', '#22e6ff', '#ffe14d'], lines: [{ text: 'NO BRAKES', size: 60, y: 0.35, color: '#ff3b3b', shadow: '#000' }] },
        { gradient: ['#ffe14d', '#ff9a1f'], lines: [{ text: 'TURBO', size: 60, y: 0.33, color: '#d01010', shadow: '#1a0b2e' }, { text: 'CHILI DOGS', size: 40, y: 0.68, color: '#1a0b2e' }] },
        { gradient: ['#1e5bff', '#22e6ff'], lines: [{ text: 'JUMP THE', size: 50, y: 0.35, color: '#fff', shadow: '#1a0b2e' }, { text: 'TRUCKS!', size: 60, y: 0.7, color: '#ffe14d', shadow: '#1a0b2e' }] },
      ];
      const mats = ads.map((a) => new THREE.MeshStandardMaterial({ map: BB.makeSignTexture({ w: 512, h: 256, border: '#fff', borderW: 10, ...a }), roughness: 0.6 }));
      const M = BB.mats;
      const m = new THREE.Matrix4();
      const count = 16;
      for (let i = 0; i < count; i++) {
        const s = ((i + 0.5) / count) * this.length;
        if (s < 80 || s > this.length - 160) continue;
        const sd = i % 2 ? 1 : -1;
        const g = new THREE.Group();
        const board = new THREE.Mesh(new THREE.BoxGeometry(9, 4.5, 0.25), [M.darkMetal, M.darkMetal, M.darkMetal, M.darkMetal, M.darkMetal, mats[i % mats.length]]);
        board.position.y = 5.2;
        board.castShadow = true;
        g.add(board);
        for (const px of [-3, 3]) {
          const pole = new THREE.Mesh(BB.cyl(0.18, 0.18, 5.4, 10), M.darkMetal);
          pole.position.set(px, 2.7, 0.3);
          pole.castShadow = true;
          g.add(pole);
        }
        // board's front face (-Z) looks back down the track, angled toward the road
        g.rotation.y = -sd * 0.5;
        this.frame(s, sd * 19, 0, m);
        g.applyMatrix4(m);
        g.position.y = this.terrainHeight(g.position.x, g.position.z) - 0.1;
        scene.add(g);
      }
    }

    // ---------------------------------------------------------- trucks with ramps
    placeTrucks(scene, fractions, lanes) {
      const paints = [0xd8202a, 0x1e5bff, 0xffb000, 0x15a34a, 0x7a1cff];
      const logos = [['THUNDER', 'FREIGHT CO. - EST. 1984'], ['BIG RIG', 'HAULING & TOWING'], ['MEGA MOVE', 'WE MOVE IT FAST'], ['ROAD KING', 'CROSS COUNTRY CARGO'], ['NEON NIGHT', 'EXPRESS DELIVERY']];
      const m = new THREE.Matrix4(), off = new THREE.Matrix4();
      this.trucks = [];
      fractions.forEach((fr, i) => {
        // find the straightest spot near the requested fraction
        const target = fr * this.length;
        let best = target, bestScore = Infinity;
        for (let s = target - 140; s <= target + 140; s += 4) {
          let mx = 0;
          for (let k = -40; k <= 30; k += 2) mx = Math.max(mx, Math.abs(this.curvAt(s + k)));
          if (mx < bestScore) { bestScore = mx; best = s; }
        }
        const s0 = this.wrap(best - 9);
        const d = lanes[i % lanes.length];
        const t = BB.buildTruck(paints[i % paints.length], logos[i % logos.length]);
        this.frame(s0 + 9, d, 0, m);
        off.makeTranslation(0, 0, -9);
        t.group.applyMatrix4(m.multiply(off));
        scene.add(t.group);
        this.trucks.push({ s0, d, group: t.group });
      });
    }

    // height of whatever surface is under (s, d) + its type
    surfaceAt(s, d, out) {
      out.h = 0; out.type = 'road';
      const R = BB.RAMP, T = BB.TRUCK;
      for (const tr of this.trucks) {
        const rel = this.wrapDiff(s - tr.s0);
        if (rel < 0 || rel > T.length) continue;
        const lat = Math.abs(d - tr.d);
        if (rel < R.len) {
          if (lat < R.hw) { const h = R.top * (rel / R.len); if (h > out.h) { out.h = h; out.type = 'ramp'; } }
        } else if (rel >= T.boxStart && rel < T.boxEnd) {
          if (lat < T.boxHW) { out.h = T.boxTop; out.type = 'truck'; }
        } else if (rel >= T.cabStart && rel < T.cabEnd) {
          if (lat < T.cabHW) { out.h = T.cabTop; out.type = 'truck'; }
        } else if (rel >= T.cabEnd && rel < T.hoodEnd) {
          if (lat < T.cabHW) { out.h = T.hoodTop; out.type = 'truck'; }
        }
      }
      return out;
    }
  }
  BB.Track = Track;
})(window.BB);
