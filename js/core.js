'use strict';
// ============================================================
// Core: global namespace, RNG, noise, math, GL + geometry helpers
// Every other module hangs off the global `W`.
// ============================================================
const W = window.W = {
  systems: [],      // {name, init(), update(dt), opaque(), transparent()}
  t: 0,             // seconds since start
  dt: 0,
  tod: 0.46,        // time of day 0..1 (0 sunrise E, .25 noon, .5 sunset W, .75 midnight)
  todSpeed: 1,
  env: {},          // lighting state computed each frame (render.js)
  player: { pos: [0, 0, 0], yaw: 0, pitch: 0, fly: false },
};

// ---------- RNG ----------
W.hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
W.rng = seed => { let a = (seed >>> 0) || 0x9e3779b9; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

// ---------- Simplex noise (seeded) ----------
W.makeNoise = seed => {
  const r = W.rng(seed), p = new Uint8Array(512), perm = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0; [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const G = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  const n2 = (x, y) => {
    const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s), t = (i + j) * G2;
    const x0 = x - i + t, y0 = y - j + t, i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255; let n = 0, q, g;
    q = 0.5 - x0 * x0 - y0 * y0; if (q > 0) { g = G[p[ii + p[jj]] & 7]; q *= q; n += q * q * (g[0] * x0 + g[1] * y0); }
    q = 0.5 - x1 * x1 - y1 * y1; if (q > 0) { g = G[p[ii + i1 + p[jj + j1]] & 7]; q *= q; n += q * q * (g[0] * x1 + g[1] * y1); }
    q = 0.5 - x2 * x2 - y2 * y2; if (q > 0) { g = G[p[ii + 1 + p[jj + 1]] & 7]; q *= q; n += q * q * (g[0] * x2 + g[1] * y2); }
    return 70 * n;
  };
  const fbm = (x, y, o = 5) => { let a = 0, f = 1, s = 0.5, t = 0; for (let k = 0; k < o; k++) { a += s * n2(x * f, y * f); t += s; f *= 2.03; s *= 0.5; } return a / t; };
  const ridge = (x, y, o = 5) => { let a = 0, f = 1, s = 0.5, t = 0, w = 1; for (let k = 0; k < o; k++) { let v = 1 - Math.abs(n2(x * f, y * f)); v *= v * w; w = Math.min(1, v * 1.8); a += s * v; t += s; f *= 2.1; s *= 0.5; } return a / t; };
  return { n2, fbm, ridge };
};

// ---------- Math ----------
W.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
W.lerp = (a, b, t) => a + (b - a) * t;
W.smooth = (a, b, v) => { const t = W.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
W.mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
W.norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
W.m4 = {
  persp(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2), nf = 1 / (n - f); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]); },
  mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
  lookAt(e, c, u) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
  },
};

// ---------- GL ----------
// Shared GLSL prepended to every shader. Unused uniforms are simply optimised away.
W.GLSL = `
uniform mat4 uVP; uniform vec3 uCam; uniform float uTime;
uniform vec3 uSunDir, uSunCol, uAmb, uSkyTop, uSkyHor; uniform float uNight, uFogDen;
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+1.),f.x),f.y);}
float fbm2(vec2 p){float a=0.,s=.5;for(int i=0;i<4;i++){a+=s*vnoise(p);p=p*2.03+17.1;s*=.5;}return a;}
vec3 sky(vec3 d){
  float h=max(d.y,0.);
  vec3 c=mix(uSkyHor,uSkyTop,pow(h,.5));
  float sd=max(dot(d,uSunDir),0.);
  c+=uSunCol*(pow(sd,5.)*.32+pow(sd,48.)*.55)*(1.-uNight*.6);
  c=mix(c,uSkyHor*.65,smoothstep(0.,-.3,d.y));
  return c;
}
vec3 fogit(vec3 col,vec3 wp){
  vec3 v=wp-uCam; float dist=length(v); vec3 d=v/max(dist,1e-3);
  float f=1.-exp(-pow(dist*uFogDen,1.35));
  f=clamp(f+(1.-f)*.55*exp(-max(wp.y,0.)*.035)*(1.-exp(-dist*.0035)),0.,1.);
  return mix(col,sky(normalize(vec3(d.x,max(d.y,.0)*.35+.01,d.z))),f);
}
vec3 shade(vec3 n,vec3 alb){
  float nd=dot(n,uSunDir);
  float dif=smoothstep(-.15,.75,nd);
  vec3 amb=mix(uAmb*.7,uAmb*1.05,n.y*.5+.5);
  float rim=pow(1.-max(n.y,0.),3.)*.0;
  return alb*(uSunCol*dif+amb)+rim;
}
`;

W.initGL = canvas => {
  const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 is not available in this browser.');
  W.gl = gl; W.canvas = canvas;
  return gl;
};

