// lil-gui bound to CONFIG (only on /aether-test). Every value is live; speed and particle
// changes rebuild what depends on them.
import GUI from "lil-gui";
import { CONFIG } from "./config";

export function createGui(hooks: { onSpeed: () => void; onRebuild: () => void }) {
  const gui = new GUI({ title: "ΛETHER · CONFIG", width: 300 });
  gui.domElement.style.zIndex = "1000";

  const sp = gui.addFolder("speed");
  sp.add(CONFIG.speed, "stepLength", 120, 600, 10).name("stepLength (vh)").onFinishChange(hooks.onSpeed);
  sp.add(CONFIG.speed, "scrub", 0, 6, 0.1).onFinishChange(hooks.onSpeed);
  sp.add(CONFIG.speed, "maxStepsPerSecond", 0.1, 2, 0.05);
  sp.add(CONFIG.speed, "appearRatio", 0.05, 0.5, 0.01);
  sp.add(CONFIG.speed, "holdRatio", 0.1, 0.7, 0.01);
  sp.add(CONFIG.speed, "lenisLerp", 0.02, 0.2, 0.005);
  sp.add(CONFIG.speed, "wheelMultiplier", 0.2, 1.5, 0.05);
  sp.add(CONFIG.speed, "maxLead", 0.2, 3, 0.05);
  sp.add(CONFIG.speed, "snapDelay", 0.1, 2, 0.05);
  sp.add(CONFIG.speed, "snapDuration", 0.3, 3, 0.05);

  const cam = gui.addFolder("camera").close();
  for (const k of ["distStart", "distEnd", "elevStart", "elevEnd", "rollStart", "rollEnd", "fov", "holeShiftX", "holeShiftY", "holeShiftMobileY", "centreFrom", "centreTo"] as const) cam.add(CONFIG.camera, k);

  const d = gui.addFolder("disk");
  d.add(CONFIG.disk, "inner", 2.5, 6, 0.05);
  d.add(CONFIG.disk, "outer", 4, 14, 0.1);
  d.add(CONFIG.disk, "thickness", 0, 0.15, 0.005);
  d.add(CONFIG.disk, "rotation", 0, 1.5, 0.01);
  d.add(CONFIG.disk, "dopplerPower", 2, 5, 0.1);
  d.add(CONFIG.disk, "colorShift", 2, 6, 0.05);
  d.add(CONFIG.disk, "brightness", 0, 4, 0.05);
  d.add(CONFIG.disk, "emissivity", 5, 150, 1);
  d.add(CONFIG.disk, "octaves", 1, 8, 1);
  d.add(CONFIG.disk, "angularFreq", 0.3, 6, 0.05);
  d.add(CONFIG.disk, "radialFreq", 2, 40, 0.5);
  d.add(CONFIG.disk, "lacunarityA", 1.1, 3, 0.05);
  d.add(CONFIG.disk, "lacunarityR", 1.5, 3.5, 0.05);
  d.add(CONFIG.disk, "grooveSharpness", 1, 30, 0.5);
  d.add(CONFIG.disk, "warp", 0, 1.5, 0.01);
  d.add(CONFIG.disk, "density", 0, 3, 0.05);
  d.add(CONFIG.disk, "volumeSamples", 1, 3, 1);
  d.add(CONFIG.disk, "spin", { clockwise: -1, counterclockwise: 1 });

  const ring = gui.addFolder("rings").close();
  ring.add(CONFIG.ring, "base", 0, 4, 0.05);
  ring.add(CONFIG.ring, "width", 0.3, 3, 0.05);
  ring.add(CONFIG.ring, "higherOrderBoost", 0, 4, 0.05);

  const st = gui.addFolder("stars").close();
  st.add(CONFIG.stars, "gain", 0, 4, 0.01);
  st.add(CONFIG.stars, "refMag", -2, 6, 0.1);
  st.add(CONFIG.stars, "contrast", 0.3, 1, 0.01);
  st.add(CONFIG.stars, "sizeArcsec", 0, 60, 1);
  st.add(CONFIG.stars, "twinkle", 0, 0.2, 0.005);
  st.add(CONFIG.stars, "milkyWay", 0, 0.1, 0.001);
  st.add(CONFIG.stars, "skyRA", 0, 360, 1);
  st.add(CONFIG.stars, "skyDec", -90, 90, 1);
  st.add(CONFIG.stars, "skyRoll", -180, 180, 1);

  const r = gui.addFolder("render");
  r.add(CONFIG.render, "toneMapping", ["agx", "aces"]);
  r.add(CONFIG.render, "exposure", 0.2, 4, 0.01);
  r.add(CONFIG.render, "bloomStrength", 0, 2, 0.01);
  r.add(CONFIG.render, "bloomRadius", 0, 1, 0.01);
  r.add(CONFIG.render, "bloomThreshold", 0.5, 12, 0.1);
  r.add(CONFIG.render, "accumSamples", 1, 64, 1);
  r.add(CONFIG.render, "movingJitter");
  r.add(CONFIG.render, "dither", 0, 3, 0.1);
  r.add(CONFIG.render, "navyLift", 0, 3, 0.05);
  r.add(CONFIG.render, "adaptive");
  r.add(CONFIG.render, "targetFrameMs", 8, 33, 0.1);

  const pa = gui.addFolder("particles").close();
  pa.add(CONFIG.particles, "perCaption", 10000, 150000, 1000).onFinishChange(hooks.onRebuild);
  pa.add(CONFIG.particles, "wordmark", 10000, 150000, 1000).onFinishChange(hooks.onRebuild);
  pa.add(CONFIG.particles, "radius", 0.2, 2, 0.05);
  pa.add(CONFIG.particles, "streak", 1, 60, 1);
  pa.add(CONFIG.particles.turns, "0", 0.5, 4, 0.1).name("turns min");
  pa.add(CONFIG.particles.turns, "1", 0.5, 5, 0.1).name("turns max");
  pa.add(CONFIG.particles, "brightness", 0, 3, 0.05);

  const h = gui.addFolder("highlights").close();
  for (const k of Object.keys(CONFIG.highlight) as (keyof typeof CONFIG.highlight)[]) h.add(CONFIG.highlight, k, 0, 4, 0.01);

  const fin = gui.addFolder("finale").close();
  for (const k of Object.keys(CONFIG.finale) as (keyof typeof CONFIG.finale)[]) {
    fin.add(CONFIG.finale[k], "0", 0, 1, 0.01).name(`${k} start`);
    fin.add(CONFIG.finale[k], "1", 0, 1, 0.01).name(`${k} end`);
  }

  gui.add({ copy: () => navigator.clipboard?.writeText(JSON.stringify(CONFIG, null, 2)) }, "copy").name("copy CONFIG as JSON");
  return gui;
}
