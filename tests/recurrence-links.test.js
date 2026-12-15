const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const key = 'mis-finanzas-offline-v1';
const root = path.resolve(__dirname, '..');
const files = new Map([
  ['', ['index.html', 'text/html; charset=utf-8']],
  ['index.html', ['index.html', 'text/html; charset=utf-8']],
  ['calendar-sync.js', ['calendar-sync.js', 'text/javascript; charset=utf-8']],
  ['calendar-ui.js', ['calendar-ui.js', 'text/javascript; charset=utf-8']],
]);

function fixture(day) {
  return { version: 1, device: 'recurrence-links-fictitious', revision: 0, updatedAt: '2026-11-30T12:00:00Z',
    accounts: [{ id: 'cash', name: 'Cash fictitious', type: 'cash', opening: 1000000 }],
    lists: [{ id: 'home', name: 'Home fictitious' }], categories: ['Food'],
    transactions: [{ id: 'market', type: 'expense', title: 'Market', amount: 400000, category: 'Food',
      date: day, account: 'cash', toAccount: '', list: 'home', status: 'pending', repeat: 'monthly',
      recurrenceAmount: 400000, recurrenceRootId: 'market', recurrenceLinkable: true, notes: '', linkKind: '', linkId: '',
      attachment: '', star: false, created: '2026-11-30T12:00:00Z' }],
    budgets: [], goals: [], debts: [], settings: {} };
}

function serverForTest() {
  return http.createServer((request, response) => {
    const name = new URL(request.url, 'http://localhost').pathname.slice(1);
    const entry = files.get(name);
    if (!entry) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'Content-Type': entry[1], 'Cache-Control': 'no-store' });
    response.end(fs.readFileSync(path.join(root, entry[0])));
  });
}

async function openPage(browser, address, width, buildFixture = fixture) {
  const day = new Date().toLocaleDateString('en-CA');
  const page = await browser.newPage({ viewport: { width, height: width < 600 ? 844 : 900 }, serviceWorkers: 'block' });
  await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)),
    { key, data: buildFixture(day) });
  await page.route('https://accounts.google.com/**', route => route.abort());
  await page.goto(address);
  return page;
}

async function chooseRecurrence(page, title, amount) {
  await page.evaluate(() => transactionForm());
  const form = page.locator('#modal #form');
  await form.locator('#quickEntry').fill(`${title} ${amount}`);
  await form.locator('.quick-details > summary').click();
  await form.locator('[name="linkTarget"]').selectOption('recurrence:market');
  await form.locator('.quick-save').click();
}

async function runFull(browser, address) {
  const page = await openPage(browser, address, 390);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  try {
    await page.evaluate(() => transactionForm());
    let form = page.locator('#modal #form');
    await form.locator('#quickEntry').fill('First market purchase 250000');
    await form.locator('.quick-details > summary').click();
    const option = form.locator('[name="linkTarget"] option[value="recurrence:market"]');
    assert.equal(await option.count(), 1);
    assert.match(await option.textContent(), /Recurrencia · Market/);
    assert.match(await option.textContent(), /falta/);
    await form.locator('[name="linkTarget"]').selectOption('recurrence:market');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await form.locator('.quick-save').click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).transactions.length === 2, key);
    let db = await stored();
    const first = db.transactions.find(t => t.id !== 'market');
    assert.equal(first.linkKind, 'recurrence');
    assert.equal(first.linkId, 'market');
    assert.equal(first.repeat, '');
    assert.equal(db.transactions.find(t => t.id === 'market').status, 'pending');
    assert.deepEqual(await page.evaluate(() => ({ total: total(), due: due(), projected: projected() })),
      { total: 750000, due: 150000, projected: 600000 });
    assert.match(await page.locator('.transaction[data-id="market"] .recurrence-progress').textContent(), /250.000.*150.000/);

    await chooseRecurrence(page, 'Second market purchase', '100000');
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).transactions.length === 3, key);
    assert.deepEqual(await page.evaluate(() => ({ total: total(), due: due(), projected: projected() })),
      { total: 650000, due: 50000, projected: 600000 });

    await page.evaluate(() => transactionForm());
    form = page.locator('#modal #form');
    await form.locator('#quickEntry').fill('Invalid income 50000');
    await form.locator('.quick-details > summary').click();
    await form.locator('[name="type"]').selectOption('income');
    await form.locator('[name="linkTarget"]').selectOption('recurrence:market');
    await form.locator('.quick-save').click();
    assert.match(await form.locator('#saveNotice').textContent(), /Solo los gastos/);
    assert.equal((await stored()).transactions.length, 3);
    await form.locator('[name="type"]').selectOption('expense');
    await form.locator('[name="repeat"]').selectOption('weekly');
    await form.locator('.quick-save').click();
    assert.match(await form.locator('#saveNotice').textContent(), /no puede crear otra recurrencia/);
    assert.equal((await stored()).transactions.length, 3);
    await page.evaluate(() => close());

    await page.evaluate(() => mark('market'));
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).transactions.find(t => t.id === 'market').status === 'done', key);
    db = await stored();
    const closed = db.transactions.find(t => t.id === 'market');
    const next = db.transactions.find(t => t.recurrenceParentId === 'market');
    assert.equal(closed.settledByLinks, true);
    assert.equal(next.amount, 400000);
    assert.equal(next.recurrenceLinkable, true);
    assert.equal(db.transactions.filter(t => t.recurrenceParentId === 'market').length, 1);
    assert.equal(await page.evaluate(() => total()), 650000);

    await page.evaluate(() => transactionForm());
    form = page.locator('#modal #form');
    await form.locator('.quick-details > summary').click();
    assert.equal(await form.locator('[name="linkTarget"] option[value="recurrence:market"]').count(), 0);
    assert.equal(await form.locator(`[name="linkTarget"] option[value="recurrence:${next.id}"]`).count(), 1);
    await page.evaluate(id => transactionForm(id), first.id);
    form = page.locator('#modal #form');
    await form.locator('.quick-details > summary').click();
    assert.equal(await form.locator('[name="linkTarget"]').inputValue(), 'recurrence:market');
    assert.match(await form.locator('[name="linkTarget"] option:checked').textContent(), /cerrada/);

    await page.evaluate(() => close());
    await page.evaluate(() => mark('market'));
    db = await stored();
    assert.equal(db.transactions.find(t => t.id === 'market').status, 'pending');
    assert.equal(db.transactions.find(t => t.id === 'market').settledByLinks, undefined);
    assert.equal(db.transactions.filter(t => t.recurrenceParentId === 'market').length, 1);
    assert.deepEqual(errors, []);
    console.log('ok - vínculos parciales, cierre y validaciones a 390px');
  } finally { await page.close(); }
}

