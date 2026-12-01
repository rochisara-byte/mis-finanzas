const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const key = 'mis-finanzas-offline-v1';
const url = process.env.APP_URL || 'http://127.0.0.1:8766/';
const testNow = '2026-11-15T17:00:00.000Z';
const day = '2026-11-15';
const captureDir = process.env.CAPTURE_DIR;
const fixture = {
  version: 1, device: 'ficticio', revision: 0, updatedAt: testNow,
  accounts: [{ id: 'cash', name: 'Caja ficticia', type: 'cash', opening: 1000 }],
  lists: [{ id: 'home', name: 'Hogar ficticio' }], categories: ['Servicios', 'Otros'],
  budgets: [], goals: [], debts: [], settings: {},
  transactions: [
    { id: 'r1', type: 'expense', title: 'Servicio ficticio', amount: 80, recurrenceAmount: 100,
      category: 'Servicios', date: day, account: 'cash', list: 'home', status: 'pending', repeat: 'monthly',
      created: testNow },
    { id: 'past', type: 'income', title: 'Ingreso ficticio', amount: 200, category: 'Otros',
      date: day, account: 'cash', status: 'done', repeat: '', completedAt: testNow,
      created: testNow },
  ],
};

async function run(width) {
  const browser = await chromium.launch({ headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
    await page.clock.install({ time: new Date(testNow) });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://accounts.google.com/**', route => route.abort());
    await page.addInitScript(({ key, fixture }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(fixture));
      window.google = { accounts: { oauth2: { initTokenClient(options) {
        return { requestAccessToken() { options.callback({ error: 'access_denied' }); } };
      } } } };
    }, { key, fixture });
    await page.goto(url);
    const capture=async name=>{if(!captureDir)return;fs.mkdirSync(captureDir,{recursive:true});if(await page.locator('#driveToastDismiss').isVisible())await page.locator('#driveToastDismiss').click();await page.screenshot({path:path.join(captureDir,`${name}-${width}.png`),fullPage:true})};
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      headingFont: getComputedStyle(document.querySelector('.agenda-heading h2')).fontFamily,
      listFont: getComputedStyle(document.querySelector('.item strong')).fontFamily,
    }));
    assert.equal(layout.overflow, false, `sin desplazamiento horizontal a ${width}px`);
    assert.equal(layout.headingFont, layout.listFont, `tipografía coherente a ${width}px`);
    assert.equal(await page.locator('.agenda-heading h2').textContent(), 'Movimientos');
    assert.equal(await page.locator('.agenda-main-head h3').textContent().then(s => s.trim()), 'Pendientes 1');
    assert.equal(await page.locator('.agenda-group').count(), 1, 'los grupos vacíos deben ocultarse');
    assert.equal(await page.locator('[data-action="toggleCompleted"]').getAttribute('aria-expanded'), 'false');
    assert.equal(await page.locator('#main .transaction').count(), 1);
    await page.locator('#searchToggle').click();
    const search = page.locator('#search');
    assert.equal(await page.locator('.filters-panel').evaluate(el => el.open), true);
    await search.pressSequentially('S');
    assert.equal(await page.locator('.filters-panel').evaluate(el => el.open), true, 'la primera letra no debe cerrar la búsqueda');
    assert.equal(await search.evaluate(el => document.activeElement === el), true);
    await search.pressSequentially('ervicio ficticio');
    assert.equal(await search.inputValue(), 'Servicio ficticio');
    assert.equal(await page.locator('#main .transaction').count(), 1);
    await search.press('Backspace');
    assert.equal(await search.inputValue(), 'Servicio fictici');
    await search.evaluate(el => el.setSelectionRange(3, 3));
    await search.press('X');
    assert.equal(await search.inputValue(), 'SerXvicio fictici');
    assert.equal(await search.evaluate(el => el.selectionStart), 4);
    await search.press('Backspace');
    assert.equal(await search.inputValue(), 'Servicio fictici');
    await search.fill('');
    assert.equal(await page.locator('#main .transaction').count(), 1);
    await page.locator('[data-filter="Gastos"]').click();
    await page.locator('#searchToggle').click();
    await page.locator('#listFilter').selectOption('home');
    await page.locator('#accountFilter').selectOption('cash');
    await page.locator('#search').fill('Servicio ficticio');
    assert.equal(await page.locator('#main .transaction').count(), 1);
    await page.locator('#agendaPeriod').selectOption('7');
    assert.equal(await page.locator('.filters-panel').evaluate(el => el.open), true);
    assert.equal(await page.locator('#search').inputValue(), 'Servicio ficticio');
    await page.locator('.filters-panel > summary').click();
    assert.equal(await page.locator('.filters-panel').evaluate(el => el.open), false, 'el cierre voluntario debe funcionar');
    await page.locator('#searchToggle').click();
    assert.equal(await page.locator('#search').inputValue(), 'Servicio ficticio');
    await page.locator('#search').fill('');
    await page.locator('[data-filter="Todos"]').click();
    await page.locator('#searchToggle').click();
    await page.locator('#listFilter').selectOption('');
    await page.locator('#accountFilter').selectOption('');
    await page.locator('#agendaPeriod').selectOption('7');
    await page.reload();
    assert.equal(await page.locator('#agendaPeriod').inputValue(), '7');
    await page.locator('[data-group="today:"]').click();
    await page.locator('[data-date^="today:"]').click();
    await page.locator('.transaction[data-id="r1"] [data-action="toggle"]').click();
    const records = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)).transactions, key);
    let all = await records();
    assert.equal(all.find(t => t.id === 'r1').amount, 80);
    const next = all.find(t => t.recurrenceParentId === 'r1');
    assert.equal(next.amount, 100);
    assert.equal(await page.locator('.agenda-completed').textContent().then(s => s.includes('Completados')), true);
    assert.equal(await page.locator('.agenda-group').count(), 0);
    assert.equal(await page.locator('.agenda-empty').textContent(), 'No tienes movimientos pendientes para este período');
    await capture('inicio-vacio');
    assert.equal(await page.locator('[data-action="toggleCompleted"]').getAttribute('aria-expanded'), 'false');
    await page.locator('[data-action="toggleCompleted"]').click();
    assert.equal(await page.locator('.agenda-completed-body .transaction').count(), 2);
    await page.locator('[data-action="toggleCompleted"]').click();
    assert.equal(await page.locator('.agenda-completed-body').count(), 0);
    await page.locator('[data-action="undoMovement"]').click();
    all = await records();
    assert.equal(all.find(t => t.id === 'r1').status, 'pending');
    assert.equal(all.length, 3);
    assert.equal(await page.locator('[data-group="today:"]').getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('[data-date^="today:"]').getAttribute('aria-expanded'), 'true');
    await page.locator('.transaction[data-id="r1"] [data-action="toggle"]').click();
    assert.equal((await records()).length, 3);
    await page.locator('[data-action="showHistory"]').click();
    assert.equal(await page.locator('.transaction[data-id="past"]').count(), 1);
    if (await page.locator(`[data-month="history-month:${day.slice(0, 7)}"]`).getAttribute('aria-expanded') === 'false')
      await page.locator(`[data-month="history-month:${day.slice(0, 7)}"]`).click();
    if (await page.locator(`.date-toggle[data-date="history:${day}"]`).getAttribute('aria-expanded') === 'false')
      await page.locator(`.date-toggle[data-date="history:${day}"]`).click();
    await page.locator('.transaction[data-id="r1"] [data-action="actions"]').click();
    await page.locator('[data-action="edit"][data-id="r1"]').click();
    await page.locator('#modal .quick-details > summary').click();
    await page.locator('#modal .recurrence-habitual > summary').click();
    await page.locator('#modal [name="recurrenceAmount"]').fill('120');
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#modal .quick-save').click();
    await page.waitForFunction(({ key, id }) => JSON.parse(localStorage.getItem(key)).transactions.find(t => t.id === id)?.amount === 120,
      { key, id: next.id });
    all = await records();
    assert.equal(all.find(t => t.id === 'r1').amount, 80);
    assert.equal(all.find(t => t.id === next.id).amount, 120);
    await page.locator('#historyStatus').selectOption('pending');
    assert.equal(await page.locator('.transaction[data-id="past"]').count(), 0);
    await page.reload();
    assert.equal((await records()).length, 3);
    await page.evaluate(({key,day})=>{const db=JSON.parse(localStorage.getItem(key));db.transactions=Array.from({length:24},(_,i)=>({id:`many-${i}`,type:'expense',title:`Pendiente ficticio ${i}`,amount:10+i,date:i<8?'2020-01-01':i<16?day:'2030-01-01',account:'cash',status:'pending',repeat:'',created:new Date().toISOString()}));localStorage.setItem(key,JSON.stringify(db))},{key,day});
    await page.reload();
    assert.equal(await page.locator('.agenda-main-head h3').textContent().then(s=>s.trim()), 'Pendientes 16');
    await page.locator('#searchToggle').click();
    await page.locator('#agendaPeriod').selectOption('30');
    assert.equal(await page.locator('.agenda-main-head h3').textContent().then(s=>s.trim()), 'Pendientes 16');
    await page.locator('#agendaPeriod').selectOption('all');
    assert.equal(await page.locator('.agenda-group').count(), 3);
    assert.equal(await page.locator('.agenda-main-head h3').textContent().then(s=>s.trim()), 'Pendientes 24');
    const firstGroup = page.locator('.agenda-group').first();
    await firstGroup.locator('.agenda-group-toggle').click();
    await firstGroup.locator('.month-toggle').click();
    await firstGroup.locator('[data-action="toggleDate"]').click();
    assert.equal(await firstGroup.locator('.date-group-body').isVisible(),true);
    await capture('inicio-movimientos');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`ok - agenda, pago, reversión, historial y recarga a ${width}px`);
  } finally { await browser.close(); }
}

(async () => { for(const width of [320,375,768,1280,1440])await run(width); })().catch(error => { console.error(error); process.exitCode = 1; });
