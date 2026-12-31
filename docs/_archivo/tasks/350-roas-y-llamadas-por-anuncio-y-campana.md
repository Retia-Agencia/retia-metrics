---
id: 350
etapa: pauta
serves: "Paid Ads Trafficker (29-oct): ROAS atribuido a su origen y el registro de llamadas por anuncio y campaña · 123, 125, 288"
depends: [123, 247, 349]
status: done  # 9-dic (decisión de desarrollo): lo absorbido del 287 queda cubierto por `hub/pauta-citas.csv`; no se construye el filtro en Calls
---

# 350 — ROAS por anuncio y campaña, y el registro de llamadas exportable

> **Absorbe del 287** (fusionado el 7-dic): las columnas área, canal, campaña, conjunto y anuncio (y el link de Grain) en el CSV de llamadas, y un filtro por campaña o anuncio en Calls.

Pedido por Pauta el 29-oct: *"nos pueden pasar el registro de llamadas de las personas, quisiera analizar de qué
anuncios y campañas llegan más no shows"* y ver el **ROAS atribuido a su origen** (hoy, global, ≈ 0,2).
Grill del 29-oct con desarrollo: las decisiones de abajo están cerradas; absorbe la parte de ROAS del 123 y del 288.

## Decisiones (grill 29-oct)

1. **Numerador = contratado**, el valor vendido que escribe el closer en deals Abonado o Completo (la definición de
   `docs/metricas.md`, "ROAS sobre contrato"). La caja no entra al ROAS.
2. **Ancla = fecha de registro** del envío que abrió el deal (ADR 0060): el ROAS de octubre es el contratado de los
   registros de octubre, compren cuando compren, sobre el gasto de octubre. Gasto COP convertido día a día con la TRM de
   ese día (244, ADR 0088); la TRM usada se muestra.
3. **Sin anuncio:** el ROAS TOTAL de Paid cuenta todas las ventas pagas contra todo el gasto. Cada campaña, conjunto o
   anuncio muestra solo lo que su `utm_id` resuelve en el árbol de Meta (247), más una fila "sin anuncio" con su
   contratado y su cobertura ("12 de 40 sin anuncio", ADR 0099). Nunca se reparte a la fuerza (ADR 0045).
   Gasto sin ventas = ROAS 0; sin gasto = "sin pauta".
4. **Dónde:** una tarjeta nueva en Hub › Pauta, bajo la de origen, solo Paid: campaña › conjunto › anuncio con
   registros, agendas, shows, no shows, % no show (con "n de m citas"), ventas (en llamada o después, completas o parciales, como ya muestra la tabla de origen desde el 349), contratado, gasto y ROAS. La de origen sigue para
   el canal. **Cada cifra abre las personas** (los leads exactos) con un filtro nuevo por anuncio o campaña de Meta, en la
   misma pantalla de registros del Hub (`hub/lista`) que ya usan Hoy y Comercial. Piso (desarrollo, 29-oct): **Gerencia** ve esas
   personas; hoy lo cumplen también closer y developer (`veEquipoComercial`, igual que en el 349). Ver la decisión abierta
   sobre el paid trafficker.
5. **Madurez por fila:** debajo del ROAS, "registros de hace X a Y días" y la marca "aún madurando" si el registro más
   reciente tiene menos días que la ventana de cierre del programa. Esa ventana NO se escribe en el código: sale de los
   deals del programa (mediana de días de registro a venta).
6. **Exportación = CSV anonimizado:** una fila por cita con día y hora, resultado, campaña, conjunto, anuncio y canal;
   sin nombre, correo, teléfono ni closer. Respeta DP-12 (el paid trafficker no ve llamadas sueltas); quién es la persona
   lo sigue diciendo la lista del Hub para quien tiene permiso. Mismo universo que la tabla.

## Decidido (desarrollo, 29-oct): el paid trafficker ve el lead, nada más

- Detrás de cada cifra de Pauta (registros, agendas, shows, no shows, ventas) el paid trafficker ve **el lead: nombre y
  etapa**. **Sin closer, sin deal y sin monto.** Enmienda DP-12 y el ADR 0052 solo en eso: deals, llamadas y abonos
  sueltos siguen cerrados. Consecuencia aceptada: en la lista de no shows, nombre más cifra dicen el resultado de la cita
  de esa persona; es justo lo que Pauta pidió. Gerencia, closer y developer siguen viendo lo de hoy (`veEquipoComercial`).
- Construirlo es parte del 350: una pregunta nueva en `lib/auth/roles.ts` (no un `rol ===` en la página), la proyección
  de `hub/lista` que le deje la persona y le anule closer, deal y monto, la enmienda escrita en el ADR 0052 y en DP-12, y
  el test que lo muerda forjando la petición como paid trafficker. El CSV anonimizado sigue igual.

## Fuera

- Atribuir caja por abono (queda en Dinero). Repartir ventas sin anuncio. Cualquier dato personal en el CSV.

## Arreglo 29-oct (producción)

