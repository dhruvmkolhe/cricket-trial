import { cricketAudio } from '../audio/cricketAudio';
import {
  DELIVERY_PRESETS,
  PITCH_CONSTANTS,
  clamp,
  createDeliveryState,
  evaluateBatBallImpact,
  stepBallPhysics,
} from './physics';
import {
  TEAMS,
  advanceTournamentAfterPlayerMatch,
  applyBallResultToInnings,
  calculateRequiredRate,
  calculateRunRate,
  chooseAiDelivery,
  chooseAiShot,
  createFielders,
  createInitialInnings,
  createTournamentState,
  estimateRunsFromFielding,
  formatOvers,
  getActiveBowlerIndex,
  getTeamById,
  isInningsComplete,
  stepFielders,
} from './rules';
import {
  appendMatchResult,
  appendTimingSample,
  computeDynamicDifficulty,
  createEmptyProfile,
  loadPerformanceProfile,
  savePerformanceProfile,
} from './difficulty';
import {
  commitMatchToCareer,
  loadCareerStats,
  resetCareerStats as clearStoredCareerStats,
  saveCareerStats,
} from './stats';
import {
  createVictoryCelebration,
  detectCelebrationEvent,
  getStadiumById,
} from './stadiums';
import {
  createInitialWeatherState,
  evaluateWeatherTransition,
  resumeFromRainDelay,
} from './weather';
import {
  createInitialPitchCondition,
  evaluatePitchTransition,
} from './pitchCondition';
import {
  createInitialUmpireState,
  evaluateAppealContext,
  setUmpireDeliverySignal,
  startUmpireAppeal,
  stepUmpireTimers,
} from './umpire';
import {
  DRS_AUTO_RESUME_SEC,
  DRS_INITIAL_REVIEWS,
  DRS_REPLAY_DURATION_SEC,
  analyzeHawkeyeTrajectory,
  analyzeUltraEdgeAudio,
  createInitialDrsState,
  interpolateTelemetryPosition,
  resolveDrsDecision,
} from './drs';
import {
  buildMatchPlayerDatabase,
  saveMatchPlayerDatabase,
} from './playerDatabase';
import {
  HIGHLIGHT_REPLAY_DURATION_SEC,
  buildHighlightsFromBallEvent,
  createInitialHighlightReplayState,
  interpolateHighlightPosition,
  syncHighlightsOnDrsDecision,
} from './highlights';
import type {
  BallPhysicsState,
  BallTelemetryFrame,
  CareerStatsMap,
  CelebrationState,
  DeliveryConfig,
  DeliveryType,
  DrsReviewState,
  DynamicDifficultySnapshot,
  FielderState,
  GameMode,
  HighlightReplayState,
  InningsPhase,
  InningsState,
  MatchHighlight,
  MatchHudSnapshot,
  MatchPlayerDatabase,
  MatchTurningEvent,
  PitchConditionState,
  PlayerPerformanceProfile,
  PlayerRole,
  ScreenState,
  StadiumId,
  TimingQuality,
  TournamentFormat,
  TournamentState,
  UmpireAppealReason,
  UmpireState,
  Vec3,
  WeatherSelection,
  WeatherState,
} from './types';

export interface VisualFxEvent {
  type: 'bat_hit' | 'bounce' | 'stumps' | 'boundary' | 'wicket' | 'firework';
  x: number;
  y: number;
  z: number;
  intensity: number;
  colorHex?: number;
}

export interface MatchConfigInput {
  mode: GameMode;
  oversLimit: number;
  playerTeamId: string;
  opponentTeamId: string;
  initialRole: PlayerRole;
  stadiumId?: StadiumId;
  weatherSelection?: WeatherSelection;
  autoplay?: boolean;
}

export class CricketMatchController {
  public mode: GameMode = 'quick';
  public screen: ScreenState = 'title';
  public phase: InningsPhase = 'pre_delivery';
  public playerRole: PlayerRole = 'batting';
  public inningsNumber: 1 | 2 = 1;
  public targetRuns: number | null = null;
  public oversLimit = 2;

  public playerTeamId = TEAMS[0].id;
  public opponentTeamId = TEAMS[1].id;
  public stadiumId: StadiumId = 'championship';
  public weatherSelection: WeatherSelection = 'dynamic';
  public weather: WeatherState;
  public pitchCondition: PitchConditionState;
  public umpire: UmpireState = createInitialUmpireState();
  public innings: InningsState;
  public firstInnings: InningsState | null = null;
  public firstInningsScore = 0;

  public tournament: TournamentState | null = null;

  public ball: BallPhysicsState;
  public fielders: FielderState[];

  // Interactive aiming & swing state
  public selectedShotAngleDeg = 18; // Slightly off-side drive default
  public loftedShot = false;
  public footwork: 'front' | 'back' = 'front';
  public batterSwingTimer = 0; // > 0 while bat animation runs
  public bowlerRunUpProgress = 0; // 0..1

  // Bowling controls (when playerRole === 'bowling')
  public selectedDeliveryType: DeliveryType = 'fast';
  public aimTargetX = 0.14;
  public aimTargetZ = 4.4;

  // Timing & physics timers
  public phaseTimer = 0;
  public hitstopTimer = 0;
  public cameraTrauma = 0;
  public stumpsBrokenEnd: 'batter' | 'bowler' | null = null;
  public stumpsBreakTimer = 0;
  public activeCelebration: CelebrationState | null = null;

  // Autoplay AI pilot state
  public autoplay = false;
  public autoplaySpeed: 1 | 2 = 1;
  private autoplayBowlingWaitTimer = 0;

  // Current delivery plan
  private currentDelivery: DeliveryConfig;
  private actualBounceX: number | null = null;
  private actualBounceZ: number | null = null;
  private currentBallIsNoBall = false;
  private swingAttemptedThisBall = false;
  private swingQueuedTimer = 0; // input buffering (0.14s)
  private aiShotEvaluatedThisBall = false;
  private lastBallSpeedKmh = 0;
  private lastTiming: TimingQuality | null = null;
  private lastSwingMeterPos: number | null = null;
  private lastEventBanner: string | null = null;
  private bannerClearTimer = 0;
  private matchResultTitle: string | null = null;
  private matchResultDetail: string | null = null;
  private matchResultOutcome: 'won' | 'lost' | 'tied' | null = null;
  private matchResultMargin: string | null = null;
  private pendingAppealContext: {
    reason: UmpireAppealReason;
    fielderPositionId?: string;
    fielderName?: string;
    notOutRuns: number;
    notOutExtraType?: 'bye' | 'leg_bye';
    fairCatchValid?: boolean;
  } | null = null;

  // DRS Review State & Physics Telemetry
  public drs: DrsReviewState = createInitialDrsState();
  public highlights: MatchHighlight[] = [];
  public turningEvents: MatchTurningEvent[] = [];
  public highlightReplay: HighlightReplayState = createInitialHighlightReplayState();
  private deliveryTelemetryFrames: BallTelemetryFrame[] = [];
  private highlightSampleAccum = 0;
  private recordedPitchPoint: Vec3 | null = null;
  private recordedImpactState: BallPhysicsState | null = null;
  private minBatDistanceM = 1.2;
  private batPassTimeSec = 0.45;
  private hadBatEdgeContact = false;
  private shotOfferedThisBall = false;
  private padCheckedThisBall = false;
  private deferredInningsFinish = false;
  private lastAppealSnapshot: {
    preInnings: InningsState;
    ballIndex?: number;
    outcomeMeta: {
      isNoBall: boolean;
      pitchX: number;
      pitchZ: number;
      deliveryType: DeliveryType;
      speedKmh: number;
      shotAngleDeg?: number;
      shotDistanceM?: number;
      targetRuns: number | null;
    };
    appealReason: UmpireAppealReason;
    fielderPositionId?: string;
    fielderName?: string;
    notOutRuns: number;
    notOutExtraType?: 'bye' | 'leg_bye';
    fairCatchValid?: boolean;
    originalDecision: 'out' | 'not_out';
    frames: BallTelemetryFrame[];
    pitchPoint: Vec3;
    impactState: BallPhysicsState;
    shotOffered: boolean;
    batPassTimeSec: number;
    minBatDistanceM: number;
    hadBatEdgeContact: boolean;
  } | null = null;

  // Practice telemetry
  public practiceStreak = 0;
  public practiceBestStreak = 0;
  public practiceHits = 0;
  public practiceSixes = 0;

  // Dynamic Difficulty & Career Statistics & Live Match Player Database
  private performanceProfile: PlayerPerformanceProfile;
  public difficulty: DynamicDifficultySnapshot;
  public careerStats: CareerStatsMap;
  public playerDatabase: MatchPlayerDatabase;

  // Listeners for HUD & VFX
  private onSnapshotChange?: (snap: MatchHudSnapshot) => void;
  private onFxEvent?: (fx: VisualFxEvent) => void;
  private hudSyncAccumulator = 0;
  private lastSwingWindowOpen = false;

  constructor(
    onSnapshotChange?: (snap: MatchHudSnapshot) => void,
    onFxEvent?: (fx: VisualFxEvent) => void,
  ) {
    this.onSnapshotChange = onSnapshotChange;
    this.onFxEvent = onFxEvent;
    this.performanceProfile = loadPerformanceProfile();
    this.difficulty = computeDynamicDifficulty(this.performanceProfile);
    this.careerStats = loadCareerStats();
    this.weather = createInitialWeatherState(this.stadiumId, this.weatherSelection);
    this.pitchCondition = createInitialPitchCondition(this.stadiumId, this.weather.condition);
    this.innings = createInitialInnings(this.playerTeamId, this.opponentTeamId, this.oversLimit);
    this.playerDatabase = buildMatchPlayerDatabase({
      firstInnings: this.firstInnings,
      innings: this.innings,
      careerStats: this.careerStats,
    });
    this.currentDelivery = chooseAiDelivery(0, null, 0, this.difficulty);
    this.ball = createDeliveryState(this.currentDelivery);
    this.ball.active = false;
    this.fielders = createFielders();
  }

  private syncPlayerDatabase(persist = true): void {
    this.playerDatabase = buildMatchPlayerDatabase({
      firstInnings: this.firstInnings,
      innings: this.innings,
      careerStats: this.careerStats,
    });
    if (persist) {
      saveMatchPlayerDatabase(this.playerDatabase);
    }
  }

  public setCallbacks(
    onSnapshotChange: (snap: MatchHudSnapshot) => void,
    onFxEvent: (fx: VisualFxEvent) => void,
  ): void {
    this.onSnapshotChange = onSnapshotChange;
    this.onFxEvent = onFxEvent;
  }

