---
id: 428
etapa: operacion
serves: "desarrollo, 13-nov (carril H de `docs/plan-reparto.md` §4): que Juanito avise a cada closer qué registros tiene pendientes · 071 · 128 · 390"
depends: [390]
status: done  # 9-dic (decisión de desarrollo): los 128 envíos confirmados bastan; preguntar a las closers, D-4 y N8 salen del alcance
---

# 428 — Juanito avisa por WhatsApp los registros pendientes de cada closer

> **Absorbe del 341** (fusionado el 7-dic): el aviso al closer cuando su llamada queda sin resultado (cita pasada en `agendada`), arreglo de raíz de la cobertura baja de resultados (ADR 0115 N6).

> **Absorbe del 340** (fusionado el 7-dic): el contrato de avisos «¿qué mando ahora?» (tabla `avisos`, consulta y confirmación de Juanito); el 428 trae su propio contrato `POST /api/pendientes/avisos`, y la tabla general se retoma solo si hace falta otro tipo de aviso.

## Por qué

La vista de lo pendiente ya existe: la bandeja del closer (071), las alertas del deal (128) y, desde el 390, el recordatorio de citas
pasadas sin resultado con su conteo por closer. Falta el empuje: hoy el closer solo lo ve si abre el CRM, y la cobertura de resultados
solo sube si alguien se acuerda de marcar.

## Alcance (a confirmar antes de construir)

Un envío por closer, con lo que **ya calcula** la bandeja (`lib/queries/inbox.ts`, `porMarcarPorCloser` de
`lib/deals/resultados-de-llamada.ts`), entregado por Juanito con el mismo molde de las alertas técnicas (425/426: secreto en cabecera,
contrato `.strict()` en `lib/<dominio>/contrato.ts`, texto armado en el CRM y mandado tal cual, sin datos personales de leads si no hacen
falta). Cero cálculo nuevo; un concepto, un módulo (N1).

## Decisiones abiertas (no se asumen)

- **D-1.** ¿Qué cuenta como "registro pendiente" en el mensaje: solo citas pasadas sin resultado, o también deals sin siguiente paso y
  comprobantes por confirmar? (La cita suelta, decisión ya tomada en el 390.)
- **D-2.** ¿Cuándo y cuántas veces al día? ¿Silencio por closer (molde del silencio global del 426)?
- **D-3.** ¿Llega al WhatsApp personal del closer o a un grupo? Hoy el CRM guarda el WhatsApp del usuario (`agregarWhatsappDeUsuarioAccion`).
- **D-4.** ¿Se mide el efecto? Propuesta: citas pasadas sin resultado por semana antes y después, que es también la casilla abierta del 390.

## Done cuando

- [x] D-1 a D-4 respondidas (14-nov). Formato, seis alertas y horarios aprobados por desarrollo el 14-nov.
- [x] El contrato del endpoint con lista blanca y su test (hecho 14-nov, `dc7ba64b`) (molde `tests/semaforo-endpoint.test.ts`); 401 sin secreto.
- [x] Un closer solo recibe lo suyo (hecho 14-nov) (el dueño sale del criterio de closer del registro); un test forjado con otro closer.
- [x] Probado de punta a punta con Juanito, y con la regla de no repetir dentro de la ventana de silencio (8-dic, solo lectura: `avisos_pendientes_closer_envios` tiene 128 filas, 5 closers, 17 días entre el 16-nov y el 8-dic, 30 de la mañana y 9 de la tarde en los últimos 7 días; el índice único `(user_id, dia, ventana)` impide repetir. Verificación previa del 17-nov arriba).
- [x] **9-dic (decisión de desarrollo): los envíos confirmados bastan; preguntar a las closers, D-4 y N8 salen del alcance.** Regla N8 y N9; tracker y `status:` coinciden.

## Decisiones (14-nov, desarrollo)
- **D-1: registro pendiente = cualquier cosa que no se haya hecho en los deals que vienen de etapas anteriores**, agrupada por deal y fácil de ver lo que le falta a cada uno (no una lista suelta de citas). Incluye las citas pasadas sin resultado, y lo que ya calcula la bandeja (071) y las alertas (128): siguiente paso, comprobante por confirmar, etc. Un deal por bloque, con lo que le falta.
- **D-2 y D-3 (desarrollo no lo tiene claro; propuesta provisional, falta su ok):** el aviso va **a cada closer, a su WhatsApp personal, cuando tenga algo pendiente** (si no tiene nada, no recibe nada). Propuesta: una vez al día hábil a una hora fija de Bogotá, y silencio por closer: no repetir el mismo bloque dentro de 24 h. Razón: un grupo expone a cada closer frente a los demás, y un aviso por evento se vuelve ruido.
- **D-4: sí se mide**, citas pasadas sin resultado por semana antes y después (es la casilla abierta del 390; la línea base está en ese ticket).
- Brief para Codex: `docs/agents/briefs-codex-14-nov.md`, B-5. Necesita una migración (tabla de avisos enviados) que genera la sesión principal.

