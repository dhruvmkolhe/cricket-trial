import { clamp } from './physics';
import type {
  DifficultyTier,
  DynamicDifficultySnapshot,
  PlayerPerformanceProfile,
  TimingQuality,
} from './types';

const STORAGE_KEY = 'wicket_willow_dda_v1';
const MAX_RESULTS_WINDOW = 6;
const MAX_TIMING_WINDOW = 24;

export const DEFAULT_PERFORMANCE_PROFILE: PlayerPerformanceProfile = {
  enabled: true,
  recentResults: [],
  recentTimingScores: [],
};

export function timingQualityToScore(timing: TimingQuality): number {
  switch (timing) {
    case 'perfect':
      return 1.0;
    case 'good':
      return 0.78;
    case 'early':
    case 'late':
      return 0.45;
    case 'edge':
      return 0.25;
    case 'miss':
    default:
      return 0.0;
  }
}

export function createEmptyProfile(enabled = true): PlayerPerformanceProfile {
  return {
    enabled,
    recentResults: [],
    recentTimingScores: [],
  };
}

export function loadPerformanceProfile(): PlayerPerformanceProfile {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyProfile();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerPerformanceProfile>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      recentResults: Array.isArray(parsed.recentResults)
        ? parsed.recentResults
            .filter((r): r is 'W' | 'L' | 'T' => r === 'W' || r === 'L' || r === 'T')
            .slice(-MAX_RESULTS_WINDOW)
        : [],
      recentTimingScores: Array.isArray(parsed.recentTimingScores)
        ? parsed.recentTimingScores
            .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
            .map((n) => clamp(n, 0, 1))
            .slice(-MAX_TIMING_WINDOW)
        : [],
    };
  } catch {
    return createEmptyProfile();
  }
}

export function savePerformanceProfile(profile: PlayerPerformanceProfile): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }
}

export function appendMatchResult(
  profile: PlayerPerformanceProfile,
  outcome: 'W' | 'L' | 'T',
): PlayerPerformanceProfile {
  const recentResults = [...profile.recentResults, outcome].slice(-MAX_RESULTS_WINDOW);
  return {
    ...profile,
    recentResults,
  };
}

export function appendTimingSample(
  profile: PlayerPerformanceProfile,
  timing: TimingQuality,
): PlayerPerformanceProfile {
  const score = timingQualityToScore(timing);
  const recentTimingScores = [...profile.recentTimingScores, score].slice(-MAX_TIMING_WINDOW);
  return {
    ...profile,
    recentTimingScores,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

function classifyTier(skillRating: number): DifficultyTier {
  if (skillRating < 0.30) return 'Rookie';
  if (skillRating < 0.56) return 'Balanced';
  if (skillRating < 0.78) return 'Competitive';
  return 'Master';
}

export function computeDynamicDifficulty(
  profile: PlayerPerformanceProfile,
): DynamicDifficultySnapshot {
  const wins = profile.recentResults.filter((r) => r === 'W').length;
  const losses = profile.recentResults.filter((r) => r === 'L').length;
  const matchesPlayed = profile.recentResults.length;

  // Recency-weighted win rate (newer matches carry slightly more weight)
  let winRate: number | null = null;
  if (matchesPlayed > 0) {
    let weightedSum = 0;
    let weightTotal = 0;
    profile.recentResults.forEach((res, idx) => {
      const w = 1 + idx * 0.25;
      const val = res === 'W' ? 1 : res === 'T' ? 0.5 : 0;
      weightedSum += val * w;
      weightTotal += w;
    });
    winRate = weightedSum / weightTotal;
  }

  // Recency-weighted shot timing consistency once at least 3 swings have been sampled
  let timingConsistency: number | null = null;
  if (profile.recentTimingScores.length >= 3) {
    let weightedSum = 0;
    let weightTotal = 0;
    profile.recentTimingScores.forEach((score, idx) => {
      const w = 1 + idx * 0.1;
      weightedSum += score * w;
      weightTotal += w;
    });
    timingConsistency = weightedSum / weightTotal;
  }

  const neutralRating = 0.45;

  if (!profile.enabled) {
    return {
      enabled: false,
      tier: 'Balanced',
      skillRating: neutralRating,
      matchesPlayed,
      wins,
      losses,
      winRate,
      timingConsistency,
      aiPaceFactor: 1.0,
      aiMovementFactor: 1.0,
      aiDeliverySmartness: 0.5,
      aiBattingRatingBoost: 0,
      aiAttackAggression: 1.0,
      playerTimingAssistFactor: 1.0,
    };
  }

  // Blend available signals smoothly toward neutral 0.45 until enough sample size accumulates
  const resultConfidence = clamp(matchesPlayed / 4, 0, 1);
  const timingConfidence = clamp(profile.recentTimingScores.length / 10, 0, 1);

  const effectiveWinSignal =
    winRate !== null ? lerp(neutralRating, winRate, resultConfidence) : neutralRating;
  const effectiveTimingSignal =
    timingConsistency !== null
      ? lerp(neutralRating, timingConsistency, timingConfidence)
      : neutralRating;

  // Weight W/L record (58%) and shot timing consistency (42%)
  const skillRating = clamp(
    effectiveWinSignal * 0.58 + effectiveTimingSignal * 0.42,
    0.05,
    0.98,
  );

  const tier = classifyTier(skillRating);

  // Calibrate parameters smoothly around neutralRating (0.45)
  return {
    enabled: true,
    tier,
    skillRating,
    matchesPlayed,
    wins,
    losses,
    winRate,
    timingConsistency,
    aiPaceFactor: Number(lerp(0.90, 1.06, skillRating).toFixed(3)),
    aiMovementFactor: Number(lerp(0.76, 1.12, skillRating).toFixed(3)),
    aiDeliverySmartness: Number(clamp(skillRating, 0.05, 0.95).toFixed(3)),
    aiBattingRatingBoost: Math.round(lerp(-14, 7, skillRating)),
    aiAttackAggression: Number(lerp(0.74, 1.16, skillRating).toFixed(3)),
    playerTimingAssistFactor: Number(lerp(1.16, 0.95, skillRating).toFixed(3)),
  };
}
