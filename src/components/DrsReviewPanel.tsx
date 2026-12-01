import React from 'react';
import { Activity, CheckCircle2, Play, ShieldAlert, Target, Tv, XCircle } from 'lucide-react';
import { PITCH_CONSTANTS } from '../game/physics';
import { formatAppealReasonLabel } from '../game/umpire';
import type { DrsReviewState, DrsStage } from '../game/types';

interface DrsReviewPanelProps {
  drs: DrsReviewState;
  onComplete: () => void;
  onSkipToVerdict: () => void;
}

const STAGES: Array<{ id: DrsStage; label: string }> = [
  { id: 'replay', label: 'Slow-Mo' },
  { id: 'ball_tracking', label: 'Hawkeye' },
  { id: 'ultra_edge', label: 'UltraEdge' },
  { id: 'verdict', label: 'Decision' },
];

function formatZoneLabel(zone: string): string {
  switch (zone) {
    case 'outside_leg':
      return 'Outside Leg';
    case 'outside_off':
      return 'Outside Off';
    case 'too_high':
      return 'Too High';
    case 'in_line':
      return 'In Line';
    case 'hitting':
      return 'Hitting';
    case 'umpires_call':
      return "Umpire's Call";
    case 'missing':
      return 'Missing';
    default:
      return zone;
  }
}

