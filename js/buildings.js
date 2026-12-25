import { T, clamp, patch, image, texture, shared, SKY_GLSL, NOISE_GLSL, PATCH_GLSL, patchUniform, rgb, random } from './core.js';
// All walls share one material. The windows, ledges and stains are worked out per pixel from each wall's
// length and height, so thousands of buildings need no extra pictures.
class Bag { // collects quads, sorted into map squares so off-screen ones are skipped
  constructor() { this.c = new Map(); }
  at(x, z) { const k = Math.floor(x / 220) + ',' + Math.floor(z / 220); let b = this.c.get(k); if (!b) this.c.set(k, b = { p: [], n: [], f: [], s: [], c: [], a: [], t: [], i: [] }); return b; }
  quad(b, v, n, f, s, c, a, t) { const k = b.p.length / 3; for (let i = 0; i < 4; i++) { b.p.push(...v[i]); b.n.push(...n); b.f.push(...f[i]); b.s.push(...s); b.c.push(...c); b.a.push(...a); b.t.push(...t); } b.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
}
export async function buildBuildings(scene, w, q, tick) {
  const bag = new Bag(), rnd = random(11), segs = [], G = w.height, W1 = [1, 1, 1];
  const flat = (b, v, n, c, st = 7) => bag.quad(b, v, n, v.map(p => [st === 8 ? p[0] : p[0] + p[2], st === 8 ? p[2] : p[1], 1, 1]), [st, 1, 0, 0], c, c, c);
  const box = (cx, y0, cz, wd, h, dp, ang, col, st = 7, solid = false) => { // ang in radians, turning anticlockwise seen from above
    const c = Math.cos(ang), s = Math.sin(ang), P = (u, y, v) => [cx + u * c - v * s, y, cz - u * s - v * c], b = bag.at(cx, cz), a = wd / 2, d = dp / 2, y1 = y0 + h, N = (u, v) => [u * c - v * s, 0, -u * s - v * c];
    flat(b, [P(-a, y0, -d), P(a, y0, -d), P(a, y1, -d), P(-a, y1, -d)], N(0, -1), col, st); flat(b, [P(a, y0, d), P(-a, y0, d), P(-a, y1, d), P(a, y1, d)], N(0, 1), col, st);
    flat(b, [P(a, y0, -d), P(a, y0, d), P(a, y1, d), P(a, y1, -d)], N(1, 0), col, st); flat(b, [P(-a, y0, d), P(-a, y0, -d), P(-a, y1, -d), P(-a, y1, d)], N(-1, 0), col, st);
    flat(b, [P(-a, y1, -d), P(a, y1, -d), P(a, y1, d), P(-a, y1, d)], [0, 1, 0], col, st); if (y0 > G(cx, cz) + .5) flat(b, [P(-a, y0, d), P(a, y0, d), P(a, y0, -d), P(-a, y0, -d)], [0, -1, 0], col, st);
    if (solid) { const q4 = [P(-a, 0, -d), P(a, 0, -d), P(a, 0, d), P(-a, 0, d)]; const low = h < 1.7 || Math.max(wd, dp) < 1.2 ? 1 : 0; for (let i = 0; i < 4; i++) segs.push([q4[i][0], q4[i][2], q4[(i + 1) % 4][0], q4[(i + 1) % 4][2], low]); }
  };
  const lab = [], entrances = [], named = new Map();
  for (const B of w.data.buildings) {
    const rings = B.p.map(r => { const o = []; for (let i = 0; i < r.length; i += 2) o.push([r[i], r[i + 1]]); return o; }), out = rings[0]; if (out.length < 3) continue;
    let y0 = 1e9, y1 = -1e9, cx = 0, cz = 0; for (const [x, z] of out) { const h = G(x, z); y0 = Math.min(y0, h); y1 = Math.max(y1, h); cx += x / out.length; cz += z / out.length; }
    const base = Math.min(y1, y0 + 1.6) + .35, near = B.k !== 'town', H = B.f * B.fh, par = near ? .95 : .7, C = rgb(B.c), A = rgb(B.a), R = rgb(B.t), seed = rnd(); B.cx = cx; B.cz = cz; B.top = base + H; B.base = base;
    const k = bag.at(cx, cz); let best = null;
    for (const [ri, ring] of rings.entries()) {
      let ar = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; ar += a[0] * b[1] - b[0] * a[1]; }
      const r = (ar < 0) === (ri === 0) ? ring : ring.slice().reverse();
      for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L < .05) continue; const n = [-dz / L, 0, dx / L];
        segs.push([a[0], a[1], b[0], b[1]]); const g = y0 - 1;
        bag.quad(k, [[a[0], g, a[1]], [b[0], g, b[1]], [b[0], base + H + par, b[1]], [a[0], base + H + par, a[1]]], n, [[0, g - base, L, H], [L, g - base, L, H], [L, H + par, L, H], [0, H + par, L, H]], [B.s, B.fh, seed, B.k === 'hall' ? 1 : 0], C, A, R);
        if (near && L > 1.2 && B.s !== 6) for (let f = 1; f <= B.f; f++) { // a projecting slab at every floor
          const y = base + f * B.fh - (f === B.f ? 0 : .14), o = f === B.f ? .5 : B.s === 1 ? .22 : .42, th = f === B.f ? .2 : .12, e = [dx / L * o * .9, dz / L * o * .9], p = (q, m, yy) => [q[0] + n[0] * m, yy, q[1] + n[2] * m], a2 = [a[0] - e[0], a[1] - e[1]], b2 = [b[0] + e[0], b[1] + e[1]];
          flat(k, [p(a2, o, y - th), p(b2, o, y - th), p(b2, o, y), p(a2, o, y)], n, R); flat(k, [p(a2, o, y), p(b2, o, y), p(b, 0, y), p(a, 0, y)], [0, 1, 0], R); flat(k, [p(a, 0, y - th), p(b, 0, y - th), p(b2, o, y - th), p(a2, o, y - th)], [0, -1, 0], R);
        }
        if (ri === 0 && B.name && L > 6) { const mx = (a[0] + b[0]) / 2 + n[0] * 7, mz = (a[1] + b[1]) / 2 + n[2] * 7; let d = w.road(mx, mz); for (const m of [12, 20, 30]) d = Math.min(d, w.road((a[0] + b[0]) / 2 + n[0] * m, (a[1] + b[1]) / 2 + n[2] * m) + m * .06); const sc = d - Math.min(L, 40) * .05; if (!best || sc < best.sc) best = { sc, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, n, L, B }; }
      }
    }
    const tri = T.ShapeUtils.triangulateShape(out.map(p => new T.Vector2(...p)), rings.slice(1).map(r => r.map(p => new T.Vector2(...p)))), all = rings.flat(), v0 = k.p.length / 3, rc = near ? [.36, .34, .3] : [.34, .32, .29];
    for (const [x, z] of all) { k.p.push(x, base + H, z); k.n.push(0, 1, 0); k.f.push(x, z, 1, 1); k.s.push(8, 1, seed, 0); k.c.push(...rc); k.a.push(...rc); k.t.push(...rc); }
    for (const t of tri) { const [a, b, c] = t.map(i => all[i]), up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0; k.i.push(v0 + t[0], v0 + t[up ? 1 : 2], v0 + t[up ? 2 : 1]); }
    let ar = Math.abs(T.ShapeUtils.area(out.map(p => new T.Vector2(...p)))); const on = (x, z) => { let c = false; for (let i = 0, j = out.length - 1; i < out.length; j = i++) if (out[i][1] > z !== out[j][1] > z && x < (out[j][0] - out[i][0]) * (z - out[i][1]) / (out[j][1] - out[i][1]) + out[i][0]) c = !c; return c; };
    const long = Math.atan2(-(out[1][1] - out[0][1]), out[1][0] - out[0][0]);
    if (B.s !== 6 && B.s !== 5 && (near || rnd() < .4)) for (let i = 0, m = near ? clamp(ar / 260, 1, 7) : 1; i < m; i++) { // stair heads and water tanks
      const a = out[Math.floor(rnd() * out.length)], t = .3 + rnd() * .5, x = a[0] + (cx - a[0]) * t, z = a[1] + (cz - a[1]) * t; if (!on(x, z) || !on(x + 2, z + 2) || !on(x - 2, z - 2)) continue;
      if (i === 0 && ar > 90) box(x, base + H, z, 3.4, 2.5, 4.2, long, C); else { const r = .62, h = 1.35, col = rnd() < .6 ? [.012, .012, .014] : [.72, .73, .72], b = bag.at(cx, cz), yb = base + H + .3; for (let s = 0; s < 10; s++) { const u = s / 10 * 6.2832, v = (s + 1) / 10 * 6.2832, P = (g, y, rr) => [x + Math.cos(g) * rr, y, z + Math.sin(g) * rr], n = [Math.cos((u + v) / 2), 0, Math.sin((u + v) / 2)]; flat(b, [P(v, yb, r), P(u, yb, r), P(u, yb + h, r), P(v, yb + h, r)], n, col); flat(b, [P(v, yb + h, r), P(u, yb + h, r), P(u, yb + h + .28, .2), P(v, yb + h + .28, .2)], [n[0] * .4, .9, n[2] * .4], col); } }
    }
    if (B.name && best) { const o = named.get(B.name); if (!o || ar * (B.f + 1) > o.ar) named.set(B.name, { ar: ar * (B.f + 1), e: best, x: cx, z: cz }); }
  }
  tick();
  // ---- entrances: a porch and a name board on each named building ----
  const signs = []; const sign = (text, x, y, z, n, wd, ht, bg = '#1d3f73', fg = '#fff', sub) => signs.push({ text, x, y, z, n, wd, ht, bg, fg, sub });
  for (const [name, o] of named) {
    const { x, z, n, L, B } = o.e, ang = Math.atan2(n[0], n[2]); lab.push({ name, x: x + n[0] * 5, z: z + n[2] * 5 }); entrances.push({ name, x, z, n });
    if (/Main Building|Golden|Auditorium/.test(name)) continue;
    const g = G(x + n[0] * 3, z + n[2] * 3), wd = Math.min(L * .8, 9), y = Math.max(g + 3.3, B.base + 3), dp = 4.6, cxx = x + n[0] * dp / 2, czz = z + n[2] * dp / 2, col = B.k === 'hall' ? rgb('#e4e0d6') : rgb(B.t);
    box(cxx, y, czz, wd, .55, dp, ang, col); box(cxx, G(cxx, czz) - .3, czz, wd, .45, dp + .6, ang, [.35, .32, .28]);
    for (const s of [-1, 1]) { const px = x + n[0] * (dp - .4) + n[2] * s * (wd / 2 - .4), pz = z + n[2] * (dp - .4) - n[0] * s * (wd / 2 - .4); box(px, G(px, pz) - .3, pz, .38, y - G(px, pz) + .3, .38, ang, col, 7, true); }
    sign(name, x + n[0] * (dp + .03), y + .85, z + n[2] * (dp + .03), n, Math.min(wd * 1.05, 2.2 + name.length * .26), .72);
  }
  landmarks({ box, sign, G, w, segs, bag, flat, lab, lib: entrances.find(e => /Library/.test(e.name)) });
  const wall = texture(await image('tex/plaster.webp'), { repeat: true, srgb: false }); tick();
  const mat = patch(new T.MeshLambertMaterial({ side: T.DoubleSide }), { key: 'bld', uniforms: { ...patchUniform, tW: { value: wall }, tSky: shared.tSky, uNight: shared.uNight },
    vhead: 'attribute vec4 aF,aS;attribute vec3 aC,aA,aT;varying vec4 vF;flat varying vec4 vS;flat varying vec3 vC,vA,vT;varying vec3 vW;',
    vert: [['#include <begin_vertex>', '#include <begin_vertex>\nvF=aF;vS=aS;vC=aC;vA=aA;vT=aT;vW=position;']],
    fhead: `varying vec4 vF;flat varying vec4 vS;flat varying vec3 vC,vA,vT;varying vec3 vW;uniform sampler2D tW;uniform float uNight;${SKY_GLSL}${PATCH_GLSL}float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float bx(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}float gGlass=0.;vec3 gEm=vec3(0.);`,
    frag: [['#include <map_fragment>', `{
      if(!gl_FrontFacing&&vS.x<6.5&&vF.y<vF.w)discard; // from inside, a wall never hides the player
      float st=vS.x,u=vF.x,v=vF.y,L=vF.z,H=vF.w,fh=vS.y,sd=vS.z;float wu=max(fwidth(u),.004),wv=max(fwidth(v),.004),far=smoothstep(.5,1.6,max(wu,wv));
      vec3 c=vC;float pl=texture2D(tW,vec2(u,v)*.21).g;float big=texture2D(tW,vec2(u,v)*.031+sd).g;
      if(st>7.5){c*=.72+.5*pn(vW.xz*.35)+.25*(pl-.5);c=mix(c,vec3(.10,.10,.08),smoothstep(.55,.85,pn(vW.xz*.12+sd*40.))*.5);}
      else if(st>6.5){c*=.86+.3*(pl-.4);}
      else{
        c*=.80+.42*pl;c*=.88+.28*big;float fl=floor(v/fh),y=v-fl*fh,win=0.,fr=0.,sh=1.;vec3 wc=vec3(.05,.06,.07);
        float bw0=st<.5?3.3:st<1.5?3.6:st<2.5?4.2:st<3.5?1.5:st<4.5?4.0:5.;float n=max(1.,floor(L/bw0+.25)),bw=L/n,bi=floor(clamp(u/bw,0.,n-.001)),x=u-(bi+.5)*bw;float hs=h21(vec2(bi+sd*91.,fl+7.*sd)),body=step(0.,v)*step(v,H-.02);
        if(st<.5||(st>3.5&&st<4.5)){float hw=min(bw*.32,st<.5?.82:.62);float ok=step(2.3,L)*body;win=bx(x,-hw,hw,wu)*bx(y,.92,2.28,wv)*ok;fr=max(max(1.-bx(x,-hw+.07,hw-.07,wu),1.-bx(y,.99,2.21,wv)),max(bx(x,-.03,.03,wu),bx(y,1.78,1.83,wv)));
          float gr=bx(fract(x*7.)/7.,.0,.018,wu)*(1.-far);fr=max(fr,gr*.8*step(fl,3.));
          float door=step(fl,.5)*step(.86,h21(vec2(bi,sd*33.)))*step(6.,L);float dr=bx(x,-.6,.6,wu)*bx(y,-.1,2.15,wv)*door*body;win*=1.-door;c=mix(c,vec3(.16,.09,.05)*(.8+.4*pl),dr);
          c=mix(c,vT*(.85+.3*pl),bx(y,2.34,2.46,wv)*bx(x,-hw-.2,hw+.2,wu)*ok*(1.-door*.9));sh*=1.-.38*bx(y,2.02,2.36,.12)*bx(x,-hw-.1,hw+.1,wu)*ok;sh*=1.-.25*bx(y,.74,.9,.05)*bx(x,-hw,hw,wu)*ok;}
        else if(st<1.5){float ok=step(3.,L)*body;win=bx(y,.95,2.55,wv)*bx(x,-bw*.5+.16,bw*.5-.16,wu)*ok;float m=abs(fract(x/1.05+.5)-.5)*1.05;fr=max(1.-bx(m,.035,9.,wu),max(1.-bx(y,1.02,2.48,wv),bx(y,2.0,2.05,wv)));c=mix(c,vA*(.85+.3*pl),bx(y,.55,.92,wv)*ok*.0+bx(y,2.6,2.78,wv)*ok);sh*=1.-.42*bx(y,2.2,2.6,.14)*ok;c=mix(c,vA*(.8+.4*pl),(1.-smoothstep(.05,.09,abs(abs(x)-bw*.5)))*ok*.35);}
        else if(st<2.5){float big3=step(.5,fract((bi+floor(sd*5.))/3.)*3.)*step(fract((bi+floor(sd*5.))/3.)*3.,1.5)*step(9.,L);big3=max(big3,step(.5,h21(vec2(floor(L*13.),sd*61.)))*step(3.4,L)*step(L,9.));float ok=step(2.6,L)*body;float hw=bw*.40;
          float a=bx(x,-hw,hw,wu)*bx(v,1.0,H-.9,wv)*ok;float gx=abs(fract(x/.95+.5)-.5)*.95,gy=abs(fract(v/1.2)-.5)*1.2;float fa=max(1.-bx(gx,.035,9.,wu),bx(gy,.565,.7,wv));
          float hb=min(bw*.24,.8),b=bx(x,-hb,hb,wu)*bx(y,1.,2.6,wv)*ok,fb=max(max(1.-bx(x,-hb+.07,hb-.07,wu),1.-bx(y,1.07,2.53,wv)),bx(x,-.03,.03,wu));
          win=mix(b,a,big3);fr=mix(fb,fa,big3);wc=mix(vec3(.04,.07,.08),vec3(.015,.13,.14),.75);float tone=step(.5,h21(vec2(floor(u/(bw*3.)),sd*17.)));c=mix(c,vA*(.8+.42*pl),mix(tone*.65,1.,big3)*body*step(5.,L));c*=1.-.16*bx(fract(v/.6)*.6,0.,.025,wv)*(1.-far);sh*=1.-.3*bx(y,2.3,2.62,.12)*(1.-big3)*bx(x,-hb,hb,wu)*ok;}
        else if(st<3.5){float ok=step(2.,L)*body;win=bx(y,.5,3.1,wv)*ok;fr=max(1.-bx(abs(x),0.,bw*.5-.03,wu),bx(y,1.7,1.76,wv));wc=vec3(.02,.06,.10);}
        else if(st<5.5){float ok=step(3.,L)*body;win=bx(v,H-2.4,H-1.,wv)*bx(x,-bw*.42,bw*.42,wu)*ok;fr=1.-bx(abs(fract(x/.8)-.5)*.8,.03,9.,wu);c=mix(c,vA*(.8+.4*pl),(1.-smoothstep(.16,.2,abs(abs(x)-bw*.5)))*body);float dr=bx(x,-1.6,1.6,wu)*bx(v,0.,3.4,wv)*step(.72,hs)*ok;c=mix(c,vec3(.13,.17,.2)*(.7+.5*bx(fract(v*6.),.2,.9,.1)),dr);}
        else{float r=1.-smoothstep(.22,.28,abs(abs(x)-bw*.5));c=mix(c,vA*(.8+.4*pl),r*body);}
        c=mix(c,vT*(.8+.4*pl),(st<.5||st>3.5?1.:.6)*bx(v,H-.02,H+.9,wv)*step(vS.w,.5)*.8);
        float strk=pn(vec2(u*2.6+sd*50.,v*.22))*pn(vec2(u*9.,v*.5));c*=1.-.42*smoothstep(.25,.75,strk)*(.35+.65*smoothstep(fh*.45,fh,y));c*=mix(vec3(1.),vec3(.60,.52,.43),smoothstep(.75,-.1,v)*(.55+.4*pl));
        vec3 fcol=st>1.5&&st<3.5?vec3(.42,.44,.45):st>3.5?vec3(.22,.13,.08):vec3(.50,.49,.46);float cur=step(.62,hs)*step(st,1.9);
        vec3 inside_=mix(wc,vec3(.34,.29,.21)*(.6+.5*fract(hs*9.)),cur*.55*step(.2,fract(hs*5.)));
        c=mix(c,mix(inside_,fcol,fr),win);gGlass=win*(1.-fr)*(1.-cur*.6);c=mix(c,mix(vC*.82,wc*1.5,.22+.2*step(.5,st)),far*body*.35);
        float lit=step(.52,fract(hs*7.3+sd))*uNight;gEm=mix(vec3(1.,.72,.38),vec3(.8,.92,1.),step(.6,fract(hs*3.7)))*lit*win*(1.-fr)*(.5+.6*fract(hs*13.))*1.5;c*=sh;}
      diffuseColor.rgb=c;}`],
      ['#include <opaque_fragment>', `if(gGlass>.001){vec3 vd=normalize(vW-cameraPosition),nn=normalize(cross(dFdx(vW),dFdy(vW)));if(dot(nn,vd)>0.)nn=-nn;vec3 r=reflect(vd,nn);r.y+=.03*(pn(vF.xy*.8)-.5);float f=.10+.75*pow(1.-abs(dot(nn,vd)),4.);vec3 sk=min(sky(normalize(r)),vec3(2.5));if(r.y<.06)sk*=.35;outgoingLight=mix(outgoingLight,sk,gGlass*f);}outgoingLight+=gEm;\n#include <opaque_fragment>`]] });
  const group = new T.Group(); group.name = 'buildings';
  for (const b of bag.c.values()) { const g = new T.BufferGeometry(), A = (n, a, s) => g.setAttribute(n, new T.Float32BufferAttribute(a, s)); A('position', b.p, 3); A('normal', b.n, 3); A('aF', b.f, 4); A('aS', b.s, 4); A('aC', b.c, 3); A('aA', b.a, 3); A('aT', b.t, 3); g.setIndex(b.p.length / 3 > 65535 ? new T.Uint32BufferAttribute(b.i, 1) : new T.Uint16BufferAttribute(b.i, 1)); const m = new T.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; g.computeBoundingSphere(); m.userData.c = g.boundingSphere.center; group.add(m); }
  scene.add(group); buildSigns(scene, signs); w.labels = lab; w.segs = segs; w.entrances = entrances; w.wallMat = mat; tick(); return group;
}
function buildSigns(scene, signs) {
  const W = 2048, RH = 64, cols = 2, rows = Math.ceil(signs.length / cols), H = Math.max(1024, 2 ** Math.ceil(Math.log2(rows * RH))), c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), P = [], N = [], U = [], I = [];
  signs.forEach((s, i) => {
    const cx = i % cols * W / cols, cy = Math.floor(i / cols) * RH, cw = W / cols, pw = Math.min(cw - 4, (RH - 4) * s.wd / s.ht); x.fillStyle = s.bg; x.fillRect(cx, cy, pw, RH - 4); if (s.bg !== 'rgba(0,0,0,0)') { x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 2; x.strokeRect(cx + 4, cy + 4, pw - 8, RH - 12); }
    x.fillStyle = s.fg; x.textAlign = 'center'; x.textBaseline = 'middle'; let f = 40; do { x.font = `700 ${f}px "Segoe UI",Roboto,Arial,sans-serif`; f -= 1; } while (x.measureText(s.text).width > pw - 28 && f > 10); x.fillText(s.text, cx + pw / 2, cy + (RH - 4) / 2 + 2);
    const r = [s.n[2], 0, -s.n[0]], k = P.length / 3, a = s.wd / 2, h = s.ht / 2; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(s.x + r[0] * a * u, s.y + h * v, s.z + r[2] * a * u); N.push(...s.n); U.push((cx + (u + 1) / 2 * pw) / W, (cy + (1 - v) / 2 * (RH - 4)) / H); } I.push(k, k + 1, k + 2, k, k + 2, k + 3);
  });
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I);
  const t = texture(c, { aniso: 8 }), m = new T.Mesh(g, new T.MeshLambertMaterial({ map: t, transparent: true, side: T.DoubleSide, emissive: '#fff', emissiveMap: t, emissiveIntensity: .12, polygonOffset: true, polygonOffsetFactor: -2 })); m.receiveShadow = true; m.renderOrder = 1; scene.add(m);
}
function landmarks({ box, sign, G, w, segs, bag, flat, lab, lib }) {
  const rad = d => d * Math.PI / 180, RED = rgb('#7a3029'), BRICK = rgb('#84493c'), WHITE = rgb('#ece8de'), YEL = rgb('#d9a226'), STEEL = [.45, .46, .47], frame = (x, z, a) => { const c = Math.cos(a), s = Math.sin(a); return (u, v) => [x + u * c - v * s, z - u * s - v * c]; };
  const beam = (a, b, t, col) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), k = bag.at(a[0], a[2]), dir = d.map(v => v / L), up = Math.abs(dir[1]) > .9 ? [1, 0, 0] : [0, 1, 0], cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], nz = v => { const l = Math.hypot(...v); return v.map(q => q / l); }, r = nz(cr(dir, up)), o = cr(r, dir);
    for (const [m, n] of [[r, o], [o, r.map(v => -v)], [r.map(v => -v), o.map(v => -v)], [o.map(v => -v), r]]) { const P = (e, s) => e.map((v, i) => v + (m[i] + n[i] * s) * t / 2); flat(k, [P(a, -1), P(b, -1), P(b, 1), P(a, 1)], m, col); } };
  // Main building: red panel, porch and the round garden in front
  { const A = rad(22.4), f = frame(-425.5, -306, A), n = [-Math.sin(A), 0, -Math.cos(A)], face = 19.5 + 6.5, B = w.data.buildings.find(b => b.lm === 'main'), y = B.base; const U = -5;
    let p = f(U, face + .25); box(p[0], y, p[1], 6.4, B.top - B.base + 1.6, .7, A, RED); 'NIT'.split('').forEach((ch, i) => { const s = f(U, face + .63); sign(ch, s[0], y + 11.4 - i * 2.6, s[1], n, 2, 2, 'rgba(0,0,0,0)', '#f3ead8'); });
    p = f(U, face + 4); box(p[0], y + 3.6, p[1], 15, .7, 9, A, RED); for (const u of [-6.8, 6.8]) for (const v of [.6, 7.6]) { const c = f(U + u, face + v); box(c[0], G(c[0], c[1]) - .3, c[1], .55, y + 4 - G(c[0], c[1]), .55, A, WHITE, 7, true); } const st = f(U, face + 4); box(st[0], G(st[0], st[1]) - .4, st[1], 14, y - G(st[0], st[1]) + .35, 8, A, [.3, .26, .22]);
    const s = f(U, face + 8.56); sign('NATIONAL INSTITUTE OF TECHNOLOGY ROURKELA', s[0], y + 3.95, s[1], n, 13.5, .56, 'rgba(0,0,0,0)', '#f6efe0');
    // the long garden inside the loop drive: chain wall, flower beds, hedges and the flag
    const gx = -467, gz = -386, ga = Math.atan2(24, 49), el = (a, p, q) => { const u = Math.cos(a) * p, v = Math.sin(a) * q; return [gx + Math.cos(ga) * u + Math.sin(ga) * v, gz - Math.sin(ga) * u + Math.cos(ga) * v]; }, ringOf = (p, q, n, h, d, cols, y0 = .15) => { for (let i = 0; i < n; i++) { const a = el(i / n * 6.2832, p, q), b = el((i + 1) / n * 6.2832, p, q), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; box(x, G(x, z) - y0, z, Math.hypot(b[0] - a[0], b[1] - a[1]) + .04, h[i % h.length] + y0, d, -Math.atan2(b[1] - a[1], b[0] - a[0]), cols[i % cols.length], 7, d < .3); } };
    ringOf(6.2, 21, 60, [.62, .8], .24, [WHITE, rgb('#a8584a')]); ringOf(4.6, 18.6, 46, [.42, .5, .38], .7, [rgb('#3c5a24'), rgb('#4a6a2a')]); ringOf(3.2, 15.5, 40, [.26, .32], .6, [rgb('#a83a44'), rgb('#c98a2c'), rgb('#4d6b2c'), rgb('#96508a'), rgb('#4d6b2c')]);
    const fp = [gx, gz]; box(fp[0], G(...fp) - .2, fp[1], 1.4, .8, 1.4, 0, WHITE); beam([fp[0], G(...fp), fp[1]], [fp[0], G(...fp) + 13, fp[1]], .12, STEEL); const fl = G(...fp) + 12.6; [['#e07b22', 0], ['#f1efe8', .6], ['#1f7a3a', 1.2]].forEach(([c, d]) => box(fp[0] + 1.35, fl - d - .6, fp[1], 2.6, .6, .03, 0, rgb(c))); w.spot = { x: -448, z: -360, h: Math.atan2(13, 26) }; }
  // Golden Jubilee Building: pale fins, a tall stripe and the sloping foot of the tower
  { const A = rad(21.5), f = frame(-262, -126, A), B = w.data.buildings.find(b => b.lm === 'gjbtower'), y = B.base, H = B.top - y; let p = f(-58, 6.75); box(p[0], y, p[1], 3.2, H + 4, .5, A, WHITE); p = f(-58, -6.75); box(p[0], y, p[1], 3.2, H + 4, .5, A, WHITE); for (const u of [-68.8, -47.2]) { p = f(u, 0); box(p[0], y, p[1], .8, H + 4.5, 13.6, A, rgb('#b95a33')); } p = f(-58, 0); box(p[0], y + H, p[1], 20, 4, 6, A, rgb('#c8683c'));
    for (let i = 0; i < 9; i++) { const q0 = f(-46 + i * 12.4, 12.7), q1 = f(-46 + i * 12.4, 14.6), yb = G(q1[0], q1[1]); beam([q1[0], yb, q1[1]], [q0[0], y + 23, q0[1]], .5, WHITE); }
    const n = [-Math.sin(A), 0, -Math.cos(A)], s = f(4, 12.62); sign('GOLDEN JUBILEE BUILDING', s[0], y + 24.4, s[1], n, 26, 1.8, 'rgba(0,0,0,0)', '#fff4e2'); }
  // Library: the yellow steel canopy
  if (lib) { const A = Math.atan2(lib.n[0], lib.n[2]), f = frame(lib.x, lib.z, A); for (let i = 0; i < 6; i++) { const u = -15 + i * 6, a = f(u, -6.5), b = f(u, -13), y = G(...b); for (const q of [a, b]) beam([q[0], y - .3, q[1]], [q[0], y + 5.2, q[1]], .22, YEL); beam([a[0], y + 5.2, a[1]], [b[0], y + 5.2, b[1]], .16, YEL); beam([a[0], y + 6.3, a[1]], [b[0], y + 6.3, b[1]], .12, YEL); if (i < 5) { const c = f(u + 6, -6.5), d = f(u + 6, -13); for (const h of [5.2, 6.3]) { beam([a[0], y + h, a[1]], [c[0], y + h, c[1]], .14, YEL); beam([b[0], y + h, b[1]], [d[0], y + h, d[1]], .14, YEL); } beam([a[0], y + 5.2, a[1]], [c[0], y + 6.3, c[1]], .09, YEL); beam([b[0], y + 6.3, b[1]], [d[0], y + 5.2, d[1]], .09, YEL); beam([a[0], y + 6.3, a[1]], [d[0], y + 6.3, d[1]], .09, YEL); } } }
  // Auditorium: folded roof over the walkway and board
  { const A = rad(21.5), f = frame(-515, -248, A); for (let i = 0; i < 8; i++) { const u = -22 + i * 6.3, a = f(u, 21), b = f(u + 3.1, 21), c = f(u + 3.1, 29), d = f(u, 29), y = G(...a) + 5; beam([d[0], y - 5.2, d[1]], [d[0], y, d[1]], .3, YEL); const k = bag.at(...a), col = rgb('#7d2b26'); flat(k, [[a[0], y, a[1]], [d[0], y - .5, d[1]], [c[0], y + 1.2, c[1]], [b[0], y + 1.8, b[1]]], [0, 1, 0], col); const e = f(u + 6.3, 21), g = f(u + 6.3, 29); flat(k, [[b[0], y + 1.8, b[1]], [c[0], y + 1.2, c[1]], [g[0], y - .5, g[1]], [e[0], y, e[1]]], [0, 1, 0], col); } const n = [-Math.sin(A), 0, -Math.cos(A)], s = f(0, 17.6); sign('BHUBANESWAR BEHERA AUDITORIUM', s[0], G(...s) + 9, s[1], n, 24, 1.5, '#7a3029', '#fff'); }
  // Main gate: brick portal with tall fins, then the white arch inside
  { const x = -1123, z = 66, A = rad(103), f = frame(x, z, A), y = G(x, z), n = [-Math.sin(A), 0, -Math.cos(A)]; w.gate = { x, z }; let p;
    for (const u of [-6.4, 6.4]) { p = f(u, 0); box(p[0], y - .5, p[1], 2.4, 7.4, 3.4, A, BRICK, 7, true); } p = f(0, 0); box(p[0], y + 5.2, p[1], 15.2, 1.9, 3.4, A, BRICK); for (const v of [1.73, -1.73]) { p = f(0, v); sign('NATIONAL INSTITUTE OF TECHNOLOGY  ·  ROURKELA', p[0], y + 6.1, p[1], v > 0 ? n : n.map(a => -a), 13, .8, 'rgba(0,0,0,0)', '#f4ead8'); }
    [[10.4, 10], [11.9, 11.4], [13.4, 12.8]].forEach(([u, h]) => { p = f(u, 0); box(p[0], y - .5, p[1], .9, h, 2.6, A, BRICK, 7, true); p = f(u + .5, 0); box(p[0], y + h - 2.6, p[1], .12, 2, 2.4, A, WHITE); }); for (const u of [-11.4, 17.2]) { p = f(u, 0); box(p[0], y - .5, p[1], 4.4, 3.3, 3.6, A, WHITE, 7, true); box(p[0], y + 2.8, p[1], 5.6, .28, 5, A, BRICK); }
    const q0 = f(0, -34), yy = G(...q0); for (let i = 0; i < 22; i++) { const a0 = i / 22 * Math.PI, a1 = (i + 1) / 22 * Math.PI, P = a => { const c = f(Math.cos(a) * 9.5, -34); return [c[0], yy + 1.6 + Math.sin(a) * 5.8, c[1]]; }; beam(P(a0), P(a1), .75, WHITE); } for (const u of [-9.5, 9.5]) { p = f(u, -34); box(p[0], yy - .4, p[1], 2.2, 2.6, 2.2, A, rgb('#c4552c'), 7, true); } }
  // Swimming pool with its turquoise stand
  { const A = rad(-69.5), f = frame(-9, -457, A), y = G(-9, -457) + .25; const deck = (u, v, a, b, h, c) => { const p = f(u, v); box(p[0], y - .7, p[1], a, h + .7, b, A, c); }; deck(0, 14, 62, 6, .02, WHITE); deck(0, -14, 62, 6, .02, WHITE); deck(-28.5, 0, 5, 22, .02, WHITE); deck(28.5, 0, 5, 22, .02, WHITE); for (let i = 0; i < 5; i++) deck(0, 18.5 + i * .9, 50, .9, .5 + i * .45, rgb(i % 2 ? '#3fb3ad' : '#7fd0ca')); w.pool = { x: -9, z: -457, a: A, y: y - .22, w: 52, d: 22 };
    const c4 = [f(-32, 17), f(32, 17), f(32, -17), f(-32, -17)]; for (let i = 0; i < 4; i++) segs.push([...c4[i], ...c4[(i + 1) % 4]]); lab.push({ name: 'Swimming Pool', x: f(0, -20)[0], z: f(0, -20)[1] }); }
  // Stadium stand
  { const f = frame(268, -540, rad(-70)); for (let i = 0; i < 7; i++) { const p = f(0, i * .9); box(p[0], G(268, -540) - .3, p[1], 34, .7 + i * .45, .9, rad(-70), i % 2 ? rgb('#c9c4b8') : rgb('#b7b1a4'), 7, i === 0 || i === 6); } }
  w.clear = [[w.gate.x, w.gate.z, 20], [w.gate.x + 33, w.gate.z - 8, 13], [-467, -386, 13], [-475, -402, 9], [-459, -370, 9], [-441, -333, 20], [-9, -457, 38], [268, -540, 22], [-524, -272, 26]]; lab.push({ name: 'Main Gate', x: -1108, z: 62 }, { name: 'Dilip Tirkey Stadium', x: 225, z: -535 }, { name: 'Sachin Tendulkar Stadium', x: 357, z: -524 }, { name: 'M. Visvesvaraya Hall', x: 200, z: -232 }, { name: 'Hexagon', x: 239, z: -405 }, { name: 'Banyan Tree', x: 203, z: -286 }, { name: 'NCC Ground', x: -440, z: -470 }, { name: 'Pond', x: 230, z: -110 });
}
