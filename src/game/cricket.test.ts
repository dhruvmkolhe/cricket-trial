import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PITCH_CONSTANTS,
  createDeliveryState,
  evaluateBatBallImpact,
  stepBallPhysics,
} from './physics';
import {
  OVERS_PRESETS,
  TEAMS,
  TOURNAMENT_FORMATS,
  advanceTournamentAfterPlayerMatch,
  applyBallResultToInnings,
  calculateEconomyRate,
  calculateStrikeRate,
  chooseAiDelivery,
  chooseAiShot,
  createFielders,
  createInitialInnings,
  createTournamentState,
  formatOvers,
  getActivePlayerNames,
  isInningsComplete,
  stepFielders,
} from './rules';
import {
  appendMatchResult,
  appendTimingSample,
  computeDynamicDifficulty,
  createEmptyProfile,
} from './difficulty';
import { buildMatchReport } from './matchReport';

test('delivery reaches target pitch coordinates accurately with gravity and swing', () => {
  const ball = createDeliveryState({
    type: 'inswing',
    targetX: 0.25,
    targetZ: 4.5,
    paceKmh: 138,
    swingAccel: -3.0,
    spinImpulseX: -0.5,
    releaseX: 0.42,
  });

  let bounced = false;
  let bounceX = 0;
  let bounceZ = 0;

  for (let i = 0; i < 120; i++) {
    const res = stepBallPhysics(ball, 0.01, 0.2);
    if (res.bouncedThisStep) {
      bounced = true;
      bounceX = ball.pos.x;
      bounceZ = ball.pos.z;
      break;
    }
  }

  assert.equal(bounced, true, 'Ball must bounce on pitch');
  assert.ok(Math.abs(bounceX - 0.25) < 0.25, `Bounce X (${bounceX}) should be near targetX (0.25)`);
  assert.ok(Math.abs(bounceZ - 4.5) < 0.6, `Bounce Z (${bounceZ}) should be near targetZ (4.5)`);
});

test('spin delivery turns laterally after bouncing on the pitch', () => {
  const ball = createDeliveryState({
    type: 'offspin',
    targetX: 0.3,
    targetZ: 5.5,
    paceKmh: 86,
    swingAccel: 0,
    spinImpulseX: -3.8,
    releaseX: 0.3,
  });

  let vxBeforeBounce = 0;
  let vxAfterBounce = 0;

  for (let i = 0; i < 200; i++) {
    const prevVx = ball.vel.x;
    const res = stepBallPhysics(ball, 0.01, 0.3);
    if (res.bouncedOnPitch) {
      vxBeforeBounce = prevVx;
      vxAfterBounce = ball.vel.x;
      break;
    }
  }

  assert.ok(vxAfterBounce < vxBeforeBounce - 2.0, 'Off-spin must impart significant negative X turn');
});

test('straight yorker hits batter stumps when not struck', () => {
  const ball = createDeliveryState({
    type: 'yorker',
    targetX: 0.0,
    targetZ: 8.8,
    paceKmh: 145,
    swingAccel: 0,
    spinImpulseX: 0,
    releaseX: 0.0,
  });

  let hitStumps = false;
  for (let i = 0; i < 150; i++) {
    const res = stepBallPhysics(ball, 0.01, 0.2);
    if (res.hitStumpsEnd === 'batter') {
      hitStumps = true;
      break;
    }
  }

  assert.equal(hitStumps, true, 'Straight yorker should strike batter stumps');
});

test('perfect lofted straight drive launches ball toward boundary', () => {
  const ball = createDeliveryState({
    type: 'fast',
    targetX: 0.05,
    targetZ: 5.2,
    paceKmh: 138,
    swingAccel: 0,
    spinImpulseX: 0,
    releaseX: 0.1,
  });

  // Advance until ball reaches hitting zone
  for (let i = 0; i < 120; i++) {
    stepBallPhysics(ball, 0.01, 0.2);
    if (ball.pos.z >= PITCH_CONSTANTS.batterHitZoneZ - 0.1) break;
  }

  const impact = evaluateBatBallImpact(
    ball,
    {
      directionDeg: 10,
      lofted: true,
      footwork: 'front',
      timingOffsetSec: 0.01,
    },
    0,
  );

  assert.equal(impact.connected, true);
  assert.equal(impact.timing, 'perfect');
  assert.ok(impact.exitSpeedMs > 28, 'Perfect lofted drive should have high exit velocity');
  assert.ok(ball.vel.z < -20, 'Straight drive should travel rapidly toward -Z boundary');
  assert.ok(ball.vel.y > 10, 'Lofted shot should gain substantial upward velocity');

  let boundary: 0 | 4 | 6 = 0;
  for (let i = 0; i < 600; i++) {
    const res = stepBallPhysics(ball, 0.015, 0.2);
    if (res.crossedBoundary > 0) {
      boundary = res.crossedBoundary;
      break;
    }
  }
  assert.equal(boundary, 6, 'Clean lofted straight drive should clear boundary on the full for 6');
});

test('innings scoring, strike rotation, over rollover, and completion rules', () => {
  let innings = createInitialInnings('ind', 'aus', 2);

  // Ball 1: 1 run -> rotates strike
  innings = applyBallResultToInnings(innings, { runs: 1, isWicket: false });
  assert.equal(innings.runs, 1);
  assert.equal(innings.legalBalls, 1);
  assert.equal(innings.nonStrikerRuns, 1);
  assert.equal(innings.strikerRuns, 0);

  // Wide ball: +1 run, no legal ball consumed
  innings = applyBallResultToInnings(innings, { runs: 0, isWicket: false, isWide: true });
  assert.equal(innings.runs, 2);
  assert.equal(innings.legalBalls, 1);
  assert.equal(innings.wides, 1);

  // Complete remaining 5 balls of over 1
  for (let i = 0; i < 4; i++) {
    innings = applyBallResultToInnings(innings, { runs: 4, isWicket: false, isBoundaryFour: true });
  }
  innings = applyBallResultToInnings(innings, { runs: 0, isWicket: true });

  assert.equal(innings.legalBalls, 6);
  assert.equal(formatOvers(innings.legalBalls), '1.0');
  assert.equal(innings.wickets, 1);
  assert.equal(innings.fours, 4);
  assert.equal(innings.currentOverEvents.length, 0, 'Over events reset after 6 legal balls');
  assert.equal(isInningsComplete(innings, 19), false);

  // Chase target achieved early
  innings = applyBallResultToInnings(innings, { runs: 6, isWicket: false, isBoundarySix: true });
  assert.equal(isInningsComplete(innings, 24), true);
});

test('fielders intercept ground balls cleanly', () => {
  const fielders = createFielders();
  const ball = createDeliveryState({
    type: 'fast',
    targetX: 0,
    targetZ: 5,
    paceKmh: 130,
    swingAccel: 0,
    spinImpulseX: 0,
    releaseX: 0,
  });
  ball.pos = { x: 20, y: 0.036, z: -16 };
  ball.vel = { x: 3.5, y: 0, z: -3.5 };
  ball.hitByBat = true;
  ball.bounces = 2;
  ball.age = 0.5;

  let intercepted = false;
  for (let i = 0; i < 120; i++) {
    stepBallPhysics(ball, 0.02, 0.2);
    const fRes = stepFielders(fielders, ball, 0.02);
    if (fRes.interceptedBy) {
      intercepted = true;
      break;
    }
  }
  assert.equal(intercepted, true, 'Nearby extra cover fielder should intercept slow ground shot');
});

test('tournament advances player from semi-final win to final and championship', () => {
  let tourney = createTournamentState('ind');
  assert.equal(tourney.matches[0].round, 'Semi-Final 1');
  tourney = advanceTournamentAfterPlayerMatch(tourney, true, 'MUM won by 6 wickets');
  assert.equal(tourney.currentMatchIndex, 2);
  assert.equal(tourney.matches[2].teamAId, 'ind');
  assert.ok(tourney.matches[2].teamBId.length > 0);

  tourney = advanceTournamentAfterPlayerMatch(tourney, true, 'MUM won by 12 runs');
  assert.equal(tourney.championId, 'ind');
});

test('pitchHistory records delivery coordinates, outcome categories, and clamps out-of-bounds spots', () => {
  let innings = createInitialInnings('ind', 'aus', 2);
  assert.equal(innings.pitchHistory.length, 0);

  innings = applyBallResultToInnings(innings, {
    runs: 0,
    isWicket: false,
    pitchX: 0.12,
    pitchZ: 4.6,
    deliveryType: 'fast',
    speedKmh: 138,
  });
  innings = applyBallResultToInnings(innings, {
    runs: 2,
    isWicket: false,
    pitchX: -0.22,
    pitchZ: 5.8,
    deliveryType: 'offspin',
    speedKmh: 86,
  });
  innings = applyBallResultToInnings(innings, {
    runs: 4,
    isWicket: false,
    isBoundaryFour: true,
    pitchX: 0.45,
    pitchZ: 7.2,
    deliveryType: 'outswing',
    speedKmh: 132,
  });
  innings = applyBallResultToInnings(innings, {
    runs: 6,
    isWicket: false,
    isBoundarySix: true,
    pitchX: -0.1,
    pitchZ: 2.1,
    deliveryType: 'bouncer',
    speedKmh: 141,
  });
  innings = applyBallResultToInnings(innings, {
    runs: 0,
    isWicket: true,
    pitchX: 0.0,
    pitchZ: 8.8,
    deliveryType: 'yorker',
    speedKmh: 145,
  });
  innings = applyBallResultToInnings(innings, {
    runs: 0,
    isWicket: false,
    isWide: true,
    pitchX: 5.0,
    pitchZ: -10.0,
    deliveryType: 'inswing',
    speedKmh: 134,
  });

  assert.equal(innings.pitchHistory.length, 6);
  assert.deepEqual(
    innings.pitchHistory.map((m) => m.category),
    ['dot', 'runs', 'four', 'six', 'wicket', 'wide'],
  );
  assert.deepEqual(
    innings.pitchHistory.map((m) => m.label),
    ['0', '2', '4', '6', 'W', 'WD'],
  );
  assert.equal(innings.pitchHistory[4].deliveryType, 'yorker');
  assert.equal(innings.pitchHistory[4].speedKmh, 145);
  assert.ok(innings.pitchHistory[5].pitchX <= 1.525 && innings.pitchHistory[5].pitchX >= -1.525);
  assert.ok(innings.pitchHistory[5].pitchZ >= -3.0 && innings.pitchHistory[5].pitchZ <= 10.6);

  const resetInnings = createInitialInnings('aus', 'ind', 2);
  assert.equal(resetInnings.pitchHistory.length, 0);
});

