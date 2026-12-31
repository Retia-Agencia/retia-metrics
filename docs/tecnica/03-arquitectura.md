# Arquitectura

El CRM es una sola aplicación web en Vercel, con una sola base de datos PostgreSQL en Supabase.

La aplicación sirve las pantallas, recibe los webhooks, corre las tareas programadas y responde a los asistentes de IA. No hay microservicios, colas externas ni caché aparte: el trabajo en segundo plano se guarda como filas en la base y lo recoge una tarea programada.

## Diagrama de contexto

El contexto muestra el CRM como una sola caja, con las personas y los sistemas que lo rodean.

```mermaid
flowchart TB
  accTitle: Diagrama de contexto
  lead["Interesado"]
  equipo["Equipo de Retia"]
  crm["CRM de Retia"]
  forms["Typeform y Dapta Forms"]
  cal["Calendly"]
  hot["Hotmart"]
  fluxi["Fluxi: WhatsApp de lanzamientos"]
  meta["Meta"]
  google["Google: ingreso, Drive y hojas"]
  contenido["Grain, Supadata, Anthropic, Apify y Groq"]
  kapso["Kapso: WhatsApp Business"]
  trm["Datos Abiertos Colombia: TRM"]
  juanito["Juanito"]
  ia["Asistentes de IA"]

  lead -->|"HTTPS"| forms
  lead -->|"HTTPS"| cal
  lead -->|"HTTPS"| hot
  forms -->|"Webhook con firma HMAC"| crm
  cal -->|"Webhook con firma HMAC"| crm
  crm -->|"API HTTPS"| cal
  hot -->|"Webhook con secreto"| crm
  fluxi -->|"Webhook con firma HMAC"| crm
  crm -->|"API de Marketing y de Conversiones"| meta
  equipo -->|"HTTPS"| crm
  crm -->|"OAuth 2.0 y API HTTPS"| google
  crm -->|"HTTPS"| contenido
  crm -->|"API HTTPS"| kapso
  crm -->|"HTTPS"| trm
  juanito -->|"POST con secreto"| crm
  juanito -->|"WhatsApp"| equipo
  ia -->|"MCP con OAuth 2.1"| crm
```

*Diagrama de contexto. HMAC es una firma que prueba quién envió un mensaje; TRM es la tasa oficial de cambio entre peso y dólar.*

## Diagrama de contenedores

Los contenedores son las partes que se ejecutan o guardan datos. Todas las cajas de «Aplicación» son el mismo despliegue.

```mermaid
flowchart TB
  accTitle: Diagrama de contenedores
  nav["Navegador"]
  sist["Sistemas externos"]
  ia["Asistente de IA"]
  subgraph app["Aplicación Next.js"]
    proxy["Control de entrada: proxy.ts"]
    pant["Pantallas y acciones de servidor"]
    hooks["Rutas de webhooks y de máquina"]
    mcp["Servidor MCP y OAuth"]
    cron["Tareas programadas"]
    lib["Lógica de negocio: carpeta lib"]
  end
  subgraph supa["Supabase"]
    db[("PostgreSQL")]
    sto[("Storage: comprobantes y archivos")]
  end
  nav -->|"HTTPS con cookie de sesión"| proxy
  sist -->|"HTTPS con firma o secreto"| proxy
  ia -->|"HTTPS con token"| proxy
  proxy --> pant
  proxy --> hooks
  proxy --> mcp
  proxy --> cron
  pant --> lib
  hooks --> lib
  mcp --> lib
  cron --> lib
  lib -->|"SQL sobre TLS, hasta 5 conexiones por proceso"| db
  mcp -->|"SQL de solo lectura, usuario aparte"| db
  lib -->|"API HTTPS"| sto
  nav -->|"Subida directa con URL firmada"| sto
```

*Diagrama de contenedores. Una acción de servidor es una función que la pantalla llama y que se ejecuta en el servidor.*

## Diagrama de despliegue

El despliegue muestra cómo llega un cambio desde el repositorio hasta producción.

```mermaid
flowchart LR
  accTitle: Diagrama de despliegue
  dev["Equipo de desarrollo"] -->|"git push y pull request"| gh["GitHub: repositorio público"]
  gh -->|"Dispara"| ci["GitHub Actions: tipos, estilo, build y pruebas"]
  ci -->|"Resultado"| gh
  gh -->|"Integración de Vercel, solo rama main"| build["Vercel: build"]
  build -->|"Publica"| fn["Funciones Node.js en la región cle1"]
  sched["Programador de Vercel"] -->|"GET con secreto"| fn
  fn -->|"PostgreSQL por el puerto 6543, conexión compartida"| pg[("Supabase, región us-east-2")]
  dev -->|"Migraciones por el puerto 5432"| pg
  pg -->|"pg_cron: POST con secreto cada 5 minutos"| fn
```

*Diagrama de despliegue. CI son las comprobaciones automáticas de cada cambio.*

## Tecnologías

Las versiones salen de `package.json`. El símbolo `^` acepta versiones menores más nuevas; la exacta está en `package-lock.json`.

| Capa | Tecnología | Versión |
|---|---|---|
| Aplicación | Next.js con App Router | 16.5.3 |
| Interfaz | React | 19.3.1 |
| Lenguaje | TypeScript | ^5 |
| Estilos y componentes | Tailwind CSS, shadcn, Base UI | ^4, ^4.24, ^1.9 |
| Gráficas | Recharts | 3.11.3 |
| Acceso a datos | Drizzle ORM con el controlador `pg` | ^0.45.4 y ^8.23.1 |
| Migraciones | Drizzle Kit | ^0.31.11 |
| Validación | Zod | ^4.6.7 |
| Ingreso | Auth.js (`next-auth`) con Google | ^5.0.0-beta.32 |
| Servidor MCP | `@modelcontextprotocol/server` y `mcp-handler` | ^2.6.0 |
| Google Sheets y Drive | `googleapis` | ^191 |
| Pruebas | Vitest, PGlite, Playwright | ^5.1.2, ^0.6.4, ^1.66.1 |
| Base de datos | PostgreSQL | 16 en CI, 17 en local |
| Ejecución | Node.js | 24 en CI |

