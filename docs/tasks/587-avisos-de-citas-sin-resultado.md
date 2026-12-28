---
id: 587
etapa: avisos
serves: "pedido de gerencia (Daniel Tovar), 28-dic-2026"
depends: [509]
status: en curso  # código en las ramas de los dos repos; falta mergear, desplegar y prender las dos variables de Juanito
pedido_por: "Gerencia (Daniel Tovar), 28-dic-2026: «que le avise al closer cuando termina la cita, y a nosotros si pasa un día sin marcarla»"
usuarios: "los closers con número en Ajustes › Usuarios y gerencia en un solo destino"
pantalla: "ninguna: son mensajes de WhatsApp; se marca en el Deal y se revisa en el Inbox"
medida_de_uso: "base de Juanito, `wa_outbound` con tag `cita-sin-resultado` y `citas-gerencia`; en el CRM, citas sin resultado de más de 24 horas antes y 30 días después"
---

# 587 · Juanito avisa las citas sin resultado, al closer y a gerencia

## Por qué

Las citas sin marcar se acumulan: el recordatorio de las 6 p. m. solo mira las del día, en día hábil, y gerencia no se
entera si pasan los días.

## Qué se hace

El contrato está en [`contratos.md`](../agents/contratos.md) y la operación en `docs/operations.md` §3.4. La base no
guarda la hora de fin de Calendly: se asumen 60 minutos (`DURACION_DE_CITA_MS`). Sin migración, tabla ni pantalla. No
cambia el recordatorio de la tarde.

## Done cuando

- [ ] `tests/citas-sin-resultado-endpoint.test.ts` pasa en el CI.
- [ ] Juanito desplegado con `RETIA_CITAS_CLOSER=on` y `RETIA_CITAS_GERENCIA_DESTINO` puesto.
- [ ] Primer aviso a un closer y primer resumen a gerencia entregados.
- [ ] Medida de uso a los 30 días (`restricciones.md#uso-medido`), y con ella decidir si el recordatorio de la tarde sobra.
