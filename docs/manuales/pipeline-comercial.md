# Pipeline comercial de Retia

> Vista, no fuente (22-oct). Las fuentes son `lib/deals/etapas.ts`, `lib/ingesta/etapa-de-entrada.ts`, el estándar de
> puntaje de `docs/dapta/README.md` y los ADR 0069, 0070, 0102 y 0103. Las cifras salen de producción el 22-oct.

## 1. Recorrido

```mermaid
flowchart LR
  F["Formulario"] -->|agendó| AG
  F -->|parcial| PO["Potencial"]
  F -->|completo High| CA["Calificado"]
  F -->|completo Low/∅| RE["Registrado"]
  PO & RE --> EG["En gestión"] --> CO["Contactado"] --> CA
  CA --> AG["Agendado"] --> AT["Atendido"] --> CV["Compromiso Verbal"] --> GP["Ganado Parcial"] --> GC["Ganado Completo"]
  X["Cierre perdido: desde cualquier etapa abierta, con motivo"]
```

Solo `moverEtapa()` escribe la etapa. Un abono mueve a ganado. Anular no es Cierre perdido.

## 2. Score, Lead Value y Lead Quality (los calcula el formulario)

| Pregunta | Respuesta | Puntos | Efecto |
|---|---|---:|---|
| Ingreso | bajo el corte del programa | 0 | descalifica (−100 al score) |
| | los tres rangos de arriba | 10 · 20 · 30 | |
| Situación | estudiante o desempleado / 0-5 años o pensionado / 5-15 o +15 años | 0 / 10 / 20 | |
| Urgencia | "No es prioridad" | 0 | descalifica |
| | "Puede esperar" | 0 | **−1 nivel de Lead Value** |
| Inversión | "No cuento con los recursos" | 0 | descalifica |
| | "Facilidades de pago" | 0 | **−1 nivel de Lead Value** |

- **Score** = puntos (0 a 50) − 100 × descalificantes.
- **Lead Quality:** `High` sin descalificantes (ve el Calendly), `Low` con alguno.
- **Lead Value (ADR 0102, vigente desde el 22-oct en los Typeform):** el nivel por puntos (30-50 MUY ALTO, 15-29 ALTO,
  0-14 VALOR MEDIO) baja uno por tener descalificantes, uno por "facilidades de pago" y uno por "puede esperar". El piso
  es BAJO VALOR. Solo ordena el trabajo, no decide la etapa.

| Ejemplo (50 puntos) | Lead Value |
|---|---|
| capacidad + muy urgente | 🟣 MUY ALTO |
| facilidades + muy urgente (el caso de Joana) | 🔵 ALTO |
| capacidad + puede esperar | 🔵 ALTO |
| facilidades + puede esperar | 🟡 VALOR MEDIO |

## 3. Dónde nace el deal (ADR 0069)

| Envío | Nace en |
|---|---|
| agendó (cualquier calidad) | Agendado |
| parcial sin agenda | Potencial |
| completo `High` sin agenda | Calificado |
| completo `Low` o sin calidad | Registrado |

Un envío mejor sube el deal de Potencial o Registrado (ADR 0073). Nunca lo baja.

## 4. Etapas y pendientes

| Etapa | Bloque | La mueve | Deals |
|---|---|---|---:|
| Potencial · Registrado | Setteo | sistema | 238 · 870 |
| En gestión · Contactado · Calificado | Setteo | setter / sistema | 2 · 0 · 4 |
| Agendado | Llamada | la cita | 548 |
| Atendido · Compromiso Verbal | Llamada | closer | 36 · 12 |
| Ganado Parcial · Completo | Llamada | el abono | 20 · 24 |
| Cierre perdido | | closer, con motivo | 10 |

Los **pendientes** no son etapas: el deal se queda donde está.

| Pendiente | Lo pone | Hoy |
|---|---|---:|
| Re-agenda | el sistema (no-show o cancelada) o el closer (otra llamada) | 66 |
| Seguimiento | el closer, con fecha | 10 |
| Próxima Cohorte | el closer, con cohorte destino | 0 |

