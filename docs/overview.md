# Overview del CRM de Retia

Qué es la herramienta, para quién, qué hace y qué no, de principio a fin. Es la lectura para entender
el producto sin abrir código. Los diagramas y los componentes están en
[`structure.md`](./structure.md); cómo se opera, en [`operations.md`](./operations.md); qué falta,
en [`tasks/README.md`](./tasks/README.md); el porqué de cada decisión, en
[`adr/`](./adr/README.md).

Consolidado el 27-sep-2026 a partir de la spec (16 al 24-sep), el diseño del producto, el glosario,
las reuniones de septiembre y los datos de las dos hojas. Leyenda: ✅ decidido · 🟡 propuesta · 🔴 falta
decidir.

---

## 1. El problema

Retia es una agencia de gestión de infoproductos que vende programas de alto ticket por llamada. Hoy
tiene dos: **ComunicArte** y **Tactical Investor**.

El pipeline de ventas está desconectado:

- Los closers mandan los comprobantes de pago como **screenshots a un grupo de WhatsApp**, y se pierden.
- Hay **una hoja de Google Sheets por programa**. Ahí caen los leads del formulario, un Apps Script los
  clasifica, y los closers registran las llamadas **a mano**, en texto libre.
- El reporte diario lo armaba Michael a mano: grupo de WhatsApp, calendario compartido y resumen de
  las closers, pasados por su Claude personal, y un PDF para Gerencia. **El dato quedaba atrapado ahí.**

La pregunta más cara de la empresa la hizo Daniel Tovar: *"no sé si estoy perdiendo plata o no con la
pauta"*. Nadie la puede responder sin trabajo manual porque la cadena se corta en tres puntos:

1. El UTM entra con el lead y **no llega a la venta**.
2. El comprobante de pago **nace en un chat** y alguien lo transcribe a mano.
3. El ROAS se calculaba a mano y **se dejó de calcular** sin que nadie lo decidiera.

| Hoy | Con el CRM |
|---|---|
| Comprobantes como screenshots en un grupo | El abono registrado como dato, con su comprobante |
| Dos hojas manuales, una por programa | Una base central, con la misma forma para todos los programas |
| Michael reconcilia tres fuentes y arma un PDF | El dashboard se calcula solo desde lo registrado |
| "¿Cómo vamos?" depende de que alguien lo genere | Cualquier gerente o closer lo ve en vivo y lo verifica |
| Las etapas viven en etiquetas de WhatsApp Business | Las etapas viven en el deal, con historial |

## 2. Qué es

**El lugar donde vive la operación comercial de Retia: los leads, los deals, las llamadas, los pagos y
la plata cobrada, con las métricas calculándose solas encima.** No es un dashboard que refleja lo que
sigue viviendo en WhatsApp: es donde se trabaja el pipeline. Y de ahí sale, sin armar nada a mano, la
analítica de toda la operación: de dónde viene cada lead y cada venta hasta el anuncio, cuánto cuesta cada
etapa con el gasto de Meta, y cómo va la cohorte contra su meta cada día (reunión con Pauta, 29-sep;
[`analytics.md`](./_archivo/analytics.md)).

**Lo que tiene que trackear, sí o sí:**

1. **El camino de cada deal**, desde que llega el lead hasta que se pierde o se paga completo, con todo
   colgado: programa, cohorte, valor vendido, closer, llamadas, Grain, abonos, comprobantes, acuerdo de
   pago e historial.
2. **El origen de cada lead**: UTM estandarizado cruzado con la inversión en pauta, para saber qué
   canal, qué campaña, qué anuncio y qué closer convierten. El gasto entra por la API de Meta (ADR 0062).

**Principios** (del diseño del 20-sep, vigentes):

- **Toda la información de la operación en un solo lugar.** Lo que no entra hoy (Kapso, Grain por API)
  queda con su enganche previsto.
- **Cero error humano en los campos.** Cada etapa tiene requisitos; el sistema mueve el deal cuando el
  requisito se cumple y bloquea cuando no. Nada que decida se escribe a mano.
- **Base normalizada:** lo derivable se calcula, no se guarda.
- **Nada escrito a mano en el código que el negocio deba poder cambiar:** programas, cohortes,
  campañas, closers y motivos son filas que el equipo crea (ADR 0012). *"El equipo crea sus productos;
  Mani construye la herramienta."*
- **Cada programa es independiente:** la misma persona en dos programas son dos leads, y las tasas de
  dos programas nunca se combinan (ADR 0043).
- **Inspiración: HubSpot**, su forma de conectar objetos (contactos, deals, actividades), adaptada. No
  se compra HubSpot: se decidió construir el 19-sep, y la revisión del 22-sep lo recomendó de nuevo
  (queda por ratificar, R10) porque reproduciría la dispersión que
  tiene 30X (un pipeline por programa, dinero en campos duplicados) y no expresa el programa como
  frontera ni los abonos como filas.

## 3. Los programas

| | ComunicArte | Tactical Investor |
|---|---|---|
| Qué es | Comunicación ejecutiva. Virtual en vivo, 2 meses. Facilitan Milena Morales y Rosario Gómez | De Cero a Tactical Investor, trading, con Juan Pablo Vieira. Mes 1: 12 sesiones de 2 h (mar, mié y jue, 6 a 8 p.m.); mes 2: 4 sesiones. Grabaciones por un año |
| ICP | Gerentes y jefes de área con equipo a cargo, de 30 a 50 años | Personas con ingreso declarado de USD 1.000 o más |
| Precio de lista | USD 797 desde el 13-ago (antes 697, que se respetó a quien ya lo tenía cotizado). ✅ Confirmado por Mani el 28-sep: el de lista es 797 | USD 1.500 a la TRM del día |
| Condiciones | Único descuento: USD 100 por dificultad real de pago (beca). Mentoría 1:1 de USD 1.590 (6 sesiones), solo si la piden | Pago único con 10% de descuento, USD 1.350, vigente 24 h desde la llamada. Reserva con USD 500 y saldo con fechas; 2 o 3 cuotas |
| Quién ve el Calendly en el formulario | ingreso de ~USD 1.500 o más (medido el 23-sep) | ingreso de USD 3.000 o más (observado) |
| Comisión del closer (hoja) | USD 80 por venta | USD 100 por venta |
| Cohorte C2 | meta 50 cupos · venta del 14-ago al 21-sep (27 días hábiles) · clases el 22-sep | meta 50 cupos del equipo (lo del webinar no cuenta) · venta del 19-ago al 29-sep (30 días hábiles) · clases el 29-sep · C3: clases el 10-nov, venta desde el 30-sep, meta 60 según Pauta (29-sep; ComunicArte "60 igual") |

Datos de los consolidados de C2 de Michael (14-sep) y de las hojas; cada cohorte guarda su propia
ventana, meta y precio (ADR 0022). Las URLs de cada programa están en `operations.md`.

**Medios de pago en uso:** PayPal, MercadoPago, Hotmart, Bancolombia, Zelle, DollarApp, Global66 y
Binance/USDT. Los abonos se registran siempre en **USD** (Michael, 16-sep).

## 4. Quién lo usa: los actores

**Esta sección es la ficha canónica de cada actor** (Mani, 2-oct): quiénes son, qué historias de usuario
tienen, qué ven y qué operan. Qué hace cada actor en cada componente del CRM está en la matriz de
[`_archivo/plan.md`](./_archivo/plan.md) §4.0 (foto de octubre); qué pantalla ve cada uno, en [`structure.md`](./structure.md) §8. Leyenda: ✅
construido · 🟡 en `main`, sin recorrido · ⛔ decidido, sin construir.

| Actor | Quiénes | Su momento de tensión hoy |
|---|---|---|
| **El Sistema** | el webhook de formularios, Calendly, el motor de etapas | · (no se cansa, pero si una fuente deja de mandar algo, falla en silencio: por eso las alarmas) |
| **Setter** (función, no rol) | una persona con cuenta de closer que contacta a quien no agendó (ADR 0076) | mandar el link de agenda y no saber si el lead agendó |
| **Closer** | Andrea Machado, Maru Marquez y Jero (equipo de Vieira); desde el 2-oct, Nicolás y Francisco (closers nuevos, Mani 2-oct) | al colgar una llamada: sale a mandar un screenshot al grupo o a pedir un link de PayPal |
| **Gerente** | Alejandro Carvajal (Alejo) y Daniel Tovar; Michael Castellanos (Ops) está saliendo y su papel lo toma Mani (2-oct) | preguntar en el grupo "¿cuántas calls, cuántos no-show, cuántas ventas hoy?" y esperar el PDF |
| **Paid Trafficker** ⛔ (102) | el equipo de pauta: Anderson, César y Daniela Rodríguez | reconciliar a mano Meta, la hoja de ventas y Calendly para saber qué creativo vende |
| **Customer Success** ⛔ (145) | por definir | hacer el onboarding (WhatsApp, grupo, correo, Circle) sin que quede registro |
| **Consulta comercial** (589) | proveedores externos que solo miran | pedir por chat quién se registró, qué respondió y si compró |
| **Developer** | Mani y quien mantenga la herramienta | saber si algo falló o qué cambió sin abrir la base a mano |

