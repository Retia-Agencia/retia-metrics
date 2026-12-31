---
id: 558
etapa: mcp
serves: "Restricciones «Deal central» y «Caja y ventas separadas»: una escritura válida no deja la base en un estado que ninguna pantalla produciría"
depends: [561, 562]
status: done  # 14-dic: #331 (c6fda795), repetido en producción; siguen tres seguimientos al final
pedido_por: "desarrollo, 14-dic: probar todo el MCP contra producción y dejar la lista de arreglos"
usuarios: "closers, gerencia y quien administra catálogos, desde la app y desde Claude"
pantalla: "ninguna nueva; las reglas viven en lib/ y protegen también a la app"
medida_de_uso: "en la base: 0 registros fuera de las reglas que fijen las decisiones 7 a 9 del 561 y 0 objetivos en porcentaje sobre 100, revisado 30 días después"
---

# 558 · Escrituras que pueden dejar datos incoherentes

El barrido preparó cada acción con argumentos límite y sin confirmar ninguna. Estas vistas previas salieron «se puede
aplicar» cuando el resultado contradice una regla del CRM. Las que se revisaron por SQL (mismo SKU, abono con fecha futura) no
han pasado en producción: es prevención. Cada regla va en `lib/` (no en el MCP) para que la app quede igual de protegida; por eso es el ticket con más riesgo
de efecto colateral: cada PR abre la pantalla que usa la función que cambió y pasa una revisión adversarial. Reproducciones en
[`02-hallazgos.md`](../auditoria-2026-12-14-mcp/02-hallazgos.md).

Los lotes que se contradicen (la misma llamada en dos deals, el mismo comprobante en dos filas) los resuelve el 562 punto 7.

**Decisiones del 561 (desarrollo, 14-dic):** 7, no se permiten dos líneas vigentes del mismo SKU (se rechaza en `insertarLinea`); 9, no se
vende a valor 0, una venta sin cobro es cortesía; 8, el abono acepta la fecha que se elija, también futura: el punto 1 no se hace.

**Dinero**
1. ~~**Abono con fecha futura** (H-ACM-2).~~ No se hace (561 #8, desarrollo, 14-dic): la fecha la elige quien registra. `registrar_abono` con una fecha del año siguiente sale aplicable. El esquema solo valida
   que el día exista (`registrar-abono.ts:25`) y `registrarAbono` (`lib/deals/abonos.ts:278`) no compara con hoy. Arreglo según la
   decisión 8 del 561, en `registrarAbono`.
2. **Bajar el valor por debajo de lo abonado** (H-ACM-3). `editar_valor_linea` con un valor menor que lo ya abonado mueve el deal
   a Ganado Pagado Completo y crea un sobrepago que la vista previa no nombra. Arreglo: exigir la misma confirmación de sobrepago
   que `registrar_abono` (`confirmar_sobrepago`) y nombrar el excedente con su moneda.
3. **El mismo SKU dos veces en un deal** (H-ACM-1). `asignar_sku` con un SKU que ya está vigente en el deal duplica el valor vendido;
   `insertarLinea` (`lib/deals/lineas.ts:127-165`) no lo revisa. Según la decisión 7 del 561: si se prohíbe, rechazar en
   `insertarLinea`; si se permite, avisar fuerte en la vista previa.
4. **Valor cero sin pasar por cortesía** (H-ACM-6). `asignar_sku` con `valor_vendido_usd: 0` sale aplicable; `editar_valor_linea` con
   0 se rechaza (`lineas.ts:127` frente a `:304`). Arreglo según la decisión 9 del 561: una sola regla para las dos.

**Listas y catálogos**
5. **Motivo de otra lista** (H-ACD-8). `marcar_fallida` acepta un motivo de tipo pérdida (`marcarFallidaSinCalendly`,
   `lib/deals/llamadas.ts:922-968`, no valida el tipo), mientras `mover_etapa` lo rechaza. Con un motivo de la lista equivocada,
   `mover_etapa` da la razón correcta pero el requisito dice «Falta el motivo.». Arreglo: validar el tipo en las dos y listar los
   motivos válidos en la razón.
6. **Programa con el nombre de otro** (H-ACC-2). `programs` no tiene nombre único y las herramientas aceptan el programa por nombre,
   así que dos iguales lo vuelven ambiguo (`lib/mcp/acciones/programa.ts:38`). Arreglo: `editarPrograma` (`lib/catalogo/programas.ts:230`,
   la que usa también la app) rechaza un nombre que ya usa otro programa, sin distinguir mayúsculas. Sin migración: son cinco programas que administra gerencia.
7. **Conversión de [%]** (H-ACC-5). `guardar_objetivo` acepta `conversion_agenda_venta` mayor que 100 (`lib/catalogo/objetivos.ts`).
   Arreglo: tope de 100 en toda métrica en porcentaje, como ya tiene `guardar_umbral`.

## Done cuando
- [x] Cada punto tiene un test en la función de `lib/` (no en el MCP) que falla sin el arreglo: `tests/lineas-del-deal`, `llamadas-del-deal`,
      `mover-etapa`, `programas-admin`, `objetivos` y `recolgar-abonos` (#331, CI verde en 7e3c7219).
- [x] Revisión adversarial de Codex sobre el PR: tres huecos (nombre repetido al crear, carrera al asignar, precio 0 heredado), los tres
      cerrados en el PR, más dos rondas de revisión. La ficha de SKUs con su confirmación nueva no se abrió en el navegador (sin sesión):
      la regla vive en `editarValorDeLinea`, que la pantalla y el MCP comparten, y se repitió por el MCP.
- [x] Repetir en producción las vistas previas del barrido (14-dic, deploy de c6fda795): los puntos 2 a 7 se rechazan con su motivo en
      español y los flujos normales (abono, SKU nuevo, subir valor, mismo nombre) siguen aplicables. El punto 1 no se hace (decisión 8).

## Seguimientos (fuera de este ticket)
- Índice único parcial en `deal_lineas` (deal y SKU vigente, salvo `sin_clasificar`) como red de la decisión 7: necesita migración.
- Índice único sobre el nombre de programa sin mayúsculas: hoy dos altas simultáneas con el mismo nombre pasarían; necesita migración.
- «Cambiar SKU» hacia una línea ya vigente rechaza un sobrepago en vez de dejar confirmarlo: falta `confirmar_sobrepago` en lib, pantalla y MCP.
