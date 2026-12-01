import {
  calculateEconomyRate,
  calculateRunRate,
  formatOvers,
  getTeamById,
} from './rules';
import {
  computePhaseSplit,
  getHighestPartnership,
  getTotalExtras,
} from './stats';
import type {
  InningsState,
  MatchHudSnapshot,
  MatchPlayerRecord,
  MatchReportData,
  OverSummary,
  PlayerOfTheMatchReport,
  ReportTurningPoint,
} from './types';

function collectOverBars(inn: InningsState): OverSummary[] {
  const list = [...inn.overSummaries];
  const hasPartial =
    inn.legalBalls % 6 > 0 || inn.currentOverRuns > 0 || inn.currentOverWickets > 0;
  if (hasPartial) {
    list.push({
      overNumber: inn.overSummaries.length + 1,
      runs: inn.currentOverRuns,
      wickets: inn.currentOverWickets,
      cumulativeRuns: inn.runs,
      requiredRunRate: null,
    });
  }
  return list;
}

function getInningsTopBatter(inn: InningsState): {
  playerName: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
} | null {
  const candidates = inn.batters.filter((b) => b.didBat && (b.runs > 0 || b.balls > 0));
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort(
    (a, b) => b.runs - a.runs || a.balls - b.balls,
  );
  const top = sorted[0];
  return {
    playerName: top.playerName,
    runs: top.runs,
    balls: top.balls,
    fours: top.fours,
    sixes: top.sixes,
    isOut: top.isOut,
  };
}

function getInningsTopBowler(inn: InningsState): {
  playerName: string;
  wickets: number;
  runs: number;
  legalBalls: number;
} | null {
  const candidates = Object.values(inn.bowlers).filter(
    (b) => b.legalBalls > 0 || b.wides > 0 || b.noBalls > 0 || b.runs > 0,
  );
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort(
    (a, b) => b.wickets - a.wickets || a.runs - b.runs || b.legalBalls - a.legalBalls,
  );
  const top = sorted[0];
  return {
    playerName: top.playerName,
    wickets: top.wickets,
    runs: top.runs,
    legalBalls: top.legalBalls,
  };
}

export function computePlayerOfTheMatch(
  records: MatchPlayerRecord[],
  winnerTeamId: string | null,
): PlayerOfTheMatchReport | null {
  const active = records.filter((r) => r.hasActivity);
  if (active.length === 0) return null;

  let bestRec: MatchPlayerRecord | null = null;
  let bestScore = -Infinity;

  for (const rec of active) {
    let score = 0;

    if (rec.batting.didBat) {
      const r = rec.batting.runs;
      const b = rec.batting.balls;
      score += r * 1.35 + rec.batting.fours * 1.5 + rec.batting.sixes * 3;
      if (r >= 100) score += 45;
      else if (r >= 50) score += 25;
      else if (r >= 30) score += 10;
      if (b >= 6 && rec.batting.strikeRate >= 150) score += 12;
      if (!rec.batting.isOut && r >= 15) score += 5;
    }

    if (rec.bowling.didBowl) {
      const w = rec.bowling.wickets;
      score += w * 28 + rec.bowling.maidens * 12 + rec.bowling.dotBalls * 1.4;
      if (w >= 5) score += 35;
      else if (w >= 3) score += 18;
      if (rec.bowling.legalBalls >= 6) {
        score += Math.max(0, 12 - rec.bowling.economy) * 0.4;
        if (rec.bowling.economy <= 6.5) score += 14;
        else if (rec.bowling.economy >= 12) score -= 5;
      }
    }

    score +=
      rec.fielding.catches * 9 +
      rec.fielding.runOuts * 12 +
      rec.fielding.stumpings * 12;

    if (winnerTeamId && rec.teamId === winnerTeamId) {
      score = (score + 10) * 1.25;
    }

    if (score > bestScore) {
      bestScore = score;
      bestRec = rec;
    }
  }

  if (!bestRec) return null;

  const battingLine = bestRec.batting.didBat
    ? `${bestRec.batting.runs}${bestRec.batting.isOut ? '' : '*'} (${bestRec.batting.balls}b · SR ${bestRec.batting.strikeRateText}${
        bestRec.batting.boundaries > 0
          ? ` · ${bestRec.batting.fours}×4, ${bestRec.batting.sixes}×6`
          : ''
      })`
    : null;

  const bowlingLine = bestRec.bowling.didBowl
    ? `${bestRec.bowling.wickets}/${bestRec.bowling.runsConceded} (${bestRec.bowling.oversText} ov · Econ ${bestRec.bowling.economyText})`
    : null;

  const fieldingParts: string[] = [];
  if (bestRec.fielding.catches > 0) {
    fieldingParts.push(`${bestRec.fielding.catches} catch${bestRec.fielding.catches === 1 ? '' : 'es'}`);
  }
  if (bestRec.fielding.runOuts > 0) {
    fieldingParts.push(`${bestRec.fielding.runOuts} run out${bestRec.fielding.runOuts === 1 ? '' : 's'}`);
  }
  if (bestRec.fielding.stumpings > 0) {
    fieldingParts.push(`${bestRec.fielding.stumpings} stumping${bestRec.fielding.stumpings === 1 ? '' : 's'}`);
  }
  const fieldingLine = fieldingParts.length > 0 ? fieldingParts.join(' · ') : null;

  let citation = `Delivered the defining all-round impact for ${bestRec.teamName}.`;
  if (bestRec.batting.didBat && bestRec.bowling.didBowl && bestRec.batting.runs >= 15 && bestRec.bowling.wickets >= 1) {
    citation = `Controlled both halves of the contest with ${bestRec.batting.runs} runs and ${bestRec.bowling.wickets}/${bestRec.bowling.runsConceded} with the ball.`;
  } else if (bestRec.bowling.wickets >= 2 || (!bestRec.batting.didBat && bestRec.bowling.didBowl)) {
    citation = `Spearheaded the attack with ${bestRec.bowling.wickets}/${bestRec.bowling.runsConceded} at ${bestRec.bowling.economyText} an over to tilt the contest.`;
  } else if (bestRec.batting.didBat) {
    citation = `Anchored the ${bestRec.teamShortName} innings with ${bestRec.batting.runs}${
      bestRec.batting.isOut ? '' : '*'
    } off ${bestRec.batting.balls} balls at a strike rate of ${bestRec.batting.strikeRateText}.`;
  }

  return {
    playerName: bestRec.playerName,
    teamId: bestRec.teamId,
    teamName: bestRec.teamName,
    teamShortName: bestRec.teamShortName,
    squadRole: bestRec.squadRole,
    impactPoints: Math.round(bestScore),
    battingLine,
    bowlingLine,
    fieldingLine,
    citation,
  };
}

