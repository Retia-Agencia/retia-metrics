# Decisiones de arquitectura (ADR)

Cada archivo `NNNN-slug.md` es **una** decisión difícil de revertir: el contexto, lo que se decidió y
por qué. Se escribe un ADR solo si se cumplen las tres: es difícil de revertir, sorprendería a quien
llegue después, y hubo alternativas reales. `/grill-with-docs` y `/improve-codebase` los proponen en
el momento justo. Un ADR nuevo toma el siguiente número libre (`ls docs/adr | tail -2`); los números retirados
no se reutilizan, porque el código los cita. `tests/adr-de-las-filas.test.ts` exige que cada archivo tenga su fila y que
uno reemplazado o retirado esté en "Retirados", no en "Vigentes".

**27-sep-2026: la carpeta se depuró.** Quedan solo los ADR que describen lo que está confirmado para
construir, **reescritos** para decir la decisión vigente sin capas de enmiendas. Los que ya no
aplicaban se retiraron: su texto sigue en git (`git show da68cdf:docs/adr/<archivo>`) y la tabla de
abajo dice dónde quedó lo que seguía vivo de cada uno. El código cita muchos de esos números en
comentarios; esta tabla es la que los resuelve.

## Vigentes

**Datos e identidad**

| # | Decisión |
|---|---|
| [0004](./0004-el-formulario-es-la-fuente-del-lead.md) | El formulario es la fuente del lead, y lo que manda una fuente se guarda como llegó |
| [0005](./0005-dedup-garantizado-por-la-base.md) | Las garantías viven en la base: índices únicos y parciales, no solo código |
| [0035](./0035-el-lead-y-sus-contactos.md) | El Lead es una persona en un programa; el correo manda y el teléfono une y marca (**el alta manual también escribe sus contactos: 0121**) |
| [0036](./0036-el-envio-y-todas-las-columnas-sin-plantilla.md) | El Envío guarda todas las columnas; las promovidas no se repiten |
| [0039](./0039-un-programa-una-fuente-de-leads.md) | Un programa, una fuente de leads activa (**el punto 2 lo enmienda el 0064**) |
| [0064](./0064-un-programa-puede-tener-varios-formularios-activos.md) | Un programa puede tener varios formularios activos a la vez (migrar de proveedor sin perder envíos) |
| [0068](./0068-el-link-de-captacion-sale-de-la-fuente.md) | El link de captación sale de la fuente, con una principal por programa (`programs.form_url` se retira) |
| [0069](./0069-la-etapa-de-entrada-la-decide-el-crm.md) | La etapa de entrada la decide el CRM con la agenda y la calidad; el formulario ya no manda `estado` (reemplaza al 0061) |
| [0055](./0055-el-webhook-estandar-de-formularios.md) | Un webhook estándar para cualquier formulario; el programa sale de la URL |
| [0056](./0056-el-motor-decide-quien-mueve-con-que-motivo-y-datos.md) | El motor decide quién mueve, con qué motivo (cuatro listas) y con qué datos (**el punto 1 lo enmienda el 0070: la cohorte se muda al retomar**) |
| [0057](./0057-el-programa-lleva-su-formulario-y-su-token-de-calendly.md) | El programa lleva su formulario y su token de Calendly (segundo secreto en la base) |
| [0058](./0058-el-webhook-no-pierde-nada.md) | El webhook no pierde nada: caja negra, variables genéricas, un solo mapeo, nombre del lead, re-agenda |
| [0059](./0059-el-deal-historico-nace-en-su-etapa.md) | El deal histórico nace en su etapa, por un template y con su huella (migración de las pestañas de gestión) |
| [0043](./0043-el-area-agrupa-y-el-programa-es-frontera.md) | El Área agrupa por origen; el Programa es frontera, no filtro, y la garantiza la base (0125) |

**El deal y la operación**

