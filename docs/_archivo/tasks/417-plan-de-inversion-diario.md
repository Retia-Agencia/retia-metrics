---
id: 417
etapa: pauta
serves: "docs/paid-media-excels-2026-11-10.md §2 (inversión sugerida, diferencia vs plan) y §6 · Q-4"
depends: [414, 416]
status: done  # 9-dic (decisión de desarrollo): desarrollo lo cierra sin esperar el primer plan real cargado
---

# 417 — Plan de inversión diario y diferencia contra el plan

**Q-4 respondida (Paid Media, 17-nov): «Pauta lo fija con su propio criterio».** La inversión sugerida la pone Pauta; no sale de repartir la meta de la cohorte. Por tanto Pauta **captura el número por tramos de fecha** (tabla editable `plan_inversion`, molde `lib/catalogo/`), lo que **necesita migración**: queda escrita en la cola de la sesión principal y **no se genera hasta el ok de desarrollo**.

## Alcance

- Si sale repartido: calcular desde la meta de inversión de la cohorte (`objetivos.inversion`), sin migración.
- Si la fija Pauta: tabla editable `plan_inversion` por el molde de `lib/catalogo/` (cola de migraciones), cargada por Pauta o
  Gerencia de forma sencilla, y fila "Diferencia contra el plan".

## Avance

- **8-dic (decisión de desarrollo):** antes de dar el ok a la migración, se pregunta a Paid Media (media B) si cargarían el plan en el CRM cada periodo; si sí, se construye.
- **8-dic (construido, PR abierto):** tabla `plan_inversion` (tramos de fecha por cuenta de Meta, sin solape entre tramos activos, moneda de la cuenta) con su catálogo por el molde; pantalla «Plan de inversión diario» en Programa › Ventas, editable por quien maneja pauta; filas «Inversión planeada» y «Diferencia contra el plan» en la tabla de Pauta por semana, por día y por cuenta, en el CSV y en el MCP. La migración `drizzle/0177_plan_inversion_417.sql` **no está aplicada**: espera el ok de desarrollo (y la respuesta de Paid Media).
- **8-dic (en main):** Paid Media confirmó que carga el plan (desarrollo). #242 en main (`d1bdd2f3`, squash, CI verde). Codex (revisión adversarial) cazó que la cuenta y el programa del tramo no estaban atados en la base: FK compuesta `(cuenta_id, program_id)` a `cuentas_publicitarias(id, program_id)` (ADR 0125), con su test en `tests/programa-garantizado.test.ts`. El CI cazó la falta de RLS (ADR 0047), agregada. **0177 aplicada en producción con el ok de desarrollo** (8-dic, antes del merge; verificado en `pg_class` y `pg_constraint`: RLS activo, FK compuesta, EXCLUDE sin solape). Falta: que Pauta cargue el primer plan y mirar las dos filas con datos reales.

## Done cuando

- [x] Q-4 respondida y escrita aquí (17-nov).
- [x] Ok de desarrollo a la migración de `plan_inversion` (tramos de fecha por cuenta, con actor y rastro). *(8-dic, aplicada.)*
- [x] **9-dic (decisión de desarrollo): desarrollo lo cierra sin esperar el primer plan real cargado.** Plan y diferencia en la tabla por día y por cuenta, con su ficha. *(Código en main; falta verlo con el primer plan real.)*
