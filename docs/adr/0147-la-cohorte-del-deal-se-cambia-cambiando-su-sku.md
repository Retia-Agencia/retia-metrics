# 0147 — La cohorte del deal se cambia cambiando su SKU

- **Estado:** aceptada · 2-dic-2026 (desarrollo).
- **Resuelve:** D-5 de `docs/norte-del-sku.html`, con la decisión de pasar o descartar abonos.
- **Confirma:** ADR 0140: las líneas son la fuente de verdad del ciclo del deal.
- **Enmendado por:** ADR 0157 (10-dic-2026): el sistema también cambia el SKU, solo cuando el lead vuelve y el suyo ya cerró ventas.

## Contexto

Closer B necesitaba mover un deal a otra cohorte, pero «Cambiar cohorte» solo mostraba C1. El diálogo filtraba destinos por la ventana
de fechas aunque el ciclo del deal ya se deriva de sus líneas. Eso permitía cambiar una cohorte por fuera del SKU y
dejaba dos fuentes de verdad para la misma pertenencia.

## Decisión

1. La ficha retira «Cambiar cohorte». Cada línea vigente ofrece «Cambiar SKU» y exige un SKU activo del mismo programa y
   un motivo.
2. El reemplazo crea una línea con el precio de lista del SKU nuevo y anula la anterior. Si tiene abonos, la persona elige
   pasarlos a la línea nueva o descartarlos; descartarlos los anula y dejan de contar en Recaudado.
3. La operación completa, incluido el ajuste de la fecha límite al inicio de clases, el rastro, la nota y los derivados,
   ocurre en una transacción. Nunca escribe `deals.cohort_id` directamente.
4. Un deal con líneas vigentes de varios ciclos pertenece a todos ellos. El filtro de ciclo del tablero consulta tanto el
   derivado del deal como los ciclos de todas sus líneas vigentes.
5. Una sola definición, `dealEnCiclo` (`lib/queries/deal-en-ciclo.ts`), responde "¿este deal pertenece a este ciclo?" en el tablero y en todas las cifras del Hub filtradas por cohorte; con "Todas" cada deal cuenta una vez. Cupos, Llevamos y Faltan preguntan otra cosa ("¿ocupa un cupo?") y solo cuentan líneas de SKUs que cuentan como cupo. Vendido y SKUs vendidos por línea siguen en el ticket 462.

## Consecuencias

- Agregar un SKU sin reemplazar otro sigue permitido; un deal puede tener SKUs de varios ciclos.
- «Asignar SKU» solo agrega una línea; reemplazar se hace únicamente con «Cambiar SKU», que exige motivo.
- El cambio no se deshace con Deshacer (anula la línea anterior); para revertirlo se hace otro Cambiar SKU hacia el SKU anterior, pasando los abonos.
- «Próxima cohorte» conserva su flujo existente y queda fuera de esta decisión.
