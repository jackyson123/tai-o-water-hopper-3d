"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Hud, type ToastItem } from "@/components/Hud";
import { Overlays } from "@/components/Overlays";
import { FEVER_DURATION, HOP_TIME, colToX, laneToZ } from "@/lib/game/constants";
import { GameSim } from "@/lib/game/simulation";
import { loadProgress, saveProgress, type Progress } from "@/lib/game/storage";
import type { GameOverReason, GamePhase, HopDir, HudSnapshot, LaneKind, SurfaceKind } from "@/lib/game/types";
import { GameAudio } from "@/lib/scene/audio";
import { GameWorld, type SceneLaneAuditRow, type WorldDiagnostics } from "@/lib/scene/world";

export interface TaioLaneSummary {
  index: number;
  kind: LaneKind;
  bridge: boolean;
  obstacles: { col: number; kind: string }[];
  boats: { id: number; x: number; dir: number; speed: number }[];
  barrels: { col: number; state: string; timer: number }[];
  collectibles: { col: number; kind: string; taken: boolean }[];
}

export interface TaioState extends HudSnapshot {
  diagnostics: WorldDiagnostics;
  pools: { visibleHouses: number; visibleBoats: number; visibleBarrels: number; activePiers: number; pierPool: number; sceneChildren: number };
  character: { x: number; y: number; visible: boolean; worldX: number; worldY: number; worldZ: number };
  muted: boolean;
  seed: number;
  canvas: { w: number; h: number };
  activeLanes: number[];
}

interface TaioDebugApi {
  readonly ready: boolean;
  getState: () => TaioState;
  advance: (seconds: number) => TaioState;
  hop: (dir: HopDir) => boolean;
  start: (seed?: number) => TaioState;
  retry: (seed?: number) => TaioState;
  home: () => TaioState;
  pause: () => TaioState;
  resume: () => TaioState;
  togglePause: () => void;
  setMuted: (m: boolean) => void;
  forceFever: () => TaioState;
  characterScreen: () => { x: number; y: number; visible: boolean; worldX: number; worldY: number; worldZ: number };
  lane: (index: number) => TaioLaneSummary | null;
  loseContext: () => boolean;
  restoreContext: () => boolean;
  stepFrames: (n: number, dt?: number) => TaioState;
  /** Advance only the simulation (events handled, no per-frame world sync) and sync the scene once at the end. */
  simFrames: (n: number, dt?: number) => TaioState;
  /** Sync the 3D scene to the simulation and audit which lane rows have visible platforms/scenery. */
  sceneAudit: () => SceneLaneAuditRow[];
}

function debugWindow(): { __taio?: TaioDebugApi } {
  return window as unknown as { __taio?: TaioDebugApi };
}

function hudKey(h: HudSnapshot): string {
  return [
    h.phase,
    h.score,
    h.best,
    h.bestCombo,
    h.streak,
    h.multiplier,
    Math.round(h.comboProgress * 40),
    h.fever ? 1 : 0,
    Math.round(h.feverMeter * 40),
    h.fever ? Math.ceil(h.feverTime) : 0,
    h.row,
    h.col,
    h.reason ?? "",
    h.newBest ? 1 : 0,
  ].join("|");
}

const TOAST_MS = 1350;

