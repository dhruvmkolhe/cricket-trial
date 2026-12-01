import { PITCH_CONSTANTS, clamp } from './physics';
import type {
  BallPhysicsState,
  BatterInningsStats,
  BowlerInningsStats,
  DeliveryConfig,
  DeliveryType,
  DynamicDifficultySnapshot,
  FielderState,
  FieldingStatsEntry,
  InningsState,
  PitchDeliveryMarker,
  PitchOutcomeCategory,
  ShotInput,
  TeamConfig,
  TournamentFormat,
  TournamentMatch,
  TournamentState,
} from './types';

export const OVERS_PRESETS: Array<{ overs: number; label: string }> = [
  { overs: 2, label: 'Blitz 2' },
  { overs: 5, label: 'T5' },
  { overs: 10, label: 'T10' },
  { overs: 20, label: 'T20' },
  { overs: 50, label: 'ODI 50' },
];

export const TOURNAMENT_FORMATS: Array<{
  id: TournamentFormat;
  label: string;
  description: string;
}> = [
  { id: 'knockout4', label: '4-Team Knockout', description: 'Semis & Final' },
  { id: 'knockout8', label: '8-Team World Cup', description: 'QF, Semis & Final' },
  { id: 'tri_series', label: '3-Team Tri-Series', description: 'Round-Robin & Final' },
  { id: 'super_league', label: '4-Team Super League', description: 'Group Stage & Final' },
];

export const TEAMS: TeamConfig[] = [
  {
    id: 'ind',
    name: 'Mumbai Royals',
    shortName: 'MUM',
    primaryColor: '#1d4ed8',
    secondaryColor: '#f59e0b',
    helmetColor: '#1e3a8a',
    rating: 90,
  },
  {
    id: 'aus',
    name: 'Melbourne Strikers',
    shortName: 'MEL',
    primaryColor: '#ca8a04',
    secondaryColor: '#14532d',
    helmetColor: '#14532d',
    rating: 89,
  },
  {
    id: 'eng',
    name: 'London Lions',
    shortName: 'LON',
    primaryColor: '#dc2626',
    secondaryColor: '#1e293b',
    helmetColor: '#0f172a',
    rating: 87,
  },
  {
    id: 'rsa',
    name: 'Cape Titans',
    shortName: 'CAP',
    primaryColor: '#15803d',
    secondaryColor: '#facc15',
    helmetColor: '#14532d',
    rating: 86,
  },
  {
    id: 'pak',
    name: 'Lahore Falcons',
    shortName: 'LAH',
    primaryColor: '#059669',
    secondaryColor: '#fde047',
    helmetColor: '#064e3b',
    rating: 86,
  },
  {
    id: 'nzl',
    name: 'Auckland Aces',
    shortName: 'AUC',
    primaryColor: '#0f766e',
    secondaryColor: '#e2e8f0',
    helmetColor: '#111827',
    rating: 85,
  },
  {
    id: 'wi',
    name: 'Barbados Royals',
    shortName: 'BAR',
    primaryColor: '#881337',
    secondaryColor: '#fbbf24',
    helmetColor: '#4c0519',
    rating: 84,
  },
  {
    id: 'sl',
    name: 'Colombo Kings',
    shortName: 'COL',
    primaryColor: '#1e3a8a',
    secondaryColor: '#facc15',
    helmetColor: '#172554',
    rating: 83,
  },
];

const TEAM_ROSTERS: Record<string, { batters: string[]; bowlers: string[] }> = {
  ind: {
    batters: ['A. Deshmukh', 'K. Kulkarni', 'R. Nair', 'V. Sawant', 'D. Patel', 'S. Joshi', 'M. Gokhale', 'N. Bhosale', 'P. Tiwari', 'H. Rathore', 'T. Menon'],
    bowlers: ['H. Rathore', 'D. Patel', 'P. Tiwari', 'T. Menon'],
  },
  aus: {
    batters: ['L. Henderson', 'C. Gallagher', 'B. Thornton', 'J. Whitaker', 'T. Callaghan', 'D. McAllister', 'R. Beckett', 'N. Holloway', 'S. Vance', 'K. Donovan', 'M. Prescot'],
    bowlers: ['S. Vance', 'K. Donovan', 'N. Holloway', 'J. Whitaker'],
  },
  eng: {
    batters: ['O. Ashworth', 'E. Pemberton', 'G. Redmayne', 'H. Finchley', 'F. Bramwell', 'C. Aldridge', 'T. Hargreaves', 'B. Langton', 'A. Weatherby', 'J. Mercer', 'D. Stanfield'],
    bowlers: ['J. Mercer', 'A. Weatherby', 'T. Hargreaves', 'D. Stanfield'],
  },
  rsa: {
    batters: ['W. Marais', 'J. Oosthuizen', 'L. Potgieter', 'R. Cloete', 'D. Prinsloo', 'M. Fourie', 'K. Lubbe', 'T. Dlamini', 'P. Grobler', 'S. Bosman', 'G. Aucamp'],
    bowlers: ['P. Grobler', 'S. Bosman', 'K. Lubbe', 'G. Aucamp'],
  },
  pak: {
    batters: ['Z. Qureshi', 'F. Siddiqui', 'H. Durrani', 'A. Farooqui', 'S. Mir', 'B. Abbasi', 'U. Cheema', 'K. Javed', 'R. Bukhari', 'N. Gillani', 'T. Lodhi'],
    bowlers: ['R. Bukhari', 'N. Gillani', 'B. Abbasi', 'T. Lodhi'],
  },
  nzl: {
    batters: ['H. MacLeod', 'R. Sutherland', 'C. Baird', 'L. Fraser', 'M. Kerrigan', 'J. Halstead', 'D. McIntyre', 'B. Sinclair', 'K. Lennox', 'T. Carmichael', 'A. Redpath'],
    bowlers: ['K. Lennox', 'D. McIntyre', 'T. Carmichael', 'A. Redpath'],
  },
  wi: {
    batters: ['D. Baptiste', 'K. St. Clair', 'R. Maynard', 'T. Corbin', 'M. Griffith', 'J. Lashley', 'C. Yearwood', 'A. Skeete', 'S. Jackman', 'L. Prescod', 'N. Alleyne'],
    bowlers: ['L. Prescod', 'J. Lashley', 'S. Jackman', 'N. Alleyne'],
  },
  sl: {
    batters: ['N. Wijeratne', 'K. Senanayake', 'D. Ekanayake', 'S. Samarasinghe', 'R. Gunasekara', 'T. Jayaweera', 'M. Wickrama', 'A. Hettiarachchi', 'P. Dissanayake', 'L. Ratnayake', 'C. Peiris'],
    bowlers: ['M. Wickrama', 'L. Ratnayake', 'P. Dissanayake', 'C. Peiris'],
  },
};

