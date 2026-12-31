---
id: 555
etapa: mcp
serves: "ADR 0119 puntos 1 y 16: que cada rol responda sus preguntas de todos los días por el MCP sin rodeos ni cifras que se malinterpreten"
depends: []
status: en curso  # 19-dic: código y guías cerrados (556 a 562). Quedan las filas de datos 16 a 31, de operación y sin dueño ni fecha confirmados (medidas el 19-dic: ninguna resuelta); la guía de Media espera piezas vigentes, y la medida de los 10 días del onboarding es del 24-dic
pedido_por: "desarrollo, 14-dic: «Los huecos encontrados anótalos para atacarlos»"
usuarios: "gerencia, closers, pauta y customer success que usan las guías de docs/manuales/claude-*.md"
pantalla: "ninguna nueva"
medida_de_uso: "`mcp_llamadas` por herramienta en los 10 días siguientes al onboarding: errores y llamadas repetidas para rodear un hueco"
---

# 555 · Los huecos que dejó la prueba de las guías de onboarding

El 14-dic, para escribir las guías de `docs/manuales/claude-*.md`, se corrieron contra producción los casos de uso de cada
rol, suplantando a una persona activa de cada uno (`vista: usuario:<id>`). El mismo día, el barrido de todo el MCP
([`docs/_archivo/auditoria-2026-12-14-mcp/`](../_archivo/auditoria-2026-12-14-mcp/00-indice.md)) confirmó o descartó cada uno y llevó el código a su
ticket. Aquí queda lo que no es código. Sin cifras ni nombres: el repo es público.

## Hallazgos del código (todos con ticket)

| # | Qué pasa | Barrido del 14-dic |
|---|---|---|
| 1 | `mis_cifras` devuelve `comparacion: null` siempre | Confirmado: `periodo.ts:78` fija `comparar: "no"` → 560 #14 |
| 2 | `students` no trae la fecha del primer pago ni ordena por ella | Confirmado → 560 #5 |
| 3 | `consultar_hechos` no agrupa agendas por `campana` | Confirmado, tampoco ventas ni citas → 560 #10 |
| 4 | `consultar_metrica` rechaza `tamano_de_pagina` | Confirmado, también en `students`, `buscar_leads` y `bandeja` → 562 #4 |
| 5 | `tablero_de_deals` sin fecha del próximo contacto y con la primera página de una sola etapa | Confirmado: no existe filtro por etapa → 560 #1 |
| 6 | `norte` y `proyeccion` de la cohorte activa con cualquier periodo | Confirmado, y con otra cohorte el bloque mezcla las dos → 557 #1 |
| 7 | Leads que hacen falta frente al objetivo de leads por día | Son preguntas distintas y la salida no lo explica → 557 #3; el objetivo es un dato sin configurar (fila 20) |
| 8 | El inicio de la cohorte activa sale en el futuro | Es el inicio de clases del SKU vigente, no el de ventas: el nombre engaña → 557 #4 |
| 9 | Agendas por closer distintas según la herramienta | Confirmado: dos criterios sin nombrar → 557 #7 |
| 10 | Agendas pendientes distintas entre el resumen y `pauta_roas` | Confirmado: dos relojes (23:59:59 frente a la hora real) → 557 #8 |
| 11 | Anuncios con el mismo nombre en `pauta_roas` | Son copias en dos campañas con conjuntos homónimos → 560 #12 |
| 12 | `porcentaje_del_total` null en `origen_del_programa` | Confirmado en todo canal con origen (`origen.ts:94`) → 557 #10 |
| 13 | `acuerdo_de_pago` null en toda la cartera | Descartado como bug: la lectura trae la columna; casi nadie lo captura (fila 22) |
| 14 | `utm_content` guarda el conjunto y el envío no tiene hora | Confirmado: el anuncio va en `utm_term` → 560 #13 |
| 15 | La vista de rol conserva la escritura; la de usuario no | Confirmado → decisión 10 del 561 |

## Datos que distorsionan lo que responde el MCP (no son del código)

