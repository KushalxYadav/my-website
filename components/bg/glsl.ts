// Shared GLSL chunks.

export const SNOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
`;

/** The ribbon field: an S-curve that twists, breathes and morphs with scroll. */
export const STRAND_FIELD = /* glsl */ `
uniform float uTime;
uniform float uScroll;
uniform float uAspect;
uniform vec2 uMouse;
uniform float uMouseAmt;

vec3 baseCurve(float t){
  float s = uScroll;
  float span = uAspect * 1.25 + 0.45;
  float x = (t * 2.0 - 1.0) * span;
  float ph = s * 4.4;
  float y = 0.42 * sin(t * 5.6 - 2.6 + ph * 0.55)
          + (t - 0.5) * (1.05 * cos(ph * 0.33 + 0.4))
          + 0.12 * sin(t * 2.3 + ph)
          - 0.22 * cos(ph * 0.5);
  y += 0.10 * sin(uTime * 0.05 + t * 2.0);
  float z = 0.45 * sin(t * 3.1 + ph * 0.7 + 1.0);
  return vec3(x, y, z);
}

vec3 strandPos(float t, float lane, float seed){
  vec3 c  = baseCurve(t);
  vec3 c2 = baseCurve(t + 0.003);
  vec2 tg = normalize(c2.xy - c.xy + 1e-6);
  vec3 N  = vec3(-tg.y, tg.x, 0.0);
  float w = 0.27 + 0.21 * sin(t * 4.1 + uTime * 0.045 + uScroll * 5.0 + 1.3)
                 + 0.06 * sin(t * 10.5 - uTime * 0.07);
  float a = t * 4.6 + uTime * 0.03 + uScroll * 2.6 + seed * 0.12;
  float ca = cos(a);
  vec3 off = N * (0.42 + 0.58 * ca) * lane * w + vec3(0.0, 0.0, 1.0) * sin(a) * lane * w * 1.2;
  float n  = snoise(vec3(t * 2.1 - uTime * 0.035, lane * 1.6 + seed * 0.11, uTime * 0.02 + uScroll * 0.8));
  float n2 = snoise(vec3(t * 6.5 + seed * 3.1, uTime * 0.045, lane * 3.7));
  float fray = 0.6 + abs(lane) * 1.4;
  return c + off + N * (n * 0.07 + n2 * 0.016) * fray + vec3(0.0, 0.0, n * 0.1);
}

vec4 projectP(vec3 p){
  vec4 clip = vec4(p.x / uAspect, p.y, 0.0, 1.0 + p.z * 0.3);
  // gentle push away from the cursor (aspect-corrected)
  vec2 ndc = clip.xy / clip.w;
  vec2 d = vec2((ndc.x - uMouse.x) * uAspect, ndc.y - uMouse.y);
  float f = exp(-dot(d, d) * 14.0) * 0.07 * uMouseAmt;
  ndc += normalize(d + 1e-5) * f / vec2(uAspect, 1.0);
  clip.xy = ndc * clip.w;
  return clip;
}

`;

export const STRAND_COLOR = /* glsl */ `
const vec3 C_BLUE   = vec3(0.231, 0.510, 0.965);
const vec3 C_BRIGHT = vec3(0.302, 0.659, 1.000);
const vec3 C_CYAN   = vec3(0.133, 0.827, 0.933);
const vec3 C_INDIGO = vec3(0.388, 0.400, 0.945);

vec3 strandColor(float t, float lane){
  vec3 col = mix(C_BLUE, C_BRIGHT, 0.5 + 0.5 * sin(t * 6.0 + lane * 2.0));
  col = mix(col, C_CYAN, smoothstep(0.6, 1.0, t + lane * 0.15) * 0.75);
  col = mix(col, C_INDIGO, smoothstep(0.35, 1.0, abs(lane)) * 0.85 * (1.0 - t * 0.45));
  return col;
}
`;