W.program = (vs, fs) => {
  const gl = W.gl, head = '#version 300 es\nprecision highp float;\n';
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, head + W.GLSL + src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n')); throw new Error(gl.getShaderInfoLog(s)); }
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
  return { p, u, use() { gl.useProgram(p); W.setCommon(this); return this; } };
};

// Upload the shared per-frame uniforms (camera, lighting) to a program.
W.setCommon = prog => {
  const gl = W.gl, u = prog.u, e = W.env;
  if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, e.vp);
  if (u.uCam) gl.uniform3fv(u.uCam, e.cam);
  if (u.uTime) gl.uniform1f(u.uTime, W.t);
  if (u.uSunDir) gl.uniform3fv(u.uSunDir, e.lightDir);
  if (u.uSunCol) gl.uniform3fv(u.uSunCol, e.sunCol);
  if (u.uAmb) gl.uniform3fv(u.uAmb, e.amb);
  if (u.uSkyTop) gl.uniform3fv(u.uSkyTop, e.skyTop);
  if (u.uSkyHor) gl.uniform3fv(u.uSkyHor, e.skyHor);
  if (u.uNight) gl.uniform1f(u.uNight, e.night);
  if (u.uFogDen) gl.uniform1f(u.uFogDen, e.fogDen);
};

W.buffer = (data, target) => { const gl = W.gl, b = gl.createBuffer(); target = target || gl.ARRAY_BUFFER; gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };

// Build a VAO. attrs: [{prog-attrib-name, buf, size, stride(floats), offset(floats), divisor}]
W.vao = (prog, attrs, ibuf) => {
  const gl = W.gl, v = gl.createVertexArray(); gl.bindVertexArray(v);
  for (const a of attrs) {
    const loc = gl.getAttribLocation(prog.p, a.name); if (loc < 0) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, a.buf); gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, a.size, gl.FLOAT, false, (a.stride || 0) * 4, (a.offset || 0) * 4);
    if (a.divisor) gl.vertexAttribDivisor(loc, a.divisor);
  }
  if (ibuf) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibuf);
  gl.bindVertexArray(null); return v;
};

// ---------- Low-poly geometry builder (flat-shaded, non-indexed) ----------
// Vertex layout: pos3 nor3 col3 glow1 = 10 floats.
W.geo = () => {
  const d = [];
  const xf = (v, o) => { // scale -> rx (tilt) -> rz -> ry (yaw) -> translate
    let [x, y, z] = v;
    if (o.rx) { const c = Math.cos(o.rx), s = Math.sin(o.rx); [y, z] = [y * c - z * s, y * s + z * c]; }
    if (o.rz) { const c = Math.cos(o.rz), s = Math.sin(o.rz); [x, y] = [x * c - y * s, x * s + y * c]; }
    if (o.ry) { const c = Math.cos(o.ry), s = Math.sin(o.ry); [x, z] = [x * c + z * s, -x * s + z * c]; }
    return [x + (o.x || 0), y + (o.y || 0), z + (o.z || 0)];
  };
  const g = {
    tri(a, b, c, col, glow = 0) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const n = W.norm([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
      for (const p of [a, b, c]) d.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], glow);
      return g;
    },
    quad(a, b, c, e, col, glow) { g.tri(a, b, c, col, glow); g.tri(a, c, e, col, glow); return g; },
    // Box centred at x,z with base at y. o: {x,y,z,ry,rx,rz,glow}
    box(sx, sy, sz, col, o = {}) {
      const hx = sx / 2, hz = sz / 2, P = (x, y, z) => xf([x, y, z], o), G = o.glow || 0;
      const v = [P(-hx, 0, -hz), P(hx, 0, -hz), P(hx, 0, hz), P(-hx, 0, hz), P(-hx, sy, -hz), P(hx, sy, -hz), P(hx, sy, hz), P(-hx, sy, hz)];
      g.quad(v[4], v[7], v[6], v[5], col, G); g.quad(v[0], v[1], v[2], v[3], col, G);
      g.quad(v[3], v[2], v[6], v[7], col, G); g.quad(v[1], v[0], v[4], v[5], col, G);
      g.quad(v[2], v[1], v[5], v[6], col, G); g.quad(v[0], v[3], v[7], v[4], col, G);
      return g;
    },
    // Cylinder / cone / frustum, base at y. r1=0 gives a cone.
    cyl(r0, r1, h, seg, col, o = {}) {
      const P = (x, y, z) => xf([x, y, z], o), G = o.glow || 0;
      for (let i = 0; i < seg; i++) {
        const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
        const b0 = P(Math.cos(a0) * r0, 0, Math.sin(a0) * r0), b1 = P(Math.cos(a1) * r0, 0, Math.sin(a1) * r0);
        const t0 = P(Math.cos(a0) * r1, h, Math.sin(a0) * r1), t1 = P(Math.cos(a1) * r1, h, Math.sin(a1) * r1);
        if (r1 > 0) g.quad(b0, t0, t1, b1, col, G); else g.tri(b0, P(0, h, 0), b1, col, G);
        if (o.caps !== false) { g.tri(P(0, 0, 0), b0, b1, col, G); if (r1 > 0) g.tri(P(0, h, 0), t1, t0, col, G); }
      }
      return g;
    },
    // Faceted blob (icosahedron, optionally jittered). Centre at x,y,z.
    blob(rx, ry, rz, col, o = {}) {
      const t = (1 + Math.sqrt(5)) / 2, G = o.glow || 0, j = o.jitter || 0, r = o.rnd || Math.random;
      let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(W.norm);
      let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
      if (o.detail) { // one subdivision
        const cache = {}, mid = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (cache[k] == null) { V.push(W.norm(W.mix3(V[a], V[b], 0.5))); cache[k] = V.length - 1; } return cache[k]; };
        const F2 = []; for (const [a, b, c] of F) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); F2.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); } F = F2;
      }
      V = V.map(v => { const k = 1 + (r() - 0.5) * 2 * j; return xf([v[0] * rx * k, v[1] * ry * k, v[2] * rz * k], o); });
      for (const [a, b, c] of F) g.tri(V[a], V[b], V[c], col, G);
      return g;
    },
    build() { return { data: new Float32Array(d), count: d.length / 10 }; },
    get length() { return d.length / 10; },
  };
  return g;
};

