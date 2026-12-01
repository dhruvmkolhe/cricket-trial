import React, { useEffect, useRef, useState } from 'react';
import { Eye, Pause, Play, RotateCcw } from 'lucide-react';
import { HIGHLIGHT_REPLAY_DURATION_SEC, interpolateHighlightPosition } from '../game/highlights';
import { PITCH_CONSTANTS, clamp } from '../game/physics';
import type { MatchHighlight } from '../game/types';

interface HighlightReplayCanvasProps {
  highlight: MatchHighlight;
  onWatchInStadium?: (highlightId: string) => void;
}

export const HighlightReplayCanvas: React.FC<HighlightReplayCanvasProps> = ({
  highlight,
  onWatchInStadium,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1>(0.5);

  // Reset playback whenever a different highlight is chosen
  useEffect(() => {
    setProgress(0);
    setPlaying(true);
  }, [highlight.id]);

  // Smooth RAF playback loop
  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastMs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(Math.max((now - lastMs) / 1000, 0.001), 0.05);
      lastMs = now;
      setProgress((prev) => {
        const next = Math.min(1, prev + (dt * speed) / HIGHLIGHT_REPLAY_DURATION_SEC);
        if (next >= 1) {
          setPlaying(false);
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed, highlight.id]);

  // Draw synchronized stadium trajectory canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.clientWidth || 440;
    const h = canvas.clientHeight || 240;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background stadium night/turf slate
    ctx.fillStyle = '#07140e';
    ctx.fillRect(0, 0, w, h);

    // Adaptive camera zoom: zoom closely onto the 22-yard pitch for wickets/catches inside the circle,
    // or show the full stadium ground for boundaries and deep outfield hits.
    const maxFrameExtent = highlight.frames.reduce(
      (acc, f) => Math.max(acc, Math.abs(f.pos.x) * 1.4, Math.abs(f.pos.z) * 1.15),
      13.5,
    );
    const isPitchCloseup = maxFrameExtent <= 21;
    const viewRadiusM = isPitchCloseup
      ? 15.5
      : Math.min(PITCH_CONSTANTS.boundaryRadius * 1.06, maxFrameExtent * 1.12);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const halfCanvas = Math.min(w, h) * 0.44;
    const scale = halfCanvas / viewRadiusM;

    const toPx = (wx: number, wz: number) => ({
      x: cx + wx * scale,
      y: cy + wz * scale,
    });

    // Turf concentric rings
    const turfR = Math.max(halfCanvas, PITCH_CONSTANTS.boundaryRadius * scale * 1.05);
    ctx.beginPath();
    ctx.arc(cx, cy, turfR, 0, Math.PI * 2);
    ctx.fillStyle = '#154d2b';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, turfR * 0.68, 0, Math.PI * 2);
    ctx.fillStyle = '#1b5e35';
    ctx.fill();

    // Boundary rope & 30-yard circle when in ground view
    if (!isPitchCloseup) {
      ctx.beginPath();
      ctx.arc(cx, cy, PITCH_CONSTANTS.boundaryRadius * scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 27.4 * scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Clay pitch rectangle
    const pW = Math.max(10, PITCH_CONSTANTS.pitchHalfWidth * 2 * scale);
    const pH = 22.56 * scale;
    ctx.fillStyle = '#c5a779';
    ctx.fillRect(cx - pW * 0.5, cy - pH * 0.5, pW, pH);

    // Popping creases & 3-stump markers
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.2;
    [-1, 1].forEach((sign) => {
      const py = cy + sign * PITCH_CONSTANTS.poppingCreaseZ * scale;
      ctx.beginPath();
      ctx.moveTo(cx - pW * 0.65, py);
      ctx.lineTo(cx + pW * 0.65, py);
      ctx.stroke();

      const sy = cy + sign * PITCH_CONSTANTS.batterStumpsZ * scale;
      ctx.fillStyle = highlight.isWicket && sign === 1 ? '#ef4444' : '#fef3c7';
      const stumpSpan = isPitchCloseup ? 12 : 8;
      ctx.fillRect(cx - stumpSpan * 0.5, sy - 2, stumpSpan, 4);
    });

    // Full expected ball path (dashed guide)
    if (highlight.frames.length > 1) {
      ctx.beginPath();
      highlight.frames.forEach((f, idx) => {
        const pt = toPx(f.pos.x, f.pos.z);
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.48)';
      ctx.lineWidth = isPitchCloseup ? 2.2 : 1.6;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Pitch bounce dot
    const pitchPx = toPx(highlight.pitchPoint.x, highlight.pitchPoint.z);
    ctx.beginPath();
    ctx.arc(pitchPx.x, pitchPx.y, isPitchCloseup ? 4.5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fill();

    // Impact / crease marker
    if (highlight.impactPoint) {
      const impPx = toPx(highlight.impactPoint.x, highlight.impactPoint.z);
      ctx.beginPath();
      ctx.arc(impPx.x, impPx.y, isPitchCloseup ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
    }

    // Live interpolated position + animated trail
    const live = interpolateHighlightPosition(highlight.frames, progress);
    if (live.trail.length > 1) {
      ctx.beginPath();
      live.trail.forEach((p, idx) => {
        const pt = toPx(p.x, p.z);
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.strokeStyle =
        highlight.category === 'wicket'
          ? '#ef4444'
          : highlight.category === 'six'
            ? '#f59e0b'
            : '#34d399';
      ctx.lineWidth = isPitchCloseup ? 3.2 : 2.6;
      ctx.stroke();
    }

    const ballPx = toPx(live.pos.x, live.pos.z);
    const lift = clamp(live.pos.y * (isPitchCloseup ? 3.5 : 1.4), 0, isPitchCloseup ? 16 : 14);

    // Ball ground shadow
    ctx.beginPath();
    ctx.arc(ballPx.x, ballPx.y, isPitchCloseup ? 4 : 3.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fill();

    // Ball sphere
    ctx.beginPath();
    ctx.arc(
      ballPx.x,
      ballPx.y - lift,
      (isPitchCloseup ? 5.6 : 4.8) + clamp(live.pos.y * 0.14, 0, 2.5),
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Subtle canvas corner legend
    ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
    ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(isPitchCloseup ? 'PITCH CLOSEUP · BOWLER END' : 'BOWLER END', 10, 16);
    ctx.fillText('BATTER END', 10, h - 10);
  }, [highlight, progress]);

  const handleTogglePlay = () => {
    if (!playing && progress >= 1) {
      setProgress(0);
      setPlaying(true);
    } else {
      setPlaying((v) => !v);
    }
  };

  return (
    <div
      className="bg-black/40 border border-white/10 rounded-lg p-3.5 space-y-3"
      data-testid="highlight-replay-stage"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-mono-tabular uppercase tracking-wider text-amber-300">
            Inn {highlight.inningsNumber} · {highlight.overBallText} · {highlight.teamScoreText}
          </div>
          <h3 className="font-display text-lg font-extrabold text-white uppercase tracking-wide leading-tight mt-0.5">
            {highlight.title}
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">{highlight.description}</p>
        </div>

        {onWatchInStadium && (
          <button
            type="button"
            data-testid="highlight-watch-3d-btn"
            onClick={() => onWatchInStadium(highlight.id)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold uppercase tracking-wide whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Watch in 3D Stadium</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-3 items-stretch">
        <div className="relative bg-[#07140e] border border-white/10 rounded-lg overflow-hidden h-[220px]">
          <canvas
            ref={canvasRef}
            className="w-full h-full block"
            aria-label={`Ball trajectory replay for ${highlight.title}`}
            data-testid="highlight-replay-canvas"
          />
          <div className="pointer-events-none absolute top-2 right-2 flex items-center gap-2 text-[10px] font-mono-tabular text-slate-300 bg-black/60 px-2 py-1 rounded border border-white/10">
            <span className="text-sky-300">● Pitch</span>
            <span className="text-amber-300">● Contact</span>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-1 gap-2 text-xs">
          <div className="bg-black/35 border border-white/10 rounded-md p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Matchup</div>
            <div className="font-semibold text-white mt-0.5 truncate">{highlight.batterName}</div>
            <div className="text-[11px] text-slate-400 truncate">vs {highlight.bowlerName}</div>
          </div>
          <div className="bg-black/35 border border-white/10 rounded-md p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Delivery</div>
            <div className="font-mono-tabular font-bold text-amber-300 mt-0.5">
              {highlight.speedKmh} km/h
            </div>
            <div className="text-[11px] text-slate-300 uppercase">{highlight.deliveryType}</div>
          </div>
          <div className="bg-black/35 border border-white/10 rounded-md p-2.5 col-span-2 md:col-span-1">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Outcome Telemetry</div>
            <div className="font-mono-tabular font-semibold text-emerald-300 mt-0.5">
              {highlight.isWicket
                ? 'Wicket Dismissal'
                : highlight.shotDistanceM
                  ? `${highlight.runsScored} runs · ${highlight.shotDistanceM}m carry`
                  : `${highlight.runsScored} runs`}
            </div>
          </div>
        </div>
      </div>

      {/* Playback Controls */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-white/10">
        <button
          type="button"
          data-testid="highlight-replay-play-btn"
          onClick={handleTogglePlay}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/15 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : progress >= 1 ? <RotateCcw className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{playing ? 'Pause' : progress >= 1 ? 'Replay' : 'Play'}</span>
        </button>

        <div className="flex items-center gap-1 bg-black/45 p-0.5 rounded-md border border-white/10">
          <button
            type="button"
            data-testid="highlight-replay-speed-half"
            onClick={() => setSpeed(0.5)}
            className={`px-2 py-1 rounded text-[11px] font-mono-tabular font-bold cursor-pointer whitespace-nowrap ${
              speed === 0.5 ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            0.5x
          </button>
          <button
            type="button"
            data-testid="highlight-replay-speed-full"
            onClick={() => setSpeed(1)}
            className={`px-2 py-1 rounded text-[11px] font-mono-tabular font-bold cursor-pointer whitespace-nowrap ${
              speed === 1 ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            1x
          </button>
        </div>

        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(progress * 100)}
          onChange={(e) => {
            setPlaying(false);
            setProgress(Number(e.target.value) / 100);
          }}
          aria-label="Highlight replay scrubber"
          data-testid="highlight-replay-scrubber"
          className="flex-1 min-w-[120px] accent-amber-500 cursor-pointer"
        />

        <span className="text-[11px] font-mono-tabular text-slate-400 w-10 text-right shrink-0">
          {Math.round(progress * 100)}%
        </span>
      </div>
    </div>
  );
};
