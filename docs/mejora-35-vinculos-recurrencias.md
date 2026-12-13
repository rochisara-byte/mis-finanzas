# Mejora 35 - Movimientos vinculados con recurrencias

## Comportamiento

El selector existente **Más detalles > Relacionar con** permite elegir una ocurrencia recurrente pendiente solo cuando su opción **Se registra en varios movimientos** está activada. Las recurrencias de pago único no aparecen en esa lista. El vínculo se guarda en el movimiento como `linkKind: "recurrence"` y `linkId` con el identificador exacto de la ocurrencia, no con el de toda la serie. Por eso un gasto aplicado a noviembre nunca reduce automáticamente diciembre.

La opción está desactivada cuando el campo no existe, de modo que los datos antiguos se tratan de forma conservadora como pagos únicos. Al activarla o desactivarla se actualizan las ocurrencias existentes de la misma serie y las nuevas ocurrencias heredan la elección. Una relación ya guardada se conserva y sigue siendo editable aunque posteriormente se desactive la opción; únicamente se impiden vínculos nuevos.

Una ocurrencia puede recibir varios movimientos de gasto. Los realizados afectan el saldo real y se acumulan como importe registrado; la ocurrencia pendiente aporta a la proyección solamente el restante. Los movimientos vinculados que todavía estén pendientes se presentan en la proyección como movimientos propios y se restan del restante de la ocurrencia para no contarlos dos veces. Un excedente se admite, pero el restante nunca baja de cero.

Eliminar una ocurrencia recurrente elimina únicamente esa fecha. Si todavía no existe la siguiente ocurrencia, la aplicación la crea en la misma operación usando el valor habitual; si ya existe, la reutiliza sin duplicarla. Los registros antiguos sin un valor habitual verificable deben revisarse antes de eliminarse para no cortar la serie silenciosamente.

## Planificación futura

La vista **Planificación** calcula en memoria las próximas fechas recurrentes durante doce meses y permite ampliar una sola vez hasta veinticuatro meses. Las agrupa por año y mes, contraídos inicialmente, y limita la generación a 500 previsiones para evitar vistas o cálculos sin fin. Las recurrencias mensuales, semanales, personalizadas y anuales siguen la misma regla de fecha que las ocurrencias reales.

Una fila **Previsto** no es un movimiento guardado: no modifica el saldo real, la proyección financiera vigente, Google Calendar, Google Drive, exportaciones ni sincronizaciones. La siguiente ocurrencia real continúa creándose únicamente al cerrar o eliminar la ocurrencia vigente. Si una fecha real ya existe, la planificación comienza después de ella y no la duplica.

**Historial** conserva su comportamiento anterior y continúa mostrando juntos los movimientos pendientes y realizados, incluidos los pendientes futuros. La acción **Finalizar recurrencia** conserva la última ocurrencia pendiente como movimiento único y evita nuevas ocurrencias y previsiones.

La ocurrencia se cierra explícitamente con **Marcar realizado**. Si tiene movimientos vinculados, queda identificada con `settledByLinks: true`, no vuelve a descontar su importe y genera una sola ocurrencia siguiente con el valor habitual. Reabrirla elimina esa marca y vuelve a calcular el restante a partir de los vínculos vigentes. Editar, revertir, desvincular o eliminar lógicamente un movimiento modifica el cálculo derivado sin migrar los demás registros.

Los movimientos relacionados deben ser gastos no recurrentes. Un ingreso, transferencia o movimiento que cree otra recurrencia se rechaza para evitar relaciones ambiguas. Al editar un movimiento se conserva su relación con una ocurrencia que ya fue cerrada; para vínculos nuevos solo se muestran ocurrencias pendientes.

## Compatibilidad y sincronización

- La clave de almacenamiento continúa siendo `mis-finanzas-offline-v1`.
- No existe una migración destructiva: los campos nuevos son opcionales y los registros antiguos conservan su comportamiento.
- El campo opcional `recurrenceLinkable` controla la disponibilidad en **Relacionar con**; un valor ausente equivale a `false`.
- Exportación, importación y Google Drive transportan los campos junto con el resto del movimiento.
- Google Calendar mantiene el recordatorio de la ocurrencia mientras esté pendiente y lo retira cuando se cierra. El evento conserva el valor planificado de la ocurrencia; el progreso detallado se consulta en la aplicación.
- Las deudas y metas continúan usando los mismos `linkKind` existentes y sus cálculos no cambian.

## Criterios de regresión

- Uno o varios gastos realizados reducen el restante sin doble contabilización.
- Un movimiento vinculado pendiente y la ocurrencia suman exactamente el importe planificado dentro de la fecha de corte.
- Un excedente afecta el saldo real, pero no crea un restante negativo.
- Cerrar por debajo del valor habitual no vuelve a cobrar la ocurrencia y crea una sola siguiente ocurrencia.
- Reabrir conserva los movimientos vinculados y no duplica la siguiente ocurrencia.
- Los vínculos eliminados o revertidos dejan de formar parte del importe registrado.
- El selector funciona en vista móvil y de escritorio y diferencia las ocurrencias por fecha.
- Una recurrencia fija no aparece hasta activar **Se registra en varios movimientos**, y vuelve a ocultarse al desactivarla.
- Eliminar una ocurrencia pendiente conserva la siguiente fecha y no genera duplicados.
- Planificación muestra doce o veinticuatro meses sin persistir previsiones y sin alterar Historial.
- Finalizar una recurrencia conserva la última fecha pendiente y elimina solamente su repetición futura.
