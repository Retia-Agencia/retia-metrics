---
id: 573
etapa: avisos
serves: "docs/pushes/plan.md"
depends: [572]
status: todo
pedido_por: "desarrollo, 15-dic: «Me gustaría que Juanito sea como el que informa a nivel interno»"
usuarios: "los closers de Comunicarte y su grupo de ventas"
pantalla: "ninguna: es el repo de Juanito y llega por WhatsApp"
medida_de_uso: "select count(*) filter (where entregado_en is not null), count(*) from push_avisos"
---

# 573 · Juanito entrega los avisos y deja de mandar los pushes de Comunicarte

Toca el repo de Juanito; cada cambio en el VPS lo aprueba desarrollo. Se puede construir a la vez que el 572 con su contrato fijo.

## Qué queda

- Consulta cada minuto `POST /api/avisos-de-pushes` y entrega: al closer, por su directorio; al grupo, por su id. Calcado de
  `src/scheduler/agendas-nuevas-retia.js`.
- Un interruptor por programa y por push. El modo de prueba que existe (`CALENDLY_DRY_RUN_COMUNICARTE`) no sirve: frena
  toda la conexión y se llevaría también el audio de presentación.
- Para Comunicarte se apagan 0, 1, 2, 3 y viernes cuando gerencia confirme los pushes que los reemplazan. Siguen el audio de presentación y el recordatorio de registrar en el CRM.
- El encendido es un solo paso: el mismo día se prende el CRM y se apaga Juanito. Volver atrás es invertir los dos interruptores.

## Tests

- Falla si apagar un push de Comunicarte apaga alguno de Tactical o de 30X.
- Falla si un aviso ya entregado se manda otra vez al reiniciar Juanito.

## Done cuando

- [ ] Los closers de Comunicarte están en Kapso como `human_agent`, con el mismo correo del CRM, y cada uno abrió un chat de prueba.
- [ ] Cada tipo de aviso llegó a su destino real.
- [ ] Un día completo de citas sin ningún push duplicado ni faltante.
- [ ] Queda anotada la fecha de encendido y la de comparar asistencia, tres semanas después.
