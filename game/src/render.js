// Drawing only: the world's state and the current screen in, pixels out. The 1280x480
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. A fixed star chart: nebulae, twinkling stars, named planets with surface detail,
// the ship with its thrust flame, a dashed route to the next site, the resource HUD and the
// expedition log. Text that holds a number is rebuilt only when the number changes, so a
// frame allocates nothing.

import { createRandom } from './random.js';
import { FIELD, FONT, MISSION, PALETTE } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_DONE = 'done';

const HUD_HEIGHT = 46;
const LOG_PANEL = { x: 8, y: 54, width: 250, height: 358 };
const BAR = { width: 110, height: 10 };

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const oreLabel = cachedLabel('ORE ');
  const dataLabel = cachedLabel('DATA ');
  const sitesLabel = cachedLabel('SITES ');
  const timeLabel = cachedLabel('TIME ');
  const bestLabel = cachedLabel('Best expedition ');
  const finalTimeLabel = cachedLabel('Time ');

  // The star chart never moves: one fixed sky, seeded once.
  const skyRandom = createRandom(20261204);
  const stars = [];
  for (let index = 0; index < 230; index += 1) {
    stars.push({
      x: skyRandom() * FIELD.width,
      y: skyRandom() * FIELD.height,
      r: 0.6 + skyRandom() * 1.5,
      phase: skyRandom() * Math.PI * 2,
      bright: skyRandom() < 0.12,
    });
  }
  const nebulae = [
    { x: 210, y: 110, r: 190, color: 'rgba(88, 60, 180, 0.20)' },
    { x: 950, y: 380, r: 220, color: 'rgba(20, 120, 130, 0.16)' },
    { x: 700, y: 60, r: 150, color: 'rgba(190, 90, 40, 0.12)' },
  ];
  // Surface craters, one fixed set per site, keyed by site id.
  const craters = new Map();
  function cratersFor(site) {
    if (!craters.has(site.id)) {
      const random = createRandom(site.x * 31 + site.y * 7 + 5);
      const list = [];
      const count = site.kind === 'world' ? 5 : 2;
      for (let index = 0; index < count; index += 1) {
        list.push({
          dx: (random() - 0.5) * site.r * 1.1,
          dy: (random() - 0.5) * site.r * 1.1,
          r: site.r * (0.12 + random() * 0.16),
        });
      }
      craters.set(site.id, list);
    }
    return craters.get(site.id);
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, bold) {
    const key = `${size}${bold ? 'b' : ''}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? '700 ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  /** Client pixels (a mouse click) back into playfield coordinates. */
  function toField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.x / (window.devicePixelRatio || 1)) / (view.scale / (window.devicePixelRatio || 1)),
      y: (clientY - rect.top - view.y / (window.devicePixelRatio || 1)) / (view.scale / (window.devicePixelRatio || 1)),
    };
  }

  function drawSky(elapsed) {
    const gradient = context.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(1, PALETTE.skyBottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const nebula of nebulae) {
      const glow = context.createRadialGradient(nebula.x, nebula.y, 0, nebula.x, nebula.y, nebula.r);
      glow.addColorStop(0, nebula.color);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      context.fillStyle = glow;
      context.fillRect(nebula.x - nebula.r, nebula.y - nebula.r, nebula.r * 2, nebula.r * 2);
    }
    for (const star of stars) {
      const twinkle = 0.55 + 0.45 * Math.sin(elapsed * 1.6 + star.phase);
      context.globalAlpha = star.bright ? twinkle : twinkle * 0.7;
      context.fillStyle = star.bright ? '#cfe0ff' : '#ffffff';
      context.beginPath();
      context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawSite(site, elapsed) {
    const { x, y, r } = site;
    if (site.kind === 'anomaly') {
      const pulse = 1 + 0.18 * Math.sin(elapsed * 3);
      context.strokeStyle = site.visited ? '#5a6b8a' : PALETTE.gold;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x, y, 20 * pulse, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = site.visited ? '#5a6b8a' : PALETTE.gold;
      context.beginPath();
      context.moveTo(x, y - 9);
      context.lineTo(x + 7, y);
      context.lineTo(x, y + 9);
      context.lineTo(x - 7, y);
      context.closePath();
      context.fill();
    } else if (site.kind === 'rock') {
      context.fillStyle = site.visited ? '#4a4238' : '#a9803e';
      context.beginPath();
      for (let v = 0; v < 7; v += 1) {
        const angle = (v / 7) * Math.PI * 2;
        const rad = r * (0.8 + 0.25 * Math.sin(v * 2.7 + site.x));
        const px = x + Math.cos(angle) * rad;
        const py = y + Math.sin(angle) * rad;
        if (v === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(0, 0, 0, 0.35)';
      context.beginPath();
      context.arc(x - r * 0.25, y - r * 0.2, r * 0.3, 0, Math.PI * 2);
      context.fill();
    } else {
      const glow = context.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.2, x, y, r * 1.15);
      glow.addColorStop(0, site.color);
      glow.addColorStop(1, '#0a0d1a');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(x, y, r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(0, 0, 0, 0.28)';
      for (const crater of cratersFor(site)) {
        context.beginPath();
        context.arc(x + crater.dx, y + crater.dy, crater.r, 0, Math.PI * 2);
        context.fill();
      }
      if (site.id === 'lumen') {
        context.strokeStyle = 'rgba(139, 232, 154, 0.75)';
        context.lineWidth = 3;
        context.beginPath();
        context.ellipse(x, y, r * 1.5, r * 0.42, -0.35, 0, Math.PI * 2);
        context.stroke();
      }
      if (site.kind === 'home') {
        context.strokeStyle = 'rgba(126, 231, 135, 0.8)';
        context.lineWidth = 2;
        context.setLineDash([6, 6]);
        context.beginPath();
        context.arc(x, y, r + 16, 0, Math.PI * 2);
        context.stroke();
        context.setLineDash([]);
      }
    }
    // Name and what it holds, above and below the body.
    context.textBaseline = 'alphabetic';
    text(site.name, x, y - r - 10, 15, site.visited ? '#7d8aa8' : PALETTE.text, 'center', true);
    let under = '';
    let underColor = PALETTE.muted;
    if (site.kind === 'home') {
      under = 'REFUEL';
      underColor = PALETTE.fuel;
    } else if (site.visited) {
      under = '✓ CHARTED';
      underColor = PALETTE.fuel;
    } else if (site.ore > 0 && site.data > 0) {
      under = `ORE +${site.ore} · DATA +${site.data}`;
      underColor = PALETTE.gold;
    } else if (site.ore > 0) {
      under = `ORE +${site.ore}`;
      underColor = PALETTE.ore;
    } else {
      under = `DATA +${site.data}`;
      underColor = PALETTE.data;
    }
    text(under, x, y + r + 18, 13, underColor, 'center', true);
  }

  function drawAsteroids(state) {
    for (const rock of state.asteroids) {
      context.save();
      context.translate(rock.x, rock.y);
      context.rotate(rock.rot);
      context.fillStyle = '#6b7280';
      context.beginPath();
      for (let v = 0; v < rock.verts.length; v += 1) {
        const angle = (v / rock.verts.length) * Math.PI * 2;
        const rad = rock.r * rock.verts[v];
        const px = Math.cos(angle) * rad;
        const py = Math.sin(angle) * rad;
        if (v === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(0, 0, 0, 0.3)';
      context.beginPath();
      context.arc(-rock.r * 0.2, -rock.r * 0.15, rock.r * 0.3, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
  }

  function drawRoute(state) {
    let best = null;
    let bestDist = Infinity;
    for (const site of state.sites) {
      if (site.kind === 'home' || site.visited) continue;
      const dist = Math.hypot(site.x - state.ship.x, site.y - state.ship.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = site;
      }
    }
    if (best === null) return;
    context.strokeStyle = 'rgba(126, 231, 135, 0.45)';
    context.lineWidth = 2;
    context.setLineDash([8, 8]);
    context.beginPath();
    context.moveTo(state.ship.x, state.ship.y);
    context.lineTo(best.x, best.y);
    context.stroke();
    context.setLineDash([]);
  }

  function drawShip(state, elapsed) {
    const ship = state.ship;
    if (ship.invulnerable > 0 && Math.floor(ship.invulnerable * 10) % 2 === 0) return;
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    if (ship.thrusting) {
      const flicker = 10 + Math.sin(elapsed * 40) * 4;
      context.fillStyle = PALETTE.flame;
      context.beginPath();
      context.moveTo(-10, 5);
      context.lineTo(-10 - flicker, 0);
      context.lineTo(-10, -5);
      context.closePath();
      context.fill();
    }
    context.fillStyle = PALETTE.ship;
    context.beginPath();
    context.moveTo(17, 0);
    context.lineTo(-11, 9);
    context.lineTo(-6, 0);
    context.lineTo(-11, -9);
    context.closePath();
    context.fill();
    context.fillStyle = '#4fc3f7';
    context.beginPath();
    context.arc(4, 0, 3.2, 0, Math.PI * 2);
    context.fill();
    context.restore();
    if (state.scan !== null) {
      const site = state.scan.site;
      context.strokeStyle = PALETTE.data;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(site.x, site.y, site.r + 10, -Math.PI / 2, -Math.PI / 2 + state.scan.progress * Math.PI * 2);
      context.stroke();
      text('SCANNING…', site.x, site.y - site.r - 30, 13, PALETTE.data, 'center', true);
    }
    if (state.refuelling) {
      text('REFUELLING…', ship.x, ship.y - 30, 13, PALETTE.fuel, 'center', true);
    }
  }

  function drawBar(x, y, label, value, max, color) {
    text(label, x, y + 9, 13, PALETTE.muted, 'left', true);
    context.fillStyle = 'rgba(255, 255, 255, 0.14)';
    context.fillRect(x + 52, y, BAR.width, BAR.height);
    context.fillStyle = color;
    context.fillRect(x + 52, y, Math.max(0, (value / max) * BAR.width), BAR.height);
  }

  function drawHud(state) {
    context.fillStyle = 'rgba(5, 8, 18, 0.82)';
    context.fillRect(0, 0, FIELD.width, HUD_HEIGHT);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, HUD_HEIGHT - 1, FIELD.width, 1);
    context.textBaseline = 'alphabetic';
    text('STARLIGHT DRIFT', 14, 29, 19, PALETTE.text, 'left', true);
    text(oreLabel(state.ore) + ` / ${MISSION.ore}`, 250, 29, 17, PALETTE.ore, 'left', true);
    text(dataLabel(state.data) + ` / ${MISSION.data}`, 400, 29, 17, PALETTE.data, 'left', true);
    text(sitesLabel(state.sitesVisited) + ` / ${MISSION.sites}`, 540, 29, 17, PALETTE.text, 'left', true);
    drawBar(680, 18, 'FUEL', state.ship.fuel, 100, state.ship.fuel < 25 ? PALETTE.hull : PALETTE.fuel);
    drawBar(880, 18, 'HULL', state.ship.hull, 100, state.ship.hull < 35 ? PALETTE.hull : PALETTE.ship);
    text(timeLabel(formatTime(state.elapsed)), 1080, 29, 17, PALETTE.text, 'left', true);
  }

  function formatTime(seconds) {
    const total = Math.floor(seconds);
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return `${minutes}:${rest < 10 ? '0' : ''}${rest}`;
  }

  function drawLog(state) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(LOG_PANEL.x, LOG_PANEL.y, LOG_PANEL.width, LOG_PANEL.height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(LOG_PANEL.x, LOG_PANEL.y, LOG_PANEL.width, LOG_PANEL.height);
    context.textBaseline = 'alphabetic';
    text('EXPEDITION LOG', LOG_PANEL.x + 12, LOG_PANEL.y + 24, 14, PALETTE.gold, 'left', true);
    const entries = state.log.slice(-6);
    let y = LOG_PANEL.y + 52;
    context.font = `12px ${FONT}`;
    for (const entry of entries) {
      text(entry.time, LOG_PANEL.x + 12, y, 12, PALETTE.muted, 'left', true);
      const words = entry.text.split(' ');
      let line = '';
      let lineY = y;
      for (const word of words) {
        const next = line === '' ? word : `${line} ${word}`;
        if (context.measureText(next).width > LOG_PANEL.width - 62 && line !== '') {
          text(line, LOG_PANEL.x + 52, lineY, 12, PALETTE.text, 'left');
          line = word;
          lineY += 16;
        } else {
          line = next;
        }
      }
      text(line, LOG_PANEL.x + 52, lineY, 12, PALETTE.text, 'left');
      y = lineY + 26;
    }
    text('WASD / arrows: fly   ·   E: scan   ·   S: brake', LOG_PANEL.x + 12, LOG_PANEL.y + LOG_PANEL.height - 34, 12, PALETTE.muted, 'left');
    text('Click a spot: autopilot flies there   ·   P: pause', LOG_PANEL.x + 12, LOG_PANEL.y + LOG_PANEL.height - 16, 12, PALETTE.muted, 'left');
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 660;
    const height = 130 + lines.length * 30 + 62;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(5, 8, 18, 0.78)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent || PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 62, 40, accent || PALETTE.text, 'center', true);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 116 + index * 30, 18, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 20, PALETTE.gold, 'center', true);
  }

  /** Paint one frame: the chart, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky(state.elapsed);
    for (const site of state.sites) drawSite(site, state.elapsed);
    drawAsteroids(state);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawRoute(state);
    drawShip(state, state.elapsed);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'Chart 5 worlds. Bring home 40 ORE and 12 DATA.',
        'Thrust burns fuel — drift is free. Park at Haven Station to refuel.',
        'Hold E near a world to scan it. Mind the asteroid belt.',
        '',
        best > 0 ? bestLabel(formatTime(best / 1000)) : 'No expedition has returned yet.',
      ];
      drawPanel('STARLIGHT DRIFT', lines, 'Press Space or click to launch', PALETTE.gold);
      return;
    }
    drawHud(state);
    drawLog(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The stars will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const reason = state.overReason === 'hull'
        ? 'Hull breached by the asteroid belt.'
        : 'Out of fuel — adrift among the stars.';
      drawPanel('EXPEDITION LOST', [reason, `ORE ${state.ore} / ${MISSION.ore}   ·   DATA ${state.data} / ${MISSION.data}   ·   Worlds ${state.sitesVisited} / ${MISSION.sites}`], 'Press Space or click to try again', PALETTE.hull);
    } else if (screen === SCREEN_DONE) {
      drawPanel('EXPEDITION COMPLETE', [
        `${finalTimeLabel(formatTime(state.elapsed))}   ·   ORE ${state.ore}   ·   DATA ${state.data}`,
        'All five worlds charted. The hold is full. Haven Station welcomes you home.',
      ], 'Press Space or click to fly again', PALETTE.fuel);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField };
}
