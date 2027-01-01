# Integraciones

Una integración es una conexión entre el CRM y un servicio externo, y esta página dice qué entra, qué sale, cómo se autentica y qué hacer si se cae.

## Cómo se configuran

La mayoría de las conexiones se configura por programa, en Programa, sección de integraciones. Un administrador pega el token del proveedor, el CRM lo prueba contra ese proveedor y lo guarda en la base. El valor no se vuelve a mostrar.

Las conexiones que sirven a toda la aplicación, como el ingreso con Google o los servicios de transcripción, usan variables de entorno en Vercel. La lista de lugares está en [Servicios y credenciales](./10-servicios-y-costos.md).

## Resumen

| Servicio | Entra al CRM | Sale del CRM | Protocolo | Autenticación |
|---|---|---|---|---|
| Typeform | Envíos de formulario; cifras de abandono | Nada | Webhook y API HTTPS | Firma HMAC-SHA256 en el webhook; token en la API |
| Dapta Forms | Envíos de formulario | Nada | Webhook HTTPS | Firma HMAC-SHA256 |
| Calendly | Citas nuevas, canceladas, movidas y ausencias; horas libres | Reservar, mover y cancelar citas | Webhook y API HTTPS | Firma HMAC-SHA256 con hora; token en la API |
| Meta, API de Marketing | Campañas, conjuntos, anuncios y gasto | Nada | API HTTPS v26.0 | Token de lectura |
| Meta, API de Conversiones | Respuesta de cada lote | Compras y asistencias | API HTTPS v26.0 | Token por programa |
| Hotmart | Compras aprobadas y completadas | Nada | Webhook HTTPS | Secreto compartido (hottok) en un encabezado |
| Fluxi (WhatsApp de los lanzamientos) | Avisos de quién califica, agenda, mueve, cancela o asiste. Las citas crean llamada, lead y deal | Nada | Webhook HTTPS | Firma HMAC-SHA256 con hora |
| Kapso (WhatsApp Business) | Estado del número y de las plantillas | Plantillas para aprobación | API HTTPS | Llave de API |
| Juanito (WhatsApp) | Confirmaciones de entrega y mensajes por clasificar | Textos y destinatarios de cada aviso | HTTPS, siempre lo inicia Juanito | Secreto en un encabezado |
| Grain | Texto de una llamada grabada | Nada | Lectura HTTPS del enlace compartido | Ninguna: depende de que el enlace sea visible |
| Google, ingreso | Identidad de la persona | Nada | OAuth 2.0 | Cliente OAuth |
| Google Drive y Sheets | Material crudo en Drive; hojas durante un traslado | Copia de comprobantes a Drive | API HTTPS | Cuenta de servicio |
| Datos Abiertos Colombia | TRM: tasa oficial de pesos por dólar | Nada | API HTTPS pública | Ninguna |
| Supadata | Texto de un video | Enlace del video | API HTTPS | Llave de API |
| Anthropic | Traducción de un guion | Texto del guion | API HTTPS | Llave de API |
| Apify | Portada y datos de un video de Instagram | Enlace del video | API HTTPS | Token |
| Groq | Texto con la hora de cada palabra | Audio de una grabación | API HTTPS | Llave de API |

## Qué pasa si una se cae

