import type {
  StadiumId,
  WeatherCondition,
  WeatherSelection,
  WeatherState,
} from './types';

export interface WeatherPreset {
  condition: WeatherCondition;
  label: string;
  shortLabel: string;
  swingMultiplier: number;
  bounceMultiplier: number;
  visibilityFactor: number;
  fogMultiplier: number;
  lightMultiplier: number;
  rainIntensity: number;
}

export const WEATHER_PRESETS: Record<WeatherCondition, WeatherPreset> = {
  sunshine: {
    condition: 'sunshine',
    label: 'Clear Sunshine',
    shortLabel: 'Sunny',
    swingMultiplier: 1.0,
    bounceMultiplier: 1.05,
    visibilityFactor: 1.0,
    fogMultiplier: 1.0,
    lightMultiplier: 1.06,
    rainIntensity: 0,
  },
  clouds: {
    condition: 'clouds',
    label: 'Overcast Clouds',
    shortLabel: 'Overcast',
    swingMultiplier: 1.35,
    bounceMultiplier: 0.96,
    visibilityFactor: 0.78,
    fogMultiplier: 1.9,
    lightMultiplier: 0.78,
    rainIntensity: 0,
  },
  light_rain: {
    condition: 'light_rain',
    label: 'Passing Drizzle',
    shortLabel: 'Drizzle',
    swingMultiplier: 1.48,
    bounceMultiplier: 0.89,
    visibilityFactor: 0.56,
    fogMultiplier: 3.1,
    lightMultiplier: 0.62,
    rainIntensity: 0.48,
  },
  rain_delay: {
    condition: 'rain_delay',
    label: 'Rain Delay',
    shortLabel: 'Rain Delay',
    swingMultiplier: 1.48,
    bounceMultiplier: 0.86,
    visibilityFactor: 0.36,
    fogMultiplier: 4.5,
    lightMultiplier: 0.48,
    rainIntensity: 1.0,
  },
};

export const WEATHER_SELECTIONS: Array<{ id: WeatherSelection; label: string }> = [
  { id: 'dynamic', label: 'Dynamic' },
  { id: 'sunshine', label: 'Sunny' },
  { id: 'clouds', label: 'Overcast' },
  { id: 'light_rain', label: 'Drizzle' },
];

export function buildWeatherState(
  condition: WeatherCondition,
  selection: WeatherSelection,
  extras?: Partial<Pick<WeatherState, 'rainDelayRemainingSec' | 'rainDelaysCount' | 'nextShiftBall'>>,
): WeatherState {
  const preset = WEATHER_PRESETS[condition];
  return {
    selection,
    condition: preset.condition,
    label: preset.label,
    shortLabel: preset.shortLabel,
    swingMultiplier: preset.swingMultiplier,
    bounceMultiplier: preset.bounceMultiplier,
    visibilityFactor: preset.visibilityFactor,
    fogMultiplier: preset.fogMultiplier,
    lightMultiplier: preset.lightMultiplier,
    rainIntensity: preset.rainIntensity,
    rainDelayRemainingSec: extras?.rainDelayRemainingSec ?? 0,
    rainDelaysCount: extras?.rainDelaysCount ?? 0,
    nextShiftBall: extras?.nextShiftBall ?? 4,
  };
}

function getInitialDynamicProbabilities(stadiumId: StadiumId): { sunEnd: number; cloudsEnd: number } {
  // Heritage (London) & Harbor (Auckland) have higher chance of overcast/drizzle than Melbourne/Mumbai
  if (stadiumId === 'heritage' || stadiumId === 'harbor') {
    return { sunEnd: 0.42, cloudsEnd: 0.82 };
  }
  if (stadiumId === 'floodlight') {
    return { sunEnd: 0.62, cloudsEnd: 0.90 };
  }
  return { sunEnd: 0.54, cloudsEnd: 0.86 };
}

