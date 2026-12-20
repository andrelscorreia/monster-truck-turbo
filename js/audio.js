// Sintetizador procedural Web Audio para V8 Monster Truck Turbo, molas, carros esmagados e manobras
export class MonsterAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineGain = null;
    this.oscLow = null;
    this.oscGrowl = null;
    this.oscNitro = null;
    this.nitroGain = null;
    this.engineFilter = null;
    this.muted = false;
    this.unlocked = false;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.42;
      this.master.connect(this.ctx.destination);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      filter.Q.value = 2.4;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;
      filter.connect(this.engineGain);
      this.engineGain.connect(this.master);

      this.oscLow = this.ctx.createOscillator();
      this.oscLow.type = 'sawtooth';
      this.oscLow.frequency.value = 42;
      this.oscLow.connect(filter);
      this.oscLow.start();

      this.oscGrowl = this.ctx.createOscillator();
      this.oscGrowl.type = 'triangle';
      this.oscGrowl.frequency.value = 84;
      this.oscGrowl.connect(filter);
      this.oscGrowl.start();

      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0;
      this.oscNitro = this.ctx.createOscillator();
      this.oscNitro.type = 'sine';
      this.oscNitro.frequency.value = 290;
      this.oscNitro.connect(this.nitroGain);
      this.nitroGain.connect(this.master);
      this.oscNitro.start();

      this.engineFilter = filter;
      this.unlocked = true;
    } catch {
      // Ignore unsupported Web Audio environments
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  updateEngine(rpmRatio, throttle, nitroActive, active) {
    if (!this.unlocked || !this.ctx || !this.engineGain) return;
    const t = this.ctx.currentTime;
    if (!active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.06);
      this.nitroGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }
    const r = Math.max(0, Math.min(1.2, rpmRatio));
    const baseFreq = 36 + r * 68 + (nitroActive ? 18 : 0);
    this.oscLow.frequency.setTargetAtTime(baseFreq, t, 0.05);
    this.oscGrowl.frequency.setTargetAtTime(baseFreq * 1.98, t, 0.05);
    if (this.engineFilter) {
      this.engineFilter.frequency.setTargetAtTime(220 + r * 520 + (throttle > 0.2 ? 160 : 0), t, 0.06);
    }
    const vol = 0.08 + throttle * 0.14 + r * 0.08;
    this.engineGain.gain.setTargetAtTime(vol, t, 0.05);

    this.oscNitro.frequency.setTargetAtTime(260 + r * 240, t, 0.05);
    this.nitroGain.gain.setTargetAtTime(nitroActive ? 0.09 : 0, t, 0.04);
  }

  playLanding(intensity = 0.6) {
    if (!this.unlocked || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105 + intensity * 40, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.24);
    g.gain.setValueAtTime(Math.min(0.45, 0.16 + intensity * 0.28), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.27);
  }

  playCrush() {
    if (!this.unlocked || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.22);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, t);
    bp.Q.value = 1.4;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

    noise.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    noise.start(t);
  }

  playTrick(pitchMult = 1.0) {
    if (!this.unlocked || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * pitchMult, t + idx * 0.045);
      g.gain.setValueAtTime(0.11, t + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.045 + 0.22);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t + idx * 0.045);
      osc.stop(t + idx * 0.045 + 0.24);
    });
  }

  playRing() {
    if (!this.unlocked || !this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, t);
    osc.frequency.exponentialRampToValueAtTime(1174.66, t + 0.22);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.27);
  }

  dispose() {
    try {
      this.oscLow?.stop();
      this.oscGrowl?.stop();
      this.oscNitro?.stop();
      this.ctx?.close();
    } catch {
      // Ignore
    }
  }
}