| # | Decisión |
|---|---|
| [0037](./0037-el-deal-y-las-once-etapas.md) | El Deal es el objeto central, con once etapas, un solo motor que las mueve y una sola consulta de venta (`ventasConDiaEn`, enmienda del 8-nov al punto 7) (**el punto 2 lo reemplaza el 0065; el Grain como requisito lo enmienda el 0066; las etapas 3, 9 y 11 las reemplaza el 0070**) |
| [0070](./0070-re-agenda-seguimiento-y-proxima-cohorte-son-pendientes-del-deal.md) | Re-agenda, Seguimiento y Próxima Cohorte son pendientes del deal, no etapas: el deal se queda en su etapa y el motor escribe los dos (**el 0153 retira Próxima Cohorte**) |
| [0071](./0071-como-se-mueve-un-deal-por-las-etapas-de-30x.md) | Cómo se mueve un deal por las etapas de 30X: primera actividad → En gestión, contacto → Contactado, los tres intentos alertan y no cierran, cortesía = 100% de descuento con marca (**enmienda el punto 7 del 0059**); enmienda del 14-dic: el valor 0 es solo de la cortesía (ticket 558) |
| [0073](./0073-un-reenvio-sube-el-deal-a-su-mejor-etapa-de-entrada.md) | Un reenvío sube el deal abierto que sigue en una puerta a la etapa de entrada de su mejor envío (S1 a S3, solo hacia arriba); el CRM avisa cuando un lead tiene dos o más envíos |
| [0074](./0074-lo-propio-del-closer-lo-edita-el-closer.md) | Lo propio del closer (su cuenta de Calendly por programa) lo edita el closer; rol, membresías y `closer_id` siguen siendo de quien administra |
| [0075](./0075-la-ficha-se-opera-por-etapa-destino.md) | El deal se mueve con botones de etapa destino (ficha y Kanban, un solo pop-up), las alertas son su recuadro, el comprobante no bloquea (alerta roja) y el closer ve solo sus deals |
| [0076](./0076-el-setter-entrega-el-deal-al-closer-por-la-cita.md) | El setter entrega el deal al closer por la cita y recibe crédito solo con evidencia: link enviado o actividad propia; cuatro caminos de una llamada con su llave, y una suelta solo la cuelga su host |
| [0077](./0077-cada-dato-vive-en-la-pantalla-de-su-objeto.md) | Cada dato vive en la pantalla de su objeto (Programa, Perfil, Deal, Lead) y lo que no se usa se quita; la llamada siempre tiene closer; los canales los crea quien `manejaPauta`; tres franjas en la ficha |
| [0078](./0078-corregir-el-ultimo-movimiento.md) | Corregir deshace el último movimiento humano, restaura su pendiente y exige motivo de corrección (**enmendado por el 0117**) |
| [0117](./0117-deshacer-con-motivo-opcional.md) | Deshacer desde el log restaura cualquier evento humano deshacible, en cualquier momento y con motivo opcional; Corregir etapa elige un destino permitido |
| [0079](./0079-las-tasas-se-cuentan-sobre-el-mismo-grupo.md) | Las tasas del embudo (show, cierre, agenda → venta) se cuentan por deal sobre la cohorte de citas del rango; por closer, sobre sus shows; la cita pasada sin resultado se empuja a marcar en Mi espacio y el Inbox, sin bloquear (enmienda 390); **Pauta usa este grupo restringido a Paid (enmienda 10-nov, D-A)** |
| [0083](./0083-el-humo-de-la-ui.md) | Las pantallas se prueban con un humo de Playwright que abre todo con cada rol, no con tests de componente |
| [0084](./0084-un-gerente-puede-operar-como-closer.md) | Un gerente puede operar como closer: capacidad `opera_como_closer`, no un segundo rol (enmienda el 0003) |
| [0085](./0085-los-archivos-viven-en-storage-y-la-base-los-referencia.md) | Los archivos viven en Storage y la base solo los referencia: tabla `archivos` + FK en el dueño, subida directa firmada, respaldo a Drive (enmienda el 0017 punto 3) |
| [0072](./0072-una-pregunta-por-etapa-mueve-el-deal.md) | Una pregunta por etapa mueve el deal, también al arrastrar el Kanban (muestra lo que tiene y le falta); solo alertas, nada automatizado en v1; Lead Value ordena la cola |
| [0066](./0066-atendido-sin-grain-es-una-alarma.md) | Atendido sin Grain se acepta, cuenta como show y prende una alarma derivada |
| [0015](./0015-resultado-de-llamada-ampliado.md) | La llamada dice qué pasó (ocho resultados); el motor decide qué significa |
| [0049](./0049-calendly-cuelga-llamadas-de-deals.md) | Calendly reconcilia cada cita por UUID del invitado y, sin UUID, por correo confirmado; ingesta, webhook y cron reintentan; si hay duda queda suelta y alarma |
| [0026](./0026-anular-registros-y-borrar-del-catalogo.md) | Un registro se anula, no se borra; del catálogo se borra solo lo que nunca se usó (**enmendado por el 0117**) |
| [0038](./0038-anular-no-es-cierre-perdido.md) | Anular no es Cierre Perdido (enmendado 11-nov: la llamada de un deal anulado tampoco cuenta) |
| [0042](./0042-todo-movimiento-del-crm-deja-rastro.md) | Todo movimiento del CRM deja rastro, desde el primer día |
| [0060](./0060-el-origen-es-del-envio-y-la-venta-hereda-el-del-envio-que-abrio-el-deal.md) | El origen es del envío; la venta hereda el del envío que abrió su deal (cierra D5) |
| [0022](./0022-ventana-de-venta-de-la-cohorte-es-dato-por-cohorte.md) | La ventana de venta es un dato, no una regla del código (enmendado: sin solape, 0123; hoy la ventana es del SKU, 0151) |
| [0080](./0080-la-cohorte-del-deal-la-elige-su-dueno.md) | La cohorte del deal la elige su dueño entre las que venden hoy; en el solape se pueden elegir dos |
| [0081](./0081-mover-o-anotar.md) | Sobre un deal hay dos gestos, Mover y Anotar; Mover pide adentro lo que la etapa destino necesita y los pendientes salen de lo anotado |
| [0082](./0082-el-closer-ve-solo-lo-que-usa.md) | El closer abre solo lo que usa: sin Ajustes, Programa, Hub (de un programa ni de "todos", **enmienda del 30-oct**) ni Metas, cerrados en el servidor |
| [0023](./0023-metricas-por-closer-sin-meta-individual.md) | Las métricas por closer salen de las mismas consultas, y la meta no se reparte |

**El dinero y los catálogos**

