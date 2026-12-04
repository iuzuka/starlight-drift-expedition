// Sound, synthesized live with WebAudio: no audio files, nothing fetched. The context is
// created on the player's first gesture (browsers forbid sound before one), and every call
// is a no-op until then, so the screenshot scenes stay silent.

export function createAudio() {
  let context = null;
  let master = null;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.16;
      master.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  /** Call from a user gesture (launch, click) so the browser allows sound. */
  function unlock() {
    if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
  }

  function tone(freq, seconds, type, when, slideTo) {
    if (!ensure() || context.state !== 'running') return;
    const start = context.currentTime + (when || 0);
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.9, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  return {
    unlock,
    /** A soft ping while a scan ticks. */
    scanTick() {
      tone(1180, 0.09, 'sine', 0, 1560);
    },
    /** Two-note chime when a site is charted. */
    collect() {
      tone(660, 0.14, 'triangle', 0);
      tone(990, 0.22, 'triangle', 0.09);
    },
    /** A rising arpeggio when the expedition completes. */
    fanfare() {
      const notes = [523, 659, 784, 1047];
      notes.forEach((freq, index) => tone(freq, 0.3, 'triangle', index * 0.11));
    },
    /** A low thud when an asteroid hits the hull. */
    hit() {
      tone(140, 0.22, 'sawtooth', 0, 55);
    },
    /** A short descending note when the game ends. */
    over() {
      tone(392, 0.5, 'sine', 0, 131);
    },
  };
}
