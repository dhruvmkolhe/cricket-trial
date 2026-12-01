import React from 'react';
import { BarChart3, Play, Shield, Trophy, Target } from 'lucide-react';
import { OVERS_PRESETS, TEAMS, TOURNAMENT_FORMATS } from '../game/rules';
import { STADIUMS } from '../game/stadiums';
import { WEATHER_SELECTIONS } from '../game/weather';
import type {
  BrowserCapabilities,
  DynamicDifficultySnapshot,
  GameMode,
  PlayerRole,
  QualityTier,
  RenderPreference,
  StadiumId,
  TournamentFormat,
  WeatherSelection,
} from '../game/types';

interface TitleScreenProps {
  mode: GameMode;
  overs: number;
  tournamentFormat: TournamentFormat;
  playerTeamId: string;
  opponentTeamId: string;
  stadiumId: StadiumId;
  weatherSelection: WeatherSelection;
  initialRole: PlayerRole;
  autoplay: boolean;
  renderPref: RenderPreference;
  quality: QualityTier;
  caps: BrowserCapabilities;
  difficulty: DynamicDifficultySnapshot;
  onChangeMode: (mode: GameMode) => void;
  onChangeOvers: (overs: number) => void;
  onChangeTournamentFormat: (format: TournamentFormat) => void;
  onChangeTeam: (teamId: string) => void;
  onChangeOpponentTeam: (teamId: string) => void;
  onChangeStadium: (stadiumId: StadiumId) => void;
  onChangeWeatherSelection: (w: WeatherSelection) => void;
  onChangeRole: (role: PlayerRole) => void;
  onChangeAutoplay: (autoplay: boolean) => void;
  onChangeRenderPref: (pref: RenderPreference) => void;
  onChangeQuality: (q: QualityTier) => void;
  onToggleDda: () => void;
  onOpenCareerStats: () => void;
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  mode,
  overs,
  tournamentFormat,
  playerTeamId,
  opponentTeamId,
  stadiumId,
  weatherSelection,
  initialRole,
  autoplay,
  renderPref,
  quality,
  caps,
  difficulty,
  onChangeMode,
  onChangeOvers,
  onChangeTournamentFormat,
  onChangeTeam,
  onChangeOpponentTeam,
  onChangeStadium,
  onChangeWeatherSelection,
  onChangeRole,
  onChangeAutoplay,
  onChangeRenderPref,
  onChangeQuality,
  onToggleDda,
  onOpenCareerStats,
  onStart,
}) => {
  const activeOversPreset = OVERS_PRESETS.find((p) => p.overs === overs) ?? OVERS_PRESETS[0];
  const playerTeam = TEAMS.find((t) => t.id === playerTeamId) ?? TEAMS[0];
  const opponentTeam = TEAMS.find((t) => t.id === opponentTeamId) ?? TEAMS[1];

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-8 pointer-events-none">
      {/* Subtle directional gradient scrim on left edge only for crisp text contrast */}
      <div
        className="fixed inset-y-0 left-0 w-full sm:w-[520px] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(8, 22, 16, 0.94) 0%, rgba(8, 22, 16, 0.82) 70%, rgba(8, 22, 16, 0) 100%)',
        }}
      />

      <div className="relative z-10 w-full max-w-[448px] my-auto pointer-events-auto max-h-[calc(100vh-3.5rem)] overflow-y-auto pr-0.5">
        {/* Bespoke inline SVG Cricket Emblem + Title Lockup */}
        <div className="mb-2">
          <div className="flex items-center gap-3">
            <svg
              viewBox="0 0 48 48"
              className="w-9 h-9 shrink-0"
              aria-hidden="true"
            >
              <circle cx="24" cy="24" r="22" fill="#133524" stroke="#f59e0b" strokeWidth="2" />
              <path d="M16 34 L31 12" stroke="#ead3a7" strokeWidth="4.5" strokeLinecap="round" />
              <path d="M32 34 L17 12" stroke="#f3e8d2" strokeWidth="4.5" strokeLinecap="round" />
              <circle cx="24" cy="18" r="5" fill="#dc2626" stroke="#fef3c7" strokeWidth="1.2" />
              <path d="M20.5 18 Q24 20.5 27.5 18" stroke="#fef3c7" strokeWidth="1.2" fill="none" strokeDasharray="2 1.5" />
            </svg>
            <div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-50 leading-none uppercase">
                Wicket &amp; Willow
              </h1>
              <p className="text-xs text-amber-400/95 font-medium tracking-wide mt-0.5">
                3D Championship Cricket · Realistic Physics
              </p>
            </div>
          </div>
        </div>

        {/* Mode Selection */}
        <div className="bg-[#0b1d15]/92 border border-white/12 rounded-xl p-3 sm:p-3.5 shadow-2xl space-y-2.5">
          <div>
            <span className="block text-xs font-semibold text-slate-300 mb-1">Match Mode</span>
            <div className="grid grid-cols-3 gap-1.5 bg-black/35 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeMode('quick')}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'quick'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span>Quick Match</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('tournament')}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'tournament'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Trophy className="w-3.5 h-3.5 shrink-0" />
                <span>Tournament</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('practice')}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'practice'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Target className="w-3.5 h-3.5 shrink-0" />
                <span>Practice</span>
              </button>
            </div>
          </div>

          {/* Squad & Opponent Matchup Selection */}
          <div className="space-y-2">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-slate-300">Your Squad</span>
                <span className="text-[11px] font-mono-tabular text-amber-300 truncate" data-testid="selected-player-team-label">
                  {playerTeam.name} ({playerTeam.rating})
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1" data-testid="player-team-grid">
                {TEAMS.map((team) => {
                  const selected = team.id === playerTeamId;
                  return (
                    <button
                      key={team.id}
                      type="button"
                      data-team-id={team.id}
                      aria-pressed={selected}
                      onClick={() => onChangeTeam(team.id)}
                      className={`flex items-center justify-between px-2 py-1 rounded-md border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-emerald-950/90 border-amber-400 text-white'
                          : 'bg-black/25 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: team.primaryColor }}
                        />
                        <span className="text-[11px] font-bold truncate">{team.shortName}</span>
                      </span>
                      <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                        {team.rating}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {mode !== 'practice' && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-semibold text-slate-300">
                    {mode === 'tournament' ? 'Round 1 Opponent' : 'Opponent Squad'}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-sky-300 truncate" data-testid="selected-opponent-team-label">
                    {opponentTeam.name} ({opponentTeam.rating})
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1" data-testid="opponent-team-grid">
                  {TEAMS.map((team) => {
                    const selected = team.id === opponentTeamId;
                    const isPlayerTeam = team.id === playerTeamId;
                    return (
                      <button
                        key={team.id}
                        type="button"
                        data-opponent-team-id={team.id}
                        aria-pressed={selected}
                        disabled={isPlayerTeam}
                        onClick={() => onChangeOpponentTeam(team.id)}
                        className={`flex items-center justify-between px-2 py-1 rounded-md border text-left transition-colors ${
                          isPlayerTeam
                            ? 'bg-black/15 border-white/5 text-slate-500 opacity-45 cursor-not-allowed'
                            : selected
                              ? 'bg-sky-950/90 border-sky-400 text-white cursor-pointer'
                              : 'bg-black/25 border-white/10 text-slate-300 hover:border-white/25 cursor-pointer'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{ backgroundColor: team.primaryColor }}
                          />
                          <span className="text-[11px] font-bold truncate">{team.shortName}</span>
                        </span>
                        <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                          {team.rating}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Stadium / Venue Selector (Live 3D Preview) */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-slate-300">Select Stadium</span>
              <span className="text-[11px] text-amber-300/90 font-medium">Live 3D Preview</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Stadium venue selector">
              {STADIUMS.map((st) => {
                const selected = st.id === stadiumId;
                return (
                  <button
                    key={st.id}
                    type="button"
                    data-stadium-id={st.id}
                    aria-pressed={selected}
                    onClick={() => onChangeStadium(st.id)}
                    className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-emerald-950/90 border-amber-400 text-white'
                        : 'bg-black/25 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold truncate">{st.name}</span>
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: st.accentColor }}
                      />
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">
                      {st.conditionLabel}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Match Settings Row */}
          {mode !== 'practice' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-300">Overs</span>
                  <span className="text-[11px] font-semibold text-amber-300" data-testid="overs-format-label">
                    {activeOversPreset.label}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1 bg-black/35 p-1 rounded-lg">
                  {OVERS_PRESETS.map((preset) => (
                    <button
                      key={preset.overs}
                      type="button"
                      data-overs={preset.overs}
                      onClick={() => onChangeOvers(preset.overs)}
                      title={`${preset.label} (${preset.overs} overs)`}
                      className={`py-1.5 rounded text-xs font-mono-tabular font-bold transition-colors cursor-pointer ${
                        overs === preset.overs ? 'bg-slate-100 text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {preset.overs}
                    </button>
                  ))}
                </div>
              </div>

              {mode === 'quick' ? (
                <div>
                  <span className="block text-xs font-semibold text-slate-300 mb-1.5">Opening Role</span>
                  <div className="grid grid-cols-2 gap-1 bg-black/35 p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => onChangeRole('batting')}
                      className={`py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                        initialRole === 'batting'
                          ? 'bg-slate-100 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Bat
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeRole('bowling')}
                      className={`py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
                        initialRole === 'bowling'
                          ? 'bg-slate-100 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Bowl
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="tournament-format-select"
                    className="block text-xs font-semibold text-slate-300 mb-1.5"
                  >
                    Format
                  </label>
                  <select
                    id="tournament-format-select"
                    value={tournamentFormat}
                    onChange={(e) => onChangeTournamentFormat(e.target.value as TournamentFormat)}
                    className="w-full bg-black/45 border border-white/15 rounded-lg px-2.5 py-2 text-xs text-slate-100 font-medium focus:outline-none focus:border-amber-400 cursor-pointer"
                  >
                    {TOURNAMENT_FORMATS.map((fmt) => (
                      <option key={fmt.id} value={fmt.id}>
                        {fmt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Weather Forecast Selector */}
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
            <span className="text-xs font-semibold text-slate-300">Weather</span>
            <div className="grid grid-cols-4 gap-1 bg-black/35 p-1 rounded-lg" role="group" aria-label="Weather forecast selector">
              {WEATHER_SELECTIONS.map((w) => {
                const selected = weatherSelection === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    data-weather-id={w.id}
                    aria-pressed={selected}
                    onClick={() => onChangeWeatherSelection(w.id)}
                    className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'bg-sky-400 text-slate-950 font-bold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Play Control (Manual vs Autoplay) + Graphics */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">Play Control</span>
            <div className="grid grid-cols-2 gap-1 bg-black/35 p-1 rounded-lg" role="group" aria-label="Play control mode">
              <button
                type="button"
                data-testid="title-manual-btn"
                aria-pressed={!autoplay}
                onClick={() => onChangeAutoplay(false)}
                className={`px-3 py-1 rounded text-xs font-semibold transition-colors cursor-pointer ${
                  !autoplay
                    ? 'bg-slate-100 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Manual Play
              </button>
              <button
                type="button"
                data-testid="title-autoplay-btn"
                aria-pressed={autoplay}
                onClick={() => onChangeAutoplay(true)}
                className={`px-3 py-1 rounded text-xs font-semibold transition-colors cursor-pointer ${
                  autoplay
                    ? 'bg-emerald-400 text-slate-950 font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Autoplay (AI)
              </button>
            </div>
          </div>

          {/* Render Mode & Quality */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="render-select" className="block text-[11px] font-medium text-slate-400 mb-1">
                Graphics Engine
              </label>
              <select
                id="render-select"
                value={renderPref}
                onChange={(e) => onChangeRenderPref(e.target.value as RenderPreference)}
                className="w-full bg-black/45 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
              >
                <option value="auto">
                  Auto ({caps.webgl2 ? 'WebGL2 3D' : caps.webgl1 ? 'WebGL1 3D' : '2D Canvas'})
                </option>
                {(caps.webgl2 || caps.webgl1) && <option value="webgl">Force 3D WebGL</option>}
                <option value="canvas2d">Lightweight 2D Canvas</option>
              </select>
            </div>

            <div>
              <label htmlFor="quality-select" className="block text-[11px] font-medium text-slate-400 mb-1">
                Detail Quality
              </label>
              <select
                id="quality-select"
                value={quality}
                onChange={(e) => onChangeQuality(e.target.value as QualityTier)}
                className="w-full bg-black/45 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
              >
                <option value="high">High (Shadows + HiDPI)</option>
                <option value="medium">Medium (Balanced)</option>
                <option value="low">Low (Performance)</option>
              </select>
            </div>
          </div>

          {/* Adaptive AI Difficulty Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-white/10">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5 whitespace-nowrap">
                <span>AI Calibration:</span>
                <span className="text-emerald-300" data-testid="title-dda-tier">
                  {difficulty.tier}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono-tabular truncate">
                {difficulty.matchesPlayed > 0
                  ? `${difficulty.wins}W-${difficulty.losses}L`
                  : '0 matches'}
                {difficulty.timingConsistency !== null
                  ? ` · ${Math.round(difficulty.timingConsistency * 100)}% timing`
                  : ' · Calibrates live'}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="title-career-btn"
                onClick={onOpenCareerStats}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/15 bg-black/35 text-xs font-semibold text-slate-200 hover:border-amber-400 hover:text-white transition-colors cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5 text-amber-400" />
                <span>Career Stats</span>
              </button>
              <button
                type="button"
                aria-pressed={difficulty.enabled}
                onClick={onToggleDda}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  difficulty.enabled
                    ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-200'
                    : 'bg-black/35 border-white/15 text-slate-300 hover:text-white'
                }`}
              >
                {difficulty.enabled ? 'Adaptive: On' : 'Adaptive: Off'}
              </button>
            </div>
          </div>

          {/* Primary Start CTA */}
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="w-full flex items-center justify-center gap-2 py-3 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-display text-xl font-extrabold tracking-wide uppercase transition-colors cursor-pointer"
          >
            <Play className="w-5 h-5 fill-slate-950" />
            <span>
              {mode === 'tournament'
                ? 'Start Tournament'
                : mode === 'practice'
                  ? 'Enter Net Practice'
                  : 'Play Match'}
            </span>
          </button>
        </div>
      </div>

      {/* Bottom borderless single-line control hint */}
      <div className="relative z-10 text-xs text-slate-200/90 hud-text-shadow hidden sm:block">
        A / D Aim Shot · Space Swing or Bowl · Shift Toggle Loft · F Front/Back Foot · U Autoplay · C Camera · P Pause
      </div>
    </div>
  );
};
