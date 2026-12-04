// GLSL for the ΛETHER scene. Units: Schwarzschild radius r_s = 1 (M = 0.5).

import { AE } from "./config";

const f = (x: number) => x.toFixed(4);

/** Shared: palette, hashing, value noise. Colours are linear-light. */
export const COMMON = /* glsl */ `
vec3 srgb2lin(vec3 c){ return pow(c, vec3(2.2)); }
vec3 palette(float x){
  vec3 c0 = srgb2lin(vec3(0.204, 0.125, 0.459)); // #342075 deep violet
  vec3 c1 = srgb2lin(vec3(0.365, 0.267, 0.765)); // #5D44C3 violet
  vec3 c2 = srgb2lin(vec3(0.592, 0.604, 0.918)); // #979AEA lavender
  vec3 c3 = srgb2lin(vec3(0.671, 0.863, 0.965)); // #ABDCF6 ice
  vec3 c4 = srgb2lin(vec3(0.906, 0.953, 0.984)); // #E7F3FB ice white
  x = clamp(x, 0.0, 1.0) * 4.0;
  if (x < 1.0) return mix(c0, c1, x);
  if (x < 2.0) return mix(c1, c2, x - 1.0);
  if (x < 3.0) return mix(c2, c3, x - 2.0);
  return mix(c3, c4, x - 3.0);
}
float hash13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 hash33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vnoise(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Doppler × gravitational shift for gas on a circular orbit at radius r, emitting towards 'toCam'.
float diskShift(float r, vec3 tangent, vec3 toCam){
  float beta = min(sqrt(0.5 / max(r - 1.0, 0.05)), 0.62);
  float gamma = inversesqrt(1.0 - beta * beta);
  float cosT = dot(tangent, toCam);
  float dop = 1.0 / (gamma * (1.0 - beta * cosT));
  float grav = sqrt(max(1.0 - 1.0 / r, 0.0));
  return dop * grav;
}
`;

/**
 * Ray-marched Schwarzschild black hole.
 * Null geodesics are integrated with the standard effective-force form a = -1.5 h² r / |r|⁵ (leapfrog, adaptive step).
 * The far side of the disk bending over the top and the image under the bottom come out of the integration.
 */