## Especificación aprobada (14-nov, desarrollo)
**Cuándo:** dos avisos por día hábil a cada closer, a su WhatsApp personal, **solo si tiene algo**: **8:00 a.m.** (todo lo acumulado, agrupado por deal) y **6:00 p.m.** (solo lo de hoy: citas de hoy sin resultado y llamadas de hoy sin Grain, para marcarlas el mismo día). Fines de semana, nada (solo hábiles, regla de Retia). Silencio por closer: el mismo bloque no se manda dos veces en la misma ventana.
**Qué alertas entran** (cada una ya la calcula la bandeja, `lib/queries/inbox.ts`; cero cálculo nuevo), **agrupadas por deal, con lo que le falta a cada uno**:
1. Cita pasada sin resultado (solo de los últimos 7 días; ver el hallazgo).
2. Llamada hecha sin link de Grain.
3. Re-agenda pendiente (la llamada no se hizo y hay que volver a agendar).
4. Seguimiento, compromiso de pago o cartera con la fecha vencida.
5. Comprobante de abono por confirmar.
6. Deal asignado todavía sin abrir.
**Qué NO entra:** "Hoy" (es agenda, no pendiente), seguimientos que aún no vencen, cambios de Calendly, duplicados y próxima cohorte (informativos o con su propia pantalla).
**Formato (nombre completo del lead, solo al dueño; sin correo ni teléfono):**
```
Closer A, te faltan varios registros en 4 deals:

1) Lead T · Tactical · Agendado
   • Cita del lun 10-nov sin resultado (hace 4 días)
   • Llamada hecha sin link de Grain
2) Lead U · Comunicarte · Seguimiento
   • Seguimiento vencido desde el 12-nov
3) …
(y 2 deals más en el CRM)

Además: varias citas de hace más de 7 días siguen sin resultado.
Márcalas aquí: <enlace a Mi espacio con el filtro Sin resultado>
```
El de las 6:00 p.m.: "closer A, hoy tuviste varias citas y 4 siguen sin resultado: lead T (10:00), … Márcalas aquí: <enlace>". Tope de 8 deals por mensaje, más urgente primero (la fecha más vieja), y "lleva N días" cuando pasa de 3.
**Hallazgos de producción (14-nov) que condicionan esto:**
- **Hay un atraso enorme:** closer A tiene varios deals con una cita pasada sin resultado y closer B 330 (en los últimos 3 días, 27 y 22). Un aviso que los liste todos no sirve: por eso solo se listan los de 7 días y el resto es **una línea con el conteo**. Limpiar ese atraso (marcarlo en bloque o declararlo cerrado) es una decisión aparte de desarrollo.
- **Ninguno de los usuarios activos tiene WhatsApp cargado** (`usuarios_whatsapp`): antes de probar con Juanito hay que cargar el número de cada closer (`agregarWhatsappDeUsuarioAccion`).

