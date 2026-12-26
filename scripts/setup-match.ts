import assert from 'node:assert/strict';
import type { GreyboxSettings, MatchPrivateState, MatchPublicState } from '../src/shared/match';
import type { CommandResult } from '../src/shared/types';

interface Seat {
  send(command: object): Promise<CommandResult>;
  view(): Promise<{ public: MatchPublicState; me: MatchPrivateState }>;
}

/** Takes a joined lobby through settings, the wheel, the introduction and the opening rolls to the first turn. */
export async function setUpMatch(host: Seat, phones: Map<string, Seat>, settings: Partial<GreyboxSettings>): Promise<void> {
  const ok = async (result: Promise<CommandResult>) => assert.deepEqual(await result, { ok: true });
  await ok(host.send({ type: 'setMatch', settings }));
  const { drawId } = (await host.view()).public;
  await ok(host.send({ type: 'startDraw', drawId }));
  for (let spin = 1; spin <= phones.size; spin++) await ok(host.send({ type: 'spin', drawId, spin }));
  await ok(host.send({ type: 'startIntro', drawId }));
  for (const phone of phones.values()) await ok(phone.send({ type: 'ready' }));
  for (const phone of phones.values())
    for (let me = (await phone.view()).me; me.openingDie; me = (await phone.view()).me) await ok(phone.send({ type: 'openingRoll', die: me.openingDie }));
  await ok(host.send({ type: 'startRounds' }));
}
