const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('index.html', 'utf8');
const mainScript = html.match(/<script>([\s\S]*?)<\/script>/)[1];

class FakeElement {
  constructor(id = '') {
    this.id = id;
    this.innerHTML = '';
    this.textContent = '';
    this.value = '';
    this.dataset = {};
    this.style = { setProperty() {}, removeProperty() {} };
    this.classList = { add() {}, remove() {}, toggle() {} };
  }
  addEventListener() {}
  setAttribute(name, value) { this[name] = value; }
  querySelector() { return new FakeElement(); }
  querySelectorAll() { return []; }
  closest() { return null; }
  focus() {}
  setSelectionRange() {}
  before() {}
  prepend() {}
  append() {}
  remove() {}
}

class MemoryStorage {
  constructor(seed = {}) {
    this.store = { ...seed };
  }
  getItem(key) {
    return Object.prototype.hasOwnProperty.call(this.store, key) ? this.store[key] : null;
  }
  setItem(key, value) {
    this.store[key] = String(value);
  }
  removeItem(key) {
    delete this.store[key];
  }
}

function makeDocument() {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, new FakeElement(id));
    return elements.get(id);
  };
  return {
    body: new FakeElement('body'),
    addEventListener() {},
    createElement: tag => new FakeElement(tag),
    getElementById: get,
    querySelector: selector => get(selector),
    querySelectorAll: () => [],
  };
}

function runApp(seedStorage = {}) {
  let uuid = 0;
  const context = {
    console,
    localStorage: new MemoryStorage(seedStorage),
    document: makeDocument(),
    navigator: { onLine: true },
    location: { protocol: 'http:' },
    window: { dispatchEvent() {}, addEventListener() {} },
    Event: function Event(type) { this.type = type; },
    alert(message) { throw new Error(`Unexpected alert: ${message}`); },
    confirm() { return true; },
    prompt() { return ''; },
    setTimeout() {},
    clearTimeout() {},
    Blob,
    URL,
    Intl,
    crypto: {
      randomUUID: () => `uuid-${++uuid}`,
    },
  };
  context.window.window = context.window;
  vm.createContext(context);
  vm.runInContext(`${mainScript}
globalThis.__finanzasTest = {
  get db() { return db; },
  set db(value) { db = value; },
  mark,
  nextDate,
  habitualAmount,
  prepareRecurrenceSave,
  setHabitualAmount,
  setRecurrenceLinkable,
  createNextOccurrence,
  deleteMovement,
  finishRecurrence,
  planningProjection,
  recurrenceApplied,
  recurrenceRemaining,
  recurrenceProjectedRemaining,
  pendingExpenseAmount,
  expenseForecastAmount,
  linkedTransactions,
  groupTransactions,
  movementRows,
  movementHorizonEnd,
  today,
  setAgendaPeriod(value) { agendaPeriod = value; },
  setHistoryMode(value) { historyMode = value; },
  setPlanningMode(value) { planningMode = value; },
  setPlanningMonths(value) { planningMonths = value; },
  setMovementPeriod(year, month) { movementYear = year; movementMonth = month; },
  setMovementStatus(value) { historyStatus = value; },
  accountBalance,
  total,
  due,
  future,
  projected,
  persist,
  getUntil() { return until; },
  setUntil(value) { until = value; },
  setProjection(value) { projection = value; },
};`, context);
  return context;
}

function baseDb(overrides = {}) {
  return {
    version: 1,
    device: 'test-device',
    revision: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
    accounts: [
      { id: 'cash', name: 'Cash', type: 'cash', opening: 1000 },
      { id: 'bank', name: 'Bank', type: 'bank', opening: 500 },
      { id: 'card', name: 'Card', type: 'credit', opening: 10000 },
    ],
    lists: [{ id: 'home', name: 'Home' }],
    categories: ['Food', 'Income', 'Transfer'],
    transactions: [],
    budgets: [],
    goals: [],
    debts: [],
    settings: { cloudUrl: '', cloudKey: '', syncId: '', syncSecret: '', lastSync: '' },
    ...overrides,
  };
}

