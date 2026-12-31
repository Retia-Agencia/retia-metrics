---
id: 327
etapa: media
serves: "ADR 0111 punto 2e"
depends: [323, 325]
status: todo
---

# 327 — Apagar el cockpit

> **25-dic:** el 324 (referentes y calificación) se descartó. Antes de apagar, media confirma que no necesita esas pantallas del
> cockpit, y el motor de búsqueda ya no escribe en su base (323).

## Alcance

- Confirmar con coordinación de media que no usa ninguna pantalla del cockpit; dejarlo en solo lectura con aviso que
  apunta al CRM; tras dos semanas sin uso, apagar su despliegue. La base del cockpit no se borra: se respalda.
- Lo hace desarrollo; los pasos y el respaldo quedan en `docs/operations.md`.
