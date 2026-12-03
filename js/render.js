'use strict';
// ============================================================
// Rendering: day/night environment, sky, terrain, water, flora,
// and the shared GPU particle system (W.particles).
// ============================================================

// ---------- environment (time of day) ----------
const ENVK = [ // elevation, skyTop, skyHor, light colour, ambient, fog density
  [-0.40, [.015, .022, .065], [.06, .08, .17], [.28, .34, .55], [.13, .15, .27], .0015],
  [-0.14, [.045, .05, .16], [.30, .16, .30], [.26, .24, .42], [.16, .14, .27], .0014],
  [-0.02, [.13, .14, .34], [.92, .42, .30], [.85, .36, .20], [.30, .22, .32], .0013],
  [0.10, [.22, .30, .60], [1.0, .68, .44], [1.15, .74, .45], [.40, .35, .42], .0012],
  [0.45, [.20, .40, .80], [.68, .80, .93], [1.15, 1.05, .92], [.42, .47, .56], .0010],
];
W.updateEnv = () => {
  const a = W.tod * Math.PI * 2, sun = W.norm([Math.cos(a), Math.sin(a), 0.28]), el = sun[1], e = W.env;
  let i = 0; while (i < ENVK.length - 2 && el > ENVK[i + 1][0]) i++;
  const A = ENVK[i], B = ENVK[i + 1], t = W.smooth(A[0], B[0], el);
  e.sun = sun; e.elev = el;
  e.skyTop = W.mix3(A[1], B[1], t); e.skyHor = W.mix3(A[2], B[2], t);
  const dip = W.smooth(0, 0.07, Math.abs(el + 0.07));          // fade light while swapping sun -> moon
  e.sunCol = W.mix3(A[3], B[3], t).map(v => v * dip);
  e.amb = W.mix3(A[4], B[4], t); e.fogDen = W.lerp(A[5], B[5], t);
  e.lightDir = el > -0.07 ? [sun[0], Math.max(sun[1], 0.02), sun[2]] : [-sun[0], -sun[1], -sun[2]];
  e.night = W.smooth(-0.02, -0.25, el);
  e.dusk = W.smooth(0.12, -0.05, el);   // 0 day .. 1 from sunset onward (fireflies, lanterns)
};