**Cuentas.** Cada closer entra con **su propia cuenta de Google**, así sus llamadas y pagos quedan a su
nombre. Los gerentes comparten `administrativa@retiagrowth.com`, que no registra llamadas atribuidas a un
closer. El developer entra con cualquier cuenta a la que se le asigne el rol. Quien controla el acceso es la
tabla `users`, no Google. Los roles son los de
`ROLES` en `lib/auth/roles.ts`, y a cualquiera menos al developer se le puede poner la marca «Solo lectura» (ADR 0167).

Retia se organiza además en **áreas** (Gerencial, Comercial, Pauta y Media), que no son roles: agrupan leads
y deals según su origen (ADR 0043).

### Lo que hace cada actor

**El Sistema** (nadie lo opera; su trabajo se ve en el historial como "sistema"):

1. ✅ Recibe cada envío del formulario, identifica al lead y abre el deal en su **puerta de entrada**:
   Potencial (parcial, venga con la calidad que venga), Registrado (completo sin calidad alta), Calificado (completo con Lead Quality High) o Agendado
   (agendó) (ADR 0069). Si la persona vuelve a llenar el formulario con un envío mejor, sube el deal (ADR
   0073).
2. ✅ Cuelga cada cita de Calendly de su deal por el UUID compartido con el link del formulario y lo mueve a
   Agendado; sin UUID usa solo un correo confirmado y, si tiene duda, deja la llamada suelta con alarma
   (ADR 0049). Mueve reagendas, cancelaciones y no-shows.
3. ✅ Mueve a Atendido cuando se pega el Grain, y a las dos etapas de ganado cuando se registra o anula un
   abono.
4. ✅ Calcula saldo, comisión, cartera vencida y alertas al leer; nunca mueve un deal porque pasó el tiempo.

**Setter** (ADR 0076; mismos permisos que un closer):

1. ✅ Trabaja la cola de **En gestión** desde el Inbox: reclama, contacta y registra cada intento.
2. 🟡 Manda el **link de agenda** y marca "Ya se lo mandé". La cita por Calendly entrega el deal a quien da
   la llamada; quien dejó la marca o una actividad propia queda con el crédito de setter en la cita que consiguió
   (`calls.setter_user_id`). Ser
   dueño por defecto sin esa huella no da crédito. Si a 1 día hábil no hay cita, alerta.
3. Como cualquier closer, no abre el Hub (ADR 0082).

**Closer** (ve solo los programas de su membresía, ADR 0048, y en Deals solo los suyos, ADR 0075):

1. ✅ Abre el **Inbox** de su programa: lo sin dueño, las llamadas que Calendly no pudo colgar sin duda y lo
   suyo que necesita atención (llamada de hoy sin resultado, pendiente sin fecha, compromiso vencido, fecha de
   pago vencida, deal sin actividad).
2. ✅ Mueve sus deals con los **botones de etapa destino** de la ficha o arrastrando en el Kanban; los dos
   abren la misma pregunta con lo que el deal tiene y le falta (ADR 0072, 0075). 🟡 Lo obligatorio que falta
   sale en rojo (143).
3. ✅ Después de la llamada pega el link de **Grain** (pasa solo a Atendido) y responde **"¿Cómo terminó?"**:
   pagó, compromiso, seguimiento, otra llamada o perdido. No existe "no cerró" sin decir qué
   sigue.
4. ✅ Si cerró: escribe el **valor vendido** (el descuento sale contra el ticket base de la cohorte), registra
   el abono (el comprobante no bloquea: si falta, queda una alerta roja), la fecha límite y la nota del
   acuerdo, y declara el **área** por la que llegó el lead. El deal pasa solo a Ganado Pago Parcial o a Ganado
   Pagado Completo.
5. ✅ Marca el onboarding de sus estudiantes (una sola marca hasta el 145).
6. ✅ Encuentra brochures y links de pago en **Recursos**, en un clic, y crea los de sus programas.
7. ✅ Desde el 224 (ADR 0082, "el closer abre solo lo que usa") el **Hub** de un programa no es suyo: la ruta le
   responde 404 y su trabajo lo ve en **Mi espacio**. Tampoco el de "todos los programas" (enmienda del 30-oct).
8. 🟡 Asigna su propia cuenta de Calendly por programa desde **Perfil** (ADR 0074).
9. ⛔ Tiene **su link de captación** por programa, para que el lead que trae cuente como suyo (086).
10. ⛔ Su **reporte del día** sale del CRM en vez de escribirlo en WhatsApp (158).

Deja de hacer: mandar el comprobante al grupo, llenar el registro a mano, escribir Sí/No, buscar links en
WhatsApp, calcular su comisión.

**Gerente:** ✅ abre el **Hub** de un programa o de "todos los programas" (ahí solo aparece lo que se
puede sumar), con cada cifra abriendo su lista y la comparación con otro periodo cuando la pide (ADR 0106); ✅ ve todos los deals del programa,
reasigna dueños, revisa la cartera vencida y anula lo que no debió existir; ✅ administra programas,
cohortes, usuarios, membresías, catálogos, fuentes y canales, y conecta el Calendly del programa. Si tiene
alcance limitado, da de alta y gestiona usuarios solo dentro de esos programas; ✅ ve la
meta del mes y la de la cohorte en Hub › Hoy (la página de Metas se fundió en el Hub, ADR 0086); ✅ ve en Hub ›
Origen y Pauta de dónde vino cada envío y el ROAS por campaña, conjunto y anuncio; 🟡 los costos por etapa (123).

**Paid Trafficker** ⛔ (ADR 0052 enmendado, Mani 29-sep): arma sus UTM de Meta con macros y el CRM las
recibe; el gasto de sus anuncios entra solo por la API de Meta (ADR 0062). Genera en el builder los links de
orgánico. Ve el Hub de sus programas (Hoy, Pauta con el ROAS, Origen) y la tab Programa, **menos el trabajo del equipo
comercial** (`veEquipoComercial`: comparativo entre closers y comisión); no ve deals, llamadas ni
abonos sueltos.

**Customer Success** ⛔ (GC-42, GC-43; ticket 145): ve Students y la lista de Leads (15-dic), y marca los cuatro pasos del onboarding
(mensaje de bienvenida por WhatsApp interno, grupo de WhatsApp, correo de bienvenida, Circle), cada uno con
quién y cuándo. No mueve etapas.

**Consulta comercial** (589, ADR 0167): ve Leads con sus envíos, respuestas y origen, y los Deals y Calls de todos los dueños, con
sus compras, en los programas de su alcance. No escribe nada ni abre otra pantalla de trabajo.

**Developer:** todo, sin restricción, más Nerd Stats (salud de la herramienta y bitácora de cambios) y "ver
como" gerente o closer (ADR 0025, 0028).

### Dónde se cruzan

Un actor le entrega algo a otro en nueve puntos (setter → closer por la cita, closer → Customer Success al
ganar, closer → Pauta con el área declarada, gerente ↔ closer al reasignar, y los del sistema). La tabla con
su estado a octubre está en `docs/_archivo/plan.md` §4.0 ("Los traspasos entre actores").

## 5. El recorrido de un lead, de principio a fin

1. **Llega el envío.** La persona llena el formulario del programa (Typeform o Dapta Forms) y el envío llega
   al CRM por webhook, con todas sus respuestas, sus UTM, su **Lead Quality** y su **Lead Value**. Se guarda
   aunque esté a medias: un envío parcial también abre deal, en Potencial (GC-27; A-41 cerrada el 2-oct: así se hace en 30X).
2. **Se identifica a la persona.** Mismo correo, mismo lead. Mismo teléfono con otro correo: se une y se
   marca para que un gerente lo revise, nunca se fusiona a ciegas.
3. **Nace el deal en su puerta.** El CRM decide la etapa con tres hechos del envío (ADR 0069): agendó →
   Agendado; parcial → Potencial, venga con la calidad que venga; completo High → Calificado; completo con otra
   calidad → Registrado. Si llegó al Calendly (parcial High) y a los 5 minutos no agendó, sale urgente en el Inbox
   ("No agendaron").
4. **Se trabaja.** Con la primera actividad comercial el deal pasa a **En gestión**, la cola del setter; un
   contacto logrado lo pasa a **Contactado** (ADR 0071). El setter manda el link de agenda; cuando la cita
   entra por Calendly, el deal pasa a **Agendado** y queda de quien da la llamada (ADR 0076). Si no hay
   certeza de a qué deal va la cita, queda suelta en el Inbox.
5. **La llamada.** Si ocurre, se pega el Grain (**Atendido**). Si falla, el deal se queda en su etapa con el
   pendiente Re-agenda (ADR 0070). Un deal tiene todas las llamadas que haga falta y nunca se duplica.
6. **Cómo terminó.** Pagó (Ganado Pago Parcial o Ganado Pagado Completo), dijo que sí y paga después
   (**Compromiso Verbal**, con fecha límite), lo va a pensar (pendiente Seguimiento), quiere la siguiente
   cohorte (cambia el SKU del deal, o Seguimiento con la fecha en que abren ventas si el ciclo no tiene SKU; ADR 0153), o dijo que no (**Cierre perdido**, con motivo).
7. **El pago.** El closer escribe el valor vendido; cada abono es una fila con su comprobante. La etapa la
   mueve la plata: primer abono, Ganado Pago Parcial; saldo en cero, Ganado Pagado Completo.
8. **Estudiante.** Un deal en ganado es un estudiante de la cohorte de su deal desde el primer pago (GC-41).
   Hoy se marca cuándo se le hizo el onboarding (`onboarded_at`); con el 145, sus cuatro pasos.