function tx(overrides = {}) {
  return {
    id: 'tx',
    type: 'expense',
    title: 'Rent',
    amount: 100,
    category: 'Food',
    date: '2026-01-31',
    account: 'cash',
    toAccount: '',
    list: 'home',
    status: 'pending',
    repeat: 'monthly',
    recurrenceAmount: 100,
    notes: '',
    linkKind: '',
    linkId: '',
    attachment: '',
    star: false,
    created: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function setDb(app, db) {
  app.__finanzasTest.db = JSON.parse(JSON.stringify(db));
}

function test(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
}

test('creates exactly one next recurring occurrence on first completion', () => {
  const app = runApp();
  setDb(app, baseDb({ transactions: [tx({ id: 'r1' })] }));
  app.__finanzasTest.mark('r1');
  const transactions = app.__finanzasTest.db.transactions;
  const source = transactions.find(t => t.id === 'r1');
  const child = transactions.find(t => t.id !== 'r1');
  assert.strictEqual(transactions.length, 2);
  assert.strictEqual(source.status, 'done');
  assert.strictEqual(child.status, 'pending');
  assert.strictEqual(child.date, '2026-02-28');
  assert.strictEqual(child.recurrenceParentId, 'r1');
  assert.strictEqual(child.recurrenceRootId, 'r1');
  assert.strictEqual(source.generatedNextId, child.id);
});

test('does not duplicate next occurrence after pending done pending done sequence', () => {
  const app = runApp();
  setDb(app, baseDb({ transactions: [tx({ id: 'r1' })] }));
  app.__finanzasTest.mark('r1');
  const firstChildId = app.__finanzasTest.db.transactions.find(t => t.id !== 'r1').id;
  app.__finanzasTest.mark('r1');
  app.__finanzasTest.mark('r1');
  const transactions = app.__finanzasTest.db.transactions;
  assert.strictEqual(transactions.length, 2);
  assert.strictEqual(transactions.find(t => t.id === 'r1').generatedNextId, firstChildId);
});

test('keeps independent identical recurrences separated by explicit relationships', () => {
  const first = tx({ id: 'rent-a' });
  const second = tx({
    id: 'rent-b',
    created: '2026-01-01T00:00:00.000Z',
  });
  const app = runApp();
  setDb(app, baseDb({ transactions: [first, second] }));

  app.__finanzasTest.mark('rent-a');
  let transactions = app.__finanzasTest.db.transactions;
  const firstChild = transactions.find(t => t.recurrenceParentId === 'rent-a');
  assert.strictEqual(transactions.length, 3);
  assert.ok(firstChild);
  assert.strictEqual(transactions.find(t => t.id === 'rent-a').generatedNextId, firstChild.id);
  assert.strictEqual(transactions.find(t => t.id === 'rent-b').generatedNextId, undefined);

  app.__finanzasTest.mark('rent-a');
  app.__finanzasTest.mark('rent-a');
  transactions = app.__finanzasTest.db.transactions;
  assert.strictEqual(transactions.length, 3);
  assert.strictEqual(transactions.find(t => t.id === 'rent-a').generatedNextId, firstChild.id);

  app.__finanzasTest.mark('rent-b');
  transactions = app.__finanzasTest.db.transactions;
  const secondChild = transactions.find(t => t.recurrenceParentId === 'rent-b');
  assert.strictEqual(transactions.length, 4);
  assert.ok(secondChild);
  assert.notStrictEqual(secondChild.id, firstChild.id);
  assert.strictEqual(transactions.find(t => t.id === 'rent-b').generatedNextId, secondChild.id);
});

// Legacy records without explicit recurrence ids are left untouched because
// matching amount/date/title/category can also describe independent payments.
test('does not infer a legacy recurrence from matching financial fields', () => {
  const source = tx({ id: 'legacy-source', status: 'done' });
  const legacyChild = tx({
    id: 'legacy-child',
    date: '2026-02-28',
    status: 'pending',
    created: '2026-02-01T00:00:00.000Z',
  });
  const app = runApp();
  setDb(app, baseDb({ transactions: [source, legacyChild] }));
  app.__finanzasTest.mark('legacy-source');
  app.__finanzasTest.mark('legacy-source');
  const transactions = app.__finanzasTest.db.transactions;
  const sourceAfter = transactions.find(t => t.id === 'legacy-source');
  const untouchedLegacy = transactions.find(t => t.id === 'legacy-child');
  const generated = transactions.find(t => !['legacy-source', 'legacy-child'].includes(t.id));
  assert.strictEqual(transactions.length, 3);
  assert.ok(generated);
  assert.strictEqual(sourceAfter.generatedNextId, generated.id);
  assert.strictEqual(generated.recurrenceParentId, 'legacy-source');
  assert.strictEqual(untouchedLegacy.recurrenceParentId, undefined);
  assert.strictEqual(untouchedLegacy.generatedNextId, undefined);
});

test('leaves ambiguous legacy matches unresolved and creates a new explicit child', () => {
  const source = tx({ id: 'legacy-source', status: 'done' });
  const legacyChildA = tx({
    id: 'legacy-child-a',
    date: '2026-02-28',
    status: 'pending',
    created: '2026-02-01T00:00:00.000Z',
  });
  const legacyChildB = tx({
    id: 'legacy-child-b',
    date: '2026-02-28',
    status: 'pending',
    created: '2026-02-02T00:00:00.000Z',
  });
  const app = runApp();
  setDb(app, baseDb({ transactions: [source, legacyChildA, legacyChildB] }));
  app.__finanzasTest.mark('legacy-source');
  app.__finanzasTest.mark('legacy-source');
  const transactions = app.__finanzasTest.db.transactions;
  const sourceAfter = transactions.find(t => t.id === 'legacy-source');
  const generated = transactions.find(t => !['legacy-source', 'legacy-child-a', 'legacy-child-b'].includes(t.id));
  assert.strictEqual(transactions.length, 4);
  assert.ok(generated);
  assert.strictEqual(sourceAfter.generatedNextId, generated.id);
  assert.notStrictEqual(sourceAfter.generatedNextId, 'legacy-child-a');
  assert.notStrictEqual(sourceAfter.generatedNextId, 'legacy-child-b');
  assert.strictEqual(generated.recurrenceParentId, 'legacy-source');
  assert.strictEqual(transactions.find(t => t.id === 'legacy-child-a').recurrenceParentId, undefined);
  assert.strictEqual(transactions.find(t => t.id === 'legacy-child-b').recurrenceParentId, undefined);
});

test('editing or postponing a completed recurring source does not create another child', () => {
  const app = runApp();
  setDb(app, baseDb({ transactions: [tx({ id: 'r1' })] }));
  app.__finanzasTest.mark('r1');
  app.__finanzasTest.mark('r1');
  app.__finanzasTest.db.transactions.find(t => t.id === 'r1').date = '2026-02-02';
  app.__finanzasTest.mark('r1');
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 2);
});

test('non recurring movements keep previous behavior', () => {
  const app = runApp();
  setDb(app, baseDb({ transactions: [tx({ id: 'n1', repeat: '', type: 'income', amount: 200 })] }));
  app.__finanzasTest.mark('n1');
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 1);
  assert.strictEqual(app.__finanzasTest.db.transactions[0].status, 'done');
  assert.strictEqual(app.__finanzasTest.accountBalance('cash'), 1200);
});