export function createInitialWeatherState(
  stadiumId: StadiumId,
  selection: WeatherSelection = 'dynamic',
  rng: () => number = Math.random,
): WeatherState {
  if (selection !== 'dynamic') {
    return buildWeatherState(selection, selection, { nextShiftBall: 9999 });
  }

  const roll = rng();
  const probs = getInitialDynamicProbabilities(stadiumId);
  const condition: WeatherCondition =
    roll < probs.sunEnd ? 'sunshine' : roll < probs.cloudsEnd ? 'clouds' : 'light_rain';

  const shiftSpan = 3 + Math.floor(rng() * 3); // 3..5 balls
  return buildWeatherState(condition, 'dynamic', { nextShiftBall: shiftSpan });
}

export interface WeatherTransitionResult {
  weather: WeatherState;
  changed: boolean;
  triggeredRainDelay: boolean;
  banner: string | null;
}

export function evaluateWeatherTransition(
  current: WeatherState,
  legalBalls: number,
  stadiumId: StadiumId,
  rng: () => number = Math.random,
): WeatherTransitionResult {
  if (current.selection !== 'dynamic') {
    return {
      weather: current,
      changed: false,
      triggeredRainDelay: false,
      banner: null,
    };
  }

  if (legalBalls < current.nextShiftBall) {
    return {
      weather: current,
      changed: false,
      triggeredRainDelay: false,
      banner: null,
    };
  }

  const nextShiftBall = legalBalls + 3 + Math.floor(rng() * 3);
  const roll = rng();
  const rainBias = stadiumId === 'heritage' || stadiumId === 'harbor' ? 0.06 : 0;

  let nextCondition: WeatherCondition = current.condition;

  if (current.condition === 'sunshine') {
    nextCondition = roll < 0.65 ? 'sunshine' : 'clouds';
  } else if (current.condition === 'clouds') {
    if (roll < 0.25 - rainBias * 0.5) {
      nextCondition = 'sunshine';
    } else if (roll < 0.68 - rainBias) {
      nextCondition = 'clouds';
    } else if (roll < 0.92 - rainBias * 0.5) {
      nextCondition = 'light_rain';
    } else {
      nextCondition = 'rain_delay';
    }
  } else if (current.condition === 'light_rain') {
    if (roll < 0.14) {
      nextCondition = 'sunshine';
    } else if (roll < 0.52) {
      nextCondition = 'clouds';
    } else if (roll < 0.78 - rainBias) {
      nextCondition = 'light_rain';
    } else {
      nextCondition = 'rain_delay';
    }
  } else {
    // Clearing from rain_delay
    nextCondition = roll < 0.55 ? 'light_rain' : 'clouds';
  }

  const changed = nextCondition !== current.condition;
  const triggeredRainDelay = nextCondition === 'rain_delay';

  const nextWeather = buildWeatherState(nextCondition, 'dynamic', {
    rainDelayRemainingSec: triggeredRainDelay ? 4.5 : 0,
    rainDelaysCount: current.rainDelaysCount + (triggeredRainDelay ? 1 : 0),
    nextShiftBall,
  });

  let banner: string | null = null;
  if (triggeredRainDelay) {
    banner = 'RAIN DELAY · COVERS ON';
  } else if (changed) {
    banner =
      nextCondition === 'light_rain'
        ? 'PASSING DRIZZLE · SWING BOOSTED'
        : nextCondition === 'clouds'
          ? 'OVERCAST CLOUDS · SWING +35%'
          : 'SUNSHINE RETURNING · FIRM DECK';
  }

  return {
    weather: nextWeather,
    changed,
    triggeredRainDelay,
    banner,
  };
}

export function resumeFromRainDelay(
  current: WeatherState,
  legalBalls: number,
  rng: () => number = Math.random,
): WeatherState {
  const afterCondition: WeatherCondition = rng() < 0.55 ? 'light_rain' : 'clouds';
  return buildWeatherState(afterCondition, current.selection, {
    rainDelayRemainingSec: 0,
    rainDelaysCount: current.rainDelaysCount,
    nextShiftBall: legalBalls + 4 + Math.floor(rng() * 3),
  });
}
