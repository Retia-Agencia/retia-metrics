---
id: 408
etapa: hub
serves: "Pedido de gerencia en Ventas creador C (9-nov) · ADR 0089 (patrón de Juanito) · ADR 0128 (por escribir)"
depends: [259]
status: done  # 8-dic (auditoría): Juanito ya entrega y confirma en producción (88 de 88 envíos con enviado_en, 9-nov a 7-dic)
---

# 408 — Aviso de estudiante nuevo a Customer Success

## Por qué

CS de cada programa se entera de un estudiante nuevo revisando el CRM a diario (operaciones, 9-nov). Gerencia pidió que Juanito
les avise por WhatsApp apenas pase, con nombre, celular y correo, para arrancar el onboarding lo antes posible.
Desarrollo lo confirmó: cada vez que un deal entra a **Abonado o Completo por primera vez**.

## Decisiones (desarrollo, 9-nov)

- **Destino: números individuales**, no un grupo (hoy hay un CS por programa). Los destinatarios son los números de los
  usuarios `customer_success` con membresía ACTIVA del programa del deal. Sin destinatarios, el aviso queda pendiente
  (ventana de 48 h) y se cuenta en `sinDestinatario`; nunca se descarta en silencio.
- **Varios números por persona:** tabla `usuarios_whatsapp` (`telefono` solo dígitos 8 a 15, único: un número es de una
  persona). Se edita en Ajustes › Usuarios por quien administra usuarios (ADR 0118), con `change_log`.
- **Opt-in (convención de Juanito):** Juanito nunca inicia una conversación. Solo manda a números que ya le escribieron;
  el CS le escribe "hola" y Juanito lo registra si su número está en `telefonosCs`. Sin opt-in no manda ni confirma: el
  aviso queda pendiente y le llega si se registra dentro de las 48 h.
- **Línea Producto:** el deal no tiene producto ni SKU hoy (`docs/weekly-2026-11-03.md`). El aviso muestra el programa y
  el código de la cohorte (o "—"). Se amplía cuando existan productos.
- **Orden de despliegue (cambia el de arriba):** primero el CRM (migración + deploy, los endpoints quedan quietos), después
  Juanito; al revés Juanito consultaría un endpoint inexistente y llenaría el log de errores.

## Alcance

**CRM**
1. **Migración aditiva** (la genera y aplica la sesión principal): `users.telefono_whatsapp`; tabla
   `avisos_estudiante_nuevo` (`deal_id` único, `program_id`, `creado_en`, y por destinatario `user_id`, `enviado_en`
   nulo hasta que Juanito confirme). Unicidad por `deal_id` = "primera vez" lo garantiza un índice (ADR 0005), no el código.
2. **Disparo:** dentro de `moverEtapa()` (único camino de `deals.etapa`), en la MISMA transacción, al entrar a
   Abonado o Completo. Insert idempotente (`ON CONFLICT DO NOTHING`). Un deal que sale y vuelve no repite. Un deal
   anulado (ADR 0038) no avisa; si se anula después, el aviso ya enviado queda como historia.
3. **Entrega:** `POST /api/semaforo/estudiantes-nuevos` con `x-semaforo-secreto` (tiempo constante, 401 sin cuerpo).
   Devuelve los avisos pendientes por destinatario con el texto armado en una función pura
   (`lib/reporte-whatsapp/estudiante-nuevo.ts`). Un segundo `POST .../confirmar` marca `enviado_en` por id. Si Juanito
   cae, el aviso se reintenta; el reintento es idempotente.
4. **Texto:** nombre, celular, correo, programa, producto, etapa (parcial o completo), monto abonado con su moneda y
   enlace al deal. Solo viaja al CS de ese programa (frontera de programa).
5. **Contrato:** este endpoint SÍ lleva datos personales, a diferencia del semáforo. Esquema zod `.strict()` propio,
   lista blanca explícita; `AGENTS.md` nombra la excepción (fila de Contratos y restricción "nada es público") y su guardián.
6. **Docs (N8):** `operations.md` (cómo se configura el número de un CS), `overview.md` §11 si hay término nuevo, ADR 0128.

**Juanito** (`30X/repos/Juanito`, `src/scheduler/`): job que consulta cada minuto, envía a cada número y confirma.
PR, merge y despliegue en el VPS ANTES de empujar el CRM. Mismo `RETIA_SEMAFORO_SECRETO`.

## Fuera

Grupos de WhatsApp, avisos a closers, reintentos con cola externa, plantillas por programa.

## Done cuando

- [x] Test: primer paso a Abonado crea el aviso; el segundo paso (o abono posterior) no; Completo directo también avisa; anulado no.
- [x] Test: solo CS con membresía activa del programa del deal reciben; otro programa, inactivo o sin número, no.
- [x] Test de contrato: la respuesta recorre la lista blanca y falla con una llave fuera de ella; sin secreto, 401.
- [x] Test: confirmar es idempotente; sin confirmar, el aviso reaparece.
- [x] Juanito desplegado y verificado con un deal de prueba en base local antes del push (8-dic, solo lectura en producción: `avisos_estudiante_nuevo_envios` tiene 88 filas, las 88 con `enviado_en`, entre el 9-nov y el 7-dic; esa columna solo la escribe `POST .../confirmar`, o sea que Juanito entregó y confirmó avisos reales. El CRM no prueba la lectura en el WhatsApp del CS).
- [x] Typecheck, lint, `npm run build` limpios. Tracker de `docs/tasks/README.md` actualizado.
  *7-dic: CI de main verde (run 47871844149, 7-dic).*
- **8-dic (auditoría del tracker):** `avisos_estudiante_nuevo` tiene 89 avisos y `avisos_estudiante_nuevo_envios` 88 entregas confirmadas (9-nov a 7-dic, consulta de solo lectura); el aviso llega por Juanito desde el 9-nov. Se cierra con esa evidencia real en vez del deal de prueba local.
