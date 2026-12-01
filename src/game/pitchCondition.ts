import type {
  PitchConditionState,
  PitchConditionType,
  StadiumId,
  WeatherCondition,
} from './types';

export interface PitchConditionPreset {
  condition: PitchConditionType;
  label: string;
  shortLabel: string;
  description: string;
  bounceMultiplier: number;
  spinFrictionMultiplier: number;
  pitchWear: number;
  tintColor: string;
}

export const PITCH_CONDITION_PRESETS: Record<PitchConditionType, PitchConditionPreset> = {
  green_top: {
    condition: 'green_top',
    label: 'Green Top',
    shortLabel: 'Green Top',
    description: 'Fresh seam carry & lively bounce',
    bounceMultiplier: 1.08,
    spinFrictionMultiplier: 0.78,
    pitchWear: 0.12,
    tintColor: '#d7ebd0',
  },
  flat: {
    condition: 'flat',
    label: 'Flat',
    shortLabel: 'Flat',
    description: 'True even bounce, low spin grip',
    bounceMultiplier: 1.01,
    spinFrictionMultiplier: 0.65,
    pitchWear: 0.28,
    tintColor: '#ffffff',
  },
  dusty: {
    condition: 'dusty',
    label: 'Dusty',
    shortLabel: 'Dusty',
    description: 'Dry surface grips & turns spin sharply',
    bounceMultiplier: 0.89,
    spinFrictionMultiplier: 1.48,
    pitchWear: 0.68,
    tintColor: '#edd4b2',
  },
  cracked: {
    condition: 'cracked',
    label: 'Cracked',
    shortLabel: 'Cracked',
    description: 'Worn deck with variable bounce & heavy spin',
    bounceMultiplier: 0.83,
    spinFrictionMultiplier: 1.72,
    pitchWear: 0.90,
    tintColor: '#dec099',
  },
};

export function buildPitchConditionState(
  condition: PitchConditionType,
  extras?: Partial<Pick<PitchConditionState, 'nextShiftBall'>>,
): PitchConditionState {
  const preset = PITCH_CONDITION_PRESETS[condition];
  return {
    condition: preset.condition,
    label: preset.label,
    shortLabel: preset.shortLabel,
    description: preset.description,
    bounceMultiplier: preset.bounceMultiplier,
    spinFrictionMultiplier: preset.spinFrictionMultiplier,
    pitchWear: preset.pitchWear,
    tintColor: preset.tintColor,
    nextShiftBall: extras?.nextShiftBall ?? 3,
  };
}

export function createInitialPitchCondition(
  stadiumId: StadiumId,
  weatherCondition: WeatherCondition = 'sunshine',
  rng: () => number = Math.random,
): PitchConditionState {
  const roll = rng();
  let condition: PitchConditionType;

  if (weatherCondition === 'light_rain' || weatherCondition === 'rain_delay') {
    condition = roll < 0.72 ? 'green_top' : 'flat';
  } else if (stadiumId === 'heritage' || stadiumId === 'harbor') {
    // English & NZ venues favor lively green-top seamers early
    condition = roll < 0.62 ? 'green_top' : roll < 0.90 ? 'flat' : 'dusty';
  } else if (stadiumId === 'floodlight') {
    // Mumbai night deck starts flat or subtly dusty
    condition = roll < 0.56 ? 'flat' : roll < 0.82 ? 'dusty' : 'green_top';
  } else {
    // Championship Oval (Melbourne) balanced start
    condition = roll < 0.45 ? 'green_top' : roll < 0.84 ? 'flat' : 'dusty';
  }

  const nextShiftBall = 3 + Math.floor(rng() * 3); // 3..5 balls
  return buildPitchConditionState(condition, { nextShiftBall });
}

export interface PitchTransitionParams {
  legalBalls: number;
  oversLimit: number;
  inningsNumber: 1 | 2;
  stadiumId: StadiumId;
  weatherCondition: WeatherCondition;
  forceEvaluate?: boolean;
  rng?: () => number;
}

export interface PitchTransitionResult {
  pitchCondition: PitchConditionState;
  changed: boolean;
  banner: string | null;
}

