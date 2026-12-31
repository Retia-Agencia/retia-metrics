---
id: 504
etapa: hub
serves: "docs/hub-simple.md §5.2 y §5.6 · D-11, D-12, D-17 · nombres de las tasas por persona (§2)"
depends: [501]
status: done
---

# 504 · Comercial podada: El día, Rendimiento del equipo, embudo, escalera y caminos

## Por qué

Comercial repite cifras de Hoy y de sí misma (Citas en cuatro lugares, la escalera dos veces). Desarrollo pidió que una métrica
viva en un solo lugar (D-12) y que el rendimiento del equipo tenga su apartado (D-11).

## Qué se hace

Comercial queda con cinco bloques, en este orden (`docs/hub-simple.md` §5.2). La fuente es
`components/dashboard/operacion.tsx:242-296`:

1. **El día:** lo del 501 y el 503.
2. **Rendimiento del equipo:** una fila por closer con **Personas que asistieron** (era Asistencia), **Compraron tras
   asistir** (era Cierre de ventas), **Personas con cita que compraron** (era De cita a venta) y Citas sin resultado. Sin
   fila total; sin citas, llamadas ni ventas (eso es El día con el filtro de closer, D-17). Cada celda es la `Cifra` en
   tamaño celda, con su panel. **Citas sin resultado cuenta citas**, con la misma función que «N sin resultado» de El
   día (desarrollo, 2-dic: en pantalla se habla de citas; antes Cifras clave mostraba varias personas junto a varias citas y no se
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

**O-7:** ya resuelto en el 503e (`lib/escalones.ts:34` dice «Cerró días después»). No se toca.

## Decisiones de desarrollo (3-dic), sobre lo que el inventario no decía

- **Motivos de pérdida se queda en Comercial**, como bloque propio después de la escalera (sale de Detalle de auditoría,
  que desaparece). Es la única vista de por qué se pierden los deals.
- **Deals contra agendas se va** del Hub: repite Citas en otra forma (D-12).
- **«¿Vamos a llegar?» del pie no lo toca el 504**: lo quita el 505 cuando exista Objetivos, para que la meta no
  desaparezca del Hub entre los dos.

## Done cuando

- Ninguna cifra de Comercial aparece en otra pestaña (tabla `docs/hub-simple.md` §5.6).
- Nada huérfano: lint y build limpios.
- Boceto comparado en claro, oscuro y 375 px.

## Hecho (3-dic)

- Comercial queda en seis bloques: El día, Rendimiento del equipo, ¿Dónde se pierden?, la escalera, Motivos de pérdida y
  ¿Dónde se quedan y cuánto tardan?. Salen Cifras clave, Detalle de auditoría (Abiertos por owner, Sin dueño, Siete
  escalones), Citas por semana, la tabla Closers y Deals contra agendas, con su código y sus cargas.
- Rótulos nuevos, una vez en `lib/vocabulario-metricas.ts` y el registro: cambian en Comercial, en Hoy («¿Cómo va cada
  closer?») y en Mi espacio › Mi día.
- **Citas sin resultado** por closer es una `Cifra` con panel; su lista es la de El día con el closer en la URL (cifra =
  lista: «Sin closer» 4 = 4 filas en la base local).
- **Con el filtro de closer**, Rendimiento del equipo muestra solo la fila de ese closer: las demás salían en cero por el
  filtro, no por la realidad (hallado en el recorrido).
- Recorrido en local (claro, oscuro, 375 px sin desborde) contra `docs/bocetos/una-forma-de-metrica.html`: cada celda
  abre su panel. Casos probados: todas las cohortes y una cohorte, filtro de closer, periodo sin actividad (el bloque no
  aparece), closer sin acceso al Hub, Hub de todos sin errores.
- **Para el 508:** en `/hub` (todos los programas) Rendimiento del equipo sale con las tasas en texto, sin panel, porque esa
  página no arma las cifras por closer. Lo resuelve el 508 al darle a `/hub` la misma estructura.