9. **El origen.** Cada envío lleva su canal, su área, su campaña, su anuncio y, si lo trajo un closer, quién;
   la venta hereda el del envío que abrió su deal (ADR 0060). Con el gasto de Meta por anuncio, el CRM dirá
   qué canal, qué campaña y qué creativo convierten. Al cerrar, el closer declara además el área por la que
   llegó ("¿cómo nos conociste?"): solo cuenta para las ventas sin UTM, y nunca se mezcla con él.

**Las once etapas del deal** (las del HubSpot de 30X, GC-01): Potencial · Registrado · Calificado · En
gestión · Contactado · Agendado · Atendido · Compromiso Verbal · Ganado Pago Parcial · Ganado Pagado Completo
· Cierre perdido. Re-agenda y Seguimiento son **pendientes** del deal, no etapas (ADR 0070).
Qué mueve cada una y con qué requisito: [`manual-gestion-comercial.md`](./manual-gestion-comercial.md) y
`structure.md` §3.

## 6. Qué información guarda, y las reglas que no se rompen

| Se guarda | Para qué |
|---|---|
| El lead y todos sus correos y teléfonos | que la misma persona no sea tres |
| Cada envío del formulario, con todas sus respuestas | volver atrás a ver qué contestó, aunque hoy no se use ese campo |
| Los UTM de cada envío | la atribución: de qué canal y qué campaña vino |
| El deal, su etapa y su dueño | en qué va cada oportunidad y de quién es |
| Cada cambio de etapa, con fecha y persona | la conversión y el tiempo en cada etapa. **No se puede reconstruir después** |
| Las llamadas, con su Grain y su resultado | saber qué pasó en cada una |
| Cada abono por separado | la caja cobrada es distinta de las ventas |
| Todo movimiento, con quién y cuándo | auditoría: *"¿quién cambió esto?"* tiene respuesta |

- **Toda tasa se cuenta sobre personas, nunca sobre filas.** Contar filas infla las tasas cerca de un
  60% (Tactical tenía ~2.950 filas que eran ~1.840 personas).
- **Caja recaudada ≠ ventas.** La caja es la suma de los abonos por la fecha del abono; las ventas son
  los deals en Ganado Pago Parcial o Ganado Pagado Completo. Nunca se deriva una de la otra.
- **Anular ≠ Cierre Perdido.** Perdido es "el lead dijo que no" y cuenta en el embudo. Anulado es "este
  registro nunca debió existir" y no cuenta en ninguna métrica.
- **Nunca se convierte moneda en silencio.** El ticket va en USD, la pauta en COP; la moneda va al lado
  del número. La moneda es un conjunto cerrado en la base (COP o USD; ADR 0124).
- **Todas las fechas son de Bogotá** (`-05:00`, sin horario de verano).
- **Días hábiles:** todo lo que no sea sábado o domingo; los festivos cuentan como hábiles (regla de
  Retia, no del calendario colombiano).
- **Nada es público.** Sin sesión no se ve ni una cifra, y ningún dato personal va en una URL.
- **Retención: para siempre** (Mani, 19-sep). No se borra ni el lead ni sus respuestas.
- **No se guarda** ningún dato de tarjeta, cuenta bancaria ni instrumento de pago (solo monto y
  plataforma). De la persona sí se guardan la cédula y los documentos que entrega, como el RUT. Marco regulatorio revisado con el equipo el 19-sep: sin obligaciones
  extra, porque los datos los entregaron los leads y los pagos no guardan datos delicados.

## 7. Qué mide

| Métrica | Qué es |
|---|---|
| Lead a venta | ventas ÷ leads (personas) |
| Invitado a venta | ventas ÷ leads que agendaron. Umbral operativo 15%: por debajo, el problema es la operación, no el volumen de leads |
| % de show | de los deals con una cita ya ocurrida en el rango (su hora pasó y no se reagendó; la cancelada cuenta como no asistió; la cita sin resultado queda fuera del cociente y se muestra aparte), cuántos llegaron a una (ADR 0079) |
| % de cierre | de esos deals con show, cuántos están vendidos hoy; por closer, sobre los shows que tomó: cada deal va al closer de su último show o, sin show, al de su última cita (ADR 0079). Mismo grupo arriba y abajo: nunca pasa de 100% |
| Agenda → venta | de los deals con cita en el rango, cuántos tuvieron show y están vendidos hoy = % de show × % de cierre (ADR 0079) |
| Caja recaudada | suma de abonos cuya fecha cae en el rango |
| Meta de cupos y meta dinámica | la meta de cupos es del SKU y el programa suma las de sus SKUs con cupo; la dinámica ("meta de hoy") es lo que faltaba al abrir hoy ÷ días hábiles que quedan contando hoy; no descuenta lo que se vende hoy (352, DA-5) |
| Contribución | las ventas de la cohorte de un closer. **No existe meta individual** (ADR 0023) |
| Conversión etapa a etapa y tiempo en etapa | cuenta deals distintos, no entradas |
| Registros vs agendas por canal | la métrica de Media: TikTok puede traer muchos registros y pocas agendas |
| CPL, costo por agenda, por llamada, por llamada calificada, por show y por venta (CAC) | el costo por agenda del semáforo divide por las agendas de Meta (ADR 0088, enmienda del 16-oct); el resto, y el del Hub (249), gasto del área Pauta ÷ el conteo de Pauta, por área, campaña, conjunto y anuncio; sin gasto, "sin pauta" en vez de $0. Umbrales de Pauta (29-sep, en COP): costo por agenda meta 60.000, aceptable 80.000 (antes: estándar de Daniel Tovar, USD 20 y alerta en USD 100) |
| ROAS y ad profit | sobre ventas **contratadas** (valor vendido de los deals vendidos) frente al gasto de Meta (ADR 0063), con la TRM oficial de cada día del gasto, siempre a la vista (ADR 0088) |
| Llamada calificada | llamada que ocurrió de un lead cuyo `lead_value` del formulario está en el conjunto calificado del programa (por defecto MUY ALTO y ALTO VALOR) |
| Calidad de la traza | % de **envíos** Paid por nivel de origen: anuncio, conjunto o campaña, solo área (no hay traza por venta) |
| Cumplimiento por área | la meta de la cohorte repartida en cupos por área (paid, orgánico, referidos): vendidas, faltan, requeridas por día, ritmo y proyección, con semáforo |
| Leads por área | Gerencial, Comercial, Pauta, Media, derivados del canal |
| Comisión | por closer: lo recaudado en el periodo × el % de su regla ese mes, más su fijo mensual (USD; el fijo en COP va al lado), calculada; nunca se guarda el monto (ADR 0165) |

Lo que pidió cada área (Alejo, 21-sep): **Comercial**, close rate, show rate y el estado del lead por
etapa; **Pauta**, todo por UTM, por fecha, canal e inversión; **Media**, registros contra agendas por
canal; **Gerencial**, rendimiento de las áreas, % de cierre por closer y leads por área. Gerencia pidió
además números y tablas antes que estética, y un reporte de un botón. Los umbrales de éxito llegan
cuando haya datos. Criterio para el Hub: el número que no soporta una decisión, no va.

La comparación con el periodo anterior o la cohorte anterior, en el mismo día hábil, se pide (ADR 0106). Un registro
es un envío contado una vez aunque llegue parcial y completo. El detalle de cada fórmula, solo en
[`metricas.md`](./metricas.md).

Dos cubetas de origen huérfano, siempre visibles y nunca juntas: **sin UTM** (llegó sin origen:
irrecuperable; el 21-sep era el 15% de los leads, 26% en Tactical) y **sin clasificar** (trae UTM pero
no casa con ningún canal o campaña: se arregla con una fila y repara hacia atrás).

## 8. Alcance

**Entra en v1:** leads por formulario y alta manual; deals con once etapas y Kanban; llamadas colgadas
del deal, con Calendly; abonos con comprobante (link o foto); acuerdo de pago como nota con fecha
límite; Students por cohorte con onboarding; recursos y links de pago; Inbox; Hub por
programa y agregado de lo sumable (antes Dashboard, ADR 0086); atribución por canal, campaña, anuncio y área, con el gasto de Meta por su API; costos por etapa y
cumplimiento de la cohorte por área; builder de links para orgánico y closers; roles
closer (que también hace de setter), gerente, paid trafficker, customer success y developer; Nerd Stats con bitácora; snapshot del dashboard en PDF (lo toman todos los roles y recibe el mismo
objeto que pintó la pantalla, 19-sep);
el traslado y la migración de lo que hay en Sheets.

**No entra en v1:**

- Kapso o WhatsApp dentro del CRM, y recordatorios automáticos (se guarda la fecha que necesitarían).
- Análisis de los transcripts de Grain. Mani propuso a futuro algo que prepare el guion de la llamada
  según lo que convierte (24-sep).
- El PDF narrativo de Michael: el dashboard **es** el reporte.
- Ventas que vuelven solas desde los checkouts (Hotmart, PayPal, MercadoPago).
- Acortador de links y URL libre en el builder. (El desglose por conjunto y anuncio **sí entra** desde el
  29-sep, ADR 0062.)
- Llamada confirmada (la confirma Juanito, afuera) y el costo del orgánico, que queda al radar
  (`analytics.md` DP-13 y DP-14). Crear o pausar campañas en Meta desde el CRM.