export const BLACKHOLE_FRAG = /* glsl */ `
precision highp float;
uniform vec2 uRes;
uniform vec2 uJitter;
uniform vec3 uCamPos, uCamRight, uCamUp, uCamFwd;
uniform float uTanF, uAspect;
uniform vec2 uShift;
uniform float uTime;
uniform int uSteps;
uniform float uStars, uDisk, uLens, uLensPos, uRing, uHorizon, uCore, uExposure;
uniform float uPixAng;
uniform float uSpin;

${COMMON}

const float RIN = ${f(AE.diskInner)};
const float ROUT = ${f(AE.diskOuter)};
const float BC = ${f(AE.criticalB)};

// Very anisotropic fbm: long along the orbit, hairline-thin across it (vinyl grooves).
float grooves(float r, float ang, float blur){
  float acc = 0.0, amp = 0.55, norm = 0.0;
  float A = 2.0, B = 11.0;
  for (int o = 0; o < 5; o++){
    float n = vnoise(vec3(cos(ang) * A, sin(ang) * A, r * B + float(o) * 7.31));
    float ridge = 1.0 - abs(n * 2.0 - 1.0);
    float sharp = mix(14.0, 2.0, blur);
    acc += amp * pow(ridge, sharp);
    norm += amp;
    amp *= 0.62; A *= 1.55; B *= 2.35;
    if (blur > 0.6 && o >= 2) break;
  }
  return acc / norm;
}

// Disk emission at a crossing point c, with the ray's travel direction dir. Returns rgb (HDR) + opacity.
vec4 diskSample(vec3 c, vec3 dir, float blur){
  float r = length(c.xz);
  float ang = atan(c.z, c.x);
  // Keplerian angular speed Ω = sqrt(M / r³), two-phase flow map so the shear never winds up
  float omega = 0.7071 / pow(r, 1.5);
  float T = uTime * 0.035;
  float ph1 = fract(T), ph2 = fract(T + 0.5);
  float w = abs(ph1 * 2.0 - 1.0);
  float period = 60.0;
  float a1 = ang - uSpin * omega * ph1 * period;
  float a2 = ang - uSpin * omega * ph2 * period;
  float tex = mix(grooves(r, a1, blur), grooves(r, a2, blur), w);
  // a little larger-scale turbulence
  float clump = vnoise(vec3(cos(a1) * 1.3, sin(a1) * 1.3, r * 0.9)) * 0.6 + 0.7;

  // Novikov–Thorne-like emissivity: zero at the ISCO, peaks just outside, falls as r⁻³
  float x = RIN / r;
  float emis = pow(x, 3.0) * max(1.0 - sqrt(x), 0.0) * 22.0;
  float edge = smoothstep(RIN, RIN + 0.35, r) * smoothstep(ROUT, ROUT - 3.2, r);

  vec3 tangent = uSpin * normalize(vec3(-c.z, 0.0, c.x));
  float g = diskShift(r, tangent, -normalize(dir));
  float I = emis * pow(g, 3.6) * (0.06 + 2.3 * pow(tex, 1.35)) * clump;
  // colour by brightness after Doppler: approaching side → ice white, receding / inner → violet
  float px = clamp(0.42 + 0.95 * (g - 0.92) + 0.22 * (tex - 0.35), 0.0, 1.0);
  vec3 col = palette(px) * I * uDisk;
  float alpha = clamp((0.18 + 0.95 * tex) * edge, 0.0, 0.92);
  return vec4(col * edge, alpha);
}

vec3 starField(vec3 d){
  vec3 acc = vec3(0.0);
  for (int k = 0; k < 2; k++){
    float S = k == 0 ? 160.0 : 330.0;
    vec3 p = d * S;
    vec3 cell = floor(p);
    vec3 h = hash33(cell + float(k) * 17.0);
    if (h.x > (k == 0 ? 0.993 : 0.997)){
      vec3 ctr = cell + 0.2 + 0.6 * hash33(cell + 5.1);
      float dist = length(p - ctr) / S;          // ≈ angle
      float sig = uPixAng * 0.55;
      float b = exp(-dist * dist / (sig * sig)) * pow(h.y, 3.0) * (k == 0 ? 0.55 : 0.3);
      acc += mix(vec3(0.7, 0.72, 0.95), vec3(0.85, 0.93, 1.0), h.z) * b;
    }
  }
  return acc;
}

void main(){
  vec2 ndc = ((gl_FragCoord.xy + uJitter) / uRes) * 2.0 - 1.0;
  vec2 s = ndc - uShift;
  vec3 dir = normalize(uCamFwd + s.x * uAspect * uTanF * uCamRight + s.y * uTanF * uCamUp);

  // step 3: a soft lensing wave rolls across the disk (refracts slightly and softens the grooves)
  float wave = uLens * exp(-pow((s.x - uLensPos) / 0.32, 2.0));
  dir = normalize(dir + uCamUp * wave * 0.0035 * sin(s.y * 9.0 + s.x * 4.0));

  vec3 p = uCamPos;
  vec3 v = dir;
  vec3 hv = cross(p, v);
  float h2 = dot(hv, hv);
  float b = sqrt(h2);                 // impact parameter
  float camD = length(uCamPos);

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  bool captured = false;
  bool escaped = false;

  for (int i = 0; i < 400; i++){
    if (i >= uSteps) break;
    float r = length(p);
    float dt = clamp(0.065 * r * r / (r + 2.0) , 0.012, 0.9);
    if (r > camD + 8.0 && dot(p, v) > 0.0) { escaped = true; break; }
    vec3 a = -1.5 * h2 * p / pow(r, 5.0);
    vec3 vh = v + a * (0.5 * dt);
    vec3 pn = p + vh * dt;
    float rn = length(pn);
    vec3 an = -1.5 * h2 * pn / pow(rn, 5.0);
    v = vh + an * (0.5 * dt);

    if (p.y * pn.y < 0.0){
      vec3 c = mix(p, pn, p.y / (p.y - pn.y));
      float rc = length(c.xz);
      if (rc > RIN && rc < ROUT){
        vec4 e = diskSample(c, v, wave);
        col += (1.0 - alpha) * e.rgb;
        alpha += (1.0 - alpha) * e.a;
        if (alpha > 0.985) break;
      }
    }
    p = pn;
    if (rn < 1.0) { captured = true; break; }
  }
  if (!captured && !escaped && length(p) < 1.6) captured = true;

  float wPix = max(camD * uPixAng, 1e-4); // one pixel in impact-parameter units

  if (!captured){
    vec3 bg = starField(normalize(v)) * uStars;
    // a navy lift close to the light only
    bg += srgb2lin(vec3(0.0196, 0.0235, 0.047)) * exp(-max(b - BC, 0.0) / 5.0) * 0.9;
    col += (1.0 - alpha) * bg;
  }

  // photon ring: near-critical rays that loop around the hole. A hairline, about a pixel wide.
  float dB = (b - BC - wPix * 0.6) / (wPix * 0.55);
  float ringSide = 0.6 + 0.4 * clamp(-uSpin * s.x * 1.2, -1.0, 1.0);
  float ring = exp(-dB * dB);
  col += palette(1.0) * ring * uRing * 1.6 * ringSide;

  if (captured){
    // event horizon: a faint violet rim just inside the shadow edge
    float inside = max(BC - b, 0.0);
    col += palette(0.18) * exp(-inside / max(0.06, wPix * 3.0)) * uHorizon * 0.9 * (1.0 - alpha);
    // singularity: a pinprick at the very centre
    float cb = b / (wPix * 1.3);
    col += palette(1.0) * exp(-cb * cb) * uCore * 4.0;
    col += palette(0.5) * exp(-b * b / 0.02) * uCore * 0.05;
  }

  gl_FragColor = vec4(col * uExposure, 1.0);
}
`;

