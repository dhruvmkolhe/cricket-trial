import React, { useMemo, useState } from 'react';
import { Award, BarChart3, Database, FileText, Film, Play, RotateCcw, Search, Trophy, Users, X } from 'lucide-react';
import {
  calculateEconomyRate,
  calculateRunRate,
  calculateStrikeRate,
  formatOvers,
  getTeamById,
} from '../game/rules';
import {
  computeAdvancedPercentages,
  computeBattingAverage,
  computeBowlingAverage,
  computeBowlingStrikeRate,
  computePartnershipRunRate,
  computePhaseSplit,
  formatBestBowling,
  getFirstWicketPartnership,
  getHighestPartnership,
  getTotalExtras,
  makeCareerKey,
} from '../game/stats';
import { queryMatchPlayerDatabase } from '../game/playerDatabase';
import { filterHighlights } from '../game/highlights';
import { buildMatchReport } from '../game/matchReport';
import { HighlightReplayCanvas } from './HighlightReplayCanvas';
import type {
  CareerStatsMap,
  HighlightFilter,
  InningsState,
  MatchHighlight,
  MatchHudSnapshot,
  MatchPlayerRecord,
  OverSummary,
  PlayerCareerStats,
  PlayerDatabaseFilterOptions,
} from '../game/types';

export type ScorecardTab =
  | 'overview'
  | 'report'
  | 'scorecard'
  | 'players'
  | 'highlights'
  | 'partnerships'
  | 'charts'
  | 'career';

interface ScorecardModalProps {
  snapshot: MatchHudSnapshot;
  careerStats: CareerStatsMap;
  defaultTab?: ScorecardTab;
  onResetCareerStats: () => void;
  onReplayHighlightInStadium?: (highlightId: string) => void;
  onClose: () => void;
}

const TABS: Array<{ id: ScorecardTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'report', label: 'Report' },
  { id: 'scorecard', label: 'Batting & Bowling' },
  { id: 'players', label: 'Player Database' },
  { id: 'highlights', label: 'Highlights' },
  { id: 'partnerships', label: 'Partnerships & Fielding' },
  { id: 'charts', label: 'Match Charts' },
  { id: 'career', label: 'Player Career' },
];

