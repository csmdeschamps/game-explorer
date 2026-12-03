'use strict';
// ============================================================
// Landmarks: the castle-town + festival of lights, elven library
// and music ruins, creature shrines, and the camp. All static
// geometry is merged into ONE world-space mesh (1 draw call);
// the campfire flames are a tiny animated instanced mesh.
// ============================================================
W.systems.push((() => {
  let mesh, flame, flameBase = [];
  const L = W.landmarks = {};
  return {
    name: 'landmarks',
    init() {
      const w = W.world, H = w.H, R = W.rng(W.hash(w.seed + 'landmarks')), P = W.particles, g = W.geo(), PI = Math.PI;
      const rr = (a, b) => a + R() * (b - a), pick = a => a[R() * a.length | 0];
      const tint = (c, v = .08) => c.map(x => x * (1 + (R() - .5) * 2 * v));
      const STONE = [.8, .78, .72], MOSS = [.48, .6, .42], WOOD = [.4, .27, .18], WARM = [1, .72, .38];
      const stone = () => W.mix3(tint(STONE), MOSS, R() * .45);
      const SLATE = [[.24, .34, .48], [.28, .42, .44], [.58, .29, .22], [.36, .3, .52]];
      const LC = [[1, .62, .28], [1, .62, .28], [1, .52, .24], [1, .8, .42], [1, .45, .55], [.6, .8, 1]];
      // site-local (lx,lz) -> world [x, ground, z]
      const at = (s, lx, lz) => { const c = Math.cos(s.rot), n = Math.sin(s.rot), x = s.x + lx * c + lz * n, z = s.z - lx * n + lz * c; return [x, H(x, z), z]; };
      const motes = (s, n, cols, rad, type = 6) => { for (let i = 0; i < n; i++) { const c = pick(cols), [x, y, z] = at(s, rr(-rad, rad), rr(-rad, rad)); P.add(x, y + rr(1, 5), z, rr(.3, .6), c[0], c[1], c[2], type, R() * 99); } };

      // ---------------- castle-town ----------------
      const C = w.castle, cy = H(C.x, C.z), RING = C.r * .62, homes = [];
      const free = (x, z, d) => homes.every(h => Math.hypot(h[0] - x, h[1] - z) > d);
      const house = (x, z, s) => {
        const y = H(x, z) - .6, wd = rr(4, 7) * s, d = rr(4, 7) * s, h = rr(4, 8.5) * s, yr = Math.atan2(x - C.x, z - C.z) + rr(-.3, .3);
        homes.push([x, z]);
        g.box(wd, h, d, tint([.88, .8, .66], .1), { x, y, z, ry: yr });
        g.cyl(Math.max(wd, d) * .78, 0, h * .5 + 1.5, 4, pick(SLATE), { x, y: y + h, z, ry: yr + PI / 4, caps: false });
        const c = Math.cos(yr), n = Math.sin(yr);
        for (let k = 0; k < 2; k++) {
          const lx = (k - .5) * wd * .5, lz = d / 2 + .05, ly = h * rr(.3, .6), wx = x + lx * c + lz * n, wz = z - lx * n + lz * c;
          g.box(1, 1.3, .3, WARM, { x: wx, y: y + ly, z: wz, ry: yr, glow: 1.4 });
          if (R() < .45) P.add(wx, y + ly + .6, wz, .9, 1, .7, .35, 5, R() * 9);
        }
      };
      for (let i = 0, n = 0; i < 900 && n < 110; i++) { const a = R() * PI * 2, d = rr(16, RING - 6), x = C.x + Math.cos(a) * d, z = C.z + Math.sin(a) * d; if (free(x, z, 7.5)) { house(x, z, 1); n++; } }
      for (let i = 0, n = 0; i < 1500 && n < 70; i++) { // the town spills down the landward slopes
        const a = R() * PI * 2, d = rr(RING + 8, C.r * 1.45), x = C.x + Math.cos(a) * d, z = C.z + Math.sin(a) * d;
        if (H(x, z) > 4 && w.normal(x, z)[1] > .82 && free(x, z, 8)) { house(x, z, .9); n++; }
      }
      // curtain wall + towers (gate faces east, inland)
      const NT = 10, tw = [];
      for (let i = 0; i < NT; i++) { const a = i / NT * PI * 2 + .3, x = C.x + Math.cos(a) * RING, z = C.z + Math.sin(a) * RING; tw.push([x, z, a]); }
      tw.forEach(([x, z], i) => {
        const b = H(x, z) - 3;
        g.cyl(3.6, 3.2, 21, 8, stone(), { x, y: b, z }).cyl(4.3, 4.3, 1.6, 8, stone(), { x, y: b + 21, z }).cyl(4.6, 0, 9, 8, SLATE[0], { x, y: b + 22.6, z, caps: false });
        g.box(.8, 1.2, .3, WARM, { x: x + 3.3 * Math.cos(tw[i][2]), y: b + 15, z: z + 3.3 * Math.sin(tw[i][2]), ry: PI / 2 - tw[i][2], glow: 1.5 });
        const [x1, z1, a1] = tw[(i + 1) % NT], mx = (x + x1) / 2, mz = (z + z1) / 2, dx = x1 - x, dz = z1 - z;
        if (Math.abs(Math.atan2(Math.sin(a1 - .3), Math.cos(a1 - .3))) < .4) { P.add(mx, H(mx, mz) + 4, mz, 2.5, 1, .65, .3, 5, 1); return; } // gate gap
        const base = Math.min(H(x, z), H(x1, z1), H(mx, mz)) - 4, top = Math.max(H(mx, mz), (H(x, z) + H(x1, z1)) / 2) + 9;
        g.box(Math.hypot(dx, dz), top - base, 2.4, stone(), { x: mx, y: base, z: mz, ry: Math.atan2(-dz, dx) });
      });
      // the keep and its great spire
      const ky = cy - 2;
      g.box(20, 28, 20, stone(), { x: C.x, y: ky, z: C.z });
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = C.x + sx * 10, z = C.z + sz * 10;
        g.cyl(2.8, 2.5, 40, 8, stone(), { x, y: ky, z }).cyl(3.4, 0, 13, 8, SLATE[1], { x, y: ky + 40, z, caps: false });
      }
      g.cyl(6, 5, 52, 8, stone(), { x: C.x, y: ky + 26, z: C.z }).cyl(7, 7, 2, 8, stone(), { x: C.x, y: ky + 78, z: C.z }).cyl(7.5, 0, 30, 8, SLATE[3], { x: C.x, y: ky + 80, z: C.z, caps: false });
      g.blob(1.2, 1.2, 1.2, [1, .85, .5], { x: C.x, y: ky + 111, z: C.z, glow: 3 });
      P.add(C.x, ky + 111, C.z, 7, 1, .8, .45, 5, 0);
      for (let f = 0; f < 4; f++) for (let k = 0; k < 6; k++) { // keep + spire windows
        const a = f * PI / 2, r = k < 3 ? 10.1 : 5.4, y = k < 3 ? ky + 8 + k * 7 : ky + 36 + (k - 3) * 12;
        g.box(1, 2, .3, WARM, { x: C.x + Math.sin(a) * r, y, z: C.z + Math.cos(a) * r, ry: a, glow: 1.6 });
      }
      L.castle = [C.x, cy, C.z]; L.keepTop = [C.x, ky + 111, C.z];
      // festival: lanterns rise from the town and the shore; strings of lamps
      for (let i = 0; i < 320; i++) { const a = R() * PI * 2, d = R() * RING, x = C.x + Math.cos(a) * d, z = C.z + Math.sin(a) * d, c = pick(LC); P.add(x, H(x, z) + 2, z, 1.3, c[0], c[1], c[2], 2, R() * 999); }
      for (let i = 0, n = 0; i < 3000 && n < 180; i++) {
        const a = R() * PI * 2, d = rr(C.r * .9, C.r * 2), x = C.x + Math.cos(a) * d, z = C.z + Math.sin(a) * d, h = H(x, z);
        if (h > -1.5 && h < 1.5) { const c = pick(LC); P.add(x, Math.max(h, 0) + .4, z, 1.2, c[0], c[1], c[2], 2, R() * 999); n++; }
      }
      for (let s = 0; s < 26; s++) {
        const A = pick(homes), B = R() < .3 ? [C.x, C.z] : pick(homes); if (!A || !B || Math.hypot(A[0] - B[0], A[1] - B[1]) > 45) continue;
        const ya = H(A[0], A[1]) + 7, yb = H(B[0], B[1]) + (B[0] === C.x ? 20 : 7);
        for (let k = 0; k <= 10; k++) { const t = k / 10, c = LC[k % LC.length]; P.add(W.lerp(A[0], B[0], t), W.lerp(ya, yb, t) - Math.sin(t * PI) * 2.5, W.lerp(A[1], B[1], t), .6, c[0], c[1], c[2], 5, k); }
      }

      // ---------------- elven ruins ----------------
      const arch = (s, ax, Ra, ph, broken) => { // arch spanning the local z axis at local x=ax
        for (const lz of [-Ra, Ra]) { const [x, y, z] = at(s, ax, lz); g.cyl(.9, .8, ph, 6, stone(), { x, y: y - .3, z }); }
        for (let i = 0; i < 7; i++) {
          if (broken && R() < .3) continue;
          const am = (i + .5) / 7 * PI, [x, , z] = at(s, ax, Math.cos(am) * Ra);
          g.box(1.5, 1.1, Ra * PI / 7 * 1.08, stone(), { x, y: s.y + ph + Math.sin(am) * Ra - .5, z, rx: -(am + PI / 2), ry: s.rot });
        }
      };
      const library = s => {
        const r = s.r;
        for (let i = 0; i < 26; i++) { const [x, y, z] = at(s, rr(-r * .7, r * .7), rr(-r * .45, r * .45)); g.box(rr(2, 4), .35, rr(2, 4), stone(), { x, y: y - .15, z, ry: s.rot + rr(-.1, .1) }); }
        for (let lx = -r * .6; lx <= r * .6; lx += 6) for (const lz of [-r * .3, r * .3]) {
          const [x, y, z] = at(s, lx, lz), q = R();
          if (q < .18) { g.cyl(.9, .9, rr(6, 10), 6, stone(), { x, y: y + .9, z, rz: PI / 2, ry: s.rot + rr(-.6, .6) }); continue; }
          const h = q < .5 ? rr(3, 8) : 12;
          g.box(2.4, .8, 2.4, stone(), { x, y, z, ry: s.rot }).cyl(.9, .8, h, 6, stone(), { x, y: y + .8, z });
          if (h === 12) g.box(2.6, 1, 2.6, stone(), { x, y: y + 12.8, z, ry: s.rot });
        }
        arch(s, -r * .75, 6, 8, false); arch(s, r * .75, 5, 7, true);
        for (let k = 0; k < 4; k++) { // shelf walls with books (a few still glow with old script)
          const side = k % 2 ? 1 : -1, lx = -r * .45 + k * r * .3, lz = side * r * .55, [x, y, z] = at(s, lx, lz), h = rr(4, 7);
          g.box(7, h, 1, stone(), { x, y: y - .3, z, ry: s.rot }).box(rr(2, 4), rr(1, 2.5), 1, stone(), { ...(([x2, , z2]) => ({ x: x2, z: z2 }))(at(s, lx - 2, lz)), y: y + h - .3, ry: s.rot });
          for (let b = 0; b < 3; b++) {
            const [bx, , bz] = at(s, lx, lz - side * .8), by = y + 1 + b * 1.3;
            g.box(6.4, .15, .8, WOOD, { x: bx, y: by, z: bz, ry: s.rot });
            for (let j = 0; j < 9; j++) {
              if (R() < .3) continue;
              const glow = R() < .12, [jx, , jz] = at(s, lx - 2.9 + j * .7, lz - side * .8);
              g.box(.45, rr(.6, .95), .55, glow ? [.5, .9, 1] : pick([[.5, .2, .2], [.2, .3, .5], [.3, .4, .2], [.6, .5, .3]]), { x: jx, y: by + .15, z: jz, ry: s.rot + rr(-.15, .15), glow: glow ? 1.6 : 0 });
            }
          }
        }
        for (let i = 0; i < 3; i++) { const [x, y, z] = at(s, rr(-r * .5, r * .5), rr(-r * .2, r * .2)); g.box(1.2, 2.6, .5, [.6, .65, .72], { x, y: y - .2, z, ry: R() * 6 }).box(.3, 1.8, .56, [.45, .9, 1], { x, y: y + .2, z, ry: R() * 6, glow: 2 }); P.add(x, y + 1.4, z, .9, .45, .9, 1, 0, i); }
        for (let i = 0; i < 16; i++) { const [x, y, z] = at(s, rr(-r * .8, r * .8), rr(-r * .6, r * .6)); g.blob(rr(.4, 1.4), rr(.3, .9), rr(.4, 1.3), stone(), { x, y, z, jitter: .3, rnd: R }); }
        motes(s, 14, [[.5, .9, 1], [.7, .8, 1]], r * .6);
      };
      const music = s => {
        g.cyl(7, 7.5, .6, 12, stone(), { x: s.x, y: s.y - .2, z: s.z });
        for (let k = 0; k < 4; k++) { const rad = 10 + k * 3.2, n = 10 + k * 2; for (let i = 0; i < n; i++) { // amphitheatre tiers
          if (R() < .12) continue;
          const a = -1.2 + (i + .5) / n * 2.4, [x, , z] = at(s, Math.cos(a) * rad, Math.sin(a) * rad);
          g.box(3.1, .8 * (k + 1), rad * 2.4 / n * 1.04, stone(), { x, y: s.y - .3, z, ry: s.rot - a });
        } }
        const CRY = [[.6, .8, 1], [.85, .6, 1], [.5, 1, .9]];
        for (let i = 0; i < 7; i++) { // resonance pillars, like organ pipes, crowned with crystals
          const a = PI - 1.2 + i / 6 * 2.4, [x, y, z] = at(s, Math.cos(a) * 15, Math.sin(a) * 15), h = 5 + Math.sin(i / 6 * PI) * 8, c = CRY[i % 3];
          g.cyl(1, .85, h, 6, stone(), { x, y: y - .3, z }).blob(.7, 1.6, .7, c, { x, y: y + h + 1.2, z, glow: 1.6 });
          P.add(x, y + h + 1.3, z, 1.4, c[0], c[1], c[2], 0, i);
        }
        // giant stone harp on the stage
        const hp = (lz, yy) => { const [x, , z] = at(s, -2.5, lz); return { x, y: s.y + .4 + yy, z }; };
        g.cyl(.5, .4, 10, 6, stone(), hp(-3, 0)).box(.7, .7, 6.2, stone(), { ...hp(0, 9.4), ry: s.rot });
        g.box(.9, .9, Math.hypot(6, 9), stone(), { ...hp(0, 5), rx: -Math.atan2(9, 6), ry: s.rot });
        for (let lz = -2.4; lz <= 2.41; lz += .6) { const yb = .5 + (lz + 3) / 6 * 9; g.box(.08, 9.4 - yb, .08, [1, .85, .5], { ...hp(lz, yb), ry: s.rot, glow: .9 }); }
        // bell frame
        const bf = (lz, yy) => { const [x, , z] = at(s, 2, -18 + lz); return { x, y: s.y + yy, z }; };
        g.cyl(.5, .45, 9, 6, stone(), bf(-3, 0)).cyl(.5, .45, 9, 6, stone(), bf(3, 0)).box(1, .9, 7.6, stone(), { ...bf(0, 8.6), ry: s.rot });
        g.cyl(1.7, .7, 2.6, 8, [.72, .52, .26], bf(0, 5.6)).cyl(.15, .15, .9, 4, [.72, .52, .26], bf(0, 4.9));
        motes(s, 12, CRY, s.r * .7);
      };
      const shrine = s => {
        for (let i = 0; i < 9; i++) {
          const a = i / 9 * PI * 2 + s.rot, x = s.x + Math.cos(a) * 12, z = s.z + Math.sin(a) * 12, y = H(x, z), h = rr(4, 7);
          g.box(1.8, h, 1.1, stone(), { x, y: y - .5, z, ry: PI / 2 - a, rx: rr(-.08, .08), rz: rr(-.08, .08) });
          if (i % 3 === 0) g.box(.3, h * .5, 1.15, [.6, 1, .8], { x, y: y + h * .25, z, ry: PI / 2 - a, glow: 1.5 });
        }
        const ay = s.y;
        g.box(3.2, 1.1, 2.2, stone(), { x: s.x, y: ay - .1, z: s.z, ry: s.rot }).box(3.7, .3, 2.6, stone(), { x: s.x, y: ay + 1, z: s.z, ry: s.rot });
        for (let i = 0; i < 5; i++) { const [x, , z] = at(s, rr(-1.2, 1.2), rr(-.7, .7)); g.blob(.28, .25, .28, pick([[.8, .25, .3], [.9, .7, .2], [.5, .7, .3]]), { x, y: ay + 1.5, z }); }
        for (let i = 0; i < 7; i++) {
          const a = i / 7 * PI * 2, x = s.x + Math.cos(a) * 2.6, z = s.z + Math.sin(a) * 2.2, h = rr(.3, .7);
          g.cyl(.1, .1, h, 4, [.95, .9, .8], { x, y: ay, z }).blob(.08, .16, .08, [1, .7, .3], { x, y: ay + h + .1, z, glow: 3 });
          P.add(x, ay + h + .15, z, .5, 1, .65, .3, 5, i);
        }
        // totem carved for the worshipped creature, behind the altar facing it
        const T = (lx, ly, lz) => { const [x, , z] = at(s, lx, -6 + lz); return { x, y: ay + ly, z, ry: s.rot }; };
        g.cyl(1.1, .9, 5, 6, stone(), T(0, -.3, 0));
        for (let k = 1; k < 3; k++) g.cyl(1.15, 1.15, .25, 6, [.6, 1, .8], { ...T(0, k * 1.6, 0), glow: 1.2 });
        const top = 4.7, cr = s.creature, EYE = [1, .85, .4];
        if (cr === 'stag') {
          g.blob(.8, .7, 1.2, stone(), T(0, top + .6, .3));
          for (const sd of [-1, 1]) {
            g.cyl(.13, .06, 2.6, 4, [.88, .84, .74], { ...T(sd * .4, top + 1, 0), rz: -sd * .5, glow: .4 });
            g.cyl(.1, .04, 1.6, 4, [.88, .84, .74], { ...T(sd * 1.1, top + 2.2, 0), rz: -sd * 1, rx: .4, glow: .4 });
            g.cyl(.1, .04, 1.4, 4, [.88, .84, .74], { ...T(sd * .9, top + 2.4, 0), rz: -sd * .2, rx: -.5, glow: .4 });
          }
        } else if (cr === 'owl') {
          g.blob(1, 1.4, 1, stone(), T(0, top + 1.2, 0));
          for (const sd of [-1, 1]) { g.blob(.22, .22, .22, EYE, { ...T(sd * .4, top + 1.8, .85), glow: 3 }); g.cyl(.25, 0, .6, 4, stone(), T(sd * .5, top + 2.4, 0)); }
        } else if (cr === 'tortoise') {
          g.blob(2.2, 1.2, 2.2, [.42, .48, .38], T(0, top + .4, 0)).blob(.55, .5, .6, stone(), T(0, top + .4, 2.2));
          for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; g.blob(.25, .1, .25, [.5, 1, .7], { ...T(Math.cos(a) * 1.3, top + 1.3, Math.sin(a) * 1.3), glow: 2 }); }
        } else if (cr === 'whale') {
          g.blob(1.1, 1, 3.6, [.5, .58, .7], { ...T(0, top + 2.2, 0), rx: .15 }).box(3, .2, 1, [.5, .58, .7], { ...T(0, top + 2.6, -3.6) });
          for (let i = 0; i < 5; i++) g.blob(.16, .16, .16, [.6, .85, 1], { ...T(.95, top + 2.2, -2 + i), glow: 2.5 });
        } else {
          g.blob(.8, .7, .9, [.85, .55, .35], T(0, top + .7, 0));
          for (const sd of [-1, 1]) g.cyl(.3, 0, .9, 4, [.85, .55, .35], T(sd * .45, top + 1.1, 0));
          for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2, o = T(Math.cos(a) * 2, top + 2.5 + Math.sin(i) * .3, Math.sin(a) * 2); g.blob(.2, .2, .2, [.6, .9, 1], { ...o, glow: 3 }); P.add(o.x, o.y, o.z, .9, .6, .9, 1, 0, i); }
        }
        motes(s, 8, [[.6, 1, .8], [1, .8, .5]], 10);
      };
      for (const s of w.sites) (s.kind === 'library' ? library : s.kind === 'music' ? music : shrine)(s);

      // ---------------- camp ----------------
      const cp = w.camp, fx = cp.x, fz = cp.z, fy = H(fx, fz);
      L.campfire = [fx, fy, fz];
      for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; g.blob(.35, .25, .35, [.45, .43, .42], { x: fx + Math.cos(a) * 1.15, y: fy, z: fz + Math.sin(a) * 1.15, jitter: .2, rnd: R }); }
      for (let k = 0; k < 4; k++) g.cyl(.14, .1, 1.7, 5, [.22, .15, .1], { x: fx, y: fy + .1, z: fz, rz: 1.1, ry: k * 1.57, glow: .3 });
      for (let k = 0; k < 3; k++) { // log seats around the fire
        const a = k * 2.1 + .6, phi = PI / 2 - a, dx = -Math.cos(phi), dz = Math.sin(phi), px = fx + Math.cos(a) * 3.3 - dx * 1.6, pz = fz + Math.sin(a) * 3.3 - dz * 1.6;
        g.cyl(.36, .36, 3.2, 6, tint(WOOD), { x: px, y: H(px, pz) + .3, z: pz, rz: PI / 2, ry: phi });
      }
      { // tent: an A-frame facing the fire
        const ta = R() * PI * 2, tx = fx + Math.cos(ta) * 6.5, tz = fz + Math.sin(ta) * 6.5, ty = H(tx, tz) - .1;
        const u = [-Math.cos(ta), -Math.sin(ta)], v = [-u[1], u[0]], Lh = 2.2, Wh = 1.7, h = 2.6, CAN = [.82, .7, .52];
        const p = (a, b, y) => [tx + u[0] * a + v[0] * b, ty + y, tz + u[1] * a + v[1] * b];
        const F = p(Lh, 0, h), B = p(-Lh, 0, h), FL = p(Lh, Wh, 0), FR = p(Lh, -Wh, 0), BL = p(-Lh, Wh, 0), BR = p(-Lh, -Wh, 0);
        g.quad(FL, F, B, BL, CAN).quad(FR, BR, B, F, W.mix3(CAN, [.6, .5, .4], .3)).tri(BL, B, BR, CAN);
        g.cyl(.06, .06, h + .4, 4, WOOD, { x: F[0], y: ty, z: F[2] });
        P.add(tx, ty + 1, tz, 1.2, 1, .7, .4, 5, 3);
        g.cyl(.3, .3, 1.6, 6, [.5, .3, .26], { ...((q) => ({ x: q[0], y: q[1] + .3, z: q[2] }))(p(.4, 2.6, 0)), rz: PI / 2, ry: ta });
      }
      { // lantern on a pole
        const lx = fx + 2.6, lz = fz - 2.2, ly = H(lx, lz);
        g.cyl(.07, .06, 2.9, 4, WOOD, { x: lx, y: ly, z: lz }).box(.9, .08, .08, WOOD, { x: lx + .4, y: ly + 2.8, z: lz });
        g.box(.4, .5, .4, [1, .76, .42], { x: lx + .75, y: ly + 2.2, z: lz, glow: 2.5 });
        P.add(lx + .75, ly + 2.45, lz, 1.8, 1, .72, .38, 5, 2);
      }
      P.add(fx, fy + 1, fz, 4.5, 1, .5, .18, 5, 0);
      for (let i = 0; i < 40; i++) P.add(fx + rr(-.5, .5), fy + .4, fz + rr(-.5, .5), .18, 1, .5, .15, 3, R() * 99);

      const fg = W.geo().cyl(.55, 0, 1.6, 5, [1, .5, .14], { glow: 3 }).cyl(.35, 0, 2.2, 4, [1, .82, .38], { ry: .5, glow: 3 });
      flame = W.instanced(fg.build(), 3);
      for (let i = 0; i < 3; i++) { const s = [1, .75, .6][i]; flameBase.push(s); flame.add({ x: fx + (i - 1) * .25, y: fy + .1, z: fz + (i % 2) * .2, yaw: i * 2, scale: s, phase: i * 2, sway: .05, glow: 1 }); }
      flame.upload();

      mesh = W.instanced(g.build(), 1); mesh.add({ x: 0, y: 0, z: 0, glow: 1 }); mesh.upload();
    },
    update() {
      const t = W.t;
      for (let i = 0; i < 3; i++) flame.data[i * W.INST + 4] = flameBase[i] * (.82 + .2 * Math.sin(t * 13 + i * 2.1) + .12 * Math.sin(t * 23.7 + i));
      flame.upload();
    },
    opaque() { mesh.draw(); flame.draw(); },
  };
})());