| Servicio | Qué deja de funcionar | Cómo se nota | Cómo se recupera |
|---|---|---|---|
| Typeform o Dapta | No entran leads nuevos | Solo al abrir Ajustes, Conexión de formularios: la fuente sale sin respuestas. Nadie avisa | Reenvía los envíos perdidos desde el proveedor. Los repetidos no se duplican |
| Calendly | No se reserva ni se mueve desde el CRM; las citas nuevas no llegan | Error al agendar; citas que faltan en Calls | La tarea de las 8:00 a. m. repara las citas de quien reservó desde el formulario. Si la suscripción se perdió, vuelve a conectarla en Programa y compara con Calendly |
| Meta, Marketing | El gasto y el costo por agenda quedan viejos | La fecha de sincronización en Hub, pestaña Pauta. El CRM no compara su gasto con el total de Meta: una diferencia no se detecta | La sincronización de cada día trae los últimos 7 días. Un hueco más viejo requiere volver a traer esas fechas a mano |
| Meta, Conversiones | Meta no recibe ventas ni asistencias | Solo al abrir Programa, Integraciones: eventos fallidos. Nadie avisa | Se reintenta solo con esperas crecientes. Un evento vence al acercarse a los 7 días |
| Hotmart | Las compras no aparecen solas | Falta el pago en el deal | Reenvía el aviso desde Hotmart, o registra el pago a mano |
| Fluxi | Las citas de WhatsApp no aparecen, ni se mueven o cancelan en el CRM | Ninguna entrega nueva de Fluxi en Ajustes, Conexión de formularios; no hay alerta | Fluxi reintenta hasta 48 horas. Los repetidos no se duplican |
| Kapso | No se configuran plantillas ni se ve la salud del número | Mensaje de error en Programa | Revisa la llave y el número en Kapso. Hoy no detiene mensajes a leads, porque el CRM no los envía |
| Juanito | El equipo no recibe avisos por WhatsApp | Silencio en los grupos | Los avisos con ventana salen al volver. Lo que pasó antes de la ventana se consulta en el CRM |
| Grain | Las llamadas quedan sin transcripción | El estado de la transcripción en la llamada | Se reintenta cada día a las 7:00 a. m. |
| Google, ingreso | Nadie inicia una sesión nueva | Error en la pantalla de ingreso | Espera a Google. Las sesiones abiertas duran hasta 8 horas |
| Google Drive | No se copian comprobantes ni se lee material crudo | Error en los registros de la tarea | La tarea de las 4:00 a. m. copia lo que falte |
| TRM | No hay tasa del día nueva | La fecha de la tasa en Pauta | La siguiente tarea trae los días que falten |
| Supadata, Anthropic, Apify o Groq | No avanzan transcripciones, traducciones, portadas o cruces | Media muestra el motivo: llave, pago o cupo | Corrige la causa. La cola sigue sola cada 5 minutos |
| Vercel | Nada funciona: ni pantallas ni webhooks | La aplicación no abre. Nadie avisa | Espera el servicio y reenvía desde cada proveedor lo que no entró |
| Supabase | Nada funciona, aunque `/api/health` siga respondiendo bien | Pantallas con error; webhooks con 503 | Espera el servicio. Los proveedores que reintentan entregan de nuevo |

## Formularios: Typeform y Dapta Forms

Los formularios son la entrada principal de leads. Cada formulario tiene su propia dirección en el CRM, y de esa dirección sale el programa; nunca de un dato del envío.

El CRM guarda todas las respuestas, los envíos parciales y los parámetros UTM. Los UTM son etiquetas en el enlace que dicen de qué campaña llegó la persona. El correo identifica a la persona: el mismo correo en el mismo programa es el mismo lead.

Si alguien cambia una pregunta del formulario, la asignación de campos puede dejar de coincidir. El envío queda guardado con error y se puede reprocesar al corregir la asignación en Programa.

## Calendly

Calendly maneja las citas en los dos sentidos. Cuando alguien reserva, el CRM busca su deal y le cuelga la llamada; el anfitrión de la cita queda como dueño del deal.

Si no hay un deal que coincida con certeza, la cita queda como llamada suelta en el Inbox para que una persona la asigne. El teléfono solo nunca basta para asignarla.

El CRM crea la suscripción de avisos con su propia llave de firma. Esto requiere un plan de Calendly que incluya webhooks y un token de una cuenta con permiso de administración.

## Meta

El CRM usa dos API de Meta con permisos distintos. La de Marketing lee campañas y gasto; la de Conversiones recibe lo que pasó después del clic.

Se envían dos eventos: la compra, la primera vez que un deal llega a una etapa ganada, y la asistencia, la primera vez que llega a Atendido. Cada evento se envía con identificadores cifrados en una sola vía y una clave que evita contarlo dos veces.