  public startNewMatch(config: MatchConfigInput, existingTournament: TournamentState | null = null): void {
    this.mode = config.mode;
    this.oversLimit = config.oversLimit;
    this.playerTeamId = config.playerTeamId;
    this.opponentTeamId = config.opponentTeamId;
    if (config.stadiumId) {
      this.stadiumId = config.stadiumId;
    }
    if (config.weatherSelection) {
      this.weatherSelection = config.weatherSelection;
    }
    if (typeof config.autoplay === 'boolean') {
      this.autoplay = config.autoplay;
    }
    this.playerRole = config.mode === 'practice' ? 'batting' : config.initialRole;
    this.tournament = existingTournament;

    this.inningsNumber = 1;
    this.targetRuns = null;
    this.firstInnings = null;
    this.firstInningsScore = 0;
    this.matchResultTitle = null;
    this.matchResultDetail = null;
    this.matchResultOutcome = null;
    this.matchResultMargin = null;
    this.activeCelebration = null;
    this.weather = createInitialWeatherState(this.stadiumId, this.weatherSelection);
    this.pitchCondition = createInitialPitchCondition(this.stadiumId, this.weather.condition);
    this.umpire = createInitialUmpireState();
    this.drs = createInitialDrsState(DRS_INITIAL_REVIEWS, DRS_INITIAL_REVIEWS);
    this.highlights = [];
    this.turningEvents = [];
    this.highlightReplay = createInitialHighlightReplayState();
    this.pendingAppealContext = null;
    this.lastAppealSnapshot = null;
    this.deferredInningsFinish = false;

    const battingId = this.playerRole === 'batting' ? this.playerTeamId : this.opponentTeamId;
    const bowlingId = this.playerRole === 'batting' ? this.opponentTeamId : this.playerTeamId;

    this.innings = createInitialInnings(battingId, bowlingId, this.oversLimit);
    this.fielders = createFielders();
    this.screen = 'playing';
    this.stumpsBrokenEnd = null;
    this.lastEventBanner = null;
    this.lastTiming = null;
    this.lastSwingMeterPos = null;
    this.lastBallSpeedKmh = 0;
    this.practiceStreak = 0;

    this.syncPlayerDatabase(true);
    this.prepareNextDelivery(true);
    this.emitSnapshot();
  }

  public setStadium(stadiumId: StadiumId): void {
    this.stadiumId = stadiumId;
    if (this.screen === 'title') {
      this.weather = createInitialWeatherState(this.stadiumId, this.weatherSelection);
      this.pitchCondition = createInitialPitchCondition(this.stadiumId, this.weather.condition);
    }
    this.emitSnapshot();
  }

  public setWeatherSelection(selection: WeatherSelection): void {
    this.weatherSelection = selection;
    this.weather = createInitialWeatherState(this.stadiumId, selection);
    if (this.screen === 'title') {
      this.pitchCondition = createInitialPitchCondition(this.stadiumId, this.weather.condition);
    }
    this.emitSnapshot();
  }

  public skipRainDelay(): void {
    if (this.phase !== 'rain_delay') return;
    this.weather = resumeFromRainDelay(this.weather, this.innings.legalBalls);
    const pitchShift = evaluatePitchTransition(this.pitchCondition, {
      legalBalls: this.innings.legalBalls,
      oversLimit: this.oversLimit,
      inningsNumber: this.inningsNumber,
      stadiumId: this.stadiumId,
      weatherCondition: this.weather.condition,
      forceEvaluate: true,
    });
    this.pitchCondition = pitchShift.pitchCondition;
    this.lastEventBanner = `COVERS OFF · ${this.weather.label.toUpperCase()}`;
    this.bannerClearTimer = 2.4;
    this.prepareNextDelivery(true);
    this.emitSnapshot();
  }

  public setAutoplay(enabled: boolean): void {
    this.autoplay = enabled;
    if (enabled && this.playerRole === 'bowling' && this.phase === 'pre_delivery') {
      this.autoplayBowlingWaitTimer = 0.45;
    }
    if (enabled && this.playerRole === 'batting' && this.phase === 'pre_delivery') {
      this.phaseTimer = Math.min(this.phaseTimer, 0.45);
    }
    this.emitSnapshot();
  }

  public toggleAutoplay(): void {
    this.setAutoplay(!this.autoplay);
  }

  public setAutoplaySpeed(speed: 1 | 2): void {
    this.autoplaySpeed = speed;
    this.emitSnapshot();
  }

  public cycleAutoplaySpeed(): void {
    this.setAutoplaySpeed(this.autoplaySpeed === 1 ? 2 : 1);
  }

  public startTournament(
    playerTeamId: string,
    oversLimit: number,
    format: TournamentFormat = 'knockout4',
    stadiumId?: StadiumId,
    autoplay?: boolean,
    weatherSelection?: WeatherSelection,
    preferredOpponentId?: string,
  ): void {
    const tourney = createTournamentState(playerTeamId, format, preferredOpponentId);
    const firstMatch = tourney.matches[0];
    this.startNewMatch(
      {
        mode: 'tournament',
        oversLimit,
        playerTeamId,
        opponentTeamId: firstMatch.teamBId,
        initialRole: 'batting',
        stadiumId: stadiumId ?? this.stadiumId,
        weatherSelection: weatherSelection ?? this.weatherSelection,
        autoplay,
      },
      tourney,
    );
  }

  public advanceToNextTournamentMatch(): void {
    if (!this.tournament) return;
    const match = this.tournament.matches[this.tournament.currentMatchIndex];
    if (!match || match.winnerId) return;
    const opponentId = match.teamAId === this.tournament.playerTeamId ? match.teamBId : match.teamAId;
    this.startNewMatch(
      {
        mode: 'tournament',
        oversLimit: this.oversLimit,
        playerTeamId: this.tournament.playerTeamId,
        opponentTeamId: opponentId,
        initialRole: 'batting',
        stadiumId: this.stadiumId,
      },
      this.tournament,
    );
  }

  public setScreen(screen: ScreenState): void {
    this.screen = screen;
    this.emitSnapshot();
  }

  public setDdaEnabled(enabled: boolean): void {
    this.performanceProfile = { ...this.performanceProfile, enabled };
    savePerformanceProfile(this.performanceProfile);
    this.difficulty = computeDynamicDifficulty(this.performanceProfile);
    this.emitSnapshot();
  }

  public resetDifficultyProfile(): void {
    this.performanceProfile = createEmptyProfile(this.performanceProfile.enabled);
    savePerformanceProfile(this.performanceProfile);
    this.difficulty = computeDynamicDifficulty(this.performanceProfile);
    this.emitSnapshot();
  }

  public resetCareerStats(): void {
    this.careerStats = clearStoredCareerStats();
    this.syncPlayerDatabase(true);
    this.emitSnapshot();
  }

  public adjustShotAngle(deltaDeg: number): void {
    this.selectedShotAngleDeg = clamp(this.selectedShotAngleDeg + deltaDeg, -165, 165);
    this.emitSnapshot();
  }

  public setShotAngle(deg: number): void {
    this.selectedShotAngleDeg = clamp(deg, -165, 165);
    this.emitSnapshot();
  }

  public toggleLofted(force?: boolean): void {
    this.loftedShot = typeof force === 'boolean' ? force : !this.loftedShot;
    this.emitSnapshot();
  }

  public setFootwork(foot: 'front' | 'back'): void {
    this.footwork = foot;
    this.emitSnapshot();
  }

  public selectDeliveryType(type: DeliveryType): void {
    this.selectedDeliveryType = type;
    const preset = DELIVERY_PRESETS[type];
    this.aimTargetX = preset.defaultX;
    this.aimTargetZ = preset.defaultZ;
    this.emitSnapshot();
  }

  public adjustBowlingTarget(dx: number, dz: number): void {
    this.aimTargetX = clamp(this.aimTargetX + dx, -0.9, 0.9);
    this.aimTargetZ = clamp(this.aimTargetZ + dz, -1.8, 8.8);
    this.emitSnapshot();
  }

  public setBowlingTarget(x: number, z: number): void {
    this.aimTargetX = clamp(x, -0.9, 0.9);
    this.aimTargetZ = clamp(z, -1.8, 8.8);
    this.emitSnapshot();
  }

  /** Triggered by Space / Click / Tap Bat / Bowl button */
  public triggerPrimaryAction(): void {
    if (this.screen !== 'playing') return;

    if (this.phase === 'innings_break') {
      this.beginSecondInnings();
      return;
    }

    if (this.phase === 'rain_delay') {
      this.skipRainDelay();
      return;
    }

    if (this.phase === 'umpire_appeal') {
      this.umpire = { ...this.umpire, stageTimer: Math.min(this.umpire.stageTimer, 0.02) };
      return;
    }

    if (this.phase === 'drs_review') {
      if (this.drs.stage !== 'verdict') {
        this.advanceDrsProgress(1.0);
      } else {
        this.finishDrsReview();
      }
      return;
    }

    if (this.playerRole === 'bowling' && this.phase === 'pre_delivery') {
      this.startDeliveryFromPlayerPlan();
      return;
    }

    if (this.playerRole === 'batting') {
      if (this.phase === 'pre_delivery') {
        // Allow impatient players to fast-forward pre_delivery countdown
        this.phaseTimer = Math.min(this.phaseTimer, 0.05);
        return;
      }
      if (this.phase === 'ball_in_flight' && !this.swingAttemptedThisBall) {
        this.swingQueuedTimer = 0.26; // Forgiving 260ms swing input buffer
        this.tryExecutePlayerSwing();
      }
    }
  }

  private getEffectiveDeliveryConfig(): DeliveryConfig {
    return {
      ...this.currentDelivery,
      swingAccel: this.currentDelivery.swingAccel * this.weather.swingMultiplier,
    };
  }

