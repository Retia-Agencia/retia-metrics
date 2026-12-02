---
id: 386
etapa: mcp
serves: "ADR 0119 · ADR 0042 (rastro) · ADR 0038 (anular) · ADR 0037 (deal) · ADR 0117 (deshacer)"
depends: [348, 384]
status: en curso  # 1-dic: PR #115 (24143448) en main; falta matriz revisada con Mani, tanda media y 474
---

# 386 — Integridad de las tools de operación del MCP, por rol y por requerimiento

> **Distinción (Mani, 6-nov):** montar el MCP (348, 383, 384) no es definir sus tools. Este ticket verifica que las tools
> de **operación** (leads, deals, bandeja, y después las escrituras del 384) sean consistentes y escalables.

## Qué se verifica

1. **Una lista de tools por rol, derivada de un requerimiento.** Para cada rol (closer, gerente, paid trafficker,
   customer success, developer) se escribe qué necesita hacer y qué tool lo cubre; sin tool huérfana ni requerimiento sin
   tool. La capacidad de cada tool sale de `lib/auth/roles.ts`, nunca de un rol escrito a mano.
2. **Los movimientos y actividades son consistentes.** Toda escritura pasa por la misma función que la pantalla
   (`moverEtapa`, `registrarAbono`, etc.), deja rastro en `change_log` (`crearConRastro`/`editarConRastro`), respeta la
   vigencia (anulados) y el programa como frontera. Se prueba forjando la petición, como pide AGENTS.md.
3. **Escalabilidad.** Paginación en servidor, topes, y que agregar un rol, un programa o una etapa no obligue a tocar las
   tools (todo derivado de tipos con chequeo de exhaustividad).
4. **Sin duplicación con la app.** Auditoría de literales repetidos entre `app/` y `lib/mcp/` (regla de AGENTS.md
   "Una herramienta del MCP no copia a su pantalla").

## Avance

- **1-dic (PR #115, 24143448):** reja central de alcance en `preparar_accion` y `confirmar_cambio` (ADR 0144) con
  su test dueño `tests/mcp-acciones-alcance.test.ts`, que recorre `ACCIONES`. Tanda alta del closer: `reclamar_deal`,
  `registrar_actividad`, `anotar` (solo comentario y próximo contacto), `completar_agendada` y la lectura
  `mis_cifras` (Mi espacio › Métricas). `esquemaActividad` y `esquemaCompletar` viven en `lib/deals/`.
- **Sigue (próxima sesión de MCP):** 474 (alcance de las lecturas desde el rol); tanda media de
  `docs/mcp-matriz-rol-tool.md` §3.2 (acuerdo de pago, link de pago enviado, comprobante tardío, descartar o crear
  deal desde una llamada suelta); `anotar` con reagenda y próxima cohorte; revisar la matriz con Mani.
- **Decidido fuera del MCP por ahora:** agendar y reagendar en Calendly, crear persona o deal a mano, subir
  comprobantes como archivo, ceder un deal (ADR 0134).
- **Guía para los equipos:** [Guía de onboarding del MCP](https://claude.ai/artifact/GAvva9cxXTMrAsPGFqm5Jc),
  una pestaña por rol; al mergear la tanda media, sumarla en la pestaña Closer.

## Done cuando

- [ ] Matriz rol × requerimiento × tool, revisada con Mani.
- [x] Tests forjados por rol y por escritura en verde; ninguna escritura sin rastro. (1-dic, PR #115)
- [ ] Tracker y `status:` iguales (N9).
