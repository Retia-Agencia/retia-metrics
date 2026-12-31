---
id: 544
etapa: mcp
serves: "ADR 0119 punto 11: las columnas directas se cambian con una sola acción"
depends: [540, 543]
status: descartado  # 20-dic: desarrollo lo descarta; el MCP ya se consulta como la base y la auditoría de columnas decidió cuáles se editan
pedido_por: "desarrollo, 10-dic: «que el MCP se sienta así, muy flexible como si se tuviera un token de acceso directo a la base de datos»"
usuarios: "los roles que escriben, en las columnas que su pantalla les deja cambiar"
pantalla: "ninguna: cada cambio se ve en la ficha de su registro y en el historial"
medida_de_uso: "`mcp_vistas_previas` con `accion = editar_registro`, por tabla"
---

# 544 · `editar_registro`: una acción para las 72 columnas directas

## Por qué
16 acciones cambian una sola columna sin consecuencias, y 25 de las columnas directas solo se cambian en la app.

## Decisión
1. `editar_registro(tabla, filas, cambios)`, con lote de hasta 500.
2. Una columna directa puede tener su función de dominio: la validación de una URL, el aviso que dispara un onboarding. El registro
   del 540 la nombra y `editar_registro` la llama; esas filas cuentan con el tope de 100. `calls.link_grain` la necesita: pegarlo en una
   cita agendada la marca realizada y mueve la etapa (`lib/deals/llamadas.ts`, `pegarGrain`).
3. Permiso: la función de rol de la pantalla dueña de la tabla, por columna. Sin función declarada, no se edita.
4. Pedir una columna que no es directa responde qué acción usar, con su ejemplo.
5. Reemplaza y borra: `pegar_grain`, `cambiar_plataforma_de_abono`, `editar_acuerdo_de_pago`, `pegar_comprobante`, `editar_deal`,
   `editar_programa`, `editar_notas_de_cohorte`, `renombrar_valor_de_catalogo`, `cambiar_propiedad_de_valor_de_catalogo`,
   `desactivar_valor_de_catalogo`, `reactivar_valor_de_catalogo`, `desactivar_recurso`, `marcar_onboarded`, `desmarcar_onboarded`,
   `marcar_novedad_vista` y `guardar_umbral`.

## Done cuando
- [ ] Cada una de las 16 tiene su caso en la acción nueva, con el mismo rol, la misma validación y el mismo rastro que tenía.
- [ ] Un test recorre las 72 columnas con cada rol: quien puede en la app puede aquí, y quien no, no.
- [ ] Cambiar 500 filas toma una operación y menos de 5 segundos en la base local con el tamaño de producción.
