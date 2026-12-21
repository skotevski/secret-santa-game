import { useEffect, useState } from 'react';
import { engine, type AudioSettings } from './context';

/** Reactive view of the shared engine's on/off/volume settings, for HUD controls on TV and phone. */
export function useAudioSettings() {
  const [settings, setSettings] = useState<AudioSettings>(engine.getSettings());
  useEffect(() => engine.subscribe(setSettings), []);
  return {
    settings,
    setMusicOn: (on: boolean) => engine.update({ musicOn: on }),
    setSfxOn: (on: boolean) => engine.update({ sfxOn: on }),
    setVolume: (v: number) => engine.update({ volume: v }),
  };
}
