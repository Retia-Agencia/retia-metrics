---
id: 522
etapa: pauta
serves: "restricción moneda-visible · hallazgo de la sesión orquestadora del 7-dic en el recorrido de 438"
depends: [416]
status: done  # 8-dic: #206 en main, recorrido local hecho y texto aceptado por desarrollo
---

# 522 · La subfila por cuenta dice que su inversión es COP convertido

## Por qué

En Pauta con «Por cuenta» (`?por_cuenta=1`, 416), una cuenta de Meta en USD («Cuenta Recorrido 2 (USD)» en la semilla
`seed:recorrido`) muestra su inversión en COP y la página no dice que se convirtió ni con qué TRM. La restricción
«moneda visible» (`docs/agents/restricciones.md#moneda-visible`) pide que nunca se convierta en silencio.

Medido en `main` (f1d3c38f) el 7-dic:

- `subfilasPorCuenta` › `inversionDe` (`lib/queries/hechos/pauta-semanal.ts:454-458`) convierte a COP y suma con
  `monto ?? 0`: un día sin TRM vale 0. Ese cero solo llega al ORDEN de las cuentas (`:463`). La celda no lo muestra:
  si la celda de la fila es «—» («Falta TRM para …», `:176`), la de la cuenta devuelve la misma celda (`:465-467`).
- La subfila se pinta con `Cifra` sin `Celda` (`components/pauta/tabla-semanal.tsx:211-217`); no está verificado en
  pantalla si su explicación dice «COP convertido con la TRM del día».

## Qué hacer

1. Abrir Pauta con «Por cuenta» sobre la semilla y leer la explicación de la subfila Inversión de la cuenta en USD.
2. Si no lo dice: la subfila declara que es COP convertido con la TRM del día, con la misma fuente que la fila
   (`convertirFilas`, `:253`). Una cuenta en COP no cambia.
3. El orden de las cuentas no cuenta un día sin TRM como 0: decidir si ordena por lo convertible o deja la cuenta sin
   orden, y nombrarlo en la explicación.

## Done cuando

- [x] La subfila de una cuenta en USD dice en pantalla que es COP convertido y con qué TRM.
- [x] Un día sin TRM no mueve el orden de las cuentas en silencio.
- [x] Recorrido en `dev:local` con la semilla; desarrollo acepta el texto. (8-dic: recorrido hecho como gerente, Pauta de octubre con «Por cuenta»: la nota sale en «Cómo leer la tarjeta» de la subfila «Cuenta Recorrido 2 (USD)»; consola limpia. Desarrollo aceptó el texto el 8-dic.)

## Avance 8-dic

- Decisión de desarrollo (7-dic): la subfila de una cuenta en USD sigue en COP (las cuentas suman el Total) y lo dice; una
  cuenta en COP no cambia.
- `subfilasPorCuenta` (`lib/queries/hechos/pauta-semanal.ts`) pone una `nota` en las celdas de la subfila Inversión:
  la cuenta en USD dice «COP convertido con la TRM del día, igual que la fila Inversión»; la cuenta con días sin TRM
  dice «Las cuentas van ordenadas por lo convertible; N días sin TRM de esta cuenta no cuentan en el orden» (en el
  Total, que es el periodo que ordena). El orden ya usaba lo convertible; ahora se nombra. La nota sale en la
  explicación de la celda (`cifraDeCeldaSemanal` › `notas`), sin marcarla parcial y sin consultas nuevas.
- Tests: `tests/pauta-por-cuenta.test.ts` (cuenta en USD, cuenta sin TRM).
- Falta: el recorrido en `dev:local` con la semilla y que desarrollo acepte el texto (tercer check de Done).

