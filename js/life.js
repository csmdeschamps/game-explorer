'use strict';
// ============================================================
// Life: guardian creatures of old power (one per shrine) and the
// ambient fauna — bird flocks, deer herds, leaping fish, butterflies.
// Skeletal-lite animation in the vertex shader via per-vertex part ids:
//  0 body | 1-4 legs (diagonal gait) | 5 wings/fins | 6 tails | 7 head | 8 undulating body
// Instance (16f): x y z yaw | scale phase gait glow | r g b pitch | headYaw bank flap headPitch
// ============================================================
W.systems.push((() => {
  let prog, tprog, tvao, tbuf, rnd;
  const meshes = [], M = {}, guardians = [], deer = [], birds = [], flocks = [], herds = [], fish = [], flies = [];
  const TP = 420, TD = new Float32Array(TP * 8), TV = new Float32Array(TP * 3), TL = new Float32Array(TP);
  let tHead = 0;
  const SPECGLOW = { stag: 1, fox: 1.2, tortoise: .9, owl: 1, whale: 1 };
  const TC = { stag: [.5, .95, 1], owl: [.75, .85, 1], tortoise: [.5, 1, .75], whale: [.5, .8, 1], fox: [1, .85, .5] };
  const H = (x, z) => W.world.H(x, z);
  const wrap = a => { while (a > Math.PI) a -= 6.2832; while (a < -Math.PI) a += 6.2832; return a; };
  const inside = (x, z) => Math.abs(x) < 770 && Math.abs(z) < 770;
  const mk = (kind, o) => Object.assign({ kind, x: 0, y: 0, z: 0, yaw: 0, scale: 1, ph: 0, gait: 0, glow: 0, tint: [1, 1, 1], pitch: 0, head: 0, bank: 0, flap: 0, hp: 0, v: 0, timer: 0, going: false, seed: rnd() * 100 }, o);

  // ---------- mesh helpers ----------
  const G = () => W.geo();
  const bake = parts => {
    let n = 0; for (const [g] of parts) n += g.length;
    const out = new Float32Array(n * 11); let o = 0;
    for (const [g, id] of parts) { const d = g.build().data; for (let i = 0; i < d.length; i += 10) { out.set(d.subarray(i, i + 10), o); out[o + 10] = id; o += 11; } }
    return { data: out, count: n };
  };
  const mesh = (parts, max, P, Q, R, aura) => {
    const gl = W.gl, geom = bake(parts), vb = W.buffer(geom.data), ib = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, max * 64, gl.DYNAMIC_DRAW);
    const A = (name, buf, size, stride, offset, divisor) => ({ name, buf, size, stride, offset, divisor });
    const vao = W.vao(prog, [A('aPos', vb, 3, 11, 0), A('aNor', vb, 3, 11, 3), A('aCol', vb, 3, 11, 6), A('aGlow', vb, 1, 11, 9), A('aPart', vb, 1, 11, 10),
      A('iA', ib, 4, 16, 0, 1), A('iB', ib, 4, 16, 4, 1), A('iC', ib, 4, 16, 8, 1), A('iD', ib, 4, 16, 12, 1)]);
    const D = new Float32Array(max * 16), uP = new Float32Array(P), uQ = new Float32Array(Q), uR = new Float32Array(R);
    const m = {
      n: 0,
      put(c) {
        if (m.n >= max) return; const i = m.n++ * 16, t = c.tint;
        D[i] = c.x; D[i + 1] = c.y; D[i + 2] = c.z; D[i + 3] = c.yaw; D[i + 4] = c.scale; D[i + 5] = c.ph; D[i + 6] = c.gait; D[i + 7] = c.glow;
        D[i + 8] = t[0]; D[i + 9] = t[1]; D[i + 10] = t[2]; D[i + 11] = c.pitch; D[i + 12] = c.head; D[i + 13] = c.bank; D[i + 14] = c.flap; D[i + 15] = c.hp;
      },
      draw() {
        if (!m.n) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, m.n * 16);
        prog.use(); gl.uniform4fv(prog.u.uP, uP); gl.uniform4fv(prog.u.uQ, uQ); gl.uniform4fv(prog.u.uR, uR); gl.uniform1f(prog.u.uAura, aura);
        gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, geom.count, m.n);
      },
    };
    meshes.push(m); return m;
  };

  // ---------- creature models (all face +z, feet at y=0) ----------
  const buildModels = () => {
    // Spirit stag (also used, tinted and small, for deer)
    const pale = [.86, .88, .94], cyan = [.45, .95, 1], hoof = [.3, .3, .35];
    const sb = G().blob(1.05, 1.1, 2.1, pale, { y: 3.6, jitter: .08, rnd }).blob(.95, 1.15, .95, pale, { y: 3.9, z: 1.3, jitter: .06, rnd }).blob(.25, .35, .2, [1, 1, 1], { y: 4.1, z: -2.1 });
    for (let i = 0; i < 5; i++) sb.blob(.15, .15, .15, cyan, { y: 4.72 - Math.abs(i - 2) * .05, z: -1.3 + i * .62, glow: 2 });
    const sh = G().cyl(.5, .33, 1.7, 5, pale, { y: 4.2, z: 1.6, rx: .75 }).blob(.42, .45, .75, pale, { y: 5.5, z: 2.65, jitter: .05, rnd }).blob(.26, .24, .36, pale, { y: 5.32, z: 3.3 })
      .blob(.08, .08, .08, cyan, { x: .3, y: 5.65, z: 2.95, glow: 3 }).blob(.08, .08, .08, cyan, { x: -.3, y: 5.65, z: 2.95, glow: 3 });
    for (const s of [1, -1]) {
      sh.cyl(.13, 0, .6, 3, pale, { x: s * .42, y: 5.75, z: 2.4, rz: -s * 1.1 });
      const b = [s * .3, 5.85, 2.4], d = [s * .48, .84, -.26];
      sh.cyl(.1, .05, 2.5, 4, cyan, { x: b[0], y: b[1], z: b[2], rz: -s * .5, rx: -.3, glow: .8 });
      for (const t of [.8, 1.5, 2.1]) sh.cyl(.06, .02, 1, 3, cyan, { x: b[0] + d[0] * t, y: b[1] + d[1] * t, z: b[2] + d[2] * t, rz: -s * (t > 2 ? .2 : 1.1), rx: t > 2 ? -.2 : -.9 + t * .2, glow: 1 });
    }
    const legs = (L, col, r0, r1, h, extra) => L.map(([x, z, id]) => { const g = G().cyl(r0, r1, h, 5, col, { x, z }); if (extra) extra(g, x, z); return [g, id]; });
    M.stag = mesh([[sb, 0], [sh, 7], ...legs([[.55, 1.3, 1], [-.55, 1.3, 2], [.55, -1.3, 3], [-.55, -1.3, 4]], pale, .26, .14, 3.1, (g, x, z) => g.cyl(.17, .17, .3, 5, hoof, { x, z }))],
      24, [3.1, 1.3, -1.3, 1.7], [0, 0, 0, .45], [4.4, 0, 0, 0], 1);

    // Moon owl
    const ow = [.76, .72, .86], obl = [.93, .9, .96], moon = [.6, .8, 1];
    const ob = G().blob(1.1, 1.5, 1, ow, { jitter: .06, rnd }).blob(.8, 1.05, .5, obl, { y: -.1, z: .6 }).tri([.5, -.6, -.7], [0, -.4, -2.2], [-.5, -.6, -.7], ow);
    const oh = G().blob(1, .85, .95, ow, { y: 1.75, jitter: .05, rnd }).cyl(.22, 0, .6, 3, ow, { x: .6, y: 2.35, z: .1, rz: -.4 }).cyl(.22, 0, .6, 3, ow, { x: -.6, y: 2.35, z: .1, rz: .4 })
      .blob(.24, .24, .12, [1, .9, .5], { x: .38, y: 1.85, z: .85, glow: 3 }).blob(.24, .24, .12, [1, .9, .5], { x: -.38, y: 1.85, z: .85, glow: 3 }).cyl(.12, 0, .35, 3, [.8, .65, .3], { y: 1.55, z: .85, rx: 1.4 });
    const owg = G();
    for (const s of [1, -1]) { const r1 = [s * .7, .6, .5], r2 = [s * .7, .6, -.6], m1 = [s * 3, .75, .3], m2 = [s * 3, .55, -1.3], t = [s * 5.2, .5, -.7]; owg.tri(r1, m1, r2, ow).tri(r2, m1, m2, ow, .15).tri(m1, t, m2, moon, .8); }
    M.owl = mesh([[ob, 0], [oh, 7], [owg, 5]], 6, [0, 0, 0, 0], [0, 0, 0, 0], [1.2, .6, 0, 0], 1);

    // Colossal stone tortoise with a tree and a ruin on its back
    const st = [.45, .48, .4], mossC = [.26, .46, .2], rune = [.5, 1, .8], ruin = [.72, .7, .75];
    const tb = G().blob(4, 2.4, 5, st, { y: 2.4, detail: 1, jitter: .06, rnd }).blob(4.1, .7, 5.2, [.36, .34, .3], { y: 1.9 });
    for (let i = 0; i < 7; i++) { const a = rnd() * 6.28, r = rnd() * 2.4; tb.blob(1.1 + rnd(), .6, 1.1 + rnd(), mossC, { x: Math.cos(a) * r, y: 4.2 - r * .2, z: Math.sin(a) * r * 1.2, jitter: .2, rnd }); }
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; tb.blob(.2, .2, .2, rune, { x: Math.cos(a) * 3.75, y: 2.9, z: Math.sin(a) * 4.65, glow: 2 }); }
    tb.cyl(.35, .2, 3.6, 5, [.4, .3, .22], { x: -.6, y: 4.3, z: .4 }).blob(2, 1.5, 2, [.35, .62, .42], { x: -.6, y: 8.4, z: .4, jitter: .2, rnd, glow: .25 }).blob(1.3, 1, 1.3, [.4, .7, .5], { x: .3, y: 9.6, z: .2, jitter: .2, rnd, glow: .25 })
      .box(.7, 2.4, .7, ruin, { x: 1.7, y: 4, z: -1.6, rz: .12 }).box(.7, 2.3, .7, ruin, { x: 1.75, y: 3.9, z: -3.1, rz: -.08 }).box(.8, .45, 2.4, ruin, { x: 1.85, y: 6.25, z: -2.35, rx: .08 });
    const th = G().cyl(.7, .55, 1.8, 6, st, { y: 1.8, z: 4.2, rx: 1.25 }).blob(.9, .75, 1.1, st, { y: 2.35, z: 5.9, jitter: .05, rnd })
      .blob(.13, .13, .13, rune, { x: .55, y: 2.6, z: 6.4, glow: 3 }).blob(.13, .13, .13, rune, { x: -.55, y: 2.6, z: 6.4, glow: 3 });
    M.tortoise = mesh([[tb, 0], [th, 7], ...legs([[2.9, 2.8, 1], [-2.9, 2.8, 2], [2.9, -2.8, 3], [-2.9, -2.8, 4]], [.4, .42, .36], .85, .75, 2.2)],
      6, [2.2, 2.8, -2.8, 4.3], [0, 0, 0, .3], [2, 0, 0, 0], 1);

    // Sky whale
    const wb = [.27, .31, .56], wl = [.75, .78, .9], wg = [.55, .85, 1];
    const wbd = G().blob(2.6, 2.4, 11, wb, { detail: 1, jitter: .03, rnd }).blob(2.1, 1.3, 9, wl, { y: -1.25, z: .8 }).tri([0, 2, -3], [0, 3.6, -5.5], [0, 2, -6.5], wb);
    for (const s of [1, -1]) {
      for (let i = 0; i < 8; i++) wbd.blob(.22, .22, .22, wg, { x: s * (2.15 - Math.abs(i - 3.5) * .12), y: .6, z: -7 + i * 2, glow: 2.2 });
      wbd.tri([0, 0, -10.5], [s * 4.8, .3, -14.5], [s * 1.6, 0, -13], wb, .3).tri([0, 0, -10.5], [s * 1.6, 0, -13], [0, 0, -12.5], wb);
    }
    const wf = G(); for (const s of [1, -1]) wf.tri([s * 2, -.8, 3.2], [s * 6.2, -2, .4], [s * 2, -.8, .8], wb, .3);
    M.whale = mesh([[wbd, 8], [wf, 5]], 6, [0, 0, 0, 0], [0, 1 / 11, 2.2, 0], [0, -.8, 0, 0], 1);

    // Fox of nine lights
    const fo = [1, .6, .3], fw = [1, .95, .9], fg = [1, .9, .6], fd = [.3, .18, .14];
    const fb = G().blob(.55, .52, 1.25, fo, { y: 1.35, jitter: .05, rnd }).blob(.42, .45, .42, fw, { y: 1.3, z: .95 });
    for (let i = 0; i < 3; i++) fb.blob(.08, .08, .08, fg, { y: 1.88, z: -.6 + i * .5, glow: 2.5 });
    const fh = G().blob(.45, .4, .5, fo, { y: 1.78, z: 1.45 }).cyl(.2, 0, .65, 4, fw, { y: 1.68, z: 1.8, rx: 1.57 }).cyl(.16, 0, .5, 3, fo, { x: .22, y: 2.05, z: 1.35 }).cyl(.16, 0, .5, 3, fo, { x: -.22, y: 2.05, z: 1.35 })
      .blob(.07, .07, .07, fg, { x: .2, y: 1.88, z: 1.85, glow: 3 }).blob(.07, .07, .07, fg, { x: -.2, y: 1.88, z: 1.85, glow: 3 });
    const ft = G();
    for (let i = 0; i < 9; i++) {
      const ry = (i - 4) * .24, d = [-.78 * Math.sin(ry), .62, -.78 * Math.cos(ry)];
      ft.cyl(.2, .07, 2.2, 4, fo, { y: 1.45, z: -1.1, rx: -.9, ry, glow: .3 }).blob(.17, .17, .17, fg, { x: d[0] * 2.3, y: 1.45 + d[1] * 2.3, z: -1.1 + d[2] * 2.3, glow: 2.5 });
    }
    M.fox = mesh([[fb, 0], [fh, 7], [ft, 6], ...legs([[.28, .8, 1], [-.28, .8, 2], [.28, -.8, 3], [-.28, -.8, 4]], fd, .13, .08, 1.1)],
      6, [1.1, .8, -.8, 1.1], [-1.1, 0, 0, .5], [1.6, 0, 0, 0], 1);

    // Small fauna
    const bw = G(); for (const s of [1, -1]) bw.tri([s * .06, 0, .12], [s * .75, .05, -.05], [s * .06, 0, -.12], [.13, .12, .16]);
    M.bird = mesh([[G().blob(.12, .1, .32, [.13, .12, .16]), 0], [bw, 5]], 60, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], 0);
    M.fish = mesh([[G().blob(.17, .28, .7, [.62, .78, .82]).tri([0, 0, -.6], [0, .35, -1.05], [0, -.35, -1.05], [.55, .7, .78]), 8]], 6, [0, 0, 0, 0], [0, 1 / .7, .15, 0], [0, 0, 0, 0], 0);
    const fl = G(); for (const s of [1, -1]) fl.tri([s * .02, 0, .06], [s * .38, .02, .28], [s * .33, 0, -.04], [1, 1, 1], .6).tri([s * .02, 0, -.02], [s * .27, 0, -.28], [s * .08, 0, -.18], [1, 1, 1], .6);
    M.fly = mesh([[G().cyl(.025, .02, .32, 3, [.15, .12, .1], { z: -.16, rx: 1.57 }), 0], [fl, 5]], 30, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], 0);
  };

  // ---------- behaviours ----------
  const retarget = c => {
    const P = W.player.pos;
    if (c.curious && rnd() < .4 && Math.hypot(P[0] - c.hx, P[2] - c.hz) < c.R * 1.5) { c.tx = P[0] + (rnd() - .5) * 16; c.tz = P[2] + (rnd() - .5) * 16; return; }
    for (let k = 0; k < 12; k++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * c.R, x = c.hx + Math.cos(a) * d, z = c.hz + Math.sin(a) * d;
      if (H(x, z) > 1 && inside(x, z)) { c.tx = x; c.tz = z; return; }
    }
    c.tx = c.hx; c.tz = c.hz;
  };
  const walker = (c, dt) => {
    const P = W.player.pos, px = P[0] - c.x, pz = P[2] - c.z, pd = Math.hypot(px, pz) || 1;
    c.timer -= dt;
    const flee = c.shy && pd < c.shy;
    if (flee) { c.tx = c.x - px / pd * 40; c.tz = c.z - pz / pd * 40; c.going = true; }
    else if (!c.going && c.timer <= 0) { retarget(c); c.going = true; }
    const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz);
    if (c.going && !flee && d < c.scale * 2) { c.going = false; c.timer = c.rest[0] + rnd() * c.rest[1]; }
    const look = !flee && pd < c.look;
    const want = c.going && !(look && pd < c.look * .6) ? (flee ? c.run : c.walk) : 0;
    c.v += (want - c.v) * Math.min(1, dt * (flee ? 4 : 1.5));
    if (c.going && d > .01) c.yaw = wrap(c.yaw + W.clamp(wrap(Math.atan2(dx, dz) - c.yaw), -c.turn * dt, c.turn * dt));
    const sx = Math.sin(c.yaw), sz = Math.cos(c.yaw), nx = c.x + sx * c.v * dt, nz = c.z + sz * c.v * dt;
    if (H(nx, nz) > .4 && inside(nx, nz)) { c.x = nx; c.z = nz; } else { c.going = false; c.timer = .5; c.v *= .3; }
    const L = c.scale * 1.5;
    c.pitch += (Math.atan2(H(c.x + sx * L, c.z + sz * L) - H(c.x - sx * L, c.z - sz * L), 2 * L) * .8 - c.pitch) * Math.min(1, dt * 3);
    c.ph += dt * c.v / (c.scale * .9); c.gait = Math.min(1, c.v / (c.scale * .5));
    c.y = H(c.x, c.z) + (c.hop ? Math.abs(Math.sin(c.ph)) * .25 * c.gait * c.scale : 0);
    c.head += ((look ? W.clamp(wrap(Math.atan2(px, pz) - c.yaw), -1.1, 1.1) : 0) - c.head) * Math.min(1, dt * 2);
    const graze = c.graze && !c.going && Math.sin(W.t * .4 + c.seed) > -.3;
    c.hp += ((graze ? -1.3 : 0) - c.hp) * Math.min(1, dt * 1.5);
  };
  const flyer = (c, dt) => {
    c.a += dt * c.w;
    const r = c.R * (1 + .25 * Math.sin(W.t * .07 + c.seed));
    const nx = c.hx + Math.cos(c.a) * r, nz = c.hz + Math.sin(c.a) * r;
    const ny = Math.max(H(nx, nz), H(nx + (nx - c.x) * 8, nz + (nz - c.z) * 8), 0) + c.alt * (1 + .15 * Math.sin(W.t * .13 + c.seed));
    const vx = nx - c.x, vz = nz - c.z, hs = Math.hypot(vx, vz) || 1e-4, oy = c.y;
    c.y += (ny - c.y) * Math.min(1, dt * .5); c.x = nx; c.z = nz;
    const yaw = Math.atan2(vx, vz), yr = wrap(yaw - c.yaw) / Math.max(dt, 1e-3);
    c.yaw = yaw; c.bank += (W.clamp(yr * .8, -.5, .5) - c.bank) * Math.min(1, dt * 2);
    c.pitch += (W.clamp(Math.atan2(c.y - oy, hs), -.4, .4) - c.pitch) * Math.min(1, dt * 2);
  };

  // dynamic spirit-mote trails behind guardians
  const emit = (c, dt) => {
    c.em = (c.em || 0) + dt * 14 * (1 + W.env.night * 1.5);
    const col = TC[c.kind];
    while (c.em > 1) {
      c.em--; const i = tHead++ % TP, j = i * 8;
      TD[j] = c.x + (rnd() - .5) * c.sz; TD[j + 1] = c.y + c.yo + rnd() * c.hgt; TD[j + 2] = c.z + (rnd() - .5) * c.sz; TD[j + 3] = c.psz;
      TD[j + 4] = col[0]; TD[j + 5] = col[1]; TD[j + 6] = col[2];
      TV[i * 3] = (rnd() - .5) * .8; TV[i * 3 + 1] = .4 + rnd() * 1.2; TV[i * 3 + 2] = (rnd() - .5) * .8; TL[i] = 2.6;
    }
  };

  return {
    name: 'life',
    init() {
      const gl = W.gl, w = W.world;
      rnd = W.rng(W.hash(w.seed + 'life'));
      prog = W.program(`
in vec3 aPos,aNor,aCol; in float aGlow,aPart; in vec4 iA,iB,iC,iD;
uniform vec4 uP,uQ,uR; out vec3 vN,vW,vC; out float vG;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
void main(){
  vec3 p=aPos,n=aNor; float ph=iB.y,pt=aPart; vec2 o;
  if(pt>.5&&pt<4.5){ float a=sin(ph+((pt<1.5||pt>3.5)?0.:3.1416))*iB.z*uQ.w; o=vec2(uP.x,pt<2.5?uP.y:uP.z); p.yz=rot(a)*(p.yz-o)+o; n.yz=rot(a)*n.yz; }
  else if(pt>4.5&&pt<5.5){ float a=sin(ph)*iD.z*sign(p.x); o=vec2(0.,uR.y); p.xy=rot(a)*(p.xy-o)+o; n.xy=rot(a)*n.xy; }
  else if(pt>5.5&&pt<6.5){ float a=sin(uTime*2.2+p.x*3.)*.3*(.4+iB.z); o=vec2(0.,uQ.x); p.xz=rot(a)*(p.xz-o)+o; n.xz=rot(a)*n.xz; }
  else if(pt>6.5&&pt<7.5){ o=vec2(uR.x,uP.w); p.yz=rot(iD.w)*(p.yz-o)+o; n.yz=rot(iD.w)*n.yz; o=vec2(0.,uP.w); p.xz=rot(iD.x)*(p.xz-o)+o; n.xz=rot(iD.x)*n.xz; }
  else if(pt>7.5){ float u=p.z*uQ.y; p.y+=sin(ph-u*2.)*uQ.z*u*u; }
  p.xy=rot(iD.y)*p.xy; n.xy=rot(iD.y)*n.xy;
  p.yz=rot(iC.w)*p.yz; n.yz=rot(iC.w)*n.yz;
  p*=iB.x;
  float c=cos(iA.w),s=sin(iA.w);
  p=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z); n=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);
  vW=iA.xyz+p; vN=n; vC=aCol*iC.rgb; vG=aGlow*iB.w*(.7+.3*sin(uTime*2.+aPos.z*.8+aPos.y));
  gl_Position=uVP*vec4(vW,1);
}`, `
uniform float uAura; in vec3 vN,vW,vC; in float vG; out vec4 o;
void main(){
  vec3 n=normalize(vN), v=normalize(uCam-vW);
  vec3 c=shade(n,vC)+vC*vG*(.35+uNight*1.6);
  c+=vec3(.5,.8,1.)*pow(1.-abs(dot(n,v)),3.)*uAura*(.12+uNight*.5);
  o=vec4(fogit(c,vW),1);
}`);
      tprog = W.program(`
in vec4 aA,aB; uniform float uScreen; out vec3 vC; out float vA;
void main(){ vec4 cp=uVP*vec4(aA.xyz,1.); gl_Position=cp; float d=max(cp.w,.1);
  gl_PointSize=clamp(aA.w*uScreen/d,0.,64.); vC=aB.rgb; vA=aB.a*exp(-pow(d*uFogDen,1.35)*.8)*(.45+uNight*.9); }`, `
in vec3 vC; in float vA; out vec4 o;
void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; o=vec4(vC*(exp(-r*4.)+exp(-r*18.)*.8)*vA,1.); }`);
      tbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tbuf); gl.bufferData(gl.ARRAY_BUFFER, TD.byteLength, gl.DYNAMIC_DRAW);
      tvao = W.vao(tprog, [{ name: 'aA', buf: tbuf, size: 4, stride: 8, offset: 0 }, { name: 'aB', buf: tbuf, size: 4, stride: 8, offset: 4 }]);
      buildModels();

      // Guardians — one per shrine
      const SPEC = {
        stag: { scale: 2.2, walk: 3.2, run: 7, shy: 14, look: 45, R: 60, turn: .8, rest: [3, 6], glow: 1, sz: 5, hgt: 12, yo: 2, psz: .7 },
        fox: { scale: 1.6, walk: 5, run: 10, shy: 9, look: 30, R: 45, turn: 2.5, rest: [1.5, 3], glow: 1.2, sz: 2.5, hgt: 4, yo: 1, psz: .5, hop: 1, curious: 1 },
        tortoise: { scale: 2.4, walk: .8, run: .8, shy: 0, look: 50, R: 45, turn: .2, rest: [8, 10], glow: .9, sz: 14, hgt: 16, yo: 2, psz: 1 },
        owl: { scale: 3, R: 70, alt: 45, w: .12, glow: 1, sz: 10, hgt: 6, yo: -3, psz: .8 },
        whale: { scale: 2.4, R: 240, alt: 120, w: .03, glow: 1, sz: 30, hgt: 10, yo: -5, psz: 1.6 },
      };
      for (const s of w.sites) {
        if (s.kind !== 'shrine') continue;
        const sp = SPEC[s.creature] || SPEC.stag;
        const c = mk(s.creature, { ...sp, hx: s.x, hz: s.z, a: rnd() * 6.28, flap: s.creature === 'whale' ? .25 : 0 });
        const a = rnd() * 6.28; c.x = s.x + Math.cos(a) * s.r * 1.3; c.z = s.z + Math.sin(a) * s.r * 1.3; c.y = H(c.x, c.z) + (sp.alt || 0);
        if (!(H(c.x, c.z) > 1)) { c.x = s.x; c.z = s.z; }
        c.yaw = rnd() * 6.28; c.timer = rnd() * 3;
        guardians.push(c);
        const col = TC[c.kind];
        for (let i = 0; i < 14; i++) { const r = rnd() * s.r * 2.5, b = rnd() * 6.28, x = s.x + Math.cos(b) * r, z = s.z + Math.sin(b) * r; W.particles.add(x, H(x, z) + 2 + rnd() * 8, z, .6, col[0], col[1], col[2], 6, rnd() * 99); }
      }

      // Deer herds in open meadows
      for (let h = 0, tries = 0; h < 3 && tries < 300; tries++) {
        const x = (rnd() - .5) * 1300, z = (rnd() - .5) * 1300, y = H(x, z);
        if (y < 4 || y > 110 || w.normal(x, z)[1] < .93 || Math.hypot(x - w.camp.x, z - w.camp.z) < 70) continue;
        const herd = { kind: 'deer', x, y, z, list: [] };
        for (let i = 0; i < 5; i++) {
          const d = mk('deer', { scale: .38 + rnd() * .1, walk: 1.4, run: 9, shy: 26, look: 0, R: 22, turn: 2, rest: [4, 8], graze: 1, hx: x, hz: z, tint: [.75, .52, .36], glow: 0 });
          d.x = x + (rnd() - .5) * 20; d.z = z + (rnd() - .5) * 20; d.y = H(d.x, d.z); d.yaw = rnd() * 6.28; d.timer = rnd() * 6;
          deer.push(d); herd.list.push(d);
        }
        herds.push(herd); h++;
      }

      // Bird flocks over the lakes and the forest around camp
      const centers = w.lakes.slice(0, 2).map(l => [l.x, l.z, l.r * .8]).concat([[w.camp.x - 60, w.camp.z + 40, 70]]);
      for (const [cx, cz, R] of centers) {
        const f = { kind: 'birds', cx, cz, R: Math.max(R, 40), w: (rnd() < .5 ? -1 : 1) * (.05 + rnd() * .04), x: cx, y: 0, z: cz, seed: rnd() * 9 };
        flocks.push(f);
        for (let i = 0; i < 14; i++) birds.push(mk('bird', { f, r: 4 + rnd() * 10, o: rnd() * 6.28, dir: rnd() < .5 ? -1 : 1, hy: rnd() * 6, flap: .9 }));
      }
      for (let i = 0; i < 5; i++) fish.push(mk('fish', { timer: rnd() * 6, life: 0, tint: [1, 1, 1] }));
      const FC = [[1, .85, .3], [.6, .8, 1], [1, .55, .8], [.85, 1, .6], [1, 1, 1]];
      for (let i = 0; i < 24; i++) flies.push(mk('fly', { ax: 0, az: 0, placed: false, tint: FC[i % 5], glow: .5, flap: 1.1, scale: 1.2 }));

      W.life = { creatures: [...guardians, ...flocks, ...herds] };
    },

    update(dt) {
      dt = Math.min(dt, .1);
      for (const m of meshes) m.n = 0;
      const P = W.player.pos, night = W.env.night || 0, t = W.t;

      for (const c of guardians) {
        if (c.kind === 'owl' || c.kind === 'whale') {
          flyer(c, dt);
          if (c.kind === 'owl') { c.flap = .12 + .45 * W.smooth(.3, .8, Math.sin(t * .35 + c.seed)); c.ph += dt * (2 + c.flap * 4); }
          else c.ph += dt * .9;
        } else walker(c, dt);
        c.glow = (SPECGLOW[c.kind] || 1) * (.7 + night * .6);
        emit(c, dt);
        M[c.kind].put(c);
      }
      for (const d of deer) { walker(d, dt); M.stag.put(d); }
      for (const h of herds) { const d = h.list[0]; h.x = d.x; h.y = d.y; h.z = d.z; }

      // flocks: circle their home, settle into the trees at night
      for (const f of flocks) {
        const A = t * f.w + f.seed, base = Math.max(H(f.cx, f.cz), 0);
        f.x = f.cx + Math.cos(A) * f.R; f.z = f.cz + Math.sin(A) * f.R; f.y = base + W.lerp(28, 6, night);
      }
      const roost = 1 - W.smooth(.4, .8, night);
      if (roost > .01) for (const b of birds) {
        const f = b.f, a = t * 1.1 * b.dir + b.o, ox = b.x, oz = b.z;
        b.x = f.x + Math.cos(a) * b.r; b.z = f.z + Math.sin(a) * b.r; b.y = f.y + Math.sin(t * 1.7 + b.hy) * 2 + b.hy * .5;
        b.yaw = Math.atan2(b.x - ox, b.z - oz); b.bank = .35 * b.dir;
        const glide = Math.sin(t * .8 + b.o * 3) > .5;
        b.flap = glide ? .08 : .9; b.ph += dt * (glide ? 2 : 15); b.scale = roost;
        M.bird.put(b);
      }

      // fish leaping in deep water near the player
      for (const f of fish) {
        if (f.life > 0) {
          f.life -= dt; const u = 1 - f.life / 1.3;
          f.x = f.sx + Math.sin(f.yaw) * u * 3.5; f.z = f.sz + Math.cos(f.yaw) * u * 3.5; f.y = -.6 + Math.sin(u * Math.PI) * 2.6;
          f.pitch = Math.cos(u * Math.PI) * 1.1; f.ph += dt * 12; f.scale = 1.4;
          M.fish.put(f);
        } else if ((f.timer -= dt) <= 0) {
          f.timer = 2 + rnd() * 7;
          for (let k = 0; k < 10; k++) {
            const a = rnd() * 6.28, r = 15 + rnd() * 110, x = P[0] + Math.cos(a) * r, z = P[2] + Math.sin(a) * r;
            if (H(x, z) < -1.5) { f.sx = x; f.sz = z; f.yaw = rnd() * 6.28; f.life = 1.3; break; }
          }
        }
      }

      // butterflies drift round the player by day
      const day = 1 - W.smooth(0, .5, night) - (W.env.dusk || 0) * .5;
      if (day > .05) for (const b of flies) {
        if (!b.placed || Math.hypot(b.ax - P[0], b.az - P[2]) > 45) {
          const a = rnd() * 6.28, r = 8 + rnd() * 30; b.ax = P[0] + Math.cos(a) * r; b.az = P[2] + Math.sin(a) * r; b.placed = true;
        }
        const gy = H(b.ax, b.az); if (gy < .5) continue;
        const ox = b.x, oz = b.z;
        b.x = b.ax + Math.sin(t * .7 + b.seed) * 3 + Math.sin(t * 1.9 + b.seed * 2) * .8;
        b.z = b.az + Math.cos(t * .9 + b.seed * 2) * 3; b.y = gy + 1.1 + Math.sin(t * 2.3 + b.seed) * .5;
        b.yaw = Math.atan2(b.x - ox, b.z - oz); b.ph += dt * 18; b.scale = 1.2 * day;
        M.fly.put(b);
      }

      // trail motes
      for (let i = 0; i < TP; i++) {
        const j = i * 8;
        if (TL[i] > 0) {
          TL[i] -= dt; TD[j] += TV[i * 3] * dt; TD[j + 1] += TV[i * 3 + 1] * dt; TD[j + 2] += TV[i * 3 + 2] * dt;
          TD[j + 7] = Math.sin(Math.max(TL[i], 0) / 2.6 * Math.PI);
        } else TD[j + 7] = 0;
      }
    },

    opaque() { for (const m of meshes) m.draw(); },

    transparent() {
      const gl = W.gl;
      const blend = gl.isEnabled(gl.BLEND), dm = gl.getParameter(gl.DEPTH_WRITEMASK), src = gl.getParameter(gl.BLEND_SRC_RGB), dst = gl.getParameter(gl.BLEND_DST_RGB);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, tbuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, TD);
      tprog.use(); gl.uniform1f(tprog.u.uScreen, W.canvas.height * .9);
      gl.bindVertexArray(tvao); gl.drawArrays(gl.POINTS, 0, TP);
      if (!blend) gl.disable(gl.BLEND); gl.blendFunc(src, dst); gl.depthMask(dm);
    },
  };
})());