| # | Decisión |
|---|---|
| [0013](./0013-abonos-separados-de-ventas.md) | Caja y ventas son dos métricas: cada pago es una fila |
| [0053](./0053-el-acuerdo-de-pago-es-nota-y-fecha-limite.md) | El acuerdo de pago es una nota y una fecha límite, no cuotas |
| [0024](./0024-una-sola-definicion-del-dinero-derivado.md) | Una sola definición por pregunta, empezando por el dinero derivado |
| [0012](./0012-contrato-de-extension-instancias-en-base-tipos-en-codigo.md) | Contrato de extensión: instancias en la base, tipos en el código |
| [0029](./0029-una-fila-de-catalogo-se-crea-por-el-molde-tambien-desde-un-script.md) | Una fila de catálogo se crea por el molde, también desde un script |
| [0065](./0065-el-valor-vendido-lo-escribe-el-closer.md) | El valor vendido lo escribe el closer; el ticket base es de la cohorte y la comisión es un porcentaje congelado; enmienda del 14-dic: una línea no se vende a valor 0 (ticket 558) (**la comisión la reemplaza el 0165**) |
| [0016](./0016-productos-por-programa-los-gestionan-gerentes-y-closers.md) | Los productos de cada programa los gestionan gerentes y closers (**lo del precio lo reemplaza el 0065: `productos` se retira; recursos y plataformas siguen**) |
| [0034](./0034-una-plataforma-de-pago-sirve-a-programas.md) | Una plataforma de pago sirve a programas, por tabla puente |
| [0017](./0017-recursos-solo-como-links.md) | Los recursos son links; el comprobante de un abono puede ser foto |
| [0133](./0133-la-venta-directa-entra-por-el-webhook-de-la-pasarela.md) | La venta directa entra por el webhook de la pasarela (Hotmart), se empareja por correo o teléfono (si no, bandeja), y cae en Students sin dueño para siempre; valor vendido = ticket de la cohorte; un reembolso lo decide una persona (tickets 448 a 455) |
| [0135](./0135-el-mcp-lee-datos-con-sql-por-un-usuario-de-base-propio.md) | El MCP lee datos con SQL de solo lectura (`consultar_datos`) por un usuario de base propio (`mcp_lectura_login`) y un alcance que fija el servidor una sola vez por transacción; `SET LOCAL ROLE` se descartó porque `SET ROLE` se autoriza contra el usuario de sesión (ticket 407, fase 1) |
| [0136](./0136-la-venta-cuenta-por-el-dia-del-primer-pago.md) | La venta cuenta por el día de su primer pago (abono vigente más antiguo, respaldo al día de la etapa): reemplaza fechar la venta por la entrada a Abonado o Completo |
| [0138](./0138-pauta-abre-las-listas-del-embudo-comercial.md) | Pauta abre las cuatro listas del embudo comercial con la capacidad del tablero y la proyección de persona (sin closer, deal ni monto); el Hub conserva solo esos detalles para quien ve el tablero (enmienda al ADR 0052, ticket 458) |
| [0137](./0137-lo-que-se-vende-es-un-sku-en-una-linea-del-deal.md) | Lo que se vende es un SKU, en una línea del deal (programa × producto × cohorte, con precio); reemplaza el 0113. El punto 5 y el producto del punto 1 los reemplaza el 0139; enmienda del 14-dic: un deal no lleva dos líneas vigentes del mismo SKU (ticket 558); enmienda del 16-dic: sí puede, con confirmación explícita (varios cupos); el día de una línea lo define el 0159 |
| [0139](./0139-el-sku-es-lo-unico-que-se-administra-la-cohorte-es-su-ciclo.md) | El SKU es lo único que se administra (nombre, cohorte, precio, % de comisión y cupo); la cohorte queda como el ciclo C<N> que nace desde el popup del SKU con ventana y metas obligatorias; salen `productos`, el ticket y el % del programa y el precio de la cohorte (reemplaza el punto 5 del ADR 0137, ticket 376) (**el % de comisión lo reemplaza el 0165**) |
| [0140](./0140-el-ciclo-del-deal-lo-define-su-sku-y-gerencia-marca-predeterminados.md) | El ciclo de un deal sale de sus líneas, no de la fecha; gerencia marca SKUs predeterminados (varios, sin bloqueo) que todo deal nuevo recibe como líneas propuestas; el tablero de Deals filtra por SKU y deja la cohorte activa (enmienda los ADR 0139 y 0137, ticket 464) |
| [0141](./0141-un-ciclo-nuevo-hereda-los-umbrales-del-anterior.md) | Un ciclo nuevo hereda los umbrales del ciclo anterior de su programa, con rastro |
| [0142](./0142-re-agenda-vuelve-a-ser-tag-del-deal.md) | Re-agenda vuelve a ser un tag del deal, no una columna; reemplaza la columna derivada del 0103 |
| [0143](./0143-etapa-a-futuro-y-motivos-libres.md) | A futuro cuenta como deal abierto; toda flecha con motivo acepta texto y puede guardarlo como opción mediante el molde desde el movimiento (ticket 470) |
| [0145](./0145-una-cita-nunca-cambia-de-fecha.md) | Una cita nunca cambia de fecha: CRM y Calendly conservan la fila anterior y crean otra; la historia previa se rellena desde `change_log` con ensayo en seco (ticket 502, D-16) |
| [0146](./0146-el-hub-en-cuatro-pestanas-y-el-bloque-del-excel.md) | El Hub se organiza en Comercial, Dinero, Pauta y Objetivos; Comercial abre con «El día», las seis cifras del Excel con una lista por tarjeta y base visible en los porcentajes; las tasas por persona permanecen temporalmente en Cifras clave. Enmendado: el Hub de un programa suma Gráficas |
| [0147](./0147-la-cohorte-del-deal-se-cambia-cambiando-su-sku.md) | La cohorte del deal cambia al reemplazar una línea por otro SKU; sus abonos se pasan o descartan y un deal pertenece a todos los ciclos de sus líneas vigentes |
| [0148](./0148-el-gerente-que-opera-como-closer-trabaja-en-su-alcance.md) | El gerente con `operaComoCloser` trabaja leads (dueño, crear personas, reclamar) en todo programa de su alcance sin membresía; la membresía queda como rotación del equipo. Enmienda el 0084 punto 4 |
| [0149](./0149-opera-como-closer-suma-la-operacion-a-cualquier-rol.md) | «Opera como closer» suma la operación de closer a cualquier rol que la admita sin quitarle nada: Inbox, Leads, Deals, Calls y Recursos se abren por `abreOperacion`, no por rol; quien no administra sigue necesitando membresía y ve solo sus deals. Enmienda el 0084 y el 0148 (ticket 519) |
| [0151](./0151-la-meta-y-la-ventana-son-del-sku-el-ciclo-solo-guarda-objetivos-de-pauta.md) | La meta de cupos, la ventana de ventas y el inicio de clases son de cada SKU; dos ciclos distintos de un programa no comparten días de venta (los SKUs de un ciclo sí); la meta del programa suma sus SKUs con cupo; la meta de leads por día es del programa; el ciclo solo guarda los objetivos de pauta; la pasarela asigna por el SKU del enlace (**enmienda 0139, 0140 punto 7 y 0123**, ticket 525); su punto 4 lo enmienda el 0159: cada puesto vendido es un cupo |
| [0153](./0153-proxima-cohorte-se-retira-el-cambio-de-ciclo-es-cambiar-el-sku.md) | Próxima cohorte se retira: pasar a otro ciclo es Cambiar SKU (o Seguimiento si el ciclo aún no tiene SKU); `proxima_cohorte` queda solo como historia del enum, con CHECK; reemplaza el 0104 y enmienda el 0070 |
| [0154](./0154-el-enlace-al-deal-pregunta-por-deal-y-la-marca-no-cambia-la-pantalla-del-rol.md) | Todo enlace a un deal pregunta por ese deal con `abreFichaDeDeal`, la misma función que abre la ficha; «Opera como closer» no cambia la pantalla de entrada ni las secciones del rol. Trae la tabla rol × marca × dueño. Enmienda el 0149 y el 0075 |
| [0155](./0155-el-hub-abre-sin-filtro-y-cada-lectura-recibe-el-mismo-filtro.md) | El Hub abre sin filtro de cohorte: la activa solo pone las fechas de «Desde el inicio» y los objetivos; programa, cohorte y SKU viajan juntos a cada lectura (`FiltroDeDeals`), así la cifra y su lista son la misma población; la barra muestra todos sus filtros siempre. Enmienda el 0106 y el 0136 |
| [0156](./0156-el-filtro-de-cohorte-acepta-varias-y-la-fecha-se-elige-directo.md) | El filtro de cohorte acepta varias en toda pantalla y en el MCP (basta con estar en una); objetivos y metas usan la más reciente de las elegidas; Calls se filtra directo por el día de la llamada. Completa el 0155 y enmienda el 0106 |
| [0157](./0157-el-lead-que-vuelve-pasa-al-sku-que-vende.md) | Si el lead completa otro formulario o reserva otra cita y el SKU de su deal abierto ya cerró ventas, el sistema lo pasa al SKU predeterminado; con abonos no se toca. Enmienda el 0140 y el 0147 |
| [0158](./0158-crear-a-mano-avisa-a-quien-se-parece.md) | Crear un lead o un deal a mano avisa a quién se parece y de quién es, y pide confirmar; un enlace que vence no es comprobante y uno repetido en otro deal se confirma |
| [0159](./0159-un-cupo-vendido-es-una-linea-no-un-deal.md) | Un cupo vendido es una línea vendida de un SKU que cuenta como cupo, no un deal: cinco puestos suman cinco a la meta y una a Ventas; el USD de la meta es el de esas líneas; una línea sin abono propio cuenta desde que se agregó si fue después de la venta. Enmienda el 0151 punto 4 y el 0137 |
| [0160](./0160-las-graficas-se-dibujan-con-shadcn-y-recharts.md) | Las gráficas se dibujan con shadcn Chart sobre Recharts en una sola pieza; los colores son tokens y las reglas del dibujo, funciones puras. Reemplaza el 0091 |
| [0161](./0161-el-abono-guarda-los-pesos-del-comprobante.md) | El abono guarda los pesos del comprobante (`abonos.monto_cop`) y el closer fija los USD con los que cuenta; sin conversión automática; los pesos entre los USD deben dar de 1.000 a 10.000 por dólar; los pesos reales mandan sobre cualquier TRM y los calculados se rotulan aprox.; la cédula se pide en el mismo formulario y, desde la enmienda del 23-dic, también la acepta `registrar_abono` del MCP. Enmienda el 0124 y descarta el ticket 410 |
| [0162](./0162-el-grupo-de-cierre-es-la-unica-medida-del-cierre.md) | El grupo de cierre (escalera) es la única forma de clasificar una venta: dimensión `grupo_de_cierre` del hecho venta con tres valores que suman Ventas; el tipo de cita solo clasifica Citas. Enmienda el 0109 y retira el tipo de cierre del 503b |
| [0163](./0163-una-devolucion-no-es-una-anulacion.md) | Una devolución es una fila propia (`devoluciones`), no un abono negativo ni una anulación: resta de la caja en su fecha, lo abonado es neto, no se devuelve más de lo abonado y una total pasa el deal a Cierre Perdido con la regla vigente (sin descuento aparte de venta ni comisión) |
| [0165](./0165-la-comision-es-del-closer-y-paga-sobre-lo-recaudado.md) | La comisión es de cada closer (un %, un fijo mensual o los dos, por programa y desde un mes) y paga sobre lo recaudado, en el mes en que entra; el SKU solo dice si paga; una cuenta y un lector. Reemplaza el punto 7 del 0065 y la comisión del 0137 y del 0139; enmienda el 0163 |
| [0166](./0166-una-pieza-sale-en-varias-redes-y-el-motivo-es-libre.md) | Una pieza es una sola y sale en varias redes, cada una con su link y el mismo código; el motivo de no grabar es texto libre y aparte se dice si se vuelve a ofrecer. Enmienda el 0108, el 0110 y el punto 3 del 0164 |
| [0167](./0167-solo-lectura-es-una-marca-y-una-sola-reja.md) | Qué ve una persona lo decide su rol; si puede escribir, la marca `users.solo_lectura`, con una sola reja en la sesión y en el MCP; el rol `consulta` lee la operación de todos los dueños, sin cédula ni archivos |

