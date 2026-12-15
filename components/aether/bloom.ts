// @ts-nocheck — TSL node graph (see blackhole.ts)
// Bloom that never softens the image: a soft-knee bright pass with a very high threshold (only the
// hottest Doppler side and the photon ring), a small mip chain, and the result is ADDED to the crisp
// render. Every pass has fixed texture bindings (no node rebinding between frames).
import * as THREE from "three/webgpu";
import { texture, uniform, vec2, vec3, vec4, float, screenUV, max, dot, smoothstep } from "three/tsl";

export function createBloom(source: THREE.Texture, levels = 5) {
  const opts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
  const down = Array.from({ length: levels }, () => new THREE.RenderTarget(1, 1, opts));
  const up = Array.from({ length: levels - 1 }, () => new THREE.RenderTarget(1, 1, opts));
  const threshold = uniform(3.2);
  const knee = uniform(0.5);
  const radius = uniform(0.15);
  const texel = Array.from({ length: levels }, () => uniform(new THREE.Vector2(1, 1)));
  const srcTexel = uniform(new THREE.Vector2(1, 1));

  // 4-tap box downsample (each tap is a bilinear 2×2 average → 4×4 footprint)
  const box = (tex: THREE.Texture, t: ReturnType<typeof uniform>) => {
    const o = t.mul(1.0);
    const a = texture(tex, screenUV.add(vec2(-1, -1).mul(o))).rgb;
    const b = texture(tex, screenUV.add(vec2(1, -1).mul(o))).rgb;
    const c = texture(tex, screenUV.add(vec2(-1, 1).mul(o))).rgb;
    const d = texture(tex, screenUV.add(vec2(1, 1).mul(o))).rgb;
    return a.add(b).add(c).add(d).mul(0.25);
  };
  // 9-tap tent upsample
  const tent = (tex: THREE.Texture, t: ReturnType<typeof uniform>) => {
    let acc = texture(tex, screenUV).rgb.mul(4);
    for (const [x, y, w] of [[-1, 0, 2], [1, 0, 2], [0, -1, 2], [0, 1, 2], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]] as const) {
      acc = acc.add(texture(tex, screenUV.add(vec2(x, y).mul(t))).rgb.mul(w));
    }
    return acc.div(16);
  };

  const mats: THREE.NodeMaterial[] = [];
  const passes: { rt: THREE.RenderTarget; quad: THREE.QuadMesh }[] = [];
  const add = (rt: THREE.RenderTarget, node) => {
    const m = new THREE.NodeMaterial();
    m.fragmentNode = node;
    mats.push(m);
    passes.push({ rt, quad: new THREE.QuadMesh(m) });
  };

  // bright pass (soft knee on luminance)
  {
    const c = box(source, srcTexel);
    const l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    const w = smoothstep(threshold, threshold.mul(float(1).add(knee)), l);
    add(down[0], vec4(c.mul(w), 1));
  }
  for (let i = 1; i < levels; i++) add(down[i], vec4(box(down[i - 1].texture, texel[i - 1]), 1));
  // upsample: each level = tent(lower) * radius-weight + this level
  for (let i = levels - 2; i >= 0; i--) {
    const lower = i === levels - 2 ? down[levels - 1].texture : up[i + 1].texture;
    add(up[i], vec4(tent(lower, texel[i + 1]).mul(radius.mul(1.6).add(0.2)).add(texture(down[i].texture, screenUV).rgb), 1));
  }

  return {
    texture: up[0].texture,
    threshold,
    knee,
    radius,
    setSize(w: number, h: number) {
      srcTexel.value.set(1 / w, 1 / h);
      let lw = w, lh = h;
      for (let i = 0; i < levels; i++) {
        lw = Math.max(1, Math.floor(lw / 2));
        lh = Math.max(1, Math.floor(lh / 2));
        down[i].setSize(lw, lh);
        if (i < levels - 1) up[i].setSize(lw, lh);
        texel[i].value.set(1 / lw, 1 / lh);
      }
    },
    render(renderer: THREE.WebGPURenderer) {
      for (const p of passes) {
        renderer.setRenderTarget(p.rt);
        p.quad.render(renderer);
      }
    },
    dispose() {
      [...down, ...up].forEach((t) => t.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