// ---------- Instanced lit mesh ----------
// Instance layout (12 floats): x y z yaw | scale wind glow phase | r g b sway
//   wind: vertex sway amount (trees ~0.02..0.05), glow: multiplier on vertex glow,
//   phase: free animation phase, rgb: tint multiplier, sway: extra whole-instance bob.
W.INST = 12;
let instProg = null;
W.instanced = (geom, maxCount) => {
  const gl = W.gl;
  if (!instProg) instProg = W.program(`
in vec3 aPos,aNor,aCol; in float aGlow; in vec4 iA,iB,iC;
out vec3 vN,vW,vC; out float vG,vF;
void main(){
  float c0=cos(iA.w),s0=sin(iA.w);
  vec3 p=aPos*iB.x;
  float bob=sin(uTime*1.7+iB.w)*iC.w; p.y+=bob;
  p=vec3(c0*p.x+s0*p.z,p.y,-s0*p.x+c0*p.z);
  vN=vec3(c0*aNor.x+s0*aNor.z,aNor.y,-s0*aNor.x+c0*aNor.z);
  vec3 w=iA.xyz+p;
  float k=iB.y*max(aPos.y,0.)*iB.x;
  w.xz+=vec2(sin(uTime*1.3+iA.x*.07+iA.z*.05+aPos.y*.3),cos(uTime*1.07+iA.z*.06+aPos.x*.4))*k;
  vW=w; vC=aCol*iC.rgb; vG=aGlow*iB.z; vF=step(.001,iB.y)*clamp(aPos.y*.2,0.,1.);
  gl_Position=uVP*vec4(w,1);
}`, `
in vec3 vN,vW,vC; in float vG,vF; out vec4 o;
void main(){
  vec3 n=normalize(vN);
  vec3 c=shade(n,vC);
  c*=.92+.16*vnoise(vW.xz*.7+vW.y);
  vec3 v=normalize(vW-uCam);
  c+=vC*uSunCol*vF*(pow(max(dot(v,uSunDir),0.),4.)*1.1+.12);
  c+=vC*vG*(.4+uNight*2.6);
  o=vec4(fogit(c,vW),1);
}`);
  const vb = W.buffer(geom.data), ib = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, maxCount * W.INST * 4, gl.DYNAMIC_DRAW);
  const S = W.INST;
  const vao = W.vao(instProg, [
    { name: 'aPos', buf: vb, size: 3, stride: 10, offset: 0 }, { name: 'aNor', buf: vb, size: 3, stride: 10, offset: 3 },
    { name: 'aCol', buf: vb, size: 3, stride: 10, offset: 6 }, { name: 'aGlow', buf: vb, size: 1, stride: 10, offset: 9 },
    { name: 'iA', buf: ib, size: 4, stride: S, offset: 0, divisor: 1 }, { name: 'iB', buf: ib, size: 4, stride: S, offset: 4, divisor: 1 },
    { name: 'iC', buf: ib, size: 4, stride: S, offset: 8, divisor: 1 }]);
  const m = {
    count: 0, data: new Float32Array(maxCount * S),
    // convenience: push one instance (o: {x,y,z,yaw,scale,wind,glow,phase,tint:[r,g,b],sway})
    add(o) {
      if (m.count >= maxCount) return -1; const i = m.count++ * S, D = m.data, t = o.tint || [1, 1, 1];
      D.set([o.x, o.y, o.z, o.yaw || 0, o.scale || 1, o.wind || 0, o.glow || 0, o.phase || 0, t[0], t[1], t[2], o.sway || 0], i);
      return m.count - 1;
    },
    upload() { gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.data, 0, m.count * S); },
    draw() { if (!m.count) return; instProg.use(); gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, geom.count, m.count); },
  };
  return m;
};