**Origen y atribución**

| # | Decisión |
|---|---|
| [0051](./0051-la-convencion-de-utm-y-el-builder.md) | La convención de UTM y el builder: el CRM genera los links |
| [0045](./0045-la-campana-y-el-patron-utm.md) | La campaña es una entidad y el emparejamiento es determinista |
| [0044](./0044-el-origen-humano-de-un-lead.md) | El origen humano de un lead: el link del closer y `traido_por` |
| [0062](./0062-el-anuncio-es-la-llave-de-la-pauta.md) | El anuncio es la llave de la pauta: UTM de Meta con macros, gasto por su API y origen declarado aparte (enmienda 0045, 0051 y 0052) |
| [0063](./0063-las-metricas-y-los-objetivos-de-pauta.md) | Las métricas y los objetivos de Pauta: registro por token, calificada por `lead_value`, ROAS sobre contratado, metas por área (**el punto 3 lo enmienda el 0088; enmienda del 10-nov: el ROAS de toda la pestaña Pauta es el de la cohorte de registro**) |
| [0087](./0087-el-area-sale-de-una-regla-y-el-detalle-del-arbol-de-meta.md) | El área sale de una regla, el detalle de pauta del árbol de Meta y los canales se definen solos; cualquier id de Meta resuelve; una conexión y N cuentas por programa (enmienda 0045, 0051, 0062 y 0077) |
| [0088](./0088-el-costo-por-agenda-usa-las-agendas-del-crm-y-la-trm-del-dia.md) | El costo por agenda: el semáforo divide por las agendas de Meta (**enmienda del 16-oct**) y el Hub por las del CRM (sin construir, 249); la diferencia es un control; el dinero se cruza con la TRM de cada día, siempre a la vista (cierra A12) |

