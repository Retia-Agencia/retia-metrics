---
id: 559
etapa: mcp
serves: "docs/mcp.md §4 y ADR 0119 punto 16: lo que el MCP dice en cada vista previa, rechazo e índice basta para decidir y corregir sin otra vuelta"
depends: [557, 558, 560]
status: done  # 14-dic: #334 (`7b1e86ab`) y #338 (`41b10721`), repetido en producción
pedido_por: "desarrollo, 14-dic: probar todo el MCP contra producción y dejar la lista de arreglos"
usuarios: "todos los roles con Claude conectado"
pantalla: "ninguna; solo texto de lib/mcp (vistas previas, rechazos e índice de capacidades)"
medida_de_uso: "`mcp_llamadas`: vistas previas sin confirmar y errores seguidos de otro error de la misma acción, 30 días antes y después"
---

# 559 · Textos del MCP: vistas previas, rechazos e índice

Lo que dice cada acción en particular. El mecanismo común (mapa de errores, negaciones, dinero y requisitos descritos por el centro,
visibilidad por rol) es el 562; esto es lo propio de cada acción, y va al final porque describe reglas y salidas que cambian el
558, el 560 y el 557. No cambia datos ni cifras. Reproducciones en [`02-hallazgos.md`](../auditoria-2026-12-14-mcp/02-hallazgos.md).

**Vistas previas que callan un efecto**
1. **Dinero propio de cada acción** (H-ACM-5). `asignar_sku` debe dar el precio de lista aplicado, `anular_linea` cuántos abonos
   arrastra, `cambiar_sku` el valor nuevo frente al anterior, y `editar_deal` qué hace un descuento sobre el valor y el saldo. Lo
   genérico (saldo, comisión, moneda) ya lo dice el centro (562 punto 8).
2. **Cierre perdido con dinero** (H-ACD-14): nombrar lo abonado y que contará en «Cierre perdido con pagos».
3. **Calendly** (H-ACD-20, H-ACD-21): `reagendar_llamada` declara que cancela la cita vieja; `descartar_llamada_suelta` avisa que la cita
   futura sigue viva allá. Probar con una cita futura real.
4. **Duplicados** (H-ACD-4): `crear_deal_desde_suelta` y la bandeja usan reglas distintas de «posibles»; una sola función para las dos.
5. **Catálogo y SKU** (H-ACC-8): desactivar un SKU predeterminado o un motivo en uso dice cuántos registros lo usan (como borrar), y
   `agregar_valor_de_catalogo` dice que guarda el tipo Pérdida por defecto.
6. **Deshacer y Grain** (H-ACD-16, H-ACD-15): deshacer avisa si deja una llamada agendada en un deal ganado; `pegar_grain` dice que el
   rechazo viene de mover a Atendido, y declara que programa la lectura de la grabación.
7. **Rechazos de configuración** (H-ACC-3): `guardar_umbral` y `guardar_tramo_de_plan` rechazados resumen con etiqueta, unidad y moneda,
   y con todas sus razones, como `valorDeObjetivoConUnidad`.
8. **Cohorte ajena nombrada** (H-ACC-7): `copiar_objetivos` usa `cohorteDelPrograma` también en `revisar` (`lib/mcp/acciones/objetivos.ts`).

**Rechazos sin salida**
9. Hay ocho casos:
   - `anular_llamada` de una llamada de Calendly apunta a `marcar_fallida` (H-ACD-9, `lib/deals/llamadas.ts:81`).
   - Corregir un deal ganado nombra destinos y qué anular antes (H-ACD-10).
   - `anotar` con `proximo_contacto` dice en qué etapas aplica (H-ACD-11, `lib/deals/anotar.ts:97`).
   - `reasignar_deal` avisa si el dueño es el mismo y lista candidatos (H-ACD-12).
   - `agendar_llamada` dice que la cita que bloquea está vencida y apunta a `horas_disponibles` (H-ACD-19).
   - Los recursos listan los títulos que existen (H-ACC-14).
   - `seleccion` traduce el error de Postgres a columnas y valores válidos (H-ACD-23).
   - Las razones de `anular_abono`, `pegar_comprobante`, `marcar_onboarded` y `quitar_linea` nombran lo que de verdad falla (H-ACM-10).

**Índice de `capacidades`**
10. **Lo que promete y no es.** Hay tres casos:
    - `mover_etapa` anuncia 100 filas, pero son 50 dentro de `movimientos`, y la fila plana debería aceptarse (H-ACD-5).
    - `guardar_objetivo` ofrece `cupos`, que siempre rechaza (H-ACC-4).
    - El monto de un abono es siempre USD y no lo dice (H-ACM-8).
11. **Columnas mal clasificadas** (H-ACC-15): `plan_inversion.monto_diario`, `recursos.titulo` y `recursos.activo` figuran «directa»
    aunque una acción las escribe. Corregirlo antes del 544, que dejaría editar las directas sin la regla de su acción.
12. **Lo que no explica** (H-ACC-12): la razón de `en_lote` de catálogos y recursos es falsa (`lib/mcp/acciones/tipos.ts:83`), falta
    «cómo se revierte» en las que no se deshacen y `cuando_usarla` usa nombres de campo.

## Done cuando
- [x] Un test por punto en el `describir`, `revisar` o rechazo de la acción, con el texto esperado (#334, #338).
- [x] Repetir en producción las reproducciones de los puntos 1 a 9: cada respuesta nombra el efecto o qué hacer. Repetidas solo con vistas previas, sin confirmar; el error de `consultar_datos` en inglés y el «hasta 100 filas» de `mover_etapa` salieron ahí y los cerró el #338.
