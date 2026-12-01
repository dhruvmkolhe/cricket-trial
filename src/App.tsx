import { useCallback, useEffect, useRef, useState } from 'react';
import { cricketAudio } from './audio/cricketAudio';
import { MatchHud } from './components/MatchHud';
import { GameOverModal, PauseModal } from './components/Overlays';
import { ScorecardModal, type ScorecardTab } from './components/ScorecardModal';
import { TitleScreen } from './components/TitleScreen';
import { detectBrowserCapabilities, resolveRenderBackend } from './game/capabilities';
import { CricketMatchController } from './game/matchController';
import { TEAMS } from './game/rules';
import type {
  CameraPreset,
  GameMode,
  MatchHudSnapshot,
  PlayerRole,
  QualityTier,
  RenderBackend,
  RenderPreference,
  StadiumId,
  TournamentFormat,
  WeatherSelection,
} from './game/types';
import { CricketEngine3D } from './render/CricketEngine3D';
import { CricketRenderer2D } from './render/CricketRenderer2D';

const CAMERA_ORDER: CameraPreset[] = ['broadcast', 'batter', 'bowler', 'chase', 'aerial'];

export default function App() {
  const [caps] = useState(() => detectBrowserCapabilities());
  const [mode, setMode] = useState<GameMode>('quick');
  const [overs, setOvers] = useState<number>(2);
  const [tournamentFormat, setTournamentFormat] = useState<TournamentFormat>('knockout4');
  const [playerTeamId, setPlayerTeamId] = useState<string>(TEAMS[0].id);
  const [opponentTeamId, setOpponentTeamId] = useState<string>(TEAMS[1].id);
  const [stadiumId, setStadiumId] = useState<StadiumId>('championship');
  const [weatherSelection, setWeatherSelection] = useState<WeatherSelection>('dynamic');
  const [initialRole, setInitialRole] = useState<PlayerRole>('batting');
  const [autoplay, setAutoplay] = useState<boolean>(false);
  const [renderPref, setRenderPref] = useState<RenderPreference>('auto');
  const [quality, setQuality] = useState<QualityTier>(() => caps.recommendedQuality);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('broadcast');
  const [activeBackend, setActiveBackend] = useState<RenderBackend>(() =>
    resolveRenderBackend('auto', caps),
  );
  const [muted, setMuted] = useState<boolean>(false);
  const [scorecardModal, setScorecardModal] = useState<{
    open: boolean;
    tab: ScorecardTab;
    autoPaused: boolean;
  }>({ open: false, tab: 'overview', autoPaused: false });
  const returnToHighlightsRef = useRef<{ reopen: boolean; autoPaused: boolean }>({
    reopen: false,
    autoPaused: false,
  });

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<CricketMatchController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new CricketMatchController();
  }
  const [snapshot, setSnapshot] = useState<MatchHudSnapshot>(() =>
    controllerRef.current!.getSnapshot(),
  );

  const engine3dRef = useRef<CricketEngine3D | null>(null);
  const renderer2dRef = useRef<CricketRenderer2D | null>(null);

  // Sync document.body.dataset.state for deterministic state tracking
  useEffect(() => {
    document.body.dataset.state = snapshot.screen;
  }, [snapshot.screen]);

  // Wire controller callbacks once
  useEffect(() => {
    const ctrl = controllerRef.current!;
    ctrl.setCallbacks(
      (nextSnap) => setSnapshot(nextSnap),
      (fx) => {
        engine3dRef.current?.triggerFx(fx);
      },
    );
  }, []);

  const handleChangePlayerTeam = useCallback(
    (nextTeamId: string) => {
      if (nextTeamId === opponentTeamId) {
        const fallback = TEAMS.find((t) => t.id !== nextTeamId && t.id === playerTeamId)
          ?? TEAMS.find((t) => t.id !== nextTeamId)
          ?? TEAMS[1];
        setOpponentTeamId(fallback.id);
      }
      setPlayerTeamId(nextTeamId);
    },
    [opponentTeamId, playerTeamId],
  );

  const handleChangeOpponentTeam = useCallback(
    (nextOpponentId: string) => {
      if (nextOpponentId === playerTeamId) return;
      setOpponentTeamId(nextOpponentId);
    },
    [playerTeamId],
  );

  // Launch match helper
  const startMatch = useCallback(
    (overrideMode?: GameMode) => {
      cricketAudio.unlock();
      cricketAudio.playUiClick();
      const ctrl = controllerRef.current!;
      const chosenMode = overrideMode ?? mode;
      const opp =
        TEAMS.find((t) => t.id === opponentTeamId && t.id !== playerTeamId) ??
        TEAMS.find((t) => t.id !== playerTeamId) ??
        TEAMS[1];

      if (chosenMode === 'tournament') {
        ctrl.startTournament(
          playerTeamId,
          overs,
          tournamentFormat,
          stadiumId,
          autoplay,
          weatherSelection,
          opp.id,
        );
      } else {
        ctrl.startNewMatch({
          mode: chosenMode,
          oversLimit: overs,
          playerTeamId,
          opponentTeamId: opp.id,
          initialRole: chosenMode === 'practice' ? 'batting' : initialRole,
          stadiumId,
          weatherSelection,
          autoplay,
        });
      }

      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [mode, overs, tournamentFormat, playerTeamId, opponentTeamId, initialRole, stadiumId, weatherSelection, autoplay],
  );

  const handleChangeStadium = (nextStadium: StadiumId) => {
    setStadiumId(nextStadium);
    controllerRef.current?.setStadium(nextStadium);
  };

  const handleChangeWeatherSelection = (nextWeather: WeatherSelection) => {
    setWeatherSelection(nextWeather);
    controllerRef.current?.setWeatherSelection(nextWeather);
  };

  const handleChangeAutoplay = (enabled: boolean) => {
    setAutoplay(enabled);
    controllerRef.current?.setAutoplay(enabled);
  };

  const handleToggleAutoplay = useCallback(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.toggleAutoplay();
    setAutoplay(ctrl.autoplay);
  }, []);

  // Support ?autostart=1 query param
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const ctrl = controllerRef.current!;
      ctrl.startNewMatch({
        mode: 'quick',
        oversLimit: 2,
        playerTeamId: TEAMS[0].id,
        opponentTeamId: TEAMS[1].id,
        initialRole: 'batting',
      });
    }
  }, []);

  // Mount & switch 3D WebGL vs 2D Canvas renderer cleanly
  const desiredBackend = resolveRenderBackend(renderPref, caps);

  useEffect(() => {
    const host = canvasHostRef.current;
    const ctrl = controllerRef.current!;
    if (!host) return;

    engine3dRef.current?.dispose();
    engine3dRef.current = null;
    renderer2dRef.current?.dispose();
    renderer2dRef.current = null;
    host.innerHTML = '';

    if (desiredBackend === 'canvas2d') {
      try {
        renderer2dRef.current = new CricketRenderer2D(host, ctrl);
        setActiveBackend('canvas2d');
      } catch {
        renderer2dRef.current = null;
      }
    } else {
      try {
        engine3dRef.current = new CricketEngine3D({
          container: host,
          controller: ctrl,
          caps,
          quality,
          cameraPreset,
          onBackendReady: (backend) => setActiveBackend(backend),
          onFallbackTo2D: () => {
            engine3dRef.current?.dispose();
            engine3dRef.current = null;
            setRenderPref('canvas2d');
            setActiveBackend('canvas2d');
          },
        });
      } catch {
        engine3dRef.current?.dispose();
        engine3dRef.current = null;
        setRenderPref('canvas2d');
        setActiveBackend('canvas2d');
      }
    }

    return () => {
      engine3dRef.current?.dispose();
      engine3dRef.current = null;
      renderer2dRef.current?.dispose();
      renderer2dRef.current = null;
    };
    // Only re-initialize renderer when switching between 2D and 3D backend
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desiredBackend]);

  // Update quality & camera without recreating WebGL context
  useEffect(() => {
    engine3dRef.current?.setQuality(quality);
  }, [quality]);

  useEffect(() => {
    engine3dRef.current?.setCameraPreset(cameraPreset);
  }, [cameraPreset]);

  // Unified Keyboard Input Handling
  useEffect(() => {
    const ctrl = controllerRef.current!;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const key = e.key.toLowerCase();

      if (ctrl.screen === 'title') {
        if (e.target instanceof HTMLSelectElement) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          startMatch();
        }
        return;
      }

      if (e.key === 'Escape' || key === 'p') {
        e.preventDefault();
        if (ctrl.screen === 'playing') ctrl.setScreen('paused');
        else if (ctrl.screen === 'paused') ctrl.setScreen('playing');
        return;
      }

      if (key === 'm') {
        const nextMuted = cricketAudio.toggleMute();
        setMuted(nextMuted);
        return;
      }

      if (key === 'r' && (ctrl.screen === 'playing' || ctrl.screen === 'paused')) {
        e.preventDefault();
        startMatch(ctrl.mode);
        return;
      }

      if (ctrl.screen !== 'playing') return;

      if (key === 'c') {
        setCameraPreset((prev) => CAMERA_ORDER[(CAMERA_ORDER.indexOf(prev) + 1) % CAMERA_ORDER.length]);
        return;
      }

      if (key === 'u') {
        e.preventDefault();
        handleToggleAutoplay();
        return;
      }

      if (key === 'v') {
        if (ctrl.phase === 'dead_ball' && ctrl.drs.reviewEligible) {
          e.preventDefault();
          cricketAudio.unlock();
          ctrl.requestDrsReview();
        }
        return;
      }

      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        cricketAudio.unlock();
        ctrl.triggerPrimaryAction();
        return;
      }

      if (ctrl.playerRole === 'batting') {
        if (key === 'a' || e.key === 'ArrowLeft') {
          ctrl.adjustShotAngle(-18);
        } else if (key === 'd' || e.key === 'ArrowRight') {
          ctrl.adjustShotAngle(18);
        } else if (key === 'w' || e.key === 'ArrowUp') {
          ctrl.setShotAngle(0);
        } else if (e.key === 'Shift') {
          ctrl.toggleLofted();
        } else if (key === 'f') {
          ctrl.setFootwork(ctrl.footwork === 'front' ? 'back' : 'front');
        }
      } else {
        // Bowling aiming with WASD / Arrows
        if (key === 'a' || e.key === 'ArrowLeft') ctrl.adjustBowlingTarget(-0.14, 0);
        else if (key === 'd' || e.key === 'ArrowRight') ctrl.adjustBowlingTarget(0.14, 0);
        else if (key === 'w' || e.key === 'ArrowUp') ctrl.adjustBowlingTarget(0, -0.8);
        else if (key === 's' || e.key === 'ArrowDown') ctrl.adjustBowlingTarget(0, 0.8);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [startMatch, handleToggleAutoplay]);

  const handleCycleCamera = () => {
    setCameraPreset((prev) => CAMERA_ORDER[(CAMERA_ORDER.indexOf(prev) + 1) % CAMERA_ORDER.length]);
  };

  const handleToggleMute = () => {
    cricketAudio.unlock();
    setMuted(cricketAudio.toggleMute());
  };

  const handleToggle2D = () => {
    setRenderPref((prev) => (prev === 'canvas2d' || activeBackend === 'canvas2d' ? 'auto' : 'canvas2d'));
  };

  const handleExitToTitle = () => {
    returnToHighlightsRef.current = { reopen: false, autoPaused: false };
    controllerRef.current!.stopHighlightReplay();
    setScorecardModal({ open: false, tab: 'overview', autoPaused: false });
    controllerRef.current!.setScreen('title');
  };

  const openScorecard = (tab: ScorecardTab) => {
    const ctrl = controllerRef.current!;
    const shouldAutoPause = ctrl.screen === 'playing';
    if (shouldAutoPause) {
      ctrl.setScreen('paused');
    }
    setScorecardModal({ open: true, tab, autoPaused: shouldAutoPause });
  };

  const closeScorecard = () => {
    const ctrl = controllerRef.current!;
    const wasAutoPaused = scorecardModal.autoPaused;
    setScorecardModal((prev) => ({ ...prev, open: false, autoPaused: false }));
    if (wasAutoPaused && ctrl.screen === 'paused') {
      ctrl.setScreen('playing');
    }
  };

  const handleReplayHighlightInStadium = (highlightId: string) => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    returnToHighlightsRef.current = {
      reopen: true,
      autoPaused: scorecardModal.autoPaused,
    };
    setScorecardModal((prev) => ({ ...prev, open: false, autoPaused: false }));
    ctrl.startHighlightReplay(highlightId);
  };

  const handleExitHighlightReplay = () => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.stopHighlightReplay();
    if (returnToHighlightsRef.current.reopen) {
      const preservedAutoPaused = returnToHighlightsRef.current.autoPaused;
      returnToHighlightsRef.current = { reopen: false, autoPaused: false };
      setScorecardModal({ open: true, tab: 'highlights', autoPaused: preservedAutoPaused });
    }
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b1c15]">
      {/* Dedicated isolated WebGL/2D Canvas mount container */}
      <div
        ref={canvasHostRef}
        className={`absolute inset-0 w-full h-full ${
          snapshot.screen === 'playing' &&
          snapshot.playerRole === 'bowling' &&
          snapshot.phase === 'pre_delivery'
            ? 'cursor-crosshair'
            : ''
        }`}
        onClick={() => {
          if (snapshot.screen === 'playing' && snapshot.playerRole === 'batting') {
            cricketAudio.unlock();
            controllerRef.current?.triggerPrimaryAction();
          }
        }}
      />

      {snapshot.screen === 'title' && (
        <TitleScreen
          mode={mode}
          overs={overs}
          tournamentFormat={tournamentFormat}
          playerTeamId={playerTeamId}
          opponentTeamId={opponentTeamId}
          stadiumId={stadiumId}
          weatherSelection={weatherSelection}
          initialRole={initialRole}
          autoplay={autoplay}
          renderPref={renderPref}
          quality={quality}
          caps={caps}
          difficulty={snapshot.difficulty}
          onChangeMode={setMode}
          onChangeOvers={setOvers}
          onChangeTournamentFormat={setTournamentFormat}
          onChangeTeam={handleChangePlayerTeam}
          onChangeOpponentTeam={handleChangeOpponentTeam}
          onChangeStadium={handleChangeStadium}
          onChangeWeatherSelection={handleChangeWeatherSelection}
          onChangeRole={setInitialRole}
          onChangeAutoplay={handleChangeAutoplay}
          onChangeRenderPref={setRenderPref}
          onChangeQuality={setQuality}
          onToggleDda={() => controllerRef.current?.setDdaEnabled(!snapshot.difficulty.enabled)}
          onOpenCareerStats={() => openScorecard('career')}
          onStart={() => startMatch()}
        />
      )}

      {snapshot.screen === 'playing' && (
        <MatchHud
          snapshot={snapshot}
          cameraPreset={cameraPreset}
          activeBackend={activeBackend}
          muted={muted}
          onCycleCamera={handleCycleCamera}
          onToggleMute={handleToggleMute}
          onTogglePause={() => controllerRef.current?.setScreen('paused')}
          onOpenScorecard={() => openScorecard('overview')}
          onRestart={() => startMatch(snapshot.mode)}
          onToggle2DMode={handleToggle2D}
          onToggleAutoplay={handleToggleAutoplay}
          onCycleAutoplaySpeed={() => controllerRef.current?.cycleAutoplaySpeed()}
          onAdjustShotAngle={(d) => controllerRef.current?.adjustShotAngle(d)}
          onSetShotAngle={(deg) => controllerRef.current?.setShotAngle(deg)}
          onToggleLofted={() => controllerRef.current?.toggleLofted()}
          onSetFootwork={(f) => controllerRef.current?.setFootwork(f)}
          onSelectDeliveryType={(t) => controllerRef.current?.selectDeliveryType(t)}
          onSetBowlingTarget={(x, z) => controllerRef.current?.setBowlingTarget(x, z)}
          onPrimaryAction={() => {
            cricketAudio.unlock();
            controllerRef.current?.triggerPrimaryAction();
          }}
          onRequestDrs={() => {
            cricketAudio.unlock();
            controllerRef.current?.requestDrsReview();
          }}
          onCompleteDrs={() => {
            cricketAudio.unlock();
            controllerRef.current?.finishDrsReview();
          }}
          onSkipDrsToVerdict={() => {
            cricketAudio.unlock();
            controllerRef.current?.triggerPrimaryAction();
          }}
          onToggleHighlightPlay={() => {
            const ctrl = controllerRef.current;
            if (!ctrl) return;
            ctrl.setHighlightReplayPlaying(!ctrl.highlightReplay.playing);
          }}
          onSetHighlightSpeed={(speed) => controllerRef.current?.setHighlightReplaySpeed(speed)}
          onSeekHighlight={(progress) => controllerRef.current?.seekHighlightReplay(progress)}
          onExitHighlightReplay={handleExitHighlightReplay}
        />
      )}

      {snapshot.screen === 'paused' && !scorecardModal.open && (
        <PauseModal
          quality={quality}
          renderPref={renderPref}
          activeBackend={activeBackend}
          autoplay={snapshot.autoplay}
          difficulty={snapshot.difficulty}
          onResume={() => controllerRef.current?.setScreen('playing')}
          onRestart={() => startMatch(snapshot.mode)}
          onExitToTitle={handleExitToTitle}
          onChangeQuality={setQuality}
          onChangeRenderPref={setRenderPref}
          onToggleAutoplay={handleToggleAutoplay}
          onToggleDda={() => controllerRef.current?.setDdaEnabled(!snapshot.difficulty.enabled)}
          onResetDda={() => controllerRef.current?.resetDifficultyProfile()}
        />
      )}

      {snapshot.screen === 'gameover' && (
        <GameOverModal
          snapshot={snapshot}
          onPlayAgain={() => startMatch(snapshot.mode)}
          onNextTournamentMatch={() => controllerRef.current?.advanceToNextTournamentMatch()}
          onOpenScorecard={() => openScorecard('overview')}
          onOpenReport={() => openScorecard('report')}
          onExitToTitle={handleExitToTitle}
        />
      )}

      {scorecardModal.open && (
        <ScorecardModal
          snapshot={snapshot}
          careerStats={controllerRef.current!.careerStats}
          defaultTab={scorecardModal.tab}
          onResetCareerStats={() => controllerRef.current?.resetCareerStats()}
          onReplayHighlightInStadium={handleReplayHighlightInStadium}
          onClose={closeScorecard}
        />
      )}
    </main>
  );
}
