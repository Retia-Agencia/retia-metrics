# Hub simple: lo que pidió gerencia comercial, una métrica en un solo lugar

- **Escrito:** 2-dic-2026, sesión de desarrollo. Las decisiones D-1 a D-20 son de desarrollo en esa sesión (lo que dijo, textual, en
  §2). Lo que sigue **abierto** está en §9.
- **Rango (ADR 0115, N8):** documento de reunión y plan. Sobre qué debería hacer el Hub manda ADR vigente > ticket > este
  documento. Las fases (§7) son los tickets 500 a 510 en `docs/tasks/` (creados el 2-dic); el tracker sigue siendo
  `docs/tasks/README.md`, sección 27.
- **Fuentes:** la reunión con gerencia comercial (`insumo-fuera-del-repo`, citada como
  «T: frase»), su Excel (§3) y el código en `main` al 2-dic (`2c0f6218`).
- **Plazo que ya existía:** Hub terminado a más tardar la segunda semana de diciembre (`docs/weekly-2026-11-13.md`:13;
  tarea de Notion «Cerrar el Hub (Comercial, Pauta, Dinero)», vence 11-dic).

## 0. En una página

1. **Cuatro pestañas: Comercial, Dinero, Pauta y Objetivos.** Hoy desaparece: lo que mostraba ya vive en otra pestaña con
   el periodo Ayer u Hoy, o se va del Hub.
2. **Comercial abre en Ayer** con seis tarjetas arriba, las que gerencia comercial le pasa cada mañana a la trafficker: Citas (en el
   Excel, «Agendas del día»), Llamadas realizadas, Ventas, % de show, Ventas sobre llamadas y Ventas sobre citas. Número y
   porcentaje, **con las fórmulas del Excel**; cada tarjeta abre su panel con el cálculo y los registros.
3. **Cada cita tiene un tipo**: Primera, Setting, Reagenda o Seguimiento, calculado comparándola con la cita anterior del
   mismo deal. Las citas del día y las ventas se reparten por tipo. Para eso **una cita nunca cambia de fecha**: la reagenda
   de Calendly deja de mover la fila y crea otra, como ya hace la reagenda desde el CRM.
4. **Una métrica aparece una sola vez en todo el Hub.** El inventario de §5 dice el destino de cada bloque actual.
5. **El visual no cambia:** la tarjeta, su panel lateral y la lista que la respalda, como en
   `docs/bocetos/una-forma-de-metrica.html` y `docs/diseno-cifra-y-pauta.md` §1, §2 y §10.
6. **Juanito manda a las 7 a. m.** el cierre de ayer por closer con las mismas cifras de la pantalla, y cada closer confirma.
7. **Antes de dar el Hub por bueno, un cuadre** contra un día en que las closers llenaron todo (§8).

## 1. Lo que pidió gerencia comercial (y la otra persona de Retia), con su cita

| # | Pedido | Cita | Dónde queda |
|---|---|---|---|
| P-1 | Vista súper sencilla de **ayer**: total de agendadas, llamadas efectivas y cierres | T: «si yo quiero ver las estadísticas de ayer, que me dé el total de agendadas…» | D-2, D-9 |
| P-2 | Que calcule el show, ventas sobre llamadas realizadas y ventas sobre agendadas | T: «que ahí automáticamente calcule el show, el porcentaje de conversión de ventas sobre llamadas realizadas» y «Y ventas sobre agendadas» | D-3, §4 |
| P-3 | **Número y porcentaje**, no solo el porcentaje | T: «ahí ya solo está botando el porcentaje, entonces necesito el absoluto» | §4 (la tarjeta lleva «5 de 13») |
| P-4 | Botón **Aplicar** en el filtro de fechas: hoy cambia al tocar y solo hay una X, no se siente el cambio | T: «Como que haya un botón de aplicar, porque es muy confuso» | D-9, ticket 500 |
| P-5 | **Ayer a un clic**, porque es la pregunta de todos los días | T: «No seleccionar la fecha de ayer, sino ayer, ayer, ayer» | D-9, ticket 500 |
| P-6 | Las agendas de operaciones salían del calendario de cada closer, separando programas | T: «él tenía el calendar de closer B, de closer A, y contaba literal 1, 2, 3, 4» | D-4, D-18, §4 |
| P-7 | Ventas 1:1: «deberían poder marcar»; operaciones las sumó al total | T: «hubo dos ventas uno a uno… operaciones se confundió» | D-5 |
| P-8 | Juanito a las 7:00 o 7:30 a. m.: por closer, agendas, llamadas y cierres de ayer; cada una confirma; que salga perfecto en una semana | T: «que Juanito todas las mañanas, tipo 7 de la mañana o 7 y media, mande un mensaje…» | D-10, ticket 509 |
| P-9 | Juanito manda demasiado: las closers pierden cosas entre tantos pushes | T: «ella sentía que Juanito les estaba mandando mucha info» | D-10 (un mensaje que reemplaza, no que suma) |
| P-10 | Cuadre con un día en que las closers llenaron todo, para saber si falla el cálculo o la captura | T: «Hacer el ejercicio con un día que sepamos 100% que… las closers llenaron la info» | §8, ticket 510 |
| P-11 | Separar las agendas del día: primera vez, salidas de setting, reagendas, y las que vienen de un follow up | T: «7 son que nosotros le agendamos por primera vez, y las otras 3 son… reagendas», «3 que salieron de setear gente», «las agendas que vinieron de un follow up» | D-15, §4.2 |
| P-12 | Saber «con qué etiqueta vienen» los cierres: de un follow up o de la llamada | T: «entender los cierres que tenemos, con qué etiqueta vienen» | D-19, §4.3 |
| P-13 | Lo de desarrollo en la reunión: condensar Hoy, que cada métrica viva en un solo lugar | T: «eso justo lo estaba quitando, como para que solo viviese en un lado» | D-12, §5 |

**Discrepancias vistas en la reunión** (insumo del cuadre, §8): Comunicarte viernes 27-nov, Excel varias citas, 3 realizadas y
2 ventas contra CRM varias citas y 1 venta marcada; Comunicarte miércoles 25-nov, Excel varias citas contra CRM 6; la lista de una
cifra mostró deals y no llamadas (T: «Voy a revisar por qué acá muestra como tal el deal de la persona… En vez de las
llamadas»).

