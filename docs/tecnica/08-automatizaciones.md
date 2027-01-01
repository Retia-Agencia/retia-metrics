# Automatizaciones

Las automatizaciones son los trabajos que corren sin que nadie los pida: tareas programadas y avisos por WhatsApp.

## Tareas programadas

Una tarea programada, o cron, es una ruta del CRM que un reloj llama a una hora fija. Vercel dispara nueve, definidas en [`vercel.json`](../../vercel.json) en hora UTC. La base de datos dispara una más.

| Hora de Bogotá | Ruta | Qué hace | Cómo saber si falló |
|---|---|---|---|
| 2:00 a. m. | `/api/cron/retencion` | Borra registros técnicos viejos, según la [tabla de retención](./04-datos.md#retención) | Registros de Vercel |
| 3:00 a. m. | `/api/cron/mcp-retencion` | Borra el registro de llamadas al MCP de más de 90 días | Registros de Vercel |
| 4:00 a. m. | `/api/cron/comprobantes` | Copia comprobantes a Google Drive y limpia subidas a medias | Faltan archivos recientes en la unidad compartida |
| 6:00 a. m. | `/api/cron/pauta` | Lee la TRM, trae campañas y los últimos 7 días de gasto de Meta, y compara el total con el CRM | La fecha de sincronización en Hub, pestaña Pauta. El descuadre solo sale en la respuesta de la tarea |
| 6:30 a. m. | `/api/cron/proyeccion-roas` | Guarda la proyección del día de cada programa activo | Falta el día en la serie de proyección |
| 7:00 a. m. | `/api/cron/grain` | Reintenta el texto de las llamadas que tienen enlace y no tienen transcripción | Llamadas viejas sin transcripción |
| 8:00 a. m. | `/api/cron/calendly` | Relaciona envíos con citas que quedaron sueltas | Citas sueltas de más de un día en Ajustes, Conexión de formularios |
| Cada 5 minutos | `/api/cron/transcripciones` | Avanza la cola de transcripción y las portadas de videos | Media, Guiones muestra el motivo |
| Cada 5 minutos | `/api/cron/cruces` | Busca qué guion se dijo en el material crudo | El estado del cruce en la grabación. Sin la llave de Groq, no hace nada |
| Cada 5 minutos, desde la base | `/api/cron/meta-capi` | Envía ventas y asistencias a Meta | Programa, Integraciones: eventos fallidos |

La última usa `pg_cron`, una extensión de PostgreSQL que programa trabajos. Por eso no aparece en Vercel: se revisa en la tabla `cron.job` de la base.

Todas exigen el secreto de tareas y se cortan a los 300 segundos. Vercel no reintenta una corrida fallida: lo pendiente se retoma en la siguiente.

## Nadie vigila el CRM solo

No hay alertas técnicas automáticas. Si el CRM se cae o un formulario deja de enviar, nadie recibe un aviso: alguien tiene que abrir la pantalla.

| Qué puede fallar | Dónde se ve |
|---|---|
| El CRM no responde | Solo al intentar abrirlo |
| Un formulario dejó de enviar, envíos con error o sin calificación, traza de pauta rota | Ajustes, Conexión de formularios |
| Cuenta de Calendly que no corresponde a ningún closer | Mi espacio, Salud |
| Compras de Hotmart sin emparejar | Inbox |
| Eventos a Meta fallidos | Programa, Integraciones |
| El gasto del CRM no coincide con el de Meta | En ninguna pantalla: solo el conteo que responde `/api/cron/pauta` y la consulta de datos del MCP (`cuadres_pauta`) |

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
