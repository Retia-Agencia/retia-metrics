# Automatizaciones

Las automatizaciones son los trabajos que corren sin que nadie los pida: tareas programadas, alertas técnicas y avisos por WhatsApp.

## Tareas programadas

Una tarea programada, o cron, es una ruta del CRM que un reloj llama a una hora fija. Vercel dispara nueve, definidas en [`vercel.json`](../../vercel.json) en hora UTC. La base de datos dispara una más.

| Hora de Bogotá | Ruta | Qué hace | Cómo saber si falló |
|---|---|---|---|
| 2:00 a. m. | `/api/cron/retencion` | Borra registros técnicos viejos, según la [tabla de retención](./04-datos.md#retención) | Registros de Vercel |
| 3:00 a. m. | `/api/cron/mcp-retencion` | Borra el registro de llamadas al MCP de más de 90 días | Registros de Vercel |
| 4:00 a. m. | `/api/cron/comprobantes` | Copia comprobantes a Google Drive y limpia subidas a medias | Faltan archivos recientes en la unidad compartida |
| 6:00 a. m. | `/api/cron/pauta` | Lee la TRM, trae campañas y los últimos 7 días de gasto de Meta, y compara el total con el CRM | La fecha de sincronización en Hub, pestaña Pauta; alerta de descuadre |
| 6:30 a. m. | `/api/cron/proyeccion-roas` | Guarda la proyección del día de cada programa activo | Falta el día en la serie de proyección |
| 7:00 a. m. | `/api/cron/grain` | Reintenta el texto de las llamadas que tienen enlace y no tienen transcripción | Llamadas viejas sin transcripción |
| 8:00 a. m. | `/api/cron/calendly` | Relaciona envíos con citas que quedaron sueltas | Citas sueltas de más de un día en Ajustes, Conexión de formularios |
| Cada 5 minutos | `/api/cron/transcripciones` | Avanza la cola de transcripción y las portadas de videos | Media, Guiones muestra el motivo |
| Cada 5 minutos | `/api/cron/cruces` | Busca qué guion se dijo en el material crudo | El estado del cruce en la grabación. Sin la llave de Groq, no hace nada |
| Cada 5 minutos, desde la base | `/api/cron/meta-capi` | Envía ventas y asistencias a Meta | Alerta «eventos a Meta atascados» |

La última usa `pg_cron`, una extensión de PostgreSQL que programa trabajos. Por eso no aparece en Vercel: se revisa en la tabla `cron.job` de la base.

Todas exigen el secreto de tareas y se cortan a los 300 segundos. Vercel no reintenta una corrida fallida: lo pendiente se retoma en la siguiente.

## Alertas técnicas

Una alerta técnica avisa que algo dejó de funcionar o que un dato no cuadra. El CRM las calcula cuando Juanito pregunta, cada 5 minutos, y Juanito las entrega por WhatsApp.

| Alerta | Severidad | Cuándo aparece |
|---|---|---|
| Fuente silenciosa | Crítica | Un formulario activo dejó de enviar más tiempo del normal para él |
| Sin envíos en todo el CRM | Crítica | Ningún formulario recibe envíos durante más de 3 horas, a cualquier hora del día |
| Envíos con error | Crítica | Hay envíos guardados que no se pudieron procesar |
| Anfitrión de Calendly sin closer | Crítica | La cuenta que recibe citas no corresponde a ninguna persona del CRM |
| Pauta descuadrada | Crítica | El gasto del CRM no coincide con el de Meta |
| Pagos sin emparejar | Crítica | Hay compras de Hotmart que no se pudieron relacionar |
| Eventos a Meta atascados | Crítica | Un evento falló 3 veces, lleva más de una hora sin salir o venció esta semana |
| Envíos completos sin calificación | Aviso | Un formulario que calificaba dejó de hacerlo |
| Traza de pauta rota | Aviso | Llegan leads pagados sin el identificador del anuncio |

La definición de cada una está en [`lib/alertas/registro.ts`](../../lib/alertas/registro.ts). Una alerta desaparece sola cuando se corrige su causa.

## Avisos por WhatsApp

Los avisos los entrega Juanito, un bot de WhatsApp externo. El CRM decide a quién, cuándo y con qué texto; Juanito pregunta, envía y confirma.

| Aviso | Quién lo recibe | Cuándo |
|---|---|---|
| Reporte de pauta | Los grupos configurados | A las horas configuradas, de lunes a viernes |
| Cierre de ventas | El grupo de cada programa | 7:30 a. m. en días hábiles, con lo del día anterior. El lunes incluye el fin de semana |
| Agenda nueva | Los closers | En el minuto siguiente a la reserva |
| Cita sin resultado | El closer de la cita | Al terminar la hora de la cita |
| Resumen de citas sin resultado | Gerencia | 9:00 a. m., de lunes a viernes |
| Registros pendientes | Cada closer | Una o dos ventanas al día |
| Estudiante nuevo | Customer Success | Pocos minutos después de la venta |
| Alertas técnicas | El grupo técnico | Cada 5 minutos, si hay |
| Cierre técnico | El grupo técnico | 9:00 p. m. |

Días hábiles son de lunes a viernes; los festivos cuentan como hábiles. Los horarios que dependen de Juanito salen de la [guía de operación](../operations.md): el CRM no puede comprobar a qué hora preguntó.

### Qué pasa si Juanito se cae

El CRM guarda lo que debe avisar, pero cada aviso tiene una ventana. Si Juanito vuelve dentro de ella, el aviso sale tarde; si no, se pierde como mensaje y el dato sigue en el CRM.

| Aviso | Ventana |
|---|---|
| Agenda nueva | 30 minutos |
| Cita sin resultado | 30 minutos |
| Estudiante nuevo | 48 horas |

## Lo que cambia solo dentro del CRM

Algunos cambios ocurren como consecuencia de otro, sin tarea programada.

- Un envío de formulario crea el lead y el deal, o actualiza los que existen.
- Una cita nueva pasa el deal a Agendado y le asigna como dueño al anfitrión de la cita, si es una persona del equipo del programa.
- Marcar que la persona asistió pasa el deal a Atendido.
- El primer pago pasa el deal a Ganado Pago Parcial. El que salda la deuda lo pasa a Ganado Pagado Completo.
- Una venta prepara el aviso de estudiante nuevo y el evento para Meta.

## Comprobar que todo corre

**Antes de empezar:** necesitas el rol Gerencia o Desarrollo, y acceso a Vercel para el último paso.

1. Entra a Ajustes, Conexión de formularios. Revisa que no haya fuentes en rojo ni envíos con error.
2. Entra al Hub, pestaña Pauta. Revisa que la sincronización sea de hoy.
3. Entra a Media, Guiones. Revisa que la cola no muestre un motivo de detención.
4. En Vercel, abre Cron Jobs y revisa la última ejecución de cada tarea.

Si los cuatro están bien, las automatizaciones están corriendo.

## Ver también

- [API, webhooks y MCP](./06-api-webhooks-mcp.md)
- [Operación: diagnóstico](./09-operacion.md#diagnosticar-un-problema)
- [Decisión: el CRM decide los avisos y Juanito los entrega](../adr/0114-el-crm-decide-los-avisos-y-juanito-los-entrega.md)
- [Decisión: un solo contrato de alertas](../adr/0130-toda-alerta-tecnica-sale-por-un-solo-contrato.md)