## 2. Decisiones de desarrollo (2-dic)

| # | Decisión | Lo que dijo desarrollo | Consecuencia |
|---|---|---|---|
| D-1 | Pestañas: **Comercial, Dinero, Pauta, Objetivos**. Hoy desaparece | Eligió «Comercial·Dinero·Pauta·Objetivos» | §5 dice a dónde va cada bloque de Hoy; `?seccion=hoy` redirige (ticket 506) |
| D-2 | El bloque de gerencia comercial son **seis tarjetas** arriba de Comercial, sin tabla por closer dentro | «Es más fácil mostrar las tarjetas con las métricas y que presionarla salga el side panel… es seguir lo de docs/bocetos» | §4 |
| D-3 | Los % del bloque usan **las fórmulas del Excel** | «Las del Excel» | §4. Dos conceptos nuevos en el registro |
| D-4 | Citas: **total como el calendario + desglose por tipo** en la primera entrega | Eligió «Total + desglose por tipo» | §4.2 |
| D-5 | Ventas = **deals vendidos** (definición vigente) **+ desglose por SKU** | Eligió «Deals vendidos + desglose por SKU» | 1:1 y Black se ven como SKU sin inflar el total (§4.3) |
| D-6 | **Alertas y pendientes salen del Hub**. Recablearlas (Mi espacio o una pestaña Alertas) queda **pendiente, fuera de este plan** | «por ahora quitemos del Hub y queda pendiente recablear. Ahorita la prioridad es agregar y que funcione lo que pidió gerencia comercial y quitar redundancia» | Ticket 506 las quita; ticket aparte, sin número aún |
| D-7 | **El PDF del reporte diario se retira** (`/hub/reporte`) | «quitemoslo por ahora porque nadie lo usa… es como un "reporte dinámico"» | 427 y 300 reemplazados (§6) |
| D-8 | **Hub de todos los programas** con la misma estructura | Eligió «Sí, misma estructura» | Ticket 508. Conteos se suman; % nunca (ADR 0048) |
| D-9 | Periodo al abrir: **Comercial y Dinero en Ayer**; Pauta conserva el suyo; Objetivos sin filtro. Atajos Ayer, Hoy, 7, 14 y 28 días y Elegir fechas, **con botón Aplicar** | Eligió la recomendada | Ticket 500 |
| D-10 | **Juanito a las 7 a. m.** con el cierre de ayer por closer; **reemplaza 342 y 344** | Eligió «Sí, y reemplaza 342 y 344» | Ticket 509 |
| D-11 | Las tasas **por persona** (ADR 0079) **no se retiran**: viven en el apartado **Rendimiento del equipo** de Comercial, una fila por closer | «No, no se pueden retirar. Debería haber un apartado para ver el performance del equipo como tal en Comercial» | §5.2 |
| D-12 | **Una métrica, un lugar** en todo el Hub | Pedido 1 de desarrollo | §5 es la lista cerrada de lo que se queda |
| D-13 | **El visual no cambia** (tarjeta, panel, registros) | «En cuanto a la orientación visual… NO lo cambiemos» | Toda pantalla se compara con el boceto en claro, oscuro y 375 px |
| D-14 | Lo de gerencia comercial **va primero**; la poda después, sin bloquearlo | «Ahorita la prioridad es agregar y que funcione lo que pidió gerencia comercial» | Orden de §7 |
| D-15 | **El tipo es de cada cita**, se compara **dentro del mismo deal** y **se calcula al leer**; cuatro tipos (Primera, Setting, Reagenda, Seguimiento) más «Sin definir» cuando falta el resultado anterior. La ficha del deal lo muestra en cada cita | «debe ser dentro del mismo Deal porque cómo más se define el estado de la llamada si no se compara»; eligió «Se calcula al leer» | §4.2 |
| D-16 | **Una cita nunca cambia de fecha:** la reagenda de Calendly deja la cita vieja en «reagendada» (o con su no show, si ya estaba marcado) y crea una fila nueva; **con relleno histórico** desde el registro de cambios | Eligió «Sí, con relleno histórico» | Ticket 502. En Calendly no cambia nada |
| D-17 | Por persona, **Rendimiento del equipo no repite** citas, llamadas ni ventas: eso se ve con el **filtro de closer** sobre las seis tarjetas | Eligió «Solo con el filtro de closer» | §5.2 |
| D-18 | **Citas no cuenta las reagendadas** en su fecha vieja (como el calendario), ni las canceladas. Un no show sí cuenta en su día | Eligió «No cuenta» | §4 fila 1 |
| D-19 | **La venta toma el tipo de la cita que la cerró:** la última que ocurrió hasta su primer pago; sin cita atendida, «Sin llamada» | Eligió «El de la cita que la cerró» | §4.3 |
| D-20 | **Pauta cuenta como Agendadas solo la primera cita de cada deal** (Primera y Setting): lo que compra la inversión | Eligió «Solo la primera cita de cada deal» | Base del costo por agenda del CRM; ticket 503 |

Más dos de nombre y de Pauta, tomadas en la misma sesión:

- **Nombres de las tasas por persona** (para que no se lean como las del Excel): «Personas que asistieron» (era Asistencia),
  «Compraron tras asistir» (era Cierre de ventas) y «Personas con cita que compraron» (era De cita a venta). Eligió «Nombres
  en personas».
- **La tabla de Pauta** pasa su bloque Comercial a las **fórmulas del Excel, de pauta** (% de show, Ventas sobre llamadas,
  Ventas sobre citas con el corte de pauta). Eligió «Fórmulas del Excel, de pauta».

## 3. El Excel de gerencia comercial

`<enlace-a-la-hoja>` (se lee con la cuenta personal de desarrollo).
Tres pestañas: **Tactical** (19-ago en adelante; es la de la imagen que mandó gerencia comercial), **Cohorte Oct - Nov** y **New**
(desde el martes 17-nov, la vigente). Las tres son de **Tactical Investor**. **El Excel de Comunicarte no está aquí** y el
cuadre lo necesita (O-4).

Pestaña **New**, columna B = 17-nov, una columna por día:

