import { PITCH_CONSTANTS, stepBallPhysics } from './physics';
import type {
  BallPhysicsState,
  BallTelemetryFrame,
  DrsImpactZone,
  DrsPitchingZone,
  DrsReviewState,
  DrsReviewStatus,
  DrsWicketVerdict,
  HawkeyeAnalysis,
  PlayerRole,
  UmpireAppealReason,
  UltraEdgeAnalysis,
  UltraEdgeSample,
  Vec3,
} from './types';

export const DRS_INITIAL_REVIEWS = 2;
export const DRS_REPLAY_DURATION_SEC = 3.4;
export const DRS_AUTO_RESUME_SEC = 2.6;

export function createInitialDrsState(
  battingReviews = DRS_INITIAL_REVIEWS,
  bowlingReviews = DRS_INITIAL_REVIEWS,
): DrsReviewState {
  return {
    active: false,
    stage: 'replay',
    replayProgress: 0,
    autoResumeSec: DRS_AUTO_RESUME_SEC,
    battingReviewsRemaining: battingReviews,
    bowlingReviewsRemaining: bowlingReviews,
    reviewEligible: false,
    eligibleTeamRole: null,
    originalDecision: null,
    appealReason: null,
    hawkeye: null,
    ultraEdge: null,
    replayFrames: [],
    finalDecision: null,
    reviewStatus: 'pending',
    verdictHeadline: null,
    verdictDetail: null,
  };
}

export interface HawkeyeInput {
  pitchPoint: Vec3;
  impactState: BallPhysicsState;
  shotOffered: boolean;
  pitchWear: number;
  pitchBounceScale: number;
  spinFrictionScale: number;
}

/**
 * Pure physics-driven Hawkeye LBW ball-tracking simulation.
 * Forward-integrates the actual recorded BallPhysicsState at impact toward the
 * batting stumps using stepBallPhysics() — never generates random trajectories.
 */