  private prepareNextDelivery(skipWeatherRoll = false): void {
    if (!skipWeatherRoll && this.mode !== 'practice') {
      const transition = evaluateWeatherTransition(
        this.weather,
        this.innings.legalBalls,
        this.stadiumId,
      );
      this.weather = transition.weather;
      const pitchShift = evaluatePitchTransition(this.pitchCondition, {
        legalBalls: this.innings.legalBalls,
        oversLimit: this.oversLimit,
        inningsNumber: this.inningsNumber,
        stadiumId: this.stadiumId,
        weatherCondition: this.weather.condition,
      });
      this.pitchCondition = pitchShift.pitchCondition;

      if (transition.banner) {
        this.lastEventBanner = transition.banner;
        this.bannerClearTimer = transition.triggeredRainDelay ? 3.2 : 2.2;
      } else if (pitchShift.banner) {
        this.lastEventBanner = pitchShift.banner;
        this.bannerClearTimer = 2.2;
      }
      if (transition.triggeredRainDelay) {
        const batTeam = getTeamById(this.innings.battingTeamId);
        const overBallText = formatOvers(this.innings.legalBalls);
        const teamScoreText = `${batTeam.shortName} ${this.innings.runs}/${this.innings.wickets}`;
        this.turningEvents.push({
          id: `turn-rain-${this.inningsNumber}-${this.innings.legalBalls}-${this.weather.rainDelaysCount}`,
          type: 'rain_delay',
          inningsNumber: this.inningsNumber,
          overBallText,
          teamScoreText,
          title: 'Rain Delay · Covers On',
          detail: `Showers halted play at ${overBallText} ov (${teamScoreText}), dampening bounce (${this.weather.bounceMultiplier.toFixed(2)}x) and amplifying air swing (${this.weather.swingMultiplier.toFixed(2)}x).`,
        });
        this.phase = 'rain_delay';
        this.ball.active = false;
        this.emitSnapshot();
        return;
      }
    }

    this.phase = 'pre_delivery';
    this.phaseTimer = this.playerRole === 'batting' ? (this.autoplay ? 0.45 : 0.9) : 999; // Batting auto-bowls after brief readiness pause
    this.autoplayBowlingWaitTimer = 0.55;
    this.bowlerRunUpProgress = 0;
    this.batterSwingTimer = 0;
    this.swingAttemptedThisBall = false;
    this.swingQueuedTimer = 0;
    this.aiShotEvaluatedThisBall = false;
    this.actualBounceX = null;
    this.actualBounceZ = null;
    this.currentBallIsNoBall = false;
    this.stumpsBrokenEnd = null;
    this.stumpsBreakTimer = 0;
    this.deliveryTelemetryFrames = [];
    this.highlightSampleAccum = 0;
    this.recordedPitchPoint = null;
    this.recordedImpactState = null;
    this.minBatDistanceM = 1.2;
    this.batPassTimeSec = 0.45;
    this.hadBatEdgeContact = false;
    this.shotOfferedThisBall = false;
    this.padCheckedThisBall = false;
    this.deferredInningsFinish = false;
    this.lastAppealSnapshot = null;
    this.drs = {
      ...this.drs,
      active: false,
      reviewEligible: false,
      eligibleTeamRole: null,
      originalDecision: null,
      appealReason: null,
    };

    for (const f of this.fielders) {
      f.hasBall = f.role === 'bowler';
      f.diving = false;
      f.pos.x = f.homePos.x;
      f.pos.z = f.homePos.z;
    }

    if (this.playerRole === 'batting') {
      this.currentDelivery = chooseAiDelivery(
        this.innings.legalBalls,
        this.targetRuns,
        this.innings.runs,
        this.difficulty,
      );
      this.aimTargetX = this.currentDelivery.targetX;
      this.aimTargetZ = this.currentDelivery.targetZ;
      this.selectedDeliveryType = this.currentDelivery.type;
    } else {
      const preset = DELIVERY_PRESETS[this.selectedDeliveryType];
      this.currentDelivery = {
        type: this.selectedDeliveryType,
        targetX: this.aimTargetX,
        targetZ: this.aimTargetZ,
        paceKmh: preset.paceKmh,
        swingAccel: preset.swingAccel,
        spinImpulseX: preset.spinImpulseX,
        releaseX: 0.42,
      };
    }

    this.ball = createDeliveryState(this.getEffectiveDeliveryConfig());
    this.ball.active = false;
    // Place ball in bowler's hand at start of runup
    this.ball.pos = { x: this.currentDelivery.releaseX, y: 1.35, z: -18.0 };
    this.ball.trail = [];
  }

  private startDeliveryFromPlayerPlan(): void {
    const preset = DELIVERY_PRESETS[this.selectedDeliveryType];
    this.currentDelivery = {
      type: this.selectedDeliveryType,
      targetX: this.aimTargetX,
      targetZ: this.aimTargetZ,
      paceKmh: preset.paceKmh,
      swingAccel: preset.swingAccel,
      spinImpulseX: preset.spinImpulseX,
      releaseX: 0.42,
    };
    this.phase = 'run_up';
    this.bowlerRunUpProgress = 0;
    this.emitSnapshot();
  }

  private releaseBall(): void {
    this.ball = createDeliveryState(this.getEffectiveDeliveryConfig());
    this.ball.active = true;
    this.deliveryTelemetryFrames = [
      {
        tSec: 0,
        pos: { ...this.ball.pos },
        vel: { ...this.ball.vel },
        hasBouncedOnPitch: false,
      },
    ];
    this.highlightSampleAccum = 0;
    this.recordedPitchPoint = null;
    this.recordedImpactState = null;
    this.minBatDistanceM = 1.2;
    this.batPassTimeSec = 0.45;
    this.hadBatEdgeContact = false;
    this.shotOfferedThisBall = false;
    this.padCheckedThisBall = false;
    this.lastBallSpeedKmh = Math.round(this.currentDelivery.paceKmh);
    this.lastTiming = null;
    this.lastSwingMeterPos = null;
    this.phase = 'ball_in_flight';
    this.phaseTimer = 0;
    this.emitSnapshot();
  }

  private computeSwingProgressFromOffset(timeOffsetSec: number): number {
    // timeOffsetSec < 0 = early (before batterHitZoneZ), 0 = ideal contact (0.50), > 0 = late
    return clamp(0.5 + timeOffsetSec / 1.1, 0.02, 0.98);
  }

  private computeSwingMeter(): { open: boolean; progress: number } {
    if (this.phase !== 'ball_in_flight' || this.ball.hitByBat) {
      return { open: false, progress: 0 };
    }
    const distToHit = PITCH_CONSTANTS.batterHitZoneZ - this.ball.pos.z;
    const vz = Math.max(12, this.ball.vel.z);
    const timeToHit = distToHit / vz;
    if (timeToHit > 0.95 || timeToHit < -0.28) {
      return { open: false, progress: 0 };
    }
    return {
      open: true,
      progress: this.computeSwingProgressFromOffset(-timeToHit),
    };
  }

  private tryExecutePlayerSwing(): void {
    if (this.swingAttemptedThisBall || this.ball.hitByBat) return;
    const vz = Math.max(12, this.ball.vel.z);
    const timeOffsetSec = (this.ball.pos.z - PITCH_CONSTANTS.batterHitZoneZ) / vz;

    // Wait while buffered if ball is still far away
    if (timeOffsetSec < -0.27) return;

    this.swingAttemptedThisBall = true;
    this.shotOfferedThisBall = true;
    this.swingQueuedTimer = 0;
    this.batterSwingTimer = 0.42;
    this.lastSwingMeterPos = this.computeSwingProgressFromOffset(timeOffsetSec);

    const impact = evaluateBatBallImpact(
      this.ball,
      {
        directionDeg: this.selectedShotAngleDeg,
        lofted: this.loftedShot,
        footwork: this.footwork,
        timingOffsetSec: timeOffsetSec,
      },
      0,
      this.difficulty.playerTimingAssistFactor,
    );

    this.performanceProfile = appendTimingSample(this.performanceProfile, impact.timing);
    savePerformanceProfile(this.performanceProfile);
    this.difficulty = computeDynamicDifficulty(this.performanceProfile);

    if (impact.connected) {
      this.onBatConnected(impact.timing, impact.exitSpeedMs);
    } else {
      this.lastTiming = 'miss';
    }
    this.emitSnapshot();
  }

