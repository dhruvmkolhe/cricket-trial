import { clamp } from './physics';
import { formatOvers, getActiveBowlerIndex, getTeamById } from './rules';
import type {
  BallTelemetryFrame,
  DeliveryType,
  HighlightCategory,
  HighlightFilter,
  HighlightReplayState,
  InningsState,
  MatchHighlight,
  Vec3,
} from './types';

export const HIGHLIGHT_REPLAY_DURATION_SEC = 3.2;

export function createInitialHighlightReplayState(): HighlightReplayState {
  return {
    active: false,
    highlight: null,
    progress: 0,
    speed: 0.5,
    playing: false,
    returnScreen: 'playing',
    returnPhase: 'dead_ball',
  };
}

export function ensureHighlightFrames(params: {
  frames: BallTelemetryFrame[];
  pitchPoint: Vec3;
  impactPoint: Vec3 | null;
  isBoundaryFour: boolean;
  isBoundarySix: boolean;
  shotAngleDeg: number | null;
  shotDistanceM: number | null;
}): BallTelemetryFrame[] {
  const { frames, pitchPoint, impactPoint, isBoundaryFour, isBoundarySix, shotAngleDeg, shotDistanceM } = params;
  if (frames.length >= 4) {
    return frames.map((f) => ({
      tSec: f.tSec,
      pos: { ...f.pos },
      vel: { ...f.vel },
      hasBouncedOnPitch: f.hasBouncedOnPitch,
    }));
  }

  // Synthesize a clean physical arc when an event was triggered instantaneously (e.g. unit tests)
  const releasePos: Vec3 = { x: 0.42, y: 1.95, z: -9.8 };
  const contactPos: Vec3 = impactPoint ?? { x: pitchPoint.x * 0.4, y: 0.42, z: 9.15 };
  const outFrames: BallTelemetryFrame[] = [];

  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    if (u <= 0.58) {
      const a = u / 0.58;
      const x = releasePos.x + (pitchPoint.x - releasePos.x) * a;
      const z = releasePos.z + (pitchPoint.z - releasePos.z) * a;
      const y = releasePos.y * (1 - a * a) + 0.04;
      outFrames.push({ tSec: u * 0.65, pos: { x, y, z }, vel: { x: 0, y: -3, z: 32 }, hasBouncedOnPitch: false });
    } else {
      const a = (u - 0.58) / 0.42;
      const x = pitchPoint.x + (contactPos.x - pitchPoint.x) * a;
      const z = pitchPoint.z + (contactPos.z - pitchPoint.z) * a;
      const y = 0.04 + Math.sin(a * Math.PI * 0.62) * contactPos.y;
      outFrames.push({ tSec: u * 0.65, pos: { x, y, z }, vel: { x: 0, y: 1.2, z: 30 }, hasBouncedOnPitch: true });
    }
  }

  if (shotAngleDeg !== null && (shotDistanceM !== null || isBoundaryFour || isBoundarySix)) {
    const dist = shotDistanceM ?? (isBoundarySix ? 74 : isBoundaryFour ? 65 : 28);
    const rad = (shotAngleDeg * Math.PI) / 180;
    const endX = Math.sin(rad) * dist;
    const endZ = contactPos.z - Math.cos(rad) * dist;
    const apexY = isBoundarySix ? 14 : isBoundaryFour ? 3.2 : 1.8;

    for (let j = 1; j <= 16; j++) {
      const b = j / 16;
      const x = contactPos.x + (endX - contactPos.x) * b;
      const z = contactPos.z + (endZ - contactPos.z) * b;
      const y = Math.max(0.036, contactPos.y * (1 - b) + Math.sin(b * Math.PI) * apexY);
      outFrames.push({
        tSec: 0.65 + b * 1.45,
        pos: { x, y, z },
        vel: { x: (endX - contactPos.x) / 1.45, y: 0, z: (endZ - contactPos.z) / 1.45 },
        hasBouncedOnPitch: true,
      });
    }
  }

  return outFrames;
}

