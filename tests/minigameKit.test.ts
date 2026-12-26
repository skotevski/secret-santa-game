import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { check, playOnce, type Entry } from '../scripts/minigameBench';
import { defaultRegistry } from '../src/engine/minigames/registry';
import starter from './minigames/starter';

const files = readdirSync(new URL('./minigames/', import.meta.url));

describe('minigame kit', () => {
  it.each(files)('%s follows the rules every minigame shares', async (file) => {
    const entry: Entry = (await import(`./minigames/${file}`)).default;
    expect(`${entry.game.id}.ts`).toBe(file);
    expect(check(entry)).toBeGreaterThan(0);
  });

  it('catches the mistakes it is there to catch', () => {
    const broken = (changes: Partial<Entry['game']>) => () => check({ ...starter, game: { ...starter.game, ...changes } });
    expect(broken({ init: () => ({ prize: 1 + Math.floor(Math.random() * 1e6), picks: {} }) })).toThrow('same seed');
    expect(broken({ init: () => ({ prize: 1, picks: {}, when: new Date() }) })).toThrow('plain data');
    expect(broken({ finish: (s, ctx) => ({ scores: Object.fromEntries(ctx.players.map((p) => [p.id, 0])), details: s }) })).toThrow('should be null');
    expect(
      broken({
        handleInput: (state, id, input) => {
          state.picks[id] = String(input);
          return { ok: true, state };
        },
      }),
    ).toThrow('changed the old state');
  });

  it('keeps the starter out of real matches', () => {
    expect(() => defaultRegistry().get('starter')).toThrow('unknown minigame');
    expect(playOnce(starter, [2, 2], 1).teams).toHaveLength(2);
  });
});