/** Temporal accumulation: blends the new jittered frame into the history. */
export const ACCUM_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tNew;
uniform sampler2D tHist;
uniform float uBlend;
varying vec2 vUv;
void main(){
  vec3 n = texture2D(tNew, vUv).rgb;
  vec3 h = texture2D(tHist, vUv).rgb;
  gl_FragColor = vec4(mix(h, n, uBlend), 1.0);
}
`;

export const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Upscale the low-res black hole into the HDR scene. */
export const UPSCALE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tBH;
uniform float uFade;
uniform float uScrim;     // darkens the hole (not the particles) behind the active caption
uniform float uMobile;
varying vec2 vUv;
void main(){
  float m = uMobile > 0.5 ? 1.0 - smoothstep(0.0, 0.55, vUv.y) : 1.0 - smoothstep(0.04, 0.62, vUv.x);
  float k = 1.0 - uScrim * 0.9 * m;
  gl_FragColor = vec4(texture2D(tBH, vUv).rgb * uFade * k, 1.0);
}
`;

/** Lens: chromatic aberration towards the edges + very faint film grain (applied before tone mapping). */
export const LENS_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform float uTime;
uniform float uCA;
uniform float uGrain;
uniform vec2 uRes;
varying vec2 vUv;
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 c = vUv - 0.5;
  float r2 = dot(c, c);
  vec2 off = c * max(r2 - 0.3, 0.0) * uCA;
  vec3 col;
  col.r = texture2D(tDiffuse, vUv + off).r;
  col.g = texture2D(tDiffuse, vUv).g;
  col.b = texture2D(tDiffuse, vUv - off).b;
  float n = h12(vUv * uRes + fract(uTime * 13.7) * 91.0) - 0.5;
  col += n * uGrain * (0.25 + col);
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

/**
 * Text particles. Motion is a closed-form function of progress τ (no simulation state),
 * so scrubbing backwards reassembles the text exactly.
 */
