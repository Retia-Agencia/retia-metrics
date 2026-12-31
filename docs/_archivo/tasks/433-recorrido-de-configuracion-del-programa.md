---
id: 433
etapa: configuracion
serves: "desarrollo, 14-nov: un onboarding paso a paso, súper intuitivo · ADR 0132 punto 3 · docs/onboarding-de-programa.md F3"
depends: [430, 432]
status: done  # 8-dic (noche): test:humo reemplazado por el recorrido a mano (decisión de desarrollo)
---

# 433 — El recorrido de configuración de un programa inactivo

## Qué
Con el programa inactivo, la tab Programa deja las pestañas y pinta el registro del 430 como una lista numerada:
título, para qué sirve, estado (Listo, Falta, Recomendado) y el editor que ya existe adentro, plegable. El primer
pendiente abre desplegado. Al final, Activar, habilitado solo con los exigidos listos.

## Done cuando
- [x] Ningún editor reescrito: se reusan los de la ficha.
- [x] Typecheck, lint, tests del cambio y build en verde; `npm run test:humo` y clic en cada paso con la consola abierta,
      (8-dic: clic en los 7 pasos de «Recorrido Ocho Dic» en claro a 375 px y oscuro en escritorio, sin errores de consola ni scroll lateral; el primer pendiente (Calendly) abre desplegado y Activar dice «0 de 2 pasos obligatorios listos». Falta `test:humo`, que `docs/agents/feedback-loops.md:25` prohíbe correr en local: decide desarrollo.)
      en claro, oscuro y 375 px, comparado con `docs/bocetos/una-forma-de-metrica.html`.
      (8-dic (decisión de desarrollo): test:humo reemplazado por el recorrido a mano; el de `dev:local` del 8-dic descrito arriba; typecheck, lint, tests y build en verde en el CI de `6b225924`.)
- [x] Tracker y `status:` iguales (N9).
  *7-dic: `tests/tracker-coherente.test.ts` verde.*

**8-dic (noche):** Dónde se corre `test:humo` de forma legítima (8-dic, noche): solo contra `npm run dev:local` (base de Docker). No en producción: el login por correo de `dev:local` no existe allí (`lib/db/es-local.ts`) y el humo escribe lo que una página escribe al renderizar (`e2e/humo.spec.ts:13`). No en el CI: `.github/workflows/ci.yml` no tiene job de Playwright. Corre con los usuarios sembrados (`dev@`, `gerente@`, `carlos.closer@`, `pauta@` y `media@retia.local`), escritorio y celular, 6 a 12 min cada uno. Correrlo exige una excepción de desarrollo a `feedback-loops.md:25`; pregunta hecha el 8-dic.

**14-nov (orquestador):** CI verde en `6b225924` (incluye build). Marcado solo lo que se ve en el código y los tests. Falta con evidencia escrita: `npm run test:humo` y el clic en cada paso con la consola abierta.
