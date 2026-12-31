---
id: 446
etapa: operacion
serves: "docs/estudio-rendimiento-y-conexion.md §11 · vercel logs --status-code 5xx, 8 al 14-nov"
depends: []
status: done  # 9-dic (decisión de desarrollo): corrida del 9-dic 8:00 a. m. Bogotá con 200 (`vercel logs --query cron/calendly`, 08:00:31)
---

# 446 — El cron de Calendly falla todos los días

## Qué
`GET /api/cron/calendly` responde 500 a diario (8 al 14-nov, 13:00 UTC) con
`TypeError: Cannot read properties of undefined (reading 'ownerUserId')`. No tiene relación con la conexión (435).

## Dónde mirar
`app/api/cron/calendly/route.ts` · `lib/calendly/emparejar-llamada.ts:140` (`const despues = host ?? deal.ownerUserId`)
y `:147`, `:149`: `deal` llega `undefined`. · `lib/calendly/escritura.ts:350` · `lib/calendly/reconciliar.ts`.

Hipótesis a comprobar, no a asumir: el cron recorre citas cuyo deal ya no está entre los candidatos (anulado, cerrado
o de otro programa) y el emparejador recibe una lista donde falta. Reproduce primero con `/diagnose`:
un test con una cita cuyo deal está anulado, otra con el deal en Completo y otra sin deal.

## Cómo
1. Test que falla con el mismo `TypeError` (rojo).
2. Arreglo en el punto donde nace el `undefined`, no un `?.` en la línea 140: si falta el deal, la cita queda suelta
   en el Inbox, que es lo que dice el contrato "Cuando una llamada de Calendly se cuelga de un deal" (ADR 0049).
3. El cron no se cae entero por una cita: procesa las demás y devuelve cuántas falló, con su razón.

4. **Pieza heredada del 439 (15-nov): `reconciliarCalendly` baja `respuestas` completa.** En `lib/calendly/reconciliar.ts`
   (~línea 180, `reconciliarCalendly`) lee todos los envíos de fuentes del programa y extrae los links y UUID de
   `/invitees/` en memoria con `linksConUuid`: el mismo patrón que el 439 ya reemplazó en `alarmasCalendlyDe`
   (medido en producción: ese barrido costaba 0,9 a 2,2 s por [n] filas, y el conteo en SQL dio las mismas cifras en 0,44 s). Hazlo
   igual: extrae `(lead_id, uuid, link)` en SQL (`jsonb_path_query(respuestas, 'strict $.**')` con `regexp_match`, solo
   columnas dentro de la plantilla `sql`, clases POSIX, sin backslashes) y filtra por `leadIds` cuando la ingesta lo acota.
   Cuidado con dos cosas: `linksConUuid` en TypeScript es la gemela y el comportamiento de ambas tiene que coincidir con el
   caso que las haría divergir (un string con dos links, un arreglo anidado); y el guardián de vigencia rechaza `.from()` sobre
   subselects y `lateral` dentro de una cadena, así que se usa `db.execute(sql\`...\`)` con `${vigente(tabla)}` interpolado.
   Verifica la paridad una vez contra producción (solo lectura), igual que en el 439.

## Avance

- **8-dic (auditoría del tracker):** el arreglo de los puntos 1 a 3 está en main desde el 14-nov (`b4ba446b`: `lib/calendly/colgar-llamada.ts` y `lib/calendly/reconciliar.ts` ya no se caen por una cita cuyo deal no está abierto; tests en `tests/calendly-reconciliar.test.ts` y `tests/cron-calendly.test.ts`). Posteriores a esa fecha, `reconciliar.ts` y la ruta del cron no se tocaron. La pieza 4 sigue sin hacer: `lib/calendly/reconciliar.ts:203` aún selecciona `submissions.respuestas` completa. El 200 diario en producción no se pudo verificar (la auditoría no tiene los logs de Vercel): sin fuente verificada.

- **8-dic (noche, orquestadora Operación del closer):** pieza 4 en main con #246 (`b5bcb6b9`, CI verde; hija en Sonnet, revisor Claude en sesión
  fresca porque Codex no tenía cuota). `reconciliarCalendly` ya no baja `respuestas`: lee `(lead_id, uuid, link)` en SQL con la
  columna generada `calendly_invitado_uuid` (0165) y el link con `jsonb_path_query`. **Paridad en producción antes del cambio
  (solo lectura, varios envíos):** la lógica vieja (`linksConUuid` en memoria) y la nueva dan las mismas varias citas
  (588, 803 y 194 por programa), con el mismo uuid, el mismo link y los mismos leads; ningún envío trae dos uuid. Lo que se deja de
  bajar: 1,8 MB de `respuestas` con cita de 8,7 MB en total por corrida del cron. Techo nombrado con `ponytail:` (un uuid por
  envío, la misma definición de `dealDelEnvioConLaCita`). **Cron en producción:** `vercel logs --query cron/calendly
  --since 14d` da 200 en las 14 corridas del 25-nov al 8-dic (13:00 UTC); el TypeError no volvió desde el arreglo del 14-nov.

## Done cuando
- [x] Test de regresión con los tres casos; verde (rojo con el mismo TypeError sin el arreglo, 14-nov).
- [x] Qué dejó de reconciliarse entre el 8 y el 14-nov (producción, solo lectura, 14-nov noche): casi nada. Llamadas de
      Calendly sueltas y vigentes hoy: 3 (Tactical 1 del 6-nov; Comunícate con Confianza 2, una del 20-oct y una de hoy
      14-nov 22:32, futura). Desde el 8-nov nacieron varias llamadas ya colgadas de su deal (Tactical 85, Confianza 29,
      Comunicarte 42): el webhook hizo el trabajo y el cron era solo la red diaria. No hay nada que re-correr; las 3
      sueltas las toma el cron en su primera pasada con el arreglo, o un closer desde el Inbox.
- [x] `reconciliarCalendly` ya no selecciona `respuestas` completa; mismas cifras antes y después en producción (solo lectura).
      *8-dic: #246 (`b5bcb6b9`); paridad varias citas idénticas con la consulta exacta que entró (ver Avance).*
- [x] **9-dic (decisión de desarrollo): corrida del 9-dic 8:00 a. m. Bogotá con 200 (`vercel logs --query cron/calendly`, 08:00:31).** El cron responde 200 al día siguiente del despliegue (`vercel logs --query cron/calendly`).
      *Falta solo la corrida del 9-dic 13:00 UTC (8 a. m. Bogotá), la primera con #246: `vercel logs --environment production --query cron/calendly --since 24h`. Si da 200, se marca y el ticket pasa a `done`. Las 14 corridas previas (25-nov a 8-dic) dieron 200.*
- [x] Typecheck, lint, tests del cambio (77 verdes); tracker y `status:` iguales (siguen `todo`: faltan las dos casillas de producción).
