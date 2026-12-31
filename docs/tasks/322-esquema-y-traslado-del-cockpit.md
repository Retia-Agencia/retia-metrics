---
id: 322
etapa: media
serves: "ADR 0111 puntos 2a, 2b, 3 y 5"
depends: [316]
status: en main  # 8-dic (decisión de desarrollo): se mantiene la línea del cockpit
---

# 322 — El esquema del cockpit en el CRM y el traslado único

## Alcance

- Inventario (solo lectura) de las tablas vivas del cockpit y su volumen, con el mapa tabla del cockpit → tabla del
  CRM en el vocabulario del CRM. Va en este archivo antes de la migración.
- Migración: referentes y su salud, candidatos, transcripciones de referentes, guiones limpios, colecciones,
  calificaciones y su aprendizaje, cada uno colgado de `creadores`. Sin RLS ni tenencia: la frontera es el programa del
  creador.
- Script de traslado, una vez, con huella para deshacerlo (molde de `migracion:deshacer`), que crea los creadores por
  `lib/catalogo/` con `actorDelScript()`. Corre primero contra la base local; en producción, con el ok de desarrollo.

## Avance

- **8-dic (decisión de desarrollo):** desarrollo mantiene la línea del cockpit. El siguiente paso, cuando se retome, es 322 + 323 juntos (traslado con la fachada para n8n), no el traslado suelto: sin la fachada lo trasladado se queda viejo.
- **8-dic (grill de desarrollo, más tarde):** el traslado **no se corre todavía**. Medido de solo lectura: el cockpit sigue vivo (238 transcripciones y 32 tandas en 30 días) y las pantallas del CRM que lo reemplazan no existen, así que la copia se pondría vieja el mismo día. Nuevo orden: parrilla (326) → reunión con media y gerencia → cada pantalla viva portada con el traslado de su bloque. Capacidad del CRM sin problema (9 MB de contenido contra 134 MB de base). Plan, cifras y preguntas abiertas: [`docs/media/plan-parrilla-y-cockpit.md`](../media/plan-parrilla-y-cockpit.md). Pendiente técnico: el importador traslada todo junto; partirlo por bloque o un solo corte al final.
- **24-dic (desarrollo):** el cockpit completo entra a la app, en Media › Guiones. El traslado espera a esas pantallas (324 y 325), después de la pieza, la edición y la parrilla: [`docs/media/norte.md`](../media/norte.md) §9.

- **24-dic (mapa del cockpit):** el traslado se parte por bloques y corre con cada pantalla. Qué corregir está abajo.
- **28-dic (bloque `colecciones`):** listo y ensayado en local. Lleva creadores, colecciones, sus videos,
  guiones limpios y la ficha de cada video. No necesita migración.

| Ensayo del 28-dic | Cockpit | CRM local | Segunda corrida |
|---|---:|---:|---|
| Creadores | 7 | 5 nuevos y 2 reutilizados | 0 nuevos |
| Colecciones | 21 | 21 | 0 nuevas |
| Videos de colecciones | 1.311 | 1.311 | 0 nuevos |
| Guiones limpios | 1.142 | 1.142 (873 sin creador, porque allá tampoco lo tienen) | 0 nuevos |
| Fichas de video | 549 | 549 | 0 nuevas |

  El contenido se comparó campo por campo, sin diferencias. Deshacer dejó las tablas como estaban; en `change_log` queda el rastro de los
  creadores creados y borrados.
