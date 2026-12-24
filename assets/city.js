/* dobse.com — the 44 projects as one white model.
   Left to right is the year the work started; heights and floor counts are the real ones, massing is simplified.
   Sun and sky light on the ground are baked once by averaging many shadow maps, the way a render farm would. */
window.DCity = (() => {
  'use strict';
  const { M, clamp, mix, ramp, rng, norm, cross, sub, dot } = window.DGL;
  const U = 10, PITCH = 8.8, Y0 = 2004, YMID = 2014.4;      // metres per unit, units per year

  /* ---------- plans: closed outlines, counter-clockwise seen from above (x, z) ---------- */
  const rr = (w, d, r, seg = 4) => {
    const o = [], a = w / 2 - r, b = d / 2 - r;
    [[a, b, 0], [-a, b, 1], [-a, -b, 2], [a, -b, 3]].forEach(([cx, cz, q]) => {
      for (let i = 0; i <= seg; i++) { const t = (q + i / seg) * Math.PI / 2; o.push([cx + r * Math.cos(t), cz + r * Math.sin(t)]); }
    });
    return o;
  };
  const oval = (w, d, n = 36, p = 2) => Array.from({ length: n }, (_, i) => {
    const t = i / n * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t), k = 2 / p;
    return [w / 2 * Math.sign(c) * Math.pow(Math.abs(c), k), d / 2 * Math.sign(s) * Math.pow(Math.abs(s), k)];
  });
  const oct = (a, b, c) => [[a, b - c], [a - c, b], [-(a - c), b], [-a, b - c], [-a, -(b - c)], [-(a - c), -b], [a - c, -b], [a, -(b - c)]];
  // flats with balconies stepped back at the corners
  const notch = (w, d) => {
    const a = w / 2, b = d / 2, n = w * .17, m = d * .22;
    return [[a, b - m], [a - n, b - m], [a - n, b], [-(a - n), b], [-(a - n), b - m], [-a, b - m], [-a, -(b - m)], [-(a - n), -(b - m)], [-(a - n), -b], [a - n, -b], [a - n, -(b - m)], [a, -(b - m)]];
  };
  const tf = (pts, s = 1, rot = 0, ox = 0, oz = 0) => { const c = Math.cos(rot), q = Math.sin(rot); return pts.map(([x, z]) => [(x * c - z * q) * s + ox, (x * q + z * c) * s + oz]); };

  /* ---------- massing of each building: a list of lofts [[y, outline], …] ---------- */
  const SHAPES = {
    round: (h, w, d, r, t = 1) => [[[0, rr(w, d, r)], [h - 5, tf(rr(w, d, r), t)]], [[h - 5, tf(rr(w, d, r), .72 * t)], [h, tf(rr(w, d, r), .72 * t)]]],
    notch: (h, w, d) => [[[0, notch(w, d)], [h - 6, notch(w, d)]], [[h - 6, rr(w * .52, d * .56, 1, 1)], [h, rr(w * .52, d * .56, 1, 1)]]],
    oval: (h, w, d, t) => [[0, .3, .6, .82, 1].map((k, i) => [h * k, tf(oval(w, d, 36, 2.4), mix(1, t, [0, .1, .35, .68, 1][i]))])],
    neatt: h => [[[0, oct(24, 24, .6)], [h * .06, oct(23.6, 23.6, 1.4)], [h, oct(15.5, 15.5, 11.5)]]],
    bitexco: h => [
      [[0, .82], [.1, .9], [.22, .97], [.36, 1], [.5, .985], [.62, .93], [.73, .83], [.82, .7], [.9, .54], [.96, .4], [1, .3]].map(([k, s]) => [h * k, tf(oval(48, 36), s, 0, (1 - s) * 12)]),
      [[h * .724, tf(oval(12, 12), 1, 0, -20)], [h * .73, tf(oval(26, 26), 1, 0, -25)], [h * .738, tf(oval(26, 26), 1, 0, -25)]]
    ],
    steps: h => [[0, .33, 48, 34, 0], [.33, .6, 41, 34, 3.5], [.6, .83, 34, 30, 7], [.83, 1, 24, 25, 11]].map(([a, b, w, d, x]) => [[h * a, tf(rr(w, d, 5), 1, 0, x)], [h * b, tf(rr(w, d, 5), 1, 0, x)]]),
    gbc: h => [[[0, oct(31, 31, 6)], [h, oct(23, 23, 5)]]],
    ib: h => [[[0, rr(44, 28, 1.2, 2)], [h * .05, rr(47, 30, 1.2, 2)], [h - 16, rr(47, 30, 1.2, 2)], [h - 8, tf(rr(38, 28, 1.2, 2), 1, 0, 4), 9]]],
    kl118: h => {
      const r = 518;
      return [[[0, oct(37, 37, 9)], [r * .34, oct(35, 35, 20)], [r * .72, oct(28, 28, 13)], [r, oct(15, 15, 9)]], [[r, oct(7, 7, 3)], [r + 60, oct(3.6, 3.6, 1.5)], [h, oct(.5, .5, .2)]]];
    },
    vietin: h => [[[0, oct(28, 23, 2)], [h * .5, oct(24, 19, 5)], [h, oct(15, 12, 7)]], [[0, tf(oct(17, 15, 2), 1, 0, 40, -4)], [h * .7, tf(oct(10, 9, 3), 1, 0, 36, -4)]]],
    lot185: h => [[[0, rr(62, 32, 3)], [h * .62, rr(62, 32, 3)]], [[h * .62, tf(rr(52, 28, 3), 1, 0, -4)], [h * .88, tf(rr(52, 28, 3), 1, 0, -4)]], [[h * .88, tf(rr(36, 22, 3), 1, 0, -10)], [h, tf(rr(30, 18, 3), 1, 0, -12)]]],
    henderson: h => [[[0, .74], [.05, .78], [.1, .92], [.17, 1.02], [.35, 1.05], [.58, 1.02], [.76, .95], [.88, .84], [.95, .7], [1, .5]].map(([k, s]) => [h * k, tf(oval(44, 36, 40, 2.7), s, k * .22)])],
    busan: h => [Array.from({ length: 15 }, (_, i) => { const k = i / 14, s = 1.12 - .46 * Math.sin(Math.min(1, k / .62) * Math.PI / 2) + .36 * ramp(.46, .9, k) - .1 * ramp(.93, 1, k); return [h * k, tf(oval(40, 34, 40), s, k * 1.5)]; })]
  };

  /* ---------- meshes ---------- */
  // side walls plus a lid; edges sharper than about 35 degrees stay sharp
  function loft(sec, id, out, fh) {
    const n = sec[0][1].length, at = (i, j) => { const s = sec[i], p = s[1][((j % n) + n) % n], tilt = s[2] || 0; return [p[0] / U, (s[0] + (tilt ? tilt * p[0] / 20 : 0)) / U, p[1] / U]; };
    const face = (i, j) => { const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j); return norm(cross(sub(c, a), sub(b, d))); };
    let per = [0]; for (let j = 0; j < n; j++) { const a = at(0, j), b = at(0, j + 1); per.push(per[j] + Math.hypot(b[0] - a[0], b[2] - a[2])); }
    const put = (p, q, u, k) => { out.p.push(p[0], p[1], p[2]); out.n.push(q[0], q[1], q[2]); out.k.push(u, fh, id, k); };
    for (let i = 0; i < sec.length - 1; i++) for (let j = 0; j < n; j++) {
      const f = face(i, j), f0 = face(i, j - 1), f1 = face(i, j + 1);
      const na = dot(f, f0) > .8 ? norm([f[0] + f0[0], f[1] + f0[1], f[2] + f0[2]]) : f, nb = dot(f, f1) > .8 ? norm([f[0] + f1[0], f[1] + f1[1], f[2] + f1[2]]) : f;
      const A = at(i, j), B = at(i, j + 1), C = at(i + 1, j + 1), D = at(i + 1, j), ua = per[j], ub = per[j + 1];
      put(A, na, ua, 0); put(D, na, ua, 0); put(C, nb, ub, 0); put(A, na, ua, 0); put(C, nb, ub, 0); put(B, nb, ub, 0);
    }
    const t = sec.length - 1, c = [0, 0, 0];
    for (let j = 0; j < n; j++) { const a = at(t, j); c[0] += a[0] / n; c[1] += a[1] / n; c[2] += a[2] / n; }
    for (let j = 0; j < n; j++) { put(c, [0, 1, 0], 0, 1); put(at(t, j + 1), [0, 1, 0], 0, 1); put(at(t, j), [0, 1, 0], 0, 1); }
  }

  /* ---------- where everything stands ---------- */
  function layout(list) {
    const rand = rng(118), by = {};
    const B = list.map((p, i) => {
      // no published height: flats at their usual 3.2 m a floor, low halls at 5 m
      const y = parseInt(p.yr, 10), h = p.h || (p.fl ? p.fl * (p.fl > 9 ? 3.2 : 5) : 3);
      const b = { i, y, h, plan: !!p.plan, pad: !p.h && !p.fl, fl: p.fl || 1, p };
      (by[y] = by[y] || []).push(b);
      return b;
    });
    for (const y in by) {
      // low ones to the front, so nobody stands in anybody's light
      const g = by[y].sort((a, b) => a.h - b.h), n = g.length;
      g.forEach((b, k) => {
        b.x = (y - YMID) * PITCH + (n > 1 ? (k % 2 ? 1.75 : -1.75) : 0) + (rand() - .5) * .5;
        b.z = -k * 6.4 + Math.min(2, n - 1) * 2.4;
      });
    }
    return B;
  }

  const COM = `const int N=NN;uniform float uG[N];`;
  const DEPTH_VS = `in vec3 aP,aN;in vec4 aK;uniform mat4 uL;${COM}void main(){float g=uG[int(aK.z)];gl_Position=g<=0.?vec4(2.,2.,2.,1.):uL*vec4(aP.x,aP.y*g,aP.z,1.);}`;
  const DEPTH_FS = `void main(){}`;
  const BAKE_VS = `in vec3 aP;uniform vec4 uB;out vec3 vP;void main(){vP=aP;gl_Position=vec4((aP.x-uB.x)/uB.z,(aP.z-uB.y)/uB.w,0.,1.);}`;
  const BAKE_FS = `in vec3 vP;out vec4 o;uniform highp sampler2DShadow uSh;uniform mat4 uL;uniform vec4 uW;
    void main(){vec4 q=uL*vec4(vP,1.);vec3 s=q.xyz/q.w*.5+.5;float v=texture(uSh,vec3(s.xy,s.z-.0012));o=uW*v;}`;
  const GROUND_VS = `in vec3 aP;uniform mat4 uVP;out vec3 vP;void main(){vP=aP;gl_Position=uVP*vec4(aP,1.);}`;
  const GROUND_FS = `in vec3 vP;out vec4 o;uniform sampler2D uMap;uniform vec4 uB;uniform float uFront;uniform vec2 uFade;
    void main(){vec2 u=vec2((vP.x-uB.x)/uB.z,(vP.z-uB.y)/uB.w)*.5+.5;vec2 l=texture(uMap,u).rg;
      float a=1.-(.62*l.r+.38*l.g*l.g);a*=smoothstep(uFront+9.,uFront-5.,vP.x);
      a*=smoothstep(uFade.y,uFade.y-26.,vP.z)*smoothstep(-uFade.x,-uFade.x+34.,vP.z);
      a=clamp(a,0.,1.)*.78;o=vec4(vec3(.075,.150,.265)*a,a);}`;
  const MESH_VS = `in vec3 aP,aN;in vec4 aK;uniform mat4 uVP;out vec3 vP,vN;out vec2 vU;flat out vec3 vI;out float vS;${COM}uniform float uS[N];uniform float uPass;
    void main(){int i=int(aK.z);float g=uG[i];vP=vec3(aP.x,aP.y*g,aP.z);vN=aN;vU=vec2(aK.x,aP.y/aK.y);vI=vec3(aK.z,aK.w,g);vS=uS[i];
      bool skip=g<=0.||(uPass==1.&&vS>.001)||(uPass>1.&&vS<=.001);
      gl_Position=skip?vec4(2.,2.,2.,1.):uVP*vec4(vP,1.);}`;
  const MESH_FS = `in vec3 vP,vN;in vec2 vU;flat in vec3 vI;in float vS;out vec4 o;uniform highp sampler2DShadow uSh;uniform mat4 uL;uniform vec3 uSun,uEye;uniform float uGhost,uDim,uPass;uniform sampler2D uMap;uniform vec4 uB;
    float shade(vec3 p,vec3 n){vec4 q=uL*vec4(p+n*.16,1.);vec3 s=q.xyz*.5+.5;float v=0.;vec2 t=1.6/vec2(textureSize(uSh,0));
      for(int i=0;i<9;i++)v+=texture(uSh,vec3(s.xy+vec2(float(i%3)-1.,float(i/3)-1.)*t,s.z-.0011));return v/9.;}
    void main(){vec3 N=normalize(vN);float nl=max(dot(N,uSun),0.);float sun=nl>0.?nl*shade(vP,N):0.;
      float f=fract(vU.y),w=fwidth(vU.y);float line=smoothstep(w*.9,0.,min(f,1.-f)-.06);line=mix(line,.22,smoothstep(.30,.75,w));
      float mu=fwidth(vU.x);float m=abs(fract(vU.x/.42)-.5);float mul=smoothstep(.40,.46,m)*(1.-smoothstep(.10,.22,mu/.42));
      if(vI.y>.5){line=0.;mul=0.;}
      // the chosen building, seen through the ones standing in front of it
      if(uPass==2.){if(dot(N,uEye-vP)<=0.)discard;float a=(.40+.22*line)*vS*mix(.72,1.,nl);o=vec4(vec3(0.,.42,.78)*a,a);return;}
      vec2 u=vec2((vP.x+N.x*.7-uB.x)/uB.z,(vP.z+N.z*.7-uB.y)/uB.w)*.5+.5;float near=texture(uMap,u).g;
      float ao=mix(.42+.58*near,1.,smoothstep(0.,11.,vP.y));
      vec3 sky=mix(vec3(.60,.70,.82),vec3(.86,.92,1.),N.y*.5+.5)*ao;
      vec3 white=mix(vec3(.90,.92,.945),vec3(.012,.165,.530),vS);
      vec3 c=white*(sky*.62+vec3(1.,.955,.89)*sun*.74);
      c*=1.-line*mix(.20,.34,vS)-mul*.07;
      c+=vS*line*vec3(.10,.20,.30)*.35;
      vec3 V=normalize(uEye-vP);c+=vS*pow(1.-max(dot(N,V),0.),4.)*vec3(.25,.45,.65)*.5;
      c=mix(c,vec3(.80,.87,.93),uDim*(1.-vS)*.30);
      if(uGhost>.5){float e=max(line,mul*.0);float a=mix(.075,.42,e)*mix(1.,1.5,vS);vec3 g=mix(vec3(.10,.24,.42),vec3(0.,.162,.527),vS);if(vI.y>.5)a=.10;o=vec4(pow(g,vec3(1./2.2))*a,a);return;}
      o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);}`;
  const EDGE_VS = `in vec2 aQ;in vec3 iA,iB;uniform mat4 uVP;uniform vec2 uRes;uniform float uW,uGr;out float vA;
    void main(){vec4 a=uVP*vec4(iA.x,iA.y*uGr,iA.z,1.),b=uVP*vec4(iB.x,iB.y*uGr,iB.z,1.),c=mix(a,b,aQ.x);vec2 d=(b.xy/b.w-a.xy/a.w)*uRes;d/=max(length(d),1e-4);
      c.xy+=vec2(-d.y,d.x)*aQ.y*uW/uRes*c.w;vA=1.;gl_Position=c;}`;
  const EDGE_FS = `in float vA;out vec4 o;uniform vec4 uC;void main(){o=vec4(uC.rgb*uC.a,uC.a);}`;

  function create(canvas, list, opt = {}) {
    const ctx = window.DGL.open(canvas, true);
    if (!ctx) return null;
    const { gl, program, vao, target, bind } = ctx, small = !!opt.small;
    const B = layout(list), NB = B.length, inN = s => s.replace(/NN/g, String(NB));
    const P = {
      depth: program('depth', inN(DEPTH_VS), DEPTH_FS, ['aP', 'aN', 'aK']), bake: program('bake', BAKE_VS, BAKE_FS, ['aP']),
      ground: program('ground', GROUND_VS, GROUND_FS, ['aP']), mesh: program('mesh', inN(MESH_VS), MESH_FS, ['aP', 'aN', 'aK']),
      edge: program('edge', EDGE_VS, EDGE_FS, ['aQ', 'iA', 'iB'])
    };
    const solid = { p: [], n: [], k: [] }, ghost = { p: [], n: [], k: [] }, eA = [], eB = [];
    B.forEach(b => {
      const [type, ...a] = b.p.b, g = b.plan ? ghost : solid, from = g.p.length;
      const parts = b.pad ? [[[0, rr(a[0], a[1], a[2])], [2.4, rr(a[0], a[1], a[2])]]] : (b.p.h || b.fl > 9 ? SHAPES[type](b.h, ...a) : [[[0, rr(a[0], a[1], a[2])], [b.h, rr(a[0], a[1], a[2])]]]);
      parts.forEach(s => loft(s, b.i, g, b.h / b.fl / U));
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = from; i < g.p.length; i += 3) { x0 = Math.min(x0, g.p[i]); x1 = Math.max(x1, g.p[i]); z0 = Math.min(z0, g.p[i + 2]); z1 = Math.max(z1, g.p[i + 2]); g.p[i] += b.x; g.p[i + 2] += b.z; }
      b.box = [x0 + b.x, x1 + b.x, 0, b.h / U, z0 + b.z, z1 + b.z];
      b.cx = (b.box[0] + b.box[1]) / 2; b.top = [b.cx, b.h / U, (b.box[4] + b.box[5]) / 2];
      if (b.plan) { // edges of the unbuilt scheme
        const s = parts[0], n = s[0][1].length, q = (i, j) => { const o = s[i][1][j % n]; return [o[0] / U + b.x, s[i][0] / U, o[1] / U + b.z]; };
        for (let j = 0; j < n; j++) { eA.push(...q(0, j)); eB.push(...q(1, j)); eA.push(...q(0, j)); eB.push(...q(0, j + 1)); eA.push(...q(1, j)); eB.push(...q(1, j + 1)); }
        b.ghostId = b.i;
      }
    });
    const F = a => new Float32Array(a);
    const mesh = vao([[3, F(solid.p)], [3, F(solid.n)], [4, F(solid.k)]]), gmesh = vao([[3, F(ghost.p)], [3, F(ghost.n)], [4, F(ghost.k)]]);
    const edges = vao([[2, window.DGL.quad]], [[3, F(eA)], [3, F(eB)]]);
    const X0 = -112, X1 = 142, Z0 = -78, Z1 = 34, map4 = [(X0 + X1) / 2, (Z0 + Z1) / 2, (X1 - X0) / 2, (Z1 - Z0) / 2];
    const ground = vao([[3, F([X0, 0, Z0, X1, 0, Z1, X1, 0, Z0, X0, 0, Z0, X0, 0, Z1, X1, 0, Z1])]]);

    /* ---------- light ---------- */
    const SUN = norm([-.60, .74, .46]);
    const shadowMap = (w, h) => {
      const t = gl.createTexture(), f = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
      gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
      return { t, f, w, h };
    };
    // tightest box around the model as the light sees it
    const lightMatrix = d => {
      const c = [(X0 + X1) / 2, 20, (Z0 + Z1) / 2], up = Math.abs(d[1]) > .97 ? [0, 0, -1] : [0, 1, 0];
      const V = M.look([c[0] + d[0] * 300, c[1] + d[1] * 300, c[2] + d[2] * 300], c, up);
      let a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
      const eat = p => { const q = M.apply(V.m, p); for (let i = 0; i < 3; i++) { a[i] = Math.min(a[i], q[i]); b[i] = Math.max(b[i], q[i]); } };
      B.forEach(({ box: k }) => { for (let i = 0; i < 8; i++) eat([k[i & 1], k[2 + (i >> 1 & 1)], k[4 + (i >> 2 & 1)]]); });
      const e = 1.5; return M.mul(M.ortho(a[0] - e, b[0] + e, a[1] - e, b[1] + e, -b[2] - 220, -a[2] + 260), V.m);
    };
    const ONE = new Float32Array(NB).fill(1), grow = new Float32Array(NB), sel = new Float32Array(NB);
    const drawDepth = (sm, L, g) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sm.f); gl.viewport(0, 0, sm.w, sm.h); gl.colorMask(false, false, false, false);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); P.depth.use({ uL: L, uG: g }); mesh.draw(); gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true);
    };
    const light = target(small ? 1280 : 2048, small ? 640 : 1024), temp = shadowMap(1536, 768);
    const NS = 22, NA = small ? 48 : 120;
    let baked = 0;
    const bakeStep = k => { // k light directions at a time, so the page never stalls
      gl.disable(gl.SCISSOR_TEST);
      if (!baked) { ctx.to(light); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
      const G = Math.PI * (3 - Math.sqrt(5));
      for (; k-- && baked < NS + NA; baked++) {
        let d;
        if (baked < NS) { const r = .045 * Math.sqrt((baked + .5) / NS), t = baked * G, a = norm(cross(SUN, [0, 1, 0])), b = cross(SUN, a); d = norm(SUN.map((v, i) => v + r * (Math.cos(t) * a[i] + Math.sin(t) * b[i]))); }
        else { const j = baked - NS, s = (j + .5) / NA, r = Math.sqrt(s) * .985, t = j * G; d = norm([r * Math.cos(t), Math.sqrt(1 - r * r), r * Math.sin(t)]); }
        const L = lightMatrix(d);
        drawDepth(temp, L, ONE);
        ctx.to(light); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); bind(temp.t, 0);
        P.bake.use({ uSh: 0, uL: L, uB: map4, uW: baked < NS ? [1 / NS, 0, 0, 1] : [0, 1 / NA, 0, 1] }); ground.draw();
      }
      gl.disable(gl.BLEND);
      return baked >= NS + NA;
    };
    const sunMap = shadowMap(small ? 2048 : 3072, small ? 1024 : 1536), sunL = lightMatrix(SUN);
    let sunFor = '';

    /* ---------- picture ---------- */
    let W = 0, H = 0, dpr = 1, view = null;
    const resize = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return false;
      dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt((small ? 1.8e6 : 3.6e6) / (w * h)));
      const a = Math.round(w * dpr), b = Math.round(h * dpr);
      if (a !== W || b !== H) { W = a; H = b; canvas.width = a; canvas.height = b; }
      return true;
    };
    const FOV = 15 * Math.PI / 180, TH = Math.tan(FOV / 2);
    // cam: x centre, fit = units of height in the frame, base = where the ground line sits (0 bottom … 1 top), eye height, az
    const render = (cam, front) => {
      if (!resize()) return;
      const dist = cam.fit / 2 / TH, asp = W / H, mid = cam.fit * (.5 - cam.base);
      const eye = [cam.x + Math.sin(cam.az) * dist, cam.eye, Math.cos(cam.az) * dist];
      const V = M.look(eye, [cam.x, cam.eye, 0]), VP = M.mul(M.persp(FOV, asp, dist * .4, dist * 2.2, 0, (cam.eye - mid) / (cam.fit / 2)), V.m);
      view = { VP, V, eye, asp, sy: (cam.eye - mid) / (cam.fit / 2) };
      const key = grow.join();
      if (key !== sunFor) { drawDepth(sunMap, sunL, grow); sunFor = key; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
      bind(light.t, 0); bind(sunMap.t, 1);
      P.ground.use({ uVP: VP, uMap: 0, uB: map4, uFront: front, uFade: [76, 34] }); ground.draw();
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
      const u = { uVP: VP, uG: grow, uS: sel, uSh: 1, uL: sunL, uSun: SUN, uEye: eye, uMap: 0, uB: map4, uGhost: 0, uDim: cam.dim || 0 };
      P.mesh.use({ ...u, uPass: 1 }); mesh.draw();
      gl.enable(gl.BLEND); gl.depthMask(false); gl.depthFunc(gl.GREATER);
      P.mesh.use({ uPass: 2 }); mesh.draw();
      gl.disable(gl.BLEND); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
      P.mesh.use({ uPass: 3 }); mesh.draw();
      gl.enable(gl.BLEND); gl.depthMask(false);
      P.mesh.use({ uGhost: 1, uPass: 0 }); gmesh.draw();
      const gb = B.find(b => b.plan);
      if (gb) { const s = sel[gb.i], c = [mix(.20, 0, s), mix(.38, .44, s), mix(.56, .753, s), mix(.55, 1, s)]; P.edge.use({ uVP: VP, uRes: [W, H], uW: mix(1.1, 1.7, s) * dpr, uGr: grow[gb.i], uC: c }); edges.draw(); }
      gl.depthMask(true); gl.disable(gl.BLEND);
    };
    const project = p => { if (!view) return null; const q = M.apply(view.VP, p); return [(q[0] / q[3] * .5 + .5) * canvas.clientWidth, (.5 - q[1] / q[3] * .5) * canvas.clientHeight]; };
    // building under a point given in CSS pixels inside the canvas
    const pick = (px, py, slack = .5) => {
      if (!view) return -1;
      const nx = (px / canvas.clientWidth * 2 - 1) * view.asp * TH, ny = (1 - py / canvas.clientHeight * 2 - view.sy) * TH, { x, y, z } = view.V;
      const d = [0, 1, 2].map(i => x[i] * nx + y[i] * ny - z[i]), e = view.eye;
      let best = -1, near = 1e9;
      B.forEach(b => {
        const k = b.box; let lo = 0, hi = 1e9;
        for (const [i, a, c] of [[0, k[0] - slack, k[1] + slack], [1, -1, k[3] + slack], [2, k[4] - slack, k[5] + slack]]) { const u = (a - e[i]) / d[i], v = (c - e[i]) / d[i]; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); }
        if (lo < hi && lo < near) { near = lo; best = b.i; }
      });
      return best;
    };
    return { gl, B, render, project, pick, bakeStep, grow, sel, resize, yearX: y => (y - YMID) * PITCH, total: NS + NA };
  }
  return { create, PITCH, YMID };
})();
