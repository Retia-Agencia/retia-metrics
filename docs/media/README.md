# Media: subproyecto de centralización de la operación de contenido

> **Prioridad alta (Mani, 26-oct-2026).** Retia quiere centralizar toda su operación: el CRM hoy es solo
> comercial y debe integrar también media, pauta y creación de contenido. Este subproyecto nace de la
> sesión "Creación Media Ops Machine" (20-oct-2026). **El plan se aprobó el 28-oct** (grill con Mani): ADR 0107 a
> 0112 y tickets 315 a 335 (`docs/tasks/README.md`, Ola O11 en `docs/_archivo/plan-reparto.md` §4). **El 24-dic Daniel Tovar,
> Majo y Dani Rodríguez describieron el ciclo completo: manda [`norte.md`](./norte.md)** (ADR 0164). Lo que falta está en el ticket 336.

## La idea en una línea

Retia ya tiene las dos mitades del loop y no se hablan: el CRM sabe qué se vende y qué UTM trajo cada lead;
el cockpit (`../pipeline-creacion-contenido`) sabe qué contenido se buscó y se grabó. El subproyecto las
conecta: lo que vende en las llamadas alimenta las historias, y cada historia se mide por los leads que trae.

## Qué hay aquí (leer en este orden)

| Capa | Archivo | Para qué |
|---|---|---|
| **El norte (vigente)** | [`norte.md`](./norte.md) | (24-dic) El ciclo de media de punta a punta: estados, pieza, parrilla con normas, las dos saludes, quién entra, qué cambió desde octubre y en qué orden se construye. [Maqueta navegable](https://claude.ai/artifact/L3reegXoKHWBNJPJN1z7Sr) |
| **Plan de ataque (vigente)** | [`plan-de-ataque.md`](./plan-de-ataque.md) | (24-dic) Quién hace qué, en dos carriles, qué se comparte, las pausas con Daniel y el prompt para arrancar |
| **Fuentes** | [`fuentes.md`](./fuentes.md) | (24-dic) Reuniones con su enlace, documentación oficial, mediciones y decisiones. Mirar aquí antes de volver a investigar |
| El cockpit por dentro | [`cockpit-mapa-y-migracion.md`](./cockpit-mapa-y-migracion.md) | (24-dic) Pantallas, base, workflows y modelos del cockpit, y cómo entra al CRM |
| **Visión de octubre** | [`propuesta.md`](./propuesta.md) | Vigente para el componente 1 (qué contenido vende); el componente 2 lo reemplaza `norte.md`. Los dos componentes, la escalera de conversión, el pipeline de media, cómo cabe en el CRM, la crítica y lo que falta saber. No es el plan de implementación (sale en otra sesión con grill). **Manda sobre la extracción donde chocan**. Publicada: [Media en el CRM: la visión](https://claude.ai/artifact/25FBDYzAhL345FbBQVsUL3) |
| Mapa MECE de octubre | [`mapa-mece.md`](./mapa-mece.md) | (29-oct) Sirve por sus tiempos y cantidades; su orden y sus consideraciones de 326, 333, 334 y 336 los reemplaza `norte.md`. El árbol hoja por hoja con lo que falta (cantidad y duración), lo cerrado en el daily del 28-oct, los insumos que se piden a gerencia y a media y dónde entran en el plan, las consideraciones por ticket y el orden de prioridades |
| Resumen para gerencia | [`gerencia/deck/`](./gerencia/deck/) | El deck de 13 slides (fuente de la página publicada), con la narración y las referencias en las notas del presentador de cada slide |
| Extracción | [`extraccion.md`](./extraccion.md) | Todo lo que se dijo y lo que se pidió, depurado: dolores, árbol, procesos y reglas, los 18 pedidos a Manu (M1 a M18), lo que ya existe, la propuesta, las 16 capacidades, el roadmap, las 15 decisiones y las referencias (§9) |
| Crudo | [`crudo/`](./crudo/) | Las grabaciones: F1 a F3 del 20-oct, F4 y F5 de los daily de octubre, F6 y F7 del 24-dic |

**Versiones publicadas (privadas; se comparten desde el menú Share):**

- **Rediseño por aprobar (29-dic):** [Media más simple](https://claude.ai/artifact/HXZ7jiLivQnkteYdfSsfpn), la maqueta que sale del recorrido de Mani en
  producción. Fuente: [`docs/bocetos/media-simple.html`](../bocetos/media-simple.html).
- Deck: [Media Ops para gerencia](https://claude.ai/artifact/9ieUYcs5pmH9FpvqSeBazP)
- Documento detallado para el daily: [Media Ops: centralización de la operación de contenido](https://claude.ai/artifact/YAFyMJVmocGkebZnXwsN4K).
  Es una versión resumida de `extraccion.md`, por eso no se copia aquí: si cambian, manda `extraccion.md`.

## Estado de los crudos

| Código | Archivo | Estado |
|---|---|---|
| F1 | [`crudo/2026-10-20-media-ops-machine-wispr.md`](./crudo/2026-10-20-media-ops-machine-wispr.md) | ✅ Completo: notas, resumen y el export de Wispr con marcas de tiempo |
| F2 | [`crudo/2026-10-20-story-production-wispr.md`](./crudo/2026-10-20-story-production-wispr.md) | ✅ Completo: notas, resumen y transcript (sin marcas de tiempo; se corta en el break) |
| F3 | [`crudo/2026-10-20-calendario-reels-grain.md`](./crudo/2026-10-20-calendario-reels-grain.md) | ✅ Completo, copia exacta del export (el export mismo termina a mitad de frase) |
| F8 | [`weekly-2026-11-04-transcripcion.md`](../reportes/weekly-2026-11-04-transcripcion.md) | ✅ Completo. Media va de la línea 13 a la 123 |
| F4 | [`crudo/2026-10-26-daily-tech-wispr.md`](./crudo/2026-10-26-daily-tech-wispr.md) | 🟡 Resumen de Wispr; el transcript completo está en el link del original |
| F5 | [`crudo/2026-10-28-daily-tech-2-transcript.md`](./crudo/2026-10-28-daily-tech-2-transcript.md) | ✅ Transcript completo de la revisión de la propuesta con Michael (28-oct), pegado por Mani |
| F6, F7 | [`crudo/2026-12-24-parrilla-media-y-gerencia-extracto.md`](./crudo/2026-12-24-parrilla-media-y-gerencia-extracto.md) | 🟡 Extracto de las citas de trabajo (repo público); el transcript completo está en el vault de Mani ([`fuentes.md`](./fuentes.md) §2) |

## Cómo se trabaja este subproyecto

- **El crudo no se edita.** Es la fuente para aclarar cualquier cosa; la extracción cita F1, F2 y F3.
- **El norte manda.** Un cambio de alcance, una decisión cerrada o una regla nueva se escribe en `norte.md` en el mismo commit, y
  la maqueta se actualiza desde ahí. `extraccion.md` queda como el registro de lo que se dijo en octubre.
- **Las decisiones cerradas que toquen un área decidida van con ADR** (`docs/adr/`), como en el resto del repo.
  La primera que lo necesita es la convención de UTM de stories (D4).
- **Del roadmap salen tickets** en `docs/tasks/`, igual que en el resto del repo, cuando las decisiones de la fase 0 estén cerradas.
