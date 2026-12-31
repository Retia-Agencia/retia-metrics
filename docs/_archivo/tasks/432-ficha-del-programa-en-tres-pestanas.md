---
id: 432
etapa: configuracion
serves: "desarrollo, 14-nov: la ficha tiene cinco pestañas y las integraciones partidas · ADR 0132 punto 4 · docs/onboarding-de-programa.md F4 y F5"
depends: [430]
status: done  # 8-dic: recorrido visual en claro, oscuro y 375 px
---

# 432 — La ficha de un programa activo en tres pestañas

## Qué
- Programa (datos, destinos, equipo y los pendientes recomendados del 430), Ventas (sin cambios), Integraciones
  (formularios y secretos, Calendly, Meta, Meta CAPI, Typeform, Dapta, reporte por WhatsApp).
- La tarjeta "Fuera de esta pestaña" se borra. `?seccion=general|equipo` → `programa`; `captacion` → `integraciones`.
- `presentacionDeLaFicha`: configura → `programa, ventas, integraciones`; si no → `programa, ventas`.

## Done cuando
- [x] Mapa de secciones viejas con test; `tests/paginas.test.ts` actualizado.
- [x] Typecheck, lint, tests del cambio y build en verde; recorrido visual en claro, oscuro y 375 px. (8-dic: ficha de Comunicarte local con las pestañas Programa, Ventas e Integraciones, sin «Fuera de esta pestaña»; claro a 375 px sin scroll lateral (la tabla de cuentas de Meta se desplaza dentro de su marco) y oscuro en escritorio; consola limpia.)
- [x] Tracker y `status:` iguales (N9).
  *7-dic: `tests/tracker-coherente.test.ts` verde.*

**14-nov (orquestador):** CI verde en `6b225924` (incluye build). Marcado solo lo que se ve en el código y los tests. Falta con evidencia escrita: el recorrido visual en claro, oscuro y 375 px.
