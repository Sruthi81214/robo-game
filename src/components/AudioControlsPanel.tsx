import { Volume2, VolumeX } from 'lucide-react';
import { AudioSettings } from '../game/audio';

interface AudioControlsPanelProps {
  settings: AudioSettings;
  onToggleMute: () => void;
  onMusicVolumeChange: (volume: number) => void;
  onSfxVolumeChange: (volume: number) => void;
  compact?: boolean;
}

export function AudioControlsPanel({
  settings,
  onToggleMute,
  onMusicVolumeChange,
  onSfxVolumeChange,
  compact = false,
}: AudioControlsPanelProps) {
  const musicPct = Math.round(settings.musicVolume * 100);
  const sfxPct = Math.round(settings.sfxVolume * 100);

  return (
    <div className={compact ? 'space-y-3' : 'space-y-3.5'}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold text-[#E0F2FE]">Audio Controls</span>
        <button
          type="button"
          onClick={onToggleMute}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            settings.muted
              ? 'bg-[#2A161A] border-[#EF4444]/50 text-[#FCA5A5] hover:bg-[#3A1B20]'
              : 'bg-[#102033] border-[#38BDF8]/35 text-[#7DD3FC] hover:bg-[#162C46]'
          }`}
        >
          {settings.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          {settings.muted ? 'Unmute' : 'Mute'}
        </button>
      </div>

      {/* Background Music Volume Slider */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="audio-music-volume" className="text-[#94A3B8]">
            Background Music
          </label>
          <span className="font-mono-tabular font-semibold text-[#E0F2FE]">
            {settings.muted ? 'Muted' : `${musicPct}%`}
          </span>
        </div>
        <input
          id="audio-music-volume"
          type="range"
          min={0}
          max={100}
          step={1}
          value={musicPct}
          onChange={(e) => onMusicVolumeChange(Number(e.target.value) / 100)}
          className="w-full h-1.5 rounded-sm appearance-none bg-[#172334] accent-[#22D3EE] cursor-pointer"
        />
      </div>

      {/* Sound Effects Volume Slider */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="audio-sfx-volume" className="text-[#94A3B8]">
            Sound Effects
          </label>
          <span className="font-mono-tabular font-semibold text-[#E0F2FE]">
            {settings.muted ? 'Muted' : `${sfxPct}%`}
          </span>
        </div>
        <input
          id="audio-sfx-volume"
          type="range"
          min={0}
          max={100}
          step={1}
          value={sfxPct}
          onChange={(e) => onSfxVolumeChange(Number(e.target.value) / 100)}
          className="w-full h-1.5 rounded-sm appearance-none bg-[#172334] accent-[#3B82F6] cursor-pointer"
        />
      </div>
    </div>
  );
}
