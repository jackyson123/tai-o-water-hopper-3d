export interface Progress {
  best: number;
  bestCombo: number;
  muted: boolean;
}

const KEY = "tai-o-water-hopper-3d:v1";

const DEFAULTS: Progress = { best: 0, bestCombo: 1, muted: false };

export function loadProgress(): Progress {
  if (typeof window === "undefined") return { ...DEFAULTS };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<Progress>;
    return {
      best: Number.isFinite(parsed.best) ? Math.max(0, Math.floor(parsed.best as number)) : 0,
      bestCombo: Number.isFinite(parsed.bestCombo) ? Math.max(1, Math.floor(parsed.bestCombo as number)) : 1,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveProgress(p: Progress): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // storage disabled / private mode — progress just won't persist
  }
}

export function clearProgress(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
