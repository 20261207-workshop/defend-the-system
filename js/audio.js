export function createAudio({ muted: initiallyMuted = true, extraSfx } = {}) {
  let ac = null, master = null;
  let muted = initiallyMuted;
  const last = {};

  function ensure() {
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      ac = new Ctx();
      master = ac.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume();
    return true;
  }

  function tone({ type = 'sine', f = 440, dur = 0.1, vol = 0.2, delay = 0 }) {
    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  const arp = (notes, gap, opts) => notes.forEach((f, i) => tone({ f, delay: i * gap, ...opts }));

  const SFX = {
    start: () => arp([330, 440, 660], 0.06, { type: 'triangle', dur: 0.2, vol: 0.07 }),
    card: () => arp([659, 988, 1319], 0.09, { type: 'sine', dur: 0.35, vol: 0.09 }),
    gameOver: () => arp([392, 330, 262, 196], 0.15, { type: 'triangle', dur: 0.4, vol: 0.06 }),
    click: () => tone({ type: 'triangle', f: 1200, dur: 0.04, vol: 0.04 }),
    ...(extraSfx ? extraSfx({ tone, arp }) : {}),
  };

  return {
    play(name) {
      if (muted || !ensure() || !SFX[name]) return;
      const now = ac.currentTime;
      if (now - (last[name] || 0) < 0.03) return;
      last[name] = now;
      SFX[name]();
    },
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      if (ac) master.gain.setTargetAtTime(muted ? 0 : 0.5, ac.currentTime, 0.05);
      return muted;
    },
  };
}