export function getTeamRoster(teamId: string): { batters: string[]; bowlers: string[] } {
  return TEAM_ROSTERS[teamId] ?? TEAM_ROSTERS.ind;
}

export function getFielderPlayerName(teamId: string, fieldPositionId: string): string {
  const roster = getTeamRoster(teamId).batters;
  const map: Record<string, number> = {
    wk: 1, // Opening partner / Keeper
    bwl: 10,
    slip: 2,
    third: 9,
    point: 3,
    cover: 4,
    midoff: 5,
    midon: 6,
    midwkt: 7,
    sqleg: 8,
    fine: 0,
  };
  const idx = map[fieldPositionId] ?? 4;
  return roster[clamp(idx, 0, roster.length - 1)];
}

export function getTeamById(id: string): TeamConfig {
  return TEAMS.find((t) => t.id === id) ?? TEAMS[0];
}

export function getActiveBowlerIndex(legalBalls: number, oversLimit: number): number {
  const poolSize = oversLimit <= 2 ? 2 : oversLimit <= 5 ? 3 : 4;
  return Math.floor(Math.max(0, legalBalls) / 6) % poolSize;
}

export function getActivePlayerNames(innings: InningsState): {
  strikerName: string;
  nonStrikerName: string;
  bowlerName: string;
} {
  const batRoster = TEAM_ROSTERS[innings.battingTeamId]?.batters ?? TEAM_ROSTERS.ind.batters;
  const bowlRoster = TEAM_ROSTERS[innings.bowlingTeamId]?.bowlers ?? TEAM_ROSTERS.aus.bowlers;
  const strikerIdx = clamp(innings.strikerSlot - 1, 0, batRoster.length - 1);
  const nonStrikerIdx = clamp(innings.nonStrikerSlot - 1, 0, batRoster.length - 1);
  const bowlerIdx = getActiveBowlerIndex(innings.legalBalls, innings.oversLimit) % bowlRoster.length;
  return {
    strikerName: batRoster[strikerIdx],
    nonStrikerName: batRoster[nonStrikerIdx],
    bowlerName: bowlRoster[bowlerIdx],
  };
}

export function createInitialInnings(
  battingTeamId: string,
  bowlingTeamId: string,
  oversLimit: number,
): InningsState {
  const batRoster = getTeamRoster(battingTeamId).batters;
  const bowlRoster = getTeamRoster(bowlingTeamId).bowlers;

  const batters: BatterInningsStats[] = batRoster.map((playerName, idx) => ({
    playerName,
    slot: idx + 1,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    dotBalls: 0,
    didBat: idx < 2,
    isOut: false,
    dismissalText: idx < 2 ? 'not out' : 'yet to bat',
  }));

  const poolSize = oversLimit <= 2 ? 2 : oversLimit <= 5 ? 3 : 4;
  const bowlers: Record<number, BowlerInningsStats> = {};
  for (let i = 0; i < poolSize; i++) {
    const bowlerName = bowlRoster[i % bowlRoster.length];
    bowlers[i] = {
      playerName: bowlerName,
      bowlerIdx: i,
      legalBalls: 0,
      maidens: 0,
      runs: 0,
      wickets: 0,
      dotBalls: 0,
      foursConceded: 0,
      sixesConceded: 0,
      wides: 0,
      noBalls: 0,
      consecutiveWickets: 0,
      maxConsecutiveWickets: 0,
      hatTricks: 0,
    };
  }

  return {
    battingTeamId,
    bowlingTeamId,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    oversLimit,
    fours: 0,
    sixes: 0,
    wides: 0,
    dotBalls: 0,
    extras: {
      byes: 0,
      legByes: 0,
      wides: 0,
      noBalls: 0,
      penaltyRuns: 0,
    },
    currentOverEvents: [],
    recentBalls: [],
    pitchHistory: [],
    strikerSlot: 1,
    nonStrikerSlot: 2,
    strikerRuns: 0,
    strikerBalls: 0,
    nonStrikerRuns: 0,
    nonStrikerBalls: 0,
    bowlerWickets: 0,
    bowlerRunsConceded: 0,
    bowlerLegalBalls: 0,
    bowlerSpells: {},
    batters,
    bowlers,
    fallOfWickets: [],
    partnerships: [
      {
        wicketNumber: 1,
        batter1Name: batRoster[0],
        batter2Name: batRoster[1],
        batter1Runs: 0,
        batter2Runs: 0,
        runs: 0,
        balls: 0,
        isFirstWicket: true,
        isCurrent: true,
      },
    ],
    fielding: {},
    overSummaries: [],
    wagonWheel: [],
    runDistribution: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 6: 0 },
    currentOverRuns: 0,
    currentOverWickets: 0,
    currentOverHasExtra: false,
  };
}

