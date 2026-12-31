# Formularios de Dapta Forms

Los formularios de postulación en Dapta Forms se **generan** desde `generar-base.mjs`. No se arman a mano en
el editor. Replican la lógica de los Typeform (Tactical `GmPGBOf9`, ComunicArte `nkMLdeh8`) con los estados
del ADR 0061. El CRM los recibe con el ticket 130.

## Cómo está armado

Dapta no tiene variables libres como Typeform: tiene **un score** (puntos por opción) y **un outcome** (la
etiqueta final). Por eso el score guarda los tres ejes del Typeform:

- Cada respuesta que descalifica (ingreso bajo, "no es prioridad", "no cuento con los recursos") resta 100.
- Ingreso y situación profesional suman los `hvm_points` del Typeform (10, 20, 30).
- **Desde el 22-oct (ADR 0102):** "puede esperar" y "facilidades de pago" restan 1 cada una. Como los puntos de valor
  van de 10 en 10, la intención queda en las unidades del score.
- `score >= -10` quiere decir que la persona no tiene descalificantes (sin ninguno da -2 o más; con uno, -50 o menos),
  y entonces ve el Calendly (`hideWhen` sobre `@score`, `lt -10`). El CRM separa los tres ejes del score.
- **Dos outcomes desde el 19-oct**, las dos pantallas finales del Typeform: score >= -10 → "Gracias ¡nos vemos en tu
  entrevista!" y score < -10 → "¡Perfecto! Estamos analizando…", con su texto como `message` y sin redirect. El CRM saca
  estado, `lead_value` y `lead_quality` del score (`calidadDesdeScore` en `lib/ingesta/adaptador-dapta.ts`), así que la
  etiqueta ya no tiene que cargarlos. Antes eran 12 outcomes (3 tramos de valor × 0 a 3 descalificantes) con etiqueta
  `<estado>|<lead_value>|<lead_quality>`; una etiqueta así se sigue leyendo como antes.
- El `value` de cada opción es su misma etiqueta: Dapta manda el value en el webhook y así `respuestas` se lee
  igual que un Typeform. Ningún salto usa el value (van por `@score`), así que es seguro.
- El paso de agenda prellena Calendly con `prefillMap: { name: 'nombre', email: 'email' }`. Sin el mapa, Dapta solo
  prellena el nombre en pasos tipo `name`, y el nuestro es `text`. El correo prellenado es lo que deja al webhook
  de Calendly (096) colgar la cita del lead.
- El envío parcial va después de la pregunta 8 (inversión): es el parcial previo al Calendly del ADR 0061.

Se verificó contra el motor real de Dapta (`packages/engine/src/form-logic.ts`), con las 216 combinaciones de
respuestas de cada programa contra la lógica de su Typeform: cero diferencias. Desarrollo revisó la lógica en el
editor el 30-sep.

## Estándar de puntaje (el mismo en TODO formulario, Typeform o Dapta; desarrollo, 1-oct, ADR 0069)

Solo puntúan tres preguntas; motivación y urgencia "Muy urgente" o "Puede esperar" no suman. Cambia por programa
solo la tabla de ingresos (abajo, en `PROGRAMAS` del generador). Un formulario que se aparte de esto es un bug.

- **Puntos de valor (0 a 50)** = ingreso (0, 10, 20 o 30 según el rango) + situación profesional (estudiante o
  desempleado 0 · 0-5 años o pensionado 10 · 5-15 o +15 años 20).
- **Descalificantes** (−100 cada uno en el score de Dapta): ingreso en un rango marcado como descalificante, urgencia
  "No es prioridad", inversión "No, en este momento no cuento con los recursos".
- **`lead_quality`:** `High` sin descalificantes (ve el Calendly), `Low` con alguno.
- **Excepción nombrada (desarrollo, 16-oct): AI Second Brain Jurídico (Form30x)** descalifica además "No lo tengo permitido"
  (instalar o usar programas de IA), porque sin eso no puede implementar el producto. Su ingreso descalifica por debajo
  de USD 1.000 (`docs/operations.md` §2.2).
