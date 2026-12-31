# Servicios y credenciales

Esta página lista cada servicio externo, para qué se usa y dónde se guarda su credencial.

> [!NOTE]
> Los costos, los correos de las cuentas y el dueño de cada servicio están en la versión privada de este documento. Aquí solo aparece el lugar donde vive cada credencial, nunca su valor.

## Dónde se guardan las credenciales

El CRM usa cuatro lugares, y cada credencial vive en uno solo.

| Lugar | Qué guarda | Quién la cambia |
|---|---|---|
| Variables de entorno de Vercel | Lo que sirve a toda la aplicación | Quien administra Vercel |
| Tabla `integraciones` | Tokens de proveedores, uno por programa | Un administrador, en Programa |
| Tabla `sources` | El secreto de firma de cada formulario | Un administrador, en Programa |
| Supabase Vault | El secreto con el que la base llama la tarea de Meta | Quien administra Supabase |

Un secreto guardado en la base no se vuelve a mostrar en pantalla ni sale por el MCP. Para cambiarlo se escribe uno nuevo.

## Servicios de base

| Servicio | Para qué | Credencial | Lugar |
|---|---|---|---|
| Vercel | Aloja la aplicación y dispara las tareas programadas | Cuenta de Vercel | Fuera del CRM |
| Supabase, base de datos | Guarda los datos | `DATABASE_URL`, `DATABASE_URL_DIRECTA`, `DATABASE_URL_MCP_LECTURA` | Vercel |
| Supabase, Storage | Guarda comprobantes y archivos | `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Vercel |
| GitHub | Guarda el código y corre las comprobaciones | Cuenta de GitHub | Fuera del CRM |
| Google Cloud, OAuth | Ingreso de usuarios | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Vercel |
| Google Cloud, cuenta de servicio | Copia comprobantes, lee material crudo y hojas de un traslado | `GOOGLE_SERVICE_ACCOUNT_JSON_B64` | Vercel |

`DATABASE_URL_DIRECTA` se usa solo para migraciones. `DATABASE_URL_MCP_LECTURA` es un usuario aparte de solo lectura; si falta, el MCP funciona sin la herramienta de SQL.

## Servicios comerciales

| Servicio | Para qué | Credencial | Lugar |
|---|---|---|---|
| Typeform | Formularios y sus cifras de abandono | Secreto de firma; token | `sources`; `integraciones` |
| Dapta Forms | Formularios | Secreto de firma; llave | `sources`; `integraciones` |
| Calendly | Citas | Token y llave de firma | `integraciones` |
| Meta, Marketing | Campañas y gasto | Token de lectura | `integraciones` |
| Meta, Conversiones | Ventas y asistencias | Token y conjunto de datos | `integraciones` |
| Hotmart | Compras | Secreto del webhook (hottok) | `integraciones` |
| Fluxi | Avisos de WhatsApp de los lanzamientos | Secreto de firma, uno por cuenta | `FLUXI_WEBHOOK_SECRET` |
| Kapso | Número y plantillas de WhatsApp Business | Llave de API | `integraciones` |
| Grain | Texto de llamadas | Ninguna | No aplica |
| Datos Abiertos Colombia | Tasa de cambio oficial | Ninguna | No aplica |

## Servicios de contenido

| Servicio | Para qué | Credencial | Lugar |
|---|---|---|---|
| Supadata | Transcribe videos | `SUPADATA_API_KEY` | Vercel |
| Anthropic | Traduce guiones | `ANTHROPIC_API_KEY` | Vercel |
| Apify | Trae portada y datos de videos | `APIFY_TOKEN` | Vercel |
| Groq | Pasa a texto el audio del material crudo | `GROQ_API_KEY` | Vercel |

Si falta una de estas llaves, su función se detiene y lo demás sigue.

## Secretos internos

| Variable | Protege |
|---|---|
| `AUTH_SECRET` | Las sesiones. Cambiarlo cierra todas |
| `CRON_SECRET` | Las tareas programadas. La copia de Supabase Vault debe tener el mismo valor |
| `SEMAFORO_SECRETO` | Las rutas de avisos que consume Juanito. Juanito debe tener el mismo valor |
| `ALERTAS_SECRETO` | Las rutas de alertas técnicas. Juanito debe tener el mismo valor |
| `FLUXI_WEBHOOK_SECRET` | La firma de los avisos de Fluxi. Sin ella el CRM los rechaza con 401 |

`AUTH_URL` y `DRIVE_COMPROBANTES_ID` también son variables de Vercel, pero no son secretos: dicen la dirección del CRM y la unidad de Drive de los comprobantes.

> [!WARNING]
> [`.env.example`](../../.env.example) no incluye todas las variables que usa el código. Toma esta página como lista de partida al montar un ambiente nuevo.

## Servicios de la máquina de referentes

La máquina de referentes tiene sus propias cuentas y no comparte credenciales con el CRM a través del código.

| Servicio | Para qué | Dónde vive la credencial |
|---|---|---|
| Vercel | Aloja el cockpit | Variables de ese proyecto en Vercel |
| Supabase | Base, usuarios y archivos del cockpit | Variables del cockpit; credenciales de n8n |
| n8n | Corre los workflows | Cuenta de n8n |
| Apify, Supadata y Anthropic | Videos, transcripción y evaluación | Credenciales de n8n |

## Qué revisar al recibir el sistema

1. Confirma en la versión privada quién es dueño de cada cuenta y que ese dueño siga en la organización.
2. Confirma que al menos dos personas puedan administrar Vercel, Supabase, GitHub y Google Cloud.
3. Revisa el medio de pago y los límites de consumo de cada servicio.
4. Cambia los secretos que conozca alguien que ya no esté, con la guía [Cambiar un secreto](./09-operacion.md#cambiar-un-secreto).
5. Revoca en Ajustes, Usuarios las conexiones de IA de quien salga.

## Ver también

- [Integraciones](./05-integraciones.md)
- [Operación](./09-operacion.md)
- [Decisión: las integraciones viven por programa](../adr/0095-las-integraciones-de-un-programa-viven-en-una-tabla.md)
