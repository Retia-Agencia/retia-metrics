---
id: 581
etapa: media
serves: "ADR 0164 punto 6 · docs/media/norte.md §5"
depends: [334, 580]
status: en curso  # 24-dic: la salud de edición está en main con su pantalla (Media › Inicio, #386); la de publicación espera los espacios del 334; cuánto tarda cada paso es configurable y las preguntas 4 a 6 del 336 solo dan el valor inicial
pedido_por: "Daniel Tovar, 24-dic: «ese es el endpoint de todo esto, el tema de costoeficiencia»"
usuarios: "gerencia y 2 de coordinación de media"
pantalla: "Media › Inicio, lo primero que se ve"
medida_de_uso: "días al mes en que un editor quedó sin material y espacios que quedaron vacíos"
---

# 581 · Las dos saludes: cuándo hay que grabar sí o sí

## Alcance

- **Edición:** hasta qué día tiene trabajo cada editor, por creador: piezas en Grabado y Enviado contra su capacidad diaria, en días
  hábiles (`docs/agents/restricciones.md#dias-habiles`).
- **Publicación:** el primer espacio que se queda sin pieza, con lo aprobado y con lo que va a salir de edición a ese ritmo.
- **La frase de arriba** dice qué hacer, no qué pasa: «Graba con Vieira a más tardar el martes». Una por creador, el más urgente
  primero, con la cuenta a un toque.
- **No confundir causas:** si hay crudos de sobra y la parrilla se vacía, falta edición, no otra grabación.
- **Al agendar una grabación** (579): «estos 12 alcanzan hasta tal fecha».
- **Todo lo que entra a la cuenta es configurable y con fecha:** videos por día y días que trabaja cada editor (580), espacios (334),
  días hábiles para que llegue el crudo y días entre editado y publicable. Un sábado cuenta si alguien edita sábado.
- Dos funciones puras sobre piezas, espacios y capacidad. Ninguna cifra se guarda.
- El aviso fuera de la pantalla va por la puerta de avisos del ADR 0114, si gerencia lo pide.

## Avance

- **24-dic, salud de edición** ([#386](https://github.com/Retia-Agencia/retia-metrics/pull/386)): Media › Inicio (`/media/inicio`) es la primera pestaña y a donde llega media. Una frase por
  creador activo, el más urgente primero, con la cuenta a un toque. `saludDeEdicion` usa la misma capacidad que la cola del editor y
  descuenta lo que cada editor ya entregó hoy. Falta el CI en verde, el recorrido visual y la semana real de Majo y Dani.
- **Lo que se supone hoy:** 0 días entre grabar y tener el crudo. Si el crudo tarda, la fecha límite sale tarde por esos mismos días.
  Hacerlo configurable pide tabla y va en otra migración.
- **Sin construir:** la salud de publicación, que espera los espacios del [334](./334-plantilla-tareas-avisos-calendario.md) y las normas cargadas. La pantalla no la anuncia.

## Done cuando

- [ ] El ejemplo de F7 es un test: 6 videos, dos editores (2 y 1 al día), lunes; el trabajo se acaba el martes y pide grabar antes
      del miércoles.
- [ ] Un caso con crudos de sobra y parrilla vacía no pide grabar.
- [ ] Majo y Dani comparan una semana real contra su cuenta a mano y coincide.