- Constructor de consultas y vistas guardadas (entran cuando alguien se queje de rearmar un filtro).
- Cuotas pactadas fila por fila (ADR 0053), calendario, checklist de onboarding.
- Unir el lead de un programa con el del otro (solo un aviso en la ficha).
- El lead magnet de Juan Pablo, el newsletter, el dashboard de videos por creador ("primero ventas").
- Una API propia para herramientas externas.

## 9. Criterios de aceptación

1. Un closer registra una llamada cerrada con su venta y su primer abono, y quedan con su closer,
   cohorte, programa y valor vendido correctos, visibles en el dashboard sin usar WhatsApp.
2. Un cierre de cualquier closer lo ven igual otro closer **del mismo programa** y un gerente; un closer
   sin membresía en ese programa no lo ve.
3. Un gerente que filtra por programa y fechas ve agendas, show, ventas, % de cierre y caja calculados
   desde los registros, con la caja sumando los abonos del rango aunque la venta sea de antes.
4. Un gerente crea un programa nuevo con su cohorte, su fuente y sus recursos desde la app, y el
   programa funciona sin tocar código.
5. Un gerente da de alta un closer, lo asigna a un programa, y ese closer registra y aparece en las
   métricas del programa.
6. Un closer que necesita un brochure o un link de pago lo encuentra vigente en Resources y lo copia en
   un clic. ✅ hecho.

Qué paso del plan original cumplía cada uno: `docs/_archivo/plan.md` §6.

## 10. De dónde salió

| Fecha | Qué pasó |
|---|---|
| 18 y 19-ago | Esqueleto con login de Google, roles y el motor de datos: sync con Sheets y dedup |
| 29-ago al 14-sep | Revisión externa y remediación (21 de 33 hallazgos cerrados) |
| 14-sep | Reunión con Mike, Alejo y Daniel Tovar: CRM propio con dashboard central, los closers registran con su perfil, reporte de un botón, rapidez sobre estética |
| 15 al 20-sep | Spec, ADR y el MVP: programas y catálogos configurables, registro de llamadas y abonos, dashboard, recursos, Nerd Stats |
| 19-sep | Se decide construir el CRM propio y no comprar HubSpot |
| 20 y 21-sep | Modelo tipo HubSpot (Lead, Envío, Deal, etapas), leyendo las hojas y los Apps Script. Reunión con Alejo: las cuatro áreas y el UTM como base de las métricas |
| 22-sep | Revisión del modelo: el setteo vive en el deal. La base se muda a Supabase. Los leads entrarán por webhook, con corte directo |
| 23-sep | La ingesta escribe y califica (6.397 de 6.400 envíos coinciden con la hoja). Sistema de diseño Tinta y paleta de la agencia |
| 24-sep | Dirección de producto (ADR 0048 a 0052). Reunión con los closers (abajo). Mani adopta la tabla de transiciones, el acuerdo de pago como nota (ADR 0053) y "operación antes que analítica" |
| 27-sep | Comercial da luz verde. Se consolida el plan y la documentación. Mani pide que el Estado lo asigne el formulario y un webhook estándar para cualquier formulario |

### Lo que dijeron los closers (24-sep)

Mani con Andrea, Maru y Jero, unos 30 minutos. Las etapas y el modelo Lead → Deal quedaron validados
sin objeciones (*"súper intuitivo"*, *"no vi que se saltaran ninguna parte"*).

- **Validado:** las once etapas y el Kanban; el Grain como requisito para Atendido (todas las llamadas
  se graban); cada closer tiene su cuenta de Calendly y es dueña de sus llamadas (Andrea y Maru tienen
  un correo por programa); el Setteo lo toma el primero que lo ve (el turno fijo de la hoja está
  desactualizado y se retira); onboarding como un sí/no; productos y recursos, sin objeción.
- **N1. Priorizar el Setteo, ya ordenado y no como filtro:** primero quien declaró más de 10.000, luego
  más de 3.000, y así bajando; y qué tan caliente está (quien se acaba de registrar cierra más).
- **N2. El dolor número uno es registrar después de varias llamadas seguidas.** El cierre de una
  llamada tiene que costar pegar el Grain y un clic.
- **N3. Los acuerdos de pago se conversan, no son cuotas fijas.** Regla general: pagar todo antes del
  inicio del programa; como caso extremo, a la mitad. Hay descuentos, con un límite que no se dijo.
- **N4. Los closers no traen leads propios** hoy.
- **N5. UTM: prioridad altísima.** Jero consigue la reunión con Pauta.
- **N6. Juanito** (la automatización de recordatorios, fuera del CRM) falla en los push; los números
  "equivocados" eran de leads que pusieron un teléfono en el formulario y otro en la agenda.
- **N7.** Los Grain se analizan a mano: Andrea y Maru solo pegan el link; Jero saca la transcripción y
  la pasa por Claude.
- Ya usan las **etiquetas de WhatsApp Business** como etapas ("seguimiento", "pagado"): la evidencia de
  que el CRM tiene que reemplazarlas.

## 11. Vocabulario

Los términos del negocio son los mismos en la conversación, en el código, en la base y en la pantalla.

**El modelo**

- **Programa:** una línea de formación con sus leads, su formulario, su Calendly, su meta y sus
  recursos. Es parte de la identidad de un lead: una frontera, no un filtro, y la garantiza la base (ADR 0125): un lead, deal, contacto, llamada, abono o evento no puede apuntar a un padre de otro programa, y un programa con historia no se borra.
- **Lead:** una persona dentro de un programa. La misma persona en dos programas son dos leads. Nace con su fecha de
  primera aplicación (la del envío, o cuando el CRM lo recibió si el parcial no trae fecha) y con sus contactos; la
  métrica **Leads** cuenta personas por esa fecha, también a quien solo dejó un parcial (406), y quien se dio de alta a mano no es un lead de formulario (ADR 0121).
- **Envío:** cada vez que alguien llenó el formulario, parcial o completo. Su llave es el token del
  formulario. *No confundir con "registro" en el sentido de Media, que es un envío contado como métrica.*
- **Sobre crudo:** un envío de webhook que llegó con la firma buena y no se pudo procesar (sin correo,
  payload raro, la ingesta falló). Se guarda el cuerpo tal como llegó para reprocesarlo; no es un envío
  todavía (tabla `sobres_crudos`, ticket 106). Se conserva 180 días (los que fallaron y nadie reprocesó, nunca se purgan); las notificaciones de Calendly, 90 días (ADR 0127).
- **Deal:** la oportunidad de venderle un programa a un lead. Tiene dueño, etapa, valor vendido y cohorte.
  Como máximo uno abierto por lead y programa.
- **Formulario completo:** la persona terminó el formulario.
- **Deal desde un formulario completo / desde un parcial:** es completo si el lead tiene al menos un envío
  completo del programa hasta el corte; es parcial si solo tiene envíos parciales. El orden en que llegaron no
  cambia la clasificación. Un deal abierto a mano no es de ninguna de las dos (ticket 381).
- **Etapa:** en cuál de los once pasos está un deal (los del HubSpot de 30X). La escribe el CRM, siempre por
  el motor. *No confundir con el Pendiente ni con la Lead Quality del envío.*
- **Embudo comercial:** de los deals que se abrieron en el periodo, cuántos llegaron a agendar, tener la llamada y comprar.
- **Conversión por etapa:** de los deals que llegaron a una etapa, cuántos pasaron, cuántos siguen ahí y cuántos se perdieron ahí.
- **Días en la etapa:** la mediana de días hábiles que un deal tarda en salir de una etapa.
- **Días de la cita al pago:** la mediana de días hábiles entre la cita atendida y el primer abono de quien no pagó en la llamada.
- **Perdidos por motivo:** deals cerrados como perdidos en el periodo, agrupados por el motivo que eligió el closer.
- **Ticket perdido:** el precio de lista, en USD, de los deals perdidos; no es un valor pactado.
- **Puerta de entrada:** las tres etapas donde nace un deal sin agenda (Potencial, Registrado, Calificado),
  más Agendado si agendó en el formulario. La decide el CRM con agenda y calidad (ADR 0069).
- **Pendiente:** lo que el closer tiene que hacer con un deal que no avanzó: re-agendar o hacer el
  seguimiento. El deal se queda en su etapa mientras lo tiene, y tiene a lo sumo
  uno. *No es una etapa ni un Estado* (ADR 0070). Desde el 9-oct no se elige: sale de lo que se anota
  (próximo contacto → Hacer seguimiento, no-show o reagenda →
  Reagendar; ADR 0081). *En la operación le dicen "tag".*
- Tipo de cita (sustantivo: Primera, Setting, Reagenda, Seguimiento) dice qué fue una cita; el pendiente del deal (verbo: Reagendar, Hacer seguimiento) dice qué falta hacer.
- **Pasar a otro ciclo:** es Cambiar SKU; si el ciclo no tiene SKU todavía, Seguimiento con la fecha en que abren ventas (ADR 0153). La pantalla Próxima cohorte se retiró.
- **Mover y Anotar:** los dos únicos gestos sobre un deal. **Mover** cambia la etapa, por el diálogo de la
  etapa destino (el mismo del arrastre). **Anotar** no la cambia: deja un comentario y, si aplica, el dato
  que pone un pendiente. Cada anotación queda en las Actividades del deal (ADR 0081). *Evitar: "registrar
  actividad", "dejar en espera", "intento".*
