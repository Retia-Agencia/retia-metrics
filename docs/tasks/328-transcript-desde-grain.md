---
id: 328
etapa: media
serves: "ADR 0112 puntos 1 y 2 · propuesta.md §3.2"
depends: []
status: done  # 8-dic (auditoría): código, migración 0109 y cron en main; 60 transcripts leídos en producción
---

# 328 — El transcript desde el link de Grain

## Alcance

- `lib/grain/`: el único módulo que conoce la página pública de Grain. Dado un link, devuelve hablantes, tiempos y
  texto, o un error tipado. Prueba con un link real (solo lectura) antes de escribir el parser; fixtures en los tests.
- Migración: `transcripciones` (llamada, texto crudo como llegó, leído en, error, intentos). Ninguna proyección de
  media la lee.
- Al guardar `calls.link_grain`, la lectura corre después de responder (`after()`), sin bloquear la ficha.
- Cron diario: llamadas con link y sin transcript, o con error y pocos intentos.
- Alarma en la salud de fuentes cuando las lecturas fallan, con conteo y lista.

## Avance

- **8-dic (auditoría del tracker):** construido y en uso: `lib/grain/` (parser, lecturas, `after()` en `lib/grain/despues.ts`), cron `/api/cron/grain` en `vercel.json`, migración 0109 (`transcripciones_llamada`, el nombre cambió por choque con la tabla del cockpit, commit `9e034cd6`) aplicada. Commits `63d8ba31`, `73fb4faa`. El README decía «en curso» y el archivo «todo»: lo real es `done`.

## Done cuando

- [x] Tests: parser con fixtures, reintento, idempotencia, el error queda guardado y prende la alarma (`tests/grain-parser.test.ts`, `tests/grain-transcripciones.test.ts`, `tests/cron-grain.test.ts`; la alarma sale por `saludDeGrain` en `lib/ajustes/salud/cargar-datos.ts`).
- [x] Un link real de producción leído de punta a punta (en producción, `transcripciones_llamada`: 61 filas, 60 con `crudo` y 1 con error; última lectura 2026-12-01; consulta de solo lectura, 8-dic).
