// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is there.
// The game moves between five screens: title, play, paused, expedition lost and expedition
// complete. The ship flies with thrust and drift; click anywhere and the autopilot flies
// there; hold E near a world to scan it.
//
// ?seed=N fixes the belt's drift. ?shot=start|play|finish|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_COLLECT, EVENT_DONE, EVENT_HIT, EVENT_OVER } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_DONE, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

// Collect page errors for the screenshot helper's play-test readout.
window.__errors = [];
window.addEventListener('error', (event) => window.__errors.push(String(event.message || event.error || 'error')));
window.addEventListener('unhandledrejection', (event) => window.__errors.push(`unhandled: ${event.reason}`));

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

// Readable game state for the screenshot helper's per-scene log.
window.__debugState = () => {
  const s = world.state;
  return {
    ore: s.ore, data: s.data, sites: s.sitesVisited,
    fuel: Math.round(s.ship.fuel), hull: s.ship.hull,
    elapsed: Math.round(s.elapsed), over: s.over, done: s.missionDone,
    log: s.log.length,
  };
};

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const audioUnlocked = { done: false };
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let nav = null;
  let scanTickAt = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function unlockAudioOnce() {
    if (!audioUnlocked.done) {
      audioUnlocked.done = true;
      audio.unlock();
    }
  }

  function startGame() {
    unlockAudioOnce();
    world.reset();
    nav = null;
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Chart 5 worlds, bring home 40 ore and 12 data.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    audio.over();
    announce(`Expedition lost. Ore ${world.state.ore}, data ${world.state.data}.`);
  }

  function finishGame() {
    screen = SCREEN_DONE;
    audio.fanfare();
    const ms = Math.round(world.state.elapsed * 1000);
    if (best === 0 || ms < best) {
      best = ms;
      saveBest(best);
    }
    announce(`Expedition complete in ${Math.round(world.state.elapsed)} seconds.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeNavClick();
    if (click !== null && screen === SCREEN_PLAY) {
      nav = renderer.toField(click.x, click.y);
      world.state.nav = nav;
    }
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_DONE) startGame();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    } else if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { turn: 0, thrust: false, brake: false, scan: false, nav: null }, true);
      return;
    }
    const control = {
      turn: input.turn(),
      thrust: input.thrusting(),
      brake: input.braking(),
      scan: input.scanning(),
      nav,
    };
    const events = world.step(STEP, control, false);
    if (world.state.nav === null) nav = null;
    if (world.state.scan !== null && world.state.elapsed - scanTickAt > 0.45) {
      scanTickAt = world.state.elapsed;
      audio.scanTick();
    }
    if (events & EVENT_HIT) {
      audio.hit();
      announce(`Asteroid strike. Hull ${world.state.ship.hull} percent.`);
    }
    if (events & EVENT_COLLECT) audio.collect();
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_DONE) finishGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the ship drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Starlight Drift. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
