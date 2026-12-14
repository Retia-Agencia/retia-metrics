---
id: 561
etapa: mcp
serves: "Restricciones «Capacidades por rol» y «Deal central»: lo que cada rol ve y lo que el CRM permite es una decisión escrita, igual en la pantalla, en el MCP y en SQL"
depends: []
status: todo  # 14-dic: diez preguntas del barrido del MCP para Mani o gerencia; sin código hasta que se respondan
pedido_por: "Mani, 14-dic: probar todo el MCP contra producción y dejar la lista de arreglos"
usuarios: "todos los roles"
pantalla: "las respuestas pueden cambiar Leads, Students, la lista «No agendaron» del Hub y lo que acepta el registro de abonos y líneas"
medida_de_uso: "no aplica: son decisiones; cada una se mide en el ticket que la ejecuta"
---

# 561 · Decisiones de producto que salieron del barrido del MCP

Nada de esto es una fuga nueva ni un bug del MCP: cada caso replica una función que la app comparte, o es una regla que nunca
se escribió. Implementar sin decidir abriría huecos: una regla más estricta puede bloquear un uso legítimo. Por eso este ticket
va primero y no lleva código. Cada respuesta se anota aquí con fecha y quién decidió, se refleja en `docs/mcp.md` §3 y se copia al
ticket que la ejecuta. Reproducciones en [`02-hallazgos.md`](../auditoria-2026-12-14-mcp/02-hallazgos.md).

**Qué ve cada rol** (las ejecuta el 560, salvo la 6)

| # | Pregunta | Hoy | De dónde viene |
|---|---|---|---|
| 1 | ¿El closer ve la lista «No agendaron» de todo el equipo? (H-CLO-6) | La recibe completa, con enlaces a deals que luego no abre | `capacidadParaMetrica` la abre a `veEquipoComercial`, la regla de `/hub/lista` (`lib/queries/metricas-con-filas.ts:129-146`) |
| 2 | ¿El closer ve el deal ajeno (dueño, etapa, valor) en la ficha de una persona? (H-CLO-7, H-CLO-8) | `ficha_de_lead` y `buscar_leads` lo muestran, `buscar` lo oculta y `ficha_de_deal` lo niega; en Students ve saldos ajenos | `fichaDeLeadParaActor` (`lib/queries/operacion.ts:13`), compartida con Leads |
| 3 | ¿Customer success ve el dueño del deal? (H-ROL-3) | `students` lo muestra; en SQL sale null | La pantalla Students lo muestra |
| 4 | ¿Customer success ve los comprobantes? (H-ROL-4) | `abonos` los enmascara, pero `archivos` deja leer ruta y tamaño | `lib/crm/columnas.ts`: `archivos` en TODOS |
| 5 | ¿Pauta ve teléfono, correo y nombre de leads y compradores por SQL? (H-ROL-8, H-HEC-13) | Los lee aunque no abre fichas; la cédula sí se enmascara | `veLeadsDePauta` (ticket 350) |
| 6 | ¿Pauta ve la comisión total del programa? (H-HEC-13) | `resumen_del_hub` se la entrega | El 556 punto 5 asume que no, como la app; si se decide que sí, ese punto cambia |

**Qué permite el CRM** (las ejecuta el 558)

| # | Pregunta | Hoy | Por qué preguntarlo |
|---|---|---|---|
| 7 | ¿Un deal puede tener dos líneas vigentes del mismo SKU? (H-ACM-1) | Se puede, y duplica el valor vendido | Los ADR 0117 y 0157 lo contemplan; nunca ha pasado |
| 8 | ¿Se registra un abono con fecha futura? (H-ACM-2) | Se acepta | Rechazarlo bloquea a quien registra un pago posfechado |
| 9 | ¿Una venta a valor 0 solo existe como cortesía? (H-ACM-6) | `asignar_sku` la acepta; `editar_valor_linea` no | Unificar hacia «no» obliga a pasar por `marcar_cortesia` |

**Cómo se prueba como otro rol**

| # | Pregunta | Hoy | De dónde viene |
|---|---|---|---|
| 10 | ¿La vista de rol (`vista: "closer"`) conserva la escritura? (555 #15) | El developer prepara acciones con su identidad y `user_id_vista` queda vacío; con `usuario:<id>` se rechaza | `lib/mcp/sesion.ts:58`, `lib/mcp/servidor.ts:131`; §3 solo documenta lo segundo |

Recomendación (sin decidir):
- 1 y 2: acotar al alcance del closer y no entregar enlaces que no abren.
- 4: el mismo criterio en las dos tablas.
- 5: preguntarle a quien pidió el 350 si pauta usa el teléfono.
- 7 y 9: no.
- 8: aceptar hasta hoy y pedir confirmación explícita para una fecha futura, como el sobrepago.
- 10: documentarla como intencional y guardar en la bitácora el rol de la vista, porque es como se prueban las acciones de otro rol.

## Done cuando
- [ ] Las diez respuestas están aquí con fecha y quién decidió, y `docs/mcp.md` §3 refleja las de rol.
- [ ] Cada respuesta que cambia código está copiada como punto del 558 o del 560 (la 6 en el 556 y la 10 en el 562).
