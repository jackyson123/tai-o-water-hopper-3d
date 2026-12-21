"use client";

import type { HudSnapshot } from "@/lib/game/types";
import { formatScore } from "@/lib/game/scoring";
import { PlayIcon, RetryIcon, SplashIcon, StarIcon, PawIcon } from "@/components/icons";

interface OverlayProps {
  hud: HudSnapshot;
  onStart: () => void;
  onRetry: () => void;
  onHome: () => void;
  onResume: () => void;
}

export function Overlays({ hud, onStart, onRetry, onHome, onResume }: OverlayProps) {
  if (hud.phase === "title") {
    return (
      <div className="overlay title" data-testid="title-overlay">
        <div className="title-wrap">
          <div className="title-kicker">
            <PawIcon style={{ width: 18, height: 18 }} /> TAI O · 大澳漁村
          </div>
          <h1 className="title-main">
            大澳棚屋
            <span className="accent">水上跳躍王 3D</span>
          </h1>
          <p className="title-sub">TAI O WATER HOPPER 3D</p>
          <div className="title-howto">
            <span className="howto-item">
              <span className="dot">↑</span> 點一下 / 空白鍵 向前跳
            </span>
            <span className="howto-item">
              <span className="dot">↔</span> 左右滑動 / A D 轉排
            </span>
            <span className="howto-item">
              <span className="dot">★</span> 儲蝦醬・鹹魚開 FEVER 2×
            </span>
          </div>
          <button type="button" className="btn primary" data-testid="start-button" onClick={onStart}>
            <PlayIcon style={{ width: 22, height: 22 }} /> 開始跳躍！
          </button>
          <div className="title-best" data-testid="title-best">
            {hud.best > 0 ? (
              <>
                最佳紀錄 <strong>{formatScore(hud.best)}</strong>・最高連跳 <strong>x{hud.bestCombo}</strong>
              </>
            ) : (
              "跳過木橋、舢舨同浮桶，唔好跌落水！"
            )}
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === "gameover") {
    const title =
      hud.reason === "drift"
        ? "漂流出海啦！"
        : hud.reason === "sunk"
          ? "浮桶沉咗落海！"
          : "嘩！跌落水啦！";
    const sub =
      hud.reason === "drift"
        ? "搭舢舨記得趁早跳返上棚屋"
        : hud.reason === "sunk"
          ? "浮桶只頂到 1.6 秒，唔好企太久"
          : "下次睇準舢舨同浮桶再跳";
    return (
      <div className="overlay" data-testid="gameover-overlay">
        <div className="modal" role="dialog" aria-label="遊戲結束">
          <div className="modal-icon bad">
            <SplashIcon style={{ width: 46, height: 46 }} />
          </div>
          <h2>{title}</h2>
          <p className="sub">{sub}</p>
          <div className="modal-score" data-testid="final-score">
            {formatScore(hud.score)}
          </div>
          {hud.newBest && (
            <span className="new-best" data-testid="new-best">
              <StarIcon style={{ width: 16, height: 16 }} /> 新紀錄！
            </span>
          )}
          <div className="modal-stats">
            <div className="stat">
              <span className="k">最佳紀錄 BEST</span>
              <span className="v" data-testid="best-score">
                {formatScore(hud.best)}
              </span>
            </div>
            <div className="stat">
              <span className="k">最高連跳 COMBO</span>
              <span className="v" data-testid="best-combo">
                x{hud.bestCombo}
              </span>
            </div>
            <div className="stat">
              <span className="k">去到第幾排</span>
              <span className="v" data-testid="final-row">
                {hud.row + 1}
              </span>
            </div>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn primary" data-testid="retry-button" onClick={onRetry}>
              <RetryIcon /> 再嚟一次
            </button>
            <button type="button" className="btn secondary" data-testid="home-button" onClick={onHome}>
              返回主頁
            </button>
          </div>
          <div className="modal-hint">
            <kbd>Space</kbd> 或 <kbd>Enter</kbd> 即刻再跳
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === "paused") {
    return (
      <div className="overlay" data-testid="pause-overlay">
        <div className="modal" role="dialog" aria-label="暫停">
          <div className="modal-icon">
            <PawIcon style={{ width: 44, height: 44 }} />
          </div>
          <h2>唞一唞先</h2>
          <p className="sub">大澳個日落唔會走，隨時再跳</p>
          <div className="modal-actions">
            <button type="button" className="btn primary" data-testid="resume-modal-button" onClick={onResume}>
              <PlayIcon /> 繼續跳
            </button>
            <button type="button" className="btn secondary" data-testid="restart-button" onClick={onRetry}>
              <RetryIcon /> 重新開始
            </button>
            <button type="button" className="btn secondary" data-testid="pause-home-button" onClick={onHome}>
              返回主頁
            </button>
          </div>
          <div className="modal-hint">
            <kbd>Esc</kbd> 繼續・<kbd>M</kbd> 靜音
          </div>
        </div>
      </div>
    );
  }

  return null;
}