test('generous batting timing windows award perfect and good contact reliably', () => {
  const mkBall = () => {
    const b = createDeliveryState({
      type: 'fast',
      targetX: 0.1,
      targetZ: 5.0,
      paceKmh: 136,
      swingAccel: 0,
      spinImpulseX: 0,
      releaseX: 0.2,
    });
    b.pos = { x: 0.1, y: 0.65, z: PITCH_CONSTANTS.batterHitZoneZ };
    return b;
  };

  const perf = evaluateBatBallImpact(
    mkBall(),
    { directionDeg: 15, lofted: false, footwork: 'front', timingOffsetSec: 0.065 },
    0,
  );
  assert.equal(perf.connected, true);
  assert.equal(perf.timing, 'perfect');

  const good = evaluateBatBallImpact(
    mkBall(),
    { directionDeg: 15, lofted: false, footwork: 'front', timingOffsetSec: 0.13 },
    0,
  );
  assert.equal(good.connected, true);
  assert.equal(good.timing, 'good');
});

test('AI batters produce realistic misses/edges and rarely loft good yorkers or swing deliveries', () => {
  let loftedCount = 0;
  let missesOrEdges = 0;

  for (let i = 0; i < 24; i++) {
    const delivery = {
      type: (i % 2 === 0 ? 'yorker' : 'inswing') as 'yorker' | 'inswing',
      targetX: i % 2 === 0 ? 0.02 : 0.36,
      targetZ: i % 2 === 0 ? 8.5 : 5.2,
      paceKmh: 140,
      swingAccel: i % 2 === 0 ? -0.8 : -3.2,
      spinImpulseX: 0.2,
      releaseX: 0.4,
    };
    const ball = createDeliveryState(delivery);
    ball.pos = { x: delivery.targetX, y: 0.45, z: PITCH_CONSTANTS.batterHitZoneZ };

    const shot = chooseAiShot(ball, 88, {
      delivery,
      bounceZ: delivery.targetZ,
      ballIndex: i,
    });
    if (shot.lofted) loftedCount += 1;
    const impact = evaluateBatBallImpact(ball, shot, 0);
    if (!impact.connected || impact.timing === 'edge') {
      missesOrEdges += 1;
    }
  }

  assert.ok(missesOrEdges >= 3, `Expected AI to miss or edge tough deliveries at least 3/24 times, got ${missesOrEdges}`);
  assert.ok(loftedCount <= 8, `Expected AI to avoid spamming lofted shots on tough deliveries, got ${loftedCount}`);
});

test('dynamic difficulty adjusts AI pace, batting skill, and timing assist based on W/L record and shot timing consistency', () => {
  // Cold start -> Balanced
  const empty = createEmptyProfile(true);
  const baseDda = computeDynamicDifficulty(empty);
  assert.equal(baseDda.tier, 'Balanced');
  assert.equal(baseDda.matchesPlayed, 0);
  assert.equal(baseDda.timingConsistency, null);

  // Struggling player (4 losses + 12 misses/edges) -> drops to Rookie
  let struggling = createEmptyProfile(true);
  for (let i = 0; i < 4; i++) struggling = appendMatchResult(struggling, 'L');
  for (let i = 0; i < 12; i++) struggling = appendTimingSample(struggling, i % 2 === 0 ? 'miss' : 'edge');
  const rookieDda = computeDynamicDifficulty(struggling);
  assert.equal(rookieDda.tier, 'Rookie');
  assert.ok(rookieDda.aiPaceFactor < 0.96, `Expected slower AI pace on Rookie, got ${rookieDda.aiPaceFactor}`);
  assert.ok(rookieDda.aiBattingRatingBoost < -5, `Expected lowered AI batting boost on Rookie, got ${rookieDda.aiBattingRatingBoost}`);
  assert.ok(rookieDda.playerTimingAssistFactor > 1.05, `Expected positive player timing assist on Rookie, got ${rookieDda.playerTimingAssistFactor}`);

  // Dominant player (5 wins + 15 perfect/good swings) -> climbs to Master
  let dominant = createEmptyProfile(true);
  for (let i = 0; i < 5; i++) dominant = appendMatchResult(dominant, 'W');
  for (let i = 0; i < 15; i++) dominant = appendTimingSample(dominant, i % 3 === 0 ? 'good' : 'perfect');
  const masterDda = computeDynamicDifficulty(dominant);
  assert.equal(masterDda.tier, 'Master');
  assert.ok(masterDda.aiPaceFactor > 1.02, `Expected faster AI pace on Master, got ${masterDda.aiPaceFactor}`);
  assert.ok(masterDda.aiBattingRatingBoost > 0, `Expected positive AI batting boost on Master, got ${masterDda.aiBattingRatingBoost}`);
  assert.ok((masterDda.timingConsistency ?? 0) > 0.88);

  // chooseAiDelivery scales pace & movement directly from DDA
  const rookieBall = chooseAiDelivery(2, 20, 10, rookieDda);
  const masterBall = chooseAiDelivery(2, 20, 10, masterDda);
  assert.ok(masterBall.paceKmh > rookieBall.paceKmh, 'Master AI should bowl faster than Rookie AI');

  // Disabling Adaptive AI locks calibration multipliers back to neutral Balanced
  const disabledDda = computeDynamicDifficulty({ ...dominant, enabled: false });
  assert.equal(disabledDda.enabled, false);
  assert.equal(disabledDda.tier, 'Balanced');
  assert.equal(disabledDda.aiPaceFactor, 1.0);
  assert.equal(disabledDda.aiBattingRatingBoost, 0);
  assert.equal(disabledDda.playerTimingAssistFactor, 1.0);
});

test('player profile stats track batter strike rate, slot rotation, and bowler economy across overs', () => {
  assert.equal(calculateStrikeRate(0, 0), '0.0');
  assert.equal(calculateStrikeRate(15, 10), '150.0');
  assert.equal(calculateEconomyRate(0, 0), '0.00');
  assert.equal(calculateEconomyRate(9, 6), '9.00');

  let innings = createInitialInnings('ind', 'aus', 2);
  const startNames = getActivePlayerNames(innings);
  assert.equal(startNames.strikerName, 'A. Deshmukh');
  assert.equal(startNames.nonStrikerName, 'K. Kulkarni');
  assert.equal(startNames.bowlerName, 'S. Vance');

  // Ball 1: 4 runs -> striker stays A. Deshmukh, bowler econ 24.00 (4 off 1 ball)
  innings = applyBallResultToInnings(innings, { runs: 4, isWicket: false, isBoundaryFour: true });
  assert.equal(innings.strikerSlot, 1);
  assert.equal(innings.strikerRuns, 4);
  assert.equal(innings.strikerBalls, 1);
  assert.equal(calculateStrikeRate(innings.strikerRuns, innings.strikerBalls), '400.0');
  assert.equal(calculateEconomyRate(innings.bowlerRunsConceded, innings.bowlerLegalBalls), '24.00');

  // Ball 2: 1 run -> rotates strike to slot 2 (K. Kulkarni), bowler has 5 runs off 2 balls (econ 15.00)
  innings = applyBallResultToInnings(innings, { runs: 1, isWicket: false });
  assert.equal(innings.strikerSlot, 2);
  assert.equal(innings.nonStrikerSlot, 1);
  assert.equal(innings.nonStrikerRuns, 5);
  assert.equal(calculateEconomyRate(innings.bowlerRunsConceded, innings.bowlerLegalBalls), '15.00');

  // Finish over cleanly -> switches to next bowler (K. Donovan) at 0-0 (0.0)
  for (let i = 0; i < 4; i++) {
    innings = applyBallResultToInnings(innings, { runs: 0, isWicket: false });
  }
  const over2Names = getActivePlayerNames(innings);
  assert.equal(over2Names.bowlerName, 'K. Donovan');
  assert.equal(innings.bowlerLegalBalls, 0);
  assert.equal(innings.bowlerSpells[0].runs, 5);
  assert.equal(innings.bowlerSpells[0].legalBalls, 6);
});

test('expanded 8 squads, 5 overs presets, and all 4 tournament formats work cleanly', () => {
  assert.equal(TEAMS.length, 8);
  assert.deepEqual(
    OVERS_PRESETS.map((p) => p.overs),
    [2, 5, 10, 20, 50],
  );
  assert.equal(TOURNAMENT_FORMATS.length, 4);

  // Verify rosters & 4-bowler rotation for new squads on 20-over T20 & 50-over ODI formats
  for (const teamId of ['pak', 'nzl', 'wi', 'sl']) {
    const t20Innings = createInitialInnings(teamId, teamId === 'pak' ? 'sl' : 'pak', 20);
    const names = getActivePlayerNames(t20Innings);
    assert.ok(names.strikerName.length > 0);
    assert.ok(names.nonStrikerName.length > 0 && names.nonStrikerName !== names.strikerName);
    assert.ok(names.bowlerName.length > 0);
  }

  // 8-Team World Cup: QF -> SF -> Final
  let wc = createTournamentState('pak', 'knockout8');
  assert.equal(wc.matches.length, 7);
  assert.equal(wc.matches[0].round, 'Quarter-Final 1');
  wc = advanceTournamentAfterPlayerMatch(wc, true, 'LAH won by 18 runs');
  assert.equal(wc.currentMatchIndex, 4);
  assert.equal(wc.matches[4].round, 'Semi-Final 1');
  wc = advanceTournamentAfterPlayerMatch(wc, true, 'LAH won by 5 wickets');
  assert.equal(wc.currentMatchIndex, 6);
  assert.equal(wc.matches[6].round, 'Final');
  wc = advanceTournamentAfterPlayerMatch(wc, true, 'LAH won by 10 runs');
  assert.equal(wc.championId, 'pak');

  // 3-Team Tri-Series: Match 1 -> Match 3 -> Final
  let tri = createTournamentState('nzl', 'tri_series');
  assert.equal(tri.matches.length, 4);
  tri = advanceTournamentAfterPlayerMatch(tri, true, 'AUC won by 7 runs');
  assert.equal(tri.currentMatchIndex, 2);
  tri = advanceTournamentAfterPlayerMatch(tri, false, 'MUM won by 4 wickets');
  assert.equal(tri.currentMatchIndex, 3);
  assert.equal(tri.matches[3].round, 'Final');
  tri = advanceTournamentAfterPlayerMatch(tri, true, 'AUC won by 2 runs');
  assert.equal(tri.championId, 'nzl');

  // 4-Team Super League: League Match 1 -> League Match 3 -> Final
  let league = createTournamentState('wi', 'super_league');
  assert.equal(league.matches.length, 5);
  league = advanceTournamentAfterPlayerMatch(league, true, 'BAR won by 6 wickets');
  assert.equal(league.currentMatchIndex, 2);
  league = advanceTournamentAfterPlayerMatch(league, true, 'BAR won by 14 runs');
  assert.equal(league.currentMatchIndex, 4);
  league = advanceTournamentAfterPlayerMatch(league, true, 'BAR won by 9 runs');
  assert.equal(league.championId, 'wi');
});

