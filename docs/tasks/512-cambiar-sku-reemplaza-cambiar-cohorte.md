# 512 — Cambiar SKU reemplaza Cambiar cohorte

## Done

- [x] Retirado el flujo legado «Cambiar cohorte» de la ficha y del servidor.
- [x] Cada línea vigente permite cambiar a cualquier SKU activo del programa con motivo obligatorio.
- [x] Los abonos se pasan a la línea nueva o se anulan y dejan de contar.
- [x] Ciclo, valor vendido, etapa y fecha límite se mantienen consistentes en una transacción.
- [x] El tablero incluye el deal en cada ciclo de sus líneas vigentes.
- [x] ADR 0147 y documentación comercial actualizados.
- [x] Una sola pertenencia a ciclo (`lib/queries/deal-en-ciclo.ts`) en el tablero y en todas las cifras del Hub por cohorte; `soloCupo` para Cupos, Llevamos y Faltan (#130).
- [x] Fuera las opciones de cohorte por fecha (`opciones.cohortes`, `cohortesVendiendoHoy`), causa de «solo sale C1» (#130).
- [x] La sección SKUs de la ficha cabe en su columna: tarjeta por línea y montos 2×2 por container query (#130, #131).

## Edge cases revisados

| Caso | Comportamiento | Dónde se prueba |
|---|---|---|
| Mismo SKU como destino | Rechazo 422 «La línea ya tiene ese SKU.» | `tests/lineas-del-deal.test.ts` |
| Sin motivo | Rechazo de validación, nada se escribe | `tests/lineas-del-deal.test.ts` |
| Línea con abonos, «pasar» | Los abonos quedan en la línea nueva, Recaudado no cambia | `tests/lineas-del-deal.test.ts` |
| Línea con abonos, «descartar» | Abonos anulados con motivo; dejan de contar en Recaudado | `tests/lineas-del-deal.test.ts` |
| Deal con SKUs de dos ciclos | Aparece en el filtro de cada ciclo; con «Todas», una vez | `tests/lineas-del-deal.test.ts`; prod: deal 7b728cef en C3 y C4, no en C2 |
| Adicional de otro ciclo | Pertenece al ciclo pero no ocupa su cupo (`soloCupo`) | `tests/lineas-del-deal.test.ts` |
| SKU que falta | El diálogo enlaza al catálogo; solo gerencia lo crea (`configuraPrograma`) | `lib/programas/rutas.ts` |
| Cambio desde el MCP | `cambiar_sku` irreversible, con vista previa y confirmación | `tests/mcp-acciones-skus.test.ts` |
| «Próxima cohorte» | Flujo distinto que ya escribe por SKU (`cambiarSkuDeLineaConCupo`); no es legado | `lib/deals/cambiar-cohorte.ts` |

Verificado en producción el 3-dic-2026: el Hub de Tactical filtrado por C4 muestra 16 ventas, las mismas que da la base por `dealEnCiclo` (1 entra solo por su línea C4).

## Abierto

- Deal `bf940c18` (Comunicarte): en Compromiso verbal desde el 9-oct con un abono vigente de USD 1.431 (21-oct). Es anterior al 512. Mientras no pase a Ganado, no se le puede cambiar el SKU. Pasarlo a Ganado parcial es un arreglo de datos que espera el sí de Mani.
