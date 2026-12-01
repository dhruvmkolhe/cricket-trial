import {
  TEAMS,
  calculateEconomyRate,
  calculateStrikeRate,
  formatOvers,
  getTeamById,
  getTeamRoster,
} from './rules';
import {
  computeBowlingAverage,
  computeBowlingStrikeRate,
  makeCareerKey,
} from './stats';
import type {
  CareerStatsMap,
  InningsState,
  MatchPlayerDatabase,
  MatchPlayerRecord,
  PlayerDatabaseFilterOptions,
  PlayerProfileMeta,
  SquadRole,
} from './types';

const PLAYER_DB_STORAGE_KEY = 'wicket_willow_match_player_db_v1';

const BOWLING_STYLE_BY_POOL_INDEX = [
  'Right-arm Fast',
  'Left-arm Seam',
  'Right-arm Off Spin',
  'Right-arm Leg Spin',
] as const;

const JERSEY_NUMBERS = [7, 18, 45, 9, 33, 12, 24, 5, 19, 11, 27] as const;

export function makePlayerId(teamId: string, playerName: string): string {
  const slug = playerName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${teamId}::${slug}`;
}

export function getTeamPlayerCatalog(teamId: string): PlayerProfileMeta[] {
  const team = getTeamById(teamId);
  const roster = getTeamRoster(team.id);
  const bowlerSet = new Set(roster.bowlers);

  return roster.batters.map((playerName, idx) => {
    const slot = idx + 1;
    const bowlerPoolIdx = roster.bowlers.indexOf(playerName);
    const isBowler = bowlerSet.has(playerName);

    let squadRole: SquadRole = 'Batter';
    if (idx === 1) {
      squadRole = 'Wicketkeeper';
    } else if (isBowler && idx <= 6) {
      squadRole = 'All-Rounder';
    } else if (isBowler) {
      squadRole = 'Bowler';
    }

    const battingStyle: 'RHB' | 'LHB' = idx % 3 === 1 ? 'LHB' : 'RHB';
    const bowlingStyle =
      bowlerPoolIdx >= 0
        ? BOWLING_STYLE_BY_POOL_INDEX[bowlerPoolIdx % BOWLING_STYLE_BY_POOL_INDEX.length]
        : '—';

    return {
      id: makePlayerId(team.id, playerName),
      playerName,
      teamId: team.id,
      teamName: team.name,
      teamShortName: team.shortName,
      teamColor: team.primaryColor,
      jerseyNumber: JERSEY_NUMBERS[idx % JERSEY_NUMBERS.length],
      battingSlot: slot,
      squadRole,
      battingStyle,
      bowlingStyle,
    };
  });
}

export function getPlayerProfileCatalog(teamId?: string): PlayerProfileMeta[] {
  if (teamId) {
    return getTeamPlayerCatalog(teamId);
  }
  return TEAMS.flatMap((team) => getTeamPlayerCatalog(team.id));
}

function createEmptyMatchRecord(meta: PlayerProfileMeta, career: CareerStatsMap): MatchPlayerRecord {
  const cRec = career[makeCareerKey(meta.teamId, meta.playerName)] ?? null;
  return {
    ...meta,
    batting: {
      inningsPlayed: 0,
      didBat: false,
      isOut: false,
      dismissalText: 'yet to bat',
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      boundaries: 0,
      boundaryRuns: 0,
      boundaryPct: '0.0',
      dotBalls: 0,
      strikeRate: 0,
      strikeRateText: '0.0',
    },
    bowling: {
      didBowl: false,
      legalBalls: 0,
      oversText: '0.0',
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      economy: 0,
      economyText: '0.00',
      bowlingAverageText: '—',
      bowlingStrikeRateText: '—',
      dotBalls: 0,
      foursConceded: 0,
      sixesConceded: 0,
      boundariesConceded: 0,
      wides: 0,
      noBalls: 0,
      hatTricks: 0,
    },
    fielding: {
      catches: 0,
      runOuts: 0,
      stumpings: 0,
      droppedCatches: 0,
    },
    career: cRec,
    hasActivity: false,
  };
}

export function buildMatchPlayerDatabase(params: {
  firstInnings: InningsState | null;
  innings: InningsState;
  careerStats?: CareerStatsMap;
}): MatchPlayerDatabase {
  const { firstInnings, innings, careerStats = {} } = params;
  const teamAId = firstInnings ? firstInnings.battingTeamId : innings.battingTeamId;
  const teamBId = firstInnings ? firstInnings.bowlingTeamId : innings.bowlingTeamId;

  const teamIds = teamAId === teamBId ? [teamAId] : [teamAId, teamBId];
  const byId: Record<string, MatchPlayerRecord> = {};
  const records: MatchPlayerRecord[] = [];

  for (const tid of teamIds) {
    for (const meta of getTeamPlayerCatalog(tid)) {
      const rec = createEmptyMatchRecord(meta, careerStats);
      byId[rec.id] = rec;
      records.push(rec);
    }
  }

  const inningsList: InningsState[] = firstInnings ? [firstInnings, innings] : [innings];

  for (const inn of inningsList) {
    // 1. Aggregate Batting Statistics
    for (const b of inn.batters) {
      const id = makePlayerId(inn.battingTeamId, b.playerName);
      let rec = byId[id];
      if (!rec) {
        const team = getTeamById(inn.battingTeamId);
        rec = createEmptyMatchRecord(
          {
            id,
            playerName: b.playerName,
            teamId: team.id,
            teamName: team.name,
            teamShortName: team.shortName,
            teamColor: team.primaryColor,
            jerseyNumber: b.slot,
            battingSlot: b.slot,
            squadRole: 'Batter',
            battingStyle: 'RHB',
            bowlingStyle: '—',
          },
          careerStats,
        );
        byId[id] = rec;
        records.push(rec);
      }

      if (b.didBat || b.balls > 0 || b.runs > 0) {
        rec.batting.inningsPlayed += 1;
        rec.batting.didBat = true;
        rec.batting.isOut = b.isOut;
        rec.batting.dismissalText = b.dismissalText;
        rec.batting.runs += b.runs;
        rec.batting.balls += b.balls;
        rec.batting.fours += b.fours;
        rec.batting.sixes += b.sixes;
        rec.batting.dotBalls += b.dotBalls ?? 0;
        rec.batting.boundaries = rec.batting.fours + rec.batting.sixes;
        rec.batting.boundaryRuns = rec.batting.fours * 4 + rec.batting.sixes * 6;
        rec.batting.boundaryPct =
          rec.batting.runs > 0
            ? ((rec.batting.boundaryRuns * 100) / rec.batting.runs).toFixed(1)
            : '0.0';
        rec.batting.strikeRate =
          rec.batting.balls > 0 ? (rec.batting.runs * 100) / rec.batting.balls : 0;
        rec.batting.strikeRateText = calculateStrikeRate(rec.batting.runs, rec.batting.balls);
      }
    }

    // 2. Aggregate Bowling Statistics
    for (const bw of Object.values(inn.bowlers)) {
      if (bw.legalBalls === 0 && bw.wides === 0 && bw.noBalls === 0 && bw.runs === 0) {
        continue;
      }
      const id = makePlayerId(inn.bowlingTeamId, bw.playerName);
      let rec = byId[id];
      if (!rec) {
        const team = getTeamById(inn.bowlingTeamId);
        rec = createEmptyMatchRecord(
          {
            id,
            playerName: bw.playerName,
            teamId: team.id,
            teamName: team.name,
            teamShortName: team.shortName,
            teamColor: team.primaryColor,
            jerseyNumber: 90 + bw.bowlerIdx,
            battingSlot: 9 + bw.bowlerIdx,
            squadRole: 'Bowler',
            battingStyle: 'RHB',
            bowlingStyle: BOWLING_STYLE_BY_POOL_INDEX[bw.bowlerIdx % BOWLING_STYLE_BY_POOL_INDEX.length],
          },
          careerStats,
        );
        byId[id] = rec;
        records.push(rec);
      }

      rec.bowling.didBowl = true;
      rec.bowling.legalBalls += bw.legalBalls;
      rec.bowling.oversText = formatOvers(rec.bowling.legalBalls);
      rec.bowling.maidens += bw.maidens;
      rec.bowling.runsConceded += bw.runs;
      rec.bowling.wickets += bw.wickets;
      rec.bowling.dotBalls += bw.dotBalls;
      rec.bowling.foursConceded += bw.foursConceded;
      rec.bowling.sixesConceded += bw.sixesConceded;
      rec.bowling.boundariesConceded =
        rec.bowling.foursConceded + rec.bowling.sixesConceded;
      rec.bowling.wides += bw.wides;
      rec.bowling.noBalls += bw.noBalls;
      rec.bowling.hatTricks += bw.hatTricks;
      rec.bowling.economy =
        rec.bowling.legalBalls > 0
          ? (rec.bowling.runsConceded * 6) / rec.bowling.legalBalls
          : 0;
      rec.bowling.economyText = calculateEconomyRate(
        rec.bowling.runsConceded,
        rec.bowling.legalBalls,
      );
      rec.bowling.bowlingAverageText = computeBowlingAverage(
        rec.bowling.runsConceded,
        rec.bowling.wickets,
      );
      rec.bowling.bowlingStrikeRateText = computeBowlingStrikeRate(
        rec.bowling.legalBalls,
        rec.bowling.wickets,
      );
    }

    // 3. Aggregate Fielding Statistics
    for (const f of Object.values(inn.fielding)) {
      const id = makePlayerId(f.teamId, f.playerName);
      const rec = byId[id];
      if (!rec) continue;
      rec.fielding.catches += f.catches;
      rec.fielding.runOuts += f.runOuts;
      rec.fielding.stumpings += f.stumpings;
      rec.fielding.droppedCatches += f.droppedCatches;
    }
  }

  for (const rec of records) {
    rec.hasActivity =
      rec.batting.balls > 0 ||
      rec.batting.runs > 0 ||
      rec.batting.isOut ||
      rec.bowling.didBowl ||
      rec.fielding.catches > 0 ||
      rec.fielding.runOuts > 0 ||
      rec.fielding.stumpings > 0 ||
      rec.fielding.droppedCatches > 0;
  }

  const battersWithRuns = records.filter((r) => r.batting.didBat && (r.batting.runs > 0 || r.batting.balls > 0));
  const battersWithBoundaries = records.filter((r) => r.batting.boundaries > 0);
  const bowlersWithWickets = records.filter((r) => r.bowling.didBowl && r.bowling.wickets > 0);
  const bowlersWithBalls = records.filter((r) => r.bowling.legalBalls >= 6);
  const economyPool = bowlersWithBalls.length > 0 ? bowlersWithBalls : records.filter((r) => r.bowling.legalBalls > 0);

  const topScorer =
    battersWithRuns.length > 0
      ? [...battersWithRuns].sort(
          (a, b) => b.batting.runs - a.batting.runs || b.batting.strikeRate - a.batting.strikeRate,
        )[0]
      : null;

  const mostBoundaries =
    battersWithBoundaries.length > 0
      ? [...battersWithBoundaries].sort(
          (a, b) =>
            b.batting.boundaries - a.batting.boundaries ||
            b.batting.sixes - a.batting.sixes ||
            b.batting.runs - a.batting.runs,
        )[0]
      : null;

  const topWicketTaker =
    bowlersWithWickets.length > 0
      ? [...bowlersWithWickets].sort(
          (a, b) =>
            b.bowling.wickets - a.bowling.wickets ||
            a.bowling.runsConceded - b.bowling.runsConceded,
        )[0]
      : null;

  const bestEconomy =
    economyPool.length > 0
      ? [...economyPool].sort(
          (a, b) =>
            a.bowling.economy - b.bowling.economy ||
            b.bowling.legalBalls - a.bowling.legalBalls,
        )[0]
      : null;

  return {
    updatedAtIso: new Date().toISOString(),
    matchTeams: [teamAId, teamBId],
    records,
    byId,
    leaders: {
      topScorer,
      mostBoundaries,
      topWicketTaker,
      bestEconomy,
    },
  };
}

export function queryMatchPlayerDatabase(
  db: MatchPlayerDatabase,
  options: PlayerDatabaseFilterOptions = {},
): MatchPlayerRecord[] {
  const search = (options.search ?? '').trim().toLowerCase();
  const teamId = options.teamId ?? 'all';
  const roleFilter = options.roleFilter ?? 'all';
  const sortBy = options.sortBy ?? 'runs';

  const filtered = db.records.filter((rec) => {
    if (teamId !== 'all' && rec.teamId !== teamId) return false;
    if (roleFilter === 'batters' && rec.squadRole !== 'Batter' && rec.squadRole !== 'Wicketkeeper' && !rec.batting.didBat) {
      return false;
    }
    if (roleFilter === 'bowlers' && rec.squadRole !== 'Bowler' && rec.squadRole !== 'All-Rounder' && !rec.bowling.didBowl) {
      return false;
    }
    if (roleFilter === 'active' && !rec.hasActivity && !rec.batting.didBat) {
      return false;
    }
    if (search.length > 0) {
      const hay = `${rec.playerName} ${rec.teamShortName} ${rec.teamName} ${rec.squadRole} ${rec.bowlingStyle}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (sortBy === 'strikeRate') {
      return (
        b.batting.strikeRate - a.batting.strikeRate ||
        b.batting.runs - a.batting.runs ||
        a.battingSlot - b.battingSlot
      );
    }
    if (sortBy === 'boundaries') {
      return (
        b.batting.boundaries - a.batting.boundaries ||
        b.batting.sixes - a.batting.sixes ||
        b.batting.runs - a.batting.runs ||
        a.battingSlot - b.battingSlot
      );
    }
    if (sortBy === 'wickets') {
      return (
        b.bowling.wickets - a.bowling.wickets ||
        a.bowling.economy - b.bowling.economy ||
        Number(b.bowling.didBowl) - Number(a.bowling.didBowl) ||
        a.battingSlot - b.battingSlot
      );
    }
    if (sortBy === 'economy') {
      if (a.bowling.didBowl !== b.bowling.didBowl) {
        return a.bowling.didBowl ? -1 : 1;
      }
      return (
        a.bowling.economy - b.bowling.economy ||
        b.bowling.wickets - a.bowling.wickets ||
        a.battingSlot - b.battingSlot
      );
    }
    // Default: 'runs' (active batters/runs first, then squad order)
    return (
      b.batting.runs - a.batting.runs ||
      Number(b.batting.didBat) - Number(a.batting.didBat) ||
      b.bowling.wickets - a.bowling.wickets ||
      a.battingSlot - b.battingSlot
    );
  });
}

export function saveMatchPlayerDatabase(db: MatchPlayerDatabase): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PLAYER_DB_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota or SSR errors
  }
}

export function loadMatchPlayerDatabase(): MatchPlayerDatabase | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(PLAYER_DB_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MatchPlayerDatabase;
    return parsed && Array.isArray(parsed.records) ? parsed : null;
  } catch {
    return null;
  }
}
