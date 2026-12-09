# 0152: Las listas de operación del MCP paginan sobre la misma lectura de su pantalla

- **Estado:** aceptado, 9-dic-2026 (sesión del MCP, cierre del ticket 528 con el pedido de Mani de dejar el MCP armado
  para todo el equipo).
- **Confirma:** restricción `definicion-unica` y `escala-real`; ADR 0150 (la puerta de una acción MCP es la de su
  pantalla), aplicado aquí a la lectura.

## Contexto

El ticket 528 pedía que `students`, `cartera_vencida` y `bandeja` paginaran en SQL, como ya hace `consultar_hechos`. Las
tres arman la lista completa con la misma función que su pantalla (`cargarDatosDeStudents`, `carteraVencida`,
`bandejaParaActor`) y el MCP la corta por página.

Quién entra en cada lista y en qué orden lo deciden reglas que viven en TypeScript: el saldo de cada línea
(`saldosDeLineas`, `esLineaVendida`), la fecha efectiva de pago de la cartera (`fechaEfectivaDePago`) y la cascada de
motivos de atención de la bandeja (`diasHabilesEntre`, días hábiles sin festivos). Paginar en SQL exige reescribir esas
reglas en SQL. Si solo el MCP lo hace, la misma pregunta («¿quién debe?», «¿qué tengo pendiente?») tendría dos
definiciones, y un día la pantalla y el MCP darían listas distintas.

Medido el 9-dic en producción, programa más grande (Comunicarte):

| Lista | Filas que arma hoy | Con 10 veces más | Consultas por llamada |
|---|---|---|---|
| `students` | ~75 deals con venta | ~750 | 13, fijas |
| `cartera_vencida` | ~15 deals con saldo | ~150 | 9, fijas |
| `bandeja` | ~2.000 filas de atención (2.180 deals abiertos) | ~20.000 | 23, fijas |

El número de consultas no crece con los deals, los ciclos ni los closers: lo fija
`tests/consultas-por-herramienta-mcp.test.ts`, con el mismo costo con 4 y con 8 de todo.

## Decisión

1. **Las tres listas del MCP leen con la función de su pantalla y paginan el resultado en memoria.** No existe una
   versión SQL propia del MCP para ninguna de ellas. La pantalla y el MCP dan siempre la misma lista y el mismo orden.
2. **El techo es el de la pantalla, no el del MCP.** Si la bandeja pasa de ~10.000 filas de atención en un programa,
   también la pantalla se vuelve lenta. Por eso el arreglo va en la lectura compartida, nunca en un atajo del MCP.
3. **Camino de mejora, cuando la medición lo pida:** llevar a SQL, en una sola definición que lean la pantalla y el MCP,
   primero el motivo de atención de la bandeja y después el saldo por línea. Cada paso conserva el test de paridad de la
   pantalla y baja el tope del guardián.
4. **Disparador para revisarlo:** que la bandeja de un programa pase de 10.000 filas de atención, o que el p95 de
   `bandeja` en producción pase de 3 s. Hasta entonces no se toca.

## Consecuencias

- Hay un solo lugar donde cambian las reglas de saldo, de cartera y de atención, y el MCP lo hereda sin código propio.
- Cada página relee la lista completa. Con los tamaños medidos, eso son a lo sumo unos miles de filas por llamada. El
  guardián mide consultas, no filas: el disparador del punto 4 cubre ese hueco.
- Los comentarios `ponytail:` de `lib/mcp/herramientas/students.ts` y `operacion.ts` marcan este mismo techo.
