---
id: 532
etapa: mcp
serves: "lib/mcp/cobertura.ts (trinquete TOPE_DE_PENDIENTES_DEL_MCP = 59) · pedido de desarrollo del 9-dic: el MCP cubre todo el scope que debe"
depends: [386]
status: done  # 9-dic: PR #259 mergeado; los clientes conectados antes del deploy se reconectan una vez
---

# 532 · Cobertura del MCP: cada capacidad pendiente se expone o queda fuera con razón

## Por qué
`lib/mcp/cobertura.ts` tiene 59 capacidades `pendiente`: ni expuestas ni declaradas fuera. Mientras sigan así, `capacidades` le
dice a cada persona «todavía solo en la app» y nadie sabe si algún día llegan. «Todo el scope que debe» exige cerrar cada una:
o se expone como acción, o pasa a `fuera` con su razón, y el trinquete baja a 0.

## Decisión (9-dic, desarrollo aprobó la propuesta tal cual)

| Grupo | Capacidades | Propuesta | Razón |
|---|---|---|---|
| Notas de cohorte | [n] | Exponer | Texto de gerencia, sin efecto externo, se pide naturalmente en un chat |
| Plan de inversión diario de Meta (tramos) | [n] | Exponer | El paid trafficker ajusta presupuesto conversando; es dato del CRM, no toca Meta |
| Valores de catálogo (agregar, renombrar, propiedad, desactivar, reactivar, borrar sin uso) | 6 | Exponer | Mantenimiento de gerencia, reversible, sin efecto externo |
| Recursos del programa | [n] | Exponer | Igual que catálogo |
| Media (piezas, personas creadoras, enlaces fijos, tipos) | [n] | Fuera | Media no escribe por MCP (decisión del 7-dic) y el módulo se rediseña con la parrilla (sección 30 del tracker) |
| Integraciones y Meta (vincular, activar, desactivar, sincronizar, probar, conversiones, integración del programa, reprocesar entrega) | [n] | Fuera | Credenciales, efecto externo y verificación visual; raras y de alto impacto |
| Calendly y perfil (membresía, dirección adicional, espacio propio, perfil, identificador comercial, asignación rotativa) | 7 | Fuera | Configuración de una vez por persona, con conexión a terceros |
| Dinero (plataformas y enlaces de pago, SKU del enlace) | 11 | Fuera | Un enlace de pago mal creado cobra mal; se configura mirando la pantalla |
| Programa y fuentes (crear, activar, desactivar programa; fuentes y su mapeo; fuente principal; WhatsApp) | [n] | Fuera | Configuración estructural con validación visual |
| Cédula de una persona (operación) | [n] | Fuera | Decidido en el 517: sin acción MCP por ahora |

Resultado si se aprueba: 13 acciones nuevas, 46 `fuera` con razón y el trinquete en 0.

## Done cuando
- [x] Desarrollo aprueba o corrige la tabla. Aprobada tal cual el 9-dic.
- [x] Las expuestas son acciones con vista previa, su `puede` central y su test de alcance y de aplicación en `tests/mcp-acciones-cobertura.test.ts` (dueño de los cuatro grupos; no cabe en `mcp-acciones-configuracion` porque necesita su propio mundo de datos).
- [x] Las demás pasan a `fuera` con su razón en `cobertura.ts`.
- [x] `TOPE_DE_PENDIENTES_DEL_MCP = 0`.

## Nota de entrega
- `TIPOS_DE_CREADO` suma `valor_de_catalogo` (es un enum de salida del MCP). Los clientes conectados antes de este deploy deben reconectarse una vez para ver el esquema nuevo; los tokens siguen valiendo.
- Las acciones de valores de catálogo solo las ve quien administra lo global con el alcance real de su sesión (`session.user.alcanceLimitado`); `exigirAdministracionGlobal` repite la pregunta en cada escritura.
