// Turns Microsoft Rocketbox avatars (MIT) into small files the game animates on the graphics chip:
// two levels of detail, 23 bones, and every animation frame stored as bone rotations + positions.
// Usage: node bake_people.mjs <folder with fbx/ and anim/> <output folder>   (needs three, meshoptimizer)
import fs from 'fs'; import * as T from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { MeshoptSimplifier as MS } from 'meshoptimizer';
console.warn = console.log = ((l) => (...a) => { if (!String(a[0]).includes('FBXLoader')) l(...a); })(console.log);
globalThis.window = globalThis.self = globalThis;
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {} }) };
const [,, SRC, OUT] = process.argv; await MS.ready; MS.useExperimentalFeatures = true;
const L = new FBXLoader(), rd = f => { const b = fs.readFileSync(f); return L.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const V = (x, y, z) => new T.Vector3(x, y, z);
const S = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'], LR = ['Clavicle', 'UpperArm', 'Forearm', 'Hand', 'Thigh', 'Calf', 'Foot', 'Toe0'];
const KEEP = [...S, ...LR.map(b => 'L_' + b), ...LR.map(b => 'R_' + b)].map(b => 'Bip01_' + b);
const PEOPLE = { m1: 'Male_Adult_08', m2: 'Male_Adult_09', m3: 'Male_Adult_11', m4: 'Male_Adult_17', m5: 'Male_Adult_14', f1: 'Female_Adult_05', f2: 'Female_Adult_08', f3: 'Female_Adult_14', g1: 'Security_Male_01' };
const anim = {}, clip = f => anim[f] ??= rd(`${SRC}/anim/${f}.fbx`).animations[0];
const wp = b => b.getWorldPosition(V());
function turn(bone, from, to) { // rotate a bone in world space
  const q = new T.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
  const w = bone.getWorldQuaternion(new T.Quaternion()).premultiply(q), p = bone.parent.getWorldQuaternion(new T.Quaternion()).invert();
  bone.quaternion.copy(p.multiply(w)); bone.updateMatrixWorld(true);
}
function reach(a, b, c, target, pole) { // two-bone IK
  const A = wp(a), l1 = wp(b).distanceTo(A), l2 = wp(c).distanceTo(wp(b)); const d = target.clone().sub(A), D = Math.min(d.length(), (l1 + l2) * .995); d.normalize();
  const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), y = Math.sqrt(Math.max(0, l1 * l1 - x * x)), n = pole.clone().sub(d.clone().multiplyScalar(pole.dot(d))).normalize();
  const E = A.clone().addScaledVector(d, x).addScaledVector(n, y);
  turn(a, wp(b).sub(A), E.clone().sub(A)); turn(b, wp(c).sub(wp(b)), A.clone().addScaledVector(d, D).sub(wp(b)));
}
function basis(bone, f0, u0, f1, u1) { // turn so that direction f0 (with up-ish u0) becomes f1 (with u1)
  const m = (f, u) => { const z = f.clone().normalize(), x = u.clone().cross(z).normalize(); return new T.Matrix4().makeBasis(x, z.clone().cross(x), z); };
  const q = new T.Quaternion().setFromRotationMatrix(m(f1, u1).multiply(m(f0, u0).invert()));
  const w = bone.getWorldQuaternion(new T.Quaternion()).premultiply(q), p = bone.parent.getWorldQuaternion(new T.Quaternion()).invert();
  bone.quaternion.copy(p.multiply(w)); bone.updateMatrixWorld(true);
}
for (const [id, file] of Object.entries(PEOPLE)) {
  const fem = id[0] === 'f', g = fem ? 'f' : 'm';
  const root = rd(`${SRC}/fbx/${file}.fbx`); root.updateMatrixWorld(true);
  let mesh; root.traverse(o => { if (o.isSkinnedMesh && (!mesh || o.geometry.attributes.position.count > mesh.geometry.attributes.position.count)) mesh = o; });
  const B = {}; root.traverse(o => { if (o.isBone && !B[o.name]) B[o.name] = o; });
  const bones = mesh.skeleton.bones, inv = mesh.skeleton.boneInverses, bind = mesh.bindMatrix;
  const mixer = new T.AnimationMixer(root); let act;
  const pose = (f, t) => { if (act?.f !== f) { mixer.stopAllAction(); act = mixer.clipAction(clip(f)); act.f = f; act.play(); } mixer.setTime(t); root.updateMatrixWorld(true); };
  const feet = () => Math.min(wp(B.Bip01_L_Toe0).y, wp(B.Bip01_R_Toe0).y);
  // bind pose in metres; loose fingers take their curl from the idle animation
  const own = bones.map(b => { let p = b; while (p && !KEEP.includes(p.name)) p = p.parent; return KEEP.indexOf(p?.name ?? 'Bip01_Pelvis') < 0 ? 0 : KEEP.indexOf(p?.name); });
  const restInv = KEEP.map(k => inv[bones.indexOf(B[k])].clone());
  pose(`${g}_idle_neutral_01`, 1);
  const fix = bones.map((b, i) => { const k = KEEP[own[i]]; return KEEP.includes(b.name) || !/Finger/.test(b.name) ? null : inv[bones.indexOf(B[k])].clone().invert().multiply(B[k].matrixWorld.clone().invert()).multiply(b.matrixWorld).multiply(inv[i]); });
  const P = mesh.geometry.attributes.position, N = mesh.geometry.attributes.normal, UV = mesh.geometry.attributes.uv, SI = mesh.geometry.attributes.skinIndex, SW = mesh.geometry.attributes.skinWeight;
  const mat = new Uint8Array(P.count); for (const gr of mesh.geometry.groups) mat.fill(/head/.test(mesh.material[gr.materialIndex].name) ? 1 : /opacity/.test(mesh.material[gr.materialIndex].name) ? 2 : 0, gr.start, gr.start + gr.count);
  const map = new Map(), vs = [], idx = [];
  for (let i = 0; i < P.count; i++) {
    const w = new Map(); let p = V().fromBufferAttribute(P, i).applyMatrix4(bind), q = V(0, 0, 0), n = V().fromBufferAttribute(N, i);
    for (let k = 0; k < 4; k++) { const j = SI.getComponent(i, k), ww = SW.getComponent(i, k); if (!ww) continue; w.set(own[j], (w.get(own[j]) ?? 0) + ww); q.addScaledVector(fix[j] ? p.clone().applyMatrix4(fix[j]) : p, ww); }
    const ws = [...w].sort((a, b) => b[1] - a[1]).slice(0, 3); const s = ws.reduce((a, b) => a + b[1], 0) || 1; while (ws.length < 3) ws.push([0, 0]);
    const uv = [UV.getX(i) - Math.floor(UV.getX(i)), UV.getY(i) - Math.floor(UV.getY(i))];
    const key = [q.x.toFixed(2), q.y.toFixed(2), q.z.toFixed(2), uv[0].toFixed(3), uv[1].toFixed(3), mat[i], n.x.toFixed(1), n.y.toFixed(1), n.z.toFixed(1)].join();
    if (!map.has(key)) { map.set(key, vs.length); vs.push({ p: q.toArray(), n: n.toArray(), uv, m: mat[i], b: ws.map(a => a[0]), w: ws.map(a => a[1] / s) }); }
    idx.push(map.get(key));
  }
  // simplify, keeping UVs and normals in shape
  const pos = new Float32Array(vs.flatMap(v => v.p)), at = new Float32Array(vs.flatMap(v => [...v.uv, ...v.n, v.m]));
  const lod = n => MS.simplifyWithAttributes(new Uint32Array(idx), pos, 3, at, 6, [60, 60, 6, 6, 6, 50], null, Math.min(n * 3, idx.length), .12, n < 1000 ? ['Prune'] : [])[0];
  const lods = [lod(3000), lod(620)];
  // animation frames
  const frames = [], clips = {};
  const grab = () => { const f = []; for (let k = 0; k < KEEP.length; k++) { const m = B[KEEP[k]].matrixWorld.clone().multiply(restInv[k]), t = V(), q = new T.Quaternion(), s = V(); m.decompose(t, q, s); f.push([q, t.multiplyScalar(.01)]); } return f; };
  const put = (name, fr, fps) => { clips[name] = [frames.length, fr.length, fps]; for (const f of fr) { frames.push(f); } };
  const seg = (f, t0, dur, fps, fade) => {
    const n = Math.round(dur * fps), a = []; for (let i = 0; i < n; i++) { pose(f, t0 + i / fps); a.push(grab()); }
    const k = Math.round(fade * fps); for (let i = 0; i < k; i++) { pose(f, t0 - (k - i) / fps); const b = grab(), u = (i + 1) / k, c = a[n - k + i]; c.forEach((x, j) => { x[0].slerp(b[j][0], u); x[1].lerp(b[j][1], u); }); }
    return a;
  };
  // Walking and running clips travel forward. Take that travel out so the body stays over the player's own
  // position, and keep its length so the game can match steps to ground covered.
  const stay = (name, f, dur) => {
    const a = seg(f, 0, dur, 30, 0), n = a.length, at = t => { pose(f, t); return wp(B.Bip01_Pelvis).multiplyScalar(.01); }, p = Array.from({ length: n }, (_, i) => at(i / 30));
    const go = p[n - 1].clone().sub(p[0]).multiplyScalar(n / (n - 1)), mid = V(0, 0, 0); p.forEach((q, i) => mid.addScaledVector(q, 1 / n).addScaledVector(go, -i / n / n));
    a.forEach((fr, i) => fr.forEach(b => { b[1].x -= mid.x + go.x * i / n; b[1].z -= mid.z + go.z * i / n; }));
    put(name, a, 30); clips[name].push(+Math.hypot(go.x, go.z).toFixed(3));
  };
  stay('walk', `${g}_walk_neutral_01`, 1.2); stay('run', 'm_run_neutral_01', .7333);
  put('idle', seg(`${g}_idle_neutral_01`, 1, 5, 24, .8), 24); put('talk', seg(`${g}_gestic_talk_neutral_01`, 3, 7, 24, .8), 24);
  put('phone', seg(`${g}_cell_phone_textmessage`, 8, 4, 20, .8), 20); put('sit', seg(`${g}_sit_chair_idle_neutral_01`, 3, 4, 15, .8), 15);
  // riding: x right hand side negative, y up, z forward, centimetres
  pose(`${g}_idle_neutral_01`, 1); const rest = []; root.traverse(o => { if (o.isBone) rest.push([o, o.position.clone(), o.quaternion.clone()]); });
  const ride = (hip, lean, grip, foot, knee) => {
    for (const [o, p, q] of rest) { o.position.copy(p); o.quaternion.copy(q); } root.updateMatrixWorld(true); // start every pose from the same stance
    const pel = B.Bip01_Pelvis, rootB = B.Bip01;
    const d = V(0, hip.y, hip.z).sub(wp(pel)); d.x = -wp(pel).x; const lp = rootB.parent.worldToLocal(wp(rootB).add(d)); rootB.position.copy(lp); root.updateMatrixWorld(true);
    for (const b of ['Spine', 'Spine1', 'Spine2']) { const s = B['Bip01_' + b]; turn(s, V(0, 1, 0), V(0, Math.cos(lean / 3), Math.sin(lean / 3))); }
    turn(B.Bip01_Neck, V(0, 1, 0), V(0, Math.cos(lean * .8), -Math.sin(lean * .8)));
    for (const [s, x] of [['L', 1], ['R', -1]]) {
      const b = n => B[`Bip01_${s}_${n}`];
      const f = foot(s), h = V(x * grip.x, grip.y, grip.z);
      const footDir = wp(b('Toe0')).sub(wp(b('Foot')));
      reach(b('Thigh'), b('Calf'), b('Foot'), V(f.x, f.y + 9, f.z - 7), V(x * knee, .25, 1)); basis(b('Foot'), wp(b('Toe0')).sub(wp(b('Foot'))), V(0, 1, 0), V(x * .06, footDir.y / Math.abs(footDir.z) * 1 - (f.tilt ?? 0), 1), V(0, 1, 0));
      reach(b('UpperArm'), b('Forearm'), b('Hand'), h.clone().add(V(x * 1.5, 3.5, -8.5)), V(x * .55, -1, -.35));
      const fg = wp(b('Finger2')).sub(wp(b('Hand'))), ac = wp(b('Finger1')).sub(wp(b('Finger4'))), up = ac.clone().cross(fg).multiplyScalar(x);
      basis(b('Hand'), fg, up, V(-x * .12, -.34, 1), V(0, 1, .34));
    }
    return grab();
  };
  put('scooter', [ride(V(0, 86, -30), .1, V(31, 101, 34), s => V(s === 'L' ? 13 : -13, 29, 12), .32)], 1);
  put('cycle', Array.from({ length: 24 }, (_, i) => ride(V(0, 99, -24), .13, V(28, 101, 41), s => { const a = i / 24 * 6.2832 + (s === 'L' ? 0 : Math.PI); return Object.assign(V(s === 'L' ? 14 : -14, 30 + 17 * Math.cos(a), 2 + 17 * Math.sin(a)), { tilt: .15 + .2 * Math.sin(a) }); }, .12)), 24);
  put('perch', [ride(V(0, 99, -24), .1, V(28, 101, 41), s => s === 'L' ? V(24, 1, 6) : V(-14, 30, 19), .2)], 1); // one foot on the ground
  // write
  const parts = [], meta = { n: KEEP.length, frames: frames.length, clips, lods: [] }; let off = 0;
  const w = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - b.length % 4) % 4; parts.push(b, Buffer.alloc(pad)); const o = off; off += b.length + pad; return o; };
  const AT = [[0, 0], [.5, 0], [0, .5]];
  for (const li of lods) {
    const m = new Map(), o = [], I = new Uint16Array(li.length); li.forEach((i, k) => { if (!m.has(i)) { m.set(i, o.length); o.push(vs[i]); } I[k] = m.get(i); });
    meta.lods.push({ v: o.length, i: I.length,
      p: w(new Int16Array(o.flatMap(v => v.p.map(c => Math.round(c * 100))))), nr: w(new Int8Array(o.flatMap(v => [...v.n.map(c => Math.round(Math.max(-1, Math.min(1, c)) * 127)), 0]))),
      uv: w(new Uint16Array(o.flatMap(v => [Math.round((AT[v.m][0] + v.uv[0] * .5) * 65535), Math.round((AT[v.m][1] + (1 - v.uv[1]) * .5) * 65535)]))),
      b: w(new Uint8Array(o.flatMap(v => [...v.b, 0]))), w: w(new Uint8Array(o.flatMap(v => [...v.w.map(c => Math.round(c * 255)), 0]))), ix: w(I) });
  }
  const F = new Int16Array(frames.length * KEEP.length * 8); let k = 0, px = null;
  for (const f of frames) { f.forEach(([q, t]) => { F.set([q.x, q.y, q.z, q.w].map(c => Math.round(c * 32767)), k); F.set([...t.toArray().map(c => Math.round(c * 8000)), 0], k + 4); k += 8; }); }
  meta.anim = w(F); const head = Buffer.from(JSON.stringify(meta)), hl = Buffer.alloc(4); const hp = Buffer.alloc((4 - head.length % 4) % 4, 32); hl.writeUInt32LE(head.length + hp.length);
  fs.writeFileSync(`${OUT}/${id}.bin`, Buffer.concat([hl, head, hp, ...parts]));
  const eye = wp(B.Bip01_LEye).sub(wp(B.Bip01_Head)); console.log(id, 'tris', lods.map(l => l.length / 3), 'verts', meta.lods.map(l => l.v), 'frames', frames.length, 'KB', Math.round(fs.statSync(`${OUT}/${id}.bin`).size / 1024), 'faces', eye.toArray().map(c => c.toFixed(1)).join());
}
