---
id: 126
etapa: E7
serves: "docs/analytics.md PT-08, PT-47"
depends: []
status: done
---

# 126 — El embudo del formulario

## Objetivo

Lo que pidió Pauta: *"qué porcentaje inicia, pasa datos de contacto a la siguiente etapa"*, para mejorar el
formulario.

## Lo medido el 29-sep

El endpoint `insights/{form}/summary` de Typeform da, por pregunta, vistas y abandonos (Tactical: [n]
vieron la primera pregunta y [n] se fueron ahí; 823 vieron el Calendly y 358 se fueron). Es **agregado y
sin canal**. Por canal, el CRM tiene lo suyo desde el primer parcial: dejó datos, completó, llegó al
Calendly, agendó.

## Alcance

- **Dentro:** leer el Insights de cada formulario al abrir la sección (con caché corta), sin guardarlo, y
  pintar el embudo por pregunta con la hora de la lectura.
- **Dentro:** el embudo por canal desde los envíos del CRM (registro = token, 123).
- **Dentro, por decidir antes de construir (🟡):** dónde vive el token de la API de Typeform en
  producción. Propuesta: con la fuente, con las reglas del secreto del webhook (ADR 0055, 0057). Hoy solo
  existe el token de desarrollo en `.env.local`.
- **Dentro:** verificar si el Insights acepta un rango de fechas; si no, la pantalla dice "histórico
  acumulado".
- **Fuera:** editar el formulario.

## Done cuando

- [x] El embudo por pregunta cuadra con el panel de Typeform el día de la prueba.
- [x] El embudo por canal no cuenta dos veces un parcial y su completa.

## Kiro

Sí, con revisión.


---

## Decisión de desarrollo, 29-sep

- ✅ El token de la API de Typeform vive en la base, en la fuente, con las reglas del secreto del webhook (lo escribe una función, se muestra una vez, nunca vuelve en una lectura ni en `change_log`). Se carga en producción. Es otra excepción nombrada de `AGENTS.md`.

---

## Parte A construida (1-oct, sesión 67, desarrollo B): el embudo por canal

Desarrollo B eligió partir el ticket: la parte A no lleva token ni migración; la B (Insights por pregunta, token en la
fuente) espera el ok de desarrollo para la migración y QM-8.

- `embudoDelFormulario` en `lib/queries/embudo-formulario.ts`, la única definición de los cuatro pasos. Unidad: el
  registro (fuente, token), un parcial y su completa son uno. Por el día de Bogotá del PRIMER envío; un token que
  empezó en el rango cuenta entero aunque complete después. Canal por `emparejar` sobre el envío completo (o el
  primer parcial); "sin UTM" y "sin clasificar" siempre como filas aparte.
- **Agendó** = el hecho del código (`ESTADO_CON_CALENDLY`). **Llegó al Calendly** = agendó o `lead_quality` High,
  NO la variable `estado` (`con_calendly_sin_agenda`): el ADR 0069 la retira, y medido el 1-oct en producción todo
  `con_calendly_sin_agenda` llega High. Lo anterior a que el formulario mandara la calidad (~29-sep) solo "llegó" si
  agendó; la pantalla dice cuántos son (`sinCalidad`). `analytics.md` §6 actualizado.
- Tarjeta "Embudo del formulario" en el dashboard (`components/embudo-formulario.tsx`), con el período A, número y %
  sobre "dejó datos" (ADR 0067). No aplica el filtro de closer. Visto en la base local: varios registros, 50 agendaron,
  igual que los envíos `con_calendly`; consola limpia, sin desborde.
- Tests: `tests/embudo-formulario.test.ts` (8, mordidos: quitar la regla High o leer el canal del primer parcial los
  rompe); `paginas.test.ts` mockea la consulta nueva.

**Falta (parte B):** columna del token de Typeform en `sources` (decisión de desarrollo del 29-sep: reglas del secreto),
el cliente del Insights con caché corta, y verificar si acepta rango de fechas.

---

## Parte B construida (6-oct, desarrollo B + Claude): el embudo por pregunta

- **Medido contra la API real:** `GET /insights/{form}/summary` **no acepta rango de fechas** (`since`/`until`,
  `from`/`to` y `date_from` devuelven lo mismo). La tarjeta dice "histórico acumulado" y no sigue el período.
- **Token en la fuente** (`sources.typeform_token`, migración **0071**), con las reglas del secreto: lo escribe solo
  `guardarTokenTypeform` (administradores, solo fuentes webhook de Typeform, rastro "(oculto)"), `sinSecreto` y
  `fuentesParaAdmin` lo quitan de toda lectura. Se carga en Programa → Captación → Formularios ("Cargar token de
  Typeform"). Excepción nombrada en `AGENTS.md`.
- El form id sale de la URL pública de la fuente (`…typeform.com/to/<id>`, `formIdDeTypeform`); sin ella, la tarjeta lo dice.
- `lib/typeform/insights.ts` (cliente con timeout de 8 s; un 401/403/5xx o una forma rara es un error visible, nunca un
  embudo vacío) y `lib/queries/embudo-por-pregunta.ts` (fuentes activas de Typeform del programa, la principal primero;
  caché en memoria de 5 min por fuente; un error no se cachea).
- Tarjeta "Embudo por pregunta" (`components/embudo-por-pregunta.tsx`) bajo el embudo por canal, en el dashboard del
  programa y en la Pauta de "todos": por pregunta, la vieron (% sobre la primera) y se fueron aquí (% sobre quien la vio).
- Tests: `tests/typeform-insights.test.ts` (13; mordido: si `fuentesParaAdmin` deja pasar el token, cae).
- Recorrido en `dev:local` con el token real y el form de Tactical: 9 preguntas, cifras iguales a la API ([n] vieron
  la primera, [n] se fueron ahí; 943 vieron el Calendly y 415 se fueron), consola limpia, sin desborde a 375 px.

**En producción (6-oct, noche):** la 0071 aplicada con el ok de desarrollo ANTES del push (el código nuevo lee la columna);
CI verde y deploy de Vercel correcto en `260a74f`. Token cargado por `guardarTokenTypeform` en las tres fuentes de
Typeform activas (es el mismo token de cuenta que el de desarrollo; lee los tres formularios), con 3 filas "(oculto)" en
`change_log` y el valor en ninguna. Las tres leen: ComunicArte [n] vieron la primera y [n] se fueron; Tactical
[n]/3.520; Confianza 84/74. Memorable solo tiene Dapta y no muestra la tarjeta.

**Cerrado el 6-oct (noche).** El primer "Done cuando" se verificó por API y no mirando la pantalla del panel: la
extensión de Chrome no estaba conectada y el panel pide la sesión de desarrollo B. El cruce usa dos fuentes de Typeform
independientes. Las respuestas completas del Insights son iguales a las de `GET /forms/{id}/responses?response_type=completed`
en los tres formularios (ComunicArte [n], Tactical [n], Confianza 5). La suma de abandonos por pregunta da quienes
vieron la primera menos los que completaron, con una diferencia de 3, 12 y 0. El panel de Insights de Typeform se alimenta
de ese mismo summary. El segundo "Done cuando" (un parcial y su completa no cuentan doble) lo cubrió la parte A.
