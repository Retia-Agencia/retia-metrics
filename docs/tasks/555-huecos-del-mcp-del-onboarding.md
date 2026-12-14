---
id: 555
etapa: mcp
serves: "ADR 0119 puntos 1 y 16: que cada rol responda sus preguntas de todos los días por el MCP sin rodeos ni cifras que se malinterpreten"
depends: []
status: todo  # 14-dic: la sesión que audita todo el MCP confirma, amplía o descarta cada hallazgo
pedido_por: "Mani, 14-dic: «Los huecos encontrados anótalos para atacarlos»"
usuarios: "gerencia, closers, pauta y customer success que usan las guías de docs/manuales/claude-*.md"
pantalla: "ninguna nueva"
medida_de_uso: "`mcp_llamadas` por herramienta en los 10 días siguientes al onboarding: errores y llamadas repetidas para rodear un hueco"
---

# 555 · Los huecos que dejó la prueba de las guías de onboarding

El 14-dic, para escribir las guías de `docs/manuales/claude-*.md`, se corrieron contra producción los casos de uso de cada
rol, suplantando a una persona activa de cada uno (`vista: usuario:<id>`). Las guías ya rodean estos huecos; aquí quedan
para arreglarlos. No se repite lo que cerró el 554. Sin cifras ni nombres: el repo es público.

## Hallazgos

**El MCP no responde la pregunta directa**

| # | Qué pasa | Quién lo sufre |
|---|---|---|
| 1 | `mis_cifras` devuelve `comparacion: null` con `este_mes` y con `mes_pasado`: el agente hace dos llamadas y compara él | closer |
| 2 | `students` no trae la fecha del primer pago ni ordena por ella (`orden` acepta correo, nombre y saldo): priorizar onboardings por antigüedad exige `consultar_datos` sobre `deals` y `abonos` | customer success |
| 3 | `consultar_hechos` no agrupa el hecho agenda por `campana` («campana no existe para agenda»): el embudo por campaña solo sale de `pauta_roas` | gerencia, pauta |
| 4 | `consultar_metrica` rechaza `tamano_de_pagina` («Unrecognized key»): cada lista trae 50 filas con datos personales aunque se pida un conteo | gerencia |
| 5 | `tablero_de_deals` no muestra la fecha del próximo contacto (solo `ultima_actividad`) y la primera página se llena con una sola etapa: «qué se me está cayendo» exige abrir ficha por ficha. Por confirmar si existe un filtro por etapa que no se usó | closer |

**Cifras que se malinterpretan**

| # | Qué pasa | Quién lo sufre |
|---|---|---|
| 6 | `resumen_del_hub` con un periodo pasado devuelve `norte` y `proyeccion` de la cohorte activa al día de hoy, idénticos a los del mes en curso, y `filtros_aplicados` no lo dice | gerencia |
| 7 | En el mismo resumen, los leads que hacen falta por día hábil y el objetivo de leads por día difieren mucho y la salida no explica por qué | gerencia, pauta |
| 8 | El inicio de la cohorte activa sale con una fecha futura: revisar qué cohorte toma como activa | gerencia |
| 9 | El reparto de agendas por closer difiere entre el desglose por responsable (`consultar_metrica`) y la vista `citas` por dueño del deal. Son dos criterios: la salida debe decir cuál usa | gerencia |
| 10 | Las agendas pendientes que vuelven parcial el ROAS no coinciden entre `resumen_del_hub` y `pauta_roas` en el mismo periodo | pauta |
| 11 | `pauta_roas` lista anuncios distintos con el mismo nombre sin nada que los distinga (falta el id o el conjunto al lado) | pauta |
| 12 | `origen_del_programa` trae `porcentaje_del_total` en null en la mayoría de las filas | pauta |
| 13 | `acuerdo_de_pago` sale null en todas las filas de `cartera_vencida`, también con saldo vencido: confirmar si nadie lo llena o si la lectura no lo trae | gerencia, customer success |

**Exploración libre**

| # | Qué pasa |
|---|---|
| 14 | En `mcp_lectura.envios`, `utm_content` guarda el conjunto y no el anuncio, y el envío solo tiene día, sin hora: por SQL no se llega al anuncio y «agendó en menos de 24 horas» se aproxima con «el mismo día o el siguiente» |
| 15 | Con `vista: "closer"` (un rol), `capacidades` lista acciones; con `vista: "usuario:<id>"`, las vacía y `preparar_accion` se rechaza. `docs/mcp.md` §3 documenta lo segundo: confirmar que lo primero es intencional |

**Datos que distorsionan lo que responde el MCP (no son del código)**

| # | Qué pasa | Dueño |
|---|---|---|
| 16 | En un programa, la mayoría de las citas de noviembre siguen sin resultado: las tasas por closer no son confiables | closers y gerencia |
| 17 | La bandeja de un closer acumula cientos de llamadas por registrar de septiembre y octubre, y más de mil «reagenda sin fecha» | closers |
| 18 | Hay UTM con macros de Meta sin expandir (`{{campaign.name}}`, `{{adset.name}}`): la plantilla de URL de algunos anuncios está rota | pauta |
| 19 | Ningún programa tiene piezas cargadas en Media: `contenido_de_media` no tiene nada que mostrar, y por eso Media no tiene guía | media |

## Done cuando
- [ ] Cada hallazgo de 1 a 15 está confirmado con su reproducción, o descartado aquí con su razón.
- [ ] Cada hallazgo confirmado del código está corregido con un test que falla sin el arreglo, o tiene ticket propio si es grande.
- [ ] Los hallazgos 16 a 19 tienen dueño y fecha fuera del código, y la guía de Media se escribe cuando haya piezas.
- [ ] Las guías de `docs/manuales/claude-*.md` dejan de rodear lo que se arregló.
