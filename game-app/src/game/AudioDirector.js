// Procedural Web Audio: no samples, network assets, or autoplay. The context is
// created only from a user gesture and all operational cues have text captions.
export class AudioDirector {
  constructor(controller) {
    this.controller = controller;
    this.context = null;
    this.master = null;
    this.sfxGain = null;
    this.ambientGain = null;
    this.ambientNodes = [];
    this.ambience = "title";
    this.unlocked = false;
    this.unsubscribe = controller.on("settings", () => this.applySettings());
  }

  get settings() {
    return this.controller.settings;
  }

  unlock() {
    if (this.unlocked || this.settings.muted) return;
    const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AudioContextClass) {
      this.controller.setSoundCaption("Web Audio is unavailable. Operational cues remain captioned.");
      return;
    }
    try {
      this.context = new AudioContextClass();
      this.master = this.context.createGain();
      this.sfxGain = this.context.createGain();
      this.ambientGain = this.context.createGain();
      this.sfxGain.connect(this.master);
      this.ambientGain.connect(this.master);
      this.master.connect(this.context.destination);
      this.master.gain.value = 0.65;
      this.sfxGain.gain.value = 0.32;
      this.ambientGain.gain.value = 0.10;
      this.unlocked = true;
      this.applySettings();
      this.setAmbience(this.ambience);
      this.controller.setSoundCaption("Audio online · dry equipment ambience and mechanical cues.");
    } catch {
      this.controller.setSoundCaption("Audio could not start. The complete game remains playable without sound.");
    }
  }

  applySettings() {
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    this.master.gain.setTargetAtTime(this.settings.muted ? 0 : 0.65, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfx ? 0.32 : 0, now, 0.03);
    this.ambientGain.gain.setTargetAtTime(this.settings.ambient ? 0.10 : 0, now, 0.08);
    if (this.settings.muted) this.controller.setSoundCaption("Audio muted · operational cues remain captioned.");
    else if (!this.settings.sfx && !this.settings.ambient) this.controller.setSoundCaption("Sound effects and ambience are off.");
    else this.controller.setSoundCaption(`Audio online · effects ${this.settings.sfx ? "on" : "off"} · ambience ${this.settings.ambient ? "on" : "off"}.`);
  }

  setAmbience(name) {
    this.ambience = name;
    if (!this.context || !this.unlocked) return;
    for (const node of this.ambientNodes) {
      try { node.stop(); } catch { /* already stopped */ }
      try { node.disconnect(); } catch { /* already disconnected */ }
    }
    this.ambientNodes = [];
    const frequencies = {
      title: [48, 72], briefing: [52, 78], planning: [55, 82.5], launch: [42, 63],
      transit: [46, 69], descent: [40, 60], eva: [50, 75], airlock: [38, 57],
      return: [44, 66], debrief: [50, 75],
    }[name] ?? [48, 72];
    const now = this.context.currentTime;
    for (const [index, frequency] of frequencies.entries()) {
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = index === 0 ? "sine" : "triangle";
      oscillator.frequency.value = frequency;
      gain.gain.value = index === 0 ? 0.16 : 0.035;
      oscillator.connect(gain);
      gain.connect(this.ambientGain);
      oscillator.start(now);
      this.ambientNodes.push(oscillator);
    }
  }

  tone(frequency, duration, { type = "sine", volume = 0.2, delay = 0, endFrequency = null } = {}) {
    if (!this.context || !this.unlocked || this.settings.muted || !this.settings.sfx) return;
    const now = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.sfxGain);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.03);
  }

  noise(duration = 0.2, volume = 0.12, delay = 0) {
    if (!this.context || !this.unlocked || this.settings.muted || !this.settings.sfx) return;
    const sampleRate = this.context.sampleRate;
    const frameCount = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = this.context.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    let state = 0x12345678;
    for (let index = 0; index < frameCount; index += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      data[index] = ((state / 0xffffffff) * 2 - 1) * (1 - index / frameCount);
    }
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    gain.gain.value = volume;
    source.buffer = buffer;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    source.start(this.context.currentTime + delay);
  }

  play(name) {
    if (!this.unlocked) return;
    const captions = {
      accept: "Relay click · Blood command accepted",
      reject: "Dull buzzer · command rejected, state unchanged",
      commit: "Two mechanical latches · manifest committed",
      ignition: "Low ignition rumble · ascent",
      stage: "Hard separation clack · stage away",
      servo: "Short servo sweep · guidance alignment",
      hatch: "Hatch latch and pressure equalization",
      dust: "Filtered dust patter on the hull",
      touchdown: "Landing contact · struts loaded",
      success: "Recovery beacon · mission record closed",
      warning: "Single caution tone · inspect the active boundary",
    };
    this.controller.setSoundCaption(captions[name] ?? `Operational cue · ${name}`);
    if (this.settings.muted || !this.settings.sfx) return;
    switch (name) {
      case "accept": this.tone(420, 0.08, { type: "square", volume: 0.12 }); break;
      case "reject": this.tone(130, 0.24, { type: "sawtooth", volume: 0.12, endFrequency: 82 }); break;
      case "commit": this.tone(180, 0.1, { type: "square", volume: 0.18 }); this.tone(120, 0.14, { type: "square", volume: 0.18, delay: 0.13 }); break;
      case "ignition": this.noise(1.2, 0.3); this.tone(46, 1.2, { type: "sawtooth", volume: 0.16, endFrequency: 72 }); break;
      case "stage": this.noise(0.15, 0.25); this.tone(95, 0.2, { type: "square", volume: 0.14 }); break;
      case "servo": this.tone(240, 0.18, { type: "triangle", volume: 0.1, endFrequency: 360 }); break;
      case "hatch": this.noise(0.24, 0.15); this.tone(160, 0.35, { type: "sine", volume: 0.12, endFrequency: 75 }); break;
      case "dust": this.noise(0.55, 0.08); break;
      case "touchdown": this.noise(0.22, 0.25); this.tone(70, 0.45, { type: "sine", volume: 0.2, endFrequency: 38 }); break;
      case "success": this.tone(330, 0.22, { type: "sine", volume: 0.1 }); this.tone(495, 0.4, { type: "sine", volume: 0.1, delay: 0.18 }); break;
      case "warning": this.tone(220, 0.32, { type: "triangle", volume: 0.13 }); break;
      default: this.tone(300, 0.08, { volume: 0.08 });
    }
  }

  destroy() {
    this.unsubscribe?.();
    for (const node of this.ambientNodes) {
      try { node.stop(); } catch { /* already stopped */ }
    }
    this.context?.close?.();
  }
}