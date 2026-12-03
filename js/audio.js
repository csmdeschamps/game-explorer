'use strict';
// ============================================================
// Audio: generative elven score + spatial ambience, all synthesized.
// W.audio.start() on first gesture; update(dt) per frame.
// ============================================================
W.audio = (() => {
  let ctx, out, rev, noise, started = false, next = 0, chordT = 0, chord = 0, ambT = 0;
  const L = {}, ks = {}, A = { muted: false };
  const sm = (a, b, v) => W.smooth(a, b, v);
  const now = () => ctx.currentTime;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const DOR = [0, 2, 3, 5, 7, 9, 10], LYD = [0, 2, 4, 6, 7, 9, 11];
  const PROG = [0, 5, 3, 4, 0, 2, 5, 4];
  const rnd = Math.random, pick = a => a[rnd() * a.length | 0];

  const gain = (v, dst) => { const g = ctx.createGain(); g.gain.value = v; if (dst) g.connect(dst); return g; };
  const filt = (type, f, q, dst) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q || 0.7; if (dst) b.connect(dst); return b; };
  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  const set = (p, v, tc = 0.4) => p.setTargetAtTime(v, now(), tc);

  // Tone: osc through an envelope to dry + reverb send
  const tone = (f, t, { type = 'sine', a = 0.01, d = 1, v = 0.2, wet = 0.4, to, glide = 0, lp, dst } = {}) => {
    const o = ctx.createOscillator(), g = gain(0); o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + (glide || a + d));
    let n = o; if (lp) { n = filt('lowpass', lp, 1); o.connect(n); } n.connect(g);
    g.connect(dst || out); if (wet) g.connect(sendTo(Math.round(wet * 10) / 10));
    env(g, t, a, v, d); o.start(t); o.stop(t + a + d + 0.05);
  };
  const sends = {};
  const sendTo = w => sends[w] || (sends[w] = gain(w, rev));

  // Karplus-Strong pluck, precomputed and cached per pitch
  const pluck = (m, t, v = 0.25, dst) => {
    let b = ks[m];
    if (!b) {
      const sr = ctx.sampleRate, f = mtof(m), n = Math.round(sr / f), len = sr * 2.2 | 0, d = new Float32Array(len);
      for (let i = 0; i < n; i++) d[i] = rnd() * 2 - 1;
      for (let i = n; i < len; i++) d[i] = (d[i - n] + d[i - n + 1]) * 0.4985;
      b = ks[m] = ctx.createBuffer(1, len, sr); b.copyToChannel(d, 0);
    }
    const s = ctx.createBufferSource(), g = gain(v); s.buffer = b; s.connect(g); g.connect(dst || out); g.connect(sendTo(0.5)); s.start(t);
  };

  const loopNoise = (type, f, q, v) => {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    const fl = filt(type, f, q), g = gain(v); s.connect(fl); fl.connect(g); g.connect(out); s.start();
    return { f: fl, g };
  };

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.connect(ctx.destination);
    A.master = gain(A.muted ? 0 : 0.55, comp); out = gain(1, A.master);
    // Feedback delay network reverb (4 lines, cross-coupled, damped)
    rev = gain(1); const rOut = gain(0.6, A.master), times = [0.0297, 0.0371, 0.0411, 0.0437].map(x => x * 3.1);
    const lines = times.map(dt => { const d = ctx.createDelay(1); d.delayTime.value = dt; const lp = filt('lowpass', 3200, 0.5); const fb = gain(0.36); d.connect(lp); lp.connect(fb); lp.connect(rOut); rev.connect(d); return { d, fb }; });
    lines.forEach((l, i) => { l.fb.connect(lines[(i + 1) % 4].d); l.fb.connect(lines[(i + 2) % 4].d); });
    // noise buffer
    const len = ctx.sampleRate * 2; noise = ctx.createBuffer(1, len, ctx.sampleRate); const nd = noise.getChannelData(0); let p = 0;
    for (let i = 0; i < len; i++) { const w = rnd() * 2 - 1; p = (p + 0.02 * w) / 1.02; nd[i] = w * 0.5 + p * 3; }
    // Ambient beds
    L.wind = loopNoise('bandpass', 500, 0.6, 0);
    L.water = loopNoise('lowpass', 900, 0.5, 0);
    L.sea = loopNoise('lowpass', 500, 0.4, 0);
    L.fire = loopNoise('highpass', 2500, 0.7, 0);
    // Shrine drone
    L.drone = gain(0, out); L.drone.connect(sendTo(0.5));
    [36, 43, 48.07].forEach(m => { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m); o.connect(L.drone); o.start(); });
    // Pads: 3 voices, sawtooth through slow lowpass
    L.padBus = gain(0.0, out); L.padBus.connect(sendTo(0.6)); L.padF = filt('lowpass', 700, 0.3, L.padBus);
    L.pads = [0, 1, 2].map(() => { const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = gain(0.06, L.padF); o.type = o2.type = 'sawtooth'; o2.detune.value = 9; o.connect(g); o2.connect(g); o.start(); o2.start(); return { o, o2 }; });
    // Proximity buses
    L.fest = gain(0, out); L.chime = gain(0, out); L.chime.connect(sendTo(0.8));
  }

  const scale = () => (W.env.night > 0.5 ? LYD : DOR);
  const deg = (d, oct = 0) => { const s = scale(); return 50 + s[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct); };

  function setChord(t) {
    const r = PROG[chord++ % PROG.length];
    [r, r + 2, r + 4].forEach((d, i) => { const f = mtof(deg(d, i === 0 ? -1 : 0)); L.pads[i].o.frequency.setTargetAtTime(f, t, 1.5); L.pads[i].o2.frequency.setTargetAtTime(f, t, 1.5); });
    return r;
  }

  // Scheduler: plucks, celesta, ambience events
  let root = 0;
  function schedule() {
    const t0 = now(), e = W.env;
    while (next < t0 + 0.25) {
      const t = Math.max(next, t0), night = e.night, beat = 0.42 + night * 0.25;
      if (t >= chordT) { root = setChord(t); chordT = t + 8 + rnd() * 4; }
      // harp: arpeggiated motifs, sparser at night
      if (rnd() < 0.55 - night * 0.3) pluck(deg(root + pick([0, 2, 4, 7, 9, 4]), rnd() < 0.3 ? 1 : 0), t, 0.18 + rnd() * 0.1);
      // celesta at night
      if (night > 0.3 && rnd() < 0.18) tone(mtof(deg(root + pick([0, 2, 4, 6]), 2)), t, { a: 0.005, d: 1.6, v: 0.06 * night, wet: 0.8 });
      next = t + beat * (rnd() < 0.25 ? 2 : 1);
    }
  }

  function ambience(p) {
    const e = W.env, day = 1 - e.night, w = W.world;
    // birds by day
    if (day > 0.4 && rnd() < 0.5 * day) { const t = now() + rnd(), f = 2200 + rnd() * 2000; for (let i = 0; i < 2 + rnd() * 4; i++) tone(f * (1 + rnd() * 0.3), t + i * 0.09, { a: 0.005, d: 0.07, v: 0.025, to: f * (0.7 + rnd() * 0.6), wet: 0.3 }); }
    // crickets at dusk/night
    if (e.dusk > 0.4 && rnd() < 0.8) { const t = now() + rnd() * 0.5; for (let i = 0; i < 6; i++) tone(4300 + rnd() * 200, t + i * 0.05, { a: 0.003, d: 0.03, v: 0.012 * e.dusk, wet: 0.1 }); }
    // owl
    if (e.night > 0.5 && rnd() < 0.06) hoot(now() + 0.2, 0.05);
    // creature calls
    const cs = W.life && W.life.creatures;
    if (cs && cs.length && rnd() < 0.15) {
      const c = cs[rnd() * cs.length | 0], d = Math.hypot(c.x - p[0], (c.y || 0) - p[1], c.z - p[2]);
      if (d < 260) call(c.kind, now() + 0.1, Math.min(0.25, 14 / (d + 20)));
    }
    // chimes near music ruins
    if (L.chimeAmt > 0.05) for (let i = 0; i < 2; i++) if (rnd() < 0.7) tone(mtof(deg(root + pick([0, 2, 4, 7]), 2)) * (rnd() < 0.2 ? 2 : 1), now() + rnd() * 1.5, { a: 0.003, d: 2.5, v: 0.08, wet: 0.9, dst: L.chime });
    // festival: pipe phrase + drums
    if (L.festAmt > 0.03) {
      const t = now() + 0.05;
      for (let i = 0; i < 4; i++) { const tt = t + i * 0.5; tone(90, tt, { a: 0.003, d: 0.25, v: 0.25, to: 50, wet: 0.2, dst: L.fest }); }
      let d0 = root; for (let i = 0; i < 6; i++) { d0 += pick([-1, 1, 2, -2, 0]); tone(mtof(deg(d0, 1)), t + i * 0.33, { type: 'triangle', a: 0.04, d: 0.3, v: 0.12, wet: 0.4, dst: L.fest }); }
    }
  }

  const hoot = (t, v) => { tone(390, t, { a: 0.06, d: 0.35, v, to: 360, lp: 900, wet: 0.6 }); tone(380, t + 0.55, { a: 0.06, d: 0.5, v, to: 340, lp: 900, wet: 0.6 }); };
  function call(kind, t, v) {
    if (kind === 'stag') tone(140, t, { type: 'sawtooth', a: 0.3, d: 1.6, v, to: 85, lp: 600, wet: 0.7 });
    else if (kind === 'whale') { tone(220, t, { a: 1.2, d: 3, v, to: 420, wet: 0.9 }); tone(330, t + 2, { a: 1, d: 3, v: v * 0.6, to: 180, wet: 0.9 }); }
    else if (kind === 'owl') hoot(t, v * 0.6);
    else if (kind === 'tortoise') tone(55, t, { type: 'triangle', a: 0.8, d: 2.5, v: v * 1.5, to: 45, wet: 0.6 });
    else if (kind === 'fox') for (let i = 0; i < 3; i++) tone(950, t + i * 0.22, { type: 'triangle', a: 0.01, d: 0.15, v: v * 0.5, to: 620, wet: 0.5 });
  }

  function update(dt) {
    if (!started || ctx.state !== 'running') return;
    schedule();
    const p = W.player.pos, w = W.world, e = W.env, dist = (x, z) => Math.hypot(x - p[0], z - p[2]);
    // wind: altitude + gusts
    const alt = sm(20, 250, p[1]), gust = 0.5 + 0.5 * Math.sin(W.t * 0.13) * Math.sin(W.t * 0.37);
    set(L.wind.g.gain, 0.03 + alt * 0.12 * (0.5 + gust)); set(L.wind.f.frequency, 300 + gust * 500 + alt * 400, 1);
    // water: river + lakes
    let wd = w.riverDist(p[0], p[2])[0]; for (const l of w.lakes) wd = Math.min(wd, Math.max(0, dist(l.x, l.z) - l.r));
    set(L.water.g.gain, 0.12 * sm(140, 5, wd));
    // sea: is there open water to the west?
    let sea = 0; for (let k = 1; k <= 5; k++) if (w.H(p[0] - k * 70, p[2]) < -6) { sea = (6 - k) / 5; break; }
    set(L.sea.g.gain, 0.1 * sea * (0.6 + 0.4 * Math.sin(W.t * 0.5)), 0.6);
    // campfire crackle
    const lc = W.landmarks && W.landmarks.campfire, cf = lc ? (Array.isArray(lc) ? { x: lc[0], z: lc[2] } : lc) : w.camp, fa = sm(45, 3, dist(cf.x, cf.z));
    L.fire.g.gain.setValueAtTime(fa * (rnd() < 0.08 ? 0.12 : 0.02 + rnd() * 0.012), now());
    // shrines / music ruins
    let dr = 0, ch = 0;
    for (const s of w.sites) { const d = dist(s.x, s.z); if (s.kind === 'shrine') dr = Math.max(dr, sm(90, 15, d)); if (s.kind === 'music') ch = Math.max(ch, sm(110, 15, d)); }
    set(L.drone.gain, dr * 0.06, 1); set(L.chime.gain, ch * 0.9, 1); L.chimeAmt = ch;
    // festival near castle-town, louder at night
    const fz = sm(650, 120, dist(w.castle.x, w.castle.z)) * (0.25 + e.dusk * 0.75);
    set(L.fest.gain, fz * 0.5, 1); L.festAmt = fz;
    // pads: mood by time of day; quieter near festival
    set(L.padBus.gain, (0.45 + e.dusk * 0.2) * (1 - fz * 0.5), 2);
    set(L.padF.frequency, 500 + (1 - e.night) * 900 + sm(-0.05, 0.15, e.elev) * sm(0.4, 0.15, e.elev) * 600, 2);
    ambT -= dt; if (ambT <= 0) { ambT = 1 + rnd() * 1.5; ambience(p); }
  }

  A.start = () => {
    if (!ctx) { build(); started = true; next = now() + 0.3; chordT = 0; }
    if (ctx.state === 'suspended') ctx.resume();
  };
  A.update = dt => { try { update(dt); } catch (err) { console.warn(err); started = false; } };
  A.discover = place => {
    if (!ctx) return; const t = now() + 0.05, base = place && place.kind === 'castle' ? 1 : 0;
    [0, 2, 4, 7, 9, 11, 14].forEach((d, i) => tone(mtof(deg(d + base, 1)), t + i * 0.11, { a: 0.004, d: 2.2 - i * 0.15, v: 0.09, wet: 0.9 }));
    tone(mtof(deg(base, -1)), t, { type: 'triangle', a: 0.5, d: 3, v: 0.08, wet: 0.7 });
  };
  A.toggleMute = () => { A.muted = !A.muted; if (A.master) set(A.master.gain, A.muted ? 0 : 0.55, 0.1); return A.muted; };
  return A;
})();