- **Deshacer:** devolver un evento humano del log a su estado anterior. Antes de confirmar muestra qué valor hay y
  cuál quedará; el motivo es opcional y el log conserva quién lo hizo y cuándo. Un deshacer no se deshace; una
  anulación sí, y el registro vuelve.
- **Venta (Ventas):** un deal en Abonado o Completo; cuenta una vez, el día en que entró a ese estado por primera vez (hora de Bogotá), y
  deja de ser venta si pasa a Cierre Perdido. Una venta puede ocupar varios cupos o ninguno. *No es «Cierre» ni «% de cierre»: ese es otro universo (deals con show).*
- **SKUs vendidos:** líneas vendidas; cada línea cuenta una vez. Un deal con dos SKUs vendidos cuenta como una Venta y dos SKUs vendidos. El día de una línea es el de su primer abono; sin abono propio, el de la venta, o el día en que se agregó si fue después.
- **Vendido, Recaudado, Por cobrar, Entró a caja:** los cuatro nombres del dinero, uno por pregunta (ticket 374).
  **Vendido**, **Recaudado** y **Por cobrar** son tres cifras del MISMO conjunto de ventas (las que dejan pasar cohorte,
  periodo y closer) y van siempre juntas, en ese orden (369): Vendido es el valor que el closer escribió; Recaudado, lo
  abonado a esas ventas a hoy, menos lo devuelto; Por cobrar, lo que falta (Vendido − Recaudado, venta por venta). **Entró a caja** es otra
  pregunta: los abonos con fecha en el periodo, de cualquier venta, menos las devoluciones con fecha en el periodo (cada una
  resta en su fecha, no en la del pago), por moneda y sin convertir. *Evitar: "Monto", "Contratado".* El vocabulario completo del Hub vive en
  `lib/vocabulario-metricas.ts`.
- **Objetivo:** lo que la empresa quiere lograr. Siempre con su apellido: **Objetivo del día, de la semana, del mes, de la
  cohorte** (cupos) y **Objetivo de leads** por día. *"Meta" sola no se dice en pantalla (378, 4-nov): se confundía con
  la plataforma de pauta y con el objetivo; Meta queda solo para Meta Ads.*
- **Objetivo de leads:** cuántos leads por día hábil declara el negocio en la cohorte (`meta_leads_dia`). Si no está
  configurado se muestra **—** y la tarjeta ofrece definirlo. Es el mismo en El día y La semana (`metaDeLeads`); *no
  confundir con Leads que hacen falta*.
- **Leads que hacen falta:** cuántos leads por día calcula la proyección para alcanzar el objetivo de cupos con los
  días y conversiones disponibles. Su cadena (cupos que faltan ÷ días hábiles ÷ cierre ÷ asistencia ÷ citas por lead)
  y el origen de cada tasa viven en el Info de Hoy. Es un requerido calculado, no un objetivo. Si alguien compra varios puestos, pide más leads de los necesarios. *Antes: "Necesarios para llegar".*
- **Cupos vendidos:** las líneas vendidas de SKUs que cuentan como cupo, una por puesto: quien compra cinco puestos suma cinco
  (ADR 0159). Un 1:1 no suma. «Cupos vendidos hoy» son los del día.
- **Llevamos:** lo acumulado desde que empezó el periodo hasta hoy; llena la barra de avance. Cuenta cupos vendidos. *Antes: "Real".*
- **Realizadas, Personas que asistieron y No asistió:** Realizadas cuenta las citas ocurridas; Personas que asistieron es el porcentaje por persona (deal): quienes asistieron ÷ personas con una cita que ya ocurrió y resultado marcado; No asistió es el complemento marcado por el closer. La cita cancelada y la cita sin marcar no son No asistió. *Evitar: “Show”, “Shows”, “No-show”, “No show”, “Llamadas atendidas”.*
- **Se conectó sin confirmar:** la tasa de Personas que asistieron entre quienes no confirmaron su cita antes de su hora (confirmar después de la hora no cuenta como confirmada). Conserva el mismo grupo y cobertura.
- **Cita pasada sin resultado («Sin resultado»):** una cita que sigue «agendada» aunque su hora ya pasó: un dato que falta, no un no show. El Inbox y la bandera del Hub la cuentan sin los negocios ya cerrados; la escalera la muestra aparte de sus escalones. Se empuja al closer a marcarla sin bloquearlo: chip «Sin resultado» en Mi espacio y, en el Inbox del equipo, el conteo por closer (390). La cita suelta no cuenta como por marcar (decidido por Mani, 7-nov).
- **Cierre perdido con pagos registrados:** un negocio que está en Cierre perdido y aun así conserva al menos un abono vigente. Es una inconsistencia (plata cobrada sobre una venta perdida), no un resultado del negocio; aparece como bandera roja del Pulso, por programa, con su 0 explícito, y su cifra abre la lista de esos negocios (405). Impedir el movimiento que la produce queda fuera: hoy es alcanzable por la flecha P y por la corrección de etapa.
- **Universo de una cifra («de pauta», «todas las áreas», «tuyas»):** lo que la cifra cuenta, siempre visible junto al rótulo. «De pauta» es solo lo que viene de anuncios pagos; «todas las áreas» suma pauta, orgánico, referidos y registros sin origen; «tuyas» es el de Mi espacio: solo los deals y las llamadas del closer que mira (ticket 419, DC-4, 13-nov).
- **Realizadas sin Grain, Realizadas sin valor vendido, Realizadas sin Grain a hoy y Cierre perdido con pagos:** los controles de calidad del Pulso, cada uno un concepto con su ficha. «Realizadas sin Grain» cuenta las citas realizadas del periodo sin enlace de grabación; «Realizadas sin valor vendido» y «Realizadas sin Grain a hoy» cuentan deals realizados, en foto de hoy; «Cierre perdido con pagos» es la inconsistencia descrita arriba. *Antes: «Atendidos sin valor vendido» y «Atendidos sin Grain».*
- **Compromisos verbales y Por cobrar hoy:** dos fotos de hoy de la plata por perseguir, solo en el Hub del programa. «Compromisos verbales» cuenta los negocios en Compromiso verbal por vencimiento de su fecha límite de pago; «Por cobrar hoy» suma, en USD, el saldo de los negocios en Abonado por cuánto se pasó su fecha de pago. «Por cobrar hoy» no es «Por cobrar» de Dinero, que mira solo las ventas del periodo.
- **Deals por dueño:** los deals creados en el periodo repartidos por el dueño que tienen hoy, con «Sin dueño» como grupo propio para poder repartirlos; suma lo mismo que Deals creados, que no se atribuye a un closer.
- **Agendadas, Citas y Agendas de Meta:** Agendadas cuenta citas creadas en el periodo (el MCP la llama «agendadas», no «citas»); Citas cuenta por la fecha de la cita, sin canceladas ni reagendadas; Agendas de Meta es el universo del pixel. Cada reagenda crea una nueva Agendada, pero la cita vieja reagendada no cuenta en Citas. Meta se muestra aparte y puede diferir. *“Agendas” suelto no se usa.*
- **Envíos y Leads:** **Envíos (completos y parciales)** cuenta los formularios completos y los parciales de quien se fue a mitad sin completar (429, decidido por Mani el 14-nov), y se muestran las dos cifras, cada una con su lista. Leads cuenta personas distintas, una por programa, incluyendo a quien solo dejó un parcial. La ficha Objetivo de leads se mide contra Leads del día; Envíos conserva sus otras lecturas. Pauta, el costo por registro y la conversión de la landing cuentan solo **Registros completos** (lo que cuentan Meta y el Excel): otra pregunta con su propio nombre. *“Registros” no se usa como rótulo.*
- **Ventas, Ventas del periodo y Vendidas del grupo con cita:** Ventas es el conteo canónico; Ventas del periodo usa fecha de venta (el día del primer pago, ADR 0136) y Vendidas del grupo con cita es el numerador de Compraron tras asistir. Cupos vendidos es otra cifra: cuenta puestos, no ventas. *Evitar: “Cierres” y “Ventas cerradas”.*
- **Compraron tras asistir:** asistentes que compraron ÷ asistentes.
- **Personas con cita que compraron:** personas que compraron después de agendar ÷ personas del grupo de citas.
- **Ventas sobre llamadas:** Ventas del periodo ÷ Realizadas del periodo; cada parte usa su propia fecha.
- **Ventas sobre citas:** Ventas del periodo ÷ Citas del periodo; cada parte usa su propia fecha.
- **Corregir etapa:** cambiar la etapa a cualquiera de los destinos permitidos sin inventar un resultado de negocio.
  No entra a Ganado ni a Cierre perdido, y no sale de una etapa ganada; esos cambios se hacen sobre el abono, la
  cortesía o el cierre que los causó.
- **Compromiso Verbal:** la persona confirmó que va a pagar y dijo en qué fecha. Sin fecha prometida no es
  Compromiso Verbal: es Seguimiento (reunión del 9-oct).
- **Notificaciones:** la pestaña de Mi espacio donde el closer ve lo que le toca, por tipo (Hoy, Re-agenda,
  Seguimiento, Vencidos, Calendly, Nuevos), con las tarjetas de sus deals. El número sin
  ver cuenta lo nuevo que no ha abierto y lo que vence hoy o ya venció.
