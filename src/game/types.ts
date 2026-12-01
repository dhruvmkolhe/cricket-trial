export type GameMode = 'quick' | 'tournament' | 'practice';

export type ScreenState = 'title' | 'playing' | 'paused' | 'gameover';

export type PlayerRole = 'batting' | 'bowling';

export type InningsPhase =
  | 'pre_delivery'
  | 'run_up'
  | 'ball_in_flight'
  | 'ball_hit'
  | 'dead_ball'
  | 'umpire_appeal'
  | 'drs_review'
  | 'highlight_replay'
  | 'rain_delay'
  | 'innings_break';

export type CameraPreset = 'broadcast' | 'batter' | 'bowler' | 'chase' | 'aerial';

export type QualityTier = 'high' | 'medium' | 'low';

export type RenderBackend = 'webgl2' | 'webgl1' | 'canvas2d';

export type RenderPreference = 'auto' | 'webgl' | 'canvas2d';

export type DeliveryType =
  | 'fast'
  | 'inswing'
  | 'outswing'
  | 'offspin'
  | 'legspin'
  | 'yorker'
  | 'bouncer';

export type TimingQuality = 'perfect' | 'good' | 'early' | 'late' | 'edge' | 'miss';

export type DismissalType = 'bowled' | 'caught' | 'lbw' | 'runout' | null;

export type StadiumId = 'championship' | 'heritage' | 'harbor' | 'floodlight';

export type StadiumTimeOfDay = 'day' | 'golden' | 'dusk' | 'night';

export type WeatherCondition = 'sunshine' | 'clouds' | 'light_rain' | 'rain_delay';

export type WeatherSelection = 'dynamic' | 'sunshine' | 'clouds' | 'light_rain';

export interface WeatherState {
  selection: WeatherSelection;
  condition: WeatherCondition;
  label: string;
  shortLabel: string;
  swingMultiplier: number;
  bounceMultiplier: number;
  visibilityFactor: number; // 0..1 (1 = clear, lower = mist/fog)
  fogMultiplier: number;
  lightMultiplier: number;
  rainIntensity: number; // 0..1
  rainDelayRemainingSec: number;
  rainDelaysCount: number;
  nextShiftBall: number;
}

export type PitchConditionType = 'green_top' | 'flat' | 'dusty' | 'cracked';

export interface PitchConditionState {
  condition: PitchConditionType;
  label: string;
  shortLabel: string;
  description: string;
  bounceMultiplier: number;
  spinFrictionMultiplier: number;
  pitchWear: number; // 0..1
  tintColor: string;
  nextShiftBall: number;
}

export type UmpireSignalType =
  | 'idle'
  | 'appealing'
  | 'out'
  | 'not_out'
  | 'four'
  | 'six'
  | 'wide';

export type UmpireAppealReason = 'lbw' | 'caught_behind' | 'close_catch';

export interface UmpireState {
  signal: UmpireSignalType;
  appealStage: 'none' | 'appealing' | 'decided';
  appealReason: UmpireAppealReason | null;
  decision: 'out' | 'not_out' | null;
  outProbability: number;
  stageTimer: number;
  stageDuration: number;
  signalTimer: number;
  appealsTotal: number;
  outsGiven: number;
  notOutsGiven: number;
}

export type DrsPitchingZone = 'outside_leg' | 'in_line' | 'outside_off';
export type DrsImpactZone = 'outside_leg' | 'in_line' | 'outside_off' | 'too_high';
export type DrsWicketVerdict = 'hitting' | 'umpires_call' | 'missing';
export type DrsReviewStatus = 'pending' | 'successful' | 'umpires_call' | 'unsuccessful';
export type DrsStage = 'replay' | 'ball_tracking' | 'ultra_edge' | 'verdict';

export interface BallTelemetryFrame {
  tSec: number;
  pos: Vec3;
  vel: Vec3;
  hasBouncedOnPitch: boolean;
}

export interface HawkeyeAnalysis {
  pitchPoint: Vec3;
  impactPoint: Vec3;
  stumpProjectedPoint: Vec3;
  pitchingZone: DrsPitchingZone;
  impactZone: DrsImpactZone;
  wicketVerdict: DrsWicketVerdict;
  shotOffered: boolean;
  lbwOut: boolean;
  isUmpiresCall: boolean;
  projectedFrames: Vec3[];
  summary: string;
}

