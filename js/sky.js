import { T, shared, SKY_GLSL, NOISE_GLSL } from './core.js';
// One picture of the sky is drawn when the time changes, then reused by the dome, water, windows and paint.
export const TIMES = {
  morning: { sun: [.62, .52, -.44], light: '#ffe6c4', power: 4.3, sky: '#9fc4ea', ground: '#a08f70', amb: 2.5, zen: '#2f6db5', hor: '#d9dccb', fog: '#cbd3cd', dens: .00062, cloud: .42 },
  noon: { sun: [.28, .93, .24], light: '#fff6e6', power: 4.6, sky: '#b4d0ee', ground: '#a5966f', amb: 2.6, zen: '#1f62b4', hor: '#cfdde6', fog: '#c6d5de', dens: .0005, cloud: .5 },
  evening: { sun: [-.86, .24, -.34], light: '#ffbd85', power: 4.4, sky: '#b3bfdc', ground: '#a08670', amb: 2.9, zen: '#37558f', hor: '#f3bd86', fog: '#d9b595', dens: .0007, cloud: .55 },
  night: { sun: [.4, .7, -.55], light: '#a9bfff', power: .75, sky: '#4a609a', ground: '#34363f', amb: 1.5, zen: '#060b18', hor: '#1c2740', fog: '#141c2e', dens: .0008, cloud: .35 },
};
export function makeSky(scene, renderer, q) {
  const rt = new T.WebGLRenderTarget(1024, 512, { type: T.HalfFloatType, depthBuffer: false }); rt.texture.mapping = T.EquirectangularReflectionMapping; rt.texture.wrapS = T.RepeatWrapping;
  shared.tSky.value = rt.texture;
  const u = { uSun: { value: new T.Vector3() }, uZen: { value: new T.Color() }, uHor: { value: new T.Color() }, uLight: { value: new T.Color() }, uCloud: { value: 0 }, uNight: shared.uNight };
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `varying vec2 vU;uniform vec3 uSun,uZen,uHor,uLight;uniform float uCloud,uNight;${NOISE_GLSL}
      float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*vn(p);p=p*2.03+vec2(17.,9.);a*=.5;}return s;}
      void main(){float f=(vU.x-.5)*6.28318,t=(vU.y-.5)*3.14159;vec3 d=vec3(cos(t)*cos(f),sin(t),cos(t)*sin(f));
      float y=max(d.y,0.),s=max(dot(d,uSun),0.);vec3 c=mix(uHor,uZen,pow(y,.48));c=mix(c,uHor*1.05,exp(-y*9.)*.8);
      c+=uLight*(pow(s,6.)*.10+pow(s,60.)*.35)*(1.-uNight*.8);
      vec2 p=d.xz/(y+.16)*1.15;float n=fbm(p+fbm(p*1.7)*.6);float k=smoothstep(1.-uCloud,1.18-uCloud*.5,n)*smoothstep(.02,.22,y);
      float n2=fbm(p+uSun.xz*.22);vec3 cc=mix(uHor*.82,vec3(1.)*mix(1.12,.07,uNight),clamp(.62+(n-n2)*2.2,0.,1.))*mix(vec3(1.),uLight,.35);c=mix(c,cc,k*.86);
      if(uNight>.5){vec2 g=floor(vU*vec2(900.,450.));float r=h21(g);c+=vec3(.9,.95,1.)*step(.9965,r)*r*.55*(1.-k)*smoothstep(.02,.3,y);}
      c+=uLight*smoothstep(mix(.99975,.9996,uNight),mix(.99995,.9998,uNight),s)*mix(18.,1.6,uNight)*(1.-k*.8);
      if(d.y<0.)c=mix(uHor,uHor*.5,min(1.,-d.y*3.));gl_FragColor=vec4(c,1.);}` }));
  const qs = new T.Scene(); qs.add(quad); const qc = new T.Camera();
  const dome = new T.Mesh(new T.SphereGeometry(1, 48, 24), new T.ShaderMaterial({ uniforms: { tSky: shared.tSky }, side: T.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*900.,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 vD;${SKY_GLSL}void main(){gl_FragColor=vec4(sky(normalize(vD)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
  dome.frustumCulled = false; dome.renderOrder = 5; scene.add(dome);
  const sun = new T.DirectionalLight('#fff', 3), hemi = new T.HemisphereLight('#fff', '#888', 1); scene.add(sun, sun.target, hemi);
  sun.castShadow = q.shadow > 0; const R = q.shadowRange; Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 420 });
  sun.shadow.mapSize.set(q.shadow || 512, q.shadow || 512); sun.shadow.bias = -.0006; sun.shadow.normalBias = .06; sun.shadow.radius = 2.2;
  scene.fog = new T.FogExp2('#fff', .0006); const pm = new T.PMREMGenerator(renderer); let env;
  const dir = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3();
  const api = { sun, dir, time: '', env: null,
    set(name) {
      const t = TIMES[name]; api.time = name; dir.set(...t.sun).normalize(); shared.uNight.value = name === 'night' ? 1 : 0;
      u.uSun.value.copy(dir); u.uZen.value.set(t.zen); u.uHor.value.set(t.hor); u.uLight.value.set(t.light); u.uCloud.value = t.cloud;
      renderer.setRenderTarget(rt); renderer.render(qs, qc); renderer.setRenderTarget(null);
      env?.dispose(); env = pm.fromEquirectangular(rt.texture); api.env = env.texture;
      sun.color.set(t.light); sun.intensity = t.power; hemi.color.set(t.sky); hemi.groundColor.set(t.ground); hemi.intensity = t.amb; scene.fog.color.set(t.fog); scene.fog.density = t.dens;
      right.crossVectors(new T.Vector3(0, 1, 0), dir).normalize(); up.crossVectors(dir, right); api.onset?.();
    },
    follow(p) { // snap the shadow area to whole texels so shadows don't shimmer
      const tx = 2 * R / sun.shadow.mapSize.x, a = Math.round(p.dot(right) / tx) * tx, b = Math.round(p.dot(up) / tx) * tx, c = p.dot(dir);
      sun.target.position.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, c); sun.position.copy(sun.target.position).addScaledVector(dir, 200); sun.target.updateMatrixWorld();
    } };
  return api;
}