export function formatOvers(legalBalls: number): string {
  const overs = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${overs}.${balls}`;
}

export function calculateStrikeRate(runs: number, balls: number): string {
  if (balls <= 0) return '0.0';
  return ((runs * 100) / balls).toFixed(1);
}

export function calculateEconomyRate(runsConceded: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runsConceded * 6) / legalBalls).toFixed(2);
}

export function calculateRunRate(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runs * 6) / legalBalls).toFixed(2);
}

export function calculateRequiredRate(
  targetRuns: number | null,
  currentRuns: number,
  legalBalls: number,
  oversLimit: number,
): string | null {
  if (targetRuns === null) return null;
  const runsNeeded = Math.max(0, targetRuns - currentRuns);
  const ballsRemaining = Math.max(0, oversLimit * 6 - legalBalls);
  if (runsNeeded === 0) return '0.00';
  if (ballsRemaining === 0) return '—';
  return ((runsNeeded * 6) / ballsRemaining).toFixed(2);
}

function ensureFielderRecord(
  fielding: Record<string, FieldingStatsEntry>,
  playerName: string,
  teamId: string,
): FieldingStatsEntry {
  if (!fielding[playerName]) {
    fielding[playerName] = {
      playerName,
      teamId,
      catches: 0,
      runOuts: 0,
      stumpings: 0,
      droppedCatches: 0,
      directHitRunOuts: 0,
      assistedRunOuts: 0,
    };
  } else {
    fielding[playerName] = { ...fielding[playerName] };
  }
  return fielding[playerName];
}

export function applyBallResultToInnings(
  innings: InningsState,
  event: {
    runs: number;
    isWicket: boolean;
    isWide?: boolean;
    isNoBall?: boolean;
    extraType?: 'bye' | 'leg_bye' | 'penalty';
    dismissalKind?: 'bowled' | 'caught' | 'lbw' | 'stumped' | 'run_out';
    fielderPositionId?: string;
    fielderName?: string;
    droppedCatchBy?: string;
    isDirectHitRunOut?: boolean;
    isBoundaryFour?: boolean;
    isBoundarySix?: boolean;
    pitchX?: number;
    pitchZ?: number;
    deliveryType?: DeliveryType;
    speedKmh?: number;
    shotAngleDeg?: number;
    shotDistanceM?: number;
    targetRuns?: number | null;
  },
): InningsState {
  const next: InningsState = {
    ...innings,
    extras: { ...innings.extras },
    currentOverEvents: [...innings.currentOverEvents],
    recentBalls: [...innings.recentBalls],
    pitchHistory: [...innings.pitchHistory],
    bowlerSpells: { ...innings.bowlerSpells },
    batters: innings.batters.map((b) => ({ ...b })),
    bowlers: { ...innings.bowlers },
    fallOfWickets: [...innings.fallOfWickets],
    partnerships: innings.partnerships.map((p) => ({ ...p })),
    fielding: { ...innings.fielding },
    overSummaries: [...innings.overSummaries],
    wagonWheel: [...innings.wagonWheel],
    runDistribution: { ...innings.runDistribution },
  };

  const isWide = Boolean(event.isWide);
  const isNoBall = Boolean(event.isNoBall);
  const runs = Math.max(0, event.runs);
  const extraRunsFromExtras =
    event.extraType === 'bye' || event.extraType === 'leg_bye' || event.extraType === 'penalty'
      ? runs
      : 0;
  const batRuns = extraRunsFromExtras > 0 || isWide ? 0 : runs;
  const totalBallRuns = (isWide ? 1 : 0) + (isNoBall ? 1 : 0) + runs;
  const bowlerChargedRuns = (isWide ? 1 : 0) + (isNoBall ? 1 : 0) + batRuns;
  const dismissalKind = event.dismissalKind ?? (event.isWicket ? 'bowled' : undefined);
  const isBowlerWicket = event.isWicket && dismissalKind !== 'run_out';

  const activeBowlerIdx = getActiveBowlerIndex(next.legalBalls, next.oversLimit);
  const bowlRoster = getTeamRoster(next.bowlingTeamId).bowlers;
  const bowlerName = bowlRoster[activeBowlerIdx % bowlRoster.length];

  const prevSpell = next.bowlerSpells[activeBowlerIdx] ?? { runs: 0, wickets: 0, legalBalls: 0 };
  const updatedSpell = {
    runs: prevSpell.runs + bowlerChargedRuns,
    wickets: prevSpell.wickets + (!isWide && !isNoBall && isBowlerWicket ? 1 : 0),
    legalBalls: prevSpell.legalBalls + (isWide || isNoBall ? 0 : 1),
  };
  next.bowlerSpells[activeBowlerIdx] = updatedSpell;

  const prevBowlerStat = next.bowlers[activeBowlerIdx] ?? {
    playerName: bowlerName,
    bowlerIdx: activeBowlerIdx,
    legalBalls: 0,
    maidens: 0,
    runs: 0,
    wickets: 0,
    dotBalls: 0,
    foursConceded: 0,
    sixesConceded: 0,
    wides: 0,
    noBalls: 0,
    consecutiveWickets: 0,
    maxConsecutiveWickets: 0,
    hatTricks: 0,
  };
  const bowlerStat: BowlerInningsStats = { ...prevBowlerStat };
  bowlerStat.runs += bowlerChargedRuns;
  if (!isWide && !isNoBall) {
    bowlerStat.legalBalls += 1;
    if (totalBallRuns === 0 && !event.isWicket) {
      bowlerStat.dotBalls += 1;
    }
  }
  if (isWide) bowlerStat.wides += 1;
  if (isNoBall) bowlerStat.noBalls += 1;
  if (event.isBoundaryFour) bowlerStat.foursConceded += 1;
  if (event.isBoundarySix) bowlerStat.sixesConceded += 1;

  if (!isWide && !isNoBall) {
    if (isBowlerWicket) {
      bowlerStat.wickets += 1;
      bowlerStat.consecutiveWickets += 1;
      bowlerStat.maxConsecutiveWickets = Math.max(
        bowlerStat.maxConsecutiveWickets,
        bowlerStat.consecutiveWickets,
      );
      if (bowlerStat.consecutiveWickets >= 3 && bowlerStat.consecutiveWickets % 3 === 0) {
        bowlerStat.hatTricks += 1;
      }
    } else {
      bowlerStat.consecutiveWickets = 0;
    }
  }
  next.bowlers[activeBowlerIdx] = bowlerStat;

  // Extras breakdown
  if (isWide) next.extras.wides += 1 + runs;
  if (isNoBall) next.extras.noBalls += 1;
  if (event.extraType === 'bye') next.extras.byes += runs;
  if (event.extraType === 'leg_bye') next.extras.legByes += runs;
  if (event.extraType === 'penalty') next.extras.penaltyRuns += runs;

  // Fielding events (catches, stumpings, run-outs, dropped catches)
  if (event.droppedCatchBy) {
    const fRec = ensureFielderRecord(next.fielding, event.droppedCatchBy, next.bowlingTeamId);
    fRec.droppedCatches += 1;
  }
  const resolvedFielderName =
    event.fielderName ??
    (event.fielderPositionId
      ? getFielderPlayerName(next.bowlingTeamId, event.fielderPositionId)
      : undefined);

  if (event.isWicket && resolvedFielderName) {
    const fRec = ensureFielderRecord(next.fielding, resolvedFielderName, next.bowlingTeamId);
    if (dismissalKind === 'caught') fRec.catches += 1;
    else if (dismissalKind === 'stumped') fRec.stumpings += 1;
    else if (dismissalKind === 'run_out') {
      fRec.runOuts += 1;
      if (event.isDirectHitRunOut) fRec.directHitRunOuts += 1;
      else fRec.assistedRunOuts += 1;
    }
  }

  const category: PitchOutcomeCategory = event.isWicket
    ? 'wicket'
    : isWide || isNoBall
      ? 'wide'
      : event.isBoundarySix
        ? 'six'
        : event.isBoundaryFour
          ? 'four'
          : totalBallRuns === 0
            ? 'dot'
            : 'runs';

  const markerLabel = event.isWicket
    ? 'W'
    : isWide
      ? 'WD'
      : isNoBall
        ? 'NB'
        : event.extraType === 'bye'
          ? `${runs}B`
          : event.extraType === 'leg_bye'
            ? `${runs}LB`
            : event.isBoundarySix
              ? '6'
              : event.isBoundaryFour
                ? '4'
                : String(runs);

  if (typeof event.pitchX === 'number' && typeof event.pitchZ === 'number') {
    const prevId = next.pitchHistory.length > 0 ? next.pitchHistory[next.pitchHistory.length - 1].id : 0;
    const marker: PitchDeliveryMarker = {
      id: prevId + 1,
      pitchX: clamp(event.pitchX, -1.5, 1.5),
      pitchZ: clamp(event.pitchZ, -3.0, 10.06),
      runs: totalBallRuns,
      category,
      deliveryType: event.deliveryType ?? 'fast',
      speedKmh: Math.round(event.speedKmh ?? 135),
      label: markerLabel,
    };
    next.pitchHistory.push(marker);
    if (next.pitchHistory.length > 36) {
      next.pitchHistory.shift();
    }
  }

  const strikerIdx = clamp(next.strikerSlot - 1, 0, next.batters.length - 1);
  const strikerStat = next.batters[strikerIdx];
  if (strikerStat) {
    strikerStat.didBat = true;
  }

  // Wagon wheel shot telemetry
  if (
    typeof event.shotAngleDeg === 'number' &&
    typeof event.shotDistanceM === 'number' &&
    event.shotDistanceM > 0.5 &&
    strikerStat
  ) {
    const prevWagonId = next.wagonWheel.length > 0 ? next.wagonWheel[next.wagonWheel.length - 1].id : 0;
    next.wagonWheel.push({
      id: prevWagonId + 1,
      angleDeg: event.shotAngleDeg,
      distanceM: Math.min(72, Math.max(2, event.shotDistanceM)),
      runs: batRuns,
      isFour: Boolean(event.isBoundaryFour),
      isSix: Boolean(event.isBoundarySix),
      isWicket: event.isWicket,
      batterName: strikerStat.playerName,
    });
  }

  next.runs += totalBallRuns;
  next.currentOverRuns += totalBallRuns;
  if (isWide || isNoBall) next.currentOverHasExtra = true;
  next.bowlerRunsConceded = updatedSpell.runs;
  next.bowlerWickets = updatedSpell.wickets;
  next.bowlerLegalBalls = updatedSpell.legalBalls;

  // Update active partnership runs
  const activePartnership = next.partnerships[next.partnerships.length - 1];
  if (activePartnership && strikerStat) {
    activePartnership.runs += totalBallRuns;
    if (!isWide && !isNoBall) activePartnership.balls += 1;
    if (batRuns > 0) {
      if (strikerStat.playerName === activePartnership.batter1Name) {
        activePartnership.batter1Runs += batRuns;
      } else {
        activePartnership.batter2Runs += batRuns;
      }
    }
  }

  // Wide or No-Ball does not consume a legal delivery
  if (isWide || isNoBall) {
    if (isWide) next.wides += 1;
    if (isNoBall && strikerStat) {
      strikerStat.balls += 1;
      strikerStat.runs += batRuns;
      next.strikerBalls += 1;
      next.strikerRuns += batRuns;
      if (event.isBoundaryFour) {
        strikerStat.fours += 1;
        next.fours += 1;
      }
      if (event.isBoundarySix) {
        strikerStat.sixes += 1;
        next.sixes += 1;
      }
    }
    const evText = isWide ? 'WD' : batRuns > 0 ? `${batRuns}NB` : 'NB';
    next.currentOverEvents.push(evText);
    next.recentBalls.push(evText);
    if (next.recentBalls.length > 12) next.recentBalls.shift();
    return next;
  }

  next.legalBalls += 1;
  next.strikerBalls += 1;
  if (strikerStat) {
    strikerStat.balls += 1;
  }

  if (totalBallRuns === 0 && !event.isWicket) {
    next.dotBalls += 1;
    next.runDistribution[0] += 1;
  } else if (batRuns === 1 || batRuns === 2 || batRuns === 3 || batRuns === 4 || batRuns === 6) {
    next.runDistribution[batRuns] += 1;
  } else if (batRuns === 0 && extraRunsFromExtras > 0) {
    next.runDistribution[0] += 1;
  }

  if (event.isWicket) {
    next.wickets += 1;
    next.currentOverWickets += 1;
    next.currentOverEvents.push('W');
    next.recentBalls.push('W');

    if (strikerStat) {
      strikerStat.isOut = true;
      if (dismissalKind === 'caught') {
        strikerStat.dismissalText = `c ${resolvedFielderName ?? 'Fielder'} b ${bowlerName}`;
      } else if (dismissalKind === 'lbw') {
        strikerStat.dismissalText = `lbw b ${bowlerName}`;
      } else if (dismissalKind === 'stumped') {
        strikerStat.dismissalText = `st ${resolvedFielderName ?? 'Keeper'} b ${bowlerName}`;
      } else if (dismissalKind === 'run_out') {
        strikerStat.dismissalText = `run out (${resolvedFielderName ?? 'Fielder'})`;
      } else {
        strikerStat.dismissalText = `b ${bowlerName}`;
      }

      next.fallOfWickets.push({
        wicketNumber: next.wickets,
        runs: next.runs,
        oversText: formatOvers(next.legalBalls),
        batterName: strikerStat.playerName,
        dismissalText: strikerStat.dismissalText,
      });
    }

    if (activePartnership) {
      activePartnership.isCurrent = false;
    }

    // New batter comes in at striker end
    next.strikerSlot = Math.min(11, Math.max(next.strikerSlot, next.nonStrikerSlot) + 1);
    next.strikerRuns = 0;
    next.strikerBalls = 0;

    if (next.wickets < 10) {
      const nextStrikerIdx = clamp(next.strikerSlot - 1, 0, next.batters.length - 1);
      const nextNonStrikerIdx = clamp(next.nonStrikerSlot - 1, 0, next.batters.length - 1);
      const nextStrikerStat = next.batters[nextStrikerIdx];
      if (nextStrikerStat) {
        nextStrikerStat.didBat = true;
        nextStrikerStat.dismissalText = 'not out';
      }
      next.partnerships.push({
        wicketNumber: next.wickets + 1,
        batter1Name: next.batters[nextStrikerIdx]?.playerName ?? 'Batter',
        batter2Name: next.batters[nextNonStrikerIdx]?.playerName ?? 'Partner',
        batter1Runs: 0,
        batter2Runs: 0,
        runs: 0,
        balls: 0,
        isFirstWicket: false,
        isCurrent: true,
      });
    }
  } else {
    next.strikerRuns += batRuns;
    if (strikerStat) {
      strikerStat.runs += batRuns;
      if (batRuns === 0) {
        strikerStat.dotBalls = (strikerStat.dotBalls ?? 0) + 1;
      }
      if (event.isBoundaryFour) strikerStat.fours += 1;
      if (event.isBoundarySix) strikerStat.sixes += 1;
    }
    if (event.isBoundaryFour) next.fours += 1;
    if (event.isBoundarySix) next.sixes += 1;

    const label =
      event.extraType === 'bye'
        ? `${runs}B`
        : event.extraType === 'leg_bye'
          ? `${runs}LB`
          : event.isBoundarySix
            ? '6'
            : event.isBoundaryFour
              ? '4'
              : String(runs);
    next.currentOverEvents.push(label);
    next.recentBalls.push(label);

    // Rotate strike on odd runs
    if (runs % 2 === 1) {
      const tmpSlot = next.strikerSlot;
      const tmpR = next.strikerRuns;
      const tmpB = next.strikerBalls;
      next.strikerSlot = next.nonStrikerSlot;
      next.strikerRuns = next.nonStrikerRuns;
      next.strikerBalls = next.nonStrikerBalls;
      next.nonStrikerSlot = tmpSlot;
      next.nonStrikerRuns = tmpR;
      next.nonStrikerBalls = tmpB;
    }
  }

  if (next.recentBalls.length > 12) {
    next.recentBalls.shift();
  }

  // Rotate strike, detect maiden over, record over summary, and switch active bowler spell at end of 6 legal balls
  if (next.legalBalls % 6 === 0) {
    if (next.currentOverRuns === 0 && !next.currentOverHasExtra) {
      bowlerStat.maidens += 1;
      next.bowlers[activeBowlerIdx] = bowlerStat;
    }

    const rrrStr = calculateRequiredRate(
      event.targetRuns ?? null,
      next.runs,
      next.legalBalls,
      next.oversLimit,
    );
    const parsedRrr = rrrStr && rrrStr !== '—' ? Number(rrrStr) : null;

    next.overSummaries.push({
      overNumber: next.legalBalls / 6,
      runs: next.currentOverRuns,
      wickets: next.currentOverWickets,
      cumulativeRuns: next.runs,
      requiredRunRate: Number.isFinite(parsedRrr) ? parsedRrr : null,
    });

    next.currentOverRuns = 0;
    next.currentOverWickets = 0;
    next.currentOverHasExtra = false;

    const tmpSlot = next.strikerSlot;
    const tmpR = next.strikerRuns;
    const tmpB = next.strikerBalls;
    next.strikerSlot = next.nonStrikerSlot;
    next.strikerRuns = next.nonStrikerRuns;
    next.strikerBalls = next.nonStrikerBalls;
    next.nonStrikerSlot = tmpSlot;
    next.nonStrikerRuns = tmpR;
    next.nonStrikerBalls = tmpB;
    next.currentOverEvents = [];

    const nextBowlerIdx = getActiveBowlerIndex(next.legalBalls, next.oversLimit);
    const nextSpell = next.bowlerSpells[nextBowlerIdx] ?? { runs: 0, wickets: 0, legalBalls: 0 };
    next.bowlerRunsConceded = nextSpell.runs;
    next.bowlerWickets = nextSpell.wickets;
    next.bowlerLegalBalls = nextSpell.legalBalls;
  }

  return next;
}

export function isInningsComplete(
  innings: InningsState,
  targetRuns: number | null,
  unlimitedPractice = false,
): boolean {
  if (unlimitedPractice) return false;
  if (targetRuns !== null && innings.runs >= targetRuns) return true;
  if (innings.wickets >= 10) return true;
  if (innings.legalBalls >= innings.oversLimit * 6) return true;
  return false;
}

export function createFielders(): FielderState[] {
  // Standard balanced T20 attacking/ring field (1 keeper, 1 bowler, 9 outfielders)
  const positions: Array<{ id: string; name: string; role: FielderState['role']; x: number; z: number }> = [
    { id: 'wk', name: 'Keeper', role: 'keeper', x: 0.15, z: 12.2 },
    { id: 'bwl', name: 'Bowler', role: 'bowler', x: -0.45, z: -10.4 },
    { id: 'slip', name: 'First Slip', role: 'fielder', x: 2.2, z: 12.6 },
    { id: 'third', name: 'Third Man', role: 'fielder', x: 24, z: 42 },
    { id: 'point', name: 'Point', role: 'fielder', x: 26, z: 4 },
    { id: 'cover', name: 'Extra Cover', role: 'fielder', x: 22, z: -18 },
    { id: 'midoff', name: 'Mid-Off', role: 'fielder', x: 9, z: -32 },
    { id: 'midon', name: 'Mid-On', role: 'fielder', x: -10, z: -31 },
    { id: 'midwkt', name: 'Deep Midwicket', role: 'fielder', x: -38, z: -18 },
    { id: 'sqleg', name: 'Square Leg', role: 'fielder', x: -29, z: 8 },
    { id: 'fine', name: 'Fine Leg', role: 'fielder', x: -24, z: 40 },
  ];

  return positions.map((p) => ({
    id: p.id,
    name: p.name,
    role: p.role,
    homePos: { x: p.x, y: 0, z: p.z },
    pos: { x: p.x, y: 0, z: p.z },
    vel: { x: 0, y: 0, z: 0 },
    hasBall: p.role === 'bowler',
    diving: false,
  }));
}

export function stepFielders(
  fielders: FielderState[],
  ball: BallPhysicsState,
  dt: number,
): { interceptedBy: FielderState | null; caughtInAir: boolean } {
  let interceptedBy: FielderState | null = null;
  let caughtInAir = false;

  if (!ball.hitByBat || !ball.active || ball.hitBoundary > 0) {
    // Return fielders gently to home positions
    for (const f of fielders) {
      f.diving = false;
      const dx = f.homePos.x - f.pos.x;
      const dz = f.homePos.z - f.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.1) {
        const step = Math.min(dist, 4.5 * dt);
        f.pos.x += (dx / dist) * step;
        f.pos.z += (dz / dist) * step;
      }
    }
    return { interceptedBy, caughtInAir };
  }

  // Predict where ball will be 0.35s ahead for interception
  const targetX = clamp(ball.pos.x + ball.vel.x * 0.32, -65, 65);
  const targetZ = clamp(ball.pos.z + ball.vel.z * 0.32, -65, 65);

  // Pick nearest 2 fielders to chase, others hold shape
  const sorted = [...fielders].sort((a, b) => {
    const da = Math.hypot(a.pos.x - targetX, a.pos.z - targetZ);
    const db = Math.hypot(b.pos.x - targetX, b.pos.z - targetZ);
    return da - db;
  });

  const chasers = new Set([sorted[0]?.id, sorted[1]?.id]);

  for (const f of fielders) {
    if (chasers.has(f.id)) {
      const dx = ball.pos.x - f.pos.x;
      const dz = ball.pos.z - f.pos.z;
      const distToBall = Math.hypot(dx, dz);
      const maxSpeed = f.role === 'bowler' ? 4.4 : f.role === 'keeper' ? 6.5 : 8.1;

      if (distToBall > 0.08) {
        const move = Math.min(distToBall, maxSpeed * dt);
        f.vel.x = (dx / distToBall) * maxSpeed;
        f.vel.z = (dz / distToBall) * maxSpeed;
        f.pos.x += (dx / distToBall) * move;
        f.pos.z += (dz / distToBall) * move;
      }

      const catchRadius = f.role === 'keeper' ? 1.25 : f.role === 'bowler' ? 0.72 : 1.42;
      const canCatchHeight = ball.pos.y <= 2.15;

      // Require realistic reaction travel time before a fielder or bowler can grab a struck ball
      const travelReady =
        f.role === 'keeper'
          ? ball.age > 0.06
          : f.role === 'bowler'
            ? ball.age > 0.36
            : ball.age > 0.22;

      if (travelReady && distToBall <= catchRadius && canCatchHeight) {
        if (ball.bounces === 0 && ball.pos.y > 0.18 && ball.pos.y <= 2.15) {
          caughtInAir = true;
          interceptedBy = f;
          f.hasBall = true;
          ball.caughtInAir = true;
          ball.active = false;
          return { interceptedBy, caughtInAir };
        }
        if (ball.bounces >= 1 || ball.pos.y <= 0.18) {
          interceptedBy = f;
          f.hasBall = true;
          ball.active = false;
          return { interceptedBy, caughtInAir: false };
        }
      }
    } else {
      f.vel.x = 0;
      f.vel.z = 0;
    }
  }

  return { interceptedBy, caughtInAir };
}

export function estimateRunsFromFielding(ball: BallPhysicsState, interceptedBy: FielderState | null): number {
  if (ball.hitBoundary === 6) return 6;
  if (ball.hitBoundary === 4) return 4;
  if (ball.caughtInAir || ball.hitStumps) return 0;

  const distFromPitch = Math.hypot(ball.pos.x, ball.pos.z - PITCH_CONSTANTS.batterStumpsZ * 0.3);
  if (distFromPitch < 8) return 0;
  if (distFromPitch < 22) return interceptedBy ? 1 : 2;
  if (distFromPitch < 42) return 2;
  return 3;
}

export function chooseAiDelivery(
  overBallIndex: number,
  targetRuns: number | null,
  currentRuns: number,
  dda?: DynamicDifficultySnapshot,
): DeliveryConfig {
  const smartness = dda?.aiDeliverySmartness ?? 0.5;
  const paceFactor = dda?.aiPaceFactor ?? 1.0;
  const movementFactor = dda?.aiMovementFactor ?? 1.0;

  // Lower DDA tiers stick more to predictable seam/spin lines; higher tiers mix yorkers & bouncers actively
  const types: DeliveryType[] =
    smartness < 0.32
      ? ['fast', 'inswing', 'offspin', 'fast', 'outswing', 'legspin']
      : ['fast', 'inswing', 'outswing', 'offspin', 'legspin', 'yorker', 'bouncer'];
  const idx = (overBallIndex * 3 + (currentRuns % 5)) % types.length;
  let type: DeliveryType = types[idx];

  // Pressure yorker at death when defending tight target (scaled by smartness)
  if (
    targetRuns !== null &&
    targetRuns - currentRuns <= 12 &&
    overBallIndex >= 4 &&
    smartness >= 0.35
  ) {
    type = 'yorker';
  }

  const presets: Record<DeliveryType, Omit<DeliveryConfig, 'type'>> = {
    fast: { targetX: 0.14, targetZ: 4.4, paceKmh: 136, swingAccel: 0.3, spinImpulseX: 0.3, releaseX: 0.42 },
    inswing: { targetX: 0.26, targetZ: 5.0, paceKmh: 131, swingAccel: -2.6, spinImpulseX: -0.45, releaseX: 0.45 },
    outswing: { targetX: -0.06, targetZ: 4.8, paceKmh: 130, swingAccel: 2.6, spinImpulseX: 0.5, releaseX: 0.45 },
    offspin: { targetX: 0.3, targetZ: 6.1, paceKmh: 85, swingAccel: 0.25, spinImpulseX: -3.0, releaseX: -0.45 },
    legspin: { targetX: -0.26, targetZ: 6.2, paceKmh: 82, swingAccel: -0.35, spinImpulseX: 3.2, releaseX: 0.45 },
    yorker: { targetX: 0.03, targetZ: 8.4, paceKmh: 139, swingAccel: -0.8, spinImpulseX: 0.2, releaseX: 0.38 },
    bouncer: { targetX: 0.08, targetZ: -0.7, paceKmh: 134, swingAccel: 0.2, spinImpulseX: 0.2, releaseX: 0.44 },
  };

  const base = presets[type];
  return {
    type,
    targetX: base.targetX,
    targetZ: base.targetZ,
    paceKmh: clamp(Math.round(base.paceKmh * paceFactor), 72, 152),
    swingAccel: Number((base.swingAccel * movementFactor).toFixed(2)),
    spinImpulseX: Number((base.spinImpulseX * movementFactor).toFixed(2)),
    releaseX: base.releaseX,
  };
}

export function chooseAiShot(
  ball: BallPhysicsState,
  difficultyRating = 85,
  context?: {
    delivery?: DeliveryConfig;
    bounceZ?: number | null;
    ballIndex?: number;
    aggressionScale?: number;
  },
): ShotInput {
  const effectiveBounceZ = context?.bounceZ ?? context?.delivery?.targetZ ?? 5.2;
  const deliveryType = context?.delivery?.type;
  const ballIdx = context?.ballIndex ?? 0;
  const aggression = context?.aggressionScale ?? 1.0;

  // Deterministic pseudo-random values in [0, 1) that vary cleanly per ball and delivery geometry
  const hashA = Math.abs(Math.sin(ballIdx * 12.9898 + ball.pos.x * 78.233 + effectiveBounceZ * 37.719));
  const u1 = (hashA * 43758.5453) % 1;
  const u2 = (hashA * 19341.123) % 1;
  const signedRand = u1 * 2 - 1; // [-1, +1)

  // Compute delivery threat so good bowling (yorkers, bouncers, swing, spin, outside-off corridor) pressures AI
  const isYorker = effectiveBounceZ >= 7.6 || deliveryType === 'yorker';
  const isBouncer = effectiveBounceZ <= 1.2 || deliveryType === 'bouncer';
  const swingThreat = Math.abs(ball.swingAccel) >= 2.0 ? 0.075 : 0;
  const spinThreat = Math.abs(ball.spinImpulseX) >= 2.5 ? 0.075 : 0;
  const corridorThreat = Math.abs(ball.pos.x) >= 0.32 && Math.abs(ball.pos.x) <= 0.85 ? 0.055 : 0;
  const lengthThreat = isYorker ? 0.125 : isBouncer ? 0.105 : 0;

  // Base timing spread scaled by calibrated team rating and delivery threat
  const ratingEase = clamp((100 - difficultyRating) / 100, 0.04, 0.36);
  const maxSpread = clamp(0.11 + ratingEase * 0.55 + lengthThreat + swingThreat + spinThreat + corridorThreat, 0.14, 0.40);

  const timingOffsetSec = signedRand * maxSpread;

  // Aim toward reasonable cricket zones
  const rawSide =
    ball.pos.x > 0.12
      ? 24 + u2 * 48
      : ball.pos.x < -0.12
        ? -26 - u2 * 48
        : (u2 > 0.5 ? 1 : -1) * (10 + u2 * 28);

  // Only loft half-volleys / slot deliveries (bounceZ 4.3..7.4) scaled by DDA aggression
  const isSlotLength = effectiveBounceZ >= 4.3 && effectiveBounceZ <= 7.4 && !isYorker && !isBouncer;
  const slotThreshold = clamp(0.68 / aggression, 0.48, 0.88);
  const toughThreshold = clamp(0.92 / aggression, 0.82, 0.98);
  const lofted = isSlotLength && Math.abs(ball.pos.x) < 0.36 ? u2 > slotThreshold : u2 > toughThreshold;

  return {
    directionDeg: rawSide,
    lofted,
    footwork: effectiveBounceZ > 3.2 ? 'front' : 'back',
    timingOffsetSec,
  };
}

function resolveAiFixture(match: TournamentMatch, marginRuns = 11): string {
  const tA = getTeamById(match.teamAId);
  const tB = getTeamById(match.teamBId);
  const winner = tA.rating >= tB.rating ? tA : tB;
  match.winnerId = winner.id;
  match.summary = `${winner.shortName} won by ${marginRuns} runs`;
  return winner.id;
}

export function createTournamentState(
  playerTeamId: string,
  format: TournamentFormat = 'knockout4',
  preferredOpponentId?: string,
): TournamentState {
  const baseOthers = TEAMS.filter((t) => t.id !== playerTeamId);
  const preferred =
    preferredOpponentId && preferredOpponentId !== playerTeamId
      ? baseOthers.find((t) => t.id === preferredOpponentId)
      : undefined;
  const others = preferred
    ? [preferred, ...baseOthers.filter((t) => t.id !== preferred.id)]
    : baseOthers;

  if (format === 'knockout8') {
    const matches: TournamentMatch[] = [
      { id: 'qf1', round: 'Quarter-Final 1', teamAId: playerTeamId, teamBId: others[0].id, winnerId: null, summary: null },
      { id: 'qf2', round: 'Quarter-Final 2', teamAId: others[1].id, teamBId: others[2].id, winnerId: null, summary: null },
      { id: 'qf3', round: 'Quarter-Final 3', teamAId: others[3].id, teamBId: others[4].id, winnerId: null, summary: null },
      { id: 'qf4', round: 'Quarter-Final 4', teamAId: others[5].id, teamBId: others[6].id, winnerId: null, summary: null },
      { id: 'sf1', round: 'Semi-Final 1', teamAId: '', teamBId: '', winnerId: null, summary: null },
      { id: 'sf2', round: 'Semi-Final 2', teamAId: '', teamBId: '', winnerId: null, summary: null },
      { id: 'final', round: 'Final', teamAId: '', teamBId: '', winnerId: null, summary: null },
    ];
    return { format, playerTeamId, matches, currentMatchIndex: 0, championId: null };
  }

  if (format === 'tri_series') {
    const matches: TournamentMatch[] = [
      { id: 'tri1', round: 'Match 1', teamAId: playerTeamId, teamBId: others[0].id, winnerId: null, summary: null },
      { id: 'tri2', round: 'Match 2', teamAId: others[0].id, teamBId: others[1].id, winnerId: null, summary: null },
      { id: 'tri3', round: 'Match 3', teamAId: playerTeamId, teamBId: others[1].id, winnerId: null, summary: null },
      { id: 'final', round: 'Final', teamAId: '', teamBId: '', winnerId: null, summary: null },
    ];
    return { format, playerTeamId, matches, currentMatchIndex: 0, championId: null };
  }

  if (format === 'super_league') {
    const matches: TournamentMatch[] = [
      { id: 'lg1', round: 'League Match 1', teamAId: playerTeamId, teamBId: others[0].id, winnerId: null, summary: null },
      { id: 'lg2', round: 'League Match 2', teamAId: others[1].id, teamBId: others[2].id, winnerId: null, summary: null },
      { id: 'lg3', round: 'League Match 3', teamAId: playerTeamId, teamBId: others[1].id, winnerId: null, summary: null },
      { id: 'lg4', round: 'League Match 4', teamAId: others[0].id, teamBId: others[2].id, winnerId: null, summary: null },
      { id: 'final', round: 'Final', teamAId: '', teamBId: '', winnerId: null, summary: null },
    ];
    return { format, playerTeamId, matches, currentMatchIndex: 0, championId: null };
  }

  const matches: TournamentMatch[] = [
    {
      id: 'sf1',
      round: 'Semi-Final 1',
      teamAId: playerTeamId,
      teamBId: others[0].id,
      winnerId: null,
      summary: null,
    },
    {
      id: 'sf2',
      round: 'Semi-Final 2',
      teamAId: others[1].id,
      teamBId: others[2].id,
      winnerId: null,
      summary: null,
    },
    {
      id: 'final',
      round: 'Final',
      teamAId: '',
      teamBId: '',
      winnerId: null,
      summary: null,
    },
  ];
  return {
    format: 'knockout4',
    playerTeamId,
    matches,
    currentMatchIndex: 0,
    championId: null,
  };
}

export function advanceTournamentAfterPlayerMatch(
  tournament: TournamentState,
  playerWon: boolean,
  summaryText: string,
): TournamentState {
  const matches = tournament.matches.map((m) => ({ ...m }));
  const current = matches[tournament.currentMatchIndex];
  if (!current) return tournament;

  const opponentId = current.teamAId === tournament.playerTeamId ? current.teamBId : current.teamAId;
  current.winnerId = playerWon ? tournament.playerTeamId : opponentId;
  current.summary = summaryText;

  if (current.round === 'Final') {
    return {
      ...tournament,
      matches,
      championId: current.winnerId,
    };
  }

  if (tournament.format === 'knockout8') {
    if (current.id === 'qf1') {
      const qf2W = resolveAiFixture(matches[1], 9);
      const qf3W = resolveAiFixture(matches[2], 14);
      const qf4W = resolveAiFixture(matches[3], 6);

      matches[4].teamAId = current.winnerId;
      matches[4].teamBId = qf2W;
      matches[5].teamAId = qf3W;
      matches[5].teamBId = qf4W;

      if (!playerWon) {
        const sf1W = resolveAiFixture(matches[4], 12);
        const sf2W = resolveAiFixture(matches[5], 8);
        matches[6].teamAId = sf1W;
        matches[6].teamBId = sf2W;
        const champId = resolveAiFixture(matches[6], 5);
        return { ...tournament, matches, currentMatchIndex: 0, championId: champId };
      }

      return { ...tournament, matches, currentMatchIndex: 4, championId: null };
    }

    if (current.id === 'sf1') {
      const sf2W = resolveAiFixture(matches[5], 10);
      matches[6].teamAId = current.winnerId;
      matches[6].teamBId = sf2W;
      if (!playerWon) {
        const champId = resolveAiFixture(matches[6], 7);
        return { ...tournament, matches, currentMatchIndex: 4, championId: champId };
      }
      return { ...tournament, matches, currentMatchIndex: 6, championId: null };
    }
  }

  if (tournament.format === 'tri_series') {
    if (current.id === 'tri1') {
      resolveAiFixture(matches[1], 13);
      return { ...tournament, matches, currentMatchIndex: 2, championId: null };
    }
    if (current.id === 'tri3') {
      const playerWins =
        (matches[0].winnerId === tournament.playerTeamId ? 1 : 0) +
        (matches[2].winnerId === tournament.playerTeamId ? 1 : 0);
      const rivals = [matches[1].teamAId, matches[1].teamBId].sort(
        (a, b) => getTeamById(b).rating - getTeamById(a).rating,
      );
      if (playerWins === 0) {
        matches[3].teamAId = rivals[0];
        matches[3].teamBId = rivals[1];
        const champId = resolveAiFixture(matches[3], 9);
        return { ...tournament, matches, currentMatchIndex: 2, championId: champId };
      }
      const bestRival = matches[1].winnerId ?? rivals[0];
      matches[3].teamAId = tournament.playerTeamId;
      matches[3].teamBId = bestRival;
      return { ...tournament, matches, currentMatchIndex: 3, championId: null };
    }
  }

  if (tournament.format === 'super_league') {
    if (current.id === 'lg1') {
      resolveAiFixture(matches[1], 12);
      return { ...tournament, matches, currentMatchIndex: 2, championId: null };
    }
    if (current.id === 'lg3') {
      resolveAiFixture(matches[3], 15);
      const playerWins =
        (matches[0].winnerId === tournament.playerTeamId ? 1 : 0) +
        (matches[2].winnerId === tournament.playerTeamId ? 1 : 0);
      const pool = [matches[0].teamBId, matches[1].teamAId, matches[1].teamBId].sort(
        (a, b) => getTeamById(b).rating - getTeamById(a).rating,
      );
      if (playerWins === 0) {
        matches[4].teamAId = pool[0];
        matches[4].teamBId = pool[1];
        const champId = resolveAiFixture(matches[4], 6);
        return { ...tournament, matches, currentMatchIndex: 2, championId: champId };
      }
      matches[4].teamAId = tournament.playerTeamId;
      matches[4].teamBId = pool[0];
      return { ...tournament, matches, currentMatchIndex: 4, championId: null };
    }
  }

  // Default 4-Team Knockout
  if (current.round === 'Semi-Final 1') {
    const sf2W = resolveAiFixture(matches[1], 14);
    matches[2].teamAId = current.winnerId;
    matches[2].teamBId = sf2W;

    return {
      ...tournament,
      matches,
      currentMatchIndex: playerWon ? 2 : 0,
      championId: playerWon ? null : sf2W,
    };
  }

  return tournament;
}