export interface UltraEdgeSample {
  binIndex: number;
  timeSec: number;
  amplitude: number; // 0..1 normalized
  inBatWindow: boolean;
  isSpike: boolean;
}

export interface UltraEdgeAnalysis {
  samples: UltraEdgeSample[];
  batPassTimeSec: number;
  durationSec: number;
  peakAmplitude: number;
  peakTimeSec: number;
  spikeOffsetMs: number;
  minBatDistanceM: number;
  edgeDetected: boolean;
  padImpactDetected: boolean;
  verdictLabel: string;
}

export interface DrsReviewState {
  active: boolean;
  stage: DrsStage;
  replayProgress: number; // 0..1
  autoResumeSec: number;
  battingReviewsRemaining: number;
  bowlingReviewsRemaining: number;
  reviewEligible: boolean;
  eligibleTeamRole: PlayerRole | null;
  originalDecision: 'out' | 'not_out' | null;
  appealReason: UmpireAppealReason | null;
  hawkeye: HawkeyeAnalysis | null;
  ultraEdge: UltraEdgeAnalysis | null;
  replayFrames: BallTelemetryFrame[];
  finalDecision: 'out' | 'not_out' | null;
  reviewStatus: DrsReviewStatus;
  verdictHeadline: string | null;
  verdictDetail: string | null;
}

export interface StadiumConfig {
  id: StadiumId;
  name: string;
  shortName: string;
  city: string;
  timeOfDay: StadiumTimeOfDay;
  conditionLabel: string;
  pitchBounceScale: number;
  skyColor: string;
  fogColor: string;
  fogDensity: number;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  turbidity: number;
  rayleigh: number;
  sunColor: string;
  sunIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  turfPrimary: string;
  turfSecondary: string;
  outerParkColor: string;
  pitchColorLight: string;
  pitchColorDark: string;
  bowlColor: string;
  roofColor: string;
  accentColor: string;
  scoreboardTitle: string;
  scoreboardSubtitle: string;
}

export type CelebrationType =
  | 'four'
  | 'six'
  | 'wicket'
  | 'fifty'
  | 'century'
  | 'hattrick'
  | 'five_wickets'
  | 'victory';

export interface CelebrationState {
  type: CelebrationType;
  actorRole: 'batter' | 'bowler' | 'team';
  title: string;
  subtitle: string;
  remainingSec: number;
  durationSec: number;
}

export type HighlightCategory = 'wicket' | 'milestone' | 'six' | 'four';

export type HighlightFilter = 'all' | 'wicket' | 'milestone' | 'boundary';

export interface MatchHighlight {
  id: string;
  inningsNumber: 1 | 2;
  overBallText: string;
  teamScoreText: string;
  category: HighlightCategory;
  title: string;
  description: string;
  batterName: string;
  bowlerName: string;
  runsScored: number;
  speedKmh: number;
  deliveryType: DeliveryType;
  shotDistanceM: number | null;
  shotAngleDeg: number | null;
  isWicket: boolean;
  isBoundaryFour: boolean;
  isBoundarySix: boolean;
  pitchPoint: Vec3;
  impactPoint: Vec3 | null;
  frames: BallTelemetryFrame[];
  createdAtBallIndex: number;
}

export interface HighlightReplayState {
  active: boolean;
  highlight: MatchHighlight | null;
  progress: number;
  speed: 0.5 | 1;
  playing: boolean;
  returnScreen: ScreenState;
  returnPhase: InningsPhase;
}

export type MatchTurningEventType = 'drs' | 'rain_delay';

export interface MatchTurningEvent {
  id: string;
  type: MatchTurningEventType;
  inningsNumber: 1 | 2;
  overBallText: string;
  teamScoreText: string;
  title: string;
  detail: string;
  overturned?: boolean;
  appealReason?: UmpireAppealReason;
  originalDecision?: 'out' | 'not_out';
  finalDecision?: 'out' | 'not_out';
  batterName?: string;
  bowlerName?: string;
}

export type ReportTurningPointCategory =
  | 'momentum'
  | 'collapse'
  | 'drs'
  | 'rain'
  | 'partnership'
  | 'milestone';

export interface ReportTurningPoint {
  id: string;
  category: ReportTurningPointCategory;
  tag: string;
  meta: string;
  title: string;
  description: string;
}

export interface PlayerOfTheMatchReport {
  playerName: string;
  teamId: string;
  teamName: string;
  teamShortName: string;
  squadRole: SquadRole;
  impactPoints: number;
  battingLine: string | null;
  bowlingLine: string | null;
  fieldingLine: string | null;
  citation: string;
}

