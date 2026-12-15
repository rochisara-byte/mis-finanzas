# Mejora 36 - Omisión y cierre parcial

## Comportamiento

Los movimientos conservan los estados existentes `pending` y `done` e incorporan dos estados terminales reversibles:

- `skipped`: la ocurrencia pendiente se conserva en el historial, pero deja de afectar pendientes y proyecciones.
- `partially_closed`: un gasto recurrente conserva sus pagos vinculados realizados y descarta únicamente el saldo restante de esa ocurrencia.

La acción disponible en el menú depende del movimiento. Un ingreso o gasto pendiente sin ejecución parcial ofrece **Omitir este movimiento**. Un gasto recurrente con pagos vinculados realizados y saldo pendiente ofrece **Omitir saldo restante**. Los movimientos omitidos pueden restaurarse y los periodos cerrados parcialmente pueden reabrirse.

Los pagos vinculados pendientes impiden el cierre o la omisión y se muestran para revisión. Mientras un periodo permanezca cerrado parcialmente, sus pagos vinculados no se pueden editar, revertir, eliminar ni duplicar; primero debe reabrirse el periodo. Así no aparecen obligaciones posteriores que contradigan el cierre registrado.

## Integridad financiera

Las reglas centrales distinguen movimientos pendientes, realizados, omitidos y cerrados parcialmente. Solo los movimientos realizados y no liquidados por vínculos afectan el saldo real. Solo los pendientes participan en obligaciones y proyecciones.

| Indicador | Omitido | Cerrado parcialmente |
| --- | --- | --- |
| Saldo real | Sin impacto | Solo pagos vinculados realizados |
| Pendientes y vencidos | Excluido | Saldo restante excluido |
| Proyección | Excluido | Saldo restante excluido |
| Presupuesto y análisis | Sin consumo | Solo pagos vinculados realizados |
| Historial | Visible | Visible |
| Próxima recurrencia | Se conserva | Se conserva con el valor habitual |

El saldo omitido nunca se convierte en movimiento, ingreso, ahorro, devolución ni ajuste de cuenta. El importe ejecutado de un cierre parcial se deriva de los pagos vinculados realizados; no se guarda una segunda fuente de contabilización.

El escenario de aceptación usa datos ficticios: saldo inicial de $2.000.000, mercado recurrente de $700.000 y compra vinculada realizada de $58.209. Antes del cierre obtiene saldo real $1.941.791, pendiente $641.791 y proyectado $1.300.000. Después conserva el saldo real, deja el pendiente en $0, lleva el proyectado a $1.941.791 y crea una única siguiente ocurrencia por $700.000.

## Recurrencias y reversión

Omitir o cerrar una ocurrencia genera o reutiliza una sola ocurrencia siguiente mediante `generatedNextId`, `recurrenceParentId` y `recurrenceRootId`. La fecha se calcula desde la fecha programada original y el valor habitual no cambia. Restaurar, reabrir y volver a cerrar no crean duplicados ni duplican las previsiones virtuales.

Los campos nuevos son opcionales y se guardan en el movimiento correspondiente:

```json
{
  "status": "partially_closed",
  "amount": 700000,
  "skippedAmount": 641791,
  "closedAt": "2026-12-15T17:00:00.000Z",
  "closureReason": "Motivo opcional"
}
```

Una omisión usa `skippedAt` y `skipReason`. Al restaurar o reabrir se eliminan los metadatos terminales y se recalcula el saldo pendiente a partir de los pagos vinculados vigentes.

## Visualización y filtros

Los filtros de estado de Movimientos incluyen **Todos**, **Pendientes**, **Realizados**, **Omitidos** y **Cerrados parcialmente** sin agregar otra barra. Las ocurrencias terminales conservan su fecha, agrupación, concepto, cuenta, categoría y recurrencia.

- Una omisión usa un indicador lavanda, la etiqueta **Omitido** y el valor original tachado.
- Un cierre parcial muestra **Cerrado parcialmente**, el valor programado tachado, el valor ejecutado y el texto `Registrado … · Omitido …`.
- Análisis incorpora **Programado no utilizado** para el mes que usa la vista: gastos omitidos, saldos omitidos y total informativo. Los ingresos omitidos no forman parte de este indicador y el total no se registra como ahorro.

Capturas verificadas:

- [Movimientos móvil](capturas-mejora-36/cierre-parcial-390.png)
- [Movimientos escritorio](capturas-mejora-36/cierre-parcial-1280.png)
- [Análisis móvil](capturas-mejora-36/analisis-no-utilizado-390.png)
- [Análisis escritorio](capturas-mejora-36/analisis-no-utilizado-1280.png)

## Persistencia y sincronización

- La clave local continúa siendo `mis-finanzas-offline-v1`; no existe una migración destructiva.
- Importación, exportación y Google Drive conservan los campos nuevos. La validación de Drive acepta datos antiguos y rechaza estados o importes de cierre inválidos.
- Google Calendar solo considera elegibles los gastos pendientes. Omitir o cerrar una ocurrencia retira su recordatorio; restaurarla o reabrirla vuelve a hacerla elegible sin afectar las ocurrencias futuras.
- La caché PWA cambia de versión para entregar el nuevo shell sin cambiar el almacenamiento financiero.

## Regresión automatizada

`tests/mejora-36-omitir-cierre.test.js` valida en 390 px y 1280 px:

- omisión de gasto, ingreso y recurrencia;
- cierre parcial y caso financiero obligatorio;
- presupuesto, análisis y cambio al mes de la siguiente ocurrencia;
- restauración, reapertura y cierre repetido;
- ausencia de transacciones ficticias y doble contabilización;
- bloqueo de pagos vinculados pendientes y de cambios posteriores al cierre;
- filtros, registros antiguos y elegibilidad de Calendar;
- continuidad y ausencia de duplicados de recurrencia.

Las suites existentes de Calendar, Drive, recurrencias, movimientos, finanzas y PWA permanecen como barrera de compatibilidad.

Validación completa del 15 de diciembre de 2026: **23/23 archivos de prueba aprobados**, sin fallos, cancelaciones ni omisiones. La ejecución completa tardó 190,6 segundos.

## Limitaciones y riesgos residuales

- **Programado no utilizado** sigue el periodo mensual actual de Análisis. Esta entrega no añade un segundo selector de fechas para evitar controles redundantes.
- Los motivos son texto local opcional: se sincronizan y exportan, pero no afectan cálculos ni se agregan como categoría analítica.
- La recuperación frente a conflictos entre dispositivos continúa dependiendo del flujo conservador existente de Google Drive; esta mejora valida los estados nuevos, pero no modifica su estrategia de resolución.
- La prueba de Calendar es automatizada con el simulador existente. No se escribieron eventos ni se utilizaron calendarios o datos financieros reales.
