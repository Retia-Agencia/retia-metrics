---
id: 570
etapa: avisos
serves: "docs/pushes/plan.md · restricciones instancias-y-tipos, secretos, programa-como-frontera"
depends: []
status: en main  # 24-dic: partes 1 a 3 (#397, #399, #401) con 0209 a 0213 aplicadas; falta probar con un número real de Kapso, en pausa por decisión de desarrollo
pedido_por: "desarrollo, 15-dic: «que desde el CRM gerencia pueda crear y modificar pushes […] de esta manera no están hardcoded y no dependen del developer». Que los pushes le lleguen directo al lead desde el número oficial y se configuren y vigilen en el CRM. Problema: el closer los reenvía a mano y nadie sabe si salieron"
usuarios: "gerencia y developer; los closers no configuran"
pantalla: "Programa, pestaña «Pushes»"
medida_de_uso: "select count(*) from push_plantillas where created_at > now() - interval '30 days'"
---

# 570 · Conectar el número y armar los pushes desde el CRM

Plan: [`docs/pushes/plan.md`](../pushes/plan.md), sección «Qué es un push».

## Qué queda

- Kapso entra al registro de integraciones (`lib/integraciones/registro.ts`): una llave cifrada y el número que usa cada programa.
- Tarjeta **Número**: conectado o no, a qué Meta pertenece, calidad, límite y si un problema de pago o de nombre lo bloquea, en
  palabras. Sale de la [revisión de salud](https://docs.kapso.ai/api/platform/v1/phone-numbers/check-phone-health) de Kapso.
- Lista de **pushes** del programa, con crear, duplicar, editar, prender y apagar. Formulario en tres pasos: cuándo y a quién, mensaje
  (texto, archivo, botones) y vista previa como se ve en WhatsApp.
- Guardar un mensaje crea una versión y la manda a aprobación; la vigente sigue hasta que aprueben la nueva. Cambiar hora o filtros no
  pasa por Meta. Se ve el estado, la razón si rechazó y si Meta lo pasó a marketing.
- Archivos: `lib/archivos/reglas.ts` admite MP4 de hasta 16 MB solo para pushes; los demás topes no cambian. El error dice el peso
  que tiene y el que debe tener.
- Tablas `pushes` (momento, filtros, freno, prendido) y `push_plantillas` (sus versiones), por el molde del catálogo y con rastro.
  Un push que ya envió se apaga, no se borra.
- Lectura en el MCP, `docs/mcp.md` y la guía de gerencia.

## Avance

- **24-dic, parte 1: el número y las tablas con sus reglas.** Kapso entra a Integraciones: gerencia pega el ID del número y la llave, y
  la cuenta de WhatsApp sale de Kapso. La tarjeta «Número» consulta en vivo y, si Kapso falla, lo dice sin frenar la página.
- `lib/pushes/reglas.ts` decide qué push y qué mensaje valen; `lib/catalogo/pushes.ts` los escribe con rastro. Todavía no los llama
  ninguna pantalla: es la pestaña «Pushes».
- `pushes.activo` es «prendido»: el molde ya le da el sentido de apagar y prender, así que no hay una segunda columna.
- **24-dic, parte 2: archivos y aprobación, sin pantalla.** `pedirSubidaParaPush` admite MP4 de hasta 16 MB (los demás siguen en 5 MB) y
  guarda en la carpeta `pushes`: esa ruta dice para qué es el archivo, así que un comprobante no se puede adjuntar a un push ni al revés.
- `lib/pushes/aprobacion.ts`: `pedirAprobacion` manda una versión a Meta y `consultarAprobaciones` trae estado, razón y categoría, y deja
  vigente la aprobada más nueva. `impedimentoDeEnvio` (`lib/pushes/reglas.ts`) es la única respuesta a «¿se puede enviar?»: la usa el 571.
- **24-dic, parte 3: la pestaña «Pushes» de Programa.** `guardarPush` guarda el push y su mensaje, los dos o ninguno, y repetirlo no
  crea otro push ni otra versión; después la acción pide la aprobación. Si eso falla, la versión queda «por enviar» y «Volver a
  enviar» repite solo eso.
- `prenderPush` exige un mensaje que se pueda enviar (`impedimentoDeEnvio`); apagar siempre se puede. La pestaña le pregunta a Meta por lo
  que lleva más de 5 minutos sin consultar, sin frenar la lista. Por el MCP se lee por SQL; escribir queda para el 547.
- **Paso manual, lo autoriza desarrollo:** en Supabase, Storage, bucket `comprobantes`: subir «File size limit» de 5 MB a 16 MB (16777216 bytes) y
  agregar `video/mp4` a «Allowed MIME types», sin quitar los cuatro que hay ni volverlo público. Sin esto, el video no sube.

### Supuestos

| Supuesto | Si es falso |
|---|---|
| Un número es de un solo programa (`integraciones_numero_idx`) | Se quita el índice y el motor decide de qué programa es cada respuesta |
| Kapso responde como dice su documentación: nada se probó contra su API | La tarjeta dice «una respuesta que no reconocemos»; se ajusta `lib/kapso/numero.ts` |
| Los motivos de pago y de nombre se reconocen por el código 141006, `name_status` o el texto en inglés | Sale «el motivo está en Kapso», nunca el error crudo |
| Kapso contesta 404 solo cuando Meta ya no tiene la plantilla | Una versión buena saldría «bloqueada» hasta la siguiente consulta |
| La muestra subida con `meta_resumable_asset` sirve en el encabezado de la plantilla; Kapso no lo dice con esas palabras | Falla crear un push con archivo: se cambia `subirMuestra` |
| La plantilla va en español general (`es`); el 571 debe enviar con ese mismo idioma | Se cambia en `crearPlantilla` antes de crear la primera |
| Bastan 30 días como tope de tiempo y de freno | Se cambia `DIAS_MAXIMOS` en `lib/pushes/vocabulario.ts` |

## Tests

- Falla si una versión sin aprobar reemplaza a la vigente, o si cambiar la hora manda la plantilla a revisión.
- Falla si un push usa el número o la plantilla de otro programa.
- Falla si se guarda un momento sin sentido (filtro por resultado en un push de antes de la cita).
- Falla si se acepta un archivo que WhatsApp rechaza.
- Falla si se prende un push sin un mensaje que se pueda enviar, o si guardar dos veces lo mismo crea dos versiones.

**Fuera:** enviar y la cita de ejemplo (571). Momentos o datos del texto fuera de la lista cerrada.

## Done cuando

- [ ] Gerencia crea un push con video y otro sin archivo, y Meta aprueba los dos.
- [ ] Cambia un texto y ve «en revisión» sin que se detenga el vigente.
- [ ] Un closer no puede abrir ni escribir esta configuración.
