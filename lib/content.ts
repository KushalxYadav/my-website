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
    "Kushal Yadav: data science student at SASTech. Language models in PyTorch, a Wayland desktop in Rust. Projects: NCM-Mini and ΛETHER OS.",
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
    text: "Rust services on D-Bus: status, notifications, Wi-Fi, sound, Bluetooth, power.",
  },
  {
    key: "disk",
    label: "Accretion disk",
    layer: "shell",
    text: "A desktop shell in Qt 6/QML and C++20: top bar, dock, launcher, Quick Settings, Files, Settings, System Monitor.",
  },
  {
    key: "lensing",
    label: "Lensing",
    layer: "glass",
    text: "Glass that blurs what’s really behind it, drawn by the compositor.",
  },
  {
    key: "ring",
    label: "Photon ring",
    layer: "protocol",
    text: "aether-shell-v1, a private Wayland protocol between the compositor and the shell.",
  },
  {
    key: "horizon",
    label: "Event horizon",
    layer: "compositor",
    text: "aether-compositor: my Wayland compositor in Rust. DRM/KMS, no unsafe code, draws nothing when idle.",
  },
  {
    key: "singularity",
    label: "Singularity",
    layer: "kernel",
    text: "Fedora Linux at the core.",
  },
  {
    key: "wordmark",
    label: "ΛETHER OS",
    layer: "system",
    text: "In development · runs as a full session in a Fedora VM",
  },
] as const;
