let audioCtx = null, sourceNode = null, dryGain = null, wetGain = null, convolverNode = null, eqLowNode = null, eqMidNode = null, eqHighNode = null, compressorNode = null, normMakeupGain = null, fadeGainNode = null, analyserNode = null, freqData = null, lyricRafId = null;
let convolverConnected = false, reverbDisconnectTimer = null, audioSuspendTimer = null, fadePauseTimer = null;

const EQ_PRESET_GAINS = {
  flat: [0, 0, 0],
  bass: [5.5, 0, 1],
  club: [8, -1.5, 2],
  vocal: [-2, 4, 2],
  bright: [1, 0.5, 4.5],
  night: [2, -1, -3.5],
};

function applyEqPreset() {
  if (!eqLowNode || !eqMidNode || !eqHighNode || !audioCtx) return;
  const [lo, mid, hi] = EQ_PRESET_GAINS[state.settings.eqPreset || "flat"] || EQ_PRESET_GAINS.flat;
  const t = audioCtx.currentTime;
  eqLowNode.gain.setTargetAtTime(lo, t, 0.03);
  eqMidNode.gain.setTargetAtTime(mid, t, 0.03);
  eqHighNode.gain.setTargetAtTime(hi, t, 0.03);
}

let fadeInActiveUntilTs = 0;

function restoreFadeGain(useFadeIn = false) {
  clearTimeout(fadePauseTimer);
  fadePauseTimer = null;
  if (!fadeGainNode || !audioCtx) return;
  const t = audioCtx.currentTime;
  fadeGainNode.gain.cancelScheduledValues(t);
  if (useFadeIn && state.settings.smoothFadePause) {
    fadeInActiveUntilTs = performance.now() + 210;
    fadeGainNode.gain.setValueAtTime(0.0001, t);
    fadeGainNode.gain.linearRampToValueAtTime(1, t + 0.16);
  } else {
    fadeInActiveUntilTs = 0;
    fadeGainNode.gain.setValueAtTime(1, t);
  }
}

function smoothPlayOrPause() {
  if (!state.playingId) { if (state.selectedId) togglePlaySong(state.selectedId); return; }
  ensureAudioGraph();
  const useFade = Boolean(state.settings.smoothFadePause && fadeGainNode && audioCtx);
  if (audioEl.paused || fadePauseTimer) {
    restoreFadeGain(useFade);
    if (audioEl.paused) audioEl.play().catch(() => {});
  } else {
    if (useFade) {
      const t = audioCtx.currentTime;
      fadeInActiveUntilTs = 0;
      fadeGainNode.gain.cancelScheduledValues(t);
      fadeGainNode.gain.setValueAtTime(Math.max(0.0001, fadeGainNode.gain.value), t);
      fadeGainNode.gain.linearRampToValueAtTime(0.0001, t + 0.15);
      fadePauseTimer = setTimeout(() => {
        fadePauseTimer = null;
        audioEl.pause();
      }, 190);
    } else {
      restoreFadeGain(false);
      audioEl.pause();
    }
  }
}

function buildReverbImpulse(ctx) {
  const len = Math.floor(ctx.sampleRate * 2.4), imp = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = imp.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  return imp;
}

function applyLoudnessNormalization() {
  if (!compressorNode || !normMakeupGain || !audioCtx) return;
  const onFlag = Boolean(state.settings.loudnessNormalize);
  const t = audioCtx.currentTime;
  if (onFlag) {
    compressorNode.threshold.setTargetAtTime(-20, t, 0.02);
    compressorNode.knee.setTargetAtTime(18, t, 0.02);
    compressorNode.ratio.setTargetAtTime(4, t, 0.02);
    compressorNode.attack.setTargetAtTime(0.008, t, 0.02);
    compressorNode.release.setTargetAtTime(0.22, t, 0.02);
    normMakeupGain.gain.setTargetAtTime(1.26, t, 0.03);
  } else {
    compressorNode.threshold.setTargetAtTime(0, t, 0.02);
    compressorNode.knee.setTargetAtTime(0, t, 0.02);
    compressorNode.ratio.setTargetAtTime(1, t, 0.02);
    normMakeupGain.gain.setTargetAtTime(1, t, 0.03);
  }
}

function ensureAudioGraph() {
  // Audio graph stays active in Lightweight mode so Reverb, EQ & Loudness Normalization ALWAYS work!
  clearTimeout(audioSuspendTimer);
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      audioCtx = new AC(); sourceNode = audioCtx.createMediaElementSource(audioEl);
      dryGain = audioCtx.createGain(); wetGain = audioCtx.createGain();
      eqLowNode = audioCtx.createBiquadFilter(); eqLowNode.type = "lowshelf"; eqLowNode.frequency.value = 85;
      eqMidNode = audioCtx.createBiquadFilter(); eqMidNode.type = "peaking"; eqMidNode.frequency.value = 1100; eqMidNode.Q.value = 1.0;
      eqHighNode = audioCtx.createBiquadFilter(); eqHighNode.type = "highshelf"; eqHighNode.frequency.value = 8000;
      compressorNode = audioCtx.createDynamicsCompressor();
      normMakeupGain = audioCtx.createGain();
      fadeGainNode = audioCtx.createGain(); fadeGainNode.gain.value = 1;
      analyserNode = audioCtx.createAnalyser(); analyserNode.fftSize = 128; analyserNode.smoothingTimeConstant = 0.8;
      freqData = new Uint8Array(analyserNode.frequencyBinCount);
      sourceNode.connect(fadeGainNode);
      fadeGainNode.connect(dryGain);
      dryGain.connect(eqLowNode);
      eqLowNode.connect(eqMidNode);
      eqMidNode.connect(eqHighNode);
      eqHighNode.connect(compressorNode);
      compressorNode.connect(normMakeupGain);
      normMakeupGain.connect(analyserNode);
      analyserNode.connect(audioCtx.destination);
      applyEqPreset();
      applyLoudnessNormalization();
      applyReverb();
    }
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  } catch {}
}

function applyPitchRate() {
  const st = Math.round(Number(state.pitchSemitones) || 0); state.pitchSemitones = st;
  audioEl.preservesPitch = audioEl.mozPreservesPitch = audioEl.webkitPreservesPitch = false;
  audioEl.playbackRate = Math.pow(2, st / 12);
  const lbl = `${st >= 0 ? "+" : ""}${st} st`;
  [["pitchBar", "pitchValue"], ["fsPitchBar", "fsPitchVal"]].forEach(([b, v]) => { $(b).value = st; $(v).textContent = lbl; $(v).classList.toggle("modified", st !== 0); });
  if (typeof syncVinylSpinSpeed === "function") syncVinylSpinSpeed();
}

function applyReverb() {
  const pct = Math.max(0, Math.min(100, Math.round(Number(state.reverbPercent) || 0))); state.reverbPercent = pct;
  if (dryGain && wetGain && audioCtx && sourceNode && analyserNode) {
    clearTimeout(reverbDisconnectTimer);
    const wet = pct / 100;
    if (pct > 0) {
      if (!convolverNode) {
        convolverNode = audioCtx.createConvolver();
        convolverNode.buffer = buildReverbImpulse(audioCtx);
      }
      if (!convolverConnected) {
        try {
          (fadeGainNode || sourceNode).connect(convolverNode);
          convolverNode.connect(wetGain);
          wetGain.connect(eqLowNode || compressorNode || analyserNode);
          convolverConnected = true;
        } catch {}
      }
      dryGain.gain.setTargetAtTime(1 - wet * 0.45, audioCtx.currentTime, 0.02);
      wetGain.gain.setTargetAtTime(wet * 0.9, audioCtx.currentTime, 0.02);
    } else {
      dryGain.gain.setTargetAtTime(1, audioCtx.currentTime, 0.02);
      wetGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.02);
      if (convolverConnected) {
        reverbDisconnectTimer = setTimeout(() => {
          if (state.reverbPercent === 0 && convolverConnected && convolverNode) {
            try { (fadeGainNode || sourceNode).disconnect(convolverNode); } catch {}
            try { convolverNode.disconnect(); } catch {}
            try { wetGain.disconnect(); } catch {}
            convolverConnected = false;
          }
        }, 120);
      }
    }
  }
  [["reverbBar", "reverbValue"], ["fsReverbBar", "fsReverbVal"]].forEach(([b, v]) => { $(b).value = pct; $(v).textContent = `${pct}%`; $(v).classList.toggle("modified", pct > 0); });
}

