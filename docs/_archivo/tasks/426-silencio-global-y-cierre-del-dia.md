---
id: 426
etapa: operacion
serves: "desarrollo, 13-nov: avisar si el CRM deja de recibir envíos en 3 h y un mensaje de cierre del día con la salud del CRM (ADR 0130, enmienda punto 6)"
depends: [425]
status: done  # 8-dic: el cierre de las 9:00 p.m. llega a diario al grupo CRM Retia - Health desde el 26-nov
---

# 426 — Silencio global de 3 h y cierre del día por Juanito

Contrato en el **ADR 0130, punto 6**. Hecho a mano el 13-nov, antes del código: las 4 fuentes de Dapta se desactivaron y el
umbral de silencio de las 4 fuentes vivas quedó en 12 h, por el molde del catálogo (con `change_log`).

## CRM (este repo)

- [x] `lib/alertas/registro.ts`: cada tipo pasa a `evaluar(fuentes, ahora)` y devuelve sus alertas; los cinco tipos por
      fuente siguen igual por un ayudante. Tipo nuevo `sin_envios_global` (crítica, clave `sin_envios_global:todas`):
      ninguna fuente activa recibió envíos en `HORAS_SILENCIO_GLOBAL` = 3 h, medido con el `ultimo` que ya trae
      `saludDeFuentes`. Sin fuentes activas no suena.
- [x] `lib/salud/cierre.ts`: `textoDeCierre(db, ahora)` arma el mensaje del día (Bogotá): envíos que llegaron hoy por fuente
      activa con la hora del último, alertas abiertas (las de `alertasActivas`), fuentes webhook sin activar, alarmas de
      Calendly por programa cuando son mayores que cero, y los avisos cableados (semáforo por programa con sus horas,
      avisos a CS creados y entregados hoy, alertas técnicas). Sin datos personales.
- [x] `app/api/salud/cierre/route.ts`: `POST`, mismo secreto que las alertas, respuesta `.strict()` `{ generadoEn, texto }`;
      ruta pública en `proxy.ts`.
- [x] Tests del tipo global (abre y cierra), del texto de cierre con una base PGlite (fuente inactiva listada, conteo del
      día, sin correos ni nombres de leads) y del 401.

## Juanito

- [x] Job de cierre en `src/scheduler/alertas-retia.js`: `CIERRE_RETIA_CRON` por defecto `0 21 * * *` (Bogotá), manda el
      `texto` al grupo de alertas; si el CRM no responde, una línea que lo dice. Con su test.

## Done cuando

En producción, el grupo CRM Retia - Health recibe el cierre de las 9:00 p.m. y la alerta global existe en el registro.

## Estado (13-nov)

En producción: CRM en `2566471f` y Juanito en `b2f8b7a` (PR #95). El cierre responde en 1,3 s pedido desde Juanito; la
primera versión calculaba la salud de las fuentes dos veces en paralelo y se cortaba a los 300 s de Vercel, y ahora sale
de `alertasDeFuentes` sobre una sola salud. **Verificado (8-dic):** el cierre «🩺 Cierre del CRM» llegó al grupo CRM Retia - Health a las 9:00 p.m. todos los días del 26-nov al 6-dic (historial de WhatsApp del grupo, mensajes de Juanito), con formularios, alertas abiertas, fuentes sin activar, Calendly y avisos cableados.
