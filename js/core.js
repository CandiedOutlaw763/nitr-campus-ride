import * as T from 'three';
export { T };
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const turn = (a, b) => { let d = (b - a) % 6.28319; if (d > Math.PI) d -= 6.28319; if (d < -Math.PI) d += 6.28319; return d; };
export const random = s => () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const rgb = h => { const c = new T.Color(h); return [c.r, c.g, c.b]; };       // linear colour

// Smooth random patches in a small repeating picture: far cheaper than computing noise for every pixel.
const noiseTex = (() => { const N = 256, d = new Uint8Array(N * N * 4), r = random(99); [32, 32, 64, 128].forEach((c, k) => { const g = Float32Array.from({ length: c * c }, r); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * c, v = y / N * c, i = u | 0, j = v | 0, a = smooth(0, 1, u - i), b = smooth(0, 1, v - j), q = (m, n) => g[(n % c) * c + m % c]; d[(y * N + x) * 4 + k] = 255 * lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b); } }); const t = new T.DataTexture(d, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; })();
export const PATCH_GLSL = 'uniform sampler2D tNz;float pn(vec2 p){return texture2D(tNz,p*.03125).r;}'; export const patchUniform = { tNz: { value: noiseTex } };
// Four well-spread shadow samples, turned a little at each pixel, in place of three's seventeen.
T.ShaderChunk.shadowmap_pars_fragment = T.ShaderChunk.shadowmap_pars_fragment.replace(/#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \)[\s\S]*?#elif defined\( SHADOWMAP_TYPE_VSM \)/, `#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
  float ga=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));vec2 g1=vec2(cos(ga),sin(ga))*1.7/shadowMapSize,g2=vec2(-g1.y,g1.x)*.8;
  shadow=(texture2DCompare(shadowMap,shadowCoord.xy+g1,shadowCoord.z)+texture2DCompare(shadowMap,shadowCoord.xy-g1,shadowCoord.z)+texture2DCompare(shadowMap,shadowCoord.xy+g2,shadowCoord.z)+texture2DCompare(shadowMap,shadowCoord.xy-g2,shadowCoord.z))*.25;
#elif defined( SHADOWMAP_TYPE_VSM )`);

// Uniforms every world material shares.
export const shared = { uTime: { value: 0 }, tSky: { value: null }, uNight: { value: 0 }, uEye: { value: new T.Vector3() } };
export const SKY_GLSL = `uniform sampler2D tSky; vec3 sky(vec3 d){return textureLod(tSky,vec2(atan(d.z,d.x)*.1591549+.5,asin(clamp(d.y,-1.,1.))*.3183099+.5),0.).rgb;}`;
export const NOISE_GLSL = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}`;

// Adds uniforms and swaps shader chunks in one of three's materials.
export function patch(mat, { uniforms = {}, vert = [], frag = [], vhead = '', fhead = '', key }) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = vhead + '\n' + s.vertexShader; s.fragmentShader = fhead + '\n' + s.fragmentShader;
    for (const [a, b] of vert) s.vertexShader = s.vertexShader.replace(a, b);
    for (const [a, b] of frag) s.fragmentShader = s.fragmentShader.replace(a, b);
  };
  mat.customProgramCacheKey = () => key; return mat;
}
export async function image(url) { const b = await (await fetch(url)).blob(); return createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
export function texture(img, { srgb = true, repeat = false, aniso = 4, mips = true } = {}) {
  const t = new T.Texture(img); t.flipY = false; t.premultiplyAlpha = false; if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping; t.anisotropy = aniso; t.generateMipmaps = mips; if (!mips) t.minFilter = T.LinearFilter; t.needsUpdate = true; return t;
}
export function pixels(img, w = img.width, h = img.height) { const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h); }