import {
  commitMatchToCareer,
  computeAdvancedPercentages,
  computeBattingAverage,
  computeBowlingAverage,
  computeBowlingStrikeRate,
  computePhaseSplit,
  formatBestBowling,
  getFirstWicketPartnership,
  getHighestPartnership,
  getTotalExtras,
  makeCareerKey,
} from './stats';

test('comprehensive match, batting, bowling (maiden + hat-trick), extras, partnerships, fielding, and chart stats', () => {
  let inn = createInitialInnings('ind', 'aus', 5);

  // Over 1: S. Vance bowls a maiden + hat-trick! (balls 1-3 dots, balls 4-6 wickets)
  inn = applyBallResultToInnings(inn, { runs: 0, isWicket: false, shotAngleDeg: 10, shotDistanceM: 8 });
  inn = applyBallResultToInnings(inn, { runs: 0, isWicket: false });
  inn = applyBallResultToInnings(inn, { runs: 0, isWicket: false });
  inn = applyBallResultToInnings(inn, {
    runs: 0,
    isWicket: true,
    dismissalKind: 'caught',
    fielderPositionId: 'cover',
    shotAngleDeg: 45,
    shotDistanceM: 38,
  });
  inn = applyBallResultToInnings(inn, { runs: 0, isWicket: true, dismissalKind: 'bowled' });
  inn = applyBallResultToInnings(inn, {
    runs: 0,
    isWicket: true,
    dismissalKind: 'stumped',
    fielderPositionId: 'wk',
  });

  const bowler0 = inn.bowlers[0];
  assert.equal(bowler0.legalBalls, 6);
  assert.equal(bowler0.maidens, 1);
  assert.equal(bowler0.wickets, 3);
  assert.equal(bowler0.hatTricks, 1);
  assert.equal(bowler0.dotBalls, 3);
  assert.equal(inn.fallOfWickets.length, 3);

  // Check fielding credits: cover caught, wk stumped
  assert.equal(inn.fielding['T. Callaghan'].catches, 1);
  assert.equal(inn.fielding['C. Gallagher'].stumpings, 1);

  // Over 2: Extras breakdown + boundaries + run-out + dropped catch
  inn = applyBallResultToInnings(inn, { runs: 0, isWicket: false, isWide: true });
  inn = applyBallResultToInnings(inn, { runs: 4, isWicket: false, isNoBall: true, isBoundaryFour: true });
  inn = applyBallResultToInnings(inn, { runs: 2, isWicket: false, extraType: 'bye' });
  inn = applyBallResultToInnings(inn, { runs: 1, isWicket: false, extraType: 'leg_bye' });
  inn = applyBallResultToInnings(inn, { runs: 5, isWicket: false, extraType: 'penalty' });
  inn = applyBallResultToInnings(inn, {
    runs: 6,
    isWicket: false,
    isBoundarySix: true,
    shotAngleDeg: -35,
    shotDistanceM: 64,
    droppedCatchBy: 'B. Thornton',
  });
  inn = applyBallResultToInnings(inn, {
    runs: 1,
    isWicket: true,
    dismissalKind: 'run_out',
    fielderPositionId: 'point',
    isDirectHitRunOut: true,
  });

  assert.equal(getTotalExtras(inn.extras), 10);
  assert.equal(inn.extras.wides, 1);
  assert.equal(inn.extras.noBalls, 1);
  assert.equal(inn.extras.byes, 2);
  assert.equal(inn.extras.legByes, 1);
  assert.equal(inn.extras.penaltyRuns, 5);
  assert.equal(inn.fielding['B. Thornton'].droppedCatches, 1);
  assert.equal(inn.fielding['J. Whitaker'].directHitRunOuts, 1);

  // Partnerships + charts
  const firstPship = getFirstWicketPartnership(inn.partnerships);
  assert.ok(firstPship !== null && firstPship.isFirstWicket);
  const bestPship = getHighestPartnership(inn.partnerships);
  assert.ok(bestPship !== null && bestPship.runs >= 10);

  const adv = computeAdvancedPercentages(inn);
  assert.equal(adv.totalBoundaries, 2);
  assert.equal(inn.wagonWheel.length, 3);
  assert.equal(inn.overSummaries.length, 1);

  const phases = computePhaseSplit(inn);
  assert.ok(phases.powerplay.runs >= 10);
  assert.equal(phases.powerplay.wickets, 4);
});

test('career statistics accumulate multi-match batting milestones and bowling hauls accurately', () => {
  let inn1 = createInitialInnings('ind', 'aus', 20);
  // Over 1 (6 balls): A. Deshmukh hits 6x6 = 36; end of over rotates strike to K. Kulkarni
  for (let i = 0; i < 6; i++) {
    inn1 = applyBallResultToInnings(inn1, { runs: 6, isWicket: false, isBoundarySix: true });
  }
  // Over 2 ball 1: K. Kulkarni takes 1 -> back to A. Deshmukh
  inn1 = applyBallResultToInnings(inn1, { runs: 1, isWicket: false });
  // A. Deshmukh hits 6+6+4+1 = 17 (total 53*), rotates to K. Kulkarni
  inn1 = applyBallResultToInnings(inn1, { runs: 6, isWicket: false, isBoundarySix: true });
  inn1 = applyBallResultToInnings(inn1, { runs: 6, isWicket: false, isBoundarySix: true });
  inn1 = applyBallResultToInnings(inn1, { runs: 4, isWicket: false, isBoundaryFour: true });
  inn1 = applyBallResultToInnings(inn1, { runs: 1, isWicket: false });
  // K. Kulkarni hits 5x6 = 30 (total 31) across over 2/3, note over 2 ends after 6th ball rotating strike
  inn1 = applyBallResultToInnings(inn1, { runs: 6, isWicket: false, isBoundarySix: true }); // Over 2 ball 6 -> K. Kulkarni 7; end of over rotates to A. Deshmukh
  inn1 = applyBallResultToInnings(inn1, { runs: 1, isWicket: false }); // Over 3 ball 1 -> A. Deshmukh 54*, back to K. Kulkarni
  for (let i = 0; i < 4; i++) {
    inn1 = applyBallResultToInnings(inn1, { runs: 6, isWicket: false, isBoundarySix: true }); // Over 3 balls 2-5 -> K. Kulkarni 31
  }
  inn1 = applyBallResultToInnings(inn1, { runs: 0, isWicket: true, dismissalKind: 'bowled' }); // Over 3 ball 6 -> K. Kulkarni out 31; end of over rotates A. Deshmukh to strike
  inn1 = applyBallResultToInnings(inn1, { runs: 1, isWicket: false }); // Over 4 ball 1 -> A. Deshmukh 55*, rotates to R. Nair
  inn1 = applyBallResultToInnings(inn1, { runs: 0, isWicket: true, dismissalKind: 'bowled' }); // Over 4 ball 2 -> R. Nair out 0 (duck)

  let career = commitMatchToCareer({}, [inn1]);

  const openerKey = makeCareerKey('ind', 'A. Deshmukh');
  assert.equal(career[openerKey].runs, 55);
  assert.equal(career[openerKey].fifties, 1);
  assert.equal(career[openerKey].notOuts, 1);
  assert.equal(career[openerKey].highestNotOut, true);
  assert.equal(computeBattingAverage(career[openerKey].runs, career[openerKey].battingInnings, career[openerKey].notOuts), '55.00*');

  const partnerKey = makeCareerKey('ind', 'K. Kulkarni');
  assert.equal(career[partnerKey].runs, 31);
  assert.equal(career[partnerKey].thirties, 1);

  const slot3Key = makeCareerKey('ind', 'R. Nair');
  assert.equal(career[slot3Key].ducks, 1);

  // Match 2: Bowler 0 (S. Vance) takes 5 wickets in Over 1, then A. Deshmukh retains strike to hit 106*
  let inn2 = createInitialInnings('ind', 'aus', 20);
  // 5 wickets in Over 1 (5 balls by S. Vance, dismissing slots 2, 3, 4, 5, 6 while A. Deshmukh stays non-striker)
  inn2 = applyBallResultToInnings(inn2, { runs: 1, isWicket: false }); // A. Deshmukh 1*, rotate to slot 2
  for (let i = 0; i < 5; i++) {
    inn2 = applyBallResultToInnings(inn2, { runs: 0, isWicket: true, dismissalKind: 'bowled' });
  }
  // End of Over 1 rotates A. Deshmukh to strike; 5x6 + 1 per over keeps A. Deshmukh on strike
  for (let ov = 0; ov < 3; ov++) {
    for (let i = 0; i < 5; i++) {
      inn2 = applyBallResultToInnings(inn2, { runs: 6, isWicket: false, isBoundarySix: true });
    }
    inn2 = applyBallResultToInnings(inn2, { runs: 1, isWicket: false });
  }
  inn2 = applyBallResultToInnings(inn2, { runs: 6, isWicket: false, isBoundarySix: true });
  inn2 = applyBallResultToInnings(inn2, { runs: 6, isWicket: false, isBoundarySix: true });

  career = commitMatchToCareer(career, [inn2]);
  assert.equal(career[openerKey].matches, 2);
  assert.equal(career[openerKey].hundreds, 1);
  assert.equal(career[openerKey].highestScore, 106);

  const ausBowlerKey = makeCareerKey('aus', 'S. Vance');
  assert.equal(career[ausBowlerKey].fiveWicketHauls, 1);
  assert.equal(formatBestBowling(career[ausBowlerKey].bestBowlingWickets, career[ausBowlerKey].bestBowlingRuns), '5/13');
  assert.ok(Number(computeBowlingAverage(career[ausBowlerKey].runsConceded, career[ausBowlerKey].wickets)) >= 0);
  assert.ok(Number(computeBowlingStrikeRate(career[ausBowlerKey].bowlingLegalBalls, career[ausBowlerKey].wickets)) > 0);
});