| Fila | Rótulo | Color | Fórmula (celda C) | En el CRM |
|---|---|---|---|---|
| 5 | Inversion Agenda | azul (Pauta, de Meta) | captura | Pauta: Inversión |
| 6 | Agendas en Meta | azul | captura | Pauta: Agendas de Meta |
| 7 | Costo por agenda | calculada | `=IFERROR(C5/C6,"NONE")` | Pauta: costo por agenda de Meta |
| 8 | **Agendas del día** | amarilla | captura (calendario de cada closer) | **Citas** (§4) |
| 9 | **Llamadas realizadas** | amarilla | captura | **Llamadas realizadas** |
| 10 | **Ventas** | amarilla | captura | **Ventas** |
| 11 | Ventas Black | amarilla | vacía | Desglose por SKU (D-5) |
| 12 | **% Show up** | calculada | `=(C9/C8)` | **% de show** (§4) |
| 13 | **Close Rate (Venta/llamada)** | calculada | `=IFERROR(C10/C9,"NONE")` | **Ventas sobre llamadas** (nueva) |
| 14 | **Close Rate (Venta/Agenda)** | calculada | `=(C10/C8)` | **Ventas sobre citas** (nueva) |
| 15 | Ingresos | calculada | `=IF(C10>0, C10*$Q[monto],"NONE")` (ventas × ticket fijo [monto]) | Dinero: Vendido (valor real de cada venta) |
| 16 | Ingresos cash collected | vacía | | Dinero: Entró a caja |
| 17 | ROAS | calculada | `=IF(C10>0, C15/C5,"NONE")` | Pauta: ROAS |
| 18 a 20 | Ventas necesarias hoy, Inversión sugerida, Diferencia vs plan | gris | | Objetivos y el 417 |

Notas del propio Excel (filas 37 a 40): «Celdas AZULES: captura manual diaria», «Inversion y agendas se toman de Meta;
llamadas y ventas del CRM». Bloque semanal (fila 45 en adelante): General, **Comercial** («% de presentación a zoom»,
«% de cierre zoom a cliente», «% de cierre agenda a cliente») y Tráfico. Totales del 17 al 27-nov (Tactical): 136
agendas del día, varias llamadas, 5 ventas.

**Lo amarillo es lo que pide gerencia comercial** (desarrollo, 2-dic): filas 8 a 14. Lo azul y lo gris ya vive en Pauta y Objetivos.

**Esto corrige el DM-8** (`docs/diseno-cifra-y-pauta.md` §7.1, que decía «Para el Excel: "Agendas del día" = Agendadas»,
o sea citas creadas): gerencia comercial dice que operaciones contaba el calendario del día (P-6), y el «% Show up» del Excel divide
llamadas entre agendas del día, que solo tiene sentido si son citas de ese día. Agendas del día = **Citas**. El cuadre (§8)
lo confirma con un día real.

## 4. El bloque de gerencia comercial: seis tarjetas en Comercial

Arriba de Comercial, con el periodo del filtro (Ayer por defecto). Cada tarjeta es una `Cifra` (`components/cifra-con-lista.tsx`,
contrato `CifraDeMetrica` de `docs/diseno-cifra-y-pauta.md` §10): rótulo, valor, «de N» en los porcentajes, panel lateral
con qué mide, fórmula con los números de esa cifra, cómo leer la tarjeta, «Calculada con» y las primeras filas de la lista
con su botón «Ver las N». **Sin lista, la tarjeta no se muestra.** Universo: **todas las áreas** (lo del calendario: pauta,
orgánico, setting, reagendas y seguimientos), con los filtros de closer, cohorte y SKU del Hub. En el panel, la línea «En
el Excel se llama …» (campo `aliasExcel` de la ficha, §2 del diseño).

| # | Rótulo | Fórmula | Fecha | Concepto del registro | Lista que abre |
|---|---|---|---|---|---|
| 1 | **Citas** (Excel: «Agendas del día») | número de citas vigentes cuya fecha cae en el periodo, **sin canceladas ni reagendadas** (D-18) | día de la cita, `coalesce(fecha_agenda, fecha_llamada)` en Bogotá | **existe**: Citas (`docs/metricas.md` §1.3 y §3.1; `lib/queries/hechos/cita.ts`); **cambia** para excluir la reagendada | una fila **por cita**, no por deal (§8, H-5), con closer, hora, resultado y tipo |
| 2 | **Llamadas realizadas** | citas del periodo cuyo resultado ocurrió (show, compromiso de pago, cerrada, perdida) | día de la cita | **existe**: Realizadas | una fila por cita. Si hay citas pasadas sin resultado, la tarjeta dice **Parcial: N sin resultado** y abre esa lista (N3) |
| 3 | **Ventas** | deals vendidos en el periodo (un deal, una venta) | **día del primer pago** (ADR 0136); sin abono, el de su entrada a Abonado o Completo | **existe**: Ventas (`ventasConDiaEn`) | una fila por deal vendido |
| 4 | **% de show** (Excel: «% Show up») | Llamadas realizadas ÷ Citas que ya debían ocurrir | día de la cita | **existe**: % de show por cita (`docs/metricas.md` §3.1, `citaDebida`) | arriba de la fórmula, las realizadas |
| 5 | **Ventas sobre llamadas** (Excel: «Close Rate (Venta/llamada)») | Ventas ÷ Llamadas realizadas, del mismo periodo | cada parte con su fecha | **nuevo** | arriba, las ventas; abajo, las realizadas |
| 6 | **Ventas sobre citas** (Excel: «Close Rate (Venta/Agenda)») | Ventas ÷ Citas, del mismo periodo | cada parte con su fecha | **nuevo** | arriba, las ventas; abajo, las citas |

**Por qué el 4 reusa una métrica y el 5 y el 6 son nuevos** (regla «definición única»,
`docs/agents/restricciones.md#definicion-unica`): el % de show por cita ya contesta la pregunta del Excel. En un día cerrado
(Ayer) todas las citas del día ya debían ocurrir, así que da exactamente `C9/C8`; en Hoy no castiga las citas de la tarde
que aún no pasan. Ventas sobre llamadas y Ventas sobre citas no existen: hoy el CRM solo tiene las tasas por persona
(ADR 0079), que contestan otra pregunta (de quienes asistieron, cuántos compraron, aunque sea después). El panel del 5 y
el 6 lo dice en una frase: «Cuenta las ventas del periodo aunque su llamada haya sido otro día, igual que el Excel».