test('balances and projections ignore deleted movements and preserve financial rules', () => {
  const app = runApp();
  setDb(app, baseDb({
    transactions: [
      tx({ id: 'income', type: 'income', amount: 100, status: 'done', repeat: '', category: 'Income' }),
      tx({ id: 'expense', type: 'expense', amount: 30, status: 'done', repeat: '' }),
      tx({ id: 'transfer', type: 'transfer', amount: 200, status: 'done', repeat: '', toAccount: 'bank' }),
      tx({ id: 'pending-expense', type: 'expense', amount: 50, status: 'pending', repeat: '' }),
      tx({ id: 'pending-income', type: 'income', amount: 70, status: 'pending', repeat: '' }),
      tx({ id: 'deleted', type: 'expense', amount: 999, status: 'done', repeat: '', deleted: true }),
    ],
  }));
  app.__finanzasTest.setUntil('2026-12-31');
  assert.strictEqual(app.__finanzasTest.accountBalance('cash'), 870);
  assert.strictEqual(app.__finanzasTest.accountBalance('bank'), 700);
  assert.strictEqual(app.__finanzasTest.total(), 1570);
  assert.strictEqual(app.__finanzasTest.due(), 50);
  assert.strictEqual(app.__finanzasTest.projected(), 1520);
  app.__finanzasTest.setProjection('expected');
  assert.strictEqual(app.__finanzasTest.future(), 70);
  assert.strictEqual(app.__finanzasTest.projected(), 1590);
});

