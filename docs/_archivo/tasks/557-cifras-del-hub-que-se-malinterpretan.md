---
id: 557
etapa: mcp
serves: "ADR 0115 N3 a N5: cada cifra dice qué cuenta, sobre qué universo y con qué filtros; dos cifras con el mismo nombre miden lo mismo"
depends: [556, 562]  # y no en paralelo con la parte B del 560: los dos tocan la salida de pauta_roas
status: done  # 14-dic: #333 (`25bb21de`) y #337 (`1d989c80`), cuadrado en producción
pedido_por: "desarrollo, 14-dic: probar todo el MCP contra producción y dejar la lista de arreglos"
usuarios: "gerencia y pauta"
pantalla: "ninguna nueva; el punto 6 también arregla Mi espacio › Métricas"
medida_de_uso: "`mcp_llamadas`: menos llamadas repetidas a resumen_del_hub y pauta_roas para rodear una cifra (comparar los 10 días antes y después)"
---

# 557 · Cifras del Hub y de pauta que no cuadran o se malinterpretan

El barrido cuadró con la base las cifras principales (ventas, entró a caja, citas, comisión por línea). Lo que falla es cómo se
presentan: el mismo nombre para dos universos, bloques que ignoran el periodo o el filtro sin decirlo, y relojes distintos.
Confirma y amplía los puntos 6 a 10 y 12 del 555. Reproducciones en [`02-hallazgos.md`](../auditoria-2026-12-14-mcp/02-hallazgos.md).

**Bloques que ignoran lo pedido** (`resumen_del_hub`)
1. **Norte y proyección** responden de la cohorte activa a hoy, con cualquier periodo, cohorte o closer (555 #6). Con otra
   cohorte, el bloque de proyección mezcla cifras de la activa y de la pedida, y `roas_proy` cambia con el periodo sin rótulo
   (H-MET-3). `norte` ya trae `rotulo`; falta en `proyeccion` y en `roas_proy`. Arreglo: anclar Cumplimiento a la misma cohorte que
   Planeación (`lib/hub-programa/resumen-del-programa.ts`) y rotular cada bloque con su universo.
2. **El filtro de closer** no llega a pauta, pérdidas, norte, proyección ni leads, pero `filtros_aplicados` dice «aplicados a todas
   las cifras» (`lib/mcp/salidas/resumen.ts:46`) (H-MET-4). Arreglo: decir por bloque qué filtros aplica.
3. **`leads_que_hacen_falta` frente a `objetivo_por_dia`** (555 #7, H-MET-9): son preguntas distintas (lo que pide la proyección
   con la conversión elegida, frente a la meta configurada del programa). La salida no expone de dónde sale la conversión
   (`elegirConversion`, `lib/queries/proyeccion.ts:468-558`). Arreglo: exponer `conversion {origen, cohorte, valor}` y decirlo en la
   descripción. El valor del objetivo es dato: ver el 555.
4. **El inicio de la cohorte activa** sale en el futuro porque es el inicio de clases del SKU vigente, no el de ventas, y llega en
   camelCase sin descripción (`lib/queries/kanban.ts:1111` y `1195`) (555 #8, H-MET-25). Arreglo: renombrarlo y describirlo.

**El mismo nombre, dos universos**
5. El bloque `pauta` repite Ventas, Vendido, % de show y las tasas del bloque principal con otros valores, porque es solo Paid y
   ancla por cohorte de registro, y no lo dice (H-MET-6). `pauta_roas` rotula `ventas` y `vendido` sin decir que son de la cohorte de
   registro, y «agendas de pauta» tiene cuatro valores entre herramientas (H-HEC-6). Arreglo: prefijar («Ventas de Paid», «Vendido
   de la cohorte de registro») y devolver la conciliación que `lib/queries/roas-de-pauta.ts:685` ya calcula.
6. `mis_cifras` dice «Sin citas en el periodo» cuando el closer tiene citas sin resultado (`lib/queries/tasas-del-grupo.ts:139`;
   afecta Mi espacio) (H-MET-11).
7. La atribución por closer usa dos criterios (responsable frente a dueño del deal) y la salida no dice cuál (555 #9, H-MET-10):
   exponer `criterio_de_closer`.

**Relojes y notas**
8. Agendas pendientes del ROAS: el Hub corta a las 23:59:59 de hoy (`lib/queries/hechos/pauta-semanal.ts:666`) y `pauta_roas` usa
   la hora real (`lib/mcp/herramientas/decisiones.ts:129`), así que difieren en las citas que quedan del día (555 #10, H-HEC-5).
   Arreglo: pasarle a `pauta_roas` el mismo `ahora`.
9. Tasas sobre 100 % sin nota, y la pauta pierde su `nota` y sus `partes` al pasar al MCP (`lib/mcp/salidas/resumen.ts:251`) (H-MET-5).
   El sobrepago se calcula (`lib/queries/dinero-de-ventas.ts`) y no se expone, así que Vendido no cuadra con Recaudado más Por
   cobrar (H-MET-7).
10. `origen_del_programa` deja `porcentaje_del_total` en null en todo canal con origen (`lib/queries/origen.ts:94`) (555 #12, H-HEC-4).

**Menores de `consultar_metrica`**: el «periodo anterior» de un mes salta el día 1 (H-MET-16) y el resumen manda las ventas por
origen a `consultar_metrica`, que las rechaza (H-MET-18).

## Done cuando
- [x] Cada punto tiene un test de la salida (o de la función compartida) que falla sin el arreglo (#333; los «falla si» en su cuerpo).
- [x] Una misma pregunta (ventas del mes de un programa) da la misma cifra, o dos cifras con nombres distintos que se explican. Cuadre en producción tras el deploy: el bloque principal no cambió, origen, sobrepago y Cumplimiento cuadran; la conciliación de pauta nombra las ventas de la cohorte vendidas después del periodo y las agendas pendientes dicen que son de días posteriores a hoy (#337).
- [x] Las guías `claude-gerencia.md` y `claude-pauta.md` dejan de explicar a mano lo que la salida ya dice (#333).

## Seguimientos que quedan fuera
- Un solo reloj para el ROAS: la tarjeta y el árbol del Hub, `roas_proy` y el CSV usan la hora real; la tabla semanal y `pauta_roas`, el cierre del día. Unificarlo cambia cifras del Hub y pide su propio cuadre.
- Un concepto registrado «personas con cita pasada sin resultado», compartido por Mi espacio y `mis_cifras`, para que el MCP vuelva a enrutar esa pregunta.
