---
id: 345
etapa: avisos
serves: "ADR 0114 punto 8 y su techo aceptado"
depends: [340]
status: reemplazado  # 8-dic (decisión de desarrollo): fusionado en 343
---

# 345 — El banner del Hub cuando Juanito no consulta

> **2-dic ([hub-simple](../hub-simple.md) §6, aprobado por desarrollo):** fuera del Hub: va con el ticket de alertas (D-6).

## Alcance

- Calculado al leer, sin cron: si en horario hábil la última consulta de Juanito tiene más de 20 min, o hay avisos
  servidos sin confirmar por más de 20 min, el Hub muestra un banner con cuánto tiempo lleva y cuántos avisos quedaron
  sin entregar.
- Webhook Health lista los avisos no entregados con su motivo.

## Avance

- **8-dic (decisión de desarrollo):** Fusionado en el 343: el ticket de alertas al que se movió el 2-dic no existe.

## Done cuando

- Test de la regla pura del banner con los dos disparadores, y fuera de horario hábil no se enciende.