function extractTurningPoints(
  snapshot: MatchHudSnapshot,
  inn1: InningsState,
  inn2: InningsState,
): ReportTurningPoint[] {
  const points: ReportTurningPoint[] = [];
  const team1 = getTeamById(inn1.battingTeamId);
  const team2 = getTeamById(inn2.battingTeamId);

  // 1. DRS Reviews (prioritize overturned reversals first)
  const drsEvents = snapshot.turningEvents
    .filter((e) => e.type === 'drs')
    .sort((a, b) => Number(Boolean(b.overturned)) - Number(Boolean(a.overturned)));
  for (const ev of drsEvents.slice(0, 2)) {
    points.push({
      id: ev.id,
      category: 'drs',
      tag: ev.overturned ? 'DRS Overturn' : 'DRS Review',
      meta: `Inn ${ev.inningsNumber} · ${ev.overBallText} ov · ${ev.teamScoreText}`,
      title: ev.title,
      description: ev.detail,
    });
  }

  // 2. Rain Delays & Weather Interruptions
  const rainEvents = snapshot.turningEvents.filter((e) => e.type === 'rain_delay');
  if (rainEvents.length > 0) {
    for (const ev of rainEvents.slice(0, 2)) {
      points.push({
        id: ev.id,
        category: 'rain',
        tag: 'Rain Impact',
        meta: `Inn ${ev.inningsNumber} · ${ev.overBallText} ov · ${ev.teamScoreText}`,
        title: ev.title,
        description: ev.detail,
      });
    }
  } else if (snapshot.weather.rainDelaysCount > 0) {
    points.push({
      id: 'turn-rain-summary',
      category: 'rain',
      tag: 'Rain Impact',
      meta: `${snapshot.weather.rainDelaysCount} stoppage${snapshot.weather.rainDelaysCount === 1 ? '' : 's'} · ${snapshot.weather.label}`,
      title: 'Weather Interruptions Altered Tempo',
      description: `Passing showers paused play and shifted conditions toward ${snapshot.weather.swingMultiplier.toFixed(2)}x air swing and ${snapshot.weather.bounceMultiplier.toFixed(2)}x bounce.`,
    });
  }

  // 3. Momentum Swings (biggest scoring over in the match)
  const inn1Overs = collectOverBars(inn1).map((ov) => ({
    ...ov,
    inningsNumber: 1 as const,
    teamShort: team1.shortName,
  }));
  const inn2Overs = collectOverBars(inn2).map((ov) => ({
    ...ov,
    inningsNumber: 2 as const,
    teamShort: team2.shortName,
  }));
  const allOvers = [...inn1Overs, ...inn2Overs].sort((a, b) => b.runs - a.runs);
  const topOver = allOvers[0];
  if (topOver && topOver.runs >= 8) {
    points.push({
      id: `turn-momentum-ov-${topOver.inningsNumber}-${topOver.overNumber}`,
      category: 'momentum',
      tag: 'Momentum Surge',
      meta: `Inn ${topOver.inningsNumber} · Over ${topOver.overNumber} · ${topOver.teamShort} ${topOver.cumulativeRuns}`,
      title: `${topOver.teamShort} Blasted ${topOver.runs} Runs in Over ${topOver.overNumber}`,
      description: `The decisive acceleration of the ${topOver.inningsNumber === 1 ? '1st' : '2nd'} innings shifted scoreboard pressure${
        topOver.wickets > 0 ? ` despite losing ${topOver.wickets} wicket` : ''
      }.`,
    });
  }

  // 4. Run-Rate Shifts between innings or phases
  const crr1 = Number(calculateRunRate(inn1.runs, inn1.legalBalls));
  const crr2 = Number(calculateRunRate(inn2.runs, inn2.legalBalls));
  const rateGap = Math.abs(crr2 - crr1);
  if (rateGap >= 1.4 && inn1.legalBalls > 0 && inn2.legalBalls > 0) {
    const fasterTeam = crr2 > crr1 ? team2.shortName : team1.shortName;
    points.push({
      id: 'turn-rr-shift',
      category: 'momentum',
      tag: 'Run-Rate Shift',
      meta: `${team1.shortName} ${crr1.toFixed(2)} vs ${team2.shortName} ${crr2.toFixed(2)} rpo`,
      title: `${fasterTeam} Dictated the Scoring Tempo`,
      description: `A ${rateGap.toFixed(2)} runs-per-over swing between innings separated the two batting cards (${crr1.toFixed(2)} rpo vs ${crr2.toFixed(2)} rpo).`,
    });
  } else {
    const phase2 = computePhaseSplit(inn2);
    if (phase2.death.oversLabel !== '—' && (phase2.death.runs >= 10 || phase2.death.wickets >= 2)) {
      points.push({
        id: 'turn-phase-death',
        category: 'momentum',
        tag: 'Run-Rate Shift',
        meta: `Inn 2 · ${phase2.death.oversLabel}`,
        title: `Closing Overs Decided the Chase`,
        description: `${team2.shortName} posted ${phase2.death.runs}/${phase2.death.wickets} in ${phase2.death.oversLabel} under final-overs pressure.`,
      });
    }
  }

  // 5. Multi-wicket collapses OR stand-out partnership
  const multiWicketOver = [...inn1Overs, ...inn2Overs]
    .filter((ov) => ov.wickets >= 2)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  if (multiWicketOver) {
    points.push({
      id: `turn-collapse-${multiWicketOver.inningsNumber}-${multiWicketOver.overNumber}`,
      category: 'collapse',
      tag: 'Wicket Burst',
      meta: `Inn ${multiWicketOver.inningsNumber} · Over ${multiWicketOver.overNumber}`,
      title: `${multiWicketOver.wickets} Wickets Fell in Over ${multiWicketOver.overNumber}`,
      description: `Sudden strikes for just ${multiWicketOver.runs} runs derailed ${multiWicketOver.teamShort}'s batting rhythm.`,
    });
  } else {
    const bestPship1 = getHighestPartnership(inn1.partnerships);
    const bestPship2 = getHighestPartnership(inn2.partnerships);
    const bestPship =
      bestPship2 && (!bestPship1 || bestPship2.runs >= bestPship1.runs)
        ? { ...bestPship2, inningsNumber: 2 as const, teamShort: team2.shortName }
        : bestPship1
          ? { ...bestPship1, inningsNumber: 1 as const, teamShort: team1.shortName }
          : null;
    if (bestPship && bestPship.runs >= 12) {
      points.push({
        id: `turn-pship-${bestPship.inningsNumber}-${bestPship.wicketNumber}`,
        category: 'partnership',
        tag: 'Key Stand',
        meta: `Inn ${bestPship.inningsNumber} · ${bestPship.teamShort} Wkt ${bestPship.wicketNumber}`,
        title: `${bestPship.runs}-Run Stand (${bestPship.balls}b)`,
        description: `${bestPship.batter1Name} (${bestPship.batter1Runs}) and ${bestPship.batter2Name} (${bestPship.batter2Runs}) forged the defining partnership of the innings.`,
      });
    }
  }

  // 6. Milestones (50 / 100 / Hat-trick / 5-Wicket haul)
  const milestoneHl = snapshot.highlights.find((h) => h.category === 'milestone');
  if (milestoneHl) {
    points.push({
      id: `turn-milestone-${milestoneHl.id}`,
      category: 'milestone',
      tag: 'Milestone',
      meta: `Inn ${milestoneHl.inningsNumber} · ${milestoneHl.overBallText} ov`,
      title: milestoneHl.title,
      description: milestoneHl.description,
    });
  }

  return points.slice(0, 6);
}