export function interpolateHighlightPosition(
  frames: BallTelemetryFrame[],
  progress: number,
): { pos: Vec3; trail: Vec3[]; hasBounced: boolean } {
  if (frames.length === 0) {
    return { pos: { x: 0, y: 0.5, z: 0 }, trail: [], hasBounced: false };
  }
  if (frames.length === 1) {
    return {
      pos: { ...frames[0].pos },
      trail: [{ ...frames[0].pos }],
      hasBounced: frames[0].hasBouncedOnPitch,
    };
  }

  const p = clamp(progress, 0, 1);
  const fIdx = p * (frames.length - 1);
  const lo = Math.floor(fIdx);
  const hi = Math.min(frames.length - 1, lo + 1);
  const alpha = fIdx - lo;
  const a = frames[lo];
  const b = frames[hi];

  const pos: Vec3 = {
    x: a.pos.x + (b.pos.x - a.pos.x) * alpha,
    y: a.pos.y + (b.pos.y - a.pos.y) * alpha,
    z: a.pos.z + (b.pos.z - a.pos.z) * alpha,
  };

  const startIdx = Math.max(0, lo - 26);
  const trail = frames.slice(startIdx, lo + 1).map((f) => ({ ...f.pos }));
  trail.push({ ...pos });

  return { pos, trail, hasBounced: a.hasBouncedOnPitch || b.hasBouncedOnPitch };
}

export interface BuildHighlightEventInput {
  inningsNumber: 1 | 2;
  prevInnings: InningsState;
  nextInnings: InningsState;
  runsScored: number;
  isWicket: boolean;
  isBoundaryFour?: boolean;
  isBoundarySix?: boolean;
  dismissalBanner?: string;
  deliveryType: DeliveryType;
  speedKmh: number;
  shotDistanceM?: number;
  shotAngleDeg?: number;
  pitchPoint: Vec3;
  impactPoint: Vec3 | null;
  frames: BallTelemetryFrame[];
  createdAtBallIndex: number;
}

