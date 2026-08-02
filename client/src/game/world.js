export const WORLD = {
  left: 20,
  top: 74,
  width: 910,
  height: 620
};

export const LAKE = {
  x: 255,
  y: 285,
  width: 310,
  height: 180
};

export const FISHING_SPOTS = [
  { id: "fishing-1", x: 430, y: 285 }
];

export const PLOTS = [
  { id: "plot-1", x: 145, y: 470 },
  { id: "plot-2", x: 205, y: 470 },
  { id: "plot-3", x: 265, y: 470 },
  { id: "plot-4", x: 325, y: 470 },
  { id: "plot-5", x: 145, y: 535 },
  { id: "plot-6", x: 205, y: 535 },
  { id: "plot-7", x: 265, y: 535 },
  { id: "plot-8", x: 325, y: 535 }
];

export const BUSHES = [
  { id: "bush-1", x: 95, y: 155 },
  { id: "bush-2", x: 405, y: 182 },
  { id: "bush-3", x: 110, y: 355 }
];

// The orchard stays on the outer edge so apples add a useful gathering route
// without narrowing paths, covering crop plots or sitting under touch controls.
export const APPLE_TREES = [
  { id: "apple-tree-1", x: 842, y: 242 },
  { id: "apple-tree-2", x: 870, y: 335 }
];

export const STATIONS = {
  kitchen: { id: "kitchen", x: 730, y: 170 },
  market: { id: "market", x: 740, y: 470 }
};

export const BUILD_PADS = [
  { id: "sprinkler", x: 390, y: 515, assetPrefix: "sprinkler" },
  { id: "kitchen", x: 640, y: 222, assetPrefix: "kitchen-upgrade" },
  // The rod rack sits just beyond the lake edge beside the dock. It stays clear
  // of the fishing interaction point, lake label and main walking routes.
  { id: "fishingRod", x: 466, y: 220, assetPrefix: "fishing-rod" }
];

export function distanceTo(player, object) {
  return Math.hypot(player.x - object.x, player.y - object.y);
}

export function isInsideLake(x, y, padding = 0) {
  const radiusX = LAKE.width / 2 + padding;
  const radiusY = LAKE.height / 2 + padding;
  const normalX = (x - LAKE.x) / radiusX;
  const normalY = (y - LAKE.y) / radiusY;
  return normalX * normalX + normalY * normalY < 1;
}
