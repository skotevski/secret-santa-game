import { useAudioSettings } from './useAudioSettings';

/** A small mute toggle for the phone header. Phones play no music, so this only mutes sound effects. */
export function PhoneMuteToggle() {
  const { settings, setSfxOn } = useAudioSettings();
  return (
    <button
      type="button"
      className="btn small phone-mute"
      onClick={() => setSfxOn(!settings.sfxOn)}
      data-testid="phone-mute-toggle"
      aria-label={settings.sfxOn ? 'Mute sound' : 'Unmute sound'}
      title="Sound"
    >
      {settings.sfxOn ? '🔊' : '🔇'}
    </button>
  );
}