| Límite | Valor |
|---|---|
| Eventos por lote | 500 |
| Espera por respuesta | 30 s |
| Primer reintento | 5 minutos. Se duplica en cada falla, hasta 6 horas |
| Vencimiento | 7 días menos 1 hora desde que ocurrió |

## Hotmart

Hotmart avisa cada compra. El CRM busca al comprador por correo y luego por teléfono, reconoce el producto por el código de la oferta y registra el pago en el deal.

Una compra que no se puede relacionar con certeza queda en revisión en el Inbox, con su motivo. Solo se procesan `PURCHASE_APPROVED` y `PURCHASE_COMPLETE`. Los demás avisos, incluidos los reembolsos, se guardan y no cambian nada.

## Fluxi

Fluxi maneja el WhatsApp de los lanzamientos y avisa cuando una persona califica, agenda, mueve, cancela, asiste o no asiste. Es la única conexión que no es de un programa: manda todo a una sola dirección, con un secreto de la cuenta en la variable `FLUXI_WEBHOOK_SECRET`.

El CRM guarda cada aviso una sola vez y luego lo aplica. El programa sale del identificador de Fluxi que cada programa guarda en Programa. Si ningún programa tiene ese identificador, el aviso queda con error y no se adivina.

| Aviso | Qué hace en el CRM |
|---|---|
| Cita reservada, confirmada o actualizada | Crea una sola llamada, con el closer de la cita. Con correo, busca a la persona y su deal, o los crea. Sin correo, queda como llamada suelta. Si la cita ya tiene deal y llega el correo de otra persona, no se mueve: el deal recibe una nota |
| Cita movida | La llamada anterior queda como reagendada y nace otra con la hora nueva |
| Cita cancelada | La llamada queda cancelada. Si alguien ya había marcado su resultado, se respeta y el deal recibe una nota |
| Persona que califica o no califica | Su resumen queda como nota del deal cuando la cita tiene uno. No crea leads ni deals |
| Asistencia, ventas y pruebas | Se guardan y no cambian nada |

Una cita de Fluxi se mueve y se cancela en Fluxi, con el botón «Abrir en Fluxi». El cambio vuelve al CRM como otro aviso. El resultado de la llamada sí se marca en el CRM.

La llamada muestra el origen «WhatsApp (Fluxi)». El origen del deal es otro dato: sale del formulario que llenó la persona. Quien nunca llenó uno aparece como «Sin envío de origen».

Cómo conectar un programa y qué hacer con un aviso que falla está en la [guía de operación](../operations.md#35-citas-de-whatsapp-con-fluxi-tickets-591-y-592).

## WhatsApp

El CRM no envía mensajes de WhatsApp a los leads. Hay dos caminos relacionados y conviene no confundirlos.

- **Juanito** entrega avisos internos al equipo. Es un bot externo que pregunta al CRM qué debe enviar, lo envía y, en algunos casos, confirma la entrega. También le manda al closer textos de recordatorio para que los reenvíe al lead; esa función vive en Juanito, no en el CRM.
- **Kapso** es el proveedor del número oficial de WhatsApp Business. El CRM permite conectar el número y preparar recordatorios de cita, pero el envío no está construido.

## Grain

Grain guarda la grabación y el texto de las llamadas. El closer pega el enlace en la llamada y el CRM lee el texto desde esa página. Solo acepta direcciones `https` de `grain.com` y espera hasta 20 segundos.

No se usa una API oficial de Grain. Un cambio en su página puede romper la lectura sin aviso.

## Ver también

- [API, webhooks y MCP](./06-api-webhooks-mcp.md)
- [Automatizaciones](./08-automatizaciones.md)
- [Servicios y credenciales](./10-servicios-y-costos.md)
- [Decisión: las integraciones viven por programa](../adr/0095-las-integraciones-de-un-programa-viven-en-una-tabla.md)