- **`lead_value`:** 30-50 puntos → MUY ALTO VALOR (con descalificantes, ALTO VALOR) · 15-29 → ALTO VALOR (VALOR
  MEDIO) · 0-14 → VALOR MEDIO (BAJO VALOR). Mide poder económico, y baja un nivel con un descalificante.
  **Desde el ADR 0102 (22-oct):** además, "Sí, pero necesito facilidades de pago" baja un nivel y "Estoy interesado
  pero puede esperar" baja otro (se suman, piso BAJO VALOR). No son descalificantes: no esconden el Calendly ni
  cambian `lead_quality`. **Vigente en los tres Typeform desde el 22-oct, 9:47 a. m.** (ticket 295); los forms de Dapta lo
  adoptan desde el 22-oct, 6:50 p. m. (ticket 295). **Form30x (AI Second Brain Jurídico) no aplica** (excepción del ADR 0102: un solo score,
  decide 30X).
- **Cómo se arma en un formulario nuevo (el bloque estándar, ADR 0102).** En la lógica de la pregunta de inversión,
  **después** de restar el score por "no cuento con los recursos", y en este orden: `nivel_valor` (variable numérica,
  0 por defecto) = 3 si `hvm_points ≥ 30`, 2 si 15-29, 1 si < 15 → −1 si `score < 0` → −1 si inversión = "facilidades
  de pago" → −1 si urgencia = "puede esperar" → `lead_value` = MUY ALTO VALOR (3), ALTO VALOR (2), VALOR MEDIO (1),
  BAJO VALOR (≤ 0). La urgencia se pregunta antes que la inversión, así que su respuesta ya existe cuando corre el
  bloque. Un form nuevo copia el bloque de un Typeform vivo por la API y se prueba sobre todas las combinaciones de
  respuestas antes de publicarlo (el intérprete del 22-oct dio 216 de 216 en cada uno).
- **Score de Dapta** = puntos de valor − 1 por respuesta de baja intención − 100 × descalificantes (22-oct;
  `tests/adaptador-dapta.test.ts` recorre las 216 combinaciones de cada form generado contra el estándar). En Typeform son las variables `hvm_points`,
  `lead_value` y `tag_lead_quality`, con la misma lógica (verificado: 216 combinaciones, cero diferencias).

## Programas

| Programa | Workspace de Dapta | Form id | Ticket | Rangos de ingreso |
|---|---|---|---|---|
| ComunicArte | Eventos ComunicArte SAS | `003e5f13-3b73-45cf-b922-d0504b5b8548` | el de su catálogo | los de su Typeform: descalifica menos de 1.500 |
| Memorable en Instagram & TikTok | Memorable en Instagram & TikTok | `36772ec5-c79e-45de-97fb-791b7cd8f668` | el de su catálogo | los de Tactical: descalifica menos de 1.000 |
| Tactical Investor | Tactical Investor S.A.S. (`uszmwp`) | `4c702036-f76f-4318-9a78-48ca7e882295` | el de su catálogo | descalifica menos de 1.000 |
| Comunícate con Confianza | Comunícate con Confianza (`68d3sh`) | `136161d3-b671-45d0-9238-db2866f192b5` | el de su catálogo | descalifica menos de 1.000 |

**Tactical y Confianza se crearon por la API pública de Dapta el 19-oct** (`POST /v1/forms`, una llave por workspace:
`DFORMS_API_KEY_<WORKSPACE>` en `~/.zshrc`). Esa API rechaza `flowGroup` distinto del que deriva del tipo y pide `question`
en todo paso, también en los ocultos: por eso el nombre quedó en `qualification`. Conviven con su Typeform; ninguno
tiene destino webhook todavía. El Typeform vivo de Tactical (`GmPGBOf9`) no tiene `hvm_points` ni `lead_value` y le
faltan `utm_id`, `ad_id`, `adset_id` y `campaign_id`: su form de Dapta sigue el estándar de puntaje, no esa versión.

**Publicados por desarrollo el 30-sep, con los placeholders todavía puestos** (Calendly `calendly.com/REEMPLAZAR` y redirects
`example.com/REEMPLAZAR-*`, verificado en la página pública). Links: ComunicArte
`forms.dapta.ai/4bgty3/f/postulacion-evento-comunicarte`, Memorable `forms.dapta.ai/rx4i7a/f/postulacion-memorable`.
**El 117 ya está y el 130 se cerró el 1-oct; ComunicArte recibe por Dapta en producción. Falta la pantalla final (redirects, ver abajo) antes de repartir el link.** Calendly de ComunicArte confirmado por desarrollo:
`calendly.com/eventoscomunicarte-info/postulacion-comunicarte`, ya en el generador; desarrollo conectó Calendly en Dapta
(`<correo-de-ComunicArte>`) y publicó: **en vivo desde el 30-sep** (verificado en la página pública). Memorable
todavía no tiene Calendly: su formulario publicado muestra `calendly.com/REEMPLAZAR`. Cómo se configura un programa de
punta a punta: `docs/operations.md` §2.1.

