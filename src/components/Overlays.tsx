import React from 'react';
import { BarChart3, FileText, Play, RotateCcw, Trophy } from 'lucide-react';
import { TOURNAMENT_FORMATS, getTeamById } from '../game/rules';
import { getTotalExtras } from '../game/stats';
import type {
  DynamicDifficultySnapshot,
  MatchHudSnapshot,
  QualityTier,
  RenderBackend,
  RenderPreference,
} from '../game/types';

interface PauseModalProps {
  quality: QualityTier;
  renderPref: RenderPreference;
  activeBackend: RenderBackend;
  autoplay: boolean;
  difficulty: DynamicDifficultySnapshot;
  onResume: () => void;
  onRestart: () => void;
  onExitToTitle: () => void;
  onChangeQuality: (q: QualityTier) => void;
  onChangeRenderPref: (p: RenderPreference) => void;
  onToggleAutoplay: () => void;
  onToggleDda: () => void;
  onResetDda: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  quality,
  renderPref,
  activeBackend,
  autoplay,
  difficulty,
  onResume,
  onRestart,
  onExitToTitle,
  onChangeQuality,
  onChangeRenderPref,
  onToggleAutoplay,
  onToggleDda,
  onResetDda,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-label="Game Paused"
    >
      <div className="w-full max-w-sm bg-[#0b1d15] border border-white/15 rounded-xl p-6 shadow-2xl space-y-5">
        <div>
          <h2 className="font-display text-3xl font-extrabold text-white uppercase tracking-wide">
            Match Paused
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Active Renderer: {activeBackend.toUpperCase()}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="pause-quality" className="block text-xs font-medium text-slate-300 mb-1">
              Quality Tier
            </label>
            <select
              id="pause-quality"
              value={quality}
              onChange={(e) => onChangeQuality(e.target.value as QualityTier)}
              className="w-full bg-black/50 border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white"
            >
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div>
            <label htmlFor="pause-renderer" className="block text-xs font-medium text-slate-300 mb-1">
              Display Mode
            </label>
            <select
              id="pause-renderer"
              value={renderPref}
              onChange={(e) => onChangeRenderPref(e.target.value as RenderPreference)}
              className="w-full bg-black/50 border border-white/15 rounded-lg px-2.5 py-2 text-xs text-white"
            >
              <option value="auto">Auto 3D</option>
              <option value="canvas2d">2D Canvas</option>
            </select>
          </div>
        </div>

        {/* Autoplay Pilot Toggle */}
        <div className="bg-black/35 border border-white/10 rounded-lg p-3 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-slate-200">Autoplay (AI Pilot)</div>
            <div className="text-[11px] text-slate-400">Let AI bat &amp; bowl automatically</div>
          </div>
          <button
            type="button"
            aria-pressed={autoplay}
            onClick={onToggleAutoplay}
            className={`px-2.5 py-1 rounded border text-xs font-semibold cursor-pointer ${
              autoplay
                ? 'bg-emerald-400 border-emerald-300 text-slate-950 font-bold'
                : 'bg-white/5 border-white/15 text-slate-300'
            }`}
          >
            {autoplay ? 'On' : 'Off'}
          </button>
        </div>

