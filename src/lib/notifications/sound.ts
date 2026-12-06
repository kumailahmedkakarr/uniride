"use client";

export interface NotificationPrefs {
  soundEnabled: boolean;
  ringOnArrival: boolean;
  vibrate: boolean;
  loud: boolean;
}

const STORAGE_KEY = "urs.notification.prefs.v1";

export const DEFAULT_NOTIF_PREFS: NotificationPrefs = {
  soundEnabled: true,
  ringOnArrival: true,
  vibrate: true,
  loud: true,
};

export function getNotifPrefs(): NotificationPrefs {
  if (typeof window === "undefined") return DEFAULT_NOTIF_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_NOTIF_PREFS;
    return { ...DEFAULT_NOTIF_PREFS, ...(JSON.parse(raw) as Partial<NotificationPrefs>) };
  } catch {
    return DEFAULT_NOTIF_PREFS;
  }
}

export function saveNotifPrefs(next: NotificationPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("urs:notif-prefs", { detail: next }));
  } catch {
    // Ignore storage quota errors
  }
}

let audioCtx: AudioContext | null = null;
let ringInterval: ReturnType<typeof setInterval> | null = null;
let ringTimeout: ReturnType<typeof setTimeout> | null = null;
const ringListeners = new Set<(ringing: boolean) => void>();
let currentlyRinging = false;

function ctx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) audioCtx = new AC();
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

function playTone(freq: number, startOffset: number, duration: number, gainPeak: number) {
  const c = ctx();
  if (!c) return;
  const now = c.currentTime + startOffset;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** Single crisp chime for messages or standard notifications. */
export function playNotificationChime(prefs = getNotifPrefs()) {
  if (!prefs.soundEnabled) return;
  const vol = prefs.loud ? 0.22 : 0.1;
  playTone(587.33, 0, 0.14, vol);
  playTone(880, 0.12, 0.22, vol);
  if (prefs.vibrate && typeof navigator !== "undefined" && navigator.vibrate) {
    navigator.vibrate(120);
  }
}

function playRingBurst(loud: boolean, vibrate: boolean) {
  const vol = loud ? 0.34 : 0.16;
  // Classic twin-ring pattern
  playTone(880, 0, 0.16, vol);
  playTone(1108.73, 0.14, 0.2, vol);
  playTone(880, 0.42, 0.16, vol);
  playTone(1108.73, 0.56, 0.26, vol);
  if (vibrate && typeof navigator !== "undefined" && navigator.vibrate) {
    navigator.vibrate([220, 100, 220]);
  }
}

function notifyRingState(active: boolean) {
  currentlyRinging = active;
  ringListeners.forEach((fn) => fn(active));
}

export function isRinging() {
  return currentlyRinging;
}

export function subscribeRinging(fn: (ringing: boolean) => void) {
  ringListeners.add(fn);
  fn(currentlyRinging);
  return () => {
    ringListeners.delete(fn);
  };
}

/** Starts a repeating arrival ringtone until stopped or 25 seconds elapse. */
export function startArrivalRing(force = false) {
  const prefs = getNotifPrefs();
  if (!force && (!prefs.soundEnabled || !prefs.ringOnArrival)) return;
  stopArrivalRing();
  notifyRingState(true);
  playRingBurst(prefs.loud, prefs.vibrate);
  ringInterval = setInterval(() => {
    const p = getNotifPrefs();
    playRingBurst(p.loud, p.vibrate);
  }, 2200);
  ringTimeout = setTimeout(() => {
    stopArrivalRing();
  }, 25000);
}

export function stopArrivalRing() {
  if (ringInterval) {
    clearInterval(ringInterval);
    ringInterval = null;
  }
  if (ringTimeout) {
    clearTimeout(ringTimeout);
    ringTimeout = null;
  }
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    navigator.vibrate(0);
  }
  if (currentlyRinging) notifyRingState(false);
}
