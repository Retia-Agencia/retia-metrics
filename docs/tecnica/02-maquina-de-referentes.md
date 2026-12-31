# Máquina de referentes

La máquina de referentes es el sistema que vigila cuentas de Instagram y TikTok, encuentra videos con muchas vistas sobre los temas de cada creador y los entrega transcritos al equipo de contenido.

Vive en otro repositorio, `pipeline-creacion-contenido`, con su propia base de datos y su propio despliegue. No comparte código, usuarios ni base con el CRM.

## Piezas

La máquina tiene tres partes: un tablero web, una base de datos y un conjunto de workflows. Un workflow es una secuencia automática de pasos que corre en n8n, una plataforma de automatización.

```mermaid
flowchart TB
  accTitle: Piezas de la máquina de referentes
  equipo["Equipo de contenido"] -->|"Navegador, HTTPS"| cockpit["Cockpit: aplicación Next.js en Vercel"]
  cockpit -->|"Webhook con encabezado secreto"| n8n["Workflows en n8n"]
  n8n -->|"GET run-plan e instancias, HTTPS con encabezado secreto"| cockpit
  cockpit -->|"API de Supabase, HTTPS"| base[("PostgreSQL del cockpit, en Supabase")]
  n8n -->|"PostgREST, HTTPS"| base
  n8n -->|"API HTTPS"| apify["Apify: videos y perfiles"]
  n8n -->|"API HTTPS"| supadata["Supadata: transcripción"]
  n8n -->|"API HTTPS"| claude["Anthropic: relevancia y traducción"]
  base -.->|"Copia manual con un script"| crm["CRM de Retia"]
```

*Piezas de la máquina de referentes. PostgREST es la capa de Supabase que expone las tablas por HTTPS.*

### Cockpit

El cockpit es el tablero donde trabaja el equipo de contenido. Está hecho con Next.js 16.2 y React 19.2.

| Zona | Qué hace |
|---|---|
| Feed | Muestra los videos nuevos para calificarlos |
| Referentes | Administra las cuentas que se vigilan |
| Sugeridos | Muestra cuentas nuevas propuestas, para aprobarlas o descartarlas |
| Descartes | Muestra lo que el filtro dejó por fuera, para detectar errores del filtro |
| Históricos y colecciones | Guarda lo calificado y agrupa videos por tema |
| Voces | Define para quién se busca y con qué criterios |
| Transcribir | Convierte en texto los enlaces que alguien pega |
| Operar | Muestra cada corrida, su resultado y sus fallas |
| Entender | Muestra calidad, costo y actividad |
| Ajustes | Cambia los límites del motor y el equipo |

### Workflows

| Workflow | Qué hace | Cuándo corre | Estado en el repositorio |
|---|---|---|---|
| Motor de reels | Busca videos en las cuentas vigiladas, los filtra, transcribe, traduce y entrega | Lunes a las 8:00 a. m., o con un botón del cockpit | En uso |
| Descubrimiento de referentes | Propone cuentas nuevas parecidas a las que ya funcionan | Solo con el botón «Buscar cuentas nuevas» | En uso |
| Archivado | Pasa lo calificado al histórico, aprende criterios y limpia la cola | Domingos a las 6:00 p. m. | En uso |
| Despachador (dispatcher) | Dispara el motor y el archivado, una vez por cliente activo | Es quien tiene los dos horarios | En uso |
| Registro de fallos | Marca como fallida la corrida de un workflow que se cae | Cuando otro workflow termina en error | En uso |
| LinkedIn | Prepara el mismo recorrido para LinkedIn | No corre | Esqueleto: su primera etapa usa datos fijos |
| Substack | Guía para configurar un bot de newsletter en otra plataforma | No corre en n8n | Guardado como guía |

La columna de estado sale de los archivos del repositorio. El estado en vivo de n8n no se verificó al escribir esta página.

## Cómo corre el motor

El motor recorre siete pasos en cada corrida.

1. Comprueba que no haya otra corrida viva. Si la hay, se detiene.
2. Pide al cockpit la configuración: voces, proyectos, referentes y ajustes.
3. Compra a Apify los videos recientes de cada cuenta. Apify es un servicio que extrae datos públicos de redes sociales.
4. Quita lo que ya se había visto y lo que no llega al mínimo de vistas configurado.
5. Transcribe con Supadata y traduce al español con un modelo de Anthropic. Antes consulta si el video ya se había transcrito, para no pagar dos veces.
6. Evalúa con un modelo de Anthropic si cada video es del tema. Combina ese puntaje con las vistas y la interacción.
7. Escribe los candidatos en la base y cierra la corrida con sus cifras.

