const SOUND_STORAGE_KEY = "ngs_qr_sound_enabled";

let audioCtx: AudioContext | null = null;
let lastBeepAt = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  return audioCtx;
}

/**
 * Unlocks/resumes Web Audio context on a user gesture (required by iOS Safari & Chrome autoplay policy).
 */
export async function unlockScanAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === "running";
}

export function isAudioUnlocked(): boolean {
  const ctx = getAudioContext();
  return Boolean(ctx && ctx.state === "running");
}

export function readSoundEnabledPref(defaultValue = true): boolean {
  if (typeof window === "undefined") return defaultValue;
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    if (raw === null) return defaultValue;
    return raw === "1";
  } catch {
    return defaultValue;
  }
}

export function writeSoundEnabledPref(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // ignore storage quota errors
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain = 0.16,
  type: OscillatorType = "sine"
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/**
 * Short, crisp two-tone confirmation chime when a student's card is scanned.
 * Throttled lightly (110ms) so simultaneous multi-card detections stay clean.
 */
export function playScanBeep(options?: { vibrate?: boolean }): boolean {
  const nowMs = Date.now();
  if (nowMs - lastBeepAt < 110) return false;
  lastBeepAt = nowMs;

  if (options?.vibrate && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(35);
    } catch {
      // ignore unsupported vibrate
    }
  }

  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  if (ctx.state !== "running") return false;

  // Pleasant ascending two-note pop (A5 -> E6)
  playTone(ctx, 880, 0, 0.09, 0.14, "sine");
  playTone(ctx, 1318.5, 0.065, 0.13, 0.16, "triangle");
  return true;
}

/**
 * Celebratory 3-note chime when every student in the class has answered the current question.
 */
export function playAllAnsweredChime(options?: { vibrate?: boolean }): boolean {
  lastBeepAt = Date.now();

  if (options?.vibrate && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate([40, 50, 60]);
    } catch {
      // ignore
    }
  }

  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
  if (ctx.state !== "running") return false;

  // C5 -> E5 -> G5 -> C6 warm completion arpeggio
  playTone(ctx, 523.25, 0, 0.14, 0.14, "triangle");
  playTone(ctx, 659.25, 0.09, 0.14, 0.14, "triangle");
  playTone(ctx, 783.99, 0.18, 0.16, 0.15, "triangle");
  playTone(ctx, 1046.5, 0.27, 0.28, 0.16, "sine");
  return true;
}
