# Mejora 35 - Movimientos vinculados con recurrencias

## Comportamiento

El selector existente **Más detalles > Relacionar con** permite elegir una ocurrencia recurrente pendiente. El vínculo se guarda en el movimiento como `linkKind: "recurrence"` y `linkId` con el identificador exacto de la ocurrencia, no con el de toda la serie. Por eso un gasto aplicado a noviembre nunca reduce automáticamente diciembre.

Una ocurrencia puede recibir varios movimientos de gasto. Los realizados afectan el saldo real y se acumulan como importe registrado; la ocurrencia pendiente aporta a la proyección solamente el restante. Los movimientos vinculados que todavía estén pendientes se presentan en la proyección como movimientos propios y se restan del restante de la ocurrencia para no contarlos dos veces. Un excedente se admite, pero el restante nunca baja de cero.

La ocurrencia se cierra explícitamente con **Marcar realizado**. Si tiene movimientos vinculados, queda identificada con `settledByLinks: true`, no vuelve a descontar su importe y genera una sola ocurrencia siguiente con el valor habitual. Reabrirla elimina esa marca y vuelve a calcular el restante a partir de los vínculos vigentes. Editar, revertir, desvincular o eliminar lógicamente un movimiento modifica el cálculo derivado sin migrar los demás registros.

Los movimientos relacionados deben ser gastos no recurrentes. Un ingreso, transferencia o movimiento que cree otra recurrencia se rechaza para evitar relaciones ambiguas. Al editar un movimiento se conserva su relación con una ocurrencia que ya fue cerrada; para vínculos nuevos solo se muestran ocurrencias pendientes.

## Compatibilidad y sincronización

- La clave de almacenamiento continúa siendo `mis-finanzas-offline-v1`.
- No existe una migración destructiva: los campos nuevos son opcionales y los registros antiguos conservan su comportamiento.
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
