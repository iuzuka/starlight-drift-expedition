// The game's rules and state, with no drawing and no browser in it: the ship, its fuel and
// hull, the charted worlds, the anomalies and ore rocks, the drifting asteroid belt, scanning,
// refuelling, the expedition log and the mission. step() advances one fixed step and returns
// what happened as bit flags, so the caller can react without the world knowing about screens
// or sound. Nothing here allocates after createWorld returns.

import {
  ASTEROID_COUNT,
  ASTEROID_HIT,
  FIELD,
  FUEL_MAX,
  HULL_MAX,
  INVULNERABLE,
  MISSION,
  REFUEL_RATE,
  SCAN_MARGIN,
  SCAN_SECONDS,
  SHIP,
} from './config.js';

export const EVENT_HIT = 1;
export const EVENT_COLLECT = 2;
export const EVENT_OVER = 4;
export const EVENT_DONE = 8;

export const OVER_HULL = 'hull';
export const OVER_FUEL = 'fuel';

/**
 * The chart. Worlds are the mission: chart all five. Anomalies and ore rocks are the cargo
 * that fills the hold on the way. Haven Station is home: park in its ring to refuel.
 */
function buildSites() {
  return [
    { id: 'haven', kind: 'home', name: 'Haven Station', x: 340, y: 400, r: 40, color: '#7ee787', ore: 0, data: 0, blurb: 'Home. Park in the green ring to refuel.' },
    { id: 'ironhold', kind: 'world', name: 'Ironhold', x: 430, y: 130, r: 34, color: '#e8913a', ore: 12, data: 0, blurb: 'A rust-red forge world, rich in ore.' },
    { id: 'cinder', kind: 'world', name: 'Cinder Maw', x: 700, y: 100, r: 30, color: '#ff7b54', ore: 10, data: 0, blurb: 'A scorched ember world on the belt’s edge.' },
    { id: 'thalassa', kind: 'world', name: 'Thalassa Deep', x: 1010, y: 120, r: 38, color: '#4fc3f7', ore: 0, data: 4, blurb: 'An ocean world. Its tides hide old signals.' },
    { id: 'lumen', kind: 'world', name: 'Lumen Reef', x: 1120, y: 350, r: 32, color: '#8be89a', ore: 0, data: 4, blurb: 'A glowing reef of living crystal.' },
    { id: 'archive', kind: 'world', name: 'Silent Archive', x: 660, y: 320, r: 34, color: '#c792ea', ore: 6, data: 6, blurb: 'A dead library world. Ore and data both.' },
    { id: 'kestrel', kind: 'anomaly', name: 'Wreck of the Kestrel', x: 520, y: 250, r: 15, color: '#f2c94c', ore: 0, data: 2, blurb: 'A lost survey ship, still broadcasting.' },
    { id: 'echo', kind: 'anomaly', name: 'Signal Echo', x: 880, y: 260, r: 15, color: '#f2c94c', ore: 0, data: 2, blurb: 'A signal with no sender. Worth a listen.' },
    { id: 'rock1', kind: 'rock', name: 'Ore Rock K-1', x: 560, y: 180, r: 16, color: '#d8a05a', ore: 6, data: 0, blurb: 'A loose nickel-iron rock, easy pickings.' },
    { id: 'rock2', kind: 'rock', name: 'Ore Rock K-2', x: 850, y: 170, r: 16, color: '#d8a05a', ore: 6, data: 0, blurb: 'A loose nickel-iron rock, easy pickings.' },
    { id: 'rock3', kind: 'rock', name: 'Ore Rock K-3', x: 960, y: 330, r: 16, color: '#d8a05a', ore: 6, data: 0, blurb: 'A loose nickel-iron rock, easy pickings.' },
  ];
}

const ASTEROID_SPOTS = [
  [400, 260], [620, 200], [760, 420], [900, 90], [1080, 230],
  [1150, 200], [300, 190], [560, 410], [1020, 410],
];