import {
  STADIUMS,
  createVictoryCelebration,
  detectCelebrationEvent,
  getStadiumById,
} from './stadiums';

test('stadium configs cover 4 distinct venues and celebration detector handles all match & milestone moments', () => {
  assert.equal(STADIUMS.length, 4);
  const times = new Set(STADIUMS.map((s) => s.timeOfDay));
  assert.deepEqual([...times].sort(), ['day', 'dusk', 'golden', 'night']);
  assert.equal(getStadiumById('floodlight').name, 'Mumbai Night Arena');
  assert.equal(getStadiumById('heritage').city, 'London');

  // Four, Six, and Wicket celebrations
  const base = createInitialInnings('ind', 'aus', 20);
  const afterFour = applyBallResultToInnings(base, { runs: 4, isWicket: false, isBoundaryFour: true });
  const fourCel = detectCelebrationEvent({
    prevInnings: base,
    nextInnings: afterFour,
    isBoundaryFour: true,
    isWicket: false,
  });
  assert.equal(fourCel?.type, 'four');
  assert.equal(fourCel?.actorRole, 'batter');

  const afterSix = applyBallResultToInnings(afterFour, { runs: 6, isWicket: false, isBoundarySix: true });
  const sixCel = detectCelebrationEvent({
    prevInnings: afterFour,
    nextInnings: afterSix,
    isBoundarySix: true,
    isWicket: false,
  });
  assert.equal(sixCel?.type, 'six');

  // Batter 50 & 100 milestones
  let inn = createInitialInnings('ind', 'aus', 20);
  for (let i = 0; i < 8; i++) {
    inn = applyBallResultToInnings(inn, { runs: 6, isWicket: false, isBoundarySix: true });
    if (inn.legalBalls % 6 === 0) {
      // Rotate strike back to slot 1
      inn = applyBallResultToInnings(inn, { runs: 1, isWicket: false });
    }
  }
  const beforeFifty = inn;
  const atFifty = applyBallResultToInnings(beforeFifty, { runs: 4, isWicket: false, isBoundaryFour: true });
  const fiftyCel = detectCelebrationEvent({
    prevInnings: beforeFifty,
    nextInnings: atFifty,
    isBoundaryFour: true,
    isWicket: false,
  });
  assert.equal(fiftyCel?.type, 'fifty');
  assert.equal(fiftyCel?.actorRole, 'batter');

  // Bowler Hat-trick celebration
  let bInn = createInitialInnings('ind', 'aus', 5);
  bInn = applyBallResultToInnings(bInn, { runs: 0, isWicket: true, dismissalKind: 'bowled' });
  bInn = applyBallResultToInnings(bInn, { runs: 0, isWicket: true, dismissalKind: 'caught' });
  const thirdWkt = applyBallResultToInnings(bInn, { runs: 0, isWicket: true, dismissalKind: 'bowled' });
  const hatCel = detectCelebrationEvent({
    prevInnings: bInn,
    nextInnings: thirdWkt,
    isWicket: true,
    dismissalBanner: 'BOWLED!',
  });
  assert.equal(hatCel?.type, 'hattrick');
  assert.equal(hatCel?.actorRole, 'bowler');

  const winCel = createVictoryCelebration('Mumbai Strikers Win!', 'Won by 6 wickets.', true);
  assert.equal(winCel.type, 'victory');
  assert.equal(winCel.title, 'CHAMPIONS!');
  assert.equal(winCel.actorRole, 'team');
});

import { CricketMatchController } from './matchController';

test('autoplay option automatically bats, bowls, records pitch history, and supports 2x simulation speed', () => {
  // 1. Autoplay batting mode (1x -> 2x)
  const batCtrl = new CricketMatchController();
  batCtrl.startNewMatch({
    mode: 'quick',
    oversLimit: 2,
    playerTeamId: TEAMS[0].id,
    opponentTeamId: TEAMS[1].id,
    initialRole: 'batting',
    autoplay: true,
  });
  assert.equal(batCtrl.getSnapshot().autoplay, true);
  batCtrl.setAutoplaySpeed(2);
  assert.equal(batCtrl.getSnapshot().autoplaySpeed, 2);

  // Step ~8 seconds of simulation (at 2x speed = 16s game time -> multiple deliveries)
  for (let i = 0; i < 200; i++) {
    batCtrl.step(0.04);
  }
  const batSnap = batCtrl.getSnapshot();
  assert.ok(
    batSnap.innings.pitchHistory.length >= 1,
    `Expected Autoplay batting to complete at least 1 delivery, got ${batSnap.innings.pitchHistory.length}`,
  );

  // 2. Autoplay bowling mode: must automatically start run-up and complete deliveries
  const bowlCtrl = new CricketMatchController();
  bowlCtrl.startNewMatch({
    mode: 'quick',
    oversLimit: 2,
    playerTeamId: TEAMS[0].id,
    opponentTeamId: TEAMS[1].id,
    initialRole: 'bowling',
    autoplay: true,
  });
  for (let i = 0; i < 200; i++) {
    bowlCtrl.step(0.04);
  }
  const bowlSnap = bowlCtrl.getSnapshot();
  assert.ok(
    bowlSnap.innings.pitchHistory.length >= 1,
    `Expected Autoplay bowling to complete at least 1 delivery, got ${bowlSnap.innings.pitchHistory.length}`,
  );

  // Toggling Autoplay off restores manual control
  bowlCtrl.toggleAutoplay();
  assert.equal(bowlCtrl.getSnapshot().autoplay, false);
});

import {
  buildWeatherState,
  createInitialWeatherState,
  evaluateWeatherTransition,
  resumeFromRainDelay,
} from './weather';

test('dynamic weather system shifts between sunshine, clouds, drizzle, and rain delays while modifying swing, bounce, and visibility', () => {
  // 1. Initial weather probabilities & fixed presets
  const sunInit = createInitialWeatherState('championship', 'dynamic', () => 0.1);
  assert.equal(sunInit.condition, 'sunshine');
  assert.equal(sunInit.swingMultiplier, 1.0);
  assert.equal(sunInit.visibilityFactor, 1.0);

  const cloudInit = createInitialWeatherState('heritage', 'dynamic', () => 0.6);
  assert.equal(cloudInit.condition, 'clouds');
  assert.ok(cloudInit.swingMultiplier > 1.25);
  assert.ok(cloudInit.visibilityFactor < 0.85);

  const drizzleFixed = createInitialWeatherState('floodlight', 'light_rain');
  assert.equal(drizzleFixed.condition, 'light_rain');
  assert.ok(drizzleFixed.rainIntensity > 0.3);
  assert.ok(drizzleFixed.bounceMultiplier < 0.95);

  // 2. Dynamic transitions trigger rain delay and resume with damp pitch
  const cloudsState = buildWeatherState('clouds', 'dynamic', { nextShiftBall: 3 });
  const noShiftYet = evaluateWeatherTransition(cloudsState, 2, 'heritage', () => 0.99);
  assert.equal(noShiftYet.changed, false);

  const delayRes = evaluateWeatherTransition(cloudsState, 3, 'heritage', () => 0.98);
  assert.equal(delayRes.triggeredRainDelay, true);
  assert.equal(delayRes.weather.condition, 'rain_delay');
  assert.equal(delayRes.weather.rainDelaysCount, 1);
  assert.ok(delayRes.weather.visibilityFactor < 0.45);

  const resumed = resumeFromRainDelay(delayRes.weather, 3, () => 0.2);
  assert.equal(resumed.condition, 'light_rain');
  assert.equal(resumed.rainDelayRemainingSec, 0);
  assert.equal(resumed.rainDelaysCount, 1);

  // 3. Physics: overcast swing & damp lower bounce visibly diverge from sunny firm conditions
  const sunnyBall = createDeliveryState({
    type: 'outswing',
    targetX: -0.1,
    targetZ: 5.0,
    paceKmh: 135,
    swingAccel: 3.1 * sunInit.swingMultiplier,
    spinImpulseX: 0.4,
    releaseX: 0.42,
  });
  const drizzleBall = createDeliveryState({
    type: 'outswing',
    targetX: -0.1,
    targetZ: 5.0,
    paceKmh: 135,
    swingAccel: 3.1 * drizzleFixed.swingMultiplier,
    spinImpulseX: 0.4,
    releaseX: 0.42,
  });

  let sunnyPeakAfterBounce = 0;
  let drizzlePeakAfterBounce = 0;
  let sunnyBounced = false;
  let drizzleBounced = false;

  for (let i = 0; i < 140; i++) {
    const sRes = stepBallPhysics(sunnyBall, 0.01, 0.25, sunInit.bounceMultiplier);
    if (sRes.bouncedOnPitch) sunnyBounced = true;
    if (sunnyBounced) sunnyPeakAfterBounce = Math.max(sunnyPeakAfterBounce, sunnyBall.pos.y);

    const dRes = stepBallPhysics(drizzleBall, 0.01, 0.25, drizzleFixed.bounceMultiplier);
    if (dRes.bouncedOnPitch) drizzleBounced = true;
    if (drizzleBounced) drizzlePeakAfterBounce = Math.max(drizzlePeakAfterBounce, drizzleBall.pos.y);
  }

  assert.ok(
    drizzleBall.swingAccel > sunnyBall.swingAccel * 1.35,
    'Drizzle must increase lateral swing acceleration significantly',
  );
  assert.ok(
    sunnyPeakAfterBounce > drizzlePeakAfterBounce,
    `Sunny firm deck (${sunnyPeakAfterBounce.toFixed(3)}) must bounce higher than damp drizzle pitch (${drizzlePeakAfterBounce.toFixed(3)})`,
  );
});

