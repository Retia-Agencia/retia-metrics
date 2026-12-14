---
id: 558
etapa: mcp
serves: "Restricciones «Deal central» y «Caja y ventas separadas»: una escritura válida no deja la base en un estado que ninguna pantalla produciría"
depends: [561]
status: todo  # 14-dic: sale del barrido del MCP contra producción (docs/auditoria-2026-12-14-mcp/); los puntos 3, 5 y 6 esperan las decisiones 7 a 9 del 561
pedido_por: "Mani, 14-dic: probar todo el MCP contra producción y dejar la lista de arreglos"
usuarios: "closers, gerencia y quien administra catálogos, desde la app y desde Claude"
pantalla: "ninguna nueva; las reglas viven en lib/ y protegen también a la app"
medida_de_uso: "en la base: 0 llamadas colgadas de dos deals y 0 comprobantes repetidos en abonos vigentes, más lo que fijen las decisiones del 561, revisado 30 días después"
---

# 558 · Escrituras que pueden dejar datos incoherentes

El barrido preparó cada acción con argumentos límite y sin confirmar ninguna. Estas vistas previas salieron «se puede
aplicar» cuando el resultado contradice una regla del CRM. Las que se revisaron por SQL (mismo SKU, abono con fecha futura) no
han pasado en producción: es prevención. Cada regla va en `lib/` (no en el MCP) para que la app quede igual de protegida; por eso es el ticket con más riesgo
de efecto colateral: cada PR abre la pantalla que usa la función que cambió y pasa una revisión adversarial. Reproducciones en
[`02-hallazgos.md`](../auditoria-2026-12-14-mcp/02-hallazgos.md).

**Lotes que se contradicen**
1. **Una llamada suelta en dos deals** (H-ACD-2). `asignar_llamada_suelta` en `lote` o `seleccion` con la misma `llamada_id` y deals
   distintos: todas las filas salen aplicables, y una de ellas cambia el dueño de otro deal. La llave de repetido es el deal; solo
   `lib/mcp/acciones/contactos.ts:38` declara `llaveDeRepetido`. Arreglo: `llaveDeRepetido` por `llamadaId`, y revisar cada acción
   cuyo objetivo no es el registro que cambia.
2. **El mismo comprobante en dos filas** (H-ACM-4). `registrar_abono` por `seleccion` con un `comprobante_url` común: dos filas
   aplicables, porque cada fila se ensaya sola (`lib/mcp/acciones/registrar-abono.ts:84-100`). Arreglo: comparar comprobantes entre
   filas antes del ensayo, como el punto 1.

**Dinero**
3. **Abono con fecha futura** (H-ACM-2). `registrar_abono` con una fecha del año siguiente sale aplicable. El esquema solo valida
   que el día exista (`registrar-abono.ts:25`) y `registrarAbono` (`lib/deals/abonos.ts:278`) no compara con hoy. Arreglo según la
   decisión 8 del 561, en `registrarAbono`.
4. **Bajar el valor por debajo de lo abonado** (H-ACM-3). `editar_valor_linea` con un valor menor que lo ya abonado mueve el deal
   a Ganado Pagado Completo y crea un sobrepago que la vista previa no nombra. Arreglo: exigir la misma confirmación de sobrepago
   que `registrar_abono` (`confirmar_sobrepago`) y nombrar el excedente con su moneda.
5. **El mismo SKU dos veces en un deal** (H-ACM-1). `asignar_sku` con un SKU que ya está vigente en el deal duplica el valor vendido;
   `insertarLinea` (`lib/deals/lineas.ts:127-165`) no lo revisa. Según la decisión 7 del 561: si se prohíbe, rechazar en
   `insertarLinea`; si se permite, avisar fuerte en la vista previa.
6. **Valor cero sin pasar por cortesía** (H-ACM-6). `asignar_sku` con `valor_vendido_usd: 0` sale aplicable; `editar_valor_linea` con
   0 se rechaza (`lineas.ts:127` frente a `:304`). Arreglo según la decisión 9 del 561: una sola regla para las dos.

**Listas y catálogos**
7. **Motivo de otra lista** (H-ACD-8). `marcar_fallida` acepta un motivo de tipo pérdida (`marcarFallidaSinCalendly`,
   `lib/deals/llamadas.ts:922-968`, no valida el tipo), mientras `mover_etapa` lo rechaza. Con un motivo de la lista equivocada,
   `mover_etapa` da la razón correcta pero el requisito dice «Falta el motivo.». Arreglo: validar el tipo en las dos y listar los
   motivos válidos en la razón.
8. **Programa con el nombre de otro** (H-ACC-2). `programs` no tiene nombre único y las herramientas aceptan el programa por nombre,
   así que dos iguales lo vuelven ambiguo (`lib/mcp/acciones/programa.ts:38`). Arreglo: `editarPrograma` (`lib/catalogo/programas.ts:230`,
   la que usa también la app) rechaza un nombre que ya usa otro programa, sin distinguir mayúsculas. Sin migración: son cinco programas que administra gerencia.
9. **Conversión de 150 %** (H-ACC-5). `guardar_objetivo` acepta `conversion_agenda_venta` mayor que 100 (`lib/catalogo/objetivos.ts`).
   Arreglo: tope de 100 en toda métrica en porcentaje, como ya tiene `guardar_umbral`.

## Done cuando
- [ ] Cada punto tiene un test en la función de `lib/` (no en el MCP) que falla sin el arreglo.
- [ ] Revisión adversarial de Codex sobre el PR (toca dinero) y la pantalla de cada función cambiada abierta tras el deploy.
- [ ] Repetir en producción las vistas previas del barrido: ninguna sale aplicable sin aviso.