export const PARTICLE_VERT = /* glsl */ `
precision highp float;
attribute vec2 aRest;     // css px in the stage
attribute float aCov;     // glyph coverage
attribute vec3 aCol;      // HDR rest colour that tone-maps to the DOM pixel (coverage included)
attribute vec3 aSeed;
attribute float aDelay;
// current camera
uniform vec3 uCamPos, uCamRight, uCamUp, uCamFwd;
uniform float uTanF, uAspect;
uniform vec2 uShift;
// camera at the hand-off moment (to place particles exactly on the text pixels)
uniform vec3 sCamPos, sCamRight, sCamUp, sCamFwd;
uniform float sTanF, sAspect;
uniform vec2 sShift;
uniform vec2 uViewport;   // css px
uniform float uEmerge;    // 1: particles stream out of the centre (finale wordmark)
uniform float uTau;       // 0..1 (0 = text)
uniform float uImage;     // 0 primary image, 1 secondary (lensed under the hole)
uniform float uSize;      // particle size in css px
uniform float uSpin;
uniform float uTime;

varying float vAlpha;
varying vec3 vCol;
varying vec2 vCorner;
varying float vSoft;

${COMMON}

const float ROUT = ${f(AE.diskOuter)};
const float BC = ${f(AE.criticalB)};

vec3 worldFromPx(vec2 px){
  vec2 ndc = vec2(px.x / uViewport.x * 2.0 - 1.0, 1.0 - px.y / uViewport.y * 2.0);
  vec2 s = ndc - sShift;
  vec3 d = normalize(sCamFwd + s.x * sAspect * sTanF * sCamRight + s.y * sTanF * sCamUp);
  float t = dot(-sCamPos, sCamFwd) / dot(d, sCamFwd);
  return sCamPos + d * t;
}

// ABC flow: divergence-free, curl-noise-like turbulence for the tearing dust
vec3 abc(vec3 p, vec3 s){
  return vec3(sin(p.y * 1.3 + s.x * 6.0) + cos(p.z * 0.9 + s.y * 5.0),
              sin(p.z * 1.1 + s.y * 7.0) + cos(p.x * 1.2 + s.z * 4.0),
              sin(p.x * 0.8 + s.z * 6.5) + cos(p.y * 1.4 + s.x * 3.0));
}

// world position along the fall at local progress t
vec3 path(float t, vec3 W0, out float r, out vec3 tangent){
  float tear = smoothstep(0.0, 0.32, t);
  vec3 drift = abc(W0 * 0.32 + aSeed * 3.0, aSeed) * 0.55 * tear * (1.0 - smoothstep(0.3, 0.75, t));
  drift += normalize(-W0) * tear * 1.2;
  float r0 = clamp(length(W0.xz) * 0.85, ROUT * 0.8, ROUT * 1.3);
  float phi0 = atan(W0.z, W0.x) + (aSeed.x - 0.5) * 0.35;
  float o = smoothstep(0.1, 1.0, t);
  r = mix(r0, 0.98, pow(o, 1.45));
  float turns = 1.1 + aSeed.y * 0.9;
  float K = turns * 6.2832 / (1.0 - inversesqrt(r0));
  float phi = phi0 + uSpin * K * (inversesqrt(r) - inversesqrt(r0)); // Keplerian: faster inside
  vec3 orbit = vec3(r * cos(phi), (aSeed.z - 0.5) * 0.25 * (1.0 - o), r * sin(phi));
  tangent = uSpin * normalize(vec3(-sin(phi), 0.0, cos(phi)));
  float join = smoothstep(0.06, 0.55, t);
  return mix(W0 + drift, orbit, join * join * (3.0 - 2.0 * join));
}

// Point-lens images of a world point, seen from the current camera. Returns ndc + brightness weight.
vec3 imageOf(vec3 W){
  vec3 d = W - uCamPos;
  float dist = length(d);
  vec3 L = -uCamPos;
  float Dl = length(L);
  vec3 Lh = L / Dl;
  float z = dot(d, Lh);
  vec3 perp = d - Lh * z;
  float pl = max(length(perp), 1e-5);
  vec3 e = perp / pl;
  float beta = atan(pl, max(z, 1e-4));
  float behind = smoothstep(Dl - 0.2, Dl + 1.2, z);
  float Dls = max(z - Dl, 0.0);
  float tE2 = 2.0 * Dls / (Dl * max(z, 1e-3));          // Einstein angle² (4M = 2 r_s)
  float root = sqrt(beta * beta + 4.0 * tE2);
  float tp = 0.5 * (beta + root);
  float tm = 0.5 * (beta - root);                          // negative: opposite side
  float theta = uImage < 0.5 ? mix(beta, tp, behind) : tm;
  float weight = uImage < 0.5 ? 1.0 : behind * clamp(pow(abs(tm) / max(tp, 1e-4), 2.0), 0.0, 1.0);
  // hidden by the shadow when behind
  float shadowA = asin(clamp(BC / Dl, 0.0, 1.0));
  weight *= 1.0 - behind * (1.0 - smoothstep(shadowA * 0.98, shadowA * 1.04, abs(theta)));
  vec3 di = Lh * cos(theta) + e * sin(theta);
  if (z < 0.0 && uImage < 0.5) di = d / dist;
  vec3 Wi = uCamPos + di * dist;
  vec3 q = Wi - uCamPos;
  float zc = max(dot(q, uCamFwd), 1e-3);
  vec2 ndc = vec2(dot(q, uCamRight) / (zc * uTanF * uAspect), dot(q, uCamUp) / (zc * uTanF)) + uShift;
  return vec3(ndc, weight);
}

void main(){
  vec2 corner = position.xy; // quad corner (-1..1)
  float t = clamp(uTau * 1.75 - aDelay, 0.0, 1.0);
  vec3 W0 = worldFromPx(aRest);
  float r, rp; vec3 tg, tgp;
  vec3 W = path(t, W0, r, tg);
  vec3 Wp = path(max(t - 0.018, 0.0), W0, rp, tgp);
  vec3 I = imageOf(W);
  vec3 Ip = imageOf(Wp);

  vec2 px = (I.xy * 0.5 + 0.5) * uViewport;
  vec2 pxp = (Ip.xy * 0.5 + 0.5) * uViewport;
  if (t <= 0.0) px = vec2(aRest.x, uViewport.y - aRest.y); // exact text pixel at rest

  if (uEmerge > 0.5){
    // screen-space spiral out of the centre into the letter's pixel (t: 0 = letter, 1 = centre)
    vec2 T = vec2(aRest.x, uViewport.y - aRest.y);
    vec2 C = uViewport * 0.5;
    vec2 dT = T - C;
    float rho = length(dT);
    float th = atan(dT.y, dT.x);
    float turns = 0.9 + aSeed.y * 0.6;
    float k = pow(t, 1.35);
    float k2 = pow(max(t - 0.02, 0.0), 1.35);
    vec2 wob = vec2(sin(aSeed.x * 40.0 + t * 9.0), cos(aSeed.z * 37.0 + t * 7.0)) * 5.0 * sin(3.1416 * t);
    px = C + vec2(cos(th + uSpin * turns * 6.2832 * k), sin(th + uSpin * turns * 6.2832 * k)) * rho * (1.0 - k) + wob;
    pxp = C + vec2(cos(th + uSpin * turns * 6.2832 * k2), sin(th + uSpin * turns * 6.2832 * k2)) * rho * (1.0 - k2) + wob;
    if (t <= 0.0) { px = T; pxp = T; }
    r = 1.0 + 8.0 * (1.0 - k);
    tg = vec3(1.0, 0.0, 0.0);
    I.z = 1.0;
  }

  vec2 vel = px - pxp;
  float speed = length(vel);
  vec2 along = speed > 1e-3 ? vel / speed : vec2(1.0, 0.0);
  vec2 across = vec2(-along.y, along.x);
  float moving = smoothstep(0.0, 0.08, t);
  float shrink = mix(1.0, 0.55, smoothstep(0.3, 1.0, t)) * smoothstep(0.85, 2.2, r);
  float size = uSize * mix(1.0, 1.25, moving) * max(shrink, 0.25);
  float len = mix(size, clamp(speed * 1.6, size, 34.0), moving);
  vec2 offs = along * corner.x * len * 0.5 + across * corner.y * size * 0.5;
  if (t <= 0.0) offs = corner * uSize * 0.5;
  vec2 pos = px + offs;
  gl_Position = vec4(pos / uViewport * 2.0 - 1.0, 0.0, 1.0);

  // colour: text white → disk palette with Doppler beaming; dims and reddens at the horizon
  vec3 toCam = normalize(uCamPos - W);
  float g = uEmerge > 0.5 ? 0.9 + 0.5 * (1.0 - t) : diskShift(max(r, 1.05), tg, toCam);
  float diskness = smoothstep(0.22, 0.7, t);
  vec3 dcol = palette(clamp(0.4 + 0.95 * (g - 0.92), 0.0, 1.0)) * (0.25 + 1.5 * pow(g, 3.0));
  // the rest colour is tuned to land exactly on the DOM white through ACES; once detached and dimmed it would
  // drift violet, so blend to a neutral ice white as the particle starts to move
  vec3 restFull = aCol / max(aCov, 0.02);
  vec3 flight = palette(1.0) * 1.7;
  vCol = mix(mix(restFull, flight, smoothstep(0.0, 0.06, t)), dcol, diskness);
  float horizon = uEmerge > 0.5 ? smoothstep(1.0, 0.85, t) : smoothstep(1.0, 1.55, r);
  float alpha = (t <= 0.0 ? 1.0 : aCov) * I.z * mix(1.0, horizon, smoothstep(0.4, 0.7, t));
  if (t <= 0.0) vCol = aCol;
  if (uImage > 0.5 && t <= 0.0) alpha = 0.0;
  // energy conservation: a particle stretched into a streak spreads the same light over a longer quad
  float spread = size / max(len, size);
  vAlpha = alpha * (t > 0.0 ? mix(1.0, 0.55 * spread, moving) : 1.0) * (uEmerge > 0.5 && t > 0.0 ? 0.6 : 1.0);
  vCorner = corner;
  vSoft = moving;
}
`;

export const PARTICLE_FRAG = /* glsl */ `
precision highp float;
varying float vAlpha;
varying vec3 vCol;
varying vec2 vCorner;
varying float vSoft;
void main(){
  // crisp square at rest (pixel-exact text), soft streak once moving
  float soft = exp(-vCorner.y * vCorner.y * 2.5) * (1.0 - smoothstep(0.55, 1.0, abs(vCorner.x)) * 0.6);
  float a = vAlpha * mix(1.0, soft, vSoft);
  gl_FragColor = vec4(vCol * a, 1.0);
}
`;
