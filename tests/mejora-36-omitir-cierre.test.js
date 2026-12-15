const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const url = process.env.APP_URL || 'http://127.0.0.1:8767/';
const key = 'mis-finanzas-offline-v1';
const base = transactions => ({
  version: 1, device: 'cierre-ficticio', revision: 0, updatedAt: '2026-12-15T12:00:00.000Z',
  accounts: [{ id: 'cash', name: 'Cuenta ficticia', type: 'cash', opening: 2000000 }],
  lists: [], categories: ['Alimentación', 'Otros'], budgets: [{ id: 'food', category: 'Alimentación', amount: 900000 }],
  goals: [], debts: [], settings: {}, transactions,
});
const movement = (id, overrides = {}) => ({
  id, type: 'expense', title: `Movimiento ficticio ${id}`, amount: 100000, category: 'Otros',
  date: '2026-12-15', account: 'cash', toAccount: '', list: '', status: 'pending', repeat: '',
  notes: '', star: false, created: `2026-12-15T${id === 'market' ? '10' : '11'}:00:00.000Z`, ...overrides,
});
const acceptance = base([
  movement('market', { title: 'Mercado mensual', amount: 700000, category: 'Alimentación', repeat: 'monthly',
    recurrenceAmount: 700000, recurrenceRootId: 'market', recurrenceLinkable: true }),
  movement('payment', { title: 'Compra vinculada', amount: 58209, category: 'Alimentación', status: 'done',
    repeat: '', linkKind: 'recurrence', linkId: 'market', completedAt: '2026-12-15T11:00:00.000Z' }),
]);

const digits = value => Number(String(value).replace(/\D/g, ''));