- **29-dic (`colecciones` corrido en producción, con el sí de desarrollo; [#418](https://github.com/Retia-Agencia/retia-metrics/pull/418)):** 5 creadores nuevos y 2 reutilizados, 21 colecciones, 1.311 videos, 1.142 guiones limpios
  y 549 fichas, sin omitir ninguna fila. Un ensayo posterior no traería nada nuevo, y el de deshacer pasa. Entraron activos aunque en el cockpit
  casi todos estaban apagados: creador D quedó en Tactical Investor y los otros cuatro, desactivados (desarrollo). Diez colecciones ya
  tienen creador; las otras 11 son de gente que no está activa, y lo dice media. Falta repetirlo el día que media deje el cockpit.

## Cómo se comporta el bloque `colecciones`

- **Creadores:** se reutiliza el que tenga el mismo slug o el mismo nombre, sin mirar tildes. Los nuevos entran activos y sin programa.
  Si después lo renombran, la siguiente corrida lo reconoce.
- **Colecciones:** llegan sin creador; el cockpit no lo sabe.
- **Al repetirlo:** trae lo nuevo y lo que cambió. Respeta lo que se tocó en el CRM y no devuelve un video que alguien quitó de una colección.
- **Lo que se quite en el cockpit no se quita aquí:** el reporte lo cuenta. Si ya hay una colección del CRM con ese nombre, la del
  cockpit se omite con sus videos y también se cuenta. Si el reporte dice «repite la corrida», otra colección trasladada soltó ese nombre
  en esa misma corrida; si al repetir sigue, la vieja se borró en el cockpit y hay que renombrarla en el CRM.
- **Deshacer se niega** si alguien ya trabajó sobre lo trasladado. Lo reconoce por la fecha: quien escriba en `colecciones`,
  `guiones_limpios` o `videos_referentes` desde el CRM tiene que renovar `updated_at` o `traido_en`.

## Correr `colecciones` en producción (con el ok de desarrollo)

Desde `main`, con el `.env.local` del CRM y su `SCRIPT_ACTOR_EMAIL`. El `<uuid>` es la instancia `retia/reels`: está en
`core/templates/cliente-nuevo.sql` del repo del cockpit.

```bash
npm run cockpit:extraer -- --bloque colecciones --env ../pipeline-creacion-contenido/apps/dashboard/.env.local --cliente retia --instancia <uuid>
npm run cockpit:importar -- --bloque colecciones            # ensayo: no escribe
npm run cockpit:importar -- --bloque colecciones --aplicar
npm run cockpit:deshacer -- --bloque colecciones            # ensayo de la reversa; con --aplicar, borra
```

El ensayo tiene que decir 2 creadores reutilizados. Si dice menos, se detiene: crearía un creador repetido. El día del corte se repiten los
tres primeros, y también los de `transcribir`.

## Lo que hay que corregir antes de trasladar ([mapa](../media/cockpit-mapa-y-migracion.md), §5.2 y §5.3)

- [ ] Los criterios, el perfil de limpieza y «se busca para él» de cada voz no tienen columna en `creadores` y se pierden.
- [ ] `calificaciones.external_id` recibe el id del candidato y no el del video: leer `outputs.video_key`.
- [ ] Falta `red` en `candidatos`, `calificaciones` y `descartes`.
- [x] El importador va por bloques, actualiza lo que cambió y tolera un video ya transcrito en el CRM. Hay dos: `transcribir` (584) y `colecciones`.

## Done cuando

- El traslado contra la base local cuadra en conteos con el cockpit, tabla por tabla, y se deshace limpio.
- El SQL de la migración se leyó antes de aplicarla (AGENTS.md).

## Inventario y mapa (solo lectura del cockpit, 29-oct-2026)

Cockpit: base Supabase propia un solo tenant con datos de Retia (`client_id = retia`, instancia
`reels`). Los tenants `estadox` y `30x` y la instancia `linkedin` no tienen filas de contenido que migrar.

**Dos hallazgos que cambian la lectura del ADR 0111:** (1) el "cliente" del cockpit es la empresa (`retia`), no la persona; el
**creador** del CRM sale de las **voces** (6: creador B, María José, creador A, creador D, creador C, closer C), que son quienes
aparecen en cámara. (2) El "proyecto" del cockpit es una **temática** (28, cada una atada a una voz), no un cliente. Los referentes
cuelgan del creador **por sus temáticas** (246 vínculos, todos los referentes tienen al menos una).

| Cockpit | Filas | CRM | Notas |
|---|---:|---|---|
| `voces` | 6 | `creadores` (por el molde, sin programa) | Slug desde el nombre; si ya existe, se reutiliza |
| `proyectos` | 28 | `tematicas` | `voz_id` → `creador_id`; `plataformas` → `redes`; `n` → `meta_entrega`; `criterios_aprendidos` es el aprendizaje |
| `referentes` + `referentes_proyectos` | 95 + 246 | `referentes` + `referentes_tematicas` | Salud (tasa del gate, de aprobación) se **deriva** al leer de las corridas y lo calificado; no se guarda |
| `referentes_propuestos` + puente | 14 + 28 | `referentes_sugeridos` + `referentes_sugeridos_tematicas` | |
| `candidatos` | 8 | `candidatos` | `run_id` → `corrida_externa` (texto); `agente_id` (agentes: 0 filas) no se traslada |
| `outputs` tipo `guion_reel` | 867 | `calificaciones` | `estado` → `resultado` (`aprobado`/`descartado`); creador y temática salen de `metadata.voz` y `metadata.proyecto` |
| `descartes` | 154 | `descartes` | |
| `tandas` | 89 | `tandas` | `creada_por` no se traslada (sus usuarios no existen en el CRM) |
| `transcripciones` | 1.847 | `transcripciones` | `script` → `guion` |
| `guiones_limpios` | 927 | `guiones_limpios` | `voz_id` → `creador_id` |
| `colecciones` + `colecciones_videos` | 19 + 1.104 | `colecciones` + `colecciones_videos` | El cockpit no ataba una colección a nadie: `creador_id` nace nulo (se asigna en el 325) |
| `videos_meta` | 513 | `videos_referentes` | |
| `grabados` | 652 | `videos_grabados` | |

**No se traslada, a propósito:** `pool_crudo` (35.871 filas) y `processed_items` (3.165), que son memoria del motor de n8n y las
escribe la fachada del 323; `runs` (285), `eventos`, `tarifas`, `ajustes`, `etiquetas_rendimiento`, `agentes*`, `virlo_corridas`
(todas del motor o vacías); los `outputs` de tipo `transcripcion_a_pedido` (duplican `transcripciones`); lo multi-tenant y
LinkedIn (ADR 0111 punto 3).

## Estado de la construcción (29-oct)

Hecho: tablas en `lib/db/schema.ts`, extractor (solo `GET`), importador, deshacer, `tests/traslado-cockpit.test.ts`. Medido con la
extracción real contra PGlite: los 16 conteos cuadran con el cockpit, la segunda corrida no duplica y el deshacer deja todo en cero.

Migración **0108_cockpit-contenido** generada y leída (16 `CREATE TABLE`, sin `DROP`, con el RLS a mano), **sin aplicar**. Falta aplicarla y correr el traslado real (`npm run cockpit:importar -- --aplicar`), que piden el ok de desarrollo.

- **8-dic (auditoría del tracker):** código en main (`1101ae93`, `526918fe`, merge `d20214a2`); la migración 0108 está aplicada en producción (las 16 tablas existen) pero todas están vacías (`referentes`, `candidatos`, `calificaciones`, `transcripciones`, `guiones_limpios`, `colecciones`, `videos_*` en 0), así que el traslado real no se ha corrido. `creadores` tiene 2 filas y `tematicas` 0. Falta correr `npm run cockpit:importar -- --aplicar` con el ok de desarrollo. El README decía «en curso» y el archivo «todo»: lo real es `en main`.
