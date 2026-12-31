# API, webhooks y MCP

Esta página es la referencia de cada puerta por la que otro sistema puede hablar con el CRM.

## Qué existe y qué no

El CRM no tiene una API REST general. No hay rutas para crear, listar o editar leads, deals o pagos desde otro sistema con una llave.

| Necesidad | Puerta que existe |
|---|---|
| Enviar un formulario al CRM | Webhook de formularios, con formato Typeform o Dapta |
| Avisar una cita de Calendly o una compra de Hotmart | Webhook propio de cada uno |
| Avisar lo que pasa con una persona en WhatsApp (Fluxi) | Webhook propio. El aviso se guarda y todavía no cambia nada |
| Consultar o cambiar datos con un asistente de IA | MCP, con la cuenta y los permisos de una persona |
| Entregar avisos por WhatsApp | Rutas de máquina, reservadas para Juanito |
| Descargar una lista | CSV desde la pantalla, con sesión |
| Recibir avisos cuando algo cambia en el CRM | No existe. El CRM no emite webhooks |

En los ejemplos, `<dominio>` es la dirección del CRM y `<id>` es un identificador que un administrador copia de Programa.

## Webhooks

Un webhook es una petición HTTP que otro sistema envía cuando algo ocurre. El CRM recibe cuatro familias.

| Ruta | Método | Quién la llama | Encabezado de autenticación |
|---|---|---|---|
| `/api/webhooks/formularios/<id>` | POST | Typeform | `typeform-signature: sha256=<firma en base64>` |
| `/api/webhooks/formularios/<id>` | POST | Dapta Forms | `x-forms-signature: sha256=<firma en hexadecimal>` |
| `/api/webhooks/calendly/<id>` | POST | Calendly | `calendly-webhook-signature: t=<segundos>,v1=<firma en hexadecimal>` |
| `/api/webhooks/pagos/<id>` | POST | Hotmart | `X-HOTMART-HOTTOK: <secreto>` |
| `/api/webhooks/fluxi` | POST | Fluxi, una sola dirección para toda la cuenta | `X-Fluxi-Signature: sha256=<firma en hexadecimal>` y `X-Fluxi-Timestamp` |

### Firma

La firma de los formularios es un HMAC-SHA256 del cuerpo exacto de la petición, calculado con el secreto de esa fuente. Si un intermediario cambia un espacio del cuerpo, la firma deja de coincidir.

La firma de Calendly se calcula sobre `<t>.<cuerpo>`, donde `t` es la hora del envío. El CRM la rechaza si tiene más de 5 minutos de diferencia. Hotmart no firma el cuerpo: manda un secreto que el CRM compara en tiempo constante.

La firma de Fluxi se calcula sobre `<X-Fluxi-Timestamp>.<cuerpo>`, con el secreto de la variable `FLUXI_WEBHOOK_SECRET`. El CRM no la rechaza por vieja, porque Fluxi reintenta hasta 48 horas y no dice si renueva la hora; un repetido lo reconoce por su `event_id`.

### Respuestas

| Código | Cuerpo | Qué significa | Qué hacer |
|---|---|---|---|
| 200 | `{"ok":true}` | Recibido y procesado | Nada |
| 200 | `{"ok":true,"otroPrograma":true}` | La cita es de otro programa y se ignoró | Nada |
| 200 | `{"ok":true,"repetido":true}` | Solo Fluxi: ese `event_id` ya estaba guardado | Nada |
| 200 | `{"ok":false,"guardado":true}` | Se guardó, pero no se pudo procesar. En Fluxi, el cuerpo no es JSON o le falta `event`, `event_id` u `occurred_at` | No reenvíes. Si es de un formulario, un administrador lo reprocesa |
| 401 | `{"error":"No autorizado."}` | Falta la firma, no coincide o la fuente no tiene secreto | Revisa el secreto. El cuerpo no se guardó |
| 404 | `{"error":"No encontrado."}` | El identificador no existe o la fuente está inactiva | Revisa la dirección y que la fuente esté activa |
| 503 | `{"error":"No disponible. Reintenta."}` | No se pudo procesar ni dejar registro. En Fluxi, no se pudo guardar | Reintenta |