function setPitch(v) { state.pitchSemitones = +v || 0; applyPitchRate(); if (state.settings.rememberAudioFx) { state.settings.lastPitch = state.pitchSemitones; saveSettings(); } }
function setReverb(v) { if (+v > 0) ensureAudioGraph(); state.reverbPercent = +v || 0; applyReverb(); if (state.settings.rememberAudioFx) { state.settings.lastReverb = state.reverbPercent; saveSettings(); } }

function syncVolumeUI(v) {
  const pct = Math.round(v * 100), muted = audioEl.muted || pct === 0;
  $("volumeBar").value = $("fsVolumeBar").value = v;
  $("volumeLabel").textContent = $("fsVolumeVal").textContent = `${pct}%`;
  $("volIconOn").style.display = $("fsVolIconOn").style.display = muted ? "none" : "";
  $("volIconOff").style.display = $("fsVolIconOff").style.display = muted ? "" : "none";
}

let cachedRgb1 = "139, 92, 246", cachedRgb2 = "6, 182, 212", lastVizTs = 0;
const vizGradCache = new Map(), vizWaveGradCache = new Map(), vizCtxCache = new Map(), vizSizeCache = new Map();
window.addEventListener("resize", () => { vizSizeCache.clear(); }, { passive: true });
function releaseCanvas(id) {
  const c = $(id);
  // Even assigning the current dimensions resets the canvas and its context.
  if (!c || (!c.width && !c.height)) return;
  if (c.width) c.width = 0;
  if (c.height) c.height = 0;
  vizGradCache.delete(id);
  vizWaveGradCache.delete(id);
  vizSizeCache.delete(id);
}
let vizFadeAlpha = 0, vizFadeLastTs = 0, vizFadeCssVal = -1;
const VIZ_FADE_IN_MS = 550, VIZ_FADE_OUT_MS = 900;
function setVizFadeCss(a) {
  const clamped = Math.max(0, Math.min(1, a));
  const eased = Math.round((clamped * clamped * (3 - 2 * clamped)) * 1000) / 1000;
  if (eased === vizFadeCssVal) return;
  vizFadeCssVal = eased;
  document.documentElement.style.setProperty("--viz-fade", String(eased));
}
function resetVizFadeImmediate() {
  vizFadeAlpha = 0;
  vizFadeLastTs = 0;
  setVizFadeCss(0);
}
const clearVisualizers = () => {
  ["visualizerCanvas", "bgVisualizerCanvas", "fsVisualizerCanvas"].forEach((id) => {
    const c = $(id);
    if (c && c.width > 0) (vizCtxCache.get(id) || c.getContext("2d")).clearRect(0, 0, c.width, c.height);
  });
  resetVizFadeImmediate();
};

function getAudioEnergy() {
  if (isVizSwitchHolding()) return Math.max(0.18, vizSmoothEnergy);
  if (audioEl.paused || fadePauseTimer) return Math.max(0.03, vizSmoothEnergy * 0.92);
  if (!freqData) return 0.35;
  let sum = 0; const n = Math.min(24, freqData.length);
  for (let i = 0; i < n; i++) sum += freqData[i];
  return Math.max(0.06, Math.min(1, sum / (n * 255) * 1.45));
}

function drawWavesLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  const t = (nowTs || performance.now()) * 0.0016;
  const energy = getAudioEnergy();
  const layers = [
    { amp: h * (0.045 + energy * 0.08), freq: 1.7, speed: 1.0, baseY: h * 0.72, color: rgb1, a: alpha * 0.95 },
    { amp: h * (0.038 + energy * 0.07), freq: 2.3, speed: -1.35, baseY: h * 0.79, color: rgb2, a: alpha * 0.85 },
    { amp: h * (0.028 + energy * 0.055), freq: 3.1, speed: 1.75, baseY: h * 0.86, color: rgb1, a: alpha * 0.72 },
  ];
  const wgKey = `${h}|${rgb1}|${rgb2}|${alpha.toFixed(2)}`;
  let wGrads = vizWaveGradCache.get(id);
  if (!wGrads || wGrads.key !== wgKey) {
    wGrads = {
      key: wgKey,
      list: layers.map((ly) => {
        const g = ctx.createLinearGradient(0, ly.baseY - h * 0.12, 0, h);
        g.addColorStop(0, `rgba(${ly.color}, ${ly.a})`);
        g.addColorStop(1, `rgba(${ly.color}, 0.02)`);
        return g;
      }),
    };
    vizWaveGradCache.set(id, wGrads);
  }
  const steps = 36;
  for (let li = 0; li < layers.length; li++) {
    const ly = layers[li];
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let s = 0; s <= steps; s++) {
      const nx = s / steps, x = nx * w;
      const bi = Math.min(freqData.length - 1, Math.floor(nx * freqData.length * 0.65));
      const boost = (freqData[bi] / 255) * ly.amp * 0.9;
      const y = ly.baseY + Math.sin(nx * Math.PI * ly.freq + t * ly.speed) * ly.amp + Math.cos(nx * Math.PI * (ly.freq * 0.6) - t * ly.speed * 0.7) * (ly.amp * 0.45) - boost;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h); ctx.closePath();
    ctx.fillStyle = wGrads.list[li]; ctx.fill();
  }
}

function fillGlow(ctx, gradient, x, y, radius, w, h) {
  // Outside the outer stop the gradient is fully transparent.
  const left = Math.max(0, Math.floor(x - radius));
  const top = Math.max(0, Math.floor(y - radius));
  ctx.fillStyle = gradient;
  ctx.fillRect(left, top, Math.min(w, Math.ceil(x + radius)) - left,
    Math.min(h, Math.ceil(y + radius)) - top);
}

function drawGlowLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  updateSmoothedAudio();
  const t = (nowTs || performance.now()) * 0.0012, energy = vizSmoothEnergy;
  const r1 = Math.max(w, h) * (0.4 + energy * 0.18), cx1 = w * (0.28 + 0.14 * Math.sin(t)), cy1 = h * (0.38 + 0.12 * Math.cos(t * 0.8));
  const g1 = ctx.createRadialGradient(cx1, cy1, 0, cx1, cy1, r1);
  g1.addColorStop(0, `rgba(${rgb1}, ${Math.min(0.6, alpha * 1.4)})`); g1.addColorStop(1, `rgba(${rgb1}, 0)`);
  fillGlow(ctx, g1, cx1, cy1, r1, w, h);
  const r2 = Math.max(w, h) * (0.36 + energy * 0.16), cx2 = w * (0.74 + 0.14 * Math.cos(t * 0.9)), cy2 = h * (0.68 + 0.12 * Math.sin(t * 1.1));
  const g2 = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, r2);
  g2.addColorStop(0, `rgba(${rgb2}, ${Math.min(0.55, alpha * 1.3)})`); g2.addColorStop(1, `rgba(${rgb2}, 0)`);
  fillGlow(ctx, g2, cx2, cy2, r2, w, h);
}

