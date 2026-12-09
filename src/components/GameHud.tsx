import { useEffect, useRef, useState } from 'react';
import { Focus, Maximize2, Pause, RotateCcw, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { AudioSettings } from '../game/audio';
import { HudSnapshot } from '../game/types';
import { AudioControlsPanel } from './AudioControlsPanel';

interface GameHudProps {
  hud: HudSnapshot;
  audioSettings: AudioSettings;
  onToggleMute: () => void;
  onMusicVolumeChange: (volume: number) => void;
  onSfxVolumeChange: (volume: number) => void;
  onToggleCamera: () => void;
  onPause: () => void;
  onRestart: () => void;
}

interface EventPop {
  id: number;
  text: string;
  tone: 'cyan' | 'red' | 'green' | 'amber';
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.max(0, seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function GameHud({
  hud,
  audioSettings,
  onToggleMute,
  onMusicVolumeChange,
  onSfxVolumeChange,
  onToggleCamera,
  onPause,
  onRestart,
}: GameHudProps) {
  const [mixerOpen, setMixerOpen] = useState(false);
  const mixerContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!mixerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (mixerContainerRef.current && !mixerContainerRef.current.contains(e.target as Node)) {
        setMixerOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [mixerOpen]);
  // Smoothly interpolated real score & trailing health damage bar
  const [displayScore, setDisplayScore] = useState<number>(hud.score);
  const displayScoreRef = useRef<number>(hud.score);
  const [trailHpRatio, setTrailHpRatio] = useState<number>(
    Math.max(0, Math.min(1, hud.health / Math.max(1, hud.maxHealth))),
  );

  // Reactive animation triggers driven exclusively by real GameWorld state changes
  const [damageBurstKey, setDamageBurstKey] = useState<number>(0);
  const [energyBurstKey, setEnergyBurstKey] = useState<number>(0);
  const [scoreBurstKey, setScoreBurstKey] = useState<number>(0);
  const [genBurstKey, setGenBurstKey] = useState<number>(0);

  const [healthPop, setHealthPop] = useState<EventPop | null>(null);
  const [energyPop, setEnergyPop] = useState<EventPop | null>(null);
  const [scorePop, setScorePop] = useState<EventPop | null>(null);
  const [genPop, setGenPop] = useState<EventPop | null>(null);

  const prevRef = useRef<{
    levelId: number;
    health: number;
    score: number;
    energy: number;
    totalEnergyCollected: number;
    totalCellsCollected: number;
    energyCells: number;
    generatorsRestored: number;
    timeRemaining: number;
  }>({
    levelId: hud.levelId,
    health: hud.health,
    score: hud.score,
    energy: hud.energy,
    totalEnergyCollected: hud.totalEnergyCollected,
    totalCellsCollected: hud.totalCellsCollected,
    energyCells: hud.energyCells,
    generatorsRestored: hud.generatorsRestored,
    timeRemaining: hud.timeRemaining,
  });

  // Smooth score roll animation toward real hud.score
  useEffect(() => {
    const startVal = displayScoreRef.current;
    const targetVal = hud.score;

    if (targetVal === startVal) return;

    // Immediate reset on restart or level change
    if (targetVal < startVal) {
      displayScoreRef.current = targetVal;
      setDisplayScore(targetVal);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();
    const duration = 320;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(startVal + (targetVal - startVal) * eased);
      displayScoreRef.current = next;
      setDisplayScore(next);
      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [hud.score]);

  // Detect real gameplay transitions for HUD feedback animations
  useEffect(() => {
    const prev = prevRef.current;
    const isFreshRun =
      prev.levelId !== hud.levelId ||
      (hud.score === 0 && prev.score > 0) ||
      hud.timeRemaining > prev.timeRemaining + 5;

    if (isFreshRun) {
      prevRef.current = {
        levelId: hud.levelId,
        health: hud.health,
        score: hud.score,
        energy: hud.energy,
        totalEnergyCollected: hud.totalEnergyCollected,
        totalCellsCollected: hud.totalCellsCollected,
        energyCells: hud.energyCells,
        generatorsRestored: hud.generatorsRestored,
        timeRemaining: hud.timeRemaining,
      };
      setHealthPop(null);
      setEnergyPop(null);
      setScorePop(null);
      setGenPop(null);
      return;
    }

    const nowId = performance.now();

    // 1. Health damage or repair
    if (hud.health < prev.health) {
      const lost = prev.health - hud.health;
      setDamageBurstKey((k) => k + 1);
      setHealthPop({ id: nowId, text: `-${lost} HP`, tone: 'red' });
    } else if (hud.health > prev.health) {
      const gained = hud.health - prev.health;
      setHealthPop({ id: nowId + 1, text: `+${gained} HP`, tone: 'green' });
    }

    // 2. Energy battery collected (+10 / +25 / +50 Energy)
    if (hud.totalEnergyCollected > prev.totalEnergyCollected) {
      const gainedEnergy = hud.totalEnergyCollected - prev.totalEnergyCollected;
      setEnergyBurstKey((k) => k + 1);
      setEnergyPop({ id: nowId + 2, text: `+${gainedEnergy} Energy`, tone: 'cyan' });
    }

    // 3. Points earned
    if (hud.score > prev.score) {
      const delta = hud.score - prev.score;
      setScoreBurstKey((k) => k + 1);
      setScorePop({ id: nowId + 3, text: `+${delta}`, tone: 'cyan' });
    }

    // 4. Generator activated
    if (hud.generatorsRestored > prev.generatorsRestored) {
      setGenBurstKey((k) => k + 1);
      setGenPop({ id: nowId + 4, text: 'ONLINE', tone: 'green' });
    }

    prevRef.current = {
      levelId: hud.levelId,
      health: hud.health,
      score: hud.score,
      energy: hud.energy,
      totalEnergyCollected: hud.totalEnergyCollected,
      totalCellsCollected: hud.totalCellsCollected,
      energyCells: hud.energyCells,
      generatorsRestored: hud.generatorsRestored,
      timeRemaining: hud.timeRemaining,
    };
  }, [
    hud.levelId,
    hud.health,
    hud.score,
    hud.energy,
    hud.totalEnergyCollected,
    hud.totalCellsCollected,
    hud.energyCells,
    hud.generatorsRestored,
    hud.timeRemaining,
  ]);

  // Auto-clear transient pop indicators after animation completes
  useEffect(() => {
    if (!healthPop) return;
    const t = window.setTimeout(() => setHealthPop(null), 980);
    return () => window.clearTimeout(t);
  }, [healthPop]);

  useEffect(() => {
    if (!energyPop) return;
    const t = window.setTimeout(() => setEnergyPop(null), 980);
    return () => window.clearTimeout(t);
  }, [energyPop]);

  useEffect(() => {
    if (!scorePop) return;
    const t = window.setTimeout(() => setScorePop(null), 980);
    return () => window.clearTimeout(t);
  }, [scorePop]);

  useEffect(() => {
    if (!genPop) return;
    const t = window.setTimeout(() => setGenPop(null), 1100);
    return () => window.clearTimeout(t);
  }, [genPop]);

  // Smooth trailing damage reduction bar (catches up fluidly after taking a hit)
  const hpRatio = Math.max(0, Math.min(1, hud.health / Math.max(1, hud.maxHealth)));
  useEffect(() => {
    if (hpRatio >= trailHpRatio) {
      setTrailHpRatio(hpRatio);
      return;
    }
    const timer = window.setTimeout(() => {
      setTrailHpRatio(hpRatio);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [hpRatio, trailHpRatio]);

  // Derived real status values (Neon Green > 55%, Neon Yellow 25%-55%, Neon Red < 25%)
  const hpCritical = hud.lowHealthWarning || (hud.health > 0 && hud.health < hud.maxHealth * 0.25) || hud.health === 0;
  const hpCaution = !hpCritical && hud.health <= hud.maxHealth * 0.55;
  const hpStateLabel =
    hud.health === 0
      ? 'Offline'
      : hpCritical
        ? 'Low Health'
        : hpCaution
          ? 'Caution'
          : 'Healthy';

  const heartSlots = 5;
  const filledHearts = (hud.health / Math.max(1, hud.maxHealth)) * heartSlots;

  const timeRatio = Math.max(0, Math.min(1, hud.timeRemaining / Math.max(1, hud.timeLimit)));
  const timeCritical = hud.timeRemaining <= 30;
  const timeCaution = hud.timeRemaining > 30 && hud.timeRemaining <= 50;

  const allGeneratorsOnline = hud.generatorsRestored >= hud.totalGenerators && hud.totalGenerators > 0;
  const energyRequirementLabel = allGeneratorsOnline
    ? 'Grid Full'
    : hud.energyRequiredRemaining === 0
      ? 'Power Ready'
      : `Need ${hud.energyRequiredRemaining} E`;

  const energyRequiredSafe = Math.max(1, hud.totalEnergyRequired);
  const depositedRatio = Math.max(0, Math.min(1, hud.energyDeposited / energyRequiredSafe));
  const totalEnergyRatio = Math.max(
    0,
    Math.min(1, (hud.energyDeposited + hud.energy) / energyRequiredSafe),
  );

  return (
    <header className="w-full max-w-[1160px] mx-auto px-3 sm:px-4 pt-2.5 pb-1.5 select-none">
      {/* Primary Futuristic Dark Metallic HUD Chassis */}
      <div className="hud-chassis rounded-lg px-3 py-2 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5">
        {/* 1. HEALTH MODULE — Neon Green/Yellow/Red Bar + Animated Hearts + Low-HP Warning */}
        <div
          key={`hp-${damageBurstKey}`}
          className={`hud-module rounded-md px-3 py-1.5 flex items-center gap-2.5 min-w-[222px] ${
            damageBurstKey > 0 && hud.damageFlash
              ? 'anim-hud-damage'
              : hpCritical
                ? 'anim-hud-timer-warn'
                : hud.invincible
                  ? 'border-[#38BDF8]/70 shadow-[0_0_12px_rgba(56,189,248,0.25)]'
                  : ''
          }`}
        >
          {/* Animated Heart / Bio-Hull Icon */}
          <div className="relative flex items-center justify-center w-7 h-7 rounded bg-[#0A1320] border border-[#38BDF8]/30 shrink-0">
            <svg
              viewBox="0 0 24 24"
              className={`w-4 h-4 ${
                hpCritical
                  ? 'text-[#EF4444] anim-hud-heartbeat-fast drop-shadow-[0_0_7px_rgba(239,68,68,0.9)]'
                  : hpCaution
                    ? 'text-[#FACC15] anim-hud-heartbeat drop-shadow-[0_0_6px_rgba(250,204,21,0.75)]'
                    : 'text-[#4ADE80] anim-hud-heartbeat drop-shadow-[0_0_7px_rgba(74,222,128,0.85)]'
              }`}
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
            </svg>
          </div>

          <div className="flex flex-col gap-1 flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              {/* 5 Animated Heart Integrity Pips */}
              <div className="flex items-center gap-1" aria-label={`Health ${hud.health} of ${hud.maxHealth}`}>
                {Array.from({ length: heartSlots }).map((_, idx) => {
                  const fill = Math.max(0, Math.min(1, filledHearts - idx));
                  const isFull = fill >= 0.75;
                  const isPartial = fill > 0.1 && fill < 0.75;
                  return (
                    <svg
                      key={idx}
                      viewBox="0 0 24 24"
                      className={`w-3 h-3 transition-all duration-200 ${
                        isFull
                          ? hpCritical
                            ? 'text-[#EF4444] scale-100'
                            : hpCaution
                              ? 'text-[#FACC15] scale-100'
                              : 'text-[#4ADE80] scale-100'
                          : isPartial
                            ? hpCritical
                              ? 'text-[#F87171] opacity-70 scale-95'
                              : hpCaution
                                ? 'text-[#FDE047] opacity-70 scale-95'
                                : 'text-[#86EFAC] opacity-75 scale-95'
                            : 'text-[#1E2B3A] scale-90'
                      }`}
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                    </svg>
                  );
                })}
              </div>

              <span
                className={`font-mono-tabular text-[11px] font-semibold whitespace-nowrap ${
                  hpCritical ? 'text-[#FCA5A5]' : hpCaution ? 'text-[#FEF08A]' : 'text-[#BBF7D0]'
                }`}
              >
                {hud.health}/{hud.maxHealth} · {hpStateLabel}
              </span>
            </div>

            {/* Futuristic Neon Green / Yellow / Red Health Bar with Smooth Damage Trail */}
            <div className="relative h-2 w-full bg-[#080D14] rounded-xs overflow-hidden border border-[#1E324A]">
              {/* Smooth trailing damage reduction bar */}
              <div
                className="absolute inset-0 origin-left bg-[#FCA5A5]/65 transition-transform duration-500 ease-out"
                style={{ transform: `scaleX(${trailHpRatio})` }}
              />
              {/* Active real-time health fill */}
              <div
                className={`relative h-full origin-left transition-transform duration-200 ease-out ${
                  hpCritical
                    ? 'bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-[#F87171] shadow-[0_0_8px_rgba(239,68,68,0.85)]'
                    : hpCaution
                      ? 'bg-gradient-to-r from-[#CA8A04] via-[#EAB308] to-[#FACC15] shadow-[0_0_8px_rgba(250,204,21,0.75)]'
                      : 'bg-gradient-to-r from-[#16A34A] via-[#22C55E] to-[#4ADE80] shadow-[0_0_8px_rgba(74,222,128,0.8)]'
                }`}
                style={{ transform: `scaleX(${hpRatio})` }}
              />
            </div>
          </div>

          {healthPop && (
            <span
              key={healthPop.id}
              className={`anim-hud-delta pointer-events-none absolute -top-2.5 right-2 font-mono-tabular text-[11px] font-bold ${
                healthPop.tone === 'red' ? 'text-[#F87171]' : 'text-[#4ADE80]'
              }`}
            >
              {healthPop.text}
            </span>
          )}
        </div>

        {/* 2. ENERGY BATTERY MODULE — Collected Inventory, Battery Count & Progress Bar */}
        <div
          key={`en-${energyBurstKey}`}
          className={`hud-module rounded-md px-3 py-1.5 flex items-center gap-2.5 min-w-[214px] ${
            energyPop ? 'anim-hud-energy' : ''
          }`}
          title={`Held: ${hud.energy} E · Deposited: ${hud.energyDeposited}/${hud.totalEnergyRequired} E · Batteries Collected: ${hud.totalCellsCollected}/${hud.totalCellsInLevel}`}
        >
          {/* Animated Energy Bolt Icon */}
          <div className="relative flex items-center justify-center w-7 h-7 rounded bg-[#0A1320] border border-[#38BDF8]/30 shrink-0">
            <svg
              viewBox="0 0 24 24"
              className="w-4 h-4 text-[#22D3EE] anim-hud-bolt drop-shadow-[0_0_6px_rgba(34,211,238,0.85)]"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />
            </svg>
          </div>

          <div className="flex flex-col gap-1 flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono-tabular text-xs font-semibold text-[#E0F2FE] whitespace-nowrap">
                {hud.energy} E
              </span>
              <span
                className={`font-mono-tabular text-[11px] whitespace-nowrap ${
                  hud.energyRequiredRemaining === 0 ? 'text-[#22D3EE] font-semibold' : 'text-[#94A3B8]'
                }`}
              >
                {energyRequirementLabel}
              </span>
            </div>

            {/* Futuristic Continuous Energy Collection Progress Bar + Battery Count */}
            <div className="flex items-center gap-1.5">
              <div
                className="relative h-2 flex-1 rounded-xs overflow-hidden bg-[#080D14] border border-[#1E324A]"
                role="progressbar"
                aria-label="Energy collection progress"
                aria-valuenow={Math.min(hud.totalEnergyRequired, hud.energyDeposited + hud.energy)}
                aria-valuemin={0}
                aria-valuemax={hud.totalEnergyRequired}
              >
                {/* Held + deposited total neon blue fill */}
                <div
                  className="absolute inset-0 origin-left bg-gradient-to-r from-[#2563EB] via-[#3B82F6] to-[#38BDF8] shadow-[0_0_8px_rgba(59,130,246,0.75)] transition-transform duration-300 ease-out"
                  style={{ transform: `scaleX(${totalEnergyRatio})` }}
                />
                {/* Deposited generator energy bright cyan fill */}
                <div
                  className="absolute inset-0 origin-left bg-gradient-to-r from-[#06B6D4] to-[#22D3EE] shadow-[0_0_8px_rgba(34,211,238,0.85)] transition-transform duration-300 ease-out"
                  style={{ transform: `scaleX(${depositedRatio})` }}
                />
                {/* Subtle quartile scale ticks */}
                <div className="pointer-events-none absolute inset-0 flex justify-evenly">
                  <span className="w-px h-full bg-[#080D14]/65" />
                  <span className="w-px h-full bg-[#080D14]/65" />
                  <span className="w-px h-full bg-[#080D14]/65" />
                </div>
              </div>
              <span
                className="font-mono-tabular text-[10px] font-semibold text-[#7DD3FC] whitespace-nowrap"
                title="Collected energy batteries"
              >
                {hud.totalCellsCollected}/{hud.totalCellsInLevel}
              </span>
            </div>
          </div>

          {energyPop && (
            <span
              key={energyPop.id}
              className="anim-hud-delta pointer-events-none absolute -top-2.5 right-2 font-mono-tabular text-[11px] font-bold text-[#22D3EE]"
            >
              {energyPop.text}
            </span>
          )}
        </div>

        {/* 3. GENERATOR POWER STATUS MODULE */}
        <div
          key={`gen-${genBurstKey}`}
          className={`hud-module rounded-md px-3 py-1.5 flex items-center gap-2.5 min-w-[162px] overflow-hidden ${
            hud.powerSurgeActive || genPop ? 'border-[#22D3EE] shadow-[0_0_18px_rgba(34,211,238,0.35)]' : ''
          }`}
        >
          {/* Sweep light flash on generator activation */}
          {(hud.powerSurgeActive || genPop) && (
            <div className="anim-hud-sweep pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[#22D3EE]/35 to-transparent" />
          )}

          {/* Animated Spinning Reactor Turbine Icon */}
          <div className="relative flex items-center justify-center w-7 h-7 rounded bg-[#0A1320] border border-[#38BDF8]/30 shrink-0">
            <svg
              viewBox="0 0 24 24"
              className={`w-4 h-4 ${
                hud.powerSurgeActive
                  ? 'text-[#67E8F9] anim-hud-turbine-surge drop-shadow-[0_0_8px_rgba(34,211,238,0.95)]'
                  : hud.generatorsRestored > 0
                    ? 'text-[#22D3EE] anim-hud-turbine-active drop-shadow-[0_0_6px_rgba(34,211,238,0.75)]'
                    : 'text-[#60A5FA] anim-hud-turbine-idle'
              }`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" fill="currentColor" />
              <path d="M12 2v5M12 17v5M2 12h5M17 12h5M4.93 4.93l3.54 3.54M15.54 15.54l3.53 3.53M19.07 4.93l-3.53 3.54M8.47 15.54l-3.54 3.53" />
            </svg>
          </div>

          <div className="flex flex-col gap-1 flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-medium text-[#94A3B8] whitespace-nowrap">Power</span>
              <span
                className={`font-mono-tabular text-xs font-semibold whitespace-nowrap ${
                  allGeneratorsOnline ? 'text-[#22D3EE]' : 'text-[#E0F2FE]'
                }`}
              >
                {hud.generatorsRestored}/{hud.totalGenerators} Gen{hud.totalGenerators > 1 ? 's' : ''}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {Array.from({ length: Math.max(1, hud.totalGenerators) }).map((_, idx) => {
                const online = idx < hud.generatorsRestored;
                return (
                  <div
                    key={idx}
                    className={`h-1.5 flex-1 rounded-xs transition-all duration-300 ${
                      online
                        ? 'bg-gradient-to-r from-[#06B6D4] to-[#67E8F9] shadow-[0_0_8px_rgba(34,211,238,0.85)]'
                        : 'bg-[#142030] border border-[#1E324A]'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {genPop && (
            <span
              key={genPop.id}
              className="anim-hud-delta pointer-events-none absolute -top-2.5 right-2 font-mono-tabular text-[11px] font-bold text-[#67E8F9]"
            >
              {genPop.text}
            </span>
          )}
        </div>

        {/* 4. COUNTDOWN TIMER MODULE — Low-Time Warning Effects */}
        <div
          className={`hud-module rounded-md px-3 py-1.5 flex items-center gap-2.5 min-w-[132px] ${
            timeCritical ? 'anim-hud-timer-warn' : timeCaution ? 'border-[#F59E0B]/55' : ''
          }`}
        >
          {/* Animated Chrono Dial Icon */}
          <div className="relative flex items-center justify-center w-7 h-7 rounded bg-[#0A1320] border border-[#38BDF8]/30 shrink-0">
            <svg
              viewBox="0 0 24 24"
              className={`w-4 h-4 ${
                timeCritical
                  ? 'text-[#EF4444] drop-shadow-[0_0_6px_rgba(239,68,68,0.85)]'
                  : timeCaution
                    ? 'text-[#F59E0B]'
                    : 'text-[#38BDF8]'
              }`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <line
                x1="12"
                y1="12"
                x2="12"
                y2="6.5"
                strokeLinecap="round"
                style={{
                  transformOrigin: '12px 12px',
                  transform: `rotate(${((hud.timeLimit - hud.timeRemaining) % 60) * 6}deg)`,
                  transition: 'transform 180ms linear',
                }}
              />
              <circle cx="12" cy="12" r="1.2" fill="currentColor" />
            </svg>
          </div>

          <div className="flex flex-col gap-1 flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={`font-mono-tabular text-sm font-bold leading-none whitespace-nowrap ${
                  timeCritical ? 'text-[#FCA5A5]' : timeCaution ? 'text-[#FDE68A]' : 'text-[#E0F2FE]'
                }`}
              >
                {formatTime(hud.timeRemaining)}
              </span>
              <span
                className={`text-[10px] font-medium whitespace-nowrap ${
                  timeCritical ? 'text-[#F87171]' : 'text-[#7DD3FC]/75'
                }`}
              >
                {timeCritical ? 'Low' : 'Time'}
              </span>
            </div>

            <div className="h-1 w-full bg-[#080D14] rounded-xs overflow-hidden">
              <div
                className={`h-full origin-left transition-transform duration-300 ${
                  timeCritical ? 'bg-[#EF4444]' : timeCaution ? 'bg-[#F59E0B]' : 'bg-[#06B6D4]'
                }`}
                style={{ transform: `scaleX(${timeRatio})` }}
              />
            </div>
          </div>
        </div>

        {/* 5. SCORE MODULE — Animated Rolling Total + Delta Pop */}
        <div
          className={`hud-module rounded-md px-3 py-1.5 flex items-center gap-2.5 min-w-[134px] ${
            scorePop ? 'border-[#38BDF8]/80 shadow-[0_0_14px_rgba(56,189,248,0.28)]' : ''
          }`}
        >
          {/* Animated Score Core Diamond Icon */}
          <div className="relative flex items-center justify-center w-7 h-7 rounded bg-[#0A1320] border border-[#38BDF8]/30 shrink-0">
            <svg
              viewBox="0 0 24 24"
              className={`w-4 h-4 drop-shadow-[0_0_6px_rgba(96,165,250,0.85)] transition-transform duration-200 ${
                scorePop ? 'scale-125 text-[#22D3EE]' : 'text-[#60A5FA] anim-hud-score-idle'
              }`}
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 2l2.9 6.26L21 11l-6.1 2.74L12 20l-2.9-6.26L3 11l6.1-2.74L12 2z" />
            </svg>
          </div>

          <div className="flex flex-col leading-tight min-w-0">
            <span className="text-[10px] font-medium text-[#7DD3FC]/80">Score</span>
            <span
              key={`sc-${scoreBurstKey}`}
              className={`font-mono-tabular text-sm font-bold text-[#F0F9FF] whitespace-nowrap ${
                scoreBurstKey > 0 ? 'anim-hud-score' : ''
              }`}
            >
              {displayScore.toLocaleString()}
            </span>
          </div>

          {scorePop && (
            <span
              key={scorePop.id}
              className="anim-hud-delta pointer-events-none absolute -top-2.5 right-2 font-mono-tabular text-[11px] font-bold text-[#38BDF8]"
            >
              {scorePop.text}
            </span>
          )}
        </div>

        {/* 6. UTILITY CONTROLS — Audio Mixer, Mute, Restart, Pause */}
        <div className="flex items-center gap-1.5 shrink-0 ml-auto" ref={mixerContainerRef}>
          <div className="relative">
            <button
              type="button"
              onClick={() => setMixerOpen((prev) => !prev)}
              aria-label="Audio volume settings"
              aria-expanded={mixerOpen}
              title="Music & SFX Volume"
              className={`p-2 rounded-md border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#22D3EE] ${
                mixerOpen
                  ? 'text-[#22D3EE] bg-[#16273B] border-[#22D3EE]/60'
                  : 'text-[#93C5FD] hover:text-[#E0F2FE] bg-[#0F1724] hover:bg-[#172538] border-[#38BDF8]/20'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            {mixerOpen && (
              <div className="hud-chassis absolute right-0 top-full mt-2 z-30 w-64 rounded-lg p-4">
                <AudioControlsPanel
                  settings={audioSettings}
                  onToggleMute={onToggleMute}
                  onMusicVolumeChange={onMusicVolumeChange}
                  onSfxVolumeChange={onSfxVolumeChange}
                  compact
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={audioSettings.muted ? 'Unmute audio' : 'Mute audio'}
            title={audioSettings.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
            className={`p-2 rounded-md border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#22D3EE] ${
              audioSettings.muted
                ? 'text-[#FCA5A5] bg-[#261419] border-[#EF4444]/40 hover:bg-[#341A21]'
                : 'text-[#93C5FD] hover:text-[#E0F2FE] bg-[#0F1724] hover:bg-[#172538] border-[#38BDF8]/20'
            }`}
          >
            {audioSettings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleCamera}
            aria-label={
              hud.cameraMode === 'follow'
                ? 'Switch to full facility overview camera'
                : 'Switch to smooth follow camera'
            }
            title={
              hud.cameraMode === 'follow'
                ? 'Camera: Follow Robot (Press V for Full Sector)'
                : 'Camera: Full Sector Overview (Press V for Follow Cam)'
            }
            className={`p-2 rounded-md border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#22D3EE] ${
              hud.cameraMode === 'follow'
                ? 'text-[#22D3EE] bg-[#132236] hover:bg-[#1A2F4A] border-[#38BDF8]/40'
                : 'text-[#93C5FD] hover:text-[#E0F2FE] bg-[#0F1724] hover:bg-[#172538] border-[#38BDF8]/20'
            }`}
          >
            {hud.cameraMode === 'follow' ? (
              <Focus className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onRestart}
            aria-label="Restart level"
            title="Restart level (R)"
            className="p-2 rounded-md text-[#93C5FD] hover:text-[#E0F2FE] bg-[#0F1724] hover:bg-[#172538] border border-[#38BDF8]/20 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#22D3EE]"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onPause}
            aria-label="Pause game"
            title="Pause game (Esc)"
            className="flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold text-[#E0F2FE] bg-[#132236] hover:bg-[#1A2F4A] border border-[#38BDF8]/35 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#22D3EE]"
          >
            <Pause className="w-3.5 h-3.5 text-[#22D3EE]" />
            Pause
          </button>
        </div>
      </div>

      {/* Secondary Compact Mission Bar — Level Name, Real-Time Objective & Security Status */}
      <div className="hud-objective-bar mt-1.5 rounded-md px-3.5 py-1.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-display text-sm font-bold tracking-wider text-[#22D3EE] whitespace-nowrap shrink-0">
            {hud.sector} · {hud.levelName}
          </span>
          <span className="text-[#334E68]" aria-hidden="true">
            /
          </span>
          <span className="text-[#CBD5E1] truncate">{hud.objectiveText}</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {hud.lowHealthWarning && (
            <span className="font-mono-tabular font-semibold text-[#F87171] whitespace-nowrap">
              Low Health (&lt;25%)
            </span>
          )}
          {hud.enemiesAlerted > 0 && (
            <span className="font-mono-tabular font-semibold text-[#F87171] whitespace-nowrap">
              Alert · {hud.enemiesAlerted} Sentry Pursuing
            </span>
          )}
          {hud.toastText && (
            <span className="text-[#7DD3FC] truncate max-w-[380px]">{hud.toastText}</span>
          )}
        </div>
      </div>
    </header>
  );
}
