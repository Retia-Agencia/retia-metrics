# Usuarios y permisos

El CRM decide qué ve y qué cambia cada persona con tres datos: su rol, los programas que alcanza y las marcas de su cuenta.

## Cómo se entra

Solo se entra con Google y solo si un administrador creó antes la cuenta. No existe el registro propio: una cuenta de Google que no esté en la lista recibe un rechazo.

La sesión dura 8 horas. El rol se vuelve a leer de la base en cada uso, así que desactivar a alguien lo saca de inmediato.

## Cómo se decide un permiso

El servidor valida cada pantalla, cada acción y cada ruta. Esconder un botón es una ayuda visual, no una protección.

Un programa fuera del alcance de la persona responde como si no existiera. Las reglas viven en un solo archivo, [`lib/auth/roles.ts`](../../lib/auth/roles.ts), y ninguna otra parte del código compara roles por su cuenta.

## Roles

| Rol | Para quién | Qué ve | Qué cambia |
|---|---|---|---|
| Gerencia comercial (`gerente`) | Quien dirige la venta | Todo lo comercial, el Hub, Media y Ajustes | Configuración, usuarios, deals, pagos y objetivos. No toma llamadas como closer |
| Closer (`closer`) | Quien vende | Leads, Inbox, Calls, Students, Recursos y sus propios deals. No ve el Hub | Sus deals, llamadas y pagos |
| Paid Trafficker (`paid_trafficker`) | Quien maneja anuncios | El Hub y la configuración del programa, con los leads detrás de las cifras de pauta | Objetivos y plan de inversión de pauta |
| Customer Success (`customer_success`) | Quien acompaña a los estudiantes | Students y Leads | La bienvenida de los estudiantes y datos de contacto |
| Media (`media`) | Quien produce contenido | Media | Piezas, guiones, parrilla, grabaciones y edición |
| Editor (`editor`) | Quien edita videos | Solo su cola en `/edicion` | Entrega sus piezas |
| Audiovisual (`audiovisual`) | Quien graba | Solo sus grabaciones en `/grabaciones` | El enlace del material crudo |
| Desarrollo (`developer`) | Quien mantiene el sistema | Todo | Todo |
| Consulta comercial (`consulta`) | Un externo que necesita mirar la operación | Leads con respuestas, origen y ficha; deals de todos los dueños con sus compras; Calls | Nada |

### Consulta comercial

Consulta comercial es un rol de solo lectura para mirar la operación sin administrarla. Ve todos los programas activos, o solo los que un administrador le asigne.

Ve los contactos y las respuestas completas de cada lead, y puede descargar en CSV los deals y las llamadas. No ve la cédula registrada en la ficha ni puede buscar por ella, y tampoco abre los archivos y notas de la persona ni los comprobantes de pago. Si un formulario pregunta el documento de identidad, esa respuesta sí aparece entre las demás. También abre Mi espacio para manejar sus conexiones de IA.

No ve Inbox, Hub, Students, Recursos, Programa, Media, Ajustes, el manual, comisiones ni usuarios. Si abre una de esas direcciones, recibe un 404. Tampoco puede operar como closer.

## Marcas de una cuenta

Una marca cambia una capacidad sin cambiar el rol.

| Marca | Qué hace | Quién no la admite |
|---|---|---|
| Opera como closer | Suma el trabajo con leads y deals a otro rol. No quita nada | Media, Editor, Audiovisual, Consulta comercial. Closer y Desarrollo ya lo tienen |
| Solo lectura | Quita toda escritura. No cambia lo que la persona ve | Desarrollo |

### Solo lectura

Solo lectura se activa por persona en Ajustes, Usuarios. El servidor responde 403 a cualquier intento de cambiar datos desde una pantalla, y un asistente de IA recibe un error al intentar escribir.

La persona conserva lo propio de su cuenta: cerrar sesión, cambiar el tema y conectar o desconectar su IA. Esa IA solo recibe permiso de lectura. Si tenía una conexión anterior con escritura, deja de escribir desde la siguiente llamada.

Un rol en solo lectura muestra todo lo que ese rol ve, incluidos datos personales. Escoge el rol por lo mínimo que la persona necesita.

## Alcance por programa

El alcance dice qué programas ve cada persona. Depende del rol.

| Rol | Cómo se define su alcance |
|---|---|
| Gerencia, Paid Trafficker, Media | Todos los programas, o solo los que se le asignen. Sin asignaciones, ve todos |
| Consulta comercial | Igual que Gerencia |
| Closer, Customer Success | Solo los programas donde tiene una membresía activa |
| Editor, Audiovisual | No usa programas: ve solo lo que se le reparte |
| Desarrollo | Todos |

Un gerente limitado a ciertos programas administra solo esos y no cambia configuración global.

## Qué rol dar

| La persona necesita | Dale |
|---|---|
| Vender | Closer, con membresía en su programa |
| Dirigir y además vender | Gerencia, con la marca Opera como closer |
| Mirar cifras y pauta sin cambiar nada | Paid Trafficker, con la marca Solo lectura |
| Mirar leads, llamadas y ventas sin cambiar nada | Consulta comercial |
| Entregar videos editados | Editor |

> [!WARNING]
> Paid Trafficker ve nombre, correo y teléfono de los leads detrás de una cifra de pauta, y los puede leer desde su IA. La marca Solo lectura no lo cambia.

## Dar y quitar acceso

**Antes de empezar:** necesitas el rol Gerencia o Desarrollo.

1. Entra a Ajustes, Usuarios.
2. Crea la cuenta con el correo de Google de la persona, su rol y sus programas.
3. Activa las marcas que necesite.
4. Pídele que ingrese y que te confirme qué módulos ve.

Para quitar el acceso, desactiva la cuenta. No se borra, porque su nombre queda en el historial. Reasigna antes sus deals abiertos: desactivarla no los pasa a otra persona.

## Ver como

«Ver como» permite a Desarrollo mirar la aplicación como otra persona para comprobar un permiso o reproducir un problema. Es de solo lectura: el servidor rechaza cualquier cambio mientras esté activo.

## Asistentes de IA

Una IA conectada tiene los permisos de la persona que la conectó. Si su rol o su alcance cambia, la IA cambia en la siguiente llamada. Editor y Audiovisual no pueden conectar una.

Cada persona revisa y corta sus conexiones en Mi espacio. Un administrador puede cortarlas desde Usuarios.

## Ver también

- [API, webhooks y MCP](./06-api-webhooks-mcp.md)
- [Decisión: solo lectura es una marca y una sola reja](../adr/0167-solo-lectura-es-una-marca-y-una-sola-reja.md)
- [Decisión: «Opera como closer» suma a cualquier rol](../adr/0149-opera-como-closer-suma-la-operacion-a-cualquier-rol.md)
- [Decisión: los roles no heredan](../adr/0003-roles-sin-herencia.md)
- [Pantallas por rol](../structure.md)
