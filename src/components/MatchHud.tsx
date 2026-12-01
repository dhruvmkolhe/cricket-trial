import React, { useState } from 'react';
import {
  BarChart3,
  Bot,
  Camera,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudRain,
  FastForward,
  Film,
  Hand,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Umbrella,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DELIVERY_PRESETS } from '../game/physics';
import { formatAppealReasonLabel } from '../game/umpire';
import type {
  CameraPreset,
  DeliveryType,
  MatchHudSnapshot,
  RenderBackend,
} from '../game/types';
import { PitchMapOverlay } from './PitchMapOverlay';
import { PlayerProfilePanel } from './PlayerProfilePanel';
import { DrsReviewPanel } from './DrsReviewPanel';

interface MatchHudProps {
  snapshot: MatchHudSnapshot;
  cameraPreset: CameraPreset;
  activeBackend: RenderBackend;
  muted: boolean;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onOpenScorecard: () => void;
  onRestart: () => void;
  onToggle2DMode: () => void;
  onToggleAutoplay: () => void;
  onCycleAutoplaySpeed: () => void;
  onAdjustShotAngle: (delta: number) => void;
  onSetShotAngle: (deg: number) => void;
  onToggleLofted: () => void;
  onSetFootwork: (foot: 'front' | 'back') => void;
  onSelectDeliveryType: (type: DeliveryType) => void;
  onSetBowlingTarget: (x: number, z: number) => void;
  onPrimaryAction: () => void;
  onRequestDrs: () => void;
  onCompleteDrs: () => void;
  onSkipDrsToVerdict: () => void;
  onToggleHighlightPlay?: () => void;
  onSetHighlightSpeed?: (speed: 0.5 | 1) => void;
  onSeekHighlight?: (progress: number) => void;
  onExitHighlightReplay?: () => void;
}

const CAMERA_LABELS: Record<CameraPreset, string> = {
  broadcast: 'Broadcast',
  batter: 'Batter',
  bowler: 'Bowler',
  chase: 'Ball Chase',
  aerial: 'Aerial',
};

const DELIVERY_LIST: DeliveryType[] = [
  'fast',
  'inswing',
  'outswing',
  'offspin',
  'legspin',
  'yorker',
  'bouncer',
];