- **Dueño:** el closer responsable de un deal. Los deals nacen sin dueño y se reclaman; un deal con llamada
  es siempre de quien da la llamada (ADR 0076). Una venta vigente (Abonado o Completo) nacida en el CRM nunca queda sin dueño: la base
  lo rechaza; una venta anulada sí puede, y las 3 históricas migradas de la hoja también (ADR 0122).
- **Lead Quality y Lead Value:** las dos etiquetas que manda el formulario con su scoring. Quality decide la
  puerta de entrada (High → Calificado); Value ordena la cola. El CRM no las calcula.
- **Atendido sin Grain:** una llamada que ocurrió (cuenta como show) y no tiene link de Grain. Es una
  alarma que se calcula y se apaga sola al pegar el Grain (ADR 0066).
- **Cita:** una reserva real en el Calendly del programa, con su hora, su host y su Meet. Toda llamada que agenda
  el CRM es una cita (ADR 0096): agendar, reagendar o cancelar en el CRM lo hace también en Calendly. *Reagendar es
  reservar una cita nueva y retirar la vieja, no moverla.* En las métricas **Cita/Citas** se cuentan las vigentes
  no canceladas; las canceladas se muestran aparte. El grupo de citas usado por las tasas de show y cierre conserva
  su definición: una cancelada ocurrida sigue siendo una cita no atendida para esa pregunta.
- **Llamada suelta:** una llamada de Calendly que no se pudo colgar de un deal sin duda. El CRM reintenta por
  UUID y luego por correo confirmado al recibir formulario, webhook y en el cron diario; mientras tanto espera
  en el Inbox, que avisa cuando lleva más de 24 horas. Nombre y teléfono solo sugieren opciones a una persona:
  nunca la asignan automáticamente.
- **Student:** un deal en Ganado Pago Parcial o Ganado Pagado Completo, en la cohorte de su deal, desde el
  primer pago (GC-41). Es una vista, no una tabla.
- **Deal histórico:** un deal que vino de las pestañas de gestión de la hoja (migración de E7). Nace en la
  etapa que dice la hoja, sin recorrer el motor, y lleva su **huella de migración** (ADR 0059).
- **Rareza:** una fila de la hoja que entró (o no pudo entrar) sin poder clasificarse del todo: fecha
  aproximada, monto desconocido, plataforma fuera del catálogo, ya tenía deal vivo. Queda visible con su
  razón; *no es* un anulado, porque de la hoja sí pasó (ticket 080).
- **Anular:** dejar un registro fuera de toda métrica sin borrarlo, con quién, cuándo y por qué. Se ve
  tachado en la ficha. *Evitar: "borrar", "cancelar".*
- **Vigente:** lo contrario de anulado (un registro que cuenta). En recursos, la versión de hoy.
- **Sospechoso:** un deal cuyo envío, o una llamada suelta cuya cita, trae señales de no ser de una persona real
  (un teléfono en secuencia, por ejemplo). Sigue en su etapa, en la lista del closer y en las métricas, con un aviso y sus razones,
  hasta que alguien diga que es real o lo anule por envío falso. También aparece en una pestaña del Inbox.
  *No es una etapa ni lo esconde. Evitar: "cuarentena", "fishy".*
- **Envío falso:** un envío que no hizo una persona real interesada (un troll, un relleno, una prueba). Se
  **anula**, nunca se borra: con él salen de toda métrica su deal y sus llamadas, y su lead si todos sus envíos
  son falsos, y la cita se cancela en Calendly. *Evitar: "borrar", "spam".*

**El ciclo**

- **Cohorte:** el ciclo de venta de un programa (C1, C2, C3). Agrupa los deals por `dealEnCiclo` y no guarda metas: la meta
  de cupos y el precio son del SKU y la meta de leads por día es del programa (ADR 0151). Su ventana de venta no se
  captura: se deriva de las ventanas de sus SKUs, y dos cohortes del programa no comparten ningún día de venta (ADR
  0123). No tiene precio ni pantalla propia: **nace con el primer SKU que nombra su número** (ADR 0139). La que vende
  hoy es la que tiene hoy dentro de su ventana; nadie la activa. *Evitar: "corte", "cohorte por definir".* En el Hub es un **filtro propio**, separado del Periodo: elegir C3
  deja solo los hechos de los deals de C3, sin importar la fecha (377).
- **SKU:** lo único que gerencia crea: un nombre ("Programa virtual", "Uno a uno") en una cohorte de un programa, con su
  precio de lista, si paga comisión y si cuenta como cupo (`tactical_investor_uno_a_uno_c3`). Su código lo arma el
  sistema; el closer lo asigna (ADR 0137, 0139). **Nombre del SKU** agrupa el mismo nombre en todas las cohortes.
  *Evitar: "producto", "servicio adicional", "aparte del programa".*
- **Precio de referencia del ciclo:** el menor precio de lista entre los SKUs activos de la cohorte que cuentan como
  cupo. Es lo que vale un cupo para la meta en USD, la proyección y el ticket perdido (ADR 0139).
- **SKU del deal:** un SKU asignado a un deal. **Propuesto** mientras no tiene abonos (muestra su saldo, no cuenta);
  **vendido** desde su primer abono vigente, por su valor vendido completo. *No confundir con la Venta, que es el
  deal.*
- **SKUs vendidos:** cuántos SKUs del deal están vendidos. Una persona con Virtual C3 y Uno a uno C3 es 1 venta y 2
  SKUs vendidos.
- **Ventana de venta:** los dos días entre los que una cohorte vende, inclusive. Los declara el
  negocio; no se deducen.
- **Día hábil, meta de cupos, meta dinámica, contribución:** ver §7.
- **Venta:** un deal vigente, sin cortesía, que hoy está en Abonado o Completo. Si pasa a Cierre Perdido deja de ser
  venta y cuenta como pérdida (352, DA-1). *No confundir con la caja, que son los abonos.*
- **Periodo A contra B:** los dos rangos que compara toda cifra. Por defecto, B es el mismo punto del
  periodo anterior contado en días hábiles (el día hábil 7 de octubre contra el día hábil 7 de
  septiembre), nunca el periodo anterior entero (ADR 0067). El periodo puede ser un atajo, un rango o un mes
  concreto escrito `AAAA-MM` (de su día 1 a su último día, en Bogotá; `rangoDeMes` en `lib/periodo.ts`, lo leen la
  URL y el MCP).

**El dinero**

- **Ticket base:** retirado (ADR 0139). Lo que antes era el precio de la cohorte es el precio de lista de cada SKU;
  la meta en USD usa el precio de referencia del ciclo.
- **Valor vendido:** lo que el closer escribe que vendió en un deal, en USD. Vacío hasta que lo escribe;
  obligatorio para que el deal sea venta. *No confundir con el ticket base ni con lo abonado.*
- **Descuento:** precio de lista del SKU menos el valor vendido de su línea, en número y % (ADR 0139).
- **Calidad del lead:** el `lead_quality` que mandó el formulario, tal como llegó (High, Mid, Low o «sin calidad»). El código
  solo decide con `High` (puerta de entrada, ADR 0069); es texto de la fuente, no un tipo cerrado (`docs/metricas.md` §3.6).
- **Bandera del pulso:** deal atendido al que le falta algo: sin valor vendido o con una llamada sin Grain. Foto de hoy; el
  periodo no la acota (`docs/metricas.md` §3.6). **Alerta de cohorte:** una métrica del semáforo de la meta por debajo de su
  aceptable N días hábiles cerrados seguidos; se calcula al leer.
- **Comisión:** lo que se le paga a un closer: un porcentaje de lo recaudado de sus deals, en el mes en que entra la plata, más un
  fijo mensual si lo tiene (ADR 0165). **Regla de comisión:** el porcentaje, el fijo o los dos que rigen para un closer en un
  programa desde un mes. Sin regla, la comisión no se calcula: no es cero.
- **Abono:** un pago recibido, con fecha, monto, moneda, plataforma y comprobante.
- **Saldo:** valor vendido menos lo abonado. Es nulo, no cero, cuando no hay valor vendido.
- **Sobrepago:** un abono que dejaría el saldo negativo; se rechaza salvo confirmación explícita.
- **Acuerdo de pago y fecha límite:** la nota de cómo se pactó pagar el saldo y hasta cuándo. **Cartera
  vencida:** deals en Abonado con saldo pendiente y la fecha límite pasada (la del deal o, sin ella, el inicio de clases de su
  cohorte); una lista de hoy, no una suma de periodo. *No es **Por cobrar*** (saldo de las ventas del periodo, sin fechas).
  Definición en `docs/metricas.md` §3.6.
- **Plataforma de pago:** por dónde entra un pago (PayPal, MercadoPago...). **Enlace de pago:** un link
  de cobro concreto de un programa ("PayPal 797 USD"). Un enlace siempre es de un programa; una
  plataforma puede servir a varios.

**El origen**

- **Área:** Gerencial, Comercial, Pauta o Media. Agrupa leads por su origen. No es un rol.
- **Dataset:** donde Meta recibe los eventos de un programa (antes "pixel"; en el portafolio aparece en Conjuntos de
  datos). Le llegan el `Lead` del formulario, la agenda de Calendly, y las ventas y asistencias que manda el CRM. Uno por programa.
