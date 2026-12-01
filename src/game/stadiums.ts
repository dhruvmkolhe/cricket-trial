import type {
  CelebrationState,
  InningsState,
  StadiumConfig,
  StadiumId,
} from './types';
import { getActiveBowlerIndex } from './rules';

export const STADIUMS: StadiumConfig[] = [
  {
    id: 'championship',
    name: 'Championship Oval',
    shortName: 'Oval',
    city: 'Melbourne',
    timeOfDay: 'day',
    conditionLabel: 'Day · Balanced Turf',
    pitchBounceScale: 1.0,
    skyColor: '#8eb4c9',
    fogColor: '#8eb4c9',
    fogDensity: 0.0022,
    sunElevationDeg: 58,
    sunAzimuthDeg: 138,
    turbidity: 4.2,
    rayleigh: 1.4,
    sunColor: '#fff2d6',
    sunIntensity: 2.1,
    hemiSkyColor: '#b8dcff',
    hemiGroundColor: '#274f2f',
    hemiIntensity: 0.72,
    turfPrimary: '#257d3e',
    turfSecondary: '#1b6430',
    outerParkColor: '#13331e',
    pitchColorLight: '#cbb186',
    pitchColorDark: '#a68d65',
    bowlColor: '#1a2538',
    roofColor: '#e2e8f0',
    accentColor: '#f59e0b',
    scoreboardTitle: 'CHAMPIONSHIP OVAL',
    scoreboardSubtitle: 'INTERNATIONAL SERIES',
  },
  {
    id: 'heritage',
    name: 'Royal Heritage Ground',
    shortName: 'Heritage',
    city: 'London',
    timeOfDay: 'golden',
    conditionLabel: 'Golden Hour · Classic Seam',
    pitchBounceScale: 0.97,
    skyColor: '#d4b898',
    fogColor: '#c7aa8b',
    fogDensity: 0.0025,
    sunElevationDeg: 26,
    sunAzimuthDeg: 112,
    turbidity: 6.4,
    rayleigh: 1.85,
    sunColor: '#ffd9a0',
    sunIntensity: 2.0,
    hemiSkyColor: '#fde6c4',
    hemiGroundColor: '#1e4226',
    hemiIntensity: 0.68,
    turfPrimary: '#1f7036',
    turfSecondary: '#165a2a',
    outerParkColor: '#112c19',
    pitchColorLight: '#c4ab81',
    pitchColorDark: '#9e845c',
    bowlColor: '#4a231c',
    roofColor: '#cbd5e1',
    accentColor: '#eab308',
    scoreboardTitle: 'ROYAL HERITAGE',
    scoreboardSubtitle: 'PAVILION END TEST GROUND',
  },
  {
    id: 'harbor',
    name: 'Harbor Twilight Arena',
    shortName: 'Harbor',
    city: 'Auckland',
    timeOfDay: 'dusk',
    conditionLabel: 'Sunset Dusk · Coastal Breeze',
    pitchBounceScale: 1.03,
    skyColor: '#5c526e',
    fogColor: '#7b5b6b',
    fogDensity: 0.0028,
    sunElevationDeg: 11,
    sunAzimuthDeg: 158,
    turbidity: 9.2,
    rayleigh: 2.8,
    sunColor: '#ff9d5c',
    sunIntensity: 1.85,
    hemiSkyColor: '#f59e78',
    hemiGroundColor: '#14332d',
    hemiIntensity: 0.66,
    turfPrimary: '#1e744c',
    turfSecondary: '#155c3c',
    outerParkColor: '#0e2824',
    pitchColorLight: '#c8ab80',
    pitchColorDark: '#a0835a',
    bowlColor: '#143442',
    roofColor: '#f1f5f9',
    accentColor: '#38bdf8',
    scoreboardTitle: 'HARBOR ARENA',
    scoreboardSubtitle: 'TWILIGHT SAIL SERIES',
  },
  {
    id: 'floodlight',
    name: 'Mumbai Night Arena',
    shortName: 'Mumbai Night',
    city: 'Mumbai',
    timeOfDay: 'night',
    conditionLabel: 'Night · Fast Floodlit Deck',
    pitchBounceScale: 1.08,
    skyColor: '#0b152c',
    fogColor: '#0b152c',
    fogDensity: 0.0024,
    sunElevationDeg: -4,
    sunAzimuthDeg: 145,
    turbidity: 2.0,
    rayleigh: 0.55,
    sunColor: '#e2eeff',
    sunIntensity: 1.95,
    hemiSkyColor: '#7ca8ff',
    hemiGroundColor: '#103526',
    hemiIntensity: 0.78,
    turfPrimary: '#1b6d3c',
    turfSecondary: '#145830',
    outerParkColor: '#091815',
    pitchColorLight: '#c9976d',
    pitchColorDark: '#9e6f49',
    bowlColor: '#161b33',
    roofColor: '#38bdf8',
    accentColor: '#f43f5e',
    scoreboardTitle: 'MUMBAI NIGHT ARENA',
    scoreboardSubtitle: 'FLOODLIT PREMIER CUP',
  },
];

