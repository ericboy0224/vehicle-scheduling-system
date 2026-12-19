const { execFileSync } = require('child_process');
const path = require('path');
const { Guide } = require('./guide.js');
const api = require('./api.js');

const root = path.resolve(__dirname, '..', '..');

const node = (page, id) => page.locator('.box').filter({ hasText: new RegExp(`^\\s*${id}\\s*$`) });
const blockShape = (page, id) =>
  page.locator('g.block').filter({
    has: page.locator('text.label', {
      hasText: new RegExp(`^\\s*${id}\\s*$`),
    }),
  });
const block = (page, id) => blockShape(page, id).locator('rect.tag');
const mapTarget = (page, id) => (/^B/.test(id) ? block(page, id) : node(page, id));
const drawer = (page) => page.locator('app-service-drawer');
const save = (page) => drawer(page).getByRole('button', { name: 'Save', exact: true });

async function pathCount(r, page, n) {
  await r.until(
    async () =>
      (await page.locator('.section').first().innerText()).includes(`Path · ${n} node`) ||
      (await page.locator('.section').first().innerText()),
  );
}

async function buildPath(r, page, ids, start = 0) {
  for (let i = 0; i < ids.length; i++) {
    await r.click(mapTarget(page, ids[i]), page, { scroll: false, after: 250 });
    await pathCount(r, page, start + i + 1);
  }
}

async function smoothScroll(page, locator, block = 'center') {
  await locator.evaluate((el, b) => el.scrollIntoView({ behavior: 'smooth', block: b }), block);
  await page.waitForTimeout(900);
}

async function status(page) {
  return drawer(page).locator('.status').innerText();
}

async function openNew(r, page) {
  await r.click(page.getByRole('button', { name: '+ New service' }).first(), page);
  await page.getByRole('heading', { name: 'New service' }).waitFor();
  await r.wait(700);
}

async function fillService(r, page, vehicle, time) {
  await r.type(page.locator('#vehicle'), vehicle, page);
  await r.key('Escape', page);
  await r.type(page.locator('#start-time'), time, page);
  await r.key('Tab', page);
}

async function cancelDrawer(r, page) {
  await r.click(drawer(page).getByRole('button', { name: 'Cancel', exact: true }), page);
  await drawer(page).waitFor({ state: 'detached' });
  await r.wait(500);
}

async function expectConflict(r, page, kind) {
  await r.until(async () => {
    const s = await status(page);
    return (s.toLowerCase().includes(kind) && !s.includes('Checking')) || s;
  });
}

async function showStatus(r, page) {
  await smoothScroll(page, drawer(page).locator('.actions'), 'end');
}

async function scene2(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'scene2');
  const page = await r.start();
  await page.goto(base + '/block-config');
  await page.getByLabel('Traversal time of B14 in seconds').waitFor();
  await r.wait(800);
  await r.intro();
  await r.step('map', page.locator('.map-card app-track-map'));
  await r.moveTo(node(page, 'P2A'), page);
  await r.moveTo(node(page, 'Y'), page);
  await r.step('tags', block(page, 'B1'), { pad: 8 });
  await r.moveTo(block(page, 'B1'), page, { scroll: false });
  await r.settle();
  await r.step('groups', page.locator('.map-card .legend'), {
    avoid: [page.locator('.map-card app-track-map .canvas')],
  });
  await r.click(page.locator('.overlay-toggle'), page);
  await r.wait(1400);
  await r.click(page.locator('.overlay-toggle'), page);
  const row = (id) =>
    page.locator('tr.mat-mdc-row').filter({
      has: page.locator('td.block-cell', {
        hasText: new RegExp(`^\\s*${id}\\s*$`),
      }),
    });
  await r.settle();
  await r.moveTo(row('B12').locator('td.links'), page, { scroll: false });
  await page.locator('g.block.lit').waitFor();
  await r.step('hover', page.locator('g.block.lit rect.tag'), {
    avoid: [row('B12')],
    pad: 8,
  });
  await r.moveTo(row('B12').locator('td.block-cell'), page, { scroll: false });
  await r.settle();
  await r.click(block(page, 'B6'), page, { scroll: false });
  await r.until(
    async () =>
      await page.evaluate(() => document.activeElement && document.activeElement.id === 'time-B6'),
  );
  await r.step('click', page.locator('#time-B6'), {
    avoid: [blockShape(page, 'B6')],
  });
  await r.settle();
  const b6 = page.locator('#time-B6');
  await r.type(b6, '0', page);
  await r.key('Tab', page);
  await page.locator('#error-B6').waitFor();
  await r.step('invalid', page.locator('#error-B6'), {
    avoid: [blockShape(page, 'B6'), page.locator('.action-bar')],
  });
  await r.moveTo(page.locator('.action-bar').getByRole('button', { name: /^Submit/ }), page);
  await r.settle();
  await r.type(b6, '60', page);
  await r.key('Tab', page);
  await page.getByText('30 s → 60 s').waitFor();
  await r.step('valid', page.getByText('30 s → 60 s'), {
    avoid: [blockShape(page, 'B6')],
  });
  await r.moveTo(block(page, 'B6'), page, { scroll: false });
  await r.settle();
  await r.click(page.getByRole('button', { name: /^Submit 1 change/ }), page);
  const dialog = page.locator('mat-dialog-container');
  await dialog.locator('.blocked').waitFor({ timeout: 30000 });
  await r.wait(500);
  await r.step('blocked', dialog, { dim: true });
  await r.moveTo(dialog.locator('.conflict-count'), page);
  await r.wait(1200);
  await r.moveTo(page.getByRole('button', { name: /^Apply 1 change/ }), page);
  await r.settle();
  await r.hide();
  await r.click(dialog.getByRole('button', { name: 'Cancel', exact: true }), page);
  await dialog.waitFor({ state: 'detached' });
  await r.type(b6, '28', page);
  await r.key('Tab', page);
  await page.getByText('30 s → 28 s').waitFor();
  await r.wait(400);
  await r.click(page.getByRole('button', { name: /^Submit 1 change/ }), page);
  await page.getByText('No new conflicts. You can apply.').waitFor({ timeout: 30000 });
  await r.wait(400);
  await r.step('impact', dialog.locator('.services table'), {
    avoid: [dialog],
  });
  await r.moveTo(dialog.locator('.services tbody tr').nth(2), page);
  await r.settle();
  await r.step('more', dialog.locator('.more'), { avoid: [dialog] });
  await r.moveTo(dialog.locator('.more'), page);
  await r.wait(1500);
  await r.moveTo(page.getByText('No new conflicts. You can apply.'), page);
  await r.settle();
  await r.click(page.getByRole('button', { name: /^Apply 1 change/ }), page);
  await page.getByText('1 block saved: B6.').waitFor({ timeout: 30000 });
  await r.step('apply', page.locator('.saved-message'));
  await r.settle();
  await r.hide();
  const b7 = page.locator('#time-B7');
  await r.type(b7, '45', page);
  await r.key('Tab', page);
  await page.getByText('30 s → 45 s').waitFor();
  await r.click(
    page.locator('nav a, header a').filter({ hasText: 'Schedule Viewer' }).first(),
    page,
  );
  await page.getByText('Leave without saving?').waitFor();
  await r.step('leave', page.locator('mat-dialog-container'), { dim: true });
  await r.moveTo(page.getByRole('button', { name: 'Stay', exact: true }), page);
  await r.settle();
  await r.click(page.getByRole('button', { name: 'Stay', exact: true }), page);
  await page.getByText('Leave without saving?').waitFor({ state: 'detached' });
  await r.click(page.getByRole('button', { name: 'Discard all' }), page);
  await page.getByText('No unsaved changes').waitFor();
  await r.step('discard', page.locator('.unsaved-count'));
  await r.moveTo(page.locator('#time-B6'), page, { scroll: false });
  await r.stop();
}

