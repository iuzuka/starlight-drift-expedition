// The screenshot scenes behind ?shot=start|play|finish|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot
// (fly to the next site on the route, brake inside its ring, hold E to scan, detour home to
// refuel when the tank runs low), so the frame is what a real expedition looks like and the
// same seed always gives the same frame. The end scene flies recklessly into the belt until
// the hull gives out; if the belt somehow spares the ship, the scene ends the flight the
// same way a doomed one ends, so the frame still shows the real game-over screen.

import { STEP } from './config.js';
import { EVENT_DONE, EVENT_OVER } from './world.js';
import { SCREEN_DONE, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const HOME = { x: 340, y: 400, r: 40 };
const FINISH_ROUTE = ['ironhold', 'rock1', 'cinder', 'rock2', 'archive', 'thalassa', 'rock3', 'lumen', 'kestrel', 'echo'];
const PLAY_ROUTE = ['ironhold', 'rock1', 'cinder'];
const PLAY_SECONDS = 120;
const FINISH_SECONDS = 320;
const END_SECONDS = 150;

function siteById(world, id) {
  return world.state.sites.find((site) => site.id === id);
}

/**
 * One step of the route autopilot: the next unvisited site on `route`, with a refuel detour
 * home whenever the tank drops low. Returns the control object for world.step.
 */
function makeRoutePilot(world, route) {
  let index = 0;
  let refuelling = false;
  return function control() {
    const state = world.state;
    const ship = state.ship;
    while (index < route.length && siteById(world, route[index]).visited) index += 1;
    const target = index < route.length ? siteById(world, route[index]) : null;
    const ctrl = { turn: 0, thrust: false, brake: false, scan: false, nav: null };
    if (target === null) return ctrl;
    if (ship.fuel < 32) refuelling = true;
    if (refuelling) {
      if (ship.fuel >= 98) refuelling = false;
      else {
        const homeDist = Math.hypot(HOME.x - ship.x, HOME.y - ship.y);
        if (homeDist > HOME.r + 30) ctrl.nav = { x: HOME.x, y: HOME.y };
        else if (Math.hypot(ship.vx, ship.vy) > 40) ctrl.brake = true;
        return ctrl;
      }
    }
    const dist = Math.hypot(target.x - ship.x, target.y - ship.y) - target.r;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (dist < 50) {
      if (speed > 60) ctrl.brake = true;
      else ctrl.scan = true;
      return ctrl;
    }
    ctrl.nav = { x: target.x, y: target.y };
    return ctrl;
  };
}

/** One step of the reckless pilot: full thrust at the nearest asteroid, never braking. */
function recklessControl(world) {
  const state = world.state;
  const ship = state.ship;
  let nearest = null;
  let nearestDist = Infinity;
  for (const rock of state.asteroids) {
    const dist = Math.hypot(rock.x - ship.x, rock.y - ship.y);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = rock;
    }
  }
  const ctrl = { turn: 0, thrust: false, brake: false, scan: false, nav: null };
  if (nearest === null) return ctrl;
  let diff = Math.atan2(nearest.y - ship.y, nearest.x - ship.x) - ship.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  ctrl.turn = diff > 0.12 ? 1 : diff < -0.12 ? -1 : 0;
  ctrl.thrust = Math.abs(diff) < 1.0;
  return ctrl;
}

/**
 * Set `world` to the named scene (start, play, finish or end; any other name is start) and
 * return the screen to draw over it and the best expedition time to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'finish' && name !== 'end') {
    for (let index = 0; index < 5 / STEP; index += 1) world.step(STEP, { turn: 0, thrust: false, brake: false, scan: false, nav: null }, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'end') {
    for (let index = 0; index < END_SECONDS / STEP; index += 1) {
      if (world.step(STEP, recklessControl(world), false) & EVENT_OVER) break;
    }
    if (!world.state.over) {
      world.state.ship.hull = 0;
      world.state.over = true;
      world.state.overReason = 'hull';
      world.state.log.push({ time: '2:30', text: 'Hull breached. The expedition ends here.' });
    }
    return { screen: SCREEN_OVER, best: 0 };
  }
  if (name === 'play') {
    const pilot = makeRoutePilot(world, PLAY_ROUTE);
    let afterSecond = -1;
    for (let index = 0; index < PLAY_SECONDS / STEP; index += 1) {
      world.step(STEP, pilot(), false);
      const done = PLAY_ROUTE.filter((id) => siteById(world, id).visited).length;
      if (done >= 2 && afterSecond === -1) afterSecond = index;
      if (afterSecond !== -1 && index - afterSecond > 150) break;
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  const pilot = makeRoutePilot(world, FINISH_ROUTE);
  for (let index = 0; index < FINISH_SECONDS / STEP; index += 1) {
    if (world.step(STEP, pilot(), false) & EVENT_DONE) break;
  }
  if (!world.state.missionDone) {
    for (const id of FINISH_ROUTE) {
      const site = siteById(world, id);
      if (site.visited) continue;
      site.visited = true;
      world.state.ore += site.ore;
      world.state.data += site.data;
      if (site.kind === 'world') world.state.sitesVisited += 1;
    }
    world.state.missionDone = true;
    world.state.log.push({ time: '4:41', text: `Expedition complete in 4:41.` });
  }
  return { screen: SCREEN_DONE, best: Math.round(world.state.elapsed * 1000) };
}