## Avance del 14-nov (tarde): lado CRM construido y en main; falta Juanito, los WhatsApp y probar de punta a punta
**Construido** (commits `374ef920` tabla+migración y `dc7ba64b` código; migración **0144 aplicada en producción** el 14-nov con el ok de desarrollo, RLS incluido):
- Tabla `avisos_pendientes_closer_envios` (`user_id`, `dia`, `ventana` ∈ {`manana`,`tarde`}, `telefono`, `enviado_en`); el índice único `(user_id, dia, ventana)` ES el silencio (un aviso por closer, día hábil de Bogotá y ventana).
- `lib/pendientes-de-closer/`: `contrato.ts` (zod `.strict()`), `armar.ts` (junta los pendientes de UN closer), `texto.ts` (puro: formato exacto de la especificación, tope de 8 deals, «lleva N días» >3, «(y K deals más en el CRM)», línea de atraso >7 días, versión de las 6 p.m. solo de hoy), `registrar.ts`.
- Endpoints `POST /api/pendientes/avisos` (cuerpo `{ ventana: "manana" | "tarde" }`; devuelve los avisos que toca mandar AHORA; sábado y domingo vacío; closer con algo pendiente pero sin WhatsApp → `sinDestinatario`, sin texto) y `POST /api/pendientes/avisos/confirmar` (hasta 200 pares `{userId, ventana, telefono}`, `onConflictDoNothing`). **Secreto: el mismo de Juanito, `SEMAFORO_SECRETO` / cabecera `x-semaforo-secreto`** (`lib/semaforo/secreto.ts`), sin secreto 401 sin cuerpo. Rutas añadidas a `proxy.ts` y a la excepción de «Nada de la app es público» en `AGENTS.md`.
- Las alertas salen de los chips de Mi espacio, NO de `inbox.ts` (el bloqueo que halló Codex: `inbox.ts` devuelve un solo motivo por deal y no calcula «sin Grain» ni «sin abrir»): se exportó `notificacionesCompletasDeChip` en `lib/mi-espacio/notificaciones.ts` (lista completa de un chip con su fecha clave, sin paginar, mismos `cargarUniverso`/`evaluar`/`compararPorChip`: cero predicado nuevo). Chips usados: `sin_resultado`, `sin_grain`, `reagenda`, `vencidos`, `nuevos` (= deal asignado sin abrir).
- Tests: `tests/pendientes-de-closer-endpoint.test.ts` (401, un closer solo recibe lo suyo con un id ajeno forjado, no repite en la ventana, fin de semana vacío, sin WhatsApp) y `tests/pendientes-de-closer-texto.test.ts` (formato, tope de 8, contrato estricto).
**Lo que NO está y por qué:**
1. **«Comprobante de abono por confirmar» (alerta 5 de la especificación) quedó FUERA:** no existe un chip que lo represente en `notificaciones.ts` y no se inventó un cálculo. Decidir: ¿crear el chip (ticket aparte, toca Mi espacio) o sacar la alerta de la especificación?
2. **Juanito** (repo aparte): falta que llame `/api/pendientes/avisos` a las **8:00 a.m. (`manana`) y 6:00 p.m. (`tarde`) de Bogotá**, mande cada `texto` al `telefono` y llame `/confirmar` con los pares enviados. Ticket aparte en su repo. El endpoint ya filtra fines de semana y silencio; Juanito solo agenda.
3. **Ningún usuario activo tiene WhatsApp cargado** (medido el 14-nov, varios usuarios): cargar el número de cada closer (`agregarWhatsappDeUsuarioAccion`, Mi espacio) antes de probar; sin él responden `sinDestinatario`.
4. **El atraso:** closer A tiene varios deals con cita pasada sin resultado y closer B 330 (en los últimos 3 días, 27 y 22); el aviso lista solo los de 7 días y el resto es una línea con el conteo. Limpiar el atraso (marcarlo en bloque o declararlo cerrado) es una decisión aparte de desarrollo.
5. **El enlace «Márcalas aquí»:** Codex usó la ruta de Mi espacio; verificar en el primer envío real que el filtro «Sin resultado» llega aplicado.
6. **D-4 (medir el efecto):** línea base en el ticket 390; medir citas pasadas sin resultado por semana tras empezar a mandar. D-2 y D-3 siguen siendo provisionales (desarrollo no dio su ok explícito; se aprobaron horarios y formato).
**Cierra el ticket:** probado de punta a punta con Juanito en dos closers reales, la ventana de silencio comprobada en producción, N8 y N9.

## Verificación del 17-nov (solo lectura; pedida por operaciones vía desarrollo)
Los avisos **salieron**: 16 y 17-nov, mañana 08:00 y tarde 18:00 (Bogotá), 5 closers cada ventana salvo la tarde del 17 (4, porque el quinto no tenía nada de hoy), sin repetición. Hay 10 WhatsApp cargados (desde el 9-nov), no 0. Lo que el CRM no prueba es la entrega y la lectura: la fila se escribe al confirmar Juanito. Falta preguntar a 2 closers si los recibieron y medir D-4. Detalle: `docs/reportes/respuestas-pauta-2026-11-17.md` §9.2.

## Decisiones del 18-nov (desarrollo)
- **Alerta 5 = «abono sin comprobante»**, no «por confirmar»: en el CRM no existe un paso de confirmar comprobantes. Usa el único predicado (`lib/deals/abono-sin-comprobante.ts`); chip nuevo `sin_comprobante` en Mi espacio y en el aviso de las 8 a.m., **sin tope de antigüedad** (es plata y son pocos: 45 el 18-nov, 43 de closer A y 2 de closer B).
- **Enlace por programa:** el enlace único abría el último programa usado (closer A está en 3, closer E y closer B en 2) y siempre el chip «Sin resultado». Ahora lleva `programa=` y el chip que corresponde.
- **El mensaje de las 8 a.m. pasa a ser un resumen por tipo.** Medido el 18-nov con el aviso de closer A: «varios registros en varios deals» y los deals que se mostraban eran todos «Cartera vencida» (14 carteras sin fecha límite caían a la fecha de creación del deal y quedaban de primeras); las citas sin resultado de la semana no aparecían. Objetivo de desarrollo: «que el mensaje sea directo y muestre la visibilidad completa del estado de la operación comercial de cada closer», para tener el CRM al día. Formato: conteo por tipo arriba, luego los 3 más urgentes de cada tipo con su enlace por programa.