async function scene3(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'scene3');
  await r.start(['left', 'right']);
  const { left, right } = r.pages;
  await Promise.all([left.goto(base + '/block-config'), right.goto(base + '/block-config')]);
  await left.locator('#time-B14').waitFor();
  await right.locator('#time-B14').waitFor();
  for (const p of [left, right])
    await p.locator('#time-B14').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await r.wait(900);
  await r.intro();
  await r.step('both', left.locator('#time-B14'), {
    page: left,
    side: 'above',
  });
  await r.moveTo(left.locator('#time-B14'), left, { scroll: false });
  await r.settle();
  await r.step('save', right.locator('#time-B14'), {
    page: right,
    side: 'above',
  });
  await r.type(right.locator('#time-B14'), '32', right, { scroll: false });
  await r.key('Tab', right);
  await r.click(right.getByRole('button', { name: /^Submit 1 change/ }), right);
  await right.getByText('No new conflicts. You can apply.').waitFor({ timeout: 30000 });
  await r.wait(600);
  await r.click(right.getByRole('button', { name: /^Apply 1 change/ }), right);
  await right.getByText('1 block saved: B14.').waitFor({ timeout: 30000 });
  await r.wait(300);
  await right
    .locator('#time-B14')
    .evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await r.wait(800);
  await r.point(right.locator('#time-B14'));
  await r.until(async () => (await left.locator('#time-B14').inputValue()) === '32');
  await r.settle();
  await r.step('update', left.locator('#time-B14'), {
    page: left,
    side: 'above',
  });
  await r.moveTo(left.locator('#time-B14'), left, { scroll: false });
  await r.stop();
}

async function scene4(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'scene4');
  const page = await r.start();
  await page.goto(base + '/schedule-editor');
  await page
    .getByRole('button', { name: /^Edit service/ })
    .first()
    .waitFor();
  await r.wait(800);
  await r.intro();
  await r.step('list', page.locator('.filter .count'));
  await r.moveTo(page.locator('table[aria-label="Services"] tbody tr').nth(3), page);
  await r.settle();
  await r.hide();
  await openNew(r, page);
  await r.step('vehicle', page.locator('#vehicle'));
  await fillService(r, page, '5', '19:30:00');
  await r.settle();
  await smoothScroll(page, drawer(page).locator('app-track-map'), 'start');
  await r.step('map', drawer(page).locator('app-track-map'), { side: 'left' });
  await buildPath(r, page, ['Y', 'B2']);
  await r.settle();
  await r.step('reset', page.getByRole('button', { name: 'Reset', exact: true }), { side: 'left' });
  await r.click(page.getByRole('button', { name: 'Reset', exact: true }), page);
  await pathCount(r, page, 0);
  await r.settle();
  await r.hide();
  await buildPath(r, page, ['Y', 'B2', 'P1B']);
  await r.step('invalid', node(page, 'P3A'), { side: 'left' });
  await r.click(node(page, 'P3A'), page, { scroll: false });
  await r.wait(600);
  await pathCount(r, page, 3);
  await r.settle();
  await r.step('arrows', block(page, 'B4'), {
    side: 'below',
    pad: 8,
    avoid: [drawer(page).locator('app-track-map')],
  });
  await r.settle();
  await buildPath(r, page, ['B4', 'B5', 'P2A', 'B6', 'B7'], 3);
  await r.step('undo', page.getByRole('button', { name: 'Undo', exact: true }), { side: 'left' });
  await r.click(page.getByRole('button', { name: 'Undo', exact: true }), page);
  await pathCount(r, page, 7);
  await r.settle();
  await r.hide();
  await buildPath(r, page, ['B8', 'P3B'], 7);
  await r.step('home', node(page, 'Y'), {
    side: 'left',
    avoid: [drawer(page).locator('app-track-map')],
  });
  await buildPath(r, page, ['B9', 'B11', 'P2B', 'B12', 'B14', 'P1B', 'B2', 'Y'], 9);
  await r.settle();
  await r.hide();
  const stop = page.getByLabel('Stop time at P2A in seconds');
  await smoothScroll(page, stop);
  await r.step('stop', stop, { side: 'left' });
  await r.type(stop, '45', page);
  await r.key('Tab', page);
  await r.until(
    async () => (await status(page)).includes('No new conflicts') || (await status(page)),
  );
  await r.settle();
  await showStatus(r, page);
  const computed = drawer(page).locator('td.computed');
  await r.step('times', computed.nth(5), {
    side: 'left',
    avoid: [drawer(page).locator('table[aria-label="Path"]')],
  });
  await r.moveTo(computed.nth(7), page, { scroll: false });
  await r.settle();
  await r.step('ok', drawer(page).locator('.status'), { side: 'left' });
  await r.moveTo(save(page), page, { scroll: false });
  await r.settle();
  await r.hide();
  await r.click(save(page), page);
  await drawer(page).waitFor({ state: 'detached' });
  const services = (await api.call('GET', '/services')).json;
  const created = services.find((s) => s.vehicle_id === 'V5');
  const edit = page.getByRole('button', {
    name: `Edit service ${created.service_id}`,
    exact: true,
  });
  await edit.waitFor();
  await smoothScroll(page, edit);
  const row = page.locator('tr').filter({ has: edit });
  await r.step('saved', row);
  await r.moveTo(row.locator('td').nth(2), page, { scroll: false });
  await r.stop();
}