async function runDesktop(browser, address) {
  const page = await openPage(browser, address, 1280);
  try {
    const form = page.locator('#modal[data-inline-quick="true"] #form');
    await form.locator('.quick-details > summary').click();
    assert.equal(await form.locator('[name="linkTarget"] option[value="recurrence:market"]').count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    console.log('ok - Relacionar con recurrencia a 1280px');
  } finally { await page.close(); }
}

async function runOptIn(browser, address) {
  const withFixedRecurrence = day => {
    const data = fixture(day);
    data.transactions.push({ ...data.transactions[0], id: 'rent', title: 'Fixed rent', amount: 500000,
      recurrenceAmount: 500000, recurrenceRootId: 'rent', recurrenceLinkable: undefined });
    return data;
  };
  const page = await openPage(browser, address, 390, withFixedRecurrence);
  const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  try {
    await page.evaluate(() => transactionForm());
    let form = page.locator('#modal #form');
    await form.locator('.quick-details > summary').click();
    assert.equal(await form.locator('[name="linkTarget"] option[value="recurrence:market"]').count(), 1);
    assert.equal(await form.locator('[name="linkTarget"] option[value="recurrence:rent"]').count(), 0);

    await form.locator('#quickEntry').fill('Invalid fixed link 10000');
    await form.locator('[name="linkTarget"]').evaluate(select => {
      select.add(new Option('Fixed rent', 'recurrence:rent'));
      select.value = 'recurrence:rent';
    });
    await form.locator('.quick-save').click();
    assert.match(await form.locator('#saveNotice').textContent(), /habilitada para varios movimientos/);
    assert.equal((await stored()).transactions.length, 2);

    await page.evaluate(() => close());
    await page.evaluate(() => transactionForm('rent'));
    form = page.locator('#modal #form');
    await form.locator('.quick-details > summary').click();
    const toggle = form.locator('[name="recurrenceLinkable"]');
    assert.equal(await toggle.isChecked(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await toggle.check();
    await form.locator('.quick-save').click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).transactions.find(t => t.id === 'rent').recurrenceLinkable === true, key);

    await page.evaluate(() => transactionForm());
    form = page.locator('#modal #form');
    await form.locator('.quick-details > summary').click();
    assert.equal(await form.locator('[name="linkTarget"] option[value="recurrence:rent"]').count(), 1);
    await form.locator('#quickEntry').fill('Partial rent 100000');
    await form.locator('[name="linkTarget"]').selectOption('recurrence:rent');
    await form.locator('.quick-save').click();
    const linkedId = await page.waitForFunction(key => {
      const linked = JSON.parse(localStorage.getItem(key)).transactions.find(t => t.linkId === 'rent');
      return linked?.id || false;
    }, key).then(handle => handle.jsonValue());

    await page.evaluate(() => transactionForm('rent'));
    form = page.locator('#modal #form');
    await form.locator('.quick-details > summary').click();
    await form.locator('[name="recurrenceLinkable"]').uncheck();
    await form.locator('.quick-save').click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).transactions.find(t => t.id === 'rent').recurrenceLinkable === false, key);

    await page.evaluate(() => transactionForm());
    form = page.locator('#modal #form');
    await form.locator('.quick-details > summary').click();
    assert.equal(await form.locator('[name="linkTarget"] option[value="recurrence:rent"]').count(), 0);
    assert.equal(await form.locator('[name="linkTarget"] option[value="recurrence:market"]').count(), 1);

    await page.evaluate(() => close());
    await page.evaluate(id => transactionForm(id), linkedId);
    form = page.locator('#modal #form');
    await form.locator('.quick-details > summary').click();
    assert.equal(await form.locator('[name="linkTarget"]').inputValue(), 'recurrence:rent');
    assert.equal(await form.locator('[name="linkTarget"] option[value="recurrence:rent"]').count(), 1);
    await form.locator('.quick-save').click();
    await page.waitForFunction(({ key, id }) => JSON.parse(localStorage.getItem(key)).transactions
      .some(t => t.id === id && t.linkKind === 'recurrence' && t.linkId === 'rent'), { key, id: linkedId });
    console.log('ok - opt-in de recurrencias relacionables y validación defensiva');
  } finally { await page.close(); }
}

