# Vista única de Movimientos

## Alcance

La pantalla Inicio conserva las tres tarjetas financieras existentes: saldo real, pendiente hasta la fecha de proyección y saldo proyectado. Debajo de ellas, las vistas separadas de Pendientes, Planificación e Historial se sustituyen por una sola lista de **Movimientos**.

Los controles principales son mes, año y estado. El período inicial es el mes actual. La búsqueda y los filtros por tipo, categoría, cuenta, lista y rango de fechas permanecen disponibles dentro de **Más filtros**. Elegir un período solo cambia los registros visibles: nunca modifica silenciosamente la fecha usada para calcular las tarjetas financieras.

Las filas mantienen la misma estructura para movimientos realizados, pendientes y previstos. El estado se muestra junto a la fecha como `Realizado`, `Pendiente` o `Previsto`.

## Períodos futuros

Al elegir un mes futuro se combinan:

- movimientos reales ya guardados para ese mes;
- ocurrencias previstas calculadas a partir de recurrencias activas.

Las ocurrencias previstas son solo una representación visual. No se guardan en `localStorage`, no alteran saldos, no se exportan y no se envían a Google Drive ni a Google Calendar. Se evita mostrar una previsión cuando ya existe el movimiento real equivalente. La generación está limitada a 24 meses y 500 ocurrencias para impedir vistas indefinidas.

Si el mes elegido queda fuera de la fecha de proyección financiera, se ofrece una acción explícita para proyectar el saldo hasta el final de ese mes. El filtro por sí solo no cambia la proyección.

## Configuración de proyección

La configuración se presenta contraída y resume el valor vigente. Sus períodos son:

- fin del mes actual, actualizado automáticamente;
- fin del mes siguiente;
- fecha personalizada.

La preferencia sobre incluir solo gastos o incluir ingresos y gastos se conserva. Los datos existentes que no tengan la nueva propiedad `period` migran a fin del mes actual sin cambiar el tipo de proyección. Se mantiene la clave `mis-finanzas-projection-v1`.

## Compatibilidad y seguridad de datos

No se modifican las claves ni el formato de movimientos, cuentas, listas, recurrencias, adjuntos o configuración de sincronización. La pantalla usa las mismas operaciones de creación, edición, pago, reversión y relación con recurrencias que ya existían.

La versión del shell PWA pasa a 30 para que la aplicación instalada reciba los cambios de interfaz. El digest del shell se valida con la prueba de caché.

## Ajuste compacto de la vista

La configuración de Proyección incorpora un ícono pequeño de calendario dentro de la misma franja resumida. Los selectores de mes, año y estado, junto con la acción **Más filtros**, comparten una sola línea; los filtros excepcionales se abren en un panel flotante y no desplazan la lista.

Los movimientos vuelven a agruparse en acordeones diarios. Cada encabezado muestra día, mes y año en texto completo, además del número de movimientos. La primera fecha visible comienza abierta y las demás contraídas; la elección de abrir o cerrar una fecha se conserva mientras la vista permanece activa. Como la fecha ya aparece en el encabezado, cada fila muestra directamente su estado (`Realizado`, `Pendiente` o `Previsto`) para evitar información duplicada.

## Límite de fechas por mes

Cada mes muestra inicialmente un máximo de cinco fechas para mantener la lista compacta. En el mes actual o en meses anteriores se ven primero las cinco fechas más recientes; en un mes futuro se ven primero las cinco fechas próximas. Cuando existen más fechas, la acción **Ver N fechas más** despliega el resto y cambia a **Ver menos** para recuperar la vista compacta.

El límite se aplica de manera independiente a cada mes cuando se consultan varios meses. Expandir o contraer fechas es únicamente un estado visual de la sesión: no modifica movimientos, recurrencias, saldos, almacenamiento local ni sincronizaciones.

## Regresiones cubiertas

Las pruebas verifican la vista unificada en anchos móvil y escritorio, el límite inicial de cinco fechas, la expansión y contracción sin alterar el almacenamiento, filtros principales y avanzados, búsqueda, períodos futuros, supresión de duplicados, límite de recurrencias, configuración de proyección, creación y reversión de movimientos, vínculos de recurrencia y compatibilidad con Calendar, Drive y PWA.

Verificación final: `node --test --test-concurrency=1 tests\*.test.js` completó 22 archivos de prueba, con 22 aprobados y 0 fallos. Todas las pruebas utilizaron datos ficticios y simuladores; no se accedió a Google Calendar, Google Drive ni datos financieros reales.