async function scene5(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'scene5');
  const page = await r.start();
  await page.goto(base + '/schedule-editor');
  await page
    .getByRole('button', { name: /^Edit service/ })
    .first()
    .waitFor();
  await r.wait(800);
  await r.intro();
  const cases = [
    {
      key: 'overlap',
      vehicle: '5',
      time: '19:32:00',
      path: ['Y', 'B2', 'P1B'],
      kind: 'overlap',
      field: '#start-time',
    },
    {
      key: 'jump',
      vehicle: '5',
      time: '20:30:00',
      path: ['P1B', 'B2', 'Y'],
      kind: 'continuity',
      field: 'path',
    },
    {
      key: 'shared',
      vehicle: '6',
      time: '07:59:45',
      path: ['Y', 'B2', 'P1B', 'B2', 'Y'],
      kind: 'occupancy',
      field: 'path',
      stop: ['P1B', '30'],
    },
    {
      key: 'battery',
      vehicle: '4',
      time: '19:15:00',
      path: api.loop,
      kind: 'battery',
      field: '#vehicle',
    },
  ];
  for (const c of cases) {
    await r.settle();
    await r.hide();
    await openNew(r, page);
    await fillService(r, page, c.vehicle, c.time);
    if (c.field !== 'path') await r.step(c.key, page.locator(c.field), { side: 'left' });
    await smoothScroll(page, drawer(page).locator('app-track-map'), 'start');
    if (c.field === 'path')
      await r.step(c.key, drawer(page).locator('app-track-map'), {
        side: 'left',
      });
    await buildPath(r, page, c.path);
    if (c.stop) {
      const stop = page.getByLabel(`Stop time at ${c.stop[0]} in seconds`);
      await smoothScroll(page, stop);
      await r.type(stop, c.stop[1], page);
      await r.key('Tab', page);
    }
    await expectConflict(r, page, c.kind);
    await r.settle();
    await showStatus(r, page);
    await r.step(`${c.key}Blocked`, drawer(page).locator('.status'), {
      side: 'left',
      dim: true,
    });
    await r.moveTo(save(page), page, { scroll: false });
    await r.settle();
    await r.hide();
    await cancelDrawer(r, page);
  }
  await r.stop();
}

async function scene6(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'scene6');
  const page = await r.start();
  const services = (await api.call('GET', '/services')).json;
  const v5 = services.find((s) => s.vehicle_id === 'V5');
  const loopsV4 = services
    .filter((s) => s.vehicle_id === 'V4' && s.path.length > 3)
    .sort((a, b) => b.start_s - a.start_s);
  const v4 = loopsV4[0];
  const keptV4 = loopsV4[1];
  await page.goto(base + '/schedule-editor');
  const edit = page.getByRole('button', {
    name: `Edit service ${v5.service_id}`,
    exact: true,
  });
  await edit.waitFor();
  await edit.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await r.wait(800);
  await r.intro();
  await r.click(edit, page);
  await page.getByRole('heading', { name: `Edit service ${v5.service_id}` }).waitFor();
  await r.wait(700);
  await r.step('edit', page.locator('#start-time'), { side: 'left' });
  await r.type(page.locator('#start-time'), '19:40:00', page);
  await r.key('Tab', page);
  const stop = page.getByLabel('Stop time at P2A in seconds');
  await smoothScroll(page, stop);
  await r.type(stop, '90', page);
  await r.key('Tab', page);
  await r.until(
    async () => (await status(page)).includes('No new conflicts') || (await status(page)),
  );
  await r.settle();
  await showStatus(r, page);
  await r.step('marked', drawer(page).locator('td.computed.changed').last(), {
    side: 'left',
  });
  await r.moveTo(drawer(page).locator('.status'), page, { scroll: false });
  await r.settle();
  await r.hide();
  await r.click(page.locator('nav a').filter({ hasText: 'Schedule Viewer' }), page);
  await page.getByText('Leave without saving?').waitFor();
  await r.wait(300);
  await r.step('leave', page.locator('mat-dialog-container'), { dim: true });
  await r.moveTo(page.getByRole('button', { name: 'Stay', exact: true }), page);
  await r.settle();
  await r.hide();
  await r.click(page.getByRole('button', { name: 'Stay', exact: true }), page);
  await page.getByText('Leave without saving?').waitFor({ state: 'detached' });
  await r.wait(400);
  await r.step('stay', save(page), { side: 'left' });
  await r.moveTo(save(page), page, { scroll: false });
  await r.settle();
  await r.hide();
  await r.click(save(page), page);
  await drawer(page).waitFor({ state: 'detached' });
  await smoothScroll(page, edit);
  const row = page.locator('tr').filter({ has: edit });
  await r.step('saved', row.locator('td').nth(3));
  await r.moveTo(row.locator('td').nth(3), page, { scroll: false });
  await r.settle();
  await r.hide();
  const del = page.getByRole('button', {
    name: `Delete service ${v4.service_id}`,
    exact: true,
  });
  await smoothScroll(page, del);
  await r.click(del, page);
  await page.getByRole('heading', { name: `Delete service ${v4.service_id}?` }).waitFor();
  await r.until(
    async () => await page.getByRole('button', { name: 'Delete', exact: true }).isEnabled(),
  );
  await r.step('remove', page.locator('mat-dialog-container'));
  await r.moveTo(page.getByRole('button', { name: 'Delete', exact: true }), page);
  await r.settle();
  await r.click(page.getByRole('button', { name: 'Delete', exact: true }), page);
  await page
    .getByRole('heading', { name: `Delete service ${v4.service_id}?` })
    .waitFor({ state: 'detached' });
  await del.waitFor({ state: 'detached' });
  const lastV4 = page.locator('tr').filter({
    has: page.getByRole('button', {
      name: `Edit service ${keptV4.service_id}`,
      exact: true,
    }),
  });
  await smoothScroll(page, lastV4);
  await r.step('gone', lastV4);
  await r.moveTo(lastV4.locator('td').nth(4), page, { scroll: false });
  await r.stop();
}

