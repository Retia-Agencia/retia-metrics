---
id: 125
etapa: E8
serves: "ADR 0062 · docs/analytics.md PT-15, PT-16, PT-33, DP-18"
depends: [120, 123]
status: reemplazado  # 2-dic: por 412, 420 y 458 (¿Qué trae ventas? por campaña y anuncio) (docs/hub-simple.md §6)
---

# 125 — La tab Campañas: el árbol de Meta con su embudo

> **2-dic, reemplazado ([hub-simple](../hub-simple.md) §6, aprobado por desarrollo):** por 412, 420 y 458 (¿Qué trae ventas? por campaña y anuncio).

## Objetivo

La vista de atribución de Adpulze: cada campaña, conjunto y anuncio con sus registros, agendas, show,
ventas, gasto, costos y ROAS, para saber qué creativo vende.

## Alcance

- **Dentro:** la tab Campañas del programa (ADR 0050), para gerente, trafficker de sus programas y
  developer (ADR 0052 enmendado): el árbol que refleja el 120, desplegable, con el embudo por fila; filtros
  por fecha, cohorte, placement (`utm_term`) y formato.
- **Dentro:** cada anuncio con su link al Administrador de anuncios (Pauta: el id lo hace clicable).
- **Dentro:** una fila "sin anuncio" por nivel para lo que llegó sin `utm_id` (histórico o sin plantilla),
  con su conteo: la calidad de la traza a la vista.
- **Dentro:** el builder (092) vive en esta misma tab para el orgánico y los links de closer.
- **Fuera:** editar Meta.

## Done cuando

- [ ] Un anuncio con dos ventas muestra sus ventas, su gasto y su ROAS, cuadrados con 123.
- [ ] Un closer que forja la ruta recibe 404 o 403 según el caso (alcance y rol).
- [ ] Recorrido con clic en todo lo que se abre.

## Kiro

Sí, con revisión visual.

---

## Enmienda 14-oct (audit del Hub, ADR 0086 y 0087)

- **Ya no es una tab propia:** el árbol vive en **Hub › Pauta**, debajo de los costos (123) y el semáforo (258).
- **La fila "sin anuncio"** cuenta lo que llegó a nivel campaña o canal (sin id de Meta o con el de una campaña, como
  el `utm_id` de CA), con el nivel de la traza del 247.
- **El builder no va aquí:** el link de captación ya vive en la fuente principal y en Mi espacio (092, 086).
- Ordenar y filtrar el árbol por cualquier columna (gasto, agendas, costo, ROAS) sale de la capa de hechos (262).

## Enmienda 19-oct: se adelanta al Hub

Igual que el 123: se construye antes del 250, sobre la capa de hechos, y el 250 lo mueve a Hub › Pauta. Es la vista
de "embudo de agendas por canal, creativo y UTM" que pidió pauta A (19-oct). La librería de anuncios (284) es su
hermana: la misma fila de anuncio, vista como tarjeta con el creativo.


## Enmienda 20-oct (ADR 0099)

Toda cifra por anuncio muestra su cobertura: cuántas agendas, citas o ventas quedaron sin anuncio ("12 de 40 sin anuncio"), nunca un total que cuadra a la fuerza (ADR 0099 punto 6). La cobertura sale de la misma función del 290.