**Roles y acceso**

| # | Decisión |
|---|---|
| [0003](./0003-roles-sin-herencia.md) | Los roles no heredan: gerente y closer son disjuntos |
| [0025](./0025-developer-es-la-unica-excepcion-a-la-disjuncion.md) | `developer` es la única excepción a la disjunción |
| [0052](./0052-el-cuarto-rol-paid-trafficker.md) | El cuarto rol: Paid Trafficker (**enmendado el 12-nov**: el archivo de la historia del lead le lleva contacto y monto, nunca closer ni deal) |
| [0048](./0048-alcance-del-closer-y-agregado-de-lo-sumable.md) | Un closer ve solo sus programas; el agregado suma solo lo sumable |
| [0028](./0028-ver-como-la-vista-estrecha-guarda-y-proyeccion.md) | "Ver como": la vista estrecha la proyección y la guarda |
| [0030](./0030-mani-y-mani-son-el-mismo-closer.md) | La identidad del closer: FK para lo nativo, nombre normalizado para el histórico |
| [0002](./0002-sesiones-jwt-sin-adapter.md) | Sesiones JWT sin adapter de base |

**Pantallas**

| # | Decisión |
|---|---|
| [0050](./0050-la-navegacion-es-por-objetos.md) | La navegación es por objetos, con selector de programa, Inbox y Dashboard |
| [0067](./0067-numero-y-porcentaje-periodo-a-contra-b-y-toda-cifra-abre-su-lista.md) | Número y porcentaje siempre, periodo A contra B al mismo día hábil, y toda cifra abre su lista (resumen primero) (**cómo se presenta el selector lo enmienda el 0086**) |
| [0086](./0086-el-hub-reemplaza-al-dashboard-y-a-metas.md) | El Hub reemplaza al Dashboard y a Metas (Hoy · Comercial · Dinero · Pauta · Origen) y el periodo se compara "con" algo, sin A ni B |
| [0089](./0089-el-crm-calcula-el-semaforo-y-juanito-lo-manda.md) | El CRM calcula el semáforo de pauta y Juanito lo manda; endpoint de máquina con secreto y sin datos personales (segunda excepción a "nada es público"). Enmendado 15-oct: el reporte (destino, horarios, métricas) se configura por programa en el CRM. 16-oct: el grupo vuelve al programa, opcional, con el de Juanito por defecto (274) |
| [0090](./0090-los-planes-de-accion-viven-en-el-crm.md) | Los planes de acción viven en el CRM, y un rojo del semáforo se cierra con una acción |
| [0094](./0094-un-gerente-o-un-paid-trafficker-puede-quedar-limitado-a-sus-programas.md) | Un gerente o un paid trafficker puede quedar limitado a sus programas, con una tabla de alcance aparte de las membresías; un usuario limitado no administra lo global (`administraGlobal`); enmienda el 0048 y el 0052 (**enmendado por el 0118**) |
| [0095](./0095-las-integraciones-de-un-programa-viven-en-una-tabla.md) | Las integraciones de un programa (Dapta, Typeform, Calendly, Meta) viven en `integraciones`, una fila por programa y tipo, con un solo molde de secreto en `lib/integraciones/`; Ajustes › Meta se retira; enmienda el 0057 y el 0062 |
| [0096](./0096-el-crm-agenda-reagenda-y-cancela-en-calendly.md) | El CRM agenda, reagenda y cancela en Calendly: toda llamada del CRM es una cita real; en setteo se reserva en el round robin del programa (el webhook entrega el deal, ADR 0076), en otra etapa en el evento personal del dueño, guardado en la membresía; Calendly manda el orden; anular una cita también cancela su reserva, con pregunta; enmienda el 0049 |
| [0097](./0097-el-crm-le-devuelve-las-ventas-a-meta.md) | El CRM le devuelve las ventas a Meta por la API de Conversiones: `Purchase` una vez por deal (primera entrada a Abonado o Completo) con el valor vendido, token por portafolio cliente en `integraciones` (`meta_capi`), bandeja de salida con reintento de 7 días; enmienda el 0095 (**10-dic: también `Atendido`, y `event_time` es cuando pasó el hecho**) |
| [0098](./0098-una-cita-de-calendly-es-del-programa-de-su-evento.md) | Una cita de Calendly es del programa de su evento: round robin ∪ eventos personales; el filtro solo aplica si el programa declara su org de Calendly compartida (EstadoX); lo que el CRM ya conoce pasa antes; un event type es de un solo programa; enmienda el 0049 |
| [0099](./0099-la-traza-de-un-envio-pago-de-punta-a-punta.md) | La traza de un envío pago tiene cinco eslabones con dueño (plantilla única de Meta, landing que pasa todo, set estándar de campos ocultos, ingesta, deal); el CRM alarma cuando los envíos pagos llegan sin id del anuncio (290) y toda cifra por anuncio dice su cobertura. **Enmendado 21-oct:** la plantilla única es la de Confianza (`utm_id`; `adset_id` y `campaign_id` opcionales), Sin UTM nunca es orgánico, y los links orgánicos salen de un generador |
| [0100](./0100-un-deal-tiene-una-sola-cita-activa.md) | Un deal tiene una sola cita futura activa: la reserva que llega reemplaza a la anterior (vieja `reagendada` y cancelada en Calendly, dueño = host de la nueva) por las cuatro puertas (formulario, webhook, suelta, CRM); enmienda el 0049 |
| [0101](./0101-un-resultado-se-corrige-con-rastro-y-la-cita-se-resuelve-en-un-solo-lugar.md) | Un resultado de llamada se corrige (Show, No show, Cancelada) con motivo y rastro, y la etapa la mueve el motor; Resultado es la única puerta de una cita viva, el selector muestra el horario de Calendly y permite una hora fuera de Calendly (tickets 291 y 292) |
| [0102](./0102-lead-value-mide-poder-economico-e-intencion.md) | Lead Value mide poder económico e intención: "facilidades de pago" y "puede esperar" bajan un nivel cada una, sin esconder el Calendly ni cambiar Lead Quality; no se recalcula hacia atrás (ticket 295); enmienda el estándar de puntaje |
| [0103](./0103-el-kanban-tiene-columna-re-agenda-y-tres-vistas.md) | El Kanban tiene tres vistas (Llamada, Setteo, Todo) recordadas por persona, sin etapas nuevas; su columna Re-agenda la reemplaza el 0142 |
| [0106](./0106-la-comparacion-es-opcional-y-pueden-ser-varias.md) | La comparación es opcional (el Hub abre en la cohorte en curso, sin B) y pueden ser hasta tres en `?comparar=`; `periodo.b` es la primera. La gráfica no dibuja la meta (sí el ritmo esperado, enmienda del 16-dic) y su tooltip es corto. Enmienda el 0067 y el 0091 |
| [0033](./0033-estructura-por-dominio-y-extracciones-incrementales.md) | Estructura por dominio y extracciones incrementales |