async function scene7(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'scene7');
  const page = await r.start();
  await page.goto(base + '/schedule-editor');
  await page
    .getByRole('button', { name: /^Edit service/ })
    .first()
    .waitFor();
  await r.wait(800);
  await r.intro();
  const search = page.locator('#filter-search');
  const count = page.locator('.filter .count');
  const below = { side: 'below' };
  await r.step('search', search, below);
  await r.type(search, '12', page, { delay: 260 });
  await r.until(async () => (await count.innerText()).includes('of 204'));
  await r.settle();
  await r.click(page.getByRole('button', { name: 'Clear search' }), page);
  const chip = page.locator('mat-chip-option').filter({ hasText: 'V2' });
  await r.step('chip', chip, below);
  await r.click(chip, page);
  await r.settle();
  const fb = await page.locator('#filter-from').boundingBox();
  await r.step('time', page.locator('#filter-from'), {
    side: 'below',
    keep: [
      {
        left: fb.x - 20,
        top: fb.y,
        right: fb.x + fb.width + 200,
        bottom: fb.y + fb.height + 300,
      },
    ],
  });
  await r.type(page.locator('#filter-from'), '09:00', page);
  await r.key('Tab', page);
  await r.type(page.locator('#filter-to'), '10:00', page);
  await r.key('Tab', page);
  await r.settle();
  await r.step('count', count, below);
  await r.moveTo(count, page);
  await r.settle();
  await r.hide();
  await page.reload();
  await page.locator('#filter-search').waitFor();
  await r.wait(900);
  await r.step('reload', page.locator('.filter'), below);
  await r.moveTo(page.locator('#filter-from'), page);
  await r.settle();
  await r.hide();
  await r.type(page.locator('#filter-search'), 'P3B', page, { delay: 200 });
  await page.getByText('No service matches these filters.').waitFor();
  await r.step('empty', page.locator('.card.empty'));
  await r.moveTo(page.locator('.card.empty p'), page);
  await r.settle();
  const clear = page.locator('.card.empty').getByRole('button', { name: 'Clear filters' });
  await r.step('clear', clear);
  await r.click(clear, page);
  await r.until(async () => (await count.innerText()).includes('204 of 204'));
  await r.point(count);
  await r.moveTo(count, page);
  await r.stop();
}

async function scene8(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'scene8');
  const page = await r.start(undefined, (p) =>
    p.clock.install({ time: new Date(new Date().setHours(10, 30, 0, 0)) }),
  );
  await page.goto(base + '/schedule-viewer');
  await page.locator('app-gantt-chart .bar').first().waitFor();
  await page.locator('app-gantt-chart').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await r.wait(1200);
  await r.intro();
  const chart = page.locator('app-gantt-chart');
  const scroller = chart.locator('.scroller');
  await r.step('chart', scroller, { side: 'below' });
  await r.moveTo(chart.locator('.bar').nth(6), page, { scroll: false });
  await r.settle();
  await r.step('now', chart.locator('.now-tag'), {
    side: 'below',
    avoid: [scroller],
  });
  await r.wait(2500);
  await page.clock.fastForward('10:00');
  await r.settle();
  await r.step('scale', chart.locator('mat-button-toggle-group'), {
    side: 'below',
    avoid: [scroller],
  });
  await r.click(chart.locator('mat-button-toggle').filter({ hasText: /^\s*15 min\s*$/ }), page);
  await r.wait(1500);
  await r.click(chart.locator('mat-button-toggle').filter({ hasText: /^\s*5 min\s*$/ }), page);
  await r.settle();
  await r.hide();
  await r.moveTo(scroller, page, { scroll: false, fy: 0.6 });
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(-90, 0);
    await r.wait(60);
  }
  await chart.locator('.status').filter({ hasText: 'Follow-now is off' }).waitFor();
  await r.step('scroll', chart.locator('.status'), {
    side: 'below',
    avoid: [scroller],
  });
  await r.settle();
  await r.step('back', chart.locator('.now-button'), {
    side: 'below',
    avoid: [scroller],
  });
  await r.click(chart.locator('.now-button'), page);
  await chart.locator('.now-button.following').waitFor();
  await r.settle();
  await r.click(chart.locator('mat-button-toggle').filter({ hasText: /^\s*30 min\s*$/ }), page);
  const strip = chart.locator('app-overview-strip .strip');
  const win = strip.locator('.visible-window');
  await r.step('strip', win, { side: 'below', avoid: [scroller] });
  const sb = await strip.boundingBox();
  const wb = await win.boundingBox();
  await r.moveTo({ x: wb.x + wb.width / 2, y: wb.y + wb.height / 2 }, page);
  await r.drag(page, sb.x + sb.width * 0.62);
  await r.stop();
}