export function buildHighlightsFromBallEvent(input: BuildHighlightEventInput): MatchHighlight[] {
  const {
    inningsNumber,
    prevInnings,
    nextInnings,
    runsScored,
    isWicket,
    isBoundaryFour = false,
    isBoundarySix = false,
    dismissalBanner,
    deliveryType,
    speedKmh,
    shotDistanceM,
    shotAngleDeg,
    pitchPoint,
    impactPoint,
    frames,
    createdAtBallIndex,
  } = input;

  const activeBowlerIdx = getActiveBowlerIndex(prevInnings.legalBalls, prevInnings.oversLimit);
  const prevBowler = prevInnings.bowlers[activeBowlerIdx];
  const nextBowler = nextInnings.bowlers[activeBowlerIdx];
  const bowlerName = nextBowler?.playerName ?? 'Bowler';

  const prevBatter = prevInnings.batters.find((b) => b.slot === prevInnings.strikerSlot);
  const nextBatter = nextInnings.batters.find((b) => b.slot === prevInnings.strikerSlot);
  const batterName = nextBatter?.playerName ?? 'Batter';

  const batTeam = getTeamById(nextInnings.battingTeamId);
  const overBallText = `${formatOvers(nextInnings.legalBalls)} ov`;
  const teamScoreText = `${batTeam.shortName} ${nextInnings.runs}/${nextInnings.wickets}`;

  let category: HighlightCategory | null = null;
  let title = '';
  let description = '';

  const isHatTrick = Boolean(nextBowler && nextBowler.hatTricks > (prevBowler?.hatTricks ?? 0));
  const isFiveWkts = Boolean(
    nextBowler && nextBowler.wickets >= 5 && (prevBowler?.wickets ?? 0) < 5,
  );
  const isCentury = Boolean(prevBatter && nextBatter && nextBatter.runs >= 100 && prevBatter.runs < 100);
  const isFifty = Boolean(prevBatter && nextBatter && nextBatter.runs >= 50 && prevBatter.runs < 50);

  if (isHatTrick) {
    category = 'milestone';
    title = `Hat-Trick! · ${bowlerName}`;
    description = `3 wickets in 3 balls! ${dismissalBanner ?? 'Wicket'} dismisses ${batterName}.`;
  } else if (isFiveWkts && nextBowler) {
    category = 'milestone';
    title = `5-Wicket Haul · ${bowlerName}`;
    description = `${bowlerName} reaches ${nextBowler.wickets}/${nextBowler.runs} with ${dismissalBanner ?? 'a decisive strike'}.`;
  } else if (isCentury && nextBatter) {
    category = 'milestone';
    title = `Century! · ${batterName} ${nextBatter.runs}`;
    description = `Landmark 100 off ${nextBatter.balls} balls (${nextBatter.fours}x4, ${nextBatter.sixes}x6).`;
  } else if (isFifty && nextBatter) {
    category = 'milestone';
    title = `Half-Century! · ${batterName} ${nextBatter.runs}`;
    description = `Reaches 50 off ${nextBatter.balls} balls${isBoundarySix ? ' with a towering SIX!' : isBoundaryFour ? ' with a crisp boundary!' : '.'}`;
  } else if (isWicket) {
    category = 'wicket';
    const cleanBanner = dismissalBanner?.trim() || 'WICKET!';
    title = `${cleanBanner} · ${batterName}`;
    description = `${bowlerName} breaks through${nextBatter?.dismissalText ? ` (${nextBatter.dismissalText})` : ''}.`;
  } else if (isBoundarySix) {
    category = 'six';
    title = `Maximum Six · ${batterName}`;
    const distNote = shotDistanceM ? ` (${Math.round(shotDistanceM)}m)` : '';
    description = `Sends ${bowlerName} over the ropes${distNote} at ${Math.round(speedKmh)} km/h.`;
  } else if (isBoundaryFour) {
    category = 'four';
    title = `Boundary Four · ${batterName}`;
    description = `Pierces the infield off ${bowlerName} to reach the boundary.`;
  }

  if (!category) return [];

  const normalizedFrames = ensureHighlightFrames({
    frames,
    pitchPoint,
    impactPoint,
    isBoundaryFour,
    isBoundarySix,
    shotAngleDeg: shotAngleDeg ?? null,
    shotDistanceM: shotDistanceM ?? null,
  });

  return [
    {
      id: `hl-${inningsNumber}-${createdAtBallIndex}-${category}`,
      inningsNumber,
      overBallText,
      teamScoreText,
      category,
      title,
      description,
      batterName,
      bowlerName,
      runsScored,
      speedKmh: Math.round(speedKmh),
      deliveryType,
      shotDistanceM: shotDistanceM !== undefined ? Math.round(shotDistanceM) : null,
      shotAngleDeg: shotAngleDeg !== undefined ? Math.round(shotAngleDeg) : null,
      isWicket,
      isBoundaryFour,
      isBoundarySix,
      pitchPoint: { ...pitchPoint },
      impactPoint: impactPoint ? { ...impactPoint } : null,
      frames: normalizedFrames,
      createdAtBallIndex,
    },
  ];
}

export function filterHighlights(
  highlights: MatchHighlight[],
  filter: HighlightFilter,
): MatchHighlight[] {
  if (filter === 'all') return highlights;
  if (filter === 'wicket') {
    return highlights.filter((h) => h.category === 'wicket' || h.isWicket);
  }
  if (filter === 'milestone') {
    return highlights.filter((h) => h.category === 'milestone');
  }
  return highlights.filter(
    (h) => h.category === 'six' || h.category === 'four' || h.isBoundarySix || h.isBoundaryFour,
  );
}

export function syncHighlightsOnDrsDecision(params: {
  highlights: MatchHighlight[];
  inningsNumber: 1 | 2;
  ballIndex: number;
  finalDecision: 'out' | 'not_out';
  wicketHighlightInput?: BuildHighlightEventInput;
}): MatchHighlight[] {
  const { highlights, inningsNumber, ballIndex, finalDecision, wicketHighlightInput } = params;
  if (finalDecision === 'not_out') {
    return highlights.filter(
      (h) => !(h.inningsNumber === inningsNumber && h.createdAtBallIndex === ballIndex && h.isWicket),
    );
  }

  const alreadyHasWicket = highlights.some(
    (h) => h.inningsNumber === inningsNumber && h.createdAtBallIndex === ballIndex && h.isWicket,
  );
  if (alreadyHasWicket || !wicketHighlightInput) {
    return highlights;
  }
  const created = buildHighlightsFromBallEvent(wicketHighlightInput);
  return created.length > 0 ? [...created, ...highlights] : highlights;
}
