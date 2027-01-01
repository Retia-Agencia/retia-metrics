# Datos

La base de datos del CRM es PostgreSQL y guarda todo lo que la aplicación sabe: personas, oportunidades, llamadas, pagos, gasto en anuncios, contenido y rastro de cambios.

La definición exacta de cada tabla está en [`lib/db/schema.ts`](../../lib/db/schema.ts), que hoy declara 94 tablas. Esta página explica cómo se relacionan las centrales y agrupa el resto.

## Modelo central

Un lead pertenece a un programa y puede tener varios envíos de formulario y varios deals. Un deal reúne las llamadas, lo que se vende y lo que se paga.

```mermaid
erDiagram
  accTitle: Diagrama entidad-relación de lo central
  programs ||--o{ cohorts : "tiene ciclos"
  programs ||--o{ skus : "vende"
  programs ||--o{ sources : "recibe de"
  programs ||--o{ leads : "agrupa"
  cohorts |o--o{ skus : "agrupa"
  sources ||--o{ submissions : "produce"
  leads ||--o{ submissions : "envía"
  leads ||--o{ lead_contactos : "usa"
  leads ||--o{ deals : "abre"
  users |o--o{ deals : "es dueño de"
  deals ||--o{ deal_etapa_historial : "recorre"
  deals ||--o{ deal_lineas : "incluye"
  skus ||--o{ deal_lineas : "se vende en"
  deals |o--o{ calls : "tiene"
  deals ||--o{ abonos : "recibe"
  deal_lineas |o--o{ abonos : "se paga con"
  deals ||--o{ devoluciones : "devuelve"

  leads {
    uuid id PK
    uuid program_id FK
    text email_normalizado "único por programa"
    text nombre
    text telefono
    text lead_quality
  }
  submissions {
    uuid id PK
    uuid lead_id FK
    uuid source_id FK
    boolean es_parcial
    text utm_source
    jsonb respuestas
  }
  deals {
    uuid id PK
    uuid lead_id FK
    uuid program_id FK
    uuid owner_user_id FK
    enum etapa
    numeric valor_vendido_usd
    timestamp anulado_en
  }
  calls {
    uuid id PK
    uuid deal_id FK
    uuid closer_user_id FK
    timestamp fecha_llamada
    enum resultado
    text link_grain
  }
  abonos {
    uuid id PK
    uuid deal_id FK
    uuid linea_id FK
    date fecha
    numeric monto
    text moneda
  }
  skus {
    uuid id PK
    uuid program_id FK
    numeric precio_lista_usd
    integer meta_cupos
  }
```

*Diagrama entidad-relación de lo central. PK es llave primaria y FK es llave foránea. Cada caja muestra solo sus columnas principales.*

La columna `origen` de `calls` dice por dónde entró la llamada: `calendly`, `fluxi`, `crm` o `sheets`. El origen de un deal es otro dato: el envío de formulario que lo abrió, en `submission_origen_id`. Queda vacío si la persona nunca llenó uno, como quien llega por una cita de Fluxi.

Un ejemplo ayuda a leerlo. Una persona llena dos formularios del mismo programa con el mismo correo: hay un lead, dos envíos y un deal abierto. Si compra dos productos, ese deal tiene dos líneas. Si paga en tres partes, tiene tres abonos.

## Tablas por grupo

