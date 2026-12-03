'use strict';
// ============================================================
// Post-processing: MSAA HDR scene -> bloom chain + sun shafts ->
// soft filmic shoulder, colour grade, vignette, grain.
// Falls back to direct rendering if float targets are unavailable.
// ============================================================
W.post = (() => {
  let gl, fmt, samples, w = 0, h = 0, msFB, sceneFB, sceneTex, levels = [], raysFB, raysTex, pDown, pUp, pRays, pComp;
  const LV = 5;
  const VS = `out vec2 vUV; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUV=p; gl_Position=vec4(p*2.-1.,0,1);}`;
  const tex = (tw, th) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, tw, th);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w: tw, h: th };
  };
  const free = () => {
    for (const o of [sceneTex, raysTex, ...levels]) if (o) { gl.deleteTexture(o.t); gl.deleteFramebuffer(o.f); }
    if (msFB) { gl.deleteFramebuffer(msFB.f); gl.deleteRenderbuffer(msFB.c); gl.deleteRenderbuffer(msFB.d); }
    levels = [];
  };
  const alloc = () => {
    free(); w = W.canvas.width; h = W.canvas.height;
    const f = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    msFB = { f, c, d };
    sceneTex = tex(w, h); sceneFB = sceneTex.f;
    let lw = w, lh = h; for (let i = 0; i < LV; i++) { lw = Math.max(1, lw >> 1); lh = Math.max(1, lh >> 1); levels.push(tex(lw, lh)); }
    raysTex = tex(Math.max(1, w >> 2), Math.max(1, h >> 2)); raysFB = raysTex.f;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return ok;
  };
  const pass = (prog, target, srcs, setU) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null);
    gl.viewport(0, 0, target ? target.w : w, target ? target.h : h);
    prog.use();
    srcs.forEach((s, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, s.t); });
    setU && setU(prog.u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const P = {
    on: false,
    init() {
      gl = W.gl;
      const half = gl.getExtension('EXT_color_buffer_half_float'), full = gl.getExtension('EXT_color_buffer_float');
      fmt = (full || half) ? gl.RGBA16F : gl.RGBA8;
      const sm = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES);
      samples = Math.min(4, sm && sm.length ? sm[0] : 0);
      pDown = W.program(VS, `uniform sampler2D uT; uniform vec2 uPx; uniform float uTh; in vec2 vUV; out vec4 o;
void main(){ vec3 c=(texture(uT,vUV+uPx*vec2(-1,-1)).rgb+texture(uT,vUV+uPx*vec2(1,-1)).rgb+texture(uT,vUV+uPx*vec2(-1,1)).rgb+texture(uT,vUV+uPx*vec2(1,1)).rgb)*.25;
  if(uTh>0.){ float l=max(c.r,max(c.g,c.b)); float s=clamp(l-uTh+.25,0.,.5); s=s*s*2.; c*=max(s,l-uTh)/max(l,1e-4); }
  o=vec4(min(c,vec3(30.)),1); }`);
      pUp = W.program(VS, `uniform sampler2D uT; uniform vec2 uPx; in vec2 vUV; out vec4 o;
void main(){ vec3 c=texture(uT,vUV).rgb*4.;
  c+=(texture(uT,vUV+vec2(uPx.x,0)).rgb+texture(uT,vUV-vec2(uPx.x,0)).rgb+texture(uT,vUV+vec2(0,uPx.y)).rgb+texture(uT,vUV-vec2(0,uPx.y)).rgb)*2.;
  c+=texture(uT,vUV+uPx).rgb+texture(uT,vUV-uPx).rgb+texture(uT,vUV+vec2(uPx.x,-uPx.y)).rgb+texture(uT,vUV-vec2(uPx.x,-uPx.y)).rgb;
  o=vec4(c/16.,1); }`);
      pRays = W.program(VS, `uniform sampler2D uT; uniform vec2 uSun; uniform float uStr; in vec2 vUV; out vec4 o;
void main(){ vec2 d=(uSun-vUV)/40.; vec2 uv=vUV+d*hash12(gl_FragCoord.xy); vec3 a=vec3(0); float wt=1.;
  for(int i=0;i<40;i++){ a+=texture(uT,uv).rgb*wt; wt*=.955; uv+=d; }
  o=vec4(a/40.*uStr,1); }`);
      pComp = W.program(VS, `uniform sampler2D uS,uB,uR; uniform float uBloom; in vec2 vUV; out vec4 o;
void main(){
  vec3 c=texture(uS,vUV).rgb*1.06+texture(uB,vUV).rgb*uBloom+texture(uR,vUV).rgb;
  const float a=.72; vec3 hi=a+(1.-a)*(1.-exp(-(c-a)/(1.-a)));
  c=mix(c,hi,step(a,c));
  float l=dot(c,vec3(.299,.587,.114));
  c=mix(vec3(l),c,1.1);
  c*=mix(vec3(.93,.96,1.07),vec3(1.05,1.,.93),smoothstep(.05,.75,l));
  vec2 q=vUV-.5; c*=1.-dot(q,q)*.42;
  c+=(hash12(gl_FragCoord.xy+fract(uTime*7.)*311.)-.5)*.022;
  o=vec4(c,1); }`);
      P.on = alloc();
      if (!P.on) { console.warn('Post-processing unavailable; rendering directly.'); free(); }
    },
    begin() {
      if (W.canvas.width !== w || W.canvas.height !== h) alloc();
      gl.bindFramebuffer(gl.FRAMEBUFFER, msFB.f); gl.viewport(0, 0, w, h);
    },
    end() {
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(false); gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msFB.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sceneFB);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      // bloom downsample (first level applies the bright threshold)
      let src = sceneTex;
      levels.forEach((L, i) => { pass(pDown, L, [src], u => { gl.uniform1i(u.uT, 0); gl.uniform2f(u.uPx, 1 / src.w, 1 / src.h); gl.uniform1f(u.uTh, i ? 0 : 0.8); }); src = L; });
      // sun shafts from the bright pass
      const e = W.env, s = e.sun, cam = e.cam, vp = e.vp, X = cam[0] + s[0] * 1000, Y = cam[1] + s[1] * 1000, Z = cam[2] + s[2] * 1000;
      const cx = vp[0] * X + vp[4] * Y + vp[8] * Z + vp[12], cy = vp[1] * X + vp[5] * Y + vp[9] * Z + vp[13], cw = vp[3] * X + vp[7] * Y + vp[11] * Z + vp[15];
      const sx = cx / cw * .5 + .5, sy = cy / cw * .5 + .5;
      const str = cw > 0 ? (1 - e.night) * W.smooth(1.3, 0.3, Math.hypot(sx - .5, sy - .5)) * W.smooth(-0.08, 0.04, e.elev) * 0.55 : 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, raysFB); gl.viewport(0, 0, raysTex.w, raysTex.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      if (str > 0.01) pass(pRays, raysTex, [levels[0]], u => { gl.uniform1i(u.uT, 0); gl.uniform2f(u.uSun, sx, sy); gl.uniform1f(u.uStr, str); });
      // bloom upsample, accumulating into each larger level
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = LV - 1; i > 0; i--) { const S = levels[i]; pass(pUp, levels[i - 1], [S], u => { gl.uniform1i(u.uT, 0); gl.uniform2f(u.uPx, 1 / S.w, 1 / S.h); }); }
      gl.disable(gl.BLEND);
      pass(pComp, null, [sceneTex, levels[0], raysTex], u => { gl.uniform1i(u.uS, 0); gl.uniform1i(u.uB, 1); gl.uniform1i(u.uR, 2); gl.uniform1f(u.uBloom, 0.45); });
      gl.depthMask(true); gl.activeTexture(gl.TEXTURE0);
    },
  };
  return P;
})();
