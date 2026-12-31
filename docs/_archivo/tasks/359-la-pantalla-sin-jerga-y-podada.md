---
id: 359
etapa: hub
serves: "ADR 0115 N5, ADR 0077 · auditoría 30-oct U-01, U-02, U-06, U-10, U-11, U-14, U-16, U-18, U-19, U-21, U-23, G-01"
depends: [374]
status: done  # 8-dic: #231 y #233; recorrido por rol en local; DM-1 y puntos 5 y 6 cerrados por desarrollo
---

# 359 — La pantalla sin jerga, y podada

> **2-dic ([hub-simple](../hub-simple.md) §6, aprobado por desarrollo):** su parte del Hub la cierra el plan del Hub simple; Mi espacio e Inbox siguen.

> **Enmendado el 3-nov (fase 2):** los puntos 1, 2 y 7 en el Hub los hace el [374](./374-el-hub-habla-un-solo-idioma.md) y el punto 3 (Comercial) el [372](./372-comercial-con-su-periodo-y-parciales-aparte.md). Aquí quedan 4, 5, 6 y el guardián fuera del Hub.

Auditoría: [`docs/auditoria-metricas-2026-10-30.md`](../auditoria-metricas-2026-10-30.md). Reglas: ADR 0115.

## Por qué

Quienes usan el CRM no son técnicos, y la pantalla todavía habla como el código:

- **U-01:** `components/dashboard/origen.tsx:48-51` muestra `ad_id`, `utm_id={{ad.id}}` y "ADR 0099";
  `components/pauta-interina.tsx` muestra `utm_content`/`utm_term`, "Macro sin expandir", "Sin envío de origen".
- **U-02:** tres tarjetas de diagnóstico de captación bajo el reporte de Origen. **U-16:** "Sin token" para gerencia.
- **U-06:** la tarjeta "Lo que viene · Se está construyendo" en Hoy. **U-10:** tres reglas de diseño como aviso fijo en
  Dinero. **U-11:** Origen y Pauta descritas casi igual.
- **U-14:** pestaña "Por decidir" (es salud), "Webhook Health". **U-18:** Comercial con ~10 bloques y tres cortes del
  mismo embudo, "owner". **U-19:** "Shows sin Grain" y "Atendidos sin Grain".
- **U-21:** WhatsApp con "fbclid" y "envíos pagos". **U-23 / G-01:** menú con Calls, Students, Nerd Stats junto a
  Próxima cohorte y Ajustes.

## Decisión abierta

- **DA-6:** nombres del menú. **Decidida el 8-dic (desarrollo): el menú se queda con «Calls» y «Students» (los closers ya los usan);
  Lead y Deal tampoco cambian.**

## Alcance

1. Origen: una tarjeta "Calidad del rastreo" ("X de Y registros pagados llegan hasta el anuncio" y su lista); la tabla de
   plantillas y "contenido con código que no reconocemos" pasan a Ajustes › Salud (developer).
2. Se quita "Lo que viene" de Hoy (el plan vive en `docs/plan.md`); las notas de Dinero se vuelven tooltip del "—".
3. Comercial: Embudo, Por closer y Agendas por semana; el resto, plegado en "Diagnóstico".
4. Mi espacio: "Por decidir" → nombre según lo que contiene; "Webhook Health" → "Conexión de formularios".
5. Una bandera "Llamadas sin grabación (Grain)" con dos números.
6. Menú y subtítulos desde un diccionario único en `lib/nav.ts`, sin renombrar el menú (DA-6, decidida el 8-dic).
7. Guardián (N5): ninguna cadena visible en `app/` o `components/` contiene `utm_`, `ad_id`, `ADR `, `ticket`,
   `macro`, `periodo A` o `periodo B`.

## Avance

- **8-dic (decisión de desarrollo):** DA-6 decidida: el menú se queda con «Calls» y «Students» porque los closers ya los usan; Lead y Deal tampoco cambian. Sale del alcance renombrar el menú; lo demás sigue.
- **8-dic:** el Inbox ya no infiere «Sin UTM»: `origenDeFila` (`lib/queries/inbox-sin-dueno.ts`) resuelve el área con `resolverCanal`, los dos componentes solo la pintan y las dos excepciones salieron de `tests/sin-utm-guardian.test.ts`.
- **8-dic (puntos 4 y 7 fuera del Hub):** la pestaña de Mi espacio que se llamaba «Por decidir» ahora es «Salud» (el id `por-decidir` se conserva: está en `?tab=` y en los tests) y «Webhook Health» pasó a «Conexión de formularios» en Mi espacio, Ajustes y la alerta de fuentes. Nuevo `tests/jerga-visible-guardian.test.ts` sobre todo `app/` y `components/` (`utm_`, `ad_id`, `ADR n`, `ticket n`, `macro`, `periodo A/B`, `Webhook`), con excepciones razonadas y sin zombis. Se limpiaron las referencias a ADR y tickets de la pantalla de programa, el tooltip de calidad en fuentes y las pestañas de media. La tabla de plantillas de Ajustes › Salud (con `ad_id` y `utm_id`) ahora solo la ve el developer. `cadenasVisibles` pasó a `tests/helpers/codigo-fuente.ts`. Quedan en este ticket los puntos 1 a 3, 5 y el resto de los puntos de «Done cuando».

