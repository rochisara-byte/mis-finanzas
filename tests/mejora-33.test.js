const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const key = 'mis-finanzas-offline-v1';
const url = process.env.APP_URL || 'http://127.0.0.1:8767/';
const movement = (id, date, type = 'expense', category = 'Otros') => ({ id, type, title: `Movimiento ficticio ${id}`, amount: 10, date, account: 'cash', category, status: 'done', created: `${date}T12:00:00Z` });
const fixture = { version: 1, device: 'historial-ficticio', revision: 0, updatedAt: '2026-11-02T00:00:00Z',
  accounts: [{ id: 'cash', name: 'Caja ficticia', type: 'cash', opening: 2000 }], lists: [], categories: ['Otros', 'Servicios'], budgets: [], goals: [], debts: [], settings: {},
  transactions: [
    ...Array.from({ length: 95 }, (_, i) => movement(`nov-${i}`, '2026-11-02')),
    movement('nov-otro', '2026-11-01'),
    movement('oct-1', '2026-10-30'),
    movement('oct-2', '2026-10-30', 'income', 'Servicios'),
    movement('sep-1', '2026-09-05'),
    movement('sep-2', '2026-09-04'),
    movement('older-1', '2025-12-31'),
    movement('older-2', '2025-12-30'),
  ] };