function buildAllOverBars(inn: InningsState): OverSummary[] {
  const list = [...inn.overSummaries];
  const hasPartial = inn.legalBalls % 6 > 0 || inn.currentOverRuns > 0 || inn.currentOverWickets > 0;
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

export const ScorecardModal: React.FC<ScorecardModalProps> = ({
  snapshot,
  careerStats,
  defaultTab = 'overview',
  onResetCareerStats,
  onReplayHighlightInStadium,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<ScorecardTab>(defaultTab);
  const [selectedInningsIdx, setSelectedInningsIdx] = useState<1 | 2>(() =>
    snapshot.inningsNumber === 2 ? 2 : 1,
  );
  const [careerView, setCareerView] = useState<'batting' | 'bowling'>('batting');
  const [dbSearch, setDbSearch] = useState('');
  const [dbTeamId, setDbTeamId] = useState<'all' | string>('all');
  const [dbRoleFilter, setDbRoleFilter] = useState<NonNullable<PlayerDatabaseFilterOptions['roleFilter']>>('all');
  const [dbSortBy, setDbSortBy] = useState<NonNullable<PlayerDatabaseFilterOptions['sortBy']>>('runs');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [highlightFilter, setHighlightFilter] = useState<HighlightFilter>('all');
  const [selectedHighlightId, setSelectedHighlightId] = useState<string | null>(null);

  const hasFirstInningsSnapshot = snapshot.firstInnings !== null;
  const activeInnings: InningsState =
    selectedInningsIdx === 1 && snapshot.firstInnings ? snapshot.firstInnings : snapshot.innings;
  const displayInningsNum: 1 | 2 =
    selectedInningsIdx === 1 && snapshot.firstInnings ? 1 : snapshot.inningsNumber;

  const batTeam = getTeamById(activeInnings.battingTeamId);
  const bowlTeam = getTeamById(activeInnings.bowlingTeamId);

  const totalExtras = getTotalExtras(activeInnings.extras);
  const adv = useMemo(() => computeAdvancedPercentages(activeInnings), [activeInnings]);
  const phaseSplit = useMemo(() => computePhaseSplit(activeInnings), [activeInnings]);
  const oversStr = formatOvers(activeInnings.legalBalls);
  const crrStr = calculateRunRate(activeInnings.runs, activeInnings.legalBalls);
  const rrrStr =
    displayInningsNum === 2 && snapshot.targetRuns !== null
      ? snapshot.requiredRateText
      : null;

  const firstWicketPship = useMemo(
    () => getFirstWicketPartnership(activeInnings.partnerships),
    [activeInnings.partnerships],
  );
  const highestPship = useMemo(
    () => getHighestPartnership(activeInnings.partnerships),
    [activeInnings.partnerships],
  );
  const maxPshipRuns = Math.max(
    1,
    ...activeInnings.partnerships.map((p) => p.runs),
  );

  const fieldingRows = useMemo(() => {
    return Object.values(activeInnings.fielding).sort(
      (a, b) =>
        b.catches + b.runOuts + b.stumpings - (a.catches + a.runOuts + a.stumpings) ||
        b.droppedCatches - a.droppedCatches,
    );
  }, [activeInnings.fielding]);

  const overBars = useMemo(() => buildAllOverBars(activeInnings), [activeInnings]);
  const firstInningsBars = useMemo(
    () => (snapshot.firstInnings ? buildAllOverBars(snapshot.firstInnings) : []),
    [snapshot.firstInnings],
  );
  const secondInningsBars = useMemo(
    () => (snapshot.inningsNumber === 2 ? buildAllOverBars(snapshot.innings) : []),
    [snapshot.innings, snapshot.inningsNumber],
  );

  const careerList = useMemo(() => {
    const entries: PlayerCareerStats[] = Object.values(careerStats);
    if (careerView === 'batting') {
      return entries
        .filter((p) => p.battingInnings > 0 || p.runs > 0)
        .sort((a, b) => b.runs - a.runs || b.highestScore - a.highestScore);
    }
    return entries
      .filter((p) => p.bowlingInnings > 0 || p.wickets > 0 || p.catches > 0 || p.runOuts > 0 || p.stumpings > 0)
      .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded);
  }, [careerStats, careerView]);

  const bowlerRows = useMemo(() => {
    return Object.values(activeInnings.bowlers)
      .filter((b) => b.legalBalls > 0 || b.wides > 0 || b.noBalls > 0 || b.runs > 0)
      .sort((a, b) => a.bowlerIdx - b.bowlerIdx);
  }, [activeInnings.bowlers]);

  const playerDb = snapshot.playerDatabase;
  const filteredPlayers = useMemo(
    () =>
      queryMatchPlayerDatabase(playerDb, {
        search: dbSearch,
        teamId: dbTeamId,
        roleFilter: dbRoleFilter,
        sortBy: dbSortBy,
      }),
    [playerDb, dbSearch, dbTeamId, dbRoleFilter, dbSortBy],
  );
  const selectedPlayer: MatchPlayerRecord | null =
    selectedPlayerId ? playerDb.byId[selectedPlayerId] ?? null : null;

  const filteredHighlights = useMemo(
    () => filterHighlights(snapshot.highlights, highlightFilter),
    [snapshot.highlights, highlightFilter],
  );
  const activeHighlight: MatchHighlight | null =
    selectedHighlightId
      ? snapshot.highlights.find((h) => h.id === selectedHighlightId) ?? null
      : null;

  const matchReport = useMemo(() => buildMatchReport(snapshot), [snapshot]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-2 sm:p-4 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-label="Match Scorecard & Statistics"
      data-testid="scorecard-modal"
    >
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col bg-[#081710] border border-white/15 rounded-xl shadow-2xl overflow-hidden">
        {/* Header Bar */}
        <div className="flex items-start sm:items-center justify-between gap-2.5 px-4 sm:px-5 py-3.5 border-b border-white/10 bg-[#0b1f16]">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <BarChart3 className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white uppercase tracking-wide leading-none">
                  Match Scorecard &amp; Analytics
                </h2>
                {snapshot.mode !== 'practice' && (
                  <span className="text-xs font-mono-tabular text-amber-300">
                    {batTeam.shortName} vs {bowlTeam.shortName}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                {snapshot.matchResultTitle
                  ? `${snapshot.matchResultTitle}${snapshot.matchResultMargin ? ` · Won by ${snapshot.matchResultMargin}` : ''}`
                  : `${displayInningsNum === 1 ? '1st' : '2nd'} Innings · ${batTeam.name} ${activeInnings.runs}/${activeInnings.wickets} (${oversStr} ov)`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasFirstInningsSnapshot &&
              activeTab !== 'career' &&
              activeTab !== 'players' &&
              activeTab !== 'highlights' &&
              activeTab !== 'report' && (
              <div className="flex items-center bg-black/45 p-0.5 rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => setSelectedInningsIdx(1)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedInningsIdx === 1
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  1st Inn ({getTeamById(snapshot.firstInnings!.battingTeamId).shortName})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedInningsIdx(2)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedInningsIdx === 2
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  2nd Inn ({getTeamById(snapshot.innings.battingTeamId).shortName})
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close scorecard"
              data-testid="scorecard-close-btn"
              className="flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Single-line Horizontal Tabs */}
        <div className="flex items-center gap-1 px-4 sm:px-5 py-2 border-b border-white/10 bg-[#091a12] overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-testid={`scorecard-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content Region */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* TAB: MATCH REPORT */}
          {activeTab === 'report' && (
            <div className="space-y-5" data-testid="scorecard-panel-report">
              {!matchReport.isMatchComplete ? (
                <div
                  className="bg-black/30 border border-white/10 rounded-lg p-6 space-y-4"
                  data-testid="report-pending-state"
                >
                  <div className="flex items-start gap-3">
                    <FileText className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1.5 min-w-0">
                      <div className="text-xs font-mono-tabular text-amber-300 uppercase tracking-wider">
                        {matchReport.verdictLabel}
                      </div>
                      <h3 className="font-display text-2xl font-extrabold text-white tracking-wide text-balance">
                        {matchReport.headline}
                      </h3>
                      <p className="text-xs font-mono-tabular text-slate-400">
                        {matchReport.subheadline}
                      </p>
                      <p className="text-sm text-slate-300 leading-relaxed max-w-2xl pt-1">
                        The post-match editorial report — including the winning summary, Player of the Match
                        citation, top performer figures, and key turning points — compiles automatically once
                        the final ball is bowled.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab('overview')}
                      className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                    >
                      View Live Overview
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('scorecard')}
                      className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      View Batting &amp; Bowling
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Editorial Headline & Match Narrative */}
                  <div
                    className="bg-black/30 border border-white/10 rounded-lg p-5 space-y-4"
                    data-testid="report-narrative-card"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3.5">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="text-[11px] font-mono-tabular text-amber-300 uppercase tracking-wider">
                          Match Report · {matchReport.verdictLabel}
                        </div>
                        <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-wide leading-tight text-balance">
                          {matchReport.headline}
                        </h3>
                        <p className="text-xs text-slate-400">{matchReport.subheadline}</p>
                      </div>
                      {snapshot.firstInnings && (
                        <div className="flex items-center gap-4 text-xs font-mono-tabular bg-black/40 border border-white/10 rounded-lg px-3.5 py-2 shrink-0">
                          <div>
                            <span className="text-slate-400">
                              {getTeamById(snapshot.firstInnings.battingTeamId).shortName}{' '}
                            </span>
                            <strong className="text-white">
                              {snapshot.firstInnings.runs}/{snapshot.firstInnings.wickets}
                            </strong>
                            <span className="text-slate-400">
                              {' '}
                              ({formatOvers(snapshot.firstInnings.legalBalls)} ov)
                            </span>
                          </div>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <div>
                            <span className="text-slate-400">
                              {getTeamById(snapshot.innings.battingTeamId).shortName}{' '}
                            </span>
                            <strong className="text-amber-300">
                              {snapshot.innings.runs}/{snapshot.innings.wickets}
                            </strong>
                            <span className="text-slate-400">
                              {' '}
                              ({formatOvers(snapshot.innings.legalBalls)} ov)
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 max-w-3xl text-sm text-slate-200 leading-relaxed">
                      {matchReport.narrativeParagraphs.map((paragraph, idx) => (
                        <p key={idx}>{paragraph}</p>
                      ))}
                    </div>
                  </div>

                  {/* Player of the Match Callout */}
                  {matchReport.playerOfTheMatch && (
                    <div
                      className="bg-amber-500/10 border border-amber-400/35 rounded-lg p-4 space-y-2"
                      data-testid="report-potm-card"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold uppercase tracking-wider">
                          <Award className="w-4 h-4 shrink-0" />
                          <span>Player of the Match</span>
                          <span className="text-slate-400 font-normal" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-200 normal-case">
                            {matchReport.playerOfTheMatch.teamName} ({matchReport.playerOfTheMatch.squadRole})
                          </span>
                        </div>
                        <span className="text-xs font-mono-tabular text-amber-200">
                          Impact {matchReport.playerOfTheMatch.impactPoints} pts
                        </span>
                      </div>

                      <div className="font-display text-2xl font-extrabold text-white tracking-wide">
                        {matchReport.playerOfTheMatch.playerName}
                      </div>

                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed max-w-3xl">
                        {matchReport.playerOfTheMatch.citation}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs font-mono-tabular text-slate-200">
                        {matchReport.playerOfTheMatch.battingLine && (
                          <span>
                            <strong className="text-amber-300">Bat:</strong>{' '}
                            {matchReport.playerOfTheMatch.battingLine}
                          </span>
                        )}
                        {matchReport.playerOfTheMatch.bowlingLine && (
                          <span>
                            <strong className="text-sky-300">Bowl:</strong>{' '}
                            {matchReport.playerOfTheMatch.bowlingLine}
                          </span>
                        )}
                        {matchReport.playerOfTheMatch.fieldingLine && (
                          <span>
                            <strong className="text-emerald-300">Field:</strong>{' '}
                            {matchReport.playerOfTheMatch.fieldingLine}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Top Performers Callout Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="report-top-performers">
                    <div className="bg-black/30 border border-white/10 rounded-lg p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2">
                        <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                          Top Batting Performances
                        </h4>
                        <span className="text-[11px] font-mono-tabular text-slate-400">
                          Runs · Balls · SR
                        </span>
                      </div>
                      {matchReport.topBatters.length === 0 ? (
                        <p className="text-xs text-slate-400">No batting scores recorded.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {matchReport.topBatters.map((b) => (
                            <div
                              key={b.id}
                              className="flex items-center justify-between gap-3 text-xs border-b last:border-b-0 border-white/10 pb-2 last:pb-0"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-white truncate">
                                  {b.playerName}{' '}
                                  <span className="text-slate-400 font-normal">
                                    · {b.teamShortName}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {b.batting.dismissalText}
                                </div>
                              </div>
                              <div className="text-right font-mono-tabular shrink-0">
                                <div className="text-sm font-bold text-amber-300">
                                  {b.batting.runs}
                                  {b.batting.isOut ? '' : '*'} ({b.batting.balls})
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  SR {b.batting.strikeRateText} · {b.batting.fours}×4 {b.batting.sixes}×6
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="bg-black/30 border border-white/10 rounded-lg p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2">
                        <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                          Top Bowling Spells
                        </h4>
                        <span className="text-[11px] font-mono-tabular text-slate-400">
                          Wkts/Runs · Overs · Econ
                        </span>
                      </div>
                      {matchReport.topBowlers.length === 0 ? (
                        <p className="text-xs text-slate-400">No bowling spells recorded.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {matchReport.topBowlers.map((bw) => (
                            <div
                              key={bw.id}
                              className="flex items-center justify-between gap-3 text-xs border-b last:border-b-0 border-white/10 pb-2 last:pb-0"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-white truncate">
                                  {bw.playerName}{' '}
                                  <span className="text-slate-400 font-normal">
                                    · {bw.teamShortName}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {bw.bowlingStyle}
                                </div>
                              </div>
                              <div className="text-right font-mono-tabular shrink-0">
                                <div className="text-sm font-bold text-sky-300">
                                  {bw.bowling.wickets}/{bw.bowling.runsConceded} ({bw.bowling.oversText} ov)
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  Econ {bw.bowling.economyText} · {bw.bowling.dotBalls} dots
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Key Turning Points */}
                  <div className="space-y-2.5" data-testid="report-turning-points">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                        Key Turning Points
                      </h4>
                      <span className="text-[11px] font-mono-tabular text-slate-400">
                        {matchReport.turningPoints.length} decisive moment
                        {matchReport.turningPoints.length === 1 ? '' : 's'}
                      </span>
                    </div>

                    {matchReport.turningPoints.length === 0 ? (
                      <div className="bg-black/30 border border-white/10 rounded-lg p-4 text-xs text-slate-400">
                        Balanced play across both innings with no single isolated turning point.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {matchReport.turningPoints.map((tp) => {
                          const tagColor =
                            tp.category === 'drs'
                              ? 'text-amber-300'
                              : tp.category === 'rain'
                                ? 'text-sky-300'
                                : tp.category === 'collapse'
                                  ? 'text-rose-300'
                                  : tp.category === 'milestone'
                                    ? 'text-violet-300'
                                    : 'text-emerald-300';
                          return (
                            <div
                              key={tp.id}
                              className="bg-black/30 border border-white/10 rounded-lg p-3.5 space-y-1"
                              data-testid={`report-turning-point-${tp.id}`}
                            >
                              <div className="flex items-center gap-2 text-[11px] flex-wrap">
                                <span className={`font-bold uppercase tracking-wider ${tagColor}`}>
                                  {tp.tag}
                                </span>
                                <span className="text-slate-500" aria-hidden="true">
                                  ·
                                </span>
                                <span className="font-mono-tabular text-slate-400">{tp.meta}</span>
                              </div>
                              <div className="text-sm font-bold text-white">{tp.title}</div>
                              <p className="text-xs text-slate-300 leading-relaxed">{tp.description}</p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-5" data-testid="scorecard-panel-overview">
              {snapshot.matchResultTitle && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg bg-amber-500/15 border border-amber-400/40">
                  <div className="flex items-center gap-2.5">
                    <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
                    <div>
                      <div className="font-display text-xl font-extrabold text-amber-300 uppercase leading-none">
                        {snapshot.matchResultTitle}
                      </div>
                      <div className="text-xs text-slate-200 mt-1">
                        {snapshot.matchResultDetail}
                      </div>
                    </div>
                  </div>
                  <div className="text-xs font-mono-tabular text-amber-200 uppercase">
                    Result: {snapshot.matchResultOutcome ?? 'Complete'}
                    {snapshot.matchResultMargin ? ` · Margin ${snapshot.matchResultMargin}` : ''}
                  </div>
                </div>
              )}

              {/* Primary Scorecard Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
                <div className="bg-black/35 border border-white/10 rounded-lg p-3">
                  <div className="text-[11px] text-slate-400 uppercase">Total Score</div>
                  <div className="font-display text-2xl font-extrabold text-white tabular-nums mt-0.5">
                    {activeInnings.runs}/{activeInnings.wickets}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {displayInningsNum === 1 ? '1st Innings' : '2nd Innings'}
                  </div>
                </div>
                <div className="bg-black/35 border border-white/10 rounded-lg p-3">
                  <div className="text-[11px] text-slate-400 uppercase">Overs</div>
                  <div className="font-display text-2xl font-extrabold text-amber-400 tabular-nums mt-0.5">
                    {oversStr}/{activeInnings.oversLimit}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                    {activeInnings.legalBalls} legal balls
                  </div>
                </div>
                <div className="bg-black/35 border border-white/10 rounded-lg p-3">
                  <div className="text-[11px] text-slate-400 uppercase">Run Rate</div>
                  <div className="font-display text-2xl font-extrabold text-emerald-300 tabular-nums mt-0.5">
                    {crrStr}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                    {rrrStr !== null ? `RRR ${rrrStr}` : 'Setting target'}
                  </div>
                </div>
                <div className="bg-black/35 border border-white/10 rounded-lg p-3">
                  <div className="text-[11px] text-slate-400 uppercase">Target</div>
                  <div className="font-display text-2xl font-extrabold text-sky-300 tabular-nums mt-0.5">
                    {snapshot.targetRuns ?? '—'}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                    {snapshot.targetRuns !== null && displayInningsNum === 2
                      ? `Need ${Math.max(0, snapshot.targetRuns - activeInnings.runs)}`
                      : '1st innings'}
                  </div>
                </div>
                <div className="bg-black/35 border border-white/10 rounded-lg p-3">
                  <div className="text-[11px] text-slate-400 uppercase">Boundaries</div>
                  <div className="font-display text-2xl font-extrabold text-white tabular-nums mt-0.5">
                    {adv.totalBoundaries}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                    {activeInnings.fours}×4s · {activeInnings.sixes}×6s
                  </div>
                </div>
                <div className="bg-black/35 border border-white/10 rounded-lg p-3">
                  <div className="text-[11px] text-slate-400 uppercase">Dot Balls</div>
                  <div className="font-display text-2xl font-extrabold text-white tabular-nums mt-0.5">
                    {activeInnings.dotBalls}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                    {adv.dotBallPct}% of balls
                  </div>
                </div>
              </div>

              {/* Extras Breakdown + Phase Scores */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                  <div className="flex items-center justify-between mb-2.5">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                      Extras Breakdown
                    </h3>
                    <span className="font-mono-tabular text-sm font-bold text-amber-300">
                      Total {totalExtras}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-2 text-center font-mono-tabular">
                    <div className="py-2 rounded bg-white/5">
                      <div className="text-[10px] text-slate-400">Byes</div>
                      <div className="text-sm font-bold text-white">{activeInnings.extras.byes}</div>
                    </div>
                    <div className="py-2 rounded bg-white/5">
                      <div className="text-[10px] text-slate-400">Leg Byes</div>
                      <div className="text-sm font-bold text-white">{activeInnings.extras.legByes}</div>
                    </div>
                    <div className="py-2 rounded bg-white/5">
                      <div className="text-[10px] text-slate-400">Wides</div>
                      <div className="text-sm font-bold text-white">{activeInnings.extras.wides}</div>
                    </div>
                    <div className="py-2 rounded bg-white/5">
                      <div className="text-[10px] text-slate-400">No Balls</div>
                      <div className="text-sm font-bold text-white">{activeInnings.extras.noBalls}</div>
                    </div>
                    <div className="py-2 rounded bg-white/5">
                      <div className="text-[10px] text-slate-400">Penalty</div>
                      <div className="text-sm font-bold text-white">{activeInnings.extras.penaltyRuns}</div>
                    </div>
                  </div>
                </div>

                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                  <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2.5">
                    Phase Scoring Splits
                  </h3>
                  <div className="grid grid-cols-3 gap-2 text-center font-mono-tabular">
                    <div className="py-2 px-2 rounded bg-white/5">
                      <div className="text-[10px] text-slate-400">Powerplay ({phaseSplit.powerplay.oversLabel})</div>
                      <div className="text-base font-bold text-emerald-300 mt-0.5">
                        {phaseSplit.powerplay.runs}/{phaseSplit.powerplay.wickets}
                      </div>
                    </div>
                    <div className="py-2 px-2 rounded bg-white/5">
                      <div className="text-[10px] text-slate-400">Middle ({phaseSplit.middle.oversLabel})</div>
                      <div className="text-base font-bold text-sky-300 mt-0.5">
                        {phaseSplit.middle.oversLabel === '—'
                          ? '—'
                          : `${phaseSplit.middle.runs}/${phaseSplit.middle.wickets}`}
                      </div>
                    </div>
                    <div className="py-2 px-2 rounded bg-white/5">
                      <div className="text-[10px] text-slate-400">Death ({phaseSplit.death.oversLabel})</div>
                      <div className="text-base font-bold text-amber-300 mt-0.5">
                        {phaseSplit.death.oversLabel === '—'
                          ? '—'
                          : `${phaseSplit.death.runs}/${phaseSplit.death.wickets}`}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Fall of Wickets */}
              <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2.5">
                  Fall of Wickets
                </h3>
                {activeInnings.fallOfWickets.length === 0 ? (
                  <p className="text-xs text-slate-400">No wickets have fallen in this innings yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
                    {activeInnings.fallOfWickets.map((fow) => (
                      <div key={`${fow.wicketNumber}_${fow.oversText}`} className="font-mono-tabular">
                        <span className="font-bold text-red-400">
                          {fow.wicketNumber}-{fow.runs}
                        </span>{' '}
                        <span className="text-slate-200">({fow.batterName}, {fow.oversText} ov)</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: BATTING & BOWLING */}
          {activeTab === 'scorecard' && (
            <div className="space-y-6" data-testid="scorecard-panel-scorecard">
              {/* Batting Scorecard Table */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                    {batTeam.name} Batting
                  </h3>
                  <span className="text-xs font-mono-tabular text-slate-400">
                    Extras {totalExtras} (B {activeInnings.extras.byes}, LB {activeInnings.extras.legByes}, WD {activeInnings.extras.wides}, NB {activeInnings.extras.noBalls}, P {activeInnings.extras.penaltyRuns})
                  </span>
                </div>
                <div className="overflow-x-auto border border-white/10 rounded-lg">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-black/50 text-slate-400 border-b border-white/10">
                        <th className="py-2 px-3 font-semibold">Batsman</th>
                        <th className="py-2 px-3 font-semibold">Dismissal</th>
                        <th className="py-2 px-2.5 text-right font-semibold">R</th>
                        <th className="py-2 px-2.5 text-right font-semibold">B</th>
                        <th className="py-2 px-2.5 text-right font-semibold">4s</th>
                        <th className="py-2 px-2.5 text-right font-semibold">6s</th>
                        <th className="py-2 px-2.5 text-right font-semibold">Bnd</th>
                        <th className="py-2 px-2.5 text-right font-semibold">SR</th>
                        <th className="py-2 px-2.5 text-right font-semibold hidden md:table-cell">Career Avg</th>
                        <th className="py-2 px-2.5 text-right font-semibold hidden md:table-cell">HS</th>
                        <th className="py-2 px-2.5 text-right font-semibold hidden lg:table-cell">30/50/100</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeInnings.batters.map((b) => {
                        const isStriker = b.slot === activeInnings.strikerSlot;
                        const isNonStriker = b.slot === activeInnings.nonStrikerSlot;
                        const cRec = careerStats[makeCareerKey(activeInnings.battingTeamId, b.playerName)];
                        const totalBnd = b.fours + b.sixes;
                        return (
                          <tr
                            key={b.slot}
                            className={`border-b last:border-b-0 border-white/10 ${
                              b.didBat ? 'bg-black/20' : 'opacity-55'
                            }`}
                          >
                            <td className="py-2 px-3 font-semibold text-white whitespace-nowrap">
                              {b.playerName}
                              {(isStriker || isNonStriker) && !b.isOut && (
                                <span className="text-amber-400 ml-1">
                                  {isStriker ? '*' : '·'}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                              {b.dismissalText}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular font-bold text-white">
                              {b.didBat ? b.runs : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-slate-300">
                              {b.didBat ? b.balls : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-sky-300">
                              {b.didBat ? b.fours : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-amber-300">
                              {b.didBat ? b.sixes : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-slate-200">
                              {b.didBat ? totalBnd : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-emerald-300">
                              {b.didBat ? calculateStrikeRate(b.runs, b.balls) : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-slate-300 hidden md:table-cell">
                              {cRec
                                ? computeBattingAverage(cRec.runs, cRec.battingInnings, cRec.notOuts)
                                : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-slate-300 hidden md:table-cell">
                              {cRec && cRec.battingInnings > 0
                                ? `${cRec.highestScore}${cRec.highestNotOut ? '*' : ''}`
                                : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-slate-400 hidden lg:table-cell">
                              {cRec
                                ? `${cRec.thirties}/${cRec.fifties}/${cRec.hundreds}`
                                : '0/0/0'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bowling Scorecard Table */}
              <div>
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                  {bowlTeam.name} Bowling
                </h3>
                <div className="overflow-x-auto border border-white/10 rounded-lg">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-black/50 text-slate-400 border-b border-white/10">
                        <th className="py-2 px-3 font-semibold">Bowler</th>
                        <th className="py-2 px-2 text-right font-semibold">O</th>
                        <th className="py-2 px-2 text-right font-semibold">M</th>
                        <th className="py-2 px-2 text-right font-semibold">R</th>
                        <th className="py-2 px-2 text-right font-semibold">W</th>
                        <th className="py-2 px-2 text-right font-semibold">Econ</th>
                        <th className="py-2 px-2 text-right font-semibold hidden sm:table-cell">Avg</th>
                        <th className="py-2 px-2 text-right font-semibold hidden sm:table-cell">SR</th>
                        <th className="py-2 px-2 text-right font-semibold">Dots</th>
                        <th className="py-2 px-2 text-right font-semibold">4s/6s</th>
                        <th className="py-2 px-2 text-right font-semibold hidden md:table-cell">WD/NB</th>
                        <th className="py-2 px-2 text-right font-semibold hidden lg:table-cell">HT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bowlerRows.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="py-4 px-3 text-center text-slate-400">
                            No deliveries bowled yet.
                          </td>
                        </tr>
                      ) : (
                        bowlerRows.map((bw) => (
                          <tr key={bw.bowlerIdx} className="border-b last:border-b-0 border-white/10 bg-black/20">
                            <td className="py-2 px-3 font-semibold text-white whitespace-nowrap">
                              {bw.playerName}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-slate-200">
                              {formatOvers(bw.legalBalls)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">
                              {bw.maidens}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-slate-200">
                              {bw.runs}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular font-bold text-amber-300">
                              {bw.wickets}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-emerald-300">
                              {calculateEconomyRate(bw.runs, bw.legalBalls)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-slate-300 hidden sm:table-cell">
                              {computeBowlingAverage(bw.runs, bw.wickets)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-slate-300 hidden sm:table-cell">
                              {computeBowlingStrikeRate(bw.legalBalls, bw.wickets)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">
                              {bw.dotBalls}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-sky-300">
                              {bw.foursConceded}/{bw.sixesConceded}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-slate-400 hidden md:table-cell">
                              {bw.wides}/{bw.noBalls}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-amber-400 hidden lg:table-cell">
                              {bw.hatTricks}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: MATCH PLAYER DATABASE */}
          {activeTab === 'players' && (
            <div className="space-y-4" data-testid="scorecard-panel-players">
              {/* Match Leaders Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="bg-black/35 border border-white/10 rounded-lg p-3">
                  <div className="text-[11px] text-slate-400 uppercase">Top Scorer</div>
                  {playerDb.leaders.topScorer ? (
                    <>
                      <div className="text-sm font-bold text-white truncate mt-0.5">
                        {playerDb.leaders.topScorer.playerName}
                      </div>
                      <div className="font-mono-tabular text-xs text-amber-300 mt-0.5">
                        {playerDb.leaders.topScorer.batting.runs} ({playerDb.leaders.topScorer.batting.balls}) · SR {playerDb.leaders.topScorer.batting.strikeRateText}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500 mt-1">Awaiting runs</div>
                  )}
                </div>

                <div className="bg-black/35 border border-white/10 rounded-lg p-3">
                  <div className="text-[11px] text-slate-400 uppercase">Most Boundaries</div>
                  {playerDb.leaders.mostBoundaries ? (
                    <>
                      <div className="text-sm font-bold text-white truncate mt-0.5">
                        {playerDb.leaders.mostBoundaries.playerName}
                      </div>
                      <div className="font-mono-tabular text-xs text-sky-300 mt-0.5">
                        {playerDb.leaders.mostBoundaries.batting.boundaries} Bnd ({playerDb.leaders.mostBoundaries.batting.fours}×4 · {playerDb.leaders.mostBoundaries.batting.sixes}×6)
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500 mt-1">No boundaries yet</div>
                  )}
                </div>

                <div className="bg-black/35 border border-white/10 rounded-lg p-3">
                  <div className="text-[11px] text-slate-400 uppercase">Top Wicket-Taker</div>
                  {playerDb.leaders.topWicketTaker ? (
                    <>
                      <div className="text-sm font-bold text-white truncate mt-0.5">
                        {playerDb.leaders.topWicketTaker.playerName}
                      </div>
                      <div className="font-mono-tabular text-xs text-red-300 mt-0.5">
                        {playerDb.leaders.topWicketTaker.bowling.wickets}-{playerDb.leaders.topWicketTaker.bowling.runsConceded} ({playerDb.leaders.topWicketTaker.bowling.oversText} ov)
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500 mt-1">No wickets yet</div>
                  )}
                </div>

                <div className="bg-black/35 border border-white/10 rounded-lg p-3">
                  <div className="text-[11px] text-slate-400 uppercase">Best Economy</div>
                  {playerDb.leaders.bestEconomy ? (
                    <>
                      <div className="text-sm font-bold text-white truncate mt-0.5">
                        {playerDb.leaders.bestEconomy.playerName}
                      </div>
                      <div className="font-mono-tabular text-xs text-emerald-300 mt-0.5">
                        Econ {playerDb.leaders.bestEconomy.bowling.economyText} ({playerDb.leaders.bestEconomy.bowling.oversText} ov)
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500 mt-1">Awaiting deliveries</div>
                  )}
                </div>
              </div>

              {/* Filter, Search & Sort Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 bg-black/30 border border-white/10 rounded-lg p-2.5">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    data-testid="player-db-search"
                    value={dbSearch}
                    onChange={(e) => setDbSearch(e.target.value)}
                    placeholder="Search player, team, or role…"
                    aria-label="Search player database"
                    className="w-full h-8 pl-8 pr-2.5 rounded bg-black/50 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>

                {/* Team Filter */}
                <div className="flex items-center gap-1 bg-black/45 p-0.5 rounded border border-white/10">
                  <button
                    type="button"
                    data-testid="player-db-team-all"
                    onClick={() => setDbTeamId('all')}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                      dbTeamId === 'all' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    All Teams
                  </button>
                  {playerDb.matchTeams
                    .filter((tid, idx, arr) => arr.indexOf(tid) === idx)
                    .map((tid) => (
                      <button
                        key={tid}
                        type="button"
                        data-testid={`player-db-team-${tid}`}
                        onClick={() => setDbTeamId(tid)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                          dbTeamId === tid ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {getTeamById(tid).shortName}
                      </button>
                    ))}
                </div>

                {/* Discipline Filter */}
                <div className="flex items-center gap-1 bg-black/45 p-0.5 rounded border border-white/10">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'batters', label: 'Batsmen' },
                      { id: 'bowlers', label: 'Bowlers' },
                      { id: 'active', label: 'Active' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`player-db-role-${opt.id}`}
                      onClick={() => setDbRoleFilter(opt.id)}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                        dbRoleFilter === opt.id ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Sort Selector */}
                <select
                  data-testid="player-db-sort"
                  aria-label="Sort player database"
                  value={dbSortBy}
                  onChange={(e) =>
                    setDbSortBy(e.target.value as NonNullable<PlayerDatabaseFilterOptions['sortBy']>)
                  }
                  className="h-8 px-2.5 rounded bg-black/50 border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-amber-400 cursor-pointer"
                >
                  <option value="runs">Sort: Runs</option>
                  <option value="strikeRate">Sort: Strike Rate</option>
                  <option value="boundaries">Sort: Boundaries</option>
                  <option value="wickets">Sort: Wickets</option>
                  <option value="economy">Sort: Economy</option>
                </select>
              </div>

              {/* Selected Player Detail Inspector */}
              {selectedPlayer && (
                <div
                  className="bg-[#0c2117] border border-amber-400/40 rounded-lg p-3.5 space-y-2.5"
                  data-testid="player-db-detail"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <Database className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="font-display text-lg font-extrabold text-white uppercase leading-none">
                        #{selectedPlayer.jerseyNumber} {selectedPlayer.playerName}
                      </span>
                      <span className="text-xs text-slate-300">
                        {selectedPlayer.teamName} · {selectedPlayer.squadRole} · {selectedPlayer.battingStyle}
                        {selectedPlayer.bowlingStyle !== '—' ? ` · ${selectedPlayer.bowlingStyle}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPlayerId(null)}
                      aria-label="Close player detail"
                      className="px-2 py-1 rounded bg-white/10 hover:bg-white/15 text-[11px] text-slate-200 cursor-pointer"
                    >
                      Hide
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="bg-black/35 rounded p-2.5 space-y-1 font-mono-tabular">
                      <div className="text-[10px] font-sans font-bold uppercase text-amber-300">
                        Match Batting
                      </div>
                      <div className="text-white">
                        Runs: <strong>{selectedPlayer.batting.runs}</strong> ({selectedPlayer.batting.balls} balls) · SR{' '}
                        <strong className="text-emerald-300">{selectedPlayer.batting.strikeRateText}</strong>
                      </div>
                      <div className="text-slate-300">
                        Boundaries: <strong className="text-sky-300">{selectedPlayer.batting.boundaries}</strong> ({selectedPlayer.batting.fours}×4, {selectedPlayer.batting.sixes}×6) · {selectedPlayer.batting.boundaryPct}% runs
                      </div>
                      <div className="text-slate-400 font-sans">
                        Dots faced: {selectedPlayer.batting.dotBalls} · {selectedPlayer.batting.dismissalText}
                      </div>
                    </div>

                    <div className="bg-black/35 rounded p-2.5 space-y-1 font-mono-tabular">
                      <div className="text-[10px] font-sans font-bold uppercase text-sky-300">
                        Match Bowling
                      </div>
                      <div className="text-white">
                        Figures: <strong>{selectedPlayer.bowling.wickets}-{selectedPlayer.bowling.runsConceded}</strong> ({selectedPlayer.bowling.oversText} ov, {selectedPlayer.bowling.maidens} M)
                      </div>
                      <div className="text-slate-300">
                        Economy: <strong className="text-emerald-300">{selectedPlayer.bowling.economyText}</strong> · Avg {selectedPlayer.bowling.bowlingAverageText} · SR {selectedPlayer.bowling.bowlingStrikeRateText}
                      </div>
                      <div className="text-slate-400">
                        Conceded: {selectedPlayer.bowling.foursConceded}×4, {selectedPlayer.bowling.sixesConceded}×6 · Dots {selectedPlayer.bowling.dotBalls} · WD/NB {selectedPlayer.bowling.wides}/{selectedPlayer.bowling.noBalls}
                      </div>
                    </div>

                    <div className="bg-black/35 rounded p-2.5 space-y-1 font-mono-tabular">
                      <div className="text-[10px] font-sans font-bold uppercase text-emerald-300">
                        Fielding &amp; Career
                      </div>
                      <div className="text-white">
                        Match Fielding: {selectedPlayer.fielding.catches} Ct · {selectedPlayer.fielding.runOuts} RO · {selectedPlayer.fielding.stumpings} St
                      </div>
                      <div className="text-slate-300">
                        Career:{' '}
                        {selectedPlayer.career
                          ? `${selectedPlayer.career.matches} M · ${selectedPlayer.career.runs} R · ${selectedPlayer.career.wickets} W`
                          : 'No completed matches recorded yet'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Unified Player Database Table */}
              {filteredPlayers.length === 0 ? (
                <div
                  className="bg-black/30 border border-white/10 rounded-lg p-6 text-center space-y-2"
                  data-testid="player-db-empty"
                >
                  <p className="text-sm font-semibold text-slate-200">No players match the current filter.</p>
                  <button
                    type="button"
                    data-testid="player-db-reset-btn"
                    onClick={() => {
                      setDbSearch('');
                      setDbTeamId('all');
                      setDbRoleFilter('all');
                      setDbSortBy('runs');
                    }}
                    className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto border border-white/10 rounded-lg">
                  <table className="w-full text-xs text-left border-collapse" data-testid="player-db-table">
                    <thead>
                      <tr className="bg-black/50 text-slate-400 border-b border-white/10">
                        <th className="py-2 px-3 font-semibold">Player</th>
                        <th className="py-2 px-2 font-semibold">Team</th>
                        <th className="py-2 px-2 text-right font-semibold">R (B)</th>
                        <th className="py-2 px-2 text-right font-semibold">4s/6s</th>
                        <th className="py-2 px-2 text-right font-semibold">Bnd</th>
                        <th className="py-2 px-2 text-right font-semibold">Bat SR</th>
                        <th className="py-2 px-2 text-right font-semibold">O</th>
                        <th className="py-2 px-2 text-right font-semibold">W-R</th>
                        <th className="py-2 px-2 text-right font-semibold">Econ</th>
                        <th className="py-2 px-2 text-right font-semibold hidden sm:table-cell">Cnc 4/6</th>
                        <th className="py-2 px-3 text-right font-semibold hidden md:table-cell">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPlayers.map((p) => {
                        const isSelected = p.id === selectedPlayerId;
                        return (
                          <tr
                            key={p.id}
                            data-testid={`player-db-row-${p.id}`}
                            onClick={() => setSelectedPlayerId(isSelected ? null : p.id)}
                            className={`border-b last:border-b-0 border-white/10 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-amber-500/15'
                                : p.hasActivity || p.batting.didBat
                                  ? 'bg-black/25 hover:bg-white/5'
                                  : 'bg-black/10 opacity-70 hover:opacity-100 hover:bg-white/5'
                            }`}
                          >
                            <td className="py-2 px-3 whitespace-nowrap">
                              <button
                                type="button"
                                aria-expanded={isSelected}
                                aria-label={`Inspect ${p.playerName} stats`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedPlayerId(isSelected ? null : p.id);
                                }}
                                className="text-left font-semibold text-white hover:text-amber-300 focus:outline-none focus:underline cursor-pointer"
                              >
                                {p.playerName}
                              </button>
                              <div className="text-[10px] text-slate-400">
                                {p.squadRole} · {p.battingStyle}
                                {p.bowlingStyle !== '—' ? ` · ${p.bowlingStyle}` : ''}
                              </div>
                            </td>
                            <td className="py-2 px-2 font-mono-tabular text-slate-300 whitespace-nowrap">
                              {p.teamShortName}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-white whitespace-nowrap">
                              {p.batting.didBat ? `${p.batting.runs} (${p.batting.balls})` : '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-sky-300 whitespace-nowrap">
                              {p.batting.didBat ? `${p.batting.fours}/${p.batting.sixes}` : '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular font-bold text-amber-300">
                              {p.batting.didBat ? p.batting.boundaries : '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-emerald-300">
                              {p.batting.didBat ? p.batting.strikeRateText : '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-slate-200">
                              {p.bowling.didBowl ? p.bowling.oversText : '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular font-bold text-amber-200 whitespace-nowrap">
                              {p.bowling.didBowl ? `${p.bowling.wickets}-${p.bowling.runsConceded}` : '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-emerald-300">
                              {p.bowling.didBowl ? p.bowling.economyText : '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono-tabular text-slate-300 hidden sm:table-cell">
                              {p.bowling.didBowl
                                ? `${p.bowling.foursConceded}/${p.bowling.sixesConceded}`
                                : '—'}
                            </td>
                            <td className="py-2 px-3 text-right text-slate-300 whitespace-nowrap hidden md:table-cell">
                              {p.batting.didBat ? p.batting.dismissalText : p.bowling.didBowl ? 'Bowled spell' : 'Squad'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB: MATCH HIGHLIGHTS & REPLAYS */}
          {activeTab === 'highlights' && (
            <div className="space-y-4" data-testid="scorecard-panel-highlights">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-black/40 p-1 rounded-lg border border-white/10">
                  {(
                    [
                      { id: 'all', label: `All (${snapshot.highlights.length})` },
                      { id: 'wicket', label: 'Wickets' },
                      { id: 'milestone', label: 'Milestones' },
                      { id: 'boundary', label: 'Boundaries' },
                    ] as Array<{ id: HighlightFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      data-testid={`highlight-filter-${f.id}`}
                      onClick={() => setHighlightFilter(f.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        highlightFilter === f.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {snapshot.highlights.length > 0 && !activeHighlight && (
                  <span className="text-xs text-slate-400">
                    Click any moment below to launch ball-by-ball replay
                  </span>
                )}
              </div>

              {activeHighlight && (
                <HighlightReplayCanvas
                  highlight={activeHighlight}
                  onWatchInStadium={onReplayHighlightInStadium}
                />
              )}

              {filteredHighlights.length === 0 ? (
                <div
                  className="bg-black/30 border border-white/10 rounded-lg p-6 text-center space-y-2"
                  data-testid="highlights-empty"
                >
                  <Film className="w-6 h-6 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-200">No Match Highlights Yet</p>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    {snapshot.highlights.length === 0
                      ? 'Major wickets, batting milestones (50/100), hat-tricks, and boundary strikes will appear here for click-to-replay.'
                      : 'No highlights match this category filter. Select All to view every captured moment.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" data-testid="highlights-list">
                  {filteredHighlights.map((hl) => {
                    const isSelected = activeHighlight?.id === hl.id;
                    const tagStyle =
                      hl.category === 'wicket'
                        ? 'bg-red-500/20 border-red-400/40 text-red-300'
                        : hl.category === 'milestone'
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                          : hl.category === 'six'
                            ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                            : 'bg-sky-500/20 border-sky-400/40 text-sky-300';
                    const tagLabel =
                      hl.category === 'wicket'
                        ? 'WICKET'
                        : hl.category === 'milestone'
                          ? 'MILESTONE'
                          : hl.category === 'six'
                            ? 'SIX'
                            : 'FOUR';
                    return (
                      <button
                        key={hl.id}
                        type="button"
                        data-testid={`highlight-item-${hl.id}`}
                        data-highlight-category={hl.category}
                        aria-pressed={isSelected}
                        onClick={() => setSelectedHighlightId(hl.id)}
                        className={`text-left p-3 rounded-lg border transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                          isSelected
                            ? 'bg-emerald-950/75 border-amber-400 text-white'
                            : 'bg-black/30 border-white/10 text-slate-200 hover:border-white/25 hover:bg-white/5'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold tracking-wider uppercase ${tagStyle}`}
                            >
                              {tagLabel}
                            </span>
                            <span className="text-[11px] font-mono-tabular text-slate-400">
                              Inn {hl.inningsNumber} · {hl.overBallText} · {hl.teamScoreText}
                            </span>
                          </div>
                          <div className="text-sm font-bold text-white truncate">{hl.title}</div>
                          <div className="text-xs text-slate-400 line-clamp-2">{hl.description}</div>
                        </div>

                        <span
                          className={`mt-0.5 flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                            isSelected
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-white/10 text-slate-200'
                          }`}
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>{isSelected ? 'Playing' : 'Replay'}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PARTNERSHIPS & FIELDING */}
          {activeTab === 'partnerships' && (
            <div className="space-y-6" data-testid="scorecard-panel-partnerships">
              {/* Partnership Highlights */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-black/30 border border-white/10 rounded-lg p-3.5">
                  <div className="text-[11px] text-slate-400 uppercase">Opening / 1st Wicket Partnership</div>
                  {firstWicketPship ? (
                    <div className="mt-1">
                      <div className="font-display text-2xl font-extrabold text-white tabular-nums">
                        {firstWicketPship.runs} runs{' '}
                        <span className="text-sm font-mono-tabular text-slate-400">
                          ({firstWicketPship.balls} balls · RR {computePartnershipRunRate(firstWicketPship)})
                        </span>
                      </div>
                      <div className="text-xs text-slate-300 mt-0.5">
                        {firstWicketPship.batter1Name} ({firstWicketPship.batter1Runs}) &amp;{' '}
                        {firstWicketPship.batter2Name} ({firstWicketPship.batter2Runs})
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 mt-1">Not started</div>
                  )}
                </div>

                <div className="bg-black/30 border border-white/10 rounded-lg p-3.5">
                  <div className="text-[11px] text-slate-400 uppercase">Highest Partnership</div>
                  {highestPship ? (
                    <div className="mt-1">
                      <div className="font-display text-2xl font-extrabold text-amber-300 tabular-nums">
                        {highestPship.runs} runs{' '}
                        <span className="text-sm font-mono-tabular text-slate-400">
                          ({highestPship.balls} balls · Wkt #{highestPship.wicketNumber})
                        </span>
                      </div>
                      <div className="text-xs text-slate-300 mt-0.5">
                        {highestPship.batter1Name} ({highestPship.batter1Runs}) &amp;{' '}
                        {highestPship.batter2Name} ({highestPship.batter2Runs})
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 mt-1">No partnerships recorded</div>
                  )}
                </div>
              </div>

              {/* All Partnerships List */}
              <div className="bg-black/30 border border-white/10 rounded-lg p-4 space-y-3">
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Wicket Partnerships
                </h3>
                <div className="space-y-3">
                  {activeInnings.partnerships.map((p) => {
                    const b1Pct = p.runs > 0 ? Math.round((p.batter1Runs * 100) / p.runs) : 50;
                    const barWidth = Math.max(4, Math.round((p.runs * 100) / maxPshipRuns));
                    return (
                      <div key={p.wicketNumber} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="text-slate-200 font-medium truncate">
                            Wkt {p.wicketNumber}: {p.batter1Name}{' '}
                            <span className="font-mono-tabular text-amber-300">({p.batter1Runs})</span> &amp;{' '}
                            {p.batter2Name}{' '}
                            <span className="font-mono-tabular text-sky-300">({p.batter2Runs})</span>
                            {p.isCurrent && (
                              <span className="text-emerald-300 ml-1.5 font-semibold">· Unbroken</span>
                            )}
                          </span>
                          <span className="font-mono-tabular text-slate-300 shrink-0">
                            <strong className="text-white">{p.runs}</strong> ({p.balls}b · RR{' '}
                            {computePartnershipRunRate(p)})
                          </span>
                        </div>
                        <div
                          className="h-2 rounded-full bg-white/10 overflow-hidden flex"
                          style={{ width: `${barWidth}%` }}
                        >
                          <div className="bg-amber-400 h-full" style={{ width: `${b1Pct}%` }} />
                          <div className="bg-sky-400 h-full flex-1" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Fielding Scorecard */}
              <div>
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                  {bowlTeam.name} Fielding Contributions
                </h3>
                <div className="overflow-x-auto border border-white/10 rounded-lg">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-black/50 text-slate-400 border-b border-white/10">
                        <th className="py-2 px-3 font-semibold">Fielder</th>
                        <th className="py-2 px-2.5 text-right font-semibold">Catches</th>
                        <th className="py-2 px-2.5 text-right font-semibold">Run Outs</th>
                        <th className="py-2 px-2.5 text-right font-semibold">Direct Hit</th>
                        <th className="py-2 px-2.5 text-right font-semibold">Assisted</th>
                        <th className="py-2 px-2.5 text-right font-semibold">Stumpings</th>
                        <th className="py-2 px-2.5 text-right font-semibold">Dropped</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fieldingRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-4 px-3 text-center text-slate-400">
                            No catches, run-outs, stumpings, or dropped chances recorded in this innings yet.
                          </td>
                        </tr>
                      ) : (
                        fieldingRows.map((f) => (
                          <tr key={f.playerName} className="border-b last:border-b-0 border-white/10 bg-black/20">
                            <td className="py-2 px-3 font-semibold text-white">{f.playerName}</td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-emerald-300">{f.catches}</td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-amber-300">{f.runOuts}</td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-slate-300">{f.directHitRunOuts}</td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-slate-300">{f.assistedRunOuts}</td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-sky-300">{f.stumpings}</td>
                            <td className="py-2 px-2.5 text-right font-mono-tabular text-red-400">{f.droppedCatches}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: MATCH CHARTS */}
          {activeTab === 'charts' && (
            <div className="space-y-5" data-testid="scorecard-panel-charts">
              {/* Top Row: Wagon Wheel + Run Distribution & Percentages */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Inline SVG Wagon Wheel */}
                <div className="bg-black/30 border border-white/10 rounded-lg p-4 flex flex-col items-center">
                  <div className="w-full flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                      Wagon Wheel
                    </h3>
                    <span className="text-[11px] font-mono-tabular text-slate-400">
                      {activeInnings.wagonWheel.length} shots
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 260 260"
                    className="w-56 h-56"
                    aria-label="Cricket Wagon Wheel shot chart"
                  >
                    <circle cx="130" cy="130" r="118" fill="#113823" stroke="#34d399" strokeOpacity="0.35" strokeWidth="1.5" />
                    <circle cx="130" cy="130" r="64" fill="none" stroke="#ffffff" strokeOpacity="0.2" strokeDasharray="4 4" />
                    <rect x="122" y="106" width="16" height="48" rx="2" fill="#d4b584" fillOpacity="0.8" />
                    <text x="20" y="134" fontSize="9" fill="#94a3b8" fontWeight="600">LEG</text>
                    <text x="218" y="134" fontSize="9" fill="#94a3b8" fontWeight="600">OFF</text>
                    <text x="111" y="24" fontSize="9" fill="#94a3b8" fontWeight="600">STRAIGHT</text>
                    {activeInnings.wagonWheel.map((shot) => {
                      const rad = (shot.angleDeg * Math.PI) / 180;
                      const scaledLen = Math.min(114, Math.max(10, (shot.distanceM / 68) * 114));
                      const x2 = 130 + Math.sin(rad) * scaledLen;
                      const y2 = 144 - Math.cos(rad) * scaledLen;
                      const color = shot.isWicket
                        ? '#ef4444'
                        : shot.isSix
                          ? '#f59e0b'
                          : shot.isFour
                            ? '#38bdf8'
                            : '#34d399';
                      return (
                        <line
                          key={shot.id}
                          x1="130"
                          y1="144"
                          x2={x2.toFixed(1)}
                          y2={y2.toFixed(1)}
                          stroke={color}
                          strokeWidth={shot.isSix || shot.isFour ? 2.2 : 1.5}
                          strokeOpacity="0.88"
                        />
                      );
                    })}
                    <circle cx="130" cy="144" r="3" fill="#ffffff" />
                  </svg>
                  <div className="flex items-center gap-3 text-[11px] text-slate-300 mt-1">
                    <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-emerald-400 inline-block" />1-3</span>
                    <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-sky-400 inline-block" />4</span>
                    <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-amber-400 inline-block" />6</span>
                    <span className="flex items-center gap-1"><span className="w-2.5 h-0.5 bg-red-500 inline-block" />W</span>
                  </div>
                </div>

                {/* Run Distribution & Percentages */}
                <div className="bg-black/30 border border-white/10 rounded-lg p-4 flex flex-col justify-between space-y-4">
                  <div>
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3">
                      Run Distribution (Legal Balls)
                    </h3>
                    <div className="space-y-2">
                      {([0, 1, 2, 3, 4, 6] as const).map((bucket) => {
                        const count = activeInnings.runDistribution[bucket];
                        const maxCount = Math.max(
                          1,
                          ...Object.values(activeInnings.runDistribution),
                        );
                        const pctWidth = Math.round((count * 100) / maxCount);
                        return (
                          <div key={bucket} className="flex items-center gap-2.5 text-xs font-mono-tabular">
                            <span className="w-10 text-slate-300 font-semibold">
                              {bucket === 0 ? 'Dots' : `${bucket}s`}
                            </span>
                            <div className="flex-1 h-2.5 bg-white/10 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  bucket === 6
                                    ? 'bg-amber-400'
                                    : bucket === 4
                                      ? 'bg-sky-400'
                                      : bucket === 0
                                        ? 'bg-slate-400'
                                        : 'bg-emerald-400'
                                }`}
                                style={{ width: `${pctWidth}%` }}
                              />
                            </div>
                            <span className="w-8 text-right text-white font-bold">{count}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/10 text-center">
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase">Batting Run %</div>
                      <div className="font-mono-tabular text-base font-bold text-emerald-300 mt-0.5">
                        {adv.battingRunPct}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase">Boundary %</div>
                      <div className="font-mono-tabular text-base font-bold text-amber-300 mt-0.5">
                        {adv.boundaryPct}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase">Dot-Ball %</div>
                      <div className="font-mono-tabular text-base font-bold text-slate-200 mt-0.5">
                        {adv.dotBallPct}%
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Manhattan Chart (Runs per Over) & Worm Chart (Cumulative Runs) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Manhattan Chart */}
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                      Manhattan · Runs per Over
                    </h3>
                    <span className="text-[11px] font-mono-tabular text-slate-400">
                      {overBars.length} ov
                    </span>
                  </div>
                  {overBars.length === 0 ? (
                    <div className="h-36 flex items-center justify-center text-xs text-slate-400">
                      Complete deliveries to populate over bars.
                    </div>
                  ) : (
                    <svg viewBox="0 0 320 140" className="w-full h-36" aria-label="Manhattan runs per over chart">
                      <line x1="26" y1="114" x2="310" y2="114" stroke="#ffffff" strokeOpacity="0.2" />
                      {overBars.map((ov, i) => {
                        const maxR = Math.max(12, ...overBars.map((o) => o.runs));
                        const barSpace = 280 / Math.max(1, overBars.length);
                        const barW = Math.min(28, Math.max(5, barSpace * 0.68));
                        const x = 28 + i * barSpace + (barSpace - barW) / 2;
                        const h = Math.max(2, (ov.runs / maxR) * 86);
                        const y = 114 - h;
                        return (
                          <g key={ov.overNumber}>
                            <rect
                              x={x}
                              y={y}
                              width={barW}
                              height={h}
                              rx="2"
                              fill="#34d399"
                              fillOpacity="0.88"
                            />
                            <text
                              x={x + barW / 2}
                              y={y - 3}
                              textAnchor="middle"
                              fontSize="8"
                              fill="#e2e8f0"
                            >
                              {ov.runs}
                            </text>
                            {ov.wickets > 0 && (
                              <circle
                                cx={x + barW / 2}
                                cy={Math.max(10, y - 12)}
                                r="3.5"
                                fill="#ef4444"
                              />
                            )}
                            <text
                              x={x + barW / 2}
                              y="128"
                              textAnchor="middle"
                              fontSize="8"
                              fill="#94a3b8"
                            >
                              {ov.overNumber}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  )}
                </div>

                {/* Worm Chart + RRR Progression */}
                <div className="bg-black/30 border border-white/10 rounded-lg p-4">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                      Worm · Cumulative Runs
                    </h3>
                    <div className="flex items-center gap-3 text-[11px] font-mono-tabular">
                      <span className="text-sky-300">1st Inn</span>
                      {secondInningsBars.length > 0 && <span className="text-amber-300">2nd Inn</span>}
                    </div>
                  </div>
                  {overBars.length === 0 && firstInningsBars.length === 0 ? (
                    <div className="h-36 flex items-center justify-center text-xs text-slate-400">
                      Cumulative progression appears as overs unfold.
                    </div>
                  ) : (
                    (() => {
                      const s1 = snapshot.firstInnings ? firstInningsBars : overBars;
                      const s2 = snapshot.firstInnings ? secondInningsBars : [];
                      const maxOvers = Math.max(1, activeInnings.oversLimit, s1.length, s2.length);
                      const maxCumRuns = Math.max(
                        12,
                        ...s1.map((o) => o.cumulativeRuns),
                        ...s2.map((o) => o.cumulativeRuns),
                      );
                      const toPts = (bars: OverSummary[]) =>
                        ['28,114']
                          .concat(
                            bars.map((b) => {
                              const px = 28 + (b.overNumber / maxOvers) * 280;
                              const py = 114 - (b.cumulativeRuns / maxCumRuns) * 94;
                              return `${px.toFixed(1)},${py.toFixed(1)}`;
                            }),
                          )
                          .join(' ');
                      return (
                        <svg viewBox="0 0 320 140" className="w-full h-36" aria-label="Worm cumulative runs chart">
                          <line x1="28" y1="114" x2="308" y2="114" stroke="#ffffff" strokeOpacity="0.2" />
                          <line x1="28" y1="20" x2="28" y2="114" stroke="#ffffff" strokeOpacity="0.2" />
                          <polyline
                            fill="none"
                            stroke="#38bdf8"
                            strokeWidth="2.2"
                            points={toPts(s1)}
                          />
                          {s2.length > 0 && (
                            <polyline
                              fill="none"
                              stroke="#f59e0b"
                              strokeWidth="2.2"
                              points={toPts(s2)}
                            />
                          )}
                          <text x="24" y="24" textAnchor="end" fontSize="8" fill="#94a3b8">
                            {maxCumRuns}
                          </text>
                          <text x="24" y="114" textAnchor="end" fontSize="8" fill="#94a3b8">
                            0
                          </text>
                          <text x="308" y="128" textAnchor="end" fontSize="8" fill="#94a3b8">
                            Ov {maxOvers}
                          </text>
                        </svg>
                      );
                    })()
                  )}
                </div>
              </div>

              {/* Required Run Rate Progression (when chasing) */}
              {snapshot.inningsNumber === 2 && secondInningsBars.some((o) => o.requiredRunRate !== null) && (
                <div className="bg-black/30 border border-white/10 rounded-lg p-3.5">
                  <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                    Required Run Rate Progression
                  </h3>
                  <div className="flex flex-wrap gap-3 text-xs font-mono-tabular">
                    {secondInningsBars
                      .filter((o) => o.requiredRunRate !== null)
                      .map((o) => (
                        <span key={o.overNumber} className="text-slate-200">
                          Ov {o.overNumber}: <strong className="text-amber-300">{o.requiredRunRate?.toFixed(2)}</strong>
                        </span>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: PLAYER CAREER */}
          {activeTab === 'career' && (
            <div className="space-y-4" data-testid="scorecard-panel-career">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-black/40 p-1 rounded-lg border border-white/10">
                  <button
                    type="button"
                    onClick={() => setCareerView('batting')}
                    className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                      careerView === 'batting'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Career Batting
                  </button>
                  <button
                    type="button"
                    onClick={() => setCareerView('bowling')}
                    className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                      careerView === 'bowling'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Career Bowling &amp; Fielding
                  </button>
                </div>

                {Object.keys(careerStats).length > 0 && (
                  <button
                    type="button"
                    onClick={onResetCareerStats}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 text-xs text-slate-300 hover:text-red-300 hover:border-red-400/50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Career</span>
                  </button>
                )}
              </div>

              {careerList.length === 0 ? (
                <div className="bg-black/30 border border-white/10 rounded-lg p-6 text-center space-y-2">
                  <Users className="w-6 h-6 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-slate-200">No Career Records Yet</p>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    Complete a Quick Match or Tournament game to accumulate multi-match batting, bowling, and fielding career statistics.
                  </p>
                </div>
              ) : careerView === 'batting' ? (
                <div className="overflow-x-auto border border-white/10 rounded-lg">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-black/50 text-slate-400 border-b border-white/10">
                        <th className="py-2 px-3 font-semibold">Player</th>
                        <th className="py-2 px-2 font-semibold">Team</th>
                        <th className="py-2 px-2 text-right font-semibold">M</th>
                        <th className="py-2 px-2 text-right font-semibold">Inn</th>
                        <th className="py-2 px-2 text-right font-semibold">Runs</th>
                        <th className="py-2 px-2 text-right font-semibold">HS</th>
                        <th className="py-2 px-2 text-right font-semibold">Avg</th>
                        <th className="py-2 px-2 text-right font-semibold">SR</th>
                        <th className="py-2 px-2 text-right font-semibold">30/50/100</th>
                        <th className="py-2 px-2 text-right font-semibold">4s/6s</th>
                        <th className="py-2 px-2 text-right font-semibold">0s</th>
                        <th className="py-2 px-2 text-right font-semibold">NO</th>
                      </tr>
                    </thead>
                    <tbody>
                      {careerList.map((p) => (
                        <tr
                          key={makeCareerKey(p.teamId, p.playerName)}
                          className="border-b last:border-b-0 border-white/10 bg-black/20"
                        >
                          <td className="py-2 px-3 font-semibold text-white whitespace-nowrap">{p.playerName}</td>
                          <td className="py-2 px-2 text-slate-400">{getTeamById(p.teamId).shortName}</td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">{p.matches}</td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">{p.battingInnings}</td>
                          <td className="py-2 px-2 text-right font-mono-tabular font-bold text-white">{p.runs}</td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-amber-300">
                            {p.highestScore}{p.highestNotOut ? '*' : ''}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-emerald-300">
                            {computeBattingAverage(p.runs, p.battingInnings, p.notOuts)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-slate-200">
                            {calculateStrikeRate(p.runs, p.ballsFaced)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">
                            {p.thirties}/{p.fifties}/{p.hundreds}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-sky-300">
                            {p.fours}/{p.sixes}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-red-300">{p.ducks}</td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">{p.notOuts}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-x-auto border border-white/10 rounded-lg">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-black/50 text-slate-400 border-b border-white/10">
                        <th className="py-2 px-3 font-semibold">Player</th>
                        <th className="py-2 px-2 font-semibold">Team</th>
                        <th className="py-2 px-2 text-right font-semibold">M</th>
                        <th className="py-2 px-2 text-right font-semibold">Inn</th>
                        <th className="py-2 px-2 text-right font-semibold">W</th>
                        <th className="py-2 px-2 text-right font-semibold">Best</th>
                        <th className="py-2 px-2 text-right font-semibold">Avg</th>
                        <th className="py-2 px-2 text-right font-semibold">Econ</th>
                        <th className="py-2 px-2 text-right font-semibold">SR</th>
                        <th className="py-2 px-2 text-right font-semibold">Mdn</th>
                        <th className="py-2 px-2 text-right font-semibold">5W/10W</th>
                        <th className="py-2 px-2 text-right font-semibold">Ct/RO/St</th>
                      </tr>
                    </thead>
                    <tbody>
                      {careerList.map((p) => (
                        <tr
                          key={makeCareerKey(p.teamId, p.playerName)}
                          className="border-b last:border-b-0 border-white/10 bg-black/20"
                        >
                          <td className="py-2 px-3 font-semibold text-white whitespace-nowrap">{p.playerName}</td>
                          <td className="py-2 px-2 text-slate-400">{getTeamById(p.teamId).shortName}</td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">{p.matches}</td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">{p.bowlingInnings}</td>
                          <td className="py-2 px-2 text-right font-mono-tabular font-bold text-amber-300">{p.wickets}</td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-white">
                            {formatBestBowling(p.bestBowlingWickets, p.bestBowlingRuns)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">
                            {computeBowlingAverage(p.runsConceded, p.wickets)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-emerald-300">
                            {calculateEconomyRate(p.runsConceded, p.bowlingLegalBalls)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">
                            {computeBowlingStrikeRate(p.bowlingLegalBalls, p.wickets)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-slate-300">{p.maidens}</td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-amber-400">
                            {p.fiveWicketHauls}/{p.tenWicketHauls}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tabular text-sky-300">
                            {p.catches}/{p.runOuts}/{p.stumpings}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