### Duplicados

Reenviar un webhook es seguro. Cada familia reconoce lo que ya recibió.

| Familia | Cómo reconoce un repetido |
|---|---|
| Formularios | Fuente, identificador del envío y si es parcial o completo |
| Calendly | Evento, hora de creación e identificador del invitado |
| Hotmart | Identificador de la transacción |
| Fluxi | `event_id`. Dos envíos a la vez dejan uno |

### Reintentos

El CRM no controla los reintentos de quien envía: dependen de cada proveedor. El CRM solo pide un reintento cuando responde 503. Cuando guarda un envío con error responde 200, para que el proveedor no insista con algo que necesita una corrección humana.

Cada petición deja un registro con su hora, su código y su motivo. Las de un formulario conocido se ven en Ajustes, Conexión de formularios. Ahí mismo, en «Entregas sin programa», salen las de Fluxi y las que llegaron a una dirección que no existe.

### Eventos que se procesan

| Origen | Eventos |
|---|---|
| Formularios | Envío parcial y envío completo |
| Calendly | `invitee.created`, `invitee.canceled`, `invitee_no_show.created`, `invitee_no_show.deleted`. Mover una cita llega como una cancelación y una creación |
| Hotmart | `PURCHASE_APPROVED`, `PURCHASE_COMPLETE`. Los demás se guardan y se ignoran |
| Fluxi | Ninguno todavía: todos se guardan, sin programa, y quedan como «Recibido, sin aplicar» |

### Probar un webhook de formulario

Esta guía comprueba que la dirección y el secreto de una fuente coinciden.

