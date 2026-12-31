# Pendientes y fallas

Esta página lista lo que falta construir y lo que falla o tiene límites hoy, separado de lo que ya existe.

El estado viene del encabezado de cada ticket al 30 de diciembre de 2026. Un ticket es un archivo en `docs/tasks/` con el problema, el alcance y cuándo se da por terminado.

| Estado | Qué significa |
|---|---|
| Por hacer | No ha empezado |
| En curso | Una parte puede estar en producción y falta otra |
| En producción | Construido; falta una verificación o una medida |
| En pausa | Se detuvo a propósito |
| Por definir | Faltan decisiones antes de construir |
| Bloqueado | Depende de una respuesta externa |

## Fallas y límites de hoy

Estos comportamientos existen en producción y no tienen un ticket propio.

| Qué pasa | Efecto | Qué hacer mientras tanto |
|---|---|---|
| Desactivar a una persona no traspasa sus deals abiertos | Quedan a su nombre, sin nadie que reciba sus avisos | Reasígnalos antes de desactivarla |
| Si la sesión vence con un formulario abierto, se pierde lo escrito | Hay que volver a escribirlo | Guarda antes de una pausa larga |
| Las citas pasadas sin resultado no cuentan como realizadas | La asistencia sale más baja de lo real | Marca el resultado de cada cita |
| Un programa ajeno muestra la pantalla de «no encontrado», pero responde con código 200 | Confunde a una herramienta que mire solo el código | Revisa el contenido, no el código |
| «Registrar contacto» sin una nota no hace nada | Parece que guardó | Escribe la nota |
| La cifra de asistencia en Pauta no avisa cuando es parcial | Puede leerse como completa | Compárala con las citas sin resultado |
| No existe un respaldo automático en el repositorio ni una recuperación ensayada | No se sabe cuánto tarda ni si sale bien | Sigue la guía [Probar una recuperación](./09-operacion.md#probar-una-recuperación) |
| No existe un procedimiento ensayado para devolver un despliegue | El primer uso sería en un incidente | Lee [Devolver un cambio](./09-operacion.md#devolver-un-cambio) |
| No hay ambiente de prueba en la nube | Un cambio se prueba en local y en CI, y luego en producción | Usa la base local |

## Contenido

| Ticket | Qué falta | Estado |
|---|---|---|
| [588](../tasks/588-media-mas-simple.md) | Terminar de simplificar el recorrido de Media en una sola secuencia | En curso |
| [582](../tasks/582-cruce-del-crudo-por-transcripcion.md) | Mejorar el cruce entre el material crudo y su guion | En curso |
| [584](../tasks/584-transcribir-en-el-crm.md) | Cerrar la transcripción de enlaces dentro del CRM | En curso |
| [579](../tasks/579-grabaciones-y-crudos.md) | Completar grabaciones y material crudo | En curso |
| [580](../tasks/580-edicion-y-accesos-limitados.md) | Completar edición y sus accesos limitados | En curso |
| [581](../tasks/581-las-dos-saludes.md) | Mostrar la salud de grabación junto a la de edición | En curso |
| [333](../tasks/333-estados-y-tipos-de-pieza.md) | Completar los estados de una pieza | En curso |
| [334](../tasks/334-plantilla-tareas-avisos-calendario.md) | Completar normas, tareas y avisos de la parrilla | En curso |
| [326](../tasks/326-parrilla-del-dia.md) | Confirmar el uso real de la parrilla | En curso |
| [325](../tasks/325-colecciones-y-guiones.md) | Completar colecciones y guiones | En curso |
| [336](../tasks/336-scoping-manejo-de-media-tipo-metricool.md) | Responder las preguntas abiertas del ciclo de contenido | En curso |
| [586](../tasks/586-conexion-con-frame.md) | Conectar Frame, la herramienta de revisión de video. Falta conocer el plan contratado | Bloqueado |
| [585](../tasks/585-descargar-transcripciones.md) | Descargar transcripciones de llamadas según cómo cerró el deal | Por definir |

## Máquina de referentes

| Ticket | Qué falta | Estado |
|---|---|---|
| [322](../tasks/322-esquema-y-traslado-del-cockpit.md) | El esquema y la copia existen en el CRM; el cierre depende de los dos siguientes | En producción |
| [323](../tasks/323-fachada-para-n8n.md) | Que n8n lea y escriba en el CRM en vez del cockpit | Por hacer |
| [327](../tasks/327-apagar-el-cockpit.md) | Apagar el cockpit | Por hacer |

Hasta que se cierren, los datos de referentes viven en dos bases y la copia es manual.

## Mensajes a leads por WhatsApp

Hoy ningún mensaje sale del CRM hacia un lead. Está construida la preparación, no el envío.

| Ticket | Qué falta | Estado |
|---|---|---|
| [570](../tasks/570-pushes-numero-y-plantillas.md) | Probar el número y las plantillas con una cuenta real | En pausa |
| [571](../tasks/571-pushes-enviar-y-ver.md) | Enviar cada mensaje a su hora y mostrar qué pasó | Por hacer |
| [572](../tasks/572-pushes-respuestas-y-avisos.md) | Que la respuesta del lead actualice el CRM | Por hacer |
| [573](../tasks/573-juanito-avisa-y-suelta-los-pushes.md) | Que Juanito deje de mandar los textos que esto reemplaza | Por hacer |

## Avisos, pagos y pauta

| Ticket | Qué falta | Estado |
|---|---|---|
| [578](../tasks/578-aviso-de-reembolso-de-hotmart.md) | Que un reembolso de Hotmart deje un pendiente. Hoy el aviso se guarda y nadie lo ve | Por definir |
| [587](../tasks/587-avisos-de-citas-sin-resultado.md) | Confirmar el primer envío y medir el uso de los avisos de citas sin resultado | En curso |
| [553](../tasks/553-aviso-de-agenda-nueva.md) | Confirmar entregas reales del aviso de agenda nueva | En producción |
| [509](../tasks/509-juanito-cierre-de-ayer-a-las-7.md) | Confirmar una semana de cierres diarios con quienes los reciben | En producción |
| [294](../tasks/294-el-mapa-de-eventos-del-crm-hacia-meta.md) | Corregir los enlaces de anuncios de un programa y decidir si se envían más eventos | En curso |
| [284](../tasks/284-la-libreria-de-anuncios.md) | Librería de anuncios | Por hacer |
| [286](../tasks/286-top-10-de-utms-organicos.md) | Lista periódica de los mejores orígenes orgánicos | Por hacer |

## MCP

| Ticket | Qué falta | Estado |
|---|---|---|
| [547](../tasks/547-configuracion-por-el-mcp.md) | Probar la configuración con Meta y Calendly reales, y cubrir los mensajes de WhatsApp | En curso, con una parte en pausa |
| [548](../tasks/548-media-por-el-mcp.md) | Cambiar contenido por MCP. Hoy solo se consulta | Por hacer |
| [538](../tasks/538-el-mcp-tan-libre-como-la-base.md) | Cerrar los casos de prueba del mapa de consultas | Por hacer |
| [541](../tasks/541-errores-que-frenan-a-la-ia.md) | Medir si bajaron los errores | En curso |
| [551](../tasks/551-lo-que-la-pantalla-hace-y-el-mcp-no.md) | Medir el uso de lo que se igualó con la pantalla | En curso |
| [555](../tasks/555-huecos-del-mcp-del-onboarding.md) | Corregir datos de operación. El código está cerrado | En curso |

Dos límites del MCP no tienen ticket: el embudo de cada paso del formulario y los días que un deal lleva en su etapa no se pueden consultar con una herramienta propia.

## Accesos, código y retiro de lo viejo

| Ticket | Qué falta | Estado |
|---|---|---|
| [589](../tasks/589-solo-lectura.md) | Publicar las cuentas de solo lectura y el rol Consulta comercial | En curso |
| [526](../tasks/526-cero-duplicacion-y-todo-rapido.md) | Reducir las consultas y el tiempo de las pantallas que pasan su tope | En curso |
| [159](../tasks/159-closer-id-se-retira.md) | Retirar un identificador antiguo de closer que aún usan pagos y comisiones | Por hacer |
| [082](../tasks/082-apagar-las-pestanas-de-gestion.md) | Apagar las hojas de gestión que el CRM reemplaza | Por hacer |
| [418](../tasks/418-cuadre-del-excel-y-retiro.md) | Comparar con la hoja de cálculo principal y retirarla | Por hacer |

## Lo que no existe y nadie ha pedido construir

- Una API REST general.
- Webhooks que salgan del CRM hacia otros sistemas.
- Un ambiente de prueba en la nube.

Qué tocaría construir para recibir eventos de otro sistema está en [API, webhooks y MCP](./06-api-webhooks-mcp.md#recibir-eventos-de-otro-sistema).

## Ver también

- [Índice de tickets](../tasks/README.md)
- [Operación](./09-operacion.md)
- [Máquina de referentes](./02-maquina-de-referentes.md)