async function visibleBar(chart, lane, from, to, wide = 40) {
  const sbox = await chart.locator('.scroller').boundingBox();
  const bars = chart.locator('.lane').nth(lane).locator('.bar');
  const index = await bars.evaluateAll(
    (list, mid) =>
      list.findIndex((b) => {
        const r = b.getBoundingClientRect();
        return r.left > mid[0] && r.right < mid[1] && r.width > mid[2];
      }),
    [sbox.x + sbox.width * from, sbox.x + sbox.width * to, wide],
  );
  if (index < 0) throw new Error('no visible bar');
  return bars.nth(index);
}

async function focus(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'focus');
  const page = await r.start(undefined, (p) =>
    p.clock.install({ time: new Date(new Date().setHours(10, 30, 0, 0)) }),
  );
  await page.goto(base + '/schedule-viewer');
  await page.locator('app-gantt-chart .bar').first().waitFor();
  await page.locator('app-gantt-chart').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await r.wait(1200);
  await r.intro();
  const chart = page.locator('app-gantt-chart');
  const card = chart.locator('app-bar-card');
  const first = await visibleBar(chart, 1, 0.3, 0.45);
  await r.click(first, page, { scroll: false });
  await card.waitFor();
  await r.wait(400);
  await r.step('select', card, { avoid: [chart.locator('.bar.selected')] });
  await r.moveTo(card.locator('.stops li').nth(2), page, { scroll: false });
  await r.settle();
  await r.hide();
  const second = await visibleBar(chart, 0, 0.6, 0.75);
  await r.click(second, page, { scroll: false });
  await r.wait(500);
  await r.step('move', card, { avoid: [chart.locator('.bar.selected')] });
  await r.settle();
  await r.moveTo(chart.locator('.lane-label').nth(4), page, { scroll: false });
  await r.step('keys', chart.locator('.bar.selected'), { avoid: [card] });
  await r.wait(1200);
  await r.key('ArrowRight', page);
  await r.wait(300);
  await r.point(chart.locator('.bar.selected'), { avoid: [card] });
  await r.wait(1300);
  await r.key('ArrowRight', page);
  await r.wait(300);
  await r.point(chart.locator('.bar.selected'), { avoid: [card] });
  await r.wait(1000);
  await r.settle();
  await r.hide();
  const show = card.getByRole('button', { name: 'Show in table' });
  await r.step('table', show, { avoid: [card] });
  await r.moveTo(show, page, { scroll: false });
  await r.settle(-1500);
  await r.hide();
  await r.click(show, page, { scroll: false });
  const opened = page.locator('.detail').first();
  await opened.waitFor();
  await r.wait(1200);
  await r.point(opened);
  await r.wait(600);
  await r.moveTo(opened.locator('td').nth(3), page, { scroll: false });
  await r.settle();
  await r.hide();
  await smoothScroll(page, chart, 'start');
  await r.wait(400);
  const sbox = await chart.locator('.scroller').boundingBox();
  const pills = chart.locator('.outside-label');
  const pi = await pills.evaluateAll(
    (list, box) =>
      list.findIndex((p) => {
        const r = p.getBoundingClientRect();
        return r.left > box[0] + box[2] * 0.35 && r.right < box[0] + box[2] * 0.8 && r.top > box[1];
      }),
    [sbox.x, sbox.y, sbox.width],
  );
  const pill = pills.nth(pi);
  await r.step('pill', pill, {
    pad: 8,
    avoid: [chart.locator('.scroller')],
    side: 'below',
  });
  await r.settle();
  await r.hide();
  const thin = pill.locator('xpath=following-sibling::button[1]');
  await r.click(thin, page, { scroll: false });
  await chart.locator('.status').filter({ hasText: 'Escape' }).waitFor();
  await card.waitFor();
  await r.wait(900);
  await r.step('tiny', chart.locator('.status'), {
    avoid: [card, chart.locator('.bar.selected')],
  });
  await r.moveTo(card.locator('.head'), page, { scroll: false });
  await r.settle();
  await r.step('back', chart.locator('mat-button-toggle-group'), {
    side: 'below',
    avoid: [chart.locator('.scroller'), card],
  });
  await r.wait(1200);
  await r.key('Escape', page);
  await r.until(
    async () =>
      (await card.count()) === 0 &&
      (await chart.locator('mat-button-toggle.mat-button-toggle-checked').innerText()).includes(
        '30 min',
      ),
  );
  await r.settle();
  await r.hide();
  const third = await visibleBar(chart, 2, 0.35, 0.55);
  await r.click(third, page, { scroll: false });
  await card.waitFor();
  await r.wait(400);
  const zoom = card.getByRole('button', { name: 'Zoom to service' });
  await r.step('zoom', zoom, { avoid: [card] });
  await r.moveTo(zoom, page, { scroll: false });
  await r.wait(400);
  await r.click(zoom, page, { scroll: false });
  await r.settle();
  await r.hide();
  const edit = card.getByRole('button', { name: 'Edit service' });
  await r.step('edit', edit, { avoid: [card] });
  await r.moveTo(edit, page, { scroll: false });
  await r.wait(600);
  await r.click(edit, page, { scroll: false });
  await page.getByRole('heading', { name: /^Edit service \d+/ }).waitFor();
  await r.wait(900);
  await r.point(drawer(page).locator('.head'));
  await r.moveTo(page.locator('#start-time'), page, { scroll: false });
  await r.stop();
}

