import { expect, type Page } from '@playwright/test';
import { test, type Greybox } from './greybox.helpers';

/**
 * The custom match length against slow saves. Typing is faster than a save, so the box, the saved length and the
 * draw have to agree whatever order things arrive in. Nothing here depends on how fast the computer is: the tests
 * marked "held" decide when each save leaves and when each update arrives.
 */

type Emit = (...args: unknown[]) => void;
interface Held {
  saves: (() => void)[];
  updates: (() => void)[];
  holdSaves: boolean;
  holdUpdates: boolean;
}

/** Puts a gate in front of the TV's saves, and another in front of the updates coming back. Replies are never held. */
async function gate(tv: Page): Promise<void> {
  await tv.evaluate(() => {
    const w = window as unknown as {
      __game: { socket: { timeout: (ms: number) => { emit: Emit }; onevent: (packet: { data: unknown[] }) => void } };
      __held: Held;
    };
    const { socket } = w.__game;
    const held: Held = (w.__held = { saves: [], updates: [], holdSaves: false, holdUpdates: false });
    const timeout = socket.timeout.bind(socket);
    socket.timeout = (ms) => ({
      emit: (...args) => {
        const go = () => timeout(ms).emit(...args);
        if (held.holdSaves) held.saves.push(go);
        else go();
      },
    });
    const onevent = socket.onevent.bind(socket);
    socket.onevent = (packet) => {
      if (held.holdUpdates && packet.data[0] === 'snapshot') held.updates.push(() => onevent(packet));
      else onevent(packet);
    };
  });
}
const set = (tv: Page, change: Partial<Pick<Held, 'holdSaves' | 'holdUpdates'>>) =>
  tv.evaluate((c) => void Object.assign((window as unknown as { __held: Held }).__held, c), change);
const waiting = (tv: Page, what: 'saves' | 'updates') => tv.evaluate((k) => (window as unknown as { __held: Held }).__held[k].length, what);
/** Lets through everything held, and everything after it. */
const release = (tv: Page, what: 'saves' | 'updates') =>
  tv.evaluate((k) => {
    const held = (window as unknown as { __held: Held }).__held;
    held[k === 'saves' ? 'holdSaves' : 'holdUpdates'] = false;
    for (const go of held[k].splice(0)) go();
  }, what);

/** A lobby of four with 36 rounds saved, and every control the tests need. */
async function lobby(game: Greybox) {
  const tv = await game.openTv();
  await game.join(['Ana', 'Ben', 'Cy', 'Dot']);
  const input = tv.getByTestId('custom-rounds');
  const start = tv.getByTestId('start-draw');
  const summary = tv.getByTestId('match-summary');
  await input.fill('36');
  /** Saved, shown everywhere, and still so after a refresh. */
  const saved = async (rounds: number, length = 'custom') => {
    const agree = async () => {
      await expect(start).toBeEnabled();
      await expect(summary).toHaveText(`4 players: 2 pairs · ${rounds} rounds`);
      await expect(tv.getByTestId(`length-${length}`)).toBeChecked();
      if (length === 'custom') await expect(input).toHaveValue(String(rounds));
      await expect(tv.getByTestId('custom-problem')).toHaveCount(0);
    };
    await agree();
    await tv.reload();
    await agree();
  };
  await expect(summary).toHaveText('4 players: 2 pairs · 36 rounds');
  await expect(start).toBeEnabled();
  await gate(tv);
  const selectAll = async () => {
    await input.click();
    await input.press('ControlOrMeta+a');
  };
  return { tv, input, start, summary, saved, selectAll };
}

test('retyping the saved length at full speed keeps it, through to the match itself', async ({ game }) => {
  const { tv, input, start, saved, selectAll } = await lobby(game);
  await selectAll();
  await tv.keyboard.type('36');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('36');
  await expect(start).toBeEnabled();
  await saved(36);
  await game.toRoundOne();
  await expect(tv.getByTestId('round')).toHaveText('Round 1 of 36');
});

test('replacing, deleting and pasting at full speed all end on the last thing entered', async ({ game }) => {
  const { tv, input, saved, selectAll } = await lobby(game);
  await selectAll();
  await tv.keyboard.type('37');
  await tv.keyboard.press('Backspace');
  await tv.keyboard.type('6');
  await expect(input).toBeFocused();
  await saved(36);

  await selectAll();
  await tv.keyboard.type('58');
  await selectAll();
  await tv.keyboard.type('12');
  await expect(input).toBeFocused();
  await saved(12);

  // A paste arrives as one change, here straight after a keystroke that has already gone to be saved.
  await selectAll();
  await tv.keyboard.type('4');
  await selectAll();
  await tv.keyboard.insertText('12');
  await saved(12);
});

for (const [keys, rounds] of [
  [['3', '6'], 36],
  [['3', '7', 'Backspace', '6'], 36],
  [['5', '8'], 58],
] as const) {
  test(`held: a save that lands after ${keys.join(', ')} was typed does not undo it`, async ({ game }) => {
    const { tv, input, start, summary, saved, selectAll } = await lobby(game);
    await set(tv, { holdSaves: true });
    await selectAll();
    for (const key of keys) await tv.keyboard.press(key);
    await expect(input).toHaveValue(String(rounds));
    // The first key's save is still on its way, so whatever the box says is not settled yet.
    expect(await waiting(tv, 'saves')).toBe(1);
    await expect(start).toBeDisabled();
    await expect(summary).toContainText('Saving');
    await expect(summary).toContainText('36 rounds');
    // The cursor is where the host left it.
    await expect(input).toBeFocused();
    await release(tv, 'saves');
    await expect(input).toBeFocused();
    await saved(rounds);
  });
}