**Por closer** (D-17): las seis tarjetas con el filtro de closer. A quién se acredita cada parte, sin cambios (ticket 356,
`docs/metricas.md` §3.1): citas y llamadas a quien tomó la llamada; ventas al dueño del deal. El panel de Ventas lo dice,
porque una venta de un deal de closer A cerrada en una llamada de closer B cuenta para closer A.

Regla del vacío (`docs/diseno-cifra-y-pauta.md` §1.1): base cero muestra el símbolo de vacío, nunca 0 %. Cada porcentaje
lleva su «de N» a la vista: «38 % · 5 de 13» (P-3).

### 4.1 Lo que cambia en el código para las seis

- Registro (`lib/metricas/registro.ts`): fichas de `ventas_sobre_llamadas` y `ventas_sobre_citas` con `que`, `formula`,
  `variables` y `aliasExcel`; `aliasExcel` en Citas, Realizadas, Ventas y % de show.
- Citas excluye la reagendada en la cifra y en su lista a la vez (la exclusión vive en `citaNoCancelada` o su sucesora; una
  sola función para cifra y lista, como hoy).
- Diccionario `docs/metricas.md` §1.3 y §3.1 y vocabulario `docs/overview.md` §11, en el mismo commit (N8).
- La lista de Citas muestra **una fila por cita** con closer, programa, hora, resultado y tipo (hoy la evidencia de
  algunas cifras abre deals; T: «muestra como tal el deal de la persona… En vez de las llamadas»).
- El MCP (`resumen_del_hub`, `consultar_metrica`) lee las mismas funciones (`docs/mcp.md` §5; nada de una consulta paralela).

### 4.2 El tipo de cada cita (D-15, D-16)

**Qué es:** una propiedad de cada cita que dice qué fue esa llamada frente a la anterior del mismo deal. El deal lo
muestra: su ficha lista sus citas, cada una con su tipo (la tarjeta del tablero no lo muestra: D-25, ticket 503). **No se
guarda: se calcula al leer**, así que si una closer marca tarde un no show, el tipo de la cita siguiente se corrige solo.

**Por qué en la cita y no en el deal** (alternativas descartadas por desarrollo el 2-dic): un deal pasa por varias citas de tipos
distintos (lunes Primera con no show, miércoles Reagenda con show, viernes Seguimiento con compra). Un tag único del deal se
sobrescribe y las «citas del lunes por tipo» cambiarían solas. Derivarlo del registro de cambios (`change_log`) es leer un
log de auditoría en texto: frágil y lento para métricas. Guardarlo al crear la cita queda mal cuando el resultado anterior
se marca después, y obliga a cuatro escritores (webhook de Calendly, agenda desde el CRM, manual y MCP).

**Requisito: una cita nunca cambia de fecha (D-16).** Hoy, cuando el lead reagenda él mismo en Calendly, el CRM mueve la
misma fila a la fecha nueva y le devuelve el resultado a «agendada», aunque estuviera en no show
(`lib/calendly/eventos-de-cita.ts:33` y el `editarConRastro` de la rama de reagenda, ~l. 244). Solo la reagenda desde el
CRM crea una fila nueva. Así la historia «lunes no show → miércoles reagenda» solo queda en `change_log`, el lunes pierde su
cita, y `docs/metricas.md` §1.2 («una cita reagendada crea otra llamada») es cierto a medias. El arreglo (ticket 502) hace
que el CRM copie lo que **ya hace Calendly**: cuando el lead reagenda, Calendly cancela el evento viejo y crea uno nuevo (dos
invitados distintos; el webhook trae el nuevo con `old_invitee`). En el CRM:

- la cita vieja queda en **reagendada** si seguía `agendada`; si ya tenía resultado (no show, cancelada), lo conserva;
- nace una **fila nueva** con la fecha nueva, la huella del invitado nuevo y el mismo deal;
- en Calendly y en el calendario de la closer no cambia nada.

Ya estaba decidido así y el código no lo cumplía: DA-4 (desarrollo, 7-nov: «la agenda es la cita creada en el CRM (la reagenda
cuenta como otra)», `docs/metricas.md` §3.5) y DM-8 (estado «Reagendada» de una cita, operaciones 17-nov, ticket 421).
**Relleno histórico** desde `change_log` (cambios de `huella_fila` y `fecha_agenda` hechos por el sistema en la rama de
reagenda): script con ensayo en seco, cifra de filas que crearía por programa, OK de desarrollo y después se escribe (memoria del
repo: los datos de producción los toca la sesión principal).

**Las reglas, en este orden, sin ambigüedad:**

1. **Las citas de un deal:** sus filas de `calls` vigentes (sin anuladas), ordenadas por fecha de la cita
   (`coalesce(fecha_agenda, fecha_llamada)`), luego por `created_at`, luego por `id`. Nunca se mira otro deal ni otro programa
   (D-15: «dentro del mismo Deal»). Si la persona vuelve en otra cohorte con un deal nuevo, su primera cita ahí es Primera o
   Setting.
2. **La primera cita del deal:** **Setting** si el deal tiene setter acreditado (`deals.setter_user_id`; lo escribe solo
   `darDealAlHost`, una vez, y una reagenda no lo pisa: `lib/db/schema.ts:938-943`). Si no, **Primera**.
3. **Cada cita siguiente** mira la inmediatamente anterior del deal:
   - la anterior **ocurrió** (show, compromiso de pago, cerrada, perdida; `ocurrio` en `lib/deals/resultados-de-llamada.ts`)
     → **Seguimiento**;
   - la anterior **no ocurrió** (no show, cancelada, reagendada) → **Reagenda**;
   - la anterior **sigue sin resultado** (agendada con su hora pasada, o todavía futura) → **Sin definir**. Es un dato que
     falta, no se adivina (N3, igual que la cita pasada sin resultado); se muestra con su lista y se resuelve solo cuando la
     closer marca el resultado.
4. **Una sola función** decide el tipo, en SQL (función de ventana `lag()` por deal, expuesta como vista «citas con tipo» y
   como dimensión `tipo` de `lib/queries/hechos/cita.ts` para `consultar_hechos`) y su gemela en memoria para la ficha, con
   test de paridad, como `escalonDeDeal`. Nadie más lo calcula. `ponytail:` se calcula en cada lectura; si el volumen crece
   diez veces (regla «escala real»), se materializa.