**Media (28-oct, `docs/media/`)**

| # | Decisión |
|---|---|
| [0107](./0107-media-es-un-rol-y-trabajar-contenido-su-pregunta.md) | Media es un rol (`media`) y `trabajaContenido` su pregunta; alcance por programa con el molde del 0094 (**quién más entra: 0164**) |
| [0108](./0108-el-link-de-una-pieza-de-contenido.md) | El link de una pieza: `utm_medium=contenido` y el código opaco de la pieza en `utm_content`, que lee solo el emparejador; el área sigue siendo Orgánico. Enmienda el 0051 y el 0087 |
| [0109](./0109-la-escalera-de-conversion-es-una-funcion.md) | La escalera de conversión: siete escalones por deal (cuatro que pagaron y tres sin venta; «Pagó sin llamada registrada» entró con la enmienda del 28-oct), derivados al leer en `escalonDeDeal`; el corte de "pagó rápido" es un dato del programa |
| [0110](./0110-el-creador-y-la-pieza-de-contenido.md) | El creador (programa opcional) y la pieza son datos; el link fijo es una pieza permanente; los estados los fija el 0164 |
| [0111](./0111-el-cockpit-se-migra-por-estrangulamiento.md) | El cockpit se migra al CRM por estrangulamiento: datos y pantallas al CRM, el motor sigue en n8n detrás de una fachada |
| [0112](./0112-insights-de-llamadas-desde-grain.md) | Los insights salen del link público de Grain (al pegar y por cron), una extracción guardada por llamada; media ve citas sin identidad; el agente del cruce deja propuestas en el banco |
| [0164](./0164-la-pieza-recorre-seis-hechos-y-se-agenda-por-normas.md) | La pieza recorre seis hechos en participio, sin «descartada»; grabación y crudo son objetos con links; las normas de la parrilla rigen desde una fecha; dos saludes en días (edición y publicación); entran el editor y audiovisual solo a lo suyo. Enmienda el 0107, el 0110 y el 0111 |
| [0114](./0114-el-crm-decide-los-avisos-y-juanito-los-entrega.md) | El CRM decide los avisos al equipo y Juanito los entrega: aviso post-llamada y resumen de la mañana al closer, pulso del día al grupo de ventas, la confirmación la dice el closer y la reenvía Juanito; sin datos del lead; banner del Hub como único latido. **Enmienda 3-nov:** el CRM cancela en Calendly a quien no confirmó, solo en casos seguros y con modo aprobar por programa (366) |
| [0115](./0115-reglas-de-norte-de-las-metricas.md) | Las nueve reglas de norte de las métricas: un concepto un módulo, paridad probada, toda razón con su cobertura, un nombre por concepto, la pantalla sin jerga y con formato único, la escritura exige lo que la métrica necesita, reemplazar es borrar, una jerarquía con las enmiendas arriba, terminado con evidencia (tickets 351 a 362); **enmienda 10-nov: vocabulario único de rótulos y universo a la vista (D-C), vacío es «—» (D-E)** |
| [0116](./0116-la-busqueda-por-texto-viaja-en-la-url.md) | La búsqueda libre de las listas viaja en `?q=` como única excepción de dato personal en query strings; Volver usa el historial de la app y cae al destino validado cuando no lo hay (ticket 365) |
| [0118](./0118-un-solo-alta-de-usuarios-y-todo-gerente-puede-crear.md) | Un solo alta de usuarios en `/ajustes/usuarios`, abierta a todo gerente dentro de su alcance; un selector de programas cuyo efecto lo decide el rol; el alcance lo fija el gerente global o el developer (**enmienda el 0094**) |
| [0119](./0119-el-mcp-del-crm.md) | El MCP hace lo mismo que la pantalla, según el rol, pero rápido y en lote: un SELECT escoge y la acción cambia; vista previa, rastro y deshacer; quedan fuera secretos, accesos y archivos; la llave directa se descartó. Enmendado por el 561: qué lee cada rol del trabajo ajeno y la vista de rol que escribe |
| [0120](./0120-registro-tipado-de-metricas.md) | Un registro tipado y puro de métricas (`lib/metricas/registro.ts`), una ficha por concepto con la clave del vocabulario; el nombre sigue en `lib/vocabulario-metricas.ts`; el diccionario se genera a medias (§3.0 estructurado, prosa a mano); funciones por nombre verificadas por test; migración con trinquete de pendientes; **enmienda 10-nov (403 F2): el registro admite también las claves de Pauta (`ClaveDePauta`) y el trinquete queda solo en el vocabulario del Hub** (**concreta el 0115 N1, N4 y N7**) |
| [0121](./0121-el-lead-nace-con-su-fecha-y-sus-contactos.md) | El lead nace con su fecha y sus contactos: la ingesta escribe `fecha_primera_aplicacion` (envío o recepción), un solo ancla de fecha (`fechaAnclaLead`), el alta manual escribe sus contactos y la calificación del resumen desempata de forma estable (**concreta el 0115 N1 y N6; enmienda el 0035**) |
| [0122](./0122-una-venta-vigente-tiene-dueno.md) | Una venta vigente tiene dueño: `CHECK` en `deals` (Abonado o Completo, no anulada, sin `owner_user_id` se rechaza), con una excepción nombrada: el deal histórico migrado de la hoja (`huella_migracion`); las ventas históricas de Comunicarte quedan sin dueño por decisión de desarrollo; la identidad del closer de un abono es `registrado_por_user_id`, no el texto (**concreta el 0115 N6; enmienda el 0030 y el 0037**) |
| [0123](./0123-las-ventanas-de-venta-no-se-solapan.md) | Las ventanas de venta de las cohortes de un programa no se solapan: `EXCLUDE` con `btree_gist` sobre `(program_id, daterange de venta cerrado)`; las dos parejas existentes se corrigieron; el catálogo traduce el 23P01; una cohorte nace con meta de 50 leads por día (**enmienda el 0022; concreta el 0115 N6**) |
| [0124](./0124-la-moneda-es-un-conjunto-cerrado-en-la-base.md) | La moneda es un conjunto cerrado en la base: `CHECK` de COP o USD (`abonos`, `enlaces_pago`, `gasto_pauta`, `cuentas_publicitarias`, `fotos_pauta`) o solo USD (`eventos_meta`, `cuotas_pactadas`); una suma que mezcla monedas no se calcula (saldo `null` con razón, gasto por `convertirGasto`); la TRM la mantiene el cron de pauta |
| [0125](./0125-el-programa-lo-garantiza-la-base.md) | El programa de una fila hija lo garantiza la base: `UNIQUE (id, program_id)` y FK compuestas en `lead_contactos`, `deals`, `calls`, `abonos` y `eventos_meta`; `programs` borra con `restrict` hacia leads, deals, llamadas, abonos, cohortes y fuentes |
| [0126](./0126-roas-proyectado-y-su-confirmacion.md) | ROAS proyectado: citas por venir × prob. de show y cierre de su closer (3 semanas, muestra mínima del programa) × precio de la cohorte; se guarda con un cron diario (la confirmación automática se retiró el 9-dic); «—» con motivo sin gasto completo o sin historial (**ticket 375**) |
| [0127](./0127-retencion-de-sobres-y-notificaciones.md) | Retención: sobre crudo procesado 180 días (junto con su entrega), con error pendiente nunca, notificaciones de Calendly 90 días; un cron diario por lotes, sin migración (**concreta el 0058; ticket 402**) |
| [0128](./0128-aviso-de-estudiante-nuevo-a-customer-success.md) | Aviso de estudiante nuevo a CS: fila en `moverEtapa` (una por deal, índice único), Juanito entrega por número con opt-in y confirma; el endpoint lleva datos personales solo dentro del texto (**ticket 408**) |
| [0130](./0130-toda-alerta-tecnica-sale-por-un-solo-contrato.md) | Toda alerta técnica sale por un solo contrato: el CRM la evalúa en un registro exhaustivo, Juanito la entrega al grupo CRM Retia - Health y detecta él mismo cuando el CRM no responde (ticket 425); enmienda del 13-nov: silencio global de 3 h y cierre del día a las 9 p.m. (ticket 426) |
| [0131](./0131-lo-que-nadie-lee-se-borra-de-la-base.md) | Lo que nadie lee se borra de la base: seis migraciones (0137 a 0142), cada una leída a mano y con respaldo de lo que tenía datos |
| [0132](./0132-el-estado-del-programa-decide-la-pantalla.md) | El estado del programa decide qué pantallas ofrece: un registro de pasos de configuración (solo token de Calendly y fuente principal bloquean), un recorrido para el inactivo y tres pestañas para el activo (tickets 430 a 434) |

