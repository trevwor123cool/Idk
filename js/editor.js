/* VOID PULSE — level editor. */
(function (G) {
  'use strict';
  const VP = G.VP;
  const R = VP.R;
  const T = VP.TYPES;
  const $ = (id) => document.getElementById(id);

  const CATS = [
    ['Blocks', ['block', 'brick', 'tile', 'grid', 'slab', 'd_block']],
    ['Hazards', ['spike', 'sspike', 'saw', 'bhole']],
    ['Orbs & pads', ['orb_y', 'orb_p', 'orb_r', 'orb_b', 'orb_g', 'orb_k', 'pad_y', 'pad_p', 'pad_r', 'pad_b']],
    ['Portals', ['p_cube', 'p_ship', 'p_ball', 'p_ufo', 'p_wave', 'p_robot', 'p_spider', 'p_swing', 'p_gup', 'p_gdown', 'p_mini', 'p_big', 'p_spd0', 'p_spd1', 'p_spd2', 'p_spd3', 'p_spd4']],
    ['Decoration', Object.keys(T).filter((k) => T[k].cat === 'deco' && k !== 'd_block')],
    ['Triggers', ['t_col', 't_flash', 't_shake', 't_energy', 'startpos']],
  ];
  const ANIMS = [['', 'None'], ['spin', 'Spin'], ['spinr', 'Spin back'], ['pulse', 'Beat pulse'], ['float', 'Float'], ['orbit', 'Orbit'], ['blink', 'Beat blink'], ['sway', 'Sway'], ['breathe', 'Breathe']];
  const CH_NAMES = ['bg', 'g', 'l', '1', '2', '3', '4', '5', '6', '7', '8'];
  const CH_LABEL = { bg: 'BG', g: 'Ground', l: 'Line' };

  function defaults(t) {
    const d = T[t];
    const o = {};
    if (d.cat === 'deco') { o.z = -1; o.c = R.defaultCh(t); }
    if (t === 'd_text') o.txt = 'Text';
    if (t === 'd_bhole') { o.s = 2; o.c = 4; }
    if (t === 't_col') { o.ch = 'bg'; o.to = '#2a0b4a'; o.d = 0.5; }
    if (t === 't_flash') { o.to = '#ffffff'; o.d = 0.4; }
    if (t === 't_shake') { o.n = 0.4; o.d = 0.5; }
    if (t === 't_energy') o.e = 3;
    if (t === 'startpos') { o.mode = 'cube'; o.speed = 1; o.gs = 1; }
    return o;
  }

  const E = (VP.Editor = {});
  let cv, ctx, lvl, opts;
  let dpr = 1;
  let raf = 0;
  let P = null, colors = null, dirty = true, endX = 0;
  const sel = new Set();
  let undo = [], redo = [];
  let ptrs = new Map();
  let drag = null;
  let mouse = { x: 0, y: 0, in: false };
  let t0 = performance.now();
  let clipboard = null;
  let lastPlaced = null;
  const finePointer = typeof matchMedia !== 'undefined' && matchMedia('(pointer:fine)').matches;

  E.state = { camX: -6, camY: -4.5, zoom: 44, tool: 'build', cat: 0, type: 'block', rot: 0, grid: true, snap: true, preview: false };
  const S = E.state;

  E.open = function (level, o) {
    lvl = level;
    opts = o || {};
    cv = $('cv');
    ctx = cv.getContext('2d');
    lvl.ch = Object.assign({}, VP.DEFAULT_CH, lvl.ch || {});
    colors = new R.Colors(lvl);
    if (!opts.keepView) { S.camX = -6; S.camY = -4.5; sel.clear(); undo = []; redo = []; }
    dirty = true;
    $('ed').classList.remove('hidden');
    $('ed-name').value = lvl.name || '';
    buildCats();
    buildPalette();
    syncTools();
    renderProps();
    VP.Input.on(onKey);
    cv.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    cv.addEventListener('wheel', onWheel, { passive: false });
    cv.addEventListener('contextmenu', prevent);
    E.active = true;
    loop();
  };
  E.close = function () {
    E.active = false;
    cancelAnimationFrame(raf);
    $('ed').classList.add('hidden');
    VP.Input.off(onKey);
    cv.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    cv.removeEventListener('wheel', onWheel);
    cv.removeEventListener('contextmenu', prevent);
    ptrs.clear();
    drag = null;
  };
  E.level = () => lvl;
  const prevent = (e) => e.preventDefault();

  /* ---------------- undo ---------------- */
  const clean = (k, v) => (k[0] === '_' ? undefined : v);
  function snapshot() { return JSON.stringify(lvl.objs, clean); }
  function pushUndo() {
    undo.push(snapshot());
    if (undo.length > 80) undo.shift();
    redo.length = 0;
    E.changed = true;
  }
  function restore(s) {
    lvl.objs = JSON.parse(s);
    sel.clear();
    dirty = true;
    renderProps();
  }
  E.undo = () => { if (!undo.length) return; redo.push(snapshot()); restore(undo.pop()); toast('Undo'); };
  E.redo = () => { if (!redo.length) return; undo.push(snapshot()); restore(redo.pop()); toast('Redo'); };

  /* ---------------- coordinates ---------------- */
  function bs() { return S.zoom * dpr; }
  function toWorld(px, py) {
    const b = bs();
    return { x: S.camX + px / b, y: S.camY + (cv.height - py) / b };
  }
  function evPos(e) {
    const r = cv.getBoundingClientRect();
    return { px: (e.clientX - r.left) * dpr, py: (e.clientY - r.top) * dpr };
  }

  /* ---------------- hit testing ---------------- */
  function bounds(o) {
    const d = T[o.t];
    const s = d.scalable ? o.s || 1 : 1;
    if (d.cat === 'deco') {
      let r = 0.5 * s;
      if (o.t === 'd_text') return [((o.txt || '').length * 0.22 + 0.3) * s, 0.4 * s];
      if (o.t === 'd_line' || o.t === 'd_wave') return [2.5 * s, 0.3 * s];
      if (o.t === 'd_planet' || o.t === 'd_nebula' || o.t === 'd_bhole') r = 0.9 * s;
      return [r, r];
    }
    if (d.cat === 'trigger' || d.cat === 'start') return [0.45, 0.45];
    const r = VP.norm90(o.r);
    const sw = r === 90 || r === 270;
    let w = d.w * s, h = d.h * s;
    if (d.cat === 'portal') h *= o.s || 1;
    return sw ? [h / 2, w / 2] : [w / 2, h / 2];
  }
  function objAt(wx, wy) {
    const L = lvl.objs;
    let best = null, bestA = Infinity;
    for (let i = L.length - 1; i >= 0; i--) {
      const o = L[i];
      const [hw, hh] = bounds(o);
      if (Math.abs(wx - o.x) <= hw && Math.abs(wy - o.y) <= hh) {
        // prefer the smallest object under the cursor (so deco behind walls stays reachable)
        const a = hw * hh + (T[o.t].cat === 'deco' && (o.z || -1) < 0 ? 0.5 : 0);
        if (a < bestA) { bestA = a; best = o; }
      }
    }
    return best;
  }

  /* ---------------- placing ---------------- */
  function cellPos(wx, wy, type, rot) {
    const d = T[type];
    if (!S.snap) return { x: Math.round(wx * 20) / 20, y: Math.round(wy * 20) / 20 };
    const cx = Math.floor(wx);
    // gameplay objects never go below the ground line
    const cy = d.cat === 'deco' ? Math.floor(wy) : Math.max(0, Math.floor(wy));
    const off = d.off ? VP.rot(d.off[0], d.off[1], rot) : [0, 0];
    return { x: cx + 0.5 + off[0], y: cy + 0.5 + off[1] };
  }
  function place(wx, wy) {
    const t = S.type;
    const d = T[t];
    const gameplay = d.cat !== 'deco' && d.cat !== 'trigger' && d.cat !== 'start';
    const r = gameplay ? VP.norm90(S.rot) : S.rot;
    const p = cellPos(wx, wy, t, r);
    for (const o of lvl.objs) if (o.t === t && Math.abs(o.x - p.x) < 0.01 && Math.abs(o.y - p.y) < 0.01 && (o.r || 0) === r) return null;
    const o = Object.assign({ t, x: p.x, y: p.y }, defaults(t));
    if (r) o.r = r;
    lvl.objs.push(o);
    dirty = true;
    E.changed = true;
    lastPlaced = o;
    VP.Audio.sfx('place');
    return o;
  }
  function removeObj(o) {
    const i = lvl.objs.indexOf(o);
    if (i >= 0) lvl.objs.splice(i, 1);
    sel.delete(o);
    dirty = true;
    E.changed = true;
  }

  /* ---------------- pointer ---------------- */
  function onDown(e) {
    if (!E.active) return;
    e.preventDefault();
    VP.Audio.init();
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const p = evPos(e);
    ptrs.set(e.pointerId, p);
    if (ptrs.size === 2) {
      // two-finger pan / pinch
      const [a, b] = [...ptrs.values()];
      drag = { kind: 'pinch', d0: Math.hypot(a.px - b.px, a.py - b.py), z0: S.zoom, c0: { px: (a.px + b.px) / 2, py: (a.py + b.py) / 2 }, cam0: { x: S.camX, y: S.camY } };
      if (E._pendingUndoDrop) { E._pendingUndoDrop(); E._pendingUndoDrop = null; }
      return;
    }
    const w = toWorld(p.px, p.py);
    const panBtn = e.button === 1 || e.button === 2 || S.tool === 'pan' || E.space;
    if (panBtn) { drag = { kind: 'pan', p0: p, cam0: { x: S.camX, y: S.camY } }; return; }
    if (S.tool === 'build') {
      const before = snapshot();
      const o = place(w.x, w.y);
      drag = { kind: 'paint', last: o ? key(o) : null, before, placed: !!o };
      E._pendingUndoDrop = () => { if (drag && drag.placed) { lvl.objs = JSON.parse(drag.before); dirty = true; } };
      if (o && !e.shiftKey) { sel.clear(); sel.add(o); renderProps(true); }
    } else if (S.tool === 'delete') {
      const before = snapshot();
      const o = objAt(w.x, w.y);
      if (o) { removeObj(o); VP.Audio.sfx('delete'); }
      drag = { kind: 'erase', before, did: !!o };
    } else if (S.tool === 'edit') {
      const o = objAt(w.x, w.y);
      if (o && (sel.has(o) || !e.shiftKey)) {
        if (!sel.has(o)) { sel.clear(); sel.add(o); }
        drag = { kind: 'move', w0: w, start: [...sel].map((s) => [s, s.x, s.y]), before: snapshot(), moved: false };
      } else if (o && e.shiftKey) {
        sel.has(o) ? sel.delete(o) : sel.add(o);
        drag = null;
      } else {
        if (!e.shiftKey) sel.clear();
        drag = { kind: 'box', w0: w, w1: w };
      }
      renderProps();
    }
  }
  const key = (o) => o.t + '@' + o.x + ',' + o.y;
  function onMove(e) {
    if (!E.active) return;
    const p = evPos(e);
    mouse = { x: p.px, y: p.py, in: true };
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, p);
    if (!drag) return;
    if (drag.kind === 'pinch' && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.px - b.px, a.py - b.py);
      const c = { px: (a.px + b.px) / 2, py: (a.py + b.py) / 2 };
      S.zoom = clampZoom(drag.z0 * (d / Math.max(10, drag.d0)));
      const bb = bs();
      // keep the pinch centre stable
      const w0 = { x: drag.cam0.x + drag.c0.px / (drag.z0 * dpr), y: drag.cam0.y + (cv.height - drag.c0.py) / (drag.z0 * dpr) };
      S.camX = w0.x - c.px / bb;
      S.camY = w0.y - (cv.height - c.py) / bb;
      return;
    }
    const w = toWorld(p.px, p.py);
    if (drag.kind === 'pan') {
      const b = bs();
      S.camX = drag.cam0.x - (p.px - drag.p0.px) / b;
      S.camY = drag.cam0.y + (p.py - drag.p0.py) / b;
    } else if (drag.kind === 'paint') {
      const pos = cellPos(w.x, w.y, S.type, S.rot);
      const k = S.type + '@' + pos.x + ',' + pos.y;
      if (k !== drag.last && S.snap) {
        const o = place(w.x, w.y);
        if (o) { drag.placed = true; drag.last = k; }
      }
    } else if (drag.kind === 'erase') {
      const o = objAt(w.x, w.y);
      if (o) { removeObj(o); drag.did = true; }
    } else if (drag.kind === 'move') {
      let dx = w.x - drag.w0.x, dy = w.y - drag.w0.y;
      if (S.snap) { dx = Math.round(dx * 2) / 2; dy = Math.round(dy * 2) / 2; }
      if (dx || dy) drag.moved = true;
      for (const [o, x, y] of drag.start) { o.x = x + dx; o.y = y + dy; }
      dirty = true;
    } else if (drag.kind === 'box') drag.w1 = w;
  }
  function onUp(e) {
    if (!E.active) return;
    ptrs.delete(e.pointerId);
    if (!drag) return;
    if (drag.kind === 'pinch') { if (ptrs.size === 0) drag = null; return; }
    if (drag.kind === 'paint' && drag.placed) { undo.push(drag.before); redo.length = 0; renderProps(); }
    if (drag.kind === 'erase' && drag.did) { undo.push(drag.before); redo.length = 0; renderProps(); }
    if (drag.kind === 'move' && drag.moved) { undo.push(drag.before); redo.length = 0; E.changed = true; }
    if (drag.kind === 'box') {
      const x0 = Math.min(drag.w0.x, drag.w1.x), x1 = Math.max(drag.w0.x, drag.w1.x);
      const y0 = Math.min(drag.w0.y, drag.w1.y), y1 = Math.max(drag.w0.y, drag.w1.y);
      if (x1 - x0 > 0.1 || y1 - y0 > 0.1) for (const o of lvl.objs) if (o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1) sel.add(o);
      renderProps();
    }
    E._pendingUndoDrop = null;
    drag = null;
  }
  const clampZoom = (z) => Math.max(10, Math.min(110, z));
  function onWheel(e) {
    e.preventDefault();
    const p = evPos(e);
    if (e.ctrlKey || (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) && !e.altKey)) {
      const before = toWorld(p.px, p.py);
      S.zoom = clampZoom(S.zoom * Math.pow(1.0015, -e.deltaY));
      const b = bs();
      S.camX = before.x - p.px / b;
      S.camY = before.y - (cv.height - p.py) / b;
    } else {
      S.camX += (e.deltaX || e.deltaY) / bs() * dpr;
    }
  }
  function zoomBy(f) {
    const cx = cv.width / 2, cy = cv.height / 2;
    const before = toWorld(cx, cy);
    S.zoom = clampZoom(S.zoom * f);
    const b = bs();
    S.camX = before.x - cx / b;
    S.camY = before.y - (cv.height - cy) / b;
  }

  /* ---------------- keyboard ---------------- */
  function onKey(e) {
    if (!E.active) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!$('modal').classList.contains('hidden')) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.code;
    if (k === 'Space') { E.space = true; e.preventDefault(); window.addEventListener('keyup', function up(ev) { if (ev.code === 'Space') { E.space = false; window.removeEventListener('keyup', up); } }); return false; }
    if (ctrl && k === 'KeyZ') { e.preventDefault(); e.shiftKey ? E.redo() : E.undo(); return false; }
    if (ctrl && k === 'KeyY') { e.preventDefault(); E.redo(); return false; }
    if (ctrl && k === 'KeyS') { e.preventDefault(); save(); return false; }
    if (ctrl && k === 'KeyD') { e.preventDefault(); duplicate(); return false; }
    if (ctrl && k === 'KeyC') { copySel(); return false; }
    if (ctrl && k === 'KeyV') { paste(); return false; }
    if (ctrl && k === 'KeyA') { e.preventDefault(); sel.clear(); lvl.objs.forEach((o) => sel.add(o)); renderProps(); return false; }
    if (k === 'Digit1') setTool('build');
    else if (k === 'Digit2') setTool('edit');
    else if (k === 'Digit3') setTool('delete');
    else if (k === 'Digit4') setTool('pan');
    else if (k === 'KeyR') rotate(e.shiftKey ? -90 : 90);
    else if (k === 'KeyG') toggle('grid');
    else if (k === 'KeyP') playtest(false);
    else if (k === 'Delete' || k === 'Backspace') deleteSel();
    else if (k === 'Escape') { sel.clear(); renderProps(); }
    else if (k.startsWith('Arrow') && sel.size) {
      e.preventDefault();
      const st = e.altKey ? 0.05 : e.shiftKey ? 0.5 : 1;
      nudge(k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0, k === 'ArrowUp' ? st : k === 'ArrowDown' ? -st : 0);
    } else if (k === 'KeyA' || k === 'ArrowLeft') S.camX -= 4;
    else if (k === 'KeyD' || k === 'ArrowRight') S.camX += 4;
    else if (k === 'KeyW' || k === 'ArrowUp') S.camY += 2;
    else if (k === 'KeyS' || k === 'ArrowDown') S.camY -= 2;
    else return;
    return false;
  }

  /* ---------------- selection ops ---------------- */
  function nudge(dx, dy) {
    pushUndo();
    for (const o of sel) { o.x = Math.round((o.x + dx) * 1000) / 1000; o.y = Math.round((o.y + dy) * 1000) / 1000; }
    dirty = true;
  }
  function rotate(deg) {
    if (S.tool === 'build' || !sel.size) {
      S.rot = ((S.rot + deg) % 360 + 360) % 360;
      status('Build rotation ' + S.rot + '°');
      buildPalette();
      return;
    }
    pushUndo();
    let cx = 0, cy = 0;
    for (const o of sel) { cx += o.x; cy += o.y; }
    cx /= sel.size; cy /= sel.size;
    if (S.snap) { cx = Math.round(cx * 2) / 2; cy = Math.round(cy * 2) / 2; }
    for (const o of sel) {
      if (sel.size > 1) {
        const v = VP.rot(o.x - cx, o.y - cy, deg);
        o.x = Math.round((cx + v[0]) * 1000) / 1000; o.y = Math.round((cy + v[1]) * 1000) / 1000;
      }
      o.r = (((o.r || 0) + deg) % 360 + 360) % 360;
      if (!o.r) delete o.r;
    }
    dirty = true;
    renderProps();
  }
  function deleteSel() {
    if (!sel.size) return;
    pushUndo();
    const set = new Set(sel);
    lvl.objs = lvl.objs.filter((o) => !set.has(o));
    sel.clear();
    dirty = true;
    renderProps();
    VP.Audio.sfx('delete');
  }
  function duplicate() {
    if (!sel.size) return;
    pushUndo();
    let minX = Infinity, maxX = -Infinity;
    for (const o of sel) { minX = Math.min(minX, o.x); maxX = Math.max(maxX, o.x); }
    const dx = Math.max(1, Math.ceil(maxX - minX + 1));
    const copies = [...sel].map((o) => Object.assign(JSON.parse(JSON.stringify(o, clean)), { x: o.x + dx }));
    lvl.objs.push(...copies);
    sel.clear();
    copies.forEach((c) => sel.add(c));
    dirty = true;
    renderProps();
    toast('Duplicated ' + copies.length);
  }
  function copySel() {
    if (!sel.size) return;
    clipboard = [...sel].map((o) => JSON.parse(JSON.stringify(o, clean)));
    toast('Copied ' + clipboard.length);
  }
  function paste() {
    if (!clipboard) return;
    pushUndo();
    const c = toWorld(cv.width / 2, cv.height / 2);
    let minX = Infinity, minY = Infinity;
    for (const o of clipboard) { minX = Math.min(minX, o.x); minY = Math.min(minY, o.y); }
    const dx = Math.round(c.x - minX), dy = Math.round(Math.max(0, c.y - 2) - Math.floor(minY));
    const objs = clipboard.map((o) => Object.assign({}, o, { x: o.x + dx, y: o.y + dy }));
    lvl.objs.push(...objs);
    sel.clear();
    objs.forEach((o) => sel.add(o));
    dirty = true;
    setTool('edit');
    toast('Pasted ' + objs.length);
  }

  /* ---------------- UI: tools, palette ---------------- */
  function setTool(t) {
    S.tool = t;
    syncTools();
    renderProps();
  }
  function syncTools() {
    document.querySelectorAll('#ed .tool[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === S.tool));
    $('ed-grid').classList.toggle('on', S.grid);
    $('ed-snap').classList.toggle('on', !S.snap);
    $('ed-preview').classList.toggle('on', S.preview);
    cv.style.cursor = S.tool === 'pan' ? 'grab' : S.tool === 'delete' ? 'not-allowed' : 'crosshair';
  }
  function toggle(k) {
    S[k] = !S[k];
    syncTools();
  }
  function buildCats() {
    const el = $('ed-cats');
    el.innerHTML = '';
    CATS.forEach(([name], i) => {
      const b = document.createElement('button');
      b.textContent = name;
      b.className = i === S.cat ? 'on' : '';
      b.onclick = () => { S.cat = i; buildCats(); buildPalette(); };
      el.appendChild(b);
    });
  }
  function thumb(t, size, rot) {
    const c = document.createElement('canvas');
    const d = window.devicePixelRatio || 1;
    c.width = c.height = size * d;
    const g = c.getContext('2d');
    const o = Object.assign({ t, x: 0, y: 0 }, defaults(t));
    if (rot) o.r = rot;
    if (t === 'd_text') o.txt = 'Abc';
    o._e = 15;
    const ty = T[t];
    let ext = Math.max(ty.w, ty.h);
    if (ty.cat === 'deco') ext = t === 'd_line' || t === 'd_wave' ? 5 : t === 'd_planet' || t === 'd_nebula' || t === 'd_bhole' ? 3.4 : 1.8;
    if (t === 'bhole') ext = 2.6;
    if (ty.cat === 'portal') ext = ty.h + 0.4;
    const sc = (size * d) / (ext * 1.15);
    g.setTransform(sc, 0, 0, sc, (size * d) / 2, (size * d) / 2);
    const off = ty.off ? VP.rot(ty.off[0], ty.off[1], rot || 0) : [0, 0];
    o.x = off[0]; o.y = off[1];
    R.drawObj(g, o, colors, 0.4, 0.5);
    return c;
  }
  function buildPalette() {
    const el = $('ed-palette');
    el.innerHTML = '';
    for (const t of CATS[S.cat][1]) {
      const b = document.createElement('button');
      b.title = T[t].label || t;
      b.className = t === S.type ? 'on' : '';
      const gameplay = T[t].cat !== 'deco' && T[t].cat !== 'trigger' && T[t].cat !== 'start';
      b.appendChild(thumb(t, 54, gameplay ? VP.norm90(S.rot) : 0));
      b.onclick = () => {
        S.type = t;
        if (S.tool !== 'build') setTool('build');
        buildPalette();
        status((T[t].label || t) + ' — tap the grid to place');
      };
      el.appendChild(b);
    }
  }

  /* ---------------- UI: properties panel ---------------- */
  function renderProps(soft) {
    const el = $('ed-props');
    const items = [...sel];
    if (!items.length || (S.tool !== 'edit' && !soft)) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    if (S.tool !== 'edit' && soft) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.innerHTML = '';
    const first = items[0];
    const types = new Set(items.map((o) => o.t));
    const cats = new Set(items.map((o) => T[o.t].cat));
    const all = (fn) => items.every(fn);
    const h = document.createElement('h4');
    h.textContent = items.length === 1 ? T[first.t].label || first.t : items.length + ' objects';
    el.appendChild(h);
    const row = (label, inputEl) => {
      const d = document.createElement('div');
      d.className = 'prow';
      const s = document.createElement('span');
      s.textContent = label;
      d.appendChild(s);
      d.appendChild(inputEl);
      el.appendChild(d);
      return d;
    };
    const apply = (fn) => { pushUndo(); items.forEach(fn); dirty = true; };
    const range = (min, max, step, val, fn) => {
      const i = document.createElement('input');
      i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = val;
      let pushed = false;
      i.oninput = () => { if (!pushed) { pushUndo(); pushed = true; } items.forEach((o) => fn(o, +i.value)); dirty = true; };
      i.onchange = () => { pushed = false; };
      return i;
    };
    const selectEl = (opts, val, fn) => {
      const s = document.createElement('select');
      for (const [v, l] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = l; s.appendChild(o); }
      s.value = val;
      s.onchange = () => apply((o) => fn(o, s.value));
      return s;
    };
    const colorEl = (val, fn) => {
      const i = document.createElement('input');
      i.type = 'color'; i.value = val;
      let pushed = false;
      i.oninput = () => { if (!pushed) { pushUndo(); pushed = true; } items.forEach((o) => fn(o, i.value)); dirty = true; };
      i.onchange = () => { pushed = false; };
      return i;
    };
    // position
    if (items.length === 1) {
      const pos = document.createElement('span');
      pos.textContent = `x ${first.x.toFixed(2)}  y ${first.y.toFixed(2)}`;
      pos.style.color = '#fff';
      row('Position', pos);
    }
    // nudge + rotation
    const nb = document.createElement('div');
    nb.className = 'btnrow';
    const mk = (txt, fn, title) => { const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = txt; b.title = title || ''; b.onclick = fn; nb.appendChild(b); return b; };
    mk('←', () => nudge(-0.5, 0), 'Move left'); mk('→', () => nudge(0.5, 0), 'Move right'); mk('↑', () => nudge(0, 0.5), 'Move up'); mk('↓', () => nudge(0, -0.5), 'Move down');
    mk('⟲', () => rotate(-90), 'Rotate left'); mk('⟳', () => rotate(90), 'Rotate right');
    el.appendChild(nb);
    const decoOnly = all((o) => T[o.t].cat === 'deco');
    if (decoOnly) row('Angle', range(0, 359, 1, first.r || 0, (o, v) => { o.r = v; }));
    // scale
    if (all((o) => T[o.t].scalable)) row('Scale', range(0.25, 10, 0.05, first.s || 1, (o, v) => { o.s = v; }));
    if (all((o) => T[o.t].cat === 'portal')) row('Length', range(0.67, 4, 0.01, first.s || 1, (o, v) => { o.s = v; }));
    // colour channel
    if (all((o) => ['solid', 'hazard', 'deco'].includes(T[o.t].cat) && !o.t.startsWith('orb') && !o.t.startsWith('pad'))) {
      const wrap = document.createElement('div');
      wrap.className = 'chans';
      for (const c of ['1', '2', '3', '4', '5', '6', '7', '8', 'l', 'g']) {
        const b = document.createElement('button');
        b.textContent = CH_LABEL[c] ? CH_LABEL[c][0] : c;
        b.style.background = colors.get(c);
        b.className = String(first.c == null ? R.defaultCh(first.t) : first.c) === c ? 'on' : '';
        b.onclick = () => { apply((o) => { o.c = /^\d$/.test(c) ? +c : c; }); renderProps(); };
        wrap.appendChild(b);
      }
      const cc = colorEl(typeof first.c === 'string' && first.c[0] === '#' ? first.c : '#ffffff', (o, v) => { o.c = v; });
      cc.title = 'Custom colour';
      wrap.appendChild(cc);
      const lab = document.createElement('div');
      lab.className = 'prow';
      lab.innerHTML = '<span>Colour channel</span>';
      el.appendChild(lab);
      el.appendChild(wrap);
    }
    if (decoOnly) {
      row('Animation', selectEl(ANIMS, first.a || '', (o, v) => { if (v) o.a = v; else delete o.a; }));
      row('Anim speed', range(0.1, 4, 0.05, first.as || 1, (o, v) => { o.as = v; }));
      row('Layer', selectEl([['-2', 'Far back'], ['-1', 'Back'], ['1', 'Front']], String(first.z || -1), (o, v) => { o.z = +v; }));
      row('Opacity', range(0.05, 1, 0.05, first.al != null ? first.al : 1, (o, v) => { o.al = v; }));
    }
    if (types.size === 1 && first.t === 'd_text') {
      const i = document.createElement('input');
      i.type = 'text'; i.value = first.txt || ''; i.maxLength = 60;
      i.onchange = () => apply((o) => { o.txt = i.value; });
      row('Text', i);
    }
    if (all((o) => o.t === 'bhole')) row('Pull', range(0, 2.5, 0.05, first.pk != null ? first.pk : 1, (o, v) => { o.pk = v; }));
    if (all((o) => T[o.t].cat === 'solid' || o.t === 'spike' || o.t === 'sspike' || o.t === 'saw')) {
      const c = document.createElement('input');
      c.type = 'checkbox'; c.checked = !!first.nc;
      c.onchange = () => apply((o) => { if (c.checked) o.nc = 1; else delete o.nc; });
      row('No collision (deco)', c);
    }
    // portal corridor
    if (items.length === 1 && T[first.t].ptl && VP.BOUNDED[T[first.t].ptl.mode]) {
      const H = VP.BOUNDED[T[first.t].ptl.mode];
      const b = VP.portalBounds(first, T[first.t].ptl.mode);
      row('Floor at', range(0, 40, 1, b[0], (o, v) => { o.b0 = v; o.b1 = v + H; }));
    }
    // triggers
    if (types.size === 1 && first.t === 't_col') {
      row('Channel', selectEl(CH_NAMES.map((c) => [c, CH_LABEL[c] || 'Channel ' + c]), first.ch || 'bg', (o, v) => { o.ch = v; }));
      row('Colour', colorEl(first.to || '#ffffff', (o, v) => { o.to = v; }));
      row('Fade (s)', range(0, 4, 0.05, first.d || 0, (o, v) => { o.d = v; }));
    }
    if (types.size === 1 && first.t === 't_flash') {
      row('Colour', colorEl(first.to || '#ffffff', (o, v) => { o.to = v; }));
      row('Time (s)', range(0.05, 2, 0.05, first.d || 0.4, (o, v) => { o.d = v; }));
    }
    if (types.size === 1 && first.t === 't_shake') {
      row('Strength', range(0.05, 2, 0.05, first.n || 0.4, (o, v) => { o.n = v; }));
      row('Time (s)', range(0.05, 3, 0.05, first.d || 0.5, (o, v) => { o.d = v; }));
    }
    if (types.size === 1 && first.t === 't_energy') row('Energy', selectEl([['0', '0 · ambient'], ['1', '1 · beat'], ['2', '2 · groove'], ['3', '3 · drop']], String(first.e || 0), (o, v) => { o.e = +v; }));
    if (types.size === 1 && first.t === 'startpos') {
      row('Mode', selectEl(VP.MODES.map((m) => [m, m]), first.mode || 'cube', (o, v) => { o.mode = v; }));
      row('Speed', selectEl(VP.SPEED_NAMES.map((n, i) => [String(i), n]), String(first.speed != null ? first.speed : 1), (o, v) => { o.speed = +v; }));
      row('Gravity', selectEl([['1', 'Normal'], ['-1', 'Flipped']], String(first.gs || 1), (o, v) => { o.gs = +v; }));
      const c = document.createElement('input');
      c.type = 'checkbox'; c.checked = !!first.mini;
      c.onchange = () => apply((o) => { o.mini = c.checked; });
      row('Mini', c);
    }
    const ab = document.createElement('div');
    ab.className = 'btnrow';
    const b1 = document.createElement('button'); b1.className = 'btn sm'; b1.textContent = 'Duplicate'; b1.onclick = duplicate;
    const b2 = document.createElement('button'); b2.className = 'btn sm'; b2.textContent = 'Copy'; b2.onclick = copySel;
    const b3 = document.createElement('button'); b3.className = 'btn sm danger'; b3.textContent = 'Delete'; b3.onclick = deleteSel;
    ab.append(b1, b2, b3);
    el.appendChild(ab);
    if (cats.has('trigger')) {
      const n = document.createElement('div');
      n.style.color = 'var(--muted)';
      n.textContent = 'Triggers fire when the player passes their x position.';
      el.appendChild(n);
    }
  }

  /* ---------------- toolbar wiring (once) ---------------- */
  let wired = false;
  E.wire = function () {
    if (wired) return;
    wired = true;
    document.querySelectorAll('#ed .tool[data-tool]').forEach((b) => { b.onclick = () => setTool(b.dataset.tool); });
    $('ed-rotl').onclick = () => rotate(-90);
    $('ed-rotr').onclick = () => rotate(90);
    $('ed-zin').onclick = () => zoomBy(1.25);
    $('ed-zout').onclick = () => zoomBy(0.8);
    $('ed-undo').onclick = () => E.undo();
    $('ed-redo').onclick = () => E.redo();
    $('ed-grid').onclick = () => toggle('grid');
    $('ed-snap').onclick = () => { toggle('snap'); toast(S.snap ? 'Snapping to grid' : 'Free placement'); };
    $('ed-preview').onclick = () => { toggle('preview'); toast(S.preview ? 'Previewing colour triggers' : 'Base colours'); };
    $('ed-save').onclick = () => save();
    $('ed-exit').onclick = () => { save(true); if (opts.onExit) opts.onExit(lvl); };
    $('ed-test').onclick = () => playtest(false);
    $('ed-test-sp').onclick = () => playtest(true);
    $('ed-settings').onclick = () => levelSettings();
    $('ed-name').oninput = () => { lvl.name = $('ed-name').value || 'Untitled'; E.changed = true; };
  };
  function save(quiet) {
    if (opts.onSave) opts.onSave(lvl);
    E.changed = false;
    if (!quiet) toast('Saved');
  }
  function playtest(fromSp) {
    let sp = null;
    if (fromSp) {
      const cx = S.camX + cv.width / bs() / 2;
      for (const o of lvl.objs) if (o.t === 'startpos' && o.x <= cx && (!sp || o.x > sp.x)) sp = o;
      if (!sp) { toast('Place a Start position (Triggers tab) left of the view centre'); return; }
      sp = { x: sp.x, y: sp.y, mode: sp.mode || 'cube', speed: sp.speed != null ? sp.speed : 1, gs: sp.gs || 1, mini: !!sp.mini };
    }
    save(true);
    if (opts.onPlaytest) opts.onPlaytest(lvl, sp);
  }

  /* ---------------- level settings modal ---------------- */
  function levelSettings() {
    const body = $('modal-body');
    body.innerHTML = '';
    const h = document.createElement('h2'); h.textContent = 'Level settings'; body.appendChild(h);
    const mkRow = (label, el) => { const l = document.createElement('label'); l.className = 'row'; l.append(label, el); body.appendChild(l); return el; };
    const name = document.createElement('input'); name.type = 'text'; name.value = lvl.name || ''; name.maxLength = 40;
    mkRow('Name', name).oninput = () => { lvl.name = name.value; $('ed-name').value = name.value; };
    const song = document.createElement('select');
    VP.Audio.SONGS.forEach((s, i) => { const o = document.createElement('option'); o.value = i; o.textContent = `${s.name} (${s.bpm} bpm)`; song.appendChild(o); });
    song.value = lvl.song || 0;
    song.onchange = () => { lvl.song = +song.value; };
    mkRow('Song', song);
    const prev = document.createElement('button'); prev.className = 'btn sm'; prev.textContent = '▶ Preview song';
    let playing = false;
    prev.onclick = () => { VP.Audio.init(); if (playing) { VP.Audio.stop(0.2); prev.textContent = '▶ Preview song'; } else { VP.Audio.play(+song.value, 0, 3); prev.textContent = '■ Stop'; } playing = !playing; };
    body.appendChild(prev);
    const mode = document.createElement('select');
    VP.MODES.forEach((m) => { const o = document.createElement('option'); o.value = m; o.textContent = m; mode.appendChild(o); });
    mode.value = lvl.mode || 'cube';
    mode.onchange = () => { lvl.mode = mode.value; };
    mkRow('Start mode', mode);
    const spd = document.createElement('select');
    VP.SPEED_NAMES.forEach((n, i) => { const o = document.createElement('option'); o.value = i; o.textContent = n; spd.appendChild(o); });
    spd.value = lvl.speed != null ? lvl.speed : 1;
    spd.onchange = () => { lvl.speed = +spd.value; };
    mkRow('Start speed', spd);
    const h3 = document.createElement('h4'); h3.textContent = 'Colour channels'; h3.style.margin = '6px 0 0'; body.appendChild(h3);
    const grid = document.createElement('div'); grid.className = 'ed-settings-grid';
    for (const c of CH_NAMES) {
      const l = document.createElement('label');
      const i = document.createElement('input'); i.type = 'color'; i.value = lvl.ch[c] || VP.DEFAULT_CH[c];
      i.oninput = () => { lvl.ch[c] = i.value; colors.base[c] = i.value; colors.reset(); dirty = true; E.changed = true; };
      l.append(CH_LABEL[c] || 'Channel ' + c, i);
      grid.appendChild(l);
    }
    body.appendChild(grid);
    const acts = document.createElement('div'); acts.className = 'acts';
    const exp = document.createElement('button'); exp.className = 'btn'; exp.textContent = 'Export code';
    exp.onclick = () => { if (VP.UI) VP.UI.showCode(lvl); };
    const clr = document.createElement('button'); clr.className = 'btn danger'; clr.textContent = 'Clear level';
    clr.onclick = () => VP.UI.ask('Remove every object from this level? (Undo can bring them back.)', 'Clear level', () => { pushUndo(); lvl.objs = []; sel.clear(); dirty = true; renderProps(); });
    const done = document.createElement('button'); done.className = 'btn primary'; done.textContent = 'Done';
    done.onclick = () => { if (playing) VP.Audio.stop(0.2); $('modal').classList.add('hidden'); buildPalette(); E.changed = true; };
    acts.append(exp, clr, done);
    body.appendChild(acts);
    $('modal').classList.remove('hidden');
  }

  /* ---------------- status / toast ---------------- */
  let statusMsg = '', statusT = 0;
  function status(m) { statusMsg = m; statusT = performance.now(); }
  function toast(m) { if (VP.UI) VP.UI.toast(m); }

  /* ---------------- rendering ---------------- */
  const vis = [];
  function loop() {
    if (!E.active) return;
    raf = requestAnimationFrame(loop);
    draw();
  }
  function draw() {
    dpr = window.devicePixelRatio || 1;
    const cw = cv.width, ch = cv.height;
    const b = bs();
    const VW = cw / b, VH = ch / b;
    const t = (performance.now() - t0) / 1000;
    if (dirty) { P = R.prepare(lvl); endX = VP.compile(lvl).endX; dirty = false; }
    // preview colours: apply colour triggers up to the view centre
    colors.base = Object.assign({}, VP.DEFAULT_CH, lvl.ch);
    colors.cur = Object.assign({}, colors.base);
    if (S.preview) {
      const cx = S.camX + VW / 2;
      for (const tr of P.triggers) if (tr.t === 't_col' && tr.x <= cx) colors.cur[String(tr.ch || 'bg')] = tr.to || '#ffffff';
    }
    const beat = Math.exp(-((t * 2) % 1) * 5) * 0.6;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    R.drawBackground(ctx, cw, ch, S.camX, S.camY, colors, t, beat, 1);
    ctx.setTransform(b, 0, 0, b, -S.camX * b, (S.camY + VH) * b);
    const x0 = S.camX - 3, x1 = S.camX + VW + 3;
    for (const L of ['back2', 'back']) { R.visible(P, L, x0, x1, vis); for (const o of vis) R.drawObj(ctx, o, colors, t, beat); }
    R.drawGround(ctx, x0, x1, 0, colors, beat, false, S.camX);
    // grid
    if (S.grid) {
      ctx.lineWidth = 1 / b;
      ctx.beginPath();
      const gx0 = Math.floor(S.camX), gy0 = Math.floor(S.camY);
      for (let x = gx0; x <= S.camX + VW + 1; x++) { ctx.moveTo(x, -(S.camY)); ctx.lineTo(x, -(S.camY + VH)); }
      for (let y = Math.max(0, gy0); y <= S.camY + VH + 1; y++) { ctx.moveTo(S.camX, -y); ctx.lineTo(S.camX + VW, -y); }
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.stroke();
      ctx.beginPath();
      for (let x = Math.floor(S.camX / 10) * 10; x <= S.camX + VW + 1; x += 10) { ctx.moveTo(x, -(S.camY)); ctx.lineTo(x, -(S.camY + VH)); }
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.stroke();
    }
    R.visible(P, 'mid', x0, x1, vis);
    for (const o of vis) if (T[o.t].cat === 'solid') R.drawObj(ctx, o, colors, t, beat, o.nc ? { alpha: 0.5 } : null);
    for (const o of vis) if (T[o.t].cat !== 'solid') R.drawObj(ctx, o, colors, t, beat, o.nc ? { alpha: 0.5 } : null);
    R.visible(P, 'front', x0, x1, vis);
    for (const o of vis) R.drawObj(ctx, o, colors, t, beat);
    // triggers + start positions
    ctx.save();
    for (const o of lvl.objs) {
      const c = T[o.t].cat;
      if ((c !== 'trigger' && c !== 'start') || o.x < x0 || o.x > x1) continue;
      ctx.setLineDash([0.2, 0.2]);
      ctx.strokeStyle = R.rgba(c === 'start' ? '#39ff88' : R.TRIG_COL[o.t], 0.45);
      ctx.lineWidth = 0.05;
      ctx.beginPath(); ctx.moveTo(o.x, -(S.camY)); ctx.lineTo(o.x, -(S.camY + VH)); ctx.stroke();
      ctx.setLineDash([]);
      R.drawObj(ctx, o, colors, t, beat);
    }
    ctx.restore();
    // corridor preview for selected bounded portals
    for (const o of sel) {
      const p = T[o.t].ptl;
      const m = p ? p.mode : o.t === 'startpos' ? o.mode : null;
      if (!m || !VP.BOUNDED[m]) continue;
      const bb = VP.portalBounds(o, m);
      ctx.save();
      ctx.fillStyle = 'rgba(34,211,238,0.07)';
      ctx.fillRect(o.x, -bb[1], 40, bb[1] - bb[0]);
      ctx.setLineDash([0.3, 0.2]);
      ctx.strokeStyle = 'rgba(34,211,238,0.8)';
      ctx.lineWidth = 0.06;
      ctx.beginPath(); ctx.moveTo(o.x, -bb[0]); ctx.lineTo(o.x + 40, -bb[0]); ctx.moveTo(o.x, -bb[1]); ctx.lineTo(o.x + 40, -bb[1]); ctx.stroke();
      ctx.restore();
    }
    // start & end markers
    ctx.save();
    ctx.font = '800 0.5px sans-serif';
    ctx.fillStyle = 'rgba(57,255,136,0.9)';
    ctx.fillRect(-0.05, -6, 0.1, 6);
    ctx.fillText('START', 0.2, -5.6);
    ctx.fillStyle = 'rgba(255,61,110,0.9)';
    ctx.fillRect(endX - 0.05, -8, 0.1, 8);
    ctx.fillText('END', endX + 0.2, -7.6);
    ctx.restore();
    // selection highlight
    ctx.save();
    ctx.strokeStyle = '#39ff88';
    ctx.lineWidth = 2.2 / b;
    for (const o of sel) {
      const [hw, hh] = bounds(o);
      ctx.strokeRect(o.x - hw - 0.04, -o.y - hh - 0.04, hw * 2 + 0.08, hh * 2 + 0.08);
    }
    ctx.restore();
    // ghost
    if (S.tool === 'build' && mouse.in && !drag && finePointer) {
      const w = toWorld(mouse.x, mouse.y);
      const d = T[S.type];
      const gameplay = d.cat !== 'deco' && d.cat !== 'trigger' && d.cat !== 'start';
      const r = gameplay ? VP.norm90(S.rot) : S.rot;
      const p = cellPos(w.x, w.y, S.type, r);
      const g = Object.assign({ t: S.type, x: p.x, y: p.y, _e: 15 }, defaults(S.type));
      if (r) g.r = r;
      R.drawObj(ctx, g, colors, t, beat, { alpha: 0.45 });
      if (S.snap) {
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1.5 / b;
        ctx.strokeRect(Math.floor(w.x), -Math.floor(w.y) - 1, 1, 1);
      }
    }
    // box select
    if (drag && drag.kind === 'box') {
      ctx.fillStyle = 'rgba(57,255,136,0.12)';
      ctx.strokeStyle = 'rgba(57,255,136,0.8)';
      ctx.lineWidth = 1.5 / b;
      const x = Math.min(drag.w0.x, drag.w1.x), y = Math.max(drag.w0.y, drag.w1.y);
      const w = Math.abs(drag.w1.x - drag.w0.x), h = Math.abs(drag.w1.y - drag.w0.y);
      ctx.fillRect(x, -y, w, h);
      ctx.strokeRect(x, -y, w, h);
    }
    // status line
    const st = $('ed-status');
    const msg = performance.now() - statusT < 2500 && statusMsg ? statusMsg
      : `${S.tool.toUpperCase()} · ${T[S.type].label || S.type}${S.rot ? ' ' + S.rot + '°' : ''} · x ${Math.round(S.camX + VW / 2)} · ${lvl.objs.length} objects`;
    if (st.textContent !== msg) st.textContent = msg;
  }
  E.toWorld = toWorld;
})(typeof window !== 'undefined' ? window : globalThis);
