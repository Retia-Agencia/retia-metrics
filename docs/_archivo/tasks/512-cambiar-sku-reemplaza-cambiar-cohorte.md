---
id: 512
status: done  # 8-dic: desarrollo decide quitar la línea Programa virtual C3 del deal bf940c18 (sin abonos); queda solo el 1:1 C[monto] 1.431, ya pagado, y el deal pasa a Ganado Pagado Completo
---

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

Verificado en producción el 3-dic-2026: el Hub de Tactical filtrado por C4 muestra varias ventas, las mismas que da la base por `dealEnCiclo` (1 entra solo por su línea C4).

## Superficies revisadas contra la base (producción, 3-dic-2026, Tactical C4)

| Superficie | Resultado | PR |
|---|---|---|
| Ficha del deal: SKUs | Tarjeta por línea, montos 2×2 sin pisarse, Cambiar SKU visible | #130, #131 |
| Ficha: diálogo Cambiar SKU | Lista C1 a C4, motivo obligatorio, pasar o descartar abonos | #129 |
| Tablero filtrado por cohorte | Un deal C3+C4 sale en C3 y en C4, no en C2 | #130 |
| Hub Comercial, C4 | varias ventas = 16 de la base por `dealEnCiclo` | #130 |
| Hub Dinero, C4 | 16 SKUs = varios cupos; Vendido [n] = Recaudado [n] + Por cobrar [n] | #133 |
| MCP `tablero_de_deals` con cohorte | Igual que el tablero | #130 |
| MCP `consultar_metrica` con cohorte | C4: 16 SKUs y caja [monto], igual que el Hub; sin cohorte, «Todas» declarado y periodo desde el inicio del programa | #135 |
| MCP `cambiar_sku` | Vista previa y confirmación; irreversible | #129 |

Lección: en el recorrido no basta con que cada cifra se vea; hay que cuadrar las hermanas entre sí (SKUs contra cupos, Vendido contra Recaudado + Por cobrar) y contra la base. Así salieron los errores de #133 y #135.

## Abierto

- Deal `bf940c18` (Comunicarte): en Compromiso verbal con un abono vigente de [monto] a su línea «1:1». Se registró el 11-nov como «adicional», y hasta el 376 un abono adicional no movía el deal. Hoy todo abono lo mueve, y es el único caso en producción. Falta confirmar con la closer si también compró el Programa virtual (Ganado parcial con [monto] por cobrar) o solo el 1:1 (quitar esa línea y queda Ganado completo).
