import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';
import { preview } from 'vite';

const server = process.env.GAME_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 4297 } });
const url = process.env.GAME_URL ?? server.resolvedUrls.local[0];
const failures = [];
const mobile = process.env.WEBKIT === '1';
const browser = await (mobile ? webkit : chromium).launch();
const capture = !!process.env.CAPTURE;
const view = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
if (capture) await mkdir('docs/images', { recursive: true });
async function play(race) {
  const p = await browser.newPage({ viewport: view, isMobile: mobile, hasTouch: mobile, reducedMotion: process.env.STILL ? 'reduce' : 'no-preference' });
  if (url.startsWith('file:')) await p.context().setOffline(true);
  p.setDefaultTimeout(4500);
  p.on('pageerror', (err) => failures.push(err.message));
  p.on('response', (res) => {
    if (res.status() >= 400) failures.push(res.status() + ' ' + res.url());
  });
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('ashen:v1:run')));
  const button = (k) => p.locator('[data-do="' + k + '"]').first();
  const hit = async (k) => {
    const btn = button(k);
    await (mobile ? btn.tap() : btn.click());
  };
  const shot = async (k) => {
    if (!capture || mobile || race !== 'HUMAN') return;
    await p.waitForTimeout(250);
    await p.screenshot({ path: 'docs/images/' + k + '.jpg', quality: 92 });
  };
  const cell = async (x, y) => {
    const box = await p.locator('canvas').boundingBox(),
      d = Math.min(box.width / 35, box.height / 20);
    return [box.x + box.width / 2 + d * (x - 17), box.y + box.height / 2 + d * (y - 9.5)];
  };
  const pick = async (x, y) => {
    const xy = await cell(x, y);
    if (mobile) await p.touchscreen.tap(...xy);
    else await p.mouse.click(...xy);
  };
  await p.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
  await p.evaluate(() => document.fonts.ready);
  await shot('title');
  await hit('sound');
  await hit('sound');
  await hit('guide-rules');
  await hit('guide-orcs');
  assert.equal(await p.locator('.entry').count(), 5);
  await hit('close');
  await hit('new');
  await hit('race-' + race);
  await hit('diff-pilgrim');
  await hit('start');
  await p.waitForTimeout(200);
  await shot('deployment');
  const start = await read();
  const boundsOk = await p.locator('button:visible').evaluateAll((nodes) =>
    nodes.every((b) => {
      const r = b.getBoundingClientRect();
      return (
        r.width > 0 &&
        r.height > 0 &&
        r.left >= -1 &&
        r.top >= -1 &&
        r.right <= innerWidth + 1 &&
        r.bottom <= innerHeight + 1
      );
    })
  );
  assert(boundsOk, 'Clipped formation controls');
  assert.equal(start.rules.race, race);
  assert.equal(start.state.turn, 1);
  assert.equal(await p.locator('.recruit').count(), 6);
  await hit('loan');
  assert.equal((await read()).state.gold, start.state.gold + 2);
  await hit('undo');
  await hit('slot');
  await hit('undo');
  assert.deepEqual(await read(), start);
  await hit('card-0');
  await pick(10, 9);
  assert.deepEqual(await read(), start);
  await pick(6, 13);
  assert.equal((await read()).state.placementsUsedThisTurn, 1);
  await hit('undo');
  if (race === 'HUMAN' && !mobile) {
    const card = await button('card-0').boundingBox();
    await p.mouse.move(card.x + 12, card.y + 14);
    await p.mouse.down();
    await p.mouse.move(...(await cell(9, 14)), { steps: 12 });
    await p.mouse.up();
    assert((await read()).state.deployments.some((d) => d.x === 9 && d.y === 14));
    await hit('undo');
    await p.mouse.move(...(await cell(17, 13)));
    await p.mouse.down();
    await p.mouse.move(...(await cell(19, 14)), { steps: 8 });
    await p.mouse.up();
    assert((await read()).state.deployments.some((d) => d.x === 19 && d.y === 14));
    await hit('undo');
    await p.keyboard.press('1');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Enter');
    assert.equal((await read()).state.gold, start.state.gold - 1);
    await p.keyboard.press('z');
  }
  await hit('card-4');
  await pick(8, 17);
  assert.equal((await read()).state.buildings.filter((b) => b.team === 'PLAYER').length, 1);
  assert.equal((await read()).state.placementsUsedThisTurn, 0);
  await hit('undo');
  await hit('auto');
  const plan = await read();
  await hit('menu');
  await hit('home');
  await hit('watch');
  await hit('pause');
  await hit('home');
  assert.deepEqual(await read(), plan);
  await hit('daily');
  await hit('close');
  assert.deepEqual(await read(), plan);
  await p.reload({ waitUntil: 'networkidle', timeout: 30000 });
  await hit('resume');
  assert.deepEqual(await read(), plan);
  await hit('fight');
  await hit('pause');
  const time = await p.locator('.timer').innerText();
  await p.waitForTimeout(250);
  assert.equal(await p.locator('.timer').innerText(), time);
  await hit('in');
  await hit('fit');
  await hit('track');
  await hit('speed-2');
  await hit('speed-4');
  await hit('pause');
  await p.waitForSelector('dialog[open] .report', { timeout: 25000 });
  const result = await read();
  assert.equal(result.state.turn, 2);
  await hit('replay');
  assert.equal(await p.locator('.paused').isVisible(), true);
  const cuts = p.locator('.shots button');
  const total = await cuts.count();
  assert(total > 0 && total <= 3);
  for (let i = 0; i < total; i++) {
    await hit('cut-' + i);
    assert.equal(await cuts.nth(i).getAttribute('aria-pressed'), 'true');
    assert.match(await p.locator('.shot-detail').innerText(), /HP/);
    const stamp = await cuts.nth(i).locator('time').textContent();
    assert.equal(await p.locator('.timer').textContent(), stamp);
    assert.equal(await p.locator('.paused').isVisible(), true);
    const box = await cuts.nth(i).boundingBox();
    assert(box && box.x >= 0 && box.x + box.width <= view.width && box.y + box.height <= view.height);
    assert.deepEqual(await read(), result);
  }
  if (process.env.REPLAY_CAPTURE) {
    await p.waitForTimeout(150);
    await p.screenshot({path: process.env.REPLAY_CAPTURE + '/ashen-' + (mobile ? 'phone-' : 'large-') + race + '.jpg', quality: 93});
  }
  await p.keyboard.press(']');
  assert.equal(await cuts.first().getAttribute('aria-pressed'), 'true');
  await p.keyboard.press('[');
  assert.equal(await cuts.last().getAttribute('aria-pressed'), 'true');
  await hit('pause');
  await hit('cut-0');
  await p.locator('input[type=range]').evaluate((slider) => {
    slider.value = Math.floor(Number(slider.max) * 0.44);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal(await p.locator('.shots [aria-pressed="true"]').count(), 0);
  await hit('skip');
  assert.equal(await cuts.count(), 0);
  assert.deepEqual(await read(), result);
  await hit('next');
  await shot('oaths');
  await p.reload({ waitUntil: 'networkidle', timeout: 30000 });
  await hit('resume');
  assert.equal(await p.locator('.gift').count(), 3);
  await hit('oath-' + result.choices[0]);
  assert.equal((await read()).gifts.length, 1);
  if (!mobile) {
    await hit('history');
    await hit('close');
  }
  let round = 2;
  for (; round <= 13; round++) {
    if ((await button('promote').isVisible()) && (await button('promote').isEnabled())) await hit('promote');
    for (let i = 0; i < 3 && (await button('auto').isEnabled()); i++) await hit('auto');
    await hit('fight');
    if (capture && !mobile && race === 'HUMAN' && round === 3) {
      await hit('speed-1');
      await p.waitForTimeout(1630);
      await shot('battle');
    }
    if (!(await p.locator('dialog[open]').count())) await hit('skip');
    if (round === 3) await shot('report');
    if (await button('again').isVisible()) break;
    await hit('next');
    if (await p.locator('.gift').count()) await p.locator('.gift').first().click();
  }
  assert(round <= 13);
  assert.equal(await read(), null);
  const fame = () => p.evaluate(() => JSON.parse(localStorage.getItem('ashen:v1:fame')));
  assert.equal((await fame()).games, 1);
  await hit('replay');
  await hit('skip');
  assert.equal((await fame()).games, 1);
  await hit('again');
  assert.equal((await read()).rules.seed, start.rules.seed);
  await p.close();
  console.log(
    '[pass]',
    race,
    round,
    'rounds · formation, economy, saves, spectator, speed controls, replay, oaths and rematch'
  );
}
async function daily() {
  const p = await browser.newPage({ viewport: view });
  p.setDefaultTimeout(4500);
  p.on('pageerror', (e) => failures.push(e.message));
  await p.goto(url + '#v1-ORC-veteran-413', { waitUntil: 'networkidle', timeout: 30000 });
  await p.locator('[data-do=accept]').click();
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('ashen:v1:run')));
  assert.deepEqual((await read()).rules, { race: 'ORC', difficulty: 'veteran', seed: 413 });
  await p.evaluate(() => localStorage.setItem('ashen:v1:run', '{"broken":true}'));
  await p.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
  await p.reload({ waitUntil: 'networkidle', timeout: 30000 });
  assert.equal(await p.locator('[data-do=resume]').count(), 0);
  await p.locator('[data-do=daily]').click();
  const run = await read();
  assert(run.rules.daily);
  await p.reload({ waitUntil: 'networkidle', timeout: 30000 });
  await p.locator('[data-do=daily]').click();
  assert.deepEqual(await read(), run);
  await p.close();
  console.log('[pass] share link, corrupted save handling and daily resume');
}
try {
  await play('HUMAN');
  await play('ORC');
  await daily();
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
  if (server) await server.close();
}