- **Venta devuelta a Meta:** el `Purchase` que el CRM manda al dataset del programa la primera vez que un deal entra a
  Abonado o Completo, con su valor vendido (ADR 0097). Meta decide a qué anuncio la atribuye; *no confundir con la
  atribución del CRM, que sale del UTM.*
- **Asistencia devuelta a Meta:** el evento `Atendido` que el CRM manda la primera vez que un deal entra a Atendido, sin valor (ADR
  0097). La agenda no la manda el CRM: le llega a Meta desde Calendly.
- **Canal:** la plataforma de donde vino un envío: la primera palabra de su `utm_source` (`instagram rosario` =
  Instagram, cuenta Rosario). Se define solo; el área sale de una regla sobre el `utm_medium` y los ids de Meta (ADR
  0087, se construye en el 246). *Evitar: "origen" a secas.* **Excepción:** en «Ver solo › Canal» de Pauta (420), «Canal» es el área
  de origen del registro (Meta, Orgánico, Referidos, Sin UTM), no esta clave por plataforma y cuenta (`docs/metricas.md` §2).
- **Campaña:** una campaña de pauta de un programa, dueña de su `utm_campaign` y de su gasto.
- **Destino:** una URL base de un programa (el formulario o un checkout).
- **Builder:** la pantalla que arma un link con sus UTM. El link se calcula, no se guarda.
- **Link de captación del closer ("Mi link"):** el link del programa con el canal Closer y el código
  opaco del closer. **Origen humano (`traido_por`):** quién trajo a un lead.
- **Sin UTM:** el envío llegó sin origen (la regla única es `categoriaDeUtm`, con `categoriaUtmSql` como gemela; un valor en blanco cuenta como ausente). Desde el ADR 0087 todo envío con UTM tiene un área y "sin clasificar" desaparece (se construye en el 246).
- **Anuncio (creativo):** la pieza de Meta que trajo el clic; su id viaja en `utm_id` y es la llave hacia su
  conjunto, su campaña y su gasto. **Placement:** dónde se mostró (historias, feed, reels), en `utm_term`.
- **Macro sin expandir:** un UTM que llegó como `{{campaign.name}}`: un centinela, no un dato.
- **Origen declarado:** el área que el closer marca al cerrar ("¿cómo nos conociste?"). Solo informa las
  ventas sin UTM; nunca se mezcla con el UTM.
- **Estado de llegada:** el valor que mandaba el formulario en su variable `estado`. Desde el ADR 0069 ya no
  enruta: se guarda como llegó en `calificacion` y nada más. *Retirado como concepto operativo.*
- **Se perdió en el Calendly:** llegó a la pantalla del Calendly (envío parcial) y a los minutos de su
  estado no agendó: urgente en el Inbox.

**El Hub y las métricas**

- **Cifras registradas del Hub:** **Ventas por escalón** distribuye los deals por su escalón; **Grupo de citas** y
  **Con show y vendidos hoy** son las cantidades detrás de las tasas; **Deals abiertos** y **Deals sin dueño** son
  fotos del embudo; **Descuento promedio** y **% de descuento promedio** separan USD de porcentaje. En Pauta,
  **Presupuesto usado**, **Agendas por día**, **Agendas por día necesarias**, **Inversión por día necesaria**,
  **Registros completos de pauta sin anuncio**, **Registros completos sin origen**, **Ventas sin anuncio identificado** y **Paso del formulario**
  tienen una ficha propia y conservan el predicado del diccionario.
- **Hub:** la tab de métricas del CRM, por programa o "todos": Comercial, Dinero, Pauta, Objetivos y, en
  un programa, Gráficas. Reemplazó al Dashboard y a Metas (ADR 0086). *Evitar: "dashboard".*
- **Acción:** lo que se decidió hacer, con dueño, estado y la cifra que lo justifica; vive en el programa (ADR 0090).
- **Hecho:** una cosa que se cuenta (envío, agenda, cita, venta, abono, gasto), con sus dimensiones; toda métrica es una
  agregación sobre un hecho (`docs/_archivo/hub.md` §8, C-2).
- **Cerró en la llamada:** el primer pago fue el mismo día de Bogotá que una llamada atendida.
- **Cerró días después:** el primer pago llegó después de una llamada atendida, dentro o después del corte de pago rápido del programa.
- **Perdido:** tuvo una llamada atendida, no compró y el deal está en Cierre perdido; parte el escalón `atendio_no_compro` de la escalera.
- **Sigue abierto:** tuvo una llamada atendida, no compró y el deal sigue en cualquier otra etapa; es la otra parte de `atendio_no_compro`.

**Las métricas de Pauta**

- **Registro:** un envío (un token), contado una vez aunque llegue parcial y completo. Su día es el del envío, o el de captura si el parcial no trae fecha (`anclaEnvio`).
- **Agenda:** una llamada agendada, contada el día en que se agendó.
- **Llamada calificada:** ocurrió y el `lead_value` del lead está en el conjunto calificado del programa.
- **Valor vendido:** la suma del valor vendido de las ventas, que escribe el closer. *No confundir con la caja (lo abonado).* *Evitar: "Contratado".*
- **ROAS y ad profit:** valor vendido frente al gasto, con la TRM de cada día (ADR 0088). Si hay ventas de días sin gasto
  cargado, el ROAS no se calcula ("—" y desde cuándo hay gasto). Se muestra con "×" (3,25×). En Pauta la venta se ancla a la
  cohorte de registro (el día del envío que trajo a la persona); la tabla reconcilia con Comercial las ventas que no son de
  pauta o que registraron en otro periodo, y avisa cuando quedan agendas de la cohorte por ocurrir (ticket 355). Es el único ROAS de la
  pestaña Pauta, también en la tabla semanal, donde la semana es la del envío (ADR 0063, enmienda 10-nov). *Evitar: «ROAS por fecha de
  venta»; esa otra pregunta se llama «Retorno de caja de la semana».*
- **Personas con cita que compraron, Compraron tras asistir y % de show por cita:** Personas con cita que compraron (antes «Cita a venta», «Cita → venta», «Agenda → venta») es el
  producto de Personas que asistieron y Compraron tras asistir; Compraron tras asistir son las vendidas ÷ las que asistieron. En la tabla semanal de Pauta salen
  de `grupoDeCitas` restringido al área Paid (ADR 0079, enmienda 10-nov) y el bloque dice «solo Paid»; en Comercial son de todas las áreas.
  **% de show por cita** es la otra pregunta (por cita, no por deal) y lleva ese nombre completo. *Evitar: «% cierre», «Facturación»
  (se dice «Vendido»).*
- **Confirmadas:** de las Citas del periodo, las que el closer marcó como confirmadas; es una línea del panel de Citas («7 de 12»), no una tarjeta, y su lista es la de Citas filtrada. La marca es aparte del resultado: marcar después que asistió no la borra (421).
- **Citas del día y Canceladas:** Citas del día son las citas con fecha de hoy sin las canceladas (la misma cita que «Citas», leída en un día);
  Canceladas se muestran aparte y no suman en Citas ni cuentan para Personas que asistieron (403).
- **Tipo de cita:** Primera, Setting, Reagenda, Seguimiento o Sin definir, según la posición de la cita vigente y el
  resultado de la anterior del mismo deal. El tipo vive en la ficha de cada cita y como dimensión del hecho Cita; la tarjeta
  del tablero no lo muestra. Comercial reparte las Citas por tipo y suman su cifra canónica. Las Ventas no se
  clasifican por tipo de cita: su única medida de cierre es el grupo de cierre de la escalera (ADR 0109, enmienda 0162).
- **Semana sin gasto cargado:** en la tabla semanal, Inversión, Profit y CPM muestran «—» con «Gasto de Meta desde el …»; 0 es cero
  gastado, «—» es «no se puede calcular» (ADR 0115, enmienda 10-nov).
- **Vendido de esta cohorte de registro / Ventas de esta cohorte de registro:** el numerador del ROAS y del Profit como fila propia de la tabla semanal de Pauta: lo vendido (USD) y las ventas de las personas de Paid que se registraron en la semana, aunque compraran después. ROAS = Vendido de esta cohorte de registro ÷ gasto en USD (D-2, 18-nov). No es «Vendido» (que cuenta por día de venta).
- **Profit:** valor vendido de la cohorte de registro de Paid menos el gasto total de Paid, ambos en USD y con la TRM de cada día.
- **CPM:** gasto de las filas que tienen impresiones, dividido por sus impresiones y multiplicado por mil.
- **CTR:** clics al enlace divididos por impresiones; se suman los conteos antes de calcular la tasa.
- **Llegada a la landing:** vistas de la landing divididas por clics al enlace.
- **Conversión de la landing:** registros de Paid en el CRM divididos por vistas de la landing.
- **Frecuencia:** impresiones divididas por alcance. Solo se calcula para un día porque el alcance de varios días no es aditivo.
- **Otras campañas:** gasto total menos el gasto de campañas de agenda y de lanzamiento.
- **Citas pendientes del rango** y **ROAS proyectado:** las citas por venir de los envíos de Paid del periodo (la cifra abre su
  lista) y el ROAS esperado cuando ocurran: lo vendido a hoy más, por cada cita, lo que se presenta su closer × lo que compra
  su closer × el precio de la cohorte, sobre el gasto. Sin gasto completo o sin historial dice «—» y por qué. Cada día se guarda
  una proyección por programa (ticket 375, ADR 0126).