En producción los parciales siempre tienen `fecha_envio` nulo y la mayoría de los deals cuelga de ellos; su día es
`created_at`. El universo pliega parcial y completo por `(source_id, token)`, conserva las citas y ventas del parcial y
usa el completo para área y atribución. Un parcial solo dentro del rango aporta citas y ventas, pero no un registro.

ComunicArte y Tactical envían con frecuencia el id de campaña en `utm_id`, y Confianza tiene muchos registros que solo
traen el nombre de campaña. La atribución usa anuncio → conjunto → campaña de Meta; lo resuelto sin anuncio queda en la
campaña como “Anuncio sin identificar” y solo lo que no resuelve campaña va a “Sin campaña de Meta”. Las dos tarjetas de
Pauta llevan la explicación de fuentes, fórmulas, madurez, TRM, cobertura y citas pasadas todavía sin marcar en “Cómo se calcula”.

## Done cuando

- [x] El ROAS de un caso armado a mano (un deal pago con `utm_id` válido, TRM de dos días distintos) da lo mismo en la
      pantalla; el total de Paid cuenta una venta sin anuncio y la fila de campaña no.
  *7-dic: `tests/roas-de-pauta.test.ts:118`.*
- [x] Un deal anulado o de otro programa no entra; un parcial y su completa son un registro.
  *7-dic: `tests/roas-de-pauta.test.ts:74` y `:213`.*
- [x] El CSV no trae ninguna columna de persona (test que recorre la cabecera) y cuadra con el conteo de la tabla.
  *7-dic: `tests/paginas.test.ts:1726`, cabecera anónima.*
- [x] La cobertura se muestra siempre que haya ventas sin anuncio.
  *7-dic: `tests/roas-de-pauta.test.ts:186` y `:244`.*
- [x] Recorrido con clic en todo lo que se abre, claro y oscuro; `npm run build` (hay un componente cliente).
  *8-dic (reemplazo en `dev:local` como gerente y como `pauta@retia.local`): la tarjeta hoy es «¿Qué trae ventas?» en Hub › Pauta ›
  Origen y calidad (`?seccion=pauta&vista=calidad`, `components/pauta/que-trae-ventas.tsx`), con selector Cuenta/Canal/Campaña/Anuncio;
  cada campaña abre su diálogo (`?roas_campana=`) con conjuntos y anuncios. Las 59 cifras de los tres diálogos abren su lista con el
  mismo conteo que la cifra; las 60 explicaciones abren; «—» con su motivo de cobertura; «Sin campaña de Meta» sin detalle por diseño;
  pauta ve las listas sin closer, deal ni monto. Claro y oscuro con captura: legible, sin colores a mano. Consola sin errores de la
  app. El CSV de citas de Pauta (`hub/pauta-citas.csv`) trae `fecha_hora_bogota,resultado,campana,conjunto,anuncio,canal`, 70 filas
  = Agendadas, sin columnas de persona. `npm run build`: el job `chequeos (build)` del CI de main está verde.*

## Enmienda 30-oct (auditoría de métricas)

- Este ticket está `done` con sus cinco casillas de "Done cuando" vacías (K-05). Por la regla N9 del ADR 0115 vuelve a
  `en main` cuando desarrollo lo confirme, hasta marcar cada casilla con su evidencia (el CSV y el ROAS con TRM de dos días ya
  tienen test: `tests/paginas.test.ts`, `tests/roas-de-pauta.test.ts`).
- El ROAS de octubre está inflado porque el gasto empieza el 8-oct (C-01): lo arregla el 351.
- Pauta pinta este ROAS y la tabla interina con dos anclas de venta (R-01, U-03): las une el 355.

**9-nov (N9):** vuelve a `en main` como pedía la enmienda del 30-oct: sus casillas siguen vacías hasta que desarrollo confirme cada una con su evidencia.

## Pendiente (8-dic): lo absorbido del 287, sin construir — decide desarrollo

El recorrido del 8-dic encontró que lo que este ticket absorbió del 287 no existe: `/p/<programa>/calls` no tiene filtro por campaña
ni anuncio (`app/(app)/p/[programa]/calls/page.tsx:75-100`) y el CSV de Grain (`calls/grain.csv`) no trae área, canal, campaña,
conjunto ni anuncio, y sí trae columnas de persona (Lead, Correo). El pedido de Pauta del 29-oct («de qué anuncios y campañas llegan
más no shows») ya lo responde `hub/pauta-citas.csv` (resultado por campaña, conjunto, anuncio y canal, anónimo), sin área ni link de
Grain. Propuesta: dar lo del 287 por cubierto con ese CSV y cerrar el 350, o abrir un ticket para el filtro en Calls.

**9-dic (decisión de desarrollo):** «Sí, cerrarlo». Lo absorbido del 287 se da por cubierto con `hub/pauta-citas.csv` (resultado por campaña, conjunto, anuncio y canal, anónimo). No se construye el filtro por campaña ni anuncio en Calls, ni se agregan columnas al CSV de Grain. Si Pauta pide el área o el link de Grain, va en un ticket nuevo.