| Grupo | Qué guarda | Tablas principales |
|---|---|---|
| Programas y catálogo | Programas, ciclos, productos y listas configurables | `programs`, `cohorts`, `skus`, `motivos`, `recursos`, `plataformas_pago`, `plataformas_programa`, `enlaces_pago` |
| Personas del equipo | Cuentas, membresías, alcance y comisiones | `users`, `miembros_programa`, `miembros_programa_calendly_extra`, `usuarios_programas_alcance`, `reglas_comision`, `usuarios_whatsapp` |
| Leads y entrada | Interesados, contactos, envíos y su registro crudo | `leads`, `lead_contactos`, `lead_anexos`, `submissions`, `sources`, `sobres_crudos`, `entregas_webhook` |
| Venta | Oportunidades, etapas, actividades y llamadas | `deals`, `deal_lineas`, `deal_etapa_historial`, `deal_actividades`, `calls`, `transcripciones_llamada`, `notificaciones_calendly` |
| Dinero | Pagos, devoluciones y compras de la pasarela | `abonos`, `devoluciones`, `compras_pasarela`, `archivos`, `cuotas_pactadas` |
| Pauta | Cuentas de Meta, campañas, gasto y tasa de cambio | `cuentas_publicitarias`, `pauta_objetos`, `gasto_pauta`, `fotos_pauta`, `plan_inversion`, `pauta_sincronizaciones`, `tasas_cambio`, `eventos_meta` |
| Metas y proyecciones | Objetivos, umbrales y proyección diaria | `objetivos`, `umbrales_alerta`, `proyecciones_roas` |
| Integraciones | Credenciales y configuración por programa | `integraciones` |
| Avisos | Qué aviso sale y si se entregó | `reportes_whatsapp`, `cierres_de_ventas_whatsapp`, `avisos_estudiante_nuevo`, `avisos_estudiante_nuevo_envios`, `avisos_pendientes_closer_envios`, `pushes`, `push_plantillas` |
| Contenido | Creadores, piezas, parrilla, grabación y edición | `creadores`, `piezas`, `pieza_redes`, `tipos_pieza`, `guiones`, `grabaciones`, `crudos`, `capacidades_de_edicion`, tablas `parrilla_*` |
| Referentes | Lo copiado del cockpit y las transcripciones | `colecciones`, `colecciones_videos`, `videos_referentes`, `guiones_limpios`, `tandas`, `transcripciones`, `tematicas`, `referentes`, `candidatos` |
| Cruce de audio | Qué guion se dijo en qué minuto | `cruces_de_crudo`, `tramos_oidos` |
| Acceso de IA | Conexiones, llamadas y vistas previas | `mcp_tokens`, `mcp_llamadas`, `mcp_vistas_previas`, `oauth_clientes`, `oauth_codigos`, `oauth_refrescos_rotados` |
| Rastro | Qué cambió, quién y cómo deshacerlo | `change_log`, `reversiones`, `rarezas_migracion`, `traslado_cockpit` |

Los comprobantes de pago no están en PostgreSQL. La tabla `archivos` guarda sus datos y el archivo vive en Supabase Storage, en un espacio privado.

## Reglas que no se rompen

Estas reglas las hace cumplir la base o una prueba automática. Un cambio que las rompa falla antes de publicarse.

| Regla | Qué significa | Quién la hace cumplir |
|---|---|---|
| Un lead por correo y programa | El correo se normaliza antes de comparar | Índice único en `leads` |
| El programa no se cruza | Un deal, una llamada o un abono es del mismo programa que su padre | Llaves foráneas compuestas |
| Un deal abierto por lead y programa | Un nuevo envío actualiza el deal que existe | Índice único parcial |
| La etapa cambia por una sola función | `moverEtapa` valida el requisito y escribe el historial | Prueba automática |
| Una venta tiene dueño | Se exceptúan los deals históricos migrados | Restricción `CHECK` |
| La moneda es explícita | Solo COP o USD, y nunca se convierte sin mostrarlo | Restricción `CHECK` y prueba automática |
| Anular no es perder | Lo anulado fue un error de registro y no cuenta. Lo perdido es un resultado y sí cuenta | Prueba automática |
| Una devolución no es un abono negativo | Resta de la caja en su propia fecha | [Decisión de arquitectura](../adr/0163-una-devolucion-no-es-una-anulacion.md) |
| Caja y ventas son distintas | La caja es dinero recibido; la venta es el valor acordado | Funciones separadas |
| Las fechas son de Bogotá | Un instante se vuelve día con esa zona horaria | Prueba automática |
| Toda escritura deja rastro | Registra actor, valor anterior y valor nuevo | `change_log` y prueba automática |
| Lo usado no se borra del catálogo | Se desactiva | Molde de catálogo en `lib/catalogo` |

## Retención

| Dato | Cuánto se guarda |
|---|---|
| Leads, deals, llamadas y pagos | Sin límite |
| Cuerpo original de un webhook ya procesado, con su registro de entrega | 180 días |
| Cuerpo original con error sin reprocesar | Hasta que alguien lo reprocese |
| Avisos de cambios en Calendly | 90 días |
| Registro de llamadas al MCP | 90 días |
| Vistas previas del MCP | 7 días después de vencer |

## Datos personales y sensibles

El CRM guarda nombre, correo, teléfono, respuestas de formularios, transcripciones de llamadas y, en algunos programas, número de cédula. No guarda tarjetas, cuentas bancarias ni contraseñas de usuarios.

La seguridad por fila de PostgreSQL está activa y no tiene permisos abiertos, y la API pública de datos de Supabase está apagada según la [guía de operación](../operations.md). La aplicación es la única puerta y decide qué ve cada persona, como se explica en [Usuarios y permisos](./07-usuarios-y-permisos.md).

## Ver también

- [Diccionario de métricas](../metricas.md)
- [Restricciones del proyecto](../agents/restricciones.md)
- [Contratos entre módulos](../agents/contratos.md)
- [Operación: migraciones y respaldos](./09-operacion.md)
