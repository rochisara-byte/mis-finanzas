// Verifica la integración de los desplegables con el código real de index.html.
// Ejecutar: node tests/mejora-24-integracion.test.js
'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const cases=[
 ['Detalles de Inicio', "const detailData=(key)=>"],
 ['Gastos realizados', "title:'Gastos realizados del mes'"],
 ['Gastos pendientes', "title:'Gastos pendientes del mes'"],
 ['Proyección por fecha', "title:'Movimientos incluidos en la proyección'"],
 ['Ingresos esperados opcionales', "projection==='expected'?incomes:[]"],
 ['Saldo real solo movimientos realizados', "effective=t=>t.status==='done'&&!t.deleted&&!t.settledByLinks"],
 ['Pendientes con fecha de corte', "const pendingByCutoff=type=>db.transactions.filter(t=>!t.deleted&&t.status==='pending'&&t.type===type&&t.date&&t.date<=until)"],
 ['Recurrencias sin doble conteo', "reduce((s,t)=>s+pendingExpenseAmount(t,until),0)"],
 ['Exclusión de eliminados', "!t.deleted&&t.status==='pending'"],
 ['Desplegables nativos', '<details class="finance-breakdown">'],
 ['Estilos del desglose', '.finance-breakdown-row']
];
for(const [name,fragment] of cases)assert.ok(html.includes(fragment),'Falta: '+name);
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).filter(Boolean);
assert.ok(scripts.length>=1,'Sin scripts inline');
for(const script of scripts)new Function(script);
console.log('Mejora 24: '+cases.length+' verificaciones de integración y '+scripts.length+' scripts válidos');
