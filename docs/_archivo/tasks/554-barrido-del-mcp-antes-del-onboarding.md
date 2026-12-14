---
id: 554
etapa: mcp
serves: "ADR 0119 puntos 1, 3 y 16: que el equipo de Retia pueda usar el MCP sin cifras falsas ni errores sin explicación"
depends: []
status: done  # 14-dic: los 16 hallazgos cerrados o descartados; barrido repetido sobre main
pedido_por: "Mani, 13-dic: «dejar el MCP con edge cases tested y nada de huecos de lógica ni errores en eficiencia, ready para hacer onboard a los empleados de retia»"
usuarios: "todos los roles que se conectan por IA"
pantalla: "ninguna nueva"
medida_de_uso: "`mcp_llamadas.codigo_error` por herramienta, antes y después"
---

# 554 · Lo que encontró el barrido del MCP antes del onboarding

El 13-dic se llamaron todas las herramientas con cada rol contra la base local (main, sin datos reales): casos felices
contra SQL, nombres mal escritos, programas y deals ajenos, fechas imposibles, escrituras con deshacer y topes. Lo que ya
cubren el 543, el 551 y el 552 no se repite aquí. El 1 se reprodujo también en producción.

## Hallazgos

| # | Qué pasa | Grupo |
|---|---|---|
| 1 | `capacidades` con `tabla` responde «Error interno.» para toda tabla y todo rol: su salida no cumple su propio esquema (`campo`, `audiencia`) | A |
| 2 | Un periodo `custom` con una fecha imposible (`2026-02-30`, `2026-13-01`) o un rango invertido se vuelve «hoy» sin aviso y responde ceros, en las nueve herramientas de cifras | B |
| 3 | Un rango `custom` de siglos tarda 100 s y termina en error interno: no hay tope de rango | B |
| 4 | `consultar_hechos` con un día imposible en `filtros.dia` responde error interno | B |
| 5 | `registrar_abono` acepta una fecha futura; con `2026-02-30` da error interno | B |
| 6 | `agendar_llamada` con `dia: 2026-02-30` se corre al 2 de marzo y dice que tiene que ser futura | B |
| 7 | Los enlaces aceptan cualquier esquema: `javascript:`, `data:` y `file:` se guardan en el link de la reunión, el comprobante y el Grain, y la app los pinta como enlace | C |
| 8 | `pegar_grain` acepta cualquier dominio | C |
| 9 | `cartera_vencida` ignora una cohorte mal escrita y devuelve todo; `tablero_de_deals`, `consultar_hechos` y `consultar_metrica` responden 0 con un canal, SKU o valor que no existe | D |
| 10 | `students` pide el id de la cohorte y del SKU aunque las instrucciones dicen «nombre o id»; `consultar_metrica` no acepta el nombre del closer | D |
| 11 | `contenido_de_media` con una página pasada del final devuelve la página 1 | D |
| 12 | `horas_disponibles` con el deal de otro closer dice de quién es, en vez de «No existe ese deal» | D |
| 13 | Deshacer el primer abono de una venta deja la comisión de la línea congelada (y cambia la del closer) y deja el envío a Meta y el aviso a Customer Success escritos | E |
| 14 | `crear_persona` guarda un teléfono «abc» | F |
| 15 | Un deal Agendado que se queda sin cita (se anuló la única) no genera ninguna alerta | F |
| 16 | Textos: `anular_deal` no aplicable ofrece deshacer; agregar un motivo (global) lo presenta como del programa; el tablero muestra la cohorte como uuid | F |

## Revisado y descartado
- `consultar_datos` deja ver `current_user` y la versión de Postgres: no abre nada que el rol de lectura no tenga ya.
- Respuestas grandes (`change_log` con 1000 filas, 360 KB): ya las corta el tope de bytes del 542.

## Done cuando
- [x] Cada hallazgo corregido con un test que falla sin él y la misma llamada repetida en la base local, o descartado aquí con su razón.
- [x] El barrido completo se repite sobre main con todo mergeado y no deja ningún error interno ni ningún 0 silencioso.

Cerrado en #319 (13-dic): hallazgos 9, 10, 11 y 12 del grupo D, cada uno con su test y la llamada repetida en la base local (en el PR).

Cerrado en `554b-fechas-del-mcp` (hallazgos 2 a 6): `busquedaDePeriodoMcp` (`lib/mcp/herramientas/periodo.ts`) rechaza fecha inexistente, rango invertido y más de 3660 días (el Hub tarda ~0,4 s con 11 años y más de 40 s con 1.100); Leads y el tablero revisan `a_desde`/`a_hasta` igual; `filtros.dia/semana/mes` de `consultar_hechos`, `registrar_abono` y `agendar_llamada` usan un día que existe. Una fecha futura de abono se acepta, igual que la ficha. La URL de las pantallas sigue cayendo a Hoy con aviso.