test('deleted recurring records do not generate occurrences or duplicate deleted children', () => {
  const app = runApp();
  setDb(app, baseDb({ transactions: [tx({ id: 'deleted-source', deleted: true })] }));
  app.__finanzasTest.mark('deleted-source');
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 1);
  assert.strictEqual(app.__finanzasTest.db.transactions[0].status, 'pending');

  setDb(app, baseDb({ transactions: [tx({ id: 'r1' })] }));
  app.__finanzasTest.mark('r1');
  const child = app.__finanzasTest.db.transactions.find(t => t.id !== 'r1');
  child.deleted = true;
  app.__finanzasTest.mark('r1');
  app.__finanzasTest.mark('r1');
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 2);
});

test('deleting an unpaid recurring occurrence preserves the series at the next date', () => {
  const app = runApp();
  setDb(app, baseDb({ transactions: [tx({ id: 'vet', title: 'Veterinaria', date: '2026-11-17' })] }));
  assert.strictEqual(app.__finanzasTest.deleteMovement('vet'), true);
  const source = app.__finanzasTest.db.transactions.find(t => t.id === 'vet');
  const next = app.__finanzasTest.db.transactions.find(t => t.recurrenceParentId === 'vet');
  assert.strictEqual(source.deleted, true);
  assert.strictEqual(next.date, '2026-12-17');
  assert.strictEqual(next.status, 'pending');
  assert.strictEqual(next.amount, 100);
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 2);
});

test('deleting a recurring occurrence reuses an existing next occurrence without duplicates', () => {
  const source = tx({ id: 'vet', date: '2026-11-17', generatedNextId: 'vet-dec' });
  const next = tx({ id: 'vet-dec', date: '2026-12-17', recurrenceParentId: 'vet', recurrenceRootId: 'vet' });
  const app = runApp();
  setDb(app, baseDb({ transactions: [source, next] }));
  assert.strictEqual(app.__finanzasTest.deleteMovement('vet'), true);
  assert.strictEqual(app.__finanzasTest.db.transactions.find(t => t.id === 'vet').deleted, true);
  assert.strictEqual(app.__finanzasTest.db.transactions.find(t => t.id === 'vet-dec').deleted, undefined);
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 2);
});

test('deleting a non recurring movement keeps previous behavior', () => {
  const app = runApp();
  setDb(app, baseDb({ transactions: [tx({ id: 'single', repeat: '' })] }));
  assert.strictEqual(app.__finanzasTest.deleteMovement('single'), true);
  assert.strictEqual(app.__finanzasTest.db.transactions[0].deleted, true);
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 1);
});

test('an incomplete legacy recurrence is not deleted when its next value cannot be preserved', () => {
  const app = runApp();
  setDb(app, baseDb({ transactions: [tx({ id: 'legacy', recurrenceAmount: undefined })] }));
  assert.strictEqual(app.__finanzasTest.deleteMovement('legacy'), false);
  assert.strictEqual(app.__finanzasTest.db.transactions[0].deleted, undefined);
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 1);
});

test('recurrence relationship persists after saving and reloading', () => {
  const app = runApp();
  setDb(app, baseDb({ transactions: [tx({ id: 'r1' })] }));
  app.__finanzasTest.mark('r1');
  const stored = { ...app.localStorage.store };
  const reloaded = runApp(stored);
  const transactions = reloaded.__finanzasTest.db.transactions;
  const source = transactions.find(t => t.id === 'r1');
  const child = transactions.find(t => t.id !== 'r1');
  assert.strictEqual(transactions.length, 2);
  assert.strictEqual(source.generatedNextId, child.id);
  assert.strictEqual(child.recurrenceParentId, 'r1');
});

test('an exceptional paid amount never becomes the next monthly habitual amount', () => {
  const app = runApp();
  setDb(app, baseDb({ transactions: [tx({ id: 'utility', amount: 80, recurrenceAmount: 100 })] }));
  app.__finanzasTest.mark('utility');
  const [paid, next] = app.__finanzasTest.db.transactions;
  assert.strictEqual(paid.amount, 80);
  assert.strictEqual(next.amount, 100);
  assert.strictEqual(next.recurrenceAmount, 100);
  app.__finanzasTest.mark('utility');
  app.__finanzasTest.mark('utility');
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 2);
  assert.strictEqual(next.amount, 100);
});

