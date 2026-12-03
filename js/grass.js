'use strict';
// ============================================================
// Grass: GPU-instanced, wind-swept meadow around the camera.
// Blades live on a camera-snapped grid (gl_InstanceID -> cell), are
// jittered by a per-cell hash so they stay put as you move, sit on
// the heightmap texture, and fade out at the radius edge.
// ============================================================
W.systems.push((() => {
  const G = 256, SP = 0.42, RAD = 52;  // 65k blades, ~107 units across
  let prog, vao, n;
  return {
    name: 'grass',
    init() {
      // one tapered blade: 2 quads + tip, aB = (side -1..1, height 0..1)
      const B = [-1, 0, 1, 0, -1, .45, 1, 0, 1, .45, -1, .45, -1, .45, 1, .45, -1, .8, 1, .45, 1, .8, -1, .8, -1, .8, 1, .8, 0, 1];
      n = B.length / 2;
      prog = W.program(`
uniform sampler2D uHM; uniform float uHS,uCell,uS,uSp,uG,uR;
in vec2 aB; out vec3 vW,vC; out float vT,vG;
float H(vec2 p){ return texture(uHM,((p+uHS)/uCell+.5)/uS).r; }
void main(){
  float id=float(gl_InstanceID);
  vec2 cell=floor(uCam.xz/uSp)+vec2(mod(id,uG),floor(id/uG))-uG*.5;
  float r1=hash12(cell),r2=hash12(cell+71.3),r3=hash12(cell*1.7+5.1);
  vec2 p=(cell+vec2(r1,r2))*uSp;
  float h=H(p),e=uCell;
  float sl=length(vec2(H(p+vec2(e,0))-H(p-vec2(e,0)),H(p+vec2(0,e))-H(p-vec2(0,e))))/(2.*e);
  float d=length(p-uCam.xz);
  float ht=(.5+r3*.9)*smoothstep(uR,uR*.55,d)*smoothstep(1.5,3.,h)*smoothstep(.7,.42,sl)*smoothstep(210.,180.,h);
  ht*=smoothstep(-.05,.35,vnoise(p*.045))*(.7+.6*vnoise(p*.21));
  if(ht<.02){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float t=aB.y;
  // rolling gusts sweep across the field
  float gw=smoothstep(.38,.78,fbm2(p*.022-vec2(uTime*.33,uTime*.13)));
  float bend=(.22+gw*1.15+.12*sin(uTime*2.3+r2*6.3))*t*t;
  float a=r1*6.283; vec2 sd=vec2(cos(a),sin(a));
  vec3 w=vec3(p.x,h-.08,p.y);
  w.xz+=sd*aB.x*.12*(1.-t*.85)*(.6+r3*.6);
  w.y+=t*ht*(1.-bend*.25);
  w.xz+=(normalize(vec2(1.,.4))*bend*.65+sd.yx*(r2-.5)*.3*t)*ht;
  // meadow palette, darker roots, rare flower tips
  float m=vnoise(p*.012);
  vec3 c=mix(vec3(.16,.38,.13),vec3(.42,.52,.18),smoothstep(.45,.9,m));
  c=mix(c,vec3(.12,.33,.25),smoothstep(.6,.9,vnoise(p*.03+9.))*.5);
  if(r3>.955&&t>.75) c=mix(vec3(.95,.55,.8),vec3(.7,.6,1.),r1);
  vC=c*(.45+.55*t)*(1.+gw*.25*t); vT=t; vG=gw; vW=w;
  gl_Position=uVP*vec4(w,1);
}`, `
in vec3 vW,vC; in float vT,vG; out vec4 o;
void main(){
  vec3 c=shade(vec3(0,1,0),vC);
  vec3 v=normalize(vW-uCam);
  float back=pow(max(dot(v,uSunDir),0.),3.)*vT;           // backlit translucency
  c+=uSunCol*vC*back*1.6+uSunCol*vG*vT*.05;
  c+=vC*uNight*vT*.08;
  o=vec4(fogit(c,vW),1);
}`);
      vao = W.vao(prog, [{ name: 'aB', buf: W.buffer(new Float32Array(B)), size: 2 }]);
    },
    opaque() {
      const gl = W.gl, w = W.world, u = prog.u; prog.use();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, W.hmTex); gl.uniform1i(u.uHM, 0);
      gl.uniform1f(u.uHS, w.HS); gl.uniform1f(u.uCell, w.CELL); gl.uniform1f(u.uS, w.S);
      gl.uniform1f(u.uSp, SP); gl.uniform1f(u.uG, G); gl.uniform1f(u.uR, RAD);
      gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, n, G * G);
    },
  };
})());
