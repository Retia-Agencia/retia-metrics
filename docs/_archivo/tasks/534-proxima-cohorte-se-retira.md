---
id: 534
etapa: sku
serves: "ADR 0153 · desarrollo, 9-dic: retirar Próxima cohorte; pasar de ciclo es solo asignar o cambiar SKUs"
depends: [512, 525]
status: done  # 9-dic: PR #266 mergeado; 0181 aplicada en producción tras el deploy; los clientes MCP conectados antes del deploy se reconectan una vez
---

# 534 · Próxima cohorte se retira: pasar de ciclo es cambiar el SKU

## Pedido de desarrollo (9-dic)
«Quiero retirarla y que sea únicamente por medio de asignación de SKUs. Además, revisa que no quede código muerto u
otras partes del CRM inconsistentes con el estado del repositorio. Haz recorrido local, prueba edge cases y deja en main.»

## Lo medido (9-dic, `main` 36dcb6cd, producción en solo lectura)
- 58 archivos de `app`, `components`, `lib`, `scripts` y `tests` nombran el flujo (`proxima_cohorte`, `cohorteDestino*`,
  `asignar-proxima-cohorte`, `lib/proxima-cohorte`).
- Producción: 1 deal vigente con el pendiente (Comunicarte, Atendido, C3 → C4) y 1 sola nota «Cohorte asignada» en toda
  la historia (19-nov). 0 deals con `cohorte_destino_texto`.
- `mudarDealsDeProximaCohorte` solo se llama al asignar un destino ya activo; nada muda a quien espera un destino futuro.
- `pendiente_deal` lo usan `deals.pendiente`, `deal_actividades.pendiente_puesto` (0 filas con el valor) y
  `deal_etapa_historial.pendiente_de/pendiente_a` (1 fila). Las vistas `crm_definicion.deals` y `mcp_lectura.deals`
  dependen de `deals.pendiente`.

## Fases
1. **Código fuera (PR).** Pantalla, componentes, acciones, motor (flecha PC, requisito `cohorte_destino`, espera
   restaurada en correcciones), Anotar, pregunta de etapa, tablero y su contador, ficha, notificaciones, MCP (dos
   acciones, cobertura, salida `en_proxima_cohorte`), deshacer, navegación, seeds, tests y docs vigentes. Esquema:
   columnas `cohorte_destino_*` fuera; `deals.pendiente` y `deal_actividades.pendiente_puesto` tipadas con los pendientes
   vigentes y con CHECK; migración generada, sin aplicar.
2. **Resolver el deal que espera** (hecho 9-dic con el ok de desarrollo): se usó el flujo viejo de asignar destino, que pasa
   la línea a C4 y limpia el pendiente. Cambiar SKU solo no lo limpia (hallazgo de Codex). Producción: 0 deals con el
   pendiente.
3. **Migración en producción** después del deploy vivo de la fase 1.

## Done cuando
- [x] Fase 1 en main con CI verde y revisión de Codex (PR #266, 2c99434c; el hallazgo de Codex queda resuelto en la fase 2).
- [x] Recorrido local (9-dic): Anotar y Mover sin Próxima cohorte (y sin «Próximo paso» vacío en Registrado); Deals
      sin contador ni pestaña; la ruta vieja da 404; Cambiar SKU C1 → C2 deja el deal en C2 con la línea C1 anulada;
      C2 con dos SKUs con cupo; quitar la única línea no rompe la ficha (conserva su último ciclo, 0151); la historia
      de Próxima cohorte se lee y no ofrece Deshacer; vista closer sin la opción.
- [x] 0 deals con el pendiente en producción y migración aplicada tras el deploy (9-dic: columnas `cohorte_destino_*`
      fuera, CHECKs `*_pendiente_vigente` creados, 1 fila de historia conservada).
