// 所有零件共用同一組光：左上後方冷而低的主光（帶影子）、天地環境、柱心那根直立的燈絲。單位公分，線性光。
import { THREE } from '../core.js';
import { noiseTexture, HANDOFF } from '../stone.js';

const V3 = a => ({ value: new THREE.Vector3(...a) });
export function makeLight() {
  const k = HANDOFF.look;
  return { N3: { value: noiseTexture(THREE) }, keyDir: V3(new THREE.Vector3(...k.keyDir).normalize().toArray()), keyColor: V3(k.keyColor), sky: V3(k.sky), ground: V3(k.ground),
    lamp: { value: 0 }, body: { value: new THREE.Vector4(0, 7.5, .65, 1) }, // 發光的柱身：下緣、上緣（世界 y）、半徑、強度
    shMap: { value: null }, shMat: { value: new THREE.Matrix4() }, shOn: { value: 0 }, haze: V3(HANDOFF.bg) };
}

export const VERT_HEAD = `precision highp float; precision highp int; uniform mat4 modelMatrix, viewMatrix, projectionMatrix;`;
export const LIGHT = `precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DShadow;
uniform sampler3D N3; uniform sampler2DShadow shMap; uniform mat4 shMat, modelMatrix; uniform vec3 cameraPosition, keyDir, keyColor, sky, ground, haze; uniform vec4 body; uniform float lamp, shOn;
const float PI=3.14159265;
vec4 n3(vec3 p){ return texture(N3,p*.09375); }
float sat(float x){ return clamp(x,0.,1.); }
// 燈光的顏色照照片量來的：弱的時候深琥珀，強的時候往金黃走，再強就由最後一道收成白
vec3 amber(float i){ return i*vec3(1.,.44,.066+.135*smoothstep(.3,1.5,i)); }
// 直立線光源照到一點的量（解析積分）。軸心在 x=z=0；r0 是離軸心最近的距離下限
float lineE(vec3 P, vec3 N, float y0, float y1, float r0){ float l=length(P.xz), r=max(l,r0), a=y0-P.y, b=y1-P.y, r2=r*r; vec2 e=-P.xz/max(l,1e-4);
  float H=(b/(r2+b*b)+atan(b/r)/r)-(a/(r2+a*a)+atan(a/r)/r), V=r*(1./(r2+a*a)-1./(r2+b*b)); return max(0.,.5*(dot(N.xz,e)*H+N.y*V)); }
vec3 bodyLight(vec3 P, vec3 N){ return amber(1.)*lamp*body.w*lineE(P,N,body.x,body.y,body.z); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float shadow(vec3 P, vec3 N){ if(shOn<.5) return 1.; vec3 c=(shMat*vec4(P+N*.035,1.)).xyz; if(c.z>1.||any(greaterThan(abs(c.xy-.5),vec2(.5)))) return 1.; float s=0., a=ign(gl_FragCoord.xy)*6.2832; for(int i=0;i<6;i++){ float r=sqrt((float(i)+.5)/6.)*.0042, t=a+float(i)*2.39996; s+=texture(shMap,vec3(c.xy+r*vec2(cos(t),sin(t)),c.z)); } return s/6.; }
vec3 env(vec3 d){ return mix(ground,sky,smoothstep(-.35,.75,d.y)); }
// 主光其實是左上後方一片柔光罩：離它近的地方亮、遠的地方暗；倒影是一大塊軟的亮
float keyAt(vec3 P){ vec3 d=keyDir*21.+vec3(0,4,0)-P; return 441./dot(d,d); }
float softbox(vec3 R){ return smoothstep(.52,.97,dot(R,keyDir)); }
float fres(float nv, float f0){ return f0+(1.-f0)*pow(1.-sat(nv),5.); }
float ggx(vec3 N, vec3 V, vec3 L, float r){ vec3 H=normalize(V+L); float a=r*r, nh=sat(dot(N,H)), nl=sat(dot(N,L)), nv=max(.05,dot(N,V)), d=nh*nh*(a*a-1.)+1., k=a*.5; return a*a/(PI*d*d)/(4.*mix(nl,1.,k)*mix(nv,1.,k))*nl; }
// 列印的層紋：一層 0.02 公分，每層擠出量不同；看不清楚的距離自動淡掉
vec2 layers(float y, float ang, float px){ float L=y/.02, i=floor(L), f=L-i, k=sat(1.6-px/.011); float a=fract(sin(i*12.9898)*43758.5453), w=sin(ang*2.+a*40.)*.5+.5;
  float m=n3(vec3(ang*.6,y*5.5,3.)).a*sat(1.6-px/.05); return vec2(((f-.5)*(.55+.9*a*w))*k, (a-.5)*.5*k+m); }
`;

// 主光的影子：所有會擋光的零件共用幾何與矩陣，換一份只寫深度的材質再畫一次
export class Shadow {
  constructor(L, size = 1024) {
    this.L = L; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 80); this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.pairs = [];
    const t = this.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); const d = t.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; L.shMap.value = d;
    this.bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5 - .0008, 0, 0, 0, 1);
  }
  add(src, material) { const m = new THREE.Mesh(src.geometry, material); m.frustumCulled = false; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.matrixWorld = src.matrixWorld; this.scene.add(m); this.pairs.push([src, m]); }
  render(renderer, center, radius) {
    const c = this.cam; c.left = c.bottom = -radius; c.right = c.top = radius; c.position.copy(this.L.keyDir.value).multiplyScalar(40).add(center); c.up.set(0, 1, 0); c.lookAt(center); c.updateProjectionMatrix(); c.updateMatrixWorld(); this.L.shMat.value.multiplyMatrices(this.bias, c.projectionMatrix).multiply(c.matrixWorldInverse);
    for (const [s, m] of this.pairs) { let v = true; for (let o = s; o; o = o.parent) v &&= o.visible; m.visible = v; } renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, c); this.L.shOn.value = 1;
  }
  dispose() { this.rt.depthTexture.dispose(); this.rt.dispose(); }
}
export const depthMaterial = (vertexShader, uniforms = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader: 'precision mediump float; out vec4 o; void main(){ o=vec4(1.); }', uniforms, side: THREE.DoubleSide, colorWrite: false });
export const PLAIN_DEPTH = `${VERT_HEAD} in vec3 position; void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`;

// 單調三次插值：照尺寸圖的點走，不會自己鼓出來
export function pchip(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0]), n = p.length, h = [], d = [], m = new Array(n).fill(0); for (let i = 0; i < n - 1; i++) { h[i] = p[i + 1][0] - p[i][0]; d[i] = (p[i + 1][1] - p[i][1]) / h[i]; }
  for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); } m[0] = d[0]; m[n - 1] = d[n - 2];
  return x => { x = Math.min(p[n - 1][0], Math.max(p[0][0], x)); let i = 0; while (i < n - 2 && x > p[i + 1][0]) i++; const H = h[i], t = (x - p[i][0]) / H, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * H * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * H * m[i + 1]; };
}