## 5. Decisiones del 22-oct (loom de Nicolás)

| Qué | Decisión | Dónde |
|---|---|---|
| "Joana salió MUY ALTO y pidió facilidades" | La intención baja Lead Value. Medido: facilidades vende 7 % contra 21 %; puede esperar, 8 % contra 19 %. Simulado: los niveles quedan en 23, 15, 6 y 0 % de venta. Aplicado en los tres Typeform el 22-oct; quedan Form30x y Dapta | ADR 0102 · 295 |
| Re-agendas mezcladas con citas nuevas | Columna **Re-agenda** a la izquierda de Agendado, armada con el pendiente. Sin etapa nueva | ADR 0103 · 296 |
| Scroll hasta sus columnas | Vistas **Llamada** (Re-agenda → Cierre perdido), **Setteo** (Potencial → Calificado) y **Todo**. Cada persona entra en la última que usó | ADR 0103 · 296 |
| Filtrar en el formulario para subir la asistencia | No. Se perderían ventas: 5 de 20 vinieron de "facilidades". El Lead Value nuevo ordena el esfuerzo de confirmación | ADR 0102 |

**Efectos a tener presentes:**
- La llamada calificada del Hub (MUY ALTO + ALTO) baja. Con los datos de hoy serían 102 de 144 citas en vez de 142.
- Los leads de antes del 22-oct conservan su Lead Value.
- Tactical llegó sin Lead Value del 19 al 22-oct (unos 82 envíos), porque su Typeform había perdido la lógica. Se
  restauró con el cambio, y su calidad pasó a High/Low como en los demás (antes High/Medium al agendar).
- A los 30 días se repite la medición con los leads nuevos (hecha el 8-dic, abajo).

### Remedición a 30 días (8-dic, ticket 295)

Mismo corte que el ADR 0102: deals vigentes de ComunicArte, Comunícate con Confianza y Tactical con al menos una cita
resuelta (show, no show, compromiso, cerrada o perdida, sin anular); venta = etapa Ganado parcial o Ganado completo hoy;
el envío que abrió el deal da las respuestas y el Lead Value. «Antes» son los envíos hasta el 22-oct 9:47 a. m.; «30 días»,
del 22-oct al 21-nov. La fecha del envío es `fecha_envio` y, si falta (todo envío por webhook), `created_at`.

| Corte | Antes (153 citas) | 30 días (131 citas) |
|---|---|---|
| Total | 29 % (45) | 24 % (31) |
| Capacidad / facilidades | 36 % / 23 % | 27 % / 19 % |
| Muy urgente / puede esperar | 34 % / 24 % | 24 % / 20 % |
| MUY ALTO | 29 % (37 de 128) | **36 % (10 de 28)** |
| ALTO | 31 % (5 de 16) | 19 % (9 de 47) |
| VALOR MEDIO | 1 cita | 22 % (7 de 32) |
| BAJO | 20 % (1 de 5) | 21 % (5 de 24) |

- **MUY ALTO ahora sí separa:** vende 36 % contra 19 a 22 % de los otros tres (antes 128 de 153 citas caían en MUY ALTO
  y vendía igual que el resto). Con 131 citas la diferencia no es concluyente (Fisher, p = 0,13).
- **ALTO, VALOR MEDIO y BAJO no se separan** (19, 22 y 21 %). La intención sigue restando, pero menos que el 22-oct:
  facilidades 19 % contra 27 % (p = 0,37) y puede esperar 20 % contra 24 % (p = 0,82).
- **Llamada calificada:** MUY ALTO + ALTO son 75 de 131 citas (57 %), contra 94 % antes; el ADR estimaba 71 %.
- «Antes» ya no da las cifras del 22-oct (7 y 8 %) porque esos deals siguieron cerrando ventas después de medirlos.
- La regla se cumple en los envíos reales: en Typeform ninguno con baja intención sale MUY ALTO (2.908 completos desde el
  22-oct); en Dapta (34 completos) la respuesta «plan» nunca pasa de VALOR MEDIO.