- **Cobertura de una razón:** sobre qué base se midió una tasa, un costo o un ROAS y cuánto falta (ADR 0115 N3). Completa,
  parcial ("parcial · N de M") o no calculable ("—" con el motivo); nunca un número a medias. La proyección sí usa una razón parcial, pero la etiqueta "parcial, N de M" junto al supuesto (351).
- **Costo por agenda (CPI):** el gasto de pauta entre las agendas. En el **semáforo**, las agendas según Meta (ADR 0088,
  enmienda del 16-oct): se rotula **Costo por agenda (según Meta)**; en el **Hub** y la tabla semanal de Pauta, las del CRM
  de Paid (**Costo por agenda**, 403 F2). **CPL** es lo mismo por registro. Definiciones en `docs/metricas.md`.
- **Inversión planeada y Diferencia contra el plan (417):** el plan diario de inversión que Pauta carga por cuenta de Meta y
  tramo de fechas (Programa › Ventas), sumado por día y pasado a pesos con la TRM del día; la diferencia es la Inversión
  menos la planeada (positivo = se gastó de más). Un día con gasto sin plan deja «—», nunca 0. *No es la Inversión de la
  cohorte de Programa › Objetivos, que es el presupuesto de toda la cohorte.*
- **Costo por venta (CAC):** cuánto se invirtió en pauta por cada venta de pauta, en COP: la Inversión del periodo entre
  las ventas de área Paid del mismo periodo, por fecha de venta (415). Sin ventas o sin inversión es "—" con su motivo,
  nunca COP 0. Vive en la tabla de Hub › Pauta, bloque General. *No confundir con el ROAS, que ubica la venta en el día
  en que la persona se registró.*
- **Objetivo, Objetivo de la cohorte, Objetivo del mes, Objetivo de la semana y Objetivo del día (403):** el objetivo de la
  cohorte son los cupos que la empresa quiere vender en toda la cohorte (lo escribe una persona); el del mes es la parte que
  cae en el mes, el de la semana la que toca de lunes a domingo y el del día lo que hay que vender hoy. **Faltan** es el
  objetivo menos los cupos vendidos; **Esperado a hoy** lo que el objetivo pedía a esta fecha; **Por día hábil** lo que falta
  repartido entre los días hábiles que quedan; **Proyección** los cupos esperados al cierre con el ritmo actual;
  **Leads que hacen falta** los leads por día que exige el objetivo, y **Objetivo de leads** el que declara la cohorte.
  **Días para medir el ritmo** y **Mínimo para confiar en una tasa** son ajustes, no cifras. Definiciones en `docs/metricas.md`.
- **Deals (completo) y Deals (parcial):** los deals abiertos por un formulario terminado y por uno que quedó a medias
  (ADR 0069). **Ventas con caja:** las ventas con al menos un abono en el periodo, una vez cada una.
- **Agendas según Meta:** las que cuenta el pixel de Meta (`invitee_meeting_scheduled`). Son el denominador del costo
  por agenda del semáforo; contra las del CRM, la diferencia es un control (ADR 0088, 249).
- **TRM del día:** la tasa oficial COP/USD de una fecha, guardada; toda cifra convertida dice la que usó.
- **Origen del cierre:** de qué trabajo salió una venta: agenda del día, seguimiento o sin llamada (254).
- **Semáforo:** el color del costo por agenda de un programa o campaña contra su umbral, de día contra ayer a la misma
  hora y al cierre contra el umbral (ADR 0089). **Rojo sin atender:** un rojo de cierre que no tiene una acción.
- **Árbol de Meta:** campaña → conjunto → anuncio, con sus ids, que el CRM baja de la API (ADR 0087).
- **Objetivo:** la meta y el nivel aceptable de una métrica en una cohorte, total o por área; dice si va en
  ruta o atrasado. **Reparto por área:** la meta de cupos de la cohorte dividida entre paid, orgánico y
  referidos (no entre closers, ADR 0023).
- **Calidad de la traza:** hasta qué nivel se sabe el origen de un **envío**: anuncio (N3), conjunto o campaña (N2), solo
  área (N1) o sin UTM (N0). Se mide sobre los envíos, no sobre las ventas.

**Media (ADR 0107 a 0112 y 0164)**

- **Creador:** la persona o cuenta para la que media produce contenido. Puede pertenecer a un programa o no: sin
  programa tiene pipeline pero no ventas. Es el "cliente" del cockpit viejo. *No es un usuario ni un rol.*
- **Pieza:** una unidad de contenido planeada o publicada (una historia, un reel, un carrusel), de un creador, con su
  link. Une el contenido con los leads que trae.
- **Estado de la pieza:** Grabado, Enviado, Editado, Aprobado o Publicado; sale de hechos con fecha, nadie lo escoge (ADR 0164).
- **Grabación:** la sesión de un creador, con los guiones que se llevan. **Crudo:** la carpeta de una toma de corrido (cámaras y audio),
  que trae varios videos.
- **Parrilla:** los espacios de publicación por día y creador. **Espacio:** un turno del día (mañana, mediodía, tarde). **Norma:** qué va
  en cada espacio, de tal fecha en adelante.
- **Salud de edición:** hasta qué día tienen trabajo los editores. **Salud de publicación:** hasta qué día hay qué publicar.
- **Pieza permanente:** la pieza sin fecha que es el link fijo de un creador, para lo que publica por su cuenta.
- **Escalera de conversión:** la jerarquía de qué tan rápido y qué tan lejos llegó un deal, en siete escalones: pagó en la llamada,
  pagó rápido, pagó después, pagó sin llamada registrada, atendió y no compró, agendó y no se presentó, dejó datos y sin
  cita ocurrida (ADR 0109 y sus enmiendas). Cada peldaño es un **escalón**.
- **Insight:** lo que se aprende de una llamada (un dolor, un deseo, una objeción, el nivel de conciencia, lo que el
  lead dice que vio), con su cita. *Media ve el insight, nunca el transcript.*
- **Banco:** las ideas sin fecha de media: referentes calificados, colecciones, formatos y las propuestas del cruce.
- **Cruce:** juntar los insights de un programa con los formatos del banco y un CTA para proponer contenido. Produce
  **propuestas**, nunca piezas.

**El equipo y el acceso**

- **Closer:** vende y trabaja leads. **Setter:** función, no rol: una persona con cuenta de closer que
  contacta a quien no agendó y entrega el deal por la cita (ADR 0076). **Gerente:** además administra.
  **Paid Trafficker:** campañas, links y gasto (102). **Customer Success:** el onboarding de Students y la lista de Leads
  (145). **Media:** el pipeline de contenido y los insights, nunca lo comercial (ADR 0107). **Developer:** acceso total, la única excepción a la disjunción de roles. **El Sistema:** el
  webhook, Calendly y el motor cuando mueven algo sin una persona.
- **Membresía:** a qué programas pertenece un usuario; define qué programas ve un closer.
- **Alcance:** qué programas ve un gerente o un paid trafficker; vacío es todos. No hace a nadie dueño ni setter (ADR 0094, ADR 0118).
- **Vista ("ver como"):** con qué rol se proyecta una pantalla del developer. Solo estrecha, nunca
  ensancha.
- **Setteo:** contactar a quien no agendó, para convertirlo en agenda. Lo hace el setter desde la cola de En
  gestión.
- **Grain:** la grabación de la llamada; pegar su link es la prueba de que ocurrió.
- **MCP del CRM:** la puerta por la que cada persona usa el CRM desde su propia IA (Claude, ChatGPT), como ella
  misma y con lo mismo que ve en la app. Una **herramienta** es una acción del MCP (consultar, buscar, mover).
- **Token del MCP:** la credencial de una persona para el MCP; dice quién es y si puede escribir o solo leer.
  Se revoca, no se comparte.
- **Vista previa de una escritura:** lo que el MCP muestra antes de cambiar algo (qué, de qué a qué). Nada se
  escribe sin que la persona la vea y diga que sí.
- **Juanito:** la automatización que manda los recordatorios de las llamadas. **Kapso:** la plataforma
  de WhatsApp para contactar y enviar masivos. Ninguno vive dentro del CRM.
- **Aviso:** un mensaje que el CRM decide mandarle a alguien del equipo (un closer o el grupo de ventas) y que Juanito
  entrega por WhatsApp. Cuenta y enlaza, nunca lista, y nunca lleva datos del lead (ADR 0114). *No confundir con
  Notificaciones, que es la pestaña de Mi espacio.*
- **Pulso del día:** el aviso al grupo de ventas de un programa que responde "¿cómo vamos hoy?": agenda del día,
  confirmadas, ventas contra la meta del día y lo que quedó sin resultado.
- **Confirmación (de una llamada):** lo que el equipo dice que respondió el lead antes de la llamada: confirmada o
  cancelada según el closer. Sin marca, la llamada no está confirmada: desde el 19-nov no existe "No confirmó" y el CRM
  ya no escribe `no_confirmada` (las filas históricas se leen como sin confirmar). Es un dato de la llamada, no su
  resultado: "cancelada según el closer" no cancela la llamada.
- **Corte (de la confirmación):** la víspera, la cita de quien no confirmó se libera para que entre otra. La cancela el
  CRM en Calendly, solo en los casos seguros y, al principio, con el sí del closer (ADR 0114 punto 10).