**Cerrado en `554e-deshacer-venta` (13):** anular o deshacer el abono que deja al deal sin venta (sin abonos vigentes y fuera
de ganado) devuelve a vacío el % de comisión de sus líneas (`soltarComisionDeLineas`, solo desde `anularAbono`); un deal que
sale de la venta por un movimiento de etapa y vuelve conserva el suyo (ADR 0137, enmienda del 20-nov). Recuperar la anulación
devuelve el % que soltó la primera anulación que lo dejó sin venta, aunque se recupere antes otro abono, y no el de hoy del SKU.
El aviso a Customer Success de una venta deshecha no se entrega mientras el deal no vuelva a ser venta. Queda fuera, en
`lib/meta-capi/`: el envío a Meta solo omite un deal anulado, así que una compra pendiente de una venta deshecha se enviaría.

## Cerrado en `554c-enlaces-seguros` (hallazgos 7 y 8)
- **7.** Todo enlace que se guarda y se pinta entra solo con `https://` por un esquema único (`esquemaUrlHttps` de
  `lib/enlaces/guardados.ts`), en la app y en el MCP; uno ya guardado con otro esquema se pinta sin `href` (`hrefSeguro`).
  En producción (13-dic) casi ninguno está fuera de http/https y ninguno es `http:`.
- **8.** Descartado: el ticket 058 decidió no exigir el dominio de Grain, y producción lo confirma (cerca de la mitad de los links de
  grabación son de Fathom, Granola o Google Docs). Se exige https, no el dominio.

## Cerrado en la revisión de #319 y #318
- **Filtros (#319):** `no_agendaron` filtra por closer; el closer por nombre se resuelve como `resumen_del_hub` (un closer del
  programa sin filas responde 0); `registrado_por` por nombre; los enums cerrados de `consultar_hechos` se validan contra la
  lista del código; `plataforma`, `objeto_de_pauta` y `cuenta_meta` se piden por nombre; `filtros_aplicados` dice a qué se resolvió
  una coincidencia parcial; `cartera_vencida` y `students` arman la cohorte con `cohorteParaStudents`.
- **Enlaces (#318):** la URL pública de una fuente usa `esquemaUrlHttps`; los CSV de Pauta neutralizan fórmulas con `celdaCsv`.

Cerrado en #325.

## Cerrado en #327 (grupo F, hallazgos 14, 15 y 16)
- **14.** El alta a mano, en la app y en el MCP, usa la regla de teléfono de la ingesta: menos de 7 dígitos se rechaza y se guarda en dígitos.
- **16.** Una anulación no aplicable ya no ofrece deshacerse; un motivo global no se presenta como del programa; el tablero da el código de la cohorte.
- Además: el Purchase de una venta deshecha antes del envío se omite (`venta_deshecha`), igual el Atendido de una asistencia
  deshecha (`atendido_deshecho`), y se encolan otra vez con la fecha nueva si el deal vuelve a esa etapa; deshacer
  Agendado → Atendido devuelve la llamada que el movimiento marcó como realizada, si no cambió después.
- **15 (Mani, «Marcar re-agenda»).** Anular la cita de un Agendado que lo deja sin ninguna en pie le pone Re-agenda por el
  sistema (PR1), y el deal cae en «Re-agenda sin fecha» de la bandeja; deshacer la anulación la quita. Con otra cita en pie
  no cambia nada.

## Barrido final sobre main (14-dic, `88b1f109`)
- **1.** `capacidades` con `tabla` responde para gerente, closer y Pauta.
- **13.** Cerrado en #316: el % que suelta anular el abono que abrió la venta se guarda en ese abono (`abonos.comision_soltada`,
  migraciones 0190 y 0191, aplicadas en producción el 14-dic) y recuperarlo devuelve exactamente ese %, sin inferirlo del
  `change_log`. Recuperar una línea no devuelve el % de otra.
- Todas las consultas, con cada rol (dev, gerente, dos closers, Pauta, Media, CS): ningún error interno, la más lenta 2,2 s.
  Los errores restantes son negaciones por rol o falta de configuración local (Calendly).
- Escrituras: vista previa, confirmación idempotente, vista previa de otra persona rechazada, lote de 3 con `seleccion` y su
  deshacer entero, anular la única cita (Re-agenda y «Re-agenda sin fecha») y deshacerla. SQL que escribe, dos sentencias y el
  esquema `public` se rechazan con su razón; sin token, 401.
- Quedan, menores y sin ticket: la vista previa de mover a Cierre perdido no avisa que no se podrá deshacer (la confirmación sí
  lo dice al no dar evento); la de anular la única cita no avisa que el deal queda en Re-agenda; Media recibe `preparar_accion`
  sin ninguna acción disponible.

