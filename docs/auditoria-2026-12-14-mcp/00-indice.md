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
145 hallazgos: 5 de severidad alta, unos 70 media y unos 70 baja. 12 son de datos y no de código. Al reagrupar, Mani decidió no
implementar 24 de pulido (y una mitad de otro): están en [02-hallazgos.md](02-hallazgos.md) § «No se hace», con su reproducción, por
si el uso medido los pide. Lo que ya funciona bien, también ahí, sirve de prueba de regresión.

## Tickets y orden

| Orden | Ticket | Qué es | Riesgo de efecto colateral |
|---|---|---|---|
| 1 | [556](../tasks/556-lo-que-rompe-un-flujo-del-mcp.md) | Lo urgente: búsqueda que mezcla personas, pauta con «Error interno», Calendly de un programa, tasas nuevas presentadas como completas, comisión visible para pauta | Medio: la búsqueda la comparten 6 archivos de la app |
| 1 | [561](../tasks/561-decisiones-de-producto-del-mcp.md) | Diez decisiones de producto, sin código. En paralelo con el 556 | Ninguno: es lo que evita los demás riesgos |
| 2 | [558](../tasks/558-escrituras-que-dejan-datos-incoherentes.md) | Reglas de escritura en `lib/` (lotes, abonos, líneas, motivos, catálogos) | El más alto: cambia lo que la app permite |
| 2 | [560](../tasks/560-lecturas-del-mcp.md) | Lecturas: tablero, bandeja, students, cartera, cruces con la pauta | Medio: tablero y bandeja comparten consultas con sus pantallas; una migración de vistas |
| 3 | [557](../tasks/557-cifras-del-hub-que-se-malinterpretan.md) | Cifras del Hub y de pauta que se malinterpretan | Medio-alto: puede cambiar una cifra que gerencia ya ve |
| 4 | [559](../tasks/559-textos-del-mcp.md) | Textos: vistas previas, errores, índice y prompts | Bajo: no cambia datos ni cifras; va al final porque describe lo anterior |
| — | [550](../tasks/550-mcp-mas-rapido-y-liviano.md) | Rendimiento: la medida del 14-dic y tres costos nuevos | Bajo |
| — | [555](../tasks/555-huecos-del-mcp-del-onboarding.md) | Los 15 huecos del onboarding (confirmados o descartados) y 13 problemas de datos con dueño | Fuera del código |

Los de un mismo número pueden ir en paralelo porque no tocan los mismos archivos. El 557 y la parte B del 560 tocan la salida de
`pauta_roas`: van uno detrás del otro.

## Cómo se evita que un arreglo abra otro hueco
1. **Decidir antes de codificar.** El 558 y el 560 dependen del 561: una regla más estricta puede bloquear un uso legítimo (un pago
   posfechado, una venta sin cobro).
2. **Cada regla en la función compartida de `lib/`**, nunca solo en el MCP. Así la app y el MCP no se separan. Por eso cada PR que
   toque una función compartida abre la pantalla que la usa y pasa el CI completo, con sus guardianes de etapas, vigencia, consultas,
   programa y cobertura del MCP.
3. **Cuadre antes y después** del mismo programa y periodo en todo cambio que toque una cifra del Hub, como hizo el 550 con el ROAS.
4. **Re-barrido tras cada merge:** se repiten contra producción las reproducciones del ticket y la lista «Confirmado que funciona».
5. **Revisión adversarial de Codex** en lo que toca dinero o permisos: 556 punto 5, 558 y lo que salga del 561.

## Archivos
- [01-matriz.md](01-matriz.md): herramienta × rol, qué se probó por herramienta (con latencia y peso), acción × rol y prompts.
- [02-hallazgos.md](02-hallazgos.md): cada hallazgo con su reproducción, agrupado por ticket, más «No se hace» y «Confirmado que funciona».
