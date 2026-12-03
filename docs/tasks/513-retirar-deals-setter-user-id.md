---
id: 513
etapa: crm
serves: "docs/tasks/503-el-tipo-de-cada-cita.md · D-24 (el setter vive en la cita)"
depends: [503]
status: todo
---

# 513 · Retirar `deals.setter_user_id`

Desde el 503a el crédito del setter vive en la cita que consiguió (`calls.setter_user_id`, migración 0166). La columna
del deal quedó con datos malos: 1.579 de los 1.583 deals con setter lo recibieron al nacer (setter por defecto del 210),
no por trabajarlo (medido el 2-dic, ticket 503). Ninguna cifra, pantalla ni MCP la lee hoy.

## Qué queda leyéndola (3-dic)

- `lib/deshacer/registro.ts:162`: deshacer un evento viejo que cambió el setter del deal.
- `lib/queries/ficha-deal.ts:152,172`: rótulos del historial de cambios (`change_log`) para eventos viejos.
- `lib/db/schema.ts:942` y su FK (`drizzle/0061_setter-y-handoff.sql`).

## Qué hacer

1. Confirmar en producción, en solo lectura, que nada escribe la columna desde el 503a.
2. Decidir con Mani qué pasa con deshacer eventos viejos del setter del deal: dejar de ofrecerlo o dejarlo como solo
   lectura en el historial.
3. Migración que borra la columna y su FK (con `--> statement-breakpoint` tras cada sentencia). Es destructiva: se aplica
   solo con OK de Mani.

## Done cuando

- [ ] Ningún archivo de `lib/`, `app/` ni `components/` nombra `deals.setterUserId`.
- [ ] La columna ya no existe en producción y el historial viejo de la ficha sigue leyéndose.