let vizSmoothEnergy = 0.2;
const vizSmoothBins = new Float32Array(64);
const HORIZON_STEPS = 40;
const HORIZON_X = new Float32Array(HORIZON_STEPS + 1);
const HORIZON_Y = new Float32Array(HORIZON_STEPS + 1);
const vizLayerGradCache = new Map();
const PARTICLE_ORBS = Array.from({ length: 8 }, (_, i) => ({
  s1: ((Math.sin((i + 1) * 19.19) * 43758.5) % 1 + 1) % 1,
  s2: ((Math.cos((i + 1) * 37.73) * 24634.6) % 1 + 1) % 1,
  spd: 0.22 + (i % 4) * 0.1,
  radK: 0.09 + (i % 4) * 0.045,
}));
const PARTICLE_MOTES = Array.from({ length: 22 }, (_, i) => ({
  s1: ((Math.sin((i + 11) * 12.9898) * 43758.5453) % 1 + 1) % 1,
  s2: ((Math.cos((i + 11) * 78.233) * 24634.6345) % 1 + 1) % 1,
  spd: 0.45 + (i % 5) * 0.18,
  rBase: 1.4 + (i % 3) * 0.9,
}));

// Adaptive performance & window-focus stabilizer (keeps PC cool & prevents jank)
let windowHasFocus = typeof document !== "undefined" ? document.hasFocus() : true;
let perfAvgFrameMs = 16;
let perfSlowFrames = 0;
let perfFastFrames = 0;
let perfThrottle = false;
let lastRafNow = 0;
let lastLyricCheckTs = 0;
window.addEventListener("focus", () => { windowHasFocus = true; lastRafNow = 0; }, { passive: true });
window.addEventListener("blur", () => { windowHasFocus = false; }, { passive: true });

function updateSmoothedAudio() {
  if (isVizSwitchHolding()) return;
  if (audioEl.paused || fadePauseTimer) {
    vizSmoothEnergy *= 0.92;
    for (let i = 0; i < vizSmoothBins.length; i++) vizSmoothBins[i] *= 0.90;
    return;
  }
  const rawE = getAudioEnergy();
  vizSmoothEnergy = vizSmoothEnergy * 0.82 + rawE * 0.18;
  if (freqData) {
    const n = Math.min(vizSmoothBins.length, freqData.length);
    for (let i = 0; i < n; i++) {
      const target = freqData[i] / 255;
      vizSmoothBins[i] = vizSmoothBins[i] * 0.76 + target * 0.24;
    }
  }
}

// 1. Rovné vlny (Horizont) — 100% fullscreen edge-to-edge, zero per-frame allocations
function drawHorizonLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs, isFs) {
  updateSmoothedAudio();
  const t = (nowTs || performance.now()) * 0.0018;
  const e = vizSmoothEnergy;
  const baseYs = isFs ? [0.68, 0.76, 0.84] : [0.70, 0.78, 0.86];
  const cyclesArr = [4, 6, 8];
  const speedsArr = [1.0, -1.25, 1.55];
  const ampK = [0.026 + e * 0.055, 0.022 + e * 0.048, 0.018 + e * 0.036];
  const cols = [rgb1, rgb2, rgb1];
  const strokeA = [Math.min(0.85, alpha * 2.1), Math.min(0.75, alpha * 1.85), Math.min(0.65, alpha * 1.55)];
  const lws = [1.8, 1.4, 1.1];

  const gKey = `h|${id}|${h}|${rgb1}|${rgb2}|${alpha.toFixed(2)}|${isFs ? 1 : 0}`;
  let grads = vizLayerGradCache.get(gKey);
  if (!grads) {
    const fillA = [Math.min(0.42, alpha * 1.15), Math.min(0.36, alpha * 0.95), Math.min(0.32, alpha * 0.82)];
    grads = baseYs.map((by, idx) => {
      const g = ctx.createLinearGradient(0, h * (by - 0.12), 0, h);
      g.addColorStop(0, `rgba(${cols[idx]}, ${fillA[idx].toFixed(3)})`);
      g.addColorStop(1, `rgba(${cols[idx]}, 0.01)`);
      return g;
    });
    if (vizLayerGradCache.size > 24) vizLayerGradCache.clear();
    vizLayerGradCache.set(gKey, grads);
  }

  for (let li = 0; li < 3; li++) {
    const baseY = h * baseYs[li], amp = h * ampK[li], cyc = cyclesArr[li], spd = speedsArr[li];
    for (let s = 0; s <= HORIZON_STEPS; s++) {
      const nx = s / HORIZON_STEPS;
      HORIZON_X[s] = nx * w;
      const bi = Math.min(31, Math.floor(Math.abs(nx - 0.5) * 56));
      const spec = vizSmoothBins[bi] || 0;
      const wave = Math.sin(nx * Math.PI * 2 * cyc + t * spd) * 0.62
        + Math.sin(nx * Math.PI * cyc - t * spd * 0.75) * 0.38;
      HORIZON_Y[s] = baseY + wave * amp * (0.55 + spec * 0.95) - spec * amp * 0.45;
    }

    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(HORIZON_X[0], HORIZON_Y[0]);
    for (let i = 0; i < HORIZON_STEPS; i++) {
      ctx.quadraticCurveTo(HORIZON_X[i], HORIZON_Y[i], (HORIZON_X[i] + HORIZON_X[i + 1]) * 0.5, (HORIZON_Y[i] + HORIZON_Y[i + 1]) * 0.5);
    }
    ctx.lineTo(w, HORIZON_Y[HORIZON_STEPS]);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = grads[li];
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(HORIZON_X[0], HORIZON_Y[0]);
    for (let i = 0; i < HORIZON_STEPS; i++) {
      ctx.quadraticCurveTo(HORIZON_X[i], HORIZON_Y[i], (HORIZON_X[i] + HORIZON_X[i + 1]) * 0.5, (HORIZON_Y[i] + HORIZON_Y[i + 1]) * 0.5);
    }
    ctx.lineTo(HORIZON_X[HORIZON_STEPS], HORIZON_Y[HORIZON_STEPS]);
    ctx.strokeStyle = `rgba(${cols[li]}, ${strokeA[li].toFixed(3)})`;
    ctx.lineWidth = lws[li];
    ctx.stroke();
  }
}

