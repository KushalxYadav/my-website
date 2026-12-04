// Tuning knobs for the ΛETHER scene. Units: Schwarzschild radius r_s = 1.

export const AE = {
  // Scroll: the section is pinned for this many viewport heights.
  sectionVh: 800,

  // Physics / geometry
  diskInner: 3.0, // ISCO = 3 r_s
  diskOuter: 7.4,
  spinDir: -1, // -1: disk turns clockwise seen from above → the left side approaches the camera (brighter)
  criticalB: 2.598, // impact parameter of the photon sphere (3√3/2 r_s): edge of the shadow

  // Camera path (P = 0 … 6), distance from the hole in r_s
  camDistStart: 34,
  camDistEnd: 4.4,
  camElevStart: 5.5, // degrees above the disk plane
  camElevEnd: 15,
  camRollStart: -8, // degrees
  camRollEnd: -3,
  fovDeg: 46,
  // where the hole sits on screen (ndc offset); it drifts to the centre for the close-up
  holeShiftDesktop: [0.3, 0.02] as [number, number],
  holeShiftMobile: [0, 0.22] as [number, number],

  // Rendering
  qualityLevels: [
    { steps: 300, scale: 0.75 },
    { steps: 240, scale: 0.7 },
    { steps: 190, scale: 0.65 },
    { steps: 150, scale: 0.6 },
    { steps: 110, scale: 0.55 },
  ],
  startQuality: 2,
  maxDpr: 2,
  bloom: { strength: 0.5, radius: 0.18, threshold: 2.2 },
  exposure: 1.0,

  // Particles
  maxParticlesPerCaption: 32000,
  maxParticlesWordmark: 36000,
};

/** Palette (sRGB hex), coolest → hottest. Mapped by brightness after Doppler. */
export const PALETTE = ["#342075", "#5D44C3", "#979AEA", "#ABDCF6", "#E7F3FB"];
export const NAVY = "#05060C";
export const TEXT_WHITE = "#EFF2FF";

/** Timeline in step units P ∈ [0, 7]. Captions 0–5 each own [i, i+1). */
export const TL = {
  appear: [0.02, 0.2] as [number, number], // DOM caption gains light / focus
  swap: 0.42, // DOM → particles
  fallLen: 0.56, // particle dissolve + fall duration
  finale: {
    fade: [6.0, 6.22] as [number, number],
    assemble: [6.22, 6.66] as [number, number],
    focus: [6.62, 6.76] as [number, number],
    glint: [6.74, 6.9] as [number, number],
    sub: [6.8, 6.96] as [number, number],
  },
};
