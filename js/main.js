/* VOID PULSE — menus, storage and screen flow. */
(function (G) {
  'use strict';
  const VP = G.VP;
  const R = VP.R;
  const A = VP.Audio;
  const $ = (id) => document.getElementById(id);
  const cv = $('cv');

  /* ---------------- storage ---------------- */
  const Store = {
    get(k, d) { try { const v = localStorage.getItem('vp_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('vp_' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  let progress = Store.get('progress', {});
  let custom = Store.get('custom', []);
  let icon = Object.assign({ c1: '#39ff88', c2: '#22d3ee', icon: 0 }, Store.get('icon', {}));
  let settings = Object.assign({ music: 0.7, sfx: 0.8, hitbox: false, autoCp: true }, Store.get('settings', {}));
  const saveProgress = () => Store.set('progress', progress);
  const saveCustom = () => Store.set('custom', custom);

  /* ---------------- canvas sizing ---------------- */
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(window.innerWidth * dpr);
    cv.height = Math.round(window.innerHeight * dpr);
    const portrait = window.innerHeight > window.innerWidth * 1.1;
    $('rotate-hint').classList.toggle('hidden', !(portrait && game));
  }
  window.addEventListener('resize', resize);

  /* ---------------- UI helpers ---------------- */
  let toastT = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 1800);
  }
  function modal(build) {
    const body = $('modal-body');
    body.innerHTML = '';
    build(body, () => $('modal').classList.add('hidden'));
    $('modal').classList.remove('hidden');
  }
  function showCode(lvl) {
    const code = VP.exportCode(lvl);
    modal((b, close) => {
      b.innerHTML = '<h2>Share code</h2><p style="margin:0;color:var(--muted)">Copy this code and send it to a friend. They can paste it in <b>Create → Import code</b>.</p>';
      const ta = document.createElement('textarea');
      ta.readOnly = true; ta.value = code;
      b.appendChild(ta);
      const acts = document.createElement('div'); acts.className = 'acts';
      const cp = document.createElement('button'); cp.className = 'btn'; cp.textContent = 'Copy';
      cp.onclick = async () => {
        try { await navigator.clipboard.writeText(code); toast('Copied to clipboard'); } catch (e) { ta.select(); document.execCommand && document.execCommand('copy'); toast('Copied'); }
      };
      const dl = document.createElement('button'); dl.className = 'btn'; dl.textContent = 'Download file';
      dl.onclick = () => {
        const blob = new Blob([VP.serialize(lvl)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = (lvl.name || 'level').replace(/[^a-z0-9-_]+/gi, '_') + '.voidpulse.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      };
      const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = 'Done'; ok.onclick = close;
      let embedded = false;
      try { embedded = window.top !== window; } catch (e) { embedded = true; }
      acts.append(cp);
      if (!embedded) acts.append(dl);
      acts.append(ok);
      b.appendChild(acts);
      setTimeout(() => ta.select(), 50);
    });
  }
  // In-page confirmation (native confirm() dialogs are blocked in embedded pages)
  function ask(msg, yesLabel, onYes) {
    modal((b, close) => {
      const h = document.createElement('h2');
      h.textContent = msg;
      h.style.fontSize = '20px';
      const acts = document.createElement('div'); acts.className = 'acts';
      const no = document.createElement('button'); no.className = 'btn ghost'; no.textContent = 'Cancel'; no.onclick = close;
      const yes = document.createElement('button'); yes.className = 'btn danger'; yes.textContent = yesLabel;
      yes.onclick = () => { close(); onYes(); };
      acts.append(no, yes);
      b.append(h, acts);
    });
  }
  VP.UI = { toast, showCode, modal, ask };

  /* ---------------- screens ---------------- */
  const SCREENS = ['menu', 'levels', 'create', 'icons', 'settings', 'help'];
  let screen = 'menu';
  function show(name) {
    screen = name;
    for (const s of SCREENS) $('scr-' + s).classList.toggle('hidden', s !== name && !(s === 'menu' && (name === 'settings' || name === 'help')));
    if (name === 'levels') renderLevel();
    if (name === 'create') renderCreate();
    if (name === 'icons') renderIcons();
    if (name === 'settings') syncSettings();
    menuScene.active = !game && !VP.Editor.active;
  }
  document.querySelectorAll('[data-back]').forEach((b) => (b.onclick = () => { A.sfx('click'); show(b.dataset.back); }));
  $('btn-play').onclick = () => { A.sfx('click'); show('levels'); };
  $('btn-create').onclick = () => { A.sfx('click'); show('create'); };
  $('btn-icons').onclick = () => { A.sfx('click'); show('icons'); };
  $('btn-help').onclick = () => show('help');
  $('btn-settings').onclick = () => show('settings');

  /* ---------------- difficulty faces (original artwork) ---------------- */
  const DIFF = {
    Hard: { col: '#ff9d2e', glow: 'rgba(255,157,46,0.7)' },
    Insane: { col: '#ff4fd8', glow: 'rgba(255,79,216,0.7)' },
    Demon: { col: '#ff3344', glow: 'rgba(255,51,68,0.75)' },
    Extreme: { col: '#ff1144', glow: 'rgba(255,17,68,0.9)' },
  };
  function drawFace(c, diff, t) {
    const g = c.getContext('2d');
    const W = c.width;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, W);
    g.setTransform(W / 2, 0, 0, W / 2, W / 2, W / 2);
    const d = DIFF[diff] || DIFF.Hard;
    const demon = diff === 'Demon' || diff === 'Extreme';
    // aura
    const a = g.createRadialGradient(0, 0, 0.3, 0, 0, 1);
    a.addColorStop(0, R.rgba(d.col, 0.5));
    a.addColorStop(1, R.rgba(d.col, 0));
    g.fillStyle = a;
    g.fillRect(-1, -1, 2, 2);
    if (diff === 'Extreme') {
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 9; i++) {
        const ang = (i / 9) * Math.PI * 2 + t * 0.6;
        const r = 0.72 + 0.08 * Math.sin(t * 5 + i * 2);
        g.beginPath();
        g.moveTo(Math.cos(ang - 0.18) * 0.55, Math.sin(ang - 0.18) * 0.55);
        g.lineTo(Math.cos(ang) * (r + 0.18), Math.sin(ang) * (r + 0.18));
        g.lineTo(Math.cos(ang + 0.18) * 0.55, Math.sin(ang + 0.18) * 0.55);
        g.fillStyle = R.rgba(i % 2 ? '#ff7a1a' : '#ff1144', 0.65);
        g.fill();
      }
      g.restore();
    }
    if (demon) {
      g.fillStyle = R.mix(d.col, '#000000', 0.3);
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(0.28 * s, -0.42);
        g.quadraticCurveTo(0.62 * s, -0.62, 0.66 * s, -0.95);
        g.quadraticCurveTo(0.5 * s, -0.62, 0.48 * s, -0.3);
        g.closePath();
        g.fill();
      }
    }
    // head
    const hg = g.createLinearGradient(0, -0.6, 0, 0.6);
    hg.addColorStop(0, R.mix(d.col, '#ffffff', 0.25));
    hg.addColorStop(1, R.mix(d.col, '#000000', 0.45));
    g.fillStyle = diff === 'Extreme' ? '#1a0308' : hg;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      g.lineTo(Math.cos(ang) * 0.62, Math.sin(ang) * 0.62);
    }
    g.closePath();
    g.fill();
    g.lineWidth = 0.06;
    g.strokeStyle = diff === 'Extreme' ? '#ff1144' : '#000';
    g.stroke();
    // eyes
    const glow = demon;
    for (const s of [-1, 1]) {
      g.save();
      g.translate(0.22 * s, -0.08);
      g.rotate(0.35 * s * (diff === 'Hard' ? 0.4 : 1));
      g.fillStyle = glow ? (diff === 'Extreme' ? '#ff2244' : '#ffd400') : '#ffffff';
      if (glow) { g.shadowColor = g.fillStyle; g.shadowBlur = 12; }
      g.beginPath();
      g.ellipse(0, 0, 0.13, diff === 'Hard' ? 0.1 : 0.07, 0, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      if (!glow) { g.fillStyle = '#000'; g.beginPath(); g.arc(0.02 * s, 0.01, 0.05, 0, Math.PI * 2); g.fill(); }
      g.restore();
      // brows
      g.strokeStyle = '#000';
      g.lineWidth = 0.07;
      g.beginPath();
      g.moveTo(0.08 * s, -0.24 + (diff === 'Hard' ? 0.02 : 0.06));
      g.lineTo(0.38 * s, -0.3 - (diff === 'Hard' ? 0 : 0.06));
      g.stroke();
    }
    // mouth
    g.strokeStyle = diff === 'Extreme' ? '#ff2244' : '#000';
    g.lineWidth = 0.06;
    g.beginPath();
    if (diff === 'Hard') { g.moveTo(-0.2, 0.32); g.quadraticCurveTo(0, 0.22, 0.2, 0.32); }
    else {
      g.moveTo(-0.26, 0.26);
      for (let i = 0; i <= 6; i++) g.lineTo(-0.26 + i * 0.087, i % 2 ? 0.36 : 0.26);
    }
    g.stroke();
    if (diff === 'Extreme') {
      g.strokeStyle = 'rgba(255,17,68,0.7)';
      g.lineWidth = 0.025;
      g.beginPath(); g.moveTo(-0.45, -0.3); g.lineTo(-0.32, -0.15); g.lineTo(-0.38, 0.05); g.moveTo(0.4, 0.2); g.lineTo(0.3, 0.38); g.stroke();
    }
  }

  /* ---------------- level select ---------------- */
  let lvIdx = 0;
  const MODE_OF = (lvl) => {
    const s = new Set([lvl.mode || 'cube']);
    for (const o of lvl.objs) { const p = VP.TYPES[o.t].ptl; if (p && p.mode) s.add(p.mode); }
    return VP.MODES.filter((m) => s.has(m));
  };
  function renderLevel() {
    const L = VP.LEVELS[lvIdx];
    const pr = progress[L.id] || {};
    $('lv-name').textContent = L.name;
    const d = DIFF[L.diff] || DIFF.Hard;
    $('lv-name').style.setProperty('--glow', d.glow);
    $('lv-diff').innerHTML = `<span class="diff" style="--dc:${d.col}">${L.diff}${L.diff === 'Extreme' ? ' Demon' : ''}</span>`;
    $('lv-stars').textContent = '★ ' + L.stars + (pr.done ? '  ✓ completed' : '');
    $('lv-modes').innerHTML = MODE_OF(L).map((m) => `<span style="color:${R.MODE_COL[m]}">${m}</span>`).join('');
    const best = pr.best || 0, pbest = pr.pbest || 0;
    $('lv-best').style.width = best + '%';
    $('lv-best-t').textContent = `Normal ${best.toFixed(0)}%`;
    $('lv-pbest').style.width = pbest + '%';
    $('lv-pbest-t').textContent = `Practice ${pbest.toFixed(0)}%`;
    $('lv-dots').innerHTML = VP.LEVELS.map((_, i) => `<i class="${i === lvIdx ? 'on' : ''}"></i>`).join('');
    $('lv-card').style.borderColor = R.rgba(d.col, 0.45);
  }
  $('lv-prev').onclick = () => { lvIdx = (lvIdx + VP.LEVELS.length - 1) % VP.LEVELS.length; A.sfx('click'); renderLevel(); };
  $('lv-next').onclick = () => { lvIdx = (lvIdx + 1) % VP.LEVELS.length; A.sfx('click'); renderLevel(); };
  $('lv-go').onclick = () => startGame(VP.LEVELS[lvIdx], { practice: false });
  $('lv-practice').onclick = () => startGame(VP.LEVELS[lvIdx], { practice: true });
  $('lv-edit').onclick = () => {
    const L = VP.LEVELS[lvIdx];
    const copy = JSON.parse(VP.serialize(L));
    copy.name = L.name + ' (copy)';
    copy.id = 'c' + Date.now();
    copy.author = 'You';
    delete copy._decorated;
    custom.unshift(copy);
    saveCustom();
    openEditor(copy);
    toast('Copied ' + L.name + ' to your levels');
  };
  // swipe on the card
  (() => {
    let sx = null;
    $('lv-card').addEventListener('pointerdown', (e) => { sx = e.clientX; });
    $('lv-card').addEventListener('pointerup', (e) => {
      if (sx == null) return;
      const dx = e.clientX - sx;
      sx = null;
      if (Math.abs(dx) > 60) (dx < 0 ? $('lv-next') : $('lv-prev')).onclick();
    });
  })();

  /* ---------------- create screen ---------------- */
  function renderCreate() {
    const el = $('cr-list');
    el.innerHTML = '';
    if (!custom.length) {
      el.innerHTML = '<div class="empty">No levels yet. Make one, or open an official level in the editor to see how it is decorated.</div>';
      return;
    }
    custom.forEach((L, i) => {
      const it = document.createElement('div');
      it.className = 'level-item';
      const nm = document.createElement('div');
      nm.className = 'nm';
      nm.textContent = L.name || 'Untitled';
      const meta = document.createElement('div');
      meta.className = 'meta';
      const pr = progress[L.id] || {};
      meta.textContent = `${L.objs.length} objects · ${(A.SONGS[L.song || 0] || A.SONGS[0]).name}${pr.best ? ' · best ' + pr.best.toFixed(0) + '%' : ''}`;
      const left = document.createElement('div');
      left.style.flex = '1'; left.style.minWidth = '0';
      left.append(nm, meta);
      const acts = document.createElement('div');
      acts.className = 'acts';
      const mk = (txt, cls, fn) => { const b = document.createElement('button'); b.className = 'btn sm ' + cls; b.textContent = txt; b.onclick = fn; acts.appendChild(b); };
      mk('Edit', 'primary', () => openEditor(L));
      mk('Play', '', () => startGame(L, { practice: false, custom: true }));
      mk('Share', '', () => showCode(L));
      mk('Delete', 'danger', () => ask('Delete "' + (L.name || 'Untitled') + '"? This cannot be undone.', 'Delete', () => {
        custom.splice(custom.indexOf(L), 1);
        saveCustom();
        renderCreate();
      }));
      it.append(left, acts);
      el.appendChild(it);
    });
  }
  $('cr-new').onclick = () => {
    const L = VP.newLevel('Level ' + (custom.length + 1));
    L.id = 'c' + Date.now();
    custom.unshift(L);
    saveCustom();
    openEditor(L);
  };
  $('cr-import').onclick = () => {
    modal((b, close) => {
      b.innerHTML = '<h2>Import level</h2><p style="margin:0;color:var(--muted)">Paste a share code (starts with VP1:) or level JSON.</p>';
      const ta = document.createElement('textarea');
      b.appendChild(ta);
      const file = document.createElement('input');
      file.type = 'file'; file.accept = '.json,application/json';
      file.onchange = async () => { if (file.files[0]) ta.value = await file.files[0].text(); };
      b.appendChild(file);
      const acts = document.createElement('div'); acts.className = 'acts';
      const cancel = document.createElement('button'); cancel.className = 'btn ghost'; cancel.textContent = 'Cancel'; cancel.onclick = close;
      const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = 'Import';
      ok.onclick = () => {
        try {
          const L = VP.importCode(ta.value);
          L.id = 'c' + Date.now();
          delete L._decorated;
          custom.unshift(L);
          saveCustom();
          close();
          renderCreate();
          toast('Imported "' + (L.name || 'level') + '"');
        } catch (e) {
          toast('That code could not be read');
        }
      };
      acts.append(cancel, ok);
      b.appendChild(acts);
      setTimeout(() => ta.focus(), 50);
    });
  };
  function persistCustom(L) {
    L.updated = Date.now();
    const i = custom.findIndex((c) => c.id === L.id);
    const clean = JSON.parse(VP.serialize(L));
    clean.id = L.id;
    if (i >= 0) custom[i] = clean; else custom.unshift(clean);
    saveCustom();
  }

  /* ---------------- icon kit ---------------- */
  const PALETTE = ['#39ff88', '#22d3ee', '#36c6ff', '#3b6bff', '#8b5cff', '#b14bff', '#ff4fd8', '#ff5e8a', '#ff3355', '#ff7a1a', '#ffb020', '#ffd400', '#f4ff4d', '#a3ff3a', '#ffffff', '#b8b8c8', '#5b5b6b', '#111111', '#7af0c8', '#ffb3e6'];
  function renderIcons() {
    const st = $('ic-styles');
    st.innerHTML = '';
    for (let i = 0; i < R.ICONS; i++) {
      const c = document.createElement('canvas');
      c.width = c.height = 112;
      const g = c.getContext('2d');
      g.setTransform(70, 0, 0, 70, 56, 56);
      R.cubeFace(g, icon, 1, i);
      c.className = i === icon.icon ? 'on' : '';
      c.onclick = () => { icon.icon = i; Store.set('icon', icon); renderIcons(); };
      st.appendChild(c);
    }
    for (const k of ['c1', 'c2']) {
      const el = $('ic-' + k);
      el.innerHTML = '';
      for (const col of PALETTE) {
        const b = document.createElement('button');
        b.style.background = col;
        b.className = icon[k] === col ? 'on' : '';
        b.setAttribute('aria-label', col);
        b.onclick = () => { icon[k] = col; Store.set('icon', icon); renderIcons(); };
        el.appendChild(b);
      }
    }
    drawIconPreview();
  }
  function drawIconPreview(t) {
    const c = $('ic-preview');
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    VP.MODES.forEach((m, i) => {
      g.setTransform(52, 0, 0, 52, 50 + i * 88, 60);
      R.drawPlayer(g, { x: 0, y: 0, mode: m, c1: icon.c1, c2: icon.c2, icon: icon.icon, rot: m === 'wave' ? 20 : 0, gs: 1, onG: true, legPh: (t || 0) * 6 });
    });
  }

  /* ---------------- settings ---------------- */
  function syncSettings() {
    $('set-music').value = settings.music;
    $('set-sfx').value = settings.sfx;
    $('set-hitbox').checked = settings.hitbox;
    $('set-auto').checked = settings.autoCp;
  }
  const saveSettings = () => { Store.set('settings', settings); A.setVolumes(settings.music, settings.sfx); };
  $('set-music').oninput = () => { settings.music = +$('set-music').value; saveSettings(); };
  $('set-sfx').oninput = () => { settings.sfx = +$('set-sfx').value; saveSettings(); };
  $('set-hitbox').onchange = () => { settings.hitbox = $('set-hitbox').checked; saveSettings(); };
  $('set-auto').onchange = () => { settings.autoCp = $('set-auto').checked; saveSettings(); };
  $('set-reset').onclick = () => ask('Reset all level progress? Your custom levels are kept.', 'Reset', () => {
    progress = {};
    saveProgress();
    toast('Progress reset');
    show('settings');
  });

  /* ---------------- playing ---------------- */
  let game = null;
  let playCtx = null; // {lvl, practice, fromEditor, startPos}
  function startGame(lvl, o) {
    A.init();
    A.setVolumes(settings.music, settings.sfx);
    playCtx = Object.assign({ lvl }, o);
    for (const s of SCREENS) $('scr-' + s).classList.add('hidden');
    menuScene.active = false;
    $('hud').classList.remove('hidden');
    $('hud-practice').classList.toggle('hidden', !o.practice);
    $('ovl-complete').classList.add('hidden');
    $('ovl-pause').classList.add('hidden');
    const id = lvl.id || 'tmp';
    game = new VP.Game(cv, {
      level: lvl,
      practice: !!o.practice,
      startPos: o.startPos,
      icon,
      showHitbox: settings.hitbox,
      onProgress: (pct, practice) => {
        if (o.fromEditor && o.startPos) return;
        const p = progress[id] || (progress[id] = { best: 0, pbest: 0, attempts: 0 });
        if (practice) p.pbest = Math.max(p.pbest || 0, pct);
        else { p.best = Math.max(p.best || 0, pct); p.attempts = (p.attempts || 0) + 1; }
        if (pct >= 100 && !practice) p.done = true;
        saveProgress();
      },
      onEnd: (res) => showComplete(res),
    });
    if (!settings.autoCp) game.addCheckpoint = ((orig) => function (auto) { if (!auto) orig.call(this, auto); })(game.addCheckpoint);
    game.start();
    resize();
  }
  function endGame() {
    if (game) game.destroy();
    game = null;
    $('hud').classList.add('hidden');
    $('ovl-pause').classList.add('hidden');
    $('ovl-complete').classList.add('hidden');
    $('rotate-hint').classList.add('hidden');
  }
  function exitGame() {
    const ctx = playCtx;
    endGame();
    if (ctx && ctx.fromEditor) { openEditor(ctx.lvl, true); return; }
    if (ctx && ctx.custom) show('create');
    else show('levels');
  }
  function pause(on) {
    if (!game) return;
    game.paused = on;
    $('ovl-pause').classList.toggle('hidden', !on);
    if (on) {
      A.stop(0.15);
      const id = playCtx.lvl.id || 'tmp';
      const p = progress[id] || {};
      $('pause-title').textContent = playCtx.lvl.name || 'Paused';
      $('pause-best').style.width = (p.best || 0) + '%';
      $('pause-best-t').textContent = `Normal ${(p.best || 0).toFixed(0)}%`;
      $('pause-pbest').style.width = (p.pbest || 0) + '%';
      $('pause-pbest-t').textContent = `Practice ${(p.pbest || 0).toFixed(0)}%`;
      $('pause-practice').textContent = game.practice ? 'Normal mode' : 'Practice';
      $('pause-exit').textContent = playCtx.fromEditor ? 'Back to editor' : 'Exit';
      $('pause-music').value = settings.music;
    } else {
      VP.Input.reset();
      if (!game.dead && !game.won) A.play(game.lvl.song || 0, game.songT, game.energy);
    }
  }
  $('hud-pause').onclick = () => pause(true);
  $('pause-resume').onclick = () => pause(false);
  $('pause-restart').onclick = () => { pause(false); game.cps = []; game.attempt = game.practice ? game.attempt : game.attempt; game.restart(true); };
  $('pause-practice').onclick = () => {
    const lvl = playCtx.lvl, o = Object.assign({}, playCtx, { practice: !game.practice });
    endGame();
    startGame(lvl, o);
  };
  $('pause-exit').onclick = () => exitGame();
  $('pause-music').oninput = () => { settings.music = +$('pause-music').value; saveSettings(); };
  $('hud-cp-add').onclick = () => game && game.addCheckpoint(false);
  $('hud-cp-del').onclick = () => game && game.removeCheckpoint();
  ['hud-pause', 'hud-cp-add', 'hud-cp-del'].forEach((id) => $(id).addEventListener('pointerdown', (e) => e.stopPropagation()));

  function showComplete(res) {
    if (!game) return;
    $('cmp-title').textContent = res.practice ? 'Practice complete!' : 'Level complete!';
    const mins = Math.floor(res.time / 60), secs = Math.floor(res.time % 60);
    $('cmp-stats').innerHTML = `<div><b>${res.attempts}</b><span>Attempts</span></div><div><b>${res.jumps}</b><span>Jumps</span></div><div><b>${mins}:${String(secs).padStart(2, '0')}</b><span>Time</span></div>`;
    $('cmp-menu').textContent = playCtx.fromEditor ? 'Back to editor' : 'Menu';
    $('ovl-complete').classList.remove('hidden');
  }
  $('cmp-again').onclick = () => { const lvl = playCtx.lvl, o = Object.assign({}, playCtx); endGame(); startGame(lvl, o); };
  $('cmp-menu').onclick = () => exitGame();

  VP.Input.on((e) => {
    if (!game) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      if (playCtx.fromEditor && e.code === 'Escape') { exitGame(); return false; }
      pause(!game.paused);
      return false;
    }
    if (game.paused) return;
    if (e.code === 'KeyR' && !e.repeat) { game.cps = game.practice ? game.cps : []; game.restart(true); return false; }
    if (e.code === 'KeyZ' && !e.repeat) { game.addCheckpoint(false); return false; }
    if (e.code === 'KeyX' && !e.repeat) { game.removeCheckpoint(); return false; }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && game && !game.paused && !game.won) pause(true); });

  /* ---------------- editor ---------------- */
  function openEditor(L, keepView) {
    for (const s of SCREENS) $('scr-' + s).classList.add('hidden');
    menuScene.active = false;
    A.init();
    A.stop(0.2);
    VP.Editor.wire();
    VP.Editor.open(L, {
      keepView,
      onSave: (lvl) => persistCustom(lvl),
      onExit: (lvl) => { persistCustom(lvl); VP.Editor.close(); show('create'); },
      onPlaytest: (lvl, sp) => {
        persistCustom(lvl);
        VP.Editor.close();
        startGame(lvl, { practice: false, fromEditor: true, startPos: sp });
      },
    });
  }

  /* ---------------- menu background scene ---------------- */
  const menuScene = { active: true };
  (function setupMenu() {
    const lvl = VP.newLevel('menu');
    lvl.ch = Object.assign({}, VP.DEFAULT_CH, { bg: '#160a3c', g: '#24115e', l: '#d7b8ff', 1: '#8b5cff', 4: '#ff4fd8' });
    const objs = lvl.objs;
    const LEN = 240;
    for (let x = 18; x < LEN - 10; x += 11) {
      const k = Math.floor(x / 11) % 4;
      if (k === 0) objs.push({ t: 'spike', x: x + 0.5, y: 0.5 });
      if (k === 1) { objs.push({ t: 'spike', x: x + 0.5, y: 0.5 }); objs.push({ t: 'spike', x: x + 1.5, y: 0.5 }); }
      if (k === 2) { objs.push({ t: 'block', x: x + 0.5, y: 0.5 }); objs.push({ t: 'block', x: x + 1.5, y: 0.5 }); }
      if (k === 3) objs.push({ t: 'sspike', x: x + 0.5, y: 0.225 });
    }
    for (let x = 10; x < LEN + 40; x += 23) objs.push({ t: ['d_planet', 'd_ring', 'd_bhole', 'd_nebula', 'd_star', 'd_orbit'][Math.floor(x / 23) % 6], x, y: 8 + (x % 5), z: -2, s: 1.4 + (x % 3), c: [4, 5, 1][x % 3], a: 'float', al: 0.6 });
    objs.push({ t: 'd_bhole', x: 60, y: 10, z: -2, s: 4, c: 4, al: 0.9 });
    menuScene.lvl = lvl;
    menuScene.C = VP.compile(lvl);
    menuScene.C.endX = 1e9;
    menuScene.P = R.prepare(lvl);
    menuScene.colors = new R.Colors(lvl);
    menuScene.parts = new R.Particles();
    menuScene.LEN = LEN;
    const reset = () => { menuScene.st = VP.newState(menuScene.C); menuScene.rot = 0; };
    reset();
    menuScene.reset = reset;
  })();
  const tmpVis = [];
  let lastT = performance.now();
  function menuLoop(now) {
    requestAnimationFrame(menuLoop);
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    if (screen === 'icons' && !game) drawIconPreview(now / 1000);
    if (screen === 'levels' && !game) drawFace($('lv-face'), VP.LEVELS[lvIdx].diff, now / 1000);
    if (!menuScene.active || game || VP.Editor.active) return;
    const M = menuScene;
    const st = M.st;
    // simple autopilot: jump when a hazard / wall is just ahead
    for (let i = 0; i < Math.round(dt / VP.DT); i++) {
      let hold = false;
      for (const o of M.lvl.objs) {
        if (VP.TYPES[o.t].cat !== 'hazard' && VP.TYPES[o.t].cat !== 'solid') continue;
        const dx = o.x - st.x;
        if (dx > 0.6 && dx < 1.9 && o.y < 1.5) { hold = true; break; }
      }
      VP.step(st, hold, M.C);
      if (st.dead || st.x > M.LEN) M.reset();
      if (st.onG) M.rot += (Math.round(M.rot / 90) * 90 - M.rot) * 0.15; else M.rot += 415 * VP.DT;
    }
    M.parts.update(dt);
    if (Math.random() < 0.6) M.parts.add(st.x - 0.5, st.y - 0.4, -2, Math.random(), 0.35, 0.12, icon.c2);
    const ctx = cv.getContext('2d');
    const cw = cv.width, ch = cv.height;
    const bs = Math.min(ch / 13, cw / 20);
    const VW = cw / bs, VH = ch / bs;
    const camX = st.x - VW * 0.3, camY = -VH * 0.12;
    const t = now / 1000;
    const beat = Math.exp(-((t * 128) / 60 % 1) * 5) * 0.6;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    R.drawBackground(ctx, cw, ch, camX, camY, M.colors, t, beat, 1);
    ctx.setTransform(bs, 0, 0, bs, -camX * bs, (camY + VH) * bs);
    for (const L of ['back2', 'back', 'mid']) {
      R.visible(M.P, L, camX - 3, camX + VW + 3, tmpVis);
      if (L === 'mid') R.drawGround(ctx, camX - 3, camX + VW + 3, 0, M.colors, beat, false, camX);
      for (const o of tmpVis) R.drawObj(ctx, o, M.colors, t, beat);
    }
    M.parts.draw(ctx);
    R.drawPlayer(ctx, { x: st.x, y: st.y, mode: 'cube', c1: icon.c1, c2: icon.c2, icon: icon.icon, rot: M.rot, gs: 1 });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = 'rgba(5,2,12,0.35)';
    ctx.fillRect(0, 0, cw, ch);
  }

  /* ---------------- boot ---------------- */
  VP.Input.bind(cv);
  const unlock = () => { A.init(); A.setVolumes(settings.music, settings.sfx); };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
  resize();
  show('menu');
  requestAnimationFrame(menuLoop);
  // debug / testing hooks
  VP.App = { startGame, show, openEditor, get game() { return game; }, progress: () => progress };
})(typeof window !== 'undefined' ? window : globalThis);