**Antes de empezar:** usa el [ambiente local](./09-operacion.md#correr-el-crm-en-local), una fuente de tipo Dapta creada ahí y su secreto. En producción crearías un lead real.

1. Guarda en `cuerpo.json` un envío de ejemplo del proveedor.
2. Calcula la firma con el secreto en la variable `SECRETO`:

   ```bash
   FIRMA=$(openssl dgst -sha256 -hmac "$SECRETO" -hex < cuerpo.json | awk '{print $NF}')
   ```

3. Envía la petición:

   ```bash
   curl -i -X POST "http://localhost:3000/api/webhooks/formularios/<id>" \
     -H "content-type: application/json" \
     -H "x-forms-signature: sha256=$FIRMA" \
     --data-binary @cuerpo.json
   ```

4. Verifica que responda 200 con `{"ok":true}` y que la entrega aparezca en Ajustes, Conexión de formularios.

Si responde 401, el secreto o el cuerpo no son los mismos. Usa `--data-binary`: la opción `-d` quita los saltos de línea y cambia la firma.

## De un formulario a una venta

La secuencia muestra el recorrido completo de un lead por las puertas anteriores.

```mermaid
sequenceDiagram
  accTitle: Secuencia de un lead desde el formulario hasta la venta
  actor L as Interesado
  participant F as Formulario
  participant C as CRM
  participant K as Calendly
  actor V as Closer
  participant P as Hotmart
  participant M as Meta
  L->>F: Responde (HTTPS)
  F->>C: Webhook firmado
  C->>C: Guarda el cuerpo, busca el lead por correo
  C->>C: Crea o actualiza el lead, el envío y el deal
  C-->>F: 200
  L->>K: Reserva una cita (HTTPS)
  K->>C: Webhook firmado
  C->>C: Cuelga la llamada y pasa el deal a Agendado
  V->>L: Llamada
  V->>C: Marca que asistió (HTTPS)
  C->>C: Pasa el deal a Atendido y prepara el evento
  L->>P: Paga (HTTPS)
  P->>C: Webhook con secreto
  C->>C: Registra el pago y pasa el deal a Ganado
  C->>M: Asistencia y compra (API HTTPS, cada 5 minutos)
```

*Secuencia de un lead desde el formulario hasta la venta. El pago también puede registrarlo el closer a mano con su comprobante.*

## Rutas de máquina

Las rutas de máquina son las que consume Juanito, el bot de WhatsApp. Siempre las llama él; el CRM nunca le escribe.

Todas usan POST, reciben y devuelven JSON, y rechazan campos que no conocen. Sin secreto o con uno equivocado responden 401 sin cuerpo.

| Ruta | Encabezado | Recibe | Devuelve |
|---|---|---|---|
| `/api/semaforo/envios` | `x-semaforo-secreto` | Nada | Reportes de pauta que tocan en esa hora, con destino y texto. Además sincroniza el gasto del día |
| `/api/semaforo/clasificar` | `x-semaforo-secreto` | Texto, destino y autor de un mensaje | Respuesta para ese mensaje, o nulo |
| `/api/semaforo/estudiantes-nuevos` | `x-semaforo-secreto` | Nada | Avisos de estudiantes nuevos por entregar |
| `/api/semaforo/estudiantes-nuevos/confirmar` | `x-semaforo-secreto` | Hasta 200 entregas | Cuántas quedaron confirmadas |
| `/api/pendientes/avisos` | `x-semaforo-secreto` | La ventana del día | Avisos personales de registros pendientes |
| `/api/pendientes/avisos/confirmar` | `x-semaforo-secreto` | Hasta 200 avisos | Cuántos quedaron confirmados |
| `/api/cierre-de-ventas` | `x-semaforo-secreto` | Fecha opcional | Resumen del día anterior por programa |
| `/api/agendas-nuevas` | `x-semaforo-secreto` | Closer opcional | Citas creadas en los últimos 30 minutos |
| `/api/citas-sin-resultado` | `x-semaforo-secreto` | Nada | Citas que ya pasaron y no tienen resultado |
| `/api/citas-sin-resultado/resumen` | `x-semaforo-secreto` | Nada | Resumen para gerencia de las que llevan más de 24 horas |
| `/api/salud/alertas` | `x-alertas-secreto` | Nada | Alertas técnicas abiertas, con severidad |
| `/api/salud/cierre` | `x-alertas-secreto` | Nada | Texto de cierre técnico del día |

En `/api/agendas-nuevas` el CRM puede devolver la misma cita varias veces. Quien consume debe recordar qué `llamadaId` ya entregó.

Los contratos completos están en [Contratos entre módulos](../agents/contratos.md).

## Otras rutas

| Ruta | Acceso | Qué hace |
|---|---|---|
| `/api/health` | Público | Responde `{"ok":true}` con la hora. Solo prueba que la aplicación está viva, no que la base responda |
| `/api/version` | Sesión | Devuelve el identificador del despliegue |
| `/api/cron/*` | Secreto de tareas | Corre una [tarea programada](./08-automatizaciones.md) |
| `/p/<programa>/.../*.csv` | Sesión y rol | Descarga una lista con los mismos filtros de la pantalla |

Una ruta sin sesión responde 401 en JSON si es de API, o redirige al ingreso si es una pantalla.

## MCP

El MCP (Model Context Protocol) permite que un asistente de IA consulte y cambie el CRM con los permisos de la persona que lo conectó. Ve lo mismo que esa persona ve en pantalla, y nada más.

| Característica | Valor |
|---|---|
| Dirección | `https://<dominio>/api/mcp` |
| Transporte | Streamable HTTP, sin estado entre llamadas |
| Autorización | OAuth 2.1 con PKCE S256 e ingreso con Google |
| Permisos | `lectura` y `escritura`. El segundo solo si el rol tiene alguna acción |
| Token de acceso | 1 hora |
| Token de renovación | 90 días, y cambia en cada uso |

PKCE es una protección de OAuth que evita usar un código robado. El CRM identifica al cliente por un documento público de metadatos, así que no hay que registrarlo antes.

### Conectar un asistente

**Antes de empezar:** necesitas una cuenta activa en el CRM con un rol que admita IA. Los roles Editor y Audiovisual no la admiten.

1. Agrega el servidor en tu cliente:
   - En Claude, crea un conector personalizado con la dirección del CRM.
   - En Claude Code, corre `claude mcp add --transport http retia-crm https://<dominio>/api/mcp` y luego `/mcp`.
   - En ChatGPT, crea un conector con la misma dirección.
2. Ingresa con la cuenta de Google que usas en el CRM.
3. Revisa los permisos y acepta.
4. Pide «¿qué programas veo?». Si responde tus programas, quedó conectado.

Para desconectarlo, entra a Mi espacio, Conexiones de IA. El corte se aplica desde la siguiente llamada.

### Secuencia de una llamada

Un cambio siempre pasa por dos llamadas: una prepara y muestra, la otra confirma.

```mermaid
sequenceDiagram
  accTitle: Secuencia de una llamada al MCP
  actor U as Persona
  participant A as Asistente de IA
  participant S as Servidor MCP del CRM
  participant B as PostgreSQL
  U->>A: Pide un cambio
  A->>S: preparar_accion (HTTPS, token)
  S->>B: Lee token, persona, rol y alcance (SQL)
  S->>B: Ensaya el cambio y guarda la vista previa (SQL)
  S-->>A: Antes, después y efectos externos
  A-->>U: Muestra la vista previa
  U->>A: Confirma
  A->>S: confirmar_cambio (HTTPS, token)
  S->>B: Vuelve a validar y aplica una sola vez (SQL)
  S->>B: Registra quién, qué y resultado (SQL)
  S-->>A: Resultado por fila
  A-->>U: Informa y dice cómo deshacer
```

*Secuencia de una llamada al MCP que cambia datos. Una consulta termina después de la primera respuesta.*

### Herramientas de consulta

| Herramienta | Qué responde |
|---|---|
| `programas_visibles` | Los programas de la persona |
| `capacidades` | Qué puede consultar y cambiar su rol |
| `resumen_del_hub` | Las cifras del Hub en un periodo |
| `consultar_metrica` | Una métrica con las filas que la forman |
| `consultar_hechos` | Envíos, agendas, citas, ventas, pagos o gasto, agrupados |
| `definiciones_de_metricas` | Cómo se calcula cada cifra y qué tablas se pueden leer |
| `consultar_datos` | Una consulta SQL de solo lectura |
| `buscar` y `buscar_leads` | Personas y deals |
| `ficha_de_lead` y `ficha_de_deal` | El detalle de una persona o una oportunidad |
| `tablero_de_deals` | Deals por etapa |
| `opciones_de_filtros` | Valores válidos para filtrar |
| `bandeja` | Pendientes del día |
| `cartera_vencida` | Quién debe y cuánto |
| `students` | Estudiantes con pagos y bienvenida |
| `horas_disponibles` | Horas libres para agendar |
| `estado_de_integraciones` | Estado de conexiones y formularios |
| `pauta_roas` y `origen_del_programa` | Rendimiento de anuncios y origen de los leads |
| `mis_cifras` y `comision_por_linea` | Cifras propias y pagos detrás de una comisión |
| `contenido_de_media` | Piezas y creadores |

ROAS es el ingreso obtenido por cada unidad gastada en anuncios.

### Acciones de cambio

`preparar_accion` y `confirmar_cambio` ejecutan una lista cerrada de acciones. `capacidades` devuelve las que tiene cada rol.

| Tema | Ejemplos |
|---|---|
| Deals | `crear_deal`, `mover_etapa`, `reasignar_deal`, `reclamar_deal`, `anotar`, `anular_deal`, `deshacer_evento` |
| Llamadas | `agendar_llamada`, `reagendar_llamada`, `marcar_show`, `corregir_resultado`, `pegar_grain` |
| Personas | `crear_persona`, `corregir_persona`, `confirmar_contacto`, `separar_contacto` |
| Dinero | `registrar_abono`, `anular_abono`, `registrar_devolucion`, `editar_acuerdo_de_pago`, `asignar_compra` |
| Producto y programa | `crear_sku`, `editar_sku`, `editar_programa`, `crear_fuente`, `crear_enlace_de_pago` |
| Metas y pauta | `guardar_objetivo`, `guardar_umbral`, `guardar_tramo_de_plan`, `sincronizar_meta` |

Quedan por fuera del MCP: escribir secretos, administrar accesos, adjuntar archivos y las pantallas de contenido, que solo se consultan. La lista completa está en la [referencia del MCP](../mcp.md).

### Límites

| Límite | Valor | Qué pasa | Qué hacer |
|---|---|---|---|
| Llamadas | 300 por minuto y token | Error «Muchas consultas seguidas» | Espera un minuto |
| Duración | 60 s por llamada | La llamada se corta | Reduce el periodo o el lote |
| Filas por página | 1 a 200 | Error de entrada | Pide la página siguiente |
| Rango de fechas | 3.660 días | Error de entrada | Divide el rango |
| Filas por lote de cambio | 100 | Error de entrada | Divide el lote |
| Vista previa | 10 minutos y un solo uso | La confirmación se rechaza | Prepara de nuevo |
| `consultar_datos` | 1.000 filas, 5 s y 200 KB | Corta y dice por qué en `truncado_por`, o falla por tiempo | Filtra o agrupa |

Si se pierde la respuesta de una confirmación, repite la misma confirmación. No aplica el cambio dos veces. Preparar otra sí puede duplicarlo.

### Errores de autorización

| Situación | Respuesta |
|---|---|
| Sin token, vencido o revocado | 401 sin cuerpo, con la dirección para autorizar |
| Rol que no admite IA | 403 sin cuerpo |
| Herramienta o acción que el rol no tiene | Resultado con error, que dice qué sí puede usar |
| Código o renovación inválidos | 400 con `invalid_grant` |

Cada llamada queda registrada con persona, herramienta, resultado y duración, sin sus argumentos. Una vista previa sí guarda lo que se pidió cambiar, hasta 7 días después de vencer.

## Recibir eventos de otro sistema

Un sistema distinto a los tres que existen necesita una ruta nueva, y hay que construirla. Primero comprueba si puedes evitarlo: si el otro sistema envía personas interesadas y puede armar el mismo cuerpo y la misma firma de Dapta, basta con crear una fuente en Programa.

Si no puede, esto es lo que toca construir:

1. Define qué evento llega, a qué programa pertenece y qué dato lo identifica sin repetirse.
2. Crea la ruta en `app/api/webhooks/<sistema>/[fuente]/route.ts`. Saca el programa de la dirección, nunca del cuerpo.
3. Usa `recibirWebhook`, de `lib/ingesta/recepcion.ts`. Ya valida la firma antes de procesar, guarda el cuerpo original y registra la entrega.
4. Agrega el verificador de firma del sistema, con comparación en tiempo constante, y guarda el secreto por programa en `integraciones`.
5. Agrega la ruta a la lista pública de `proxy.ts`. Sin este paso, el control de entrada la rechaza por falta de sesión.
6. Traduce el evento con un esquema estricto y llama la función de `lib/` que ya usa la pantalla. No escribas directo en las tablas.
7. Impide duplicados con un índice único sobre el identificador del evento.
8. Agrega una alerta en `lib/alertas/registro.ts` para cuando deje de llegar o falle.
9. Prueba la firma inválida, el repetido, el programa ajeno y el cuerpo mal formado.

Enviar eventos del CRM hacia otro sistema tampoco existe. El molde más cercano es `eventos_meta`: una bandeja de salida que se escribe en la misma transacción que el cambio y que una tarea entrega con reintentos.

## Ver también

- [Integraciones](./05-integraciones.md)
- [Usuarios y permisos](./07-usuarios-y-permisos.md)
- [Referencia completa del MCP](../mcp.md)
- [Decisión: un webhook estándar para formularios](../adr/0055-el-webhook-estandar-de-formularios.md)
