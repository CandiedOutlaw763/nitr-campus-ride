import { T, patch, image, texture } from './core.js';
const IDS = ['m1', 'm2', 'm3', 'm4', 'm5', 'f1', 'f2', 'f3', 'g1'];
const GL = `attribute vec3 iP;attribute vec4 iQ;attribute float iF;attribute vec4 aB,aW;uniform sampler2D tN;varying vec2 vT;
vec3 rq(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void bone(float b,float w,vec3 p,vec3 n,inout vec3 op,inout vec3 on){int x=int(b+.5)*2,y=int(iF+.5);vec4 q=texelFetch(tN,ivec2(x,y),0),t=texelFetch(tN,ivec2(x+1,y),0);op+=w*(rq(q,p)+t.xyz);on+=w*rq(q,n);}`;
const BODY = `vec3 p0=position*.0001,op=vec3(0.),on=vec3(0.);bone(aB.x,aW.x,p0,normal,op,on);if(aW.y>.01)bone(aB.y,aW.y,p0,normal,op,on);if(aW.z>.01)bone(aB.z,aW.z,p0,normal,op,on);vT=uv;`;
export async function loadPeople(scene, q, tick) {
  const all = {};
  await Promise.all(IDS.map(async id => {
    const [b, img] = await Promise.all([fetch(`people/${id}.bin?v=2`).then(r => r.arrayBuffer()), image(`people/${id}.webp`)]); tick();
    const hl = new DataView(b).getUint32(0, true), m = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, hl))), o = 4 + hl;
    const an = Float32Array.from(new Int16Array(b, o + m.anim, m.frames * m.n * 8), (v, i) => i % 8 < 4 ? v / 32767 : v / 8000), tN = new T.DataTexture(an, m.n * 2, m.frames, T.RGBAFormat, T.FloatType); tN.needsUpdate = true;
    const map = texture(img, { aniso: 2 }), uni = { tN: { value: tN }, tP: { value: map } };
    const mat = patch(new T.MeshLambertMaterial({ side: T.DoubleSide }), { key: 'ppl', uniforms: uni, vhead: GL, vert: [['#include <beginnormal_vertex>', BODY + 'vec3 objectNormal=rq(iQ,normalize(on));'], ['#include <begin_vertex>', 'vec3 transformed=rq(iQ,op)+iP;']], fhead: 'uniform sampler2D tP;varying vec2 vT;', frag: [['#include <map_fragment>', 'vec4 l=texture2D(tP,vT);if(l.a<.5)discard;diffuseColor.rgb=l.rgb;']] });
    const dep = patch(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), { key: 'ppld', uniforms: uni, vhead: GL.replace('attribute vec4 aB', 'attribute vec4 aB'), vert: [['#include <begin_vertex>', BODY + 'vec3 transformed=rq(iQ,op)+iP;']] });
    const lods = m.lods.map((l, k) => { const cap = k ? 26 : 10, g = new T.InstancedBufferGeometry(), A = (n, a, s, z) => g.setAttribute(n, new T.BufferAttribute(a, s, z)); A('position', new Int16Array(b, o + l.p, l.v * 3), 3); A('normal', new Int8Array(b, o + l.nr, l.v * 4), 4, true); A('uv', new Uint16Array(b, o + l.uv, l.v * 2), 2, true); A('aB', new Uint8Array(b, o + l.b, l.v * 4), 4); A('aW', new Uint8Array(b, o + l.w, l.v * 4), 4, true); g.setIndex(new T.BufferAttribute(new Uint16Array(b, o + l.ix, l.i), 1));
      for (const [n, s] of [['iP', 3], ['iQ', 4], ['iF', 1]]) { const a = new T.InstancedBufferAttribute(new Float32Array(cap * s), s); a.setUsage(T.DynamicDrawUsage); g.setAttribute(n, a); } g.instanceCount = 0;
      const me = new T.Mesh(g, mat); me.frustumCulled = false; me.castShadow = q.shadow > 0; me.receiveShadow = k === 0; me.customDepthMaterial = dep; me.visible = false; scene.add(me); return { me, g, cap, n: 0 }; });
    all[id] = { m, lods };
  }));
  return { ids: IDS, stride: (id, clip) => all[id].m.clips[clip][3] ?? 1.3, // metres covered by one loop
    begin() { for (const c of Object.values(all)) for (const l of c.lods) l.n = 0; },
    draw(id, lod, x, y, z, qx, qy, qz, qw, clip, t) { const c = all[id], l = c.lods[lod]; if (l.n >= l.cap) return; const i = l.n++, [s, n, f] = c.m.clips[clip] ?? c.m.clips.idle, a = l.g.attributes; a.iP.array.set([x, y, z], i * 3); a.iQ.array.set([qx, qy, qz, qw], i * 4); a.iF.array[i] = s + ((Math.floor(t * f) % n) + n) % n; },
    end() { for (const c of Object.values(all)) for (const l of c.lods) { l.g.instanceCount = l.n; l.me.visible = l.n > 0; if (l.n) for (const n of ['iP', 'iQ', 'iF']) l.g.attributes[n].needsUpdate = true; } } };
}