export function analyzeHawkeyeTrajectory(input: HawkeyeInput): HawkeyeAnalysis {
  const { pitchPoint, impactState, shotOffered } = input;
  const impactPoint: Vec3 = { ...impactState.pos };

  const stumpHalfSpan = PITCH_CONSTANTS.stumpHalfSpan; // 0.1143m
  const outerStumpHalf = stumpHalfSpan + PITCH_CONSTANTS.stumpRadius; // ~0.1333m
  const ballRadius = PITCH_CONSTANTS.ballRadius; // 0.036m
  const coreMargin = outerStumpHalf;
  const umpiresCallOuterMargin = outerStumpHalf + ballRadius * 0.85; // edge of ball grazing stump
  const stumpHeight = PITCH_CONSTANTS.stumpHeight; // 0.711m
  const umpiresCallHeight = stumpHeight + ballRadius * 0.7;

  // 1. Pitching check (right-handed batter: -X leg side, +X off side)
  let pitchingZone: DrsPitchingZone = 'in_line';
  if (pitchPoint.x < -(outerStumpHalf + ballRadius * 0.45)) {
    pitchingZone = 'outside_leg';
  } else if (pitchPoint.x > outerStumpHalf + ballRadius * 0.45) {
    pitchingZone = 'outside_off';
  }

  // 2. Impact check at batter/pad line
  let impactZone: DrsImpactZone = 'in_line';
  let marginalImpact = false;
  if (impactPoint.y > umpiresCallHeight + 0.08) {
    impactZone = 'too_high';
  } else if (impactPoint.x < -(outerStumpHalf + ballRadius * 0.45)) {
    impactZone = 'outside_leg';
  } else if (impactPoint.x > outerStumpHalf + ballRadius * 0.45) {
    impactZone = 'outside_off';
  } else if (Math.abs(impactPoint.x) > outerStumpHalf && Math.abs(impactPoint.x) <= outerStumpHalf + ballRadius * 0.45) {
    impactZone = 'in_line';
    marginalImpact = true;
  }

  // 3. Forward simulate real ball physics from impact state past the batting stumps
  const sim: BallPhysicsState = {
    ...impactState,
    pos: { ...impactState.pos },
    vel: { ...impactState.vel },
    spin: { ...impactState.spin },
    active: true,
    hitByBat: false, // simulate uninterrupted trajectory toward stumps
    hitStumps: true, // suppress post-stump deflection during mathematical projection
    trail: [],
  };

  const projectedFrames: Vec3[] = [{ ...sim.pos }];
  let stumpProjectedPoint: Vec3 | null = null;
  let prevPos = { ...sim.pos };

  for (let i = 0; i < 160; i++) {
    prevPos = { ...sim.pos };
    stepBallPhysics(
      sim,
      0.005,
      input.pitchWear,
      input.pitchBounceScale,
      input.spinFrictionScale,
    );

    // Prevent checkSegmentStumpsCollision bounce deflection from altering clean projection coordinates
    if (stumpProjectedPoint === null && sim.pos.z >= PITCH_CONSTANTS.batterStumpsZ) {
      const dz = sim.pos.z - prevPos.z;
      const frac = Math.abs(dz) > 1e-6 ? Math.max(0, Math.min(1, (PITCH_CONSTANTS.batterStumpsZ - prevPos.z) / dz)) : 0.5;
      stumpProjectedPoint = {
        x: prevPos.x + (sim.pos.x - prevPos.x) * frac,
        y: prevPos.y + (sim.pos.y - prevPos.y) * frac,
        z: PITCH_CONSTANTS.batterStumpsZ,
      };
      projectedFrames.push({ ...stumpProjectedPoint });
      if (sim.pos.z >= PITCH_CONSTANTS.batterStumpsZ + 0.5) break;
    } else {
      projectedFrames.push({ ...sim.pos });
      if (sim.pos.z >= PITCH_CONSTANTS.batterStumpsZ + 0.5 || !sim.active) break;
    }
  }

  if (!stumpProjectedPoint) {
    stumpProjectedPoint = {
      x: sim.pos.x,
      y: Math.max(ballRadius, sim.pos.y),
      z: PITCH_CONSTANTS.batterStumpsZ,
    };
  }

  // 4. Stump interception classification
  const absStumpX = Math.abs(stumpProjectedPoint.x);
  const stumpY = stumpProjectedPoint.y;

  let wicketVerdict: DrsWicketVerdict = 'missing';
  if (absStumpX <= coreMargin && stumpY >= 0 && stumpY <= stumpHeight) {
    wicketVerdict = 'hitting';
  } else if (absStumpX <= umpiresCallOuterMargin && stumpY >= 0 && stumpY <= umpiresCallHeight) {
    wicketVerdict = 'umpires_call';
  } else {
    wicketVerdict = 'missing';
  }

  // 5. Apply Laws of Cricket LBW rules
  // - Pitching outside leg -> NOT OUT
  // - Impact outside leg -> NOT OUT
  // - Impact outside off when a shot is offered -> NOT OUT
  // - Impact too high -> NOT OUT
  // - Missing stumps -> NOT OUT
  // - Umpire's Call on wickets (or marginal impact with hitting) -> Umpire's Call
  const pitchingValid = pitchingZone !== 'outside_leg';
  const impactValid =
    impactZone === 'in_line' || (impactZone === 'outside_off' && !shotOffered);

  let lbwOut = false;
  let isUmpiresCall = false;

  if (pitchingValid && impactValid && impactZone !== 'too_high') {
    if (wicketVerdict === 'hitting' && !marginalImpact) {
      lbwOut = true;
    } else if (wicketVerdict === 'umpires_call' || (wicketVerdict === 'hitting' && marginalImpact)) {
      isUmpiresCall = true;
    }
  }

  const pitchLabel =
    pitchingZone === 'outside_leg'
      ? 'Outside Leg'
      : pitchingZone === 'outside_off'
        ? 'Outside Off'
        : 'In Line';
  const impactLabel =
    impactZone === 'outside_leg'
      ? 'Outside Leg'
      : impactZone === 'outside_off'
        ? 'Outside Off'
        : impactZone === 'too_high'
          ? 'Too High'
          : 'In Line';
  const wicketLabel =
    wicketVerdict === 'hitting'
      ? 'Hitting'
      : wicketVerdict === 'umpires_call'
        ? "Umpire's Call"
        : 'Missing';

  const summary = `Pitching ${pitchLabel} · Impact ${impactLabel} · Wickets ${wicketLabel}`;

  return {
    pitchPoint,
    impactPoint,
    stumpProjectedPoint,
    pitchingZone,
    impactZone,
    wicketVerdict,
    shotOffered,
    lbwOut,
    isUmpiresCall,
    projectedFrames,
    summary,
  };
}

export interface UltraEdgeInput {
  samples: Float32Array;
  sampleRate: number;
  batPassTimeSec: number;
  minBatDistanceM: number;
  padImpactTimeSec?: number | null;
  binCount?: number;
}

