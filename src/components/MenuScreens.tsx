import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { AudioSettings } from '../game/audio';
import { LEVELS } from '../game/levels';
import { ScreenMode } from '../game/types';
import { AudioControlsPanel } from './AudioControlsPanel';

const MENU_BACKDROP_SRC = '/src/assets/images/facility_menu_backdrop_1796445983450.jpg';

export interface ProgressRecord {
  bestScores: Record<number, number>;
  completedLevels: number[];
}

interface MenuBackdropProps {
  children: React.ReactNode;
}

function MenuBackdrop({ children }: MenuBackdropProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#0B0F14] flex flex-col">
      {/* Fallback industrial gradient + generated facility concept art */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,#1E293B_0%,#0B0F14_65%)]" />
      {!imgFailed && (
        <img
          src={MENU_BACKDROP_SRC}
          alt="Abandoned industrial robotics facility interior with metal floor grates and warm amber emergency lights"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
      )}
      {/* Measured contrast scrim ensuring >7:1 text legibility */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#0B0F14]/95 via-[#0B0F14]/80 to-[#0B0F14]/45" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F14] via-transparent to-[#0B0F14]/70" />

      <div className="relative z-10 flex-1 flex flex-col">{children}</div>
    </div>
  );
}

interface MainMenuProps {
  progress: ProgressRecord;
  audioSettings: AudioSettings;
  onToggleMute: () => void;
  onMusicVolumeChange: (volume: number) => void;
  onSfxVolumeChange: (volume: number) => void;
  onStartLevel: (levelId: number) => void;
  onNavigate: (mode: ScreenMode) => void;
}

export function MainMenu({
  progress,
  audioSettings,
  onToggleMute,
  onMusicVolumeChange,
  onSfxVolumeChange,
  onStartLevel,
  onNavigate,
}: MainMenuProps) {
  const [audioOpen, setAudioOpen] = useState(false);
  const audioMenuRef = useRef<HTMLDivElement | null>(null);
  const totalBest = Object.values(progress.bestScores).reduce((sum, v) => sum + v, 0);

  useEffect(() => {
    if (!audioOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (audioMenuRef.current && !audioMenuRef.current.contains(e.target as Node)) {
        setAudioOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [audioOpen]);

  return (
    <MenuBackdrop>
      {/* Clean Top Bar Contract: Brand / Concise Links / Single Action */}
      <header className="w-full max-w-[1200px] mx-auto px-8 py-6 flex items-center justify-between gap-8">
        <span className="font-display text-2xl font-bold tracking-wider text-[#F1F5F9] whitespace-nowrap shrink-0">
          FACILITY 09
        </span>

        <nav className="flex items-center gap-8 text-sm font-medium text-[#CBD5E1]">
          <button
            type="button"
            onClick={() => onNavigate('LEVEL_SELECT')}
            className="hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Levels
          </button>
          <button
            type="button"
            onClick={() => onNavigate('INSTRUCTIONS')}
            className="hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Controls
          </button>
          <div className="relative" ref={audioMenuRef}>
            <button
              type="button"
              onClick={() => setAudioOpen((prev) => !prev)}
              aria-expanded={audioOpen}
              className="flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {audioSettings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              {audioSettings.muted ? 'Audio Off' : 'Audio'}
            </button>
            {audioOpen && (
              <div className="hud-chassis absolute right-0 top-full mt-3 z-30 w-64 rounded-lg p-4">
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
        </nav>

        <button
          type="button"
          onClick={() => onStartLevel(1)}
          className="px-5 py-2.5 rounded-md bg-[#E89A2C] hover:bg-[#F5A83A] text-[#0B0F14] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
        >
          Play Now
        </button>
      </header>

      {/* Main Focal Hero Anchor */}
      <main className="flex-1 w-full max-w-[1200px] mx-auto px-8 py-12 flex flex-col justify-center">
        <div className="max-w-xl">
          <p className="text-sm font-medium text-[#E89A2C] mb-3">
            2D Industrial Exploration · Two Handcrafted Sectors
          </p>
          <h1
            className="font-display text-6xl sm:text-7xl font-bold tracking-tight text-[#F8FAFC] leading-[0.98]"
            style={{ textWrap: 'balance' }}
          >
            Restore Power to the Forgotten Facility
          </h1>
          <p className="mt-5 text-base text-[#CBD5E1] leading-relaxed max-w-lg">
            Guide a salvage exploration robot through ruined metal decks and dark research labs.
            Collect energy cells, reroute circuit switches, evade patrolling security drones, and
            bring every sector generator back online before power reserves run dry.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onStartLevel(1)}
              className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-md bg-[#E89A2C] hover:bg-[#F5A83A] text-[#0B0F14] text-base font-semibold transition-transform duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
            >
              <Play className="w-4 h-4 fill-current" />
              Start Game
            </button>

            <button
              type="button"
              onClick={() => onNavigate('LEVEL_SELECT')}
              className="px-6 py-3.5 rounded-md bg-[#161F2A]/90 hover:bg-[#1E2A38] border border-[#2D3B4E] text-[#E6ECF2] text-base font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Level Select
            </button>

            <button
              type="button"
              onClick={() => onNavigate('INSTRUCTIONS')}
              className="px-6 py-3.5 rounded-md text-[#CBD5E1] hover:text-white hover:bg-[#161F2A]/60 text-base font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              How to Play
            </button>
          </div>

          {/* Unboxed quiet summary metadata */}
          <div className="mt-10 pt-6 border-t border-[#24303F] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#94A3B8]">
            <span>Controls: WASD or Arrow Keys</span>
            <span aria-hidden="true">·</span>
            <span>Interact: E Key</span>
            <span aria-hidden="true">·</span>
            <span>
              Cleared: <strong className="font-mono-tabular text-[#E6ECF2]">{progress.completedLevels.length}/{LEVELS.length}</strong>
            </span>
            {totalBest > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Best Total: <strong className="font-mono-tabular text-[#E89A2C]">{totalBest.toLocaleString()}</strong>
                </span>
              </>
            )}
          </div>
        </div>
      </main>
    </MenuBackdrop>
  );
}

interface LevelSelectProps {
  progress: ProgressRecord;
  onStartLevel: (levelId: number) => void;
  onBack: () => void;
}

export function LevelSelectScreen({ progress, onStartLevel, onBack }: LevelSelectProps) {
  return (
    <MenuBackdrop>
      <div className="w-full max-w-[1040px] mx-auto px-8 py-10 flex-1 flex flex-col justify-center">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#94A3B8] hover:text-white transition-colors w-fit mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Menu
        </button>

        <h1 className="font-display text-5xl font-bold text-[#F8FAFC] tracking-tight">
          Select Sector
        </h1>
        <p className="mt-2 text-sm text-[#94A3B8] max-w-xl">
          Start with Sector 01 for a guided introduction, or jump directly into Sector 02 for a
          multi-generator reactor puzzle with three security patrols.
        </p>

        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
          {LEVELS.map((level) => {
            const best = progress.bestScores[level.id];
            const cleared = progress.completedLevels.includes(level.id);

            return (
              <div
                key={level.id}
                className="bg-[#131A22]/95 border border-[#24303F] rounded-lg p-6 flex flex-col justify-between gap-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-4 text-xs text-[#94A3B8]">
                    <span>
                      {level.sector} · {level.difficulty}
                    </span>
                    <span className={cleared ? 'text-[#22C55E] font-medium' : 'text-[#64748B]'}>
                      {cleared ? 'Restored' : 'Offline'}
                    </span>
                  </div>

                  <h2 className="mt-2 font-display text-3xl font-bold text-[#F8FAFC]">
                    {level.id}. {level.name}
                  </h2>

                  <p className="mt-3 text-sm text-[#CBD5E1] leading-relaxed">{level.description}</p>

                  <div className="mt-5 pt-4 border-t border-[#1F2937] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#94A3B8] font-mono-tabular">
                    <span>{level.generators.length} Generator{level.generators.length > 1 ? 's' : ''}</span>
                    <span aria-hidden="true">·</span>
                    <span>{level.cells.length} Energy Batteries</span>
                    <span aria-hidden="true">·</span>
                    <span>{level.enemies.length} Security Drone{level.enemies.length > 1 ? 's' : ''}</span>
                    <span aria-hidden="true">·</span>
                    <span>{Math.floor(level.timeLimit / 60)}:{(level.timeLimit % 60).toString().padStart(2, '0')} limit</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs text-[#94A3B8] font-mono-tabular">
                    {best ? `Best Score: ${best.toLocaleString()}` : 'No record yet'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onStartLevel(level.id)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#E89A2C] hover:bg-[#F5A83A] text-[#0B0F14] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play Sector {level.id}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </MenuBackdrop>
  );
}

interface InstructionsProps {
  onBack: () => void;
  onStartTutorial: () => void;
}

export function InstructionsScreen({ onBack, onStartTutorial }: InstructionsProps) {
  return (
    <MenuBackdrop>
      <div className="w-full max-w-[1000px] mx-auto px-8 py-10 flex-1 flex flex-col justify-center">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#94A3B8] hover:text-white transition-colors w-fit mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Menu
        </button>

        <h1 className="font-display text-5xl font-bold text-[#F8FAFC] tracking-tight">
          Controls & Field Guide
        </h1>
        <p className="mt-2 text-sm text-[#94A3B8] max-w-xl">
          Everything you need to navigate the facility safely and bring every generator online.
        </p>

        <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Controls */}
          <div className="bg-[#131A22]/95 border border-[#24303F] rounded-lg p-6">
            <h2 className="font-display text-2xl font-bold text-[#F8FAFC]">Controls</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-4 border-b border-[#1E2733] pb-2">
                <dt className="text-[#94A3B8]">Move Robot</dt>
                <dd className="font-mono-tabular font-semibold text-[#F1F5F9]">WASD / Arrows</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#1E2733] pb-2">
                <dt className="text-[#94A3B8]">Interact / Charge</dt>
                <dd className="font-mono-tabular font-semibold text-[#E89A2C]">E Key</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#1E2733] pb-2">
                <dt className="text-[#94A3B8]">Pause Game</dt>
                <dd className="font-mono-tabular font-semibold text-[#F1F5F9]">Esc / P</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[#1E2733] pb-2">
                <dt className="text-[#94A3B8]">Restart Sector</dt>
                <dd className="font-mono-tabular font-semibold text-[#F1F5F9]">R Key</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#94A3B8]">Toggle Audio</dt>
                <dd className="font-mono-tabular font-semibold text-[#F1F5F9]">M Key</dd>
              </div>
            </dl>
          </div>

          {/* Systems & Puzzles */}
          <div className="bg-[#131A22]/95 border border-[#24303F] rounded-lg p-6">
            <h2 className="font-display text-2xl font-bold text-[#F8FAFC]">Power & Puzzles</h2>
            <ul className="mt-4 space-y-3 text-sm text-[#CBD5E1] leading-relaxed">
              <li>
                <strong className="text-[#22D3EE]">Energy Batteries:</strong> Collect glowing neon
                blue and cyan batteries — Small (+10), Medium (+25), and Large (+50 Energy).
              </li>
              <li>
                <strong className="text-[#38BDF8]">Circuit Switches:</strong> Match letter codes
                (A, B, C) and floor conduit cables to unseal locked doors or shut off laser barriers.
              </li>
              <li>
                <strong className="text-[#22C55E]">Power Generators:</strong> Stand beside a
                generator and press E to transfer collected energy and restore facility lighting.
              </li>
              <li>
                <strong className="text-[#F1F5F9]">Terminals & Benches:</strong> Read directives,
                salvage damaged units for score, or restore hull HP at repair benches.
              </li>
            </ul>
          </div>

          {/* Hazards & Security */}
          <div className="bg-[#131A22]/95 border border-[#24303F] rounded-lg p-6">
            <h2 className="font-display text-2xl font-bold text-[#F8FAFC]">Hazards & Drones</h2>
            <ul className="mt-4 space-y-3 text-sm text-[#CBD5E1] leading-relaxed">
              <li>
                <strong className="text-[#38BDF8]">Electric Floors:</strong> Wait for amber warning
                flashes and blue arcs to subside before crossing.
              </li>
              <li>
                <strong className="text-[#EF4444]">Laser Barriers:</strong> Time your dash past
                cycling lasers or disable linked beams via cutoff switches.
              </li>
              <li>
                <strong className="text-[#F97316]">Debris & Arcs:</strong> Step clear of red
                ceiling impact rings and pulsing malfunctioning machines.
              </li>
              <li>
                <strong className="text-[#F87171]">Security Drones:</strong> Stay out of their
                forward scanner cones; break line of sight around corners if pursued.
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex items-center gap-4">
          <button
            type="button"
            onClick={onStartTutorial}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-md bg-[#E89A2C] hover:bg-[#F5A83A] text-[#0B0F14] text-sm font-semibold transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Play Sector 01 Tutorial
          </button>
        </div>
      </div>
    </MenuBackdrop>
  );
}

// =========================================================================
// IN-GAME OVERLAY MODALS (PAUSE / LEVEL COMPLETE / VICTORY / GAME OVER)
// =========================================================================

interface PauseOverlayProps {
  levelName: string;
  audioSettings: AudioSettings;
  onToggleMute: () => void;
  onMusicVolumeChange: (volume: number) => void;
  onSfxVolumeChange: (volume: number) => void;
  onResume: () => void;
  onRestart: () => void;
  onLevelSelect: () => void;
  onMainMenu: () => void;
}

export function PauseOverlay({
  levelName,
  audioSettings,
  onToggleMute,
  onMusicVolumeChange,
  onSfxVolumeChange,
  onResume,
  onRestart,
  onLevelSelect,
  onMainMenu,
}: PauseOverlayProps) {
  return (
    <div className="absolute inset-0 z-20 bg-[#0B0F14]/82 backdrop-blur-[2px] flex items-center justify-center p-6">
      <div className="hud-chassis w-full max-w-sm rounded-lg p-6">
        <p className="text-xs font-medium text-[#7DD3FC]">Game Paused · {levelName}</p>
        <h2 className="mt-1 font-display text-4xl font-bold text-[#F8FAFC]">Standby</h2>

        {/* Separate Music & SFX Volume Controls */}
        <div className="mt-5 pt-4 border-t border-[#1E2E42]">
          <AudioControlsPanel
            settings={audioSettings}
            onToggleMute={onToggleMute}
            onMusicVolumeChange={onMusicVolumeChange}
            onSfxVolumeChange={onSfxVolumeChange}
            compact
          />
        </div>

        <div className="mt-5 pt-4 border-t border-[#1E2E42] flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 px-4 rounded-md bg-[#E89A2C] hover:bg-[#F5A83A] text-[#0B0F14] text-sm font-semibold transition-colors cursor-pointer"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 px-4 rounded-md bg-[#1D2632] hover:bg-[#263242] border border-[#2D3B4E] text-[#E6ECF2] text-sm font-medium transition-colors cursor-pointer"
          >
            Restart Level
          </button>
          <button
            type="button"
            onClick={onLevelSelect}
            className="w-full py-2.5 px-4 rounded-md bg-[#1D2632] hover:bg-[#263242] border border-[#2D3B4E] text-[#E6ECF2] text-sm font-medium transition-colors cursor-pointer"
          >
            Level Select
          </button>
          <button
            type="button"
            onClick={onMainMenu}
            className="w-full py-2 px-4 rounded-md text-[#94A3B8] hover:text-white text-sm font-medium transition-colors cursor-pointer"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