// ---------- sky ----------
W.systems.push((() => {
  let prog;
  return {
    name: 'sky',
    init() {
      prog = W.program(`out vec2 vUV; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.-1.; vUV=p; gl_Position=vec4(p,1,1);}`, `
uniform vec3 uR,uU,uF,uSun; uniform vec2 uTan; in vec2 vUV; out vec4 o;
void main(){
  vec3 d=normalize(uF+uR*vUV.x*uTan.x+uU*vUV.y*uTan.y);
  vec3 c=sky(d);
  float day=1.-uNight;
  // sun & moon discs
  float sd=dot(d,uSun); c+=mix(vec3(1.,.55,.3),vec3(1.,.92,.75),smoothstep(0.,.3,uSun.y))*(smoothstep(.99955,.9998,sd)*1.6+pow(max(sd,0.),900.)*.6)*day;
  float md=dot(d,-uSun); c+=vec3(.85,.9,1.)*(smoothstep(.9994,.9997,md)*1.3+pow(max(md,0.),300.)*.25)*uNight;
  if(d.y>0.){
    // stars
    vec3 q=d*180.; vec3 id=floor(q); float h=hash12(id.xy+id.z*31.7);
    float s=step(.986,h)*smoothstep(.45,.0,length(fract(q)-.5-(h-.99)*20.));
    c+=vec3(.8,.85,1.)*s*(.6+.4*sin(uTime*3.+h*400.))*uNight*smoothstep(.0,.25,d.y)*1.6;
    // energy ribbons (aurora) in the north at night
    vec2 a=d.xz/(d.y+.15);
    float band=sin(a.x*1.6+fbm2(a*1.2+uTime*.03)*6.)*.5+.5;
    float au=pow(band,6.)*smoothstep(.0,-.8,a.y+.6)*smoothstep(.02,.3,d.y)*fbm2(vec2(a.x*3.,uTime*.1));
    c+=mix(vec3(.1,.9,.6),vec3(.6,.3,1.),fbm2(a*.7))*au*uNight*.9;
    // clouds
    vec2 cu=d.xz/(d.y+.09)*1.3+vec2(uTime*.012,uTime*.004);
    float cl=smoothstep(.48,.78,fbm2(cu)+.15*fbm2(cu*3.1));
    float lit=pow(max(dot(d,uSunDir),0.),3.);
    vec3 cc=mix(uSkyHor*1.05+uAmb*.4,uSunCol*1.1+uSkyHor*.5,lit*.8+.2*day);
    c=mix(c,cc,cl*smoothstep(.0,.18,d.y)*.85);
  }
  o=vec4(c,1);
}`);
    },
    draw() {
      const gl = W.gl, e = W.env; prog.use();
      gl.uniform3fv(prog.u.uR, e.right); gl.uniform3fv(prog.u.uU, e.up); gl.uniform3fv(prog.u.uF, e.fwd);
      gl.uniform3fv(prog.u.uSun, e.sun); gl.uniform2f(prog.u.uTan, e.tanY * e.aspect, e.tanY);
      gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
})());

// ---------- terrain + water ----------
W.systems.push((() => {
  let tprog, tvao, tcount, wprog, wvao, hmTex;
  return {
    name: 'terrain',
    init() {
      const gl = W.gl, w = W.world, S = w.S, HS = w.HS, C = w.CELL, N = w.noise2, hm = w.hm;
      const v = new Float32Array(S * S * 9);
      const sand = [.78, .68, .5], lush = [.16, .36, .14], meadow = [.42, .52, .2], moss = [.13, .32, .26], bloom = [.5, .5, .32],
        rock = [.45, .42, .46], dark = [.3, .28, .33], snow = [.94, .95, 1], bed = [.32, .3, .24];
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const k = j * S + i, x = -HS + i * C, z = -HS + j * C, h = hm[k];
        const hx = hm[j * S + Math.min(i + 1, S - 1)] - hm[j * S + Math.max(i - 1, 0)], hz = hm[Math.min(j + 1, S - 1) * S + i] - hm[Math.max(j - 1, 0) * S + i];
        const n = W.norm([-hx, 4 * C, -hz]), slope = 1 - n[1];
        const moist = N.fbm(x * .005, z * .005, 3) * .5 + .5;
        let c = W.mix3(meadow, lush, W.smooth(.3, .7, moist));
        c = W.mix3(c, moss, W.smooth(.55, .9, moist) * .7);
        c = W.mix3(c, bloom, W.smooth(.25, .5, N.n2(x * .02, z * .02)) * W.smooth(.45, .3, moist) * .5);
        c = W.mix3(c, sand, W.smooth(3, .8, h));
        c = W.mix3(c, bed, W.smooth(-.5, -4, h));
        const rk = W.mix3(rock, dark, N.n2(x * .03, z * .03) * .5 + .5);
        c = W.mix3(c, rk, W.smooth(.28, .5, slope + Math.max(h - 140, 0) * .002));
        c = W.mix3(c, snow, W.smooth(250, 320, h + N.n2(x * .02, z * .02) * 30) * W.smooth(.6, .35, slope));
        v.set([x, h, z, n[0], n[1], n[2], c[0], c[1], c[2]], k * 9);
      }
      const R = S - 1, idx = new Uint32Array(R * R * 6); let p = 0;
      for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) { const k = j * S + i; idx.set([k, k + S, k + 1, k + 1, k + S, k + S + 1], p); p += 6; }
      tcount = idx.length;
      tprog = W.program(`
in vec3 aPos,aNor,aCol; out vec3 vW,vN,vC;
void main(){ vW=aPos; vN=aNor; vC=aCol; gl_Position=uVP*vec4(aPos,1); }`, `
in vec3 vW,vN,vC; out vec4 o;
void main(){
  vec3 n=normalize(vN);
  float br=vnoise(vec2(vW.x*.35+vW.z*.12,vW.z*1.1))*.5+fbm2(vW.xz*.06)*.7;
  vec3 c=vC*(.78+.38*br);
  float wet=smoothstep(1.2,.0,vW.y)*step(-.2,vW.y); c*=1.-wet*.35;
  c=shade(n,c);
  o=vec4(fogit(c,vW),1);
}`);
      const vb = W.buffer(v), ib = W.buffer(idx, gl.ELEMENT_ARRAY_BUFFER);
      tvao = W.vao(tprog, [{ name: 'aPos', buf: vb, size: 3, stride: 9, offset: 0 }, { name: 'aNor', buf: vb, size: 3, stride: 9, offset: 3 }, { name: 'aCol', buf: vb, size: 3, stride: 9, offset: 6 }], ib);

      // height texture for water depth
      hmTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, hmTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, S, S, 0, gl.RED, gl.FLOAT, hm);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      W.hmTex = hmTex;

      wprog = W.program(`
in vec2 aP; out vec3 vW; void main(){ vW=vec3(aP.x,0.,aP.y); gl_Position=uVP*vec4(vW,1); }`, `
uniform sampler2D uHM; uniform float uHS,uCell,uS; in vec3 vW; out vec4 o;
float wave(vec2 p){ float t=uTime; return vnoise(p*.11+vec2(t*.12,t*.07))+.55*vnoise(p*.31-vec2(t*.21,-t*.15))+.25*vnoise(p*.9+t*.3); }
void main(){
  vec2 uv=((vW.xz+uHS)/uCell+.5)/uS;
  float th=(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)?-60.:texture(uHM,uv).r;
  float depth=-th;
  vec2 p=vW.xz; float e=.5, w0=wave(p);
  float dist=length(vW-uCam), k=1.6*smoothstep(900.,60.,dist)+.2;
  vec3 n=normalize(vec3(-(wave(p+vec2(e,0))-w0)/e*k,1.,-(wave(p+vec2(0,e))-w0)/e*k));
  vec3 v=normalize(vW-uCam), r=reflect(v,n); r.y=abs(r.y)+.02;
  float fr=.03+.97*pow(1.-max(dot(-v,n),0.),5.);
  vec3 refl=sky(normalize(r));
  vec3 body=mix(vec3(.12,.42,.42),vec3(.015,.07,.11),smoothstep(0.,9.,depth))*(uSunCol*.45+uAmb*1.1);
  vec3 c=mix(body,refl,fr);
  c+=uSunCol*pow(max(dot(r,uSunDir),0.),220.)*3.;
  float foam=smoothstep(.9,.0,depth)*(.55+.45*sin(depth*9.-uTime*1.7+vnoise(p*.25)*7.));
  c=mix(c,(uSunCol+uAmb)*.95,foam*.55);
  float al=mix(.35,.94,smoothstep(.0,2.5,depth));
  o=vec4(fogit(c,vW),al);
}`);
      const Q = 9000, wb = W.buffer(new Float32Array([-Q, -Q, Q, -Q, Q, Q, -Q, -Q, Q, Q, -Q, Q]));
      wvao = W.vao(wprog, [{ name: 'aP', buf: wb, size: 2 }]);
    },
    opaque() { const gl = W.gl; tprog.use(); gl.bindVertexArray(tvao); gl.drawElements(gl.TRIANGLES, tcount, gl.UNSIGNED_INT, 0); },
    water() {
      const gl = W.gl, w = W.world; wprog.use();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, hmTex); gl.uniform1i(wprog.u.uHM, 0);
      gl.uniform1f(wprog.u.uHS, w.HS); gl.uniform1f(wprog.u.uCell, w.CELL); gl.uniform1f(wprog.u.uS, w.S);
      gl.bindVertexArray(wvao); gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
  };
})());