async function run(width) {
  const browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width, height: 920 }, serviceWorkers: 'block' });
    await page.clock.install({ time: new Date('2026-12-15T12:00:00-05:00') });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.route('https://accounts.google.com/**', route => route.abort());
    await page.addInitScript(({ key, fixture }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(fixture)); }, { key, fixture: acceptance });
    await page.goto(url);
    const metric = index => page.locator('.summary-grid .metric').nth(index).locator('b').textContent().then(digits);
    const nav = width >= 1024 ? '#desktopNav' : '#nav';
    const db = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const capture = async name => {
      if (!process.env.CAPTURE_DIR) return;
      fs.mkdirSync(process.env.CAPTURE_DIR, { recursive: true });
      if (await page.locator('#driveToastDismiss').isVisible()) await page.locator('#driveToastDismiss').click();
      await page.screenshot({ path: path.join(process.env.CAPTURE_DIR, `${name}-${width}.png`), fullPage: true });
    };

    assert.equal(await metric(0), 1941791);
    assert.equal(await metric(1), 641791);
    assert.equal(await metric(2), 1300000);
    assert.equal(await page.evaluate(() => window.MisFinanzasCalendar.eligible(JSON.parse(localStorage.getItem('mis-finanzas-offline-v1')).transactions[0])), true);

    await page.locator('.transaction[data-id="market"] [data-action="actions"]').click();
    assert.equal(await page.locator('[data-action="closePeriod"]').count(), 1);
    await page.locator('[data-action="closePeriod"]').click();
    assert.match(await page.locator('#modal').textContent(), /Valor programado.*700\.000.*Total registrado.*58\.209.*Saldo que se omitirá.*641\.791.*8,32/s);
    await page.locator('#form[data-form="close-period"] textarea').fill('Cierre ficticio del periodo');
    await page.locator('#form[data-form="close-period"] button[type="submit"]').click();

    let saved = await db();
    let market = saved.transactions.find(t => t.id === 'market');
    assert.equal(market.status, 'partially_closed');
    assert.equal(market.amount, 700000);
    assert.equal(market.skippedAmount, 641791);
    assert.equal(market.closureReason, 'Cierre ficticio del periodo');
    assert.match(market.closedAt, /^2026-12-15T/);
    const next = saved.transactions.find(t => t.recurrenceParentId === 'market');
    assert.ok(next);
    assert.equal(next.date, '2027-01-15');
    assert.equal(next.amount, 700000);
    assert.equal(next.status, 'pending');
    assert.equal(next.skippedAmount, undefined);
    assert.equal(saved.transactions.length, 3, 'el saldo omitido no crea una transacción');
    assert.equal(await metric(0), 1941791);
    assert.equal(await metric(1), 0);
    assert.equal(await metric(2), 1941791);
    assert.match(await page.locator('.transaction[data-id="market"]').textContent(), /Cerrado parcialmente.*Registrado.*58\.209.*Omitido.*641\.791/s);
    assert.equal(await page.locator('.transaction[data-id="market"] s').count(), 1);
    assert.equal(await page.evaluate(() => window.MisFinanzasCalendar.eligible(JSON.parse(localStorage.getItem('mis-finanzas-offline-v1')).transactions.find(t => t.id === 'market'))), false);
    await capture('cierre-parcial');

    await page.locator('#movementMonth').selectOption('01');
    await page.locator('#movementYear').selectOption('2027');
    assert.equal(await page.locator(`.transaction[data-id="${next.id}"]`).count(), 1, 'la siguiente ocurrencia sigue visible al cambiar de mes');
    assert.match(await page.locator(`.transaction[data-id="${next.id}"]`).textContent(), /Pendiente.*700\.000/s);
    await page.locator('#movementMonth').selectOption('');
    await page.locator('#movementYear').selectOption('');
    await page.locator('#historyStatus').selectOption('partially_closed');
    assert.equal(await page.locator('.transaction[data-id="market"]').count(), 1);
    assert.equal(await page.locator('.movement-results .transaction').count(), 1);
    await page.locator('#historyStatus').selectOption('');
    await page.locator('#movementMonth').selectOption('12');
    await page.locator('#movementYear').selectOption('2026');

    await page.locator(`${nav} [data-page="Análisis"]`).click();
    assert.match(await page.locator('.unused-summary').textContent(), /Gastos omitidos.*0.*Saldos omitidos.*641\.791.*Total no utilizado.*641\.791/s);
    assert.equal(await page.locator('#main>.grid .metric').nth(1).locator('b').textContent().then(digits), 58209);
    assert.match(await page.locator('.budget-row').first().textContent(), /58\.209.*900\.000/s);
    await page.locator('.unused-summary [data-action="showMetricDetail"]').click();
    assert.match(await page.locator('#metric-detail-display').textContent(), /Mercado mensual.*641\.791/s);
    await capture('analisis-no-utilizado');
    await page.locator(`${nav} [data-page="Inicio"]`).click();

    await page.locator('.transaction[data-id="market"] [data-action="actions"]').click();
    assert.equal(await page.locator('[data-action="reopenPeriod"]').count(), 1);
    page.once('dialog', dialog => dialog.accept());
    await page.locator('[data-action="reopenPeriod"]').click();
    saved = await db(); market = saved.transactions.find(t => t.id === 'market');
    assert.equal(market.status, 'pending');
    assert.equal(market.skippedAmount, undefined);
    assert.equal(saved.transactions.filter(t => t.recurrenceParentId === 'market').length, 1);
    assert.equal(await metric(1), 641791);
    assert.equal(await metric(2), 1300000);

    await page.locator('.transaction[data-id="market"] [data-action="actions"]').click();
    await page.locator('[data-action="closePeriod"]').click();
    await page.locator('#form[data-form="close-period"] button[type="submit"]').click();
    saved = await db();
    assert.equal(saved.transactions.filter(t => t.recurrenceParentId === 'market').length, 1, 'repetir el cierre no duplica recurrencias');
    page.once('dialog', dialog => dialog.accept());
    await page.locator('.transaction[data-id="payment"] [data-action="toggle"]').click();
    assert.equal((await db()).transactions.find(t => t.id === 'payment').status, 'done');
    const countBeforeBlockedCopy = (await db()).transactions.length;
    await page.locator('.transaction[data-id="payment"] [data-action="actions"]').click();
    page.once('dialog', dialog => dialog.accept());
    await page.locator('[data-action="duplicate"]').click();
    assert.equal((await db()).transactions.length, countBeforeBlockedCopy, 'un pago de un periodo cerrado no se puede duplicar silenciosamente');
    await page.locator('[data-action="close"]').last().click();

    const scenarios = base([
      movement('expense', { title: 'Gasto único', amount: 150000 }),
      movement('income', { title: 'Ingreso futuro', type: 'income', amount: 500000 }),
      movement('recurring', { title: 'Veterinaria', amount: 100000, repeat: 'monthly', recurrenceAmount: 100000,
        recurrenceRootId: 'recurring', recurrenceLinkable: true }),
      movement('blocked', { title: 'Recurrencia con pago pendiente', amount: 300000, repeat: 'monthly', recurrenceAmount: 300000,
        recurrenceRootId: 'blocked', recurrenceLinkable: true }),
      movement('pending-link', { title: 'Pago todavía pendiente', amount: 20000, linkKind: 'recurrence', linkId: 'blocked' }),
      movement('legacy-done', { title: 'Registro anterior', amount: 10000, status: 'done' }),
    ]);
    await page.evaluate(({ key, scenarios }) => localStorage.setItem(key, JSON.stringify(scenarios)), { key, scenarios });
    await page.reload();
    await page.locator('.transaction[data-id="expense"] [data-action="actions"]').click();
    await page.locator('[data-action="skipMovement"]').click();
    await page.locator('#form[data-form="skip-movement"] textarea').fill('No se realizará');
    await page.locator('#form[data-form="skip-movement"] button[type="submit"]').click();
    saved = await db();
    assert.equal(saved.transactions.find(t => t.id === 'expense').status, 'skipped');
    assert.equal(saved.transactions.find(t => t.id === 'expense').skipReason, 'No se realizará');
    assert.equal(await page.locator('.transaction[data-id="expense"].movement-skipped s').count(), 1);
    await page.locator('.transaction[data-id="expense"] [data-action="actions"]').click();
    page.once('dialog', dialog => dialog.accept());
    await page.locator('[data-action="restoreMovement"]').click();
    assert.equal((await db()).transactions.find(t => t.id === 'expense').status, 'pending');

    await page.locator('.transaction[data-id="income"] [data-action="actions"]').click();
    await page.locator('[data-action="skipMovement"]').click();
    await page.locator('#form[data-form="skip-movement"] button[type="submit"]').click();
    assert.equal((await db()).transactions.find(t => t.id === 'income').status, 'skipped');
    await page.locator('#historyStatus').selectOption('skipped');
    assert.equal(await page.locator('.transaction[data-id="income"]').count(), 1);
    await page.locator('#historyStatus').selectOption('');

    await page.locator('.transaction[data-id="recurring"] [data-action="actions"]').click();
    await page.locator('[data-action="skipMovement"]').click();
    await page.locator('#form[data-form="skip-movement"] button[type="submit"]').click();
    saved = await db();
    assert.equal(saved.transactions.find(t => t.id === 'recurring').status, 'skipped');
    assert.equal(saved.transactions.filter(t => t.recurrenceParentId === 'recurring').length, 1);
    assert.equal(saved.transactions.find(t => t.recurrenceParentId === 'recurring').amount, 100000);
    await page.locator('.transaction[data-id="recurring"] [data-action="actions"]').click();
    page.once('dialog', dialog => dialog.accept());
    await page.locator('[data-action="restoreMovement"]').click();
    assert.equal((await db()).transactions.filter(t => t.recurrenceParentId === 'recurring').length, 1);

    await page.locator('.transaction[data-id="blocked"] [data-action="actions"]').click();
    await page.locator('[data-action="skipMovement"]').click();
    assert.match(await page.locator('#modal').textContent(), /pago vinculado pendiente/i);
    assert.equal(await page.locator('#form[data-form="skip-movement"]').count(), 0);
    assert.equal((await db()).transactions.find(t => t.id === 'blocked').status, 'pending');
    await page.locator('[data-action="close"]').last().click();

    assert.equal((await db()).transactions.find(t => t.id === 'legacy-done').status, 'done');
    assert.deepEqual(errors, []);
    console.log(`ok - omisión y cierre parcial a ${width}px`);
  } finally { await browser.close(); }
}

(async () => { for (const width of [390, 1280]) await run(width); })().catch(error => { console.error(error); process.exit(1); });