async function scene9(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'scene9');
  await r.start(['left', 'right']);
  const { left, right } = r.pages;
  await Promise.all([left.goto(base + '/schedule-editor'), right.goto(base + '/schedule-viewer')]);
  await left
    .getByRole('button', { name: /^Edit service/ })
    .first()
    .waitFor();
  await right.locator('app-gantt-chart').waitFor();
  await r.wait(1000);
  await r.intro();
  const count = right.locator('.stat', { hasText: 'Services' });
  await r.step('two', count, { page: right, side: 'below' });
  await r.moveTo(count, right);
  await r.settle();
  await r.hide();
  await openNew(r, left);
  await fillService(r, left, '5', '20:00:00');
  await smoothScroll(left, left.locator('app-track-map'), 'start');
  await r.step('add', drawer(left).locator('#vehicle'), {
    page: left,
    side: 'below',
    avoid: [drawer(left).locator('app-track-map')],
  });
  await buildPath(r, left, ['Y', 'B2', 'P1B', 'B2', 'Y']);
  await r.until(
    async () => (await status(left)).includes('No new conflicts') || (await status(left)),
  );
  await smoothScroll(left, drawer(left).locator('.actions'), 'end');
  await r.settle();
  await r.hide();
  await r.click(save(left), left);
  await r.until(
    async () =>
      (await count.locator('.value').innerText()).trim() === '205' || (await count.innerText()),
  );
  await r.step('update', count, { page: right, side: 'below' });
  await r.moveTo(count, right);
  await r.stop();
}

async function scene10(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'scene10');
  const page = await r.start();
  await page.goto(base + '/schedule-viewer');
  await page.locator('app-gantt-chart .bar').first().waitFor();
  await r.wait(1000);
  await r.intro();
  await r.step('clean', page.locator('.stats'), { side: 'below' });
  await r.moveTo(page.locator('.stats'), page);
  const sql = [
    "WITH s AS (INSERT INTO services (vehicle_id, start_s) VALUES ('V6', 43185) RETURNING service_id)",
    '  INSERT INTO path_nodes (service_id, seq, node_id, stop_time_s)',
    '  SELECT service_id, seq, node_id, stop FROM s, (VALUES',
    "    (0, 'Y', NULL::int), (1, 'B2', NULL), (2, 'P1B', 30), (3, 'B2', NULL), (4, 'Y', NULL)",
    '  ) AS p (seq, node_id, stop);',
  ].join('\n');
  await r.settle();
  await r.step('insert', page.locator('.stats'), { side: 'below', dim: true });
  const project = options.project ? ['-p', options.project] : [];
  execFileSync(
    'docker',
    [
      'compose',
      ...project,
      'exec',
      '-T',
      'db',
      'psql',
      '-U',
      'scheduler',
      '-d',
      'scheduler',
      '-c',
      sql,
    ],
    { cwd: root, stdio: 'ignore' },
  );
  await r.settle();
  await r.hide();
  await page.goto(base + '/schedule-viewer');
  await page.locator('.conflict-banner').waitFor({ timeout: 20000 });
  await r.wait(800);
  await r.step('banner', page.locator('.conflict-banner'), {
    dim: true,
    side: 'below',
  });
  await r.moveTo(page.locator('.conflict-banner span').nth(0), page);
  await r.settle();
  const chart = page.locator('app-gantt-chart');
  const strip = chart.locator('app-overview-strip .strip');
  const mark = strip.locator('.conflict-mark').first();
  await r.step('strip', mark, {
    side: 'below',
    avoid: [strip, chart.locator('.scroller')],
    pad: 10,
  });
  await r.moveTo(mark, page, { scroll: false });
  await r.wait(900);
  const win = strip.locator('.visible-window');
  const wb = await win.boundingBox();
  const mb = await mark.boundingBox();
  await r.moveTo({ x: wb.x + wb.width / 2, y: wb.y + wb.height / 2 }, page);
  await r.drag(page, mb.x + mb.width / 2 + wb.width * 0.15);
  await r.settle();
  const marked = chart.locator('.bar.conflict');
  await r.step('bars', marked.first(), { side: 'below' });
  await r.moveTo(marked.last(), page, { scroll: false, fy: 2.4 });
  await r.stop();
}

async function playbackSeconds(page) {
  return api.sec((await page.locator('.time span').innerText()).trim());
}

async function dragSlider(r, page, targetS) {
  const slider = page.locator('mat-slider');
  const thumb = page.locator('mat-slider-visual-thumb');
  const input = page.getByLabel('Playback time');
  const min = Number(await input.getAttribute('min'));
  const max = Number(await input.getAttribute('max'));
  const box = await slider.boundingBox();
  await r.moveTo(thumb, page, { scroll: false });
  await r.wait(150);
  await r.drag(page, box.x + ((targetS - min) / (max - min)) * box.width);
  await r.wait(300);
  for (let i = 0; i < 400; i++) {
    const now = await playbackSeconds(page);
    if (Math.abs(now - targetS) <= 2) break;
    await page.keyboard.press(now < targetS ? 'ArrowRight' : 'ArrowLeft');
  }
  await r.wait(400);
}

