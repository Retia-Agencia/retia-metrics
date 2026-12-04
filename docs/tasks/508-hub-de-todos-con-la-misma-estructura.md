---
id: 508
etapa: hub
serves: "docs/hub-simple.md §7 · D-8 · ADR 0048 · continúa el 422 y lo que quedaba del 419 en /hub"
depends: [504, 505, 506, 507]
status: todo
---

# 508 · El Hub de todos los programas con la misma estructura

## Qué se hace

`/hub` (`app/(app)/hub/page.tsx`) queda con las mismas cuatro pestañas y los mismos bloques que el Hub de un programa:

- **conteos** (Citas, Llamadas realizadas, Ventas, SKUs) se suman entre programas;
- **porcentajes** nunca se suman: un valor por programa, lado a lado (ADR 0048);
- **dinero**, por moneda y sin convertir (regla «moneda visible»);
- el trabajo pendiente del 422 (franja, gráfica y tabla de Pauta por programa con el cargador por conjunto del 438) entra
  aquí.

## Done cuando

- `/hub` muestra Comercial, Dinero, Pauta y Objetivos.
- Una cita de un programa nunca aparece en la lista de otro.
- Los conteos de `/hub` son la suma de los de cada programa con el mismo filtro; los % se ven por programa.
- Respeta el guardián de consultas por página (438, 445, 447).

## Heredado del 504 (3-dic)

En `/hub`, Rendimiento del equipo sale con las tasas en texto y sin panel: esa página no arma `cifrasDeCloser`. Al darle
la misma estructura, cada celda tiene que abrir su panel como en `/p/[programa]/hub`.