**En pantalla:** debajo de las seis tarjetas, una fila de tarjetas pequeñas, cada una con su lista: Primera, Setting,
Reagenda, Seguimiento y, si hay, Sin definir. **Suman exactamente Citas** (test).

### 4.3 De dónde vienen las ventas (D-5, D-19)

Dos desgloses de **Ventas**, en tarjetas pequeñas con su lista:

- **Por tipo de la cita que la cerró** (P-12): la última cita del deal que ocurrió hasta el día de su primer pago (la misma
  «última cita atendida» que usa la escalera, ADR 0109) da su tipo a la venta. Sin cita atendida: **Sin llamada**. Suman
  exactamente Ventas (test).
- **Por SKU:** SKUs vendidos por nombre (Virtual, Uno a uno, Black…), del 462. Ojo para la pantalla: **no suman Ventas**
  (un deal con Virtual y Uno a uno es 1 venta y 2 SKUs, `docs/tasks/376-productos-y-skus.md`:247); el panel lo dice. La
  sesión que lo implemente verifica con qué fecha se cuenta una línea vendida a un deal que ya era venta (un 1:1
  posterior).

**Se retira «Cómo nació la venta»** (`comoNacioLaVenta`, solo vivía en Hoy: agenda del día, seguimiento, sin llamada):
contestaba la misma pregunta que el tipo de la cita que cerró, con otra regla. Una pregunta, una definición.

## 5. Inventario: cada bloque de hoy y su destino

Leído del código en `main` al 2-dic. «Se va» = se borra la sección; su métrica sigue viva donde dice el destino.

### 5.1 Hoy (desaparece, D-1)

Fuente: `components/dashboard/reporte-diario.tsx:120-150`, tipo `CifrasDeHoy` en `lib/hub/cifras-de-hoy.ts`.

| Bloque | Cifras | Destino |
|---|---|---|
| Cifras del día | Cupos vendidos hoy + objetivo del día | Ventas → bloque de gerencia comercial (periodo Hoy). Objetivo del día → Objetivos |
| | Leads de hoy + objetivo de leads + leads que hacen falta | Objetivos (Leads de hoy contra el objetivo de leads) |
| | Entró a caja hoy | Dinero (periodo Hoy) |
| | Asistencia (por persona) | Comercial › Rendimiento del equipo («Personas que asistieron») |
| Del lead a la venta | Envíos → citas → realizadas → cupos, cierre de ventas | Se va: repite el bloque de gerencia comercial y el embudo de Comercial |
| Dinero del día | Vendido, Recaudado, Por cobrar, Cupos vendidos, de dónde salió la caja | Dinero (periodo Hoy). El desglose de la caja pasa al panel de Entró a caja |
| Citas del día | Citas, Realizadas, Canceladas, Sin resultado | Bloque de gerencia comercial (canceladas y sin resultado como líneas de sus tarjetas) |
| | ¿Qué pasó con cada cita? (por closer y resultado) | La lista de Citas (cada fila trae closer, resultado y tipo) |
| | ¿Cómo va cada closer? | Filtro de closer sobre el bloque de gerencia comercial y Rendimiento del equipo |
| | Cómo nació la venta | Se va (§4.3) |
| Alertas y pendientes | Alertas, citas de mañana, banderas | Se va del Hub (D-6) |
| La semana | Cupos, leads y asistencia de la semana; cupos por semana para llegar | Objetivos (cupos y leads contra el objetivo de la semana). La asistencia de la semana se va: es Comercial con 7 días |
| Objetivos del mes y la cohorte | «¿Vamos a llegar?» | Objetivos |
| Configuración de Hoy (6 campos) | objetivos y ajustes editables | Objetivos (botón Configurar) |
| Info de Hoy, selector de día, Descargar PDF | | Se van: cada tarjeta trae su panel; el filtro de periodo reemplaza al selector; D-7 |

### 5.2 Comercial (✅ hecho en 504; se queda, abre en Ayer)

Fuente: `components/dashboard/operacion.tsx:242-296`.

| Orden nuevo | Bloque | Qué lleva |
|---|---|---|
| 1 | **El día** (bloque de gerencia comercial, §4) | Las seis tarjetas, las citas por tipo y las ventas por tipo y por SKU |
| 2 | **Rendimiento del equipo** (D-11, D-17) | Una fila por closer con las tasas por persona: **Personas que asistieron**, **Compraron tras asistir**, **Personas con cita que compraron**, y Citas sin resultado. **Sin fila total y sin citas, llamadas ni ventas** (eso es el bloque 1 con el filtro de closer). Cada celda es la Cifra en tamaño celda, con su panel |
| 3 | ¿Dónde se pierden? | El embudo de deals creados → agendaron → asistieron → compraron, con Origen y Área |
| 4 | ¿Cuánto tardan en pagar? (la escalera) | Los grupos de la escalera con su detalle en el panel. Su grupo «Cerró con seguimiento» choca con el tipo Seguimiento: O-7 |
| 5 | Motivos de pérdida | Motivo, deals y ticket estimado; sale de Detalle de auditoría y conserva el mismo contenido |
| 6 | ¿Dónde se quedan y cuánto tardan? | Caminos del setter y de la llamada |

| Bloque actual | Destino |
|---|---|
| Cifras clave (Citas, Asistencia, Cierre de ventas, De cita a venta) | Citas → bloque 1. Las tres tasas → bloque 2, con sus nombres nuevos |
| Escalera | Bloque 4 |
| Auditoría: Siete escalones | Se va: repite la escalera |
| Auditoría: Abiertos por owner, Sin dueño | Se van: son tareas del tablero de Deals y del Inbox, no métricas (D-6) |
| Citas por semana | Se va: es Citas con otro periodo |
| Closers (citas, tasas, barra de cierre, Vendido, Recaudado, Por cobrar) | Tasas → bloque 2. Dinero por closer → Dinero con el filtro de closer. Citas → bloque 1 con el filtro. Barra de cierre → se va |
| «¿Vamos a llegar?» al pie | Se conserva hasta el ticket 505 |

### 5.3 Dinero (se queda, abre en Ayer)

Fuente: `components/dashboard/dinero.tsx:47-93`. Se queda igual: SKUs vendidos, Vendido, Recaudado, Por cobrar, Entró a
caja por moneda, gráficas y Ventas por cohorte. Gana el desglose de la caja del periodo en el panel de Entró a caja (venía de
Hoy). ✅ hecho en 507. Pierde «¿Vamos a llegar?» del pie.