// 2. Zrcadlový EQ — batched single-path GPU fill + cached gradient
function drawMirrorEqLayer(id, ctx, w, h, rgb1, rgb2, alpha, isFs) {
  updateSmoothedAudio();
  const halfBars = 24;
  const midX = w * 0.5;
  const midY = h * (isFs ? 0.74 : 0.78);
  const halfSpan = w * 0.48;
  const step = halfSpan / halfBars;
  const barW = Math.max(2.5, step * 0.54);
  const maxHalfH = h * (isFs ? 0.22 : 0.17);

  const gKey = `m|${id}|${w}|${h}|${rgb1}|${rgb2}|${alpha.toFixed(2)}|${isFs ? 1 : 0}`;
  let cached = vizLayerGradCache.get(gKey);
  if (!cached) {
    const glow = ctx.createRadialGradient(midX, midY, 8, midX, midY, w * 0.46);
    glow.addColorStop(0, `rgba(${rgb1}, ${(alpha * 0.58).toFixed(3)})`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    const grad = ctx.createLinearGradient(0, midY - maxHalfH, 0, midY + maxHalfH);
    grad.addColorStop(0, `rgba(${rgb2}, ${Math.min(0.88, alpha * 2.0).toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(${rgb1}, ${Math.min(0.95, alpha * 2.3).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${rgb2}, ${Math.min(0.75, alpha * 1.6).toFixed(3)})`);
    cached = { glow, grad };
    if (vizLayerGradCache.size > 24) vizLayerGradCache.clear();
    vizLayerGradCache.set(gKey, cached);
  }

  ctx.globalAlpha = 0.65 + vizSmoothEnergy * 0.55;
  ctx.fillStyle = cached.glow;
  ctx.fillRect(0, midY - maxHalfH * 1.4, w, maxHalfH * 2.8);
  ctx.globalAlpha = 1;

  ctx.fillStyle = `rgba(${rgb2}, ${(alpha * 0.55).toFixed(3)})`;
  ctx.fillRect(w * 0.02, midY - 0.75, w * 0.96, 1.5);

  ctx.fillStyle = cached.grad;
  ctx.beginPath();
  for (let i = 0; i < halfBars; i++) {
    const bi = Math.min(40, Math.floor((i / halfBars) * 34));
    const v = vizSmoothBins[bi] || 0;
    const bh = Math.max(2.5, Math.pow(v, 1.08) * maxHalfH);
    const dx = i * step + (step - barW) * 0.5;
    const r = Math.min(barW * 0.5, bh);
    if (ctx.roundRect) {
      ctx.roundRect(midX + dx, midY - bh, barW, bh * 2, r);
      ctx.roundRect(midX - dx - barW, midY - bh, barW, bh * 2, r);
    } else {
      ctx.rect(midX + dx, midY - bh, barW, bh * 2);
      ctx.rect(midX - dx - barW, midY - bh, barW, bh * 2);
    }
  }
  ctx.fill();
}

// 3. Pulzující kruhy — fullscreen jemné zářící aurora vlny šířící se přes celou obrazovku
function drawRingsLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  updateSmoothedAudio();
  const t = (nowTs || performance.now()) * 0.00028;
  const e = vizSmoothEnergy;
  const cx = w * 0.5, cy = h * 0.5;
  const maxR = Math.hypot(w, h) * 0.62;

  const coreR = Math.min(w, h) * (0.28 + e * 0.18);
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
  core.addColorStop(0, `rgba(${rgb1}, ${(Math.min(0.42, alpha * (0.65 + e * 0.9))).toFixed(3)})`);
  core.addColorStop(1, `rgba(${rgb1}, 0)`);
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, w, h);

  const count = 4;
  for (let i = 0; i < count; i++) {
    const phase = (t + i / count) % 1;
    const r = Math.max(10, (0.06 + phase * 0.94) * maxR);
    const bandW = Math.max(16, maxR * 0.085);
    const fade = Math.sin(phase * Math.PI);
    const rgb = i % 2 === 0 ? rgb1 : rgb2;
    const ringAlpha = fade * Math.min(0.5, alpha * (0.75 + e * 1.1));

    const rg = ctx.createRadialGradient(cx, cy, Math.max(0, r - bandW), cx, cy, r + bandW);
    rg.addColorStop(0, `rgba(${rgb}, 0)`);
    rg.addColorStop(0.5, `rgba(${rgb}, ${ringAlpha.toFixed(3)})`);
    rg.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, r + bandW, 0, Math.PI * 2);
    ctx.fill();
  }
}