async function runDeleteContinuity(browser, address) {
  const page = await openPage(browser, address, 390);
  try {
    await page.evaluate(() => actionMenu('market'));
    page.once('dialog', async dialog => {
      assert.match(dialog.message(), /solo esta ocurrencia.*continuará/i);
      await dialog.accept();
    });
    await page.locator('[data-action="delete"]').click();
    await page.waitForFunction(key => {
      const data = JSON.parse(localStorage.getItem(key));
      return data.transactions.find(t => t.id === 'market')?.deleted === true
        && data.transactions.some(t => t.recurrenceParentId === 'market' && !t.deleted);
    }, key);
    const result = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      const source = data.transactions.find(t => t.id === 'market');
      const next = data.transactions.find(t => t.recurrenceParentId === 'market' && !t.deleted);
      return { source, next, expectedDate: nextDate(source.date, source.repeat) };
    }, key);
    assert.equal(result.next.date, result.expectedDate);
    assert.equal(result.next.status, 'pending');
    assert.equal(result.next.amount, result.source.recurrenceAmount);
    assert.equal(result.source.deleted, true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    console.log('ok - eliminar una ocurrencia móvil conserva la siguiente fecha');
  } finally { await page.close(); }
}

async function runPlanning(browser, address, width) {
  const withMonthlyAndYearly = day => {
    const data = fixture(day);
    data.transactions.push({ ...data.transactions[0], id: 'insurance', title: 'Annual insurance',
      repeat: 'yearly', recurrenceRootId: 'insurance', recurrenceLinkable: false });
    return data;
  };
  const page = await openPage(browser, address, width, withMonthlyAndYearly);
  try {
    const before = await page.evaluate(key => localStorage.getItem(key), key);
    assert.equal(await page.locator('[data-action="showPlanning"]').count(), 0);
    assert.equal(await page.locator('.transaction[data-id="market"]').count(), 1);
    assert.equal(await page.locator('.transaction[data-id="insurance"]').count(), 1);
    const next = await page.evaluate(() => nextDate(today(), 'monthly'));
    await page.locator('#movementYear').selectOption(next.slice(0, 4));
    await page.locator('#movementMonth').selectOption(next.slice(5, 7));
    assert.equal(await page.locator('.planning-projected').count(), 1);
    assert.match(await page.locator('.planning-projected').textContent(), /Previsto/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const annual = await page.evaluate(() => nextDate(today(), 'yearly'));
    await page.locator('#movementYear').selectOption(annual.slice(0, 4));
    await page.locator('#movementMonth').selectOption(annual.slice(5, 7));
    assert.equal(await page.locator('.planning-projected').count(), 2);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), before);
    assert.equal(await page.locator('#movementYear option').count() >= 3, true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    console.log(`ok - previsiones finitas integradas en Movimientos a ${width}px`);
  } finally { await page.close(); }
}

async function runFinishRecurrence(browser, address) {
  const page = await openPage(browser, address, 390);
  try {
    await page.evaluate(() => actionMenu('market'));
    assert.equal(await page.locator('[data-action="endRecurrence"]').count(), 1);
    page.once('dialog', dialog => dialog.accept());
    await page.locator('[data-action="endRecurrence"]').click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).transactions
      .find(t => t.id === 'market')?.repeat === '', key);
    const next = await page.evaluate(() => nextDate(today(), 'monthly'));
    await page.locator('#movementYear').selectOption(next.slice(0, 4));
    await page.locator('#movementMonth').selectOption(next.slice(5, 7));
    assert.equal(await page.locator('.planning-projected').count(), 0);
    const current = await page.evaluate(() => today());
    await page.locator('#movementYear').selectOption(current.slice(0, 4));
    await page.locator('#movementMonth').selectOption(current.slice(5, 7));
    assert.equal(await page.locator('.planning-row[data-id="market"]').count(), 1);
    console.log('ok - finalizar recurrencia conserva la última fecha y detiene previsiones');
  } finally { await page.close(); }
}

(async () => {
  const server = serverForTest();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox'] });
  try { await runFull(browser, address); await runDesktop(browser, address); await runOptIn(browser, address); await runDeleteContinuity(browser, address); await runPlanning(browser, address, 390); await runPlanning(browser, address, 1280); await runFinishRecurrence(browser, address); }
  finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