export const MatchHud: React.FC<MatchHudProps> = ({
  snapshot,
  cameraPreset,
  activeBackend,
  muted,
  onCycleCamera,
  onToggleMute,
  onTogglePause,
  onOpenScorecard,
  onRestart,
  onToggle2DMode,
  onToggleAutoplay,
  onCycleAutoplaySpeed,
  onAdjustShotAngle,
  onSetShotAngle,
  onToggleLofted,
  onSetFootwork,
  onSelectDeliveryType,
  onSetBowlingTarget,
  onPrimaryAction,
  onRequestDrs,
  onCompleteDrs,
  onSkipDrsToVerdict,
  onToggleHighlightPlay,
  onSetHighlightSpeed,
  onSeekHighlight,
  onExitHighlightReplay,
}) => {
  const [controlsCollapsed, setControlsCollapsed] = useState(false);

  const handlePitchPadClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width; // 0..1
    const ny = (e.clientY - rect.top) / rect.height; // 0..1
    const worldX = (nx - 0.5) * 1.6;
    const worldZ = -1.5 + ny * 10.2;
    onSetBowlingTarget(worldX, worldZ);
  };

  const shotLabel =
    snapshot.selectedShotAngleDeg < -65
      ? 'Square Leg / Pull'
      : snapshot.selectedShotAngleDeg < -18
        ? 'Midwicket / On'
        : snapshot.selectedShotAngleDeg <= 18
          ? 'Straight Drive'
          : snapshot.selectedShotAngleDeg <= 65
            ? 'Cover Drive'
            : 'Cut / Point';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
      {/* Top Perimeter Row: Broadcast Scoreboard + Player Profile (Left) + Utility Buttons & Pitch Map (Right) */}
      <div className="flex items-start justify-between gap-2 w-full">
        {/* Top-Left Column: Scoreboard + Expandable Player Profile */}
        <div className="flex flex-col items-start gap-2 min-w-0 shrink">
          {/* Broadcast Score Strip */}
          <div
            className="pointer-events-auto bg-[#0a1912]/90 border border-white/15 rounded-lg px-2.5 sm:px-3.5 py-2 sm:py-2.5 shadow-lg min-w-0 shrink"
            data-testid="scoreboard-hud"
          >
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <span
                className="w-2 sm:w-2.5 h-6 rounded-xs shrink-0"
                style={{ backgroundColor: snapshot.battingTeam.primaryColor }}
              />
              <div>
                <div className="text-[10px] sm:text-[11px] font-semibold text-slate-300 leading-none whitespace-nowrap">
                  {snapshot.mode === 'practice'
                    ? 'NET PRACTICE'
                    : `${snapshot.battingTeam.shortName} vs ${snapshot.bowlingTeam.shortName}`}
                  <span className="text-slate-500 mx-1.5" aria-hidden="true">·</span>
                  <span className="text-amber-300/90" data-testid="hud-stadium-name">
                    {snapshot.stadium.shortName}
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5 sm:gap-2 mt-0.5 whitespace-nowrap">
                  <span
                    className="font-display text-xl sm:text-3xl font-extrabold text-white leading-none tabular-nums"
                    data-testid="score-readout"
                  >
                    {snapshot.innings.runs}/{snapshot.innings.wickets}
                  </span>
                  <span className="font-mono-tabular text-[11px] sm:text-sm font-bold text-amber-400">
                    {snapshot.oversText}
                    {snapshot.mode === 'practice' ? ' ov' : `/${snapshot.innings.oversLimit}`}
                  </span>
                </div>
              </div>
            </div>

            <div className="h-7 w-px bg-white/15 hidden sm:block" />

            {/* Live Match Metadata (Unboxed text with · separators) */}
            <div className="text-[11px] sm:text-xs text-slate-200 font-mono-tabular hidden sm:flex items-center gap-2 flex-wrap">
              {snapshot.mode === 'practice' ? (
                <>
                  <span>Hits {snapshot.practiceHits}</span>
                  <span aria-hidden="true">·</span>
                  <span>Sixes {snapshot.practiceSixes}</span>
                  <span aria-hidden="true">·</span>
                  <span>Streak {snapshot.practiceBestStreak}</span>
                </>
              ) : (
                <>
                  <span>CRR {snapshot.runRateText}</span>
                  {snapshot.targetRuns !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-300 font-bold">
                        Target {snapshot.targetRuns} (Need {Math.max(0, snapshot.targetRuns - snapshot.innings.runs)})
                      </span>
                    </>
                  )}
                  {snapshot.lastBallSpeedKmh > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{snapshot.lastBallSpeedKmh} km/h</span>
                    </>
                  )}
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-sky-300" data-testid="hud-weather-readout">
                {snapshot.weather.condition === 'sunshine' ? (
                  <Sun className="w-3.5 h-3.5 text-amber-300" />
                ) : snapshot.weather.condition === 'clouds' ? (
                  <Cloud className="w-3.5 h-3.5 text-slate-300" />
                ) : snapshot.weather.condition === 'light_rain' ? (
                  <CloudRain className="w-3.5 h-3.5 text-sky-300" />
                ) : (
                  <Umbrella className="w-3.5 h-3.5 text-sky-400" />
                )}
                <span>
                  {snapshot.weather.shortLabel}
                  {snapshot.weather.swingMultiplier > 1.05
                    ? ` (Swing ${snapshot.weather.swingMultiplier.toFixed(2)}x)`
                    : ''}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-300" data-testid="ai-difficulty-readout">
                AI: {snapshot.difficulty.tier}
              </span>
            </div>
          </div>

          {/* Current Over Ball Sequence + Dynamic Pitch Condition */}
          <div className="flex items-center justify-between gap-3 flex-wrap mt-1.5 sm:mt-2 pt-1 sm:pt-1.5 border-t border-white/10 text-[10px] sm:text-[11px] text-slate-300 whitespace-nowrap">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="font-semibold text-slate-400">
                {snapshot.playerRole === 'batting' ? 'Bat' : 'Bowl'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Over:</span>
              <div className="flex items-center gap-1 font-mono-tabular">
                {snapshot.innings.currentOverEvents.length === 0 ? (
                  <span className="text-slate-400 whitespace-nowrap">New Over</span>
                ) : (
                  snapshot.innings.currentOverEvents.map((ev, idx) => (
                    <span
                      key={`${idx}_${ev}`}
                      className={`inline-flex items-center justify-center min-w-[18px] sm:min-w-[20px] h-4 sm:h-5 px-1 rounded text-[10px] sm:text-[11px] font-bold ${
                        ev === 'W'
                          ? 'bg-red-600 text-white'
                          : ev === '6'
                            ? 'bg-amber-500 text-slate-950'
                            : ev === '4'
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-white/10 text-slate-100'
                      }`}
                    >
                      {ev === '0' ? '•' : ev}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div
              className="inline-flex items-center gap-1.5 font-mono-tabular"
              data-testid="hud-pitch-readout"
              title={snapshot.pitchCondition.description}
            >
              <span className="text-slate-400 font-sans font-semibold">Pitch:</span>
              <span
                data-testid="hud-pitch-label"
                className={`font-bold ${
                  snapshot.pitchCondition.condition === 'green_top'
                    ? 'text-emerald-300'
                    : snapshot.pitchCondition.condition === 'flat'
                      ? 'text-sky-200'
                      : snapshot.pitchCondition.condition === 'dusty'
                        ? 'text-amber-300'
                        : 'text-orange-300'
                }`}
              >
                {snapshot.pitchCondition.label}
              </span>
              <span className="hidden md:inline text-slate-400">
                (Bounce {snapshot.pitchCondition.bounceMultiplier.toFixed(2)}x · Spin {snapshot.pitchCondition.spinFrictionMultiplier.toFixed(2)}x)
              </span>
              {snapshot.mode !== 'practice' && (
                <>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span className="text-sky-300 font-bold" data-testid="hud-drs-count">
                    DRS {snapshot.playerRole === 'batting' ? snapshot.drs.battingReviewsRemaining : snapshot.drs.bowlingReviewsRemaining}/2
                  </span>
                </>
              )}
            </div>
          </div>
          </div>

          <PlayerProfilePanel snapshot={snapshot} />
        </div>

        {/* Top-Right Compact Utility Controls + Pitch Map Overlay */}
        <div className="flex flex-col items-end gap-2 shrink-0">
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
            {activeBackend !== 'canvas2d' && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleCamera();
                }}
                aria-label={`Switch camera angle (current: ${CAMERA_LABELS[cameraPreset]})`}
                className="flex items-center justify-center gap-1.5 h-8 w-8 sm:w-auto sm:h-9 sm:px-2.5 rounded-lg bg-[#0a1912]/90 border border-white/15 text-xs font-semibold text-slate-100 hover:border-amber-400 transition-colors cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />
                <span className="hidden md:inline">{CAMERA_LABELS[cameraPreset]}</span>
              </button>
            )}

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggle2DMode();
              }}
              aria-label={activeBackend === 'canvas2d' ? 'Switch to 3D WebGL view' : 'Switch to 2D Canvas view'}
              className="flex items-center justify-center gap-1 h-8 w-8 sm:w-auto sm:h-9 sm:px-2.5 rounded-lg bg-[#0a1912]/90 border border-white/15 text-xs font-semibold text-slate-100 hover:border-amber-400 transition-colors cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400" />
              <span className="hidden sm:inline">{activeBackend === 'canvas2d' ? '2D' : '3D'}</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#0a1912]/90 border border-white/15 text-slate-100 hover:border-amber-400 transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              aria-label="Restart match"
              className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#0a1912]/90 border border-white/15 text-slate-100 hover:border-amber-400 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-autoplay-btn"
              aria-pressed={snapshot.autoplay}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleAutoplay();
              }}
              aria-label={snapshot.autoplay ? 'Disable Autoplay AI (U)' : 'Enable Autoplay AI (U)'}
              className={`flex items-center justify-center gap-1 h-8 px-2 sm:h-9 sm:px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                snapshot.autoplay
                  ? 'bg-emerald-400 text-slate-950 border-emerald-300 font-bold'
                  : 'bg-[#0a1912]/90 border-white/15 text-slate-100 hover:border-amber-400'
              }`}
            >
              <Bot className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${snapshot.autoplay ? 'text-slate-950' : 'text-emerald-400'}`} />
              <span className="hidden sm:inline">{snapshot.autoplay ? 'Autoplay ON' : 'Autoplay'}</span>
            </button>

            {snapshot.autoplay && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-autoplay-speed-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleAutoplaySpeed();
                }}
                aria-label={`Toggle autoplay speed (currently ${snapshot.autoplaySpeed}x)`}
                className="flex items-center justify-center gap-1 h-8 px-2 sm:h-9 sm:px-2.5 rounded-lg bg-[#0a1912]/90 border border-emerald-400/70 text-xs font-mono-tabular font-bold text-emerald-300 hover:border-amber-400 transition-colors cursor-pointer"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>{snapshot.autoplaySpeed}x</span>
              </button>
            )}

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-scorecard-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenScorecard();
              }}
              aria-label="Open match scorecard and analytics"
              className="flex items-center justify-center gap-1.5 h-8 w-8 sm:w-auto sm:h-9 sm:px-2.5 rounded-lg bg-[#0a1912]/90 border border-white/15 text-xs font-semibold text-slate-100 hover:border-amber-400 transition-colors cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />
              <span className="hidden sm:inline">Scorecard</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              aria-label="Pause game"
              className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#0a1912]/90 border border-white/15 text-slate-100 hover:border-amber-400 transition-colors cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>

          <PitchMapOverlay history={snapshot.innings.pitchHistory} />
        </div>
      </div>

      {/* Transient Event, Umpire Appeal & Celebration Callout Banner */}
      {snapshot.phase !== 'drs_review' && (snapshot.activeCelebration || snapshot.lastEventBanner) && (
        <div className="pointer-events-none self-center mt-2 mb-auto flex flex-col items-center gap-2">
          <div
            className={`bg-[#091610]/95 border-2 rounded-xl px-5 py-2.5 shadow-2xl text-center ${
              snapshot.umpire.signal === 'not_out' && !snapshot.activeCelebration
                ? 'border-emerald-400'
                : snapshot.umpire.signal === 'appealing'
                  ? 'border-amber-300'
                  : snapshot.activeCelebration?.type === 'wicket' ||
                      snapshot.activeCelebration?.type === 'hattrick' ||
                      snapshot.activeCelebration?.type === 'five_wickets'
                    ? 'border-red-400'
                    : snapshot.activeCelebration?.type === 'fifty' ||
                        snapshot.activeCelebration?.type === 'century'
                      ? 'border-emerald-400'
                      : 'border-amber-400'
            }`}
            data-testid="event-banner"
          >
            <div
              className={`font-display text-2xl sm:text-4xl font-extrabold tracking-wider uppercase leading-none ${
                snapshot.umpire.signal === 'not_out' && !snapshot.activeCelebration
                  ? 'text-emerald-300'
                  : snapshot.activeCelebration?.type === 'wicket'
                    ? 'text-red-400'
                    : 'text-amber-400'
              }`}
            >
              {snapshot.activeCelebration?.title ?? snapshot.lastEventBanner}
            </div>
            {(snapshot.activeCelebration?.subtitle || snapshot.phase === 'umpire_appeal') && (
              <div
                className="text-xs sm:text-sm font-semibold text-emerald-200 mt-1 tracking-wide"
                data-testid="celebration-subtitle"
              >
                {snapshot.phase === 'umpire_appeal'
                  ? `${formatAppealReasonLabel(snapshot.umpire.appealReason)} · Checking Decision…`
                  : snapshot.activeCelebration?.subtitle}
              </div>
            )}
            {snapshot.umpire.signal === 'not_out' && !snapshot.activeCelebration && (
              <div className="text-xs font-semibold text-slate-300 mt-0.5 tracking-wide">
                Umpire shakes head · Batter survives
              </div>
            )}
            {snapshot.lastTiming && (
              <div className="text-[11px] font-semibold text-slate-300 mt-0.5 uppercase tracking-wider">
                Timing: {snapshot.lastTiming}
              </div>
            )}
          </div>

          {snapshot.phase === 'dead_ball' && snapshot.drs.reviewEligible && (
            <button
              type="button"
              data-testid="drs-review-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onRequestDrs();
              }}
              className="pointer-events-auto px-5 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-display text-lg font-extrabold uppercase tracking-wide shadow-2xl border-2 border-white/80 cursor-pointer animate-pulse"
            >
              Request DRS Review (
              {snapshot.drs.eligibleTeamRole === 'batting'
                ? snapshot.drs.battingReviewsRemaining
                : snapshot.drs.bowlingReviewsRemaining}{' '}
              left) [V]
            </button>
          )}
        </div>
      )}

      {/* Third Umpire Broadcast Review Interface */}
      {snapshot.phase === 'drs_review' && snapshot.drs.active && (
        <DrsReviewPanel
          drs={snapshot.drs}
          onComplete={onCompleteDrs}
          onSkipToVerdict={onSkipDrsToVerdict}
        />
      )}

      {/* Bottom Collapsible Control Dock */}
      {snapshot.phase !== 'drs_review' && (
      <div className="self-center flex flex-col items-center w-full max-w-[760px] pointer-events-none">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            setControlsCollapsed((v) => !v);
          }}
          className="pointer-events-auto flex items-center gap-1 px-3 py-1 mb-1 rounded-t-lg bg-[#0a1912]/90 border border-b-0 border-white/15 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          {controlsCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{controlsCollapsed ? 'Show Controls' : 'Hide Controls'}</span>
        </button>

        {!controlsCollapsed && (
          <div className="pointer-events-auto w-full bg-[#0a1912]/92 border border-white/15 rounded-xl px-3.5 py-3 shadow-2xl">
            {snapshot.autoplay && snapshot.phase !== 'innings_break' && snapshot.phase !== 'highlight_replay' && (
              <div
                className="flex items-center justify-between gap-3 mb-2.5 pb-2 border-b border-emerald-400/25 text-xs"
                data-testid="autoplay-active-strip"
              >
                <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                  <Bot className="w-4 h-4 shrink-0" />
                  <span>
                    Autoplay AI {snapshot.playerRole === 'batting' ? 'Batting' : 'Bowling'} ({snapshot.autoplaySpeed}x) · Press U to take control
                  </span>
                </div>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="hud-take-control-btn"
                  onClick={onToggleAutoplay}
                  className="px-2.5 py-1 rounded bg-white/10 hover:bg-amber-500 hover:text-slate-950 text-slate-100 font-semibold transition-colors cursor-pointer shrink-0"
                >
                  Take Control
                </button>
              </div>
            )}
            {snapshot.phase === 'highlight_replay' && snapshot.highlightReplay.highlight ? (
              <div className="space-y-2" data-testid="highlight-3d-replay-bar">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Film className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 shrink-0">
                      Stadium Replay
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-white truncate">
                      {snapshot.highlightReplay.highlight.title}
                    </span>
                    <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                      Inn {snapshot.highlightReplay.highlight.inningsNumber} · {snapshot.highlightReplay.highlight.overBallText}
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="highlight-exit-3d-btn"
                    onClick={onExitHighlightReplay}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold uppercase tracking-wide whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Back to Highlights
                  </button>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="highlight-3d-play-btn"
                    onClick={onToggleHighlightPlay}
                    className="flex items-center gap-1 px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {snapshot.highlightReplay.playing ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {snapshot.highlightReplay.playing
                        ? 'Pause'
                        : snapshot.highlightReplay.progress >= 1
                          ? 'Replay'
                          : 'Play'}
                    </span>
                  </button>

                  <div className="flex items-center gap-1 bg-black/45 p-0.5 rounded border border-white/10 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSetHighlightSpeed?.(0.5)}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono-tabular font-bold cursor-pointer ${
                        snapshot.highlightReplay.speed === 0.5
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      0.5x
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetHighlightSpeed?.(1)}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono-tabular font-bold cursor-pointer ${
                        snapshot.highlightReplay.speed === 1
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      1x
                    </button>
                  </div>

                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(snapshot.highlightReplay.progress * 100)}
                    onChange={(e) => onSeekHighlight?.(Number(e.target.value) / 100)}
                    aria-label="3D highlight replay timeline"
                    className="flex-1 min-w-[100px] accent-amber-500 cursor-pointer"
                  />
                  <span className="text-[11px] font-mono-tabular text-slate-400 w-9 text-right shrink-0">
                    {Math.round(snapshot.highlightReplay.progress * 100)}%
                  </span>
                </div>
              </div>
            ) : snapshot.phase === 'umpire_appeal' ? (
              <div className="flex items-center justify-between gap-4" data-testid="umpire-appeal-panel">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <Hand className="w-6 h-6 text-amber-400 shrink-0 animate-pulse" />
                  <div className="flex-1 min-w-0">
                    <div className="font-display text-lg font-bold text-amber-300 uppercase">
                      Howzat?! · {formatAppealReasonLabel(snapshot.umpire.appealReason)}
                    </div>
                    <div className="mt-1 h-1.5 w-full max-w-[260px] rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all duration-75"
                        style={{
                          width: `${Math.round(
                            (1 - snapshot.umpire.stageTimer / Math.max(0.1, snapshot.umpire.stageDuration)) * 100,
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="umpire-decision-skip-btn"
                  onClick={onPrimaryAction}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-base font-extrabold uppercase cursor-pointer shrink-0"
                >
                  Decision [Space]
                </button>
              </div>
            ) : snapshot.phase === 'rain_delay' ? (
              <div className="flex items-center justify-between gap-4" data-testid="rain-delay-panel">
                <div className="flex items-center gap-3">
                  <Umbrella className="w-6 h-6 text-sky-400 shrink-0" />
                  <div>
                    <div className="font-display text-lg font-bold text-sky-300 uppercase">
                      Rain Delay · Pitch Covers On
                    </div>
                    <div className="text-xs text-slate-300">
                      Visibility {Math.round(snapshot.weather.visibilityFactor * 100)}% · Boosted swing &amp; lower bounce when play resumes in {Math.max(1, Math.ceil(snapshot.weather.rainDelayRemainingSec))}s
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="skip-rain-delay-btn"
                  onClick={onPrimaryAction}
                  className="px-5 py-2.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 font-display text-lg font-extrabold uppercase cursor-pointer shrink-0"
                >
                  Covers Off
                </button>
              </div>
            ) : snapshot.phase === 'innings_break' ? (
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-display text-lg font-bold text-amber-400 uppercase">
                    Innings Complete
                  </div>
                  <div className="text-xs text-slate-300">
                    Target set: {snapshot.targetRuns} runs
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onPrimaryAction}
                  className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-lg font-extrabold uppercase cursor-pointer"
                >
                  Start 2nd Innings
                </button>
              </div>
            ) : snapshot.playerRole === 'batting' ? (
              <div className="space-y-2.5">
                {/* Live Timing Meter Bar */}
                {(() => {
                  const inSweetSpot =
                    snapshot.swingWindowOpen &&
                    snapshot.swingMeterProgress >= 0.368 &&
                    snapshot.swingMeterProgress <= 0.632;
                  const showParkedNeedle =
                    !snapshot.swingWindowOpen &&
                    snapshot.lastSwingMeterPos === null &&
                    (snapshot.phase === 'pre_delivery' || snapshot.phase === 'run_up' || snapshot.phase === 'ball_in_flight');

                  return (
                    <div className="space-y-1">
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1.5 w-28 shrink-0">
                          <span className="text-[11px] font-semibold text-slate-300">Timing</span>
                          {snapshot.lastTiming ? (
                            <span
                              data-testid="timing-quality-badge"
                              className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded leading-none ${
                                snapshot.lastTiming === 'perfect'
                                  ? 'bg-emerald-400 text-slate-950'
                                  : snapshot.lastTiming === 'good'
                                    ? 'bg-sky-400 text-slate-950'
                                    : snapshot.lastTiming === 'early' || snapshot.lastTiming === 'late'
                                      ? 'bg-amber-400 text-slate-950'
                                      : 'bg-red-500 text-white'
                              }`}
                            >
                              {snapshot.lastTiming}
                            </span>
                          ) : inSweetSpot ? (
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded leading-none bg-emerald-400 text-slate-950">
                              Swing!
                            </span>
                          ) : snapshot.phase === 'run_up' || snapshot.phase === 'pre_delivery' ? (
                            <span className="text-[10px] font-medium text-slate-400 leading-none">
                              Ready…
                            </span>
                          ) : null}
                        </div>

                        <div
                          className="relative flex-1 h-4 rounded-full bg-black/65 border border-white/15 overflow-hidden"
                          aria-label="Shot timing meter: press swing when the moving bar reaches the green center"
                        >
                          {/* Good timing outer zone (~37% to 63%) */}
                          <div
                            className={`absolute inset-y-0 transition-colors ${
                              inSweetSpot ? 'bg-emerald-400/35' : 'bg-emerald-500/20'
                            }`}
                            style={{ left: '36.8%', width: '26.4%' }}
                          />
                          {/* Perfect sweet spot center zone (~43% to 57%) */}
                          <div
                            className={`absolute inset-y-0 border-x transition-colors ${
                              inSweetSpot
                                ? 'bg-emerald-400/75 border-emerald-200'
                                : 'bg-emerald-500/45 border-emerald-400/80'
                            }`}
                            style={{ left: '43.2%', width: '13.6%' }}
                          />
                          {/* Exact ideal contact center tick */}
                          <div className="absolute inset-y-0 left-1/2 -translate-x-px w-0.5 bg-white/55" />

                          {/* Subtle track guide labels */}
                          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[9px] font-bold tracking-wider uppercase text-slate-400/85">
                            Early
                          </span>
                          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-bold tracking-wider uppercase text-slate-400/85">
                            Late
                          </span>

                          {/* Parked waiting needle during run-up / before delivery enters window */}
                          {showParkedNeedle && (
                            <div
                              data-testid="timing-ready-needle"
                              className="absolute inset-y-0 w-2 -ml-1 bg-amber-400/65 border border-amber-200/70 rounded-full"
                              style={{ left: '2%' }}
                            />
                          )}

                          {/* Pinned marker showing where the player's last swing landed */}
                          {snapshot.lastSwingMeterPos !== null && (
                            <div
                              data-testid="timing-last-marker"
                              className={`absolute inset-y-0 w-2 -ml-1 rounded-full border border-white shadow ${
                                snapshot.lastTiming === 'perfect' || snapshot.lastTiming === 'good'
                                  ? 'bg-emerald-400'
                                  : snapshot.lastTiming === 'early' || snapshot.lastTiming === 'late'
                                    ? 'bg-amber-400'
                                    : 'bg-red-500'
                              }`}
                              style={{ left: `${(snapshot.lastSwingMeterPos * 100).toFixed(1)}%` }}
                            />
                          )}

                          {/* Live moving timing needle while ball is in flight */}
                          {snapshot.swingWindowOpen && (
                            <div
                              data-testid="timing-live-needle"
                              className="absolute inset-y-0 w-2.5 -ml-1.25 bg-amber-400 border border-white rounded-full shadow"
                              style={{ left: `${(snapshot.swingMeterProgress * 100).toFixed(1)}%` }}
                            />
                          )}
                        </div>

                        <span className="text-[11px] font-mono-tabular text-amber-300 w-28 text-right truncate">
                          {shotLabel}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* Interactive Batting Action Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* Shot Direction Controls */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => onAdjustShotAngle(-24)}
                      className="h-10 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
                      aria-label="Aim shot left toward leg side"
                    >
                      Leg [A]
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => onSetShotAngle(0)}
                      className="h-10 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
                      aria-label="Aim straight drive"
                    >
                      Straight
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => onAdjustShotAngle(24)}
                      className="h-10 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
                      aria-label="Aim shot right toward off side"
                    >
                      Off [D]
                    </button>
                  </div>

                  {/* Shot Modifiers */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={onToggleLofted}
                      className={`h-10 px-3 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        snapshot.loftedShot
                          ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                          : 'bg-white/5 border-white/15 text-slate-300 hover:text-white'
                      }`}
                    >
                      {snapshot.loftedShot ? 'Lofted [Shift]' : 'Ground [Shift]'}
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => onSetFootwork(snapshot.footwork === 'front' ? 'back' : 'front')}
                      className="h-10 px-2.5 rounded-lg bg-white/5 border border-white/15 text-xs font-semibold text-slate-200 hover:border-white/30 cursor-pointer"
                    >
                      {snapshot.footwork === 'front' ? 'Front Foot' : 'Back Foot'}
                    </button>
                  </div>

                  {/* Primary Swing CTA */}
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={onPrimaryAction}
                    className="h-10 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-display text-lg font-extrabold tracking-wide uppercase cursor-pointer"
                  >
                    Hit Shot [Space]
                  </button>
                </div>
              </div>
            ) : (
              /* Bowling Controls */
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                  {/* Interactive Pitch Target Pad with zone lines & stumps */}
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={handlePitchPadClick}
                    aria-label="Select bowling pitch target spot"
                    className="relative w-20 h-24 rounded bg-[#c4a97d] border border-white/30 shrink-0 cursor-crosshair overflow-hidden"
                  >
                    <span className="pointer-events-none absolute top-0.5 left-1 text-[7px] font-bold text-slate-900/60">
                      LEG
                    </span>
                    <span className="pointer-events-none absolute top-0.5 right-1 text-[7px] font-bold text-slate-900/60">
                      OFF
                    </span>
                    <div className="pointer-events-none absolute inset-x-0 top-[32%] border-t border-dashed border-slate-900/25" />
                    <div className="pointer-events-none absolute inset-x-0 top-[68%] border-t border-dashed border-slate-900/25" />
                    <div className="pointer-events-none absolute inset-x-0 bottom-2.5 h-px bg-white/85" />
                    <div className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 flex gap-0.5">
                      <span className="w-1 h-1 rounded-full bg-amber-100 border border-amber-900/70" />
                      <span className="w-1 h-1 rounded-full bg-amber-100 border border-amber-900/70" />
                      <span className="w-1 h-1 rounded-full bg-amber-100 border border-amber-900/70" />
                    </div>
                    <div
                      className="absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full bg-red-600 border border-white shadow"
                      style={{
                        left: `${((snapshot.aimTargetX + 0.8) / 1.6) * 100}%`,
                        top: `${((snapshot.aimTargetZ + 1.5) / 10.2) * 100}%`,
                      }}
                    />
                  </button>

                  <div className="flex flex-wrap gap-1">
                    {DELIVERY_LIST.map((dType) => (
                      <button
                        key={dType}
                        type="button"
                        tabIndex={-1}
                        onClick={() => onSelectDeliveryType(dType)}
                        className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                          snapshot.selectedDeliveryType === dType
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-white/10 text-slate-200 hover:bg-white/15'
                        }`}
                      >
                        {DELIVERY_PRESETS[dType].label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onPrimaryAction}
                  disabled={snapshot.phase !== 'pre_delivery'}
                  className="h-11 px-6 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-display text-xl font-extrabold tracking-wide uppercase cursor-pointer"
                >
                  Bowl [Space]
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
};