| # | Qué pasa | Dueño |
|---|---|---|
| 16 | En un programa la mayoría de las citas de noviembre siguen sin resultado, y hay llamadas «agendada» de hace meses (H-ACD-24) | closers y gerencia |
| 17 | La bandeja acumula cientos de llamadas por registrar. Corregido: las «reagenda sin fecha» son unas centenas; lo que pasa de mil es «atención» por `estancado`, que el 560 #4 separa | closers |
| 18 | UTM con macros de Meta sin expandir y valores de campaña con una URL pegada (H-HEC-9, H-MET-27) | pauta |
| 19 | Media no tiene piezas vigentes: las que existen están anuladas (pruebas) (H-ROL-11). Sin piezas no hay guía de Media | media |
| 20 | Ningún programa configuró su objetivo de leads por día: todos tienen el valor por defecto (`editar_programa meta_leads_dia`) | gerencia y pauta |
| 21 | Ninguna cohorte tiene presupuesto de inversión: `plan_inversion` está vacío (`guardar_tramo_de_plan`). Un programa tiene cuentas de Meta en dos monedas y el plan no se convierte | pauta |
| 22 | El acuerdo de pago casi nunca se captura (H-OPE-16, H-ACM-13): decidir con la prueba de necesidad si el campo se sigue pidiendo | gerencia |
| 23 | Comprobantes guardados con enlace temporal de Kapso, que vencen (H-ACM-14): descargar la imagen y subirla en la app con «Cambiar comprobante». El CRM ya los cuenta como «sin comprobante», así que le salen como pendientes al dueño del deal | closers |
| 24 | Un abono probablemente duplicado infla la caja de un mes (H-MET-8) | gerencia |
| 25 | Casi nadie marca citas confirmadas, así que `show_sin_confirmar` repite la asistencia (H-MET-22): usar la marca o retirar la tasa | gerencia |
| 26 | Datos de prueba en producción: leads `.test`, un canal de prueba y una cohorte con fechas lejanas sin deals (H-OPE-17, H-MET-28) | developer |
| 27 | Gasto de WhatsApp sin envíos ni agendas atribuidos carga el ROAS (H-HEC-14) | pauta |
| 28 | La agenda de Calendly de un programa rechaza la consulta de horas: el round robin configurado en el programa (`programs.calendly_event_type`) está inactivo en Calendly (14-dic). Reactivarlo o apuntar el programa a uno activo (el error en español es el 556 #3) | quien administra Calendly |
| 29 | La conexión de Calendly de un closer de un programa tiene el token inválido: `horas_disponibles`, agendar y reagendar fallan en sus deals (re-barrido del 14-dic). El mensaje dice «del programa» aunque el fallo es de ese closer | ese closer, con quien administra Calendly |
| 30 | Un comprobante guardado como enlace `blob:` de WhatsApp Web, que no abre fuera del navegador de quien lo pegó (re-barrido del 14-dic): se suma a la fila 23 | closers |
| 31 | Más datos de prueba en el programa más chico (leads «test»), un correo de contacto con dominio mal escrito y nombres con doble espacio (re-barrido del 14-dic): se suma a la fila 26 | developer |
| 32 | El catálogo de motivos no tiene ninguno activo del tipo que pide «A futuro» (`lib/deals/etapas.ts:153`), así que nadie puede mover un deal a esa etapa, ni en la app ni por el MCP (prueba de escritura del 14-dic): **resuelta el 14-dic:** se crearon dos motivos de esa lista por el catálogo y el PR 345 impide retirar el último activo de una lista que una flecha exige | gerencia |

## Done cuando
- [x] Cada hallazgo de 1 a 15 está confirmado con su reproducción, o descartado aquí con su razón. *(Barrido del 14-dic:
      [`02-hallazgos.md`](../_archivo/auditoria-2026-12-14-mcp/02-hallazgos.md).)*
- [x] Cada hallazgo confirmado del código está corregido con un test que falla sin el arreglo, o tiene ticket propio si es grande.
      *(Todos tienen ticket: 557, 560, 561 y 562.)*
- [ ] Los hallazgos 16 a 28 tienen dueño y fecha fuera del código, y la guía de Media se escribe cuando haya piezas.
- [x] Las guías de `docs/manuales/claude-*.md` dejan de rodear lo que se arregló. *(14-dic: ninguna rodea un fallo; copiadas a quienes hacen el onboarding.)*