/**
 * Analyzes real audio PCM waveform samples around bat-pass timing to detect
 * high-energy sharp acoustic edge spikes vs background noise or pad thumps.
 */
export function analyzeUltraEdgeAudio(input: UltraEdgeInput): UltraEdgeAnalysis {
  const { samples, sampleRate, batPassTimeSec, minBatDistanceM } = input;
  const durationSec = Math.max(0.05, samples.length / Math.max(1, sampleRate));
  const binCount = Math.max(24, Math.min(72, input.binCount ?? 48));
  const samplesPerBin = Math.max(1, Math.floor(samples.length / binCount));

  const outBins: UltraEdgeSample[] = [];
  let globalPeak = 0;
  let globalPeakTimeSec = batPassTimeSec;
  let windowPeak = 0;
  let windowPeakTimeSec = batPassTimeSec;
  let baselineSum = 0;
  let baselineCount = 0;

  for (let b = 0; b < binCount; b++) {
    const start = b * samplesPerBin;
    const end = b === binCount - 1 ? samples.length : Math.min(samples.length, start + samplesPerBin);
    let maxAbs = 0;
    let highFreqEnergy = 0;
    for (let i = start; i < end; i++) {
      const a = Math.abs(samples[i]);
      if (a > maxAbs) maxAbs = a;
      if (i > start) {
        highFreqEnergy += Math.abs(samples[i] - samples[i - 1]);
      }
    }
    const len = Math.max(1, end - start);
    // High-frequency crispness boosts bat nick transients while attenuating low-frequency pad thumps
    const avgSlope = highFreqEnergy / len;
    const amplitude = Math.min(1, maxAbs * 0.85 + avgSlope * 0.72);
    const binCenterSec = ((start + end) * 0.5) / Math.max(1, sampleRate);
    const inBatWindow = Math.abs(binCenterSec - batPassTimeSec) <= 0.048;

    if (!inBatWindow) {
      baselineSum += amplitude;
      baselineCount += 1;
    }
    if (amplitude > globalPeak) {
      globalPeak = amplitude;
      globalPeakTimeSec = binCenterSec;
    }
    if (inBatWindow && amplitude > windowPeak) {
      windowPeak = amplitude;
      windowPeakTimeSec = binCenterSec;
    }

    outBins.push({
      binIndex: b,
      timeSec: binCenterSec,
      amplitude,
      inBatWindow,
      isSpike: false,
    });
  }

  const noiseFloor = baselineCount > 0 ? baselineSum / baselineCount : 0.05;
  const spikeThreshold = Math.max(0.35, noiseFloor * 2.8);

  for (const bin of outBins) {
    bin.isSpike = bin.inBatWindow && bin.amplitude >= spikeThreshold;
  }

  const spikeOffsetMs = Math.round((windowPeakTimeSec - batPassTimeSec) * 1000);
  const edgeDetected =
    windowPeak >= spikeThreshold &&
    Math.abs(spikeOffsetMs) <= 55 &&
    minBatDistanceM <= 0.28;

  const padImpactDetected =
    !edgeDetected &&
    input.padImpactTimeSec != null &&
    globalPeak >= 0.14;

  const verdictLabel = edgeDetected
    ? `Spike at ${spikeOffsetMs >= 0 ? '+' : ''}${spikeOffsetMs}ms · Edge Confirmed`
    : padImpactDetected
      ? 'Low Pad Sound Only · No Bat Edge'
      : 'Flat Audio Line · Clear Gap';

  return {
    samples: outBins,
    batPassTimeSec,
    durationSec,
    peakAmplitude: Number(Math.max(windowPeak, globalPeak).toFixed(3)),
    peakTimeSec: edgeDetected ? windowPeakTimeSec : globalPeakTimeSec,
    spikeOffsetMs,
    minBatDistanceM: Number(minBatDistanceM.toFixed(3)),
    edgeDetected,
    padImpactDetected,
    verdictLabel,
  };
}

export interface DrsDecisionResolutionInput {
  originalDecision: 'out' | 'not_out';
  appealReason: UmpireAppealReason;
  reviewingRole: PlayerRole;
  battingReviewsRemaining: number;
  bowlingReviewsRemaining: number;
  hawkeye: HawkeyeAnalysis;
  ultraEdge: UltraEdgeAnalysis;
  fairCatchValid?: boolean;
}

