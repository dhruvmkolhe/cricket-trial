import type {
  UmpireAppealReason,
  UmpireSignalType,
  UmpireState,
} from './types';

export const APPEAL_DURATION_SEC = 1.15;
export const DECISION_HOLD_SEC = 1.75;

export function createInitialUmpireState(): UmpireState {
  return {
    signal: 'idle',
    appealStage: 'none',
    appealReason: null,
    decision: null,
    outProbability: 0,
    stageTimer: 0,
    stageDuration: APPEAL_DURATION_SEC,
    signalTimer: 0,
    appealsTotal: 0,
    outsGiven: 0,
    notOutsGiven: 0,
  };
}

export interface AppealEvaluationInput {
  ballX: number;
  ballY: number;
  hasBouncedOnPitch: boolean;
  isWide: boolean;
  isNoBall: boolean;
  isCatchAppeal?: boolean;
  isEdge?: boolean;
  minBatDistanceM?: number;
  shotOffered?: boolean;
  rng?: () => number;
}

export interface AppealEvaluationResult {
  shouldAppeal: boolean;
  reason: UmpireAppealReason | null;
  outProbability: number;
}

/**
 * Evaluates whether a delivery merits an umpire appeal and calculates
 * the probability of an 'Out' vs 'Not Out' decision.
 */
export function evaluateAppealContext(input: AppealEvaluationInput): AppealEvaluationResult {
  const rng = input.rng ?? Math.random;

  if (input.isNoBall || input.isWide) {
    return { shouldAppeal: false, reason: null, outProbability: 0 };
  }

  // Close catch / bump-ball or edge catch review
  if (input.isCatchAppeal) {
    // Clean high catches resolve immediately, low/edge catches trigger occasional umpire check
    const checkChance = input.isEdge ? 0.55 : 0.25;
    if (rng() < checkChance) {
      return {
        shouldAppeal: true,
        reason: 'close_catch',
        outProbability: input.isEdge ? 0.68 : 0.72,
      };
    }
    return { shouldAppeal: false, reason: null, outProbability: 0 };
  }

  const absX = Math.abs(input.ballX);

  // Close LBW shout (ball in line with stumps/pads and below stump/knee height)
  if (input.hasBouncedOnPitch && absX <= 0.36 && input.ballY <= 0.96) {
    // Plumbness increases likelihood of Out while remaining genuinely random
    const triggerChance = absX <= 0.20 ? 0.85 : 0.58;
    if (rng() < triggerChance) {
      const outProb = absX <= 0.16 && input.ballY <= 0.74 ? 0.62 : 0.38;
      return {
        shouldAppeal: true,
        reason: 'lbw',
        outProbability: outProb,
      };
    }
  }

  // Close caught-behind nick shout past off/leg stump or thin graze past bat
  const nearBat = (input.minBatDistanceM ?? 1.0) <= 0.24;
  if (
    input.isEdge ||
    (absX > 0.24 && absX <= 0.62 && input.ballY >= 0.22 && input.ballY <= 1.32) ||
    (nearBat && input.shotOffered)
  ) {
    const nickTrigger = input.isEdge ? 0.78 : nearBat && input.shotOffered ? 0.45 : 0.32;
    if (rng() < nickTrigger) {
      return {
        shouldAppeal: true,
        reason: 'caught_behind',
        outProbability: input.isEdge ? 0.64 : 0.36,
      };
    }
  }

  return { shouldAppeal: false, reason: null, outProbability: 0 };
}

export function startUmpireAppeal(
  current: UmpireState,
  reason: UmpireAppealReason,
  outProbability: number,
  durationSec = APPEAL_DURATION_SEC,
): UmpireState {
  return {
    ...current,
    signal: 'appealing',
    appealStage: 'appealing',
    appealReason: reason,
    decision: null,
    outProbability: Math.max(0.05, Math.min(0.95, outProbability)),
    stageTimer: durationSec,
    stageDuration: durationSec,
    signalTimer: 0,
    appealsTotal: current.appealsTotal + 1,
  };
}

export interface UmpireStepResult {
  umpire: UmpireState;
  decisionTriggered: 'out' | 'not_out' | null;
}

export function stepUmpireTimers(
  current: UmpireState,
  dt: number,
  rng: () => number = Math.random,
): UmpireStepResult {
  if (dt <= 0) {
    return { umpire: current, decisionTriggered: null };
  }

  if (current.appealStage === 'appealing') {
    const nextTimer = Math.max(0, current.stageTimer - dt);
    if (nextTimer <= 0) {
      const decision: 'out' | 'not_out' = rng() < current.outProbability ? 'out' : 'not_out';
      return {
        decisionTriggered: decision,
        umpire: {
          ...current,
          signal: decision,
          appealStage: 'decided',
          decision,
          stageTimer: 0,
          signalTimer: DECISION_HOLD_SEC,
          outsGiven: current.outsGiven + (decision === 'out' ? 1 : 0),
          notOutsGiven: current.notOutsGiven + (decision === 'not_out' ? 1 : 0),
        },
      };
    }
    return {
      decisionTriggered: null,
      umpire: {
        ...current,
        stageTimer: nextTimer,
      },
    };
  }

  if (current.signal !== 'idle' && current.signalTimer > 0) {
    const nextSigTimer = Math.max(0, current.signalTimer - dt);
    if (nextSigTimer <= 0) {
      return {
        decisionTriggered: null,
        umpire: {
          ...current,
          signal: 'idle',
          appealStage: 'none',
          appealReason: null,
          decision: null,
          signalTimer: 0,
        },
      };
    }
    return {
      decisionTriggered: null,
      umpire: {
        ...current,
        signalTimer: nextSigTimer,
      },
    };
  }

  return { umpire: current, decisionTriggered: null };
}

export function setUmpireDeliverySignal(
  current: UmpireState,
  signal: Extract<UmpireSignalType, 'four' | 'six' | 'wide' | 'out'>,
  holdSec = 1.45,
): UmpireState {
  return {
    ...current,
    signal,
    appealStage: 'none',
    appealReason: null,
    decision: signal === 'out' ? 'out' : null,
    stageTimer: 0,
    signalTimer: holdSec,
  };
}

export function formatAppealReasonLabel(reason: UmpireAppealReason | null): string {
  if (reason === 'lbw') return 'LBW Appeal';
  if (reason === 'caught_behind') return 'Caught Behind';
  if (reason === 'close_catch') return 'Fair Catch Check';
  return 'Umpire Appeal';
}
