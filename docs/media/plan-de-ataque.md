# Media: plan de ataque para dos personas

> Desarrollo y desarrollo B, a la vez, desde el 24-dic-2026. **Qué** se construye lo dice [`norte.md`](./norte.md); aquí está quién, en qué orden
> y cómo no se pisan. De dónde sale cada dato: [`fuentes.md`](./fuentes.md). El estado de cada trabajo vive en su ticket, no aquí.

> **24-dic, tarde:** desarrollo B queda por fuera y desarrollo toma los dos carriles («tomemos todo lo suyo»). El A está en main hasta el 581. Del B, el
> 334 y el 326 están en main desde el 24-dic (#405 y #406); del cockpit, la pantalla del 584 también (#408); ya transcribe con los servicios reales; falta que el equipo deje el cockpit y repetir el traslado (#407) ese día. Siguen 325, 323 y 327.
>
> **29-dic:** el 582 vuelve y se mide primero. Las pantallas se rehacen en el [588](../tasks/588-media-mas-simple.md), por entregas: la base y los datos están en producción; el avance se lleva en ese ticket.
>
> **25-dic:** desarrollo descartó 324, 582 y 583. Desarrollo B hace el 325, con el sí de desarrollo y la D3 decidida. Las reglas de «Para no chocar» valen entre sesiones.

## La idea

Gerencia pidió saber **cuándo hay que grabar sí o sí** (F7). Todo lo que acerca a eso va primero; lo demás puede esperar sin que nadie
pierda nada, porque el cockpit sigue funcionando como está. Si el tiempo se acaba a mitad de camino, lo entregado sirve solo.

## Los dos carriles

| Turno | Carril A: la pieza y la edición (desarrollo) | Carril B: la parrilla y el cockpit (desarrollo B) |
|---|---|---|
| 0 | **El piso común**, en un PR corto: la migración del [333](../tasks/333-estados-y-tipos-de-pieza.md) con `guiones` y los tipos | La cuenta de «qué espacios hay este día» ([334](../tasks/334-plantilla-tareas-avisos-calendario.md)), pura y con su test. No necesita la base |
| 1 | 333: la pieza y sus estados, en pantalla | 334: tablas y pantalla de normas |
| 2 | [580](../tasks/580-edicion-y-accesos-limitados.md): repartir, entregar y aprobar | [326](../tasks/326-parrilla-del-dia.md): la parrilla, con lo que sirve del PR 375 |
| 3 | [579](../tasks/579-grabaciones-y-crudos.md): qué se grabó y qué crudo le toca | [322](../tasks/322-esquema-y-traslado-del-cockpit.md): el traslado por bloques |
| 4 | **[581](../tasks/581-las-dos-saludes.md): las dos saludes. Aquí está lo que gerencia pidió** | [584](../tasks/584-transcribir-en-el-crm.md): transcribir en el CRM |
| 5 | Nada: el cruce automático (582) se descartó el 25-dic | [325](../tasks/325-colecciones-y-guiones.md): colecciones y un guion por video |
| 6 | | 323 (la búsqueda) y 327 (apagar). El 324 se descartó el 25-dic |

- **Suelto, para cualquier espera:** [585](../tasks/585-descargar-transcripciones.md), descargar transcripciones. No toca media.
- **La línea de corte es el turno 4 del carril A.** Si uno de los dos se queda solo, sigue A hasta el 581 y termina 334 y 326, que el 581
  necesita. El cockpit se entrega con su mapa hecho.
- La parrilla va antes que el cockpit en B porque el cockpit hoy funciona y la parrilla no existe.
- El 580 entra pegando links. La conexión con Frame es el [586](../tasks/586-conexion-con-frame.md) y no frena.

## El piso común (aprobado por desarrollo, 24-dic)

Es lo único que los dos necesitan igual, y por eso se acuerda y entra a main antes de abrir más ramas.

| Objeto | Qué guarda | Lo escribe | Lo leen |
|---|---|---|---|
| `guiones` | Creador, título, texto, de dónde salió (cockpit, Instagram, idea del creador), video de referencia si lo hay, a qué grabación va y, si no se grabó, por qué | A mano y desde un documento (579); el cockpit (325) | 333, 579, 582 |
| Tipos de contenido | Nombre, parte del UTM y clase: se edita, se diseña o la sube el creador | Media (334) | Todos |
| `piezas`, columnas nuevas | Su guion, crudo y minutos, editor, y cada hecho con su fecha: enviada, editada, aprobada | 333, 579, 580 | 326, 581 |

- El guion que se graba es una tabla aparte de `guiones_limpios`: el limpio se reescribe al rehacerlo, y lo que ya se grabó no puede
  cambiar solo ([mapa del cockpit](./cockpit-mapa-y-migracion.md), §3.3).
- Hoy una pieza exige fecha de publicación (`piezas_fecha_o_permanente`, `lib/db/schema.ts`). Una grabada todavía no la tiene: la
  misma migración lo corrige.

## Para no chocar

| Dónde | Regla |
|---|---|
| `lib/db/schema.ts` y `drizzle/` | Una migración en vuelo a la vez. Se avisa antes de generarla; el número se toma al mergear. La aplica desarrollo, con el SQL leído |
| `app/(app)/media/` | **Cada pantalla nueva es su propia ruta con su propio cargador** (`media/parrilla`, `media/edicion`, `media/grabaciones`, `media/guiones`). `/media` ya está en su tope de 3 consultas y es de A |
| Una misma pregunta, una función | «Qué estado tiene esta pieza» es de A (`estado-de-pieza.ts`). «Qué espacios hay este día» es de B. El otro la llama, no la copia |
| Roles y accesos | Solo A, en el 580 |
| `lib/mcp/cobertura.ts`, `lib/crm/columnas.ts`, tests de páginas | Los tocan los dos: PR cortos y rebase diario |
| `norte.md`, tracker y handoff | Una sola persona a la vez, en commit aparte |

Cada uno en su worktree, un ticket por PR, CI verde en el último commit y revisión del otro antes de unir a main.

<a id="pausas-con-daniel"></a>
## Pausas con gerencia

Gerencia pidió el 22-dic ver las cosas antes de que queden fijas (se lo dijo a desarrollo B; PR 376).

1. **Antes de construir:** ve el boceto. Para lo que ya está en la maqueta es una sola pausa: se le manda el enlace una vez y responde.
2. **Antes de unir a main una pantalla:** la ve funcionando, con los pasos de quien la usa.

Solo cuenta un sí explícito, y queda en el Avance del ticket con fecha. Si pide cambios, se le vuelve a mostrar. Lo que no se ve
(migraciones, cálculos, pruebas) no espera esta pausa.

## ¿Specs aparte? No

Este repo ya las tiene con otro nombre, y una segunda copia se desactualizaría: la visión es `norte.md`, el orden es este plan, las decisiones son ADR y
**la spec de cada trabajo es su ticket** (Alcance, Supuestos y Done cuando). Lo que sí se toma de `/spec`:

- Un ticket en `por grill` pasa por una entrevista corta y sus respuestas se escriben en el mismo ticket antes de tocar código.
- Todo ticket lista sus **supuestos**: lo que se llenó sin que nadie lo dijera, y qué cambia si es falso.
- Después, `/implement` sobre el ticket.

## Prompt para arrancar cada carril

```
Carril A de media. Lee AGENTS.md, docs/media/plan-de-ataque.md, docs/media/norte.md y el ticket 333 entero, y abre la maqueta
docs/bocetos/media-ciclo-completo.html. /implement el turno 0: solo la migración del piso común y sus tests. Muéstrame el SQL y los
supuestos del ticket antes de aplicarla. No busques fuentes por fuera: están en docs/media/fuentes.md.
```

```
Carril B de media. Lee AGENTS.md, docs/media/plan-de-ataque.md, docs/media/norte.md §4 y el ticket 334 entero, y abre la maqueta
docs/bocetos/media-ciclo-completo.html (Parrilla › Espacios y normas). Implementa solo el turno 0: la función pura de espacios por día
con su test, sin migración ni pantalla. Rama nueva desde main y PR corto. No busques fuentes por fuera: están en docs/media/fuentes.md.
```

## Decidido

- **D1, el piso común:** aprobado como está (desarrollo, 24-dic).
- **D2, el buscador por tema (Virlo):** no se agregan pantallas nuevas en el cockpit, porque se harían dos veces. Lo hecho queda. Lo que falte iba en el 324, descartado el 25-dic.
- **D3, lo que no tiene creador:** un guion o una colección sin creador lo ven media y gerencia hasta que se le asigne uno (desarrollo, 25-dic).
- **D4, editor y audiovisual:** roles nuevos (desarrollo, 24-dic; el resto del grill está en el [580](../tasks/580-edicion-y-accesos-limitados.md)).
- **Pausa 1, la maqueta:** gerencia dio el sí (lo confirmó desarrollo el 24-dic). La pausa 2 sigue: ve cada pantalla funcionando antes de
  que entre a main.

## Lo que falta decidir

| # | Decisión | De quién | Recomendación | Frena |
|---|---|---|---|---|
| D5 | Mismo cuerpo con dos finales: ¿un guion o dos? | Media A y media B | Dos piezas con el mismo guion de base, hasta que digan | 333 |
