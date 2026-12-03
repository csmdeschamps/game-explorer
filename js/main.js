'use strict';
// ============================================================
// Main: boot, player controller, HUD, discoveries, frame loop.
// ============================================================
(() => {
  const $ = id => document.getElementById(id);
  const WORDS = ['amber', 'willow', 'ember', 'moss', 'silver', 'hollow', 'lumen', 'tide', 'fern', 'aurora', 'harp', 'mist', 'glade', 'rune', 'dawn', 'vesper', 'cinder', 'brook', 'thistle', 'opal'];
  const randSeed = () => { const r = Math.random; return WORDS[r() * 20 | 0] + '-' + WORDS[r() * 20 | 0] + '-' + (r() * 900 + 100 | 0); };
  let seed = decodeURIComponent((location.hash.match(/seed=([^&]+)/) || [])[1] || '') || randSeed();
  $('seed').value = seed;

  const go = s => { location.hash = 'seed=' + encodeURIComponent(s.trim() || randSeed()); location.reload(); };
  $('newWorld').onclick = () => go(randSeed());
  $('seedGo').onclick = () => go($('seed').value);
  $('seed').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') go($('seed').value); };

  // ---------- boot ----------
  let ready = false;
  setTimeout(() => {
    try {
      const t0 = performance.now();
      W.world = W.genWorld(seed);
      W.initGL($('c'));
      for (const s of W.systems) s.init && s.init();
      W.particles.build();
      W.post.init();
      const sp = W.world.spawn, P = W.player;
      P.pos = [sp.x, W.world.H(sp.x, sp.z) + 1.7, sp.z]; P.yaw = sp.yaw; P.pitch = -0.04;
      load();
      console.log(`World "${seed}" built in ${(performance.now() - t0) | 0} ms, ${W.particles.count} particles`);
      ready = true; $('loading').textContent = 'Click to begin'; $('start').classList.add('ready');
      requestAnimationFrame(frame);
    } catch (e) { $('loading').textContent = 'Could not start: ' + e.message; console.error(e); }
  }, 30);

  // ---------- input ----------
  const keys = {}, P = W.player;
  let locked = false, hud = true, started = false;
  const canvas = $('c');
  const lock = () => { try { const p = canvas.requestPointerLock(); p && p.catch && p.catch(() => { }); } catch (e) { } };
  const begin = () => {
    if (!ready) return;
    started = true; $('start').classList.add('hide'); $('menu').classList.add('hide');
    W.audio && W.audio.start && W.audio.start();
    if (!touch) lock();
  };
  $('start').onclick = begin; $('resume').onclick = begin;
  canvas.onclick = () => { if (started && !locked && !touch) lock(); };
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    if (!locked && started && !touch) $('menu').classList.remove('hide');
  });
  document.addEventListener('mousemove', e => {
    if (!locked) return;
    P.yaw += e.movementX * 0.0022; P.pitch = W.clamp(P.pitch - e.movementY * 0.0022, -1.45, 1.45);
  });
  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'KeyF') { P.fly = !P.fly; toast(P.fly ? 'Spirit flight' : 'On foot'); }
    if (e.code === 'KeyH') { hud = !hud; document.body.classList.toggle('nohud', !hud); }
    if (e.code === 'KeyM' && W.audio && W.audio.toggleMute) { W.audio.toggleMute(); toast(W.audio.muted ? 'Sound off' : 'Sound on'); }
    if (e.code === 'KeyP') shot = true;
    if (e.code === 'Space') e.preventDefault();
  });
  addEventListener('keyup', e => { keys[e.code] = false; });

  // touch: left half moves, right half looks
  const touch = matchMedia('(pointer: coarse)').matches;
  const tmove = { id: null, x: 0, y: 0, dx: 0, dy: 0 }, tlook = { id: null, x: 0, y: 0 };
  canvas.addEventListener('touchstart', e => {
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth / 2 && tmove.id === null) Object.assign(tmove, { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 });
      else if (tlook.id === null) Object.assign(tlook, { id: t.identifier, x: t.clientX, y: t.clientY });
    }
  }, { passive: true });
  canvas.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === tmove.id) { tmove.dx = W.clamp((t.clientX - tmove.x) / 60, -1, 1); tmove.dy = W.clamp((t.clientY - tmove.y) / 60, -1, 1); }
      if (t.identifier === tlook.id) { P.yaw += (t.clientX - tlook.x) * 0.005; P.pitch = W.clamp(P.pitch - (t.clientY - tlook.y) * 0.005, -1.45, 1.45); tlook.x = t.clientX; tlook.y = t.clientY; }
    }
  }, { passive: true });
  canvas.addEventListener('touchend', e => {
    for (const t of e.changedTouches) { if (t.identifier === tmove.id) { tmove.id = null; tmove.dx = tmove.dy = 0; } if (t.identifier === tlook.id) tlook.id = null; }
  }, { passive: true });

  // ---------- player ----------
  let vy = 0, grounded = true, bob = 0, feet = 0;
  const updatePlayer = dt => {
    const w = W.world, k = c => keys[c] ? 1 : 0;
    let f = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') - tmove.dy;
    let s = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft') + tmove.dx;
    const len = Math.hypot(f, s); if (len > 1) { f /= len; s /= len; }
    const run = keys.ShiftLeft || keys.ShiftRight;
    const cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
    let [x, y, z] = P.pos;
    if (P.fly) {
      const sp = run ? 120 : 45, cp = Math.cos(P.pitch);
      x += (sy * cp * f + cy * s) * sp * dt; z += (-cy * cp * f + sy * s) * sp * dt; y += Math.sin(P.pitch) * f * sp * dt;
      y += (k('Space') - k('KeyC')) * sp * 0.6 * dt;
      y = W.clamp(y, w.H(x, z) + 2, 700); vy = 0;
    } else {
      const ground = w.H(x, z), swim = ground < -1.2;
      const sp = (swim ? 4 : run ? 13 : 6);
      const nx = x + (sy * f + cy * s) * sp * dt, nz = z + (-cy * f + sy * s) * sp * dt;
      const g2 = w.H(nx, nz), climb = (g2 - ground) / Math.max(Math.hypot(nx - x, nz - z), 1e-3);
      if (climb < 1.6 || g2 < ground) { x = nx; z = nz; }   // too steep to walk up
      const floor = Math.max(w.H(x, z), -1.2);
      if (keys.Space && grounded) { vy = 7.5; grounded = false; }
      vy -= 20 * dt; feet += vy * dt;
      if (feet <= floor) { feet = floor; vy = 0; grounded = true; }
      if (grounded && feet > floor) feet = Math.max(floor, feet - 30 * dt);
      bob += len * dt * (run ? 11 : 7);
      y = feet + 1.7 + Math.sin(bob) * 0.06 * len;
    }
    const L = w.HS - 15; x = W.clamp(x, -L, L); z = W.clamp(z, -L, L);
    if (P.fly) feet = y - 1.7;
    P.pos = [x, y, z];
  };

  // ---------- discoveries ----------
  const found = new Set(), key = () => 'lv-found-' + seed;
  const load = () => { try { for (const n of JSON.parse(localStorage.getItem(key()) || '[]')) found.add(n); } catch (e) { } for (const p of W.world.places) if (p.found) found.add(p.name); updCount(); };
  const updCount = () => { $('count').textContent = `${found.size} / ${W.world.places.length} places discovered`; };
  let cardT = 0;
  const checkDiscover = () => {
    const [x, , z] = P.pos;
    for (const p of W.world.places) {
      if (found.has(p.name) || Math.hypot(x - p.x, z - p.z) > p.r) continue;
      found.add(p.name); localStorage.setItem(key(), JSON.stringify([...found])); updCount();
      $('cardKind').textContent = { castle: 'The Festival City', library: 'Elven Library', music: 'Hall of Music', shrine: 'Shrine of Old Power', lake: 'Still Waters', river: 'Living Waters', camp: 'Home' }[p.kind] || '';
      $('cardName').textContent = p.name; $('card').classList.add('show'); cardT = 5;
      W.audio && W.audio.discover && W.audio.discover(p);
    }
  };
  let toastT = 0; const toast = m => { $('toast').textContent = m; $('toast').classList.add('show'); toastT = 1.6; };

  // compass
  const compass = () => {
    const el = $('compass'), w = W.world; let h = '';
    const mark = (ang, label, cls) => {
      let d = ((ang - P.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      if (Math.abs(d) < 1.1) h += `<span class="${cls}" style="left:${50 + d / 1.1 * 50}%">${label}</span>`;
    };
    [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', -Math.PI / 2]].forEach(([l, a]) => mark(a, l, 'cd'));
    const at = (o, l) => mark(Math.atan2(o.x - P.pos[0], -(o.z - P.pos[2])), l, 'cm');
    at(w.castle, '♜'); at(w.camp, '▲');
    el.innerHTML = h;
  };

  // ---------- frame ----------
  let last = performance.now(), scale = 1, acc = 0, frames = 0, shot = false;
  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 1.5) * scale, w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  };
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    W.dt = dt; W.t += dt;
    // adaptive resolution
    acc += dt; frames++;
    if (acc > 2) { const fps = frames / acc; if (fps < 45 && fps > 15 && scale > 0.55) scale -= 0.1; else if (fps > 58 && scale < 1) scale += 0.05; acc = 0; frames = 0; }
    resize();

    // time of day: lingers around sunrise/sunset; hold T to hasten
    const el = W.env.elev || 0;
    W.tod = (W.tod + dt / 600 * (0.3 + 0.7 * Math.min(Math.abs(el) * 2, 1)) * (keys.KeyT ? 40 : 1)) % 1;

    if (started) updatePlayer(dt);
    const gl = W.gl, e = W.env;
    W.updateEnv();
    const cp = Math.cos(P.pitch), fwd = [Math.sin(P.yaw) * cp, Math.sin(P.pitch), -Math.cos(P.yaw) * cp];
    const eye = P.pos, right = W.norm([Math.cos(P.yaw), 0, Math.sin(P.yaw)]);
    const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
    e.aspect = canvas.width / canvas.height; e.tanY = Math.tan(0.62);
    const proj = W.m4.persp(1.24, e.aspect, 0.4, 7000), view = W.m4.lookAt(eye, [eye[0] + fwd[0], eye[1] + fwd[1], eye[2] + fwd[2]], [0, 1, 0]);
    e.vp = W.m4.mul(proj, view); e.cam = eye; e.fwd = fwd; e.right = right; e.up = up;

    for (const s of W.systems) s.update && s.update(dt);
    W.audio && W.audio.update && started && W.audio.update(dt);

    if (W.post.on) W.post.begin(); else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); }
    gl.clearColor(e.skyHor[0], e.skyHor[1], e.skyHor[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    for (const s of W.systems) s.opaque && s.opaque();
    W.systems.find(s => s.name === 'sky').draw();
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    W.systems.find(s => s.name === 'terrain').water();
    for (const s of W.systems) s.transparent && s.transparent();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); W.particles.draw();
    gl.depthMask(true); gl.disable(gl.BLEND);
    if (W.post.on) W.post.end();

    if (shot) { shot = false; canvas.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `lanternvale-${seed}.png`; a.click(); }); toast('Picture saved'); }

    if (started) {
      checkDiscover(); compass();
      if (cardT > 0 && (cardT -= dt) <= 0) $('card').classList.remove('show');
      if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('show');
    }
  }
})();