test('linked realized expenses reduce only the outstanding recurrence projection', () => {
  const target = tx({ id: 'market', title: 'Market', amount: 400, recurrenceAmount: 400 });
  const first = tx({ id: 'market-first', title: 'First purchase', amount: 250, status: 'done', repeat: '',
    recurrenceAmount: undefined, linkKind: 'recurrence', linkId: 'market' });
  const app = runApp();
  setDb(app, baseDb({ transactions: [target, first] }));
  app.__finanzasTest.setUntil('2026-01-31');
  assert.strictEqual(app.__finanzasTest.recurrenceApplied(target), 250);
  assert.strictEqual(app.__finanzasTest.recurrenceRemaining(target), 150);
  assert.strictEqual(app.__finanzasTest.accountBalance('cash'), 750);
  assert.strictEqual(app.__finanzasTest.total(), 1250);
  assert.strictEqual(app.__finanzasTest.due(), 150);
  assert.strictEqual(app.__finanzasTest.projected(), 1100);
});

test('pending linked expenses and the recurrence never count twice in projections', () => {
  const target = tx({ id: 'market', title: 'Market', amount: 400, recurrenceAmount: 400 });
  const paid = tx({ id: 'paid', amount: 250, status: 'done', repeat: '', recurrenceAmount: undefined,
    linkKind: 'recurrence', linkId: 'market' });
  const planned = tx({ id: 'planned', amount: 100, status: 'pending', repeat: '', recurrenceAmount: undefined,
    linkKind: 'recurrence', linkId: 'market' });
  const later = tx({ id: 'later', amount: 25, date: '2026-02-01', status: 'pending', repeat: '',
    recurrenceAmount: undefined, linkKind: 'recurrence', linkId: 'market' });
  const app = runApp();
  setDb(app, baseDb({ transactions: [target, paid, planned, later] }));
  app.__finanzasTest.setUntil('2026-01-31');
  assert.strictEqual(app.__finanzasTest.recurrenceProjectedRemaining(target, '2026-01-31'), 50);
  assert.strictEqual(app.__finanzasTest.due(), 150);
  assert.strictEqual(app.__finanzasTest.projected(), 1100);
});

test('overruns never produce a negative outstanding recurrence', () => {
  const target = tx({ id: 'market', amount: 400, recurrenceAmount: 400 });
  const paid = tx({ id: 'paid', amount: 450, status: 'done', repeat: '', recurrenceAmount: undefined,
    linkKind: 'recurrence', linkId: 'market' });
  const app = runApp();
  setDb(app, baseDb({ transactions: [target, paid] }));
  app.__finanzasTest.setUntil('2026-01-31');
  assert.strictEqual(app.__finanzasTest.recurrenceRemaining(target), 0);
  assert.strictEqual(app.__finanzasTest.due(), 0);
  assert.strictEqual(app.__finanzasTest.total(), 1050);
  assert.strictEqual(app.__finanzasTest.projected(), 1050);
});

test('closing a recurrence with linked expenses does not charge the target again', () => {
  const target = tx({ id: 'market', title: 'Market', amount: 400, recurrenceAmount: 400, recurrenceLinkable: true });
  const paid = tx({ id: 'paid', amount: 250, status: 'done', repeat: '', recurrenceAmount: undefined,
    linkKind: 'recurrence', linkId: 'market' });
  const app = runApp();
  setDb(app, baseDb({ transactions: [target, paid] }));
  app.__finanzasTest.mark('market');
  const closed = app.__finanzasTest.db.transactions.find(t => t.id === 'market');
  const next = app.__finanzasTest.db.transactions.find(t => t.recurrenceParentId === 'market');
  assert.strictEqual(closed.status, 'done');
  assert.strictEqual(closed.settledByLinks, true);
  assert.strictEqual(app.__finanzasTest.accountBalance('cash'), 750);
  assert.strictEqual(next.amount, 400);
  assert.strictEqual(next.recurrenceLinkable, true);
  assert.strictEqual(next.settledByLinks, false);
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 3);
  app.__finanzasTest.mark('market');
  assert.strictEqual(closed.status, 'pending');
  assert.strictEqual(closed.settledByLinks, undefined);
  assert.strictEqual(app.__finanzasTest.accountBalance('cash'), 750);
});

test('the multi-movement setting propagates through an existing recurrence series', () => {
  const root = tx({ id: 'market', recurrenceLinkable: undefined });
  const next = tx({ id: 'market-next', recurrenceParentId: 'market', recurrenceRootId: 'market', recurrenceLinkable: undefined });
  const app = runApp();
  setDb(app, baseDb({ transactions: [root, next] }));
  const savedRoot = app.__finanzasTest.db.transactions.find(t => t.id === 'market');
  const savedNext = app.__finanzasTest.db.transactions.find(t => t.id === 'market-next');
  app.__finanzasTest.setRecurrenceLinkable(savedRoot, true);
  assert.strictEqual(savedRoot.recurrenceLinkable, true);
  assert.strictEqual(savedNext.recurrenceLinkable, true);
  app.__finanzasTest.setRecurrenceLinkable(savedNext, false);
  assert.strictEqual(savedRoot.recurrenceLinkable, false);
  assert.strictEqual(savedNext.recurrenceLinkable, false);
});

