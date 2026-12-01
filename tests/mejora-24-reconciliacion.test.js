const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const monthly = html.match(/const expenseMonth=\(\)=>[\s\S]*?;const pendingByCutoff=/);
assert.ok(monthly, 'Falta selección mensual');
assert.match(monthly[0], /!t\.deleted/);
assert.match(monthly[0], /t\.type==='expense'/);
assert.match(monthly[0], /t\.status==='done'\|\|t\.status==='pending'/);
assert.match(monthly[0], /expenseForecastAmount\(t,currentMonthCutoff\(\)\)/);
assert.match(html, /const due=\(\)=>db\.transactions\.filter\(t=>!t\.deleted&&t\.status==='pending'&&t\.type==='expense'&&t\.date&&t\.date<=until\)\.reduce\(\(s,t\)=>s\+pendingExpenseAmount\(t,until\),0\)/);
assert.match(html, /const future=\(\)=>db\.transactions\.filter\(t=>!t\.deleted&&t\.status==='pending'&&t\.type==='income'&&t\.date&&t\.date<=until\)/);
assert.match(html, /const projected=\(\)=>total\(\)-due\(\)\+\(projection==='expected'\?future\(\):0\)/);
assert.match(html, /Gastos realizados del mes/);
assert.match(html, /Gastos pendientes del mes/);
assert.match(html, /\$\{groupTransactions\(\)\}/);
assert.match(html, /\['Inicio','Listas','Cuentas','Análisis'\]/);
console.log('ok - coherencia estructural de totales, desglose, recurrencias vinculadas y cronología');
