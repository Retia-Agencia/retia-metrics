# 0153: Próxima cohorte se retira; pasar a otro ciclo es cambiar el SKU

- **Estado:** aceptado, 9-dic-2026 (desarrollo: «quiero retirarla y que sea únicamente por medio de asignación de SKUs»).
- **Reemplaza:** ADR 0104 (Próxima cohorte es una pantalla del programa). **Enmienda:** ADR 0070 (Próxima Cohorte deja
  de ser un pendiente; quedan Re-agenda y Seguimiento) y la consecuencia 4 del ADR 0147 (la excepción de Próxima cohorte
  se cierra). **Confirma:** ADR 0139, 0140, 0147 y 0151: el ciclo de un deal sale de los SKUs de sus líneas.
- **Ticket:** 534.

## Contexto

Desde el ADR 0147 la cohorte de un deal se cambia cambiando su SKU, y desde el 0151 el ciclo nace con su primer SKU y no
se administra aparte. Próxima cohorte quedó por fuera de esas dos decisiones y siguió con el modelo viejo:

1. Pone el pendiente `proxima_cohorte` y guarda una cohorte destino (`deals.cohorte_destino_id`) o un texto libre
   (`deals.cohorte_destino_texto`). Elige destinos por la ventana de fechas del ciclo (futuro, activo, cerrado), el
   patrón que el 0147 llamó legado.
2. El deal se mudaba «cuando su cohorte destino se activa» (0104 punto 6). Con el 0151 ningún ciclo se activa: la
   ventana la declara el SKU. Nada llama a `mudarDealsDeProximaCohorte` y el deal espera para siempre.
3. Con dos SKUs con cupo en el ciclo destino, la mudanza escoge uno sola (`skuConCupoDeCohorte`); el 0147 pide que el
   SKU lo elija una persona.

Medido el 9-dic en producción: el flujo se usó una vez en toda la historia (1 nota «Cohorte asignada», 19-nov). Ese deal
(Comunicarte, Atendido) esperaba C4 desde C3 y seguía en C3 con C4 vendiendo desde el 11-nov.

## Decisión

1. **Próxima cohorte deja de existir.** Sin pendiente, sin pantalla, sin contador en Deals, sin opción en Anotar ni en
   la pregunta de etapa, sin herramientas `proxima_cohorte` ni `asignar_proxima_cohorte` en el MCP.
2. **Pasar a otro ciclo es Cambiar SKU** (ADR 0147) hacia un SKU del ciclo destino; sumar un ciclo sin dejar el actual
   es Asignar SKU. La persona elige el SKU, y el ciclo, la meta y la ventana salen de él.
3. **Si el ciclo destino todavía no tiene SKU**, el closer deja un Seguimiento con la fecha en que abren las ventas, y
   gerencia crea el SKU del ciclo siguiente (el ciclo nace con su primer SKU, 0151). No hay lista de espera aparte: la
   lista de a quién volver a llamar ya es Seguimiento.
4. **No se guarda un SKU destino para mudarlo después.** Exigiría un proceso programado que cambie SKUs solo al abrir la
   ventana, para un flujo usado una vez, y fue justamente ese disparo automático el que se perdió y dejó un deal muerto.
5. **La base, en dos tiempos.** Primero sale el código; con el deploy vivo se borran `deals.cohorte_destino_id`, su FK,
   `deals.cohorte_destino_texto` y el CHECK `deals_esperando_corte_con_texto`.
6. **El valor `proxima_cohorte` del tipo `pendiente_deal` se queda solo como vocabulario histórico.** Una fila de
   `deal_etapa_historial` lo tiene. Quitar un valor de un enum en Postgres exige recrear el tipo y las vistas
   `crm_definicion.deals` y `mcp_lectura.deals`, y reescribir esa historia. En cambio, un CHECK lo prohíbe en
   `deals.pendiente` y `deal_actividades.pendiente_puesto`, y el esquema tipa esas dos columnas solo con los pendientes
   vigentes (`reagenda`, `seguimiento`). Agregar el CHECK falla si queda un deal con el pendiente: es la guarda de la
   migración.

## Consecuencias

- El deal que esperaba se resolvió el 9-dic-2026, antes de retirar el código, con el flujo viejo de asignar destino
  (deja el SKU en C4 y limpia el pendiente). Cambiar SKU no limpia `deals.pendiente`, así que la migración solo se
  aplica tras verificar 0 filas con `proxima_cohorte`; si quedara alguna, falla entera y no cambia nada.
- Un closer que oye «quiero la próxima cohorte» abre la ficha y cambia el SKU; si el ciclo no existe, deja Seguimiento.
- Las notas del sistema y el `change_log` que dicen «Próxima cohorte» o «Esperando cohorte» no se reescriben: son
  historia. La ficha los sigue mostrando con su nombre.
- Lo que el 0070 decía de Re-agenda y Seguimiento sigue igual.