**Plataforma**

| # | Decisión |
|---|---|
| [0047](./0047-la-base-se-muda-a-supabase.md) | La base usa Supabase con `pg`, un pool por proceso y transacciones de verdad |
| [0020](./0020-tests-de-base-con-pglite-en-memoria.md) | Los tests de base corren contra PGlite en memoria |
| [0006](./0006-dependencias-solo-cuando-hay-codigo.md) | Un paquete no se instala antes del código que lo usa |
| [0001](./0001-npm-en-vez-de-pnpm.md) | npm en vez de pnpm |

## Retirados el 27-sep

| # | Qué decía | Por qué se retiró | Dónde quedó lo vigente |
|---|---|---|---|
| 0000 | Cómo se registran los ADR | Se fundió en este índice | este archivo |
| 0007 | El cron del sync corre una vez al día | El sync de Sheets se retira con el corte directo (T3, 22-sep) | el cron que existe hoy, en `operations.md`; el límite de Vercel Hobby, en `plan.md` §7 |
| 0008 | Sheets deja de ser fuente de llamadas y ventas | Superado: Sheets deja de ser fuente de todo | 0004 y 0037 |
| 0009 | El dashboard abre a los closers lo que el 0003 prohibía | Acotado por el 0048 hasta quedar dentro de él | 0048 |
| 0010 | Los registros nativos reusan `calls` y `sales` | `sales` no existe; las llamadas cuelgan del deal | 0037 y 0015 |
| 0011 | El closer de un registro es texto copiado | Los registros nativos pasan a FK a `users` | 0030 |
| 0014 | "Corte" pasa a llamarse "Cohorte" | Hecho; no queda nada por decidir | vocabulario en `overview.md` |
| 0018 | Producción y desarrollo en ramas de Neon | La base se mudó a Supabase | 0047 |
| 0019 | Plantilla de lead por programa, heredada por fuente | Era del sync de Sheets | 0036 (qué campo es cuál) y 0039 |
| 0021 | El responsable y el alta manual viven en el CRM | El responsable pasó a ser el dueño del deal | 0037 (dueño, reclamo) y 0044 (alta manual, CPL) |
| 0027 | Una venta sabe de qué llamada nació | `sales` no existe; la llamada cuelga del deal | 0037 (la lección: nada de emparejar por heurística) |
| 0031 | Una corrida de sync es de un programa, con candado en la base | El sync de Sheets se retira (T3). El código y su test siguen vivos hasta que se retire (decisión A6 del plan) | el molde del candado por índice parcial, en 0005 |
| 0032 | El estado del lead es una categoría de la hoja | Quién calcula el Estado está abierto (A1 y D4 del plan) | 0004 punto 3 (se guarda como llegó); `plan.md` §7 |
| 0040 | El sync se dispara por capas | El corte directo (T3) deja al webhook como única entrada | el webhook propio, en `plan.md` §4.3a |
| 0041 | Las cuotas pactadas son filas | En v1 no hay cuotas | 0053 (incluye la forma correcta si algún día se cobra por cuota) |
| 0046 | El CRM genera los links; árbol de campaña | El árbol se aplanó y el resto se fundió en la convención de UTM | 0051 |

