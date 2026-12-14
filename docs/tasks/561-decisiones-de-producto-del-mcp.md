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

## Respuestas (Mani, 14-dic-2026)

| # | Decisión | La ejecuta |
|---|---|---|
| 1 | El closer ve «No agendaron» solo de los deals de su alcance. | 560 punto 9 |
| 2 | El closer ve que la persona tiene un deal de otro y de quién es (nombre del dueño), sin rigidez: «aquí todos se conocen». No abre ese deal ni recibe un enlace que no abre; el detalle (valor, llamadas, compras) sigue en el alcance del dueño. `buscar`, `buscar_leads` y `ficha_de_lead` responden lo mismo. | 560 punto 9 |
| 3 | Customer success ve el dueño del deal, también por SQL. | 560 punto 9 |
| 4 | Customer success ve todos los comprobantes, como en la app: se abre `abonos.comprobante_url` (y `nota`) igual que `archivos`. | 560 punto 9 |
| 5 | Pauta ve teléfono, correo y nombre de leads y compradores por SQL. Se documenta; no se enmascara. | 560 punto 9 (solo documentar) |
| 6 | Pauta ve la comisión total del programa en `resumen_del_hub`. La auditoría por línea (`comision_por_linea`) sigue solo de gerencia. | 556 punto 5 (documentar en `docs/mcp.md` §3) |
| 7 | Un deal no tiene dos líneas vigentes del mismo SKU: se rechaza. Lo que se pague de más es sobrepago. | 558 punto 3 |
| 8 | Abono: Mani propone tomar siempre la fecha de hoy, sin preguntarla. Pendiente de confirmar si un pago de un día anterior registrado tarde también entra con la fecha de hoy (mueve la venta de día, ADR 0013 y 0136). | 558 punto 1 |
| 9 | No se vende a valor 0: una venta sin cobro es cortesía (`marcar_cortesia`). Una sola regla para `asignar_sku` y `editar_valor_linea`. | 558 punto 4 |
| 10 | La vista de rol (`vista: "closer"`) conserva la escritura con la identidad del developer, a propósito: es como se prueban las acciones de otro rol. La bitácora guarda el rol de la vista. | 562 punto 2 |

## Done cuando
- [ ] Las diez respuestas están aquí con fecha y quién decidió, y `docs/mcp.md` §3 refleja las de rol.
- [ ] Cada respuesta que cambia código está copiada como punto del 558 o del 560 (la 6 en el 556 y la 10 en el 562).
