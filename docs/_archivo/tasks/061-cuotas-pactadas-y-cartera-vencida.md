---
id: 061
etapa: E4
serves: "plan v2 §6 etapa 4 · tarea E4-5 · ADR 0053 (enmienda el 0041)"
depends: [060]
status: done
---

# 061 — El acuerdo de pago (nota + fecha límite) y la cartera vencida

> ✅ **24-sep: el alcance de este ticket es la sección "Alcance vigente" del final (ADR 0053).** Lo de
> arriba es el alcance original, con cuotas; se conserva como historia y NO se construye.

## Objetivo

Que el CRM sepa **que se prometio pagar y cuando**, cuota por cuota, y que un closer pueda
perseguir la plata por cuota y no por el total.

```
cuotas_pactadas (deal_id, numero, monto, fecha_pactada, abono_id?)
```

## Por que filas y no `num_cuotas` + una fecha

Dividir `saldo / num_cuotas` **asume cuotas iguales**, y en el momento en que un plan real no lo
sea, ese numero **es falso y no lanza ningun error** (ADR 0041). Y la cartera solo podria
preguntar *"¿entro todo antes de esa fecha?"*, cuando lo que hace falta es *"le falta la cuota 2,
vencia el 5 de octubre"*.

## Alcance

- **Dentro:** pactar cuotas, marcarlas cumplidas (`abono_id`) y la consulta de **cartera vencida**:
  cuotas con `fecha_pactada` pasada y `abono_id` nulo.
- **Dentro:** un boton que **propone** el reparto en cuotas iguales y **deja editar**. Proponer no
  es asumir; el caso comun no debe costar teclear cada fila.
- **Dentro:** si la suma de las cuotas no cuadra con el saldo, **se muestra, no se bloquea**
  (misma logica del ADR 0034: una reja de configuracion no frena un cobro real).
- **Dentro:** al anular el abono de una cuota, el `abono_id` se limpia y la cuota vuelve a estar
  pendiente.
- **Fuera:** `num_cuotas` en el deal. Es `count()`.
- **Fuera:** la pantalla de cartera en el dia del closer. Eso es el ticket 071.

## Done cuando

- [ ] Un plan desigual (500 + 200) se guarda tal cual y **ningun numero calculado lo contradice**.
- [ ] Cartera vencida responde **por cuota**, no solo por el total.
- [ ] Anular un abono devuelve su cuota a pendiente.
- [ ] Las cuotas no se confunden con los abonos en ninguna consulta: lo prometido y lo recibido
      son dos cosas (ADR 0013).

## Kiro

Si.

## ⚠️ Reunión con los closers 2026-09-24 ([reunión con los closers del 24-sep](../../overview.md), resumen en la propuesta §0): el proceso real no tiene cuotas

Los acuerdos de pago se **conversan**, no se pactan en cuotas fijas (*"paga el otro 30% en tal
fecha y el [%] restante en tal otra"*). Regla: pagar todo **antes del inicio del programa**, como
máximo **a la mitad**. Lo que pidieron: **una nota del acuerdo** y **una fecha límite** en el deal.

✅ **Decidido por desarrollo el 24-sep (ADR 0053):** este ticket cambia de alcance a
`deals.acuerdo_pago` (texto) + `deals.fecha_limite_pago` (fecha, prellenada con el inicio de clases
de la cohorte y editable), y **cartera vencida = saldo > 0 con la fecha límite pasada**. Las filas de
`cuotas_pactadas` salen de v1: la tabla existe y se queda quieta hasta que alguien pida cobrar cuota
por cuota. Por qué: una estructura que el proceso no tiene es un campo que nadie llena, y un dato que
nadie llena miente en la cartera sin lanzar un error. Migración: la sesión principal.

## Alcance vigente (ADR 0053)

- **Dentro:** migración con `deals.acuerdo_pago` (texto, opcional) y `deals.fecha_limite_pago` (fecha,
  Bogotá). La genera y aplica la sesión principal.
- **Dentro:** al poner la fecha, prellenarla con `cohorts.fecha_inicio_clases` de la cohorte del deal
  (o la activa del programa si el deal no tiene); editable. Escribir por `editarConRastro` (ADR 0042).
- **Dentro:** la consulta de **cartera vencida**: deals vigentes con saldo > 0 (de `lib/queries/saldo.ts`)
  y `fecha_limite_pago` anterior a `hoyEnBogota()`.
- **Fuera:** escribir o leer `cuotas_pactadas`.

## Done cuando (vigente)

- [x] Un deal con saldo y fecha límite vencida sale en cartera; con saldo en cero, no.
- [x] Un deal anulado no sale en cartera (`vigente`).
- [x] La fecha prellenada es la del inicio de clases y se puede cambiar, con su fila de `change_log`.
- [x] La cartera no suma abonos a mano: importa el saldo del módulo (ADR 0024).

---

> **27-sep:** las dos columnas del ADR 0053 (`deals.acuerdo_pago`, `deals.fecha_limite_pago`) ya existen:
> las adelanto la migracion **0025** con el ticket 045, porque el motor de etapas lee la fecha limite
> para Compromiso Verbal. A este ticket le queda el prellenado con el inicio de clases, la pantalla y la
> cartera vencida.

## Cierre (28-sep, sesión 43) — decisiones de desarrollo

- **El inicio de clases de la cohorte asociada es SIEMPRE el límite máximo** de pago, no solo la sugerencia:
  `fechaLimiteMaxima` (cohorte del deal; sin cohorte, la activa del programa) prellena y topa. Se exige en
  los tres lugares donde nace la fecha: `editarAcuerdoDePago`, `moverEtapa` (datos de la flecha) y `abrirDeal`
  (422 si pasa). Sin cohorte de referencia no hay tope.
- **Cartera vencida** (`carteraVencida(db, programId, hoy)`): deals vigentes en **Abonado** con saldo > 0
  (`saldosDeDeals`) y fecha efectiva estrictamente anterior a hoy (día de Bogotá). La fecha efectiva es la
  propia del deal o, si no tiene, el inicio de clases de su cohorte: un deal con saldo nunca queda sin
  vigilar. Lo que no tiene ninguna fecha de referencia se cuenta aparte (`sinFechaDeReferencia`), no se
  esconde. Sin gracia y sin movimiento automático a Cierre Perdido: solo lista, más atrasado primero.
- Edita el acuerdo el dueño del deal o un administrador; un deal anulado, Completo o Cierre Perdido no.
