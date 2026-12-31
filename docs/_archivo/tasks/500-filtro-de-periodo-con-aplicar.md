---
id: 500
etapa: hub
serves: "docs/hub-simple.md §7 · D-9 · pedidos P-4 y P-5 de gerencia comercial (reunión de diciembre)"
depends: []
status: done
---

# 500 · El filtro de periodo con botón Aplicar y Ayer a un clic

## Por qué

En la reunión, gerencia comercial dijo que el filtro de fechas cambia en cuanto se toca y que solo tiene una X, así que no se nota el
cambio (P-4). Además, la pregunta de todos los días es ayer y hoy hay que buscarla (P-5). Hoy todas las pestañas abren en
«Desde el inicio» (`app/(app)/p/[programa]/hub/page.tsx:177`, `porDefecto: "desde_el_inicio"`).

## Qué se hace

1. **Aplicar.** En el filtro de periodo del Hub (`components/selector-periodo.tsx` dentro de
   `components/hub/filtros-del-hub.tsx`), elegir un atajo o unas fechas no cambia la URL. Un botón **Aplicar** la escribe;
   cerrar el menú o Escape descarta lo elegido.
2. **Atajos del Hub, en este orden:** Ayer, Hoy, Últimos 7 días, Últimos 14 días, Últimos 28 días, Elegir fechas. Los tres
   «Últimos N días» son nuevos en `atajosDePeriodo` (`lib/periodo.ts`); se calculan con `sumarDias` en Bogotá, nunca con
   fechas a mano (regla «fechas de Bogotá»).
3. **Los atajos viejos siguen leyéndose.** `esta_semana`, `mes_pasado` y los demás no salen del parser: un enlace guardado
   sigue funcionando, igual que `ATAJOS_VIEJOS_DE_COHORTE`. El menú del Hub solo muestra la lista del punto 2. Leads,
   Deals y el MCP (`lib/mcp/herramientas/periodo.ts`) leen el mismo `atajosDePeriodo`: su menú no cambia en este ticket.
4. **Periodo al abrir:** Comercial y Dinero sin parámetro abren en **Ayer**. Pauta conserva el suyo. Objetivos no lee
   periodo (ticket 505).
5. Al cambiar de pestaña, la URL conserva el periodo, como hoy. `/hub` (todos los programas) se comporta igual.

## Decisiones

- **DQ-1 (desarrollo, 2-dic):** «Últimos N días» **termina ayer**, como el «Last 7 days» de Meta; así son días cerrados.
- **Menú de Pauta:** «Desde el inicio» aparece únicamente en Pauta de un programa, donde sigue siendo el periodo
  predeterminado. Comercial y Dinero muestran los cinco atajos nuevos más «Elegir fechas»; `/hub` nunca lo muestra.

## Fuera de este ticket

- Qué mide cada cifra (501 y siguientes).
- El menú de periodo de Leads, Deals y Mi espacio.

## Done cuando

- En Comercial, Dinero y Pauta, elegir un rango no recarga nada hasta Aplicar; cerrar descarta.
- Comercial y Dinero sin parámetro muestran Ayer; Pauta muestra lo mismo que antes.
- Un enlace guardado con `esta_semana` sigue abriendo esa semana.
- La pantalla se compara con el boceto (`docs/bocetos/una-forma-de-metrica.html`) en claro, oscuro y 375 px.