async function scene11(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'scene11');
  const page = await r.start();
  await page.goto(base + '/playback');
  const play = page.getByRole('button', { name: /Play/ });
  await r.until(async () => await play.isEnabled());
  await r.wait(1000);
  await r.intro();
  const vehicles = page.locator('table[aria-label="Vehicles"]');
  await r.step('summary', page.locator('.banner.summary'), {
    side: 'below',
    avoid: [page.locator('.map-card')],
  });
  await r.moveTo(page.locator('.banner.summary'), page);
  await r.settle();
  await r.step('slider', page.locator('.time'), {
    side: 'below',
    avoid: [page.locator('.controls')],
  });
  await dragSlider(r, page, api.sec('09:58:00'));
  await r.moveTo(page.locator('.time span'), page);
  await r.settle();
  await r.hide();
  await r.click(play, page);
  await r.step('play', page.locator('mat-button-toggle', { hasText: '60x' }), {
    side: 'below',
    avoid: [page.locator('.map-card')],
  });
  await r.moveTo(page.locator('app-track-map'), page, {
    fx: 0.5,
    fy: 0.7,
    scroll: false,
  });
  await r.settle();
  await r.click(page.getByRole('button', { name: /Pause/ }), page);
  const mark = page.locator('.marks[data-node-id^="B"]').first();
  await r.step('tags', mark, {
    pad: 8,
    avoid: [page.locator('.map-card')],
    side: 'below',
  });
  await r.moveTo(mark, page, { scroll: false, fy: 2.5 });
  await r.settle();
  await r.step('table', vehicles.locator('tbody tr').first(), {
    side: 'above',
    avoid: [page.locator('.map-card')],
  });
  await r.click(play, page);
  await r.settle();
  await r.click(page.locator('mat-button-toggle', { hasText: '300x' }), page);
  await r.step('fast', page.locator('mat-button-toggle', { hasText: '300x' }), {
    side: 'below',
    avoid: [page.locator('.map-card')],
  });
  await r.settle();
  await r.click(page.getByRole('button', { name: /Pause/ }), page);
  await dragSlider(r, page, api.sec('10:06:00'));
  const charging = vehicles.locator('tr').filter({ hasText: 'In yard, charging' }).first();
  await charging.waitFor();
  await r.step('yard', charging.locator('td').nth(1), {
    side: 'above',
    avoid: [page.locator('.map-card')],
  });
  await r.moveTo(page.locator('.marks.yard'), page, { scroll: false });
  await r.settle();
  await r.step('battery', charging.locator('td.battery'), {
    side: 'above',
    avoid: [page.locator('.map-card')],
  });
  await r.moveTo(charging.locator('td.battery'), page);
  await r.settle();
  await r.hide();
  await dragSlider(r, page, api.sec('11:59:50'));
  await page.locator('.banner.conflict').waitFor();
  await r.step('conflict', page.locator('.banner.conflict'), {
    dim: true,
    side: 'below',
    avoid: [page.locator('.map-card')],
  });
  await r.moveTo(block(page, 'B2'), page, { scroll: false });
  await r.settle();
  await r.hide();
  const v6 = (await api.call('GET', '/services')).json.find((s) => s.vehicle_id === 'V6');
  await api.call('DELETE', `/services/${v6.service_id}`);
  await page.locator('.banner.changed').waitFor({ timeout: 20000 });
  await r.step('changed', page.locator('.banner.changed'), {
    side: 'below',
    avoid: [page.locator('.map-card')],
  });
  await r.moveTo(page.locator('.banner.changed').getByRole('button', { name: 'Reload' }), page);
  await r.settle();
  await r.click(page.locator('.banner.changed').getByRole('button', { name: 'Reload' }), page);
  await page.locator('.banner.conflict').waitFor({ state: 'detached', timeout: 20000 });
  await r.step('reload', page.locator('.time'), {
    side: 'below',
    avoid: [page.locator('.controls')],
  });
  await r.moveTo(page.locator('.time span'), page);
  await r.stop();
}

async function yard(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'yard');
  const page = await r.start();
  await page.goto(base + '/schedule-editor');
  await page
    .getByRole('button', { name: /^Edit service/ })
    .first()
    .waitFor();
  await r.wait(800);
  await r.intro();
  await openNew(r, page);
  await r.step('add', page.locator('#vehicle'), { side: 'left' });
  await fillService(r, page, '5', '20:30:00');
  await smoothScroll(page, drawer(page).locator('app-track-map'), 'start');
  await buildPath(r, page, ['Y', 'B2', 'P1B']);
  await r.until(async () => (await status(page)).includes('You can save') || (await status(page)));
  await r.settle();
  await showStatus(r, page);
  await r.step('note', drawer(page).locator('.status app-conflict-list'), {
    side: 'left',
  });
  await r.moveTo(drawer(page).locator('.status app-conflict-list'), page, {
    scroll: false,
  });
  await r.settle();
  await r.step('save', save(page), { side: 'left' });
  await r.moveTo(save(page), page, { scroll: false });
  await r.settle();
  await r.hide();
  await r.click(save(page), page);
  await drawer(page).waitFor({ state: 'detached' });
  const created = (await api.call('GET', '/services')).json
    .filter((s) => s.vehicle_id === 'V5')
    .sort((a, b) => b.start_s - a.start_s)[0];
  const note = page.locator('.conflict-note');
  await note.waitFor();
  await r.wait(600);
  await r.step('saved', note);
  await r.wait(2200);
  const row = page.locator('tr').filter({
    has: page.getByRole('button', {
      name: `Edit service ${created.service_id}`,
      exact: true,
    }),
  });
  await smoothScroll(page, row);
  await r.point(row);
  await r.moveTo(row.locator('.conflict-mark'), page, { scroll: false });
  await r.wait(1800);
  await r.settle();
  await r.hide();
  await r.click(page.locator('nav a').filter({ hasText: 'Schedule Viewer' }), page);
  const banner = page.locator('.conflict-banner.warning');
  await banner.waitFor({ timeout: 20000 });
  await page.locator('app-gantt-chart .bar').first().waitFor();
  await r.wait(800);
  await r.step('viewer', banner, { side: 'below' });
  await r.moveTo(banner, page);
  await r.settle();
  await r.hide();
  const chart = page.locator('app-gantt-chart');
  const strip = chart.locator('app-overview-strip .strip');
  const mark = strip.locator('.conflict-mark').first();
  const mb = await mark.boundingBox();
  await r.click({ x: mb.x + mb.width / 2 - 40, y: mb.y + mb.height / 2 }, page);
  await r.wait(1200);
  const warned = chart.locator('.scroller .conflict-mark.warning').first();
  await r.step('bar', warned, {
    side: 'below',
    pad: 10,
    avoid: [chart.locator('.bar.warning')],
  });
  await r.moveTo(chart.locator('.bar.warning').first(), page, {
    scroll: false,
  });
  await r.settle();
  await r.hide();
  await r.click(page.locator('nav a').filter({ hasText: 'Playback' }), page);
  const play = page.getByRole('button', { name: /Play/ });
  await r.until(async () => await play.isEnabled());
  await r.wait(800);
  const input = page.getByLabel('Playback time');
  await dragSlider(r, page, Number(await input.getAttribute('max')));
  await page.locator('.box.in-warning').first().waitFor();
  await r.wait(500);
  await r.step('playback', node(page, 'P1B'), {
    side: 'below',
    avoid: [page.locator('.map-card')],
  });
  await r.moveTo(node(page, 'P1B'), page, { scroll: false });
  await r.settle();
  await r.hide();
  await r.click(page.locator('nav a').filter({ hasText: 'Schedule Editor' }), page);
  await page
    .getByRole('button', { name: /^Edit service/ })
    .first()
    .waitFor();
  await r.wait(600);
  const del = page.getByRole('button', {
    name: `Delete service ${created.service_id}`,
    exact: true,
  });
  await smoothScroll(page, del);
  await r.click(del, page);
  await page.getByRole('heading', { name: `Delete service ${created.service_id}?` }).waitFor();
  await r.until(
    async () => await page.getByRole('button', { name: 'Delete', exact: true }).isEnabled(),
  );
  await r.step('remove', page.locator('mat-dialog-container'));
  await r.moveTo(page.getByRole('button', { name: 'Delete', exact: true }), page);
  await r.settle();
  await r.hide();
  await r.click(page.getByRole('button', { name: 'Delete', exact: true }), page);
  await del.waitFor({ state: 'detached' });
  await note.waitFor({ state: 'detached' });
  await smoothScroll(page, page.locator('.filter'), 'center');
  await r.step('gone', page.locator('.filter .count'), { side: 'below' });
  await r.moveTo(page.locator('.filter .count'), page);
  await r.stop();
}

