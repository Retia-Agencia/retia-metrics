---
id: 509
etapa: avisos
serves: "docs/hub-simple.md §7 · D-10 · pedidos P-8 y P-9 de Alejo · reemplaza al 342 y al 344"
depends: [501]
status: todo
---

# 509 · Juanito manda a las 7 a. m. el cierre de ayer por closer

## Por qué

Alejo quiere que cada mañana Juanito mande, por closer, las citas, las llamadas realizadas y los cierres de ayer, y que
cada closer confirme (P-8). También dijo que Juanito ya manda demasiado (P-9): este mensaje reemplaza al 342 y al 344, no se
suma a ellos.

## Qué se hace

1. **CRM:** un endpoint con secreto, junto a los que ya lee Juanito (`app/api/semaforo/`), que da el texto del cierre de
   ayer por programa y por closer: Citas, Llamadas realizadas y Ventas, con las mismas funciones de las seis tarjetas del
   501. El contrato va en `lib/reporte-whatsapp/` con zod, y el endpoint se nombra en
   `docs/agents/restricciones.md#nada-publico` y en `docs/agents/contratos.md` en el mismo PR. Solo conteos y nombres de
   closer: ningún dato personal de leads.
2. **Juanito** (su repo, con el OK de Mani) lo consulta a las 7:00 de Bogotá y lo manda al grupo de ventas de cada programa.
   Sin actividad ayer, no hay mensaje.

## Pregunta abierta (O-8, para Alejo)

¿El mensaje del lunes trae el domingo solo, o sábado y domingo? ¿A qué grupo de WhatsApp va por programa? Recomendación:
el lunes trae sábado y domingo, un bloque por día, al grupo de ventas de cada programa.

## Done cuando

- El texto de un día cuadra con Comercial en ese día filtrado por cada closer (test de paridad).
- 342 y 344 marcados como reemplazados en el tracker.
- Una semana de mensajes confirmados por las closers (lo verifica Alejo; `docs/hub-simple.md` §8, paso 5).
