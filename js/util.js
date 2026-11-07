/* BLACKTOP BRAWL - shared helpers: math, canvas textures, geometry building, materials */
'use strict';
window.BB = window.BB || {};
(function (BB) {
  const THREE = window.THREE;

  // ------------------------------------------------------------------ math
  BB.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  BB.lerp = (a, b, t) => a + (b - a) * t;
  BB.damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
  BB.smoothstep = (a, b, x) => {
    const t = BB.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  BB.rand = (a, b) => a + Math.random() * (b - a);
  BB.randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
  BB.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  BB.mulberry32 = function (seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  BB.fmtTime = (t) => {
    if (!isFinite(t)) return '--:--.--';
    const m = Math.floor(t / 60), s = Math.floor(t % 60), c = Math.floor((t * 100) % 100);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
  };
  BB.hexCss = (hex) => '#' + hex.toString(16).padStart(6, '0');

  BB.FONT = '"Press Start 2P", "Courier New", monospace';
  // phones / tablets get touch controls and lighter default graphics
  BB.MOBILE = !!((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''));

  // ------------------------------------------------------------------ canvas textures
  BB.canvas = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  };
  BB.texture = (canvas, opts = {}) => {
    const t = new THREE.CanvasTexture(canvas);
    if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
    t.anisotropy = BB.maxAniso || 4;
    return t;
  };

  function grain(g, w, h, amount, tint) {
    const img = g.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * amount;
      d[i] = BB.clamp(d[i] + n + (tint ? tint[0] * Math.random() : 0), 0, 255);
      d[i + 1] = BB.clamp(d[i + 1] + n + (tint ? tint[1] * Math.random() : 0), 0, 255);
      d[i + 2] = BB.clamp(d[i + 2] + n + (tint ? tint[2] * Math.random() : 0), 0, 255);
    }
    g.putImageData(img, 0, 0);
  }
  function blotches(g, w, h, n, rgb, aMin, aMax, rMin, rMax) {
    for (let i = 0; i < n; i++) {
      g.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${BB.rand(aMin, aMax)})`;
      g.beginPath();
      g.ellipse(Math.random() * w, Math.random() * h, BB.rand(rMin, rMax), BB.rand(rMin, rMax), Math.random() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }

  // Asphalt: texture spans the 14 m road width (u) and 20 m of length (v)
  BB.makeAsphaltTexture = function () {
    const W = 512, H = 1024, c = BB.canvas(W, H), g = c.getContext('2d');
    g.fillStyle = '#43454b';
    g.fillRect(0, 0, W, H);
    blotches(g, W, H, 60, [20, 20, 24], 0.04, 0.12, 20, 90);
    blotches(g, W, H, 40, [110, 110, 115], 0.03, 0.07, 10, 60);
    const pxm = W / 14, pxv = H / 20;
    // rubbered-in racing lanes
    for (const l of [-5.25, -1.75, 1.75, 5.25]) {
      const x = (l + 7) * pxm;
      const grd = g.createLinearGradient(x - 34, 0, x + 34, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(0.5, 'rgba(10,10,12,0.22)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(x - 34, 0, 68, H);
    }
    // edge lines
    g.fillStyle = '#ecebe2';
    g.fillRect(0.3 * pxm, 0, 0.22 * pxm, H);
    g.fillRect(W - 0.52 * pxm, 0, 0.22 * pxm, H);
    // dashed lane lines
    for (const l of [-3.5, 3.5]) {
      const x = (l + 7) * pxm;
      for (let v = 0; v < 20; v += 10) g.fillRect(x - 0.08 * pxm, v * pxv, 0.16 * pxm, 5 * pxv);
    }
    // center double yellow
    g.fillStyle = '#f0c02c';
    g.fillRect(7 * pxm - 0.26 * pxm, 0, 0.13 * pxm, H);
    g.fillRect(7 * pxm + 0.13 * pxm, 0, 0.13 * pxm, H);
    // cracks / tar snakes
    g.strokeStyle = 'rgba(15,15,18,0.55)';
    g.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      let x = Math.random() * W, y = Math.random() * H;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += BB.rand(-14, 14); y += BB.rand(4, 26); g.lineTo(x, y); }
      g.stroke();
    }
    // skid marks
    g.strokeStyle = 'rgba(8,8,8,0.35)';
    g.lineWidth = 5;
    for (let i = 0; i < 5; i++) {
      const x = Math.random() * W, y = Math.random() * H;
      g.beginPath(); g.moveTo(x, y);
      g.bezierCurveTo(x + BB.rand(-30, 30), y + 80, x + BB.rand(-40, 40), y + 160, x + BB.rand(-50, 50), y + 240);
      g.stroke();
    }
    grain(g, W, H, 34);
    return BB.texture(c);
  };

  BB.makeCurbTexture = function () {
    const c = BB.canvas(64, 256), g = c.getContext('2d');
    for (let i = 0; i < 2; i++) {
      g.fillStyle = '#d61f26'; g.fillRect(0, i * 128, 64, 64);
      g.fillStyle = '#f2f2ee'; g.fillRect(0, i * 128 + 64, 64, 64);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, 6, 256); g.fillRect(58, 0, 6, 256);
    grain(g, 64, 256, 26);
    return BB.texture(c);
  };

  BB.makeGravelTexture = function () {
    const c = BB.canvas(256, 256), g = c.getContext('2d');
    g.fillStyle = '#8a7558'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      const v = BB.randInt(70, 190);
      g.fillStyle = `rgb(${v},${v * 0.88 | 0},${v * 0.7 | 0})`;
      g.fillRect(Math.random() * 256, Math.random() * 256, BB.rand(1, 4), BB.rand(1, 4));
    }
    grain(g, 256, 256, 30);
    return BB.texture(c);
  };

  BB.makeGrassTexture = function () {
    const c = BB.canvas(256, 256), g = c.getContext('2d');
    g.fillStyle = '#7f9a52'; g.fillRect(0, 0, 256, 256);
    blotches(g, 256, 256, 40, [90, 120, 50], 0.1, 0.25, 10, 40);
    for (let i = 0; i < 3000; i++) {
      const v = BB.rand(0.6, 1.25);
      g.strokeStyle = `rgba(${90 * v | 0},${140 * v | 0},${55 * v | 0},0.7)`;
      const x = Math.random() * 256, y = Math.random() * 256;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + BB.rand(-2, 2), y - BB.rand(3, 7)); g.stroke();
    }
    grain(g, 256, 256, 20);
    return BB.texture(c);
  };

  BB.makeWoodTexture = function (base) {
    const c = BB.canvas(128, 512), g = c.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, 128, 512);
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(${BB.randInt(40, 80)},${BB.randInt(22, 45)},10,${BB.rand(0.12, 0.4)})`;
      g.lineWidth = BB.rand(0.6, 2.4);
      let x = Math.random() * 128;
      g.beginPath(); g.moveTo(x, 0);
      for (let y = 0; y <= 512; y += 32) { x += BB.rand(-2.5, 2.5); g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 3; i++) { // knots
      const x = Math.random() * 128, y = Math.random() * 512;
      g.fillStyle = 'rgba(60,30,10,0.55)';
      g.beginPath(); g.ellipse(x, y, BB.rand(3, 6), BB.rand(6, 12), 0, 0, Math.PI * 2); g.fill();
    }
    grain(g, 128, 512, 22);
    return BB.texture(c);
  };

  BB.makeCheckerTexture = function (cols, rows) {
    const s = 32, c = BB.canvas(cols * s, rows * s), g = c.getContext('2d');
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4';
      g.fillRect(x * s, y * s, s, s);
    }
    const t = BB.texture(c);
    t.magFilter = THREE.NearestFilter;
    return t;
  };

  // generic retro sign / billboard
  BB.makeSignTexture = function (opts) {
    const w = opts.w || 512, h = opts.h || 256, c = BB.canvas(w, h), g = c.getContext('2d');
    if (opts.gradient) {
      const grd = g.createLinearGradient(0, 0, 0, h);
      opts.gradient.forEach((col, i) => grd.addColorStop(i / (opts.gradient.length - 1), col));
      g.fillStyle = grd;
    } else g.fillStyle = opts.bg || '#111';
    g.fillRect(0, 0, w, h);
    if (opts.stripes) {
      opts.stripes.forEach((col, i) => {
        g.fillStyle = col;
        g.fillRect(0, h * 0.62 + i * h * 0.07, w, h * 0.045);
      });
    }
    if (opts.border) {
      g.strokeStyle = opts.border; g.lineWidth = opts.borderW || 12;
      g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
    }
    for (const L of opts.lines || []) {
      g.font = `${L.size || 40}px ${BB.FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (L.shadow) { g.fillStyle = L.shadow; g.fillText(L.text, w / 2 + (L.sd || 5), h * L.y + (L.sd || 5)); }
      g.fillStyle = L.color || '#fff';
      g.fillText(L.text, w / 2, h * L.y, w * 0.94);
    }
    if (opts.grain) grain(g, w, h, opts.grain);
    return BB.texture(c, { clamp: true });
  };

  // ------------------------------------------------------------------ geometry helpers
  const _up = new THREE.Vector3(0, 1, 0);
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _m4 = new THREE.Matrix4();
  const _p = new THREE.Vector3(), _s = new THREE.Vector3();

  BB.V = (x, y, z) => new THREE.Vector3(x, y, z);
  BB.box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  BB.cyl = (rt, rb, h, seg = 16) => new THREE.CylinderGeometry(rt, rb, h, seg);
  BB.sphere = (r, ws = 16, hs = 12) => new THREE.SphereGeometry(r, ws, hs);

  // cylinder spanning a -> b (radius ra at a, rb at b)
  BB.cylBetween = function (a, b, ra, rb, seg = 12) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const g = new THREE.CylinderGeometry(rb, ra, len, seg);
    g.translate(0, len / 2, 0);
    _q.setFromUnitVectors(_up, dir.normalize());
    g.applyQuaternion(_q);
    g.translate(a.x, a.y, a.z);
    return g;
  };
  // box beam spanning a -> b with cross-section w x h
  BB.boxBetween = function (a, b, w, h) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const g = new THREE.BoxGeometry(w, len, h);
    g.translate(0, len / 2, 0);
    _q.setFromUnitVectors(_up, dir.normalize());
    g.applyQuaternion(_q);
    g.translate(a.x, a.y, a.z);
    return g;
  };

  // side-profile extrusion: profile drawn in (z = forward, y = up), extruded symmetrically along x
  BB.extrudeSide = function (profile, width, bevel = 0.03, curveSegments = 12, bevelSegments = 4) {
    const shape = profile instanceof THREE.Shape
      ? profile
      : new THREE.Shape(profile.map((p) => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: width, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
      bevelSegments, curveSegments,
    });
    g.rotateY(-Math.PI / 2);
    g.translate(width / 2, 0, 0);
    return g;
  };

  // scale x of a geometry as a function of z (sculpting tapers)
  BB.taperX = function (geo, z0, z1, s0, s1) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = BB.clamp((p.getZ(i) - z0) / (z1 - z0), 0, 1);
      p.setX(i, p.getX(i) * BB.lerp(s0, s1, t));
    }
    p.needsUpdate = true;
    return geo;
  };
  BB.taperXbyY = function (geo, y0, y1, s0, s1) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = BB.clamp((p.getY(i) - y0) / (y1 - y0), 0, 1);
      p.setX(i, p.getX(i) * BB.lerp(s0, s1, t));
    }
    p.needsUpdate = true;
    return geo;
  };

  // weld vertices & recompute smooth normals (for sculpted body panels)
  BB.smooth = function (geo) {
    const src = geo.index ? geo.toNonIndexed() : geo;
    const pos = src.attributes.position;
    const map = new Map(), verts = [], idx = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const key = Math.round(x * 2e3) + '_' + Math.round(y * 2e3) + '_' + Math.round(z * 2e3);
      let j = map.get(key);
      if (j === undefined) { j = verts.length / 3; map.set(key, j); verts.push(x, y, z); }
      idx.push(j);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  // merge many geometries (already in final local space) into one non-indexed geometry
  BB.mergeGeos = function (list) {
    const prepared = list.map((g) => {
      const n = g.index ? g.toNonIndexed() : g;
      if (!n.attributes.normal) n.computeVertexNormals();
      return n;
    });
    let total = 0;
    let hasColor = false;
    for (const g of prepared) { total += g.attributes.position.count; if (g.attributes.color) hasColor = true; }
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    const col = hasColor ? new Float32Array(total * 3).fill(1) : null;
    let o = 0;
    for (const g of prepared) {
      const c = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
      if (col && g.attributes.color) col.set(g.attributes.color.array, o * 3);
      o += c;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    out.computeBoundingBox();
    return out;
  };
  BB.colorize = function (geo, hex) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const c = new THREE.Color(hex);
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };

  // Collects transformed parts by material, then merges them to keep draw calls low.
  class PartBuilder {
    constructor() { this.map = new Map(); }
    add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
      _e.set(rx, ry, rz);
      _q.setFromEuler(_e);
      _p.set(x, y, z); _s.set(sx, sy, sz);
      _m4.compose(_p, _q, _s);
      const g = geo.clone();
      g.applyMatrix4(_m4);
      this.push(g, mat);
      return this;
    }
    addGeo(geo, mat) { this.push(geo, mat); return this; }
    push(g, mat) {
      if (mat && mat.isVC) { g = BB.colorize(g, mat.hex); mat = mat.mat; } // bake colour, share material
      if (!this.map.has(mat)) this.map.set(mat, []);
      this.map.get(mat).push(g);
    }
    build(cast = true, receive = false) {
      const group = new THREE.Group();
      for (const [mat, list] of this.map) {
        const mesh = new THREE.Mesh(BB.mergeGeos(list), mat);
        mesh.castShadow = cast;
        mesh.receiveShadow = receive;
        group.add(mesh);
      }
      return group;
    }
  }
  BB.PartBuilder = PartBuilder;

  // ------------------------------------------------------------------ materials
  BB.mats = {};
  BB.initMaterials = function () {
    const M = BB.mats;
    M.chrome = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, metalness: 1, roughness: 0.1 });
    M.steel = new THREE.MeshStandardMaterial({ color: 0xa9adb3, metalness: 0.95, roughness: 0.32 });
    M.alu = new THREE.MeshStandardMaterial({ color: 0xc7cbd1, metalness: 0.85, roughness: 0.28 });
    M.darkMetal = new THREE.MeshStandardMaterial({ color: 0x2c2e33, metalness: 0.75, roughness: 0.38 });
    M.gold = new THREE.MeshStandardMaterial({ color: 0xd9a83a, metalness: 1, roughness: 0.25 });
    M.rubber = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.92, metalness: 0 });
    M.black = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.45, metalness: 0.25 });
    M.leather = new THREE.MeshStandardMaterial({ color: 0x1d1c1f, roughness: 0.7 });
    M.carbon = new THREE.MeshStandardMaterial({ color: 0x26262b, roughness: 0.25, metalness: 0.55 });
    M.glass = new THREE.MeshPhysicalMaterial({ color: 0x9ccbf0, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.38, clearcoat: 1, depthWrite: false });
    M.darkGlass = new THREE.MeshStandardMaterial({ color: 0x0d1117, roughness: 0.05, metalness: 0.9 });
    M.visor = new THREE.MeshStandardMaterial({ color: 0x15151c, roughness: 0.06, metalness: 1, envMapIntensity: 1.6 });
    M.headlight = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d0, emissiveIntensity: 2.2 });
    M.taillight = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1428, emissiveIntensity: 1.8 });
    M.amber = new THREE.MeshStandardMaterial({ color: 0x402000, emissive: 0xff9a00, emissiveIntensity: 1.6 });
    M.hazard = new THREE.MeshStandardMaterial({ color: 0x402000, emissive: 0xff8c00, emissiveIntensity: 3 });
    M.orange = new THREE.MeshStandardMaterial({ color: 0xff5a10, roughness: 0.55 });
    M.white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
    M.concrete = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.9 });
    // shared vertex-coloured materials: parts with the same shading model merge into one draw call
    M.paintVC = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.4, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 });
    M.metalVC = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.32 });
    M.darkVC = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.12, roughness: 0.66 });
    M.clothVC = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.08, roughness: 0.5 });
    M.vAlu = BB.vc(M.metalVC, 0xc7cbd1);
    M.vSteel = BB.vc(M.metalVC, 0xa9adb3);
    M.vDark = BB.vc(M.metalVC, 0x2c2e33);
    M.vGold = BB.vc(M.metalVC, 0xd9a83a);
    M.vRubber = BB.vc(M.darkVC, 0x161616);
    M.vBlack = BB.vc(M.darkVC, 0x1a1a1d);
    M.vLeather = BB.vc(M.darkVC, 0x1d1c1f);
  };
  // a "vertex colour token": PartBuilder bakes `hex` into the geometry and draws it with `mat`
  BB.vc = (mat, hex) => ({ isVC: true, mat, hex });
  // glossy clear-coated paint / riding leathers (tokens for PartBuilder)
  BB.paint = (hex) => BB.vc(BB.mats.paintVC, hex);
  BB.cloth = (hex) => BB.vc(BB.mats.clothVC, hex);
})(window.BB);
