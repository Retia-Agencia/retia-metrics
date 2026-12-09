---
id: 528
etapa: mcp
serves: "restricciones.md (escala real, diseña para diez veces) · docs/mcp.md §4 regla 7 (listas largas se paginan en SQL) · pedido de Mani del 9-dic: todo el equipo usará el MCP y no puede estar hecho a fuerza bruta"
depends: [526]
status: todo
---

# 528 · Las lecturas del MCP sin fuerza bruta: el Hub y las listas a la escala del equipo

> Pedido de Mani, 9-dic, tras el brief «Estado del MCP del CRM de Retia»: todo el equipo de Retia empieza a usar el MCP; tiene que
> ser un sistema que aguante, no uno armado a fuerza bruta.

## Por qué
Medido en producción (`mcp_llamadas`, últimos 30 días al 9-dic, solo lectura):

| Herramienta | Mediana | p95 | Consultas SQL por llamada |
|---|---|---|---|
| `resumen_del_hub` | 0,9 s | 6,8 s | mediana 207, máx. 470 |
| `ficha_de_deal` | 1,5 s | 2,8 s | 73 |
| `tablero_de_deals` | 0,7 s | 2,0 s | 27 |

Además, cuatro listas se arman completas y se cortan en memoria: `students` (`lib/mcp/herramientas/students.ts:53`),
`cartera_vencida` (`decisiones.ts:74`), `bandeja` (`operacion.ts:312`) y `consultar_hechos` agrupado por SKU (`hechos.ts:163`).
Cada página relee todo el programa. Hoy son pocos usuarios; con el equipo completo la carga es personas × páginas × llamadas, y
cada llamada del Hub ocupa una de las 5 conexiones del pool de su instancia durante segundos.

## Alcance
1. **Medir antes de tocar.** Desglosar las consultas de `resumen_del_hub` por cargador (el contador de `conContadorDeConsultas`)
   con la base de `npm run seed:recorrido`. Separar las que comparte con la pantalla Hub (`armarVistaDelDashboard`, territorio
   del 526 fase 2) de las propias del MCP (`cargarPautaSemanal`, `vistaDeEscalera`, `leerProyeccion`,
   `leerCumplimientoDeCohorte`, `calcularProyeccionDeRoas`). Lo compartido se arregla una vez en la función común: beneficia a la
   pantalla y al MCP, y se anota en el 526.
2. **Quitar repetidas y N+1.** Ninguna consulta idéntica dentro de una llamada; lo que hoy se pide por SKU, cohorte o semana en un
   bucle pasa a una consulta agrupada.
3. **Paginar en SQL** las cuatro listas: la función compartida de `lib/` recibe `limite`/`offset` y devuelve el total con un
   `COUNT`; la bandeja, por sección. La pantalla conserva su comportamiento.
4. **Guardián.** Un tope de consultas por herramienta en un test (como el tope por ruta del 526), fijado con lo medido después del
   arreglo, para que no vuelva a crecer.

## Fuera
Cambiar la definición de cualquier cifra: la paridad con el Hub (`tests/mcp-hechos-paridad.test.ts`) no se toca. Caché entre
peticiones.

## Done cuando
- [ ] Desglose de consultas de `resumen_del_hub` por cargador anotado aquí, antes y después.
- [ ] `resumen_del_hub` sin consultas idénticas y con el tope del guardián fijado con lo medido.
- [ ] `students`, `cartera_vencida`, `bandeja` y `consultar_hechos` por SKU paginan en SQL; sus tests de paginación siguen verdes.
- [ ] Paridad con el Hub verde en el CI.
- [ ] Una semana después del merge, p95 de `resumen_del_hub` en producción medido y anotado aquí.
