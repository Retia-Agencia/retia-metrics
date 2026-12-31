---
id: 044
etapa: E2
serves: "plan v2 §6 etapa 2 · tarea E2-2 · ADR 0037, insumo §3"
depends: [043]
status: done
---

# 044 — Los requisitos de entrada de cada etapa, como predicados puros

## Objetivo

Que cada etapa sepa **que le falta** a un deal para entrar, y que eso se pueda contestar sin base
de datos, sin sesion y sin pantalla: una funcion pura que recibe el deal y devuelve el requisito
que falta.

## Los requisitos (insumo §3)

| Etapa | Entra cuando |
|---|---|
| Pendiente Setteo | `estado` = Setteo No Calificado; o deal manual |
| En Contacto | el owner registro el primer contacto (actividad con fecha) |
| Pendiente Re-agenda | la Call quedo en `no_show` o `cancelada` |
| Agendado | `estado` = Con Calendly; o una Call con fecha y link |
| Atendido | la Call tiene link de Grain |
| Compromiso Verbal | producto asignado **y** fecha prometida |
| Abonado | primer abono con saldo > 0 |
| Completo | saldo = 0 |
| Proxima Cohorte | lo marca el closer |
| Cierre Perdido | **motivo obligatorio** |

## Alcance

- **Dentro:** un predicado por etapa, puro, y un tipo de resultado que **nombra el requisito que
  falta** en espanol, listo para mostrarse.
- **Dentro:** el saldo sale de `lib/queries/saldo.ts` y **no se recalcula aqui** (ADR 0024).
- **Fuera:** escribir nada. Estos predicados solo contestan.

## Por que "que le falta" y no un booleano

Un booleano obliga a que la pantalla adivine el mensaje, y dos pantallas adivinan distinto. El
requisito que falta es la unica parte del motor que el usuario va a leer: vive con la regla, no
con el boton.

## Done cuando

- [ ] Cada etapa tiene su predicado y su test en los dos sentidos (cumple / no cumple con el
      requisito nombrado).
- [ ] Ningun predicado toca la base ni la sesion: se prueban con objetos en memoria.
- [ ] Ninguno recalcula el saldo por su cuenta.

## Kiro

Si, con revision.

---

## 🟡 Propuesta 2026-09-24 sobre tres requisitos (se valida con los closers)

- **Atendido** entra con el link de Grain **o** con el closer marcando "sucedió" (llamadas por WhatsApp
  o sin grabar). Sin la segunda vía, una llamada real sin grabación deja el deal trabado.
- **Compromiso Verbal**: la "fecha prometida" no tiene columna. Propuesta: es la **primera cuota
  pactada** (ADR 0041).
- **Próxima Cohorte** exige la **cohorte destino**; sin ella la etapa se vuelve un cementerio.
- **Seguimiento** (se queda en Atendido) exige fecha de seguimiento.
Detalle en `docs/auditorias/propuesta-crm-y-reunion-comercial-2026-09-24.md` §2.5 y §2.6.

---

## ✅ Decisión 2026-09-24 (desarrollo, se valida con los closers): Seguimiento y "un deal, muchas llamadas"

- **Seguimiento es una etapa propia (la 11)**, después de Atendido: la llamada ocurrió y hay que volver a
  contactarlo. Separa lo que salió bien (Compromiso, pago) de lo que hay que re-contactar. Reemplaza la
  propuesta anterior de "quedarse en Atendido con fecha". El `pgEnum` gana un valor (migración de la
  sesión principal). El número no es el orden: va después de Atendido.
- **Un deal tiene muchas llamadas y nunca se duplica.** Si una llamada falla (no-show, cancelada, u
  otra llamada necesaria), el deal pasa a Re-agenda **con motivo** (5 → 3 incluido). Una llamada nueva
  de un lead con deal abierto **se agrega y se avisa al dueño**; en 1, 2, 3, 9 u 11 el deal pasa a
  Agendado, en 5, 6 o 7 la etapa no cambia.
- **La conversión cuenta deals distintos** que llegaron a una etapa, no entradas: el ir y volver no infla.
- Transiciones nuevas: T24 (5 → 11), T25 (11 → 6), T26 (11 → 7 u 8), T27 (11 → 4), T28 (11 → 9), T29
  (5 → 3 con motivo); T11 queda reemplazada y T15 pasa a 6 → 11. Perdido llega también desde 11. Tabla
  completa en `docs/auditorias/propuesta-crm-y-reunion-comercial-2026-09-24.md` §2.5 y §2.6.
- **Reemplaza** lo dicho antes en este documento sobre "la segunda llamada no hace retroceder".

---

## ✅ Cerrado 2026-09-27

- **`lib/deals/requisitos.ts`:** `queLeFalta(de, a, hechos)` devuelve la **lista** de lo que falta, con
  codigo y mensaje en español; vacia = puede pasar. Una flecha que no existe devuelve solo ese hecho.
- **El requisito es de la FLECHA, no de la etapa destino** (la columna "Requisito" de `structure.md`
  §3.1): volver a En Contacto por A1 no exige contacto; entrar por T1 si. La tabla de arriba "por etapa"
  queda reemplazada por esa.
- **El motivo no se repite:** sale de `exigeMotivo` en la tabla de transiciones (043).
- **Los hechos entran ya resueltos** (`HechosDelDeal`). Tres todavia no tienen columna y las trae quien
  arme los hechos: `fechaLimitePago` (ADR 0053), `cohorteDestinoId` y `llamadaSucedio` (link de Grain o
  "sucedio", ticket 058). El saldo entra calculado (ADR 0024), no se recalcula aqui.
- **Abonado y Completo son complementarios sobre el saldo** (`> 0` y `<= 0`): un sobrepago que se colara
  cuenta como pagado en vez de trabar el deal.
- **Fuera:** Pendiente Setteo no tiene flecha de entrada; nace ahi al crearse el deal (052, 047).
- `tests/deal-requisitos.test.ts`: 132 tests, cada flecha en los dos sentidos contra una lista escrita a
  mano desde el documento.


---

## Enmienda 2026-10-01 (norte comercial, lote 1, [`docs/comercial.md`](../comercial.md))

- El requisito `producto` de las flechas a Abonado y Completo pasa a `valor_vendido > 0` (ADR 0065; ticket 132). El requisito `llamada_sucedio` de T7 y T10 sigue para las flechas de sistema, y hay una **flecha manual a Atendido sin Grain** (ADR 0066; ticket 135).
