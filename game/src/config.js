// Every tuning number and colour in one place. The playfield is a fixed 1280x480 logical
// area; the renderer scales it to fit the window, so no rule below depends on the screen size.
// The map is one open star chart: a home station, five worlds worth charting, two drifting
// anomalies, three mineable ore rocks and a drifting asteroid belt between them.

export const FIELD = { width: 1280, height: 480 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SHIP = {
  accel: 300,
  maxSpeed: 300,
  turn: 3.6,
  radius: 13,
  /** Fuel burned per second of thrust. Coasting on inertia is free: drift is the game. */
  fuelDrain: 1.6,
  scanDrain: 1.0,
  brake: 420,
};

export const FUEL_MAX = 100;
export const HULL_MAX = 100;

/** What the expedition must bring home: chart every world, and gather this much cargo. */
export const MISSION = { ore: 40, data: 12, sites: 5 };

/** Hull lost on one asteroid strike, and the grace period after it. */
export const ASTEROID_HIT = 12;
export const INVULNERABLE = 1.2;

/** Seconds a scan must hold inside a site's ring, at low speed, to complete it. */
export const SCAN_SECONDS = 1.4;
/** A site counts as in range for scanning this far past its surface. */
export const SCAN_MARGIN = 58;
/** Fuel per second while parked inside the home station's ring. */
export const REFUEL_RATE = 34;

/** How many hazard asteroids drift in the belt; the pool is allocated once, at boot. */
export const ASTEROID_COUNT = 9;

export const PALETTE = {
  backdrop: '#05070f',
  skyTop: '#0a1030',
  skyBottom: '#04050c',
  panel: 'rgba(10, 16, 34, 0.88)',
  panelEdge: '#2c3d6e',
  text: '#eef1f5',
  muted: '#9aa7c7',
  gold: '#f2c94c',
  ore: '#e8913a',
  data: '#4fc3f7',
  fuel: '#7ee787',
  hull: '#ff7b72',
  ship: '#dfe8ff',
  flame: '#ffb454',
  route: '#7ee787',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the fastest expedition time is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-drift.best-ms';