### 5.4 Pauta (se queda con su periodo)

Fuente: `app/(app)/p/[programa]/hub/page.tsx:680-755`.

| Bloque | Destino |
|---|---|
| Resultados › ¿Vamos a llegar a la meta de la cohorte? | Se va a Objetivos (repite «¿Vamos a llegar?»). Enmienda `docs/diseno-cifra-y-pauta.md` §4.1 |
| Resultados › ¿Cómo va el costo por agenda hoy? | Se queda |
| Resultados › Tabla por semana o por día (con «¿Cómo se mueve día a día?») | ✅ hecho en 507. Se queda. Su bloque Comercial pasa a % de show, Ventas sobre llamadas y Ventas sobre citas **de pauta** (fórmulas del Excel). Su fila Agendadas cuenta **solo la primera cita de cada deal** (D-20) |
| Resultados › ¿Qué ROAS esperamos? | Se queda |
| Origen y calidad › ¿Qué trae ventas?, ¿Qué llega sin origen?, ¿Dónde se va la gente del formulario? | Se quedan |
| «¿Vamos a llegar?» al pie | Objetivos |

**Agendadas de Pauta (D-20):** con cada reagenda y cada seguimiento en su propia fila (D-16), las citas creadas subirían sin
que la pauta trajera más gente. Agendadas = citas creadas en el periodo, de leads de pauta, **que son la primera del deal**
(tipo Primera o Setting). Es la base del costo por agenda del CRM, del semáforo y de la tabla. Ventaja: deja de contar hoy
las reagendas que se hacen desde el CRM, que ya inflaban el número.

### 5.5 Objetivos (nueva, sin filtros)

Lee solo programa y hoy, como el bloque fijo de hoy (`components/metas/vamos-a-llegar.tsx`, ticket 371).

| Bloque | Cifras | Viene de |
|---|---|---|
| ¿Vamos a llegar? (mes y cohorte, cupos y USD) | Llevamos, Faltan, Esperado a hoy, Por día hábil (solo la cohorte, DQ-1), Proyección | pie de todas las pestañas, Hoy, Pauta |
| La semana | Cupos y leads contra el objetivo de la semana; cupos por semana para llegar | Hoy |
| Hoy | Ventas de hoy contra el objetivo del día; Leads de hoy contra el objetivo de leads; Leads que hacen falta | Hoy |
| Configurar | Los 6 campos de la configuración, con su explicación | Hoy |

**DQ-1 (desarrollo, 3-dic):** «Objetivo del día» y «Por día hábil» del mes son la misma regla (`metaDeHoy`; `docs/metricas.md`
§3.1). Queda **Objetivo del día** en el bloque Hoy, porque es contra lo que se mide la venta de hoy; la fila «Por día hábil»
sale del bloque del mes. La cohorte conserva la suya (otro horizonte).

### 5.6 Lo que repetía cada métrica (antes → después)

| Métrica | Lugares antes | Después |
|---|---|---|
| Citas | Hoy ×2, Comercial cifras, Comercial closers, Citas por semana | Comercial › El día |
| Realizadas | Hoy ×2 | Comercial › El día |
| Ventas / cupos | Hoy ×4, Comercial escalera, Dinero por cohorte, Pauta tabla, Pauta cumplimiento, pie | Comercial › El día; Dinero por cohorte (corte por cohorte); Pauta tabla (solo pauta); Objetivos (contra el objetivo) |
| Asistencia, Cierre de ventas, De cita a venta | Hoy ×3, Comercial cifras, Comercial closers, Pauta tabla | Comercial › Rendimiento del equipo, con nombres nuevos. Pauta usa las del Excel |
| Vendido, Recaudado, Por cobrar | Hoy, Dinero, Comercial closers, Pauta tabla (Vendido) | Dinero; Pauta tabla (Vendido de pauta, base del ROAS) |
| Entró a caja | Hoy ×2, Dinero | Dinero |
| ¿Vamos a llegar? | pie de las 4 pestañas, Pauta cumplimiento | Objetivos |
| Escalera | Comercial ×2, barra por closer | Comercial › ¿Cuánto tardan en pagar? |
| Cómo nació la venta | Hoy | Se va; lo reemplaza el tipo de la cita que cerró |

## 6. Tickets abiertos que toca este plan

**Aprobada por desarrollo el 2-dic (O-6: «Sí, apruébalo») y marcada en el tracker y en cada ticket.**

| Ticket | Estado antes | Decisión | Por qué |
|---|---|---|---|
| 342 Resumen de la mañana del closer | todo | **Reemplazado** por 509 | D-10 |
| 344 Pulso del día en el grupo de ventas | todo | **Reemplazado** por 509 | D-10 |
| 427 PDF del reporte diario de todos los programas | en curso | **Reemplazado**: se retira `/hub/reporte` (ticket 506) | D-7 |
| 300 Foto por día del reporte | todo (fase 2) | **Descartado** | Dependía del reporte diario (D-7) |
| 257 Las acciones (planes de acción en Hoy) | todo | **Descartado** | Hoy desaparece; no tiene pantalla |
| 345 Banner del Hub cuando Juanito no consulta | todo | **Fuera del Hub**: va con el ticket de alertas (D-6) | Es una alerta |
| 419 La Cifra en todo el Hub | en curso | **Se cierra con lo hecho**; lo que falta (E-6/E-7: rama vieja de Hoy y Comercial en `/hub`, gráficas de Dinero, Info de Hoy) pasa a 504, 506 y 508, o se va con Hoy | La forma de la Cifra es la vara de todo el plan |
| 420 Pauta en dos vistas | en curso | **Sigue**; se enmienda su §4.1 (el cumplimiento se va a Objetivos) | §5.4 |
| 421 Una sola cita con estados | en main | **Sigue**; el 502 hace real su estado «Reagendada». «Confirmadas» entra como línea del panel de Citas, no como tarjeta nueva | D-12, D-16 |
| 422 Hub de todos: Pauta | en curso | **Sigue** dentro de 508 | D-8 |
| 414, 416, 417, 418 (Pauta por día, por cuenta, plan de inversión, cuadre del Excel) | en curso | **Siguen**; 414 recibe el cambio de su bloque Comercial y de Agendadas (507, 503) | Son la parte azul y gris del Excel |
| 452 Venta directa en el Hub | todo | **Sigue**; la venta directa se ve dentro de Ventas (sale como «Sin llamada»), no como bloque | D-12 |
| 462 Hub por SKU | en main | **Sigue**; 503 reusa sus SKUs vendidos | D-5 |
| 288 Hub › Cierres por canal y plataforma | todo | **Descartado**: lo contesta Pauta › ¿Qué trae ventas? | D-12 |
| 285 Agendas por hora y día de la semana | todo | **Descartada la parte del Hub**; la hora vive en el mensaje del 298 | D-12 |
| 286 Top 10 de UTMs orgánicos | todo | **Descartada la parte del Hub** (Hub › Origen ya no existe, 412); queda solo lo de Juanito | |
| 123, 125 (embudo de pauta, tab Campañas) | todo | **Reemplazados** por 412, 420 y 458 (¿Qué trae ventas? por campaña y anuncio) | Ya construido |
| 249 Agendas según Meta contra el CRM | todo | **Reemplazado** por la tabla de Pauta (filas Agendadas y Agendas de Meta, 414) | Ya construido |
| 358, 359 (formato único, pantalla sin jerga) | todo | **Se cierra su parte del Hub** con este plan; Mi espacio e Inbox siguen | |
| 438, 445, 447 (rendimiento del Hub) | en curso | **Siguen**; cada ticket respeta el cargador por sección y el guardián de consultas por página | |
| 456 Venta por el primer pago | en curso | **Sigue**; el bloque de gerencia comercial usa su fecha (ADR 0136) | |