> [!WARNING]
> Esta versión de Next.js cambia nombres y convenciones frente a las anteriores. Por ejemplo, el control de entrada es `proxy.ts` y no `middleware.ts`. Lee la guía incluida en `node_modules/next/dist/docs/` antes de escribir código.

## Alojamiento

| Parte | Dónde |
|---|---|
| Aplicación y tareas programadas | Vercel, región `cle1` (Ohio) |
| Base de datos y archivos | Supabase, región `us-east-2` (Ohio) |
| Código e integración continua | GitHub, organización `Retia-Agencia` |
| Copia de comprobantes | Una unidad compartida de Google Drive |

Solo existe un ambiente en la nube, el de producción. Las ramas no generan una versión de prueba en línea: el archivo `vercel.json` publica únicamente `main`. Para probar se usa un ambiente local con datos ficticios, descrito en [Operación](./09-operacion.md).

## Repositorios

| Repositorio | Qué contiene |
|---|---|
| `retia-metrics` | El CRM: aplicación, migraciones, pruebas y documentación. Es público |
| `pipeline-creacion-contenido` | La [máquina de referentes](./02-maquina-de-referentes.md): cockpit, workflows y migraciones de su base |
| Repositorio de Juanito | El bot de WhatsApp. Es externo a esta documentación, que solo describe lo que el CRM le ofrece |

## Organización del código

| Carpeta | Qué contiene |
|---|---|
| `app/` | Pantallas, acciones de servidor y rutas HTTP. Coordinan y no deciden reglas de negocio |
| `lib/` | Lógica de negocio, una carpeta por dominio: `deals`, `ingesta`, `calendly`, `pagos`, `pauta`, `mcp` y otras |
| `lib/db/schema.ts` | Definición de todas las tablas |
| `lib/queries/` | Consultas compartidas entre pantallas y MCP |
| `components/` | Componentes de interfaz |
| `drizzle/` | Migraciones SQL numeradas |
| `scripts/` | Herramientas de línea de comandos |
| `tests/` | Pruebas, incluidas las que vigilan reglas de arquitectura |

## Límites de ejecución

| Límite | Valor | Qué pasa al superarlo |
|---|---|---|
| Pantalla o acción | 30 s | Vercel corta la petición. Conviene partir la operación en lotes |
| Webhook, ruta de máquina o MCP | 60 s | Vercel corta la petición. Quien envía debe reintentar |
| Tarea programada | 300 s | Se corta. La siguiente corrida retoma lo pendiente |
| Consulta a la base | 15 s | La consulta falla. Hay que revisar su plan de ejecución |
| Abrir una conexión | 10 s | La petición falla. Suele indicar que la base no responde o está saturada |
| Conexiones por proceso | 5, más 2 para SQL del MCP | Las consultas esperan turno |

Los tiempos están en [`lib/tiempos.ts`](../../lib/tiempos.ts).

## Decisiones que más condicionan el sistema

Cada decisión de arquitectura vive en un archivo ADR (registro de decisión de arquitectura) con su contexto y sus consecuencias. Estas son las que limitan casi cualquier cambio.

| Decisión | Consecuencia práctica |
|---|---|
| [El programa es una frontera](../adr/0043-el-area-agrupa-y-el-programa-es-frontera.md) y [la base la garantiza](../adr/0125-el-programa-lo-garantiza-la-base.md) | Una fila no puede apuntar a otra de un programa distinto |
| [Un lead es único por correo dentro del programa](../adr/0005-dedup-garantizado-por-la-base.md) | La misma persona en dos programas son dos leads |
| [El deal es el centro y también es la venta](../adr/0037-el-deal-y-las-once-etapas.md) | No existe una tabla de ventas aparte |
| [Instancias en la base, tipos en el código](../adr/0012-contrato-de-extension-instancias-en-base-tipos-en-codigo.md) | Un programa o un motivo nuevo no requiere código; un proveedor nuevo sí |
| [El webhook no pierde nada](../adr/0058-el-webhook-no-pierde-nada.md) | Todo envío autenticado se guarda antes de procesarse |
| [Todo movimiento deja rastro](../adr/0042-todo-movimiento-del-crm-deja-rastro.md) | Una escritura sin actor ni registro es un defecto |
| [Sesiones sin tabla de sesiones](../adr/0002-sesiones-jwt-sin-adapter.md) | El rol se vuelve a leer de la base, así que retirar un acceso surte efecto de inmediato |
| [Las integraciones viven por programa](../adr/0095-las-integraciones-de-un-programa-viven-en-una-tabla.md) | Los tokens de proveedores están en la base, no en variables de entorno |
| [El CRM decide los avisos y Juanito los entrega](../adr/0114-el-crm-decide-los-avisos-y-juanito-los-entrega.md) | Cambiar un texto o un destinatario es un cambio del CRM |
| [El MCP hace lo mismo que la pantalla](../adr/0119-el-mcp-del-crm.md) | Una función nueva se expone también por MCP o se justifica por qué no |

La lista completa está en el [índice de decisiones](../adr/README.md).

## Ver también

- [Datos](./04-datos.md)
- [Integraciones](./05-integraciones.md)
- [Operación](./09-operacion.md)
- [Estructura detallada del código](../structure.md)