async function run(width) {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
    await page.clock.install({ time: new Date('2026-11-02T12:00:00Z') });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.route('https://accounts.google.com/**', route => route.abort());
    await page.addInitScript(({ key, fixture }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(fixture)); }, { key, fixture });
    await page.goto(url);
    const capture = async name => { if (!process.env.CAPTURE_DIR) return; fs.mkdirSync(process.env.CAPTURE_DIR, { recursive: true }); if (await page.locator('#driveToastDismiss').isVisible()) await page.locator('#driveToastDismiss').click(); await page.screenshot({ path: path.join(process.env.CAPTURE_DIR, `${name}-${width}.png`), fullPage: width >= 1024 }); };
    assert.equal(await page.locator('[data-action="showHistory"],[data-action="showPlanning"]').count(), 0);
    assert.equal(await page.locator('#movementYear').inputValue(), '2026');
    assert.equal(await page.locator('#movementMonth').inputValue(), '11');
    assert.equal(await page.locator('.movement-results .transaction').count(), 96);
    assert.equal(await page.locator('.projection-details .projection-icon svg').count(), 1);
    assert.equal(await page.locator('.movement-filter-line > .movement-more-filters').count(), 1);
    const filterTops = await Promise.all(['#movementMonth', '#movementYear', '#historyStatus', '.movement-more-filters summary']
      .map(selector => page.locator(selector).boundingBox().then(box => Math.round(box.y))));
    assert.equal(Math.max(...filterTops) - Math.min(...filterTops) <= 2, true);
    assert.equal(await page.locator('.movement-date').count(), 2);
    assert.match(await page.locator('.movement-date').first().locator('.movement-date-label').textContent(), /2 de noviembre de 2026/i);
    assert.equal(await page.locator('.movement-date').first().locator('.date-group-body').isVisible(), true);
    assert.match(await page.locator('.movement-date').nth(1).locator('.movement-date-label').textContent(), /1 de noviembre de 2026/i);
    assert.equal(await page.locator('.movement-date').nth(1).locator('.date-group-body').isVisible(), false);
    await page.locator('.movement-date').nth(1).locator('.date-toggle').click();
    assert.equal(await page.locator('.movement-date').nth(1).locator('.date-group-body').isVisible(), true);
    await page.evaluate(() => scrollTo(0, 0));
    await capture('movimientos-mes');

    await page.evaluate(({ key, fixture }) => {
      const db = structuredClone(fixture);
      db.transactions = Array.from({ length: 8 }, (_, index) => ({
        ...fixture.transactions[0], id: `fecha-${index}`, title: `Fecha ficticia ${index}`,
        date: `2026-11-${String(9 - index).padStart(2, '0')}`,
        created: `2026-11-${String(9 - index).padStart(2, '0')}T12:00:00Z`,
      }));
      localStorage.setItem(key, JSON.stringify(db));
    }, { key, fixture });
    await page.reload();
    const limitedStorage = await page.evaluate(key => localStorage.getItem(key), key);
    assert.equal(await page.locator('.movement-date').count(), 5);
    assert.match(await page.locator('.movement-date').first().textContent(), /9 de noviembre de 2026/i);
    assert.match(await page.locator('.movement-date').last().textContent(), /5 de noviembre de 2026/i);
    assert.match(await page.locator('[data-action="toggleMovementDates"]').textContent(), /Ver 3 fechas más/);
    await capture('movimientos-limite-fechas');
    await page.locator('[data-action="toggleMovementDates"]').click();
    assert.equal(await page.locator('.movement-date').count(), 8);
    assert.match(await page.locator('[data-action="toggleMovementDates"]').textContent(), /Ver menos/);
    await page.locator('[data-action="toggleMovementDates"]').click();
    assert.equal(await page.locator('.movement-date').count(), 5);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), limitedStorage);
    await page.evaluate(({ key, fixture }) => localStorage.setItem(key, JSON.stringify(fixture)), { key, fixture });
    await page.reload();

    await page.locator('#movementMonth').selectOption('10');
    assert.equal(await page.locator('.movement-results .transaction').count(), 2);
    await page.locator('.movement-more-filters summary').click();
    await page.locator('#historyCategory').selectOption('Servicios');
    assert.equal(await page.locator('.movement-results .transaction').count(), 1);
    assert.equal(await page.locator('.transaction[data-id="oct-2"]').count(), 1);
    await page.locator('#historyCategory').selectOption('');
    await page.locator('#historyType').selectOption('expense');
    assert.equal(await page.locator('.movement-results .transaction').count(), 1);
    assert.equal(await page.locator('.transaction[data-id="oct-1"]').count(), 1);
    await page.locator('#historyType').selectOption('');
    await page.locator('#searchToggle').click();
    await page.locator('#search').fill('oct-1');
    assert.equal(await page.locator('.movement-results .transaction').count(), 1);
    assert.equal(await page.locator('.movement-more-filters').evaluate(element => element.open), true);
    await page.locator('#search').fill('');

    await page.locator('#movementMonth').selectOption('');
    await page.locator('#movementYear').selectOption('');
    assert.equal(await page.locator('.movement-results .transaction').count(), 100);
    assert.match(await page.locator('[data-action="moreHistory"]').textContent(), /2 restantes/);
    await page.locator('[data-action="moreHistory"]').click();
    assert.equal(await page.locator('.movement-results .transaction').count(), 102);
    assert.equal(await page.locator('.movement-month').count(), 4);
    await capture('movimientos-varios-meses');

    const nav = width < 1024 ? '#nav' : '#desktopNav';
    await page.locator(`${nav} [data-page="Cuentas"]`).click();
    await page.locator(`${nav} [data-page="Inicio"]`).click();
    assert.equal(await page.locator('#movementMonth').inputValue(), '');
    assert.equal(await page.locator('#movementYear').inputValue(), '');

    await page.evaluate(key => { const db = JSON.parse(localStorage.getItem(key)); db.transactions = [db.transactions[0]]; localStorage.setItem(key, JSON.stringify(db)); }, key);
    await page.reload();
    assert.equal(await page.locator('.movement-results .transaction').count(), 1);
    await page.evaluate(key => { const db = JSON.parse(localStorage.getItem(key)); db.transactions = []; localStorage.setItem(key, JSON.stringify(db)); }, key);
    await page.reload();
    assert.equal(await page.locator('.movement-results .transaction').count(), 0);
    assert.match(await page.locator('.movements .empty').textContent(), /Sin movimientos/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
    console.log(`ok - vista única mensual y archivo completo a ${width}px`);
  } finally { await browser.close(); }
}

(async () => { for (const width of [375, 1280]) await run(width); })().catch(error => { console.error(error); process.exitCode = 1; });