Tarea de Notion «427: operaciones valida /hub/reporte…» (vence 30-nov): se cierra como descartada (D-7). La tarea
«Cerrar el Hub (Comercial, Pauta, Dinero) antes de la segunda semana de diciembre» es la que este plan ejecuta.

## 7. Tickets 500 a 510

Orden por D-14: primero lo de gerencia comercial, después la poda. Cada ticket es un PR (memoria del repo: la hija abre el PR, el CI
verifica, la padre mergea; las migraciones y los datos de producción los aplica la sesión principal con el OK de desarrollo).
Implementa Codex con brief (`~/.claude/CLAUDE.md`, regla 5); revisa una sesión distinta a la que escribió (AGENTS.md,
«Review principle»). **Todo ticket que toca una pantalla** se compara con el boceto en claro, oscuro y 375 px, y **toda
cifra nueva o cambiada** actualiza en el mismo commit `docs/metricas.md`, `docs/overview.md` §11, el registro y el MCP.
Tests: solo los que nombran el bug que atrapan (`docs/agents/tests.md`).

| # | Ticket | Depende de | Done cuando |
|---|---|---|---|
| 500 | **Filtro de periodo**: botón Aplicar (nada cambia hasta aplicar; cerrar descarta), atajos Ayer, Hoy, 7, 14 y 28 días y Elegir fechas; Comercial y Dinero abren en Ayer, Pauta igual | · | En las tres pestañas, elegir fechas no recarga hasta Aplicar; Ayer a un clic; la URL conserva el periodo al cambiar de pestaña |
| 501 | **Las seis tarjetas** de §4 en Comercial: fichas nuevas, `aliasExcel`, Citas sin reagendadas, lista de Citas por cita, MCP. **ADR nuevo** «El Hub en cuatro pestañas y el bloque del Excel» (enmienda ADR 0086 a 0090 en las pestañas y ADR 0079 en dónde viven sus tasas; corrige el DM-8 en «Agendas del día») | 500 | Ayer de Tactical y Comunicarte: cada tarjeta igual a su lista; % con «de N»; base cero sin 0 %; `resumen_del_hub` da las mismas seis cifras; ADR aceptado por desarrollo |
| 502 | **Una cita nunca cambia de fecha** (D-16): la reagenda de Calendly deja la vieja en reagendada y crea otra fila; relleno histórico desde `change_log` con ensayo en seco y OK de desarrollo. **ADR nuevo** que enmienda el comportamiento de `eventos-de-cita.ts` (ticket 096) y corrige `docs/metricas.md` §1.2 | · | Una reagenda de prueba deja dos filas; el relleno, en ensayo, dice cuántas filas crea por programa; aplicado, el 25 y el 27-nov tienen sus citas viejas en su día |
| 503 | **El tipo de cada cita** (§4.2) y los desgloses de citas y ventas (§4.3); la ficha del deal muestra el tipo de cada cita; Agendadas de Pauta pasa a la primera cita del deal (D-20); se retira `comoNacioLaVenta` | 501, 502 | Los tipos suman Citas y las ventas por tipo suman Ventas (test de paridad SQL contra memoria); «Sin definir» abre la lista de citas cuya anterior no tiene resultado |
| 504 | **Comercial podada** (§5.2): Rendimiento del equipo con nombres nuevos y el resto | 501 | Ninguna cifra de Comercial aparece en otra pestaña (§5.6) |
| 505 | **Objetivos**: pestaña nueva con §5.5; sale «¿Vamos a llegar?» del pie y el cumplimiento de Pauta | · | Objetivos no lee filtros; ninguna otra pestaña muestra lo de Objetivos; queda una de «Objetivo del día» y «Por día hábil» |
| 506 | **Retiro de Hoy**: `?seccion=hoy` redirige a Comercial con Hoy; se borran el reporte diario, Info de Hoy, Pendientes del Hub, `/hub/reporte` y lo que quede huérfano | 501, 504, 505 | `lib/nav.ts` sin «hoy»; ninguna ruta pinta el reporte diario; nada huérfano (lint y build) |
| 507 | **Dinero y Pauta podadas** (§5.3, §5.4), con el bloque Comercial de la tabla de Pauta en fórmulas del Excel | 501, 505 | Igual que 504 para estas pestañas |
| 508 | **Hub de todos los programas** con la misma estructura (D-8) | 504 a 507 | `/hub` con las cuatro pestañas; conteos sumados, % por programa (ADR 0048) |
| 509 | **Juanito a las 7 a. m.** (D-10): el CRM expone el texto del cierre de ayer por programa y closer (citas, llamadas realizadas y ventas) con las funciones de las seis tarjetas; Juanito lo manda al grupo de ventas de cada programa; sin actividad, sin mensaje. Toca el repo de Juanito con OK de desarrollo | 501 | El mensaje de un día cuadra con Comercial en Ayer filtrado por cada closer (test de paridad); 342 y 344 marcados reemplazados |
| 510 | **Cuadre con lo real** (§8) | · | Un día de cada programa cuadra, o cada diferencia tiene causa escrita y dueño |
| 511 | **Cabecera del Hub** (desarrollo, 2-dic): cada dato de contexto una vez, pestañas y una barra de filtros, «Más filtros», opciones de SKU legibles | 505, 506 | Boceto aprobado; ningún dato de contexto aparece dos veces; claro, oscuro y 375 px |