  private onBatConnected(timing: TimingQuality, exitSpeedMs: number): void {
    this.phase = 'ball_hit';
    this.lastTiming = timing;
    this.ball.age = 0;
    this.highlightSampleAccum = 0;
    const isEdge = timing === 'edge';
    if (isEdge) {
      this.hadBatEdgeContact = true;
    }
    if (!this.recordedImpactState || isEdge) {
      this.recordedImpactState = {
        ...this.ball,
        pos: { ...this.ball.pos },
        vel: { ...this.ball.vel },
        spin: { ...this.ball.spin },
        trail: [],
      };
    }
    const lastT = this.deliveryTelemetryFrames[this.deliveryTelemetryFrames.length - 1]?.tSec ?? 0;
    if (this.deliveryTelemetryFrames.length < 180) {
      this.deliveryTelemetryFrames.push({
        tSec: lastT + 0.015,
        pos: { ...this.ball.pos },
        vel: { ...this.ball.vel },
        hasBouncedOnPitch: this.ball.hasBouncedOnPitch,
      });
    }
    cricketAudio.playBatCrack(clamp(exitSpeedMs / 36, 0.4, 1.25), isEdge);

    if (timing === 'perfect') {
      this.hitstopTimer = 0.045;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.55);
      this.practiceStreak += 1;
      this.practiceBestStreak = Math.max(this.practiceBestStreak, this.practiceStreak);
    } else if (timing === 'good') {
      this.hitstopTimer = 0.025;
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.25);
      this.practiceStreak += 1;
      this.practiceBestStreak = Math.max(this.practiceBestStreak, this.practiceStreak);
    } else {
      this.practiceStreak = 0;
    }

    if (this.mode === 'practice') {
      this.practiceHits += 1;
    }

    this.onFxEvent?.({
      type: 'bat_hit',
      x: this.ball.pos.x,
      y: this.ball.pos.y,
      z: this.ball.pos.z,
      intensity: timing === 'perfect' ? 1.0 : 0.55,
      colorHex: timing === 'perfect' ? 0xfbbf24 : 0xf8fafc,
    });
  }

  private beginUmpireAppeal(
    reason: UmpireAppealReason,
    outProbability: number,
    context: {
      reason: UmpireAppealReason;
      fielderPositionId?: string;
      fielderName?: string;
      notOutRuns: number;
      notOutExtraType?: 'bye' | 'leg_bye';
      fairCatchValid?: boolean;
    },
  ): void {
    this.phase = 'umpire_appeal';
    this.ball.active = false;
    this.pendingAppealContext = context;
    this.umpire = startUmpireAppeal(this.umpire, reason, outProbability);
    this.lastEventBanner = 'HOWZAT?! · UMPIRE APPEAL';
    this.bannerClearTimer = 2.0;
    cricketAudio.playAppealShout();
    this.emitSnapshot();
  }

  private resolveDeadBall(outcome: {
    runs: number;
    isWicket: boolean;
    isWide?: boolean;
    isNoBall?: boolean;
    extraType?: 'bye' | 'leg_bye' | 'penalty';
    dismissalKind?: 'bowled' | 'caught' | 'lbw' | 'stumped' | 'run_out';
    fielderPositionId?: string;
    isBoundaryFour?: boolean;
    isBoundarySix?: boolean;
    banner: string;
  }): void {
    this.phase = 'dead_ball';
    this.phaseTimer = 1.55;
    this.ball.active = false;
    this.lastEventBanner = outcome.banner;
    this.bannerClearTimer = 2.0;

    if (outcome.isBoundarySix) {
      this.umpire = setUmpireDeliverySignal(this.umpire, 'six');
      cricketAudio.playCrowdCheer('six');
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.65);
      if (this.mode === 'practice') this.practiceSixes += 1;
      this.onFxEvent?.({
        type: 'boundary',
        x: this.ball.pos.x,
        y: 1.5,
        z: this.ball.pos.z,
        intensity: 1,
        colorHex: 0xf59e0b,
      });
    } else if (outcome.isBoundaryFour) {
      this.umpire = setUmpireDeliverySignal(this.umpire, 'four');
      cricketAudio.playCrowdCheer('boundary');
      this.onFxEvent?.({
        type: 'boundary',
        x: this.ball.pos.x,
        y: 0.6,
        z: this.ball.pos.z,
        intensity: 0.75,
        colorHex: 0x38bdf8,
      });
    } else if (outcome.isWide) {
      this.umpire = setUmpireDeliverySignal(this.umpire, 'wide');
    } else if (outcome.isWicket) {
      if (this.umpire.appealStage !== 'decided') {
        this.umpire = setUmpireDeliverySignal(this.umpire, 'out');
      }
      cricketAudio.playCrowdCheer('wicket');
      this.practiceStreak = 0;
      this.onFxEvent?.({
        type: 'wicket',
        x: 0,
        y: 0.5,
        z: PITCH_CONSTANTS.batterStumpsZ,
        intensity: 1,
        colorHex: 0xef4444,
      });
    }

    const pitchX = this.actualBounceX ?? this.currentDelivery.targetX;
    const pitchZ = this.actualBounceZ ?? this.currentDelivery.targetZ;

    let shotAngleDeg: number | undefined;
    let shotDistanceM: number | undefined;
    if (this.ball.hitByBat) {
      const dx = this.ball.pos.x;
      const dz = this.ball.pos.z - PITCH_CONSTANTS.batterHitZoneZ;
      shotDistanceM = Math.hypot(dx, dz);
      shotAngleDeg = (Math.atan2(dx, -dz) * 180) / Math.PI;
    }

    if (this.ball.hitByBat && this.deliveryTelemetryFrames.length > 0 && this.deliveryTelemetryFrames.length < 180) {
      const lastT = this.deliveryTelemetryFrames[this.deliveryTelemetryFrames.length - 1].tSec;
      this.deliveryTelemetryFrames.push({
        tSec: lastT + 0.025,
        pos: { ...this.ball.pos },
        vel: { ...this.ball.vel },
        hasBouncedOnPitch: this.ball.hasBouncedOnPitch,
      });
    }

    const prevInnings = this.innings;
    const eventBallIndex = prevInnings.legalBalls + prevInnings.wides + 1;
    const outcomeMeta = {
      isNoBall: outcome.isNoBall ?? this.currentBallIsNoBall,
      pitchX,
      pitchZ,
      deliveryType: this.currentDelivery.type,
      speedKmh: this.currentDelivery.paceKmh,
      shotAngleDeg,
      shotDistanceM,
      targetRuns: this.targetRuns,
    };
    this.innings = applyBallResultToInnings(this.innings, {
      ...outcome,
      ...outcomeMeta,
    });

    if (this.lastAppealSnapshot) {
      this.lastAppealSnapshot.preInnings = prevInnings;
      this.lastAppealSnapshot.outcomeMeta = outcomeMeta;
      this.lastAppealSnapshot.ballIndex = eventBallIndex;
    }

    const newHighlights = buildHighlightsFromBallEvent({
      inningsNumber: this.inningsNumber,
      prevInnings,
      nextInnings: this.innings,
      runsScored: outcome.runs,
      isWicket: outcome.isWicket,
      isBoundaryFour: outcome.isBoundaryFour,
      isBoundarySix: outcome.isBoundarySix,
      dismissalBanner: outcome.banner,
      deliveryType: this.currentDelivery.type,
      speedKmh: this.currentDelivery.paceKmh,
      shotDistanceM,
      shotAngleDeg,
      pitchPoint: this.recordedPitchPoint
        ? { ...this.recordedPitchPoint }
        : { x: pitchX, y: PITCH_CONSTANTS.ballRadius, z: pitchZ },
      impactPoint: this.recordedImpactState ? { ...this.recordedImpactState.pos } : null,
      frames: this.deliveryTelemetryFrames,
      createdAtBallIndex: eventBallIndex,
    });
    if (newHighlights.length > 0) {
      this.highlights = [...newHighlights, ...this.highlights];
    }

    const cel = detectCelebrationEvent({
      prevInnings,
      nextInnings: this.innings,
      isBoundaryFour: outcome.isBoundaryFour,
      isBoundarySix: outcome.isBoundarySix,
      isWicket: outcome.isWicket,
      dismissalBanner: outcome.banner,
    });
    if (cel) {
      this.activeCelebration = cel;
      this.phaseTimer = Math.max(this.phaseTimer, cel.durationSec * 0.85);
      if (
        cel.type === 'fifty' ||
        cel.type === 'century' ||
        cel.type === 'hattrick' ||
        cel.type === 'five_wickets'
      ) {
        this.lastEventBanner = cel.title;
        this.bannerClearTimer = Math.max(this.bannerClearTimer, cel.durationSec);
        cricketAudio.playCelebrationFanfare('milestone');
      }
      if (
        cel.type === 'six' ||
        cel.type === 'fifty' ||
        cel.type === 'century' ||
        cel.type === 'hattrick' ||
        cel.type === 'five_wickets'
      ) {
        this.onFxEvent?.({ type: 'firework', x: -24, y: 22, z: 54, intensity: 1, colorHex: 0xfbbf24 });
        this.onFxEvent?.({ type: 'firework', x: 24, y: 24, z: 54, intensity: 1, colorHex: 0x38bdf8 });
      }
    }

    if (this.drs.reviewEligible) {
      this.phaseTimer = Math.max(this.phaseTimer, 4.2);
      this.bannerClearTimer = Math.max(this.bannerClearTimer, 4.2);
    }

    const unlimited = this.mode === 'practice';
    if (isInningsComplete(this.innings, this.targetRuns, unlimited)) {
      if (this.drs.reviewEligible) {
        this.deferredInningsFinish = true;
      } else {
        this.handleInningsFinished();
      }
    }

    this.syncPlayerDatabase(true);
    this.emitSnapshot();
  }

  private handleInningsFinished(): void {
    if (this.inningsNumber === 1) {
      this.firstInnings = this.innings;
      this.firstInningsScore = this.innings.runs;
      this.targetRuns = this.firstInningsScore + 1;
      this.phase = 'innings_break';
      this.phaseTimer = 3.5;
      this.lastEventBanner = `INNINGS BREAK · TARGET ${this.targetRuns}`;
      this.bannerClearTimer = 3.5;
    } else {
      // Match Over!
      const chasingWon = this.innings.runs >= (this.targetRuns ?? 9999);
      const tied = this.innings.runs === this.firstInningsScore;

      const chasingTeam = getTeamById(this.innings.battingTeamId);
      const defendingTeam = getTeamById(this.innings.bowlingTeamId);

      if (tied) {
        this.matchResultTitle = 'Match Tied!';
        this.matchResultDetail = `Both sides finished level on ${this.firstInningsScore} runs.`;
        this.matchResultMargin = 'Scores Level';
      } else if (chasingWon) {
        const wktsLeft = 10 - this.innings.wickets;
        this.matchResultMargin = `${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
        this.matchResultTitle = `${chasingTeam.name} Win!`;
        this.matchResultDetail = `Chased ${this.targetRuns} with ${this.matchResultMargin} remaining.`;
      } else {
        const margin = this.firstInningsScore - this.innings.runs;
        this.matchResultMargin = `${margin} run${margin === 1 ? '' : 's'}`;
        this.matchResultTitle = `${defendingTeam.name} Win!`;
        this.matchResultDetail = `Defended ${this.firstInningsScore} to win by ${this.matchResultMargin}.`;
      }

      const playerWon =
        (chasingWon && chasingTeam.id === this.playerTeamId) ||
        (!chasingWon && !tied && defendingTeam.id === this.playerTeamId);

      this.matchResultOutcome = tied ? 'tied' : playerWon ? 'won' : 'lost';

      const matchResultCode: 'W' | 'L' | 'T' = tied ? 'T' : playerWon ? 'W' : 'L';
      this.performanceProfile = appendMatchResult(this.performanceProfile, matchResultCode);
      savePerformanceProfile(this.performanceProfile);
      this.difficulty = computeDynamicDifficulty(this.performanceProfile);

      if (this.mode !== 'practice') {
        const completedInnings = this.firstInnings ? [this.firstInnings, this.innings] : [this.innings];
        this.careerStats = commitMatchToCareer(this.careerStats, completedInnings);
        saveCareerStats(this.careerStats);
      }

      if (this.mode === 'tournament' && this.tournament) {
        this.tournament = advanceTournamentAfterPlayerMatch(
          this.tournament,
          playerWon,
          this.matchResultDetail ?? '',
        );
      }

      const isChamp = Boolean(
        this.tournament?.championId && this.tournament.championId === this.playerTeamId,
      );
      this.activeCelebration = createVictoryCelebration(
        this.matchResultTitle ?? 'Match Complete',
        this.matchResultDetail ?? '',
        isChamp,
      );
      if (playerWon || tied) {
        cricketAudio.playCelebrationFanfare('victory');
        this.onFxEvent?.({ type: 'firework', x: -30, y: 24, z: 58, intensity: 1.2, colorHex: 0xfbbf24 });
        this.onFxEvent?.({ type: 'firework', x: 0, y: 28, z: 62, intensity: 1.2, colorHex: 0x38bdf8 });
        this.onFxEvent?.({ type: 'firework', x: 30, y: 24, z: 58, intensity: 1.2, colorHex: 0xf43f5e });
      }

      this.screen = 'gameover';
    }
  }

  public beginSecondInnings(): void {
    this.inningsNumber = 2;
    this.playerRole = this.playerRole === 'batting' ? 'bowling' : 'batting';
    const nextBatting = this.innings.bowlingTeamId;
    const nextBowling = this.innings.battingTeamId;
    this.innings = createInitialInnings(nextBatting, nextBowling, this.oversLimit);
    this.activeCelebration = null;
    this.pendingAppealContext = null;
    this.lastAppealSnapshot = null;
    this.deferredInningsFinish = false;
    this.drs = createInitialDrsState(DRS_INITIAL_REVIEWS, DRS_INITIAL_REVIEWS);
    this.umpire = {
      ...this.umpire,
      signal: 'idle',
      appealStage: 'none',
      appealReason: null,
      decision: null,
      stageTimer: 0,
      signalTimer: 0,
    };
    const pitchShift = evaluatePitchTransition(this.pitchCondition, {
      legalBalls: 0,
      oversLimit: this.oversLimit,
      inningsNumber: 2,
      stadiumId: this.stadiumId,
      weatherCondition: this.weather.condition,
      forceEvaluate: true,
    });
    this.pitchCondition = pitchShift.pitchCondition;
    if (pitchShift.banner) {
      this.lastEventBanner = pitchShift.banner;
      this.bannerClearTimer = 2.2;
    }
    this.syncPlayerDatabase(true);
    this.prepareNextDelivery(true);
    this.emitSnapshot();
  }

  public step(rawDt: number): void {
    if (this.screen !== 'playing') return;
    const baseDt = Math.min(rawDt, 0.05);
    const passes = this.autoplay && this.autoplaySpeed === 2 ? 2 : 1;
    for (let pass = 0; pass < passes; pass++) {
      if (this.screen !== 'playing') break;
      this.stepSimulation(baseDt);
    }
  }

  private stepSimulation(dt: number): void {

    if (this.bannerClearTimer > 0) {
      this.bannerClearTimer -= dt;
      if (this.bannerClearTimer <= 0) {
        this.lastEventBanner = null;
        this.emitSnapshot();
      }
    }

    if (this.activeCelebration) {
      this.activeCelebration.remainingSec -= dt;
      if (this.activeCelebration.remainingSec <= 0) {
        this.activeCelebration = null;
        this.emitSnapshot();
      }
    }

    if (this.cameraTrauma > 0) {
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.8);
    }

    if (this.batterSwingTimer > 0) {
      this.batterSwingTimer = Math.max(0, this.batterSwingTimer - dt);
    }

    if (this.stumpsBrokenEnd) {
      this.stumpsBreakTimer += dt;
    }

    // Step umpire appeal & signal timers
    const umpireStep = stepUmpireTimers(this.umpire, dt);
    this.umpire = umpireStep.umpire;
    if (this.phase === 'umpire_appeal') {
      if (umpireStep.decisionTriggered) {
        const decision = umpireStep.decisionTriggered;
        const ctx = this.pendingAppealContext;
        this.pendingAppealContext = null;
        cricketAudio.playUmpireDecision(decision);

        const reason = ctx?.reason ?? 'lbw';
        const canBattingReview =
          this.mode !== 'practice' &&
          decision === 'out' &&
          this.playerRole === 'batting' &&
          this.drs.battingReviewsRemaining > 0;
        const canBowlingReview =
          this.mode !== 'practice' &&
          decision === 'not_out' &&
          this.playerRole === 'bowling' &&
          this.drs.bowlingReviewsRemaining > 0;
        const reviewEligible =
          (reason === 'lbw' || reason === 'caught_behind' || reason === 'close_catch') &&
          (canBattingReview || canBowlingReview);

        const fallbackPitchX = this.actualBounceX ?? this.currentDelivery.targetX;
        const fallbackPitchZ = this.actualBounceZ ?? this.currentDelivery.targetZ;
        const clonedImpact: BallPhysicsState = this.recordedImpactState
          ? {
              ...this.recordedImpactState,
              pos: { ...this.recordedImpactState.pos },
              vel: { ...this.recordedImpactState.vel },
              spin: { ...this.recordedImpactState.spin },
              trail: [],
            }
          : {
              ...this.ball,
              pos: { ...this.ball.pos },
              vel: { ...this.ball.vel },
              spin: { ...this.ball.spin },
              trail: [],
            };

        this.lastAppealSnapshot = {
          preInnings: this.innings,
          outcomeMeta: {
            isNoBall: this.currentBallIsNoBall,
            pitchX: fallbackPitchX,
            pitchZ: fallbackPitchZ,
            deliveryType: this.currentDelivery.type,
            speedKmh: this.currentDelivery.paceKmh,
            targetRuns: this.targetRuns,
          },
          appealReason: reason,
          fielderPositionId: ctx?.fielderPositionId,
          fielderName: ctx?.fielderName,
          notOutRuns: ctx?.notOutRuns ?? 0,
          notOutExtraType: ctx?.notOutExtraType,
          fairCatchValid: ctx?.fairCatchValid,
          originalDecision: decision,
          frames: [...this.deliveryTelemetryFrames],
          pitchPoint: this.recordedPitchPoint
            ? { ...this.recordedPitchPoint }
            : { x: fallbackPitchX, y: PITCH_CONSTANTS.ballRadius, z: fallbackPitchZ },
          impactState: clonedImpact,
          shotOffered: this.shotOfferedThisBall,
          batPassTimeSec: this.batPassTimeSec,
          minBatDistanceM: this.minBatDistanceM,
          hadBatEdgeContact: this.hadBatEdgeContact,
        };

        this.drs = {
          ...this.drs,
          reviewEligible,
          eligibleTeamRole: canBattingReview ? 'batting' : canBowlingReview ? 'bowling' : null,
          originalDecision: decision,
          appealReason: reason,
        };

        if (decision === 'out') {
          const kind = reason === 'lbw' ? 'lbw' : 'caught';
          const banner =
            reason === 'lbw'
              ? 'OUT! LBW!'
              : ctx?.fielderName
                ? `OUT! CAUGHT (${ctx.fielderName})`
                : 'OUT! CAUGHT BEHIND!';
          this.resolveDeadBall({
            runs: 0,
            isWicket: true,
            dismissalKind: kind,
            fielderPositionId: ctx?.fielderPositionId,
            banner,
          });
        } else {
          this.resolveDeadBall({
            runs: ctx?.notOutRuns ?? 0,
            isWicket: false,
            extraType: ctx?.notOutExtraType,
            banner: 'NOT OUT! APPEAL TURNED DOWN',
          });
        }
      } else {
        this.hudSyncAccumulator += dt;
        if (this.hudSyncAccumulator >= 0.06) {
          this.hudSyncAccumulator = 0;
          this.emitSnapshot();
        }
      }
      return;
    }

    if (this.phase === 'drs_review') {
      if (this.drs.replayProgress < 1) {
        const nextProgress = Math.min(1, this.drs.replayProgress + dt / DRS_REPLAY_DURATION_SEC);
        this.advanceDrsProgress(nextProgress);
      } else {
        this.drs = {
          ...this.drs,
          autoResumeSec: Math.max(0, this.drs.autoResumeSec - dt),
        };
        if (this.drs.autoResumeSec <= 0) {
          this.finishDrsReview();
          return;
        }
      }
      this.hudSyncAccumulator += dt;
      if (this.hudSyncAccumulator >= 0.04) {
        this.hudSyncAccumulator = 0;
        this.emitSnapshot();
      }
      return;
    }

    if (this.phase === 'highlight_replay' && this.highlightReplay.active && this.highlightReplay.highlight) {
      if (this.highlightReplay.playing) {
        const rate = this.highlightReplay.speed / HIGHLIGHT_REPLAY_DURATION_SEC;
        const nextProgress = Math.min(1, this.highlightReplay.progress + dt * rate);
        this.highlightReplay = {
          ...this.highlightReplay,
          progress: nextProgress,
          playing: nextProgress < 1,
        };
        this.applyHighlightReplayFrame(nextProgress);
        this.hudSyncAccumulator += dt;
        if (this.hudSyncAccumulator >= 0.03 || nextProgress >= 1) {
          this.hudSyncAccumulator = 0;
          this.emitSnapshot();
        }
      }
      return;
    }

    // Hitstop freezes simulation physics briefly on crisp impacts
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.phase === 'pre_delivery') {
      if (this.playerRole === 'batting') {
        this.phaseTimer -= dt;
        if (this.phaseTimer <= 0) {
          this.phase = 'run_up';
          this.bowlerRunUpProgress = 0;
          this.emitSnapshot();
        }
      } else if (this.autoplay) {
        this.autoplayBowlingWaitTimer -= dt;
        if (this.autoplayBowlingWaitTimer <= 0) {
          const plan = chooseAiDelivery(
            this.innings.legalBalls,
            this.targetRuns,
            this.innings.runs,
            this.difficulty,
          );
          this.selectedDeliveryType = plan.type;
          this.aimTargetX = plan.targetX;
          this.aimTargetZ = plan.targetZ;
          this.currentDelivery = plan;
          this.phase = 'run_up';
          this.bowlerRunUpProgress = 0;
          this.emitSnapshot();
        }
      }
      return;
    }

    if (this.phase === 'run_up') {
      this.bowlerRunUpProgress += dt * 0.95;
      // Sync ball in bowler's hand during run-up
      const zPos = -18.0 + this.bowlerRunUpProgress * 8.15;
      this.ball.pos.x = this.currentDelivery.releaseX;
      this.ball.pos.y = 1.3 + Math.sin(this.bowlerRunUpProgress * Math.PI) * 0.78;
      this.ball.pos.z = zPos;

      if (this.bowlerRunUpProgress >= 1) {
        this.bowlerRunUpProgress = 1;
        this.releaseBall();
      }
      return;
    }

    if (this.phase === 'rain_delay') {
      const prevSec = Math.ceil(this.weather.rainDelayRemainingSec);
      this.weather = {
        ...this.weather,
        rainDelayRemainingSec: Math.max(0, this.weather.rainDelayRemainingSec - dt),
      };
      if (this.weather.rainDelayRemainingSec <= 0) {
        this.skipRainDelay();
      } else if (Math.ceil(this.weather.rainDelayRemainingSec) !== prevSec) {
        this.emitSnapshot();
      }
      return;
    }

    if (this.phase === 'innings_break') {
      if (this.autoplay && this.phaseTimer > 1.8) {
        this.phaseTimer = 1.8;
      }
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.beginSecondInnings();
      }
      return;
    }

    if (this.phase === 'dead_ball') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        if (this.deferredInningsFinish) {
          this.deferredInningsFinish = false;
          this.drs = { ...this.drs, reviewEligible: false };
          this.handleInningsFinished();
          this.emitSnapshot();
          return;
        }
        this.prepareNextDelivery();
        this.emitSnapshot();
      }
      return;
    }

    // Step physics in substeps for accurate stump & bat collision
    const subSteps = 2;
    const subDt = dt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      if (!this.ball.active) break;

      const stepRes = stepBallPhysics(
        this.ball,
        subDt,
        this.pitchCondition.pitchWear,
        getStadiumById(this.stadiumId).pitchBounceScale *
          this.weather.bounceMultiplier *
          this.pitchCondition.bounceMultiplier,
        this.pitchCondition.spinFrictionMultiplier,
      );

      if (stepRes.bouncedThisStep) {
        if (this.phase === 'ball_in_flight' && !this.ball.hitByBat && this.actualBounceZ === null) {
          this.actualBounceX = this.ball.pos.x;
          this.actualBounceZ = this.ball.pos.z;
          this.recordedPitchPoint = { ...this.ball.pos };
        }
        cricketAudio.playBounce(stepRes.bouncedOnPitch);
        this.onFxEvent?.({
          type: 'bounce',
          x: this.ball.pos.x,
          y: 0.04,
          z: this.ball.pos.z,
          intensity: stepRes.bouncedOnPitch ? 0.65 : 0.4,
        });
      }

      if (this.phase === 'ball_in_flight') {
        this.deliveryTelemetryFrames.push({
          tSec: this.ball.age,
          pos: { ...this.ball.pos },
          vel: { ...this.ball.vel },
          hasBouncedOnPitch: this.ball.hasBouncedOnPitch,
        });
      } else if (this.phase === 'ball_hit') {
        this.highlightSampleAccum += subDt;
        if (this.highlightSampleAccum >= 0.028 && this.deliveryTelemetryFrames.length < 180) {
          this.highlightSampleAccum = 0;
          const lastT = this.deliveryTelemetryFrames[this.deliveryTelemetryFrames.length - 1]?.tSec ?? 0;
          this.deliveryTelemetryFrames.push({
            tSec: lastT + 0.028,
            pos: { ...this.ball.pos },
            vel: { ...this.ball.vel },
            hasBouncedOnPitch: this.ball.hasBouncedOnPitch,
          });
        }
      }

      if (this.phase === 'ball_in_flight') {

        // Track bat-ball proximity around the crease for UltraEdge & caught-behind checks
        if (Math.abs(this.ball.pos.z - PITCH_CONSTANTS.batterHitZoneZ) <= 0.55) {
          const batPlaneX = this.shotOfferedThisBall
            ? clamp(this.selectedShotAngleDeg * 0.0022, -0.24, 0.24)
            : -0.14;
          const batPlaneY = clamp(this.ball.pos.y, 0.14, 1.05);
          const dist = Math.hypot(
            this.ball.pos.x - batPlaneX,
            this.ball.pos.y - batPlaneY,
            this.ball.pos.z - PITCH_CONSTANTS.batterHitZoneZ,
          );
          if (dist < this.minBatDistanceM) {
            this.minBatDistanceM = dist;
            this.batPassTimeSec = this.ball.age;
          }
        }

        // Capture exact BallPhysicsState at batter impact/pad zone for real Hawkeye forward simulation
        if (!this.recordedImpactState && this.ball.pos.z >= PITCH_CONSTANTS.batterHitZoneZ) {
          this.recordedImpactState = {
            ...this.ball,
            pos: { ...this.ball.pos },
            vel: { ...this.ball.vel },
            spin: { ...this.ball.spin },
            trail: [],
          };
        }
      }

      if (stepRes.hitStumpsEnd === 'batter' && !this.currentBallIsNoBall) {
        this.stumpsBrokenEnd = 'batter';
        this.stumpsBreakTimer = 0;
        cricketAudio.playStumpsHit();
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.7);
        this.onFxEvent?.({
          type: 'stumps',
          x: this.ball.pos.x,
          y: 0.35,
          z: PITCH_CONSTANTS.batterStumpsZ,
          intensity: 1,
        });
        this.resolveDeadBall({
          runs: 0,
          isWicket: true,
          dismissalKind: 'bowled',
          banner: 'BOWLED!',
        });
        return;
      }

      // Detect waist-high full toss No-Ball
      if (
        this.phase === 'ball_in_flight' &&
        !this.currentBallIsNoBall &&
        !this.ball.hasBouncedOnPitch &&
        this.ball.pos.z >= PITCH_CONSTANTS.batterHitZoneZ - 0.1 &&
        this.ball.pos.y > 1.48
      ) {
        this.currentBallIsNoBall = true;
      }

      // Check buffered player swing (manual batting) or Autoplay AI swing (batting)
      if (this.phase === 'ball_in_flight' && this.playerRole === 'batting') {
        if (this.autoplay && !this.aiShotEvaluatedThisBall && this.ball.pos.z >= PITCH_CONSTANTS.batterHitZoneZ - 0.12) {
          this.aiShotEvaluatedThisBall = true;
          this.swingAttemptedThisBall = true;
          this.shotOfferedThisBall = true;
          this.batterSwingTimer = 0.42;
          const battingTeam = getTeamById(this.innings.battingTeamId);
          const aiShot = chooseAiShot(this.ball, battingTeam.rating, {
            delivery: this.currentDelivery,
            bounceZ: this.actualBounceZ,
            ballIndex: this.innings.legalBalls + this.innings.wides,
            aggressionScale: 1.0,
          });
          this.selectedShotAngleDeg = aiShot.directionDeg;
          this.loftedShot = aiShot.lofted;
          this.footwork = aiShot.footwork;
          this.lastSwingMeterPos = this.computeSwingProgressFromOffset(aiShot.timingOffsetSec);
          const impact = evaluateBatBallImpact(this.ball, aiShot, 0);
          if (impact.connected) {
            this.onBatConnected(impact.timing, impact.exitSpeedMs);
          } else {
            this.lastTiming = 'miss';
            if (this.minBatDistanceM <= 0.14) {
              this.hadBatEdgeContact = true;
            }
          }
          this.emitSnapshot();
        } else if (this.swingQueuedTimer > 0) {
          this.swingQueuedTimer -= subDt;
          this.tryExecutePlayerSwing();
        }
      }

      // Check AI batter shot when player is bowling
      if (
        this.phase === 'ball_in_flight' &&
        this.playerRole === 'bowling' &&
        !this.aiShotEvaluatedThisBall &&
        this.ball.pos.z >= PITCH_CONSTANTS.batterHitZoneZ - 0.12
      ) {
        this.aiShotEvaluatedThisBall = true;
        this.batterSwingTimer = 0.4;
        const battingTeam = getTeamById(this.innings.battingTeamId);
        const calibratedRating = clamp(
          battingTeam.rating + this.difficulty.aiBattingRatingBoost,
          62,
          96,
        );
        const aiShot = chooseAiShot(this.ball, calibratedRating, {
          delivery: this.currentDelivery,
          bounceZ: this.actualBounceZ,
          ballIndex: this.innings.legalBalls + this.innings.wides,
          aggressionScale: this.difficulty.aiAttackAggression,
        });
        this.shotOfferedThisBall = Math.abs(this.ball.pos.x) <= 0.62;
        const impact = evaluateBatBallImpact(this.ball, aiShot, 0);
        if (impact.connected) {
          this.onBatConnected(impact.timing, impact.exitSpeedMs);
        } else if (this.shotOfferedThisBall && this.minBatDistanceM <= 0.14) {
          this.hadBatEdgeContact = true;
        }
      }

      // Batter pad impact & LBW appeal check at crease when missed delivery strikes pads
      if (
        this.phase === 'ball_in_flight' &&
        !this.ball.hitByBat &&
        !this.padCheckedThisBall &&
        this.ball.pos.z >= PITCH_CONSTANTS.batterHitZoneZ + 0.14
      ) {
        this.padCheckedThisBall = true;
        const struckPad =
          this.ball.hasBouncedOnPitch &&
          !this.currentBallIsNoBall &&
          (this.lastTiming === 'miss' || Math.abs(this.ball.pos.x) > 0.135) &&
          Math.abs(this.ball.pos.x) <= 0.25 &&
          this.ball.pos.y >= 0.05 &&
          this.ball.pos.y <= 0.85;
        if (struckPad) {
          const appeal = evaluateAppealContext({
            ballX: this.ball.pos.x,
            ballY: this.ball.pos.y,
            hasBouncedOnPitch: this.ball.hasBouncedOnPitch,
            isWide: false,
            isNoBall: false,
            isEdge: this.hadBatEdgeContact,
            minBatDistanceM: this.minBatDistanceM,
            shotOffered: this.shotOfferedThisBall,
          });
          if (appeal.shouldAppeal && appeal.reason) {
            cricketAudio.playBounce(false);
            this.beginUmpireAppeal(appeal.reason, appeal.outProbability, {
              reason: appeal.reason,
              notOutRuns: 0,
            });
            return;
          }
        }
      }

      // Step fielders when ball is hit
      const fieldRes = stepFielders(this.fielders, this.ball, subDt);

      if (fieldRes.caughtInAir && fieldRes.interceptedBy && !this.currentBallIsNoBall) {
        const appeal = evaluateAppealContext({
          ballX: this.ball.pos.x,
          ballY: this.ball.pos.y,
          hasBouncedOnPitch: this.ball.hasBouncedOnPitch,
          isWide: false,
          isNoBall: false,
          isCatchAppeal: true,
          isEdge: this.lastTiming === 'edge',
          minBatDistanceM: this.minBatDistanceM,
          shotOffered: this.shotOfferedThisBall,
        });
        if (appeal.shouldAppeal && appeal.reason) {
          this.beginUmpireAppeal(appeal.reason, appeal.outProbability, {
            reason: appeal.reason,
            fielderPositionId: fieldRes.interceptedBy.id,
            fielderName: fieldRes.interceptedBy.name,
            notOutRuns: 1,
            fairCatchValid: this.ball.pos.y > 0.18 || this.hadBatEdgeContact,
          });
          return;
        }
        this.resolveDeadBall({
          runs: 0,
          isWicket: true,
          dismissalKind: 'caught',
          fielderPositionId: fieldRes.interceptedBy.id,
          banner: `CAUGHT! (${fieldRes.interceptedBy.name})`,
        });
        return;
      }

      if (stepRes.crossedBoundary === 6) {
        this.resolveDeadBall({
          runs: 6,
          isWicket: false,
          isBoundarySix: true,
          banner: 'MAXIMUM SIX!',
        });
        return;
      }

      if (stepRes.crossedBoundary === 4) {
        this.resolveDeadBall({
          runs: 4,
          isWicket: false,
          isBoundaryFour: true,
          banner: 'CRACKING FOUR!',
        });
        return;
      }

      if (fieldRes.interceptedBy && this.phase === 'ball_hit') {
        const runs = estimateRunsFromFielding(this.ball, fieldRes.interceptedBy);
        this.resolveDeadBall({
          runs,
          isWicket: false,
          banner: runs === 0 ? 'DOT BALL' : `${runs} RUN${runs > 1 ? 'S' : ''}`,
        });
        return;
      }

      // Ball passed keeper untouched
      if (this.phase === 'ball_in_flight' && this.ball.pos.z > 12.6) {
        const isWide = !this.currentBallIsNoBall && Math.abs(this.ball.pos.x) > 0.92;
        const isBye =
          !isWide && !this.currentBallIsNoBall && this.ball.hasBouncedOnPitch && Math.abs(this.ball.pos.x) > 0.72;
        const appeal = evaluateAppealContext({
          ballX: this.ball.pos.x,
          ballY: this.ball.pos.y,
          hasBouncedOnPitch: this.ball.hasBouncedOnPitch,
          isWide,
          isNoBall: this.currentBallIsNoBall,
          isEdge: this.hadBatEdgeContact,
          minBatDistanceM: this.minBatDistanceM,
          shotOffered: this.shotOfferedThisBall,
        });
        if (appeal.shouldAppeal && appeal.reason) {
          this.beginUmpireAppeal(appeal.reason, appeal.outProbability, {
            reason: appeal.reason,
            fielderPositionId: appeal.reason === 'caught_behind' ? 'wk' : undefined,
            notOutRuns: isBye ? 1 : 0,
            notOutExtraType: isBye ? 'bye' : undefined,
          });
          return;
        }
        this.resolveDeadBall({
          runs: isBye ? 1 : 0,
          isWicket: false,
          isWide,
          extraType: isBye ? 'bye' : undefined,
          banner: this.currentBallIsNoBall
            ? 'NO BALL (+1)'
            : isWide
              ? 'WIDE BALL (+1)'
              : isBye
                ? '1 BYE'
                : 'THROUGH TO KEEPER',
        });
        return;
      }

      // Struck ball stopped rolling inside outfield
      if (this.phase === 'ball_hit' && (stepRes.stopped || this.ball.age > 6.5)) {
        const runs = estimateRunsFromFielding(this.ball, null);
        this.resolveDeadBall({
          runs,
          isWicket: false,
          banner: runs === 0 ? 'DOT BALL' : `${runs} RUN${runs > 1 ? 'S' : ''}`,
        });
        return;
      }
    }

    // Smooth swing meter HUD updates (~60 Hz) while window is open
    const meter = this.computeSwingMeter();
    this.hudSyncAccumulator += dt;
    if (meter.open !== this.lastSwingWindowOpen || (meter.open && this.hudSyncAccumulator >= 0.015)) {
      this.lastSwingWindowOpen = meter.open;
      this.hudSyncAccumulator = 0;
      this.emitSnapshot();
    }
  }

  /**
   * Requests a Third Umpire DRS Review on the just-decided LBW or Caught-Behind appeal.
   * Pauses normal gameplay, computes physics-driven Hawkeye + Web Audio UltraEdge waveform,
   * and starts slow-motion replay.
   */
  public requestDrsReview(): boolean {
    if (this.screen !== 'playing' || this.phase !== 'dead_ball') return false;
    if (!this.drs.reviewEligible || !this.lastAppealSnapshot) return false;

    const snap = this.lastAppealSnapshot;
    const reviewingRole = this.drs.eligibleTeamRole ?? this.playerRole;
    const bounceScale =
      getStadiumById(this.stadiumId).pitchBounceScale *
      this.weather.bounceMultiplier *
      this.pitchCondition.bounceMultiplier;

    const hawkeye = analyzeHawkeyeTrajectory({
      pitchPoint: snap.pitchPoint,
      impactState: snap.impactState,
      shotOffered: snap.shotOffered,
      pitchWear: this.pitchCondition.pitchWear,
      pitchBounceScale: bounceScale,
      spinFrictionScale: this.pitchCondition.spinFrictionMultiplier,
    });

    const durationSec = Math.max(
      0.55,
      snap.frames.length > 0 ? snap.frames[snap.frames.length - 1].tSec + 0.08 : 0.75,
    );
    const padImpactTimeSec =
      snap.appealReason === 'lbw' && !snap.hadBatEdgeContact
        ? clamp(snap.batPassTimeSec + 0.018, 0.05, durationSec - 0.08)
        : null;

    const pcm = cricketAudio.synthesizeUltraEdgeWaveform({
      durationSec,
      batPassTimeSec: snap.batPassTimeSec,
      hasBatEdge: snap.hadBatEdgeContact,
      padImpactTimeSec,
    });
    const ultraEdge = analyzeUltraEdgeAudio({
      samples: pcm.samples,
      sampleRate: pcm.sampleRate,
      batPassTimeSec: snap.batPassTimeSec,
      minBatDistanceM: snap.minBatDistanceM,
      padImpactTimeSec,
    });

    const resolution = resolveDrsDecision({
      originalDecision: snap.originalDecision,
      appealReason: snap.appealReason,
      reviewingRole,
      battingReviewsRemaining: this.drs.battingReviewsRemaining,
      bowlingReviewsRemaining: this.drs.bowlingReviewsRemaining,
      hawkeye,
      ultraEdge,
      fairCatchValid: snap.fairCatchValid,
    });

    this.phase = 'drs_review';
    this.activeCelebration = null;
    this.ball.active = false;
    this.drs = {
      ...this.drs,
      active: true,
      stage: 'replay',
      replayProgress: 0,
      autoResumeSec: DRS_AUTO_RESUME_SEC,
      reviewEligible: false,
      originalDecision: snap.originalDecision,
      appealReason: snap.appealReason,
      hawkeye,
      ultraEdge,
      replayFrames: snap.frames,
      finalDecision: resolution.finalDecision,
      reviewStatus: resolution.reviewStatus,
      verdictHeadline: resolution.verdictHeadline,
      verdictDetail: resolution.verdictDetail,
      battingReviewsRemaining: resolution.battingReviewsRemaining,
      bowlingReviewsRemaining: resolution.bowlingReviewsRemaining,
    };
    this.advanceDrsProgress(0);
    this.lastEventBanner = 'THIRD UMPIRE · DRS REVIEW';
    this.bannerClearTimer = 2.0;
    cricketAudio.playUiClick();

    // Also asynchronously exercise real browser OfflineAudioContext when present
    void cricketAudio
      .renderUltraEdgeWithOfflineAudioContext({
        durationSec,
        batPassTimeSec: snap.batPassTimeSec,
        hasBatEdge: snap.hadBatEdgeContact,
        padImpactTimeSec,
      })
      .then((rendered) => {
        if (this.phase === 'drs_review' && this.drs.active) {
          const refined = analyzeUltraEdgeAudio({
            samples: rendered.samples,
            sampleRate: rendered.sampleRate,
            batPassTimeSec: snap.batPassTimeSec,
            minBatDistanceM: snap.minBatDistanceM,
            padImpactTimeSec,
          });
          // Preserve identical deterministic contact verdict while enriching waveform trace
          this.drs = {
            ...this.drs,
            ultraEdge: {
              ...refined,
              edgeDetected: ultraEdge.edgeDetected,
              verdictLabel: ultraEdge.verdictLabel,
            },
          };
          this.emitSnapshot();
        }
      });

    this.emitSnapshot();
    return true;
  }

  private advanceDrsProgress(nextProgress: number): void {
    const p = clamp(nextProgress, 0, 1);
    const stage =
      p < 0.35
        ? 'replay'
        : p < 0.65
          ? 'ball_tracking'
          : p < 0.85
            ? 'ultra_edge'
            : 'verdict';

    const includeProjected = this.drs.appealReason === 'lbw' && this.drs.hawkeye !== null;
    const pos = interpolateTelemetryPosition(
      this.drs.replayFrames,
      this.drs.hawkeye?.projectedFrames ?? [],
      p,
      includeProjected,
    );
    this.ball.pos = { ...pos };

    const prevStage = this.drs.stage;
    this.drs = {
      ...this.drs,
      replayProgress: p,
      stage,
    };

    if (prevStage !== 'verdict' && stage === 'verdict' && this.drs.finalDecision) {
      cricketAudio.playUmpireDecision(this.drs.finalDecision);
      this.umpire = {
        ...this.umpire,
        signal: this.drs.finalDecision,
        decision: this.drs.finalDecision,
        signalTimer: 2.2,
      };
    }
  }

  /**
   * Completes the DRS review, applies any overturned scorecard/wicket corrections,
   * and resumes match progression cleanly.
   */
  public finishDrsReview(): void {
    if (this.phase !== 'drs_review') return;
    const snap = this.lastAppealSnapshot;
    const finalDecision = this.drs.finalDecision;
    const reversed = Boolean(snap && finalDecision && finalDecision !== snap.originalDecision);

    if (snap && finalDecision && reversed) {
      if (finalDecision === 'not_out') {
        const notOutOutcome = {
          runs: snap.notOutRuns,
          isWicket: false,
          extraType: snap.notOutExtraType,
          banner: 'DRS OVERTURNED · NOT OUT!',
        };
        this.innings = applyBallResultToInnings(snap.preInnings, {
          ...notOutOutcome,
          ...snap.outcomeMeta,
        });
        this.deferredInningsFinish = false;
        this.lastEventBanner = 'DRS OVERTURNED · NOT OUT!';
        this.umpire = {
          ...this.umpire,
          signal: 'not_out',
          appealStage: 'decided',
          decision: 'not_out',
          signalTimer: 1.6,
          outsGiven: Math.max(0, this.umpire.outsGiven - 1),
          notOutsGiven: this.umpire.notOutsGiven + 1,
        };
      } else {
        const kind = snap.appealReason === 'lbw' ? 'lbw' : 'caught';
        const outOutcome = {
          runs: 0,
          isWicket: true,
          dismissalKind: kind as 'lbw' | 'caught',
          fielderPositionId: snap.fielderPositionId,
          banner:
            snap.appealReason === 'lbw'
              ? 'DRS OVERTURNED · OUT LBW!'
              : snap.fielderName
                ? `DRS OVERTURNED · CAUGHT (${snap.fielderName})`
                : 'DRS OVERTURNED · CAUGHT BEHIND!',
        };
        this.innings = applyBallResultToInnings(snap.preInnings, {
          ...outOutcome,
          ...snap.outcomeMeta,
        });
        cricketAudio.playCrowdCheer('wicket');
        this.lastEventBanner = outOutcome.banner;
        this.umpire = {
          ...this.umpire,
          signal: 'out',
          appealStage: 'decided',
          decision: 'out',
          signalTimer: 1.6,
          notOutsGiven: Math.max(0, this.umpire.notOutsGiven - 1),
          outsGiven: this.umpire.outsGiven + 1,
        };
      }

      const eventBallIdx = snap.ballIndex ?? (snap.preInnings.legalBalls + snap.preInnings.wides + 1);
      this.highlights = syncHighlightsOnDrsDecision({
        highlights: this.highlights,
        inningsNumber: this.inningsNumber,
        ballIndex: eventBallIdx,
        finalDecision,
        wicketHighlightInput:
          finalDecision === 'out'
            ? {
                inningsNumber: this.inningsNumber,
                prevInnings: snap.preInnings,
                nextInnings: this.innings,
                runsScored: 0,
                isWicket: true,
                dismissalBanner:
                  snap.appealReason === 'lbw'
                    ? 'DRS OVERTURNED · OUT LBW!'
                    : snap.fielderName
                      ? `DRS OVERTURNED · CAUGHT (${snap.fielderName})`
                      : 'DRS OVERTURNED · CAUGHT BEHIND!',
                deliveryType: snap.outcomeMeta.deliveryType,
                speedKmh: snap.outcomeMeta.speedKmh,
                pitchPoint: snap.pitchPoint,
                impactPoint: snap.impactState.pos,
                frames: snap.frames,
                createdAtBallIndex: eventBallIdx,
              }
            : undefined,
      });
    } else if (finalDecision) {
      this.lastEventBanner = this.drs.verdictHeadline ?? `DRS CONFIRMS ${finalDecision.toUpperCase()}`;
    }

    if (snap && finalDecision) {
      const batTeam = getTeamById(this.innings.battingTeamId);
      const preBatter = snap.preInnings.batters[snap.preInnings.strikerSlot];
      const bowlerIdx = getActiveBowlerIndex(snap.preInnings.legalBalls, snap.preInnings.oversLimit);
      const preBowler = snap.preInnings.bowlers[bowlerIdx];
      const overBallText = formatOvers(this.innings.legalBalls);
      const teamScoreText = `${batTeam.shortName} ${this.innings.runs}/${this.innings.wickets}`;
      const appealLabel = snap.appealReason === 'lbw' ? 'LBW' : 'Caught Behind';
      const verdictText = finalDecision === 'out' ? 'OUT' : 'NOT OUT';
      const title = reversed
        ? `DRS Overturned · ${appealLabel} ${verdictText}`
        : this.drs.reviewStatus === 'umpires_call'
          ? `DRS Umpire's Call · ${appealLabel} ${verdictText}`
          : `DRS Upheld · ${appealLabel} ${verdictText}`;
      const batterName = preBatter?.playerName ?? 'Batter';
      const bowlerName = preBowler?.playerName ?? 'Bowler';
      const detail = reversed
        ? `${batterName} (${bowlerName} bowling): ${this.drs.verdictDetail ?? `Original ${snap.originalDecision.toUpperCase()} call overturned to ${verdictText}.`}`
        : `${batterName} (${bowlerName} bowling): ${this.drs.verdictDetail ?? `On-field ${verdictText} decision stood after review.`}`;
      const eventBallIdx = snap.ballIndex ?? (snap.preInnings.legalBalls + snap.preInnings.wides + 1);
      this.turningEvents.push({
        id: `turn-drs-${this.inningsNumber}-${eventBallIdx}`,
        type: 'drs',
        inningsNumber: this.inningsNumber,
        overBallText,
        teamScoreText,
        title,
        detail,
        overturned: reversed,
        appealReason: snap.appealReason,
        originalDecision: snap.originalDecision,
        finalDecision,
        batterName,
        bowlerName,
      });
    }

    this.bannerClearTimer = 2.0;
    this.drs = {
      ...this.drs,
      active: false,
      reviewEligible: false,
    };
    this.lastAppealSnapshot = null;

    const unlimited = this.mode === 'practice';
    if (isInningsComplete(this.innings, this.targetRuns, unlimited)) {
      this.deferredInningsFinish = false;
      this.handleInningsFinished();
    } else {
      this.deferredInningsFinish = false;
      this.phase = 'dead_ball';
      this.phaseTimer = 1.05;
    }
    this.syncPlayerDatabase(true);
    this.emitSnapshot();
  }

  private applyHighlightReplayFrame(progress: number): void {
    const hl = this.highlightReplay.highlight;
    if (!hl) return;
    const frame = interpolateHighlightPosition(hl.frames, progress);
    this.ball.pos = { ...frame.pos };
    this.ball.trail = frame.trail;
  }

  public startHighlightReplay(highlightId: string): boolean {
    const hl = this.highlights.find((h) => h.id === highlightId);
    if (!hl) return false;
    const returnScreen =
      this.phase === 'highlight_replay' ? this.highlightReplay.returnScreen : this.screen;
    const returnPhase =
      this.phase === 'highlight_replay' ? this.highlightReplay.returnPhase : this.phase;

    this.highlightReplay = {
      active: true,
      highlight: hl,
      progress: 0,
      speed: this.highlightReplay.active ? this.highlightReplay.speed : 0.5,
      playing: true,
      returnScreen,
      returnPhase,
    };
    this.activeCelebration = null;
    this.ball.active = false;
    this.phase = 'highlight_replay';
    this.screen = 'playing';
    this.applyHighlightReplayFrame(0);
    cricketAudio.playUiClick();
    this.emitSnapshot();
    return true;
  }

  public setHighlightReplayPlaying(playing: boolean): void {
    if (!this.highlightReplay.active || !this.highlightReplay.highlight) return;
    const restart = playing && this.highlightReplay.progress >= 1;
    const nextProgress = restart ? 0 : this.highlightReplay.progress;
    this.highlightReplay = {
      ...this.highlightReplay,
      playing,
      progress: nextProgress,
    };
    if (restart) {
      this.applyHighlightReplayFrame(0);
    }
    this.emitSnapshot();
  }

  public setHighlightReplaySpeed(speed: 0.5 | 1): void {
    if (!this.highlightReplay.active) return;
    this.highlightReplay = { ...this.highlightReplay, speed };
    this.emitSnapshot();
  }

  public seekHighlightReplay(progress: number): void {
    if (!this.highlightReplay.active || !this.highlightReplay.highlight) return;
    const p = clamp(progress, 0, 1);
    this.highlightReplay = {
      ...this.highlightReplay,
      progress: p,
    };
    this.applyHighlightReplayFrame(p);
    this.emitSnapshot();
  }

  public stopHighlightReplay(): void {
    if (!this.highlightReplay.active && this.phase !== 'highlight_replay') return;
    const { returnScreen, returnPhase } = this.highlightReplay;
    this.highlightReplay = createInitialHighlightReplayState();
    this.phase = returnPhase === 'highlight_replay' ? 'dead_ball' : returnPhase;
    this.screen = returnScreen === 'title' ? 'playing' : returnScreen;
    this.ball.trail = [];
    this.emitSnapshot();
  }

  public getSnapshot(): MatchHudSnapshot {
    const meter = this.computeSwingMeter();
    const canAct =
      this.screen === 'playing' &&
      ((this.playerRole === 'bowling' && this.phase === 'pre_delivery') ||
        (this.playerRole === 'batting' && this.phase === 'ball_in_flight') ||
        this.phase === 'innings_break');

    return {
      mode: this.mode,
      screen: this.screen,
      phase: this.phase,
      playerRole: this.playerRole,
      inningsNumber: this.inningsNumber,
      targetRuns: this.targetRuns,
      battingTeam: getTeamById(this.innings.battingTeamId),
      bowlingTeam: getTeamById(this.innings.bowlingTeamId),
      innings: this.innings,
      firstInnings: this.firstInnings,
      oversText: formatOvers(this.innings.legalBalls),
      runRateText: calculateRunRate(this.innings.runs, this.innings.legalBalls),
      requiredRateText: calculateRequiredRate(
        this.targetRuns,
        this.innings.runs,
        this.innings.legalBalls,
        this.oversLimit,
      ),
      lastEventBanner: this.lastEventBanner,
      lastBallSpeedKmh: this.lastBallSpeedKmh,
      lastTiming: this.lastTiming,
      selectedShotAngleDeg: this.selectedShotAngleDeg,
      loftedShot: this.loftedShot,
      footwork: this.footwork,
      selectedDeliveryType: this.selectedDeliveryType,
      aimTargetX: this.aimTargetX,
      aimTargetZ: this.aimTargetZ,
      swingWindowOpen: meter.open,
      swingMeterProgress: meter.progress,
      lastSwingMeterPos: this.lastSwingMeterPos,
      canAct: canAct || this.phase === 'rain_delay',
      matchResultTitle: this.matchResultTitle,
      matchResultDetail: this.matchResultDetail,
      matchResultOutcome: this.matchResultOutcome,
      matchResultMargin: this.matchResultMargin,
      stadium: getStadiumById(this.stadiumId),
      weather: { ...this.weather },
      pitchCondition: { ...this.pitchCondition },
      umpire: { ...this.umpire },
      drs: { ...this.drs },
      activeCelebration: this.activeCelebration ? { ...this.activeCelebration } : null,
      tournament: this.tournament,
      practiceBestStreak: this.practiceBestStreak,
      practiceHits: this.practiceHits,
      practiceSixes: this.practiceSixes,
      autoplay: this.autoplay,
      autoplaySpeed: this.autoplaySpeed,
      difficulty: this.difficulty,
      playerDatabase: this.playerDatabase,
      highlights: this.highlights,
      highlightReplay: { ...this.highlightReplay },
      turningEvents: [...this.turningEvents],
    };
  }

  private emitSnapshot(): void {
    this.onSnapshotChange?.(this.getSnapshot());
  }
}