export interface DrsDecisionResolutionOutput {
  finalDecision: 'out' | 'not_out';
  reviewStatus: DrsReviewStatus;
  reversed: boolean;
  battingReviewsRemaining: number;
  bowlingReviewsRemaining: number;
  verdictHeadline: string;
  verdictDetail: string;
}

/**
 * Evaluates the official 4-case DRS decision matrix + Umpire's Call + Review retention rules.
 */
export function resolveDrsDecision(input: DrsDecisionResolutionInput): DrsDecisionResolutionOutput {
  const { originalDecision, appealReason, reviewingRole, hawkeye, ultraEdge } = input;
  let finalDecision: 'out' | 'not_out' = originalDecision;
  let reviewStatus: DrsReviewStatus = 'unsuccessful';

  if (appealReason === 'lbw') {
    if (ultraEdge.edgeDetected) {
      // Bat involved -> always NOT OUT
      finalDecision = 'not_out';
      reviewStatus = originalDecision === 'out' ? 'successful' : 'unsuccessful';
    } else if (hawkeye.isUmpiresCall) {
      // Umpire's Call preserves original decision AND retains review
      finalDecision = originalDecision;
      reviewStatus = 'umpires_call';
    } else {
      const drsResult: 'out' | 'not_out' = hawkeye.lbwOut ? 'out' : 'not_out';
      finalDecision = drsResult;
      if (drsResult !== originalDecision) {
        reviewStatus = 'successful';
      } else {
        // Review confirms the umpire's original call -> unsuccessful for the challenger
        reviewStatus = 'unsuccessful';
      }
    }
  } else if (appealReason === 'caught_behind') {
    const drsResult: 'out' | 'not_out' = ultraEdge.edgeDetected ? 'out' : 'not_out';
    finalDecision = drsResult;
    reviewStatus = drsResult !== originalDecision ? 'successful' : 'unsuccessful';
  } else {
    // close_catch
    const catchValid = input.fairCatchValid ?? ultraEdge.edgeDetected;
    const drsResult: 'out' | 'not_out' = catchValid ? 'out' : 'not_out';
    finalDecision = drsResult;
    reviewStatus = drsResult !== originalDecision ? 'successful' : 'unsuccessful';
  }

  const reversed = finalDecision !== originalDecision;
  let battingReviewsRemaining = input.battingReviewsRemaining;
  let bowlingReviewsRemaining = input.bowlingReviewsRemaining;

  // Successful reviews and Umpire's Call retain the review; unsuccessful reviews lose 1 review
  if (reviewStatus === 'unsuccessful') {
    if (reviewingRole === 'batting') {
      battingReviewsRemaining = Math.max(0, battingReviewsRemaining - 1);
    } else {
      bowlingReviewsRemaining = Math.max(0, bowlingReviewsRemaining - 1);
    }
  }

  const verdictHeadline =
    reviewStatus === 'successful'
      ? `DECISION OVERTURNED · ${finalDecision === 'out' ? 'OUT' : 'NOT OUT'}`
      : reviewStatus === 'umpires_call'
        ? `UMPIRE'S CALL · ${finalDecision === 'out' ? 'OUT' : 'NOT OUT'}`
        : `ORIGINAL DECISION STANDS · ${finalDecision === 'out' ? 'OUT' : 'NOT OUT'}`;

  const verdictDetail =
    appealReason === 'lbw'
      ? ultraEdge.edgeDetected
        ? 'UltraEdge confirms bat contact before pad.'
        : hawkeye.summary
      : ultraEdge.verdictLabel;

  return {
    finalDecision,
    reviewStatus,
    reversed,
    battingReviewsRemaining,
    bowlingReviewsRemaining,
    verdictHeadline,
    verdictDetail,
  };
}

export function interpolateTelemetryPosition(
  replayFrames: BallTelemetryFrame[],
  projectedFrames: Vec3[],
  progress: number,
  includeProjected: boolean,
): Vec3 {
  const combined: Vec3[] = [
    ...replayFrames.map((f) => f.pos),
    ...(includeProjected ? projectedFrames.slice(1) : []),
  ];
  if (combined.length === 0) return { x: 0, y: 0.5, z: 0 };
  if (combined.length === 1) return combined[0];

  const p = Math.max(0, Math.min(1, progress));
  const scaled = p * (combined.length - 1);
  const idx = Math.floor(scaled);
  const nextIdx = Math.min(combined.length - 1, idx + 1);
  const frac = scaled - idx;

  const a = combined[idx];
  const b = combined[nextIdx];
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    z: a.z + (b.z - a.z) * frac,
  };
}
