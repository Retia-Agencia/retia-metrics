# Operación

Esta página explica cómo correr, cambiar, publicar, devolver y diagnosticar el CRM.

> [!WARNING]
> Existe una sola base de datos en la nube y es la de producción. `npm run dev` se conecta a la base que diga tu `.env.local`; si es la de producción, cada clic escribe datos reales. Para desarrollar usa siempre la base local.

## Correr el CRM en local

**Antes de empezar:** instala Node.js 24, Docker y Git.

1. Clona el repositorio y entra a su carpeta.
2. Instala las dependencias:

   ```bash
   npm ci
   ```

3. Levanta la base local. El comando crea PostgreSQL 17 en Docker, aplica las migraciones y carga datos ficticios:

   ```bash
   npm run db:local
   ```

4. Inicia la aplicación contra esa base:

   ```bash
   npm run dev:local
   ```

5. Abre `http://localhost:3000` y entra con el correo de un usuario ficticio. El ingreso local no usa Google y no existe en producción.

Para verificar, abre un programa y revisa que Deals muestre tarjetas. Los comandos locales rechazan cualquier dirección que no sea de tu computador.

## Hacer un cambio

Todo cambio de código entra por un pull request (PR), una propuesta que se revisa antes de unirla a `main`. Los cambios que solo tocan documentación pueden ir directo.