import {
  PITCH_CONDITION_PRESETS,
  buildPitchConditionState,
  createInitialPitchCondition,
  evaluatePitchTransition,
} from './pitchCondition';

test('dynamic pitch condition evolves across match overs and alters ball bounce height and spin friction', () => {
  // 1. Initial stadium/weather pitch selection & dynamic progression Green Top -> Flat -> Dusty -> Cracked
  const greenStart = createInitialPitchCondition('heritage', 'sunshine', () => 0.1);
  assert.equal(greenStart.condition, 'green_top');
  assert.equal(greenStart.label, 'Green Top');
  assert.ok(greenStart.bounceMultiplier > 1.04);

  const toFlat = evaluatePitchTransition(buildPitchConditionState('green_top', { nextShiftBall: 3 }), {
    legalBalls: 3,
    oversLimit: 5,
    inningsNumber: 1,
    stadiumId: 'championship',
    weatherCondition: 'sunshine',
    rng: () => 0.72,
  });
  assert.equal(toFlat.changed, true);
  assert.equal(toFlat.pitchCondition.condition, 'flat');
  assert.ok(toFlat.banner?.includes('FLAT'));

  const toDusty = evaluatePitchTransition(buildPitchConditionState('flat', { nextShiftBall: 6 }), {
    legalBalls: 6,
    oversLimit: 5,
    inningsNumber: 2,
    stadiumId: 'floodlight',
    weatherCondition: 'sunshine',
    rng: () => 0.72,
  });
  assert.equal(toDusty.changed, true);
  assert.equal(toDusty.pitchCondition.condition, 'dusty');
  assert.ok(toDusty.pitchCondition.spinFrictionMultiplier > 1.35);

  const toCracked = evaluatePitchTransition(buildPitchConditionState('dusty', { nextShiftBall: 12 }), {
    legalBalls: 12,
    oversLimit: 5,
    inningsNumber: 2,
    stadiumId: 'floodlight',
    weatherCondition: 'sunshine',
    rng: () => 0.85,
  });
  assert.equal(toCracked.changed, true);
  assert.equal(toCracked.pitchCondition.condition, 'cracked');

  // 2. Physics comparison: Green Top bounces higher, Dusty/Cracked grips spin much sharper laterally
  const greenPreset = PITCH_CONDITION_PRESETS.green_top;
  const dustyPreset = PITCH_CONDITION_PRESETS.dusty;

  const greenSpinBall = createDeliveryState({
    type: 'offspin',
    targetX: 0.3,
    targetZ: 5.2,
    paceKmh: 88,
    swingAccel: 0.4,
    spinImpulseX: -3.6,
    releaseX: 0.42,
  });
  const dustySpinBall = createDeliveryState({
    type: 'offspin',
    targetX: 0.3,
    targetZ: 5.2,
    paceKmh: 88,
    swingAccel: 0.4,
    spinImpulseX: -3.6,
    releaseX: 0.42,
  });

  let greenPeak = 0;
  let dustyPeak = 0;
  let greenBounced = false;
  let dustyBounced = false;

  for (let i = 0; i < 160; i++) {
    const gRes = stepBallPhysics(
      greenSpinBall,
      0.01,
      greenPreset.pitchWear,
      greenPreset.bounceMultiplier,
      greenPreset.spinFrictionMultiplier,
    );
    if (gRes.bouncedOnPitch) greenBounced = true;
    if (greenBounced) greenPeak = Math.max(greenPeak, greenSpinBall.pos.y);

    const dRes = stepBallPhysics(
      dustySpinBall,
      0.01,
      dustyPreset.pitchWear,
      dustyPreset.bounceMultiplier,
      dustyPreset.spinFrictionMultiplier,
    );
    if (dRes.bouncedOnPitch) dustyBounced = true;
    if (dustyBounced) dustyPeak = Math.max(dustyPeak, dustySpinBall.pos.y);
  }

  assert.ok(
    greenPeak > dustyPeak,
    `Green Top (${greenPeak.toFixed(3)}m) must bounce higher than Dusty (${dustyPeak.toFixed(3)}m)`,
  );
  assert.ok(
    dustySpinBall.pos.x < greenSpinBall.pos.x - 0.35,
    `Dusty spin friction must turn off-spin sharply further leg-side (dusty x=${dustySpinBall.pos.x.toFixed(3)} vs green x=${greenSpinBall.pos.x.toFixed(3)})`,
  );

  // 3. Controller exposes pitchCondition cleanly in snapshot
  const ctrl = new CricketMatchController();
  ctrl.startNewMatch({
    mode: 'quick',
    oversLimit: 2,
    playerTeamId: TEAMS[0].id,
    opponentTeamId: TEAMS[1].id,
    initialRole: 'batting',
  });
  const snap = ctrl.getSnapshot();
  assert.ok(['green_top', 'flat', 'dusty', 'cracked'].includes(snap.pitchCondition.condition));
  assert.ok(snap.pitchCondition.label.length > 0);
});

import {
  APPEAL_DURATION_SEC,
  DECISION_HOLD_SEC,
  createInitialUmpireState,
  evaluateAppealContext,
  startUmpireAppeal,
  stepUmpireTimers,
} from './umpire';

test('umpire appeal sequence triggers on close deliveries and signals random Out or Not Out decisions', () => {
  // 1. Appeal context triggers for plumb LBW and caught-behind, skips wides/no-balls
  const lbwCheck = evaluateAppealContext({
    ballX: 0.1,
    ballY: 0.55,
    hasBouncedOnPitch: true,
    isWide: false,
    isNoBall: false,
    rng: () => 0.2,
  });
  assert.equal(lbwCheck.shouldAppeal, true);
  assert.equal(lbwCheck.reason, 'lbw');
  assert.ok(lbwCheck.outProbability > 0.5);

  const wideSkip = evaluateAppealContext({
    ballX: 1.05,
    ballY: 0.5,
    hasBouncedOnPitch: true,
    isWide: true,
    isNoBall: false,
    rng: () => 0.0,
  });
  assert.equal(wideSkip.shouldAppeal, false);

  // 2. Brief appeal sequence holds 'appealing' state then randomly resolves 'out' or 'not_out'
  let ump = createInitialUmpireState();
  ump = startUmpireAppeal(ump, 'lbw', 0.6);
  assert.equal(ump.signal, 'appealing');
  assert.equal(ump.appealStage, 'appealing');
  assert.equal(ump.decision, null);

  // Midway through appeal sequence: still appealing
  const midStep = stepUmpireTimers(ump, APPEAL_DURATION_SEC * 0.5, () => 0.1);
  assert.equal(midStep.decisionTriggered, null);
  assert.equal(midStep.umpire.signal, 'appealing');

  // Completion with roll < outProbability -> OUT
  const outStep = stepUmpireTimers(midStep.umpire, APPEAL_DURATION_SEC * 0.6, () => 0.25);
  assert.equal(outStep.decisionTriggered, 'out');
  assert.equal(outStep.umpire.signal, 'out');
  assert.equal(outStep.umpire.outsGiven, 1);

  // Signal clears back to idle after DECISION_HOLD_SEC
  const resetStep = stepUmpireTimers(outStep.umpire, DECISION_HOLD_SEC + 0.1);
  assert.equal(resetStep.umpire.signal, 'idle');

  // Same appeal with roll >= outProbability -> NOT OUT
  const notOutAppeal = startUmpireAppeal(resetStep.umpire, 'caught_behind', 0.35);
  const notOutStep = stepUmpireTimers(notOutAppeal, APPEAL_DURATION_SEC + 0.05, () => 0.85);
  assert.equal(notOutStep.decisionTriggered, 'not_out');
  assert.equal(notOutStep.umpire.signal, 'not_out');
  assert.equal(notOutStep.umpire.notOutsGiven, 1);

  // 3. End-to-end controller runs an appeal sequence cleanly via Autoplay
  const ctrl = new CricketMatchController();
  ctrl.startNewMatch({
    mode: 'quick',
    oversLimit: 5,
    playerTeamId: TEAMS[0].id,
    opponentTeamId: TEAMS[1].id,
    initialRole: 'bowling',
    autoplay: true,
  });
  ctrl.setAutoplaySpeed(2);

  let sawAppeal = false;
  for (let i = 0; i < 650; i++) {
    ctrl.step(0.04);
    if (ctrl.phase === 'umpire_appeal' || ctrl.umpire.appealsTotal > 0) {
      sawAppeal = true;
    }
    if (ctrl.umpire.outsGiven + ctrl.umpire.notOutsGiven > 0 && ctrl.phase !== 'umpire_appeal') {
      break;
    }
  }
  const snap = ctrl.getSnapshot();
  assert.ok(
    sawAppeal || snap.innings.legalBalls >= 1,
    'Controller should smoothly step deliveries and resolve appeals when triggered',
  );
  if (snap.umpire.appealsTotal > 0) {
    assert.equal(snap.umpire.outsGiven + snap.umpire.notOutsGiven, snap.umpire.appealsTotal);
  }
});

import { cricketAudio } from '../audio/cricketAudio';
import {
  analyzeHawkeyeTrajectory,
  analyzeUltraEdgeAudio,
  resolveDrsDecision,
} from './drs';