export function GameShell() {
  const holder = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<GameSim | null>(null);
  const worldRef = useRef<GameWorld | null>(null);
  const audioRef = useRef<GameAudio | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressRef = useRef<Progress>({ best: 0, bestCombo: 1, muted: false });
  const mutedRef = useRef(false);
  const toastIdRef = useRef(0);
  const hudKeyRef = useRef("");
  const elapsedRef = useRef(0);
  const readyRef = useRef(false);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [muted, setMutedState] = useState(false);

  const pushHud = useCallback((sim: GameSim, force = false) => {
    const next = sim.getHud();
    const key = hudKey(next);
    if (force || key !== hudKeyRef.current) {
      hudKeyRef.current = key;
      setHud(next);
    }
  }, []);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMutedState(next);
    audioRef.current?.setMuted(next);
    progressRef.current = { ...progressRef.current, muted: next };
    saveProgress(progressRef.current);
    if (!next) audioRef.current?.unlock();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const container = holder.current;
    if (!container) return;

    const timers = new Set<number>();
    const rafRef = { id: 0 };
    let ro: ResizeObserver | null = null;
    /* ---------- load saved progress (client only, after hydration) ---------- */
    const progress = loadProgress();
    progressRef.current = progress;
    mutedRef.current = progress.muted;
    setMutedState(progress.muted);

    /* ---------- canvas + engine ---------- */
    const canvas = document.createElement("canvas");
    canvas.className = "game-canvas";
    canvas.setAttribute("aria-label", "大澳棚屋水上跳躍王者 3D 遊戲畫面");
    canvas.tabIndex = 0;
    container.appendChild(canvas);
    canvasRef.current = canvas;

    const sim = new GameSim({ seed: 20261221, best: progress.best, bestCombo: progress.bestCombo });
    const params = new URLSearchParams(window.location.search);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const quality: "low" | "high" = params.get("quality") === "low" || reduced ? "low" : "high";
    const audio = new GameAudio();
    audio.setMuted(progress.muted);

    let world: GameWorld;
    try {
      world = new GameWorld(canvas, { quality, onAmbientDolphin: () => audio.dolphin() });
    } catch (err) {
      setError(err instanceof Error ? err.message : "WebGL 未能啟動，請更新瀏覽器再試");
      canvas.remove();
      return;
    }
    simRef.current = sim;
    worldRef.current = world;
    audioRef.current = audio;

    world.resize(container.clientWidth, container.clientHeight);
    world.snapCamera(sim.player.x, sim.player.z);
    world.sync(sim, 1 / 60, 0);
    pushHud(sim, true);
    readyRef.current = true;
    setReady(true);

    /* ---------- toasts ---------- */
    const showToast = (text: string, tone: ToastItem["tone"]) => {
      toastIdRef.current += 1;
      const id = toastIdRef.current;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, TOAST_MS);
      timers.add(timer);
    };

    /* ---------- event handling ---------- */
    const persist = () => {
      const next: Progress = {
        best: sim.best,
        bestCombo: Math.max(progressRef.current.bestCombo, sim.bestCombo),
        muted: mutedRef.current,
      };
      progressRef.current = next;
      saveProgress(next);
    };

    const handleEvents = (events: ReturnType<GameSim["drainEvents"]>) => {
      for (const ev of events) {
        switch (ev.type) {
          case "start":
            world.resetLanes();
            world.snapCamera(sim.player.x, sim.player.z);
            audio.start();
            break;
          case "hop":
            audio.hop(ev.perfect);
            break;
          case "land":
            if (ev.surface === "barrel") world.shake(0.22);
            break;
          case "bump": {
            audio.bump();
            world.burst("bump", sim.player.x, 0.65, sim.player.z);
            world.shake(0.32);
            showToast("哎呀！撞到嘢", "bump");
            break;
          }
          case "collect": {
            const p = sim.player;
            if (ev.kind === "jar") {
              audio.jar();
              world.burst("collect", p.x, 0.95, p.z);
              showToast(`+${ev.points} 蝦醬樽`, "default");
            } else {
              audio.fish();
              world.burst("fish", p.x, 0.95, p.z);
              showToast(`+${ev.points} 鹹魚串`, "fish");
            }
            break;
          }
          case "combo":
            audio.combo(ev.multiplier);
            showToast(`連跳 x${ev.multiplier}!`, "combo");
            break;
          case "perfect":
            world.burst("perfect", sim.player.x, 1.05, sim.player.z);
            showToast("PERFECT!", "perfect");
            break;
          case "fever":
            audio.fever();
            world.celebrateFever(sim);
            showToast("FEVER!! 2× 得分", "fever");
            break;
          case "feverEnd":
            audio.feverEnd();
            break;
          case "splash":
            audio.splash();
            world.burst("splash", ev.x, 0.1, ev.z);
            world.shake(0.65);
            break;
          case "barrelSplash":
            audio.barrelSplash();
            world.burst("barrel", ev.x, 0.1, ev.z);
            break;
          case "gameover":
            audio.gameover();
            persist();
            break;
        }
      }
    };

    /* ---------- actions ---------- */
    const startGame = (seed?: number) => {
      audio.unlock();
      sim.start(seed);
      handleEvents(sim.drainEvents());
      world.snapCamera(sim.player.x, sim.player.z);
      world.sync(sim, 1 / 60, elapsedRef.current);
      pushHud(sim, true);
      (document.activeElement as HTMLElement | null)?.blur?.();
    };
    const retryGame = (seed?: number) => startGame(seed);
    const goHome = () => {
      sim.toTitle();
      world.resetLanes();
      world.snapCamera(sim.player.x, sim.player.z);
      sim.drainEvents();
      pushHud(sim, true);
      (document.activeElement as HTMLElement | null)?.blur?.();
    };
    const resumeGame = () => {
      sim.resume();
      pushHud(sim, true);
      (document.activeElement as HTMLElement | null)?.blur?.();
    };
    const togglePause = () => {
      if (sim.phase === "playing") {
        sim.pause();
        pushHud(sim, true);
        (document.activeElement as HTMLElement | null)?.blur?.();
      } else if (sim.phase === "paused") {
        resumeGame();
      }
    };

    /* ---------- keyboard ---------- */
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (e.repeat && code !== "Space") return;
      const playing = sim.phase === "playing";
      if (code === "Space" || code === "KeyW" || code === "ArrowUp" || code === "Enter") {
        e.preventDefault();
        audio.unlock();
        if (sim.phase === "title") startGame();
        else if (sim.phase === "gameover") retryGame();
        else if (sim.phase === "paused") resumeGame();
        else if (code !== "Enter") sim.hop("forward");
        return;
      }
      if (code === "ArrowLeft" || code === "KeyA") {
        if (playing) {
          e.preventDefault();
          audio.unlock();
          sim.hop("left");
        }
        return;
      }
      if (code === "ArrowRight" || code === "KeyD") {
        if (playing) {
          e.preventDefault();
          audio.unlock();
          sim.hop("right");
        }
        return;
      }
      if (code === "Escape" || code === "KeyP") {
        if (sim.phase === "playing" || sim.phase === "paused") {
          e.preventDefault();
          togglePause();
        }
        return;
      }
      if (code === "KeyM") {
        toggleMute();
      }
    };

    /* ---------- pointer / touch (tap = forward, swipe horizontal = lateral) ---------- */
    let swipe: { id: number; x: number; y: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      audio.unlock();
      swipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!swipe || e.pointerId !== swipe.id) return;
      const dx = e.clientX - swipe.x;
      const dy = e.clientY - swipe.y;
      swipe = null;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const THRESH = 24;
      if (Math.abs(dx) > THRESH || Math.abs(dy) > THRESH) {
        if (Math.abs(dx) >= Math.abs(dy)) {
          if (sim.phase === "playing") sim.hop(dx > 0 ? "right" : "left");
        } else if (dy < 0 && sim.phase === "playing") {
          sim.hop("forward");
        }
        return;
      }
      if (sim.phase === "title") startGame();
      else if (sim.phase === "gameover") retryGame();
      else if (sim.phase === "paused") resumeGame();
      else sim.hop("forward");
    };
    const onPointerCancel = (e: PointerEvent) => {
      if (swipe && e.pointerId === swipe.id) swipe = null;
    };
    const onContextMenu = (e: Event) => e.preventDefault();
    const onVisibility = () => {
      if (document.hidden && sim.phase === "playing") {
        sim.pause();
        pushHud(sim, true);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerCancel);
    canvas.addEventListener("lostpointercapture", onPointerCancel);
    canvas.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("visibilitychange", onVisibility);

    /* ---------- resize ---------- */
    const onResize = () => world.resize(container.clientWidth, container.clientHeight);
    ro = new ResizeObserver(onResize);
    ro.observe(container);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);

    /* ---------- debug hooks for tests ---------- */
    let loseExt: WEBGL_lose_context | null = null;
    const snapshot = (): TaioState => {
      const h = sim.getHud();
      const cs = world.characterScreen();
      return {
        ...h,
        diagnostics: world.diagnostics(),
        pools: world.poolStats(),
        character: cs,
        muted: mutedRef.current,
        seed: sim.seed,
        canvas: { w: canvas.clientWidth, h: canvas.clientHeight },
        activeLanes: Array.from(sim.lanes.keys()).sort((a, b) => a - b),
      };
    };
    const pump = (dt: number, render = true) => {
      if (sim.phase !== "paused") sim.step(dt);
      handleEvents(sim.drainEvents());
      world.sync(sim, dt, elapsedRef.current, render);
      pushHud(sim);
    };
    const advance = (seconds: number): TaioState => {
      let left = Math.max(0, seconds);
      let guard = 0;
      let stepped = 0;
      while (left > 1e-9 && guard < 6000) {
        const dt = Math.min(1 / 60, left);
        elapsedRef.current += dt;
        // batch the simulation substeps and draw once at the end of the call
        pump(dt, false);
        left -= dt;
        guard += 1;
        stepped += 1;
      }
      if (stepped > 0) world.render();
      pushHud(sim, true);
      return snapshot();
    };
    debugWindow().__taio = {
      get ready() {
        return readyRef.current;
      },
      getState: snapshot,
      advance,
      stepFrames: (n, dt = 1 / 60) => advance(n * dt),
      hop: (dir) => {
        audio.unlock();
        return sim.hop(dir);
      },
      start: (seed) => {
        startGame(seed);
        return snapshot();
      },
      retry: (seed) => {
        retryGame(seed);
        return snapshot();
      },
      home: () => {
        goHome();
        return snapshot();
      },
      pause: () => {
        sim.pause();
        pushHud(sim, true);
        return snapshot();
      },
      resume: () => {
        sim.resume();
        pushHud(sim, true);
        return snapshot();
      },
      togglePause,
      setMuted: (m) => {
        mutedRef.current = m;
        setMutedState(m);
        audio.setMuted(m);
        progressRef.current = { ...progressRef.current, muted: m };
        saveProgress(progressRef.current);
      },
      forceFever: () => {
        sim.feverActive = true;
        sim.feverTime = FEVER_DURATION;
        sim.feverMeter = 1;
        world.celebrateFever(sim);
        audio.fever();
        showToast("FEVER!! 2× 得分", "fever");
        pushHud(sim, true);
        return snapshot();
      },
      characterScreen: () => world.characterScreen(),
      lane: (index) => {
        const lane = sim.lane(index);
        if (!lane) return null;
        return {
          index: lane.index,
          kind: lane.kind,
          bridge: lane.bridge,
          obstacles: lane.obstacles.map((o) => ({ col: o.col, kind: o.kind })),
          boats: lane.boats.map((b) => ({ id: b.id, x: b.x, dir: b.dir, speed: b.speed })),
          barrels: lane.barrels.map((b) => ({ col: b.col, state: b.state, timer: b.timer })),
          collectibles: lane.collectibles.map((c) => ({ col: c.col, kind: c.kind, taken: c.taken })),
        };
      },
      loseContext: () => {
        const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
        const ext = (gl as WebGLRenderingContext | null)?.getExtension("WEBGL_lose_context");
        if (!ext) return false;
        loseExt = ext;
        ext.loseContext();
        return true;
      },
      restoreContext: () => {
        if (!loseExt) return false;
        loseExt.restoreContext();
        return true;
      },
      simFrames: (n, dt = 1 / 60) => {
        const frames = Math.max(0, Math.min(6000, Math.floor(n)));
        for (let i = 0; i < frames; i += 1) {
          elapsedRef.current += dt;
          if (sim.phase !== "paused") sim.step(dt);
          handleEvents(sim.drainEvents());
        }
        if (frames > 0) world.sync(sim, Math.min(0.05, dt), elapsedRef.current, false);
        pushHud(sim, true);
        return snapshot();
      },
      sceneAudit: () => {
        world.sync(sim, 1 / 60, elapsedRef.current, false);
        return world.sceneLaneAudit();
      },
    };

    /* ---------- main loop ---------- */
    let last = performance.now();
    const frame = (now: number) => {
      if (cancelled) return;
      rafRef.id = requestAnimationFrame(frame);
      let dt = (now - last) / 1000;
      last = now;
      if (!Number.isFinite(dt) || dt < 0) dt = 0;
      dt = Math.min(dt, 0.05);
      elapsedRef.current += dt;
      pump(dt);
    };
    rafRef.id = requestAnimationFrame(frame);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.id);
      for (const t of timers) window.clearTimeout(t);
      timers.clear();
      window.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("lostpointercapture", onPointerCancel);
      canvas.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      ro?.disconnect();
      if (debugWindow().__taio) delete debugWindow().__taio;
      world.dispose();
      canvas.remove();
      readyRef.current = false;
    };
  }, [pushHud, toggleMute]);

  const onStart = useCallback(() => {
    audioRef.current?.unlock();
    const sim = simRef.current;
    const world = worldRef.current;
    if (!sim || !world) return;
    sim.start();
    // drain + process the start event handled in loop; snapshot camera immediately
    world.snapCamera(sim.player.x, sim.player.z);
    pushHud(sim, true);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, [pushHud]);

  const onRetry = useCallback(() => {
    audioRef.current?.unlock();
    const sim = simRef.current;
    const world = worldRef.current;
    if (!sim || !world) return;
    sim.retry();
    world.snapCamera(sim.player.x, sim.player.z);
    pushHud(sim, true);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, [pushHud]);

  const onHome = useCallback(() => {
    const sim = simRef.current;
    const world = worldRef.current;
    if (!sim || !world) return;
    sim.toTitle();
    world.resetLanes();
    world.snapCamera(sim.player.x, sim.player.z);
    pushHud(sim, true);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, [pushHud]);

  const onResume = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    sim.resume();
    pushHud(sim, true);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, [pushHud]);

  const onTogglePause = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.phase === "playing") sim.pause();
    else if (sim.phase === "paused") sim.resume();
    pushHud(sim, true);
  }, [pushHud]);

  return (
    <main className="game-root" ref={holder} data-testid="game-root">
      {hud && <Hud hud={hud} toasts={toasts} muted={muted} onToggleMute={toggleMute} onTogglePause={onTogglePause} />}
      {hud && <Overlays hud={hud} onStart={onStart} onRetry={onRetry} onHome={onHome} onResume={onResume} />}
      {(!ready || !hud) && (
        <div className={`loading-screen${error ? " error" : ""}`} data-testid="loading-screen">
          <div className="paw">
            <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
              <g fill="#fff6e3" stroke="#4a2416" strokeWidth="3.4" strokeLinejoin="round">
                <ellipse cx="14" cy="26" rx="7.5" ry="9.5" transform="rotate(-18 14 26)" />
                <ellipse cx="26" cy="15" rx="7.5" ry="10" transform="rotate(-6 26 15)" />
                <ellipse cx="40" cy="15" rx="7.5" ry="10" transform="rotate(8 40 15)" />
                <ellipse cx="51" cy="27" rx="7.5" ry="9.5" transform="rotate(20 51 27)" />
                <path d="M32 30c8 0 17 5.4 17 13.2C49 50 44 53 39.6 52c-2.6-.6-5-1.6-7.6-1.6s-5 1-7.6 1.6C20 53 15 50 15 43.2 15 35.4 24 30 32 30Z" />
              </g>
            </svg>
          </div>
          <p>{error ?? "大澳黃昏・載入中…"}</p>
        </div>
      )}
    </main>
  );
}

/** Exposed for tests to know hop timing without hard-coding. */
export const HOP_MS = HOP_TIME * 1000;
export const LANE_SPACING_X = colToX(1) - colToX(0);
export const LANE_Z = laneToZ(1) - laneToZ(0);
export type { GameOverReason, GamePhase, SurfaceKind };