export function evaluatePitchTransition(
  current: PitchConditionState,
  params: PitchTransitionParams,
): PitchTransitionResult {
  const {
    legalBalls,
    oversLimit,
    inningsNumber,
    stadiumId,
    weatherCondition,
    forceEvaluate = false,
    rng = Math.random,
  } = params;

  if (!forceEvaluate && legalBalls < current.nextShiftBall) {
    return {
      pitchCondition: current,
      changed: false,
      banner: null,
    };
  }

  const shiftSpan = 3 + Math.floor(rng() * 3);
  const nextShiftBall = forceEvaluate ? Math.max(3, legalBalls + shiftSpan) : legalBalls + shiftSpan;

  const totalMatchBalls = Math.max(12, oversLimit * 6 * 2);
  const completedBalls = (inningsNumber === 2 ? oversLimit * 6 : 0) + legalBalls;
  const wearProgress = Math.min(1, completedBalls / totalMatchBalls);

  const roll = rng();
  const dryBias =
    (weatherCondition === 'sunshine' ? 0.14 : weatherCondition === 'clouds' ? 0.04 : -0.18) +
    (stadiumId === 'floodlight' ? 0.08 : stadiumId === 'heritage' ? -0.05 : 0) +
    wearProgress * 0.25;

  let nextCondition: PitchConditionType = current.condition;

  if (weatherCondition === 'light_rain' || weatherCondition === 'rain_delay') {
    // Moisture freshens a flat track or keeps a green top damp; dusty tracks slowly lose grip
    if (current.condition === 'cracked') {
      nextCondition = roll < 0.55 ? 'dusty' : 'cracked';
    } else if (current.condition === 'dusty') {
      nextCondition = roll < 0.48 ? 'flat' : 'dusty';
    } else if (current.condition === 'flat') {
      nextCondition = roll < 0.52 ? 'green_top' : 'flat';
    } else {
      nextCondition = roll < 0.85 ? 'green_top' : 'flat';
    }
  } else if (current.condition === 'green_top') {
    // Green tops flatten out under sun/roller/footmarks
    const flattenThreshold = Math.max(0.28, 0.52 - dryBias * 0.5);
    if (roll < flattenThreshold) {
      nextCondition = 'green_top';
    } else if (roll < 0.90 - Math.max(0, dryBias) * 0.25) {
      nextCondition = 'flat';
    } else {
      nextCondition = 'dusty';
    }
  } else if (current.condition === 'flat') {
    // Flat decks bake into dusty turners as match wears on
    const stayFlatThreshold = Math.max(0.24, 0.56 - dryBias * 0.65);
    if (roll < stayFlatThreshold) {
      nextCondition = 'flat';
    } else if (roll < 0.88) {
      nextCondition = 'dusty';
    } else {
      nextCondition = wearProgress > 0.35 ? 'cracked' : 'dusty';
    }
  } else if (current.condition === 'dusty') {
    // Dusty tracks can break into cracked tracks later on, or settle briefly
    if (roll < 0.14 && wearProgress < 0.45) {
      nextCondition = 'flat';
    } else if (roll < 0.68 - Math.max(0, dryBias) * 0.35) {
      nextCondition = 'dusty';
    } else {
      nextCondition = 'cracked';
    }
  } else {
    // Cracked surface stays abrasive late, slight chance of settling to dusty
    nextCondition = roll < 0.20 ? 'dusty' : 'cracked';
  }

  const changed = nextCondition !== current.condition;
  const pitchCondition = buildPitchConditionState(nextCondition, { nextShiftBall });

  let banner: string | null = null;
  if (changed) {
    banner =
      nextCondition === 'green_top'
        ? 'PITCH SHIFT · GREEN TOP (LIVELY SEAM)'
        : nextCondition === 'flat'
          ? 'PITCH SHIFT · FLAT TRACK (TRUE BOUNCE)'
          : nextCondition === 'dusty'
            ? 'PITCH SHIFT · DUSTY SURFACE (SHARP SPIN)'
            : 'PITCH SHIFT · CRACKED DECK (HIGH GRIP)';
  }

  return {
    pitchCondition,
    changed,
    banner,
  };
}
