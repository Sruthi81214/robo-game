import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import {
  InstructionsScreen,
  LevelSelectScreen,
  MainMenu,
  PauseOverlay,
  ProgressRecord,
} from './components/MenuScreens';
import { ResultScreens } from './components/ResultScreens';
import { AudioSettings, soundEngine } from './game/audio';
import { toggleCameraMode } from './game/camera';
import {
  buildLevelResult,
  createGameWorld,
  getHudSnapshot,
  InputState,
  triggerInteraction,
  updateGameWorld,
} from './game/engine';
import { LEVELS } from './game/levels';
import { invalidateStaticLayerCache, renderGameWorld } from './game/renderer';
import {
  CameraMode,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  GameWorld,
  HudSnapshot,
  LevelResult,
  ScreenMode,
} from './game/types';

const STORAGE_KEY = 'facility09_progress_v1';

function loadProgress(): ProgressRecord {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { bestScores: {}, completedLevels: [] };
    const parsed = JSON.parse(raw) as Partial<ProgressRecord>;
    return {
      bestScores: parsed.bestScores ?? {},
      completedLevels: Array.isArray(parsed.completedLevels) ? parsed.completedLevels : [],
    };
  } catch {
    return { bestScores: {}, completedLevels: [] };
  }
}

function saveProgress(record: ProgressRecord): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export default function App() {
  const [screen, setScreen] = useState<ScreenMode>('MENU');
  const [activeLevelId, setActiveLevelId] = useState<number>(1);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() =>
    soundEngine.getSettings(),
  );
  const [progress, setProgress] = useState<ProgressRecord>(() => loadProgress());
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [result, setResult] = useState<LevelResult | null>(null);
  const [transitionInfo, setTransitionInfo] = useState<{
    key: number;
    sector: string;
    name: string;
  } | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<GameWorld | null>(null);
  const screenRef = useRef<ScreenMode>('MENU');
  const progressRef = useRef<ProgressRecord>(progress);
  const cameraModeRef = useRef<CameraMode>('follow');
  const inputRef = useRef<InputState>({ up: false, down: false, left: false, right: false });
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const hudSyncAccumRef = useRef<number>(0);

  screenRef.current = screen;
  progressRef.current = progress;

  // Handle browser autoplay restrictions cleanly on first pointer or keyboard gesture
  useEffect(() => {
    const unlockOnce = () => {
      soundEngine.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  const clearInput = useCallback(() => {
    inputRef.current = { up: false, down: false, left: false, right: false };
  }, []);

  const startLevel = useCallback(
    (levelId: number) => {
      soundEngine.unlock();
      invalidateStaticLayerCache();
      clearInput();

      const world = createGameWorld(levelId, cameraModeRef.current);
      worldRef.current = world;
      setActiveLevelId(levelId);
      setResult(null);
      setHud(getHudSnapshot(world));
      setTransitionInfo((prev) => ({
        key: (prev?.key ?? 0) + 1,
        sector: world.level.sector,
        name: world.level.name,
      }));
      setScreen('PLAYING');
      soundEngine.startMusic(levelId);
    },
    [clearInput],
  );

  const handleToggleCamera = useCallback(() => {
    const world = worldRef.current;
    if (!world) return;
    const nextMode = toggleCameraMode(world.camera);
    cameraModeRef.current = nextMode;
    soundEngine.playSwitch();
    setHud(getHudSnapshot(world));
  }, []);

  const toggleMute = useCallback(() => {
    soundEngine.unlock();
    setAudioSettings((prev) => {
      const nextMuted = !prev.muted;
      soundEngine.setMuted(nextMuted);
      return { ...prev, muted: nextMuted };
    });
  }, []);

  const handleMusicVolumeChange = useCallback((volume: number) => {
    soundEngine.unlock();
    soundEngine.setMusicVolume(volume);
    setAudioSettings(soundEngine.getSettings());
  }, []);

  const handleSfxVolumeChange = useCallback((volume: number) => {
    soundEngine.unlock();
    soundEngine.setSfxVolume(volume);
    setAudioSettings(soundEngine.getSettings());
    soundEngine.playUiTestPing();
  }, []);

  const handleReturnToMenu = useCallback(() => {
    clearInput();
    soundEngine.stopMusic();
    setScreen('MENU');
  }, [clearInput]);

  // Keyboard controls (WASD, Arrows, E interact, Esc/P pause, R restart, M mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();

      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        if (screenRef.current === 'PLAYING') {
          e.preventDefault();
        }
      }

      if (key === 'm') {
        toggleMute();
        return;
      }

      if (key === 'escape' || key === 'p') {
        if (screenRef.current === 'PLAYING') {
          clearInput();
          soundEngine.pauseMusic();
          setScreen('PAUSED');
        } else if (screenRef.current === 'PAUSED') {
          lastFrameRef.current = performance.now();
          soundEngine.resumeMusic();
          setScreen('PLAYING');
        }
        return;
      }

      if (key === 'r' && (screenRef.current === 'PLAYING' || screenRef.current === 'PAUSED')) {
        if (worldRef.current) {
          startLevel(worldRef.current.level.id);
        }
        return;
      }

      if (screenRef.current !== 'PLAYING') return;

      if (key === 'v' && !e.repeat) {
        handleToggleCamera();
        return;
      }

      if (key === 'w' || key === 'arrowup') inputRef.current.up = true;
      if (key === 's' || key === 'arrowdown') inputRef.current.down = true;
      if (key === 'a' || key === 'arrowleft') inputRef.current.left = true;
      if (key === 'd' || key === 'arrowright') inputRef.current.right = true;

      if (key === 'e' && !e.repeat && worldRef.current) {
        triggerInteraction(worldRef.current);
        setHud(getHudSnapshot(worldRef.current));
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === 'w' || key === 'arrowup') inputRef.current.up = false;
      if (key === 's' || key === 'arrowdown') inputRef.current.down = false;
      if (key === 'a' || key === 'arrowleft') inputRef.current.left = false;
      if (key === 'd' || key === 'arrowright') inputRef.current.right = false;
    };

    const onWindowBlur = () => {
      clearInput();
      if (screenRef.current === 'PLAYING') {
        soundEngine.pauseMusic();
        setScreen('PAUSED');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [clearInput, handleToggleCamera, startLevel, toggleMute]);

  // Responsive HiDPI desktop canvas scaling (preserves exact 7:4 viewport aspect ratio with crisp rendering)
  useEffect(() => {
    const isInGameView =
      screen === 'PLAYING' ||
      screen === 'PAUSED' ||
      screen === 'LEVEL_COMPLETE' ||
      screen === 'VICTORY' ||
      screen === 'GAME_OVER';
    if (!isInGameView) return;

    const container = viewportRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const syncCanvasResolution = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(CANVAS_WIDTH, Math.round(rect.width * dpr));
      const targetH = Math.max(CANVAS_HEIGHT, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    syncCanvasResolution();
    const ro = new ResizeObserver(syncCanvasResolution);
    ro.observe(container);
    window.addEventListener('resize', syncCanvasResolution);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', syncCanvasResolution);
    };
  }, [screen]);

  // Main requestAnimationFrame game loop
  useEffect(() => {
    const isInGameView =
      screen === 'PLAYING' ||
      screen === 'PAUSED' ||
      screen === 'LEVEL_COMPLETE' ||
      screen === 'VICTORY' ||
      screen === 'GAME_OVER';

    if (!isInGameView) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    lastFrameRef.current = performance.now();

    const loop = (now: number) => {
      const rawDt = (now - lastFrameRef.current) / 1000;
      lastFrameRef.current = now;

      const world = worldRef.current;
      const canvas = canvasRef.current;

      if (world && canvas) {
        if (screenRef.current === 'PLAYING') {
          updateGameWorld(world, inputRef.current, rawDt);

          // Check win/lose transitions
          if (world.status === 'won') {
            clearInput();
            const rawResult = buildLevelResult(world);
            const prevBest = progressRef.current.bestScores[world.level.id] ?? 0;
            const levelResult: LevelResult = {
              ...rawResult,
              isNewRecord: rawResult.score > prevBest,
            };
            setResult(levelResult);
            setHud(getHudSnapshot(world));

            setProgress((prev) => {
              const best = Math.max(prev.bestScores[world.level.id] ?? 0, levelResult.score);
              const completed = prev.completedLevels.includes(world.level.id)
                ? prev.completedLevels
                : [...prev.completedLevels, world.level.id];
              const next: ProgressRecord = {
                bestScores: { ...prev.bestScores, [world.level.id]: best },
                completedLevels: completed,
              };
              saveProgress(next);
              return next;
            });

            soundEngine.pauseMusic();
            const hasNext = LEVELS.some((l) => l.id === world.level.id + 1);
            setScreen(hasNext ? 'LEVEL_COMPLETE' : 'VICTORY');
          } else if (world.status === 'lost') {
            clearInput();
            soundEngine.pauseMusic();
            setResult(buildLevelResult(world));
            setHud(getHudSnapshot(world));
            setScreen('GAME_OVER');
          } else {
            hudSyncAccumRef.current += rawDt;
            const nextSnap = getHudSnapshot(world);
            setHud((prev) => {
              const changed =
                !prev ||
                prev.score !== nextSnap.score ||
                prev.health !== nextSnap.health ||
                prev.energy !== nextSnap.energy ||
                prev.totalEnergyCollected !== nextSnap.totalEnergyCollected ||
                prev.totalCellsCollected !== nextSnap.totalCellsCollected ||
                prev.energyCells !== nextSnap.energyCells ||
                prev.energyDeposited !== nextSnap.energyDeposited ||
                prev.generatorsRestored !== nextSnap.generatorsRestored ||
                prev.timeRemaining !== nextSnap.timeRemaining ||
                prev.enemiesAlerted !== nextSnap.enemiesAlerted ||
                prev.damageFlash !== nextSnap.damageFlash ||
                prev.lowHealthWarning !== nextSnap.lowHealthWarning ||
                prev.invincible !== nextSnap.invincible ||
                prev.powerSurgeActive !== nextSnap.powerSurgeActive ||
                prev.cameraMode !== nextSnap.cameraMode ||
                prev.currentZoneName !== nextSnap.currentZoneName ||
                prev.toastText !== nextSnap.toastText ||
                prev.objectiveText !== nextSnap.objectiveText;
              if (changed || hudSyncAccumRef.current >= 0.08) {
                hudSyncAccumRef.current = 0;
                return nextSnap;
              }
              return prev;
            });
          }
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          renderGameWorld(ctx, world);
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [screen, clearInput]);

  // Clean up audio on unmount
  useEffect(() => {
    return () => {
      soundEngine.stopMusic();
    };
  }, []);

  if (screen === 'MENU') {
    return (
      <MainMenu
        progress={progress}
        audioSettings={audioSettings}
        onToggleMute={toggleMute}
        onMusicVolumeChange={handleMusicVolumeChange}
        onSfxVolumeChange={handleSfxVolumeChange}
        onStartLevel={startLevel}
        onNavigate={setScreen}
      />
    );
  }

  if (screen === 'LEVEL_SELECT') {
    return (
      <LevelSelectScreen
        progress={progress}
        onStartLevel={startLevel}
        onBack={() => setScreen('MENU')}
      />
    );
  }

  if (screen === 'INSTRUCTIONS') {
    return (
      <InstructionsScreen
        onBack={() => setScreen('MENU')}
        onStartTutorial={() => startLevel(1)}
      />
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#0B0F14] flex flex-col items-center justify-between overflow-hidden">
      {hud && (
        <GameHud
          hud={hud}
          audioSettings={audioSettings}
          onToggleMute={toggleMute}
          onMusicVolumeChange={handleMusicVolumeChange}
          onSfxVolumeChange={handleSfxVolumeChange}
          onToggleCamera={handleToggleCamera}
          onPause={() => {
            clearInput();
            setScreen((prev) => {
              if (prev === 'PAUSED') {
                soundEngine.resumeMusic();
                return 'PLAYING';
              }
              soundEngine.pauseMusic();
              return 'PAUSED';
            });
          }}
          onRestart={() => startLevel(activeLevelId)}
        />
      )}

      {/* Centered responsive HiDPI HTML5 Canvas Viewport */}
      <main className="flex-1 w-full max-w-[1280px] px-3 sm:px-4 pb-2 flex items-center justify-center min-h-0">
        <div
          ref={viewportRef}
          className="relative w-full max-h-[calc(100vh-142px)] aspect-[7/4] bg-[#090D12] border border-[#38BDF8]/25 rounded-lg overflow-hidden shadow-[0_18px_50px_rgba(0,0,0,0.68),0_0_24px_rgba(6,182,212,0.08)]"
        >
          <canvas
            ref={canvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            className="block w-full h-full"
          />

          {/* Smooth level fade transition overlay between Sector 01 and Sector 02 */}
          {transitionInfo && (
            <div
              key={transitionInfo.key}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#050910] anim-level-curtain"
            >
              <div className="text-center px-4">
                <p className="font-mono-tabular text-xs uppercase tracking-[0.22em] text-[#38BDF8]">
                  {transitionInfo.sector}
                </p>
                <p className="mt-1 font-display text-3xl sm:text-4xl font-bold uppercase tracking-wider text-[#F1F5F9]">
                  {transitionInfo.name}
                </p>
              </div>
            </div>
          )}

          {screen === 'PAUSED' && hud && (
            <PauseOverlay
              levelName={`${hud.sector} · ${hud.levelName}`}
              audioSettings={audioSettings}
              onToggleMute={toggleMute}
              onMusicVolumeChange={handleMusicVolumeChange}
              onSfxVolumeChange={handleSfxVolumeChange}
              onResume={() => {
                lastFrameRef.current = performance.now();
                soundEngine.resumeMusic();
                setScreen('PLAYING');
              }}
              onRestart={() => startLevel(activeLevelId)}
              onLevelSelect={() => {
                clearInput();
                soundEngine.stopMusic();
                setScreen('LEVEL_SELECT');
              }}
              onMainMenu={handleReturnToMenu}
            />
          )}

          {(screen === 'LEVEL_COMPLETE' || screen === 'VICTORY' || screen === 'GAME_OVER') &&
            result && (
              <ResultScreens
                mode={screen}
                result={result}
                progress={progress}
                onNextLevel={
                  screen === 'LEVEL_COMPLETE'
                    ? () => startLevel(activeLevelId + 1)
                    : undefined
                }
                onRestartLevel={() => startLevel(activeLevelId)}
                onReplayCampaign={() => startLevel(1)}
                onMainMenu={handleReturnToMenu}
              />
            )}
        </div>
      </main>

      {/* Quiet minimal keyboard hint footer */}
      <footer className="w-full max-w-[1280px] px-5 pb-2.5 flex items-center justify-between text-[11px] text-[#64748B] select-none">
        <span>Move: WASD / Arrows · Interact: E · Camera: V · Pause: Esc · Restart: R · Audio: M</span>
        <span>Facility 09</span>
      </footer>
    </div>
  );
}
