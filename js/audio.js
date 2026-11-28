/* ==========================================================================
   MONOPOLI NUSANTARA – EDISI SAMBAT NASIONAL
   js/audio.js — Procedural Web Audio synthesizer (zero external assets)
   ========================================================================== */
(function (global) {
  "use strict";

  const MP = (global.Menacepoly = global.Menacepoly || {});

  let ctx = null;
  let noiseBuf = null;
  let muted = false;

  try {
    muted = localStorage.getItem("mn_muted") === "1";
  } catch (_) {}

  function ensureContext() {
    if (muted) return null;
    try {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) ctx = new AC();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return ctx;
    } catch (_) {
      return null;
    }
  }

  function getNoiseBuffer(ac) {
    if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
    const len = Math.floor(ac.sampleRate * 0.4);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuf = buf;
    return buf;
  }

  function tone(freq, opts) {
    const ac = ensureContext();
    if (!ac) return;
    const {
      type = "triangle",
      dur = 0.12,
      vol = 0.08,
      delay = 0,
      endFreq = null,
      attack = 0.008
    } = opts || {};

    const t0 = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
    }

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noiseHit(opts) {
    const ac = ensureContext();
    if (!ac) return;
    const {
      freq = 1200,
      q = 3,
      dur = 0.06,
      vol = 0.09,
      delay = 0,
      filterType = "bandpass"
    } = opts || {};

    const t0 = ac.currentTime + delay;
    const src = ac.createBufferSource();
    src.buffer = getNoiseBuffer(ac);

    const flt = ac.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(freq, t0);
    flt.Q.setValueAtTime(q, t0);

    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(flt);
    flt.connect(gain);
    gain.connect(ac.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  // Pelog-inspired warm pentatonic frequencies (Indonesian gamelan vibe!)
  const PELOG = [293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

  const SFX = {
    isMuted() {
      return muted;
    },
    setMuted(v) {
      muted = !!v;
      try {
        localStorage.setItem("mn_muted", muted ? "1" : "0");
      } catch (_) {}
      return muted;
    },
    toggleMute() {
      const next = this.setMuted(!muted);
      if (!next) this.uiClick();
      return next;
    },
    unlock() {
      ensureContext();
    },

    uiClick() {
      tone(620, { type: "sine", dur: 0.045, vol: 0.04, endFreq: 480 });
    },

    diceShake() {
      for (let i = 0; i < 4; i++) {
        noiseHit({ freq: 1400 + i * 260, q: 4, dur: 0.035, vol: 0.055, delay: i * 0.045 });
        tone(220 + i * 35, { type: "triangle", dur: 0.03, vol: 0.03, delay: i * 0.045 });
      }
    },

    diceBounce(intensity) {
      const k = Math.max(0.25, Math.min(1, intensity || 0.7));
      noiseHit({ freq: 950 + k * 700, q: 3.5, dur: 0.045, vol: 0.08 * k });
      tone(190 + k * 90, { type: "triangle", dur: 0.05, vol: 0.06 * k, endFreq: 110 });
    },

    step(index) {
      const f = PELOG[index % PELOG.length];
      tone(f, { type: "triangle", dur: 0.065, vol: 0.045, endFreq: f * 0.96 });
      noiseHit({ freq: 700, q: 5, dur: 0.025, vol: 0.025 });
    },

    jump() {
      tone(240, { type: "sine", dur: 0.24, vol: 0.06, endFreq: 520 });
    },

    buy() {
      tone(523.25, { type: "triangle", dur: 0.12, vol: 0.075, delay: 0 });
      tone(659.25, { type: "triangle", dur: 0.14, vol: 0.075, delay: 0.065 });
      tone(783.99, { type: "sine", dur: 0.22, vol: 0.07, delay: 0.13 });
    },

    cashIn() {
      [587.33, 783.99, 1046.5].forEach((f, i) => {
        tone(f, { type: "sine", dur: 0.16, vol: 0.065, delay: i * 0.055 });
      });
    },

    cashOut(big) {
      if (big) {
        tone(310, { type: "sawtooth", dur: 0.18, vol: 0.04, delay: 0, endFreq: 270 });
        tone(260, { type: "sawtooth", dur: 0.28, vol: 0.045, delay: 0.16, endFreq: 175 });
      } else {
        tone(320, { type: "triangle", dur: 0.11, vol: 0.055, endFreq: 210 });
      }
    },

    build(isHotel) {
      noiseHit({ freq: 520, q: 2.5, dur: 0.05, vol: 0.07 });
      tone(392, { type: "triangle", dur: 0.11, vol: 0.07, delay: 0.03 });
      tone(523.25, { type: "triangle", dur: 0.14, vol: 0.07, delay: 0.09 });
      if (isHotel) {
        tone(659.25, { type: "sine", dur: 0.2, vol: 0.075, delay: 0.15 });
        tone(783.99, { type: "sine", dur: 0.32, vol: 0.08, delay: 0.21 });
        tone(1046.5, { type: "sine", dur: 0.4, vol: 0.06, delay: 0.27 });
      }
    },

    sell() {
      tone(440, { type: "triangle", dur: 0.09, vol: 0.055, endFreq: 330 });
      tone(330, { type: "triangle", dur: 0.12, vol: 0.05, delay: 0.07, endFreq: 260 });
    },

    cardFlip() {
      noiseHit({ freq: 2100, q: 1.5, dur: 0.09, vol: 0.055, filterType: "highpass" });
      tone(520, { type: "sine", dur: 0.12, vol: 0.05, delay: 0.05, endFreq: 720 });
    },

    doubles() {
      [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
        tone(f, { type: "sine", dur: 0.18, vol: 0.065, delay: i * 0.05 });
      });
    },

    jail() {
      tone(150, { type: "sawtooth", dur: 0.25, vol: 0.055, endFreq: 95 });
      noiseHit({ freq: 1800, q: 8, dur: 0.12, vol: 0.08, delay: 0.06 });
      tone(110, { type: "triangle", dur: 0.32, vol: 0.07, delay: 0.12, endFreq: 75 });
    },

    auctionBid() {
      tone(680, { type: "triangle", dur: 0.07, vol: 0.05, endFreq: 760 });
    },

    gavel() {
      [0, 0.14].forEach((d) => {
        noiseHit({ freq: 420, q: 2.2, dur: 0.08, vol: 0.11, delay: d });
        tone(165, { type: "triangle", dur: 0.1, vol: 0.09, delay: d, endFreq: 85 });
      });
    },

    monopoly() {
      const notes = [392, 440, 523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        tone(f, { type: "triangle", dur: 0.24, vol: 0.07, delay: i * 0.065 });
      });
    },

    jackpot() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
      notes.forEach((f, i) => {
        tone(f, { type: "sine", dur: 0.26, vol: 0.075, delay: i * 0.06 });
      });
    },

    bankrupt() {
      [349.23, 311.13, 277.18, 220].forEach((f, i) => {
        tone(f, { type: "sawtooth", dur: 0.24, vol: 0.045, delay: i * 0.14, endFreq: f * 0.92 });
      });
    },

    victory() {
      const chord = [
        [523.25, 0],
        [659.25, 0.08],
        [783.99, 0.16],
        [1046.5, 0.26],
        [783.99, 0.36],
        [1046.5, 0.46],
        [1318.5, 0.46]
      ];
      chord.forEach(([f, d]) => {
        tone(f, { type: "triangle", dur: 0.42, vol: 0.075, delay: d });
      });
    },

    breakingNews() {
      [523.25, 659.25, 523.25, 783.99].forEach((f, i) => {
        tone(f, { type: "triangle", dur: 0.14, vol: 0.065, delay: i * 0.08 });
      });
    },

    achievement() {
      [587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, i) => {
        tone(f, { type: "sine", dur: 0.26, vol: 0.06, delay: i * 0.055 });
      });
    },

    tradeOffer() {
      tone(440, { type: "sine", dur: 0.14, vol: 0.06, delay: 0 });
      tone(587.33, { type: "sine", dur: 0.2, vol: 0.065, delay: 0.09 });
    },

    // Optional soothing procedural Nusantara pentatonic ambient pad
    _musicTimer: null,
    _musicOn: false,
    _musicStep: 0,

    isMusicOn() {
      return this._musicOn;
    },

    toggleMusic() {
      this._musicOn = !this._musicOn;
      if (this._musicOn) {
        if (muted) this.setMuted(false);
        ensureContext();
        this._playAmbientBeat();
        this._musicTimer = setInterval(() => this._playAmbientBeat(), 2600);
      } else if (this._musicTimer) {
        clearInterval(this._musicTimer);
        this._musicTimer = null;
      }
      return this._musicOn;
    },

    _playAmbientBeat() {
      if (!this._musicOn || muted || document.hidden) return;
      const chords = [
        [293.66, 440.0, 587.33],
        [261.63, 392.0, 523.25],
        [220.0, 329.63, 440.0],
        [293.66, 392.0, 523.25]
      ];
      const ch = chords[this._musicStep % chords.length];
      this._musicStep++;
      ch.forEach((f, idx) => {
        tone(f, {
          type: "sine",
          dur: 1.9,
          vol: 0.016,
          delay: idx * 0.28,
          attack: 0.14
        });
      });
    }
  };

  MP.Audio = SFX;
})(window);
