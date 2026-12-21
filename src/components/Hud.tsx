"use client";

import { useEffect, useRef, useState } from "react";
import type { HudSnapshot } from "@/lib/game/types";
import { formatScore, hopsToNextTier } from "@/lib/game/scoring";
import { PauseIcon, PawIcon, PlayIcon, SoundOffIcon, SoundOnIcon } from "@/components/icons";

export interface ToastItem {
  id: number;
  text: string;
  tone: "default" | "fish" | "perfect" | "fever" | "bump" | "combo";
}

interface HudProps {
  hud: HudSnapshot;
  toasts: ToastItem[];
  muted: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
}

export function Hud({ hud, toasts, muted, onToggleMute, onTogglePause }: HudProps) {
  const playing = hud.phase === "playing";
  const comboPct = Math.round(hud.comboProgress * 100);
  const feverPct = Math.round(Math.max(0, Math.min(1, hud.feverMeter)) * 100);
  const nextTier = hopsToNextTier(hud.streak);

  // pop animation whenever the score changes
  const [popKey, setPopKey] = useState(0);
  const prevScore = useRef(hud.score);
  useEffect(() => {
    if (hud.score !== prevScore.current) {
      prevScore.current = hud.score;
      setPopKey((k) => k + 1);
    }
  }, [hud.score]);

  // bump animation when the multiplier steps up
  const [bumpKey, setBumpKey] = useState(0);
  const prevMult = useRef(hud.multiplier);
  useEffect(() => {
    if (hud.multiplier !== prevMult.current) {
      prevMult.current = hud.multiplier;
      if (hud.multiplier > 1) setBumpKey((k) => k + 1);
    }
  }, [hud.multiplier]);

  const showHud = hud.phase !== "title";

  return (
    <>
      <div className="hud" data-testid="hud">
        <div className="hud-top">
          {showHud && (
            <div className="score-card">
              <div className="score-pill">
                <PawIcon />
                <span className="score-value" data-testid="score-value" key={popKey}>
                  {formatScore(hud.score)}
                </span>
              </div>
              <div className="best-line" data-testid="best-line">
                最佳 <strong>{formatScore(hud.best)}</strong>・第 {hud.row + 1} 排
              </div>
            </div>
          )}

          {showHud && (
            <div className="combo-card">
              <div className="combo-row">
                <span className="combo-label">COMBO</span>
                <div className="combo-bar" aria-label="連跳進度">
                  <div className={`fill${hud.fever ? " fever" : ""}`} style={{ width: `${comboPct}%` }} />
                </div>
                <span
                  className={`combo-mult${hud.fever ? " fever" : ""}`}
                  data-testid="combo-mult"
                  key={bumpKey}
                >
                  x{hud.multiplier}
                </span>
              </div>
              <div className="fever-row">
                <span className={`fever-tag${hud.fever ? " on" : ""}`} data-testid="fever-tag">
                  {hud.fever ? "FEVER ×2" : "FEVER"}
                </span>
                <div className={`fever-bar${hud.fever ? " on" : ""}`}>
                  <div className="fill" style={{ width: `${feverPct}%` }} />
                </div>
                <span className="fever-count" data-testid="fever-count">
                  {hud.fever ? `${Math.ceil(hud.feverTime)}s` : nextTier > 0 ? `-${nextTier}跳` : "MAX"}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="hud-row-bottom">
          {showHud && playing && (
            <div className="hint-chip" data-testid="hint-chip">
              <span className="hint-desktop">
                點一下 / <kbd>Space</kbd> 向前・<kbd>A</kbd> <kbd>D</kbd> 左右
              </span>
              <span className="hint-mobile">點一下向前・左右滑動轉排</span>
            </div>
          )}
          {!showHud && <span />}
          <div className="hud-buttons">
            {playing && (
              <button
                type="button"
                className="round-btn"
                aria-label="暫停"
                data-testid="pause-button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePause();
                }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <PauseIcon />
              </button>
            )}
            {hud.phase === "paused" && (
              <button
                type="button"
                className="round-btn"
                aria-label="繼續"
                data-testid="resume-button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePause();
                }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <PlayIcon />
              </button>
            )}
            <button
              type="button"
              className="round-btn"
              aria-label={muted ? "開聲" : "靜音"}
              data-testid="mute-button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleMute();
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {muted ? <SoundOffIcon /> : <SoundOnIcon />}
            </button>
          </div>
        </div>
      </div>

      {toasts.length > 0 && (
        <div className="toast-layer" data-testid="toast-layer" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.tone === "default" ? "" : t.tone}`} data-testid="toast">
              {t.text}
            </div>
          ))}
        </div>
      )}

      {hud.fever && playing && (
        <div className="fever-banner" data-testid="fever-banner">
          🔥 FEVER 2× 得分・中華白海豚同你打氣！
        </div>
      )}
    </>
  );
}
