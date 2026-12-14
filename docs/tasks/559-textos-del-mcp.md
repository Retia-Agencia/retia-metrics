---
id: 559
etapa: mcp
serves: "docs/mcp.md §4 y ADR 0119 punto 16: lo que el MCP dice (vista previa, error, índice) basta para decidir y corregir sin otra vuelta"
depends: [558]
status: todo  # 14-dic: sale del barrido del MCP contra producción (docs/auditoria-2026-12-14-mcp/); va después del 558 porque describe sus reglas
pedido_por: "Mani, 14-dic: probar todo el MCP contra producción y dejar la lista de arreglos"
usuarios: "todos los roles con Claude conectado"
pantalla: "ninguna; solo texto de lib/mcp (vistas previas, errores, índice de capacidades y prompts)"
medida_de_uso: "`mcp_llamadas`: errores seguidos de otro error de la misma herramienta en el mismo minuto, y vistas previas sin confirmar, 30 días antes y después"
---

# 559 · Textos del MCP: vistas previas, errores e índice

Todo vive en `lib/mcp/` y no cambia datos ni cifras: es lo que el MCP le dice a la IA. Va después del 558 porque varias vistas
previas describen reglas que ese ticket cambia. El 541 guarda la causa de cada falla; quien haga su paso 2 empieza por aquí.
Reproducciones en [`02-hallazgos.md`](../auditoria-2026-12-14-mcp/02-hallazgos.md).

**Vistas previas que callan un efecto**
1. **Dinero sin cifra** (H-ACM-5, H-ACM-9). `asignar_sku` no da el precio, `anular_linea` no dice cuántos abonos ni cuánto,
   `cambiar_sku` no compara el valor nuevo con el anterior, y ninguna dice si cambia la comisión del closer ni qué hace un descuento
   en `editar_deal` sobre el valor y el saldo. Arreglo: cifras con moneda en `describir` (`lib/mcp/acciones/lineas.ts`); `cambioDeSaldo`
   ya existe en `resumen.ts`.
2. **Cierre perdido con dinero** (H-ACD-14): nombrar lo abonado y que contará en «Cierre perdido con pagos».
3. **Calendly** (H-ACD-20, H-ACD-21): `reagendar_llamada` no dice que cancela la cita vieja; `descartar_llamada_suelta` no dice que la
   cita futura sigue viva allá. Probar con una cita futura real.
4. **Duplicados** (H-ACD-4): `crear_deal_desde_suelta` y la bandeja usan reglas distintas de «posibles»; una sola función para las dos.
5. **Catálogo y SKU** (H-ACC-8): desactivar un SKU predeterminado o un motivo en uso no dice cuántos registros lo usan (borrar sí), y
   `agregar_valor_de_catalogo` guarda el tipo Pérdida por defecto sin decirlo.
6. **Deshacer y Grain** (H-ACD-16, H-ACD-15): deshacer deja una llamada agendada en un deal ganado sin aviso; `pegar_grain` rechaza
   por abonos sin decir que el rechazo viene de mover a Atendido, y su `efecto_externo` no dice cuál.
7. **Requisitos y rechazos** (H-ACD-7, H-ACC-3): `mover_etapa` muestra el texto de falla con `cumple: true`; `guardar_umbral` y
   `guardar_tramo_de_plan` rechazados resumen «150, 0» sin etiqueta ni moneda, y con una sola de sus razones.
8. **Cohorte ajena nombrada** (H-ACC-7): `copiar_objetivos` dice que la cohorte no existe pero el resumen la nombra. Usar
   `cohorteDelPrograma` también en `revisar` (`lib/mcp/acciones/objetivos.ts`).

**Errores**
9. **zod en inglés y el esquema entero pegado** (H-ACD-6, H-ACM-7, H-ACC-11, H-OPE-13). Un mapa de errores en español en
   `errorDeArgumentos` (`lib/mcp/herramientas/acciones.ts`) que nombre el campo y el formato, con solo el fragmento del campo.
10. **Una negación para dos cosas** (H-CLO-10, H-ROL-7, H-MET-23, H-CLO-9, H-HEC-11, H-OPE-12). Separar «tu rol no la tiene» de «Ver
    como» y nombrar la herramienta, métrica o dimensión que sí sirve; `capacidades` de una herramienta ajena lo dice en vez de vaciar.
11. **Rechazos sin salida.** Hay seis casos:
    - `anular_llamada` de una llamada de Calendly debe apuntar a `marcar_fallida` (H-ACD-9, `lib/deals/llamadas.ts:81`).
    - Corregir un deal ganado debe nombrar destinos y qué anular antes (H-ACD-10).
    - `anotar` con `proximo_contacto` debe decir en qué etapas aplica (H-ACD-11).
    - `reasignar_deal` debe avisar si el dueño es el mismo y listar candidatos (H-ACD-12).
    - `agendar_llamada` debe decir que la cita que bloquea está vencida, y apuntar a `horas_disponibles` (H-ACD-19).
    - Los recursos deben listar los títulos que existen (H-ACC-14), y `seleccion` no debe devolver el error crudo de Postgres
      (H-ACD-23). Además, las razones de `anular_abono`, `pegar_comprobante`, `marcar_onboarded` y `quitar_linea` nombran otra cosa
      (H-ACM-10).
12. **`periodo: custom` sin fechas** (H-OPE-2, H-CLO-4): `tablero_de_deals` lo toma como hoy y `buscar_leads` responde vacío; pedir las
    dos fechas como `mis_cifras`. El mes `AAAA-MM` de §2 tampoco lo aceptan (H-OPE-7): mismo parser o corregir §2.

**Índice de `capacidades` y prompts**
13. **Lo que promete y no es.** Hay cuatro casos:
    - `mover_etapa` anuncia 100 filas, pero son 50 dentro de `movimientos` (H-ACD-5).
    - El gerente ve `registrar_abono`, que siempre le rechaza (H-ACM-12, `lib/deals/permiso.ts:35`).
    - `guardar_objetivo` ofrece `cupos`, que siempre rechaza (H-ACC-4).
    - El monto de un abono es siempre USD y no lo dice (H-ACM-8).
14. **Columnas mal clasificadas** (H-ACC-15): `plan_inversion.monto_diario`, `recursos.titulo` y `recursos.activo` figuran «directa»
    aunque una acción las escribe. Corregirlo antes del 544, que dejaría editar las directas sin la regla de su acción.
15. **Lo que no explica** (H-ACC-12): la razón de `en_lote` de catálogos y recursos es falsa (`lib/mcp/acciones/tipos.ts:83`),
    falta «cómo se revierte» y `cuando_usarla` usa nombres de campo. `definiciones_de_metricas` lista vistas y métricas que el rol no
    lee (H-ROL-5). `cierre_de_mes` se publica a pauta con un paso que le responde «no disponible» (H-HEC-6b, `lib/mcp/prompts.ts`).

## Done cuando
- [ ] Un test por punto en el `describir`, `revisar` o error de la acción o herramienta, con el texto esperado.
- [ ] `tests/mcp-rechazos.test.ts` (del 541) comprueba que ningún error de argumentos llega en inglés ni con el esquema completo.
- [ ] Repetir en producción las reproducciones de los puntos 1 a 12: cada respuesta nombra el efecto o qué hacer.