test('deleted or reverted linked expenses are recalculated without migrating old records', () => {
  const target = tx({ id: 'market', amount: 400, recurrenceAmount: 400 });
  const paid = tx({ id: 'paid', amount: 250, status: 'done', repeat: '', recurrenceAmount: undefined,
    linkKind: 'recurrence', linkId: 'market' });
  const legacy = tx({ id: 'legacy', amount: 30, status: 'done', repeat: '', recurrenceAmount: undefined,
    linkKind: '', linkId: '', settledByLinks: undefined });
  const app = runApp();
  setDb(app, baseDb({ transactions: [target, paid, legacy] }));
  assert.strictEqual(app.__finanzasTest.recurrenceRemaining(target), 150);
  app.__finanzasTest.db.transactions.find(t => t.id === 'paid').status = 'pending';
  assert.strictEqual(app.__finanzasTest.recurrenceApplied(target), 0);
  assert.strictEqual(app.__finanzasTest.recurrenceRemaining(target), 400);
  app.__finanzasTest.db.transactions.find(t => t.id === 'paid').deleted = true;
  assert.strictEqual(app.__finanzasTest.linkedTransactions('recurrence', 'market').length, 0);
  assert.strictEqual(app.__finanzasTest.accountBalance('cash'), 970);
});

test('custom recurrence and habitual change preserve individual future exceptions', () => {
  const root = tx({ id: 'custom', repeat: 'weeks:2', date: '2027-01-01', status: 'done', amount: 80, recurrenceAmount: 100 });
  const normal = tx({ id: 'normal', date: '2027-01-15', repeat: 'weeks:2', amount: 100, recurrenceAmount: 100, recurrenceParentId: 'custom', recurrenceRootId: 'custom' });
  const exception = tx({ id: 'exception', date: '2027-01-29', repeat: 'weeks:2', amount: 65, amountAdjusted: true, recurrenceAmount: 100, recurrenceParentId: 'normal', recurrenceRootId: 'custom' });
  const app = runApp();
  setDb(app, baseDb({ transactions: [root, normal, exception] }));
  app.__finanzasTest.setHabitualAmount(app.__finanzasTest.db.transactions[0], 120);
  const [savedRoot, savedNormal, savedException] = app.__finanzasTest.db.transactions;
  assert.strictEqual(savedRoot.amount, 80);
  assert.strictEqual(savedNormal.amount, 120);
  assert.strictEqual(savedException.amount, 65);
  assert.strictEqual(savedException.recurrenceAmount, 120);
  app.__finanzasTest.mark('exception');
  const child = app.__finanzasTest.db.transactions.find(t => t.recurrenceParentId === 'exception');
  assert.strictEqual(child.amount, 120);
  assert.strictEqual(child.date, '2027-02-12');
});

test('ambiguous legacy recurring amount requires review, without changing history', () => {
  const old = tx({ id: 'old', amount: 80, recurrenceAmount: undefined, status: 'done' });
  const pending = tx({ id: 'old-next', amount: 100, recurrenceAmount: undefined, recurrenceParentId: 'old', date: '2027-01-01' });
  const app = runApp();
  setDb(app, baseDb({ transactions: [old, pending] }));
  const [source, next] = app.__finanzasTest.db.transactions;
  assert.strictEqual(app.__finanzasTest.habitualAmount(next), null);
  assert.strictEqual(app.__finanzasTest.createNextOccurrence(next), null);
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 2);
  assert.throws(() => app.__finanzasTest.prepareRecurrenceSave({ ...next }, next, ''), /valor habitual/);
  assert.strictEqual(source.amount, 80);
  app.__finanzasTest.setHabitualAmount(next, 100);
  assert.strictEqual(source.amount, 80);
  assert.strictEqual(app.__finanzasTest.habitualAmount(next), 100);
});

