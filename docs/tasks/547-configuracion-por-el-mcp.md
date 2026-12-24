---
id: 547
etapa: mcp
serves: "ADR 0119 punto 1: lo que gerencia configura en la app, también por el MCP"
depends: [543]
status: en curso  # 24-dic: tandas A a F en PR; falta la G, que espera el 570
pedido_por: "Mani, 10-dic: la regla general del 538. Cambia la decisión del 532, que las dejó fuera por ser de una sola vez"
usuarios: "gerencia y developer; el closer, su propia cuenta de Calendly"
pantalla: "ninguna: el cambio se ve en Programa, Catálogos y Salud"
medida_de_uso: "`mcp_vistas_previas` por acción"
---

# 547 · La configuración del programa por el MCP

Son 33 funciones que hoy solo están en la app y 4 lecturas sin herramienta. Se entregan por tandas; cada una es un PR.

| Tanda | Funciones | Acciones |
|---|---|---|
| A · Lecturas | `probarIntegracion`, `probarFuente`, `eventosDeMembresia`, `cargarMasEntregas` | `estado_de_integraciones` y las entregas por SQL |
| B · Programa y fuentes | crear, activar y desactivar programa; crear, editar, activar, desactivar y marcar principal una fuente; plantilla del lead; reprocesar un envío | una por función |
| C · Reportes de WhatsApp | reporte del programa y cierre de ventas | `guardar_reporte`, `guardar_cierre_de_ventas` |
| D · Pagos | 11 funciones repartidas en tres pantallas | 7: crear, vincular y desvincular plataforma; crear, reemplazar, asignar SKU y desactivar un enlace |
| E · Meta | vincular, activar y desactivar cuenta; sincronizar; mandar prueba | 4: la prueba se queda en la app |
| F · Calendly | asignar cuenta (a otro y a uno mismo), evento, cuentas extra, reparto de turnos | 4 |
| G · Pushes | crear, editar, prender, apagar y borrar un push; espera el 570 en main | por construir |

## Reglas
- Ninguna acción recibe ni devuelve un secreto: `guardarIntegracion`, `configurarMetaCapi`, `conectarCalendly` y los secretos de una
  fuente se quedan en la app. Al crear una fuente, la respuesta manda a la app a ver su secreto.
- El grupo de WhatsApp y el enlace de pago van de a uno, con el destino completo en la vista previa.

## Avance
- **Tanda A (24-dic), en PR.** `estado_de_integraciones` responde las integraciones, las fuentes y los eventos de Calendly con las
  funciones de la pantalla; con `probar` las comprueba sin escribir. El closer solo ve su cuenta. La acción de la pantalla que lee los
  eventos dejaba pedir los de otro closer del mismo programa: ahora responde que no existe.
- **Tanda B (24-dic), en PR sobre la A.** Diez acciones: `crear_programa`, `activar_programa`, `desactivar_programa`,
  `editar_plantilla_del_lead`, `crear_fuente`, `editar_fuente`, `activar_fuente`, `desactivar_fuente`, `marcar_fuente_principal` y
  `reprocesar_envio`. Todas llaman la función de la pantalla. Reprocesar registraba su entrega en la server action: ahora lo hace
  `reprocesarSobre`, que además reclama el envío para que dos pedidos a la vez no lo procesen dos veces. El mapeo rechaza un campo
  que la ingesta no lee.
- **Tanda C (24-dic), en PR sobre la B.** `guardar_reporte` y `guardar_cierre_de_ventas`. Llaman la función de la pantalla; el
  alcance del programa, que vivía en la server action, pasó a esa función. Como en el resto de la pestaña, quien administra ahora
  puede guardarlos en un programa inactivo, que no envía nada hasta activarse.
- **Tanda D (24-dic), en PR sobre la C.** `crear_plataforma`, `vincular_plataforma`, `desvincular_plataforma`,
  `crear_enlace_de_pago`, `reemplazar_enlace_de_pago`, `asignar_sku_de_enlace_de_pago` y `desactivar_enlace_de_pago` cubren las once
  funciones. Llaman la función de la pantalla, que ya tenía el permiso y el alcance. Cambiar un enlace ya
  reemplazado o retirado se rechaza, también en la app: antes quedaban dos vigentes, o decía «listo» con el nuevo aún cobrando. Dos
  enlaces vivos de Hotmart con la misma oferta y distinto SKU también se rechazan: la compra iba a cualquiera de los dos.
- **Tanda E (24-dic), en PR sobre la D.** `vincular_cuenta_meta`, `activar_cuenta_meta`, `desactivar_cuenta_meta` y
  `sincronizar_meta`. El permiso, que vivía en las server actions, pasó a las funciones de `lib/`. Un fallo de red al hablar con
  Meta podía citar el token en su mensaje: ahora se tapa. `mandarPruebaMetaCapi` queda «fuera»: Meta no descarta los eventos de
  prueba, los usa para medir y segmentar, así que mandarla no es inocua. Pasa lo mismo con el botón de la app: queda por decidir
  si cambia. `configurarMetaCapi` se queda en la app.
- **Tanda F (24-dic), en PR sobre la E.** `asignar_cuenta_de_calendly` (a otro y a uno mismo), `asignar_evento_de_calendly`,
  `cambiar_cuenta_adicional_de_calendly` y `configurar_reparto_de_turnos`. El permiso de la cuenta, que vivía en tres server
  actions, pasó a `lib/`. Con eso, un gerente limitado que opera como closer ya no puede cambiar desde Mi espacio la cuenta de
  alguien de un programa que no es suyo. `editar_programa` dejó de aceptar el enlace de Calendly: lo guardaba sin su evento.
- **Las entregas para gerencia, cerrado en la B.** `entregas_webhook` y `sobres_crudos` se leen con la nueva lectura `salud`, y el
  `cuerpo` del envío queda solo para el developer. Las vistas las regenera la migración 0211.
- `tests/mcp-estado-de-integraciones.test.ts` siembra un secreto en cada integración y en la fuente, y revisa la respuesta completa: es la
  base del test de secretos de las demás tandas. La B ya lo extiende a las acciones de fuente.

## Done cuando
- [ ] Cada función de las tandas B a F está `expuesta` en `cobertura.ts`, y las 4 lecturas tienen su herramienta. Se quedan en la app
      las que llevan un secreto y `mandarPruebaMetaCapi`: Meta cuenta la prueba como conversión.
- [ ] La tanda G está construida, o tiene su propio ticket.
- [ ] Un gerente crea un programa inactivo con su fuente, sus SKU y su plataforma de pago sin abrir la app, salvo los secretos.
- [ ] Un test recorre las respuestas de estas acciones y no encuentra ningún secreto sembrado.