// 4. Plovoucí částice — pre-seeded bokeh + jemný hvězdný prach
function drawParticlesLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  updateSmoothedAudio();
  const t = (nowTs || performance.now()) * 0.00022;
  const e = vizSmoothEnergy;
  const minDim = Math.min(w, h);
  const oa = Math.min(0.42, alpha * (0.55 + e * 0.8));

  for (let i = 0; i < PARTICLE_ORBS.length; i++) {
    const o = PARTICLE_ORBS[i];
    const py = ((o.s2 - t * o.spd) % 1.2 + 1.2) % 1.2 - 0.1;
    const px = o.s1 + Math.sin(t * 2.0 + i * 1.4) * 0.06;
    const rad = minDim * o.radK * (0.88 + e * 0.35);
    const rgb = i % 2 === 0 ? rgb1 : rgb2;
    const cx = px * w, cy = py * h;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, `rgba(${rgb}, ${oa.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(${rgb}, ${(oa * 0.35).toFixed(3)})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const ma = Math.min(0.75, alpha * (0.8 + e * 1.1)).toFixed(3);
  const moteColors = [`rgba(255, 255, 255, ${ma})`, `rgba(${rgb2}, ${ma})`, `rgba(${rgb1}, ${ma})`];
  for (let cIdx = 0; cIdx < 3; cIdx++) {
    ctx.fillStyle = moteColors[cIdx];
    ctx.beginPath();
    for (let i = cIdx; i < PARTICLE_MOTES.length; i += 3) {
      const m = PARTICLE_MOTES[i];
      const py = ((m.s2 - t * m.spd) % 1.06 + 1.06) % 1.06 - 0.03;
      const px = m.s1 + Math.sin(t * 3.1 + i) * 0.025;
      const r = m.rBase * (0.85 + e * 0.45);
      const mx = px * w, my = py * h;
      ctx.moveTo(mx + r, my);
      ctx.arc(mx, my, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

function getTargetCanvasSize(id, c) {
  let cssW, cssH;
  if (id === "fsVisualizerCanvas") {
    cssW = Math.max(1, window.innerWidth);
    cssH = Math.max(1, window.innerHeight);
  } else {
    let sz = vizSizeCache.get(id);
    if (!sz || sz.w <= 1 || sz.h <= 1) {
      sz = { w: Math.max(1, c.clientWidth), h: Math.max(1, c.clientHeight) };
      if (sz.w > 1 && sz.h > 1) vizSizeCache.set(id, sz);
    }
    cssW = sz.w; cssH = sz.h;
  }
  // Downscale internal canvas buffer (hardware-upscaled smoothly by GPU) => ~75% less GPU fill-rate!
  if (id === "visualizerCanvas") {
    const scale = Math.min(1, 640 / Math.max(1, cssW));
    return { w: Math.max(64, Math.round(cssW * scale)), h: Math.max(24, Math.min(72, Math.round(cssH * scale))) };
  }
  const baseScale = perfThrottle ? 0.38 : 0.55;
  const maxW = perfThrottle ? 640 : 960;
  const maxH = perfThrottle ? 360 : 540;
  const scale = Math.min(baseScale, maxW / Math.max(1, cssW), maxH / Math.max(1, cssH));
  return { w: Math.max(160, Math.round(cssW * scale)), h: Math.max(90, Math.round(cssH * scale)) };
}

function drawBars(id, rgb1, rgb2, barCount, gap, heightScale, alpha, nowTs = 0) {
  const c = $(id); if (!c) return;
  const { w, h } = getTargetCanvasSize(id, c);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; vizGradCache.delete(id); vizWaveGradCache.delete(id); vizLayerGradCache.clear(); }
  let ctx = vizCtxCache.get(id);
  if (!ctx) { ctx = c.getContext("2d", { alpha: true }); vizCtxCache.set(id, ctx); }
  ctx.clearRect(0, 0, w, h);
  const style = state.settings.visualizerStyle || "waves";
  if (id !== "visualizerCanvas") {
    const isFs = id === "fsVisualizerCanvas";
    if (style === "horizon") { drawHorizonLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs, isFs); return; }
    if (style === "mirror") { drawMirrorEqLayer(id, ctx, w, h, rgb1, rgb2, alpha, isFs); return; }
    if (style === "rings") { drawRingsLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs); return; }
    if (style === "particles") { drawParticlesLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs); return; }
    if (style === "glow") { drawGlowLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs); return; }
    if (style === "waves" || style === "both") {
      drawWavesLayer(id, ctx, w, h, rgb1, rgb2, style === "both" ? alpha * 0.72 : alpha, nowTs);
      if (style === "waves") return;
    }
  }
  let bass = 0; for (let i = 0; i < 8; i++) bass += freqData[i]; bass /= 8 * 255;
  if (id !== "visualizerCanvas" && style === "bars") {
    const gr = Math.max(w, h) * (0.4 + bass * 0.22);
    const py = id === "fsVisualizerCanvas" ? [0.4, 0.62] : [0.95, 0.95];
    const ga = (0.12 + bass * 0.22).toFixed(3);
    [[0.26, py[0], rgb1], [0.76, py[1], rgb2]].forEach(([px, yF, rgb]) => {
      const g = ctx.createRadialGradient(w * px, h * yF, 8, w * px, h * yF, gr);
      g.addColorStop(0, `rgba(${rgb},${ga})`); g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
  }
  const gKey = `${h}|${rgb1}|${rgb2}|${alpha}|${heightScale}`;
  let pair = vizGradCache.get(id);
  if (!pair || pair.key !== gKey) {
    const mk = (rgb) => { const g = ctx.createLinearGradient(0, h, 0, h * (1 - heightScale)); g.addColorStop(0, `rgba(${rgb},${alpha})`); g.addColorStop(1, `rgba(${rgb},0.02)`); return g; };
    pair = { key: gKey, g1: mk(rgb1), g2: mk(rgb2) };
    vizGradCache.set(id, pair);
  }
  const n = Math.min(barCount, freqData.length), half = n / 2, scaledGap = Math.max(1.5, gap * (w / 1200)), bw = Math.max(2, (w - scaledGap * (n - 1)) / n);
  ctx.fillStyle = pair.g1;
  for (let i = 0; i < n; i++) {
    if (i === Math.ceil(half)) ctx.fillStyle = pair.g2;
    const bh = Math.max(2, (freqData[i] / 255) * h * heightScale);
    ctx.fillRect(i * (bw + scaledGap), h - bh, bw, bh);
  }
}

function drawSimpleLwBars(id, rgb1, barCount = 20, alpha = 0.28) {
  const c = $(id); if (!c || !freqData) return;
  const isFs = id === "fsVisualizerCanvas";
  const cw = isFs ? window.innerWidth : (c.clientWidth || 0), ch = isFs ? window.innerHeight : (c.clientHeight || 0);
  if (cw < 8 || ch < 8) return;
  const w = Math.min(420, Math.max(120, Math.round(cw * 0.4))), h = Math.min(240, Math.max(48, Math.round(ch * 0.4)));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const ctx = vizCtxCache.get(id) || c.getContext("2d", { alpha: true });
  vizCtxCache.set(id, ctx);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = `rgba(${rgb1}, ${alpha})`;
  const n = Math.min(barCount, freqData.length), gap = 4, bw = Math.max(2, (w - gap * (n - 1)) / n);
  for (let i = 0; i < n; i++) {
    const bh = Math.max(2, (freqData[i] / 255) * h * 0.26);
    ctx.fillRect(i * (bw + gap), h - bh, bw, bh);
  }
}

function getVizFrameIntervalMs() {
  if (state.settings.lightweightMode) return 66;
  if (!windowHasFocus) return 110;
  const fps = Number(state.settings.visualizerFps || 30);
  let base = fps >= 120 ? 0 : fps >= 60 ? 15 : fps <= 15 ? 66 : 32;
  if (perfThrottle) base = Math.max(base, 50);
  return base;
}

function isLwSimpleVizActive() {
  return Boolean(state.settings.lightweightMode && state.settings.lwVisualizer === "simple15");
}

const openVizModals = document.getElementsByClassName("modal-overlay open");
function hasBlockingModalOpen() {
  return openVizModals.length > 0;
}

function drawVisualizerFrame(now) {
  const mode = state.settings.visualizerMode || "background";
  const lw = Boolean(state.settings.lightweightMode);
  if ((lw && !isLwSimpleVizActive()) || !analyserNode || !freqData) { clearVisualizers(); return; }
  const interval = getVizFrameIntervalMs();
  if (interval > 0 && now - lastVizTs < interval) return;
  lastVizTs = now;
  if (!isVizSwitchHolding()) analyserNode.getByteFrequencyData(freqData);
  if (lw) {
    if (state.fsLyricsOpen) {
      if (state.settings.lwTextOnlyFs) { releaseCanvas("fsVisualizerCanvas"); return; }
      drawSimpleLwBars("fsVisualizerCanvas", cachedRgb1, 22, 0.24);
      return;
    }
    if (mode === "background" || mode === "both") drawSimpleLwBars("bgVisualizerCanvas", cachedRgb1, 20, 0.2); else releaseCanvas("bgVisualizerCanvas");
    if (mode === "player" || mode === "both") drawSimpleLwBars("visualizerCanvas", cachedRgb1, 24, 0.45); else releaseCanvas("visualizerCanvas");
    return;
  }
  if (state.fsLyricsOpen) {
    if (mode !== "off") drawBars("fsVisualizerCanvas", cachedRgb1, cachedRgb2, 44, 8, 0.24, 0.34, now);
    else clearVisualizers();
    return;
  }
  if (mode === "off") { clearVisualizers(); return; }
  if ((mode === "background" || mode === "both") && !hasBlockingModalOpen()) drawBars("bgVisualizerCanvas", cachedRgb1, cachedRgb2, 40, 8, 0.36, 0.28, now);
  else if (mode !== "background" && mode !== "both") releaseCanvas("bgVisualizerCanvas");
  if (mode === "player" || mode === "both") drawBars("visualizerCanvas", cachedRgb1, cachedRgb2, 44, 3, 0.72, 0.55, now); else releaseCanvas("visualizerCanvas");
}

function isVizEnabled() {
  if (state.settings.lightweightMode) {
    return isLwSimpleVizActive() && !(state.fsLyricsOpen && state.settings.lwTextOnlyFs);
  }
  return (state.settings.visualizerMode || "background") !== "off";
}

function isVizTargetActive() {
  return (!audioEl.paused || isVizSwitchHolding()) && !fadePauseTimer && isVizEnabled();
}

function needsRafLoop() {
  if (document.hidden) return false;
  if (isVizSwitchHolding() && isVizEnabled()) return true;
  if (vizFadeAlpha > 0.001 && isVizEnabled()) return true;
  if (audioEl.paused) return false;
  if (state.settings.lightweightMode) {
    if (isLwSimpleVizActive() && !(state.fsLyricsOpen && state.settings.lwTextOnlyFs)) return true;
    return false;
  }
  if (state.fsLyricsOpen || (state.loopA !== null && state.loopB !== null)) return true;
  if ((state.settings.visualizerMode || "background") !== "off") return true;
  return Boolean(state.parsedLyrics && state.playingId === state.selectedId && !state.settings.rightCollapsed);
}

function startLyricLoop() {
  if (lyricRafId || !needsRafLoop()) return;
  lastRafNow = 0;
  vizFadeLastTs = 0;
  const tick = (now) => {
    const fadeDt = vizFadeLastTs > 0 ? Math.min(80, Math.max(0, now - vizFadeLastTs)) : 16;
    vizFadeLastTs = now;
    if (isVizTargetActive()) {
      vizFadeAlpha = Math.min(1, vizFadeAlpha + fadeDt / VIZ_FADE_IN_MS);
    } else if (vizFadeAlpha > 0) {
      vizFadeAlpha = Math.max(0, vizFadeAlpha - fadeDt / VIZ_FADE_OUT_MS);
    }
    setVizFadeCss(vizFadeAlpha);
    if (!needsRafLoop()) { lyricRafId = null; lastRafNow = 0; clearVisualizers(); return; }
    if (lastRafNow > 0 && windowHasFocus) {
      const dt = Math.min(200, now - lastRafNow);
      const lagMode = state.settings.lwAutoOnLag || "throttle";
      perfAvgFrameMs = perfAvgFrameMs * 0.9 + dt * 0.1;
      if (lagMode !== "off" && perfAvgFrameMs > 44) {
        perfSlowFrames++; perfFastFrames = 0;
        if (perfSlowFrames > 22 && !perfThrottle) perfThrottle = true;
        if (lagMode === "auto-lw" && perfSlowFrames > 65 && !state.settings.lightweightMode) {
          perfSlowFrames = 0;
          state.settings.lightweightMode = true;
          applyLightweightMode();
          saveSettings(true);
          showToast("Detekováno sekání — automaticky zapnut Lightweight režim");
          lyricRafId = null; lastRafNow = 0; return;
        }
      } else if (perfAvgFrameMs < 24 || lagMode === "off") {
        perfFastFrames++; perfSlowFrames = 0;
        if ((perfFastFrames > 90 || lagMode === "off") && perfThrottle) perfThrottle = false;
      }
    }
    lastRafNow = now;
    if (!audioEl.paused) {
      enforceAbLoop();
      if (now - lastLyricCheckTs >= 55) {
        lastLyricCheckTs = now;
        updateActiveLyric(true);
      }
    }
    if (vizFadeAlpha > 0.001) drawVisualizerFrame(now);
    lyricRafId = requestAnimationFrame(tick);
  };
  lyricRafId = requestAnimationFrame(tick);
}

// ===================== COLOR-DYNAMIC-DARK THEME & MEDIA SESSION =====================
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = ((max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) / 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  if (s === 0) return [Math.round(l * 255), Math.round(l * 255), Math.round(l * 255)];
  const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1/6 ? p + (q - p) * 6 * t : t < 1/2 ? q : t < 2/3 ? p + (q - p) * (2/3 - t) * 6 : p; };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [Math.round(f(p, q, h + 1/3) * 255), Math.round(f(p, q, h) * 255), Math.round(f(p, q, h - 1/3) * 255)];
}

function setThemeVars(vars, fav1, fav2) {
  const root = document.documentElement.style;
  Object.entries(vars).forEach(([k, v]) => root.setProperty(k, v));
  if (!state.settings.lightweightMode && $("appFavicon")) {
    $("appFavicon").href = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='${fav1}'/><stop offset='100%' stop-color='${fav2}'/></linearGradient></defs><rect width='64' height='64' rx='16' fill='url(#g)'/><polyline points='10,34 20,34 26,18 33,48 40,24 46,34 54,34' fill='none' stroke='white' stroke-width='4.5' stroke-linecap='round' stroke-linejoin='round'/></svg>`)}`;
  }
}

const dynamicColorCache = new Map();
const coverPaletteCache = new Map();
let lastColorKey = "";
let colorApplySeq = 0;
let gradPickerSeq = 0;
let gradPickerActiveSlot = 0;
let gradPickerDraft = [[139, 92, 246], [6, 182, 212]];
let gradPickerPalette = [];

const rgbStr = (rgb) => `rgb(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])})`;
const rgbEq = (a, b) => Boolean(a && b && Math.abs(a[0] - b[0]) < 4 && Math.abs(a[1] - b[1]) < 4 && Math.abs(a[2] - b[2]) < 4);
const hueDist = (h1, h2) => { const d = Math.abs(h1 - h2); return Math.min(d, 1 - d); };

function extractCoverPalette(song, onDone) {
  if (!song || !song.coverFile) { onDone([]); return; }
  const srcKey = `${song.coverFile}?v=${encodeURIComponent(getCoverVersion(song))}`;
  if (coverPaletteCache.has(srcKey)) { onDone(coverPaletteCache.get(srcKey)); return; }
  const img = new Image(); img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const c = document.createElement("canvas"); c.width = c.height = 40;
      const ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(img, 0, 0, 40, 40);
      const data = ctx.getImageData(0, 0, 40, 40).data;
      const buckets = Array.from({ length: 24 }, () => ({ w: 0, n: 0, r: 0, g: 0, b: 0 }));
      const tones = [{ n: 0, r: 0, g: 0, b: 0 }, { n: 0, r: 0, g: 0, b: 0 }, { n: 0, r: 0, g: 0, b: 0 }];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 180) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const [h, s, l] = rgbToHsl(r, g, b);
        if (l < 0.06 || l > 0.96) continue;
        if (s < 0.14) { const ti = l < 0.35 ? 0 : (l < 0.7 ? 1 : 2); tones[ti].n++; tones[ti].r += r; tones[ti].g += g; tones[ti].b += b; continue; }
        const bk = buckets[Math.floor(h * 24) % 24], w = (0.35 + s) * (1 - Math.abs(l - 0.5) * 0.85);
        bk.w += w; bk.n++; bk.r += r * w; bk.g += g * w; bk.b += b * w;
      }
      const ranked = buckets.filter((b) => b.n >= 2 && b.w > 0.04).map((b) => ({ w: b.w, rgb: [Math.round(b.r / b.w), Math.round(b.g / b.w), Math.round(b.b / b.w)] })).sort((a, b) => b.w - a.w);
      const chosen = [];
      const distinct = (rgb, md) => {
        const [h1, , l1] = rgbToHsl(...rgb);
        for (const ex of chosen) {
          const [h2, , l2] = rgbToHsl(...ex);
          const cd = Math.hypot((rgb[0] - ex[0]) / 255, (rgb[1] - ex[1]) / 255, (rgb[2] - ex[2]) / 255);
          if (hueDist(h1, h2) < md && Math.abs(l1 - l2) < 0.18 && cd < 0.24) return false;
        }
        return true;
      };
      for (const md of [0.09, 0.045, 0.015]) for (const item of ranked) { if (chosen.length >= 8) break; if (distinct(item.rgb, md)) chosen.push(item.rgb); }
      for (const t of tones) { if (chosen.length >= 8) break; if (t.n >= 5) { const avg = [Math.round(t.r / t.n), Math.round(t.g / t.n), Math.round(t.b / t.n)]; if (distinct(avg, 0.03)) chosen.push(avg); } }
      if (chosen.length > 0 && chosen.length < 8) {
        const [bh, bs, bl] = rgbToHsl(...chosen[0]);
        const extras = [
          hslToRgb((bh + 0.08) % 1, Math.min(0.92, bs + 0.12), Math.min(0.72, Math.max(0.45, bl + 0.12))),
          hslToRgb((bh + 0.92) % 1, Math.min(0.92, bs + 0.12), Math.max(0.32, bl - 0.12)),
          hslToRgb((bh + 0.5) % 1, Math.max(0.45, bs), 0.56),
          hslToRgb((bh + 0.33) % 1, Math.max(0.45, bs), 0.54),
          hslToRgb((bh + 0.67) % 1, Math.max(0.45, bs), 0.54),
        ];
        for (const ex of extras) { if (chosen.length >= 8) break; if (distinct(ex, 0.04)) chosen.push(ex); }
      }
      if (coverPaletteCache.size > 80) coverPaletteCache.delete(coverPaletteCache.keys().next().value);
      coverPaletteCache.set(srcKey, chosen);
      onDone(chosen);
    } catch { onDone([]); }
  };
  img.onerror = () => onDone([]);
  img.src = srcKey;
}

function getGradientPickerSong() {
  const curId = (!audioEl.paused && state.playingId) ? state.playingId : (state.selectedId || state.playingId);
  const cur = getSong(curId);
  if (cur && cur.coverFile) return cur;
  const fallback = getSong(state.playingId || state.selectedId);
  if (fallback && fallback.coverFile) return fallback;
  return state.songs.find((s) => s.coverFile) || cur || null;
}

function isGradPickerVisible() {
  return Boolean($("settingsModal")?.classList.contains("open") || $("fsGradPopover")?.classList.contains("open"));
}

function updateGradientPickerSlotsUI() {
  const c1 = gradPickerDraft[0] || [139, 92, 246], c2 = gradPickerDraft[1] || [6, 182, 212];
  const gradBg = `linear-gradient(90deg, ${rgbStr(c1)}, ${rgbStr(c2)})`;
  [
    ["gradSlot1Dot", "gradSlot2Dot", "gradPreviewBar", "gradSlot1", "gradSlot2", "coverPaletteSwatches", "coverGradModeBadge"],
    ["fsGradSlot1Dot", "fsGradSlot2Dot", "fsGradPreviewBar", "fsGradSlot1", "fsGradSlot2", "fsCoverPaletteSwatches", "fsCoverGradModeBadge"],
  ].forEach(([d1Id, d2Id, barId, s1Id, s2Id, swId, badgeId]) => {
    const d1 = $(d1Id), d2 = $(d2Id), bar = $(barId);
    if (d1) d1.style.background = rgbStr(c1);
    if (d2) d2.style.background = rgbStr(c2);
    if (bar) bar.style.background = gradBg;
    $(s1Id)?.classList.toggle("active", gradPickerActiveSlot === 0);
    $(s2Id)?.classList.toggle("active", gradPickerActiveSlot === 1);
    $(swId)?.querySelectorAll(".palette-swatch").forEach((el, idx) => {
      const col = gradPickerPalette[idx];
      const is1 = col && rgbEq(col, c1), is2 = col && rgbEq(col, c2);
      el.classList.toggle("selected-1", Boolean(is1));
      el.classList.toggle("selected-2", Boolean(is2));
      const nEl = el.querySelector(".palette-swatch-num");
      if (nEl) nEl.textContent = is1 && is2 ? "1·2" : (is1 ? "1" : (is2 ? "2" : ""));
    });
    const song = getGradientPickerSong();
    const hasSongCustom = Boolean(song && state.settings.songGradients && state.settings.songGradients[song.id]);
    const isGlobal = state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient);
    if ($(badgeId)) $(badgeId).textContent = hasSongCustom ? "Vlastní (skladba)" : (isGlobal ? "Vlastní (appka)" : "Automaticky");
  });
}

function renderCoverGradientPicker() {
  if (!$("coverGradientCard") && !$("fsGradPopover")) return;
  const song = getGradientPickerSong();
  if (!song || !song.coverFile) {
    if ($("coverGradThumb")) $("coverGradThumb").innerHTML = ICON.music(18);
    if ($("coverGradSongTitle")) $("coverGradSongTitle").textContent = "Žádná skladba s obalem";
    if ($("coverGradSongSub")) $("coverGradSongSub").textContent = "Pusť písničku s coverem pro výběr barev";
    if ($("coverPaletteSwatches")) $("coverPaletteSwatches").innerHTML = "";
    if ($("fsCoverPaletteSwatches")) $("fsCoverPaletteSwatches").innerHTML = "";
    if ($("fsGradEmptyMsg")) $("fsGradEmptyMsg").style.display = "block";
    gradPickerPalette = [];
    updateGradientPickerSlotsUI();
    return;
  }
  if ($("fsGradEmptyMsg")) $("fsGradEmptyMsg").style.display = "none";
  if ($("coverGradThumb")) $("coverGradThumb").innerHTML = renderCoverHtml(song, 18);
  if ($("coverGradSongTitle")) $("coverGradSongTitle").textContent = song.title || "Bez názvu";
  if ($("coverGradSongSub")) $("coverGradSongSub").textContent = song.artist || "Vyber 2 barvy z obalu";
  const savedSong = state.settings.songGradients && state.settings.songGradients[song.id];
  const savedGlobal = state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient) ? state.settings.customGradient : null;
  const reqSeq = ++gradPickerSeq;
  extractCoverPalette(song, (palette) => {
    if (reqSeq !== gradPickerSeq) return;
    gradPickerPalette = palette;
    const freshSong = state.settings.songGradients && state.settings.songGradients[song.id];
    const freshGlobal = state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient) ? state.settings.customGradient : null;
    if (Array.isArray(freshSong) && freshSong.length === 2 && Array.isArray(freshSong[0]) && Array.isArray(freshSong[1])) gradPickerDraft = [[...freshSong[0]], [...freshSong[1]]];
    else if (Array.isArray(freshGlobal) && freshGlobal.length === 2 && Array.isArray(freshGlobal[0]) && Array.isArray(freshGlobal[1])) gradPickerDraft = [[...freshGlobal[0]], [...freshGlobal[1]]];
    else {
      const autoPair = pickAccentPairFromPalette(palette);
      if (autoPair) gradPickerDraft = [[...autoPair[0]], [...autoPair[1]]];
    }
    const swHtml = palette.map((rgb, idx) => `<button type="button" class="palette-swatch" data-swatch-idx="${idx}" style="background:${rgbStr(rgb)};" title="Barva ${idx + 1}"><span class="palette-swatch-num"></span></button>`).join("");
    if ($("coverPaletteSwatches")) $("coverPaletteSwatches").innerHTML = swHtml;
    if ($("fsCoverPaletteSwatches")) $("fsCoverPaletteSwatches").innerHTML = swHtml;
    updateGradientPickerSlotsUI();
  });
}

function resetDefaultAccent() {
  colorApplySeq++;
  cachedRgb1 = "139, 92, 246"; cachedRgb2 = "6, 182, 212"; lastColorKey = "default";
  vizGradCache.clear(); vizWaveGradCache.clear(); vizLayerGradCache.clear();
  setThemeVars({
    "--bg-base": "#0b0d12", "--bg-surface": "#12151e", "--bg-elevated": "#181c28", "--bg-hover": "#202536",
    "--bg-input": "#0e1118", "--surface-translucent": "rgba(18,21,30,0.86)", "--player-bg": "#0e1017",
    "--accent": "#8b5cf6", "--accent-hover": "#9f75ff", "--accent-soft": "rgba(139,92,246,0.16)", "--accent-glow": "rgba(167,139,250,0.85)",
    "--accent-text": "#c4b5fd", "--accent-text-light": "#ddd6fe", "--accent-rgb": "139, 92, 246",
    "--accent2": "#06b6d4", "--accent2-soft": "rgba(6,182,212,0.16)", "--accent2-text": "#67e8f9", "--accent2-rgb": "6, 182, 212",
  }, "#8b5cf6", "#06b6d4");
}

function setAccentColors(c1, c2) {
  const [h1, s1, l1] = rgbToHsl(...c1), cs1 = s1 < 0.12 ? s1 : Math.max(0.45, Math.min(0.88, s1)), cl1 = Math.max(0.5, Math.min(0.66, l1));
  const [ar, ag, ab] = hslToRgb(h1, cs1, cl1), [hr, hg, hb] = hslToRgb(h1, cs1, Math.min(0.76, cl1 + 0.1));
  const [tr, tg, tb] = hslToRgb(h1, Math.min(0.9, cs1 + 0.05), 0.78), [lr, lg, lb] = hslToRgb(h1, Math.min(0.9, cs1 + 0.05), 0.87);
  const [h2, s2, l2] = rgbToHsl(...(c2 || c1)), cs2 = s2 < 0.12 ? s2 : Math.max(0.45, Math.min(0.88, s2)), cl2 = Math.max(0.5, Math.min(0.66, l2));
  const [a2r, a2g, a2b] = hslToRgb(h2, cs2, cl2), [t2r, t2g, t2b] = hslToRgb(h2, Math.min(0.9, cs2 + 0.05), 0.78);
  const bs = s1 < 0.12 ? 0.06 : Math.min(0.32, Math.max(0.2, s1 * 0.42));
  const b0 = hslToRgb(h1, bs, 0.055), b1 = hslToRgb(h1, bs * 0.92, 0.085), b2 = hslToRgb(h1, bs * 0.85, 0.12), b3 = hslToRgb(h1, bs * 0.82, 0.16), bi = hslToRgb(h1, bs, 0.065), pb = hslToRgb(h1, bs, 0.068);
  cachedRgb1 = `${ar}, ${ag}, ${ab}`; cachedRgb2 = `${a2r}, ${a2g}, ${a2b}`;
  vizGradCache.clear(); vizWaveGradCache.clear(); vizLayerGradCache.clear();
  setThemeVars({
    "--accent": `rgb(${ar},${ag},${ab})`, "--accent-hover": `rgb(${hr},${hg},${hb})`, "--accent-soft": `rgba(${ar},${ag},${ab},0.17)`, "--accent-glow": `rgba(${hr},${hg},${hb},0.85)`,
    "--accent-text": `rgb(${tr},${tg},${tb})`, "--accent-text-light": `rgb(${lr},${lg},${lb})`, "--accent-rgb": cachedRgb1,
    "--accent2": `rgb(${a2r},${a2g},${a2b})`, "--accent2-soft": `rgba(${a2r},${a2g},${a2b},0.17)`, "--accent2-text": `rgb(${t2r},${t2g},${t2b})`, "--accent2-rgb": cachedRgb2,
    "--bg-base": `rgb(${b0})`, "--bg-surface": `rgb(${b1})`, "--bg-elevated": `rgb(${b2})`, "--bg-hover": `rgb(${b3})`, "--bg-input": `rgb(${bi})`, "--surface-translucent": `rgba(${b1},0.86)`, "--player-bg": `rgb(${pb})`,
  }, `rgb(${ar},${ag},${ab})`, `rgb(${a2r},${a2g},${a2b})`);
}

function pickAccentPairFromPalette(palette) {
  if (!palette || !palette.length) return null;
  const p1 = palette[0];
  if (palette.length === 1) return [p1, p1];
  const [h1] = rgbToHsl(...p1);
  // Palette is sorted by visual dominance: prefer the most dominant distinct vivid color (never let a tiny dark shadow beat #2!)
  const topLim = Math.min(palette.length, 5);
  for (let i = 1; i < topLim; i++) {
    const [hc, s, l] = rgbToHsl(...palette[i]);
    if (hueDist(h1, hc) >= 30 / 360 && s >= 0.2 && l >= 0.22 && l <= 0.86) return [p1, palette[i]];
  }
  for (let i = 1; i < palette.length; i++) {
    const [hc, s, l] = rgbToHsl(...palette[i]);
    if (hueDist(h1, hc) >= 22 / 360 && s >= 0.15 && l >= 0.18 && l <= 0.88) return [p1, palette[i]];
  }
  for (let i = 1; i < palette.length; i++) {
    const [hc] = rgbToHsl(...palette[i]);
    if (hueDist(h1, hc) >= 14 / 360) return [p1, palette[i]];
  }
  return [p1, palette[1]];
}

function allowCoverColors() {
  return !state.settings.lightweightMode || Boolean(state.settings.lwStaticColors);
}

function applyDynamicColor(song) {
  const reqSeq = ++colorApplySeq;
  if (!allowCoverColors() || state.settings.themeMode !== "color-dynamic-dark") { if (lastColorKey !== "default") resetDefaultAccent(); return; }
  const songGrad = song && state.settings.songGradients && state.settings.songGradients[song.id];
  if (Array.isArray(songGrad) && songGrad.length === 2 && Array.isArray(songGrad[0]) && Array.isArray(songGrad[1])) {
    const key = `songgrad:${song.id}:${songGrad[0].join(",")}|${songGrad[1].join(",")}`;
    if (lastColorKey !== key) { lastColorKey = key; setAccentColors(songGrad[0], songGrad[1]); }
    if (isGradPickerVisible()) renderCoverGradientPicker();
    return;
  }
  if (state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient) && state.settings.customGradient.length === 2 && Array.isArray(state.settings.customGradient[0]) && Array.isArray(state.settings.customGradient[1])) {
    const cg = state.settings.customGradient;
    const key = `globalgrad:${cg[0].join(",")}|${cg[1].join(",")}`;
    if (lastColorKey !== key) { lastColorKey = key; setAccentColors(cg[0], cg[1]); }
    if (isGradPickerVisible()) renderCoverGradientPicker();
    return;
  }
  if (!song?.coverFile) { if (lastColorKey !== "default") resetDefaultAccent(); return; }
  const srcKey = `${song.coverFile}?v=${encodeURIComponent(getCoverVersion(song))}`;
  if (lastColorKey === srcKey) return;
  const cached = dynamicColorCache.get(srcKey);
  if (cached) { lastColorKey = srcKey; setAccentColors(cached[0], cached[1]); if (isGradPickerVisible()) renderCoverGradientPicker(); return; }
  extractCoverPalette(song, (palette) => {
    if (reqSeq !== colorApplySeq) return;
    const pair = pickAccentPairFromPalette(palette);
    if (!pair) { resetDefaultAccent(); return; }
    if (dynamicColorCache.size > 200) dynamicColorCache.delete(dynamicColorCache.keys().next().value);
    dynamicColorCache.set(srcKey, pair);
    lastColorKey = srcKey;
    setAccentColors(pair[0], pair[1]);
    if (isGradPickerVisible()) renderCoverGradientPicker();
  });
}

function updateMediaSession(songOverride = null) {
  if (!("mediaSession" in navigator)) return;
  if (!state.settings.mediaSession) { try { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = "none"; } catch {} return; }
  const s = songOverride || getSong(state.playingId); if (!s) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: s.title || "Bez názvu",
      artist: `${s.artist || "Neznámý interpret"}${state.instrumentalMode && s.instrumentalFile ? " • Instrumentál" : ""}`,
      album: s.album || "Pulse",
      artwork: showCovers() && s.coverFile ? [{ src: new URL(s.coverFile, location.origin).href, sizes: "512x512" }] : [],
    });
    navigator.mediaSession.playbackState = audioEl.paused ? "paused" : "playing";
    navigator.mediaSession.setActionHandler("play", () => { ensureAudioGraph(); audioEl.play().catch(() => {}); });
    navigator.mediaSession.setActionHandler("pause", () => audioEl.pause());
    navigator.mediaSession.setActionHandler("previoustrack", () => playAdjacent(-1));
    navigator.mediaSession.setActionHandler("nexttrack", () => playAdjacent(1));
    navigator.mediaSession.setActionHandler("seekbackward", (d) => { audioEl.currentTime = Math.max(0, audioEl.currentTime - (d.seekOffset || 10)); });
    navigator.mediaSession.setActionHandler("seekforward", (d) => { if (isFinite(audioEl.duration)) audioEl.currentTime = Math.min(audioEl.duration, audioEl.currentTime + (d.seekOffset || 10)); });
    navigator.mediaSession.setActionHandler("seekto", (d) => { if (d.seekTime !== undefined && isFinite(d.seekTime)) audioEl.currentTime = d.seekTime; });
  } catch {}
}

// ===================== SETTINGS, LIGHTWEIGHT & STATS =====================
