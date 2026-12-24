/* dobse.com — the opening scene: one 60-storey tower, drawn live.

   It goes up the way real ones do: the core runs ahead, columns and slabs follow, glass comes last.
   Setbacks leave the load off centre, so the frame ends up shorter than designed and leans.
   The movement follows the usual staged model (every new floor loads all the storeys below it)
   and is exaggerated so that it can be seen.

   As the page scrolls the same tower is analysed (colour = displacement), scanned (points) and put right. */
window.DTower = (() => {
  'use strict';
  const { M, cube, quad, FULL_VS, clamp, mix, mix3, ramp, lin, rng } = window.DGL;

  /* ---------- the building: 1 unit = 1 storey ---------- */
  const N = 60, LEAD = 5, LAG = 9;               // storeys; core ahead of the slabs; glass behind them
  const TIERS = [
    { top: 20, x0: -8.0, x1: 7, z0: -6.2, z1: 6.2, r: 1.7 },
    { top: 37, x0: -4.8, x1: 7, z0: -6.2, z1: 6.2, r: 1.7 },
    { top: 50, x0: -2.0, x1: 7, z0: -5.0, z1: 4.4, r: 1.7 },
    { top: 60, x0: 0.9, x1: 7, z0: -5.0, z1: 2.8, r: 1.6 }
  ];
  const CORE = { x: 3.9, z: -1.1, w: 3.5, d: 4.5 };
  const SV = 4.0, SH = 5.2, XC = 1.8;            // how far the finished top drops and drifts, in storeys
  const CV = SV / (N * (N + 1) / 2);
  const CB = SH / (N * (N + 1) / 2 * (2 * N / 3 + 1 / 3));
  const tri = (k, s) => k * (s + 1) - k * (k + 1) / 2;
  const step3 = (a, b, v) => ramp(a, b, v);
  // same as move() in the shaders
  const move = (y, st) => {
    const s = Math.max(st.s, .001), k = clamp(y, 0, s), t = tri(k, s);
    const hold = st.defo * step3(st.front - st.fixW, st.front, y);
    const turn = CB * t;
    return [(CB * k * (k + 1) / 2 * (s - k / 3 + 1 / 3) + turn * Math.max(y - s, 0)) * hold, CV * t * hold, turn * hold];
  };
  const bend = (p, st) => { const m = move(p[1], st); return [p[0] + m[0], p[1] - m[1] - m[2] * (p[0] - XC), p[2]]; };
  const MAXD = Math.hypot(SH, SV + CB * tri(N, N) * (7 - XC));

  const ring = (t, inset, seg) => {
    const r = Math.max(.3, t.r - inset), x0 = t.x0 + inset, x1 = t.x1 - inset, z0 = t.z0 + inset, z1 = t.z1 - inset, o = [];
    [[x1 - r, z1 - r], [x0 + r, z1 - r], [x0 + r, z0 + r], [x1 - r, z0 + r]].forEach(([cx, cz], q) => {
      for (let i = 0; i <= seg; i++) {
        const a = (q + i / seg) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
        o.push([cx + r * c, cz + r * s, c, s]);
      }
    });
    return o;
  };
  // the same outline cut into equal lengths of about `d`
  const modules = (t, inset, d) => {
    const R = ring(t, inset, 8), L = [0];
    for (let i = 1; i <= R.length; i++) { const a = R[i - 1], b = R[i % R.length]; L.push(L[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const tot = L[R.length], n = Math.round(tot / d), o = [];
    for (let j = 0, i = 1; j < n; j++) {
      const s = j / n * tot;
      while (L[i] < s) i++;
      const a = R[i - 1], b = R[i % R.length], u = (s - L[i - 1]) / (L[i] - L[i - 1] || 1);
      o.push([mix(a[0], b[0], u), mix(a[1], b[1], u)]);
    }
    return o;
  };
  const tierOf = k => TIERS.findIndex(t => k <= t.top);

  /* ---------- shaders ---------- */
  const COMMON = `
    uniform mat4 uVP;uniform vec3 uEye;uniform vec3 uAmp;uniform vec4 uScan;uniform vec2 uRes;
    uniform float uT,uS,uF,uFront,uFixW,uDefo,uMaxI,uSweep,uRise,uPx,uProj,uAna,uDay,uLit,uCoreTop;
    float hash(float n){return fract(sin(n*127.1+.7)*43758.5453);}
    float hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float tri(float k,float s){return k*(s+1.)-k*(k+1.)*.5;}
    vec3 move(float y){float s=max(uS,.001),k=clamp(y,0.,s),t=tri(k,s);
      vec3 m=vec3(uAmp.y*k*(k+1.)*.5*(s-k/3.+.33333),uAmp.x*t,uAmp.y*t);m.x+=m.z*max(y-s,0.);
      return m*uDefo*smoothstep(uFront-uFixW,uFront,y);}
    vec3 bend(vec3 p){vec3 m=move(p.y);return vec3(p.x+m.x,p.y-m.y-m.z*(p.x-uAmp.z),p.z);}
    float drift(vec3 p){vec3 m=move(p.y);return length(vec2(m.x,m.y+m.z*(p.x-uAmp.z)))*uMaxI;}
    float sweepAt(vec3 p){return (atan(p.z-uScan.y,p.x-uScan.x)-uScan.z)/(uScan.w-uScan.z);}
    vec3 heat(float v){v=clamp(v,0.,1.);
      vec3 a=vec3(.006,.100,.430),b=vec3(.013,.305,.720),c=vec3(.120,.640,.760),d=vec3(.840,.780,.260),e=vec3(1.,.400,.040),f=vec3(1.,.055,.018);
      return v<.2?mix(a,b,v/.2):v<.42?mix(b,c,(v-.2)/.22):v<.6?mix(c,d,(v-.42)/.18):v<.8?mix(d,e,(v-.6)/.2):mix(e,f,(v-.8)/.2);}`;
  const ENV = `
    uniform vec3 uSkyA,uSkyB,uSkyC,uGlow,uGlowD;
    vec3 skyc(vec3 d){float h=max(d.y,0.);
      vec3 c=mix(uSkyC,uSkyB,smoothstep(0.,.26,h));c=mix(c,uSkyA,smoothstep(.16,.85,h));
      float g=max(dot(normalize(d.xz+1e-5),uGlowD.xz),0.);
      c*=1.-.68*(1.-uDay)*pow(g,9.)*exp(-h*6.5);
      return c+uGlow*(.92*pow(g,30.)*exp(-h*17.)+.17*pow(g,7.)*exp(-h*11.));}`;
  const LAMP = `
    // light on a storey: work lamps where the floor is still open, scattered lights behind the glass
    float lampOf(float k,vec2 xz){float open=smoothstep(uF-1.,uF+.5,k);vec2 room=floor((xz+20.)/vec2(3.4,3.1));
      float r=hash2(vec2(k*1.31+room.x*7.7,room.y*3.9+floor(uT*.07+hash(k+room.x)*7.)));
      return mix(r<.38?.05:.25+.75*r,1.05+.35*r,open);}
    const vec3 WARM=vec3(1.,.745,.475);`;

  const SKY_FS = `in vec2 vUv;out vec4 o;uniform vec3 uR,uU,uFw;uniform vec2 uShift;uniform float uCT,uDay;${ENV}
    float h2(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
    float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*vn(p);p=mat2(.8,.6,-.6,.8)*p*2.03+vec2(17.1,9.2);a*=.5;}return s;}
    void main(){vec2 n=vUv*2.-1.-uShift;vec3 d=normalize(uFw+uR*n.x+uU*n.y);vec3 c=skyc(d);
      if(d.y>.004){vec2 q=d.xz/(d.y+.16);q=mat2(.92,.39,-.39,.92)*q;
        vec2 w=vec2(fbm(q*.7+3.1+uCT),fbm(q*.7+8.7));
        float v=fbm(q*vec2(.55,1.9)+w*.8+vec2(uCT*1.6,0.));v=smoothstep(.40,.86,v);
        float band=smoothstep(.0,.07,d.y)*smoothstep(.62,.12,d.y);
        float g=max(dot(normalize(d.xz),uGlowD.xz),0.);
        vec3 lit=uSkyC*.42+uGlow*.34*pow(g,20.)*exp(-d.y*8.)+uSkyB*.5;
        c=mix(c,mix(lit,vec3(1.02,1.,.98),uDay*.8),v*band*mix(.38,.34,uDay));}
      o=vec4(c,1.);}`;

  const GROUND_VS = `in vec3 aP;out vec3 vP;uniform mat4 uVP;void main(){vP=aP;gl_Position=uVP*vec4(aP,1.);}`;
  const FOG = `uniform float uFog;vec3 haze(vec3 c,vec3 p){vec3 v=p-uEye;float d=length(v);float f=1.-exp(-pow(d*uFog,1.5));
      vec3 h=normalize(vec3(v.x,max(v.y,0.)*.4+.004*d,v.z));return mix(c,skyc(h)*mix(.74,.94,uDay),f);}`;
  const GROUND_FS = `in vec3 vP;out vec4 o;uniform vec3 uEye;uniform float uDay,uCity;${ENV}${FOG}
    void main(){vec2 g=abs(fract(vP.xz/13.+.5)-.5)*13.;float st=min(g.x,g.y);
      vec3 c=mix(uSkyB*.05,vec3(.42,.45,.48),uDay);
      c+=vec3(1.,.60,.30)*exp(-st*st*.55)*.045*(1.-uDay)*uCity;
      o=vec4(haze(c,vP),1.);}`;
  const CITY_VS = `in vec3 aP,aN,iC,iD;uniform mat4 uVP;out vec3 vP,vN;out vec2 vW;flat out float vS;
    void main(){vec3 p=vec3(iC.x+aP.x*iD.x,(aP.y+.5)*iC.y,iC.z+aP.z*iD.y);vP=p;vN=aN;vS=iD.z;
      vW=vec2(abs(aN.x)>.5?aP.z*iD.y:aP.x*iD.x,p.y);gl_Position=uVP*vec4(p,1.);}`;
  const CITY_FS = `in vec3 vP,vN;in vec2 vW;flat in float vS;out vec4 o;uniform vec3 uEye;uniform float uDay,uCity;${ENV}${FOG}
    float hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){vec3 N=normalize(vN);
      vec3 c=mix(uSkyB,uSkyC,.3)*(.05+.05*vS)*(N.y>.5?1.5:.75+.5*max(dot(N,uGlowD),0.));
      c+=uGlow*max(dot(N,uGlowD),0.)*.05;
      vec3 day=mix(vec3(.50,.55,.60),vec3(.80,.82,.83),vS)*(N.y>.5?1.:.62+.42*max(dot(N,uGlowD),0.));
      if(N.y<.5){vec2 g=(vW+40.)*vec2(1.35,1.),id=floor(g),f=fract(g);float r=hash2(id+vS*91.7);
        float on=step(.74,r)*step(.18,f.x)*step(f.x,.86)*step(.26,f.y)*step(f.y,.80);
        float l=clamp(1.5-max(fwidth(g.x),fwidth(g.y))*1.6,0.,1.);
        float e=mix(.105,on,l)*(.25+.9*hash2(id*1.7+vS*3.))*smoothstep(14.,120.,length(uEye-vP));
        c+=mix(vec3(1.,.58,.27),vec3(.72,.86,1.),step(.70,hash2(id.yy+vS*7.3)))*e*uCity*1.05;
        day*=1.-.22*mix(.36,step(.18,f.x)*step(f.x,.86)*step(.26,f.y)*step(f.y,.80),l);}
      o=vec4(haze(mix(c,day,uDay),vP),1.);}`;
  const LIGHT_VS = `in vec4 iL;in vec4 iM;uniform mat4 uVP;uniform vec3 uEye;uniform float uT,uProj,uFog,uCity,uCT;out vec3 vC;
    void main(){vec3 p=iL.xyz;if(iM.w!=0.){float L=520.;if(iM.z>.5)p.x=mod(p.x+uT*iM.w+L*.5,L)-L*.5;else p.z=mod(p.z+uT*iM.w+L*.5,L)-L*.5;}
      float d=length(p-uEye);gl_Position=uVP*vec4(p,1.);gl_PointSize=clamp(iL.w*uProj/d,1.2,26.);
      vec3 c=iM.x<.5?vec3(1.,.56,.22):iM.x<1.5?vec3(1.,.93,.80):vec3(1.,.09,.05);
      vC=c*iM.y*uCity*exp(-pow(d*uFog*.82,1.5))*min(1.,iL.w*uProj/d/1.2);}`;
  const LIGHT_FS = `in vec3 vC;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;o=vec4(vC*smoothstep(1.,.55,r),0.);}`;

  const BACK_FS = `in vec2 vUv;out vec4 o;uniform sampler2D uTex;uniform float uStudio,uAsp;uniform vec2 uShift;
    void main(){vec3 c=texture(uTex,vUv).rgb;vec2 q=(vUv*2.-1.-vec2(uShift.x,-.05))*vec2(uAsp,1.);
      vec3 s=mix(vec3(.0105,.0290,.0560),vec3(.0016,.0036,.0082),smoothstep(.05,1.5,length(q*vec2(.62,1.))));
      o=vec4(mix(c,s,uStudio),1.);}`;

  const BOX_VS = `in vec3 aP,aN,iC,iD;in vec4 iK;out vec3 vP,vN,vO;out float vM,vH;flat out vec2 vK;${COMMON}
    void main(){float kind=iK.x,k=iK.y,g=1.;vec3 p;
      if(kind<.5)g=clamp(uS-k+1.9,0.,1.)*step(.02,uS);else if(kind<1.5)g=clamp(uCoreTop-k+1.,0.,1.);
      if(kind<1.5)p=vec3(iC.x+aP.x*iD.x,k-1.+(aP.y+.5)*g,iC.z+aP.z*iD.z);
      else{g=iK.z;p=vec3(iC.x+aP.x*iD.x,uCoreTop+iC.y+aP.y*iD.y,iC.z+aP.z*iD.z);g=step(.001,uAcs);}
      vO=p;vH=aP.y+.5;vM=drift(p);vK=vec2(kind,k);vN=aN;vP=bend(p);
      gl_Position=g<=0.?vec4(2.,2.,2.,1.):uVP*vec4(vP,1.);}`.replace('uniform mat4 uVP;', 'uniform float uAcs;uniform mat4 uVP;');
  const GONE = `bool gone(vec3 w,float y){return sweepAt(w)<uSweep&&y>uRise;}
    float lash(vec3 w,float y){return y>uRise?smoothstep(.035,.0,abs(sweepAt(w)-uSweep))*step(.001,uSweep)*step(uSweep,.999):0.;}
    float edge(float y){return smoothstep(.55,0.,abs(y-uRise))*step(0.,uRise);}`;
  const BOX_FS = `in vec3 vP,vN,vO;in float vM,vH;flat in vec2 vK;out vec4 o;${COMMON}${ENV}${LAMP}${GONE}
    void main(){if(gone(vP,vO.y))discard;
      vec3 N=normalize(vN),V=normalize(uEye-vP);float kind=vK.x,k=vK.y;
      float lamp=lampOf(k,vO.xz)*uLit*step(k,uS+1.);
      float up=N.y*.5+.5;vec3 amb=mix(uSkyC*.5,mix(uSkyB,uSkyA,.4),up);
      float open=smoothstep(uF-1.,uF+.5,k);
      vec3 alb=kind<.5?vec3(.30,.30,.30):kind<1.5?vec3(.36,.35,.34):vec3(.20,.24,.28);
      vec3 sun=uGlow*max(dot(N,uGlowD),0.);
      vec3 c=alb*(amb*(.35+.45*open)+sun*(.35+.4*open)*1.1);
      if(kind<1.5){vec2 in2=normalize(vec2(1.2,-.4)-vO.xz);float face=kind<.5?.10+.90*max(dot(N.xz,in2),0.):.85;
        c+=alb*WARM*lamp*(.22+.95*vH*vH)*face;}
      if(kind>.5&&kind<1.5){ // lift doors and pour joints on the core
        float t=abs(N.x)>.5?vO.z:vO.x;float a=abs(fract(t/1.05)-.5);
        c*=1.-.55*smoothstep(.20,.16,a)*smoothstep(.66,.62,vH)*step(k,uS);
        if(k>uS+.5)c+=alb*(vec3(1.,.86,.66)*uLit*.20);}
      if(kind>1.5){float t=abs(N.x)>.5?vO.z:vO.x;float s=smoothstep(.06,.03,abs(fract(t/.62)-.5));
        c=alb*(amb*.9+sun)*(1.-.45*s)+WARM*uLit*(.012+.75*smoothstep(.10,.0,vH)+.30*smoothstep(.94,1.,vH));}
      // analysis: colour is displacement, a light grid marks the mesh
      float nl=.42+.38*max(dot(N,normalize(vec3(-.45,.55,.70))),0.)+.20*up;
      vec3 a=heat(vM)*nl;
      if(kind>.5){float t=abs(N.x)>.5?vO.z:vO.x;float f=min(abs(fract(t+.5)-.5)/max(fwidth(t),1e-4),abs(fract(vO.y+.5)-.5)/max(fwidth(vO.y),1e-4));
        a=mix(a*.62,a*1.35,smoothstep(1.3,.3,f));}
      if(kind>1.5)discard;
      c=mix(c,a*1.15,uAna);
      c+=vec3(.55,.92,1.)*lash(vP,vO.y)*2.4+vec3(1.,.97,.9)*edge(vO.y)*.6;
      o=vec4(c,1.);}`.replace('if(kind>1.5)discard;', 'if(kind>1.5&&uAna>.5)discard;');

  const SLAB_VS = `in vec3 aP,aN;in vec2 iK;out vec3 vP,vN,vO;out float vM;flat out vec2 vK;${COMMON}
    void main(){float k=iK.x;vec3 p=vec3(aP.x,k+aP.y,aP.z);vO=p;vK=iK;vN=aN;vM=drift(p);vP=bend(p);
      gl_Position=uS<k-.05?vec4(2.,2.,2.,1.):uVP*vec4(vP,1.);}`;
  const SLAB_FS = `in vec3 vP,vN,vO;in float vM;flat in vec2 vK;out vec4 o;${COMMON}${ENV}${LAMP}${GONE}
    void main(){if(gone(vP,vO.y))discard;
      vec3 N=normalize(vN);float k=vK.x;vec3 c;float fresh=smoothstep(2.6,0.,uS-k)*step(uS,59.98);
      vec3 amb=mix(uSkyB,uSkyA,.4);bool deck=N.y>.5&&(vK.y>.5||k>uS-1.);
      if(N.y<-.5){float lamp=lampOf(k,vO.xz)*uLit;vec2 q=vO.xz/vec2(2.3,1.45);vec2 w=fwidth(q);
        float a=abs(fract(q.y)-.5),b=abs(fract(q.x)-.5);
        float s=smoothstep(.075+w.y,.045,a)*smoothstep(.40+w.x,.37,b);s=mix(s,.09,clamp(w.y*2.4,0.,1.));
        vec2 bay=abs(fract(vO.xz/vec2(4.6,2.9)+.5)-.5)*2.;float pool=.30+.70*(1.-smoothstep(.15,1.,max(bay.x,bay.y)));
        c=WARM*lamp*(.085*pool+2.3*s*(.35+.65*pool))+uSkyC*.015;
        c=mix(c,vec3(.10,.115,.13)+vec3(.5,.52,.5)*s*.35,uDay);}
      else if(deck){c=vec3(.36,.36,.35)*(amb*1.05+uGlow*.30*max(uGlowD.y,.12));
        if(vK.y<.5||uF<k)c+=vec3(.36,.35,.33)*WARM*uLit*.9*(.4+.6*hash2(floor(vO.xz*.6)));}
      else if(N.y>.5){float lamp=lampOf(k+1.,vO.xz)*uLit;c=vec3(.26,.25,.24)*(WARM*lamp*.62+amb*.10);c=mix(c,vec3(.16,.17,.18),uDay);}
      else{c=vec3(.40,.40,.39)*(mix(uSkyC,amb,.5)*.55+uGlow*max(dot(N,uGlowD),0.)*.7);c+=vec3(1.,.82,.58)*(fresh*1.1+.03)*uLit;}
      float nl=N.y<-.5?.26:N.y>.5?.62:1.05;
      vec3 h=heat(vM);
      c=mix(c,h*nl*(1.+fresh*.9)+vec3(.9,.95,1.)*fresh*(N.y>-.5&&N.y<.5?.5:0.),uAna);
      c+=vec3(.55,.92,1.)*lash(vP,vO.y)*2.4+vec3(1.,.97,.9)*edge(vO.y)*.6;
      o=vec4(c,1.);}`;

  // one quad per glazed panel: iA = two bottom corners (x,z,x,z), iK = storey, seed
  const GLASS_VS = `in vec2 aQ;in vec4 iA;in vec2 iK;out vec3 vP,vN;out vec2 vU,vPx;flat out vec2 vK;out float vG;${COMMON}
    void main(){float k=iK.x;float g=clamp((uF-k)*.8+1.-iK.y*1.3,0.,1.);
      vec2 xz=mix(iA.xy,iA.zw,aQ.x),t=normalize(iA.zw-iA.xy);vec3 n=vec3(t.y,0.,-t.x);
      float v=aQ.y*.5+.5;vec3 p=vec3(xz.x,k-1.+v,xz.y)+n*(1.-g)*(1.-g)*2.2;
      vU=vec2(aQ.x,v);vPx=vec2(length(iA.zw-iA.xy),1.);vK=iK;vN=n;vP=bend(p);vG=g;
      vec2 mid=(iA.xy+iA.zw)*.5;vec3 cP=bend(vec3(mid.x,k-.5,mid.y));
      gl_Position=(g<=0.||dot(n,uEye-cP)<0.)?vec4(2.,2.,2.,1.):uVP*vec4(vP,1.);}`;
  const GLASS_FS = `in vec3 vP,vN;in vec2 vU,vPx;flat in vec2 vK;in float vG;out vec4 o;${COMMON}${ENV}${GONE}
    void main(){float y0=vK.x-1.+vU.y;if(gone(vP,y0))discard;
      vec3 V=normalize(uEye-vP);float r1=hash(vK.y*91.+vK.x),r2=hash(vK.y*47.+vK.x*3.1),r3=hash(vK.y*13.+vK.x*7.7);
      // no two panels sit in quite the same plane, which is what makes real curtain wall shimmer
      vec3 n=normalize(vN+vec3(r1-.5,(r2-.5)*.7,r3-.5)*vec3(.045,.05,.045));
      vec3 R=reflect(-V,n);float hi=clamp(y0/60.,0.,1.);
      float fr=.04+.96*pow(1.-max(dot(n,V),0.),5.);
      vec3 sky=skyc(normalize(vec3(R.x,abs(R.y)+mix(.02,.10+.34*hi,uDay),R.z)));
      float k=mix(.17,.33,uDay)+fr*mix(.9,.45,uDay);
      vec3 c=sky*mix(vec3(1.),vec3(.74,.88,1.),uDay)*k*(1.+(r2-.5)*mix(.5,.13,uDay));
      // clouds drifting across the glass
      float cl=sin(R.x*7.+y0*.055+1.7)*sin(R.x*3.1-y0*.09+vP.x*.11);c*=1.+uDay*.38*cl;
      c*=mix(1.,mix(.50,1.,smoothstep(2.,26.,y0+r1*1.2)),uDay);
      c*=1.+uDay*.55*max(dot(n,uGlowD),0.);
      float glint=pow(max(dot(normalize(R.xz),normalize(uGlowD.xz)),0.),90.)*uDay;
      c+=uGlow*glint*(.10+.16*r3);
      float a=mix(.42,.90,uDay);
      float blind=step(.80,r1)*step(r3,vU.y*1.15+.15);
      c+=blind*mix(vec3(.010),vec3(.016,.019,.022),uDay);a=mix(a,mix(.66,.95,uDay),blind);
      // spandrel over the slab edge, then the frame
      float wy=max(fwidth(vU.y),1e-4),wx=max(fwidth(vU.x),1e-4);
      float sp=smoothstep(.20+wy,.20-wy,vU.y)+smoothstep(.95-wy,.95+wy,vU.y);
      c=mix(c,c*.70+mix(vec3(.004,.007,.012),vec3(.012,.016,.022),uDay),min(sp,1.));a=mix(a,.96,min(sp,1.));
      float mw=.045/vPx.x;float m=smoothstep(mw+wx,mw,min(vU.x,1.-vU.x));m*=clamp(.55/wx*.1,0.,1.);
      vec3 al=mix(uSkyB*.10+uSkyC*.03,vec3(.46,.50,.54)*(.34+1.25*max(dot(vN,uGlowD),0.)),uDay)+uGlow*.10*max(dot(vN,uGlowD),0.);
      c=mix(c,al,m*.85);a=mix(a,.96,m*.85);
      c+=vec3(1.,.97,.9)*edge(y0)*.8;
      o=vec4(c,a)*vG;}`;

  // room walls set back behind the glass, so finished storeys read as rooms and not as an empty frame
  const WALL_VS = `in vec2 aQ;in vec4 iA;in vec2 iK;out vec3 vP,vO;out float vV;flat out vec2 vK;${COMMON}
    void main(){float k=iK.x;vec2 xz=mix(iA.xy,iA.zw,aQ.x),t=normalize(iA.zw-iA.xy);vec3 n=vec3(t.y,0.,-t.x);
      vV=aQ.y*.5+.5;vO=vec3(xz.x,k-1.+vV,xz.y);vK=iK;vP=bend(vO);
      vec2 mid=(iA.xy+iA.zw)*.5;vec3 cP=bend(vec3(mid.x,k-.5,mid.y));
      gl_Position=(uF<k||dot(n,uEye-cP)<0.)?vec4(2.,2.,2.,1.):uVP*vec4(vP,1.);}`;
  const WALL_FS = `in vec3 vP,vO;in float vV;flat in vec2 vK;out vec4 o;${COMMON}${LAMP}${GONE}
    void main(){if(gone(vP,vO.y))discard;float lamp=lampOf(vK.x,vO.xz)*uLit*(.55+.45*hash(vK.y*53.+vK.x));
      vec3 c=mix(vec3(.46,.42,.37),vec3(.30,.32,.35),step(.7,hash(vK.y*17.+vK.x*2.3)))*WARM*lamp*(.55+1.5*vV*vV)+vec3(.0025,.0038,.0065);
      o=vec4(mix(c,vec3(.030,.036,.044),uDay),1.);}`;

  // lines: iA to iB, width in storeys (or in pixels when negative), w of iO: 1 = moves with the frame
  const LINE_VS = `in vec2 aQ;in vec3 iA,iB;in vec4 iC;in vec2 iO;out vec4 vC;out vec2 vW;${COMMON}
    void main(){vec3 A=iA,B=iB;if(iO.y>.5){A=bend(A);B=bend(B);}
      vec4 a=uVP*vec4(A,1.),b=uVP*vec4(B,1.),c=mix(a,b,aQ.x);
      vec2 d=(b.xy/b.w-a.xy/a.w)*uRes;d/=max(length(d),1e-4);
      float w=iO.x<0.?-iO.x*uPx:iO.x*uProj/c.w;float al=min(1.,w);w=max(w,1.)*.5;
      vec2 q=vec2(-d.y,d.x)*aQ.y*(w+.8)+d*(aQ.x*2.-1.)*w*.5;
      c.xy+=q/uRes*2.*c.w;c.z-=.0006*c.w*step(iO.x,0.);gl_Position=c;vC=vec4(iC.rgb,iC.a*al);vW=vec2(aQ.y*(w+.8),w);}`;
  const LINE_FS = `in vec4 vC;in vec2 vW;out vec4 o;uniform float uA;void main(){float a=smoothstep(vW.y+.8,vW.y-.3,abs(vW.x))*vC.a*uA;o=vec4(vC.rgb*a,a);}`;

  const PT_VS = `in vec3 iP;in vec4 iN;out vec4 vC;${COMMON}
    void main(){vec3 w=bend(iP);float sw=sweepAt(w);
      float on=step(sw,uSweep)*step(uRise,iP.y)*step(.001,uSweep);
      vec3 n=vec3(iN.x,iN.y,iN.z),L=vec3(uScan.x,1.4,uScan.y)-w;
      float seen=step(0.,dot(n,L)+.02*length(L)*(iN.w-.5));
      vec4 c=uVP*vec4(w,1.);float hot=exp(-max(uSweep-sw,0.)*26.);
      float lum=.30+.75*iN.w*iN.w;
      vec3 h=mix(heat(drift(iP)),vec3(.72,.88,1.),.30);
      vC=vec4(h*lum*(1.1+hot*3.)+vec3(.35,.75,1.)*hot*.8,1.);
      gl_Position=on*seen<.5?vec4(2.,2.,2.,1.):c;
      gl_PointSize=clamp((.12+.07*iN.w)*uProj/c.w,1.35*uPx,3.4*uPx)*(1.+hot*.7);}`;
  const PT_FS = `in vec4 vC;out vec4 o;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;o=vec4(vC.rgb,1.);}`;

  const FAN_VS = `in vec4 aV;out float vA;uniform mat4 uVP;void main(){vA=aV.w;gl_Position=uVP*vec4(aV.xyz,1.);}`;
  const FAN_FS = `in float vA;out vec4 o;uniform float uA;void main(){o=vec4(vec3(.10,.50,.85)*vA*uA,0.);}`;

  /* ---------- light of the day ---------- */
  const SKY = {
    dusk: { a: lin('#030915'), b: lin('#0d2a50'), c: lin('#4c7ca8', .72), glow: lin('#ff9a55', .74), gd: [.52, .10, -.85] },
    dark: { a: lin('#03070e'), b: lin('#071323'), c: lin('#0c1f36'), glow: [0, 0, 0], gd: [.62, .10, -.78] },
    dawn: { a: lin('#1f5fa8', 1.0), b: lin('#7fb4e0', 1.25), c: lin('#f3f6f8', 2.0), glow: lin('#ffd3a0', 1.15), gd: [.62, .30, .72] }
  };
  const blend = (a, b, t) => ({ a: mix3(a.a, b.a, t), b: mix3(a.b, b.b, t), c: mix3(a.c, b.c, t), glow: mix3(a.glow, b.glow, t), gd: window.DGL.norm(mix3(a.gd, b.gd, t)) });

  /* ---------- scene ---------- */
  function create(canvas, opt = {}) {
    const ctx = window.DGL.open(canvas);
    if (!ctx) return null;
    const { gl, program, vao, target, msaa, to, bind, full } = ctx;
    const small = !!opt.small;
    const rand = rng(20040614);

    const P = {
      sky: program('sky', FULL_VS, SKY_FS), ground: program('ground', GROUND_VS, GROUND_FS, ['aP']),
      city: program('city', CITY_VS, CITY_FS, ['aP', 'aN', 'iC', 'iD']), light: program('light', LIGHT_VS, LIGHT_FS, ['iL', 'iM']),
      back: program('back', FULL_VS, BACK_FS), box: program('box', BOX_VS, BOX_FS, ['aP', 'aN', 'iC', 'iD', 'iK']),
      slab: program('slab', SLAB_VS, SLAB_FS, ['aP', 'aN', 'iK']), glass: program('glass', GLASS_VS, GLASS_FS, ['aQ', 'iA', 'iK']), wall: program('wall', WALL_VS, WALL_FS, ['aQ', 'iA', 'iK']),
      line: program('line', LINE_VS, LINE_FS, ['aQ', 'iA', 'iB', 'iC', 'iO']), pt: program('pt', PT_VS, PT_FS, ['iP', 'iN']),
      fan: program('fan', FAN_VS, FAN_FS, ['aV'])
    };
    const post = window.DGL.post(ctx);
    const F = a => new Float32Array(a);

    /* columns: the grid of every tier runs down to the ground */
    const cols = [];
    for (let i = TIERS.length - 1; i >= 0; i--) {
      for (const [x, z] of modules(TIERS[i], .75, 2.35)) {
        if (cols.every(c => Math.hypot(c[0] - x, c[1] - z) > 1.25)) cols.push([x, z, TIERS[i].top]);
      }
    }
    const bC = [], bD = [], bK = [];
    for (const [x, z, top] of cols) for (let k = 1; k <= top; k++) {
      const w = mix(.42, .24, k / N);
      bC.push(x, 0, z); bD.push(w, 1, w); bK.push(0, k, 0, 0);
    }
    for (let k = 1; k <= N; k++) { bC.push(CORE.x, 0, CORE.z); bD.push(CORE.w, 1, CORE.d); bK.push(1, k, 0, 0); }
    // climbing formwork around the core head
    const fw = CORE.w + .9, fd = CORE.d + .9;
    [[0, fd / 2, fw, .07], [0, -fd / 2, fw, .07], [fw / 2, 0, .07, fd], [-fw / 2, 0, .07, fd]].forEach(([x, z, w, d]) => {
      bC.push(CORE.x + x, -.75, CORE.z + z); bD.push(w, 2.5, d); bK.push(2, 0, 1, 0);
    });
    bC.push(CORE.x, .42, CORE.z); bD.push(fw, .10, fd); bK.push(2, 0, 1, 0);
    const boxes = vao([[3, cube[0]], [3, cube[1]]], [[3, F(bC)], [3, F(bD)], [4, F(bK)]]);

    /* slabs, one mesh per tier */
    const TH = .17;
    const slabs = TIERS.map((t, i) => {
      const R = ring(t, .04, 6), p = [], n = [], cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2;
      R.forEach((a, j) => {
        const b = R[(j + 1) % R.length];
        p.push(cx, 0, cz, b[0], 0, b[1], a[0], 0, a[1]); n.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
        p.push(cx, -TH, cz, a[0], -TH, a[1], b[0], -TH, b[1]); n.push(0, -1, 0, 0, -1, 0, 0, -1, 0);
        p.push(a[0], -TH, a[1], b[0], -TH, b[1], b[0], 0, b[1], a[0], -TH, a[1], b[0], 0, b[1], a[0], 0, a[1]);
        n.push(a[2], 0, a[3], b[2], 0, b[3], b[2], 0, b[3], a[2], 0, a[3], b[2], 0, b[3], a[2], 0, a[3]);
      });
      const k = [];
      for (let f = i ? TIERS[i - 1].top + 1 : 1; f <= t.top; f++) k.push(f, f === t.top ? 1 : 0);
      return vao([[3, F(p)], [3, F(n)]], [[2, F(k)]]);
    });

    /* curtain wall */
    const gA = [], gK = [];
    TIERS.forEach((t, i) => {
      const m = modules(t, -.07, .82);
      for (let k = i ? TIERS[i - 1].top + 1 : 1; k <= t.top; k++) m.forEach((a, j) => {
        const b = m[(j + 1) % m.length];
        gA.push(a[0], a[1], b[0], b[1]); gK.push(k, rand());
      });
    });
    const glass = vao([[2, quad]], [[4, F(gA)], [2, F(gK)]]);
    const wA = [], wK = [];
    TIERS.slice(0, 3).forEach((t, i) => {
      const m = modules(t, 2.5, 1.5);
      for (let k = i ? TIERS[i - 1].top + 1 : 1; k <= t.top; k++) m.forEach((a, j) => { const b = m[(j + 1) % m.length]; wA.push(a[0], a[1], b[0], b[1]); wK.push(k, rand()); });
    });
    const walls = vao([[2, quad]], [[4, F(wA)], [2, F(wK)]]);

    /* lines: outline as designed, undeformed mesh for the analysis view */
    const lines = list => {
      const A = [], B = [], C = [], O = [];
      list.forEach(([a, b, c, w, mv]) => { A.push(...a); B.push(...b); C.push(...c); O.push(w, mv ? 1 : 0); });
      return vao([[2, quad]], [[3, F(A)], [3, F(B)], [4, F(C)], [2, F(O)]]);
    };
    const white = [.80, .90, 1, 1], ghostL = [], meshL = [];
    const loop = (out, t, y, c, w) => { const R = ring(t, 0, 5); R.forEach((a, i) => { const b = R[(i + 1) % R.length]; out.push([[a[0], y, a[1]], [b[0], y, b[1]], c, w]); }); };
    TIERS.forEach((t, i) => {
      const lo = i ? TIERS[i - 1].top : 0;
      loop(ghostL, t, t.top, white, -.85);
      if (i) loop(ghostL, t, lo, [.80, .90, 1, .6], -.8);
      const R = ring(t, 0, 2);
      [1, 4, 7, 10].forEach(j => ghostL.push([[R[j][0], lo, R[j][1]], [R[j][0], t.top, R[j][1]], white, -.85]));
      for (let y = lo + 2; y < t.top; y += 2) loop(meshL, t, y, [.62, .74, .88, .5], -.8);
    });
    cols.forEach(([x, z, top]) => meshL.push([[x, 0, z], [x, top, z], [.62, .74, .88, .4], -.8]));
    const ghost = lines(ghostL), mesh = lines(meshL);

    /* tower crane: rebuilt every frame because it slews and rides on the moving top */
    const CR = 190;
    const craneBuf = { A: new Float32Array(CR * 3), B: new Float32Array(CR * 3), C: new Float32Array(CR * 4), O: new Float32Array(CR * 2) };
    const crane = vao([[2, quad]], [[3, craneBuf.A, 1], [3, craneBuf.B, 1], [4, craneBuf.C, 1], [2, craneBuf.O, 1]]);
    let craneTip = null;
    const buildCrane = (st, t, light) => {
      let n = 0;
      const base = [CORE.x - .6, st.core + .3, CORE.z - .7], b0 = bend(base, st), turn = move(base[1], st)[2];
      const sl = st.slew, cs = Math.cos(sl), sn = Math.sin(sl), luff = st.luff;
      // local frame: along the jib, up, across; tipped with the top of the tower
      const at = (u, v, w) => { const x = u * cs - w * sn, z = u * sn + w * cs; return [b0[0] + x + v * turn, b0[1] + v - x * turn, b0[2] + z]; };
      const put = (a, b, w, c = [.40, .21, .055], k = 1) => {
        if (n >= CR) return;
        craneBuf.A.set(a, n * 3); craneBuf.B.set(b, n * 3); craneBuf.C.set([c[0] * light * k, c[1] * light * k, c[2] * light * k, 1], n * 4); craneBuf.O.set([w, 0], n * 2); n++;
      };
      const Hm = 6.4, r = .24;
      for (const [u, w] of [[r, r], [r, -r], [-r, r], [-r, -r]]) put(at(u, 0, w), at(u, Hm, w), .075);
      for (let i = 0; i < 9; i++) { const a = i / 9 * Hm, b = (i + 1) / 9 * Hm, s = i % 2 ? 1 : -1; for (const w of [r, -r]) put(at(-r * s, a, w), at(r * s, b, w), .05); for (const u of [r, -r]) put(at(u, a, r * s), at(u, b, -r * s), .05); }
      // luffing jib: three chords and lacing
      const L = 11.5, ca = Math.cos(luff), sa = Math.sin(luff);
      const J = (d, h, w) => at(.35 + d * ca - h * sa, Hm + .35 + d * sa + h * ca, w);
      const taper = d => .30 * Math.min(1, .35 + d / 2.2, .25 + (L - d) / 2.4);
      for (let i = 0; i < 14; i++) {
        const d = i / 14 * L, e = (i + 1) / 14 * L, m = (d + e) / 2, q = taper(d), p = taper(e), h = .42 * (q / .3), g = .42 * (p / .3), hm = .42 * (taper(m) / .3);
        put(J(d, 0, q), J(e, 0, p), .06); put(J(d, 0, -q), J(e, 0, -p), .06); put(J(d, h, 0), J(e, g, 0), .06);
        put(J(d, 0, q), J(m, hm, 0), .04); put(J(m, hm, 0), J(e, 0, p), .04); put(J(d, 0, -q), J(m, hm, 0), .04); put(J(d, 0, q), J(e, 0, -p), .04);
      }
      // machinery deck, counterweight, A-frame, ropes
      put(at(-3.1, Hm + .2, 0), at(.6, Hm + .2, 0), .42, [.26, .15, .05]);
      put(at(-3.1, Hm - .05, 0), at(-2.1, Hm - .05, 0), .95, [.20, .21, .22]);
      put(at(.1, Hm + .3, .3), at(-1.5, Hm + 3.1, 0), .08); put(at(-2.6, Hm + .3, 0), at(-1.5, Hm + 3.1, 0), .08);
      put(at(-1.5, Hm + 3.1, 0), J(L * .93, .1, 0), .03, [.42, .46, .50], .8);
      const tip = J(L, .05, 0), hook = [tip[0], tip[1] - st.rope, tip[2]];
      put(tip, hook, .03, [.42, .46, .50], .8);
      const sw = st.slew * 1.7;
      put([hook[0] - .9 * Math.cos(sw), hook[1] - .55, hook[2] - .9 * Math.sin(sw)], [hook[0] + .9 * Math.cos(sw), hook[1] - .55, hook[2] + .9 * Math.sin(sw)], .16, [.42, .40, .38]);
      put(hook, [hook[0] - .8 * Math.cos(sw), hook[1] - .5, hook[2] - .8 * Math.sin(sw)], .025, [.42, .46, .5], .8);
      put(hook, [hook[0] + .8 * Math.cos(sw), hook[1] - .5, hook[2] + .8 * Math.sin(sw)], .025, [.42, .46, .5], .8);
      craneTip = [tip, at(-1.5, Hm + 3.1, 0)];
      crane.update(0, craneBuf.A); crane.update(1, craneBuf.B); crane.update(2, craneBuf.C); crane.update(3, craneBuf.O);
      return n;
    };

    /* aircraft warning lights, drawn as points in the light pass of the front picture */
    const beaconL = new Float32Array(8), beaconM = new Float32Array(8);
    const beacons = vao([], [[4, beaconL, 1], [4, beaconM, 1]]);

    /* point cloud on the frame: slab edges, soffits, columns, core */
    const NP = small ? 70000 : 190000, pP = new Float32Array(NP * 3), pN = new Float32Array(NP * 4);
    {
      const edges = TIERS.map(t => modules(t, .04, .25));
      const wts = TIERS.map((t, i) => (t.top - (i ? TIERS[i - 1].top : 0)) * edges[i].length), W = wts.reduce((a, b) => a + b);
      const pick = () => { let r = rand() * W, i = 0; while (i < 3 && r > wts[i]) r -= wts[i++]; return i; };
      for (let i = 0; i < NP; i++) {
        const r = rand(); let p, n;
        const ti = pick(), t = TIERS[ti], lo = ti ? TIERS[ti - 1].top : 0, k = lo + 1 + Math.floor(rand() * (t.top - lo)), e = edges[ti];
        if (r < .46) {
          const j = Math.floor(rand() * e.length), a = e[j], b = e[(j + 1) % e.length], u = rand(), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          p = [mix(a[0], b[0], u), k - rand() * TH, mix(a[1], b[1], u)]; n = [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l];
        } else if (r < .60) {
          const j = Math.floor(rand() * e.length), a = e[j], q = rand() * .55;
          p = [mix(a[0], CORE.x, q), k - TH, mix(a[1], CORE.z, q)]; n = [0, -1, 0];
        } else if (r < .86) {
          const c = cols[Math.floor(rand() * cols.length)], y = rand() * c[2], w = mix(.42, .24, y / N) / 2, q = Math.floor(rand() * 4), u = (rand() * 2 - 1) * w;
          n = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]][q]; p = [c[0] + (n[0] ? n[0] * w : u), y, c[1] + (n[2] ? n[2] * w : u)];
        } else {
          const q = Math.floor(rand() * 4); n = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]][q];
          p = [CORE.x + (n[0] ? n[0] * CORE.w / 2 : (rand() - .5) * CORE.w), rand() * N, CORE.z + (n[2] ? n[2] * CORE.d / 2 : (rand() - .5) * CORE.d)];
        }
        const j = .02;
        pP.set([p[0] + (rand() - .5) * j, p[1] + (rand() - .5) * j, p[2] + (rand() - .5) * j], i * 3);
        pN.set([n[0], n[1], n[2], rand()], i * 4);
      }
    }
    const cloud = vao([[3, pP], [4, pN]]);
    const fanData = new Float32Array(12), fan = (() => {
      const a = gl.createVertexArray(), b = gl.createBuffer();
      gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, fanData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
      return { a, b };
    })();
    const RAY = 150, rayBuf = { A: new Float32Array(RAY * 3), B: new Float32Array(RAY * 3), C: new Float32Array(RAY * 4), O: new Float32Array(RAY * 2) };
    const rays = vao([[2, quad]], [[3, rayBuf.A, 1], [3, rayBuf.B, 1], [4, rayBuf.C, 1], [2, rayBuf.O, 1]]);
    const SCAN = [27, 25];
    const angTo = (x, z) => Math.atan2(z - SCAN[1], x - SCAN[0]);
    const scan = [SCAN[0], SCAN[1], angTo(13, -7), angTo(-7, 7)];

    // where the vertical scan plane at angle a meets the building, level by level
    const buildRays = (st, a, k) => {
      let n = 0;
      const put = (A, B, c, w) => { if (n >= RAY) return; rayBuf.A.set(A, n * 3); rayBuf.B.set(B, n * 3); rayBuf.C.set(c, n * 4); rayBuf.O.set([w, 0], n * 2); n++; };
      const dx = Math.cos(a), dz = Math.sin(a), eye = [SCAN[0], 1.5, SCAN[1]];
      const hit = y => {
        const t = TIERS[tierOf(Math.min(Math.max(y, .01), N))], m = move(y, st);
        let lo = -1e9, hi = 1e9;
        for (const [o, d, p, q] of [[SCAN[0], dx, t.x0 + m[0], t.x1 + m[0]], [SCAN[1], dz, t.z0, t.z1]]) { const u = (p - o) / d, v = (q - o) / d; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); }
        return lo < hi ? lo : 0;
      };
      let prev = null;
      for (let i = 0; i <= 60; i++) {
        const y = i, r = hit(y), m = move(y, st), p = [SCAN[0] + dx * (r || 44), y - m[1], SCAN[1] + dz * (r || 44)];
        if (r && i % 2 === 0) { const f = .5 + .5 * Math.sin(st.t * 9 + i * 1.9); put(eye, p, [.16, .62, 1, (.16 + .16 * f) * k], -.7); }
        if (r && prev && Math.abs(prev[3] - r) < 3) put(prev[4], p, [.62, .92, 1, k], -2);
        prev = r ? [0, 0, 0, r, p] : null;
      }
      return n;
    };
    const buildScanner = k => {
      const c = [.55, .68, .80, k], e = [SCAN[0], 1.35, SCAN[1]], out = [];
      [[.55, .25], [-.5, .35], [0, -.6]].forEach(([x, z]) => out.push([e, [SCAN[0] + x, 0, SCAN[1] + z], c, .07]));
      out.push([[SCAN[0] - .3, 1.65, SCAN[1]], [SCAN[0] + .3, 1.65, SCAN[1]], c, .62]);
      return out;
    };
    const scanner = lines(buildScanner(1));

    /* the city: a plain street grid, kept low between the camera and the tower */
    const cC = [], cD = [], lL = [], lM = [], CELL = 13, R = small ? 24 : 34;
    for (let i = -R; i < R; i++) for (let j = -R; j < 12; j++) {
      const x = (i + .5) * CELL, z = (j + .5) * CELL, d = Math.hypot(x, z);
      if (d < 22 || d > R * CELL) continue;
      const toCam = Math.max(0, (x * -.5 + z * .87)), side = Math.abs(x * .87 + z * .5);
      let cap = 16;
      if (toCam > 0 && side < 70) cap = Math.max(1.2, 6 - toCam * .035);
      if (toCam > 0 && side < 34 && toCam < 200) cap = Math.max(.9, 2.2 - toCam * .012);
      const parts = rand() < .45 ? 2 : 1;
      for (let q = 0; q < parts; q++) {
        const w = mix(4, 9, rand()) / (parts > 1 ? 1.55 : 1), dd = mix(4, 9, rand());
        let h = 2 + Math.pow(rand(), 2.6) * 15 + (d > 120 && rand() < .07 ? 8 + rand() * 14 : 0);
        h = Math.min(h, cap + rand());
        cC.push(x + (parts > 1 ? (q ? 2.5 : -2.5) : (rand() - .5) * 2), h, z + (rand() - .5) * 2); cD.push(w, dd, rand());
      }
    }
    for (let i = -R; i <= R; i++) {
      const s = i * CELL;
      for (let u = -R * CELL; u < R * CELL; u += small ? 9 : 5.5) {
        const e = .3 + rand() * .7, z = Math.min(u, 150);
        if (u < 150 && Math.hypot(s, u) > 15) { lL.push(s + 1.1, 1.5, z, .30); lM.push(0, e, 0, 0); }
        if (s < 150 && Math.hypot(s, u) > 15) { lL.push(u, 1.5, s + 1.1, .30); lM.push(0, e, 0, 0); }
      }
      const cars = small ? 4 : 9;
      if (s < 120) for (let c = 0; c < cars; c++) {
        const dir = rand() < .5 ? 1 : -1, v = (3 + rand() * 3) * dir, u = (rand() - .5) * 520;
        lL.push(s + dir * .5, .35, u, .22); lM.push(dir > 0 ? 1 : 2, .9, 0, v);
        lL.push(u, .35, s + dir * .5, .22); lM.push(dir > 0 ? 1 : 2, .9, 1, v);
      }
    }
    const city = vao([[3, cube[0]], [3, cube[1]]], [[3, F(cC)], [3, F(cD)]]);
    const lights = vao([], [[4, F(lL)], [4, F(lM)]]);
    const G0 = 900, ground = vao([[3, F([-G0, 0, -G0, G0, 0, -G0, G0, 0, G0, -G0, 0, -G0, G0, 0, G0, -G0, 0, G0])]]);
    const pointsOf = v => { gl.bindVertexArray(v.a); };
    // lights have no per-vertex data, so they are drawn as plain points
    [lights, beacons].forEach(v => { gl.bindVertexArray(v.a); gl.vertexAttribDivisor(0, 0); gl.vertexAttribDivisor(1, 0); gl.bindVertexArray(null); });

    /* ---------- size ---------- */
    let W = 0, H = 0, dpr = 1, main = null, far = null, quality = opt.quality || 1;
    const resize = () => {
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      if (!cw || !ch) return false;
      let k = Math.min(window.devicePixelRatio || 1, small ? 3 : 2) * quality;
      const cap = small ? 1.5e6 : 3.1e6;
      k = Math.min(k, Math.sqrt(cap * quality / (cw * ch)));
      const w = Math.max(2, Math.round(cw * k)), h = Math.max(2, Math.round(ch * k));
      if (w === W && h === H) return true;
      W = w; H = h; dpr = k;
      canvas.width = w; canvas.height = h;
      if (main) { main.free(); far.free(); }
      main = msaa(w, h, 4);
      far = target(w / 2, h / 2, true);
      post.size(w, h);
      return true;
    };

    /* ---------- one frame ---------- */
    const FOV = 24 * Math.PI / 180;
    let view = null;
    const render = st => {
      if (!resize()) return;
      const asp = W / H, c = st.cam, dist = c.fit / 2 / Math.tan(FOV / 2);
      // the lens looks level and is shifted up, as architectural photographers do, so plumb lines stay plumb
      const eye = [c.x + Math.sin(c.az) * dist, c.eye, Math.cos(c.az) * dist], at = [c.x, c.eye, 0];
      const sx = c.cx, sy = (c.eye - c.mid) / (c.fit / 2);
      const V = M.look(eye, at), Pm = M.persp(FOV, asp, dist * .12, 1500, sx, sy), VP = M.mul(Pm, V.m), th = Math.tan(FOV / 2);
      view = { VP, asp };
      const sky = st.sky, proj = H / 2 / th;
      const env = { uSkyA: sky.a, uSkyB: sky.b, uSkyC: sky.c, uGlow: sky.glow, uGlowD: sky.gd };
      const com = {
        uVP: VP, uEye: eye, uAmp: [CV, CB, XC], uScan: scan, uRes: [W, H], uT: st.t, uS: st.s, uF: st.f, uFront: st.front, uFixW: st.fixW, uDefo: st.defo,
        uMaxI: 1 / MAXD, uSweep: st.sweep, uRise: st.rise, uPx: dpr, uProj: proj, uAna: st.ana, uDay: st.day, uLit: st.lit, uCoreTop: st.core, uAcs: st.acs
      };
      const fog = { uFog: st.fog, uCity: st.city };
      gl.colorMask(true, true, true, true);

      // far picture at half size: sky, streets, city. It is softened, so the tower stands out like a photograph
      if (st.studio < .999) {
        to(far); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
        P.sky.use(env, { uR: V.x.map(v => v * asp * th), uU: V.y.map(v => v * th), uFw: V.z.map(v => -v), uShift: [sx, sy], uCT: st.clouds, uDay: st.day }); full();
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
        P.ground.use(env, com, fog); ground.draw();
        P.city.use(env, com, fog); city.draw();
        if (st.city > .01) {
          gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
          P.light.use(com, fog, { uProj: proj / 2 }); gl.bindVertexArray(lights.a); gl.drawArrays(gl.POINTS, 0, lights.n);
          gl.depthMask(true); gl.disable(gl.BLEND);
        }
        post.soften(far, H / 900 * st.blur);
      }

      to(main);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      bind(far.t, 0); P.back.use({ uTex: 0, uStudio: st.studio, uShift: [sx, 0], uAsp: asp }); full();
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT);
      if (st.s > .02 || st.core > .02) {
        P.box.use(com, env); boxes.draw();
        P.slab.use(com, env); slabs.forEach(s => s.draw());
        if (st.f > 1) { P.wall.use(com); walls.draw(); }
      }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (st.crane > .01) {
        const n = buildCrane(st, st.t, .55 + .45 * st.lit);
        P.line.use(com, { uA: st.crane }); crane.draw(gl.TRIANGLES, n);
      }
      gl.depthMask(false);
      if (st.f > .02) { P.glass.use(com, env); glass.draw(); }
      if (st.mesh > .01) { P.line.use(com, { uA: st.mesh }); mesh.draw(); }
      if (st.ghost > .01) {
        P.line.use(com, { uA: st.ghost }); ghost.draw();
        gl.depthFunc(gl.GREATER); P.line.use(com, { uA: st.ghost * .28 }); ghost.draw(); gl.depthFunc(gl.LEQUAL);
      }
      if (st.sweep > .001 && st.rise < N + 1) {
        gl.depthMask(true); gl.disable(gl.BLEND); P.pt.use(com); gl.bindVertexArray(cloud.a); gl.drawArrays(gl.POINTS, 0, Math.round(NP * st.points)); gl.enable(gl.BLEND); gl.depthMask(false);
      }
      gl.blendFunc(gl.ONE, gl.ONE);
      if (st.sweep > .001 && st.sweep < .999) {
        const a = mix(scan[2], scan[3], st.sweep), r = 46;
        const p = y => [SCAN[0] + Math.cos(a) * r, y, SCAN[1] + Math.sin(a) * r];
        fanData.set([SCAN[0], 1.4, SCAN[1], 1, ...p(-1), 0, ...p(66), 0]);      // the sheet of light thins out with distance
        gl.bindBuffer(gl.ARRAY_BUFFER, fan.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, fanData);
        gl.disable(gl.DEPTH_TEST); P.fan.use(com, { uA: .10 * Math.min(1, st.sweep * 12, (1 - st.sweep) * 12) }); gl.bindVertexArray(fan.a); gl.drawArrays(gl.TRIANGLES, 0, 3);
        const n = buildRays(st, a, Math.min(1, st.sweep * 12, (1 - st.sweep) * 12));
        rays.update(0, rayBuf.A); rays.update(1, rayBuf.B); rays.update(2, rayBuf.C); rays.update(3, rayBuf.O);
        gl.blendFunc(gl.ONE, gl.ONE); P.line.use(com, { uA: 1 }); rays.draw(gl.TRIANGLES, n); gl.enable(gl.DEPTH_TEST);
      }
      if (st.scanner > .01) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); P.line.use(com, { uA: st.scanner }); scanner.draw(); gl.blendFunc(gl.ONE, gl.ONE); }
      if (st.crane > .3 && craneTip) {
        const on = Math.pow(Math.max(0, Math.sin(st.t * 2.1)), 3) * st.crane * (.25 + .75 * st.lit);
        craneTip.forEach((p, i) => { beaconL.set([p[0], p[1] + .12, p[2], .95], i * 4); beaconM.set([2, 5 * on, 0, 0], i * 4); });
        beacons.update(0, beaconL); beacons.update(1, beaconM);
        P.light.use(com, { uFog: 0, uCity: 1 }); gl.bindVertexArray(beacons.a); gl.drawArrays(gl.POINTS, 0, 2);
      }
      gl.disable(gl.BLEND); gl.depthMask(true);
      main.resolve();
      post.finish(main, { bloom: st.bloom, exposure: st.exposure, grain: .012, t: st.t, vignette: mix(.55, .12, st.day), sat: st.sat, contrast: 1.03 });
    };

    // world point to CSS pixels
    const project = p => {
      if (!view) return null;
      const q = M.apply(view.VP, p);
      return [(q[0] / q[3] * .5 + .5) * canvas.clientWidth, (.5 - q[1] / q[3] * .5) * canvas.clientHeight];
    };
    return {
      gl, render, project, resize, bend, scan: SCAN,
      get quality() { return quality; },
      set quality(q) { quality = q; W = 0; }
    };
  }

  /* ---------- what the tower is doing at scroll position q (0 opening … 3 put right) ---------- */
  const DUSK = SKY.dusk, DARK = SKY.dark, DAWN = SKY.dawn;
  function state(q, time, rise, box) {
    // rise: 0..1 progress of the opening time-lapse; box: how the tower sits in the frame
    const e = rise < 1 ? rise : 1;
    const back = ramp(.18, .46, q), again = clamp((q - .44) / .48), ana = ramp(.30, .46, q);
    const s0 = N * e;
    const s = q < .44 ? s0 * (1 - back) : N * (again * (2 - again) * .35 + again * .65);
    const sweep = clamp((q - 1.32) / .62);
    const day = ramp(2.12, 2.72, q), solid = ramp(2.2, 2.5, q);
    const rise2 = q < 2.24 ? -2 : mix(-2, N + 6, clamp((q - 2.28) / .5));
    const front = q < 2.24 ? -1 : mix(-1, N + 32, clamp((q - 2.34) / .56));
    const sky0 = blend(DUSK, DARK, ana * (1 - day));
    const sky = day > 0 ? blend(sky0, DAWN, day) : sky0;
    const night = 1 - ana;
    const zoom = ramp(0, 1, e), z = 1 - (1 - zoom) * (1 - ramp(.0, .4, q));
    const fitEnd = box.fit, tall = 64;
    const cam = {
      x: mix(0, 1.2, z), cx: box.cx, eye: mix(5, 15, z),
      fit: mix(box.near, fitEnd, z),
      mid: mix(box.nearMid, box.mid, z),
      az: -.62 + .16 * z + .22 * ramp(.3, 1, q) - .55 * ramp(1.2, 2, q) + .62 * ramp(2.1, 3, q) + .012 * Math.sin(time * .21)
    };
    return {
      t: time, s, core: Math.min(N + .55, s + LEAD * ramp(0, 5, s)), f: q > 2.2 ? N + 2 : Math.max(0, (s - LAG) * 1.0) * (1 - ana),
      front, fixW: 30, defo: 1, sweep, rise: rise2, ana: ana * (1 - solid), day, lit: night, studio: ana * (1 - day), city: night,
      mesh: ana * (1 - ramp(1.9, 2.1, q)) * .30, ghost: (rise < 1 ? ramp(.10, .34, e) : 1) * mix(.62, .5, ana) * (1 - ramp(2.8, 3.05, q)),
      crane: (1 - ana) * ramp(.02, .06, e), acs: (1 - ana) > .5 && s < N - .5 ? 1 : 0,
      slew: 2.6 + Math.sin(time * .16) * .55 + (1 - e) * 5, luff: .95 + .12 * Math.sin(time * .23), rope: 5.5 + 2.5 * Math.sin(time * .31),
      clouds: time * .004 + e * .9, sky, fog: mix(.0027, .0038, day), blur: .62 * Math.min(2.6, Math.pow(79 / cam.fit, 1.4)), bloom: mix(mix(.085, .06, ana), .03, day), exposure: mix(mix(1.15, 1.25, ana), .95, day),
      sat: 1.04, points: 1, scanner: ramp(1.12, 1.3, q) * (1 - ramp(1.84, 1.95, q)), cam
    };
  }

  // how the tower sits in the frame: beside the words, or in a picture of its own above them (phones held upright)
  const FRAME = { side: { cx: .36, near: 30, nearMid: 15.6, fit: 78, mid: 40.4 }, top: { cx: .07, near: 31, nearMid: 14.2, fit: 73, mid: 34.4 } };
  const frame = kind => FRAME[kind];

  return { create, state, frame, bend, move, N, TIERS, SV, SH };
})();