**El CRM no guarda el link de Calendly.** El link vive solo en el paso de agenda de Dapta. El CRM usa el **token** de
Calendly del programa (ADR 0057; ComunicArte lo tiene, Memorable no) y el webhook de Calendly (096) para colgar la
cita por el correo prellenado. `programs.calendly_url` existe, pero está vacío y la pantalla ya no lo muestra.
El Typeform no redirige, muestra un mensaje final: sin redirect, Dapta mostraría la etiqueta del outcome.

## Antes de publicar uno

1. Conectar Calendly en Dapta y escoger el tipo de evento en la pregunta 9 (hoy `calendly.com/REEMPLAZAR`).
2. ~~Poner las dos URLs de gracias en los outcomes~~ (ya no: desde el 19-oct no hay redirect). Antes, sin redirect, la
   persona vería la etiqueta `estado|lead_value` como título de la pantalla final.
3. **Anti-spam apagado:** con él prendido, Dapta no manda el parcial por webhook.
4. No borrar los pasos ocultos `ad_id`, `adset_id`, `campaign_id` y `fbclid` (este desde el 22-oct en los cuatro, ADR
   0099): se llenan desde la URL. Ningún envío real los ha traído todavía: verificar con el primero que llegue con ellos. `utm_id` ya no es paso
   (19-oct): Dapta lo captura solo, como las otras UTM.
5. La destinación webhook de Dapta con URL y **secreto** de la fuente del CRM. El secreto se genera en
   la tab Programa, en Formularios (se muestra una vez) y se pega a mano: nunca pasa por un chat ni un script. La URL es
   `/api/webhooks/formularios/<id de la fuente>`, y la fuente tiene que estar **activa** (inactiva = 404).
6. **Un envío real por camino** (descalificado, sin agenda, con agenda, con las seis UTM) revisado en la base antes de
   repartir el link (el 117 ya está en producción desde el 1-oct).

## Lo que se sabe del webhook de Dapta (leído en su código, 30-sep)

- Firma `x-forms-signature: sha256=<hex>`; el secreto es opcional en Dapta, pero el CRM sin firma responde 401.
- `visit.pageUri` y `visit.pageName` llegan `null` cuando Dapta no los conoce; `visit.hutk` (cookie de HubSpot) no
  se guarda.
- La agenda llega como **`"booked"`** (medido el 1-oct con un envío real), nunca como link ni hora. Dapta guarda el
  `inviteeUri` en su base, pero no lo manda: se le pidió (A9).
- **Conectar Calendly en Integrations no cambia eso** (verificado en `submission.service.ts`, 30-sep): la reserva va a
  la tabla `booking_event` de Dapta y a su sync con HubSpot, nunca a `data`. La conexión solo sirve para escoger el
  evento en el editor. Se conecta igual, para que el editor muestre el evento escogido.
- Dapta le pasa a Calendly `utm_content = sessionId`, el mismo `submission.id` que el CRM usa como token. Es una
  llave exacta para emparejar la cita con el envío, sin depender del correo; nadie la usa todavía.
- Con el anti-spam prendido, el parcial se guarda pero no se entrega a ningún destino.
- **Un paso de tipo `name` manda `firstname` y `lastname` sueltos en `data`**, no `nombre` ni un objeto (medido el
  16-nov en `sobres_crudos` de LiderArte). Los formularios de ComunicArte y Memorable preguntan el nombre con un paso
  `text` de llave `nombre` y no se afectan. Hasta el 16-nov el adaptador solo unía las dos partes si llegaban anidadas,
  así que los leads de LiderArte entraron sin nombre; arreglado y recuperado (operations.md §9, 16-nov).
- **Los placeholders de un `redirectUrl` solo son respuestas de pasos** (`[correo]`, `[telefono]`, `[firstname]`…).
  Dapta no expone el id del envío para pegarlo en un link de pago, así que un checkout se empareja con su lead por el
  correo, no por el token.
- **Un outcome con `redirectUrl` a Hotmart o Stripe prueba que la persona llegó al link de pago, no que pagó.** El
  webhook trae la etiqueta del outcome (`submission.outcome`, p. ej. "Checkout Black Friday (desde P7)"), pero
  la venta solo la confirma la pasarela.
