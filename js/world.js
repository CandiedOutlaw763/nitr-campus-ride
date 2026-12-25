import { T, clamp, lerp, patch, image, texture, pixels, shared, SKY_GLSL, NOISE_GLSL, PATCH_GLSL, patchUniform, rgb, random } from './core.js';
export async function loadWorld(q, tick) {
  const get = async f => { const r = await fetch(f); tick(); return r; };
  const [wj, nb, fb, tb, gi, mi, ti] = await Promise.all([get('data/world.json').then(r => r.json()), get('data/near.bin').then(r => r.arrayBuffer()), get('data/far.bin').then(r => r.arrayBuffer()), get('data/trees.bin').then(r => r.arrayBuffer()),
    image('data/ground.png').then(i => (tick(), i)), image('data/mask.jpg'), image('data/tint.jpg')]);
  const [X0, X1, Z0, Z1] = wj.rect, [NW, NH, NS] = wj.near, [lo, hi] = wj.h;
  const dec = b => Float32Array.from(new Uint16Array(b), v => lo + v / 65535 * (hi - lo)), H = dec(nb), F = dec(fb);
  const [FW, FH, FS, FX, FZ] = wj.far;
  // height of the triangle under a point, so wheels and feet sit exactly on the drawn ground
  const cell = (A, w, h, u, v) => { const i = clamp(Math.floor(u), 0, w - 2), j = clamp(Math.floor(v), 0, h - 2), a = u - i, b = v - j, k = j * w + i; return a + b <= 1 ? A[k] + (A[k + 1] - A[k]) * a + (A[k + w] - A[k]) * b : A[k + w + 1] + (A[k + w] - A[k + w + 1]) * (1 - a) + (A[k + 1] - A[k + w + 1]) * (1 - b); };
  const inside = (x, z) => x >= X0 && x <= X1 && z >= Z0 && z <= Z1;
  const height = (x, z) => inside(x, z) ? cell(H, NW, NH, (x - X0) / NS, (z - Z0) / NS) : cell(F, FW, FH, (x - FX) / FS, (z - FZ) / FS);
  const gp = pixels(gi, 2048, 1024).data, mp = pixels(mi, 1024, 512).data;
  const sample = (d, w, h, x, z, c) => { const i = clamp((x - X0) / (X1 - X0) * w | 0, 0, w - 1), j = clamp((z - Z0) / (Z1 - Z0) * h | 0, 0, h - 1); return d[(j * w + i) * 4 + c]; };
  const field = (x, z, c) => { const u = clamp((x - X0) / (X1 - X0) * 2048 - .5, 0, 2046.99), v = clamp((z - Z0) / (Z1 - Z0) * 1024 - .5, 0, 1022.99), i = u | 0, j = v | 0, a = u - i, b = v - j, k = (j * 2048 + i) * 4 + c; return ((gp[k] * (1 - a) + gp[k + 4] * a) * (1 - b) + (gp[k + 8192] * (1 - a) + gp[k + 8196] * a) * b - 128) / 30; };
  const road = (x, z) => field(x, z, 0), path = (x, z) => field(x, z, 1), pitch = (x, z) => field(x, z, 2), grassy = (x, z) => sample(mp, 1024, 512, x, z, 1) / 255;
  return { data: wj, H, F, height, inside, road, path, pitch, grassy, trees: new Uint16Array(tb), img: { ground: gi, mask: mi, tint: ti }, X0, X1, Z0, Z1, NW, NH, NS, FW, FH, FS, FX, FZ };
}
export async function buildGround(scene, w, q, tick) {
  const N = q.detail, names = ['grass', 'dirt', 'asphalt', 'paving', 'litter'], buf = new Uint8Array(N * N * 4 * names.length);
  await Promise.all(names.map(async (n, i) => { buf.set(pixels(await image(`tex/${n}.webp`), N, N).data, i * N * N * 4); tick(); }));
  const det = new T.DataArrayTexture(buf, N, N, names.length); Object.assign(det, { colorSpace: T.SRGBColorSpace, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, anisotropy: q.aniso }); det.needsUpdate = true;
  const tG = texture(w.img.ground, { srgb: false, aniso: q.aniso, mips: false }), tM = texture(w.img.mask, { srgb: false }), tT = texture(w.img.tint, { srgb: true });
  const uniforms = { tD: { value: det }, tG: { value: tG }, tM: { value: tM }, tT: { value: tT }, uR: { value: new T.Vector4(w.X0, w.Z0, w.X1 - w.X0, w.Z1 - w.Z0) }, ...patchUniform }; w.tex = uniforms;
  const mat = patch(new T.MeshLambertMaterial(), { key: 'ground', uniforms, vhead: 'varying vec3 vW;', vert: [['#include <fog_vertex>', '#include <fog_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;']],
    fhead: `precision highp sampler2DArray;varying vec3 vW;uniform sampler2DArray tD;uniform sampler2D tG,tM,tT;uniform vec4 uR;${PATCH_GLSL}
      vec2 gx_,gy_;vec3 dt(float l,vec2 p,float k){return mix(textureGrad(tD,vec3(p*k,l),gx_*k,gy_*k).rgb,textureGrad(tD,vec3(p.yx*k*.31+.37,l),gx_.yx*k*.31,gy_.yx*k*.31).rgb,.42);}`,
    frag: [['#include <map_fragment>', `gx_=dFdx(vW.xz);gy_=dFdy(vW.xz);vec2 ru=(vW.xz-uR.xy)/uR.zw;vec3 g=(texture2D(tG,ru).rgb*255.-128.)/30.,m=texture2D(tM,ru).rgb;
      float n=pn(vW.xz*.23),n2=pn(vW.xz*1.7),n3=pn(vW.xz*.035),aa=max(fwidth(g.r),.03),rd=smoothstep(aa,-aa,g.r),pv=smoothstep(aa,-aa,g.g)*(1.-rd);vec3 c=vec3(0.),di=vec3(0.);
      float edge=smoothstep(-.8,.05,g.r+(n2-.5)*.7)*.62,shoulder=smoothstep(1.7,.1,g.r+(n2-.5)*1.2)*.72,pt=smoothstep(.12,-.12,g.b),gw=smoothstep(.22,.62,m.g*(.62+.38*n)+(n2-.5)*.3),lw=smoothstep(.45,.95,m.b+(n-.5)*.5)*.72;
      if(rd<.99||edge>.01){vec3 q=dt(1.,vW.xz,.22);di=mix(vec3(dot(q,vec3(.4,.4,.2))),q,.55)*vec3(1.22,1.08,.92);}
      if(rd<.99){vec3 gr=di;if(gw>.01||pt>.01)gr=dt(0.,vW.xz,.34)*mix(vec3(.80,.90,.60),vec3(.62,.82,.50),n3)*1.14;c=mix(di,gr,gw);if(lw>.02)c=mix(c,dt(4.,vW.xz,.3)*vec3(1.,.9,.72),lw);
        c*=mix(vec3(1.),clamp(texture2D(tT,ru).rgb*2.6,0.,1.7),.3);c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,.84);c=mix(c,di*1.06,shoulder);c=mix(c,mix(di*vec3(1.16,1.05,.92),gr,smoothstep(.55,.9,m.g*n+.18)*.5),pt);
        if(pv>.01){vec3 pa=dt(3.,vW.xz,.42)*vec3(1.02,.93,.84);c=mix(c,mix(pa,di,smoothstep(-.35,.05,g.g+(n2-.5)*.3)*.5),pv);}}
      if(rd>.005){vec3 as=dt(2.,vW.xz,.3)*mix(.82,1.12,n3)*mix(1.,.86,smoothstep(.5,.75,pn(vW.xz*vec2(.11,.09)+4.)));c=mix(c,mix(as,di*.95,edge),rd);}
      diffuseColor.rgb=c*mix(1.,m.r,.5);`]] });
  const group = new T.Group(); group.name = 'ground'; const CW = 44, idx = [];
  for (let cz = 0; cz < 4; cz++) for (let cx = 0; cx < 8; cx++) {
    const nx = CW + 1, P = new Float32Array(nx * nx * 3), Nn = new Float32Array(nx * nx * 3), I = [];
    for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) { const gx = cx * CW + i, gz = cz * CW + j, k = j * nx + i, h = (a, b) => w.H[clamp(b, 0, w.NH - 1) * w.NW + clamp(a, 0, w.NW - 1)]; P.set([w.X0 + gx * 8, h(gx, gz), w.Z0 + gz * 8], k * 3); const n = new T.Vector3(h(gx - 1, gz) - h(gx + 1, gz), 16, h(gx, gz - 1) - h(gx, gz + 1)).normalize(); Nn.set([n.x, n.y, n.z], k * 3);
      if (i < CW && j < CW) I.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1); }
    const ge = new T.BufferGeometry(); ge.setAttribute('position', new T.BufferAttribute(P, 3)); ge.setAttribute('normal', new T.BufferAttribute(Nn, 3)); ge.setIndex(I); const me = new T.Mesh(ge, mat); me.receiveShadow = true; me.matrixAutoUpdate = false; group.add(me);
  }
  // the hills and town beyond the detailed area
  { const P = [], I = [], nw = w.FW; for (let j = 0; j < w.FH; j++) for (let i = 0; i < nw; i++) { const x = w.FX + i * w.FS, z = w.FZ + j * w.FS; P.push(x, w.F[j * nw + i] - (w.inside(x, z) ? 6 : 0), z); }
    for (let j = 0; j < w.FH - 1; j++) for (let i = 0; i < nw - 1; i++) { const x = w.FX + i * w.FS, z = w.FZ + j * w.FS; if (x > w.X0 + 40 && x + w.FS < w.X1 - 40 && z > w.Z0 + 40 && z + w.FS < w.Z1 - 40) continue; const k = j * nw + i; I.push(k, k + nw, k + 1, k + 1, k + nw, k + nw + 1); }
    const ge = new T.BufferGeometry(); ge.setAttribute('position', new T.Float32BufferAttribute(P, 3)); ge.setIndex(I); ge.computeVertexNormals();
    const fm = patch(new T.MeshLambertMaterial(), { key: 'far', vhead: 'varying vec3 vW;', vert: [['#include <fog_vertex>', '#include <fog_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;']], fhead: `varying vec3 vW;${NOISE_GLSL}`,
      frag: [['#include <map_fragment>', 'float n=vn(vW.xz*.012)*.6+vn(vW.xz*.05)*.4,t=vn(vW.xz*.16);vec3 forest=mix(vec3(.030,.052,.014),vec3(.075,.105,.028),t),field=mix(vec3(.16,.15,.06),vec3(.25,.18,.10),t);diffuseColor.rgb=mix(field,forest,smoothstep(.38,.55,n+max(0.,vW.y-14.)*.02));']] });
    const me = new T.Mesh(ge, fm); me.matrixAutoUpdate = false; group.add(me); }
  group.traverse(o => { o.renderOrder = 1; }); scene.add(group);
  // ponds
  const wm = new T.ShaderMaterial({ transparent: true, fog: true, uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, {}]), vertexShader: `varying vec3 vW;\n#include <fog_pars_vertex>\nvoid main(){vec4 p=modelMatrix*vec4(position,1.);vW=p.xyz;vec4 mvPosition=viewMatrix*p;gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `varying vec3 vW;uniform float uTime,uNight;uniform vec3 uCol;${SKY_GLSL}${NOISE_GLSL}\n#include <fog_pars_fragment>\nvoid main(){vec2 p=vW.xz;float t=uTime;vec2 a=p*.55+vec2(t*.35,t*.21),b=p*1.35-vec2(t*.28,t*.4);float e=.12;vec2 g=vec2(vn(a+vec2(e,0.))-vn(a-vec2(e,0.)),vn(a+vec2(0.,e))-vn(a-vec2(0.,e)))+.6*vec2(vn(b+vec2(e,0.))-vn(b-vec2(e,0.)),vn(b+vec2(0.,e))-vn(b-vec2(0.,e)));
      vec3 v=normalize(cameraPosition-vW);float d=distance(cameraPosition,vW);vec3 n=normalize(vec3(-g.x*.34*min(1.,30./d),1.,-g.y*.34*min(1.,30./d)));float f=.03+.97*pow(1.-max(dot(n,v),0.),5.);vec3 r=reflect(-v,n);r.y=abs(r.y);
      vec3 c=mix(uCol*mix(1.,.08,uNight),min(sky(r),vec3(3.)),clamp(f,0.,.72));gl_FragColor=vec4(c,.96);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n}` });
  const waterMat = c => { const m = wm.clone(); Object.assign(m.uniforms, { tSky: shared.tSky, uTime: shared.uTime, uNight: shared.uNight, uCol: { value: new T.Color(c) } }); return m; };
  const pond = waterMat('#1d3128'); w.waterMat = waterMat; w.ponds = [];
  for (const p of w.data.water) { const pts = []; for (let i = 0; i < p.p.length; i += 2) pts.push(new T.Vector2(p.p[i], -p.p[i + 1])); const cx = pts.reduce((a, v) => a + v.x, 0) / pts.length, cz = -pts.reduce((a, v) => a + v.y, 0) / pts.length; if (Math.abs(cx + 9) < 25 && Math.abs(cz + 457) < 25) continue; w.ponds.push(p.p); const me = new T.Mesh(new T.ShapeGeometry(new T.Shape(pts)).rotateX(-Math.PI / 2), pond); me.position.y = p.y; me.renderOrder = 2; scene.add(me); }
  w.inWater = (x, z) => w.ponds.some(p => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; });
  return group;
}