**Paralelo:** 500, 502, 505 y 510 no dependen de nada y arrancan ya. La 510 usa las cifras que ya existen (Citas, Realizadas,
Ventas); su resultado puede cambiar 501 y 503, así que conviene tenerla antes de cerrarlos.

## 8. El cuadre con lo real (ticket 510)

Objetivo: saber si la diferencia entre el Excel y el CRM es del cálculo o de la captura (P-10).

1. **Gerencia comercial** escoge un día y avisa a las closers en el daily que ese día se llena todo (T: «si ustedes no llenan esto bien,
   no les pago»). Mientras tanto, cada closer anota su conteo del día (T: «que lo vayan anotando»).
2. **Desarrollo** pide el Excel de Comunicarte (O-4) y lee Citas, Realizadas y Ventas de ese día en producción, en solo lectura
   (`DATABASE_URL_DIRECTA`, memoria «Datos de producción directo con .env»), con las mismas funciones de las tarjetas.
3. Cita por cita: lista del CRM contra calendario y conteo de cada closer. Cada diferencia se clasifica:

| Hipótesis | Qué se mira |
|---|---|
| H-1: la cita se agendó por fuera de Calendly (reagenda o seguimiento en el Google Calendar del closer) y el CRM no la conoce | citas del calendario sin fila en `calls` |
| H-2: la cita pasó y no tiene resultado marcado | lista de citas sin resultado del día |
| H-3: la venta no se registró, o se registró sin abono | deal en Compromiso con pago real; auditoría del 18-nov, D-7 (varias ventas sin registrar en Comunicarte, 7 en Tactical) |
| H-4: el Excel sumó un 1:1 o un Black como venta | SKUs del día |
| H-5: la lista abría deals y no citas (un deal con dos citas se ve una vez) | §4.1 |
| H-6: la venta se cerró ese día y el primer pago fue otro (ADR 0136 la fecha por el pago) | fecha del primer abono contra la del reporte |
| H-7: cita cancelada que sigue en el calendario, o al revés | resultado `cancelada` |
| H-8: la cita quedó en otro programa | `calls.program_id` contra el tipo de evento de Calendly |
| H-9: el lead reagendó por Calendly y el CRM movió la cita a otro día (§4.2) | `change_log` de `calls` con cambio de `fecha_agenda` en ese día; lo arregla el 502 |

4. Lo de cálculo se arregla en el CRM; lo de captura va a gerencia comercial (instrucción a closers) o a los avisos de Juanito.
5. **Done:** el día de cada programa cuadra, o cada diferencia tiene causa y dueño escritos en el ticket 510. Después, una
   semana de mensajes de las 7 a. m. confirmados por las closers (T: «tiene que salir sí en una semana»).

## 9. Abiertas

| # | Pregunta | A quién | Recomendación |
|---|---|---|---|
| O-4 | El Excel de Comunicarte (las discrepancias de la reunión son de Comunicarte; el Excel que hay es de Tactical) | Gerencia comercial, vía desarrollo | Pedírselo antes de la 510 |
| O-7 | La escalera llama «Cerró con seguimiento» a pagar días después de la llamada; choca con el tipo Seguimiento (la cita que cerró fue un seguimiento) | Desarrollo | Renombrar el grupo a «Cerró días después» en el ticket 504 |
| O-8 | El mensaje de las 7 a. m. del lunes: ¿trae el domingo solo, o sábado y domingo? ¿Qué grupo de WhatsApp por programa? | Gerencia comercial | **Resuelta por desarrollo (7-dic):** 7:30 a. m.; lunes con sábado y domingo, uno por día; el grupo de ventas de cada programa (Ventas creador D y Ventas ComunicArte, ids en el ticket 509) |

## 10. Revisión del 3-dic: redundancias y fallas corregidas (503 a 513)

Barrido de lógica, código y pantalla tras cerrar el 503. Cada hallazgo, su arreglo y lo que enseña:

| Hallazgo | Arreglo | Aprendizaje |
|---|---|---|
| Agendadas de Pauta contaba toda cita, no la primera del deal; Cumplimiento y Pauta semanal dividían el gasto por bases distintas | D-20: `soloPrimeraCita` lee `crm_definicion.citas` (tipo primera o setting); costo por agenda es una función pura que recibe las agendas (#137) | Un costo por unidad usa la misma lectura que su conteo; nunca una segunda consulta con otro filtro |
| «SKUs vendidos» mostraba una cifra sin lista (rompía cifra = lista) | Enlace a su lista, con el SKU como columna (#138) | Toda tarjeta nueva nace con su lista; el guardián de explicaciones lo exige |
| Siete listas sin importe pintaban «Vendido —» en cada fila (710 filas, 0 valores) | `columnaDeImporte` decide la columna por métrica; ambas páginas de lista la comparten (#140) | Una columna existe solo si su métrica trae el dato; dos páginas que muestran la misma fila usan el mismo componente |
| `deals.setter_user_id` seguía en el esquema sin escritor ([n] valores del setter por defecto) | Ticket 513 con OK de desarrollo: columna fuera (#141, migración 0168); el deshacer la trata como campo retirado para que un handoff viejo siga deshaciendo el dueño | Borrar una columna va en dos tiempos: primero el deploy que deja de nombrarla, después la migración. Una migración escrita a mano (0166) no entra al snapshot de drizzle: el siguiente `generate` propone recrearla y hay que podarla |

Verificado en local con el código de cada rama (memoria «Recorrido visual desde worktree»): Comercial varias citas y varias ventas
cuadran con la base; Dinero suma por cohorte igual al total; Pauta varias agendadas igual al conteo SQL; la ficha muestra los
chips de tipo y el tablero no (D-25); 375 px sin desbordes.
