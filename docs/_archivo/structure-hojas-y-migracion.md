# Structure: la operación en hojas y su migración

Salieron de `docs/structure.md` el 9-dic-2026 con su número de sección. Léelas solo si hay que volver a leer una hoja.

## 1. La operación de hoy (lo que el CRM reemplaza)

Reconstruida el 20-sep leyendo las dos hojas completas y los Apps Script de cada una, y corregida con
lo que dijeron los closers el 24-sep. Solo agregados, sin datos personales.

```mermaid
flowchart TD
  AD["Anuncio o contenido orgánico"] --> TF["Typeform del programa, con UTM<br/>solo quien pasa el umbral de ingreso ve el Calendly"]
  TF --> CRUDA["Pestaña cruda de la hoja<br/>una fila por envío, parcial o completo"]
  CRUDA --> AS["Apps Script cada 10 min<br/>escribe la columna Estado"]
  AS --> DES["🗑️ Descartado<br/>no respondió el pago o no tiene recursos"]
  AS --> CAL["📅 Con Calendly<br/>agendó en el formulario"]
  AS --> SET["📞 Setteo No Calificado<br/>quiere pero no agendó"]
  SET --> WA["El closer le escribe por WhatsApp<br/>a veces por Kapso"]
  WA -->|"si agenda"| CAL
  CAL --> LLA["Llamada. El closer se entera por su Calendly y por los push de Juanito"]
  LLA --> REG["Fila a mano en Registro de llamadas<br/>Show Sí/No, Cierre Sí/No, notas"]
  REG -->|"cierra"| EST["Fila en Estudiantes de la cohorte<br/>comprobante al grupo de WhatsApp"]
  REG -->|"no cierra"| FU["Follow up, reagenda, rechazo o paso a otro ciclo, en texto libre"]
  EST --> CART["Cartera repartida en cuatro lugares sin dueño"]
```

**Las reglas del Apps Script** (idénticas en los dos programas; el ingreso no lo mira el script, lo
mira el Typeform al decidir quién ve el Calendly):

1. No respondió la pregunta de pago → 🗑️ Descartado.
2. Respondió "no cuento con los recursos" → 🗑️ Descartado.
3. Trae link de Calendly → 📅 Con Calendly (en Tactical "Con Calendly (Juanito)"). No se copia a
   ninguna pestaña.
4. Todo lo demás → 📞 Setteo No Calificado, copiado a la pestaña de Setteo, deduplicado por correo o
   teléfono. Si ya estaba, se marca "Ya estaba" y la fila nueva, con su UTM, se pierde.

**Lo que muestran los datos** (Tactical, 20-sep, salvo que se diga otra cosa):

| Paso | Qué pasa | 🩸 El dolor |
|---|---|---|
| Formulario | [n] filas: Descartado [%], Setteo [%], Con Calendly [%]. Typeform escribe la fecha en **UTC** (cinco horas adelante de Bogotá) | [n] filas son parciales con fecha `1/1/0001`; 193 correos solo existen como parcial (abandonos contactables) |
| Re-envíos | 245 correos enviaron más de un formulario completo; 29 pasaron de Descartado a Setteo y 9 de Setteo a Calendly | el script ignora el segundo envío: ~50 notas de closers tipo "ya había agendado" |
| Identidad | 37 teléfonos con más de un correo | el script deduplica por correo **o** teléfono y puede suprimir a otra persona |
| Setteo | reparto por turno fijo en el código (ciego a la carga y a quién está activo); en ComunicArte otro modelo, "Closer asignado" | el turno está desactualizado y nadie lo sigue (closers, 24-sep); solo la mitad del Setteo tiene algún registro |
| Llamada | el closer la registra a mano; categorías de no cierre (FIN, FIT, FU, RD, PRA) casi sin usar | solo el [%] de los Calendly de Tactical termina con fila; `si`, `Si` o `no ` no cuentan porque el KPI busca `Sí` exacto |
| Venta | la verdad de "cuántas ventas" vive en Estudiantes, no en el registro | Tactical: varios cierres registrados contra varios estudiantes; ComunicArte: 51 contra 60. Setter A: varios estudiantes y 0 llamadas |
| Cartera | lo que se debe vive en cuatro lugares (columna Cartera, notas, `Cash collected` contra `Precio final`, pestaña de Hotmart) | nada marca una cuota como pagada |
| Atribución | el origen de una venta es un `VLOOKUP` por correo hacia la hoja madre; el ROAS por cohorte se calculaba a mano | un correo mal escrito rompe el vínculo; el semáforo `🚨 Urgencias` mide registros y agendas, no ventas |

Llamadas registradas al 20-sep: Tactical 184 (show [n],4%, cierre [%] sobre shows) y ComunicArte 235
(show [n],8%, cierre [%]). Closer A hacía el [%] de las llamadas de Tactical y el [%] de las de
ComunicArte.

**El incidente que justifica la ingesta idempotente:** entre el 27-ago y el 4-sep, varios leads de
Tactical etiquetados como Setteo nunca se copiaron a su pestaña. Nadie se enteró hasta que se revisó a
mano.

**Herramientas alrededor, fuera del CRM:** Calendly (una cuenta por closer y por programa), Grain
(graba todas las llamadas), Juanito (recordatorios de las llamadas; falla en los push), Kapso
(WhatsApp y masivos a descartados), etiquetas de WhatsApp Business (etapas paralelas de cada closer).

---

## 10. El mapa de las hojas de Sheets