// ---------- flora ----------
W.systems.push((() => {
  const meshes = [];
  return {
    name: 'flora',
    init() {
      const f = W.world.flora, rnd = W.rng(W.world.seed.length * 7 + 3);
      const bark = [.32, .22, .16], barkL = [.5, .44, .4];
      // conifer
      const g1 = W.geo().cyl(.35, .22, 3, 5, bark);
      [[2.7, 4.6, 1.8, [.1, .28, .22]], [2.1, 4.1, 4.1, [.12, .32, .24]], [1.4, 3.5, 6.4, [.15, .36, .26]]].forEach(([r, h, y, c]) => g1.cyl(r, 0, h, 7, c, { y, caps: false }));
      g1.cyl(2.7, 2.7, .01, 7, [.08, .22, .18], { y: 1.8 });
      // broadleaf
      const g2 = W.geo().cyl(.65, .35, 5.5, 6, bark).cyl(.3, .1, 3, 4, bark, { y: 3.5, rz: .7 }).cyl(.3, .1, 3, 4, bark, { y: 3.8, rz: -.6, ry: 1 });
      [[0, 7.5, 0, 3.6], [2, 6.6, .6, 2.6], [-1.8, 6.8, -.8, 2.8], [.4, 6.2, 2, 2.4], [-.4, 9, -.3, 2.4]].forEach(([x, y, z, r], i) =>
        g2.blob(r, r * .8, r, [.24 + i * .02, .44 + i * .015, .17], { x, y, z, jitter: .18, rnd }));
      // elder (mystical, luminous)
      const g3 = W.geo().cyl(1.5, .7, 9, 7, barkL).cyl(.5, .2, 5, 5, barkL, { y: 7, rz: .8 }).cyl(.5, .2, 5, 5, barkL, { y: 7, rz: -.8, ry: 2 });
      [[0, 12, 0, 5.5], [3.5, 10.5, 1, 4], [-3.5, 10.8, -1, 4.2], [0, 10, 3.5, 3.6], [0, 14.5, 0, 3.6]].forEach(([x, y, z, r], i) =>
        g3.blob(r, r * .75, r, i % 2 ? [.35, .7, .75] : [.42, .5, .85], { x, y, z, jitter: .2, rnd, glow: .25 }));
      for (let i = 0; i < 9; i++) { const a = i * 2.4, rr = 3 + (i % 3) * 1.5; g3.blob(.3, .3, .3, [.9, .95, .6], { x: Math.cos(a) * rr, y: 7.5 + (i % 4), z: Math.sin(a) * rr, glow: 2.5 }); }
      // bush, rock
      const g4 = W.geo().blob(1.4, 1, 1.4, [.2, .4, .16], { y: .6, jitter: .2, rnd }).blob(1, .8, 1, [.25, .45, .18], { x: .9, y: .9, z: .3, jitter: .2, rnd });
      const g5 = W.geo().blob(1.4, .9, 1.2, [.5, .48, .5], { y: .3, jitter: .28, rnd });
      const add = (geo, list, wind, glow) => { const m = W.instanced(geo.build(), list.length || 1); for (const t of list) m.add({ ...t, wind, glow }); m.upload(); meshes.push(m); };
      add(g1, f.conifer, .025, 0); add(g2, f.broad, .035, 0); add(g3, f.elder, .015, 1); add(g4, f.bush, .06, 0); add(g5, f.rock, 0, 0);

      // living light: flowers glow at night, fireflies near trees and water, spirit motes round elder trees
      const P = W.particles;
      for (const fl of f.flower) { const c = [[1, .5, .8], [.6, .7, 1], [1, .9, .5], [.7, 1, .8]][fl.hue * 4 | 0]; P.add(fl.x, fl.y + .25, fl.z, .35, c[0], c[1], c[2], 0, fl.hue * 9); }
      const trees = f.broad.concat(f.conifer);
      for (let i = 0; i < 1800; i++) { const t = trees[rnd() * trees.length | 0]; if (!t) break; P.add(t.x + (rnd() - .5) * 14, t.y + 1 + rnd() * 3, t.z + (rnd() - .5) * 14, .4, .75, 1, .35, 1, rnd() * 9); }
      for (const t of f.elder) for (let i = 0; i < 40; i++) P.add(t.x + (rnd() - .5) * 16, t.y + rnd() * 6, t.z + (rnd() - .5) * 16, .5, .5, .9, 1, 3, rnd() * 9);
      for (let i = 0; i < 900; i++) P.add(rnd() * 60, rnd() * 60, rnd() * 60, .12, 1, .95, .8, 4, rnd() * 9);
    },
    opaque() { for (const m of meshes) m.draw(); },
  };
})());

