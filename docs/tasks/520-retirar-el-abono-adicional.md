---
id: 520
etapa: deals
serves: "decisión de Mani del 7-dic · ADR 0137 (reemplaza al 0113) · restricciones definicion-unica, registros-anulados"
depends: []
status: en curso  # 7-dic: tiempo 1 en main (PR #172), 0 abonos adicional en producción; falta el tiempo 2
---

# 520 · Retirar el abono adicional

## Por qué

Desde el ADR 0137 lo vendido aparte del programa (el 1:1) es la venta de su SKU en una línea del deal: el ADR dice que
"reemplaza ADR 0113 (el abono adicional): el 1:1 deja de ser un abono sin producto y pasa a ser la venta de su SKU".
El concepto `adicional` quedó como compatibilidad y hoy confunde: dos formas de registrar lo mismo. Mani, 7-dic: se
descarta para mantener una sola forma, la que se usa.

Producción, 7-dic (lectura de solo lectura): **3 abonos `adicional`, 1 vigente y 2 anulados, contra 171 de `ticket`**.
El vigente (USD 1.431, 21-oct, nota "1:1 con rosario") ya cuelga de la línea `comunicarte_1_1_con_rosario_c3`, cuyo
valor vendido es USD 1.431 y no tiene ningún abono `ticket`, en un deal Abonado.

Dónde vive hoy el concepto: el enum `concepto_abono` y `abonos.concepto` (`lib/db/schema.ts:90`, `:1554`);
`registrarAbono` (`lib/deals/abonos.ts:64`); la acción MCP (`lib/mcp/acciones/registrar-abono.ts:19`), que todavía lo
acepta; el desglose de caja `'adicionales'` (`lib/queries/dashboard.ts:633`); la ficha (`lib/queries/ficha-deal.ts:84`,
`components/deals/ficha/ficha-pago.tsx:223`, `:268`), Dinero (`components/dashboard/dinero-de-ventas.tsx:102`) y
deshacer (`lib/deshacer/registro.ts:211`). El formulario de la app ya no lo ofrece.

## Qué se hace (en dos tiempos, como toda columna que se borra)

**Tiempo 1 (un PR):**
1. Nadie crea un adicional: la acción MCP deja de aceptar `concepto` y `registrarAbono` deja de recibirlo; todo abono
   va a una línea.
2. Los 3 abonos `adicional` pasan a `ticket` con rastro en `change_log` (script con molde y actor, no SQL a mano).
   Antes de aplicarlo, comprobar con datos reales que el saldo y la etapa del deal del abono vigente quedan correctos
   (la línea del 1:1 queda pagada) y que la caja del Hub de octubre no cambia (es la misma plata).
3. Se quita el desglose `'adicionales'` de Dinero y la insignia «Adicional» de la ficha; la nota del abono, si existe,
   se sigue mostrando como nota.
4. ADR 0113 marcado reemplazado por completo; nota en el 0137.

**Tiempo 2 (otro PR, con el tiempo 1 vivo en producción):** migración que borra `abonos.concepto` y el enum
`concepto_abono`, podando la deriva de `drizzle generate`.

**Fuera:** `crearLineaSinClasificar` (`lib/deals/lineas.ts:199`) se queda: la usa también la venta de la pasarela sin
SKU.

## Done cuando

- Ninguna lectura del concepto en `lib/`, `app/` ni `components/` (`rg -n "adicional" lib app components` solo devuelve
  textos que no son el concepto, como las cuentas de Calendly).
- En producción, 0 abonos con `concepto = 'adicional'` antes del tiempo 2; el deal del 1:1 de Rosario con la línea
  pagada; la caja de octubre igual antes y después.
- Migraciones aplicadas por la sesión principal; lint, typecheck y CI en verde en los dos PR.