1. Lee [`AGENTS.md`](../../AGENTS.md): reúne las reglas que no se rompen y qué documento leer según lo que vayas a tocar.
2. Crea una rama desde `main`.
3. Haz el cambio. Si agregas una columna o una tabla, clasifícala en `lib/crm/columnas.ts` y corre `npm run mcp:tablas`.
4. Revisa si el [MCP](./06-api-webhooks-mcp.md#mcp) y su documentación quedan desactualizados, y actualízalos en el mismo PR.
5. Abre el PR. GitHub Actions corre ocho trabajos: tipos y estilo, build, y las pruebas en seis partes con un PostgreSQL real.
6. Une el PR solo con todo en verde.

| Comando | Qué comprueba |
|---|---|
| `npm run typecheck` | Tipos |
| `npm run lint` | Estilo y reglas |
| `npm run test:cambios` | Pruebas relacionadas con lo que cambiaste |
| `npm run build` | Que la aplicación compile |

## Publicar

Publicar es unir a `main`: Vercel compila y reemplaza la versión anterior. Ninguna otra rama se publica.

1. Une el PR.
2. Espera a que el despliegue termine en Vercel.
3. Comprueba qué versión está viva:

   ```bash
   vercel ls --yes
   vercel inspect <url-del-despliegue>
   ```

4. Entra con una cuenta y abre una pantalla que consulte datos.

`/api/health` no sirve para el último paso: responde bien aunque la base esté caída.

## Aplicar una migración

Una migración es un archivo SQL que cambia la estructura de la base. Se aplica a mano; publicar no la aplica.

**Antes de empezar:** necesitas la conexión directa a la base en tu configuración local y la autorización de quien responde por los datos.

1. Cambia `lib/db/schema.ts`.
2. Genera el archivo con `npm run db:generate`. Es interactivo: puede preguntar si un cambio es un renombre.
3. Lee el SQL completo y corrígelo. El generador puede proponer borrar una tabla que solo cambió de nombre.
4. Abre el PR. Las pruebas aplican todas las migraciones desde cero.
5. Comprueba que la conexión apunta a la base correcta.
6. Aplícala con `npm run db:migrate`.
7. Verifica que la tabla o la columna exista y abre una pantalla que la use.

El orden con el despliegue depende del tipo de cambio.

| Cambio | Orden |
|---|---|
| Agrega una tabla o una columna opcional | Primero la migración, luego el código |
| Quita o renombra | Primero el código que ya no la usa. Espera 12 horas, el tiempo que un navegador puede seguir en la versión anterior. Luego la migración |

No uses `drizzle-kit push` ni `drizzle-kit drop`: cambian la base sin dejar historial.

## Devolver un cambio

Devolver es volver a la versión anterior. No hay un procedimiento ensayado; estas son las opciones que dan las herramientas.

| Opción | Cuándo | Qué tener en cuenta |
|---|---|---|
| Revertir el PR en GitHub | El problema admite unos minutos | Pasa por las mismas comprobaciones y queda en el historial |
| Promover un despliegue anterior en Vercel | Hay que cortar el daño ya | Vercel deja de publicar los cambios nuevos hasta que se deshaga. Revierte también el código |
| Corregir con una migración nueva | El problema está en la estructura de la base | Las migraciones no tienen paso de regreso |

Antes de promover una versión anterior, revisa qué migraciones entraron después. Una versión que busca una columna ya borrada falla en las pantallas que la usan.

Para deshacer un dato, usa la ficha del deal: el historial permite deshacer cada movimiento y conserva el rastro.

## Respaldos

El repositorio no tiene un respaldo automático de la base, y nunca se ha probado una recuperación completa.

| Qué | Respaldo |
|---|---|
| Base de datos | Copias manuales con `pg_dump` antes de operaciones delicadas, guardadas fuera del repositorio. Los respaldos de Supabase dependen del plan contratado; compruébalo en su panel |
| Comprobantes de pago | Copia diaria a Google Drive |
| Otros archivos de Storage | Sin copia aparte. Un respaldo de la base no incluye los archivos |
| Código y migraciones | Git |
| Variables de entorno | Vercel. El repositorio solo tiene nombres |

### Probar una recuperación

Esta guía comprueba que una copia se puede leer. No se ha ensayado con la base completa: trata el primer intento como una prueba.

> [!WARNING]
> La copia contiene datos personales. Guárdala cifrada, fuera del repositorio, y elimínala al terminar.

**Antes de empezar:** instala las herramientas de PostgreSQL 17 o de la versión de producción, si es mayor. Ten la conexión directa, por el puerto 5432, en la variable `ORIGEN`.

1. Saca la copia:

   ```bash
   pg_dump --format=custom --no-owner --no-privileges \
     --schema=public --schema=drizzle --file=crm.dump "$ORIGEN"
   ```

2. Crea una base vacía en un PostgreSQL local y guarda su dirección en `DESTINO`. Comprueba que diga `localhost`.
3. Restaura:

   ```bash
   pg_restore --no-owner --no-privileges --dbname="$DESTINO" crm.dump
   ```

4. Compara la cantidad de filas de `leads`, `deals`, `calls` y `abonos` con el origen.
5. Inicia la aplicación contra esa base local y abre un deal conocido.

`pg_restore` puede avisar que el esquema `public` ya existe; ese aviso no impide la carga. La copia no incluye el trabajo de `pg_cron`, el secreto guardado en Supabase Vault, el usuario de solo lectura del MCP ni los archivos de Storage. En una recuperación real hay que recrearlos.

## Diagnosticar un problema

Empieza por el síntoma y revisa en el orden de la tabla.

| Síntoma | Revisa | Causa frecuente |
|---|---|---|
| Nada abre | Estado de Vercel y último despliegue | Falla de la plataforma o un build roto |
| Abre, pero las pantallas dan error | Estado de Supabase y registros de Vercel | La base no responde o falta una migración |
| No entran leads | Ajustes, Conexión de formularios | Secreto distinto, fuente inactiva o un formulario que cambió |
| Un lead llegó sin datos | Los envíos de su ficha | El formulario cambió una pregunta |
| Falta una cita | Inbox, llamadas sueltas | El correo de la reserva no es el del formulario |
| Falta un pago de Hotmart | Inbox, compras por revisar | Oferta sin enlace de pago asociado |
| El gasto no cuadra | Hub, Pauta: fecha de sincronización | Token de Meta vencido o fechas por volver a traer |
| Alguien no puede entrar | Ajustes, Usuarios; «ingreso rechazado» en los registros | Cuenta inactiva o un correo distinto |
| Alguien no ve un programa | Sus programas en Usuarios | Falta la membresía o el alcance |
| La IA dejó de responder | Mi espacio, Conexiones de IA | Conexión vencida. Vuelve a conectarla |
| No llegan avisos por WhatsApp | Que Juanito esté corriendo | El CRM solo responde cuando él pregunta |

Los registros técnicos están en Vercel, en Logs. Los cambios de datos están en la base, en `change_log`, y se ven en el historial de cada ficha.

## Atender un incidente

1. Confirma el alcance: qué falla, desde cuándo y en qué programas.
2. Si empezó con un despliegue, devuélvelo.
3. Si se perdieron webhooks, anota la hora de inicio y de fin.
4. Corrige la causa.
5. Reprocesa los envíos con error desde Ajustes, Conexión de formularios.
6. Reenvía desde cada proveedor lo que nunca entró. Los repetidos no se duplican.
7. Compara la cantidad de envíos del proveedor con la del CRM en ese periodo.
8. Escribe qué pasó en la [guía de operación](../operations.md), sin datos personales.

### Lo que ya ha fallado

| Qué pasó | Qué revisar para que no se repita |
|---|---|
| La aplicación quedó suspendida por el plan de alojamiento y se perdieron envíos | Compara con el proveedor y reenvía. Vigila el consumo del plan |
| Una página de aterrizaje dejó de pasar los datos de la campaña | Los envíos pagos sin anuncio en Ajustes, Conexión de formularios, y un envío de prueba por cada página nueva |
| Un proveedor cambió la forma de sus datos y los nombres llegaron vacíos | Abre un envío real después de cada cambio en un formulario |
| Un formulario dejó de enviar la calificación | Los envíos completos sin calidad en Ajustes, Conexión de formularios |
| Se cambió la conexión de la base y las tareas programadas también cambiaron de base | Una variable afecta toda la aplicación, no solo las pantallas |

## Cambiar un secreto

El orden correcto evita dejar una conexión caída.

1. Crea el valor nuevo en el proveedor, sin borrar el anterior si lo permite.
2. Cámbialo en el lugar que indica [Servicios y credenciales](./10-servicios-y-costos.md).
3. Si es una variable de entorno, vuelve a desplegar: Vercel no la aplica a una versión ya publicada.
4. Verifica la conexión con un caso real.
5. Revoca el valor anterior.

## Recuperar el acceso de administración

Si nadie puede entrar a Ajustes, una persona con la conexión a la base puede crear o reactivar una cuenta con `npm run usuarios`. Úsalo solo en esa situación: el camino normal es la pantalla de Usuarios.

## Ver también

- [Guía de operación detallada](../operations.md)
- [Ciclo de comprobación de cambios](../agents/feedback-loops.md)
- [Convenciones de código](../agents/convenciones.md)
- [Automatizaciones](./08-automatizaciones.md)