- **El botón "enviar prueba" de la destinación** manda un parcial firmado con `data.test: true`,
  `submission.id: "test-submission"` y `sample@example.com`. El CRM lo responde con 200 y lo deja en `sobres_crudos`
  con el error "Entrega de prueba de Dapta", **sin crear lead** (`esEntregaDePrueba`, 30-sep). Se puede usar para
  probar URL y secreto, con la fuente activa.
  **Probado el 30-sep en los dos programas:** firma buena, 200, sobre con ese error, cero envíos y cero leads. El
  cuerpo real (con el formulario sin publicar trae solo `data: { test: true }`) es `tests/fixtures/dapta-prueba-real.json`.

## Lo que se midió con envíos reales (1-oct, ticket 130 cerrado)

- **Las UTM llegan como `utm.utm_source` … `utm.utm_id`**, con el prefijo, y `utm_id` llega solo desde la URL (el paso
  oculto `utm_id` del generador se quitó el 19-oct; el adaptador todavía lo lee de `data.utm_id` si llega). `data.utm` repite lo mismo y no se guarda dos veces. 🩸 El adaptador
  las leía sin prefijo y los primeros envíos entraron sin UTM: arreglado y blindado con el contrato de proveedores
  sobre cuerpos reales (`tests/fixtures/dapta-real-*.json`).
- **El `label` del outcome es a la vez el título de la pantalla final y lo que manda el webhook** (`resolveEnding` en
  `packages/engine/src/form-logic.ts`; `webhook.ts`). Por eso los outcomes llevan redirect: sin él la persona vería
  `estado|lead_value|lead_quality`. Se le pide a Dapta mandar también el `id` del outcome; con eso el título vuelve a
  ser un texto normal. Resuelto el 19-oct de otra forma: la etiqueta es el título humano y el CRM lee el score.
- La completa puede llegar antes que la parcial (medido): la ingesta lo aguanta.

## Los formularios de Dapta no los creó el CRM

Se crearon a mano en el editor de Dapta el 30-sep (sesión 59) y se les cargó el JSON del generador. En el workspace
de ComunicArte hay además un formulario viejo, **"Postulación Método ComunicArte"** (18-sep), que no es de este
trabajo y no se toca. El enlace público del nuevo será `forms.dapta.ai/4bgty3/f/postulacion-evento-comunicarte`
(`4bgty3` es el código de la cuenta) cuando se publique.

## Fuentes en el CRM (30-sep: activas y con secreto, puestos por desarrollo en `/ajustes/fuentes`, que desde el 178 vive en la tab Programa)

**El mapeo de una fuente Dapta va VACÍO.** El adaptador encuentra solo `nombre`, `email` y `whatsapp`; las UTM salen
de su lugar fijo, y el Estado, `lead_value`, `lead_quality` y el puntaje salen del outcome y del score, no del
mapeo (las llaves `puntaje`, `leadValue`, `leadQuality` y `agenda` de esa pantalla son de Typeform). Copiar el mapeo
de la fuente de Typeform (`correo: "correo electronico"`) haría que ningún lead encuentre su correo. Lo mismo si
el programa tuviera una plantilla de lead con títulos de Typeform: hoy ninguno tiene.

| Programa | Fuente | id |
|---|---|---|
| ComunicArte | Dapta - Postulación Evento Comunicarte | `58263e2b-4550-4045-ab97-147fdb1f55fe` |
| Memorable (programa `b5440788-5265-41ed-8a77-b4b0228038e5`, inactivo) | Dapta - Postulación Memorable | `867f29df-1be7-490e-823a-6e29f3cab4d2` |

## Un programa nuevo, o un cambio

1. Agregar o editar su bloque en `PROGRAMAS` de `generar-base.mjs` y correr `node docs/dapta/generar-base.mjs`.
   Sale `<slug>.json`.
2. Cargarlo por la API pública (`https://forms-api.dapta.ai`, desde el 19-oct; skill `dforms-api`), con la llave
   del workspace del programa (`DFORMS_API_KEY_<WORKSPACE>` en `~/.zshrc`) y comprobando antes con `GET /v1/me` que
   es ese workspace. Form nuevo: `POST /v1/forms` con `{ name, config }`, que queda en vivo de una. Cambio: `PUT
   /v1/forms/<id>` sobre el borrador si lo hay (guarda borrador) y `POST /v1/forms/<id>/publish`. El webhook va aparte
   (`PUT /v1/forms/<id>/destinations`), con el secreto pegado a mano.
3. Revisar el borrador en el editor antes de publicar un form que ya recibe leads.