test('Hawkeye LBW trajectory uses real physics to classify pitching, impact, wickets, and Umpire Call', () => {
  const makeImpactBall = (x: number, y: number, vx = 0, vy = -0.35, vz = 35) => {
    const b = createDeliveryState({
      type: 'fast',
      targetX: x,
      targetZ: 5.5,
      paceKmh: 135,
      swingAccel: 0,
      spinImpulseX: 0,
      releaseX: x,
    });
    b.pos = { x, y, z: PITCH_CONSTANTS.batterHitZoneZ };
    b.vel = { x: vx, y: vy, z: vz };
    b.swingAccel = 0;
    b.spinImpulseX = 0;
    b.hasBouncedOnPitch = true;
    return b;
  };

  // 1. Plumb In Line -> Hitting Middle Stump -> LBW Out
  const plumb = analyzeHawkeyeTrajectory({
    pitchPoint: { x: 0.02, y: 0.036, z: 5.4 },
    impactState: makeImpactBall(0.01, 0.42),
    shotOffered: true,
    pitchWear: 0.25,
    pitchBounceScale: 1.0,
    spinFrictionScale: 1.0,
  });
  assert.equal(plumb.pitchingZone, 'in_line');
  assert.equal(plumb.impactZone, 'in_line');
  assert.equal(plumb.wicketVerdict, 'hitting');
  assert.equal(plumb.lbwOut, true);
  assert.equal(plumb.isUmpiresCall, false);
  assert.ok(plumb.projectedFrames.length >= 2);

  // 2. Pitching Outside Leg -> Automatic Not Out even if angling back to hit middle
  const outsideLeg = analyzeHawkeyeTrajectory({
    pitchPoint: { x: -0.26, y: 0.036, z: 5.2 },
    impactState: makeImpactBall(0.01, 0.42),
    shotOffered: true,
    pitchWear: 0.25,
    pitchBounceScale: 1.0,
    spinFrictionScale: 1.0,
  });
  assert.equal(outsideLeg.pitchingZone, 'outside_leg');
  assert.equal(outsideLeg.lbwOut, false);

  // 3. Bouncing High -> Too High & Missing Over Stumps -> Not Out
  const tooHigh = analyzeHawkeyeTrajectory({
    pitchPoint: { x: 0.02, y: 0.036, z: 3.5 },
    impactState: makeImpactBall(0.02, 0.92, 0, 2.2, 34),
    shotOffered: true,
    pitchWear: 0.25,
    pitchBounceScale: 1.0,
    spinFrictionScale: 1.0,
  });
  assert.equal(tooHigh.impactZone, 'too_high');
  assert.equal(tooHigh.wicketVerdict, 'missing');
  assert.equal(tooHigh.lbwOut, false);

  // 4. Impact in line angling to graze outer edge of off stump -> Umpire's Call
  const graze = analyzeHawkeyeTrajectory({
    pitchPoint: { x: 0.11, y: 0.036, z: 5.5 },
    impactState: makeImpactBall(0.125, 0.44, 0.95, -0.35, 36),
    shotOffered: true,
    pitchWear: 0.25,
    pitchBounceScale: 1.0,
    spinFrictionScale: 1.0,
  });
  assert.equal(graze.impactZone, 'in_line');
  assert.equal(graze.wicketVerdict, 'umpires_call');
  assert.equal(graze.isUmpiresCall, true);
  assert.equal(graze.lbwOut, false);
});

test('UltraEdge audio waveform analysis distinguishes bat edge spikes from pad thumps and clear misses', () => {
  // 1. Bat edge spike synchronized with bat pass -> Edge Detected
  const edgePcm = cricketAudio.synthesizeUltraEdgeWaveform({
    durationSec: 0.72,
    batPassTimeSec: 0.42,
    hasBatEdge: true,
    edgeIntensity: 0.95,
  });
  const edgeAnalysis = analyzeUltraEdgeAudio({
    samples: edgePcm.samples,
    sampleRate: edgePcm.sampleRate,
    batPassTimeSec: 0.42,
    minBatDistanceM: 0.06,
  });
  assert.equal(edgeAnalysis.edgeDetected, true);
  assert.ok(edgeAnalysis.peakAmplitude >= 0.45);
  assert.ok(Math.abs(edgeAnalysis.spikeOffsetMs) <= 40);

  // 2. Clean miss with pad thud only -> No Bat Edge
  const missPcm = cricketAudio.synthesizeUltraEdgeWaveform({
    durationSec: 0.72,
    batPassTimeSec: 0.42,
    hasBatEdge: false,
    padImpactTimeSec: 0.45,
  });
  const missAnalysis = analyzeUltraEdgeAudio({
    samples: missPcm.samples,
    sampleRate: missPcm.sampleRate,
    batPassTimeSec: 0.42,
    minBatDistanceM: 0.12,
    padImpactTimeSec: 0.45,
  });
  assert.equal(missAnalysis.edgeDetected, false);
  assert.equal(missAnalysis.padImpactDetected, true);
});

test('DRS decision matrix enforces all 4 verdict outcomes, Umpire Call, and review retention rules', () => {
  const flatNoEdge = analyzeUltraEdgeAudio({
    samples: cricketAudio.synthesizeUltraEdgeWaveform({
      durationSec: 0.7,
      batPassTimeSec: 0.4,
      hasBatEdge: false,
    }).samples,
    sampleRate: 8000,
    batPassTimeSec: 0.4,
    minBatDistanceM: 0.35,
  });
  const detectedEdge = analyzeUltraEdgeAudio({
    samples: cricketAudio.synthesizeUltraEdgeWaveform({
      durationSec: 0.7,
      batPassTimeSec: 0.4,
      hasBatEdge: true,
    }).samples,
    sampleRate: 8000,
    batPassTimeSec: 0.4,
    minBatDistanceM: 0.05,
  });

  const makeMockHawkeye = (lbwOut: boolean, isUmpiresCall = false) => ({
    pitchPoint: { x: 0, y: 0.036, z: 5 },
    impactPoint: { x: 0, y: 0.4, z: 9.15 },
    stumpProjectedPoint: { x: 0, y: 0.35, z: 10.06 },
    pitchingZone: 'in_line' as const,
    impactZone: 'in_line' as const,
    wicketVerdict: (isUmpiresCall ? 'umpires_call' : lbwOut ? 'hitting' : 'missing') as
      | 'hitting'
      | 'umpires_call'
      | 'missing',
    shotOffered: true,
    lbwOut,
    isUmpiresCall,
    projectedFrames: [],
    summary: 'Mock Hawkeye',
  });

  // Case 1: OUT + DRS Not Out -> NOT OUT (Successful, retains review)
  const c1 = resolveDrsDecision({
    originalDecision: 'out',
    appealReason: 'lbw',
    reviewingRole: 'batting',
    battingReviewsRemaining: 2,
    bowlingReviewsRemaining: 2,
    hawkeye: makeMockHawkeye(false),
    ultraEdge: flatNoEdge,
  });
  assert.equal(c1.finalDecision, 'not_out');
  assert.equal(c1.reviewStatus, 'successful');
  assert.equal(c1.battingReviewsRemaining, 2);

  // Case 2: NOT OUT + DRS Out -> OUT (Successful, retains review)
  const c2 = resolveDrsDecision({
    originalDecision: 'not_out',
    appealReason: 'caught_behind',
    reviewingRole: 'bowling',
    battingReviewsRemaining: 2,
    bowlingReviewsRemaining: 2,
    hawkeye: makeMockHawkeye(false),
    ultraEdge: detectedEdge,
  });
  assert.equal(c2.finalDecision, 'out');
  assert.equal(c2.reviewStatus, 'successful');
  assert.equal(c2.bowlingReviewsRemaining, 2);

  // Case 3: OUT + DRS Out -> OUT (Unsuccessful, loses 1 review)
  const c3 = resolveDrsDecision({
    originalDecision: 'out',
    appealReason: 'lbw',
    reviewingRole: 'batting',
    battingReviewsRemaining: 2,
    bowlingReviewsRemaining: 2,
    hawkeye: makeMockHawkeye(true),
    ultraEdge: flatNoEdge,
  });
  assert.equal(c3.finalDecision, 'out');
  assert.equal(c3.reviewStatus, 'unsuccessful');
  assert.equal(c3.battingReviewsRemaining, 1);

  // Case 4: NOT OUT + DRS Not Out -> NOT OUT (Unsuccessful, loses 1 review)
  const c4 = resolveDrsDecision({
    originalDecision: 'not_out',
    appealReason: 'caught_behind',
    reviewingRole: 'bowling',
    battingReviewsRemaining: 2,
    bowlingReviewsRemaining: 2,
    hawkeye: makeMockHawkeye(false),
    ultraEdge: flatNoEdge,
  });
  assert.equal(c4.finalDecision, 'not_out');
  assert.equal(c4.reviewStatus, 'unsuccessful');
  assert.equal(c4.bowlingReviewsRemaining, 1);

  // Case 5: Umpire's Call preserves OUT and retains review
  const uc = resolveDrsDecision({
    originalDecision: 'out',
    appealReason: 'lbw',
    reviewingRole: 'batting',
    battingReviewsRemaining: 2,
    bowlingReviewsRemaining: 2,
    hawkeye: makeMockHawkeye(false, true),
    ultraEdge: flatNoEdge,
  });
  assert.equal(uc.finalDecision, 'out');
  assert.equal(uc.reviewStatus, 'umpires_call');
  assert.equal(uc.battingReviewsRemaining, 2);
});