export function buildMatchReport(snapshot: MatchHudSnapshot): MatchReportData {
  const isComplete =
    snapshot.screen === 'gameover' &&
    snapshot.mode !== 'practice' &&
    snapshot.firstInnings !== null;

  if (!isComplete || !snapshot.firstInnings) {
    const batTeam = snapshot.battingTeam;
    const bowlTeam = snapshot.bowlingTeam;
    const statusLabel =
      snapshot.mode === 'practice'
        ? 'Net Practice Session'
        : `${snapshot.inningsNumber === 1 ? '1st' : '2nd'} Innings · ${batTeam.shortName} ${snapshot.innings.runs}/${snapshot.innings.wickets} (${snapshot.oversText} ov)`;
    return {
      isMatchComplete: false,
      headline:
        snapshot.mode === 'practice'
          ? 'Match Report Unavailable in Net Practice'
          : 'Post-Match Report Pending Final Ball',
      subheadline:
        snapshot.mode === 'practice'
          ? 'Play a Quick Match or Tournament fixture to compile a full editorial match report.'
          : `${batTeam.name} vs ${bowlTeam.name} · ${statusLabel}`,
      verdictLabel: 'Match In Progress',
      narrativeParagraphs: [],
      playerOfTheMatch: null,
      topBatters: [],
      topBowlers: [],
      turningPoints: [],
    };
  }

  const inn1 = snapshot.firstInnings;
  const inn2 = snapshot.innings;
  const team1 = getTeamById(inn1.battingTeamId);
  const team2 = getTeamById(inn2.battingTeamId);

  const target = snapshot.targetRuns ?? inn1.runs + 1;
  const chasingWon = inn2.runs >= target;
  const tied = inn2.runs === inn1.runs;
  const winnerTeamId = tied ? null : chasingWon ? team2.id : team1.id;

  const overs1 = formatOvers(inn1.legalBalls);
  const overs2 = formatOvers(inn2.legalBalls);
  const crr1 = calculateRunRate(inn1.runs, inn1.legalBalls);
  const crr2 = calculateRunRate(inn2.runs, inn2.legalBalls);

  const headline = tied
    ? `Honors Even as ${team1.name} and ${team2.name} Tie on ${inn1.runs}`
    : chasingWon
      ? `${team2.name} Chase Down ${target} to Defeat ${team1.name} by ${snapshot.matchResultMargin ?? 'Wickets'}`
      : `${team1.name} Defend ${inn1.runs} to Beat ${team2.name} by ${snapshot.matchResultMargin ?? 'Runs'}`;

  const subheadline = `${snapshot.stadium.name}, ${snapshot.stadium.city} · ${snapshot.weather.label} · ${snapshot.pitchCondition.label} Pitch`;
  const verdictLabel = snapshot.matchResultTitle ?? 'Match Complete';

  const potm = computePlayerOfTheMatch(snapshot.playerDatabase.records, winnerTeamId);

  const allBatters = snapshot.playerDatabase.records
    .filter((r) => r.batting.didBat && (r.batting.runs > 0 || r.batting.balls > 0))
    .sort((a, b) => b.batting.runs - a.batting.runs || b.batting.strikeRate - a.batting.strikeRate);

  const allBowlers = snapshot.playerDatabase.records
    .filter((r) => r.bowling.didBowl)
    .sort(
      (a, b) =>
        b.bowling.wickets - a.bowling.wickets ||
        a.bowling.economy - b.bowling.economy ||
        a.bowling.runsConceded - b.bowling.runsConceded,
    );

  const topBatters = allBatters.slice(0, 2);
  const topBowlers = allBowlers.slice(0, 2);
  const turningPoints = extractTurningPoints(snapshot, inn1, inn2);

  // Compose 3 factual, editorial paragraphs grounded in actual match telemetry
  const inn1Bat = getInningsTopBatter(inn1);
  const inn1Bowl = getInningsTopBowler(inn1);
  const inn2Bat = getInningsTopBatter(inn2);
  const inn2Bowl = getInningsTopBowler(inn2);

  const p1Lead = tied
    ? `${team1.name} and ${team2.name} could not be separated after a tense contest at ${snapshot.stadium.name}, finishing locked on ${inn1.runs} runs apiece.`
    : chasingWon
      ? `${team2.name} completed a composed pursuit of ${target} at ${snapshot.stadium.name}, sealing victory with ${snapshot.matchResultMargin ?? 'wickets in hand'}.`
      : `${team1.name} backed up their total with disciplined bowling at ${snapshot.stadium.name}, defending ${inn1.runs} to win by ${snapshot.matchResultMargin ?? 'runs'}.`;

  const p1Setup = `Under ${snapshot.weather.label.toLowerCase()} skies on a ${snapshot.pitchCondition.label.toLowerCase()} surface, ${team1.name} batted first and posted ${inn1.runs}/${inn1.wickets} in ${overs1} overs (${crr1} rpo)${
    inn1Bat
      ? `, paced by ${inn1Bat.playerName}'s ${inn1Bat.runs}${inn1Bat.isOut ? '' : '*'} (${inn1Bat.balls}b)`
      : ''
  }${
    inn1Bowl
      ? ` while ${inn1Bowl.playerName} returned ${inn1Bowl.wickets}/${inn1Bowl.runs} (${formatOvers(inn1Bowl.legalBalls)} ov) for ${team2.shortName}.`
      : '.'
  }`;

  const drsCount = snapshot.turningEvents.filter((e) => e.type === 'drs').length;
  const drsOverturns = snapshot.turningEvents.filter((e) => e.type === 'drs' && e.overturned).length;
  const rainCount = Math.max(
    snapshot.weather.rainDelaysCount,
    snapshot.turningEvents.filter((e) => e.type === 'rain_delay').length,
  );

  const extras2 = getTotalExtras(inn2.extras);
  const p2ExtrasAndMoments: string[] = [];
  if (rainCount > 0) {
    p2ExtrasAndMoments.push(
      `${rainCount} rain interruption${rainCount === 1 ? '' : 's'} tested focus and brought extra seam swing into play`,
    );
  }
  if (drsCount > 0) {
    p2ExtrasAndMoments.push(
      drsOverturns > 0
        ? `Third Umpire DRS reviews proved pivotal with ${drsOverturns} on-field call${drsOverturns === 1 ? '' : 's'} overturned`
        : `${drsCount} DRS review${drsCount === 1 ? '' : 's'} upheld the on-field umpire's judgement`,
    );
  }
  const biggestSurge = turningPoints.find((tp) => tp.category === 'momentum');
  const surgeClause = biggestSurge
    ? biggestSurge.title.replace(' Blasted ', ' blasted ').replace(' Runs ', ' runs ').replace(' Dictated ', ' dictated ')
    : null;
  const p2Body = `In reply, ${team2.name} reached ${inn2.runs}/${inn2.wickets} across ${overs2} overs at ${crr2} runs per over${
    inn2Bat
      ? `, with ${inn2Bat.playerName} striking ${inn2Bat.runs}${inn2Bat.isOut ? '' : '*'} (${inn2Bat.balls}b)`
      : ''
  }${
    inn2Bowl
      ? ` against ${inn2Bowl.playerName}'s ${inn2Bowl.wickets}/${inn2Bowl.runs} (${calculateEconomyRate(inn2Bowl.runs, inn2Bowl.legalBalls)} econ).`
      : '.'
  }${
    surgeClause ? ` ${surgeClause}, tilting the required-rate equation.` : ''
  }${
    p2ExtrasAndMoments.length > 0
      ? ` Along the way, ${p2ExtrasAndMoments.join(' and ')}.`
      : extras2 >= 4
        ? ` Conceded extras (${extras2}) further shaped the chase margin.`
        : ''
  }`;

  const potmSentence = potm
    ? `${potm.playerName} (${potm.teamShortName}) claimed Player of the Match honors — ${potm.citation.charAt(0).toLowerCase()}${potm.citation.slice(1)}`
    : `Balanced team contributions carried the result across both innings.`;

  const tourneySentence = snapshot.tournament
    ? snapshot.tournament.championId
      ? ` The victory crowns ${getTeamById(snapshot.tournament.championId).name} as Tournament Champions.`
      : ` The result updates the championship bracket ahead of the next fixture.`
    : '';

  return {
    isMatchComplete: true,
    headline,
    subheadline,
    verdictLabel,
    narrativeParagraphs: [`${p1Lead} ${p1Setup}`, p2Body, `${potmSentence}${tourneySentence}`],
    playerOfTheMatch: potm,
    topBatters,
    topBowlers,
    turningPoints,
  };
}
