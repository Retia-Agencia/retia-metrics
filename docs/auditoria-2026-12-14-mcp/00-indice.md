# Barrido del MCP contra producción, 14-dic-2026

Mani pidió probar todo el MCP del CRM contra producción y dejar la lista de arreglos, antes del onboarding de Claude por rol y de
su salida en enero. Aquí está qué se probó, qué no, qué se encontró y en qué orden se arregla. No hay cifras de negocio ni nombres:
el repo es público.

## Método
- Conexión `retia-crm` del developer contra producción. Cada rol se leyó suplantando a una persona activa (`vista: "usuario:<id>"`):
  gerente, gerente con alcance limitado, gerente y customer success que operan como closer, closer, paid trafficker, customer success
  y media.
- Se probaron las 24 herramientas de `HERRAMIENTAS`, las 64 acciones de `ACCIONES` hasta la vista previa (sola, en `lote` y por
  `seleccion`) y los 3 prompts. De cada herramienta: periodos (atajos, `custom`, `AAAA-MM`), filtros, paginación, valores inválidos,
  paridad y latencia.
- La paridad se comparó con SQL de solo lectura sobre la base y con la herramienta hermana. La latencia y el peso salen de `mcp_llamadas`.
- Ocho agentes por área, más la sesión principal. Nunca se llamó `confirmar_cambio` ni `deshacer_evento`: no se cambió ningún dato.

## Límites (lo que este barrido no prueba)
- «Ver como» bloquea `preparar_accion`, así que las acciones se prepararon como developer. Los permisos de cada acción por rol salen
  de leer el código ([01-matriz.md](01-matriz.md) §3), no de ejecutarlas como ese rol.
- La paridad con la pantalla se verificó por SQL y por la herramienta hermana, no abriendo la app (el navegador no tenía sesión).
- Sin datos en producción para probar el camino feliz de: reemplazar, desactivar y borrar recursos; `asignar_compra`; `cambiar_sku`
  sobre una cortesía; `completar_agendada`; `marcar_novedad_vista`; reagendar o descartar una cita futura de Calendly.
- Algunas pruebas de seguridad (una sentencia de borrado en `consultar_datos`, leer `mcp_tokens`) las bloqueó el control de permisos
  de la sesión antes de llegar al MCP: no se verificaron.
- `n/p` en la matriz es «no probado», sobre todo el gerente en varias herramientas.

## Resultado
145 hallazgos: 5 de severidad alta, unos 70 media y unos 70 baja. 12 son de datos y no de código. Unos 30 son la misma falla
repetida en muchas herramientas, y se arreglan una sola vez en el centro (562). 22 de pulido quedan en [02-hallazgos.md](02-hallazgos.md)
§ «No se hace», con su reproducción, como plus para cuando todo lo demás esté cerrado (Mani, 14-dic). Lo que ya funciona bien,
también ahí, sirve de prueba de regresión.

## Tickets y orden

Las fases, el protocolo de cada PR y el cierre están en [03-plan-de-ataque.md](03-plan-de-ataque.md).

| Fase | Ticket | Qué es | Riesgo de efecto colateral |
|---|---|---|---|
| 0 | [561](../_archivo/tasks/561-decisiones-de-producto-del-mcp.md) | Diez decisiones de producto, sin código | Ninguno: es lo que evita los demás riesgos |
| 1 | [556](../_archivo/tasks/556-lo-que-rompe-un-flujo-del-mcp.md) | Lo urgente: búsqueda que mezcla personas, pauta con «Error interno», Calendly de un programa, tasas nuevas presentadas como completas, comisión visible para pauta | Medio: la búsqueda la comparten 6 archivos de la app |
| 2 | [562](../_archivo/tasks/562-cimientos-del-mcp.md) | Cimientos: errores, negaciones, periodo, paginación, filtros, llave de lote, dinero en la vista previa y visibilidad por rol, con guardianes que recorren el registro | Medio: toca el centro del MCP; lo cubren sus propios guardianes |
| 3 | [558](../_archivo/tasks/558-escrituras-que-dejan-datos-incoherentes.md) | Reglas de escritura en `lib/` (abonos, líneas, motivos, catálogos) | El más alto: cambia lo que la app permite |
| 3 y 4 | [560](../_archivo/tasks/560-lecturas-del-mcp.md) | Lecturas: tablero, bandeja, students, cartera, cruces con la pauta | Medio: comparte consultas con sus pantallas; una migración de vistas |
| 4 | [557](../_archivo/tasks/557-cifras-del-hub-que-se-malinterpretan.md) | Cifras del Hub y de pauta que se malinterpretan | Medio-alto: puede cambiar una cifra que gerencia ya ve |
| 5 | [559](../_archivo/tasks/559-textos-del-mcp.md) | Textos propios de cada acción: vistas previas, rechazos e índice | Bajo: no cambia datos ni cifras |
| — | [550](../_archivo/tasks/550-mcp-mas-rapido-y-liviano.md) | Rendimiento: la medida del 14-dic y tres costos nuevos | Bajo |
| — | [555](../tasks/555-huecos-del-mcp-del-onboarding.md) | Los 15 huecos del onboarding (confirmados o descartados) y 13 problemas de datos con dueño | Fuera del código |

## Archivos
- [01-matriz.md](01-matriz.md): herramienta × rol, qué se probó por herramienta (con latencia y peso), acción × rol y prompts.
- [02-hallazgos.md](02-hallazgos.md): cada hallazgo con su reproducción, agrupado por ticket, más «No se hace» y «Confirmado que funciona».
- [03-plan-de-ataque.md](03-plan-de-ataque.md): fases, protocolo de cada PR, decisiones y ADR, cómo crece el MCP y cierre.