test('the unified movement view keeps completed and pending records together and filterable', () => {
  const day = new Date().toLocaleDateString('en-CA');
  const app = runApp();
  setDb(app, baseDb({ transactions: [
    tx({ id: 'pending', date: day, repeat: '', status: 'pending' }),
    tx({ id: 'done', date: day, repeat: '', status: 'done', completedAt: new Date().toISOString() }),
  ] }));
  let html = app.__finanzasTest.groupTransactions();
  assert.match(html, /data-id="pending"/);
  assert.match(html, /data-id="done"/);
  assert.match(html, /Pendiente/);
  assert.match(html, /Realizado/);
  app.__finanzasTest.setMovementStatus('pending');
  html = app.__finanzasTest.groupTransactions();
  assert.match(html, /data-id="pending"/);
  assert.doesNotMatch(html, /data-id="done"/);
});

test('a selected future month integrates virtual recurrences without persisting or changing the projection cutoff', () => {
  const app = runApp();
  const now = app.__finanzasTest.today();
  const future = app.__finanzasTest.nextDate(now, 'monthly').slice(0, 7);
  setDb(app, baseDb({ transactions: [
    tx({ id: 'monthly', title: 'Mercado', date: now, repeat: 'monthly', recurrenceRootId: 'monthly', recurrenceAmount: 100 }),
  ] }));
  const before = JSON.stringify(app.__finanzasTest.db);
  const cutoff = app.__finanzasTest.getUntil();
  app.__finanzasTest.setMovementPeriod(future.slice(0, 4), future.slice(5, 7));
  const rows = app.__finanzasTest.movementRows();
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].planningProjected, true);
  assert.strictEqual(rows[0].date.slice(0, 7), future);
  assert.match(app.__finanzasTest.groupTransactions(), /Previsto/);
  assert.strictEqual(JSON.stringify(app.__finanzasTest.db), before);
  assert.strictEqual(app.__finanzasTest.getUntil(), cutoff);
});

test('a real future occurrence replaces its virtual preview for the same series and date', () => {
  const app = runApp();
  const now = app.__finanzasTest.today();
  const next = app.__finanzasTest.nextDate(now, 'monthly');
  setDb(app, baseDb({ transactions: [
    tx({ id: 'root', date: now, status: 'done', repeat: 'monthly', recurrenceRootId: 'root', generatedNextId: 'real-next' }),
    tx({ id: 'real-next', date: next, status: 'pending', repeat: 'monthly', recurrenceRootId: 'root', recurrenceParentId: 'root' }),
  ] }));
  app.__finanzasTest.setMovementPeriod(next.slice(0, 4), next.slice(5, 7));
  const rows = app.__finanzasTest.movementRows();
  assert.strictEqual(rows.filter(t => t.date === next).length, 1);
  assert.strictEqual(rows[0].id, 'real-next');
  assert.strictEqual(rows[0].planningProjected, false);
});

