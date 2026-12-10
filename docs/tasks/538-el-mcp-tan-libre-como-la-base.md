---
id: 538
etapa: mcp
serves: "ADR 0129 (el MCP es una puerta total) · ADR 0135 (SQL de solo lectura) · gerencia no depende del developer para cosas puntuales"
depends: []
status: todo  # 10-dic: Mani decide probar las dos alternativas y comparar; D1 a D3 se responden antes de escribir con SQL
pedido_por: "Mani, 10-dic: «quiero que el MCP se sienta así, muy flexible como si se tuviera un token de acceso directo a la base de datos» y «tratar ambas alternativas a ver qué tal quedan»"
usuarios: "A: todos los roles (23 usuarios activos). B: 6 gerentes; 2 usaron el MCP en los últimos 30 días"
pantalla: "ninguna: se usa desde la IA de cada persona; cada cambio se ve en la ficha del deal y en el historial"
medida_de_uso: "`mcp_llamadas` por herramienta y rol, y `change_log` por origen"
---

# 538 · Consultar y corregir el CRM con la libertad de una conexión directa

## Por qué
El 10-dic quitar una cita duplicada tomó dos cambios por un camino alterno: el MCP no anula una cita de Calendly con deal
(`lib/deals/llamadas.ts:79`). Con una conexión a la base era una línea. Se construyen **las dos alternativas** y se comparan.

## Qué hay hoy (medido en producción el 10-dic)

| | MCP | Llave directa a la base |
|---|---|---|
| Leer | 22 consultas y SQL libre sobre 9 vistas (gerencia, pauta y developer) | las 76 tablas |
| Escribir | 64 acciones; solo 4 se deshacen | cualquier fila |
| Reglas del negocio | todas: viven en el código | solo llaves, únicos y checks: 0 triggers, 0 políticas |
| Rastro | `change_log` con la persona | ninguno |
| Secretos | no los alcanza | los lee (`sources.secreto_webhook`, `integraciones.secretos`) |

Gerencia, 30 días: 1.455 llamadas, 89 de SQL libre, 9 cambios. Fallan `consultar_hechos` (27 de 117) y `consultar_metrica` (15 de 80).

## Paso 1 · Base común: un registro por columna
Cada columna de las 76 tablas se clasifica una vez: **libre**, **con regla** (etapa, dueño, SKU, abonos, vigencia, resultado de una
cita: dice qué acción usar) o **secreta**. De ahí salen los permisos en la base, los errores del MCP y el glosario del skill, sin
copiar reglas entre A y B. El rastro de toda escritura por SQL lo pone un trigger, para que no dependa de la IA.

## Paso 2 · Alternativa A: SQL dentro del MCP, para todos los roles
1. **Sin más límite que el rol:** cada persona lee y escribe todo lo que su rol alcanza en la app (un closer, lo suyo). El alcance
   lo impone la base por fila, como en el ADR 0135. Amplía ese ADR, que hoy deja por fuera a closer y customer success.
2. **Escribir:** una sentencia por vez en una transacción. Muestra las filas antes y después; al confirmar aplica solo si nada cambió.
3. **Cubre todo:** se revisan las 22 consultas, las 64 acciones y las 69 funciones que `lib/mcp/cobertura.ts` deja fuera. Por defecto
   se abren. Quedan fuera las 19 de identidad y credenciales (usuarios, roles, tokens, suplantación); las otras 50 se abren o dicen
   qué lo impide, como subir un archivo.

| Ya encontrado | Qué no deja | Veredicto |
|---|---|---|
| `anular_llamada` | anular una cita de Calendly con deal (ADR 0117) | abrir para duplicadas; la huella evita que el webhook la recree |
| `anular_deal`, `anular_abono`, `anular_llamada` | deshacer la anulación | abrir (D2) |
| `consultar_datos` | leer SKU, líneas, cohortes, objetivos, historial de etapas y `change_log` | abrir |
| `consultar_hechos`, `consultar_metrica` | responder a la primera | corregir sus errores antes de agregar nada |
| Enlaces de pago y configuración del programa (22) | cambiarlos desde la IA (decisión del 532) | abrir, con vista previa |

## Paso 3 · Alternativa B: llave propia y skill, para gerencia
1. **Llave:** un usuario de base por gerente, con vencimiento, sin migraciones ni secretos, que se apaga al desactivar a la persona.
   Vive en un archivo de su computador; el skill la usa sin imprimirla. Pide una excepción nombrada en `restricciones.md#secretos`.
2. **Skill:** dónde está la llave, cómo se estructura la base, glosario y definiciones de métricas, convenciones (correo, Bogotá,
   moneda, anular en vez de borrar), el ciclo mostrar, confirmar y ejecutar, y cuándo acudir al developer.
3. **Riesgo que se prueba:** aquí las reglas las pone el skill, no la base. Anular un abono por SQL deja el deal en Ganado y el Hub
   sigue contando la venta (la recalcula `anularAbono`). El skill manda esas columnas a la acción del MCP; se mide si la IA lo cumple.
4. **Primero en `retia_local`** con el developer; después dos gerentes en producción.

## Paso 4 · La regla que mantiene todo al día
«Un cambio que agrega o modifica una capacidad, tabla, columna o regla actualiza el MCP y el skill en el mismo PR.» Entra a `AGENTS.md`
junto con su guardián. Hoy `tests/mcp-cobertura-guardian.test.ts` ya falla con una función de la app sin clasificar; se extiende a
columnas sin clasificar y a un skill distinto del registro. Lo que cambia en el CRM (programas, SKU, motivos) se lee en vivo.

## Paso 5 · Comparar con los mismos diez casos reales
Cinco consultas y cinco correcciones, con dos gerentes. Se mide: casos resueltos sin el developer, cifras que no cuadran con el Hub,
datos que quedan inconsistentes, tiempo por caso y cambios sin rastro. Gana una, o quedan las dos con su uso escrito.

## Decisiones antes de escribir con SQL
- **D1.** ¿Se pueden borrar filas? Recomendado: no; se anula (ADR 0026).
- **D2.** ¿Se puede deshacer una anulación? Recomendado: sí, con motivo y rastro. Hoy nadie puede, ni en la app.
- **D3.** ¿La llave de gerencia lee secretos? Recomendado: no; no sirven para consultar ni corregir datos.

## Done cuando
- [ ] D1 a D3 respondidas, en un ADR que enmiende el 0042, el 0129 y el 0135.
- [ ] Registro por columna, y la tabla del paso 2 completa con un veredicto por herramienta.
- [ ] Contra Postgres real, A y B no migran, no leen secretos y dejan rastro; A tampoco sale de su rol ni toca columnas con regla.
- [ ] La regla del paso 4 está en `AGENTS.md` y su guardián falla con una columna sin clasificar.
- [ ] Los diez casos corridos en A y en B, con el resultado aquí y la decisión de Mani.
