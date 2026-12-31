---
id: 007
fase: F1
serves: "spec §5 criterio 5; precondición de ADR 0011"
depends: [015]
status: done
---

# 007 — Dar de alta a los closers reales

> ⚠️ **21-sep: partido por [plan-crm-v2](../plan.md).** El criterio 1 sigue vivo: carga a
> closer A cuando tengas su correo. El criterio 2 queda **obsoleto**, `registrarLlamada` se reescribe
> en la etapa 4. Y el `closer_id` de texto deja de colgar de la persona: pasa a ser **owner del
> deal** (`owner_user_id`, FK real a `users`). El ADR 0011 sobrevive solo para lo historico que
> entre por la migracion one-time (etapa 7).

## Objetivo
Closer A, closer B y setter A (y cualquier closer activo) tienen cuenta con `closerId`, correo de Calendly
y sus programas asignados, cargados desde la pantalla del ticket 015.

## Alcance
- Dentro: confirmar con operaciones la lista de closers activos, sus correos de Google y el texto
  exacto de su nombre en la BBDD; cargarlos desde `/ajustes/usuarios`.
- Dentro: dar de alta a los gerentes (`<correo-administrativo>`) y developers.
- Fuera: auto-registro (no existe, por regla).

## Done cuando
- [ ] Cada closer activo tiene `rol="closer"`, `closerId` no nulo y al menos un programa.
      *18-sep: closer B lista (`closer B`, los 2 programas). 28-sep: closer A dada de alta por desarrollo en
      `/ajustes/usuarios` (`closer_id` closer A).*
- [ ] `registrarLlamada` probado con una cuenta real de closer. *18-sep: desbloqueado, ya hay
      closer y productos en `production`. Nadie ha registrado todavia una llamada real alla.*

## De donde sale el `closer_id` (18-sep)

**No se inventa ni se le pregunta a la persona: esta en la columna "Closer" de la pestana
"Registro de llamadas" de cada hoja.** Valores reales y su volumen:

| closer_id | Tactical | Comunicarte |
|---|---|---|
| `Closer A` | [n] | [n] |
| `Closer B` | [n] | [n] |
| `Closer E` | [n] | [n] |
| `Gerencia comercial` | [n] | [n] |
| `Closer G` (minuscula) | [n] | — |
| `Closer F` | [n] | — |

**DECIDIDO por desarrollo el 18-sep: closer E, gerencia comercial, `closer G` y closer F NO se dan de alta.** Quedan
solo como `closer_id` historico en los registros que ya existen: siguen apareciendo como closer
asignado en las metricas y en el comparativo, pero no tienen cuenta y no entran al dashboard
porque ya no estan activos. **No hace falta volver a preguntarlo.** La cadena es literal y
distingue mayusculas, asi que `closer G` en minuscula se conserva tal cual.

## Notas
**Operaciones, 16-sep:** los closers activos son closer A y closer B. Setter A aparece como responsable de
leads en otra respuesta: confirmar si sigue activo. Los correos de Google faltan.
**Desarrollo, 16-sep:** la lista final de usuarios (closers y managers) y sus correos se cargan desde
la pantalla del 015 justo antes de salir a producción. Este ticket se hace en ese momento.

Operación, no código. Juanito tiene su propio mapeo de closers de Calendly; cuando exista la
integración, lo leerá de aquí.