async function scene12(browser, options) {
  const base = options.base;
  const r = new Guide(browser, options, 'scene12');
  const page = await r.start();
  await page.goto(base + '/schedule-editor');
  await page
    .getByRole('button', { name: /^Edit service/ })
    .first()
    .waitFor();
  await r.wait(800);
  await r.intro();
  await r.click(page.getByRole('button', { name: 'Generate schedule' }), page);
  await page.getByRole('heading', { name: 'Generate schedule' }).waitFor();
  await r.wait(800);
  const gen = page.locator('app-generation-drawer');
  await r.step('minimum', gen.locator('.sub').first(), { side: 'left' });
  await r.moveTo(gen.locator('.sub').first(), page);
  await r.settle();
  await r.type(page.locator('#interval-minutes'), '3', page);
  await r.type(page.locator('#interval-seconds'), '0', page);
  await r.key('Tab', page);
  await r.click(page.getByRole('button', { name: 'Preview', exact: true }), page);
  await gen.locator('.sub.error').waitFor();
  await r.step('short', gen.locator('.sub.error'), { side: 'left', dim: true });
  await r.moveTo(gen.locator('.sub.error'), page);
  await r.settle();
  await r.hide();
  await r.type(page.locator('#interval-minutes'), '5', page);
  await r.key('Tab', page);
  await r.type(page.locator('#start-time'), '08:00', page);
  await r.key('Tab', page);
  await r.type(page.locator('#end-time'), '18:00', page);
  await r.key('Tab', page);
  await r.click(page.getByRole('button', { name: 'Preview', exact: true }), page);
  const apply = gen.getByRole('button', { name: 'Apply', exact: true });
  await r.until(async () => await apply.isEnabled(), 60000);
  await r.wait(600);
  await smoothScroll(page, gen.locator('.stats'), 'start');
  await r.step('preview', gen.locator('.stats'), { side: 'left' });
  await r.moveTo(gen.locator('.stat').first(), page, { scroll: false });
  await r.settle();
  await r.hide();
  const chart = gen.locator('app-gantt-chart');
  const scroller = chart.locator('.scroller');
  await smoothScroll(page, chart, 'center');
  await r.step('chart', scroller, { side: 'left' });
  await r.moveTo(scroller, page, { scroll: false, fy: 0.6 });
  for (let i = 0; i < 14; i++) {
    await page.mouse.wheel(90, 0);
    await r.wait(60);
  }
  await r.settle();
  await r.step('scale', chart.locator('mat-button-toggle-group'), {
    side: 'left',
  });
  await r.click(chart.locator('mat-button-toggle').filter({ hasText: /^\s*15 min\s*$/ }), page);
  await r.settle();
  const strip = chart.locator('app-overview-strip .strip');
  const win = strip.locator('.visible-window');
  await r.step('strip', strip, { side: 'left' });
  const sb = await strip.boundingBox();
  const wb = await win.boundingBox();
  await r.moveTo({ x: wb.x + wb.width / 2, y: wb.y + wb.height / 2 }, page);
  await r.drag(page, sb.x + sb.width * 0.62);
  await r.settle();
  await r.hide();
  const waits = page.locator('table[aria-label="Maximum wait"]');
  await smoothScroll(page, waits, 'center');
  await r.step('wait', waits, { side: 'left' });
  await r.moveTo(waits, page, { scroll: false });
  await r.settle();
  await r.hide();
  await smoothScroll(page, gen.locator('.replace'), 'center');
  await r.click(apply, page);
  await page.getByRole('heading', { name: 'Replace the whole schedule?' }).waitFor();
  await r.step('replace', page.locator('mat-dialog-container'), { dim: true });
  await r.moveTo(page.getByRole('button', { name: 'Replace schedule' }), page);
  await r.settle();
  await r.hide();
  await r.click(page.getByRole('button', { name: 'Replace schedule' }), page);
  await page
    .getByRole('heading', { name: 'Replace the whole schedule?' })
    .waitFor({ state: 'detached', timeout: 60000 });
  await r.wait(1000);
  await r.click(page.locator('nav a').filter({ hasText: 'Schedule Viewer' }), page);
  await page.locator('app-gantt-chart .bar').first().waitFor();
  await r.wait(800);
  await r.step('done', page.locator('.stats'), { side: 'below' });
  await r.moveTo(page.locator('.stat', { hasText: 'Services' }), page);
  await r.stop();
}

module.exports = {
  scene2,
  scene3,
  scene4,
  scene5,
  scene6,
  scene7,
  scene8,
  focus,
  scene9,
  scene10,
  scene11,
  yard,
  scene12,
};