test('held: the reply to a save is not mistaken for the update that follows it', async ({ game }) => {
  const { tv, input, start, summary, saved, selectAll } = await lobby(game);
  // Replies come back at once, but the TV still shows the old 36 rounds when the host retypes them.
  await set(tv, { holdUpdates: true });
  await selectAll();
  await tv.keyboard.press('3');
  await expect.poll(() => waiting(tv, 'updates')).toBe(1);
  await tv.keyboard.press('6');
  // Both saves are answered, and the TV has been told about neither. It can't know that they agree yet.
  await expect.poll(() => waiting(tv, 'updates')).toBe(2);
  await expect(input).toHaveValue('36');
  await expect(start).toBeDisabled();
  await expect(summary).toContainText('Saving');
  await release(tv, 'updates');
  await saved(36);
});

test('held: a key that lands in the instant an earlier save is confirmed is not dropped', async ({ game }) => {
  const { tv, input, saved, selectAll } = await lobby(game);
  await set(tv, { holdUpdates: true });
  await selectAll();
  await tv.keyboard.press('3');
  await expect.poll(() => waiting(tv, 'updates')).toBe(1);
  // Observers run straight after the screen changes, before anything React does in response to that change.
  await tv.evaluate(() => {
    const box = document.querySelector<HTMLInputElement>('[data-testid="custom-rounds"]')!;
    const observer = new MutationObserver(() => {
      observer.disconnect();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, '36');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    observer.observe(document.querySelector('[data-testid="match-summary"]')!, { subtree: true, childList: true, characterData: true });
  });
  await release(tv, 'updates');
  await expect(input).toHaveValue('36');
  await saved(36);
});

test('held: a preset chosen while a custom length is being saved wins', async ({ game }) => {
  const { tv, start, saved, selectAll } = await lobby(game);
  await set(tv, { holdSaves: true });
  await selectAll();
  await tv.keyboard.type('25');
  expect(await waiting(tv, 'saves')).toBe(1);
  await tv.getByTestId('length-test').click({ timeout: 2000 });
  await expect(tv.getByTestId('length-test')).toBeChecked();
  await expect(start).toBeDisabled();
  await release(tv, 'saves');
  await saved(10, 'test');

  // The same with something in the box that could never be saved.
  await gate(tv);
  await set(tv, { holdSaves: true });
  await selectAll();
  await tv.keyboard.type('101');
  await expect(tv.getByTestId('custom-problem')).toHaveText('The longest match is 100 rounds.');
  await tv.getByTestId('length-reference').click({ timeout: 2000 });
  await expect(tv.getByTestId('custom-problem')).toHaveCount(0);
  await expect(start).toBeDisabled();
  await release(tv, 'saves');
  await saved(40, 'reference');
});

test('held: an invalid length blocks the draw even as an earlier save lands, and correcting it is enough', async ({ game }) => {
  const { tv, input, start, summary, saved, selectAll } = await lobby(game);
  await set(tv, { holdSaves: true });
  await selectAll();
  await tv.keyboard.type('360');
  await expect(tv.getByTestId('custom-problem')).toHaveText('The longest match is 100 rounds.');
  await release(tv, 'saves');
  // 3 was saved on the way. The box keeps what the host typed, and the draw stays blocked.
  await expect(summary).toContainText('3 rounds');
  await expect(summary).toContainText('Fix the custom length');
  await expect(input).toHaveValue('360');
  await expect(start).toBeDisabled();
  await tv.keyboard.press('Backspace');
  await saved(36);
});

test('a save that fails stays visible, blocks the draw, and is mended by trying again', async ({ game }) => {
  const { tv, input, start, summary, saved, selectAll } = await lobby(game);
  // Refuse everything for now, as a full disk would. Nothing reaches the server.
  await tv.evaluate(() => {
    const { socket } = (window as unknown as { __game: { socket: { timeout: unknown } } }).__game;
    const w = window as unknown as { __mend: () => void };
    const real = socket.timeout;
    w.__mend = () => (socket.timeout = real);
    socket.timeout = () => ({ emit: (...args: unknown[]) => (args.at(-1) as Emit)(null, { ok: false, error: 'save_failed' }) });
  });
  await selectAll();
  await tv.keyboard.type('25');
  await expect(tv.getByTestId('custom-problem')).toContainText('not saved');
  await expect(tv.getByTestId('error')).toBeVisible();
  await expect(input).toHaveValue('25');
  await expect(summary).toContainText('36 rounds');
  await expect(start).toBeDisabled();
  await tv.evaluate(() => (window as unknown as { __mend: () => void }).__mend());
  // The same number again, typed over the one that failed.
  await tv.keyboard.press('Backspace');
  await tv.keyboard.press('5');
  await saved(25);
});

test('a save cut off by a lost connection leaves nothing half-saved', async ({ game }) => {
  const { tv, input, start, saved, selectAll } = await lobby(game);
  await set(tv, { holdSaves: true });
  await selectAll();
  await tv.keyboard.type('36');
  expect(await waiting(tv, 'saves')).toBe(1);
  // The first key reaches the server, and the connection drops before the TV hears about it.
  await tv.evaluate(() => {
    const w = window as unknown as { __held: Held; __game: { socket: { io: { engine: { close: () => void } } } } };
    w.__held.holdUpdates = true;
    w.__held.holdSaves = false;
    for (const go of w.__held.saves.splice(0)) go();
    w.__held.updates.length = 0;
    w.__game.socket.io.engine.close();
    w.__held.holdUpdates = false;
  });
  await expect(input).toHaveValue('36');
  await expect(tv.getByTestId('conn-status')).toHaveText('Connected');
  await expect(start).toBeEnabled();
  await saved(36);
});
