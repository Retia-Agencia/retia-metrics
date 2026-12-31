---
id: 325
etapa: media
serves: "ADR 0111 punto 2d · propuesta.md §4.2 (reels: colección del creador → guion limpio)"
depends: [322, 584]
status: en curso  # 25-dic: lo tomó desarrollo B; ya no espera al 324
---

# 325 — Banco II: colecciones y guiones limpios

## Alcance

- Portar colecciones por creador y guiones limpios. Una colección de un creador con programa no se ve fuera de ese
  programa.
- **Un guion por video (F7, 24-dic).** Hoy sale un solo archivo con 40 o 50 reels. Cada guion pasa a ser un ítem en Guionado, que se
  lleva a una grabación (579) y viaja con su pieza hasta el editor. Es la pestaña Por grabar de **Media › Guiones**.
- El guion que se graba vive en `guiones`, aparte de `guiones_limpios` ([plan](../media/plan-de-ataque.md), «El piso común»).
- El guion limpio sale siempre en español, venga en el idioma que venga el referente (faltante 4 de la verificación
  del 28-oct).

## Avance

- **25-dic (desarrollo):** lo hace desarrollo B. D3 decidida: lo que no tiene creador lo ven media y gerencia hasta que se le asigne uno.

- **25-dic, primera parte (sin migración):** Media › Guiones abre en Por grabar y suma Colecciones. Falta la segunda: el perfil de
  limpieza por creador, que pide migración (avisar antes a desarrollo), y limpiar con IA.
- **28-dic, la primera parte en main** ([#411](https://github.com/Retia-Agencia/retia-metrics/pull/411)): gerencia vio las pantallas y dio el sí (lo confirmó desarrollo). Pasar videos a
  guiones y verlos disponibles en una grabación se probó en local. Sin probar: «Transcribir los que faltan». Las colecciones
  del cockpit llegaron el 29-dic, sin creador ([322](./322-esquema-y-traslado-del-cockpit.md)).

- **30-dic, respuestas de la IA guardadas como guion limpio:** 13 de los 1.142 son la explicación de que no pudo. Llegaron así del cockpit: el CRM todavía no limpia.
  Limpiar con IA (segunda parte) tiene que pedir el resultado como lo hace `lib/media/traductor.ts`, con un campo que va en null si no pudo. Mientras
  el cockpit siga limpiando, repetir el traslado puede traer otras. No se filtran por frases: esas filas no traen ninguna señal.

## Lo que media hace en el cockpit

Falta verificar esta lista con coordinación de media.

| En el cockpit | En el CRM |
|---|---|
| Crear, renombrar y dar creador a una colección | Sí |
| Borrar una colección | Se archiva y se puede volver a usar |
| Pegar links, quitar videos | Sí |
| Transcribir los que faltan | Sí, por la cola de Transcribir |
| Leer el guion limpio y el original | Sí, uno a la vez |
| Llevar cada video a su propio guion, corregirlo y quitarlo | Sí (en el cockpit salía un solo archivo) |
| Limpiar los que faltan, volver a limpiar, tirar un limpio | Segunda parte |
| Agregar a una colección desde el banco | No |
| Marcar un video como grabado | No: se ve la marca que ya existe |
| Identificar los videos sin ficha (Apify) | Sí, solo ([588](./588-media-mas-simple.md), entrega E) |
| Descargar en Word o Excel, bajar los mp4 | No: por confirmar si todavía hace falta |

## Done cuando

- De una colección salen guiones sueltos, y uno se abre sin abrir los demás.
- Lo que media hace hoy en el cockpit con colecciones y guiones se puede hacer en el CRM (lista en este archivo,
  verificada con coordinación de media).
