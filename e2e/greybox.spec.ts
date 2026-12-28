import { expect, type Page } from '@playwright/test';
import { exitsFrom, initialBoard, LEVERS } from '../src/shared/board';
import { test } from './greybox.helpers';

const NAMES = ['Ana', 'Ben', 'Cy', 'Dot', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'];

/** Every team's row shows in full, without scrolling. */
const expectAllScores = async (tv: Page) =>
  expect(await tv.getByTestId('scores').evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);

/** Every button, and everything marked important, is on screen, uncovered and not cut off. */
async function expectReadable(page: Page, testIds: string[], minFont: number) {
  for (const id of testIds) {
    const problem = await page.getByTestId(id).first().evaluate((el, min) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) return `off screen: ${JSON.stringify(r)}`;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!top || !(el.contains(top) || top.contains(el))) return `covered by ${top?.outerHTML.slice(0, 80)}`;
      const size = parseFloat(getComputedStyle(el).fontSize);
      return size < min ? `text is ${size}px` : null;
    }, minFont);
    expect(problem, `${id} at ${JSON.stringify(page.viewportSize())}`).toBeNull();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test('four phones join, form two pairs on the wheel, roll for order and play three rounds', async ({ game }) => {
  const tv = await game.openTv();
  await expect(tv.locator('.gb-join img')).toHaveAttribute('src', /^data:image\/png/);
  await expect(tv.getByTestId('join-url')).toHaveText(new RegExp(`^${game.url}/play/[A-Z]{4}$`));
  await expect(tv.getByTestId('start-draw')).toBeDisabled();
  await game.join(['Ana', 'Ben', 'Cy']);

  // Duplicate and blank names.
  const { page: late, ctx } = await game.openPhone();
  await late.getByTestId('name-input').fill('   ');
  await expect(late.getByTestId('name-save')).toBeDisabled();
  await late.getByTestId('name-input').fill('ana');
  await late.getByTestId('name-save').click();
  await expect(late.getByTestId('name-error')).toBeVisible();
  await late.getByTestId('name-input').fill('Dan');
  await late.getByTestId('name-save').click();
  await expect(late.getByTestId('me-name')).toHaveText('Dan');
  await late.getByTestId('rename').click();
  await late.getByTestId('name-input').fill('Dot');
  await late.getByTestId('name-save').click();
  await expect(late.getByTestId('me-name')).toHaveText('Dot');
  game.phones.push({ name: 'Dot', page: late, ctx });

  await expect(tv.getByTestId('match-summary')).toHaveText('4 players: 2 pairs · 58 rounds');
  await tv.getByTestId('length-slower').click();
  await expect(tv.getByTestId('match-summary')).toContainText('52 rounds');
  await tv.getByTestId('length-test').click();
  await expect(tv.getByTestId('match-summary')).toContainText('10 rounds');

  await game.spinAll();
  await expect(tv.locator('.gb-team p')).toHaveCount(4);
  const teams = await tv.locator('.gb-team').allInnerTexts();
  for (const p of game.phones) {
    expect(teams.filter((t) => t.includes(p.name))).toHaveLength(1);
    await expect(p.page.getByTestId('my-team')).toHaveText(/^You're on (Red|Blue)!$/);
  }
  await game.phone('Ana').getByTestId('rename-team').click();
  await game.phone('Ana').getByTestId('name-input').fill('Lava Llamas');
  await game.phone('Ana').getByTestId('name-save').click();
  await expect(tv.locator('.gb-team', { hasText: 'Lava Llamas' })).toContainText('Ana');

  await game.readyAll();
  await game.rollOpening();
  const [first] = await tv.getByTestId('turn-order').locator('.gb-who').allInnerTexts();
  const firstPlayer = first.split(',')[0];
  await expect(game.phone(firstPlayer).getByTestId('my-order')).toContainText('goes 1st');
  await tv.getByTestId('start-rounds').click();
  expect(await game.active()).toBe(firstPlayer);

  const seen: string[] = [];
  for (let round = 1; round <= 3; round++) {
    await expect(tv.getByTestId('round')).toHaveText(`Round ${round} of 10`);
    for (let turn = 0; turn < 2; turn++) {
      const name = await game.active();
      seen.push(name);
      // Only the active phone can act.
      for (const p of game.phones) await expect(p.page.getByTestId('roll')).toHaveCount(p.name === name ? 1 : 0);
      await game.turn();
    }
    // The TV and every phone agree on the public scores.
    const scores = await tv.getByTestId('scores').locator('li h3').allInnerTexts();
    for (const p of game.phones) {
      const mine = (await p.page.getByTestId('my-stats').innerText()).match(/★ (\d+) · (\d+) coins/)!;
      const team = (await p.page.locator('.gb-my-team').innerText()).split(' with ')[0].trim();
      const row = scores.find((x) => x.includes(team))!;
      expect(row).toContain(`★ ${mine[1]}`);
      expect(row).toContain(`${mine[2]} coins`);
    }
    await tv.getByTestId('finish-round').click();
  }
  // Teammates alternate, so everyone has had a turn after two rounds.
  expect(new Set(seen.slice(0, 4)).size).toBe(4);
  expect([seen[4], seen[5]]).toEqual([seen[0], seen[1]]);
});

test('the wheel keeps its result hidden until it stops, and the pawn walks its whole path', async ({ game }) => {
  game.reducedMotion = 'no-preference';
  const tv = await game.openTv();
  await game.join(['Ana', 'Ben', 'Cy']);
  await tv.getByTestId('start-draw').click();
  for (const left of [2, 1, 0]) {
    await tv.getByTestId('spin').click();
    await expect(tv.getByTestId('spin-result')).toHaveText('Spinning…');
    await expect(tv.locator('.gb-empty')).toHaveCount(left + 1);
    await expect(tv.locator('.gb-empty')).toHaveCount(left, { timeout: 8000 });
    await expect(tv.getByTestId('spin-result')).toContainText(' joins ');
  }
  await game.readyAll();
  await game.rollOpening();
  await tv.getByTestId('start-rounds').click();
  const page = game.phone(await game.active());
  const pawn = tv.locator('.gbb-pawn.active');
  const id = (await pawn.getAttribute('data-testid'))!;
  await tv.evaluate((testId) => {
    const seen = ((window as unknown as { seen: string[] }).seen = ['start']);
    new MutationObserver(() => {
      const at = document.querySelector(`[data-testid="${testId}"]`)!.getAttribute('data-space')!;
      if (at !== seen.at(-1)) seen.push(at);
    }).observe(document.querySelector('[data-testid=board]')!, { subtree: true, childList: true, attributeFilter: ['data-space'] });
  }, id);
  const view = () => tv.getByTestId('board').getAttribute('viewBox');
  const overview = '0.0 0.0 1600.0 900.0';
  await expect.poll(view).toBe(overview);
  await page.getByTestId('roll').click();
  await expect(tv.getByTestId('headline')).toHaveText(/ rolled \d$/);
  const roll = Number((await tv.getByTestId('headline').textContent())!.at(-1));
  // The camera leaves the overview to follow the pawn.
  await expect.poll(view).not.toBe(overview);
  for (;;) {
    const route = page.getByTestId('route-choice');
    const lever = page.getByTestId('lever-choice');
    const end = page.getByTestId('end-turn');
    await expect(end.or(route).or(lever)).toBeVisible({ timeout: 15_000 });
    if (await end.isVisible()) break;
    if (await lever.isVisible()) await page.getByTestId('leave').click();
    // The phone only asks once the TV shows the pawn standing at the fork, with its roads marked.
    else {
      await expect(tv.getByTestId('route-2')).toBeVisible();
      await page.getByTestId('way-2').click();
    }
    await expect(route.or(lever)).toBeHidden();
  }
  const walked = await tv.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(walked).toHaveLength(roll + 1);
  walked.slice(1).forEach((to, i) => expect(exitsFrom(initialBoard(), walked[i])).toContain(to));
  await expect.poll(view).toBe(overview);
});

test('a dropped phone gets its seat back, and the host can roll for it or wait', async ({ game }) => {
  const tv = await game.openTv();
  await game.join(['Ana', 'Ben', 'Cy', 'Dot']);
  await game.toRoundOne();
  const name = await game.active();
  const phone = game.phones.find((p) => p.name === name)!;
  await phone.page.goto('about:blank');
  await expect(tv.getByTestId('missing')).toContainText(`${name}'s phone is disconnected.`);
  await expect(tv.getByTestId('headline')).toHaveText(`${name} to roll`);

  // Reopening the page returns to the same seat, with the turn still waiting.
  await phone.page.goto((await rejoinUrl(tv))!);
  await expect(phone.page.getByTestId('me-name')).toHaveText(name);
  await expect(tv.getByTestId('missing')).toBeHidden();
  await expect(phone.page.getByTestId('roll')).toBeVisible();

  await phone.page.goto('about:blank');
  await tv.getByTestId(`roll-for-${name}`).click();
  await expect(tv.getByTestId('headline')).not.toHaveText(`${name} to roll`);

  // Someone who isn't in the match can't take a seat.
  const { page: stranger } = await game.openPhoneAt(await rejoinUrl(tv));
  await expect(stranger.getByText('Match in progress')).toBeVisible();
});

async function rejoinUrl(tv: Page): Promise<string> {
  await tv.getByTestId('phones-toggle').click();
  const url = await tv.getByTestId('phones-panel').locator('.gb-url').textContent();
  await tv.getByTestId('phones-toggle').click();
  return url!;
}

test('the server can crash during the wheel, the opening rolls and a star choice without changing anything', async ({ game }) => {
  const tv = await game.openTv();
  await game.join(['Ana', 'Ben', 'Cy', 'Dot']);
  await tv.getByTestId('length-reference').click();
  await expect(tv.getByTestId('match-summary')).toContainText('40 rounds');

  const crash = async (where: string) => {
    await game.kill();
    await expect(game.phones[0].page.getByText('your seat is safe')).toBeVisible();
    await game.start();
    await expect(tv.getByTestId('paused')).toContainText(where, { timeout: 20_000 });
    await expect(tv.getByTestId('reconnected')).toHaveText('Every phone is connected.', { timeout: 20_000 });
    await tv.getByTestId('resume').click();
    await expect(tv.getByTestId('paused')).toBeHidden();
  };

  await tv.getByTestId('start-draw').click();
  await tv.getByTestId('spin').click();
  await expect(tv.locator('.gb-empty')).toHaveCount(3);
  await tv.getByTestId('spin').click();
  await expect(tv.locator('.gb-empty')).toHaveCount(2);
  const drawn = await tv.locator('.gb-team').allInnerTexts();
  await crash('Team draw, 2 of 4 placed');
  expect(await tv.locator('.gb-team').allInnerTexts()).toEqual(drawn);
  for (const left of [1, 0]) {
    await tv.getByTestId('spin').click();
    await expect(tv.locator('.gb-empty')).toHaveCount(left);
  }

  await game.readyAll();
  await game.phones[0].page.getByTestId('opening-roll').click();
  await expect(tv.locator('.gb-die.waiting')).toHaveCount(3);
  const dice = await tv.locator('.gb-teams-grid').innerText();
  await crash('Opening rolls');
  expect(await tv.locator('.gb-teams-grid').innerText()).toBe(dice);
  for (const p of game.phones.slice(1)) await p.page.getByTestId('opening-roll').click();
  await tv.getByTestId('start-rounds').click();

  const buyer = await game.playUntil('star');
  const scores = await tv.getByTestId('scores').innerText();
  await crash('deciding on the star');
  expect(await tv.getByTestId('scores').innerText()).toBe(scores);
  await game.phone(buyer).getByTestId('buy').click();
  await expect(tv.locator('.gb-scores li.active')).toContainText('★ 1');
  await expect(tv.getByTestId('price')).toHaveText('17');
});

test('a crash at a fork and at a lever brings back the same question', async ({ game }) => {
  const tv = await game.openTv();
  await game.join(['Ana', 'Ben', 'Cy', 'Dot']);
  await game.toRoundOne();
  for (const [kind, where] of [['route', 'choosing a road'], ['lever', 'deciding on a lever']] as const) {
    const name = await game.playUntil(kind, LEVERS.platform);
    const question = game.phone(name).getByTestId(`${kind}-choice`);
    const before = [await question.innerText(), await tv.getByTestId('steps-left').innerText(), await tv.getByTestId('scores').innerText()];
    await game.kill();
    await game.start();
    await expect(tv.getByTestId('paused')).toContainText(where, { timeout: 20_000 });
    await expect(tv.getByTestId('reconnected')).toHaveText('Every phone is connected.', { timeout: 20_000 });
    await tv.getByTestId('resume').click();
    await expect(tv.getByTestId('paused')).toBeHidden();
    expect([await question.innerText(), await tv.getByTestId('steps-left').innerText(), await tv.getByTestId('scores').innerText()]).toEqual(before);
    if (kind === 'route') await (await game.road(game.phone(name), LEVERS.platform)).click();
    else {
      await game.phone(name).getByTestId('pull').click();
      await expect(tv.getByTestId('board')).toHaveAttribute('data-quarter', '1');
      await expect(tv.getByTestId('lever-platform')).toHaveAttribute('data-locked', 'true');
    }
    await expect(question).toBeHidden();
    // Finish this turn before looking for the next question.
    if (kind === 'route') await game.finishTurn(name);
  }
});

for (const kind of ['route', 'lever'] as const) {
  const [about, first] = kind === 'route' ? ['The road decision', 'way-1'] : ['The lever decision', 'pull'];

  test(`a missing player's ${kind} decision waits, until the host lets a teammate answer that one`, async ({ game }) => {
    const tv = await game.openTv();
    await game.join(['Ana', 'Ben', 'Cy', 'Dot']);
    await game.toRoundOne();
    const name = await game.playUntil(kind, LEVERS.platform);
    const gone = game.phone(name);
    const url = gone.url();
    await gone.goto('about:blank');
    await expect(tv.getByTestId('missing')).toContainText(`${about} will wait for ${name}. You can also let a teammate answer this one.`);
    const question = `${kind}-choice`;
    const mate = (await tv.getByTestId('let-teammate').textContent())!.replace(/^Let (.*) answer$/, '$1');
    for (const p of game.phones) if (p.name !== name) await expect(p.page.getByTestId(question)).toHaveCount(0);

    // Coming back takes the decision back, even after the host allowed a teammate.
    await tv.getByTestId('let-teammate').click();
    await expect(game.phone(mate).getByTestId(question)).toContainText(`Decide for ${name}`);
    await expect(tv.getByTestId('missing')).toContainText(`${mate} can answer this one for them now.`);
    await gone.goto(url);
    await expect(gone.getByTestId(question)).toBeVisible();
    await expect(game.phone(mate).getByTestId(question)).toHaveCount(0);
    await expect(tv.getByTestId('missing')).toBeHidden();

    // Gone again: it takes a new permission, and only the teammate's phone asks.
    await gone.goto('about:blank');
    await expect(tv.getByTestId('let-teammate')).toBeVisible();
    await expect(game.phone(mate).getByTestId(question)).toHaveCount(0);
    await tv.getByTestId('let-teammate').click();
    await expect(game.phone(mate).getByTestId(question)).toBeVisible();
    for (const p of game.phones) if (p.name !== name && p.name !== mate) await expect(p.page.getByTestId(question)).toHaveCount(0);
    await game.phone(mate).getByTestId(first).click();
    await expect(game.phone(mate).getByTestId(question)).toHaveCount(0);
    if (kind === 'lever') await expect(tv.getByTestId('board')).toHaveAttribute('data-quarter', '1');
    // Whatever comes next in this turn is the missing player's again.
    await expect(tv.getByTestId('headline')).toHaveText(new RegExp(`^${name}(:| is done)|to roll$`), { timeout: 10_000 });
    for (const p of game.phones) if (p.name !== name) for (const id of ['star-choice', 'lever-choice', 'route-choice']) await expect(p.page.getByTestId(id)).toHaveCount(0);
  });
}

test('a teammate can answer a star choice once the host allows it', async ({ game }) => {
  const tv = await game.openTv();
  await game.join(['Ana', 'Ben', 'Cy', 'Dot']);
  await tv.getByTestId('length-reference').click();
  await game.toRoundOne();
  const buyer = await game.playUntil('star');
  await game.phone(buyer).goto('about:blank');
  await expect(tv.getByTestId('missing')).toContainText('The star decision will wait');
  const label = (await tv.getByTestId('let-teammate').textContent())!;
  const mate = label.replace(/^Let (.*) answer$/, '$1');
  await expect(game.phone(mate).getByTestId('star-choice')).toHaveCount(0);
  await tv.getByTestId('let-teammate').click();
  await expect(game.phone(mate).getByTestId('star-choice')).toContainText(`Decide for ${buyer}`);
  await game.phone(mate).getByTestId('buy').click();
  await expect(tv.locator('.gb-scores li.active')).toContainText('★ 1');
});

test('a match with a solo player reaches the standings, survives a TV refresh, and a new room closes the old one', async ({ game }) => {
  const tv = await game.openTv();
  await game.join(['Ana', 'Ben', 'Cy']);
  await tv.getByTestId('custom-rounds').fill('2');
  await expect(tv.getByTestId('match-summary')).toHaveText('3 players: 1 pair and 1 solo player · 2 rounds');
  await game.toRoundOne();
  await tv.getByTestId('pause').click();
  await expect(game.phones[0].page.getByTestId('paused')).toHaveText('Paused by the host');
  await expect(game.phone((await game.active()))!.getByTestId('roll')).toHaveCount(0);
  await tv.getByTestId('resume').click();

  const soloTurns: string[] = [];
  for (let round = 1; round <= 2; round++) {
    for (let i = 0; i < 2; i++) {
      soloTurns.push(await game.active());
      await game.turn();
    }
    await tv.reload();
    await expect(tv.getByTestId('round')).toHaveText(`Round ${round} of 2`);
    await expect(tv.getByTestId('game-result')).toContainText('Simulated result');
    await expect(tv.getByTestId('game-result')).toContainText(round === 2 ? '+6 coins' : '+4 coins');
    await tv.getByTestId('finish-round').click();
  }
  // The solo player took one turn in each round.
  expect(Math.max(...['Ana', 'Ben', 'Cy'].map((n) => soloTurns.filter((x) => x === n).length))).toBe(2);
  await expect(tv.getByTestId('standings').locator('li')).toHaveCount(2);
  for (const p of game.phones) await expect(p.page.getByTestId('my-place')).toContainText('Your team finished');
  await tv.getByTestId('new-room').click();
  await tv.getByTestId('new-room').click();
  await expect(tv.getByTestId('join-url')).toBeVisible();
  for (const p of game.phones) await expect(p.page.getByText('This room has closed')).toBeVisible();
});

test('a custom length must be valid and saved before the draw, and a preset always gets the host unstuck', async ({ game }) => {
  const tv = await game.openTv();
  await game.join(['Ana', 'Ben', 'Cy', 'Dot']);
  const input = tv.getByTestId('custom-rounds');
  const problem = tv.getByTestId('custom-problem');
  const start = tv.getByTestId('start-draw');
  const summary = tv.getByTestId('match-summary');
  await expect(tv.getByTestId('custom-range')).toHaveText('From 1 to 100');

  await input.fill('25');
  await expect(summary).toContainText('25 rounds');
  await expect(start).toBeEnabled();

  for (const [text, message] of [
    ['', 'Enter a number from 1 to 100.'],
    ['0', 'The shortest match is 1 round.'],
    ['-5', 'The shortest match is 1 round.'],
    ['2.5', 'Use a whole number from 1 to 100.'],
    ['101', 'The longest match is 100 rounds.'],
    ['99999999999999999999999', 'The longest match is 100 rounds.'],
  ]) {
    await input.fill(text);
    await expect(problem).toHaveText(message);
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(tv.getByTestId('length-custom')).toBeChecked();
    await expect(start).toBeDisabled();
    // The summary stays with what the server has, and says the box isn't part of it.
    await expect(summary).toContainText('25 rounds');
    await expect(summary).toContainText('Fix the custom length');
  }
  await expectReadable(tv, ['custom-problem', 'start-draw', 'match-summary'], 13);

  // Correcting it is enough.
  await input.fill('100');
  await expect(summary).toHaveText('4 players: 2 pairs · 100 rounds');
  await expect(problem).toHaveCount(0);
  await expect(start).toBeEnabled();

  // So is any preset, including the one already saved.
  await input.fill('500');
  await expect(start).toBeDisabled();
  await tv.getByTestId('length-test').click();
  await expect(summary).toHaveText('4 players: 2 pairs · 10 rounds');
  await input.fill('');
  await expect(tv.getByTestId('length-custom')).toBeChecked();
  await expect(start).toBeDisabled();
  await tv.getByTestId('length-test').click();
  await expect(tv.getByTestId('length-test')).toBeChecked();
  await expect(input).toHaveValue('100');
  await expect(start).toBeEnabled();
  await tv.getByTestId('length-custom').click();
  await expect(summary).toContainText('100 rounds');

  // Typing fast, one key at a time, loses nothing and keeps the cursor in the box.
  await input.click();
  await input.press('ControlOrMeta+a');
  await tv.keyboard.type('37');
  await tv.keyboard.press('Backspace');
  await tv.keyboard.type('6');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('36');
  await expect(summary).toHaveText('4 players: 2 pairs · 36 rounds');

  await tv.reload();
  await expect(input).toHaveValue('36');
  await expect(start).toBeEnabled();
  await start.click();
  await expect(tv.locator('.gb-draw footer')).toContainText('36 rounds.');
});

test('a custom length the game could not save blocks the draw until the host changes it', async ({ game }) => {
  const tv = await game.openTv();
  await game.join(['Ana', 'Ben', 'Cy']);
  const start = tv.getByTestId('start-draw');
  await expect(start).toBeEnabled();
  // Answer the next settings change with a refusal, as a full disk would. Nothing reaches the server.
  await tv.evaluate(() => {
    const { socket } = (window as unknown as { __game: { socket: { timeout: (ms: number) => { emit: (...a: unknown[]) => void } } } }).__game;
    const real = socket.timeout.bind(socket);
    socket.timeout = () => ({
      emit: (...args: unknown[]) => {
        socket.timeout = real;
        (args.at(-1) as (e: unknown, r: object) => void)(null, { ok: false, error: 'save_failed' });
      },
    });
  });
  await tv.getByTestId('custom-rounds').fill('30');
  await expect(tv.getByTestId('custom-problem')).toContainText('not saved');
  await expect(start).toBeDisabled();
  await expect(tv.getByTestId('match-summary')).toContainText('58 rounds');
  await tv.getByTestId('custom-rounds').fill('31');
  await expect(tv.getByTestId('match-summary')).toHaveText('3 players: 1 pair and 1 solo player · 31 rounds');
  await expect(start).toBeEnabled();
});

test('connection check, motion result and removing a player', async ({ game }) => {
  const tv = await game.openTv();
  await game.join(['Ana', 'Ben', 'Cy']);
  await tv.getByTestId('check-phones').click();
  await expect(tv.getByTestId('check-result')).toContainText('Checking');
  await expect(tv.getByTestId('check-result')).toContainText('Check passed for 3 phones.', { timeout: 15_000 });

  for (const p of game.phones) await p.ctx.grantPermissions(['accelerometer', 'gyroscope']);
  // This browser has no sensor, which is the same path as a phone that sends nothing.
  const ana = game.phone('Ana');
  await ana.getByTestId('motion-start').click();
  await expect(ana.getByTestId('motion-check')).toHaveAttribute('data-result', 'none', { timeout: 10_000 });
  for (let i = 0; i < 5; i++) await ana.getByTestId('motion-tap').click();
  await expect(ana.getByText('Your phone is ready.')).toBeVisible();
  await expect(tv.getByTestId('player-Ana')).toContainText('no motion');

  // A fake sensor: shaking fills the bar. A few extra, as the first may come before the permission answer.
  const ben = game.phone('Ben');
  await ben.getByTestId('motion-start').click();
  await ben.evaluate(async () => {
    for (let i = 0; i < 8; i++) {
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x: 30, y: 0, z: 0 } }));
      await new Promise((r) => setTimeout(r, 300));
    }
  });
  await expect(ben.getByTestId('motion-check')).toHaveAttribute('data-result', 'works');
  await expect(ben.getByText('Your phone is ready.')).toBeVisible();
  await expect(tv.getByTestId('player-Ben')).toContainText('motion works');

  // A declined permission still leaves the tap version.
  const cy = game.phone('Cy');
  await cy.evaluate(() => Object.assign(DeviceMotionEvent, { requestPermission: async () => 'denied' }));
  await cy.getByTestId('motion-start').click();
  await expect(cy.getByTestId('motion-check')).toHaveAttribute('data-result', 'denied');
  await expect(cy.getByTestId('motion-tap')).toBeVisible();

  await tv.getByTestId('remove-Cy').click();
  await expect(cy.getByText('You were removed')).toBeVisible();
  await cy.getByRole('button', { name: 'Join again' }).click();
  await cy.getByTestId('name-input').fill('Cy');
  await cy.getByTestId('name-save').click();
  await expect(cy.getByTestId('me-name')).toHaveText('Cy');
});

