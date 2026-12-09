import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  Clock,
  Cpu,
  Home,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import { LEVELS } from '../game/levels';
import { LevelResult } from '../game/types';
import type { ProgressRecord } from './MenuScreens';

type ResultMode = 'LEVEL_COMPLETE' | 'VICTORY' | 'GAME_OVER';

interface ResultScreensProps {
  mode: ResultMode;
  result: LevelResult;
  progress: ProgressRecord;
  onNextLevel?: () => void;
  onRestartLevel: () => void;
  onReplayCampaign: () => void;
  onMainMenu: () => void;
}

interface ActionItem {
  id: string;
  label: string;
  variant: 'cyan' | 'emerald' | 'danger' | 'secondary';
  icon: 'play' | 'restart' | 'home';
  run: () => void;
}

interface BackdropParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  maxAlpha: number;
  color: string;
  phase: number;
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Animated HTML5 Canvas particle field behind the Victory / Level Complete / Game Over card.
 * Uses requestAnimationFrame and respects prefers-reduced-motion.
 */
function ResultParticleCanvas({ mode }: { mode: ResultMode }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const palette =
      mode === 'VICTORY'
        ? ['#34D399', '#38BDF8', '#22D3EE', '#FBBF24']
        : mode === 'LEVEL_COMPLETE'
          ? ['#38BDF8', '#22D3EE', '#60A5FA', '#34D399']
          : ['#EF4444', '#F87171', '#FB923C', '#991B1B'];

    const count = mode === 'VICTORY' ? 56 : 40;
    let width = canvas.clientWidth || 1120;
    let height = canvas.clientHeight || 640;

    const resize = () => {
      if (!canvas) return;
      width = Math.max(320, canvas.clientWidth || 1120);
      height = Math.max(200, canvas.clientHeight || 640);
      canvas.width = width;
      canvas.height = height;
    };
    resize();

    const particles: BackdropParticle[] = Array.from({ length: count }, (_, idx) => {
      const isDanger = mode === 'GAME_OVER';
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * (isDanger ? 26 : 18),
        vy: isDanger ? 14 + Math.random() * 28 : -(16 + Math.random() * 34),
        size: 1.5 + Math.random() * (mode === 'VICTORY' ? 3.2 : 2.5),
        alpha: 0.25 + Math.random() * 0.55,
        maxAlpha: 0.4 + Math.random() * 0.55,
        color: palette[idx % palette.length],
        phase: Math.random() * Math.PI * 2,
      };
    });

    const drawStaticFrame = (timeSec: number) => {
      ctx.clearRect(0, 0, width, height);

      // Subtle holographic grid lines
      ctx.save();
      ctx.strokeStyle =
        mode === 'GAME_OVER'
          ? 'rgba(239, 68, 68, 0.06)'
          : mode === 'VICTORY'
            ? 'rgba(52, 211, 153, 0.06)'
            : 'rgba(56, 189, 248, 0.06)';
      ctx.lineWidth = 1;
      const step = 48;
      for (let x = 0; x < width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(width, y + 0.5);
        ctx.stroke();
      }
      ctx.restore();

      // Animated particles with soft additive glow
      for (const p of particles) {
        const pulse = 0.65 + 0.35 * Math.sin(timeSec * 2.4 + p.phase);
        const a = p.maxAlpha * pulse;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = p.size * 4;
        ctx.beginPath();
        if (mode === 'VICTORY' && p.size > 3.2) {
          // Diamond energy mote for final victory
          ctx.moveTo(p.x, p.y - p.size);
          ctx.lineTo(p.x + p.size, p.y);
          ctx.lineTo(p.x, p.y + p.size);
          ctx.lineTo(p.x - p.size, p.y);
          ctx.closePath();
        } else {
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.restore();
      }
    };

    if (reducedMotion) {
      drawStaticFrame(0);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const timeSec = now / 1000;

      for (const p of particles) {
        p.x += p.vx * dt + Math.sin(timeSec * 1.4 + p.phase) * 7 * dt;
        p.y += p.vy * dt;

        if (mode === 'GAME_OVER') {
          if (p.y > height + 10) {
            p.y = -10;
            p.x = Math.random() * width;
          }
        } else {
          if (p.y < -10) {
            p.y = height + 10;
            p.x = Math.random() * width;
          }
        }
        if (p.x < -10) p.x = width + 10;
        if (p.x > width + 10) p.x = -10;
      }

      drawStaticFrame(timeSec);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    window.addEventListener('resize', resize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [mode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full"
    />
  );
}

/**
 * Smooth count-up animation for the final score on Victory and Game Over screens.
 */
function useCountUp(target: number, durationMs = 620): number {
  const [value, setValue] = useState(0);

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || target <= 0) {
      setValue(target);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return value;
}

export function ResultScreens({
  mode,
  result,
  progress,
  onNextLevel,
  onRestartLevel,
  onReplayCampaign,
  onMainMenu,
}: ResultScreensProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isExiting, setIsExiting] = useState(false);
  const exitTimerRef = useRef<number | null>(null);
  const animatedScore = useCountUp(result.score, 650);

  const isWin = mode === 'LEVEL_COMPLETE' || mode === 'VICTORY';
  const isFinalVictory = mode === 'VICTORY';
  const isTimeExpired = mode === 'GAME_OVER' && result.reason === 'time';

  const triggerWithFadeOut = useCallback((action: () => void) => {
    if (exitTimerRef.current !== null) return;
    soundEngine.playUiTestPing();
    setIsExiting(true);
    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      action();
    }, 210);
  }, []);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  // Build tailored action buttons for each distinct screen mode
  const actions: ActionItem[] = useMemo(() => {
    if (mode === 'LEVEL_COMPLETE' && onNextLevel) {
      return [
        {
          id: 'next',
          label: 'Proceed to Level 2',
          variant: 'cyan',
          icon: 'play',
          run: () => triggerWithFadeOut(onNextLevel),
        },
        {
          id: 'restart',
          label: `Restart Level ${result.levelId}`,
          variant: 'secondary',
          icon: 'restart',
          run: () => triggerWithFadeOut(onRestartLevel),
        },
        {
          id: 'menu',
          label: 'Main Menu',
          variant: 'secondary',
          icon: 'home',
          run: () => triggerWithFadeOut(onMainMenu),
        },
      ];
    }

    if (mode === 'VICTORY') {
      return [
        {
          id: 'campaign',
          label: 'Play From Level 1',
          variant: 'emerald',
          icon: 'play',
          run: () => triggerWithFadeOut(onReplayCampaign),
        },
        {
          id: 'restart',
          label: 'Replay Level 2',
          variant: 'secondary',
          icon: 'restart',
          run: () => triggerWithFadeOut(onRestartLevel),
        },
        {
          id: 'menu',
          label: 'Main Menu',
          variant: 'secondary',
          icon: 'home',
          run: () => triggerWithFadeOut(onMainMenu),
        },
      ];
    }

    // GAME_OVER
    return [
      {
        id: 'restart',
        label: `Restart Level ${result.levelId}`,
        variant: 'danger',
        icon: 'restart',
        run: () => triggerWithFadeOut(onRestartLevel),
      },
      {
        id: 'menu',
        label: 'Main Menu',
        variant: 'secondary',
        icon: 'home',
        run: () => triggerWithFadeOut(onMainMenu),
      },
    ];
  }, [
    mode,
    onNextLevel,
    onRestartLevel,
    onReplayCampaign,
    onMainMenu,
    result.levelId,
    triggerWithFadeOut,
  ]);

  // Reset selected button when screen mode changes
  useEffect(() => {
    setSelectedIndex(0);
    setIsExiting(false);
  }, [mode, result.levelId]);

  // Full keyboard navigation (Arrows, Tab, Enter/Space, R restart, Escape menu)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isExiting) return;
      const key = e.key.toLowerCase();

      if (key === 'arrowleft' || key === 'arrowup') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((prev) => (prev - 1 + actions.length) % actions.length);
        soundEngine.playSwitch();
        return;
      }

      if (key === 'arrowright' || key === 'arrowdown') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((prev) => (prev + 1) % actions.length);
        soundEngine.playSwitch();
        return;
      }

      if (key === 'tab') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((prev) =>
          e.shiftKey ? (prev - 1 + actions.length) % actions.length : (prev + 1) % actions.length,
        );
        soundEngine.playSwitch();
        return;
      }

      if (key === 'enter' || key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        actions[selectedIndex]?.run();
        return;
      }

      if (key === 'r') {
        e.preventDefault();
        e.stopPropagation();
        triggerWithFadeOut(onRestartLevel);
        return;
      }

      if (key === 'escape') {
        e.preventDefault();
        e.stopPropagation();
        triggerWithFadeOut(onMainMenu);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [actions, selectedIndex, isExiting, onRestartLevel, onMainMenu, triggerWithFadeOut]);

  const nextLevelDef = LEVELS.find((lvl) => lvl.id === result.levelId + 1);
  const campaignTotalScore =
    (progress.bestScores[1] ?? 0) + (progress.bestScores[2] ?? result.score);
  const sectorsClearedCount = Math.max(
    progress.completedLevels.length,
    isFinalVictory ? LEVELS.length : isWin ? 1 : 0,
  );

  // Tailored headlines & contextual copy per level & outcome
  const heading = isWin ? 'MISSION COMPLETED!' : 'MISSION FAILED!';
  const sectorLine = isFinalVictory
    ? `Level ${result.levelId} · ${result.sector} · Facility 09 Fully Restored`
    : mode === 'LEVEL_COMPLETE'
      ? `Level ${result.levelId} · ${result.sector} · ${result.levelName} Stabilized`
      : `Level ${result.levelId} · ${result.sector} · ${result.levelName}`;

  const subtitle = isFinalVictory
    ? 'Both Reactor Foundry cores are synchronized. Main power has returned across all of Facility 09.'
    : mode === 'LEVEL_COMPLETE'
      ? `Primary generator restored in ${result.levelName}. Blast doors to ${nextLevelDef?.name ?? 'Sector 02'} are now unlocked.`
      : isTimeExpired
        ? result.levelId === 1
          ? 'The Sector 01 reserve timer hit 0:00 before the Auxiliary Generator was powered.'
          : 'The Reactor Foundry countdown expired before both generators were brought online.'
        : result.levelId === 1
          ? 'Unit R-09 hull integrity reached 0 HP from Sector 01 facility hazards.'
          : 'Unit R-09 was disabled by Reactor Foundry sentries and high-voltage hazards.';

  const chassisClass = isFinalVictory
    ? 'result-chassis-victory'
    : mode === 'LEVEL_COMPLETE'
      ? 'result-chassis-cyan'
      : 'result-chassis-danger';

  const titleColorClass = isFinalVictory
    ? 'text-[#6EE7B7] anim-result-glow-cyan'
    : mode === 'LEVEL_COMPLETE'
      ? 'text-[#38BDF8] anim-result-glow-cyan'
      : 'text-[#F87171] anim-result-glow-danger';

  const renderActionIcon = (icon: ActionItem['icon']) => {
    if (icon === 'play') return <Play className="w-4 h-4 fill-current shrink-0" />;
    if (icon === 'restart') return <RotateCcw className="w-4 h-4 shrink-0" />;
    return <Home className="w-4 h-4 shrink-0" />;
  };

  const buttonVariantClass = (variant: ActionItem['variant']) => {
    if (variant === 'cyan') return 'btn-futuristic-cyan';
    if (variant === 'emerald') return 'btn-futuristic-emerald';
    if (variant === 'danger') return 'btn-futuristic-danger';
    return 'btn-futuristic-secondary';
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="result-screen-heading"
      className={`absolute inset-0 z-30 flex items-center justify-center p-3 sm:p-5 bg-[#050910]/84 backdrop-blur-[3px] overflow-y-auto ${
        isExiting ? 'anim-result-overlay-out' : 'anim-result-overlay-in'
      }`}
    >
      {/* Futuristic HTML5 Canvas particle backdrop */}
      <ResultParticleCanvas mode={mode} />

      {/* Center metallic result console */}
      <div
        className={`relative z-10 w-full max-w-[620px] rounded-xl p-4 sm:p-6 ${chassisClass} ${
          isExiting ? 'anim-result-card-out' : 'anim-result-card-in'
        }`}
      >
        {/* Top status header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em]">
              {isFinalVictory ? (
                <Trophy className="w-3.5 h-3.5 text-[#34D399] shrink-0" />
              ) : mode === 'LEVEL_COMPLETE' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-[#F87171] shrink-0" />
              )}
              <span
                className={
                  isFinalVictory
                    ? 'text-[#6EE7B7]'
                    : mode === 'LEVEL_COMPLETE'
                      ? 'text-[#7DD3FC]'
                      : 'text-[#FCA5A5]'
                }
              >
                {sectorLine}
              </span>
            </div>

            <h2
              id="result-screen-heading"
              className={`mt-1 font-display text-3xl sm:text-5xl font-bold uppercase tracking-wider leading-none anim-result-title ${titleColorClass}`}
            >
              {heading}
            </h2>

            <p className="mt-2 text-xs sm:text-sm text-[#CBD5E1] leading-relaxed max-w-[52ch]">
              {subtitle}
            </p>
          </div>

          {/* Right status emblem */}
          <div
            className={`hidden sm:flex w-12 h-12 rounded-lg items-center justify-center shrink-0 border ${
              isFinalVictory
                ? 'bg-[#10B981]/14 border-[#34D399]/40 text-[#34D399]'
                : mode === 'LEVEL_COMPLETE'
                  ? 'bg-[#0EA5E9]/14 border-[#38BDF8]/40 text-[#38BDF8]'
                  : 'bg-[#EF4444]/14 border-[#F87171]/40 text-[#F87171]'
            }`}
          >
            {isFinalVictory ? (
              <Sparkles className="w-6 h-6" />
            ) : mode === 'LEVEL_COMPLETE' ? (
              <Zap className="w-6 h-6" />
            ) : (
              <AlertTriangle className="w-6 h-6" />
            )}
          </div>
        </div>

        {/* Core 4-Metric Telemetry Grid (Real Game State Values) */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {/* Final Score */}
          <div
            className="hud-module rounded-lg px-3 py-2.5 anim-result-stat"
            style={{ animationDelay: '60ms' }}
          >
            <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              <span>Final Score</span>
              {result.isNewRecord && isWin && (
                <span className="text-[#34D399] font-bold">NEW BEST</span>
              )}
            </div>
            <div
              className={`mt-1 font-mono-tabular text-lg sm:text-xl font-bold leading-none ${
                isWin ? 'text-[#38BDF8]' : 'text-[#F8FAFC]'
              }`}
            >
              {animatedScore.toLocaleString()}
            </div>
          </div>

          {/* Completion / Survival Time */}
          <div
            className="hud-module rounded-lg px-3 py-2.5 anim-result-stat"
            style={{ animationDelay: '110ms' }}
          >
            <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              <Clock className="w-3 h-3 text-[#38BDF8]" />
              <span>{isWin ? 'Completion' : 'Survived'}</span>
            </div>
            <div className="mt-1 font-mono-tabular text-lg sm:text-xl font-bold text-[#F1F5F9] leading-none">
              {formatDuration(result.completionTime)}
            </div>
          </div>

          {/* Collected Energy Batteries */}
          <div
            className="hud-module rounded-lg px-3 py-2.5 anim-result-stat"
            style={{ animationDelay: '160ms' }}
          >
            <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              <BatteryCharging className="w-3 h-3 text-[#38BDF8]" />
              <span>Batteries</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono-tabular leading-none">
              <span className="text-lg sm:text-xl font-bold text-[#38BDF8]">
                {result.cellsCollected}
                <span className="text-xs font-medium text-[#64748B]">/{result.totalCells}</span>
              </span>
              <span className="text-[10px] font-semibold text-[#22D3EE]/85">
                ({result.energyCollected} E)
              </span>
            </div>
          </div>

          {/* Generators Restored */}
          <div
            className="hud-module rounded-lg px-3 py-2.5 anim-result-stat"
            style={{ animationDelay: '210ms' }}
          >
            <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
              <Cpu className="w-3 h-3 text-[#34D399]" />
              <span>Generators</span>
            </div>
            <div
              className={`mt-1 font-mono-tabular text-lg sm:text-xl font-bold leading-none ${
                result.generatorsRestored === result.totalGenerators
                  ? 'text-[#34D399]'
                  : 'text-[#F87171]'
              }`}
            >
              {result.generatorsRestored}
              <span className="text-xs font-medium text-[#64748B]">/{result.totalGenerators}</span>
            </div>
          </div>
        </div>

        {/* Contextual Breakdown Strip — Different for Level 1, Level 2 Victory, and Game Over */}
        <div
          className="mt-3 rounded-lg bg-[#0B121D]/85 border border-[#38BDF8]/18 px-3.5 py-2.5 text-xs anim-result-stat"
          style={{ animationDelay: '250ms' }}
        >
          {mode === 'LEVEL_COMPLETE' && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#CBD5E1]">
                <span>
                  Time Bonus:{' '}
                  <strong className="font-mono-tabular text-[#38BDF8]">
                    +{result.timeBonus.toLocaleString()}
                  </strong>{' '}
                  <span className="text-[#64748B]">({result.timeRemaining}s left)</span>
                </span>
                <span>
                  Hull Bonus:{' '}
                  <strong className="font-mono-tabular text-[#34D399]">
                    +{result.healthBonus.toLocaleString()}
                  </strong>{' '}
                  <span className="text-[#64748B]">
                    ({result.healthRemaining}/{result.maxHealth} HP)
                  </span>
                </span>
              </div>
              {nextLevelDef && (
                <span className="text-[#7DD3FC] font-medium whitespace-nowrap">
                  Next: {nextLevelDef.sector} · {nextLevelDef.name}
                </span>
              )}
            </div>
          )}

          {mode === 'VICTORY' && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#CBD5E1]">
                <span>
                  Time Bonus:{' '}
                  <strong className="font-mono-tabular text-[#38BDF8]">
                    +{result.timeBonus.toLocaleString()}
                  </strong>
                </span>
                <span>
                  Hull Bonus:{' '}
                  <strong className="font-mono-tabular text-[#34D399]">
                    +{result.healthBonus.toLocaleString()}
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-3 text-[#6EE7B7] font-medium whitespace-nowrap">
                <span>
                  Sectors: <strong className="font-mono-tabular">{sectorsClearedCount}/{LEVELS.length}</strong>
                </span>
                <span>
                  Facility Best:{' '}
                  <strong className="font-mono-tabular">{campaignTotalScore.toLocaleString()}</strong>
                </span>
              </div>
            </div>
          )}

          {mode === 'GAME_OVER' && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <span className="text-[#FCA5A5] font-medium">
                Cause:{' '}
                {isTimeExpired
                  ? `Mission Timer Expired (0:00 of ${formatDuration(result.timeLimit)})`
                  : `Hull Integrity Depleted (0/${result.maxHealth} HP)`}
              </span>
              <span className="text-[#94A3B8]">
                {result.levelId === 1
                  ? 'Tip: Collect Repair Kits and time electric floor cycles.'
                  : 'Tip: Avoid sentry vision cones and power Generator 1 first.'}
              </span>
            </div>
          )}
        </div>

        {/* Action Buttons — Mouse + Keyboard Focusable */}
        <div
          className="mt-4 flex flex-wrap items-center gap-2.5 anim-result-stat"
          style={{ animationDelay: '300ms' }}
        >
          {actions.map((action, index) => {
            const isSelected = selectedIndex === index;
            return (
              <button
                key={action.id}
                type="button"
                data-selected={isSelected ? 'true' : 'false'}
                onMouseEnter={() => setSelectedIndex(index)}
                onFocus={() => setSelectedIndex(index)}
                onClick={action.run}
                disabled={isExiting}
                className={`flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold cursor-pointer whitespace-nowrap focus:outline-none ${buttonVariantClass(
                  action.variant,
                )}`}
              >
                {renderActionIcon(action.icon)}
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>

        {/* Quiet keyboard controls legend */}
        <div className="mt-3 pt-2.5 border-t border-[#38BDF8]/14 flex items-center justify-between text-[11px] text-[#64748B] select-none">
          <span>Arrows / Tab: Select · Enter / Space: Confirm · R: Restart · Esc: Main Menu</span>
          <span className="hidden sm:inline font-mono-tabular text-[#94A3B8]">
            {result.sector}
          </span>
        </div>
      </div>
    </div>
  );
}
