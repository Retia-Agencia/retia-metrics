# Decisiones que destraban la limpieza (paso 6)

Una fila por decisión; la evidencia está en el hallazgo citado ([03](03-proposito-crm.md), [01](01-arquitectura.md),
[02](02-alcance-y-redundancia.md)). Las cifras de uso son de producción al 9-dic: se repite la consulta antes de retirar algo.
"Recomendación" es de la auditoría, no una decisión tomada. Al decidir, se llena la última columna con quién y cuándo.

## Desarrollo

| # | Pregunta | Lo que se sabe | Recomendación | Decisión |
|---|---|---|---|---|
| 1 | ¿El MCP sigue cubriendo todas las escrituras de la app, o lee todo y escribe solo lo usado? (P-01, enmienda al 0129, reemplazado por el ADR 0119) | 64 acciones, 14 confirmaciones en un mes, ninguna de closers. Cada acción nueva de la app obliga a su espejo | Solo lo usado: abonos, mover etapa, actividad y líneas; el resto sale tras 30 días más de medición | **Desarrollo, 9-dic: sigue cubriendo todo.** El 0129 no cambia y P-01 se cierra sin retiro |
| 2 | ¿El cockpit de media (tickets 322 a 338) se retira o queda con dueño y fecha? (P-02, A-16) | 16 tablas sin filas; lo pidió operaciones, que ya salió. Falta confirmar si el motor de n8n lee esas tablas | Se revisa ticket por ticket contigo, con visto bueno de gerencia | **Desarrollo, 9-dic: se mantiene con fecha límite, 19-dic,** para el levantamiento con media (ticket 336). Si no ocurre, se vuelve a decidir; nada se borra solo. n8n no lee estas tablas: la fachada (323) no existe |
| 3 | ¿Se apaga el cron que guarda transcripciones de Grain? (P-03) | 61 guardadas, ninguna pantalla las lee; son conversaciones con datos personales. Su uso previsto es el ticket 329, sin empezar | Apagar y retirar la tabla, si el 329 no arranca ya | **Desarrollo, 9-dic: queda prendido.** Es insumo del ticket 329; P-03 se cierra sin cambios |
| 4 | ¿Se retira la migración desde Sheets? (P-12, S-11, S-12) | Los tickets 082 (lo haces a mano en diciembre) y 418 (sin fecha, depende del Excel de media B) siguen abiertos por decisión tuya del 8-dic | Esperar a cerrar esos dos. El paso 8 va primero | **Desarrollo, 8-dic: espera** al cierre de 082 (diciembre, a mano) y 418 (sin fecha) |
| 5 | ¿Qué día se mide si alguien lee las novedades de Calendly? (P-06) | 1.764 creadas y 3 leídas, pero hasta hoy no había forma de marcarlas (537) | 23-dic, dos semanas después del arreglo; sin lecturas, se retiran | **Desarrollo, 9-dic: 23-dic, con evaluación.** Además de contar lecturas, se mira qué se está marcando y si hace falta otro canal antes de decidir que no sirve |

## Gerencia

| # | Pregunta | Lo que se sabe | Recomendación | Decisión |
|---|---|---|---|---|
| 6 | ¿Algún programa venderá por pasarela (Hotmart) antes de marzo? (P-04) | Cero compras y un endpoint público abierto para eso | Si no, retirar | **Se queda (desarrollo, 9-dic).** Sí venden por Hotmart, pero los formularios aún no llevan al checkout directo: por ahora no hay nada que hacer |
| 7 | ¿Los closers van a usar Recursos? (P-07) | Lo pidieron y está vacío | Cargarlo en diciembre o retirarlo | **Se queda (desarrollo, 9-dic).** Desarrollo le pregunta al equipo qué quiere ver ahí |
| 8 | ¿Qué mensajes automáticos de Juanito siguen? (P-09, con gerencia comercial) | Seis tipos de mensaje; gerencia comercial dijo que mandaba demasiada información | Lista de qué se queda; apagar el resto | **Se quedan los seis (desarrollo, 9-dic)** |
| 9 | ¿Quién administra el CRM desde enero? (P-11) | Nerd Stats y la bitácora solo las ve el developer | Nombrar a alguien y pasar lo útil a Ajustes › Salud | **Cerrada (desarrollo, 9-dic): se resuelve con otra persona. No volver a preguntarla** |
| 10 | ¿Sirve confirmar el ROAS proyectado? (P-13) | 4 confirmados de 110 | Dejar la proyección; quitar la confirmación si no aporta | **Desarrollo, 9-dic: se quita la confirmación automática;** la proyección diaria se sigue guardando (ADR 0126, enmienda). Las dos columnas salen después, en su migración |
| 11 | ¿Quién es dueño en Pauta del envío de compras a Meta? (P-14) | Funciona: 114 compras enviadas. Nadie responde por él y no está documentado | Nombrar dueño; si Pauta no optimiza por compras, apagarlo | **Se sigue enviando (desarrollo, 9-dic).** Pauta decide qué hace con los eventos; lo nuestro es que salgan bien. El job queda documentado en `docs/operations.md` §6 |

## Media B, vía desarrollo

| # | Pregunta | Lo que se sabe | Recomendación | Decisión |
|---|---|---|---|---|
| 12 | ¿Va a cargar el plan de inversión diario? (P-07) | Vacío; el 417 se cerró el 9-dic sin esperar el primer plan | Cargar el de enero o retirarlo | **Se queda (desarrollo, 9-dic)** para cuando Pauta lo necesite |

## Ya no necesita decisión

- **El corte de ROAS del MCP (A-04).** La pantalla solo aplica un corte cuando la persona elige "Ver solo" en la URL
  (`app/(app)/p/[programa]/hub/page.tsx:104`); sin ese filtro no pasa ninguno, igual que el MCP (`lib/mcp/herramientas/metricas.ts`).
  Leído en el código, sin comparar cifras en producción. El paso 9 conserva ese comportamiento y no espera a nadie.
