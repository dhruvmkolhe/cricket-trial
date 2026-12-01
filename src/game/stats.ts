import { clamp } from './physics';
import type {
  CareerStatsMap,
  ExtrasBreakdown,
  InningsState,
  PartnershipStats,
  PhaseScoreSplit,
  PlayerCareerStats,
} from './types';

const CAREER_STORAGE_KEY = 'wicket_willow_career_v1';

export function getTotalExtras(extras: ExtrasBreakdown): number {
  return extras.byes + extras.legByes + extras.wides + extras.noBalls + extras.penaltyRuns;
}

export function computeBattingAverage(runs: number, inningsCount: number, notOuts: number): string {
  const dismissals = inningsCount - notOuts;
  if (dismissals <= 0) return runs > 0 ? `${runs.toFixed(2)}*` : '—';
  return (runs / dismissals).toFixed(2);
}

export function computeBowlingAverage(runsConceded: number, wickets: number): string {
  if (wickets <= 0) return '—';
  return (runsConceded / wickets).toFixed(2);
}

export function computeBowlingStrikeRate(legalBalls: number, wickets: number): string {
  if (wickets <= 0) return '—';
  return (legalBalls / wickets).toFixed(1);
}

export function formatBestBowling(wickets: number, runs: number): string {
  if (wickets === 0 && runs === 0) return '—';
  return `${wickets}/${runs}`;
}

export function getHighestPartnership(partnerships: PartnershipStats[]): PartnershipStats | null {
  if (partnerships.length === 0) return null;
  let best = partnerships[0];
  for (const p of partnerships) {
    if (p.runs > best.runs || (p.runs === best.runs && p.balls < best.balls)) {
      best = p;
    }
  }
  return best;
}

export function getFirstWicketPartnership(partnerships: PartnershipStats[]): PartnershipStats | null {
  return partnerships.find((p) => p.isFirstWicket) ?? partnerships[0] ?? null;
}

export function computePartnershipRunRate(p: PartnershipStats): string {
  if (p.balls <= 0) return '0.00';
  return ((p.runs * 6) / p.balls).toFixed(2);
}

export function computeAdvancedPercentages(innings: InningsState): {
  totalBoundaries: number;
  boundaryRuns: number;
  battingRuns: number;
  battingRunPct: string;
  boundaryPct: string;
  dotBallPct: string;
} {
  const totalBoundaries = innings.fours + innings.sixes;
  const boundaryRuns = innings.fours * 4 + innings.sixes * 6;
  const totalExtras = getTotalExtras(innings.extras);
  const battingRuns = Math.max(0, innings.runs - totalExtras);

  const battingRunPct =
    innings.runs > 0 ? ((battingRuns * 100) / innings.runs).toFixed(1) : '0.0';
  const boundaryPct =
    innings.runs > 0 ? ((boundaryRuns * 100) / innings.runs).toFixed(1) : '0.0';
  const dotBallPct =
    innings.legalBalls > 0 ? ((innings.dotBalls * 100) / innings.legalBalls).toFixed(1) : '0.0';

  return {
    totalBoundaries,
    boundaryRuns,
    battingRuns,
    battingRunPct,
    boundaryPct,
    dotBallPct,
  };
}

export function computePhaseSplit(innings: InningsState): PhaseScoreSplit {
  const limit = Math.max(1, innings.oversLimit);
  // Partition overs dynamically across short (2/5/10) and standard (20/50) formats
  const ppEnd = limit <= 2 ? 1 : limit <= 5 ? 2 : Math.max(1, Math.round(limit * 0.3));
  const midEnd = limit <= 2 ? 1 : limit <= 5 ? 4 : Math.max(ppEnd, Math.round(limit * 0.75));

  const pp = { runs: 0, wickets: 0, oversLabel: ppEnd === 1 ? 'Ov 1' : `Ov 1-${ppEnd}` };
  const mid = {
    runs: 0,
    wickets: 0,
    oversLabel: midEnd <= ppEnd ? '—' : midEnd === ppEnd + 1 ? `Ov ${midEnd}` : `Ov ${ppEnd + 1}-${midEnd}`,
  };
  const death = {
    runs: 0,
    wickets: 0,
    oversLabel: limit <= midEnd ? '—' : limit === midEnd + 1 ? `Ov ${limit}` : `Ov ${midEnd + 1}-${limit}`,
  };

  for (const ov of innings.overSummaries) {
    if (ov.overNumber <= ppEnd) {
      pp.runs += ov.runs;
      pp.wickets += ov.wickets;
    } else if (ov.overNumber <= midEnd) {
      mid.runs += ov.runs;
      mid.wickets += ov.wickets;
    } else {
      death.runs += ov.runs;
      death.wickets += ov.wickets;
    }
  }

  // Include active incomplete over in its corresponding phase
  const currentOverNum = Math.floor(innings.legalBalls / 6) + 1;
  const hasPartialOver =
    innings.legalBalls % 6 > 0 || innings.currentOverRuns > 0 || innings.currentOverWickets > 0;
  if (hasPartialOver && currentOverNum <= limit) {
    if (currentOverNum <= ppEnd) {
      pp.runs += innings.currentOverRuns;
      pp.wickets += innings.currentOverWickets;
    } else if (currentOverNum <= midEnd) {
      mid.runs += innings.currentOverRuns;
      mid.wickets += innings.currentOverWickets;
    } else {
      death.runs += innings.currentOverRuns;
      death.wickets += innings.currentOverWickets;
    }
  }

  return { powerplay: pp, middle: mid, death };
}