        {/* Adaptive AI Calibration Panel */}
        <div className="bg-black/35 border border-white/10 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-200">
                Adaptive AI · <span className="text-emerald-300">{difficulty.tier}</span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono-tabular">
                {difficulty.matchesPlayed > 0
                  ? `${difficulty.wins}W-${difficulty.losses}L`
                  : 'No completed matches'}
                {difficulty.timingConsistency !== null
                  ? ` · ${Math.round(difficulty.timingConsistency * 100)}% timing`
                  : ''}
              </div>
            </div>
            <button
              type="button"
              aria-pressed={difficulty.enabled}
              onClick={onToggleDda}
              className={`px-2.5 py-1 rounded border text-xs font-semibold cursor-pointer ${
                difficulty.enabled
                  ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-200'
                  : 'bg-white/5 border-white/15 text-slate-300'
              }`}
            >
              {difficulty.enabled ? 'On' : 'Off'}
            </button>
          </div>
          {(difficulty.matchesPlayed > 0 || difficulty.timingConsistency !== null) && (
            <button
              type="button"
              onClick={onResetDda}
              className="text-[11px] text-slate-400 hover:text-amber-300 underline cursor-pointer"
            >
              Reset calibration history
            </button>
          )}
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-lg font-extrabold uppercase tracking-wide cursor-pointer"
          >
            Resume Match
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-semibold cursor-pointer"
          >
            Restart Match
          </button>
          <button
            type="button"
            onClick={onExitToTitle}
            className="w-full py-2 px-4 rounded-lg text-slate-300 hover:text-white text-sm font-medium cursor-pointer"
          >
            Exit to Title Menu
          </button>
        </div>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  snapshot: MatchHudSnapshot;
  onPlayAgain: () => void;
  onNextTournamentMatch: () => void;
  onOpenScorecard: () => void;
  onOpenReport?: () => void;
  onExitToTitle: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  snapshot,
  onPlayAgain,
  onNextTournamentMatch,
  onOpenScorecard,
  onOpenReport,
  onExitToTitle,
}) => {
  const t = snapshot.tournament;
  const canAdvanceTournament =
    t !== null &&
    t.championId === null &&
    t.matches[t.currentMatchIndex] &&
    t.matches[t.currentMatchIndex].winnerId === null;
  const nextTournamentMatch = canAdvanceTournament && t ? t.matches[t.currentMatchIndex] : null;
  const tournamentFormatLabel =
    t !== null ? TOURNAMENT_FORMATS.find((f) => f.id === t.format)?.label ?? 'Championship' : null;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label="Match Summary"
    >
      <div className="w-full max-w-md bg-[#0b1d15] border border-amber-400/40 rounded-xl p-6 shadow-2xl space-y-5">
        <div className="text-center">
          {t?.championId && (
            <div className="inline-flex items-center gap-1.5 text-amber-400 text-xs font-bold uppercase tracking-wider mb-1">
              <Trophy className="w-4 h-4" />
              <span>Tournament Champion: {getTeamById(t.championId).name}</span>
            </div>
          )}
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white uppercase tracking-wide">
            {snapshot.matchResultTitle ?? 'Match Complete'}
          </h2>
          {snapshot.matchResultDetail && (
            <p className="text-sm text-slate-300 mt-1">{snapshot.matchResultDetail}</p>
          )}
          <p className="text-xs text-amber-300/85 font-medium mt-1">
            {snapshot.stadium.name} · {snapshot.stadium.city}
          </p>
        </div>

        {/* Stat Tiles */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-black/35 border border-white/10 rounded-lg p-3">
            <div className="text-[11px] text-slate-400 uppercase">Score</div>
            <div className="font-display text-2xl font-extrabold text-white tabular-nums mt-0.5">
              {snapshot.innings.runs}/{snapshot.innings.wickets}
            </div>
          </div>
          <div className="bg-black/35 border border-white/10 rounded-lg p-3">
            <div className="text-[11px] text-slate-400 uppercase">Overs</div>
            <div className="font-display text-2xl font-extrabold text-amber-400 tabular-nums mt-0.5">
              {snapshot.oversText}
            </div>
          </div>
          <div className="bg-black/35 border border-white/10 rounded-lg p-3">
            <div className="text-[11px] text-slate-400 uppercase">4s / 6s</div>
            <div className="font-display text-2xl font-extrabold text-sky-400 tabular-nums mt-0.5">
              {snapshot.innings.fours}/{snapshot.innings.sixes}
            </div>
          </div>
        </div>

        {/* Dynamic Difficulty & Match Extras Readout */}
        <div className="text-center text-xs text-slate-300 font-mono-tabular space-y-1">
          <div>
            Extras {getTotalExtras(snapshot.innings.extras)} · Boundaries{' '}
            {snapshot.innings.fours + snapshot.innings.sixes} · Dots {snapshot.innings.dotBalls}
          </div>
          <div>
            Next Match AI: <strong className="text-emerald-300">{snapshot.difficulty.tier}</strong>
            {snapshot.difficulty.timingConsistency !== null &&
              ` · Timing ${Math.round(snapshot.difficulty.timingConsistency * 100)}%`}
            {snapshot.difficulty.matchesPlayed > 0 &&
              ` · Record ${snapshot.difficulty.wins}W-${snapshot.difficulty.losses}L`}
          </div>
        </div>

        {/* Tournament Bracket Summary */}
        {t && (
          <div className="bg-black/30 border border-white/10 rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-300 uppercase tracking-wider">
              <span>{tournamentFormatLabel ?? 'Championship Bracket'}</span>
              <span className="text-[11px] font-mono-tabular text-slate-400 normal-case">
                {t.matches.length} fixtures
              </span>
            </div>
            <div className="max-h-[144px] overflow-y-auto pr-1">
              {t.matches.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between text-xs text-slate-200 py-1 border-b last:border-b-0 border-white/10"
                >
                  <span className="text-slate-400">{m.round}</span>
                  <span className="font-semibold">
                    {m.teamAId ? getTeamById(m.teamAId).shortName : 'TBD'} vs{' '}
                    {m.teamBId ? getTeamById(m.teamBId).shortName : 'TBD'}
                  </span>
                  <span className="text-amber-400 font-semibold">
                    {m.winnerId ? `${getTeamById(m.winnerId).shortName} W` : 'Pending'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {nextTournamentMatch ? (
            <button
              type="button"
              data-start="true"
              onClick={onNextTournamentMatch}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xl font-extrabold uppercase cursor-pointer"
            >
              <Play className="w-5 h-5 fill-slate-950" />
              <span>Play {nextTournamentMatch.round}</span>
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onPlayAgain}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xl font-extrabold uppercase cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Play Again</span>
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-testid="gameover-report-btn"
              onClick={onOpenReport ?? onOpenScorecard}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              <FileText className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Match Report</span>
            </button>
            <button
              type="button"
              data-testid="gameover-scorecard-btn"
              onClick={onOpenScorecard}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              <BarChart3 className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Full Scorecard</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onExitToTitle}
            className="w-full py-2 px-4 rounded-lg text-slate-300 hover:text-white text-sm font-medium cursor-pointer"
          >
            Back to Title Menu
          </button>
        </div>
      </div>
    </div>
  );
};
