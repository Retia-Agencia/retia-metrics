---
id: 295
etapa: formularios
serves: "Lead Value separa a quién priorizar: baja un nivel por facilidades de pago y otro por puede esperar (ADR 0102)"
depends: []
status: done  # 8-dic: regla verificada en producción (Typeform y Dapta) y remedición a 30 días hecha (pipeline-comercial.md §5)
---

# 295 — Lead Value con intención en los formularios

## Por qué

ADR 0102 (desarrollo, 22-oct). Medición y simulación en `docs/manuales/pipeline-comercial.md` §5.

## Qué

Editar la lógica de `lead_value` en cada formulario vivo, sin tocar Lead Quality, el Calendly ni el resto de variables:

| Programa | Proveedor | Form | Estado |
|---|---|---|---|
| ComunicArte | Typeform | `nkMLdeh8` | ✅ 22-oct 9:47 a. m. |
| Comunícate con Confianza | Typeform | `E5F4chVT` | ✅ 22-oct 9:47 a. m. |
| Tactical Investor | Typeform | `GmPGBOf9` | ✅ 22-oct 9:47 a. m. · 🩸 sin `lead_value` ni `hvm_points` desde el 19-oct (parte de los envíos del 20 al 22-oct); se restauran copiando la lógica de Confianza (mismos ids) |
| AI Second Brain Jurídico | Form30x | `cmulcaari04c001s6m0x1ats6` | no aplica · excepción del ADR 0102 (desarrollo, 22-oct): Form30x califica con un solo `score`, y restar por intención volvería `Low` al lead; las etiquetas van al HubSpot de 30X, así que decide 30X |
| Los cuatro de Dapta | Dapta (generador) | `docs/dapta/` | ✅ 22-oct 6:50 p. m. · −1 en el score por cada respuesta de baja intención, corte del Calendly en `< -10`, `calidadDesdeScore` lo decodifica (vigente al desplegar). Sin envíos reales todavía. Ese día se les agregó también el oculto `fbclid` y el pixel a Tactical |

## Cómo (propuesta del 22-oct, validada)

Un bloque igual en los tres Typeform, en la lógica de la pregunta de inversión, en lugar de las 8 reglas de `lead_value`:
`nivel_valor` (variable nueva) = 3 / 2 / 1 por `hvm_points` (≥30, 15-29, <15) → −1 si `score < 0` → −1 si "facilidades
de pago" → −1 si "puede esperar" → `lead_value` = MUY ALTO / ALTO / VALOR MEDIO / BAJO (≤0). Probado con un intérprete
de la lógica sobre las 216 combinaciones de cada form: 0 diferencias con el ADR 0102, `score` y `tag_lead_quality`
idénticos, el resto del form idéntico. Cambian de nivel 90 combinaciones en ComunicArte y 96 en Confianza; en Tactical
las 216 (vuelve a tener Lead Value). **Calidad de Tactical alineada el 22-oct, 4:43 p. m. (desarrollo):** pasa de High/Medium al agendar a la regla estándar de los demás (High con score ≥ 0 al responder la inversión, Low si no), copiada de Confianza. Con respaldo; simulada en 216 de 216. `Medium` deja de existir para los envíos nuevos.

## Aplicado el 22-oct (ok de desarrollo)

Los tres Typeform, en orden Tactical → ComunicArte → Confianza, por `PUT /forms/{id}`. Antes de cada PUT se comprobó
que el form vivo era idéntico a lo leído y se guardó el respaldo en `~/work/retia/respaldos/typeform/`
(fuera del repo). Después se volvió a leer cada uno: idéntico a la propuesta, y el intérprete dio 216 de 216 contra el
ADR 0102 con `score` y calidad sin cambios. **Hojas:** no se corren, porque las variables propias no crean columna (solo
`Score`, que no cambió) y el Apps Script enruta por las respuestas.

**Pendiente de verificar con un envío completo real por programa (verificado el 8-dic, ver Avance)** (al cerrar la sesión del 22-oct solo había entrado
un parcial de ComunicArte, 9:55 a. m., ya con `variable:nivel_valor`): mirar `respuestas` (`variable:lead_value`,
`variable:nivel_valor`) y la fila 1 de cada hoja.

## Reglas

- Cada escritura pide el ok de desarrollo, con el cambio a la vista antes (GET, diff, PUT/PATCH).
- Typeform: el PUT reemplaza el form entero; se lee justo antes y se compara contra lo leído (lección del 29-sep en
  `docs/analytics.md` §2.4: una edición quitó las reglas de `estado`).
- Form30x: `If-Match` con el ETag, solo `scoreTagRules`, nunca el `salesFlow`.
- Antes del primer formulario: avisar a Gerencia y Pauta que la llamada calificada baja (ADR 0102, consecuencias).

## Done cuando

- [x] Los tres Typeform y el generador de Dapta aplican la regla; un envío de prueba por formulario sale con el nivel
  esperado (incluido el caso de lead R: capacidad alta + facilidades + muy urgente → ALTO VALOR). *(8-dic, envíos reales en
  producción: de varios envíos completos de Typeform desde el 22-oct, 0 con «facilidades» o «puede esperar» salen MUY
  ALTO (214 MUY ALTO, todos sin baja intención); Dapta, 34 completos, «plan» nunca pasa de VALOR MEDIO y «sí» llega a ALTO.)*
- [x] La fecha del cambio de cada programa está en esta tabla.
- [x] A los 30 días, la tabla de `pipeline-comercial.md` §5 se repite con los leads nuevos. *(8-dic, §5 «Remedición a 30 días».)*

## Avance

- **8-dic (auditoría del tracker):** lo que estaba «pendiente de verificar con un envío completo real» ya se verificó en producción (solo lectura, `submissions` completas desde el 22-oct 3 p. m.): los tres webhooks activos de Typeform traen `variable:nivel_valor` y `lead_value` en el 100 % de sus envíos ([n], [n] y 518). Código del generador de Dapta: `3f1ebe51` (Lead Value con intención como Typeform). **Falta (no verificable desde aquí):** (1) ningún envío real de un form de Dapta con el nivel esperado (sin fuente verificada de que ya haya tráfico por Dapta); (2) la remedición a 30 días de la tabla de `pipeline-comercial.md` §5, que vencía hacia el 21-nov y no está hecha (sin fuente verificada). Con esas dos, el ticket pasa a `done`.
- **8-dic (remedición a 30 días, pedido de desarrollo):** las dos quedaron hechas. Dapta sí tiene tráfico real (varios envíos desde
  el 22-oct, todos con Lead Value) y cumple la regla. La remedición está en `docs/manuales/pipeline-comercial.md` §5: MUY
  ALTO separa ([%] de venta contra 19 a [%] del resto) pero ALTO, VALOR MEDIO y BAJO no se separan entre sí; la muestra
  es chica (varias citas). Si se revisa el peso es decisión de desarrollo (ADR 0102, «si los niveles no separan, se revisa el peso»).
- **8-dic (decisión de desarrollo):** Remedición del 8-dic: se mantiene la regla del ADR 0102 (MUY ALTO ya separa; muestra chica, p = 0,13); se remide con más citas en enero.
