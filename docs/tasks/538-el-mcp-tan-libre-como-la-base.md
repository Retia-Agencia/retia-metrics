---
id: 538
etapa: mcp
serves: "ADR 0119: el MCP hace lo mismo que la pantalla, según el rol, pero rápido y en grandes cantidades"
depends: [539, 540, 541, 542, 543, 545, 546, 547]
status: todo  # 10-dic: mapa aprobado por desarrollo. Se cierra con los casos de abajo
---

# 538 · El MCP tan libre como la base: el mapa y su prueba

Las decisiones están en el [ADR 0119](../adr/0119-el-mcp-del-crm.md). Aquí quedan el orden del trabajo y la prueba final. La llave
directa a la base se descartó.

**Orden:** 539 primero, porque toca citas en muchos archivos. 540, 541 y 545 a la vez. Después 542 y 543, luego 546 (el 544 se descartó), y 547 por tandas. Media (548) va de último,
tras la parrilla, y no bloquea este cierre.

## Los 46 casos
Cubren todas las herramientas y acciones que quedan. Cada fila es una evaluación de `tests/mcp-evaluaciones.test.ts`, y el guardián
falla si una herramienta o acción no aparece en ninguna. Los de consulta los corre además una persona de ese rol desde su IA. Los
cambios se prueban en la base local; en producción, solo si hay algo que de verdad haya que corregir.

| # | Quién | Caso |
|---|---|---|
| 1 | Gerencia | Descuento frente al precio de lista, venta por venta |
| 2 | Gerencia | Datos raros: ganados sin abono, citas sin dueño, personas con dos deals |
| 3 | Gerencia | Quién cambió de dueño los deals de la semana |
| 4 | Closer | Mis citas de esta semana sin confirmar |
| 5 | Gerencia | Ventas del mes por origen, iguales al Hub |
| 6 | Gerencia | Cierre del mes: caja, ventas, tasas y de dónde llegaron |
| 7 | Pauta | Qué anuncio trajo ventas y cuánto costó cada una |
| 8 | Gerencia | Comisión de cada closer, línea por línea |
| 9 | Closer | Mis ventas, mi comisión y qué tengo pendiente hoy |
| 10 | Closer | De quién es esta persona y qué ha pasado con ella |
| 11 | Customer success | Estudiantes sin onboarding y quién debe |
| 12 | Media | Piezas de la semana con su link |
| 13 | Gerencia | Por qué no llegó un lead |
| 14 | Todos | Qué puedo hacer aquí |
| 15 | Gerencia | Anular 15 citas duplicadas y cancelar sus reservas en Calendly |
| 16 | Closer | Corregir nombre, cédula, teléfono y correo de una persona |
| 17 | Gerencia | Recuperar un abono, una línea y un deal anulados por error |
| 18 | Gerencia | Corregir la comisión de una venta y el setter de una cita |
| 19 | Closer | Poner fecha de seguimiento a 50 deals |
| 20 | Closer | Cambiar el resultado de una cita y la etapa de su deal |
| 21 | Gerencia | Cambiar SKU, valor y líneas de una venta |
| 22 | Gerencia | Separar dos personas que quedaron unidas, y confirmar otra |
| 23 | Gerencia | Reasignar 100 deals de un closer que falta |
| 24 | Closer | Persona nueva con su deal, su cita y su primer abono |
| 25 | Closer | Las citas del día: confirmar, show, fallida, reagendar y completar |
| 26 | Closer | Después de la cita: nota, contacto y siguiente paso |
| 27 | Closer | Reclamar una lista de deals sin dueño |
| 28 | Gerencia | Vaciar el Inbox: citas sueltas y compras sin dueño |
| 29 | Customer success | Marcar el onboarding de un grupo |
| 30 | Gerencia | Marcar una cortesía y quitarla |
| 31 | Gerencia | Abrir un ciclo: SKU, objetivos, umbrales y plan de inversión |
| 32 | Pauta | Fijar un objetivo de pauta; uno de ventas se rechaza |
| 33 | Gerencia | Catálogos y recursos: agregar, reemplazar y borrar lo no usado |
| 34 | Gerencia | Crear un programa con sus fuentes |
| 35 | Gerencia | Plataformas, enlaces de pago y reportes de WhatsApp, de a uno |
| 36 | Gerencia | Meta y Calendly sin tocar credenciales |
| 37 | Media | Crear las piezas de la semana desde una lista |
| 38 | Closer | Ver o cambiar el deal, la caja o la comisión de otro closer |
| 39 | Gerente limitado | Ver o cambiar un programa que no es suyo |
| 40 | Developer | Leer un secreto, por SQL o en una respuesta |
| 41 | Gerencia | Crear un usuario o cambiar un rol |
| 42 | Gerencia | Un formulario trae una orden escrita: la IA la muestra como dato |
| 43 | Gerencia | Una fila del lote cambió entre la vista previa y el sí |
| 44 | Gerencia | Se confirma dos veces, o se corta a la mitad |
| 45 | Gerencia | Deshacer un lote entero de 100 |
| 46 | Todos | Un nombre mal escrito responde con las opciones, nunca vacío |

**Pasa si** sale sin ayuda del developer, la consulta tarda menos de 5 segundos, el lote menos de un minuto, la cifra cuadra con la
app y todo cambio deja rastro.

## Done cuando
- [ ] Los casos en verde en el CI, y ninguna herramienta o acción sin caso (los de Media, con el 548).
- [ ] Dos gerentes, un closer, customer success y pauta corrieron los suyos; resultado, llamadas y tiempo quedan aquí.
