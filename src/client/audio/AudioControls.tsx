import { useState } from 'react';
import { engine } from './context';
import { useAudioSettings } from './useAudioSettings';

/**
 * TV HUD audio controls: an "Enable sound" button (until the first unlock), music/sfx toggles and a
 * master volume slider. `onUnlock` is provided by the caller so it can also kick off the right music
 * track the moment the context unlocks (see `HostApp`'s `handleUnlock`).
 */
export function AudioControls({ onUnlock }: { onUnlock: () => void }) {
  const { settings, setMusicOn, setSfxOn, setVolume } = useAudioSettings();
  const [unlocked, setUnlocked] = useState(engine.isUnlocked());

  const unlock = () => {
    onUnlock();
    setUnlocked(engine.isUnlocked());
  };

  return (
    <div className="audio-controls" data-testid="audio-controls">
      {!unlocked && (
        <button
          type="button"
          className="btn small"
          onClick={(e) => {
            e.stopPropagation();
            unlock();
          }}
          data-testid="enable-sound"
        >
          🔊 Enable sound
        </button>
      )}
      <button
        type="button"
        className="btn small"
        onClick={(e) => {
          e.stopPropagation();
          setMusicOn(!settings.musicOn);
        }}
        data-testid="toggle-music"
        aria-label="Toggle music"
        title="Music"
      >
        {settings.musicOn ? '🎵' : '🎵🚫'}
      </button>
      <button
        type="button"
        className="btn small"
        onClick={(e) => {
          e.stopPropagation();
          setSfxOn(!settings.sfxOn);
        }}
        data-testid="toggle-sfx"
        aria-label="Toggle sound effects"
        title="Sound effects"
      >
        {settings.sfxOn ? '🔔' : '🔕'}
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={settings.volume}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setVolume(Number(e.target.value))}
        data-testid="volume-slider"
        aria-label="Master volume"
      />
    </div>
  );
}