test('the unified view renders a bounded batch from a large archive', () => {
  const app = runApp();
  const rows = Array.from({ length: 2000 }, (_, i) => tx({
    id: `large-${i}`, repeat: '', status: 'pending', date: '2027-12-31',
  }));
  setDb(app, baseDb({ transactions: rows }));
  app.__finanzasTest.setMovementPeriod('2027', '12');
  assert.strictEqual((app.__finanzasTest.groupTransactions().match(/class="item transaction\b/g) || []).length, 100);
});

test('planning previews monthly and yearly recurrences for twelve months without persisting them', () => {
  const app = runApp();
  const now = app.__finanzasTest.today();
  setDb(app, baseDb({ transactions: [
    tx({ id: 'monthly', title: 'Veterinaria', date: now, amount: 80, recurrenceAmount: 100, recurrenceRootId: 'monthly' }),
    tx({ id: 'yearly', title: 'Seguro anual', date: now, repeat: 'yearly', recurrenceRootId: 'yearly' }),
  ] }));
  app.__finanzasTest.setPlanningMonths(12);
  const before = JSON.stringify(app.__finanzasTest.db);
  const plan = app.__finanzasTest.planningProjection();
  const monthly = plan.rows.filter(t => t.planningProjected && t.recurrenceRootId === 'monthly');
  const yearly = plan.rows.filter(t => t.planningProjected && t.recurrenceRootId === 'yearly');
  assert.strictEqual(monthly.length, 12);
  assert.strictEqual(yearly.length, 1);
  assert.ok(monthly.every(t => t.amount === 100));
  assert.ok(monthly.some(t => t.date.slice(0, 4) > now.slice(0, 4)));
  assert.strictEqual(JSON.stringify(app.__finanzasTest.db), before);
});

test('planning starts after an existing real occurrence and never duplicates its date', () => {
  const app = runApp();
  const now = app.__finanzasTest.today();
  const nextDate = app.__finanzasTest.nextDate(now, 'monthly');
  setDb(app, baseDb({ transactions: [
    tx({ id: 'root', date: now, status: 'done', recurrenceRootId: 'root', generatedNextId: 'real-next' }),
    tx({ id: 'real-next', date: nextDate, recurrenceRootId: 'root', recurrenceParentId: 'root' }),
  ] }));
  const plan = app.__finanzasTest.planningProjection();
  assert.strictEqual(plan.rows.filter(t => !t.planningProjected && t.id === 'real-next').length, 1);
  assert.strictEqual(plan.rows.filter(t => t.planningProjected && t.date === nextDate).length, 0);
});

test('planning expands to twenty-four months but remains finite', () => {
  const app = runApp();
  const now = app.__finanzasTest.today();
  setDb(app, baseDb({ transactions: [tx({ id: 'monthly', date: now, recurrenceRootId: 'monthly' })] }));
  app.__finanzasTest.setPlanningMonths(24);
  const plan = app.__finanzasTest.planningProjection();
  assert.strictEqual(plan.rows.filter(t => t.planningProjected).length, 24);
  assert.strictEqual(plan.truncated, false);
});

test('planning does not invent future amounts for incomplete legacy recurrences', () => {
  const app = runApp();
  const now = app.__finanzasTest.today();
  setDb(app, baseDb({ transactions: [tx({ id: 'legacy', date: now, recurrenceAmount: undefined })] }));
  const plan = app.__finanzasTest.planningProjection();
  assert.strictEqual(plan.rows.filter(t => t.planningProjected).length, 0);
  assert.strictEqual(plan.rows.some(t => t.id === 'legacy' && !t.planningProjected), true);
});

test('planning does not revive a series whose latest occurrence was already deleted', () => {
  const app = runApp();
  const now = app.__finanzasTest.today();
  const deletedDate = app.__finanzasTest.nextDate(now, 'monthly');
  setDb(app, baseDb({ transactions: [
    tx({ id: 'root', date: now, status: 'done', recurrenceRootId: 'root' }),
    tx({ id: 'deleted-tail', date: deletedDate, recurrenceRootId: 'root', recurrenceParentId: 'root', deleted: true }),
  ] }));
  const plan = app.__finanzasTest.planningProjection();
  assert.strictEqual(plan.rows.filter(t => t.planningProjected).length, 0);
});

test('finishing a recurrence preserves its last pending movement and removes future previews', () => {
  const app = runApp();
  const now = app.__finanzasTest.today();
  const next = app.__finanzasTest.nextDate(now, 'monthly');
  setDb(app, baseDb({ transactions: [
    tx({ id: 'root', date: now, status: 'done', recurrenceRootId: 'root', generatedNextId: 'last' }),
    tx({ id: 'last', date: next, recurrenceRootId: 'root', recurrenceParentId: 'root' }),
  ] }));
  assert.strictEqual(app.__finanzasTest.finishRecurrence('root'), true);
  const last = app.__finanzasTest.db.transactions.find(t => t.id === 'last');
  assert.strictEqual(last.repeat, '');
  const plan = app.__finanzasTest.planningProjection();
  assert.strictEqual(plan.rows.filter(t => t.planningProjected).length, 0);
  assert.strictEqual(plan.rows.some(t => t.id === 'last' && !t.planningProjected), true);
  app.__finanzasTest.mark('last');
  assert.strictEqual(app.__finanzasTest.db.transactions.length, 2);
});

test('future annual pending movements stay available without appearing in the current month', () => {
  const app = runApp();
  const now = app.__finanzasTest.today();
  const future = app.__finanzasTest.nextDate(now, 'yearly');
  setDb(app, baseDb({ transactions: [
    tx({ id: 'future-yearly', date: future, repeat: 'yearly' }),
    tx({ id: 'paid', date: now, status: 'done', repeat: '' }),
  ] }));
  let html = app.__finanzasTest.groupTransactions();
  assert.doesNotMatch(html, /data-id="future-yearly"/);
  assert.match(html, /data-id="paid"/);
  app.__finanzasTest.setMovementPeriod(future.slice(0, 4), future.slice(5, 7));
  html = app.__finanzasTest.groupTransactions();
  assert.match(html, /data-id="future-yearly"/);
  assert.doesNotMatch(html, /data-id="paid"/);
});
