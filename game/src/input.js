// Keyboard and pointer input. Held keys steer the ship; one-shot presses (launch, pause,
// scan is held) are queued as bit flags and taken once by the loop, so a press between two
// frames is never lost and never counted twice. A mouse click sets a navigation target the
// ship's autopilot steers toward; any steering key takes over from it at once.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SCAN = 4;

const THRUST = new Set(['ArrowUp', 'KeyW']);
const BRAKE = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const SCAN = new Set(['KeyE']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(target) {
  let thrust = false;
  let brake = false;
  let left = false;
  let right = false;
  let scan = false;
  let actions = 0;
  /** Navigation target in canvas pixels, or null when the pilot steers by hand. */
  let navTarget = null;

  window.addEventListener('keydown', (event) => {
    if (THRUST.has(event.code)) thrust = true;
    else if (BRAKE.has(event.code)) brake = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (SCAN.has(event.code)) scan = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (THRUST.has(event.code)) thrust = false;
    else if (BRAKE.has(event.code)) brake = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (SCAN.has(event.code)) scan = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    thrust = false;
    brake = false;
    left = false;
    right = false;
    scan = false;
  });
  target.addEventListener('pointerdown', (event) => {
    actions |= ACTION_CONFIRM;
    navTarget = { x: event.clientX, y: event.clientY };
  });

  return {
    /** -1 for left, 1 for right, 0 for neither or both. Any turn key clears the nav target. */
    turn() {
      const value = (right ? 1 : 0) - (left ? 1 : 0);
      if (value !== 0) navTarget = null;
      return value;
    },
    thrusting() {
      if (thrust) navTarget = null;
      return thrust;
    },
    braking() {
      if (brake) navTarget = null;
      return brake;
    },
    scanning() {
      return scan;
    },
    /** The click point in client pixels, or null; consumed once. */
    takeNavClick() {
      const point = navTarget;
      navTarget = null;
      return point;
    },
    clearNav() {
      navTarget = null;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
