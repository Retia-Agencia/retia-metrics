---
id: 523
etapa: pauta
serves: "restricción dato-en-su-objeto · hallazgo de producción del 7-dic (Juanito)"
depends: []
status: done  # 8-dic: migración 0173 en producción y PR #194 en main
---

# 523 · La alerta de sincronización con Meta sale solo en el programa que falló

## Por qué

El 7-dic a las 12:00 la cuenta publicitaria `<id-de-la-cuenta-publicitaria>` (comunicate-confianza) perdió el permiso en Meta.
`sincronizarPautaEnVentana` sincroniza cada cuenta con `Promise.allSettled` y, si una falla, marca TODA la corrida
como `error`. `notasDeCalidad` (`lib/semaforo/semaforo.ts`) leía la última corrida global, sin filtrar por programa:
la nota «La última sincronización con Meta falló…» salió en el semáforo de Comunicarte, Tactical y LiderArte.

## Qué se hizo

- `cuentas_publicitarias` guarda su propio resultado: `sincronizada_ok_en`, `error_de_sincronizacion_en` y
  `error_de_sincronizacion` (mensaje sin tokens). Migración 0173, la aplica la sesión principal antes del merge.
- `sincronizarPautaEnVentana` marca cada cuenta al terminar el `allSettled`; si falla el bloque general con las
  cuentas ya cargadas, las marca todas. La fila de `pauta_sincronizaciones` no cambia.
- `notasDeCalidad` lee las cuentas activas del programa con error más nuevo que su ok y dice
  «La sincronización con Meta falló a las HH:MM en la cuenta X.» (sin el texto crudo de Meta).

## Done cuando

- [x] El semáforo de un programa solo avisa por sus cuentas (test en `tests/semaforo-programa.test.ts`).
- [x] Migración 0173 aplicada en producción y PR mergeado. (8-dic: `cuentas_publicitarias.sincronizada_ok_en` existe en producción, `information_schema.columns`, solo lectura; #194 en main)