## Retirados el 29-sep

| # | Qué decía | Por qué se retiró | Dónde quedó lo vigente |
|---|---|---|---|
| 0054 | El Estado de llegada lo pone el formulario (tres valores fijos: descartado, setteo, con calendly) y el CRM lo traduce | El 29-sep una edición del Typeform de Tactical quitó la variable y el CRM dejó de abrir deals en silencio; desarrollo pidió que los valores y su etapa sean datos y que descartado desaparezca (`docs/_archivo/analytics.md` §2.4) | 0061. El código lo sigue hasta el ticket 117. Texto: `git show 17cbcd1:docs/adr/0054-el-estado-de-llegada-lo-pone-el-formulario.md` |

## Retirados el 14-nov

| # | Qué decía | Por qué se retiró | Dónde quedó lo vigente |
|---|---|---|---|
| 0092 | Form30x es el tercer proveedor de formularios | El programa AI Second Brain Jurídico salió del CRM | No aplica; se retiró el proveedor |
| 0093 | Los parciales de Form30x se leen por la API cada 30 minutos | El programa AI Second Brain Jurídico salió del CRM | No aplica; se retiró el proveedor |

## Retirados después del 14-nov (y el 0061)

El archivo sigue en la carpeta con su estado al inicio.

| # | Qué decía | Por qué se retiró | Dónde quedó lo vigente |
|---|---|---|---|
| 0061 | El Estado de llegada lo manda el formulario y una tabla por programa lo lleva a su etapa | La etapa de entrada la decide el CRM con la agenda y la calidad | 0069 |
| 0091 | Las gráficas del CRM son ECharts, siempre a través de una pieza propia | Solo se usaban líneas y barras, y no se parecían al resto del Hub | 0160 |
| 0104 | Próxima cohorte es una pantalla del programa | Pasar a otro ciclo es cambiar el SKU | 0153 |
| 0105 | Un envío falso se marca Sospechoso y se anula en cascada | Desarrollo descartó el frente el 7-dic; no se construyó | No aplica |
| 0113 | El abono adicional (1:1) suma a la caja sin ser venta | El 1:1 es la venta de su SKU | 0137 |