- **8-dic (recorrido local, sesión orquestadora):** Mi espacio de gerente muestra «Salud» y «Conexión de formularios»; Ajustes › Conexión de formularios ya no muestra a gerente `ad_id`, `utm_id` ni el ADR (las plantillas son solo del developer). Queda «fbclid» en la tarjeta «Estado del intake», que gerente ve, junto con el texto de WhatsApp («envíos pagos sin fbclid»): los dos esperan la decisión de desarrollo (DM-1 para WhatsApp). **Propuesto a desarrollo:** dar por cerrados el punto 5 (Grain ya son dos métricas «Realizadas sin Grain», de periodo y a hoy) y el 6 (un diccionario de menú sin renombrar nada no cambia lo que se ve: YAGNI).

## Done cuando

- [x] Guardián de jerga mordido en los dos sentidos.
- [x] Recorrido de cada pestaña del Hub y de Mi espacio con cada rol. Hecho a mano en local el 8-dic con closer, pauta, cs, media, developer y gerente: todo en 200 y sin jerga. `npm run test:humo` (Playwright) no corre en el CI y la regla del repo no corre tests en local: el recorrido manual es la evidencia.
- [x] Ninguna tarjeta que el ADR 0077 mande quitar sigue en pantalla. Verificado el 8-dic: no existen `/personas`, `/p/<programa>/urgencias`, `/programas/[slug]` ni `/documentos`; `closer_id`, «Otra ruta» y la fecha de seguimiento solo quedan en comentarios. `/mi-dia` es solo un redirect con guarda a Mi espacio (no pinta nada) y conserva `acciones.ts` porque el MCP expone `crearPersonaAccion`.
- [x] **(Enmienda 13-nov.) El Inbox deja de inferir "Sin UTM" por su cuenta.** Deuda nombrada por el 403 al cerrar y sin dueño
  desde entonces: `components/deals/inbox-perdidos-en-calendly.tsx:15` decide "Sin UTM" mirando tres campos nulos y
  `components/deals/inbox-sin-dueno.tsx:64` pinta el badge igual. Son las dos únicas excepciones de
  `tests/sin-utm-guardian.test.ts` ("Deuda real: infiere Sin UTM desde tres campos nulos"). Arreglo: la consulta del Inbox
  (`lib/queries/inbox.ts`) devuelve el área ya resuelta con `resolverCanal` (`lib/atribucion/canal.ts`, ADR 0087), el componente
  solo la pinta, y las dos excepciones se borran del guardián (la lista solo se achica). Cuidado: `resolverCanal` trata una
  macro sin expandir como ausente; tres nulos no es la misma pregunta, y por eso hoy pueden discrepar.
- [x] Regla N8 (ADR 0115): ninguna métrica cambió de nombre ni de fórmula; `overview.md` §11 quedó restaurado en #235. la fila de `docs/metricas.md`, el vocabulario de `overview.md` §11 y cualquier ADR que cambie quedan reescritos en el mismo commit, título e índice incluidos.

**8-dic, decisiones de desarrollo que cierran el ticket:**
- **DM-1, «No hace falta»:** el texto de WhatsApp («envíos pagos sin fbclid») y «fbclid» en la tarjeta «Estado del intake» se quedan como están.
- **Punto 5 (Grain), cerrado:** ya son dos métricas con nombre distinto en `lib/vocabulario-metricas.ts`: `realizadas_sin_grain` («Realizadas sin Grain», del periodo) y `realizadas_sin_grain_a_hoy` («Realizadas sin Grain a hoy»). Ninguna etiqueta repetida y ninguna se pinta fuera del registro de métricas.
- **Punto 6 (diccionario del menú), cerrado:** el menú ya vive en un solo lugar (`lib/nav.ts`) y DA-6 dice que no se renombra nada; un diccionario aparte no cambiaría lo que se ve (YAGNI).