export const DrsReviewPanel: React.FC<DrsReviewPanelProps> = ({
  drs,
  onComplete,
  onSkipToVerdict,
}) => {
  if (!drs.active) return null;

  const hk = drs.hawkeye;
  const ue = drs.ultraEdge;
  const stageIdx = STAGES.findIndex((s) => s.id === drs.stage);
  const showHawkeyeData = drs.replayProgress >= 0.32 && hk !== null;
  const showUltraEdgeData = drs.replayProgress >= 0.56 && ue !== null;
  const showVerdict = drs.stage === 'verdict';

  // Map 3D stump-end coordinates (x in -0.55..0.55, y in 0..1.18) into SVG 220x148 viewBox
  const svgW = 220;
  const svgH = 148;
  const groundY = 132;
  const toSvgX = (wx: number) => Math.max(8, Math.min(svgW - 8, svgW * 0.5 + wx * 165));
  const toSvgY = (wy: number) => groundY - Math.max(0, Math.min(1.16, wy)) * 100;

  const stumpHalfPx = PITCH_CONSTANTS.stumpHalfSpan * 165;
  const stumpHeightPx = PITCH_CONSTANTS.stumpHeight * 100;

  // Build projected Hawkeye path points from pitch bounce -> impact -> projected stumps
  const actualTail = hk
    ? [hk.pitchPoint, hk.impactPoint]
    : drs.replayFrames.filter((f) => f.pos.z >= 2.0).map((f) => f.pos);
  const actualPathPoints = actualTail
    .map((p) => `${toSvgX(p.x).toFixed(1)},${toSvgY(p.y).toFixed(1)}`)
    .join(' ');
  const projectedPathPoints = hk
    ? hk.projectedFrames
        .map((p) => `${toSvgX(p.x).toFixed(1)},${toSvgY(p.y).toFixed(1)}`)
        .join(' ')
    : '';

  const reviewStatusLabel =
    drs.reviewStatus === 'successful'
      ? 'Successful · Review Retained'
      : drs.reviewStatus === 'umpires_call'
        ? "Umpire's Call · Review Retained"
        : 'Unsuccessful · Review Lost';

  return (
    <div
      className="fixed inset-x-0 bottom-3 sm:bottom-5 z-30 pointer-events-none flex justify-center px-3 sm:px-5"
      data-testid="drs-review-panel"
      role="region"
      aria-label="Third Umpire DRS Review"
    >
      <div className="pointer-events-auto w-full max-w-[920px] bg-[#08130e]/95 border border-sky-400/40 rounded-xl shadow-2xl overflow-hidden">
        {/* Top Broadcast Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#0c1e16] border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Tv className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="font-display text-lg font-extrabold tracking-wide text-white uppercase">
              Third Umpire Review
            </span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
              {formatAppealReasonLabel(drs.appealReason)}
            </span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="text-xs font-mono-tabular text-sky-300">
              0.25x Slow-Mo
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono-tabular">
            <span className="text-slate-300">
              Original:{' '}
              <strong className={drs.originalDecision === 'out' ? 'text-red-400' : 'text-emerald-300'}>
                {drs.originalDecision === 'out' ? 'OUT' : 'NOT OUT'}
              </strong>
            </span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="text-slate-300" data-testid="drs-reviews-remaining">
              Reviews Left: Bat {drs.battingReviewsRemaining} · Bowl {drs.bowlingReviewsRemaining}
            </span>
          </div>
        </div>

        {/* Stage Progress Stepper + Slow-Mo Replay Bar */}
        <div className="px-4 py-2 bg-black/35 border-b border-white/10 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <Play className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-75"
                style={{ width: `${Math.round(drs.replayProgress * 100)}%` }}
              />
            </div>
            <span className="text-[11px] font-mono-tabular text-slate-300 w-9 text-right">
              {Math.round(drs.replayProgress * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-2 text-[11px] font-semibold">
            {STAGES.map((st, idx) => {
              const active = st.id === drs.stage;
              const done = idx < stageIdx;
              return (
                <React.Fragment key={st.id}>
                  <span
                    className={
                      active
                        ? 'text-amber-300 font-bold'
                        : done
                          ? 'text-emerald-300'
                          : 'text-slate-500'
                    }
                  >
                    {st.label}
                  </span>
                  {idx < STAGES.length - 1 && (
                    <span className="text-slate-600" aria-hidden="true">/</span>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Main Twin Telemetry Monitors: Hawkeye Ball Tracking + UltraEdge Snickometer */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5">
          {/* Left Monitor: Hawkeye Ball Tracking */}
          <div className="bg-black/45 border border-white/10 rounded-lg p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-300">
                <Target className="w-3.5 h-3.5" />
                <span>Hawkeye Ball Tracking</span>
              </div>
              {showHawkeyeData && hk && (
                <span
                  data-testid="drs-hawkeye-wicket-verdict"
                  className={`text-[11px] font-mono-tabular font-bold uppercase ${
                    drs.appealReason !== 'lbw'
                      ? 'text-slate-400'
                      : hk.wicketVerdict === 'hitting'
                        ? 'text-red-400'
                        : hk.wicketVerdict === 'umpires_call'
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                  }`}
                >
                  {drs.appealReason === 'lbw'
                    ? `Wickets: ${formatZoneLabel(hk.wicketVerdict)}`
                    : 'Delivery Line Track'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {/* Stump-End Physics Projection Diagram */}
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-[185px] h-[124px] shrink-0 rounded bg-[#07110d] border border-white/10"
                aria-label="Hawkeye ball trajectory and stumps projection"
              >
                {/* Stump corridor shading */}
                <rect
                  x={svgW * 0.5 - stumpHalfPx}
                  y={groundY - stumpHeightPx}
                  width={stumpHalfPx * 2}
                  height={stumpHeightPx}
                  fill="rgba(56, 189, 248, 0.08)"
                  stroke="rgba(56, 189, 248, 0.25)"
                  strokeDasharray="3 3"
                />
                {/* Ground line */}
                <line x1={12} y1={groundY} x2={svgW - 12} y2={groundY} stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
                {/* 3 Stumps */}
                {[-PITCH_CONSTANTS.stumpHalfSpan, 0, PITCH_CONSTANTS.stumpHalfSpan].map((sx, idx) => (
                  <line
                    key={idx}
                    x1={toSvgX(sx)}
                    y1={groundY}
                    x2={toSvgX(sx)}
                    y2={groundY - stumpHeightPx}
                    stroke="#fef3c7"
                    strokeWidth="3"
                  />
                ))}
                {/* Bails */}
                <line
                  x1={svgW * 0.5 - stumpHalfPx}
                  y1={groundY - stumpHeightPx}
                  x2={svgW * 0.5 + stumpHalfPx}
                  y2={groundY - stumpHeightPx}
                  stroke="#fbbf24"
                  strokeWidth="2.5"
                />

                {/* Actual path tail */}
                {actualPathPoints && (
                  <polyline
                    points={actualPathPoints}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                )}

                {/* Projected physics path */}
                {showHawkeyeData && hk && projectedPathPoints && (
                  <polyline
                    points={projectedPathPoints}
                    fill="none"
                    stroke={
                      hk.wicketVerdict === 'hitting'
                        ? '#ef4444'
                        : hk.wicketVerdict === 'umpires_call'
                          ? '#f59e0b'
                          : '#10b981'
                    }
                    strokeWidth="2.5"
                    strokeDasharray="4 3"
                    strokeLinecap="round"
                  />
                )}

                {/* Pitching, Impact & Projected Stump Dots */}
                {hk && (
                  <>
                    <circle
                      cx={toSvgX(hk.pitchPoint.x)}
                      cy={toSvgY(hk.pitchPoint.y)}
                      r="4"
                      fill="#38bdf8"
                      stroke="#fff"
                      strokeWidth="1"
                    />
                    <circle
                      cx={toSvgX(hk.impactPoint.x)}
                      cy={toSvgY(hk.impactPoint.y)}
                      r="4.5"
                      fill="#fbbf24"
                      stroke="#fff"
                      strokeWidth="1"
                    />
                  </>
                )}
                {showHawkeyeData && hk && (
                  <circle
                    cx={toSvgX(hk.stumpProjectedPoint.x)}
                    cy={toSvgY(hk.stumpProjectedPoint.y)}
                    r="5.5"
                    fill={
                      hk.wicketVerdict === 'hitting'
                        ? '#ef4444'
                        : hk.wicketVerdict === 'umpires_call'
                          ? '#f59e0b'
                          : '#10b981'
                    }
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                )}
              </svg>

              {/* Tracking Zone Readouts */}
              <div className="flex-1 space-y-1.5 text-xs font-mono-tabular">
                <div className="flex items-center justify-between border-b border-white/10 pb-1">
                  <span className="text-slate-400">Pitching</span>
                  <span
                    data-testid="drs-pitching-zone"
                    className={`font-bold ${
                      !hk
                        ? 'text-slate-500'
                        : hk.pitchingZone === 'outside_leg'
                          ? 'text-emerald-300'
                          : 'text-sky-300'
                    }`}
                  >
                    {hk ? formatZoneLabel(hk.pitchingZone) : 'Tracking…'}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-white/10 pb-1">
                  <span className="text-slate-400">Impact</span>
                  <span
                    data-testid="drs-impact-zone"
                    className={`font-bold ${
                      !showHawkeyeData || !hk
                        ? 'text-slate-500'
                        : hk.impactZone === 'in_line'
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                    }`}
                  >
                    {showHawkeyeData && hk ? formatZoneLabel(hk.impactZone) : 'Evaluating…'}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-white/10 pb-1">
                  <span className="text-slate-400">Wickets</span>
                  <span
                    className={`font-bold ${
                      !showHawkeyeData || !hk
                        ? 'text-slate-500'
                        : hk.wicketVerdict === 'hitting'
                          ? 'text-red-400'
                          : hk.wicketVerdict === 'umpires_call'
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                    }`}
                  >
                    {showHawkeyeData && hk ? formatZoneLabel(hk.wicketVerdict) : 'Simulating…'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 font-sans pt-0.5">
                  {hk ? (hk.shotOffered ? 'Shot offered · Real physics projection' : 'No shot offered · Real physics projection') : 'Computing trajectory…'}
                </div>
              </div>
            </div>
          </div>

          {/* Right Monitor: UltraEdge / Snickometer Audio Waveform */}
          <div className="bg-black/45 border border-white/10 rounded-lg p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                <Activity className="w-3.5 h-3.5" />
                <span>UltraEdge · Audio Snickometer</span>
              </div>
              {showUltraEdgeData && ue && (
                <span
                  data-testid="drs-ultraedge-verdict"
                  className={`text-[11px] font-mono-tabular font-bold uppercase ${
                    ue.edgeDetected ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {ue.edgeDetected ? 'EDGE DETECTED' : 'NO BAT INVOLVED'}
                </span>
              )}
            </div>

            {/* Synchronized Waveform Trace */}
            <div className="relative h-[88px] rounded bg-[#07110d] border border-white/10 px-2 py-2 flex items-center gap-[2px] overflow-hidden">
              {/* Center horizontal axis */}
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/15" />

              {ue &&
                ue.samples.map((bin, idx) => {
                  const revealed = bin.binIndex / Math.max(1, ue.samples.length - 1) <= Math.min(1, drs.replayProgress * 1.15);
                  const hPct = revealed ? Math.max(4, Math.round(bin.amplitude * 92)) : 4;
                  const barColor = !revealed
                    ? 'bg-slate-700/40'
                    : bin.isSpike
                      ? 'bg-amber-400'
                      : bin.inBatWindow
                        ? 'bg-sky-400'
                        : 'bg-emerald-400/75';
                  return (
                    <div
                      key={idx}
                      className={`relative flex-1 flex items-center justify-center h-full ${
                        bin.inBatWindow ? 'bg-amber-400/10' : ''
                      }`}
                    >
                      <div
                        className={`w-full rounded-xs transition-all duration-75 ${barColor}`}
                        style={{ height: `${hPct}%` }}
                      />
                    </div>
                  );
                })}

              {/* Moving slow-motion replay cursor */}
              <div
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/80"
                style={{ left: `${Math.min(99, Math.round(drs.replayProgress * 100))}%` }}
              />
            </div>

            {/* Audio Diagnostic Metrics */}
            <div className="mt-2 flex items-center justify-between text-[11px] font-mono-tabular text-slate-300">
              <span>
                {showUltraEdgeData && ue
                  ? ue.verdictLabel
                  : 'Scanning bat-pass audio waveform…'}
              </span>
              {ue && (
                <span className="text-slate-400">
                  Gap {ue.minBatDistanceM.toFixed(2)}m · Peak {(ue.peakAmplitude * 100).toFixed(0)}%
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Verdict Banner & Resume Controls */}
        <div className="px-4 py-2.5 bg-[#0c1e16] border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          {showVerdict ? (
            <div className="flex items-center gap-3 flex-wrap" data-testid="drs-verdict-banner">
              {drs.finalDecision === 'out' ? (
                <XCircle className="w-6 h-6 text-red-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
              )}
              <div>
                <div
                  data-testid="drs-final-decision"
                  className={`font-display text-xl font-extrabold uppercase leading-none ${
                    drs.finalDecision === 'out' ? 'text-red-400' : 'text-emerald-300'
                  }`}
                >
                  {drs.verdictHeadline}
                </div>
                <div className="text-xs text-slate-300 mt-0.5 flex items-center gap-2 flex-wrap">
                  <span data-testid="drs-review-status" className="font-semibold text-amber-300">
                    {reviewStatusLabel}
                  </span>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span>{drs.verdictDetail}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <ShieldAlert className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Third Umpire analyzing ball tracking and UltraEdge telemetry…</span>
            </div>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {!showVerdict ? (
              <button
                type="button"
                data-testid="drs-skip-to-verdict-btn"
                onClick={onSkipToVerdict}
                className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-white uppercase cursor-pointer"
              >
                Show Decision [Space]
              </button>
            ) : (
              <button
                type="button"
                data-testid="drs-resume-btn"
                onClick={onComplete}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-base font-extrabold uppercase cursor-pointer"
              >
                Resume Match ({Math.max(1, Math.ceil(drs.autoResumeSec))}s)
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
