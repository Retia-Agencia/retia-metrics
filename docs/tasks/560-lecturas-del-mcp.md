---
id: 560
etapa: mcp
serves: "ADR 0119 punto 1: cada rol resuelve su pregunta del día con una llamada, sin abrir ficha por ficha ni escribir SQL"
depends: [561]
status: todo  # 14-dic: sale del barrido del MCP contra producción (docs/auditoria-2026-12-14-mcp/); espera las decisiones 1 a 5 del 561
pedido_por: "Mani, 14-dic: probar todo el MCP contra producción y dejar la lista de arreglos"
usuarios: "closers, customer success, gerencia y pauta"
pantalla: "Programa › Deals, Bandeja, Students y Leads comparten consultas con el MCP: los puntos 1, 4 y 9 también cambian esas pantallas"
medida_de_uso: "`mcp_llamadas`: ficha_de_deal tras tablero_de_deals del mismo usuario, errores «no existe para agenda» y consultar_datos desde CS y pauta, 30 días antes y después"
---

# 560 · Lecturas del MCP que no responden la pregunta

Las lecturas devuelven datos correctos pero no la respuesta: falta un campo, un filtro, un total o un cruce, y la IA rodea con
muchas llamadas o con SQL. Confirma los puntos 1 a 5, 11 y 14 del 555. Va en dos PR que no se cruzan: operación (A) y análisis
(B). Reproducciones en [`02-hallazgos.md`](../auditoria-2026-12-14-mcp/02-hallazgos.md).

## A · Operación (`lib/queries/kanban.ts`, `inbox.ts`, `lib/mcp/herramientas/operacion.ts`, `students.ts`)
1. **Tablero sin fecha de seguimiento ni filtro por etapa** (555 #5, H-OPE-3, H-CLO-1). Agregar el filtro `etapa`, `fecha_de_seguimiento`
   y la próxima llamada en la tarjeta, y `orden: seguimiento`. Agregar también `dueno: sin_dueno` (H-OPE-4).
2. **Totales de la página** (H-OPE-8). `potencial` y `recaudado` por columna suman solo la página: calcular total y potencial por
   columna antes de paginar.
3. **Filtros que no se declaran o no actúan** (H-OPE-5, H-CLO-3, H-CLO-2). `tag`, `fecha`, `periodo`, `vista` y `q` no salen en
   `filtros_aplicados`. El dueño ajeno de un closer se declara «pedido» y no actúa, y `orden` sin `sentido` se ignora.
4. **Bandeja** (H-OPE-11, H-CLO-5). `estancado` llena «atención», el orden es alfabético y una sección vacía cuesta como la bandeja
   entera. Agregar `motivo` y `antiguedad_maxima`, ordenar por días sin actividad y paginar en SQL por sección. Renombrar «perdidos»,
   que son formularios abandonados. Se mide con el guardián de consultas.
5. **Students sin fecha de pago** (555 #2, H-OPE-15, H-ROL-2). `primer_pago`, `ultimo_pago` y orden por pago, en una consulta agregada;
   `fecha_limite_de_pago` dice si es del deal o de la cohorte.
6. **Cartera** (H-OPE-14, H-CLO-8). El saldo vencido total por moneda, y sin enlace a deals que el closer no abre (como `students`).
7. **Comprobante subido invisible en la ficha** (H-ACM-11, `lib/mcp/salidas/operacion.ts:256`). Agregar `tiene_comprobante`.
8. **Opciones repetidas** (H-OPE-9, H-OPE-10, H-CLO-12, H-ROL-6, H-HEC-10). `new Set` en `kanban.ts:1192`, una sola fuente de dueños
   para opciones y errores, y quitarle al trafficker motivos y plataformas que no usa.
9. **Lo que decida el 561** en sus puntos 1 a 5: `no_agendaron` para el closer, el deal ajeno en `ficha_de_lead` y el enmascarado de
   dueño, comprobantes y contacto por SQL.

## B · Análisis (`mcp_lectura`, `consultar_hechos`, `pauta_roas`, `mis_cifras`, `consultar_metrica`)
10. **Agendas y ventas por campaña** (555 #3, H-HEC-1). `campana` (y conjunto y anuncio si el envío los trae) en las vistas `agendas` y
    `ventas` (`drizzle/0160_definiciones_unicas_407.sql`) y como dimensión. La migración la aplica la sesión principal con el SQL leído.
11. **Ids sin nombre** (H-HEC-2). `_nombre` para `fuente`, `plataforma`, `objeto_de_pauta` y `cuenta_meta`, y sus opciones de filtro.
12. **Anuncios con el mismo nombre** (555 #11, H-HEC-3). Son copias en dos campañas con conjuntos homónimos: `campana` y `conjunto` en
    cada fila, y el prompt `roas_por_anuncio` los cita.
13. **El envío no llega al anuncio ni tiene hora** (555 #14, H-HEC-4b). `utm_id` y `enviado_en` en la vista `envios`, y el catálogo
    dice que en la pauta de Retia el anuncio va en `utm_term`.
14. **`mis_cifras`** (555 #1, H-MET-12, H-CLO-13, H-CLO-11). `comparacion` es siempre null por `periodo.ts:78`: calcularla o quitarla.
    Las tasas cuentan personas y las cifras citas: decir la unidad de cada base.
15. **Tamaño de página** (555 #4, H-MET-13, H-ROL-9). `tamano_de_pagina` con el rango de `consultar_hechos` en `consultar_metrica`,
    `students`, `buscar_leads` y `bandeja`. El tope de 200 KB de `consultar_datos` se mide sobre la respuesta final (H-HEC-7).

## Done cuando
- [ ] Un test por punto en la consulta compartida o en la salida.
- [ ] Las pantallas Deals, Bandeja y Students abren igual que antes (o con el cambio pedido), revisadas tras cada PR de la parte A.
- [ ] «Agendas por campaña», «ventas por anuncio con su campaña» y «qué se me está cayendo» salen de una llamada, y las guías
      `claude-*.md` dejan de rodearlos.
