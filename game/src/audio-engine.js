// Procedural WebAudio: engine note follows throttle, wind rush follows
// airspeed, plus chimes, stall alarm and thuds. No audio files, starts on
// the first user gesture (browser autoplay rules), M or the button mutes.

export function createAudioEngine() {
  let ctx = null, engineOsc = null, engineGain = null, windGain = null;
  let muted = false, alarmTimer = 0;

  function ensureStarted() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 520;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();
    // Wind: looping filtered noise.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noise; windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 700; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    windSrc.connect(windFilter).connect(windGain).connect(master);
    windSrc.start();
    engineOsc._master = master;
  }

  function blip(freq, dur, type = 'sine', vol = 0.18, slideTo = null) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain).connect(engineOsc._master);
    osc.start(); osc.stop(ctx.currentTime + dur + 0.02);
  }

  return {
    start: ensureStarted,
    toggleMute() {
      muted = !muted;
      if (engineOsc?._master) engineOsc._master.gain.value = muted ? 0 : 0.9;
      return muted;
    },
    get muted() { return muted; },
    update(plane, dt) {
      if (!ctx) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(52 + plane.throttle * 96 + plane.speed * 0.35, t, 0.08);
      engineGain.gain.setTargetAtTime(0.015 + plane.throttle * 0.05, t, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.11, plane.speed * 0.0011), t, 0.15);
      alarmTimer -= dt;
      if (plane.stalled && alarmTimer <= 0) { blip(880, 0.16, 'square', 0.05); alarmTimer = 0.42; }
    },
    cue(name) {
      if (!ctx) return;
      if (name === 'ring') { blip(987, 0.22, 'sine', 0.2); setTimeout(() => blip(1318, 0.3, 'sine', 0.2), 90); }
      else if (name === 'fuel') blip(659, 0.25, 'triangle', 0.2, 990);
      else if (name === 'mission') { blip(784, 0.2, 'triangle', 0.2); setTimeout(() => blip(1046, 0.34, 'triangle', 0.2), 130); }
      else if (name === 'drop') blip(1200, 0.5, 'sine', 0.12, 300);
      else if (name === 'thud') blip(90, 0.3, 'sine', 0.32, 45);
      else if (name === 'crash') { blip(70, 0.8, 'sawtooth', 0.3, 32); blip(1400, 0.2, 'square', 0.06, 200); }
      else if (name === 'win') [659, 784, 988, 1318].forEach((f, i) => setTimeout(() => blip(f, 0.4, 'triangle', 0.2), i * 150));
    },
  };
}
