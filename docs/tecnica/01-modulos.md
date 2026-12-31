# Módulos del CRM

Los módulos son las pantallas con las que el equipo de Retia trabaja, y cada uno muestra un solo tipo de objeto: una persona, una oportunidad, una llamada o una cifra.

## Cómo se organiza la aplicación

La aplicación se organiza por programa. Un programa es un producto educativo con sus propios interesados, precios y equipo. Al abrir uno, la dirección tiene la forma `/p/<programa>/<módulo>`, y nada de lo que se ve mezcla datos de otro programa.

Unos pocos módulos viven por fuera de un programa: Mi espacio, el Hub de todos los programas, Media, Ajustes y Nerd Stats. Cada persona ve solo los módulos que su rol le permite; la lista por rol está en [Usuarios y permisos](./07-usuarios-y-permisos.md).

Dos palabras se repiten en toda la página. Un **lead** es una persona interesada en un programa. Un **deal** es la oportunidad de venderle ese programa a ese lead, y también es la venta cuando paga.

## Módulos comerciales

| Módulo | Ruta | Qué hace |
|---|---|---|
| Leads | `/p/<programa>/leads` | Lista a las personas interesadas. Su ficha reúne contactos, envíos de formulario con sus respuestas, origen, llamadas y deals |
| Deals | `/p/<programa>/deals` | Muestra las oportunidades en un tablero por etapa. La ficha de un deal permite moverlo, agendar, registrar pagos, anotar y deshacer |
| Inbox | `/p/<programa>/inbox` | Reúne lo que espera a alguien: deals sin dueño, citas que no se pudieron asignar con certeza, compras por revisar y avisos de cambios de cita |
| Calls | `/p/<programa>/calls` | Lista las llamadas con su resultado, su closer y el enlace a la grabación. Un closer es la persona que vende |
| Students | `/p/<programa>/students` | Lista a quienes compraron, con su saldo, sus fechas de pago y si ya completaron la bienvenida |
| Recursos | `/p/<programa>/recursos` | Guarda enlaces del equipo: guiones, brochures, páginas. Guarda el enlace, nunca el archivo |
| Programa | `/p/<programa>/programa` | Configura el programa: SKUs (cada versión que se vende, con precio y cupo), formularios, integraciones, enlaces de pago, comisiones y mensajes de WhatsApp |

### Etapas de un deal

Un deal recorre doce etapas. Las diez primeras son el avance normal y las dos últimas son salidas.

| Etapa | Qué significa |
|---|---|
| Potencial | Dejó el formulario a medias |
| Registrado | Completó el formulario |
| En gestión | Alguien del equipo lo está trabajando |
| Contactado | Ya hubo contacto |
| Calificado | Cumple el perfil |
| Agendado | Tiene una cita futura |
| Atendido | La llamada ocurrió |
| Compromiso Verbal | Dijo que sí y falta el pago |
| Ganado Pago Parcial | Hizo al menos un pago y tiene saldo |
| Ganado Pagado Completo | No debe nada |
| Cierre perdido | No compró. Lleva un motivo |
| A futuro | No compra ahora y se retoma después. Lleva un motivo |

Un deal también puede llevar una marca de pendiente: «Reagendar» o «Hacer seguimiento». La marca no cambia la etapa.

## Módulos de cifras

| Módulo | Ruta | Qué hace |
|---|---|---|
| Hub del programa | `/p/<programa>/hub` | Muestra las cifras del programa en cinco pestañas: Comercial, Dinero, Pauta, Objetivos y Gráficas. Toda cifra abre la lista de personas o pagos que la forman |
| Hub de todos los programas | `/hub` | Suma entre programas solo lo que se puede sumar, como ventas o gasto. No muestra Gráficas y no combina tasas |
| Mi espacio | `/mi-espacio` | Muestra a cada persona sus pendientes, sus cifras y sus conexiones: cuenta de Calendly y asistentes de IA |

La fórmula, la fuente y los casos borde de cada cifra están en el [diccionario de métricas](../metricas.md).

## Módulos de contenido

Media cubre el camino de un video propio desde la idea hasta su resultado en ventas. Una **pieza** es un contenido que se publica con un enlace propio, para saber qué leads trajo.

| Pantalla | Ruta | Qué hace |
|---|---|---|
| Inicio | `/media/inicio` | Dice qué falta grabar o editar para que la publicación no se quede sin contenido |
| Parrilla | `/media/parrilla` | Muestra el calendario de publicación por creador, por semana y por mes, y lo que toca publicar hoy |
| Guiones | `/media/guiones/...` | Reúne los guiones por grabar, las colecciones de videos de referencia y la transcripción de enlaces |
| Grabaciones | `/media/grabaciones` | Agenda una grabación, guarda la carpeta del material crudo y propone qué guion se dijo en qué minuto |
| Edición | `/media/edicion` | Reparte piezas entre editores, recibe el resultado y lo aprueba o pide corrección |
| Resultados | `/media/resultados` | Relaciona cada pieza con los leads y las ventas que trajo |
| Ajustes | `/media/ajustes` | Configura creadores, tipos de pieza, normas de publicación y capacidad de cada editor |

Dos pantallas son para personas externas al equipo comercial. `/edicion` muestra a cada editor su propia cola. `/grabaciones` muestra a la persona audiovisual las grabaciones donde debe dejar el material.

## Módulos de administración

| Módulo | Ruta | Qué hace |
|---|---|---|
| Usuarios | `/ajustes/usuarios` | Crea cuentas, asigna rol y programas, y revoca conexiones de IA |
| Conexión de formularios | `/ajustes/salud` | Muestra si cada formulario sigue enviando y qué envíos fallaron, y permite reprocesarlos |
| Motivos | `/ajustes/catalogos` | Administra las listas de motivos de pérdida, reagenda y otros |
| Migración | `/ajustes/migracion` | Muestra los casos raros que dejó el traslado desde hojas de cálculo |
| Nerd Stats | `/nerd-stats` | Muestra al desarrollador el estado técnico y una bitácora de cambios |
| Manual | `/manual` | Sirve el manual de uso del equipo comercial, con sesión |

## Lo que el CRM no hace

- No envía correos ni mensajes de WhatsApp a los leads. Los avisos al equipo los entrega Juanito, un bot externo.
- No cobra ni devuelve dinero. Registra pagos y devoluciones que ocurren en otra plataforma.
- No guarda datos de tarjetas ni cuentas bancarias.
- No escribe en hojas de cálculo. La lectura periódica de hojas se retiró; solo quedan herramientas de traslado y comparación.

## Ver también

- [Usuarios y permisos](./07-usuarios-y-permisos.md)
- [Datos](./04-datos.md)
- [Manual de uso para el equipo comercial](../manual-gestion-comercial.md)
- [Motor de etapas, con todas las transiciones](../structure.md)