function formatTime(seconds) {
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest < 10 ? '0' : ''}${rest}`;
}

export function createWorld(random) {
  const ship = {
    x: 340, y: 310, vx: 0, vy: 0, angle: -Math.PI / 2,
    fuel: FUEL_MAX, hull: HULL_MAX, invulnerable: 0, thrusting: false,
  };
  const sites = buildSites();
  const asteroids = [];
  for (let index = 0; index < ASTEROID_COUNT; index += 1) {
    const spot = ASTEROID_SPOTS[index % ASTEROID_SPOTS.length];
    const verts = [];
    const points = 8;
    for (let v = 0; v < points; v += 1) verts.push(0.72 + random() * 0.5);
    asteroids.push({
      x: spot[0], y: spot[1],
      vx: (random() - 0.5) * 22, vy: (random() - 0.5) * 22,
      r: 12 + random() * 8, rot: random() * Math.PI * 2,
      spin: (random() - 0.5) * 0.6, verts,
    });
  }
  const state = {
    ship, sites, asteroids,
    ore: 0, data: 0, sitesVisited: 0,
    elapsed: 0, log: [], scan: null, refuelling: false,
    missionDone: false, over: false, overReason: null, nav: null,
  };

  function log(text) {
    state.log.push({ time: formatTime(state.elapsed), text });
    if (state.log.length > 40) state.log.shift();
  }

  function reset() {
    ship.x = 340;
    ship.y = 310;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.fuel = FUEL_MAX;
    ship.hull = HULL_MAX;
    ship.invulnerable = 0;
    ship.thrusting = false;
    for (const site of sites) site.visited = false;
    state.ore = 0;
    state.data = 0;
    state.sitesVisited = 0;
    state.elapsed = 0;
    state.log.length = 0;
    state.scan = null;
    state.refuelling = false;
    state.missionDone = false;
    state.over = false;
    state.overReason = null;
    state.nav = null;
    log('Expedition launched from Haven Station.');
    log('Mission: chart 5 worlds, bring home 40 ORE and 12 DATA.');
  }

  function nearestScannable() {
    let best = null;
    let bestDist = Infinity;
    for (const site of sites) {
      if (site.kind === 'home' || site.visited) continue;
      const dx = site.x - ship.x;
      const dy = site.y - ship.y;
      const dist = Math.hypot(dx, dy) - site.r;
      if (dist < bestDist) {
        bestDist = dist;
        best = site;
      }
    }
    return best === null ? null : { site: best, dist: bestDist };
  }

  function angleTowards(target, current, maxStep) {
    let diff = target - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (diff > maxStep) return current + maxStep;
    if (diff < -maxStep) return current - maxStep;
    return target;
  }

  /**
   * One fixed step. `control` carries the pilot's keys and the mouse nav target:
   * { turn, thrust, brake, scan, nav }. With `harmless` set (the title screen's backdrop)
   * the belt drifts but nothing touches the ship and nothing scores.
   */
  function step(dt, control, harmless) {
    let events = 0;
    if (state.over || state.missionDone) return events;
    state.elapsed += dt;
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

    // The belt always drifts, even on the title screen.
    for (const rock of asteroids) {
      rock.x += rock.vx * dt;
      rock.y += rock.vy * dt;
      rock.rot += rock.spin * dt;
      if (rock.x < -30) rock.x = FIELD.width + 30;
      if (rock.x > FIELD.width + 30) rock.x = -30;
      if (rock.y < -30) rock.y = FIELD.height + 30;
      if (rock.y > FIELD.height + 30) rock.y = -30;
    }
    if (harmless) return events;

    // Mouse navigation: steer toward the clicked point, then hold position there.
    let wantThrust = control.thrust;
    if (control.nav) {
      const dx = control.nav.x - ship.x;
      const dy = control.nav.y - ship.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 26) {
        state.nav = null;
      } else {
        const wantSpeed = Math.min(SHIP.maxSpeed * 0.75, dist * 1.6);
        const wantVx = (dx / dist) * wantSpeed;
        const wantVy = (dy / dist) * wantSpeed;
        const ax = wantVx - ship.vx;
        const ay = wantVy - ship.vy;
        if (Math.hypot(ax, ay) > 24) {
          ship.angle = angleTowards(Math.atan2(ay, ax), ship.angle, SHIP.turn * dt);
          let diff = Math.atan2(ay, ax) - ship.angle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          wantThrust = Math.abs(diff) < 0.6;
        }
      }
    }

    if (control.turn !== 0) ship.angle += control.turn * SHIP.turn * dt;

    ship.thrusting = false;
    if (wantThrust && ship.fuel > 0) {
      ship.vx += Math.cos(ship.angle) * SHIP.accel * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.accel * dt;
      ship.fuel = Math.max(0, ship.fuel - SHIP.fuelDrain * dt);
      ship.thrusting = true;
    }
    if (control.brake) {
      const speed = Math.hypot(ship.vx, ship.vy);
      if (speed > 0) {
        const cut = Math.min(speed, SHIP.brake * dt);
        ship.vx -= (ship.vx / speed) * cut;
        ship.vy -= (ship.vy / speed) * cut;
      }
    }

    // Gentle drag, then a hard cap on speed.
    const drag = Math.max(0, 1 - 0.12 * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }

    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < SHIP.radius) { ship.x = SHIP.radius; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > FIELD.width - SHIP.radius) { ship.x = FIELD.width - SHIP.radius; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < SHIP.radius) { ship.y = SHIP.radius; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > FIELD.height - SHIP.radius) { ship.y = FIELD.height - SHIP.radius; ship.vy = -Math.abs(ship.vy) * 0.5; }

    // Refuel inside Haven Station's ring.
    const home = sites[0];
    const homeDist = Math.hypot(home.x - ship.x, home.y - ship.y);
    state.refuelling = homeDist < home.r + 46 && ship.fuel < FUEL_MAX;
    if (state.refuelling) ship.fuel = Math.min(FUEL_MAX, ship.fuel + REFUEL_RATE * dt);

    // Scanning: hold E (or the autopilot's scan) inside a site's ring, slow enough.
    const near = nearestScannable();
    if (near !== null && near.dist < SCAN_MARGIN) {
      const slow = Math.hypot(ship.vx, ship.vy) < 110;
      if (control.scan && slow) {
        if (state.scan === null || state.scan.site !== near.site) state.scan = { site: near.site, progress: 0 };
        state.scan.progress += dt / SCAN_SECONDS;
        ship.fuel = Math.max(0, ship.fuel - SHIP.scanDrain * dt);
        if (state.scan.progress >= 1) {
          const site = near.site;
          site.visited = true;
          state.ore += site.ore;
          state.data += site.data;
          if (site.kind === 'world') state.sitesVisited += 1;
          const gains = [];
          if (site.ore > 0) gains.push(`+${site.ore} ORE`);
          if (site.data > 0) gains.push(`+${site.data} DATA`);
          log(`Charted ${site.name}: ${gains.join(', ')}.`);
          state.scan = null;
          events |= EVENT_COLLECT;
          if (state.sitesVisited >= MISSION.sites && state.ore >= MISSION.ore && state.data >= MISSION.data) {
            state.missionDone = true;
            log(`Expedition complete in ${formatTime(state.elapsed)}.`);
            events |= EVENT_DONE;
            return events;
          }
        }
      } else if (state.scan !== null && state.scan.site === near.site) {
        state.scan.progress = Math.max(0, state.scan.progress - dt / (SCAN_SECONDS * 2));
        if (state.scan.progress === 0) state.scan = null;
      }
    } else if (state.scan !== null) {
      state.scan = null;
    }

    // The belt bites: one strike costs hull, with a grace period after it.
    if (ship.invulnerable === 0) {
      for (const rock of asteroids) {
        const dx = ship.x - rock.x;
        const dy = ship.y - rock.y;
        const dist = Math.hypot(dx, dy);
        if (dist < rock.r + SHIP.radius) {
          ship.hull -= ASTEROID_HIT;
          ship.invulnerable = INVULNERABLE;
          const push = 190 / Math.max(dist, 1);
          ship.vx += dx * push;
          ship.vy += dy * push;
          log(`Asteroid strike! Hull ${Math.max(0, ship.hull)}%.`);
          events |= EVENT_HIT;
          if (ship.hull <= 0) {
            ship.hull = 0;
            state.over = true;
            state.overReason = OVER_HULL;
            log('Hull breached. The expedition ends here.');
            events |= EVENT_OVER;
            return events;
          }
          break;
        }
      }
    }

    // Out of fuel, far from home: adrift.
    if (ship.fuel <= 0 && !state.refuelling) {
      ship.fuel = 0;
      state.over = true;
      state.overReason = OVER_FUEL;
      log('Out of fuel — adrift among the stars.');
      events |= EVENT_OVER;
    }
    return events;
  }

  reset();
  return { state, reset, step, nearestScannable, formatTime };
}
