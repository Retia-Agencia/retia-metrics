# 0167: Solo lectura es una marca sobre el rol, con una sola reja

- **Estado:** aceptado, 30-dic-2026 (por pedido de gerencia).
- **Extiende:** ADR 0084 (capacidad por usuario, no roles múltiples) y ADR 0028 (reja de solo lectura de «Ver como»).

## Contexto

Dos externos necesitan mirar el CRM sin cambiarlo, y cada uno cosas distintas: uno la operación, otro las métricas. Un rol de
lectura por cada combinación multiplicaría los roles, y quitar escrituras rol por rol dejaría abierta la próxima que alguien agregue.

## Decisión

1. Qué ve una persona lo decide su rol; si puede escribir, la marca `users.solo_lectura`. Son dos preguntas y no se mezclan.
2. Toda escritura se niega en la reja que ya existe en `requireSession`, y en el MCP al resolver la sesión del token. Ninguna
   acción pregunta por su cuenta: una acción nueva nace cubierta.
3. El rol `consulta` cubre la vista que ningún rol daba (la operación de todos los dueños sin administrar). Es de solo lectura por
   definición.

4. Excepción: abrir el Hub en Pauta sincroniza después de responder los datos del día de los anuncios (`after()`), también si quien
   lo abre es de solo lectura. Es una lectura del sistema a Meta, no un cambio de la persona.
5. `consulta` no recibe la cédula (`veCedula`) ni los archivos, notas y comprobantes que pueden traerla (`abreArchivosDelLead`).

## Consecuencias

- Dar acceso a otro externo es elegir un rol y prender la marca, sin código.
- Un rol visto en lectura muestra todo lo que ese rol ve, incluidos datos personales: el rol se escoge por lo mínimo necesario.