for (const { tv: size, phone, players, trio } of [
  { tv: { width: 1280, height: 720 }, phone: { width: 320, height: 568 }, players: 10, trio: false },
  { tv: { width: 1920, height: 1080 }, phone: { width: 430, height: 932 }, players: 7, trio: true },
]) {
  test(`everything important fits on a ${size.height}p TV and a ${phone.width}px phone with ${players} players`, async ({ game }, info) => {
    const tv = await game.openTv(size);
    await game.join(NAMES.slice(0, players), phone);
    if (trio) await tv.getByTestId('roster-trio').click();
    await tv.getByTestId('length-test').click();
    const { page } = game.phones[0];
    const shot = async (name: string) => {
      await tv.screenshot({ path: info.outputPath(`tv-${name}.png`) });
      await page.screenshot({ path: info.outputPath(`phone-${name}.png`) });
    };
    // Give the first connection readings time to arrive, as they take up space too.
    await expect(tv.getByTestId(`player-${NAMES[players - 1]}`)).toContainText('ms');
    await shot('1-lobby');
    await expectReadable(tv, ['join-url', 'start-draw', 'match-summary', `remove-${NAMES[players - 1]}`, 'check-phones', 'length-custom'], 13);
    await expectReadable(page, ['me-name', 'motion-start', 'rename'], 13);

    await game.spinAll();
    await shot('2-wheel');
    await expectReadable(tv, ['spin-result', 'start-intro', ...Array.from({ length: trio ? 3 : 5 }, (_, i) => `draw-team-${i}`)], 16);
    await expectReadable(page, ['my-team', 'rename-team'], 13);

    await tv.getByTestId('start-intro').click();
    await expect(tv.getByTestId('board')).toBeVisible();
    await shot('3-intro');
    await expectReadable(tv, ['board', 'ready-count', 'start-opening'], 16);
    // Every rule can be read at once, between the top line and the bottom one.
    const [top, bottom] = [(await tv.getByTestId('board').boundingBox())!.y, (await tv.locator('.gb-bar-bottom').boundingBox())!.y];
    const cards = await tv.getByTestId('intro-card').all();
    expect(cards.length).toBeGreaterThan(5);
    for (const card of cards) {
      const box = (await card.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(top - 16);
      expect(box.y + box.height).toBeLessThanOrEqual(bottom);
      expect(await card.locator('p').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
    }
    await expectReadable(page, ['ready'], 13);
    for (const p of game.phones) await p.page.getByTestId('ready').click();

    await expect(page.getByTestId('opening-roll')).toBeVisible();
    await shot('4-opening');
    await expectReadable(tv, ['opening-waiting', ...Array.from({ length: trio ? 3 : 5 }, (_, i) => `opening-team-${i}`)], 16);
    await expectReadable(page, ['opening-roll', 'my-dice'], 13);
    await game.rollOpening();
    await shot('5-order');
    await expectReadable(tv, ['turn-order', 'start-rounds'], 16);

    await tv.getByTestId('start-rounds').click();
    const name = await game.active();
    const active = game.phone(name);
    await shot('6-turn');
    await active.screenshot({ path: info.outputPath('phone-6-active.png') });
    await expectReadable(tv, ['board', 'round', 'headline', 'next-player', 'pause', ...Array.from({ length: trio ? 3 : 5 }, (_, i) => `score-${i}`)], 16);
    await expectReadable(active, ['roll', 'my-stats', 'me-name'], 13);

    const chooser = await game.playUntil('route');
    const choosing = game.phone(chooser);
    await tv.screenshot({ path: info.outputPath('tv-7-route.png') });
    await choosing.screenshot({ path: info.outputPath('phone-7-route.png') });
    await expectReadable(tv, ['board', 'headline', 'steps-left', 'race', ...Array.from({ length: trio ? 3 : 5 }, (_, i) => `score-${i}`)], 16);
    await expectReadable(choosing, ['way-1', 'way-2'], 13);
    await game.finishTurn(chooser);
    const puller = await game.playUntil('lever', LEVERS.platform);
    await tv.screenshot({ path: info.outputPath('tv-8-lever.png') });
    await game.phone(puller).screenshot({ path: info.outputPath('phone-8-lever.png') });
    const comparison = ['lever-preview', 'far-A', 'far-B', 'pull', 'leave'];
    await expectReadable(game.phone(puller), comparison, 13);

    // The same comparison on a teammate's phone, with a line saying whose decision it is.
    const url = game.phone(puller).url();
    await game.phone(puller).goto('about:blank');
    await expect(tv.getByTestId('let-teammate')).toBeVisible();
    await tv.screenshot({ path: info.outputPath('tv-8-missing.png') });
    await expectReadable(tv, ['board', 'headline', 'missing', 'let-teammate'], 16);
    await expectAllScores(tv);
    const mate = (await tv.getByTestId('let-teammate').textContent())!.match(/^Let (\w+)/)![1];
    await tv.getByTestId('let-teammate').click();
    await expect(game.phone(mate).getByTestId('lever-choice')).toContainText(`Decide for ${puller}`);
    await game.phone(mate).screenshot({ path: info.outputPath('phone-8-teammate.png') });
    await expectReadable(game.phone(mate), comparison, 13);
    await game.phone(puller).goto(url);
    await expect(game.phone(puller).getByTestId('lever-choice')).toBeVisible();
    await game.finishTurn(puller);

    if (await tv.getByTestId('finish-round').isVisible()) await tv.getByTestId('finish-round').click();
    const last = await game.active();
    await game.phone(last).goto('about:blank');
    await expect(tv.getByTestId('missing')).toBeVisible();
    await shot('9-missing');
    await expectReadable(tv, ['board', 'headline', 'missing', `roll-for-${last}`], 16);
    await expectAllScores(tv);
    const [board, notice] = await Promise.all(['board', 'missing'].map((id) => tv.getByTestId(id).boundingBox()));
    expect(notice!.y).toBeGreaterThanOrEqual(board!.y + board!.height);
  });
}
