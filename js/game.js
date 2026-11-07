/* BLACKTOP BRAWL - game orchestration: menu, grid, race loop, combat, camera, HUD, effects */
'use strict';
(function (BB) {
  const THREE = window.THREE;

  const ROSTER = [
    { name: 'VIPER', paint: 0x18b83a, accent: 0x111111, suit: 0x1b1b1f, helmet: 0x18b83a, hacc: 0xffffff },
    { name: 'RAZOR', paint: 0x1e5bff, accent: 0xffffff, suit: 0xeeeeee, helmet: 0xffffff, hacc: 0x1e5bff },
    { name: 'BLAZE', paint: 0xff6a00, accent: 0x1b1b1b, suit: 0x3a3a40, helmet: 0xff6a00, hacc: 0xffe14d },
    { name: 'ROXY', paint: 0xff2d95, accent: 0xffffff, suit: 0xeeeeee, helmet: 0xff2d95, hacc: 0x22e6ff },
    { name: 'DIESEL', paint: 0x55595f, accent: 0xffc400, suit: 0x222222, helmet: 0xffc400, hacc: 0x111111 },
    { name: 'NOVA', paint: 0x8a2be2, accent: 0x22e6ff, suit: 0x3a1a66, helmet: 0x22e6ff, hacc: 0x8a2be2 },
    { name: 'SPIKE', paint: 0xffd400, accent: 0x111111, suit: 0x111111, helmet: 0x111111, hacc: 0xffd400 },
    { name: 'FANG', paint: 0x00b3b3, accent: 0x111111, suit: 0xe8e8e8, helmet: 0xf0f0f0, hacc: 0x00b3b3 },
    { name: 'KRUSH', paint: 0x8a0f14, accent: 0xffd400, suit: 0x2a0606, helmet: 0x8a0f14, hacc: 0xffd400 },
    { name: 'JOLT', paint: 0xb8f000, accent: 0x222222, suit: 0x1f2a05, helmet: 0xb8f000, hacc: 0x111111 },
    { name: 'MAMBA', paint: 0x121212, accent: 0xff2d2d, suit: 0x0d0d0d, helmet: 0x121212, hacc: 0xff2d2d },
    { name: 'DUKE', paint: 0xf0f0f0, accent: 0x1e5bff, suit: 0x1e3a9a, helmet: 0xf0f0f0, hacc: 0xd8202a },
    { name: 'HEX', paint: 0x3b2a8a, accent: 0xff8a00, suit: 0x140e33, helmet: 0xff8a00, hacc: 0x3b2a8a },
    { name: 'TORQUE', paint: 0x9a6230, accent: 0xf0e0c0, suit: 0x2b1a0c, helmet: 0xf0e0c0, hacc: 0x9a6230 },
    { name: 'ACE', paint: 0xd4af37, accent: 0x111111, suit: 0xeeeeee, helmet: 0xd4af37, hacc: 0xffffff },
  ];
  const PLAYER_COLORS = [
    { label: 'RED', paint: 0xe3141f, accent: 0xffffff, suit: 0xf2f2f2, helmet: 0xe3141f, hacc: 0xffffff },
    { label: 'BLUE', paint: 0x1550ff, accent: 0xffe14d, suit: 0x1a2f8a, helmet: 0xffe14d, hacc: 0x1550ff },
    { label: 'GREEN', paint: 0x10c040, accent: 0xffffff, suit: 0xf2f2f2, helmet: 0x10c040, hacc: 0xffffff },
    { label: 'PINK', paint: 0xff2d95, accent: 0x22e6ff, suit: 0x2b2b30, helmet: 0x22e6ff, hacc: 0xff2d95 },
    { label: 'YELLOW', paint: 0xffcc00, accent: 0x111111, suit: 0x1c1c1f, helmet: 0xffcc00, hacc: 0x111111 },
    { label: 'BLACK', paint: 0x111114, accent: 0xff9a1f, suit: 0x26262b, helmet: 0x111114, hacc: 0xff9a1f },
  ];
  const DIFFS = {
    EASY: { speed: [0.86, 0.92], aggro: [0.15, 0.55], dmgToPlayer: 0.6 },
    NORMAL: { speed: [0.92, 0.975], aggro: [0.35, 0.85], dmgToPlayer: 0.85 },
    HARD: { speed: [0.965, 1.015], aggro: [0.5, 0.95], dmgToPlayer: 0.95 },
  };
  const DIFF_KEYS = ['EASY', 'NORMAL', 'HARD'];
  const PLAYER_TOP = 47; // m/s (~170 km/h)
  const POW_WORDS = ['POW!', 'WHAM!', 'BAM!', 'THWACK!', 'CRUNCH!', 'SMACK!'];
  const ORD = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'TH' : ['TH', 'ST', 'ND', 'RD'][n % 10] || 'TH');

  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

  // =====================================================================================
  // Particles (sparks / dust) - one Points draw call each
  class Particles {
    constructor(scene, max, additive, soft) {
      this.max = max;
      this.next = 0;
      this.pos = new Float32Array(max * 3);
      this.col = new Float32Array(max * 4);
      this.size = new Float32Array(max);
      this.vel = new Float32Array(max * 3);
      this.life = new Float32Array(max);
      this.maxLife = new Float32Array(max);
      this.base = new Float32Array(max * 3); // size0, alpha0, grow
      this.grav = new Float32Array(max);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
      this.geo = g;
      this.mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: { uScale: { value: 600 }, uSoft: { value: soft } },
        vertexShader: `attribute float psize; attribute vec4 pcolor; varying vec4 vC; uniform float uScale;
          void main(){ vC = pcolor; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = psize * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying vec4 vC; uniform float uSoft;
          void main(){ vec2 c = gl_PointCoord - 0.5; float r = length(c); if (r > 0.5) discard;
          gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - smoothstep(uSoft, 0.5, r))); }`,
      });
      this.points = new THREE.Points(g, this.mat);
      this.points.frustumCulled = false;
      scene.add(this.points);
    }
    spawn(p, v, life, size, r, g, b, a, grav = 0, grow = 0) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
      this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a;
      this.life[i] = this.maxLife[i] = life;
      this.base[i * 3] = size; this.base[i * 3 + 1] = a; this.base[i * 3 + 2] = grow;
      this.grav[i] = grav;
      this.size[i] = size;
    }
    update(dt) {
      for (let i = 0; i < this.max; i++) {
        if (this.life[i] <= 0) { if (this.size[i] !== 0) { this.size[i] = 0; this.col[i * 4 + 3] = 0; } continue; }
        this.life[i] -= dt;
        const k = Math.max(0, this.life[i] / this.maxLife[i]);
        this.vel[i * 3 + 1] -= this.grav[i] * dt;
        const drag = Math.exp(-1.5 * dt);
        for (let a = 0; a < 3; a++) { this.vel[i * 3 + a] *= drag; this.pos[i * 3 + a] += this.vel[i * 3 + a] * dt; }
        this.col[i * 4 + 3] = this.base[i * 3 + 1] * k;
        this.size[i] = this.base[i * 3] * (1 + this.base[i * 3 + 2] * (1 - k));
      }
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.pcolor.needsUpdate = true;
      this.geo.attributes.psize.needsUpdate = true;
    }
  }

  // =====================================================================================
  class Effects {
    constructor(game) {
      this.game = game;
      this.sparks = new Particles(game.scene, 700, true, 0.05);
      this.dust = new Particles(game.scene, 500, false, 0.15);
      this.pows = [];
      this.powTex = POW_WORDS.map((w) => {
        const c = BB.canvas(256, 128), g = c.getContext('2d');
        g.font = `40px ${BB.FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.lineWidth = 14; g.strokeStyle = '#1a0b2e'; g.strokeText(w, 128, 66);
        g.fillStyle = '#ff2d95'; g.fillText(w, 132, 70);
        g.fillStyle = '#ffe14d'; g.fillText(w, 128, 66);
        return BB.texture(c, { clamp: true });
      });
      for (let i = 0; i < 8; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.powTex[0], transparent: true, depthWrite: false }));
        s.visible = false;
        s.renderOrder = 10;
        game.scene.add(s);
        this.pows.push({ s, t: 9 });
      }
    }
    pow(pos, word) {
      const p = this.pows.find((x) => x.t > 0.8) || this.pows[0];
      p.s.material.map = word != null ? this.powTex[POW_WORDS.indexOf(word)] || this.powTex[0] : BB.pick(this.powTex);
      p.s.position.copy(pos);
      p.t = 0;
      p.s.visible = true;
      p.s.material.rotation = BB.rand(-0.25, 0.25);
    }
    burst(pos, n, speed, color, kind = 'spark') {
      const sys = kind === 'spark' ? this.sparks : this.dust;
      for (let i = 0; i < n; i++) {
        _v3.set(BB.rand(-1, 1), BB.rand(0.2, 1.2), BB.rand(-1, 1)).multiplyScalar(speed);
        if (kind === 'spark') sys.spawn(pos, _v3, BB.rand(0.25, 0.6), BB.rand(0.07, 0.14), color[0], color[1], color[2], 1, 14, 0);
        else sys.spawn(pos, _v3, BB.rand(0.6, 1.3), BB.rand(0.7, 1.4), color[0], color[1], color[2], 0.5, -0.5, 2.0);
      }
    }
    update(dt) {
      this.sparks.update(dt);
      this.dust.update(dt);
      for (const p of this.pows) {
        if (p.t > 0.8) { p.s.visible = false; continue; }
        p.t += dt;
        const k = p.t < 0.12 ? BB.smoothstep(0, 0.12, p.t) * 1.25 : 1.25 - BB.smoothstep(0.12, 0.25, p.t) * 0.25;
        p.s.scale.set(2.0 * k, 1.0 * k, 1);
        p.s.position.y += dt * 0.8;
        p.s.material.opacity = 1 - BB.smoothstep(0.45, 0.8, p.t);
      }
    }
    resize(h) {
      this.sparks.mat.uniforms.uScale.value = h * 0.9;
      this.dust.mat.uniforms.uScale.value = h * 0.9;
    }
  }

  // =====================================================================================
  class Minimap {
    constructor(game) {
      this.game = game;
      this.cv = document.getElementById('minimap');
      this.ctx = this.cv.getContext('2d');
      const T = game.track, W = this.cv.width, pad = 16;
      const b = T.bounds;
      const sc = Math.min((W - pad * 2) / (b.maxX - b.minX), (W - pad * 2) / (b.maxZ - b.minZ));
      this.map = (x, z) => [pad + (x - b.minX) * sc + ((W - pad * 2) - (b.maxX - b.minX) * sc) / 2, pad + (z - b.minZ) * sc + ((W - pad * 2) - (b.maxZ - b.minZ) * sc) / 2];
      this.bg = BB.canvas(W, W);
      const g = this.bg.getContext('2d');
      const path = () => {
        g.beginPath();
        for (let i = 0; i <= T.N; i += 4) { const [x, y] = this.map(T.px[i % T.N], T.pz[i % T.N]); i ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.closePath();
      };
      g.lineJoin = 'round';
      path(); g.strokeStyle = '#000'; g.lineWidth = 11; g.stroke();
      path(); g.strokeStyle = '#fff'; g.lineWidth = 7; g.stroke();
      path(); g.strokeStyle = '#4a3b6b'; g.lineWidth = 4; g.stroke();
      // start line
      const [sx, sy] = this.map(T.px[0], T.pz[0]);
      g.fillStyle = '#ffe14d'; g.fillRect(sx - 2, sy - 7, 4, 14);
      // trucks
      for (const tr of T.trucks) {
        const f = T.sample(tr.s0 + 9);
        const [x, y] = this.map(f.x, f.z);
        g.fillStyle = '#ff9a1f'; g.fillRect(x - 3, y - 3, 6, 6);
      }
    }
    draw(t) {
      const g = this.ctx, T = this.game.track;
      g.clearRect(0, 0, this.cv.width, this.cv.height);
      g.drawImage(this.bg, 0, 0);
      const list = this.game.racers;
      for (const r of list) {
        if (r.isPlayer) continue;
        const f = T.sample(r.s);
        const [x, y] = this.map(f.x, f.z);
        g.fillStyle = '#000'; g.fillRect(x - 4, y - 4, 8, 8);
        g.fillStyle = r.state === 'crashed' ? '#666' : BB.hexCss(r.color);
        g.fillRect(x - 3, y - 3, 6, 6);
      }
      const P = this.game.player;
      if (P) {
        const f = T.sample(P.s);
        const [x, y] = this.map(f.x, f.z);
        const blink = Math.floor(t * 6) % 2;
        g.fillStyle = '#000'; g.fillRect(x - 6, y - 6, 12, 12);
        g.fillStyle = blink ? '#ffe14d' : '#ff2d95'; g.fillRect(x - 5, y - 5, 10, 10);
      }
    }
  }

  // =====================================================================================
  class Game {
    constructor() {
      this.opts = { ai: BB.MOBILE ? 5 : 7, laps: 3, diff: 1, color: 0, pixel: false, music: true, gfx: BB.MOBILE ? 0 : 1 };
      try { Object.assign(this.opts, JSON.parse(localStorage.getItem('bb_opts') || '{}')); } catch (e) { /* storage blocked */ }
      this.opts.ai = BB.clamp(this.opts.ai | 0, 1, 15);
      this.state = 'loading';
      this.keys = {};
      this.racers = [];
      this.ais = [];
      this.time = 0;
      this.raceTime = 0;
      this.shake = 0;
      this.camMode = 0;
      this.menuSel = 0;
      this.dlgSel = 0;
      this.orbit = 0;
      this.feedItems = [];
      this.msgT = 0;
      this.camLook = new THREE.Vector3();
      this.touchMode = false;
      this.touchSteer = 0;
      this.touchBrake = false;
      BB.audio.musicWanted = !!this.opts.music;
    }

    init() {
      const view = document.getElementById('view');
      const r = (this.renderer = new THREE.WebGLRenderer({ antialias: !BB.MOBILE, powerPreference: 'high-performance' }));
      r.setSize(innerWidth, innerHeight);
      r.shadowMap.enabled = true;
      r.shadowMap.type = THREE.PCFSoftShadowMap;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.05;
      view.appendChild(r.domElement);
      BB.maxAniso = Math.min(8, r.capabilities.getMaxAnisotropy());
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 6000);
      BB.initMaterials();
      this.buildSkyAndLights();
      this.track = new BB.Track();
      this.track.build(this.scene);
      this.track.placeTrucks(this.scene, [0.15, 0.33, 0.52, 0.7, 0.86], [-3.5, 3.5, 0, 3.5, -3.5]);
      this.fx = new Effects(this);
      this.minimap = new Minimap(this);
      this.setupUI();
      this.setupTouch();
      this.applyGraphics();
      this.applyPixelMode();
      this.onResize();
      window.addEventListener('resize', () => this.onResize());
      window.addEventListener('keydown', (e) => this.onKey(e, true));
      window.addEventListener('keyup', (e) => this.onKey(e, false));
      window.addEventListener('blur', () => { this.keys = {}; if (this.state === 'race' || this.state === 'countdown') this.pause(true); });
      document.addEventListener('visibilitychange', () => { if (document.hidden && (this.state === 'race' || this.state === 'countdown')) this.pause(true); });
      this.buildGrid();
      this.setState('menu');
      document.getElementById('loading').classList.add('hidden');
      this.last = performance.now();
      const loop = (now) => { requestAnimationFrame(loop); this.frame(now); };
      requestAnimationFrame(loop);
    }

    // ------------------------------------------------------------------ scene setup
    buildSkyAndLights() {
      const scene = this.scene;
      this.sunDir = new THREE.Vector3(-0.55, 0.42, -0.72).normalize();
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: {
          top: { value: new THREE.Color(0x2459c0) }, mid: { value: new THREE.Color(0x79b0ea) },
          horizon: { value: new THREE.Color(0xf3dcc6) }, bottom: { value: new THREE.Color(0x9aa184) },
          sunDir: { value: this.sunDir }, sunColor: { value: new THREE.Color(0xfff1d6) },
        },
        vertexShader: `varying vec3 vPos; void main(){ vPos = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
        fragmentShader: `uniform vec3 top, mid, horizon, bottom, sunDir, sunColor; varying vec3 vPos;
          void main(){ vec3 d = normalize(vPos); float h = d.y; vec3 col;
            if (h > 0.0) { col = mix(horizon, mid, smoothstep(0.0, 0.2, h)); col = mix(col, top, smoothstep(0.2, 0.8, h)); }
            else col = mix(horizon, bottom, smoothstep(0.0, 0.06, -h));
            float sd = max(dot(d, normalize(sunDir)), 0.0);
            col += sunColor * (pow(sd, 1200.0) * 8.0 + pow(sd, 60.0) * 0.4 + pow(sd, 6.0) * 0.12);
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      this.sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), skyMat);
      this.sky.renderOrder = -10;
      this.sky.frustumCulled = false;
      scene.add(this.sky);
      scene.fog = new THREE.Fog(0xe4d8c8, 260, 2900);

      // environment map for chrome/paint reflections
      const envScene = new THREE.Scene();
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
      const ground = new THREE.Mesh(new THREE.CircleGeometry(48, 32), new THREE.MeshBasicMaterial({ color: 0x55603f }));
      ground.rotation.x = -Math.PI / 2; ground.position.y = -3;
      envScene.add(ground);
      const pm = new THREE.PMREMGenerator(this.renderer);
      scene.environment = pm.fromScene(envScene, 0.02).texture;
      pm.dispose();

      scene.add(new THREE.HemisphereLight(0xcfe2ff, 0x5e5236, 0.85));
      const sun = (this.sun = new THREE.DirectionalLight(0xfff0da, 2.8));
      sun.castShadow = true;
      sun.shadow.mapSize.set(BB.MOBILE ? 1024 : 2048, BB.MOBILE ? 1024 : 2048);
      const sc = sun.shadow.camera;
      sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 10; sc.far = 500;
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.03;
      scene.add(sun);
      scene.add(sun.target);
    }

    // ------------------------------------------------------------------ racers
    buildGrid() {
      for (const r of this.racers) r.dispose();
      this.racers = [];
      this.ais = [];
      const n = this.opts.ai;
      const diff = (this.diff = DIFFS[DIFF_KEYS[this.opts.diff]]);
      const nums = [];
      for (let i = 2; i < 99 && nums.length < n; i++) nums.push(i);
      nums.sort(() => Math.random() - 0.5);
      const lanes = [-5.1, -1.7, 1.7, 5.1];
      for (let i = 0; i < n; i++) {
        const c = ROSTER[i];
        const r = new BB.Racer(this, { ...c, helmetAccent: c.hacc, number: nums[i], maxSpeed: 51, accel: BB.rand(12.5, 14.5) }, i);
        const row = Math.floor(i / 4), col = i % 4;
        r.reset(-7 - row * 8 - (col % 2) * 1.5, lanes[col]);
        this.racers.push(r);
        this.ais.push(new BB.AIController(r, this, { skill: BB.rand(diff.speed[0], diff.speed[1]), aggro: BB.rand(diff.aggro[0], diff.aggro[1]), base: PLAYER_TOP }));
      }
      const pc = PLAYER_COLORS[this.opts.color];
      const P = (this.player = new BB.Racer(this, { name: 'YOU', isPlayer: true, ...pc, helmetAccent: pc.hacc, number: 1, maxSpeed: PLAYER_TOP, accel: 14.5 }, n));
      const rows = Math.ceil(n / 4);
      P.reset(-7 - rows * 8 - 6, 0); // dead last, behind everyone
      this.racers.push(P);
      this.playerAI = null;
      for (const r of this.racers) r.updateVisual(0.016, 0);
    }

    closestRacer(r, maxDist) {
      let best = null, bd = maxDist * maxDist;
      const T = this.track;
      for (const o of this.racers) {
        if (o === r || o.state !== 'race' || o.finished) continue;
        const ds = T.wrapDiff(o.s - r.s);
        if (Math.abs(ds) > maxDist) continue;
        const dd = o.d - r.d, dy = o.y - r.y;
        const d2 = ds * ds + dd * dd + dy * dy;
        if (d2 < bd) { bd = d2; best = o; }
      }
      return best;
    }

    standings() {
      return [...this.racers].sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.p - a.p;
      });
    }

    // ------------------------------------------------------------------ combat & events
    playerKick(forceSide) {
      const P = this.player;
      if (this.state !== 'race' || P.state !== 'race' || P.finished) return;
      let side = forceSide;
      if (!side) {
        const tgt = this.closestRacer(P, 9);
        if (tgt) side = tgt.d >= P.d ? 1 : -1;
        else side = P.input.steer || (this.lastKickSide ? -this.lastKickSide : 1);
      }
      if (P.startKick(side)) this.lastKickSide = side;
    }

    tryKickHit(att) {
      const T = this.track;
      for (const o of this.racers) {
        if (o === att || o.state !== 'race' || o.invuln > 0) continue;
        const ds = T.wrapDiff(o.s - att.s), dd = o.d - att.d, dy = o.y - att.y;
        if (Math.abs(ds) < 2.0 && Math.abs(dy) < 1.1 && dd * att.kick.side > 0.3 && Math.abs(dd) < 2.7) {
          att.kick.hit = true;
          this.onKickHit(att, o);
          return;
        }
      }
    }

    onKickHit(att, vic) {
      const side = att.kick.side;
      let dmg = BB.rand(17, 27);
      if (!att.grounded) dmg *= 1.35;
      if (vic.isPlayer) dmg *= this.diff.dmgToPlayer;
      if (att.isPlayer) dmg *= 1.12;
      vic.health -= dmg;
      vic.vdKnock += side * 7.5;
      vic.speed *= 0.93;
      vic.wobble = 1;
      vic.hitFlash = 1;
      vic.lastDamageT = 0;
      vic.lastHitBy = att;
      att.vdKnock -= side * 1.3;
      const pos = vic.worldPos(_v).lerp(att.worldPos(_v2), 0.4);
      pos.y += 0.3;
      const vol = this.volAt(pos);
      BB.audio.hit(vol);
      if (vol > 0.45 || att.isPlayer || vic.isPlayer) {
        this.fx.pow(_v3.copy(pos).add(_v2.set(0, 1.0, 0)));
        this.fx.burst(pos, 14, 5, [1, 0.85, 0.3]);
      }
      if (att.isPlayer || vic.isPlayer) this.shake = Math.max(this.shake, 0.35);
      if (vic.isPlayer) this.hurt();
      if (vic.health <= 0) this.knockOff(vic, att, 'kick');
    }

    knockOff(r, by, reason) {
      if (r.state !== 'race') return;
      r.crash(by);
      if (by) by.kos++;
      const pos = r.worldPos(_v);
      const vol = this.volAt(pos);
      BB.audio.crash(vol);
      if (vol > 0.1) {
        this.fx.burst(pos, 30, 8, [1, 0.7, 0.2]);
        this.fx.burst(pos, 10, 3, [0.62, 0.56, 0.5], 'dust');
      }
      if (r.isPlayer) {
        this.shake = 0.8;
        this.hurt();
        this.bigMsg(by ? `${by.name} KICKED YOU OFF!` : reason === 'truck' ? 'YOU SMASHED A TRUCK!' : 'WIPEOUT!', 'red');
      } else if (by && by.isPlayer) {
        this.bigMsg(`YOU KNOCKED OFF ${r.name}!`);
        this.fx.pow(_v3.copy(pos).add(_v2.set(0, 2, 0)), 'CRUNCH!');
        BB.audio.select();
      }
      const killer = by ? by.name : reason === 'truck' ? 'TRUCK' : 'WALL';
      this.feed(`${killer} <span style="color:#ff2d95">KO'D</span> ${r.name}`, by && by.isPlayer ? '#ffe14d' : r.isPlayer ? '#ff3b3b' : null);
    }

    onLaunch(r) {
      if (r.isPlayer) {
        BB.audio.launch(1);
        this.bigMsg('AIRBORNE!', 'cyan');
        this.shake = Math.max(this.shake, 0.25);
        this.airPasses = this.standings().indexOf(r);
      } else {
        const vol = this.volAt(r.worldPos(_v));
        if (vol > 0.1) BB.audio.launch(vol * 0.6);
      }
    }
    onLand(r, impact, air) {
      const pos = r.worldPos(_v);
      pos.y -= 1;
      const vol = this.volAt(pos);
      if (impact > 6 && vol > 0.05) {
        BB.audio.land(Math.min(1, impact / 20) * vol);
        this.fx.burst(pos, 8, 3, [0.7, 0.65, 0.55], 'dust');
      }
      r.wobble = Math.max(r.wobble, Math.min(1, impact / 25));
      if (r.isPlayer) {
        r.maxAir = Math.max(r.maxAir, air);
        if (impact > 8) this.shake = Math.max(this.shake, Math.min(0.6, impact / 30));
        if (air > 0.8 && this.airPasses != null) {
          const passed = this.airPasses - this.standings().indexOf(r);
          if (passed > 0) this.bigMsg(`AIR PASS! +${passed}`, 'cyan');
          else this.bigMsg(`${air.toFixed(1)}s AIRTIME!`, 'cyan');
        }
        this.airPasses = null;
      }
    }
    onWallHit(r, side, imp) {
      const pos = r.worldPos(_v);
      pos.y -= 0.6;
      const vol = this.volAt(pos);
      BB.audio.clank(vol * Math.min(1, imp / 8));
      if (vol > 0.1) this.fx.burst(pos.add(_v2.set(0, 0, 0)), 10, 4, [1, 0.8, 0.35]);
      if (imp > 8) {
        const recent = r.lastDamageT < 2 ? r.lastHitBy : null; // credit the KO to whoever kicked them into the rail
        r.health -= 6;
        r.lastDamageT = 0;
        if (r.isPlayer) this.hurt();
        if (r.health <= 0) this.knockOff(r, recent, 'wall');
      }
      if (r.isPlayer) this.shake = Math.max(this.shake, Math.min(0.3, imp / 30));
    }
    onBodyBounce(r, v) {
      const pos = r.worldPos(_v);
      const vol = this.volAt(pos);
      if (vol > 0.05) {
        BB.audio.land(Math.min(1, v / 14) * vol * 0.8);
        this.fx.burst(pos, 5, 2, [0.66, 0.6, 0.52], 'dust');
      }
    }
    sparksAt(r, b) {
      if (Math.random() > 0.5) return;
      const pos = this.track.toWorld(b.s, b.d, b.y + 0.2, _v);
      if (pos.distanceToSquared(this.camera.position) > 90 * 90) return;
      _v2.set(BB.rand(-2, 2), BB.rand(1, 3), BB.rand(-2, 2));
      this.fx.sparks.spawn(pos, _v2, BB.rand(0.2, 0.45), BB.rand(0.06, 0.12), 1, 0.75, 0.3, 1, 12);
    }
    onRespawn(r) {
      if (r.isPlayer) this.bigMsg('GET BACK IN IT!', 'cyan');
    }
    sfxAt(kind, r, vol) {
      const v = this.volAt(r.worldPos(_v)) * vol;
      if (kind === 'whoosh' && v > 0.05) BB.audio.whoosh(v);
    }
    volAt(pos) {
      const d = pos.distanceTo(this.player ? this.player.worldPos(_v3) : this.camera.position);
      return BB.clamp(1 - d / 60, 0, 1);
    }

    // simple bike-vs-bike contact (side bumps / rear-ending)
    resolveCollisions() {
      const T = this.track, rs = this.racers, n = rs.length;
      for (let i = 0; i < n; i++) {
        const a = rs[i];
        if (a.state !== 'race') continue;
        for (let j = i + 1; j < n; j++) {
          const b = rs[j];
          if (b.state !== 'race' || Math.abs(a.y - b.y) > 1.0) continue;
          const ds = T.wrapDiff(b.s - a.s);
          if (Math.abs(ds) > 2.2) continue;
          const dd = b.d - a.d;
          if (Math.abs(dd) > 0.85) continue;
          const sg = dd >= 0 ? 1 : -1;
          if (Math.abs(ds) > 1.1) {
            const back = ds > 0 ? a : b, front = ds > 0 ? b : a;
            const pen = 2.2 - Math.abs(ds);
            back.p -= pen * 0.6; front.p += pen * 0.4;
            if (back.speed > front.speed) {
              const dv = back.speed - front.speed;
              back.speed -= dv * 0.6; front.speed += dv * 0.3;
              if (dv > 5) { front.wobble = Math.max(front.wobble, 0.6); this.bump(a, b, dv); }
            }
            back.vdKnock -= sg * 1.2 * (back === a ? 1 : -1);
          } else {
            const pen = 0.85 - Math.abs(dd);
            a.d -= sg * pen * 0.5; b.d += sg * pen * 0.5;
            const closing = (a.vd - b.vd) * sg;
            const push = 1 + Math.max(0, closing) * 0.5;
            a.vdKnock -= sg * push; b.vdKnock += sg * push;
            if (closing > 3) this.bump(a, b, closing);
          }
        }
      }
    }
    bump(a, b, strength) {
      const pos = a.worldPos(_v).lerp(b.worldPos(_v2), 0.5);
      const vol = this.volAt(pos);
      BB.audio.clank(vol * Math.min(1, strength / 8));
      if (vol > 0.1) this.fx.burst(pos, 6, 3, [1, 0.8, 0.35]);
      if (a.isPlayer || b.isPlayer) this.shake = Math.max(this.shake, 0.15);
    }

    checkLaps() {
      const L = this.track.length, laps = this.opts.laps;
      for (const r of this.racers) {
        const lap = Math.floor(r.p / L) + 1;
        if (lap > r.lastLap) {
          r.lastLap = lap;
          if (r.isPlayer && !r.finished) {
            const lt = this.raceTime - r.lapStart;
            r.bestLap = Math.min(r.bestLap, lt);
            r.lapStart = this.raceTime;
            if (lap <= laps) {
              this.bigMsg(lap === laps ? 'FINAL LAP!' : `LAP ${lap}`, lap === laps ? 'red' : '');
              BB.audio.beep(false);
            }
          }
        }
        if (!r.finished && r.p >= laps * L && r.state === 'race') {
          r.finished = true;
          r.finishTime = this.raceTime;
          if (r.isPlayer) this.finishRace();
          else this.feed(`${r.name} FINISHED ${ORD(this.racers.filter((x) => x.finished).length)}`);
        }
      }
    }

    finishRace() {
      const P = this.player;
      const place = this.standings().indexOf(P) + 1;
      this.state = 'finished';
      this.finishPlace = place;
      this.bigMsg(`FINISH! ${ORD(place)} PLACE`, place === 1 ? '' : 'cyan');
      BB.audio.fanfare();
      this.playerAI = new BB.AIController(P, this, { skill: 0.8, aggro: 0, autopilot: true, base: PLAYER_TOP });
    }

    // ------------------------------------------------------------------ state machine
    setState(st) {
      this.state = st;
      const show = (id, on) => document.getElementById(id).classList.toggle('hidden', !on);
      show('menu', st === 'menu');
      show('hud', st === 'countdown' || st === 'race' || st === 'finished');
      show('pause', st === 'paused');
      show('results', st === 'results');
      if (st === 'menu') { this.renderMenu(); BB.audio.setEngine(0, 0, false); BB.audio.setRival(999, 0); }
    }

    startRace() {
      if (this.touchMode) this.goFullscreen();
      BB.audio.init();
      if (this.opts.music) BB.audio.startMusic();
      this.buildGrid();
      this.raceTime = 0;
      this.countT = 0;
      this.countStage = -1;
      this.feedItems = [];
      document.getElementById('feed').innerHTML = '';
      document.getElementById('bigmsg').textContent = '';
      this.track.setLamps(0, false);
      this.camS = null;
      this.camPosInit = false;
      this.throttleHeldSince = null;
      this.setState('countdown');
      this.saveOpts();
    }

    updateCountdown(dt) {
      this.countT += dt;
      const t = this.countT;
      const stage = t < 0.6 ? -1 : t < 1.6 ? 0 : t < 2.6 ? 1 : t < 3.6 ? 2 : 3;
      if (stage !== this.countStage) {
        this.countStage = stage;
        const el = document.getElementById('countdown');
        el.classList.remove('pop', 'go');
        void el.offsetWidth;
        if (stage >= 0 && stage < 3) {
          el.textContent = String(3 - stage);
          el.classList.add('pop');
          this.track.setLamps(stage === 0 ? 1 : stage === 1 ? 3 : 5, false);
          BB.audio.beep(false);
        } else if (stage === 3) {
          el.textContent = 'GO!';
          el.classList.add('pop', 'go');
          this.track.setLamps(5, true);
          BB.audio.beep(true);
          this.state = 'race';
          // launch boost for a well-timed throttle
          const P = this.player;
          if (P.input.throttle > 0 && this.throttleHeldSince != null && t - this.throttleHeldSince < 0.8) {
            P.speed = 14; P.boost = 1.2;
            this.bigMsg('PERFECT START!', 'cyan');
          }
          setTimeout(() => { if (el.textContent === 'GO!') el.textContent = ''; }, 900);
        } else el.textContent = '';
      }
    }

    pause(on) {
      if (on && (this.state === 'race' || this.state === 'countdown' || this.state === 'finished')) {
        this.prevState = this.state;
        this.touchSteer = 0;
        this.touchBrake = false;
        this.setState('paused');
        this.dlgSel = 0;
        this.renderDialog('pause');
        BB.audio.setEngine(0, 0, false);
        BB.audio.setRival(999, 0);
      } else if (!on && this.state === 'paused') {
        this.state = this.prevState;
        this.setState(this.prevState);
        this.last = performance.now();
      }
    }

    showResults() {
      const P = this.player;
      const st = this.standings();
      const place = st.indexOf(P) + 1;
      document.getElementById('resplace').textContent = `${ORD(place)} PLACE${place === 1 ? '!' : ''}`;
      const rows = st.map((r, i) => {
        const time = r.finished ? BB.fmtTime(r.finishTime) : `+${Math.max(1, Math.round((P.p - r.p)))}M`;
        return `<tr class="${r.isPlayer ? 'me' : ''}"><td>${ORD(i + 1)}</td><td><span class="dot" style="background:${BB.hexCss(r.color)}"></span>${r.name}</td><td>${time}</td><td>${r.kos} KO</td></tr>`;
      });
      document.getElementById('restable').innerHTML = `<tr><th>POS</th><th>RIDER</th><th>TIME</th><th>KOs</th></tr>${rows.join('')}`;
      document.getElementById('resstats').innerHTML = [
        ['YOUR TIME', BB.fmtTime(P.finishTime)], ['BEST LAP', BB.fmtTime(P.bestLap)],
        ['RIVALS KO\'D', P.kos], ['TIMES KO\'D', P.falls], ['BIGGEST AIR', `${P.maxAir.toFixed(1)}S`], ['DIFFICULTY', DIFF_KEYS[this.opts.diff]],
      ].map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');
      this.dlgSel = 0;
      this.setState('results');
      this.renderDialog('results');
    }

    // ------------------------------------------------------------------ main loop
    frame(now) {
      const dt = Math.min((now - this.last) / 1000, 0.05);
      this.last = now;
      if (this.state !== 'paused') {
        this.time += dt;
        this.update(dt);
      }
      this.renderer.render(this.scene, this.camera);
    }

    update(dt) {
      const st = this.state;
      if (st === 'countdown') {
        this.readPlayerInput();
        if (this.player.input.throttle > 0) { if (this.throttleHeldSince == null) this.throttleHeldSince = this.countT; } else this.throttleHeldSince = null;
        this.updateCountdown(dt);
      }
      const sim = this.state === 'race' || this.state === 'finished' || this.state === 'results';
      if (sim) {
        this.raceTime += dt; // keeps running after you finish so rivals get real finishing times
        if (this.state === 'finished' && this.raceTime - this.player.finishTime > 3.5) this.showResults();
        const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          if (this.playerAI) this.playerAI.update(h); else this.readPlayerInput();
          for (const ai of this.ais) ai.update(h);
          for (const r of this.racers) r.physics(h);
          this.resolveCollisions();
          this.checkLaps();
        }
      }
      for (const r of this.racers) r.updateVisual(dt, this.time);
      this.fx.update(dt);
      this.updateCamera(dt);
      // sun & shadows follow the action
      const focus = this.player ? this.player.worldPos(_v) : _v.set(0, 0, 0);
      this.sun.target.position.copy(focus);
      this.sun.position.copy(focus).addScaledVector(this.sunDir, 220);
      this.sky.position.copy(this.camera.position);
      BB.mats.hazard.emissiveIntensity = Math.floor(this.time * 2.6) % 2 ? 4 : 0.15;
      if (this.camera.position.distanceTo(_v2.set(-50, 0, 20)) < 350) {
        const excite = this.state === 'menu' ? 0.2 : this.player && Math.abs(this.player.p % this.track.length) < 120 ? 1 : 0.4;
        this.track.updateCrowd(this.time, excite);
      }
      this.updateHUD(dt);
      this.updateAudio();
    }

    readPlayerInput() {
      const k = this.keys, inp = this.player.input;
      const touch = this.touchMode;
      // on touch screens the gas is automatic: you only steer, kick and brake
      inp.throttle = k.ArrowUp || k.KeyW || (touch && !this.touchBrake) ? 1 : 0;
      inp.brake = k.ArrowDown || k.KeyS || this.touchBrake ? 1 : 0;
      inp.steer = BB.clamp((k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0) + this.touchSteer, -1, 1);
    }

    updateCamera(dt) {
      const cam = this.camera, T = this.track, P = this.player;
      let fov = 62;
      if (this.state === 'menu' || !P) {
        this.orbit += dt * 0.12;
        const centerP = P ? (P.p + 10) / 2 - 8 : -20;
        const c = T.toWorld(centerP, 0, 1.0, _v);
        // elliptical orbit that stays between the guard rails (never inside the grandstand)
        T.toWorld(centerP + Math.cos(this.orbit) * (16 + Math.sin(this.orbit * 0.7) * 3), Math.sin(this.orbit) * 9.5, 4.5 + Math.sin(this.orbit * 0.5) * 1.5, cam.position);
        cam.lookAt(c);
      } else if (this.state === 'results') {
        this.orbit += dt * 0.25;
        const c = P.worldPos(_v);
        cam.position.lerp(_v2.set(c.x + Math.cos(this.orbit) * 8, c.y + 2.5, c.z + Math.sin(this.orbit) * 8), 1 - Math.exp(-3 * dt));
        cam.lookAt(c);
      } else if (P.state === 'crashed') {
        const c = P.crashPivot.position;
        const f = T.sample(P.rb.s);
        _v2.set(c.x - f.tx * 9 + f.rx * 3, c.y + 4.5, c.z - f.tz * 9 + f.rz * 3);
        cam.position.lerp(_v2, 1 - Math.exp(-4 * dt));
        this.camLook.lerp(c, 1 - Math.exp(-8 * dt));
        cam.lookAt(this.camLook);
      } else {
        const far = this.camMode === 1;
        const back = (far ? 9.5 : 5.3) + P.speed * 0.032;
        if (this.camS == null) { this.camD = P.d * 0.8; this.camH = P.y; this.camLook = new THREE.Vector3(); this.camS = 0; }
        this.camD = BB.damp(this.camD, P.d * 0.82, 6, dt);
        this.camH = BB.damp(this.camH, P.y, P.grounded ? 8 : 6, dt);
        const height = (far ? 3.8 : 2.15) + Math.min(2.5, P.y * 0.12);
        T.toWorld(P.s - back - Math.min(4, P.y * 0.3), this.camD, this.camH * 0.92 + height, _v2);
        if (this.camPosInit) cam.position.lerp(_v2, 1 - Math.exp(-20 * dt)); else { cam.position.copy(_v2); this.camPosInit = true; }
        T.toWorld(P.s + 8, P.d * 0.9 + this.camD * 0.1, P.y + 1.15, _v);
        this.camLook.lerp(_v, 1 - Math.exp(-14 * dt));
        cam.lookAt(this.camLook);
        fov = 60 + P.speed * 0.3 + (P.boost > 0 ? 6 : 0);
      }
      if (this.shake > 0) {
        const s = this.shake * this.shake * 0.5;
        cam.position.add(_v2.set(BB.rand(-s, s), BB.rand(-s, s), BB.rand(-s, s)));
        this.shake = Math.max(0, this.shake - dt * 1.6);
      }
      if (cam.aspect < 1) fov *= 1 + 0.75 * (1 - cam.aspect); // keep a usable view in portrait
      if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = BB.damp(cam.fov, fov, 4, dt); cam.updateProjectionMatrix(); }
    }

    updateAudio() {
      const A = BB.audio;
      if (!A.ctx) return;
      const active = this.state === 'race' || this.state === 'countdown' || this.state === 'finished';
      const P = this.player;
      A.setEngine(P.state === 'crashed' ? 0 : P.speed + (this.state === 'countdown' ? P.input.throttle * 20 : 0), P.input.throttle, active && P.state === 'race');
      const near = this.closestRacer(P, 60);
      if (near && active) {
        A.setRival(Math.hypot(this.track.wrapDiff(near.s - P.s), near.d - P.d), near.speed);
      } else A.setRival(999, 0);
    }

    // ------------------------------------------------------------------ HUD
    updateHUD(dt) {
      if (this.state === 'menu' || this.state === 'results') return;
      const P = this.player, L = this.track.length;
      const st = this.standings();
      const set = (id, txt) => { const el = this.el[id]; if (el._t !== txt) { el._t = txt; el.textContent = txt; } };
      set('pos', String(st.indexOf(P) + 1));
      set('tot', String(st.length));
      set('lap', `${BB.clamp(Math.floor(P.p / L) + 1, 1, this.opts.laps)}/${this.opts.laps}`);
      set('time', BB.fmtTime(P.finished ? P.finishTime : this.raceTime));
      set('kos', String(P.kos));
      const kmh = Math.round(P.state === 'crashed' ? 0 : P.speed * 3.6);
      set('spd', String(kmh).padStart(3, '0'));
      this.segs(this.spdSegs, P.state === 'crashed' ? 0 : P.speed / (PLAYER_TOP * 1.16), (i, n) => (i < n * 0.6 ? '#3dff7a' : i < n * 0.85 ? '#ffe14d' : '#ff3b3b'));
      this.segs(this.hpSegs, Math.max(0, P.health) / 100, (i, n, f) => (f > 0.5 ? '#3dff7a' : f > 0.25 ? '#ffe14d' : '#ff3b3b'));
      this.el.boost.classList.toggle('hidden', !(P.boost > 0 && P.state === 'race'));
      const rival = P.state === 'race' ? this.closestRacer(P, 30) : null;
      this.el.rival.classList.toggle('hidden', !rival);
      if (rival) {
        set('rivalname', rival.name);
        this.el.rivaltag.style.color = BB.hexCss(rival.color);
        this.segs(this.rivalSegs, Math.max(0, rival.health) / 100, (i, n, f) => (f > 0.5 ? '#3dff7a' : f > 0.25 ? '#ffe14d' : '#ff3b3b'));
      }
      this.minimap.draw(this.time);
      if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) this.el.bigmsg.textContent = ''; }
    }
    segs(list, frac, colorFn) {
      const n = list.length, on = Math.round(BB.clamp(frac, 0, 1) * n);
      for (let i = 0; i < n; i++) {
        const el = list[i];
        const want = i < on;
        const c = want ? colorFn(i, n, frac) : '';
        if (el._on !== want || el._c !== c) {
          el._on = want; el._c = c;
          el.classList.toggle('on', want);
          if (want) el.style.setProperty('--c', c);
        }
      }
    }
    bigMsg(text, cls = '') {
      const el = this.el.bigmsg;
      el.className = cls;
      el.textContent = text;
      void el.offsetWidth;
      el.classList.add('pop');
      this.msgT = 2.0;
    }
    feed(html, color) {
      const box = this.el.feed;
      const d = document.createElement('div');
      d.innerHTML = html;
      if (color) d.style.borderLeftColor = color;
      box.prepend(d);
      while (box.children.length > 4) box.lastChild.remove();
      setTimeout(() => d.remove(), 4500);
    }
    hurt() {
      const h = this.el.hurt;
      h.style.transition = 'none';
      h.style.opacity = '1';
      void h.offsetWidth;
      h.style.transition = 'opacity 0.5s';
      h.style.opacity = '0';
    }

    // ------------------------------------------------------------------ menu & input
    setupUI() {
      this.el = {};
      for (const id of ['pos', 'tot', 'lap', 'time', 'kos', 'spd', 'boost', 'rival', 'rivalname', 'rivaltag', 'feed', 'bigmsg', 'hurt']) this.el[id] = document.getElementById(id);
      const mk = (id, n) => {
        const box = document.getElementById(id);
        box.innerHTML = '';
        const list = [];
        for (let i = 0; i < n; i++) { const s = document.createElement('i'); box.appendChild(s); list.push(s); }
        return list;
      };
      this.spdSegs = mk('spdbar', 22);
      this.hpSegs = mk('hpbar', 12);
      this.rivalSegs = mk('rivalbar', 12);
      this.menuRows = [...document.querySelectorAll('#options .opt')];
      this.menuRows.forEach((row, i) => {
        row.addEventListener('mouseenter', () => { if (this.menuSel !== i) { this.menuSel = i; this.renderMenu(); } });
        row.addEventListener('click', (e) => {
          this.ensureAudio();
          this.menuSel = i;
          const k = row.dataset.k;
          if (k === 'start') { BB.audio.select(); this.startRace(); return; }
          const dir = e.target.classList.contains('l') ? -1 : 1;
          this.changeOpt(k, dir);
        });
      });
      for (const id of ['pause', 'results']) {
        const rows = [...document.querySelectorAll(`#${id} .opt`)];
        rows.forEach((row, i) => {
          row.addEventListener('mouseenter', () => { this.dlgSel = i; this.renderDialog(id); });
          row.addEventListener('click', () => this.dialogAction(row.dataset.act));
        });
      }
      document.getElementById('view').addEventListener('click', () => this.ensureAudio());
    }

    enableTouch() {
      if (this.touchMode) return;
      this.touchMode = true;
      document.body.classList.add('touch');
      this.renderMenu();
    }

    setupTouch() {
      if (BB.MOBILE) this.enableTouch();
      window.addEventListener('touchstart', () => this.enableTouch(), { once: true, passive: true });
      document.addEventListener('contextmenu', (e) => { if (this.touchMode) e.preventDefault(); });
      const pad = document.getElementById('steerpad'), knob = document.getElementById('steerknob');
      let steerId = null;
      const steerTo = (e) => {
        const r = pad.getBoundingClientRect();
        this.touchSteer = BB.clamp((e.clientX - (r.left + r.width / 2)) / (r.width * 0.32), -1, 1);
        knob.style.transform = `translateX(${this.touchSteer * r.width * 0.36}px)`;
      };
      const steerEnd = (e) => {
        if (e.pointerId !== steerId) return;
        steerId = null;
        this.touchSteer = 0;
        knob.style.transform = '';
        pad.classList.remove('on');
      };
      pad.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.ensureAudio();
        steerId = e.pointerId;
        try { pad.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
        pad.classList.add('on');
        steerTo(e);
      });
      pad.addEventListener('pointermove', (e) => { if (e.pointerId === steerId) steerTo(e); });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, steerEnd);

      const press = (id, down, up) => {
        const el = document.getElementById(id);
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          this.ensureAudio();
          el.classList.add('on');
          try { el.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
          down();
        });
        const end = () => { el.classList.remove('on'); if (up) up(); };
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, end);
      };
      press('tkick', () => this.playerKick(0));
      press('tbrake', () => { this.touchBrake = true; }, () => { this.touchBrake = false; });
      press('tpause', () => this.pause(true));
      press('tcam', () => { this.camMode = (this.camMode + 1) % 2; });
    }

    goFullscreen() {
      const el = document.documentElement;
      if (document.fullscreenElement || !el.requestFullscreen) return;
      try {
        el.requestFullscreen({ navigationUI: 'hide' })
          .then(() => { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); })
          .catch(() => {});
      } catch (e) { /* fullscreen not allowed here */ }
    }

    ensureAudio() {
      BB.audio.init();
      if (this.opts.music) BB.audio.startMusic();
    }

    changeOpt(k, dir) {
      const o = this.opts;
      if (k === 'ai') { o.ai = BB.clamp(o.ai + dir, 1, 15); this.buildGrid(); }
      else if (k === 'laps') o.laps = BB.clamp(o.laps + dir, 1, 5);
      else if (k === 'diff') { o.diff = (o.diff + dir + 3) % 3; this.buildGrid(); }
      else if (k === 'color') { o.color = (o.color + dir + PLAYER_COLORS.length) % PLAYER_COLORS.length; this.buildGrid(); }
      else if (k === 'pixel') { o.pixel = !o.pixel; this.applyPixelMode(); }
      else if (k === 'gfx') { o.gfx = o.gfx ? 0 : 1; this.applyGraphics(); }
      else if (k === 'music') {
        o.music = !o.music;
        BB.audio.musicWanted = o.music;
        if (o.music) BB.audio.startMusic(); else BB.audio.stopMusic();
      }
      BB.audio.ui(dir > 0);
      this.renderMenu();
      this.saveOpts();
    }

    renderMenu() {
      const o = this.opts;
      const vals = {
        ai: `${o.ai}`,
        laps: `${o.laps}`,
        diff: DIFF_KEYS[o.diff],
        color: `<span class="swatch" style="background:${BB.hexCss(PLAYER_COLORS[o.color].paint)}"></span>${PLAYER_COLORS[o.color].label}`,
        pixel: o.pixel ? 'ON' : 'OFF',
        gfx: o.gfx ? 'HIGH' : 'LOW',
        music: o.music ? 'ON' : 'OFF',
      };
      this.menuRows.forEach((row, i) => {
        row.classList.toggle('sel', i === this.menuSel);
        const v = row.querySelector('.v');
        if (v) v.innerHTML = vals[row.dataset.k];
      });
    }
    renderDialog(id) {
      [...document.querySelectorAll(`#${id} .opt`)].forEach((row, i) => row.classList.toggle('sel', i === this.dlgSel));
    }
    dialogAction(act) {
      BB.audio.select();
      if (act === 'resume') this.pause(false);
      else if (act === 'restart' || act === 'again') this.startRace();
      else if (act === 'menu') { this.buildGrid(); this.setState('menu'); }
    }

    applyGraphics() {
      // LOW: no real-time shadows and a 1x render scale (much faster on phones and older laptops)
      this.sun.castShadow = !!this.opts.gfx;
      this.onResize();
    }

    applyPixelMode() {
      document.body.classList.toggle('pixel', this.opts.pixel);
      this.onResize();
    }
    saveOpts() {
      try { localStorage.setItem('bb_opts', JSON.stringify(this.opts)); } catch (e) { /* ignore */ }
    }
    onResize() {
      if (!this.renderer) return;
      const dpr = window.devicePixelRatio || 1;
      const pr = this.opts.pixel ? Math.min(1, 300 / innerHeight) : this.opts.gfx ? Math.min(dpr, BB.MOBILE ? 1.5 : 2) : Math.min(dpr, 1);
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(innerWidth, innerHeight);
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      if (this.fx) this.fx.resize(innerHeight * pr);
    }

    onKey(e, down) {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
      this.keys[code] = down;
      if (!down) return;
      this.ensureAudio();
      if (e.repeat) return;
      const st = this.state;
      if (st === 'menu') {
        const n = this.menuRows.length;
        if (code === 'ArrowUp' || code === 'KeyW') { this.menuSel = (this.menuSel - 1 + n) % n; BB.audio.ui(true); this.renderMenu(); }
        else if (code === 'ArrowDown' || code === 'KeyS') { this.menuSel = (this.menuSel + 1) % n; BB.audio.ui(false); this.renderMenu(); }
        else if (code === 'ArrowLeft' || code === 'KeyA' || code === 'ArrowRight' || code === 'KeyD') {
          const k = this.menuRows[this.menuSel].dataset.k;
          if (k !== 'start') this.changeOpt(k, code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1);
        } else if (code === 'Enter' || code === 'Space') { BB.audio.select(); this.startRace(); }
        return;
      }
      if (st === 'paused' || st === 'results') {
        const id = st === 'paused' ? 'pause' : 'results';
        const rows = [...document.querySelectorAll(`#${id} .opt`)];
        if (code === 'ArrowUp' || code === 'ArrowLeft' || code === 'KeyW' || code === 'KeyA') { this.dlgSel = (this.dlgSel - 1 + rows.length) % rows.length; BB.audio.ui(true); this.renderDialog(id); }
        else if (code === 'ArrowDown' || code === 'ArrowRight' || code === 'KeyS' || code === 'KeyD') { this.dlgSel = (this.dlgSel + 1) % rows.length; BB.audio.ui(false); this.renderDialog(id); }
        else if (code === 'Enter' || code === 'Space') this.dialogAction(rows[this.dlgSel].dataset.act);
        else if (st === 'paused' && (code === 'Escape' || code === 'KeyP')) this.pause(false);
        return;
      }
      if (code === 'KeyK') this.playerKick(0);
      else if (code === 'KeyJ') this.playerKick(-1);
      else if (code === 'KeyL') this.playerKick(1);
      else if (code === 'KeyC') this.camMode = (this.camMode + 1) % 2;
      else if (code === 'KeyM') BB.audio.setMuted(!BB.audio.muted);
      else if (code === 'Escape' || code === 'KeyP') this.pause(true);
    }
  }

  BB.Game = Game;
  const boot = () => {
    const game = (BB.game = new Game());
    const go = () => game.init();
    // make sure the pixel font is ready before canvas textures are drawn with it
    if (document.fonts && document.fonts.load) {
      Promise.race([
        document.fonts.load(`20px "Press Start 2P"`),
        new Promise((r) => setTimeout(r, 2500)),
      ]).then(go, go);
    } else go();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.BB);