// ---------- particles (additive glow sprites, motion computed on the GPU) ----------
// W.particles.add(x,y,z, size, r,g,b, type, phase) during init. Types:
//  0 static glow (flowers/crystals, brighter at night)   1 firefly (wander + blink, dusk/night)
//  2 rising lantern (festival, loops ~140 units up)      3 spirit mote (slow spiral rise)
//  4 ambient pollen (wraps around camera)                5 steady lamp (windows, torches)
//  6 drifting glow (wanders gently, always visible)
W.particles = (() => {
  const data = []; let prog, vao, count = 0;
  const sys = {
    add(x, y, z, size, r, g, b, type, phase) { data.push(x, y, z, size, r, g, b, type, phase || 0); return data.length / 9 - 1; },
    get count() { return data.length / 9; },
    build() {
      const gl = W.gl;
      prog = W.program(`
in vec4 aA,aB; in float aPh; uniform float uScreen,uDusk; out vec3 vC; out float vA;
void main(){
  vec3 p=aA.xyz; float t=uTime, ph=aPh, ty=aB.w, a=1., s=aA.w;
  if(ty<.5){ a=.25+uNight*1.2+.1*sin(t*2.+ph*7.); }
  else if(ty<1.5){ p+=vec3(sin(t*.37+ph*6.)*3.,sin(t*.9+ph*3.)*1.,cos(t*.31+ph*5.)*3.); a=pow(sin(t*1.7+ph*10.)*.5+.5,3.)*uDusk*1.6; }
  else if(ty<2.5){ float c=mod(t*1.6+ph*37.,150.); p.y+=c; p.x+=sin(t*.5+ph)*2.+c*.15; a=smoothstep(0.,8.,c)*smoothstep(150.,90.,c)*(.4+uDusk*2.2); }
  else if(ty<3.5){ float c=mod(t*.9+ph*5.,22.); p.y+=c; p.xz+=vec2(sin(t+ph*4.),cos(t*.8+ph*4.))*1.5; a=sin(c/22.*3.14)*(.35+uNight); }
  else if(ty<4.5){ p+=vec3(t*.9,sin(t*.4+ph)*1.5,t*.4); p=uCam+mod(p-uCam+30.,60.)-30.; a=(1.-length(p-uCam)/30.)*(.55-uNight*.35)*(.5+.5*sin(t+ph*5.)); }
  else if(ty<5.5){ a=.2+uNight*2.6+.1*sin(t*7.+ph*9.); }
  else { p+=vec3(sin(t*.2+ph*6.)*6.,sin(t*.5+ph*3.)*2.,cos(t*.17+ph*5.)*6.); a=.6+uNight*.6; }
  vec4 cp=uVP*vec4(p,1); gl_Position=cp;
  float d=max(cp.w,.1);
  gl_PointSize=clamp(s*uScreen/d,ty>1.5&&ty<2.5||ty>4.5&&ty<5.5?2.:0.,96.);
  float fd=1.-exp(-pow(d*uFogDen,1.35)*.8);
  vC=aB.rgb; vA=max(a,0.)*(1.-fd);
}`, `
in vec3 vC; in float vA; out vec4 o;
void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); if(r>1.) discard; float k=exp(-r*4.)+exp(-r*18.)*.8; o=vec4(vC*k*vA,1.); }`);
      const arr = new Float32Array(data); count = arr.length / 9;
      const b = W.buffer(arr);
      vao = W.vao(prog, [{ name: 'aA', buf: b, size: 4, stride: 9, offset: 0 }, { name: 'aB', buf: b, size: 4, stride: 9, offset: 4 }, { name: 'aPh', buf: b, size: 1, stride: 9, offset: 8 }]);
    },
    draw() {
      if (!count) return; const gl = W.gl; prog.use();
      gl.uniform1f(prog.u.uScreen, W.canvas.height * 0.9); gl.uniform1f(prog.u.uDusk, W.env.dusk);
      gl.bindVertexArray(vao); gl.drawArrays(gl.POINTS, 0, count);
    },
  };
  return sys;
})();