export function getStadiumById(id: StadiumId): StadiumConfig {
  return STADIUMS.find((s) => s.id === id) ?? STADIUMS[0];
}

export function detectCelebrationEvent(params: {
  prevInnings: InningsState;
  nextInnings: InningsState;
  isBoundaryFour?: boolean;
  isBoundarySix?: boolean;
  isWicket: boolean;
  dismissalBanner?: string;
}): CelebrationState | null {
  const { prevInnings, nextInnings, isBoundaryFour, isBoundarySix, isWicket, dismissalBanner } =
    params;

  // 1. Check bowler milestones (Hat-Trick or 5-Wicket Haul)
  const activeBowlerIdx = getActiveBowlerIndex(prevInnings.legalBalls, prevInnings.oversLimit);
  const prevBowler = prevInnings.bowlers[activeBowlerIdx];
  const nextBowler = nextInnings.bowlers[activeBowlerIdx];
  if (nextBowler) {
    if (nextBowler.hatTricks > (prevBowler?.hatTricks ?? 0)) {
      return {
        type: 'hattrick',
        actorRole: 'bowler',
        title: 'HAT-TRICK!',
        subtitle: `${nextBowler.playerName} · 3 in 3 balls!`,
        remainingSec: 2.6,
        durationSec: 2.6,
      };
    }
    if (nextBowler.wickets >= 5 && (prevBowler?.wickets ?? 0) < 5) {
      return {
        type: 'five_wickets',
        actorRole: 'bowler',
        title: '5-WICKET HAUL!',
        subtitle: `${nextBowler.playerName} · ${nextBowler.wickets}/${nextBowler.runs}`,
        remainingSec: 2.4,
        durationSec: 2.4,
      };
    }
  }

  // 2. Check batter personal milestones (Century or Fifty)
  const prevStrikerSlot = prevInnings.strikerSlot;
  const prevBatter = prevInnings.batters.find((b) => b.slot === prevStrikerSlot);
  const nextBatter = nextInnings.batters.find((b) => b.slot === prevStrikerSlot);
  if (prevBatter && nextBatter) {
    if (nextBatter.runs >= 100 && prevBatter.runs < 100) {
      return {
        type: 'century',
        actorRole: 'batter',
        title: 'CENTURY!',
        subtitle: `${nextBatter.playerName} · ${nextBatter.runs} (${nextBatter.balls})`,
        remainingSec: 2.6,
        durationSec: 2.6,
      };
    }
    if (nextBatter.runs >= 50 && prevBatter.runs < 50) {
      return {
        type: 'fifty',
        actorRole: 'batter',
        title: 'HALF-CENTURY!',
        subtitle: `${nextBatter.playerName} · ${nextBatter.runs} (${nextBatter.balls})`,
        remainingSec: 2.3,
        durationSec: 2.3,
      };
    }
  }

  // 3. Standard high-impact match moments
  if (isWicket) {
    return {
      type: 'wicket',
      actorRole: 'bowler',
      title: dismissalBanner ?? 'WICKET!',
      subtitle: nextBowler ? `${nextBowler.playerName} strikes!` : 'Breakthrough!',
      remainingSec: 1.65,
      durationSec: 1.65,
    };
  }

  if (isBoundarySix) {
    return {
      type: 'six',
      actorRole: 'batter',
      title: 'MAXIMUM SIX!',
      subtitle: nextBatter ? `${nextBatter.playerName} launches it!` : 'Into the stands!',
      remainingSec: 1.85,
      durationSec: 1.85,
    };
  }

  if (isBoundaryFour) {
    return {
      type: 'four',
      actorRole: 'batter',
      title: 'CRACKING FOUR!',
      subtitle: nextBatter ? `${nextBatter.playerName} finds the rope` : 'Boundary four!',
      remainingSec: 1.35,
      durationSec: 1.35,
    };
  }

  return null;
}

export function createVictoryCelebration(
  title: string,
  subtitle: string,
  isTournamentChampion: boolean,
): CelebrationState {
  return {
    type: 'victory',
    actorRole: 'team',
    title: isTournamentChampion ? 'CHAMPIONS!' : title,
    subtitle,
    remainingSec: 4.5,
    durationSec: 4.5,
  };
}