Las dos hojas son la fuente del **traslado** único y de la **migración** de la etapa 7. Leídas con
`npm run descubrir` (19-ago) y barridas completas el 20-sep. Las URLs completas están en
`operations.md`. La cuenta de servicio con la que hay que compartir una hoja es
`<correo-de-la-cuenta-de-servicio>` (proyecto `retia-growth`).

**Tactical Investor** · "Aplicación De Cero a Tactical Investor"

| Pestaña | Para qué sirve |
|---|---|
| `De Cero a Tactical Investor` | **el formulario**: la fuente de leads |
| `Registro de llamadas` | las llamadas registradas a mano |
| `📞 Setteo No Calificados` | la cola de setteo |
| `🗑️ Descartados` | descartados |
| `Estudiantes Cohort Julio` · `Septiembre Estudiantes Cohort` | matriculados de C1 y C2 |
| `ROAS COHORT JULIO` | pauta y atribución de C1 |
| `Cartera por cobrar Hotmart` | 3 personas con fecha en texto, sin monto ni estado |
| `Lead Magnet Ruta` | un diagnóstico con encabezados y cero filas (20-sep) |
| `Dashboard Registros` · `Visualización Dashboard` · `_kpis` · `_dashboard_data` · `🚨 Urgencias` | vistas calculadas: **no se leen** |
| `_ListasDropdown` | catálogos de la hoja (closers, categorías) |
| `Copia de 📞 Setteo No Calificados`, `BK_*` | duplicados y respaldos de julio: **no se leen**, inflan los conteos |

**ComunicArte** · "Aplicación Comunicarte BBDD"

| Pestaña | Para qué sirve |
|---|---|
| `New form` | **el formulario actual**: la fuente de leads (desde el 23-jul) |
| `Forms viejo` | el formulario anterior (20 al 22-jul): fuente inactiva; varias personas solo existen ahí |
| `Registro de llamadas` | las llamadas registradas a mano (con encabezados corridos, ver §11) |
| `Estudiantes Agosto` · `Estudiantes Septiembre` | matriculados |
| `📞 Setteo No Calificados` · `🗑️ Descartados` | cola de setteo y descartados |
| `ROAS ESTUDIASTES AGOSTO` | pauta y atribución |
| vistas `_*`, `Dashboard*`, `🚨 Urgencias` | **no se leen** |

**Al leerlas:** hay emojis en los nombres de pestaña (el rango va entre comillas simples); el conteo de
filas de la API es del grid, no de datos; las pestañas que empiezan con `_` y las de dashboard son
derivadas y leerlas rompería el dedup; la fecha `Submitted At` de Typeform está en **UTC**
(`sources.tz_fechas`). La duplicación es muy distinta entre programas (ComunicArte ~[%], Tactical ~[%]):
no se asume una tasa común.

---

## 11. La migración de lo que hay en Sheets

Dos pasos distintos, los dos por **la misma puerta de ingesta** (nunca con inserts crudos) y con su
rastro (ADR 0029):

1. **El traslado** de los leads y sus envíos desde la pestaña del formulario, con el Estado **tal como
   lo escribió la hoja** y la calificación del CRM al lado para compararla.
2. **La migración de las pestañas de gestión** (etapa E7, tickets 077 a 081): Setteo, Registro de
   llamadas, Estudiantes y `Forms viejo`. Se hace con el CRM completo, y termina con el apagado de
   esas pestañas (082).

**Casos que ya se sabe que van a pedir decisión** (del diseño del 20-sep):

- Setteo `En proceso` sin nota: ¿En Contacto igual?
- Registro con `Show = Sí, Cierre = No`: Atendido o Perdido según la categoría. `Show = No`: Re-agenda o
  Perdido.
- `Registro 1-5`: una actividad por nota, con fecha desconocida salvo la primera y la última (Tactical
  tiene `Fecha de ultimo contacto`, ComunicArte no).
- El `Origen` de Estudiantes es un `VLOOKUP` que da `#REF!` en septiembre: la atribución se **re-deriva**
  del envío del lead, no se copia.
- `Estudiantes Septiembre` de ComunicArte: una columna de fecha sin encabezado y un contador de filas que
  no son campos; varios estudiantes de "cohorte pasada" entran en septiembre con una fila de historial
  "movido desde agosto".
- `Registro de llamadas` de ComunicArte tiene los encabezados corridos por un bug del `onEdit`: mapear
  por posición y por nombre, y revisar a mano.
- `_kpis` apunta a pestañas equivocadas: se leen las pestañas **con datos**, no las que nombra el script.
- Cobros en COP: **no se convierten** (desarrollo, 28-sep: solo USD). Un monto en COP se lista como rareza (080).
- ✅ **Setteo con deal (desarrollo, 28-sep):** lo trabajado (En proceso o con actividad) + los Pendiente de los últimos 30 días; la cola vieja sin actividad y los No interesado/Cerrado quedan solo como lead. El alcance es un parámetro del script y se puede pedir la migración TOTAL (080).
- 🔴 Cuando los consolidados de C2 de operaciones y la hoja difieran: la regla que usaron los consolidados
  fue *"si el reporte del equipo y la hoja no coinciden, manda el reporte; la hoja queda como nota"*.
  Confirmarla antes de migrar. Los consolidados (con el detalle fila por fila y sus discrepancias) están
  en git: `git show da68cdf:docs/insumos/historico-c2/comunicarte-c2-consolidado.md` y
  `…/tactical-investor-c2-consolidado.md`.
- Un registro de la hoja que no se entiende **no se anula** (de la hoja sí pasó): queda visible con su
  rareza.
