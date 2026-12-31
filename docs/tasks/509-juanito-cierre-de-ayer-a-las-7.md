---
id: 509
etapa: avisos
serves: "docs/_archivo/hub-simple.md §7 · D-10 · pedidos P-8 y P-9 de gerencia comercial · reemplaza al 342 y al 344"
depends: [501]
status: en main  # 19-dic: lado CRM en #162 y Juanito desplegado (7-dic); el CRM recibió la llamada de las 7:30 con 200 los 7 días del 13 al 19-dic. Falta una semana de mensajes confirmada por las closers (la verifica gerencia comercial)
---

# 509 · Juanito manda a las 7:30 a. m. el cierre de ayer por closer

## Por qué

Gerencia comercial quiere que cada mañana Juanito mande, por closer, las citas, las llamadas realizadas y los cierres de ayer, y que
cada closer confirme (P-8). También dijo que Juanito ya manda demasiado (P-9): este mensaje reemplaza al 342 y al 344, no se
suma a ellos.

## Qué se hace

1. **El grupo de ventas es un dato del programa, configurable en la UI (desarrollo, 7-dic).** Pestaña Programa, junto al reporte
   de pauta por WhatsApp: «Cierre de ventas por WhatsApp» con *activo* y *grupo* (`…@g.us`, la misma validación que
   `reportes_whatsapp.destino`). Tabla propia (`cierres_de_ventas_whatsapp`, una fila por programa) creada y editada con el
   molde del catálogo (`lib/catalogo/molde.ts`), igual que `lib/catalogo/reportes-whatsapp.ts`. No es una columna de
   `reportes_whatsapp`: ese es el reporte de pauta, va a otro grupo y tiene su propio *activo*. Solo quien administra la
   edita (misma guarda que el reporte de pauta). Cambiar el grupo no pide redeploy de Juanito.
2. **CRM, endpoint con secreto** `POST /api/cierre-de-ventas` (mismo secreto y encabezado que `/api/pendientes/avisos`:
   `x-semaforo-secreto` / `SEMAFORO_SECRETO`). Responde, por cada programa activo con configuración activa, `{ programa,
   destino, texto }`. El texto se arma en `lib/cierre-de-ventas/` con contrato zod (`contrato.ts`). El CRM no guarda estado
   de envío: es de solo lectura; Juanito deduplica.
3. **El texto:** por closer del programa con actividad en el día, Citas, Llamadas realizadas y Ventas, con las mismas
   funciones que las tarjetas de Comercial (`lib/hub/cifras-de-comercial.ts`, 501 y 503), filtradas por ese closer y ese día
   de Bogotá. Si Realizadas es parcial (citas pasadas sin resultado), la línea lo dice. Ver la nota del 14-dic abajo: el día hábil sale siempre
   («Sin actividad»), el fin de semana solo con actividad, y el lunes revisa viernes, sábado y domingo en un solo mensaje. Título «Cierre de ventas · <programa>», sin línea de cierre (desarrollo, 7-dic): cada closer confirma o corrige respondiendo en el grupo. Solo conteos y nombres de
   closer: ningún dato personal de leads.
4. **Juanito** (su repo, OK de desarrollo el 7-dic): cron `30 7 * * *` Bogotá (`CIERRE_VENTAS_CRON`), pide el endpoint y entrega
   cada `texto` a su `destino`. Deduplica por `programa:día` en su SQLite para no repetir si reinicia. URL derivada de la del
   semáforo, como pendientes. La variable nueva va también en `docker-compose.yml` (`environment:`).
5. **Docs en el mismo PR:** el endpoint en `docs/agents/restricciones.md#nada-publico` y en `docs/agents/contratos.md`.

## Configuración inicial (desarrollo, 7-dic)

| Programa | Grupo | Id |
|---|---|---|
| Tactical Investor | Ventas creador D | `<id-del-grupo-de-whatsapp>` |
| Comunicarte | Ventas ComunicArte | `<id-del-grupo-de-whatsapp>` |

Juanito ya está en los dos grupos. Los ids salen del WhatsApp de desarrollo (el id de un grupo es el mismo para todos sus
miembros). Se cargan desde la UI una vez desplegado.

## O-8, resuelta por desarrollo (7-dic)

- **Hora:** 7:30 a. m. de Bogotá (gerencia comercial pidió «7 de la mañana o 7 y media»; desarrollo eligió 7:30).
- **Lunes:** trae sábado y domingo, un bloque por día.
- **Grupos:** el grupo de ventas de cada programa, en la tabla de arriba.
- **Los pushes a closers se quedan como están** (desarrollo, 7-dic): se revisó quitar el Push 5 o los pendientes de las 8:00 y
  se decidió no quitar nada.

## Decisiones de implementación (lado CRM, 7-dic)

- **Todas las cohortes.** Las cifras son las de Comercial › El día filtrado por closer y día **con la cohorte en «Todas»**,
  no con la activa (el filtro por defecto del Hub). Medido en producción del 30-nov al 7-dic: pocas citas diarias por
  programa son de deals de otra cohorte (Comunicarte 30-nov: varias citas, no todas de la cohorte vigente); con la activa la closer
  vería menos de lo que hizo y no podría confirmar.
- **Quién tiene línea:** el closer con citas, realizadas o ventas ese día. Las citas sin closer salen como «Sin closer», al
  final, para que la suma del bloque cuadre con El día del programa.
- **Realizadas parcial:** la línea dice cuántas citas pasadas siguen sin resultado (`showPorCitaDelRango().sinMarcar`).
- **`destino` obligatorio:** a diferencia del reporte de pauta, el cierre no tiene grupo por defecto en Juanito.
- **Migración:** 0169 aplicada (verificado 7-dic: la tabla `cierres_de_ventas_whatsapp` existe en producción, `pg_tables`, solo lectura).

- **8-dic (auditoría del tracker):** el lado del CRM está en main (#162, 409b7c11, mergeado el 7-dic) y la tabla `cierres_de_ventas_whatsapp` tiene 2 filas activas en producción (consulta de solo lectura, 8-dic: los grupos de Tactical y Comunicarte ya están cargados). No hay en este repo evidencia de que Juanito ya tenga el cron de las 7:30 (el CRM no guarda estado de envío ni lo menciona el handoff): sin fuente verificada. Falta el lado de Juanito (desarrollo) y la semana de confirmaciones (gerencia comercial).

- **14-dic (desarrollo):** el lunes 14 no salió nada porque el fin de semana no tuvo llamadas y un programa sin actividad no
  producía mensaje. Juanito pide todos los días (`30 7 * * *`), así que el viernes salía el sábado y el sábado salía dos
  veces (domingo, y lunes junto al domingo). Desde ahora: el cierre sale solo en días hábiles; el lunes revisa viernes,
  sábado y domingo; el día hábil sale siempre, con «Sin actividad» si no hubo nada, y sábado o domingo solo si tuvieron
  actividad; el texto nombra los días revisados. Lo decide el CRM (`diasDelCierre`); Juanito no cambia.

## Done cuando

- [x] El texto de un día cuadra con Comercial en ese día filtrado por cada closer (test de paridad) (`tests/cierre-de-ventas-endpoint.test.ts`, #162, 409b7c11).
- [x] 342 y 344 marcados como reemplazados en el tracker (`status: reemplazado` en ambos archivos, 2-dic).
- [ ] Una semana de mensajes confirmados por las closers (lo verifica gerencia comercial; `docs/_archivo/hub-simple.md` §8, paso 5).