Apify cobra al traer los videos, antes de los filtros. Por eso bajar el mínimo de vistas no cambia el costo y ampliar la ventana de búsqueda sí lo cambia.

## Cómo corre el descubrimiento de referentes

El descubrimiento propone cuentas; una persona decide cuáles entran.

1. Toma hasta 8 cuentas de Instagram que ya dan buenos resultados. También usa cuentas de TikTok, si las hay.
2. Pide a Apify las cuentas parecidas a esas.
3. Quita las privadas, las que ya se vigilan y las que alguien ya descartó.
4. Trae el detalle de hasta 20 y las evalúa con un modelo de Anthropic contra los criterios del proyecto.
5. Propone hasta 10 con afinidad de 0,6 o más. La afinidad va de 0 a 1 y mide el tema, no la fama.

Aprobar una propuesta en el cockpit la convierte en referente de inmediato, y el motor la vigila desde la siguiente corrida.

## Qué pasa cuando algo falla

| Falla | Comportamiento |
|---|---|
| El cockpit no responde al pedir la configuración | La corrida se detiene antes de gastar |
| Supadata no transcribe un video | El video sigue sin texto |
| Anthropic falla en el motor | Los videos pasan sin evaluar, así que la entrega puede traer ruido |
| Anthropic falla en el descubrimiento | No se propone ninguna cuenta |
| Un workflow se cae después de abrir su corrida | El registro de fallos la marca como fallida |
| Se cae antes de abrirla, o se cae n8n | No queda registro inmediato. La siguiente corrida cierra las que quedaron abiertas |

Para saber si una corrida salió bien, abre Operar, luego Corridas en el cockpit. Revisa el estado y cuántos videos quedaron en cada paso: una corrida puede cerrar bien y entregar poco o nada.

## Relación con el CRM

Los dos sistemas están conectados solo por una copia manual. Ningún workflow escribe en el CRM y el CRM no dispara ninguno.

La decisión vigente es [pasar el cockpit al CRM por partes](../adr/0111-el-cockpit-se-migra-por-estrangulamiento.md): los datos y las pantallas pasan al CRM y el motor sigue en n8n.

| Parte | Dónde está hoy |
|---|---|
| Búsqueda, calificación, cuentas vigiladas y corridas | Cockpit y n8n |
| Colecciones, guiones limpios y fichas de video | En los dos. Se copiaron al CRM en diciembre de 2026 |
| Transcribir enlaces | En los dos. El CRM tiene su propia pantalla y su propia cola |
| Guiones por grabar, grabaciones, edición y publicación | CRM |

La copia la hace el script `scripts/trasladar-cockpit.ts` del CRM, con tres pasos: extraer, importar y deshacer. Se puede repetir: trae lo nuevo, respeta lo que ya se cambió en el CRM y no borra. Lo que se quite en el cockpit no se quita en el CRM.

## Cambiar un workflow

Los workflows viven como archivos en el repositorio y también en n8n. Un cambio se hace en el archivo y se lleva a n8n con un comando.

**Antes de empezar:** necesitas el repositorio, Node.js y acceso a la API de n8n en tu configuración local.

1. Entra a la carpeta `core/scripts`.
2. Edita el archivo `workflow.json` del workflow.
3. Corre `npm run validate`. Revisa el contrato y que no haya secretos escritos.
4. Corre `npm run n8n:push -- <workflow> --nodos "<nodos>"`. Sin `--apply` solo muestra lo que haría.
5. Repite el comando con `--apply` para escribir. Deja una copia de la versión anterior.
6. Verifica con `npm run n8n:diff`: compara lo que corre con lo que dice el repositorio.

Para volver atrás, corre `npm run n8n:restore -- <workflow> <copia> --apply`.

## Ver también

- [Integraciones](./05-integraciones.md)
- [Pendientes y fallas](./11-pendientes-y-fallas.md)
- [Mapa del cockpit y su migración](../media/cockpit-mapa-y-migracion.md)
- [Norte del área de contenido](../media/norte.md)