export interface MatchReportData {
  isMatchComplete: boolean;
  headline: string;
  subheadline: string;
  verdictLabel: string;
  narrativeParagraphs: string[];
  playerOfTheMatch: PlayerOfTheMatchReport | null;
  topBatters: MatchPlayerRecord[];
  topBowlers: MatchPlayerRecord[];
  turningPoints: ReportTurningPoint[];
}

export interface TeamConfig {
  id: string;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  helmetColor: string;
  rating: number; // 1..100
}

export interface DeliveryConfig {
  type: DeliveryType;
  /** Target pitch X coordinate in meters (+X = off-side for RH batter, -X = leg-side) */
  targetX: number;
  /** Target pitch Z coordinate in meters (-10.06 bowler stumps to +10.06 batter stumps) */
  targetZ: number;
  /** Release speed in km/h (75..154) */
  paceKmh: number;
  /** Lateral swing acceleration in air (m/s^2) */
  swingAccel: number;
  /** Lateral spin kick on pitch bounce (m/s) */
  spinImpulseX: number;
  /** Release X offset (over/around wicket) */
  releaseX: number;
}

export interface ShotInput {
  /** Desired horizontal shot angle in degrees: 0 = straight (-Z), +90 = cover/point (+X), -90 = leg/pull (-X), +-150 = fine leg/third man (+Z) */
  directionDeg: number;
  /** True for lofted aerial shot (chance of 6, risk of catch) */
  lofted: boolean;
  /** Front-foot drive vs back-foot pull/cut */
  footwork: 'front' | 'back';
  /** Timing offset in seconds relative to ideal contact (negative = early, positive = late, 0 = dead center) */
  timingOffsetSec: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface BallPhysicsState {
  pos: Vec3;
  vel: Vec3;
  spin: Vec3;
  radius: number;
  active: boolean;
  hasBouncedOnPitch: boolean;
  bounces: number;
  hitByBat: boolean;
  caughtInAir: boolean;
  hitBoundary: 4 | 6 | 0;
  hitStumps: boolean;
  swingAccel: number;
  spinImpulseX: number;
  age: number;
  maxDistance: number;
  trail: Vec3[];
}

export interface FielderState {
  id: string;
  name: string;
  role: 'keeper' | 'bowler' | 'fielder';
  homePos: Vec3;
  pos: Vec3;
  vel: Vec3;
  hasBall: boolean;
  diving: boolean;
}

export interface BallOutcome {
  runs: number;
  isBoundaryFour: boolean;
  isBoundarySix: boolean;
  isWicket: boolean;
  dismissal: DismissalType;
  isWide: boolean;
  timing: TimingQuality;
  label: string;
  speedKmh: number;
}

export type PitchOutcomeCategory = 'dot' | 'runs' | 'four' | 'six' | 'wicket' | 'wide';

export interface PitchDeliveryMarker {
  id: number;
  /** World X coordinate where the ball pitched (+X = off-side, -X = leg-side) */
  pitchX: number;
  /** World Z coordinate where the ball pitched (-10.06 bowler stumps to +10.06 batter stumps) */
  pitchZ: number;
  runs: number;
  category: PitchOutcomeCategory;
  deliveryType: DeliveryType;
  speedKmh: number;
  label: string;
}

export interface BowlerSpellStats {
  runs: number;
  wickets: number;
  legalBalls: number;
}

export interface ExtrasBreakdown {
  byes: number;
  legByes: number;
  wides: number;
  noBalls: number;
  penaltyRuns: number;
}

export interface BatterInningsStats {
  playerName: string;
  slot: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dotBalls?: number;
  didBat: boolean;
  isOut: boolean;
  dismissalText: string;
}

export interface BowlerInningsStats {
  playerName: string;
  bowlerIdx: number;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
  dotBalls: number;
  foursConceded: number;
  sixesConceded: number;
  wides: number;
  noBalls: number;
  consecutiveWickets: number;
  maxConsecutiveWickets: number;
  hatTricks: number;
}

export interface FallOfWicketEntry {
  wicketNumber: number;
  runs: number;
  oversText: string;
  batterName: string;
  dismissalText: string;
}

export interface PartnershipStats {
  wicketNumber: number;
  batter1Name: string;
  batter2Name: string;
  batter1Runs: number;
  batter2Runs: number;
  runs: number;
  balls: number;
  isFirstWicket: boolean;
  isCurrent: boolean;
}

export interface FieldingStatsEntry {
  playerName: string;
  teamId: string;
  catches: number;
  runOuts: number;
  stumpings: number;
  droppedCatches: number;
  directHitRunOuts: number;
  assistedRunOuts: number;
}

export interface OverSummary {
  overNumber: number;
  runs: number;
  wickets: number;
  cumulativeRuns: number;
  requiredRunRate: number | null;
}

export interface WagonWheelShot {
  id: number;
  angleDeg: number;
  distanceM: number;
  runs: number;
  isFour: boolean;
  isSix: boolean;
  isWicket: boolean;
  batterName: string;
}

export interface RunDistribution {
  0: number;
  1: number;
  2: number;
  3: number;
  4: number;
  6: number;
}

export interface PhaseScoreSplit {
  powerplay: { runs: number; wickets: number; oversLabel: string };
  middle: { runs: number; wickets: number; oversLabel: string };
  death: { runs: number; wickets: number; oversLabel: string };
}

export interface PlayerCareerStats {
  playerName: string;
  teamId: string;
  matches: number;
  battingInnings: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  highestScore: number;
  highestNotOut: boolean;
  notOuts: number;
  ducks: number;
  thirties: number;
  fifties: number;
  hundreds: number;
  bowlingInnings: number;
  bowlingLegalBalls: number;
  maidens: number;
  runsConceded: number;
  wickets: number;
  bestBowlingWickets: number;
  bestBowlingRuns: number;
  dotBallsBowled: number;
  foursConceded: number;
  sixesConceded: number;
  widesBowled: number;
  noBallsBowled: number;
  fiveWicketHauls: number;
  tenWicketHauls: number;
  hatTricks: number;
  catches: number;
  runOuts: number;
  stumpings: number;
  droppedCatches: number;
  directHitRunOuts: number;
  assistedRunOuts: number;
}

export type CareerStatsMap = Record<string, PlayerCareerStats>;

export type SquadRole = 'Batter' | 'Wicketkeeper' | 'All-Rounder' | 'Bowler';

export interface PlayerProfileMeta {
  id: string;
  playerName: string;
  teamId: string;
  teamName: string;
  teamShortName: string;
  teamColor: string;
  jerseyNumber: number;
  battingSlot: number;
  squadRole: SquadRole;
  battingStyle: 'RHB' | 'LHB';
  bowlingStyle: string;
}

export interface MatchPlayerBattingRecord {
  inningsPlayed: number;
  didBat: boolean;
  isOut: boolean;
  dismissalText: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  boundaries: number;
  boundaryRuns: number;
  boundaryPct: string;
  dotBalls: number;
  strikeRate: number;
  strikeRateText: string;
}

export interface MatchPlayerBowlingRecord {
  didBowl: boolean;
  legalBalls: number;
  oversText: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  economyText: string;
  bowlingAverageText: string;
  bowlingStrikeRateText: string;
  dotBalls: number;
  foursConceded: number;
  sixesConceded: number;
  boundariesConceded: number;
  wides: number;
  noBalls: number;
  hatTricks: number;
}

export interface MatchPlayerFieldingRecord {
  catches: number;
  runOuts: number;
  stumpings: number;
  droppedCatches: number;
}

export interface MatchPlayerRecord extends PlayerProfileMeta {
  batting: MatchPlayerBattingRecord;
  bowling: MatchPlayerBowlingRecord;
  fielding: MatchPlayerFieldingRecord;
  career: PlayerCareerStats | null;
  hasActivity: boolean;
}

export interface MatchPlayerDatabase {
  updatedAtIso: string;
  matchTeams: [string, string];
  records: MatchPlayerRecord[];
  byId: Record<string, MatchPlayerRecord>;
  leaders: {
    topScorer: MatchPlayerRecord | null;
    mostBoundaries: MatchPlayerRecord | null;
    topWicketTaker: MatchPlayerRecord | null;
    bestEconomy: MatchPlayerRecord | null;
  };
}

export interface PlayerDatabaseFilterOptions {
  search?: string;
  teamId?: 'all' | string;
  roleFilter?: 'all' | 'batters' | 'bowlers' | 'active';
  sortBy?: 'runs' | 'strikeRate' | 'boundaries' | 'wickets' | 'economy';
}

export interface InningsState {
  battingTeamId: string;
  bowlingTeamId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversLimit: number;
  fours: number;
  sixes: number;
  wides: number;
  dotBalls: number;
  extras: ExtrasBreakdown;
  currentOverEvents: string[];
  recentBalls: string[];
  pitchHistory: PitchDeliveryMarker[];
  strikerSlot: number;
  nonStrikerSlot: number;
  strikerRuns: number;
  strikerBalls: number;
  nonStrikerRuns: number;
  nonStrikerBalls: number;
  bowlerWickets: number;
  bowlerRunsConceded: number;
  bowlerLegalBalls: number;
  bowlerSpells: Record<number, BowlerSpellStats>;
  batters: BatterInningsStats[];
  bowlers: Record<number, BowlerInningsStats>;
  fallOfWickets: FallOfWicketEntry[];
  partnerships: PartnershipStats[];
  fielding: Record<string, FieldingStatsEntry>;
  overSummaries: OverSummary[];
  wagonWheel: WagonWheelShot[];
  runDistribution: RunDistribution;
  currentOverRuns: number;
  currentOverWickets: number;
  currentOverHasExtra: boolean;
}

export type TournamentFormat = 'knockout4' | 'knockout8' | 'tri_series' | 'super_league';

export interface TournamentMatch {
  id: string;
  round: string;
  teamAId: string;
  teamBId: string;
  winnerId: string | null;
  summary: string | null;
}

export interface TournamentState {
  format: TournamentFormat;
  playerTeamId: string;
  matches: TournamentMatch[];
  currentMatchIndex: number;
  championId: string | null;
}

export interface BrowserCapabilities {
  webgl2: boolean;
  webgl1: boolean;
  isSoftwareGl: boolean;
  gpuRenderer: string;
  webAudio: boolean;
  touchSupported: boolean;
  hardwareConcurrency: number;
  deviceMemoryGb: number;
  recommendedQuality: QualityTier;
  recommendedBackend: RenderBackend;
  resolutionScale: number;
}

export type DifficultyTier = 'Rookie' | 'Balanced' | 'Competitive' | 'Master';

export interface PlayerPerformanceProfile {
  enabled: boolean;
  recentResults: Array<'W' | 'L' | 'T'>;
  recentTimingScores: number[];
}

export interface DynamicDifficultySnapshot {
  enabled: boolean;
  tier: DifficultyTier;
  skillRating: number; // 0..1
  matchesPlayed: number;
  wins: number;
  losses: number;
  winRate: number | null;
  timingConsistency: number | null; // 0..1
  aiPaceFactor: number;
  aiMovementFactor: number;
  aiDeliverySmartness: number;
  aiBattingRatingBoost: number;
  aiAttackAggression: number;
  playerTimingAssistFactor: number;
}

export interface MatchHudSnapshot {
  mode: GameMode;
  screen: ScreenState;
  phase: InningsPhase;
  playerRole: PlayerRole;
  inningsNumber: 1 | 2;
  targetRuns: number | null;
  battingTeam: TeamConfig;
  bowlingTeam: TeamConfig;
  innings: InningsState;
  firstInnings: InningsState | null;
  oversText: string;
  runRateText: string;
  requiredRateText: string | null;
  lastEventBanner: string | null;
  lastBallSpeedKmh: number;
  lastTiming: TimingQuality | null;
  selectedShotAngleDeg: number;
  loftedShot: boolean;
  footwork: 'front' | 'back';
  selectedDeliveryType: DeliveryType;
  aimTargetX: number;
  aimTargetZ: number;
  swingWindowOpen: boolean;
  swingMeterProgress: number; // 0..1 where 0.5 is ideal contact
  lastSwingMeterPos: number | null; // 0..1 position of player's last swing on the meter
  canAct: boolean;
  matchResultTitle: string | null;
  matchResultDetail: string | null;
  matchResultOutcome: 'won' | 'lost' | 'tied' | null;
  matchResultMargin: string | null;
  stadium: StadiumConfig;
  weather: WeatherState;
  pitchCondition: PitchConditionState;
  umpire: UmpireState;
  drs: DrsReviewState;
  activeCelebration: CelebrationState | null;
  tournament: TournamentState | null;
  practiceBestStreak: number;
  practiceHits: number;
  practiceSixes: number;
  autoplay: boolean;
  autoplaySpeed: 1 | 2;
  difficulty: DynamicDifficultySnapshot;
  playerDatabase: MatchPlayerDatabase;
  highlights: MatchHighlight[];
  highlightReplay: HighlightReplayState;
  turningEvents: MatchTurningEvent[];
}
