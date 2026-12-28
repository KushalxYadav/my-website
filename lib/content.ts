// Everything you are likely to edit lives here: links, copy fragments and chart data.

/** Prefix a file in /public with the deploy base path (needed when served from a sub-path). */
export const asset = (path: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${path}`;

export const SITE = {
  name: "Kushal Yadav",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "https://kushalyadav.me").replace(/\/$/, ""),
  email: "kushalyadavx0l@gmail.com",
  github: "https://github.com/KushalxYadav",
  instagram: "https://www.instagram.com/kesuuydv/",
  description:
    "I’m Kushal Yadav, a designer, developer and data science student at SASTech. Here’s how I built NCM-Mini in PyTorch and why I’m writing a Linux desktop in Rust.",
};

/**
 * Project links. `null` renders the button as "coming soon" (disabled) instead of a dead link.
 * TODO: replace with the real repository / write-up URLs.
 */
export const LINKS = {
  ncmRepo: null as string | null, // e.g. "https://github.com/KushalxYadav/ncm-mini"
  ncmWriteup: null as string | null,
  aetherRepo: null as string | null, // e.g. "https://github.com/KushalxYadav/aether-os"
  aetherCaseStudy: null as string | null,
};

/**
 * Per-level loss for the isometric chart (section "Why the quality gap").
 * ILLUSTRATIVE PLACEHOLDERS — paste the real numbers here and set `illustrative` to false.
 * L1 is intentionally identical at both sizes (it sits at unigram entropy).
 */
export const LEVEL_LOSS = {
  illustrative: true,
  unit: "loss (nats)",
  levels: ["L1", "L2", "L3", "L4", "L5"],
  small: { label: "5M", values: [4.1, 3.45, 2.95, 2.5, 2.15] },
  large: { label: "26M", values: [4.1, 3.15, 2.5, 2.0, 1.6] },
  unigramEntropy: 4.1,
};

/** Codebook usage, "Debugging codebook collapse". */
export const CODEBOOK = {
  before: 33,
  after: 412, // shown as "400+"
  gridSize: 512, // number of cells drawn in the meter (visual only)
};

export const NAV_LINKS = [
  { href: "#work", label: "Work" },
  { href: "#ncm", label: "NCM" },
  { href: "#aether", label: "ΛETHER" },
  { href: "#about", label: "About" },
  { href: "#contact", label: "Contact" },
];

export const STACK = [
  { code: "PY", name: "python" },
  { code: "PT", name: "pytorch" },
  { code: "NP", name: "numpy" },
  { code: "RS", name: "rust" },
  { code: "C+", name: "c++20" },
  { code: "QT", name: "qt 6 / qml" },
  { code: "WL", name: "wayland" },
  { code: "FD", name: "fedora" },
];

export const AETHER_STEPS = [
  {
    key: "stars",
    label: "Stars",
    layer: "services",
    text: "I’m building a Linux desktop. I wrote the services for sound, Wi-Fi and notifications in Rust.",
  },
  {
    key: "disk",
    label: "Accretion disk",
    layer: "shell",
    text: "I built the shell in Qt 6, QML and C++20. Then I got a little picky about the dock.",
  },
  {
    key: "lensing",
    label: "Lensing",
    layer: "glass",
    text: "As a window slides behind the dock, I want the colors in the glass to move with it.",
  },
  {
    key: "ring",
    label: "Photon ring",
    layer: "protocol",
    text: "I wrote aether-shell-v1, a private Wayland protocol that lets the shell talk to my compositor.",
  },
  {
    key: "horizon",
    label: "Event horizon",
    layer: "compositor",
    text: "My Rust compositor blurs the actual pixels behind the dock. It draws nothing when idle.",
  },
  {
    key: "singularity",
    label: "Singularity",
    layer: "kernel",
    text: "Under it all is Fedora Linux. I drew the line at writing a kernel.",
  },
  {
    key: "wordmark",
    label: "ΛETHER OS",
    layer: "system",
    text: "Still in development. I run the full session in a Fedora VM.",
  },
] as const;
