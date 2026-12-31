---
id: 333
etapa: media
serves: "ADR 0164 puntos 1 y 2 · docs/media/norte.md §2 y §3"
depends: [316, 317]
status: en curso  # 24-dic: la pantalla está en main (#390); lo que falta lo traen el 580 y la pantalla de Resultados
pedido_por: "gerencia, 24-dic: «debería tener su script, su carpeta de crudos de solamente ese reel, el video editado y la UTM»"
usuarios: "2 de coordinación de media y gerencia; después el editor y audiovisual (580)"
pantalla: "Media › Piezas y la ficha de la pieza"
medida_de_uso: "piezas creadas por semana y cuántas llegan a Publicado"
---

# 333 · La pieza completa y sus estados

## Por qué

La pieza de hoy (`lib/db/schema.ts`, tabla `piezas`) sabe su link y si se publicó. Le falta todo lo de antes: guion, crudo, editado y
quién aprobó. Sin eso la parrilla no tiene qué agendar ni las saludes qué contar.

## Alcance

- **Lo que guarda:** su guion (uno por video, no el archivo de 40), link del crudo y minutos, link del editado, link de lo publicado
  y copy. Todo opcional: cada dato llega en su paso.
- **Estado derivado** en `lib/media/estado-de-pieza.ts`: Grabado, Enviado, Editado, Aprobado, Publicado. Es la única función que lo
  responde, en memoria y en SQL. «Atrasada» deja de ser un estado y pasa a alerta: su fecha pasó y no está publicada.
- **Los tipos son un catálogo** que arranca con los cinco de F7 y media cambia (334). El código solo conoce la clase: se edita, se
  diseña o la sube el creador.
- **Sin «descartada»:** `descartarPieza` (`lib/media/piezas.ts:266`) pasa a llamarse anular, sale de los filtros y se usa solo para
  un registro creado por error.
- **Todas llevan link con UTM** (ADR 0108), también las orgánicas.
- **Pantalla:** carpetas por creador y grabación (F6: «dejarlo por carpetas»), filtro por estado y por mes, y «Crear pieza» para lo
  que no viene de una grabación.
- **Resultados:** el nombre de la pieza abre el video publicado.

## Fuera

Repartir y aprobar (580), confirmar la grabación (579), agendar sola (334).

## Supuestos

Desarrollo aprobó los dos primeros el 24-dic con el piso común; el tercero lo confirma media.

- **El guion es su propia tabla** (`guiones`) y la pieza apunta a él. Si fuera un texto dentro de la pieza, lo que no se grabó no
  tendría dónde vivir.
- **Una pieza puede no tener fecha** hasta que se agenda: cambia la regla `piezas_fecha_o_permanente`.
- Mismo cuerpo con dos finales: dos piezas con el mismo guion de base (pregunta 8 del 336).
- Las cuatro piezas que hay en producción están anuladas (8-dic): no se convierte nada.

La migración entra sola, primero: es el piso común de los dos carriles ([plan](../media/plan-de-ataque.md)).

## Avance

- **24-dic, piso común, en main** ([#387](https://github.com/Retia-Agencia/retia-metrics/pull/387)): `guiones`, `grabaciones` mínima, clase y parte del UTM en los tipos, y en `piezas` el guion, el
  crudo, el editor y los hechos. Las migraciones 0201 y 0202 quedaron aplicadas y verificadas en producción el 24-dic, con el sí de desarrollo.
- **24-dic, anular, en main** ([#384](https://github.com/Retia-Agencia/retia-metrics/pull/384)): `descartarPieza` pasa a `anularPieza` y «descartada» sale de los textos de piezas.
- **24-dic, la maqueta:** gerencia dio el sí (lo confirmó desarrollo). La pantalla se puede construir; la ve funcionando antes de entrar a
  main.
- **24-dic, la pantalla, en main** ([#390](https://github.com/Retia-Agencia/retia-metrics/pull/390), que absorbe el #385): carpetas, ficha, filtros por estado, mes y «Atrasada»,
  alta sin fecha y el link con la parte del UTM del tipo. Recorrida en local con datos inventados; se unió con el sí de desarrollo. El PR 375 toca los mismos
  archivos (`page.tsx`, `cargar-datos.ts`, `link-de-pieza.ts`): le toca resolver el choque.
- **28-dic, Resultados, en PR borrador** ([#419](https://github.com/Retia-Agencia/retia-metrics/pull/419)): `/media/resultados`, una fila por pieza publicada en el mes con sus leads, citas y ventas; el nombre abre el
  video. Reemplaza la pestaña vacía Insights y sale Banco (338, descartado). Falta que gerencia la vea para unirlo, y que media
  confirme que el mes se cierra por fecha de publicación.

## Done cuando

- [ ] Una pieza recorre los cinco estados sin que nadie escoja uno de una lista. Los cinco salen de los hechos (#390); Enviado,
      Editado y Aprobado los escribe el 580.
- [x] La lista y la insignia dan el mismo estado para las mismas filas (`tests/lista-de-piezas.test.ts`, CI verde en el #390).
- [x] «Descartada» no aparece en ninguna pantalla, en el MCP ni en la guía de media (#384, 24-dic; se buscó en el código de media,
      pauta y MCP, y en `docs/manuales`, donde media aún no tiene guía: lo que queda es de otros objetos).
- [ ] Desde Resultados se abre el video publicado. La pantalla está en el #419, sin unir; en main se abre desde la ficha.
