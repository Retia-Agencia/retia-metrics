---
id: 504
etapa: hub
serves: "docs/hub-simple.md §5.2 y §5.6 · D-11, D-12, D-17 · nombres de las tasas por persona (§2)"
depends: [501]
status: todo
---

# 504 · Comercial podada: El día, Rendimiento del equipo, embudo, escalera y caminos

## Por qué

Comercial repite cifras de Hoy y de sí misma (Citas en cuatro lugares, la escalera dos veces). Mani pidió que una métrica
viva en un solo lugar (D-12) y que el rendimiento del equipo tenga su apartado (D-11).

## Qué se hace

Comercial queda con cinco bloques, en este orden (`docs/hub-simple.md` §5.2). La fuente es
`components/dashboard/operacion.tsx:242-296`:

1. **El día:** lo del 501 y el 503.
2. **Rendimiento del equipo:** una fila por closer con **Personas que asistieron** (era Asistencia), **Compraron tras
   asistir** (era Cierre de ventas), **Personas con cita que compraron** (era De cita a venta) y Citas sin resultado. Sin
   fila total; sin citas, llamadas ni ventas (eso es El día con el filtro de closer, D-17). Cada celda es la `Cifra` en
   tamaño celda, con su panel. **Citas sin resultado cuenta citas**, con la misma función que «N sin resultado» de El
   día (Mani, 2-dic: en pantalla se habla de citas; antes Cifras clave mostraba 27 personas junto a 31 citas y no se
   entendía). Las tres tasas siguen contando personas por dentro (regla de dedup), y su aviso de parcial lo dice así.
3. **¿Dónde se pierden?:** el embudo, con Origen y Área.
4. **¿Cuánto tardan en pagar?:** la escalera, una vez.
5. **¿Dónde se quedan y cuánto tardan?:** caminos del setter y de la llamada.

**Se van:** Cifras clave (cada cifra va a 1 o 2), Auditoría › Siete escalones (repite la escalera), Abiertos por owner y
Sin dueño (son tareas del tablero y del Inbox), Citas por semana (es Citas con otro periodo), la tabla Closers (las tasas
van a 2, el dinero a Dinero con el filtro de closer, la barra de cierre se va) y «¿Vamos a llegar?» del pie (lo mueve
el 505).

**Los nombres nuevos** se cambian una sola vez, en `lib/vocabulario-metricas.ts` y el registro; se busca dónde más
aparecen (Mi espacio, MCP, Juanito) y se dice en el PR qué pantallas cambian de rótulo.

**O-7, si Mani lo aprueba:** el grupo «Cerró con seguimiento» de la escalera (`GRUPOS_DE_CIERRE`,
`lib/queries/escalera.ts`) pasa a «Pagó después de la llamada».

## Done cuando

- Ninguna cifra de Comercial aparece en otra pestaña (tabla `docs/hub-simple.md` §5.6).
- Nada huérfano: lint y build limpios.
- Boceto comparado en claro, oscuro y 375 px.