export function createEmptyCareerRecord(playerName: string, teamId: string): PlayerCareerStats {
  return {
    playerName,
    teamId,
    matches: 0,
    battingInnings: 0,
    runs: 0,
    ballsFaced: 0,
    fours: 0,
    sixes: 0,
    highestScore: 0,
    highestNotOut: false,
    notOuts: 0,
    ducks: 0,
    thirties: 0,
    fifties: 0,
    hundreds: 0,
    bowlingInnings: 0,
    bowlingLegalBalls: 0,
    maidens: 0,
    runsConceded: 0,
    wickets: 0,
    bestBowlingWickets: 0,
    bestBowlingRuns: 0,
    dotBallsBowled: 0,
    foursConceded: 0,
    sixesConceded: 0,
    widesBowled: 0,
    noBallsBowled: 0,
    fiveWicketHauls: 0,
    tenWicketHauls: 0,
    hatTricks: 0,
    catches: 0,
    runOuts: 0,
    stumpings: 0,
    droppedCatches: 0,
    directHitRunOuts: 0,
    assistedRunOuts: 0,
  };
}

export function makeCareerKey(teamId: string, playerName: string): string {
  return `${teamId}::${playerName}`;
}

export function loadCareerStats(): CareerStatsMap {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CareerStatsMap;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveCareerStats(career: CareerStatsMap): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(career));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function resetCareerStats(): CareerStatsMap {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(CAREER_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
  return {};
}

export function commitMatchToCareer(
  existing: CareerStatsMap,
  inningsList: InningsState[],
): CareerStatsMap {
  const next: CareerStatsMap = { ...existing };
  const matchPlayersSeen = new Set<string>();
  const matchBowlerWickets: Record<string, number> = {};

  const ensurePlayer = (teamId: string, playerName: string): PlayerCareerStats => {
    const key = makeCareerKey(teamId, playerName);
    if (!next[key]) {
      next[key] = createEmptyCareerRecord(playerName, teamId);
    } else {
      next[key] = { ...next[key] };
    }
    if (!matchPlayersSeen.has(key)) {
      matchPlayersSeen.add(key);
      next[key].matches += 1;
    }
    return next[key];
  };

  for (const inn of inningsList) {
    for (const b of inn.batters) {
      const rec = ensurePlayer(inn.battingTeamId, b.playerName);
      if (!b.didBat) continue;

      rec.battingInnings += 1;
      rec.runs += b.runs;
      rec.ballsFaced += b.balls;
      rec.fours += b.fours;
      rec.sixes += b.sixes;

      if (!b.isOut) {
        rec.notOuts += 1;
      } else if (b.runs === 0) {
        rec.ducks += 1;
      }

      if (b.runs >= 100) {
        rec.hundreds += 1;
      } else if (b.runs >= 50) {
        rec.fifties += 1;
      } else if (b.runs >= 30) {
        rec.thirties += 1;
      }

      if (
        b.runs > rec.highestScore ||
        (b.runs === rec.highestScore && !b.isOut && rec.highestNotOut === false)
      ) {
        rec.highestScore = b.runs;
        rec.highestNotOut = !b.isOut;
      }
    }

    for (const bw of Object.values(inn.bowlers)) {
      const rec = ensurePlayer(inn.bowlingTeamId, bw.playerName);
      if (bw.legalBalls === 0 && bw.wides === 0 && bw.noBalls === 0 && bw.runs === 0) continue;

      rec.bowlingInnings += 1;
      rec.bowlingLegalBalls += bw.legalBalls;
      rec.maidens += bw.maidens;
      rec.runsConceded += bw.runs;
      rec.wickets += bw.wickets;
      rec.dotBallsBowled += bw.dotBalls;
      rec.foursConceded += bw.foursConceded;
      rec.sixesConceded += bw.sixesConceded;
      rec.widesBowled += bw.wides;
      rec.noBallsBowled += bw.noBalls;
      rec.hatTricks += bw.hatTricks;

      if (bw.wickets >= 5) {
        rec.fiveWicketHauls += 1;
      }

      const key = makeCareerKey(inn.bowlingTeamId, bw.playerName);
      matchBowlerWickets[key] = (matchBowlerWickets[key] ?? 0) + bw.wickets;

      const betterWkts = bw.wickets > rec.bestBowlingWickets;
      const sameWktsLessRuns =
        bw.wickets === rec.bestBowlingWickets &&
        (rec.bestBowlingWickets === 0 && rec.bestBowlingRuns === 0
          ? bw.runs >= 0
          : bw.runs < rec.bestBowlingRuns);

      if (betterWkts || sameWktsLessRuns) {
        rec.bestBowlingWickets = bw.wickets;
        rec.bestBowlingRuns = bw.runs;
      }
    }

    for (const f of Object.values(inn.fielding)) {
      const rec = ensurePlayer(f.teamId, f.playerName);
      rec.catches += f.catches;
      rec.runOuts += f.runOuts;
      rec.stumpings += f.stumpings;
      rec.droppedCatches += f.droppedCatches;
      rec.directHitRunOuts += f.directHitRunOuts;
      rec.assistedRunOuts += f.assistedRunOuts;
    }
  }

  for (const [key, totalMatchWkts] of Object.entries(matchBowlerWickets)) {
    if (totalMatchWkts >= 10 && next[key]) {
      next[key].tenWicketHauls += 1;
    }
  }

  return next;
}

export function clampPercent(num: number): number {
  return clamp(num, 0, 100);
}