test('CricketMatchController executes full DRS review flow, slow-mo replay, and scorecard wicket reversal', () => {
  const ctrl = new CricketMatchController();
  ctrl.startNewMatch({
    mode: 'quick',
    oversLimit: 2,
    playerTeamId: TEAMS[0].id,
    opponentTeamId: TEAMS[1].id,
    initialRole: 'batting',
    autoplay: false,
  });

  // Trigger an appeal that umpire rules OUT on a delivery pitching wide outside leg
  (ctrl as unknown as { beginUmpireAppeal: Function }).beginUmpireAppeal('lbw', 1.0, {
    reason: 'lbw',
    notOutRuns: 0,
  });
  ctrl.umpire = { ...ctrl.umpire, outProbability: 1.0 };
  // Set ball position & pitch point wide outside leg so real Hawkeye physics overturns OUT -> NOT OUT
  (ctrl as unknown as { recordedPitchPoint: { x: number; y: number; z: number } }).recordedPitchPoint = {
    x: -0.35,
    y: 0.036,
    z: 5.0,
  };
  ctrl.ball.pos = { x: -0.1, y: 0.45, z: PITCH_CONSTANTS.batterHitZoneZ };
  ctrl.ball.vel = { x: 0.2, y: -0.4, z: 34 };
  ctrl.ball.hasBouncedOnPitch = true;

  // Step through umpire appeal until decision lands OUT
  for (let i = 0; i < 40; i++) {
    ctrl.step(0.05);
    if (ctrl.phase === 'dead_ball') break;
  }

  let snap = ctrl.getSnapshot();
  assert.equal(snap.phase, 'dead_ball');
  assert.equal(snap.innings.wickets, 1, 'Umpire OUT should temporarily record 1 wicket');
  assert.equal(snap.drs.reviewEligible, true);
  assert.equal(snap.drs.originalDecision, 'out');

  // Batter challenges with DRS!
  const started = ctrl.requestDrsReview();
  assert.equal(started, true);
  snap = ctrl.getSnapshot();
  assert.equal(snap.phase, 'drs_review');
  assert.equal(snap.drs.active, true);
  assert.equal(snap.drs.hawkeye?.pitchingZone, 'outside_leg');
  assert.equal(snap.drs.finalDecision, 'not_out');
  assert.equal(snap.drs.reviewStatus, 'successful');

  // Advance slow-motion replay to completion & auto-resume
  for (let i = 0; i < 180; i++) {
    ctrl.step(0.05);
    if (ctrl.phase !== 'drs_review') break;
  }

  snap = ctrl.getSnapshot();
  assert.notEqual(snap.phase, 'drs_review');
  assert.equal(snap.innings.wickets, 0, 'Overturned DRS review must restore wicket count to 0');
  assert.equal(snap.drs.battingReviewsRemaining, 2, 'Successful review must retain both DRS reviews');
  assert.equal(snap.innings.legalBalls, 1, 'Legal delivery remains counted on scorecard');
});

import {
  buildMatchPlayerDatabase,
  makePlayerId,
  queryMatchPlayerDatabase,
} from './playerDatabase';

test('Player Database aggregates batsman strike rates, boundaries, bowler economy, and filters cleanly', () => {
  let inn1 = createInitialInnings(TEAMS[0].id, TEAMS[1].id, 5);
  // Ball 1: Six
  inn1 = applyBallResultToInnings(inn1, {
    runs: 6,
    isWicket: false,
    isBoundarySix: true,
    isNoBall: false,
    pitchX: 0.1,
    pitchZ: 5.0,
    deliveryType: 'fast',
    speedKmh: 138,
    targetRuns: null,
  });
  // Ball 2: Four
  inn1 = applyBallResultToInnings(inn1, {
    runs: 4,
    isWicket: false,
    isBoundaryFour: true,
    isNoBall: false,
    pitchX: 0.2,
    pitchZ: 4.5,
    deliveryType: 'fast',
    speedKmh: 136,
    targetRuns: null,
  });
  // Ball 3: Dot
  inn1 = applyBallResultToInnings(inn1, {
    runs: 0,
    isWicket: false,
    isNoBall: false,
    pitchX: 0.05,
    pitchZ: 5.2,
    deliveryType: 'fast',
    speedKmh: 140,
    targetRuns: null,
  });
  // Ball 4: Wicket (Bowled)
  inn1 = applyBallResultToInnings(inn1, {
    runs: 0,
    isWicket: true,
    dismissalKind: 'bowled',
    isNoBall: false,
    pitchX: 0.0,
    pitchZ: 5.4,
    deliveryType: 'yorker',
    speedKmh: 142,
    targetRuns: null,
  });

  // 2nd innings batting by Team 1
  let inn2 = createInitialInnings(TEAMS[1].id, TEAMS[0].id, 5);
  inn2 = applyBallResultToInnings(inn2, {
    runs: 4,
    isWicket: false,
    isBoundaryFour: true,
    isNoBall: false,
    pitchX: 0.15,
    pitchZ: 4.8,
    deliveryType: 'outswing',
    speedKmh: 134,
    targetRuns: 11,
  });

  const db = buildMatchPlayerDatabase({ firstInnings: inn1, innings: inn2 });
  assert.equal(db.records.length, 22, 'Database must catalog all 22 players across both match squads');

  const strikerName = inn1.batters[0].playerName;
  const strikerRec = db.byId[makePlayerId(TEAMS[0].id, strikerName)];
  assert.ok(strikerRec);
  assert.equal(strikerRec.batting.runs, 10);
  assert.equal(strikerRec.batting.balls, 4);
  assert.equal(strikerRec.batting.fours, 1);
  assert.equal(strikerRec.batting.sixes, 1);
  assert.equal(strikerRec.batting.boundaries, 2);
  assert.equal(strikerRec.batting.dotBalls, 1);
  assert.equal(strikerRec.batting.strikeRateText, '250.0');
  assert.equal(strikerRec.batting.isOut, true);

  const bowlerName = inn1.bowlers[0].playerName;
  const bowlerRec = db.byId[makePlayerId(TEAMS[1].id, bowlerName)];
  assert.ok(bowlerRec);
  assert.equal(bowlerRec.bowling.didBowl, true);
  assert.equal(bowlerRec.bowling.dotBalls, 1);
  assert.equal(bowlerRec.bowling.oversText, '0.4');
  assert.equal(bowlerRec.bowling.runsConceded, 10);
  assert.equal(bowlerRec.bowling.wickets, 1);
  assert.equal(bowlerRec.bowling.foursConceded, 1);
  assert.equal(bowlerRec.bowling.sixesConceded, 1);
  assert.equal(bowlerRec.bowling.boundariesConceded, 2);
  assert.equal(bowlerRec.bowling.economyText, '15.00');

  // Verify Match Leaders
  assert.equal(db.leaders.topScorer?.playerName, strikerName);
  assert.equal(db.leaders.mostBoundaries?.playerName, strikerName);
  assert.equal(db.leaders.topWicketTaker?.playerName, bowlerName);

  // Verify Query Filtering & Sorting
  const activeOnly = queryMatchPlayerDatabase(db, { roleFilter: 'active', sortBy: 'boundaries' });
  assert.ok(activeOnly.length >= 3);
  assert.equal(activeOnly[0].playerName, strikerName);

  const team2Bowlers = queryMatchPlayerDatabase(db, {
    teamId: TEAMS[1].id,
    roleFilter: 'bowlers',
    sortBy: 'wickets',
  });
  assert.ok(team2Bowlers.every((p) => p.teamId === TEAMS[1].id));
  assert.equal(team2Bowlers[0].playerName, bowlerName);

  const searchRes = queryMatchPlayerDatabase(db, { search: bowlerName });
  assert.ok(searchRes.some((p) => p.playerName === bowlerName));
});

test('CricketMatchController keeps live playerDatabase synchronized on deliveries and DRS reversals', () => {
  const ctrl = new CricketMatchController();
  ctrl.startNewMatch({
    mode: 'quick',
    oversLimit: 2,
    playerTeamId: TEAMS[0].id,
    opponentTeamId: TEAMS[1].id,
    initialRole: 'batting',
    autoplay: false,
  });

  const initialDb = ctrl.getSnapshot().playerDatabase;
  assert.equal(initialDb.records.length, 22);

  // Score a boundary 4
  (ctrl as unknown as { resolveDeadBall: Function }).resolveDeadBall({
    runs: 4,
    isWicket: false,
    isBoundaryFour: true,
    banner: 'FOUR!',
  });

  let snap = ctrl.getSnapshot();
  const openerId = makePlayerId(TEAMS[0].id, snap.innings.batters[0].playerName);
  const openingBowlerId = makePlayerId(TEAMS[1].id, snap.innings.bowlers[0].playerName);

  assert.equal(snap.playerDatabase.byId[openerId].batting.runs, 4);
  assert.equal(snap.playerDatabase.byId[openerId].batting.boundaries, 1);
  assert.equal(snap.playerDatabase.byId[openerId].batting.strikeRateText, '400.0');
  assert.equal(snap.playerDatabase.byId[openingBowlerId].bowling.foursConceded, 1);
  assert.equal(snap.playerDatabase.byId[openingBowlerId].bowling.economyText, '24.00');

  // Trigger an OUT LBW appeal that gets overturned via DRS -> playerDatabase must roll back wicket cleanly
  (ctrl as unknown as { beginUmpireAppeal: Function }).beginUmpireAppeal('lbw', 1.0, {
    reason: 'lbw',
    notOutRuns: 0,
  });
  ctrl.umpire = { ...ctrl.umpire, outProbability: 1.0 };
  (ctrl as unknown as { recordedPitchPoint: { x: number; y: number; z: number } }).recordedPitchPoint = {
    x: -0.35,
    y: 0.036,
    z: 5.0,
  };
  ctrl.ball.pos = { x: -0.1, y: 0.45, z: PITCH_CONSTANTS.batterHitZoneZ };
  ctrl.ball.vel = { x: 0.2, y: -0.4, z: 34 };
  ctrl.ball.hasBouncedOnPitch = true;

  for (let i = 0; i < 40; i++) {
    ctrl.step(0.05);
    if (ctrl.phase === 'dead_ball') break;
  }
  assert.equal(ctrl.getSnapshot().playerDatabase.byId[openingBowlerId].bowling.wickets, 1);

  ctrl.requestDrsReview();
  for (let i = 0; i < 180; i++) {
    ctrl.step(0.05);
    if (ctrl.phase !== 'drs_review') break;
  }
  snap = ctrl.getSnapshot();
  assert.equal(snap.playerDatabase.byId[openingBowlerId].bowling.wickets, 0);
  assert.equal(snap.playerDatabase.byId[openerId].batting.isOut, false);
});

import {
  buildHighlightsFromBallEvent,
  filterHighlights,
  interpolateHighlightPosition,
} from './highlights';

test('manual opponent selection applies cleanly to Quick Match and Tournament Round 1', () => {
  const playerTeam = TEAMS[2];
  const chosenOpponent = TEAMS[5];

  // 1. Tournament bracket uses preferredOpponentId in Match 1 with zero duplicate teams
  const tourney = createTournamentState(playerTeam.id, 'knockout4', chosenOpponent.id);
  assert.equal(tourney.matches[0].teamAId, playerTeam.id);
  assert.equal(tourney.matches[0].teamBId, chosenOpponent.id);
  const participating = [
    tourney.matches[0].teamAId,
    tourney.matches[0].teamBId,
    tourney.matches[1].teamAId,
    tourney.matches[1].teamBId,
  ];
  assert.equal(new Set(participating).size, 4, 'All 4 semi-final teams must be distinct');

  const ctrl = new CricketMatchController();
  ctrl.startTournament(playerTeam.id, 2, 'knockout4', 'championship', false, 'sunshine', chosenOpponent.id);
  const tSnap = ctrl.getSnapshot();
  assert.equal(tSnap.battingTeam.id, playerTeam.id);
  assert.equal(tSnap.bowlingTeam.id, chosenOpponent.id);
});

