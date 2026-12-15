// Subtle synthesized Web Audio API interaction sound effects (zero external audio files, works offline)
// Silent by default per DESIGN.md — opt-in via Settings (`data.settings.soundEffects === true`).
let audioCtx = null;

export function setSoundEnabled(enabled) {
  if (typeof window !== "undefined") {
    window.__pwSoundEnabled = Boolean(enabled);
  }
}

export function isSoundEnabled() {
  return typeof window !== "undefined" && window.__pwSoundEnabled === true;
}

function getCtx() {
  if (typeof window === "undefined") return null;
  if (window.__pwSoundEnabled !== true) return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq, duration = 0.06, type = "sine", volume = 0.05, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  } catch {
    // Ignore audio errors
  }
}

export function playClick() {
  tone(520, 0.04, "triangle", 0.035);
}

export const playTap = playClick;

export function playPop() {
  tone(420, 0.05, "sine", 0.045);
  tone(640, 0.05, "sine", 0.035, 0.03);
}

export const playSelect = playPop;

export function playToggle(on = true) {
  tone(on ? 580 : 380, 0.05, "sine", 0.04);
}

export function playPinKey() {
  tone(660, 0.035, "sine", 0.03);
}

export function playSuccess() {
  tone(523.25, 0.08, "sine", 0.045, 0);
  tone(659.25, 0.09, "sine", 0.045, 0.065);
  tone(783.99, 0.14, "sine", 0.04, 0.13);
}

export function playDelete() {
  tone(320, 0.07, "triangle", 0.04, 0);
  tone(220, 0.09, "triangle", 0.035, 0.05);
}
