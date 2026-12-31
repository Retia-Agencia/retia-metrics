---
id: 556
etapa: mcp
serves: "ADR 0119 puntos 7 y 16, ADR 0115 N3: ninguna respuesta del MCP falla, mezcla personas ni presenta como completa una cifra parcial"
depends: []
status: done  # 14-dic: #329 (74066701), repetido en producción; la configuración de Calendly del punto 3 sigue en el 555 #28
pedido_por: "desarrollo, 14-dic: probar todo el MCP contra producción y dejar la lista de arreglos"
usuarios: "pauta, gerencia, closers y customer success (las guías de docs/manuales/claude-*.md)"
pantalla: "ninguna nueva; los puntos 2, 3 y 4 también arreglan la app"
medida_de_uso: "`mcp_llamadas` sin `INTERNO` en consultar_metrica, crear_sku y editar_sku; cero errores crudos de Calendly"
---

# 556 · Lo que hoy rompe un flujo o da una cifra equivocada

Los cinco hallazgos de severidad alta del barrido del 14-dic, más dos fallas internas que hoy responden «Error interno.». Cada uno se arregla solo, en el orden
de abajo, con un test que falla sin el arreglo. La reproducción completa de cada `H-…` está en
[`02-hallazgos.md`](../auditoria-2026-12-14-mcp/02-hallazgos.md).

1. **Pauta no abre ninguna lista de métricas (H-ROL-1).** `consultar_metrica` como paid trafficker, con `registros`,
   `embudo_comercial_creados`, `agendas_creadas` o `pauta_meta` y un periodo con filas, responde «Error interno.». Como
   gerente responde. Causa: `proyectarParaPauta` (`lib/queries/metricas-con-filas.ts:293`) deja `claveCloser` en null y la salida
   declara `codigo_del_responsable` como `z.string()` (`lib/mcp/salidas/metrica.ts:34`); el servidor rechaza su propia salida.
   Arreglo: `.nullable()` y un test que recorra las métricas con filas con la proyección de pauta.
2. **La búsqueda mezcla personas (H-OPE-1).** Un correo o un nombre con 4 o más dígitos también trae a quien tenga esos dígitos
   en el teléfono. Afecta `buscar`, `buscar_leads`, `tablero_de_deals`, `students`, `cartera_vencida` y la pantalla Leads, porque
   todas usan `leadsQueCasan` (`lib/queries/busqueda-de-leads.ts:38`). Arreglo: buscar por teléfono solo si el texto es
   numérico (dígitos, espacios, `+`, `(`, `)`, `-`), sin letras ni `@`.
3. **Agendar por Calendly en comunicate-confianza (H-ACD-1).** `horas_disponibles` y `agendar_llamada` en modo calendly de un deal
   en setteo (sin dueño) responden el texto crudo «The supplied parameters are invalid.». Con dueño, o en los otros tres
   programas, funciona. La ficha del deal en la app usa el mismo camino (`eventoParaAgendar`, `lib/calendly/escritura.ts:364`).
   - Operación: revisar en Calendly el evento round robin que tiene `programs.calendly_event_type` de ese programa (si existe, si
     es de la misma cuenta que el token). Dueño: quien administra Calendly.
   - Código: `jsonDeCalendly` (`lib/calendly/escritura.ts:92`) sube el mensaje de Calendly tal cual. Traducirlo a uno de negocio
     que diga qué revisar y dónde.
4. **Las tasas nuevas del resumen se presentan completas (H-MET-1).** En `resumen_del_hub`, `show_por_cita`,
   `ventas_sobre_llamadas` y `ventas_sobre_citas` salen con `cobertura: 1` y la última con `parcial: false` fijo, aunque la mayoría
   de las citas del periodo no tenga resultado. Causa: `lib/mcp/salidas/resumen.ts:247-249`. Arreglo: llevar cobertura y razón
   desde `lib/hub/cifras-de-comercial.ts:109-125`, con la misma forma `{estado, razon}` que ya usa la pauta.
5. **Pauta recibe la comisión total (H-MET-2).** `resumen_del_hub` devuelve `cifras_derivadas.comision` a cualquier rol
   (`lib/mcp/salidas/resumen.ts:285`); la app se la oculta a pauta y `comision_por_linea` se la niega. Arreglo: omitirla si el rol no
   pasa `auditaComision` (la misma puerta que usa `lib/hub-programa/cargar-datos.ts:221`), y quitar el concepto `comision` de
   `capacidades` para ese rol.
   Si la decisión 6 del 561 dice que pauta sí la ve, este punto se cambia por documentarlo en `docs/mcp.md` §3.
   **Decidido (desarrollo, 14-dic, 561 #6): pauta sí la ve.** El punto queda en documentarlo en `docs/mcp.md` §3.
6. **Fecha que no existe en un SKU (H-ACC-1).** `crear_sku` o `editar_sku` con `cierre_ventas: "2027-02-30"` responde «Error
   interno.»; con `2026-02-30` la vista previa la acepta. `fechaOpcional` solo valida el formato (`lib/catalogo/skus.ts:21`). Sirve
   también a la app. Arreglo: validar la fecha de calendario como `guardar_tramo_de_plan`.
7. **Un error interno no guarda su causa (H-ROL-12).** `mcp_llamadas.codigo_error` queda en `INTERNO` sin más: no se sabe qué falló
   en `capacidades` el 13-dic ni en `preparar_accion` el 10-dic. Cuando la salida no cumple su esquema, guardar
   `INTERNO:salida_invalida:<ruta del campo>` (sin valores), siguiendo el contrato del 541.

## Done cuando
- [x] Los puntos 1, 2, 4, 5 y 6 tienen su test, que falla sin el arreglo, y el CI pasa. #329: `tests/mcp-metricas.test.ts`,
      `tests/busqueda-de-leads.test.ts`, `tests/catalogo-skus.test.ts`, `tests/mcp-acciones-skus.test.ts`. El punto 5 quedó en docs
      por la decisión 6 del 561 (pauta sí ve la comisión total).
- [x] El punto 1 se repite en producción como paid trafficker y devuelve las filas sin closer (14-dic: registros,
      embudo_comercial_creados, agendas_creadas y pauta_meta responden con `codigo_del_responsable: null`).
- [x] El punto 3: un error de Calendly llega en español con qué revisar (repetido en producción el 14-dic). Que el round robin
      responda horas no es código y pasa al 555 #28: el evento configurado en el programa está inactivo en Calendly (GET de solo
      lectura, 14-dic); lo reactiva quien administra Calendly.
- [x] El punto 7 deja la ruta del campo en `mcp_llamadas` (test en `tests/mcp-ruta.test.ts`). Otras excepciones no previstas
      siguen como `INTERNO`; el ticket pedía solo la salida inválida.
- [x] `docs/manuales/claude-pauta.md` no rodeaba el punto 1: sin cambio.
