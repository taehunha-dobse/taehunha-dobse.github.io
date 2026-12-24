/* dobse.com — small WebGL2 helpers shared by the two 3D scenes. No libraries. */
window.DGL = (() => {
  'use strict';

  /* ---------- vectors and matrices (column-major, right-handed, y up) ---------- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const M = {
    // sx, sy move the picture inside the frame like a shift lens, so verticals stay vertical
    persp(fovy, aspect, near, far, sx = 0, sy = 0) {
      const f = 1 / Math.tan(fovy / 2), d = 1 / (near - far);
      return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, -sx, -sy, (far + near) * d, -1, 0, 0, 2 * far * near * d, 0]);
    },
    ortho(l, r, b, t, n, f) {
      return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0,
        -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]);
    },
    look(eye, at, up = [0, 1, 0]) {
      const z = norm(sub(eye, at)), x = norm(cross(up, z)), y = cross(z, x);
      return { m: new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]), x, y, z };
    },
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    apply(m, p) {
      const o = [0, 0, 0, 0];
      for (let r = 0; r < 4; r++) o[r] = m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
      return o;
    }
  };

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const ramp = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  // '#rrggbb' to linear light, optionally scaled
  const lin = (hex, k = 1) => [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return (c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4)) * k;
  });
  const rng = seed => () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* ---------- context ---------- */
  // plain: draw straight to an antialiased, see-through canvas instead of going through post()
  function open(canvas, plain) {
    const gl = canvas.getContext('webgl2', { antialias: !!plain, alpha: !!plain, depth: !!plain, stencil: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    if (!hdr) return null;
    const FMT = gl.RGBA16F;
    const smp = gl.getInternalformatParameter(gl.RENDERBUFFER, FMT, gl.SAMPLES);
    const maxS = smp && smp.length ? smp[0] : 0;

    const shader = (type, src, name) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp int;\n' + src);
      gl.compileShader(s);
      return s;
    };
    // everything is submitted here and only checked at first use, so the driver can compile the lot side by side
    const program = (name, vs, fs, attribs) => {
      const p = gl.createProgram(), sh = [shader(gl.VERTEX_SHADER, vs, name + '.vs'), shader(gl.FRAGMENT_SHADER, fs, name + '.fs')];
      sh.forEach(s => gl.attachShader(p, s));
      (attribs || []).forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      let u = null;
      const init = () => {
      u = {};
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(name + ': ' + (gl.getProgramInfoLog(p) || '') + sh.map(s => gl.getShaderInfoLog(s) || '').join(' '));
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) {
        const a = gl.getActiveUniform(p, i), key = a.name.replace(/\[0\]$/, '');
        const loc = gl.getUniformLocation(p, a.name);
        u[key] = { [gl.FLOAT]: a.size > 1 ? v => gl.uniform1fv(loc, v) : v => gl.uniform1f(loc, v), [gl.FLOAT_VEC2]: v => gl.uniform2fv(loc, v), [gl.FLOAT_VEC3]: v => gl.uniform3fv(loc, v),
          [gl.FLOAT_VEC4]: v => gl.uniform4fv(loc, v), [gl.FLOAT_MAT4]: v => gl.uniformMatrix4fv(loc, false, v),
          [gl.SAMPLER_2D]: v => gl.uniform1i(loc, v), [gl.SAMPLER_2D_SHADOW]: v => gl.uniform1i(loc, v), [gl.INT]: v => gl.uniform1i(loc, v) }[a.type];
      }
      };
      return { p, ready: () => { if (!u) init(); }, use(...sets) { if (!u) init(); gl.useProgram(p); for (const s of sets) for (const k in s) if (u[k]) u[k](s[k]); return this; }, set(s) { for (const k in s) if (u[k]) u[k](s[k]); } };
    };

    // attributes: list of [size, data] per vertex, then per instance; interleaving is not worth it here
    const vao = (verts, insts, index) => {
      const a = gl.createVertexArray();
      gl.bindVertexArray(a);
      let i = 0;
      const add = (size, data, div) => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, data, div === 2 ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0);
        if (div) gl.vertexAttribDivisor(i, 1);
        i++;
        return b;
      };
      const vb = verts.map(([s, d]) => add(s, d, 0));
      const ib = (insts || []).map(([s, d, dyn]) => add(s, d, dyn ? 2 : 1));
      let count = verts.length ? verts[0][1].length / verts[0][0] : 0, idx = 0;
      if (index) {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
        count = index.length; idx = 1;
      }
      gl.bindVertexArray(null);
      const n = insts && insts.length ? insts[0][1].length / insts[0][0] : 0;
      return {
        a, vb, ib, count, n,
        draw(mode = gl.TRIANGLES, k = n) {
          gl.bindVertexArray(a);
          if (idx) { if (n) gl.drawElementsInstanced(mode, count, gl.UNSIGNED_SHORT, 0, k); else gl.drawElements(mode, count, gl.UNSIGNED_SHORT, 0); }
          else if (n) { if (k) gl.drawArraysInstanced(mode, 0, count, k); } else gl.drawArrays(mode, 0, count);
        },
        update(j, data) { gl.bindBuffer(gl.ARRAY_BUFFER, ib[j]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); }
      };
    };

    const tex = (w, h, filter = gl.LINEAR, fmt = FMT, f2 = gl.RGBA, type = gl.HALF_FLOAT) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const target = (w, h, depth) => {
      w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
      const t = tex(w, h), f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      let r = null;
      if (depth) {
        r = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, r);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r);
      }
      return { w, h, t, f, free() { gl.deleteTexture(t); gl.deleteFramebuffer(f); if (r) gl.deleteRenderbuffer(r); } };
    };
    // multisampled target that resolves into a texture
    const msaa = (w, h, samples) => {
      const out = target(w, h);
      const s = Math.min(samples, maxS), f = gl.createFramebuffer();
      const c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, c);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, FMT, out.w, out.h);
      gl.bindRenderbuffer(gl.RENDERBUFFER, d);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, gl.DEPTH_COMPONENT24, out.w, out.h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
      return {
        w: out.w, h: out.h, t: out.t, f,
        resolve() {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, out.f);
          gl.blitFramebuffer(0, 0, out.w, out.h, 0, 0, out.w, out.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        },
        free() { out.free(); gl.deleteFramebuffer(f); gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(d); }
      };
    };
    const to = t => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null);
      gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height);
    };
    const bind = (t, unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
    const empty = gl.createVertexArray();
    const full = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    return { gl, program, vao, target, msaa, to, bind, full, tex, maxS };
  }

  const FULL_VS = 'out vec2 vUv;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vUv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';

  /* ---------- bloom and final grade, used by both scenes ---------- */
  function post(ctx) {
    const { gl, program, target, to, bind, full } = ctx;
    const down = program('down', FULL_VS, `in vec2 vUv;out vec4 o;uniform sampler2D uTex;uniform vec2 uPix;uniform float uFirst;
      vec3 s(vec2 d){vec3 c=texture(uTex,vUv+d*uPix).rgb;return uFirst>.5?c/(1.+max(c.r,max(c.g,c.b))*.35):c;}
      void main(){vec3 c=s(vec2(0))*.25+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125
        +(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625;o=vec4(c,1.);}`);
    const up = program('up', FULL_VS, `in vec2 vUv;out vec4 o;uniform sampler2D uTex;uniform vec2 uPix;uniform float uK;
      void main(){vec3 c=texture(uTex,vUv).rgb*4.;for(int i=0;i<4;i++){vec2 a=vec2(i<2?-1.:1.,i%2==0?-1.:1.);c+=texture(uTex,vUv+a*uPix).rgb;
        c+=texture(uTex,vUv+vec2(i==0?-1.:i==1?1.:0.,i==2?-1.:i==3?1.:0.)*uPix).rgb*2.;}o=vec4(c/16.*uK,1.);}`);
    const blurP = program('blur', FULL_VS, `in vec2 vUv;out vec4 o;uniform sampler2D uTex;uniform vec2 uDir;
      void main(){vec3 c=texture(uTex,vUv).rgb*.1964;c+=(texture(uTex,vUv+uDir*1.4118).rgb+texture(uTex,vUv-uDir*1.4118).rgb)*.2969;
        c+=(texture(uTex,vUv+uDir*3.2941).rgb+texture(uTex,vUv-uDir*3.2941).rgb)*.0945;c+=(texture(uTex,vUv+uDir*5.1765).rgb+texture(uTex,vUv-uDir*5.1765).rgb)*.0104;o=vec4(c,1.);}`);
    const comp = program('comp', FULL_VS, `in vec2 vUv;out vec4 o;uniform sampler2D uTex,uBloom;uniform float uK,uExp,uGrain,uT,uVig,uSat,uCon;uniform vec2 uRes;
      float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      vec3 film(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      void main(){vec3 c=mix(texture(uTex,vUv).rgb,texture(uBloom,vUv).rgb,uK);
        vec2 q=vUv-.5;c*=1.-uVig*dot(q,q)*1.6;c=film(c*uExp);
        float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,uSat);c=pow(max(c,0.),vec3(1./2.2));c=mix(vec3(.5),c,uCon);
        c+=(h(gl_FragCoord.xy+fract(uT)*61.)-.5)*uGrain;o=vec4(c,1.);}`);
    let mips = [], ping = null;
    return {
      size(w, h) {
        mips.forEach(m => m.free());
        mips = [];
        let a = w / 2, b = h / 2;
        for (let i = 0; i < 6 && Math.min(a, b) > 8; i++) { mips.push(target(a, b)); a /= 2; b /= 2; }
      },
      // blur a target in place; widening rounds keep a large radius free of ghosting
      soften(t, r) {
        if (!ping || ping.w !== t.w || ping.h !== t.h) { if (ping) ping.free(); ping = target(t.w, t.h); }
        gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
        for (const k of [.55, .95, 1.5]) {
          to(ping); bind(t.t, 0); blurP.use({ uTex: 0, uDir: [r * k / t.w, 0] }); full();
          to(t); bind(ping.t, 0); blurP.use({ uTex: 0, uDir: [0, r * k / t.h] }); full();
        }
      },
      finish(src, g) {
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
        let from = src;
        mips.forEach((m, i) => { to(m); bind(from.t, 0); down.use({ uTex: 0, uPix: [1 / from.w, 1 / from.h], uFirst: i ? 0 : 1 }); full(); from = m; });
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = mips.length - 1; i > 0; i--) { to(mips[i - 1]); bind(mips[i].t, 0); up.use({ uTex: 0, uPix: [1 / mips[i].w, 1 / mips[i].h], uK: .85 }); full(); }
        gl.disable(gl.BLEND);
        to(null); bind(src.t, 0); bind(mips[0].t, 1);
        comp.use({ uTex: 0, uBloom: 1, uK: g.bloom, uExp: g.exposure, uGrain: g.grain, uT: g.t, uVig: g.vignette, uSat: g.sat, uCon: g.contrast, uRes: [src.w, src.h] });
        full();
      }
    };
  }

  // unit cube: 36 vertices with normals
  const cube = (() => {
    const p = [], n = [];
    const f = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
    for (const [N, U, V] of f) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      for (let i = 0; i < 3; i++) { p.push((N[i] + U[i] * a + V[i] * b) / 2); n.push(N[i]); }
    }
    return [new Float32Array(p), new Float32Array(n)];
  })();
  const quad = new Float32Array([0, -1, 1, -1, 1, 1, 0, -1, 1, 1, 0, 1]);

  return { M, open, post, cube, quad, FULL_VS, clamp, mix, mix3, ramp, lin, rng, sub, cross, dot, norm };
})();
