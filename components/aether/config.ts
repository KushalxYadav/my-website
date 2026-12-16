// Every tunable value of the ΛETHER scene lives here. /aether-test binds all of it to lil-gui.
// Units: Schwarzschild radius r_s = 1 (M = 0.5). Times in seconds, scroll in vh.

export const CONFIG = {
  /* ---------------- speed: slow, cinematic, never rushed ---------------- */
  speed: {
    stepLength: 340, // vh of scroll per step (7 steps ≈ 2400vh pinned)
    scrub: 2.5, // ScrollTrigger scrub (seconds to catch up)
    maxStepsPerSecond: 0.4, // hard cap on how fast the animation may advance (1 step per 2.5 s)
    appearRatio: 0.25, // per step: appear zone
    holdRatio: 0.4, // per step: hold zone (text fully readable). Dissolve = the rest (0.35)
    lenisLerp: 0.05, // Lenis smoothing inside the section only
    wheelMultiplier: 0.6,
    touchMultiplier: 0.9,
    maxLead: 0.9, // scroll may run at most this many steps ahead of the animation
    snapDelay: 0.45, // seconds without input before snapping
    snapDuration: 1.2, // seconds to ease into the nearest HOLD zone
  },

  /* ---------------- step 7 (finale), as fractions of the step ---------------- */
  finale: {
    fade: [0.0, 0.2] as [number, number], // slow fade to pure black
    assemble: [0.2, 0.55] as [number, number], // particles stream out and form the wordmark
    focus: [0.5, 0.64] as [number, number], // wordmark sharpens into focus
    glint: [0.64, 0.78] as [number, number], // one glint, once
    sub: [0.74, 0.9] as [number, number], // subtitle + links
  },

  /* ---------------- camera ---------------- */
  camera: {
    distStart: 34,
    distEnd: 3.7,
    elevStart: 5.5, // degrees above the disk plane
    elevEnd: 15,
    rollStart: -8,
    rollEnd: -3,
    fov: 46, // vertical, degrees
    holeShiftX: 0.3, // where the hole sits (ndc) on desktop; it drifts to the centre for the close-up
    holeShiftY: 0.02,
    holeShiftMobileY: 0.22,
    centreFrom: 4.55, // P where the hole starts drifting to the centre
    centreTo: 5.5,
  },

  /* ---------------- physics / disk ---------------- */
  disk: {
    inner: 3.0, // ISCO
    outer: 7.4,
    thickness: 0.04, // half-thickness as a fraction of radius (volumetric depth)
    spin: -1, // -1: the left side approaches the camera
    rotation: 0.22, // global time scale of the Keplerian rotation
    flowPeriod: 160, // seconds per flow-map phase (lets turbulence shear into spirals without winding up forever)
    colorShift: 3.7, // where brightness lands on the palette: lower = deeper violet, higher = more ice white
    dopplerPower: 3.6, // intensity ∝ δ^p (3 = continuum, 4 = bolometric)
    brightness: 1.0,
    emissivity: 55, // Novikov–Thorne-style profile scale
    octaves: 7,
    angularFreq: 1.6, // base frequency along the orbit (low → long streaks)
    radialFreq: 13, // base frequency across the orbit (high → hairline grooves)
    lacunarityA: 1.55,
    lacunarityR: 2.25,
    grooveSharpness: 9,
    warp: 0.22, // domain warp of the grooves (turbulence)
    density: 0.9, // opacity of the gas
    volumeSamples: 3,
  },
  ring: {
    base: 0.9, // explicit photon-ring hairline brightness
    width: 0.9, // in pixels
    higherOrderBoost: 0.6, // extra brightness of the n≥2 disk images (the thin rings)
  },

  /* ---------------- stars (Hipparcos, real positions, magnitudes and B–V colours) ---------------- */
  stars: {
    gain: 0.55,
    refMag: 2.0, // magnitude that maps to flux 1
    contrast: 0.55, // < 1 compresses the magnitude range like a long exposure: faint stars become dim points, not nothing
    sizeArcsec: 6, // intrinsic angular size of a star (anti-aliasing floor is the pixel footprint)
    twinkle: 0.035, // ±3.5 % brightness shimmer
    milkyWay: 0.012, // very faint, desaturated
    skyRA: 305, // where the camera looks at the start: Cygnus, on the galactic plane, the Great Rift
    skyDec: 40,
    skyRoll: 0,
  },

  /* ---------------- rendering ---------------- */
  render: {
    maxDpr: 3, // native DPR (2 on Retina); never rendered below it
    accumSamples: 32, // progressive refinement target when idle
    movingJitter: false, // jitter while scrolling (off = stable, refines when idle)
    toneMapping: "agx" as "agx" | "aces",
    exposure: 1.12,
    bloomStrength: 0.3,
    bloomRadius: 0.12,
    bloomThreshold: 2.6, // HDR luminance: only the hottest Doppler side and the photon ring
    dither: 1.0, // blue-noise dither amplitude (in output LSBs)
    navyLift: 0.6,
    lutRows: 2048,
    lutCols: 1024,
    targetFrameMs: 16.7,
    adaptive: true, // lower per-pixel work (never resolution) when frames run long
  },

  /* ---------------- particles ---------------- */
  particles: {
    perCaption: 70000,
    wordmark: 90000,
    radius: 0.55, // in device pixels at rest (sub-pixel discs with smooth falloff)
    streak: 18, // max streak length in device px
    turns: [2, 3] as [number, number], // spiral turns before the horizon
    brightness: 1.0,
  },

  /* ---------------- per-step highlights ---------------- */
  highlight: {
    stars: 0.9,
    disk: 0.5,
    lensWave: 1.0,
    ringFlare: 2.2,
    horizon: 1.0,
    core: 1.0,
    feed: 0.18, // how much brighter a part glows after it swallowed its caption
  },
};

export type Config = typeof CONFIG;

/** Palette (sRGB hex), coolest → hottest. Mapped by final brightness. */
export const PALETTE = ["#342075", "#5D44C3", "#979AEA", "#ABDCF6", "#E7F3FB"];
export const NAVY = "#05060C";
export const TEXT_WHITE = "#EFF2FF";
export const LABEL = "#8E8FB8";

/** Photon sphere impact parameter b_c = 3√3/2 r_s: the edge of the shadow. */
export const B_CRIT = (3 * Math.sqrt(3)) / 2;