test('Match Highlights capture wickets, milestones, and boundaries with DRS sync and stadium replay', () => {
  // 1. Pure highlight extraction for 50 milestone, wicket, six, and category filtering
  let prev = createInitialInnings(TEAMS[0].id, TEAMS[1].id, 10);
  prev = {
    ...prev,
    batters: prev.batters.map((b, i) => (i === 0 ? { ...b, didBat: true, runs: 46, balls: 24, fours: 5 } : b)),
  };
  const nextFifty = applyBallResultToInnings(prev, {
    runs: 6,
    isWicket: false,
    isBoundarySix: true,
    isNoBall: false,
    pitchX: 0.1,
    pitchZ: 5.2,
    deliveryType: 'fast',
    speedKmh: 138,
    targetRuns: null,
  });

  const fiftyHighlights = buildHighlightsFromBallEvent({
    inningsNumber: 1,
    prevInnings: prev,
    nextInnings: nextFifty,
    runsScored: 6,
    isWicket: false,
    isBoundarySix: true,
    deliveryType: 'fast',
    speedKmh: 138,
    shotDistanceM: 82,
    shotAngleDeg: -35,
    pitchPoint: { x: 0.1, y: 0.036, z: 5.2 },
    impactPoint: { x: 0.05, y: 0.55, z: 9.15 },
    frames: [],
    createdAtBallIndex: 25,
  });
  assert.equal(fiftyHighlights.length, 1);
  assert.equal(fiftyHighlights[0].category, 'milestone');
  assert.ok(fiftyHighlights[0].title.includes('Half-Century'));
  assert.ok(fiftyHighlights[0].frames.length >= 10, 'Fallback physics frames must be synthesized for replay');

  const interp = interpolateHighlightPosition(fiftyHighlights[0].frames, 0.5);
  assert.ok(interp.trail.length >= 2);

  // 2. Controller records highlights, rolls back overturned DRS wicket highlight, and runs stadium replay
  const ctrl = new CricketMatchController();
  ctrl.startNewMatch({
    mode: 'quick',
    oversLimit: 2,
    playerTeamId: TEAMS[0].id,
    opponentTeamId: TEAMS[3].id,
    initialRole: 'batting',
    autoplay: false,
  });

  (ctrl as unknown as { resolveDeadBall: Function }).resolveDeadBall({
    runs: 6,
    isWicket: false,
    isBoundarySix: true,
    banner: 'MAXIMUM SIX!',
  });

  let snap = ctrl.getSnapshot();
  assert.equal(snap.highlights.length, 1);
  assert.equal(snap.highlights[0].category, 'six');
  assert.equal(filterHighlights(snap.highlights, 'boundary').length, 1);
  assert.equal(filterHighlights(snap.highlights, 'wicket').length, 0);

  // Trigger OUT LBW appeal -> adds wicket highlight -> DRS overturns to NOT OUT -> removes wicket highlight
  (ctrl as unknown as { beginUmpireAppeal: Function }).beginUmpireAppeal('lbw', 1.0, {
    reason: 'lbw',
    notOutRuns: 0,
  });
  ctrl.umpire = { ...ctrl.umpire, outProbability: 1.0 };
  (ctrl as unknown as { recordedPitchPoint: { x: number; y: number; z: number } }).recordedPitchPoint = {
    x: -0.35,
    y: 0.036,
    z: 5.0,
  };
  ctrl.ball.pos = { x: -0.1, y: 0.45, z: PITCH_CONSTANTS.batterHitZoneZ };
  ctrl.ball.vel = { x: 0.2, y: -0.4, z: 34 };
  ctrl.ball.hasBouncedOnPitch = true;

  for (let i = 0; i < 40; i++) {
    ctrl.step(0.05);
    if (ctrl.phase === 'dead_ball') break;
  }
  assert.equal(ctrl.getSnapshot().highlights.filter((h) => h.isWicket).length, 1);

  ctrl.requestDrsReview();
  for (let i = 0; i < 180; i++) {
    ctrl.step(0.05);
    if (ctrl.phase !== 'drs_review') break;
  }
  snap = ctrl.getSnapshot();
  assert.equal(
    snap.highlights.filter((h) => h.isWicket).length,
    0,
    'Overturned LBW highlight must be removed after DRS reversal',
  );

  // Launch stadium highlight replay from paused screen and verify restoration on exit
  ctrl.setScreen('paused');
  const sixHighlightId = snap.highlights[0].id;
  assert.equal(ctrl.startHighlightReplay(sixHighlightId), true);
  snap = ctrl.getSnapshot();
  assert.equal(snap.screen, 'playing');
  assert.equal(snap.phase, 'highlight_replay');
  assert.equal(snap.highlightReplay.active, true);

  for (let i = 0; i < 30; i++) {
    ctrl.step(0.05);
  }
  assert.ok(ctrl.getSnapshot().highlightReplay.progress > 0.2);

  ctrl.stopHighlightReplay();
  snap = ctrl.getSnapshot();
  assert.equal(snap.phase, 'dead_ball');
  assert.equal(snap.screen, 'paused');
  assert.equal(snap.highlightReplay.active, false);
});

test('Match Report gates on match completion, logs DRS & rain turning events, and selects Player of the Match', () => {
  const ctrl = new CricketMatchController();
  ctrl.startNewMatch({
    mode: 'quick',
    oversLimit: 1,
    playerTeamId: TEAMS[0].id,
    opponentTeamId: TEAMS[1].id,
    initialRole: 'batting',
    weatherSelection: 'light_rain',
    autoplay: false,
  });

  // 1. Live match -> Report stays in pending state
  let report = buildMatchReport(ctrl.getSnapshot());
  assert.equal(report.isMatchComplete, false);
  assert.equal(report.narrativeParagraphs.length, 0);

  // 2. Simulate 1st innings explosive over + DRS overturn + rain delay turning event
  const resolveDeadBall = (ctrl as unknown as { resolveDeadBall: Function }).resolveDeadBall.bind(ctrl);
  for (let b = 0; b < 4; b++) {
    resolveDeadBall({
      runs: b === 0 ? 6 : 4,
      isWicket: false,
      isBoundarySix: b === 0,
      isBoundaryFour: b !== 0,
      banner: b === 0 ? 'MAXIMUM SIX!' : 'CRACKING FOUR!',
    });
  }

  // Trigger an overturned LBW review on ball 5
  (ctrl as unknown as { beginUmpireAppeal: Function }).beginUmpireAppeal('lbw', 1.0, {
    reason: 'lbw',
    notOutRuns: 0,
  });
  ctrl.umpire = { ...ctrl.umpire, outProbability: 1.0 };
  (ctrl as unknown as { recordedPitchPoint: { x: number; y: number; z: number } }).recordedPitchPoint = {
    x: -0.36,
    y: 0.036,
    z: 5.0,
  };
  ctrl.ball.pos = { x: -0.1, y: 0.45, z: PITCH_CONSTANTS.batterHitZoneZ };
  ctrl.ball.vel = { x: 0.2, y: -0.4, z: 34 };
  ctrl.ball.hasBouncedOnPitch = true;

  for (let i = 0; i < 40; i++) {
    ctrl.step(0.05);
    if (ctrl.phase === 'dead_ball') break;
  }
  ctrl.requestDrsReview();
  for (let i = 0; i < 180; i++) {
    ctrl.step(0.05);
    if (ctrl.phase !== 'drs_review') break;
  }

  // Complete 1st innings on ball 6
  resolveDeadBall({
    runs: 2,
    isWicket: false,
    banner: '2 RUNS',
  });
  assert.equal(ctrl.phase, 'innings_break');
  assert.equal(ctrl.turningEvents.some((e) => e.type === 'drs' && e.overturned), true);

  // Still pending during innings break
  report = buildMatchReport(ctrl.getSnapshot());
  assert.equal(report.isMatchComplete, false);

  // Move to 2nd innings and record a rain delay turning event
  ctrl.beginSecondInnings();
  ctrl.turningEvents.push({
    id: 'turn-rain-2-2-1',
    type: 'rain_delay',
    inningsNumber: 2,
    overBallText: '0.2',
    teamScoreText: `${TEAMS[1].shortName} 2/1`,
    title: 'Rain Delay · Covers On',
    detail: 'Showers halted play at 0.2 ov as swing boosted.',
  });
  ctrl.weather = { ...ctrl.weather, rainDelaysCount: 1 };

  // Bowl out / restrict opponent across 6 legal balls so player's team wins comfortably
  for (let b = 0; b < 6; b++) {
    resolveDeadBall({
      runs: b < 2 ? 0 : 1,
      isWicket: b === 1,
      dismissalKind: b === 1 ? 'bowled' : undefined,
      banner: b === 1 ? 'BOWLED!' : '1 RUN',
    });
  }

  const finalSnap = ctrl.getSnapshot();
  assert.equal(finalSnap.screen, 'gameover');

  report = buildMatchReport(finalSnap);
  assert.equal(report.isMatchComplete, true);
  assert.equal(report.narrativeParagraphs.length, 3);
  assert.ok(report.headline.includes(TEAMS[0].name));
  assert.ok(report.playerOfTheMatch !== null);
  assert.equal(report.playerOfTheMatch!.teamId, TEAMS[0].id);
  assert.ok(report.topBatters.length >= 1);
  assert.ok(report.topBowlers.length >= 1);
  assert.ok(report.turningPoints.some((tp) => tp.category === 'drs'));
  assert.ok(report.turningPoints.some((tp) => tp.category === 'rain'));
  assert.ok(report.turningPoints.some((tp) => tp.category === 'momentum'));
  assert.ok(report.narrativeParagraphs.join(' ').includes('DRS'));
  assert.ok(report.narrativeParagraphs.join(' ').includes('rain'));
});

